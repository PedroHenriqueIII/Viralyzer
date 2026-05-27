import type { FastifyInstance } from "fastify"
import { z } from "zod"

const createAccountSchema = z.object({
  username: z.string().min(1),
  displayName: z.string().min(1),
  externalAccountId: z.string().min(1),
  accessTokenEncrypted: z.string().min(1),
  tokenExpiresAt: z.coerce.date().optional(),
})
const updateAccountSchema = z.object({
  username: z.string().min(1).optional(),
  displayName: z.string().optional(),
  profilePictureUrl: z.string().url().optional(),
  tokenExpiresAt: z.coerce.date().optional(),
  status: z.enum(["ACTIVE", "TOKEN_EXPIRING_SOON", "TOKEN_EXPIRED", "DISCONNECTED"]).optional(),
})

function canAdmin(request: any) {
  return ["OWNER", "ADMIN"].includes(request.userRole)
}

function forbidden(reply: any) {
  return reply.status(403).send({ error: { code: "FORBIDDEN", message: "Permissao insuficiente" } })
}

const planAccountLimits: Record<string, number> = {
  STARTER: 1,
  PRO: 5,
  AGENCY: 20,
}

export default async function instagramAccountsRoutes(fastify: FastifyInstance) {
  fastify.get("/workspaces/:workspaceId/instagram-accounts", async (request, reply) => {
    const { workspaceId } = request.params as { workspaceId: string }
    const { organizationId } = request as any
    const workspace = await fastify.prisma.workspace.findFirst({
      where: { id: workspaceId, organizationId },
      select: { id: true },
    })
    if (!workspace) {
      return reply.status(404).send({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace não encontrado" } })
    }
    const accounts = await fastify.prisma.instagramAccount.findMany({
      where: { workspaceId, organizationId },
      include: { brandProfile: true },
    })
    return { data: accounts }
  })

  fastify.post("/workspaces/:workspaceId/instagram-accounts", async (request, reply) => {
    if (!canAdmin(request)) return forbidden(reply)
    const { workspaceId } = request.params as { workspaceId: string }
    const { organizationId } = request as any
    const body = createAccountSchema.parse(request.body)
    const workspace = await fastify.prisma.workspace.findFirst({
      where: { id: workspaceId, organizationId },
      select: { id: true },
    })
    if (!workspace) {
      return reply.status(404).send({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace não encontrado" } })
    }
    const org = await fastify.prisma.organization.findUnique({
      where: { id: organizationId },
      include: { workspaces: { include: { instagramAccount: true } } },
    })
    const totalAccounts = org?.workspaces.filter((item) => item.instagramAccount).length ?? 0
    const limit = planAccountLimits[org?.plan ?? "STARTER"] ?? 1
    if (totalAccounts >= limit) {
      return reply.status(402).send({ error: { code: "PLAN_LIMIT_REACHED", message: "Limite de contas do plano atingido" } })
    }

    const account = await fastify.prisma.instagramAccount.create({
      data: {
        ...body,
        workspaceId,
        organizationId,
      },
    } as any)
    return { data: account }
  })

  fastify.get("/instagram-accounts/:id", async (request, reply) => {
    const { id } = request.params as { id: string }
    const { organizationId } = request as any
    const account = await fastify.prisma.instagramAccount.findFirst({
      where: { id, organizationId },
      include: { brandProfile: true, workspace: true },
    })
    if (!account) {
      return reply.status(404).send({ error: { code: "ACCOUNT_NOT_FOUND", message: "Conta de Instagram nao encontrada" } })
    }
    return { data: account }
  })

  fastify.patch("/instagram-accounts/:id", async (request, reply) => {
    if (!canAdmin(request)) return forbidden(reply)
    const { id } = request.params as { id: string }
    const { organizationId } = request as any
    const body = updateAccountSchema.parse(request.body)
    const updated = await fastify.prisma.instagramAccount.updateMany({
      where: { id, organizationId },
      data: body,
    })
    if (updated.count === 0) {
      return reply.status(404).send({ error: { code: "ACCOUNT_NOT_FOUND", message: "Conta de Instagram nao encontrada" } })
    }
    const account = await fastify.prisma.instagramAccount.findUnique({ where: { id } })
    return { data: account }
  })

  fastify.delete("/instagram-accounts/:id", async (request, reply) => {
    if (!canAdmin(request)) return forbidden(reply)
    const { id } = request.params as { id: string }
    const { organizationId } = request as any
    await fastify.prisma.instagramAccount.deleteMany({ where: { id, organizationId } })
    return { data: { success: true } }
  })
}
