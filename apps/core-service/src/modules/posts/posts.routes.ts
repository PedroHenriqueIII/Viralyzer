import type { FastifyInstance } from "fastify"
import type { Prisma } from "@prisma/client"
import { z } from "zod"

const createPostSchema = z.object({
  instagramAccountId: z.string().min(1),
  title: z.string().optional(),
  contentType: z.enum(["IMAGE", "CAROUSEL", "REELS", "STORY"]),
  caption: z.string().optional(),
  hashtags: z.array(z.string()).default([]),
  mentions: z.array(z.string()).default([]),
  location: z.string().optional(),
  mediaUrls: z.array(z.string()).default([]),
  briefing: z.string().optional(),
  callToAction: z.string().optional(),
  objective: z.string().optional(),
})

const updatePostSchema = z.object({
  caption: z.string().optional(),
  hashtags: z.array(z.string()).optional(),
  mentions: z.array(z.string()).optional(),
  location: z.string().optional(),
  mediaUrls: z.array(z.string()).optional(),
  status: z.enum(["DRAFT", "PENDING_REVIEW", "APPROVED", "SCHEDULED", "PUBLISHING", "PUBLISHED", "FAILED", "CANCELLED", "ARCHIVED"]).optional(),
  scheduledAt: z.coerce.date().optional(),
  failureReason: z.string().optional(),
  approvedById: z.string().optional(),
  approvedAt: z.coerce.date().optional(),
})

const listPostsQuerySchema = z.object({
  account_id: z.string().optional(),
  status: z.string().optional(),
  start_date: z.coerce.date().optional(),
  end_date: z.coerce.date().optional(),
  content_type: z.string().optional(),
  limit: z.coerce.number().optional(),
  offset: z.coerce.number().optional(),
})

