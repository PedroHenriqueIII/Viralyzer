import type { FastifyInstance } from "fastify"
import type { Prisma } from "@prisma/client"
import { z } from "zod"
import { canRole, type MemberRole } from "@viralyzer/utils"
import {
  buildPostPublishPayload,
  enqueuePublishJob,
  loadPublishablePost,
  nextQueuedStatus,
  PublishQueueError,
  recordAudit,
  validatePostPublishPayload,
} from "./publish-flow.js"

const createPostSchema = z.object({
  instagramAccountId: z.string().min(1),
  title: z.string().optional(),
  contentType: z.enum(["IMAGE", "CAROUSEL", "REELS", "STORY"]),
  caption: z.string().optional(),
  hashtags: z.array(z.string()).default([]),
  mentions: z.array(z.string()).default([]),
  location: z.string().optional(),
  mediaUrls: z.array(z.string()).default([]),
  imagePrompt: z.string().optional(),
  videoPrompt: z.string().optional(),
  referenceBrief: z.any().optional(),
  briefing: z.string().optional(),
  callToAction: z.string().optional(),
  objective: z.string().optional(),
  scheduledAt: z.coerce.date().optional(),
})

const updatePostSchema = z.object({
  caption: z.string().optional(),
  hashtags: z.array(z.string()).optional(),
  mentions: z.array(z.string()).optional(),
  location: z.string().optional(),
  mediaUrls: z.array(z.string()).optional(),
  imagePrompt: z.string().optional(),
  videoPrompt: z.string().optional(),
  referenceBrief: z.any().optional(),
  status: z.enum(["DRAFT", "PENDING_REVIEW", "APPROVED", "SCHEDULED", "QUEUED", "PUBLISHING", "PUBLISHED", "FAILED", "CANCELLED", "ARCHIVED"]).optional(),
  scheduledAt: z.coerce.date().optional(),
  failureReason: z.string().optional(),
  approvedById: z.string().optional(),
  approvedAt: z.coerce.date().optional(),
})
const referenceSchema = z.object({
  type: z.enum(["TEXT", "URL", "IMAGE", "VIDEO", "BRIEFING", "TREND", "COMPETITOR"]),
  url: z.string().url().optional(),
  text: z.string().optional(),
  fileUrl: z.string().url().optional(),
  notes: z.string().optional(),
})
const updateReferenceSchema = referenceSchema.partial()
const commentSchema = z.object({
  content: z.string().trim().min(1),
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

function normalizeEnum(value: unknown): unknown {
  return typeof value === "string" ? value.toUpperCase() : value
}

function normalizePostBody(input: unknown): unknown {
  const body = { ...((input ?? {}) as Record<string, unknown>) }
  body.contentType ??= normalizeEnum(body.content_type)
  body.mediaUrls ??= body.media_urls
  body.imagePrompt ??= body.image_prompt
  body.videoPrompt ??= body.video_prompt
  body.referenceBrief ??= body.reference_brief
  body.scheduledAt ??= body.scheduled_at
  body.callToAction ??= body.call_to_action
  body.failureReason ??= body.failure_reason
  body.approvedById ??= body.approved_by_id
  body.approvedAt ??= body.approved_at
  if (body.status) body.status = normalizeEnum(body.status)
  if (body.contentType) body.contentType = normalizeEnum(body.contentType)
  return body
}

function hasRole(request: any, roles: string[]) {
  return canRole(request.userRole, roles as MemberRole[])
}

function forbidden(reply: any) {
  return reply.status(403).send({ error: { code: "FORBIDDEN", message: "Permissao insuficiente" } })
}

function validationError(reply: any, error: z.ZodError) {
  return reply.status(400).send({
    error: {
      code: "VALIDATION_ERROR",
      message: "Dados invalidos",
      details: error.flatten(),
    },
  })
}

function publishQueueUnavailable(reply: any, error: unknown) {
  const message = error instanceof Error ? error.message : "Fila indisponivel"
  const details = error instanceof PublishQueueError ? error.details : undefined
  return reply.status(503).send({
    error: {
      code: "PUBLISH_QUEUE_UNAVAILABLE",
      message,
      ...(details ? { details } : {}),
    },
  })
}

const planMonthlyPostLimits: Record<string, number | null> = {
  STARTER: 30,
  PRO: 200,
  AGENCY: null,
}

export default async function postsRoutes(fastify: FastifyInstance) {
  fastify.get("/posts", async (request, reply) => {
    const { organizationId } = request as any
    const query = listPostsQuerySchema.safeParse(request.query)
    if (!query.success) {
      return reply.status(400).send({ error: { code: "VALIDATION_ERROR", message: query.error.message } })
    }
    const { account_id, status, start_date, end_date, content_type, limit = 20, offset = 0 } = query.data
    const statuses = status?.split(",").map((item) => item.toUpperCase())
    const contentTypes = content_type?.split(",").map((item) => item.toUpperCase())

    const where: Prisma.PostWhereInput = {
      organizationId,
      ...(account_id ? { instagramAccountId: account_id } : {}),
      ...(statuses ? { status: { in: statuses as any } } : {}),
      ...(contentTypes ? { contentType: { in: contentTypes as any } } : {}),
      ...(start_date ? { scheduledAt: { gte: start_date } } : {}),
      ...(end_date ? { scheduledAt: { ...(start_date ? { lte: end_date } : { lte: end_date }) } } : {}),
    }

    const [data, total] = await Promise.all([
      fastify.prisma.post.findMany({
        where,
        skip: offset,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          instagramAccount: { select: { id: true, username: true, displayName: true } },
          mediaFiles: true,
        },
      }),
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
    if (!hasRole(request, ["OWNER", "ADMIN", "EDITOR"])) return forbidden(reply)
    const parsed = createPostSchema.safeParse(normalizePostBody(request.body))
    if (!parsed.success) return validationError(reply, parsed.error)
    const body = parsed.data
    const { organizationId, user } = request as any
    const account = await fastify.prisma.instagramAccount.findFirst({
      where: { id: body.instagramAccountId, organizationId },
      select: { id: true },
    })
    if (!account) {
      return reply.status(404).send({ error: { code: "ACCOUNT_NOT_FOUND", message: "Conta de Instagram não encontrada" } })
    }
    const org = await fastify.prisma.organization.findUnique({ where: { id: organizationId }, select: { plan: true } })
    const limit = planMonthlyPostLimits[org?.plan ?? "STARTER"]
    if (limit !== null) {
      const monthStart = new Date()
      monthStart.setUTCDate(1)
      monthStart.setUTCHours(0, 0, 0, 0)
      const count = await fastify.prisma.post.count({ where: { organizationId, createdAt: { gte: monthStart } } })
      if (count >= limit) {
        return reply.status(402).send({ error: { code: "PLAN_LIMIT_REACHED", message: "Limite mensal de posts do plano atingido" } })
      }
    }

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
    await recordAudit(fastify.prisma, {
      organizationId,
      workspaceId: (post as any).instagramAccount?.workspaceId,
      userId: user.sub,
      event: "post_created",
      entityType: "post",
      entityId: post.id,
      status: post.status,
    })

    return { data: post }
  })

  fastify.patch("/posts/:postId", async (request, reply) => {
    if (!hasRole(request, ["OWNER", "ADMIN", "EDITOR"])) return forbidden(reply)
    const parsed = updatePostSchema.safeParse(normalizePostBody(request.body))
    if (!parsed.success) return validationError(reply, parsed.error)
    const body = parsed.data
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
    if (!hasRole(request, ["OWNER", "ADMIN"])) return forbidden(reply)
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
    if (!hasRole(request, ["OWNER", "ADMIN", "EDITOR"])) return forbidden(reply)
    const { postId } = request.params as { postId: string }
    const { organizationId } = request as any
    const parsed = z
      .object({ scheduled_at: z.coerce.date().optional(), scheduledAt: z.coerce.date().optional() })
      .safeParse(request.body)
    if (!parsed.success) return validationError(reply, parsed.error)

    const scheduledAt = parsed.data.scheduledAt ?? parsed.data.scheduled_at

    if (!scheduledAt || isNaN(scheduledAt.getTime())) {
      return reply.status(400).send({ error: { code: "INVALID_DATE", message: "Data de agendamento inválida" } })
    }

    const existing = await loadPublishablePost(fastify.prisma, postId, organizationId)
    if (!existing) {
      return reply.status(404).send({ error: { code: "POST_NOT_FOUND", message: `Post ${postId} não encontrado` } })
    }

    let data: Prisma.PostUpdateInput = { scheduledAt }
    let job: Awaited<ReturnType<typeof enqueuePublishJob>> | null = null
    if (["APPROVED", "SCHEDULED"].includes(existing.status)) {
      const payload = buildPostPublishPayload({ ...existing, scheduledAt } as any)
      const validation = validatePostPublishPayload(existing, payload)
      if (!validation.ok) {
        return reply.status(422).send({ error: { code: "PUBLISH_VALIDATION_FAILED", message: "Post invalido para publicacao", details: validation.errors } })
      }
      try {
        job = await enqueuePublishJob({
          postId: existing.id,
          workspaceId: existing.instagramAccount.workspaceId,
          instagramAccountId: existing.instagramAccountId,
          scheduledAt: scheduledAt.toISOString(),
          requestedByUserId: (request as any).user.sub,
        })
      } catch (error) {
        return publishQueueUnavailable(reply, error)
      }
      data = {
        ...data,
        status: nextQueuedStatus(scheduledAt),
        publishPayloadJson: payload as any,
        lastPublishJobId: job.jobId,
        queuedAt: new Date(),
      }
    }

    const post = await fastify.prisma.post.update({ where: { id: postId }, data })
    await recordAudit(fastify.prisma, {
      organizationId,
      workspaceId: existing.instagramAccount.workspaceId,
      userId: (request as any).user.sub,
      event: job ? "publication_job_created" : "post_scheduled",
      entityType: "post",
      entityId: postId,
      status: post.status,
      metadata: job ? { job, scheduledAt } : { scheduledAt },
    })
    return { data: post }
  })

  fastify.delete("/posts/:postId/schedule", async (request, reply) => {
    if (!hasRole(request, ["OWNER", "ADMIN", "EDITOR"])) return forbidden(reply)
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
    if (!hasRole(request, ["OWNER", "ADMIN", "REVIEWER", "CLIENT"])) return forbidden(reply)
    const { postId } = request.params as { postId: string }
    const { organizationId, user } = request as any
    const existing = await loadPublishablePost(fastify.prisma, postId, organizationId)
    if (!existing) {
      return reply.status(404).send({ error: { code: "POST_NOT_FOUND", message: `Post ${postId} não encontrado` } })
    }
    const payload = buildPostPublishPayload(existing)
    const validation = validatePostPublishPayload(existing, payload)
    if (!validation.ok) {
      return reply.status(422).send({ error: { code: "PUBLISH_VALIDATION_FAILED", message: "Post invalido para publicacao", details: validation.errors } })
    }

    let job: Awaited<ReturnType<typeof enqueuePublishJob>>
    try {
      job = await enqueuePublishJob({
        postId: existing.id,
        workspaceId: existing.instagramAccount.workspaceId,
        instagramAccountId: existing.instagramAccountId,
        scheduledAt: existing.scheduledAt?.toISOString(),
        requestedByUserId: user.sub,
      })
    } catch (error) {
      return publishQueueUnavailable(reply, error)
    }

    const now = new Date()
    const post = await fastify.prisma.post.update({
      where: { id: postId },
      data: {
        status: nextQueuedStatus(existing.scheduledAt),
        approvedById: user.sub,
        approvedAt: now,
        publishPayloadJson: payload as any,
        lastPublishJobId: job.jobId,
        queuedAt: now,
      },
    })
    await recordAudit(fastify.prisma, {
      organizationId,
      workspaceId: existing.instagramAccount.workspaceId,
      userId: user.sub,
      event: "post_approved",
      entityType: "post",
      entityId: postId,
      status: post.status,
      metadata: { job, payload },
    })
    return { data: post, meta: { job } }
  })

  fastify.post("/posts/:postId/publish-now", async (request, reply) => {
    if (!hasRole(request, ["OWNER", "ADMIN"])) return forbidden(reply)
    const { postId } = request.params as { postId: string }
    const { organizationId } = request as any

    const existing = await loadPublishablePost(fastify.prisma, postId, organizationId)
    if (!existing || !["APPROVED", "SCHEDULED", "FAILED"].includes(existing.status)) {
      return reply.status(400).send({ error: { code: "POST_CANNOT_PUBLISH", message: "Post não encontrado ou não pode ser publicado" } })
    }
    const payload = buildPostPublishPayload(existing)
    const validation = validatePostPublishPayload(existing, payload)
    if (!validation.ok) {
      return reply.status(422).send({ error: { code: "PUBLISH_VALIDATION_FAILED", message: "Post invalido para publicacao", details: validation.errors } })
    }
    let job: Awaited<ReturnType<typeof enqueuePublishJob>>
    try {
      job = await enqueuePublishJob({
        postId: existing.id,
        workspaceId: existing.instagramAccount.workspaceId,
        instagramAccountId: existing.instagramAccountId,
        requestedByUserId: (request as any).user.sub,
      })
    } catch (error) {
      return publishQueueUnavailable(reply, error)
    }
    const post = await fastify.prisma.post.update({
      where: { id: postId },
      data: {
        status: "QUEUED",
        scheduledAt: null,
        publishPayloadJson: payload as any,
        lastPublishJobId: job.jobId,
        queuedAt: new Date(),
      },
    })
    await recordAudit(fastify.prisma, {
      organizationId,
      workspaceId: existing.instagramAccount.workspaceId,
      userId: (request as any).user.sub,
      event: "publication_job_created",
      entityType: "post",
      entityId: postId,
      status: post.status,
      metadata: { job, immediate: true },
    })
    return { data: post, meta: { job } }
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

  fastify.post("/posts/:postId/references", async (request, reply) => {
    if (!hasRole(request, ["OWNER", "ADMIN", "EDITOR"])) return forbidden(reply)
    const { postId } = request.params as { postId: string }
    const { organizationId } = request as any
    const parsed = referenceSchema.safeParse(request.body)
    if (!parsed.success) return validationError(reply, parsed.error)

    const post = await fastify.prisma.post.findFirst({ where: { id: postId, organizationId }, select: { id: true } })
    if (!post) return reply.status(404).send({ error: { code: "POST_NOT_FOUND", message: "Post nao encontrado" } })

    const reference = await fastify.prisma.postReference.create({
      data: { postId, ...parsed.data },
    } as any)
    return reply.status(201).send({ data: reference })
  })

  fastify.patch("/posts/:postId/references/:referenceId", async (request, reply) => {
    if (!hasRole(request, ["OWNER", "ADMIN", "EDITOR"])) return forbidden(reply)
    const { postId, referenceId } = request.params as { postId: string; referenceId: string }
    const { organizationId } = request as any
    const parsed = updateReferenceSchema.safeParse(request.body)
    if (!parsed.success) return validationError(reply, parsed.error)

    const existing = await fastify.prisma.postReference.findFirst({
      where: { id: referenceId, postId, post: { organizationId } },
    })
    if (!existing) return reply.status(404).send({ error: { code: "REFERENCE_NOT_FOUND", message: "Referencia nao encontrada" } })

    const reference = await fastify.prisma.postReference.update({
      where: { id: referenceId },
      data: parsed.data,
    } as any)
    return { data: reference }
  })

  fastify.delete("/posts/:postId/references/:referenceId", async (request, reply) => {
    if (!hasRole(request, ["OWNER", "ADMIN", "EDITOR"])) return forbidden(reply)
    const { postId, referenceId } = request.params as { postId: string; referenceId: string }
    const { organizationId } = request as any
    await fastify.prisma.postReference.deleteMany({
      where: { id: referenceId, postId, post: { organizationId } },
    })
    return { data: { success: true } }
  })

  fastify.get("/posts/:postId/comments", async (request, reply) => {
    const { postId } = request.params as { postId: string }
    const { organizationId } = request as any
    const comments = await fastify.prisma.postComment.findMany({
      where: { postId, post: { organizationId } },
      orderBy: { createdAt: "asc" },
    })
    return { data: comments }
  })

  fastify.post("/posts/:postId/comments", async (request, reply) => {
    if (!hasRole(request, ["OWNER", "ADMIN", "EDITOR", "REVIEWER", "CLIENT"])) return forbidden(reply)
    const { postId } = request.params as { postId: string }
    const { organizationId, user } = request as any
    const parsed = commentSchema.safeParse(request.body)
    if (!parsed.success) return validationError(reply, parsed.error)

    const post = await fastify.prisma.post.findFirst({ where: { id: postId, organizationId }, select: { id: true } })
    if (!post) return reply.status(404).send({ error: { code: "POST_NOT_FOUND", message: "Post nao encontrado" } })

    const comment = await fastify.prisma.postComment.create({
      data: { postId, authorId: user.sub, content: parsed.data.content },
    })
    return reply.status(201).send({ data: comment })
  })

  fastify.patch("/posts/:postId/comments/:commentId", async (request, reply) => {
    const { postId, commentId } = request.params as { postId: string; commentId: string }
    const { organizationId, user } = request as any
    const parsed = commentSchema.safeParse(request.body)
    if (!parsed.success) return validationError(reply, parsed.error)

    const existing = await fastify.prisma.postComment.findFirst({
      where: { id: commentId, postId, post: { organizationId } },
    })
    if (!existing) return reply.status(404).send({ error: { code: "COMMENT_NOT_FOUND", message: "Comentario nao encontrado" } })
    if (existing.authorId !== user.sub && !hasRole(request, ["OWNER", "ADMIN"])) return forbidden(reply)

    const comment = await fastify.prisma.postComment.update({
      where: { id: commentId },
      data: { content: parsed.data.content },
    })
    return { data: comment }
  })

  fastify.delete("/posts/:postId/comments/:commentId", async (request, reply) => {
    const { postId, commentId } = request.params as { postId: string; commentId: string }
    const { organizationId, user } = request as any
    const existing = await fastify.prisma.postComment.findFirst({
      where: { id: commentId, postId, post: { organizationId } },
    })
    if (!existing) return reply.status(404).send({ error: { code: "COMMENT_NOT_FOUND", message: "Comentario nao encontrado" } })
    if (existing.authorId !== user.sub && !hasRole(request, ["OWNER", "ADMIN"])) return forbidden(reply)

    await fastify.prisma.postComment.delete({ where: { id: commentId } })
    return { data: { success: true } }
  })
}
