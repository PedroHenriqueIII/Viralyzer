import Fastify from "fastify"
import cors from "@fastify/cors"
import jwt from "@fastify/jwt"
import rateLimit from "@fastify/rate-limit"
import Anthropic from "@anthropic-ai/sdk"
import { decryptToken } from "@viralyzer/crypto"
import { env } from "./config/env.js"
import { prisma } from "@viralyzer/database"
import { buildSystemPrompt, TOOL_DEFINITIONS } from "./tools/prompt.js"
import { approvePostProposal, executeTool, isApprovalIntent, rejectPostProposal } from "./tools/executor.js"
import { AppError, Errors } from "./shared/errors/http-errors.js"
import { CoreClient } from "./tools/core-client.js"

const fastify = Fastify({
  logger: env.NODE_ENV === "development" ? true : { level: "info" },
})
const metrics = { requests: 0, errors: 0, messages: 0, toolCalls: 0, startedAt: new Date().toISOString() }

await fastify.register(cors, { origin: true, credentials: true })
await fastify.register(jwt, { secret: env.JWT_SECRET })
await fastify.register(rateLimit, { max: 30, timeWindow: "1 minute" })

fastify.addHook("onResponse", async (_request, reply) => {
  metrics.requests += 1
  if (reply.statusCode >= 500) metrics.errors += 1
})

type ToolCall = { id?: string; name: string; input: Record<string, unknown> }
type OpenAiToolCall = {
  id: string
  type: "function"
  function: { name: string; arguments?: string }
}
type OpenAiMessage = {
  role: "system" | "user" | "assistant" | "tool"
  content?: string | null
  tool_calls?: OpenAiToolCall[]
  tool_call_id?: string
}
type AgentAttachment = {
  id?: string
  url: string
  thumbnailUrl?: string | null
  mimeType?: string
  fileName?: string | null
  size?: number
  status?: string
}

function extractToolUse(content: any[]): ToolCall[] {
  return content
    .filter((block) => block.type === "tool_use")
    .map((block) => ({ id: block.id, name: block.name, input: block.input as Record<string, unknown> }))
}

function extractText(content: any[]): string | null {
  return content.find((block) => block.type === "text")?.text ?? null
}

function formatAttachmentsForPrompt(attachments: AgentAttachment[] = []) {
  if (attachments.length === 0) return ""
  const lines = attachments.map((attachment, index) => {
    const type = attachment.mimeType?.split("/")[0] ?? "arquivo"
    return `${index + 1}. ${type}: ${attachment.fileName ?? attachment.id ?? "anexo"} (${attachment.mimeType ?? "tipo desconhecido"}) - ${attachment.url}`
  })
  return `\n\nAnexos enviados pelo usuario:\n${lines.join("\n")}`
}

function messageContentToText(content: unknown) {
  if (typeof content === "string") return content
  const record = (content ?? {}) as { text?: string; inputMode?: string; attachments?: AgentAttachment[] }
  const text = record.text ?? ""
  const modeLine = record.inputMode === "audio" ? "Entrada enviada em modo audio." : ""
  return `${text}${modeLine ? `\n\n${modeLine}` : ""}${formatAttachmentsForPrompt(record.attachments)}`.trim()
}

function createCoreClient(baseUrl: string): CoreClient {
  return new CoreClient({ baseUrl })
}

function getBearerToken(request: any): string | undefined {
  return request.headers.authorization?.replace(/^Bearer\s+/i, "")
}

async function authenticate(request: any, reply: any) {
  const token = getBearerToken(request)
  if (!token) {
    return reply.status(401).send({ error: { code: "UNAUTHORIZED", message: "Token nao fornecido" } })
  }
  try {
    request.user = await fastify.jwt.verify(token)
    request.accessToken = token
  } catch {
    return reply.status(401).send({ error: { code: "INVALID_TOKEN", message: "Token invalido" } })
  }
}

function isExternalAnthropicEnabled() {
  return env.ANTHROPIC_API_KEY && env.ANTHROPIC_API_KEY !== "placeholder"
}

type RuntimeLlm =
  | { id?: string; provider: "CLAUDE" | "ANTHROPIC"; apiKey: string; model: string; name: string }
  | { id?: string; provider: "OPENAI" | "OPENAI_COMPATIBLE" | "GROQ" | "CUSTOM"; apiKey: string; model: string; baseUrl: string; name: string }
  | { provider: "DEV"; model: string; name: string }

