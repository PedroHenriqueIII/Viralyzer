import type { FastifyInstance } from "fastify"
import { z } from "zod"

const createOrgSchema = z.object({
  name: z.string().min(1),
})

export default async function organizationsRoutes(fastify: FastifyInstance) {
  fastify.get("/organizations/me", async (request, reply) => {
    const { organizationId } = request as any
    const org = await fastify.prisma.organization.findUnique({
      where: { id: organizationId },
      include: {
        workspaces: { select: { id: true, name: true } },
        members: { select: { id: true, user: { select: { id: true, name: true, email: true } }, role: true } },
      },
    })
    return { data: org }
  })

  fastify.put("/organizations/:orgId", async (request, reply) => {
    const { orgId } = request.params as { orgId: string }
    const { organizationId } = request as any
    const body = createOrgSchema.parse(request.body)
    const existing = await fastify.prisma.organization.findUnique({ where: { id: organizationId } })
    if (!existing) {
      return reply.status(404).send({ error: { code: "ORG_NOT_FOUND", message: "Organização não encontrada" } })
    }
    await fastify.prisma.organization.update({
      where: { id: organizationId },
      data: { name: body.name },
    })
    return { data: { id: organizationId, ...body } }
  })

  fastify.get("/organizations/:orgId/workspaces", async (request, reply) => {
    const { organizationId } = request as any
    const workspaces = await fastify.prisma.workspace.findMany({
      where: { organizationId },
      include: { instagramAccount: true },
    })
    return { data: workspaces }
  })

  fastify.post("/organizations/:orgId/workspaces", async (request, reply) => {
    const { orgId } = request.params as { orgId: string }
    const { organizationId } = request as any
    const { name } = request.body as { name: string }
    const workspace = await fastify.prisma.workspace.create({
      data: { organizationId, name },
    })
    return { data: workspace }
  })
}
