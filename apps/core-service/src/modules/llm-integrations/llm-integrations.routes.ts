import type { FastifyInstance } from "fastify"
import { z } from "zod"
import { decryptToken, encryptToken } from "@viralyzer/crypto"

const MAX_LLM_INTEGRATIONS = 5

const providerSchema = z.enum(["CLAUDE", "ANTHROPIC", "OPENAI", "OPENAI_COMPATIBLE", "GROQ", "CUSTOM"])
const apiFormatSchema = z.enum(["OPENAI_CHAT_COMPLETIONS", "OPENAI_RESPONSES", "OPENAI_IMAGES", "OPENAI_VIDEOS", "ANTHROPIC_MESSAGES", "CUSTOM"])

const capabilitySchema = {
  supportsChat: z.boolean().optional(),
  supportsToolCalling: z.boolean().optional(),
  supportsStructuredOutput: z.boolean().optional(),
  supportsVisionInput: z.boolean().optional(),
  supportsImageGeneration: z.boolean().optional(),
  supportsImageEditing: z.boolean().optional(),
  supportsVideoGeneration: z.boolean().optional(),
  supportsAudioTranscription: z.boolean().optional(),
  supportsEmbeddings: z.boolean().optional(),
}

const createLlmIntegrationSchema = z.object({
  provider: providerSchema,
  apiFormat: apiFormatSchema.optional(),
  name: z.string().trim().min(1).max(80),
  apiKey: z.string().trim().min(1),
  baseUrl: z.string().trim().url().optional(),
  model: z.string().trim().min(1).max(160),
  chatEndpoint: z.string().trim().url().optional(),
  imageEndpoint: z.string().trim().url().optional(),
  videoEndpoint: z.string().trim().url().optional(),
  ...capabilitySchema,
})

const updateLlmIntegrationSchema = createLlmIntegrationSchema.partial()

const workspaceSettingsSchema = z.object({
  conversationModelIntegrationId: z.string().nullable().optional(),
  referenceAnalysisModelIntegrationId: z.string().nullable().optional(),
  imageGenerationModelIntegrationId: z.string().nullable().optional(),
  videoGenerationModelIntegrationId: z.string().nullable().optional(),
  visionAnalysisModelIntegrationId: z.string().nullable().optional(),
  embeddingModelIntegrationId: z.string().nullable().optional(),
})

function canManage(request: any) {
  return ["OWNER", "ADMIN"].includes(request.userRole)
}

function forbidden(reply: any) {
  return reply.status(403).send({ error: { code: "FORBIDDEN", message: "Permissao insuficiente" } })
}

function defaultApiFormat(provider: string, capabilities: Record<string, unknown>) {
  if (provider === "CLAUDE" || provider === "ANTHROPIC") return "ANTHROPIC_MESSAGES"
  if (capabilities.supportsImageGeneration) return "OPENAI_IMAGES"
  if (capabilities.supportsVideoGeneration) return "OPENAI_VIDEOS"
  return "OPENAI_CHAT_COMPLETIONS"
}

function defaultCapabilities(provider: string, input: Record<string, unknown>) {
  const isChatProvider = ["CLAUDE", "ANTHROPIC", "OPENAI", "OPENAI_COMPATIBLE", "GROQ", "CUSTOM"].includes(provider)
  return {
    supportsChat: typeof input.supportsChat === "boolean" ? input.supportsChat : isChatProvider,
    supportsToolCalling: typeof input.supportsToolCalling === "boolean" ? input.supportsToolCalling : ["CLAUDE", "ANTHROPIC", "OPENAI", "OPENAI_COMPATIBLE", "CUSTOM"].includes(provider),
    supportsStructuredOutput: typeof input.supportsStructuredOutput === "boolean" ? input.supportsStructuredOutput : ["OPENAI", "OPENAI_COMPATIBLE", "CUSTOM"].includes(provider),
    supportsVisionInput: typeof input.supportsVisionInput === "boolean" ? input.supportsVisionInput : false,
    supportsImageGeneration: typeof input.supportsImageGeneration === "boolean" ? input.supportsImageGeneration : false,
    supportsImageEditing: typeof input.supportsImageEditing === "boolean" ? input.supportsImageEditing : false,
    supportsVideoGeneration: typeof input.supportsVideoGeneration === "boolean" ? input.supportsVideoGeneration : false,
    supportsAudioTranscription: typeof input.supportsAudioTranscription === "boolean" ? input.supportsAudioTranscription : false,
    supportsEmbeddings: typeof input.supportsEmbeddings === "boolean" ? input.supportsEmbeddings : false,
  }
}