type MediaRuntimeModel = {
  id: string
  provider: string
  apiKey: string
  model: string
  baseUrl?: string | null
  imageEndpoint?: string | null
  videoEndpoint?: string | null
}

function openAiChatCompletionsUrl(baseUrl: string) {
  const normalized = baseUrl.replace(/\/+$/, "")
  return normalized.endsWith("/chat/completions") ? normalized : `${normalized}/chat/completions`
}

function normalizeOpenAiCompatibleModel(model: string) {
  const trimmed = model.trim()
  const nvidiaModelAliases: Record<string, string> = {
    "minimax-m2.7": "minimaxai/minimax-m2.7",
    "minimax-m2.5": "minimaxai/minimax-m2.5",
  }
  return nvidiaModelAliases[trimmed] ?? trimmed
}

function toOpenAiTools(tools: Anthropic.Tool[]) {
  return tools.map((tool) => ({
    type: "function" as const,
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.input_schema,
    },
  }))
}

function parseToolArguments(raw?: string): Record<string, unknown> {
  if (!raw?.trim()) return {}
  try {
    return JSON.parse(raw) as Record<string, unknown>
  } catch {
    return { raw }
  }
}

async function resolveRuntimeLlm(input: {
  llmIntegrationId?: string | null
  organizationId: string
  workspaceId: string
}): Promise<RuntimeLlm> {
  function fromIntegration(integration: any): RuntimeLlm {
    const apiKey = decryptToken(integration.apiKeyEncrypted)
    if (integration.provider === "CLAUDE" || integration.provider === "ANTHROPIC") {
      return { id: integration.id, provider: integration.provider, apiKey, model: integration.model, name: integration.name }
    }
    const baseUrl =
      integration.baseUrl ||
      (integration.provider === "OPENAI" ? "https://api.openai.com/v1" : integration.provider === "GROQ" ? "https://api.groq.com/openai/v1" : undefined)
    if (!baseUrl) throw new AppError(400, "LLM_BASE_URL_MISSING", "Base URL do modelo nao configurada")
    return { id: integration.id, provider: integration.provider, apiKey, model: integration.model, baseUrl, name: integration.name }
  }

  if (input.llmIntegrationId) {
    const integration = await prisma.llmIntegration.findFirst({
      where: {
        id: input.llmIntegrationId,
        organizationId: input.organizationId,
        workspaceId: input.workspaceId,
        isActive: true,
        supportsChat: true,
      },
    })
    if (!integration) {
      throw new AppError(404, "LLM_NOT_FOUND", "Modelo de conversa nao encontrado ou sem capacidade de conversacao")
    }
    return fromIntegration(integration)
  }

  const settings = await prisma.workspaceAiModelSettings.findUnique({
    where: { workspaceId: input.workspaceId },
    include: { conversationModel: true },
  })
  if (settings?.conversationModel?.isActive && settings.conversationModel.supportsChat) {
    return fromIntegration(settings.conversationModel)
  }

  if (isExternalAnthropicEnabled()) {
    return { provider: "CLAUDE", apiKey: env.ANTHROPIC_API_KEY, model: env.ANTHROPIC_MODEL, name: "Viralyzer AI" }
  }

  return { provider: "DEV", model: "dev", name: "Viralyzer AI dev" }
}

async function resolveMediaModels(input: { organizationId: string; workspaceId: string }): Promise<{
  imageModel: MediaRuntimeModel | null
  videoModel: MediaRuntimeModel | null
}> {
  const settings = await prisma.workspaceAiModelSettings.findUnique({
    where: { workspaceId: input.workspaceId },
    include: { imageGenerationModel: true, videoGenerationModel: true },
  })
  function mapModel(model: any, kind: "image" | "video"): MediaRuntimeModel | null {
    if (!model?.isActive) return null
    if (kind === "image" && !model.supportsImageGeneration) return null
    if (kind === "video" && !model.supportsVideoGeneration) return null
    return {
      id: model.id,
      provider: model.provider,
      apiKey: decryptToken(model.apiKeyEncrypted),
      model: model.model,
      baseUrl: model.baseUrl || (model.provider === "OPENAI" ? "https://api.openai.com/v1" : undefined),
      imageEndpoint: model.imageEndpoint,
      videoEndpoint: model.videoEndpoint,
    }
  }
  return {
    imageModel: mapModel(settings?.imageGenerationModel, "image"),
    videoModel: mapModel(settings?.videoGenerationModel, "video"),
  }
}