export default async function postsRoutes(fastify: FastifyInstance) {
  fastify.get("/posts", async (request, reply) => {
    const { organizationId } = request as any
    const query = listPostsQuerySchema.safeParse(request.query)
    if (!query.success) {
      return reply.status(400).send({ error: { code: "VALIDATION_ERROR", message: query.error.message } })
    }
    const { account_id, status, start_date, end_date, content_type, limit = 20, offset = 0 } = query.data

    const where: Prisma.PostWhereInput = {
      organizationId,
      ...(account_id ? { instagramAccountId: account_id } : {}),
      ...(status ? { status: { in: status.split(",") as any } } : {}),
      ...(content_type ? { contentType: { in: content_type.split(",") as any } } : {}),
      ...(start_date ? { scheduledAt: { gte: start_date } } : {}),
      ...(end_date ? { scheduledAt: { ...(start_date ? { lte: end_date } : { lte: end_date }) } } : {}),
    }

    const [data, total] = await Promise.all([
      fastify.prisma.post.findMany({ where, skip: offset, take: limit, orderBy: { createdAt: "desc" } }),
      fastify.prisma.post.count({ where }),
    ])

    return { data, meta: { page: Math.floor(offset / limit) + 1, limit, total } }
  })

  fastify.get("/posts/:postId", async (request, reply) => {
    const { postId } = request.params as { postId: string }
    const { organizationId } = request as any

    const post = await fastify.prisma.post.findFirst({
      where: { id: postId, organizationId },
      include: {
        versions: { orderBy: { createdAt: "desc" }, take: 5 },
        references: true,
        publishLogs: { orderBy: { attemptedAt: "desc" }, take: 3 },
        comments: true,
        instagramAccount: { select: { id: true, username: true, displayName: true } },
      },
    })

    if (!post) {
      return reply.status(404).send({ error: { code: "POST_NOT_FOUND", message: `Post ${postId} não encontrado` } })
    }
    return { data: post }
  })

  fastify.post("/posts", async (request, reply) => {
    const body = createPostSchema.parse(request.body)
    const { organizationId, user } = request as any

    const post = await fastify.prisma.post.create({
      data: {
        ...body,
        organizationId,
        createdById: user.sub,
        status: "DRAFT",
      },
      include: { instagramAccount: true },
    } as any)

    await fastify.prisma.postVersion.create({
      data: {
        postId: post.id,
        caption: post.caption,
        hashtags: post.hashtags,
        mentions: post.mentions,
        mediaUrls: post.mediaUrls,
        changedById: user.sub,
        changeReason: "Criação do post",
      },
    })

    return { data: post }
  })

  fastify.patch("/posts/:postId", async (request, reply) => {
    const body = updatePostSchema.parse(request.body)
    const { postId } = request.params as { postId: string }
    const { organizationId, user } = request as any

    const existing = await fastify.prisma.post.findFirst({ where: { id: postId, organizationId } })
    if (!existing) {
      return reply.status(404).send({ error: { code: "POST_NOT_FOUND", message: `Post ${postId} não encontrado` } })
    }

    const updated = await fastify.prisma.post.update({
      where: { id: postId },
      data: { ...body, ...(body.approvedById ? { approvedAt: new Date() } : {}) },
    })

    await fastify.prisma.postVersion.create({
      data: {
        postId,
        caption: body.caption ?? existing.caption ?? undefined,
        hashtags: body.hashtags ?? existing.hashtags,
        mentions: body.mentions ?? existing.mentions,
        mediaUrls: body.mediaUrls ?? existing.mediaUrls,
        changedById: user.sub,
        changeReason: "Atualização manual do post",
      },
    })

    return { data: updated }
  })

  fastify.delete("/posts/:postId", async (request, reply) => {
    const { postId } = request.params as { postId: string }
    const { organizationId } = request as any

    const post = await fastify.prisma.post.findFirst({ where: { id: postId, organizationId } })
    if (!post) {
      return reply.status(404).send({ error: { code: "POST_NOT_FOUND", message: `Post ${postId} não encontrado` } })
    }

    await fastify.prisma.postVersion.deleteMany({ where: { postId } })
    await fastify.prisma.postReference.deleteMany({ where: { postId } })
    await fastify.prisma.postComment.deleteMany({ where: { postId } })
    await fastify.prisma.publishLog.deleteMany({ where: { postId } })
    await fastify.prisma.post.delete({ where: { id: postId } })

    return { data: { success: true, message: "Post excluído" } }
  })

  fastify.post("/posts/:postId/schedule", async (request, reply) => {
    const { postId } = request.params as { postId: string }
    const { organizationId } = request as any
    const { scheduled_at } = request.body as { scheduled_at: string }
    const scheduledAt = new Date(scheduled_at)

    if (isNaN(scheduledAt.getTime())) {
      return reply.status(400).send({ error: { code: "INVALID_DATE", message: "Data de agendamento inválida" } })
    }

    const updated = await fastify.prisma.post.updateMany({
      where: { id: postId, organizationId },
      data: { status: "SCHEDULED", scheduledAt },
    })

    if (updated.count === 0) {
      return reply.status(404).send({ error: { code: "POST_NOT_FOUND", message: `Post ${postId} não encontrado` } })
    }
    const post = await fastify.prisma.post.findUnique({ where: { id: postId } })
    return { data: post }
  })

  fastify.delete("/posts/:postId/schedule", async (request, reply) => {
    const { postId } = request.params as { postId: string }
    const { organizationId } = request as any

    const updated = await fastify.prisma.post.updateMany({
      where: { id: postId, organizationId, status: "SCHEDULED" },
      data: { status: "DRAFT", scheduledAt: null },
    })

    if (updated.count === 0) {
      return reply.status(404).send({ error: { code: "POST_NOT_FOUND_OR_NOT_SCHEDULED", message: "Post não encontrado ou não está agendado" } })
    }
    const post = await fastify.prisma.post.findUnique({ where: { id: postId } })
    return { data: post }
  })

  fastify.post("/posts/:postId/approve", async (request, reply) => {
    const { postId } = request.params as { postId: string }
    const { organizationId, user } = request as any
    const now = new Date()

    const { count } = await fastify.prisma.post.updateMany({
      where: { id: postId, organizationId },
      data: { status: "APPROVED", approvedById: user.sub, approvedAt: now },
    })

    if (count === 0) {
      return reply.status(404).send({ error: { code: "POST_NOT_FOUND", message: `Post ${postId} não encontrado` } })
    }
    const post = await fastify.prisma.post.findUnique({ where: { id: postId } })
    return { data: post }
  })

  fastify.post("/posts/:postId/publish-now", async (request, reply) => {
    const { postId } = request.params as { postId: string }
    const { organizationId } = request as any

    const { count } = await fastify.prisma.post.updateMany({
      where: { id: postId, organizationId, status: { in: ["SCHEDULED", "APPROVED"] } },
      data: { status: "PUBLISHING" },
    })

    if (count === 0) {
      return reply.status(400).send({ error: { code: "POST_CANNOT_PUBLISH", message: "Post não encontrado ou não pode ser publicado" } })
    }
    const post = await fastify.prisma.post.findUnique({ where: { id: postId } })
    return { data: post }
  })

  fastify.get("/posts/:postId/versions", async (request, reply) => {
    const { postId } = request.params as { postId: string }
    const { organizationId } = request as any

    const versions = await fastify.prisma.postVersion.findMany({
      where: { postId, post: { organizationId } },
      include: { changedBy: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
    })
    return { data: versions }
  })

  fastify.get("/posts/:postId/references", async (request, reply) => {
    const { postId } = request.params as { postId: string }
    const { organizationId } = request as any
    const refs = await fastify.prisma.postReference.findMany({
      where: { postId, post: { organizationId } },
    })
    return { data: refs }
  })
}