function baseUrlForProvider(provider: string, baseUrl?: string | null) {
  if (baseUrl) return baseUrl.replace(/\/+$/, "")
  if (provider === "OPENAI") return "https://api.openai.com/v1"
  if (provider === "GROQ") return "https://api.groq.com/openai/v1"
  return undefined
}

function serializeLlmIntegration(integration: any) {
  return {
    id: integration.id,
    provider: integration.provider,
    apiFormat: integration.apiFormat,
    name: integration.name,
    baseUrl: integration.baseUrl,
    model: integration.model,
    supportsChat: integration.supportsChat,
    supportsToolCalling: integration.supportsToolCalling,
    supportsStructuredOutput: integration.supportsStructuredOutput,
    supportsVisionInput: integration.supportsVisionInput,
    supportsImageGeneration: integration.supportsImageGeneration,
    supportsImageEditing: integration.supportsImageEditing,
    supportsVideoGeneration: integration.supportsVideoGeneration,
    supportsAudioTranscription: integration.supportsAudioTranscription,
    supportsEmbeddings: integration.supportsEmbeddings,
    chatEndpoint: integration.chatEndpoint,
    imageEndpoint: integration.imageEndpoint,
    videoEndpoint: integration.videoEndpoint,
    isActive: integration.isActive,
    lastTestStatus: integration.lastTestStatus,
    lastTestError: integration.lastTestError,
    lastTestedAt: integration.lastTestedAt,
    apiKeyMasked: "••••••••",
    createdAt: integration.createdAt,
    updatedAt: integration.updatedAt,
  }
}

function serializeSettings(settings: any) {
  return {
    id: settings?.id ?? null,
    workspaceId: settings?.workspaceId ?? null,
    conversationModelIntegrationId: settings?.conversationModelIntegrationId ?? null,
    referenceAnalysisModelIntegrationId: settings?.referenceAnalysisModelIntegrationId ?? null,
    imageGenerationModelIntegrationId: settings?.imageGenerationModelIntegrationId ?? null,
    videoGenerationModelIntegrationId: settings?.videoGenerationModelIntegrationId ?? null,
    visionAnalysisModelIntegrationId: settings?.visionAnalysisModelIntegrationId ?? null,
    embeddingModelIntegrationId: settings?.embeddingModelIntegrationId ?? null,
  }
}

async function ensureWorkspace(fastify: FastifyInstance, workspaceId: string, organizationId: string) {
  return fastify.prisma.workspace.findFirst({ where: { id: workspaceId, organizationId }, select: { id: true } })
}

async function validateSettingTarget(fastify: FastifyInstance, input: {
  id: string | null | undefined
  workspaceId: string
  organizationId: string
  capability: "supportsChat" | "supportsImageGeneration" | "supportsVideoGeneration" | "supportsVisionInput" | "supportsEmbeddings"
  label: string
}) {
  if (!input.id) return null
  const integration = await fastify.prisma.llmIntegration.findFirst({
    where: { id: input.id, workspaceId: input.workspaceId, organizationId: input.organizationId, isActive: true },
  })
  if (!integration) return { code: "MODEL_NOT_FOUND", message: `${input.label} nao encontrado neste workspace` }
  if (!(integration as any)[input.capability]) {
    return { code: "MODEL_CAPABILITY_MISMATCH", message: `${input.label} nao possui a capacidade necessaria` }
  }
  return null
}

async function testOpenAiCompatible(input: { integration: any; apiKey: string; operation: string }) {
  const baseUrl = baseUrlForProvider(input.integration.provider, input.integration.baseUrl)
  if (!baseUrl) throw new Error("Base URL obrigatoria para teste OpenAI-compatible")
  const endpoint = input.integration.chatEndpoint || `${baseUrl}/chat/completions`
  const body: Record<string, unknown> = {
    model: input.integration.model,
    messages: [{ role: "user", content: "Responda apenas ok." }],
    max_tokens: 8,
  }
  if (input.operation === "tool_calling") {
    body.tools = [{
      type: "function",
      function: {
        name: "ping",
        description: "Retorna ok",
        parameters: { type: "object", properties: {}, additionalProperties: false },
      },
    }]
    body.tool_choice = "auto"
  }
  if (input.operation === "structured_output") {
    body.response_format = { type: "json_object" }
    body.messages = [{ role: "user", content: "Retorne JSON valido: {\"ok\":true}" }]
  }
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${input.apiKey}` },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`)
  return response.json()
}