async function resolveReferenceRuntimeLlm(input: {
  organizationId: string
  workspaceId: string
  fallback: RuntimeLlm
}): Promise<RuntimeLlm> {
  const settings = await prisma.workspaceAiModelSettings.findUnique({
    where: { workspaceId: input.workspaceId },
    include: { referenceAnalysisModel: true },
  })
  const integration = settings?.referenceAnalysisModel
  if (!integration?.isActive || !integration.supportsChat) return input.fallback
  const apiKey = decryptToken(integration.apiKeyEncrypted)
  if (integration.provider === "CLAUDE" || integration.provider === "ANTHROPIC") {
    return { id: integration.id, provider: integration.provider, apiKey, model: integration.model, name: integration.name }
  }
  const baseUrl =
    integration.baseUrl ||
    (integration.provider === "OPENAI" ? "https://api.openai.com/v1" : integration.provider === "GROQ" ? "https://api.groq.com/openai/v1" : undefined)
  if (!baseUrl) return input.fallback
  return { id: integration.id, provider: integration.provider as any, apiKey, model: integration.model, baseUrl, name: integration.name }
}

async function runOpenAiCompatible(input: {
  apiKey: string
  baseUrl: string
  model: string
  messages: OpenAiMessage[]
  tools?: ReturnType<typeof toOpenAiTools>
}) {
  const requestUrl = openAiChatCompletionsUrl(input.baseUrl)
  const model = normalizeOpenAiCompatibleModel(input.model)
  const body: Record<string, unknown> = {
    model,
    messages: input.messages,
  }
  if (input.tools?.length) {
    body.tools = input.tools
    body.tool_choice = "auto"
  }

  const response = await fetch(requestUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${input.apiKey}`,
    },
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    const details = await response.text().catch(() => "")
    throw new AppError(
      502,
      "LLM_REQUEST_FAILED",
      `Falha ao chamar modelo ${model} em ${requestUrl} (${response.status}) ${details}`.trim(),
    )
  }

  const payload = await response.json() as any
  return {
    message: (payload.choices?.[0]?.message ?? { role: "assistant", content: "" }) as OpenAiMessage,
    usage: payload.usage,
  }
}

async function logAiUsage(input: {
  workspaceId: string
  userId?: string
  runtimeLlm: RuntimeLlm
  operation: string
  inputJson?: unknown
  outputJson?: unknown
  status: string
  errorMessage?: string
  usage?: { prompt_tokens?: number; completion_tokens?: number; input_tokens?: number; output_tokens?: number }
}) {
  if (input.runtimeLlm.provider === "DEV") return
  try {
    await prisma.aiModelUsageLog.create({
      data: {
        workspaceId: input.workspaceId,
        userId: input.userId,
        integrationId: input.runtimeLlm.id,
        provider: input.runtimeLlm.provider,
        model: input.runtimeLlm.model,
        operation: input.operation,
        inputJson: input.inputJson as any,
        outputJson: input.outputJson as any,
        inputTokens: input.usage?.input_tokens ?? input.usage?.prompt_tokens,
        outputTokens: input.usage?.output_tokens ?? input.usage?.completion_tokens,
        status: input.status,
        errorMessage: input.errorMessage,
      },
    })
  } catch {
    // Model usage logging should never interrupt the agent response.
  }
}

function extractReferenceItems(toolCalls: ToolCall[], results: any[]) {
  const items: Array<{ title?: string; url?: string; content: string }> = []
  toolCalls.forEach((call, index) => {
    if (!["search_web", "scrape_url"].includes(call.name)) return
    const result = results[index]
    const buckets = [result?.results, result?.news].filter(Array.isArray).flat()
    for (const item of buckets) {
      const content = item.content || item.description || item.markdown || item.summary
      if (content) items.push({ title: item.title, url: item.url, content: String(content).slice(0, 3000) })
    }
    if (result?.markdown || result?.summary) {
      items.push({ title: result.title, url: result.url, content: String(result.markdown || result.summary).slice(0, 5000) })
    }
  })
  return items.slice(0, 8)
}

async function runPlainChat(input: {
  runtimeLlm: RuntimeLlm
  system: string
  user: string
  workspaceId: string
  userId?: string
  operation: string
}) {
  if (input.runtimeLlm.provider === "DEV") {
    return JSON.stringify({
      summary: "Referencia coletada em modo dev.",
      key_patterns: [],
      content_angles: [],
      hook_patterns: [],
      narrative_formulas: [],
      visual_patterns: [],
      caption_patterns: [],
      hashtag_patterns: [],
      cta_patterns: [],
      originality_constraints: ["Nao copiar textos, marcas ou cenas especificas."],
    })
  }
  if (input.runtimeLlm.provider === "CLAUDE" || input.runtimeLlm.provider === "ANTHROPIC") {
    const client = new Anthropic({ apiKey: input.runtimeLlm.apiKey })
    const response = await client.messages.create({
      model: input.runtimeLlm.model,
      max_tokens: 1800,
      system: input.system,
      messages: [{ role: "user", content: input.user }],
    })
    const text = extractText(response.content as any[]) ?? ""
    await logAiUsage({ workspaceId: input.workspaceId, userId: input.userId, runtimeLlm: input.runtimeLlm, operation: input.operation, inputJson: { user: input.user }, outputJson: { text }, status: "success", usage: response.usage as any })
    return text
  }
  const response = await runOpenAiCompatible({
    apiKey: input.runtimeLlm.apiKey,
    baseUrl: (input.runtimeLlm as Extract<RuntimeLlm, { baseUrl: string }>).baseUrl,
    model: input.runtimeLlm.model,
    messages: [{ role: "system", content: input.system }, { role: "user", content: input.user }],
  })
  const text = typeof response.message.content === "string" ? response.message.content : ""
  await logAiUsage({ workspaceId: input.workspaceId, userId: input.userId, runtimeLlm: input.runtimeLlm, operation: input.operation, inputJson: { user: input.user }, outputJson: { text }, status: "success", usage: response.usage })
  return text
}

async function condenseReferences(input: {
  workspaceId: string
  organizationId: string
  userId: string
  fallbackRuntimeLlm: RuntimeLlm
  userGoal: string
  toolCalls: ToolCall[]
  results: any[]
}) {
  const references = extractReferenceItems(input.toolCalls, input.results)
  if (references.length === 0) return input.results
  const runtimeLlm = await resolveReferenceRuntimeLlm({
    organizationId: input.organizationId,
    workspaceId: input.workspaceId,
    fallback: input.fallbackRuntimeLlm,
  })
  const system = `Voce e um estrategista de conteudo para Instagram. Condense referencias web em um briefing estrategico reutilizavel. Nao copie frases, titulos, roteiros, legendas, nomes de marcas, identidade visual ou conteudo protegido. Extraia apenas padroes. Retorne JSON valido com summary, key_patterns, content_angles, hook_patterns, narrative_formulas, visual_patterns, caption_patterns, hashtag_patterns, cta_patterns e originality_constraints.`
  const user = `Objetivo do usuario:\n${input.userGoal}\n\nReferencias:\n${JSON.stringify(references, null, 2)}`
  try {
    const briefText = await runPlainChat({ runtimeLlm, system, user, workspaceId: input.workspaceId, userId: input.userId, operation: "reference_condensation" })
    let brief: any = briefText
    try { brief = JSON.parse(briefText) } catch {}
    return input.results.map((result, index) => (
      ["search_web", "scrape_url"].includes(input.toolCalls[index]?.name ?? "") ? { ...result, condensedReferenceBrief: brief } : result
    ))
  } catch (error) {
    await logAiUsage({
      workspaceId: input.workspaceId,
      userId: input.userId,
      runtimeLlm,
      operation: "reference_condensation",
      inputJson: { references },
      status: "failed",
      errorMessage: error instanceof Error ? error.message : "Falha ao condensar referencias",
    })
    return input.results
  }
}

function writeSse(reply: any, event: string, data: unknown) {
  reply.raw.write(`event: ${event}\n`)
  reply.raw.write(`data: ${JSON.stringify(data)}\n\n`)
}

fastify.get("/health", async () => ({
  status: "ok",
  service: "agent-service",
  timestamp: new Date().toISOString(),
}))
fastify.get("/metrics", async () => ({ data: metrics }))

fastify.post<{
  Params: { id: string }
  Body: {
    organizationId?: string
    workspaceId: string
    userId: string
    message?: string
    content?: string
    inputMode?: "text" | "audio"
    attachments?: AgentAttachment[]
    llmIntegrationId?: string | null
  }
}>("/conversations/:id/messages", async (request, reply) => {
  const authResult = await authenticate(request, reply)
  if (authResult) return authResult

  const { id: conversationId } = request.params
  const { workspaceId, userId, llmIntegrationId } = request.body
  const message = request.body.message ?? request.body.content ?? ""
  const inputMode = request.body.inputMode ?? "text"
  const attachments = Array.isArray(request.body.attachments) ? request.body.attachments.filter((item) => item?.url) : []
  const organizationId = request.body.organizationId ?? (request as any).user.organizationId
  const wantsSse = String(request.headers.accept ?? "").includes("text/event-stream")
  metrics.messages += 1

  if (!message?.trim() && attachments.length === 0) return Errors.BadRequest("EMPTY_MESSAGE", "Mensagem vazia")

  const conversation = await prisma.agentConversation.findUnique({
    where: { id: conversationId },
    include: { messages: { orderBy: { createdAt: "desc" }, take: 20 } },
  })
  if (!conversation) return Errors.NotFound("CONV_NOT_FOUND", "Conversa nao encontrada")
  if (
    conversation.organizationId !== organizationId ||
    conversation.userId !== (request as any).user.sub ||
    conversation.workspaceId !== workspaceId ||
    userId !== (request as any).user.sub
  ) {
    return reply.status(403).send({ error: { code: "FORBIDDEN", message: "Conversa fora do contexto do usuario" } })
  }

  const userMessage = await prisma.agentMessage.create({
    data: { conversationId, role: "USER", content: { text: message, inputMode, attachments } },
  })

  if (wantsSse) {
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    })
    writeSse(reply, "user_message", { message })
  }

  const history = [...conversation.messages].reverse()
  const claudeMessages = history.map((msg) => ({
    role: msg.role === "ASSISTANT" ? "assistant" : "user",
    content: messageContentToText(msg.content),
  }))
  claudeMessages.push({ role: "user", content: messageContentToText({ text: message, inputMode, attachments }) })

  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    include: { instagramAccount: { include: { brandProfile: true } } },
  })
  const baseToolContext = {
    organizationId: conversation.organizationId,
    workspaceId,
    conversationId,
    messageId: userMessage.id,
    instagramAccountId: workspace?.instagramAccount?.id ?? undefined,
    userId,
    coreServiceUrl: env.CORE_SERVICE_URL,
    accessToken: (request as any).accessToken,
  }

  if (isApprovalIntent(message)) {
    const pendingProposal = await prisma.agentPostProposal.findFirst({
      where: { conversationId, workspaceId, organizationId: conversation.organizationId, status: "PENDING" },
      orderBy: { createdAt: "desc" },
    })
    if (pendingProposal) {
      const result = await approvePostProposal(pendingProposal.id, baseToolContext)
      const text = result.error
        ? `Nao consegui aprovar a proposta: ${result.error}`
        : "Perfeito. Enviei a proposta para a pagina Posts como PENDING_REVIEW para a aprovacao manual final."
      const approvalToolResults = [{ toolName: "approve_post_proposal", input: { proposal_id: pendingProposal.id }, output: result }]
      await prisma.agentMessage.create({
        data: { conversationId, role: "ASSISTANT", content: { text, toolResults: approvalToolResults } as any },
      })
      await prisma.agentConversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } })
      if (wantsSse) {
        writeSse(reply, "assistant_message", { reply: text, toolResults: approvalToolResults })
        writeSse(reply, "done", { ok: !result.error })
        reply.raw.end()
        return reply
      }
      return { data: { reply: text, toolResults: approvalToolResults } }
    }
  }

  const systemPrompt = buildSystemPrompt(workspace ?? undefined)
  const tools = TOOL_DEFINITIONS
  const runtimeLlm = await resolveRuntimeLlm({ llmIntegrationId, organizationId: conversation.organizationId, workspaceId })
  const mediaModels = await resolveMediaModels({ organizationId: conversation.organizationId, workspaceId })

  const anthropicClient = runtimeLlm.provider === "CLAUDE" ? new Anthropic({ apiKey: runtimeLlm.apiKey }) : null
  let toolResults: any[] = []
  let finalText = ""
  const toolContext = {
    ...baseToolContext,
    imageModel: mediaModels.imageModel,
    videoModel: mediaModels.videoModel,
  }

  if (anthropicClient) {
    const response = await anthropicClient.messages.create({
      model: runtimeLlm.model,
      max_tokens: 4096,
      system: systemPrompt,
      tools,
      messages: claudeMessages as any,
    })

    let currentContent = response.content as any[]
    finalText = extractText(currentContent) ?? ""
    await logAiUsage({
      workspaceId,
      userId,
      runtimeLlm,
      operation: "conversation",
      inputJson: { message, inputMode },
      outputJson: { text: finalText },
      status: "success",
      usage: response.usage as any,
    })

    for (let round = 0; round < 3 && extractToolUse(currentContent).length > 0; round++) {
      const toolCalls = extractToolUse(currentContent)
      const results = []

      for (const toolCall of toolCalls) {
        metrics.toolCalls += 1
        const result = await executeTool(toolCall.name, toolCall.input, toolContext, createCoreClient)
        results.push(result)
      }
      const enrichedResults = await condenseReferences({
        workspaceId,
        organizationId: conversation.organizationId,
        userId,
        fallbackRuntimeLlm: runtimeLlm,
        userGoal: message,
        toolCalls,
        results,
      })

      toolResults = [...toolResults, ...toolCalls.map((toolCall, index) => ({
        toolName: toolCall.name,
        input: toolCall.input,
        output: enrichedResults[index],
      }))]

      claudeMessages.push({ role: "assistant", content: currentContent } as any)
      claudeMessages.push({
        role: "user",
        content: enrichedResults.map((result: any, index) => ({
          type: "tool_result",
          tool_use_id: toolCalls[index]?.id ?? "",
          content: JSON.stringify(result),
        })),
      } as any)

      const followUp = await anthropicClient.messages.create({
        model: runtimeLlm.model,
        max_tokens: 4096,
        system: systemPrompt,
        tools,
        messages: claudeMessages as any,
      })
      currentContent = followUp.content as any[]
      finalText = extractText(currentContent) ?? finalText
      await logAiUsage({
        workspaceId,
        userId,
        runtimeLlm,
        operation: "tool_followup",
        inputJson: { toolResults: enrichedResults },
        outputJson: { text: finalText },
        status: "success",
        usage: followUp.usage as any,
      })
    }
  } else if (runtimeLlm.provider === "OPENAI" || runtimeLlm.provider === "OPENAI_COMPATIBLE" || runtimeLlm.provider === "GROQ" || runtimeLlm.provider === "CUSTOM") {
    const openAiMessages: OpenAiMessage[] = [
      { role: "system", content: systemPrompt },
      ...claudeMessages.map((msg) => ({
        role: msg.role as "user" | "assistant",
        content: typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content),
      })),
    ]
    const openAiTools = toOpenAiTools(tools)
    let openAiResponse = await runOpenAiCompatible({
      apiKey: runtimeLlm.apiKey,
      baseUrl: runtimeLlm.baseUrl,
      model: runtimeLlm.model,
      messages: openAiMessages,
      tools: openAiTools,
    })
    let assistantMessage = openAiResponse.message
    finalText = typeof assistantMessage.content === "string" ? assistantMessage.content : ""
    await logAiUsage({
      workspaceId,
      userId,
      runtimeLlm,
      operation: "conversation",
      inputJson: { message, inputMode },
      outputJson: { text: finalText, toolCalls: assistantMessage.tool_calls?.length ?? 0 },
      status: "success",
      usage: openAiResponse.usage,
    })

    for (let round = 0; round < 3 && assistantMessage.tool_calls?.length; round++) {
      const toolCalls = assistantMessage.tool_calls
      const results = []

      for (const toolCall of toolCalls) {
        metrics.toolCalls += 1
        const input = parseToolArguments(toolCall.function.arguments)
        const result = await executeTool(toolCall.function.name, input, toolContext, createCoreClient)
        results.push({ toolCall, input, result })
      }
      const enrichedToolOutputs = await condenseReferences({
        workspaceId,
        organizationId: conversation.organizationId,
        userId,
        fallbackRuntimeLlm: runtimeLlm,
        userGoal: message,
        toolCalls: results.map(({ toolCall, input }) => ({ id: toolCall.id, name: toolCall.function.name, input })),
        results: results.map((item) => item.result),
      })

      toolResults = [...toolResults, ...results.map(({ toolCall, input }, index) => ({
        toolName: toolCall.function.name,
        input,
        output: enrichedToolOutputs[index],
      }))]

      openAiMessages.push({
        role: "assistant",
        content: assistantMessage.content ?? "",
        tool_calls: toolCalls,
      })
      for (const item of results) {
        openAiMessages.push({
          role: "tool",
          tool_call_id: item.toolCall.id,
          content: JSON.stringify(enrichedToolOutputs[results.indexOf(item)]),
        })
      }

      openAiResponse = await runOpenAiCompatible({
        apiKey: runtimeLlm.apiKey,
        baseUrl: runtimeLlm.baseUrl,
        model: runtimeLlm.model,
        messages: openAiMessages,
        tools: openAiTools,
      })
      assistantMessage = openAiResponse.message
      finalText = typeof assistantMessage.content === "string" ? assistantMessage.content : finalText
      await logAiUsage({
        workspaceId,
        userId,
        runtimeLlm,
        operation: "tool_followup",
        inputJson: { toolResults: enrichedToolOutputs },
        outputJson: { text: finalText, toolCalls: assistantMessage.tool_calls?.length ?? 0 },
        status: "success",
        usage: openAiResponse.usage,
      })
    }
  } else {
    finalText = `Modo dev: recebi "${message}". Configure ANTHROPIC_API_KEY ou cadastre uma LLM para respostas reais do agente.`
  }

  await prisma.agentMessage.create({
    data: { conversationId, role: "ASSISTANT", content: { text: finalText, toolResults } },
  })
  await prisma.agentConversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } })

  if (wantsSse) {
    writeSse(reply, "assistant_message", { reply: finalText, toolResults })
    writeSse(reply, "done", { ok: true })
    reply.raw.end()
    return reply
  }

  return { data: { reply: finalText, toolResults } }
})

fastify.get<{ Params: { id: string } }>("/conversations/:id", async (request, reply) => {
  const authResult = await authenticate(request, reply)
  if (authResult) return authResult
  const conv = await prisma.agentConversation.findUnique({
    where: { id: request.params.id },
    include: {
      messages: { orderBy: { createdAt: "asc" } },
      proposals: { orderBy: { createdAt: "desc" }, take: 20 },
    },
  })
  if (!conv) return Errors.NotFound("CONV_NOT_FOUND", "Conversa nao encontrada")
  if (conv.userId !== (request as any).user.sub) return Errors.Forbidden("FORBIDDEN", "Acesso negado")
  return { data: conv }
})

fastify.post<{ Params: { id: string } }>("/proposals/:id/approve", async (request, reply) => {
  const authResult = await authenticate(request, reply)
  if (authResult) return authResult
  const proposal = await prisma.agentPostProposal.findUnique({ where: { id: request.params.id } })
  if (!proposal) return Errors.NotFound("PROPOSAL_NOT_FOUND", "Proposta nao encontrada")
  if (proposal.userId !== (request as any).user.sub) return Errors.Forbidden("FORBIDDEN", "Acesso negado")
  const result = await approvePostProposal(proposal.id, {
    organizationId: proposal.organizationId,
    workspaceId: proposal.workspaceId,
    conversationId: proposal.conversationId,
    userId: (request as any).user.sub,
    instagramAccountId: proposal.instagramAccountId ?? undefined,
    coreServiceUrl: env.CORE_SERVICE_URL,
    accessToken: (request as any).accessToken,
  })
  if (result.error) {
    return reply.status(422).send({ error: { code: "PROPOSAL_APPROVAL_FAILED", message: String(result.error) } })
  }
  await prisma.agentMessage.create({
    data: {
      conversationId: proposal.conversationId,
      role: "ASSISTANT",
      content: { text: "Proposta aprovada e enviada para Posts como PENDING_REVIEW.", toolResults: [{ toolName: "approve_post_proposal", input: { proposal_id: proposal.id }, output: result }] } as any,
    },
  })
  await prisma.agentConversation.update({ where: { id: proposal.conversationId }, data: { updatedAt: new Date() } })
  return { data: result }
})

fastify.post<{ Params: { id: string } }>("/proposals/:id/reject", async (request, reply) => {
  const authResult = await authenticate(request, reply)
  if (authResult) return authResult
  const proposal = await prisma.agentPostProposal.findUnique({ where: { id: request.params.id } })
  if (!proposal) return Errors.NotFound("PROPOSAL_NOT_FOUND", "Proposta nao encontrada")
  if (proposal.userId !== (request as any).user.sub) return Errors.Forbidden("FORBIDDEN", "Acesso negado")
  const result = await rejectPostProposal(proposal.id, {
    organizationId: proposal.organizationId,
    workspaceId: proposal.workspaceId,
    conversationId: proposal.conversationId,
    userId: (request as any).user.sub,
    instagramAccountId: proposal.instagramAccountId ?? undefined,
    coreServiceUrl: env.CORE_SERVICE_URL,
    accessToken: (request as any).accessToken,
  })
  if (result.error) {
    return reply.status(422).send({ error: { code: "PROPOSAL_REJECT_FAILED", message: String(result.error) } })
  }
  await prisma.agentMessage.create({
    data: {
      conversationId: proposal.conversationId,
      role: "ASSISTANT",
      content: { text: "Proposta rejeitada. Posso ajustar ou criar uma nova.", toolResults: [{ toolName: "reject_post_proposal", input: { proposal_id: proposal.id }, output: result }] } as any,
    },
  })
  await prisma.agentConversation.update({ where: { id: proposal.conversationId }, data: { updatedAt: new Date() } })
  return { data: result }
})

fastify.patch<{ Params: { id: string }; Body: { title?: string } }>("/conversations/:id", async (request, reply) => {
  const authResult = await authenticate(request, reply)
  if (authResult) return authResult
  const conv = await prisma.agentConversation.findUnique({ where: { id: request.params.id } })
  if (!conv) return Errors.NotFound("CONV_NOT_FOUND", "Conversa nao encontrada")
  if (conv.userId !== (request as any).user.sub) return Errors.Forbidden("FORBIDDEN", "Acesso negado")
  const updated = await prisma.agentConversation.update({
    where: { id: request.params.id },
    data: { title: request.body.title?.trim() || conv.title },
  })
  return { data: updated }
})

fastify.delete<{ Params: { id: string } }>("/conversations/:id", async (request, reply) => {
  const authResult = await authenticate(request, reply)
  if (authResult) return authResult
  const conv = await prisma.agentConversation.findUnique({ where: { id: request.params.id } })
  if (!conv) return Errors.NotFound("CONV_NOT_FOUND", "Conversa nao encontrada")
  if (conv.userId !== (request as any).user.sub) return Errors.Forbidden("FORBIDDEN", "Acesso negado")
  await prisma.agentConversation.delete({ where: { id: request.params.id } })
  return { data: { success: true } }
})

fastify.get<{ Querystring: { workspaceId: string } }>("/conversations", async (request, reply) => {
  const authResult = await authenticate(request, reply)
  if (authResult) return authResult
  const convs = await prisma.agentConversation.findMany({
    where: { workspaceId: request.query.workspaceId, userId: (request as any).user.sub },
    orderBy: { updatedAt: "desc" },
    take: 50,
  })
  return { data: convs }
})

fastify.post<{
  Body: { organizationId: string; workspaceId: string; userId: string; title?: string }
}>("/conversations", async (request, reply) => {
  const authResult = await authenticate(request, reply)
  if (authResult) return authResult
  const { organizationId, workspaceId, userId, title } = request.body
  if (userId !== (request as any).user.sub || organizationId !== (request as any).user.organizationId) {
    return Errors.Forbidden("FORBIDDEN", "Contexto invalido")
  }
  const workspace = await prisma.workspace.findFirst({ where: { id: workspaceId, organizationId } })
  if (!workspace) return Errors.NotFound("WORKSPACE_NOT_FOUND", "Workspace nao encontrado")
  const conv = await prisma.agentConversation.create({
    data: { organizationId, workspaceId, userId, title: title || "Nova conversa" },
  })
  return { data: conv }
})

fastify.setErrorHandler((error, _request, reply) => {
  if (error instanceof AppError) {
    return reply.status(error.statusCode).send({ error: { code: error.code, message: error.message } })
  }
  fastify.log.error(error)
  return reply.status(500).send({
    error: { code: "INTERNAL_SERVER_ERROR", message: "Erro interno do servidor" },
  })
})

const port = env.PORT || 3003
try {
  await fastify.listen({ port, host: "0.0.0.0" })
  console.log(`[agent-service] Running on port ${port}`)
} catch (err) {
  console.error(err)
  process.exit(1)
}
