import type { FastifyInstance } from "fastify"
import { z } from "zod"
import { encryptToken } from "@viralyzer/crypto"

const MAX_LLM_INTEGRATIONS = 5

const providerModels = {
  CLAUDE: ["claude-sonnet-4.5", "claude-3.5-sonnet-latest", "claude-3.5-haiku-latest", "claude-opus-4.5"],
  OPENAI: ["gpt-4o", "gpt-4o-mini", "o1-preview"],
} as const

const createLlmIntegrationSchema = z.object({
  provider: z.enum(["CLAUDE", "OPENAI", "CUSTOM"]),
  name: z.string().trim().min(1).max(80),
  apiKey: z.string().trim().min(1),
  baseUrl: z.string().trim().url().optional(),
  model: z.string().trim().min(1).max(120),
})
const updateLlmIntegrationSchema = createLlmIntegrationSchema.partial()

function canManage(request: any) {
  return ["OWNER", "ADMIN"].includes(request.userRole)
}

function forbidden(reply: any) {
  return reply.status(403).send({ error: { code: "FORBIDDEN", message: "Permissao insuficiente" } })
}

function serializeLlmIntegration(integration: {
  id: string
  provider: string
  name: string
  baseUrl: string | null
  model: string
  isActive: boolean
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: integration.id,
    provider: integration.provider,
    name: integration.name,
    baseUrl: integration.baseUrl,
    model: integration.model,
    isActive: integration.isActive,
    apiKeyMasked: "••••••••",
    createdAt: integration.createdAt,
    updatedAt: integration.updatedAt,
  }
}

function validateProviderConfig(body: {
  provider?: "CLAUDE" | "OPENAI" | "CUSTOM"
  model?: string
  baseUrl?: string
}, existing?: { provider: string; model: string; baseUrl: string | null }) {
  const provider = body.provider ?? existing?.provider
  const model = body.model ?? existing?.model
  const baseUrl = body.baseUrl ?? existing?.baseUrl ?? undefined

  if (provider === "CLAUDE" && model && !providerModels.CLAUDE.includes(model as any)) {
    return { code: "INVALID_MODEL", message: "Modelo Claude nao permitido" }
  }
  if (provider === "OPENAI" && model && !providerModels.OPENAI.includes(model as any)) {
    return { code: "INVALID_MODEL", message: "Modelo OpenAI nao permitido" }
  }
  if (provider === "CUSTOM" && !baseUrl) {
    return { code: "BASE_URL_REQUIRED", message: "Base URL e obrigatoria para provider custom" }
  }
  return null
}