async function testImageGeneration(input: { integration: any; apiKey: string }) {
  const baseUrl = baseUrlForProvider(input.integration.provider, input.integration.baseUrl)
  const endpoint = input.integration.imageEndpoint || `${baseUrl}/images/generations`
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${input.apiKey}` },
    body: JSON.stringify({ model: input.integration.model, prompt: "small purple square icon", size: "1024x1024", n: 1 }),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`)
  return response.json()
}

async function testIntegrationCapability(integration: any, apiKey: string, operation: string) {
  if (operation === "image_generation") return testImageGeneration({ integration, apiKey })
  if (operation === "video_generation") {
    if (!integration.videoEndpoint && integration.provider !== "OPENAI") throw new Error("Endpoint de video nao configurado")
    return { ok: true, warning: "Endpoint de video configurado; teste completo deve ser executado com credenciais reais e custo aprovado." }
  }
  if (integration.provider === "CLAUDE" || integration.provider === "ANTHROPIC") {
    return { ok: true, warning: "Teste remoto Anthropic omitido no core-service; validado no uso pelo agent-service." }
  }
  return testOpenAiCompatible({ integration, apiKey, operation })
}

export default async function llmIntegrationsRoutes(fastify: FastifyInstance) {
  fastify.get("/workspaces/:workspaceId/llm-integrations", async (request, reply) => {
    const { workspaceId } = request.params as { workspaceId: string }
    const { organizationId } = request as any
    const workspace = await ensureWorkspace(fastify, workspaceId, organizationId)
    if (!workspace) return reply.status(404).send({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace nao encontrado" } })

    const integrations = await fastify.prisma.llmIntegration.findMany({
      where: { workspaceId, organizationId, isActive: true },
      orderBy: { createdAt: "desc" },
    })
    return { data: integrations.map(serializeLlmIntegration), meta: { limit: MAX_LLM_INTEGRATIONS, total: integrations.length } }
  })

  fastify.get("/integrations/ai-models", async (request) => {
    const { organizationId } = request as any
    const query = request.query as { workspaceId?: string }
    const integrations = await fastify.prisma.llmIntegration.findMany({
      where: { organizationId, ...(query.workspaceId ? { workspaceId: query.workspaceId } : {}), isActive: true },
      orderBy: { createdAt: "desc" },
    })
    return { data: integrations.map(serializeLlmIntegration), meta: { limit: MAX_LLM_INTEGRATIONS, total: integrations.length } }
  })

  fastify.post("/workspaces/:workspaceId/llm-integrations", async (request, reply) => {
    if (!canManage(request)) return forbidden(reply)
    const { workspaceId } = request.params as { workspaceId: string }
    return createIntegration(fastify, request, reply, workspaceId)
  })

  fastify.post("/integrations/ai-models", async (request, reply) => {
    if (!canManage(request)) return forbidden(reply)
    const workspaceId = (request.body as any)?.workspaceId
    if (!workspaceId) return reply.status(400).send({ error: { code: "WORKSPACE_REQUIRED", message: "workspaceId obrigatorio" } })
    return createIntegration(fastify, request, reply, workspaceId)
  })

  fastify.get("/llm-integrations/:id", async (request, reply) => {
    const { id } = request.params as { id: string }
    const { organizationId } = request as any
    const integration = await fastify.prisma.llmIntegration.findFirst({ where: { id, organizationId, isActive: true } })
    if (!integration) return reply.status(404).send({ error: { code: "LLM_NOT_FOUND", message: "Modelo de IA nao encontrado" } })
    return { data: serializeLlmIntegration(integration) }
  })

  fastify.patch("/llm-integrations/:id", async (request, reply) => updateIntegration(fastify, request, reply))
  fastify.patch("/integrations/ai-models/:id", async (request, reply) => updateIntegration(fastify, request, reply))
  fastify.delete("/llm-integrations/:id", async (request, reply) => deleteIntegration(fastify, request, reply))
  fastify.delete("/integrations/ai-models/:id", async (request, reply) => deleteIntegration(fastify, request, reply))
  fastify.post("/llm-integrations/:id/test", async (request, reply) => testIntegration(fastify, request, reply))
  fastify.post("/integrations/ai-models/:id/test", async (request, reply) => testIntegration(fastify, request, reply))

  fastify.get("/workspaces/:workspaceId/ai-model-settings", async (request, reply) => {
    const { workspaceId } = request.params as { workspaceId: string }
    const { organizationId } = request as any
    const workspace = await ensureWorkspace(fastify, workspaceId, organizationId)
    if (!workspace) return reply.status(404).send({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace nao encontrado" } })
    const settings = await fastify.prisma.workspaceAiModelSettings.findUnique({ where: { workspaceId } })
    return { data: serializeSettings(settings) }
  })

  fastify.patch("/workspaces/:workspaceId/ai-model-settings", async (request, reply) => {
    if (!canManage(request)) return forbidden(reply)
    const { workspaceId } = request.params as { workspaceId: string }
    const { organizationId } = request as any
    const parsed = workspaceSettingsSchema.safeParse(request.body)
    if (!parsed.success) return reply.status(400).send({ error: { code: "VALIDATION_ERROR", message: "Dados invalidos", details: parsed.error.flatten() } })
    const workspace = await ensureWorkspace(fastify, workspaceId, organizationId)
    if (!workspace) return reply.status(404).send({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace nao encontrado" } })

    const validations = [
      await validateSettingTarget(fastify, { id: parsed.data.conversationModelIntegrationId, workspaceId, organizationId, capability: "supportsChat", label: "Modelo principal" }),
      await validateSettingTarget(fastify, { id: parsed.data.referenceAnalysisModelIntegrationId, workspaceId, organizationId, capability: "supportsChat", label: "Modelo de analise de referencias" }),
      await validateSettingTarget(fastify, { id: parsed.data.imageGenerationModelIntegrationId, workspaceId, organizationId, capability: "supportsImageGeneration", label: "Modelo de imagem" }),
      await validateSettingTarget(fastify, { id: parsed.data.videoGenerationModelIntegrationId, workspaceId, organizationId, capability: "supportsVideoGeneration", label: "Modelo de video" }),
      await validateSettingTarget(fastify, { id: parsed.data.visionAnalysisModelIntegrationId, workspaceId, organizationId, capability: "supportsVisionInput", label: "Modelo de visao" }),
      await validateSettingTarget(fastify, { id: parsed.data.embeddingModelIntegrationId, workspaceId, organizationId, capability: "supportsEmbeddings", label: "Modelo de embeddings" }),
    ]
    const validationError = validations.find(Boolean)
    if (validationError) return reply.status(400).send({ error: validationError })

    const settings = await fastify.prisma.workspaceAiModelSettings.upsert({
      where: { workspaceId },
      create: { workspaceId, ...parsed.data },
      update: parsed.data,
    })
    return { data: serializeSettings(settings) }
  })
}

async function createIntegration(fastify: FastifyInstance, request: any, reply: any, workspaceId: string) {
  const { organizationId } = request as any
  const parsed = createLlmIntegrationSchema.safeParse(request.body)
  if (!parsed.success) return reply.status(400).send({ error: { code: "VALIDATION_ERROR", message: "Dados invalidos", details: parsed.error.flatten() } })
  const body = parsed.data
  const workspace = await ensureWorkspace(fastify, workspaceId, organizationId)
  if (!workspace) return reply.status(404).send({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace nao encontrado" } })

  const total = await fastify.prisma.llmIntegration.count({ where: { workspaceId, organizationId, isActive: true } })
  if (total >= MAX_LLM_INTEGRATIONS) {
    return reply.status(402).send({ error: { code: "LLM_LIMIT_REACHED", message: `Limite de ${MAX_LLM_INTEGRATIONS} modelos de IA atingido` } })
  }

  const capabilities = defaultCapabilities(body.provider, body)
  const integration = await fastify.prisma.llmIntegration.create({
    data: {
      organizationId,
      workspaceId,
      provider: body.provider,
      apiFormat: body.apiFormat ?? defaultApiFormat(body.provider, capabilities),
      name: body.name,
      apiKeyEncrypted: encryptToken(body.apiKey),
      baseUrl: body.baseUrl ?? baseUrlForProvider(body.provider),
      model: body.model,
      chatEndpoint: body.chatEndpoint,
      imageEndpoint: body.imageEndpoint,
      videoEndpoint: body.videoEndpoint,
      ...capabilities,
    } as any,
  })
  return reply.status(201).send({ data: serializeLlmIntegration(integration) })
}

async function updateIntegration(fastify: FastifyInstance, request: any, reply: any) {
  if (!canManage(request)) return forbidden(reply)
  const { id } = request.params as { id: string }
  const { organizationId } = request as any
  const parsed = updateLlmIntegrationSchema.safeParse(request.body)
  if (!parsed.success) return reply.status(400).send({ error: { code: "VALIDATION_ERROR", message: "Dados invalidos", details: parsed.error.flatten() } })
  const existing = await fastify.prisma.llmIntegration.findFirst({ where: { id, organizationId, isActive: true } })
  if (!existing) return reply.status(404).send({ error: { code: "LLM_NOT_FOUND", message: "Modelo de IA nao encontrado" } })
  const body = parsed.data
  const provider = body.provider ?? existing.provider
  const capabilityInput = { ...existing, ...body }
  const capabilities = defaultCapabilities(provider, capabilityInput)
  const updated = await fastify.prisma.llmIntegration.update({
    where: { id },
    data: {
      ...(body.provider ? { provider: body.provider } : {}),
      ...(body.apiFormat ? { apiFormat: body.apiFormat } : {}),
      ...(body.name ? { name: body.name } : {}),
      ...(body.apiKey ? { apiKeyEncrypted: encryptToken(body.apiKey) } : {}),
      ...(body.model ? { model: body.model } : {}),
      ...(body.baseUrl !== undefined ? { baseUrl: body.baseUrl || null } : {}),
      ...(body.chatEndpoint !== undefined ? { chatEndpoint: body.chatEndpoint || null } : {}),
      ...(body.imageEndpoint !== undefined ? { imageEndpoint: body.imageEndpoint || null } : {}),
      ...(body.videoEndpoint !== undefined ? { videoEndpoint: body.videoEndpoint || null } : {}),
      ...capabilities,
    },
  })
  return { data: serializeLlmIntegration(updated) }
}

async function deleteIntegration(fastify: FastifyInstance, request: any, reply: any) {
  if (!canManage(request)) return forbidden(reply)
  const { id } = request.params as { id: string }
  const { organizationId } = request as any
  const updated = await fastify.prisma.llmIntegration.updateMany({ where: { id, organizationId }, data: { isActive: false } })
  if (updated.count === 0) return reply.status(404).send({ error: { code: "LLM_NOT_FOUND", message: "Modelo de IA nao encontrado" } })
  return { data: { success: true } }
}

async function testIntegration(fastify: FastifyInstance, request: any, reply: any) {
  if (!canManage(request)) return forbidden(reply)
  const { id } = request.params as { id: string }
  const { organizationId, user } = request as any
  const integration = await fastify.prisma.llmIntegration.findFirst({ where: { id, organizationId, isActive: true } })
  if (!integration) return reply.status(404).send({ error: { code: "LLM_NOT_FOUND", message: "Modelo de IA nao encontrado" } })
  const operations = [
    integration.supportsChat ? "chat" : null,
    integration.supportsToolCalling ? "tool_calling" : null,
    integration.supportsStructuredOutput ? "structured_output" : null,
    integration.supportsImageGeneration ? "image_generation" : null,
    integration.supportsVideoGeneration ? "video_generation" : null,
  ].filter(Boolean) as string[]

  const apiKey = decryptToken(integration.apiKeyEncrypted)
  const results: Array<{ operation: string; status: string; error?: string }> = []
  for (const operation of operations.length ? operations : ["chat"]) {
    try {
      await testIntegrationCapability(integration, apiKey, operation)
      results.push({ operation, status: "success" })
    } catch (error) {
      results.push({ operation, status: "failed", error: error instanceof Error ? error.message : "Falha no teste" })
    }
  }
  const failed = results.find((item) => item.status === "failed")
  const updated = await fastify.prisma.llmIntegration.update({
    where: { id },
    data: {
      lastTestStatus: failed ? "failed" : "success",
      lastTestError: failed?.error ?? null,
      lastTestedAt: new Date(),
    },
  })
  await fastify.prisma.aiModelUsageLog.create({
    data: {
      workspaceId: integration.workspaceId,
      userId: user?.sub,
      integrationId: integration.id,
      provider: integration.provider,
      model: integration.model,
      operation: "integration_test",
      inputJson: { operations },
      outputJson: { results },
      status: failed ? "failed" : "success",
      errorMessage: failed?.error,
    },
  })
  return { data: { integration: serializeLlmIntegration(updated), results } }
}
