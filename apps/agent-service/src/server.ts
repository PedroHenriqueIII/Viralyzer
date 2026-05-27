import Fastify from "fastify"
import cors from "@fastify/cors"
import jwt from "@fastify/jwt"
import rateLimit from "@fastify/rate-limit"
import Anthropic from "@anthropic-ai/sdk"
import { decryptToken } from "@viralyzer/crypto"
import { env } from "./config/env.js"
import { prisma } from "@viralyzer/database"
import { buildSystemPrompt, TOOL_DEFINITIONS } from "./tools/prompt.js"
import { executeTool } from "./tools/executor.js"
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

function extractToolUse(content: any[]): ToolCall[] {
  return content
    .filter((block) => block.type === "tool_use")
    .map((block) => ({ id: block.id, name: block.name, input: block.input as Record<string, unknown> }))
}

function extractText(content: any[]): string | null {
  return content.find((block) => block.type === "text")?.text ?? null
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
  | { provider: "CLAUDE"; apiKey: string; model: string; name: string }
  | { provider: "OPENAI"; apiKey: string; model: string; name: string }
  | { provider: "CUSTOM"; apiKey: string; model: string; baseUrl: string; name: string }
  | { provider: "DEV"; model: string; name: string }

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
  if (input.llmIntegrationId) {
    const integration = await prisma.llmIntegration.findFirst({
      where: {
        id: input.llmIntegrationId,
        organizationId: input.organizationId,
        workspaceId: input.workspaceId,
        isActive: true,
      },
    })
    if (!integration) {
      throw new AppError(404, "LLM_NOT_FOUND", "Modelo de IA nao encontrado")
    }
    const apiKey = decryptToken(integration.apiKeyEncrypted)
    if (integration.provider === "CUSTOM") {
      if (!integration.baseUrl) throw new AppError(400, "LLM_BASE_URL_MISSING", "Base URL do modelo custom nao configurada")
      return {
        provider: "CUSTOM",
        apiKey,
        model: integration.model,
        baseUrl: integration.baseUrl,
        name: integration.name,
      }
    }
    return {
      provider: integration.provider,
      apiKey,
      model: integration.model,
      name: integration.name,
    } as RuntimeLlm
  }

  if (isExternalAnthropicEnabled()) {
    return { provider: "CLAUDE", apiKey: env.ANTHROPIC_API_KEY, model: env.ANTHROPIC_MODEL, name: "Viralyzer AI" }
  }

  return { provider: "DEV", model: "dev", name: "Viralyzer AI dev" }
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
  return (payload.choices?.[0]?.message ?? { role: "assistant", content: "" }) as OpenAiMessage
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
  Body: { organizationId?: string; workspaceId: string; userId: string; message?: string; content?: string; llmIntegrationId?: string | null }
}>("/conversations/:id/messages", async (request, reply) => {
  const authResult = await authenticate(request, reply)
  if (authResult) return authResult

  const { id: conversationId } = request.params
  const { workspaceId, userId, llmIntegrationId } = request.body
  const message = request.body.message ?? request.body.content ?? ""
  const organizationId = request.body.organizationId ?? (request as any).user.organizationId
  const wantsSse = String(request.headers.accept ?? "").includes("text/event-stream")
  metrics.messages += 1

  if (!message?.trim()) return Errors.BadRequest("EMPTY_MESSAGE", "Mensagem vazia")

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

  await prisma.agentMessage.create({
    data: { conversationId, role: "USER", content: { text: message } },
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
    content: typeof msg.content === "string" ? msg.content : (msg.content as any)?.text ?? JSON.stringify(msg.content),
  }))
  claudeMessages.push({ role: "user", content: message })

  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    include: { instagramAccount: { include: { brandProfile: true } } },
  })
  const systemPrompt = buildSystemPrompt(workspace ?? undefined)
  const tools = TOOL_DEFINITIONS
  const runtimeLlm = await resolveRuntimeLlm({ llmIntegrationId, organizationId: conversation.organizationId, workspaceId })

  const anthropicClient = runtimeLlm.provider === "CLAUDE" ? new Anthropic({ apiKey: runtimeLlm.apiKey }) : null
  let toolResults: any[] = []
  let finalText = ""
  const toolContext = {
    organizationId: conversation.organizationId,
    workspaceId,
    instagramAccountId: workspace?.instagramAccount?.id ?? undefined,
    userId,
    coreServiceUrl: env.CORE_SERVICE_URL,
    accessToken: (request as any).accessToken,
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

    for (let round = 0; round < 3 && extractToolUse(currentContent).length > 0; round++) {
      const toolCalls = extractToolUse(currentContent)
      const results = []

      for (const toolCall of toolCalls) {
        metrics.toolCalls += 1
        const result = await executeTool(toolCall.name, toolCall.input, toolContext, createCoreClient)
        results.push(result)
      }

      toolResults = [...toolResults, ...toolCalls.map((toolCall, index) => ({
        toolName: toolCall.name,
        input: toolCall.input,
        output: results[index],
      }))]

      claudeMessages.push({ role: "assistant", content: currentContent } as any)
      claudeMessages.push({
        role: "user",
        content: results.map((result: any, index) => ({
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
    }
  } else if (runtimeLlm.provider === "OPENAI" || runtimeLlm.provider === "CUSTOM") {
    const openAiMessages: OpenAiMessage[] = [
      { role: "system", content: systemPrompt },
      ...claudeMessages.map((msg) => ({
        role: msg.role as "user" | "assistant",
        content: typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content),
      })),
    ]
    const openAiTools = toOpenAiTools(tools)
    let assistantMessage = await runOpenAiCompatible({
      apiKey: runtimeLlm.apiKey,
      baseUrl: runtimeLlm.provider === "OPENAI" ? "https://api.openai.com/v1" : runtimeLlm.baseUrl,
      model: runtimeLlm.model,
      messages: openAiMessages,
      tools: openAiTools,
    })
    finalText = typeof assistantMessage.content === "string" ? assistantMessage.content : ""

    for (let round = 0; round < 3 && assistantMessage.tool_calls?.length; round++) {
      const toolCalls = assistantMessage.tool_calls
      const results = []

      for (const toolCall of toolCalls) {
        metrics.toolCalls += 1
        const input = parseToolArguments(toolCall.function.arguments)
        const result = await executeTool(toolCall.function.name, input, toolContext, createCoreClient)
        results.push({ toolCall, input, result })
      }

      toolResults = [...toolResults, ...results.map(({ toolCall, input, result }) => ({
        toolName: toolCall.function.name,
        input,
        output: result,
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
          content: JSON.stringify(item.result),
        })
      }

      assistantMessage = await runOpenAiCompatible({
        apiKey: runtimeLlm.apiKey,
        baseUrl: runtimeLlm.provider === "OPENAI" ? "https://api.openai.com/v1" : runtimeLlm.baseUrl,
        model: runtimeLlm.model,
        messages: openAiMessages,
        tools: openAiTools,
      })
      finalText = typeof assistantMessage.content === "string" ? assistantMessage.content : finalText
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
    include: { messages: { orderBy: { createdAt: "asc" } } },
  })
  if (!conv) return Errors.NotFound("CONV_NOT_FOUND", "Conversa nao encontrada")
  if (conv.userId !== (request as any).user.sub) return Errors.Forbidden("FORBIDDEN", "Acesso negado")
  return { data: conv }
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
