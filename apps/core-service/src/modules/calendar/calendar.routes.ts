import type { FastifyInstance } from "fastify"
import type { Prisma } from "@prisma/client"

export default async function calendarRoutes(fastify: FastifyInstance) {
  fastify.get("/calendar", async (request, reply) => {
    const { organizationId } = request as any
    const query = request.query as any
    const { workspaceId, startDate, endDate, status, contentType } = query

    const where: Prisma.PostWhereInput = {
      organizationId,
      ...(workspaceId ? { instagramAccount: { workspaceId } } : {}),
      ...(status ? { status: { in: status.split(",") } } : {}),
      ...(contentType ? { contentType: { in: contentType.split(",") } } : {}),
      ...(startDate
        ? { scheduledAt: { gte: new Date(startDate), ...(endDate ? { lte: new Date(endDate) } : {}) } }
        : {}),
    }

    const posts = await fastify.prisma.post.findMany({
      where,
      include: { instagramAccount: { select: { id: true, username: true, displayName: true, profilePictureUrl: true } } },
      orderBy: { scheduledAt: "asc" },
    })
    return { data: posts }
  })

  fastify.get("/posts/due-for-publishing", async (request, reply) => {
    const { organizationId } = request as any
    const posts = await fastify.prisma.post.findMany({
      where: {
        organizationId,
        status: "SCHEDULED",
        scheduledAt: { lte: new Date() },
      },
      include: {
        instagramAccount: { select: { id: true, username: true, accessTokenEncrypted: true, tokenExpiresAt: true } },
      },
      orderBy: { scheduledAt: "asc" },
      take: 100,
    })
    return { data: posts }
  })
}