export default async function llmIntegrationsRoutes(fastify: FastifyInstance) {
  fastify.get("/workspaces/:workspaceId/llm-integrations", async (request, reply) => {
    const { workspaceId } = request.params as { workspaceId: string }
    const { organizationId } = request as any

    const workspace = await fastify.prisma.workspace.findFirst({
      where: { id: workspaceId, organizationId },
      select: { id: true },
    })
    if (!workspace) {
      return reply.status(404).send({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace nao encontrado" } })
    }

    const integrations = await fastify.prisma.llmIntegration.findMany({
      where: { workspaceId, organizationId, isActive: true },
      orderBy: { createdAt: "desc" },
    })

    return {
      data: integrations.map(serializeLlmIntegration),
      meta: { limit: MAX_LLM_INTEGRATIONS, total: integrations.length },
    }
  })

  fastify.post("/workspaces/:workspaceId/llm-integrations", async (request, reply) => {
    if (!canManage(request)) return forbidden(reply)

    const { workspaceId } = request.params as { workspaceId: string }
    const { organizationId } = request as any
    const parsed = createLlmIntegrationSchema.safeParse(request.body)
    if (!parsed.success) {
      return reply.status(400).send({
        error: { code: "VALIDATION_ERROR", message: "Dados invalidos", details: parsed.error.flatten() },
      })
    }

    const body = parsed.data
    const providerError = validateProviderConfig(body)
    if (providerError) return reply.status(400).send({ error: providerError })

    const workspace = await fastify.prisma.workspace.findFirst({
      where: { id: workspaceId, organizationId },
      select: { id: true },
    })
    if (!workspace) {
      return reply.status(404).send({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace nao encontrado" } })
    }

    const total = await fastify.prisma.llmIntegration.count({
      where: { workspaceId, organizationId, isActive: true },
    })
    if (total >= MAX_LLM_INTEGRATIONS) {
      return reply.status(402).send({
        error: {
          code: "LLM_LIMIT_REACHED",
          message: `Limite de ${MAX_LLM_INTEGRATIONS} modelos de IA atingido`,
        },
      })
    }

    const integration = await fastify.prisma.llmIntegration.create({
      data: {
        organizationId,
        workspaceId,
        provider: body.provider,
        name: body.name,
        apiKeyEncrypted: encryptToken(body.apiKey),
        baseUrl: body.provider === "CUSTOM" ? body.baseUrl : null,
        model: body.model,
      },
    })

    return reply.status(201).send({ data: serializeLlmIntegration(integration) })
  })

  fastify.get("/llm-integrations/:id", async (request, reply) => {
    const { id } = request.params as { id: string }
    const { organizationId } = request as any

    const integration = await fastify.prisma.llmIntegration.findFirst({
      where: { id, organizationId, isActive: true },
    })
    if (!integration) {
      return reply.status(404).send({ error: { code: "LLM_NOT_FOUND", message: "Modelo de IA nao encontrado" } })
    }

    return { data: serializeLlmIntegration(integration) }
  })

  fastify.patch("/llm-integrations/:id", async (request, reply) => {
    if (!canManage(request)) return forbidden(reply)

    const { id } = request.params as { id: string }
    const { organizationId } = request as any
    const parsed = updateLlmIntegrationSchema.safeParse(request.body)
    if (!parsed.success) {
      return reply.status(400).send({
        error: { code: "VALIDATION_ERROR", message: "Dados invalidos", details: parsed.error.flatten() },
      })
    }

    const existing = await fastify.prisma.llmIntegration.findFirst({
      where: { id, organizationId, isActive: true },
    })
    if (!existing) {
      return reply.status(404).send({ error: { code: "LLM_NOT_FOUND", message: "Modelo de IA nao encontrado" } })
    }

    const providerError = validateProviderConfig(parsed.data, existing)
    if (providerError) return reply.status(400).send({ error: providerError })

    const updated = await fastify.prisma.llmIntegration.update({
      where: { id },
      data: {
        ...(parsed.data.provider ? { provider: parsed.data.provider } : {}),
        ...(parsed.data.name ? { name: parsed.data.name } : {}),
        ...(parsed.data.apiKey ? { apiKeyEncrypted: encryptToken(parsed.data.apiKey) } : {}),
        ...(parsed.data.model ? { model: parsed.data.model } : {}),
        ...(parsed.data.provider === "CUSTOM" || existing.provider === "CUSTOM" ? { baseUrl: parsed.data.baseUrl ?? existing.baseUrl } : {}),
        ...(parsed.data.provider && parsed.data.provider !== "CUSTOM" ? { baseUrl: null } : {}),
      },
    })

    return { data: serializeLlmIntegration(updated) }
  })

  fastify.delete("/llm-integrations/:id", async (request, reply) => {
    if (!canManage(request)) return forbidden(reply)

    const { id } = request.params as { id: string }
    const { organizationId } = request as any

    const updated = await fastify.prisma.llmIntegration.updateMany({
      where: { id, organizationId },
      data: { isActive: false },
    })
    if (updated.count === 0) {
      return reply.status(404).send({ error: { code: "LLM_NOT_FOUND", message: "Modelo de IA nao encontrado" } })
    }

    return { data: { success: true } }
  })
}
