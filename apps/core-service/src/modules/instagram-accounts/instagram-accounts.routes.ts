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
  displayName: z.string().optional(),
  profilePictureUrl: z.string().url().optional(),
  status: z.enum(["ACTIVE", "TOKEN_EXPIRING_SOON", "TOKEN_EXPIRED", "DISCONNECTED"]).optional(),
})

export default async function instagramAccountsRoutes(fastify: FastifyInstance) {
  fastify.get("/workspaces/:workspaceId/instagram-accounts", async (request, reply) => {
    const { workspaceId } = request.params as { workspaceId: string }
    const { organizationId } = request as any
    const accounts = await fastify.prisma.instagramAccount.findMany({
      where: { workspaceId, organizationId },
      include: { brandProfile: true },
    })
    return { data: accounts }
  })

  fastify.post("/workspaces/:workspaceId/instagram-accounts", async (request, reply) => {
    const { workspaceId } = request.params as { workspaceId: string }
    const { organizationId } = request as any
    const body = createAccountSchema.parse(request.body)
    const account = await fastify.prisma.instagramAccount.create({
      data: {
        ...body,
        workspaceId,
        organizationId,
      },
    } as any)
    return { data: account }
  })

  fastify.delete("/instagram-accounts/:id", async (request, reply) => {
    const { id } = request.params as { id: string }
    const { organizationId } = request as any
    await fastify.prisma.instagramAccount.deleteMany({ where: { id, organizationId } })
    return { data: { success: true } }
  })
}
