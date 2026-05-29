import type { FastifyInstance } from "fastify"
import { z } from "zod"
import { env } from "../../config/env.js"

const listQuerySchema = z.object({
  q: z.string().optional(),
  status: z.string().optional(),
  limit: z.coerce.number().min(1).max(100).default(50),
  offset: z.coerce.number().min(0).default(0),
})

const planSchema = z.object({ plan: z.enum(["STARTER", "PRO", "AGENCY"]) })
const accountStatusSchema = z.object({ status: z.enum(["ACTIVE", "TOKEN_EXPIRING_SOON", "TOKEN_EXPIRED", "DISCONNECTED"]) })
const postStatusSchema = z.object({ status: z.enum(["DRAFT", "PENDING_REVIEW", "APPROVED", "SCHEDULED", "QUEUED", "PUBLISHING", "PUBLISHED", "FAILED", "CANCELLED", "ARCHIVED"]) })

const planLimits = {
  STARTER: { instagramAccounts: 1, postsPerMonth: 30, aiGenerations: 100, members: 1, storageGb: 2 },
  PRO: { instagramAccounts: 5, postsPerMonth: 200, aiGenerations: 1000, members: 5, storageGb: 20 },
  AGENCY: { instagramAccounts: 20, postsPerMonth: null, aiGenerations: 10000, members: 20, storageGb: 100 },
}

function startOfDay(date = new Date()) {
  const next = new Date(date)
  next.setHours(0, 0, 0, 0)
  return next
}

function startOfMonth(date = new Date()) {
  const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1))
  next.setUTCHours(0, 0, 0, 0)
  return next
}

function startOfWeek(date = new Date()) {
  const next = startOfDay(date)
  next.setDate(next.getDate() - next.getDay())
  return next
}

function estimateTokensFromJson(content: unknown) {
  const text = typeof content === "string" ? content : JSON.stringify(content ?? "")
  return Math.ceil(text.length / 4)
}

function canAccessSuperAdmin(userEmail: string | null | undefined, role: string | undefined) {
  const allowedEmails = env.SUPER_ADMIN_EMAILS.split(",").map((email) => email.trim().toLowerCase()).filter(Boolean)
  if (role === "SUPER_ADMIN") return true
  return Boolean(userEmail && allowedEmails.includes(userEmail.toLowerCase()))
}

async function requireSuperAdmin(fastify: FastifyInstance, request: any, reply: any) {
  const user = await fastify.prisma.user.findUnique({
    where: { id: request.user.sub },
    select: { email: true },
  })
  if (!canAccessSuperAdmin(user?.email, request.userRole)) {
    return reply.status(403).send({ error: { code: "SUPER_ADMIN_FORBIDDEN", message: "Acesso SuperAdmin restrito" } })
  }
}

function normalizePostStatus(status?: string) {
  return status ? { status: status.toUpperCase() as any } : {}
}

export default async function superAdminRoutes(fastify: FastifyInstance) {
  fastify.addHook("onRequest", async (request, reply) => requireSuperAdmin(fastify, request, reply))

  fastify.get("/super-admin/overview", async () => {
    const now = new Date()
    const today = startOfDay(now)
    const week = startOfWeek(now)
    const month = startOfMonth(now)

    const [
      totalUsers,
      totalOrganizations,
      totalWorkspaces,
      totalInstagramAccounts,
      totalPosts,
      scheduledPosts,
      publishedPosts,
      failedPosts,
      agentConversations,
      agentMessages,
      accountsWithProblems,
      pendingPublishQueue,
      scheduledToday,
      failedPublishLogs,
      mediaFiles,
      mediaStorage,
      planGroups,
      postStatusGroups,
      contentTypeGroups,
      accountStatusGroups,
      recentMessages,
    ] = await Promise.all([
      fastify.prisma.user.count(),
      fastify.prisma.organization.count(),
      fastify.prisma.workspace.count(),
      fastify.prisma.instagramAccount.count(),
      fastify.prisma.post.count(),
      fastify.prisma.post.count({ where: { status: "SCHEDULED" } }),
      fastify.prisma.post.count({ where: { status: "PUBLISHED" } }),
      fastify.prisma.post.count({ where: { status: "FAILED" } }),
      fastify.prisma.agentConversation.count(),
      fastify.prisma.agentMessage.count({ where: { role: "ASSISTANT" } }),
      fastify.prisma.instagramAccount.count({ where: { status: { not: "ACTIVE" } } }),
      fastify.prisma.post.count({ where: { status: "SCHEDULED", scheduledAt: { lte: now } } }),
      fastify.prisma.post.count({ where: { status: "SCHEDULED", scheduledAt: { gte: today, lt: new Date(today.getTime() + 86_400_000) } } }),
      fastify.prisma.publishLog.count({ where: { status: "FAILED" } }),
      fastify.prisma.mediaFile.count(),
      fastify.prisma.mediaFile.aggregate({ _sum: { size: true } }),
      fastify.prisma.organization.groupBy({ by: ["plan"], _count: { _all: true } }),
      fastify.prisma.post.groupBy({ by: ["status"], _count: { _all: true } }),
      fastify.prisma.post.groupBy({ by: ["contentType"], _count: { _all: true } }),
      fastify.prisma.instagramAccount.groupBy({ by: ["status"], _count: { _all: true } }),
      fastify.prisma.agentMessage.findMany({ select: { content: true }, orderBy: { createdAt: "desc" }, take: 1000 }),
    ])

    const estimatedTokens = recentMessages.reduce((sum, message) => sum + estimateTokensFromJson(message.content), 0)
    const estimatedCostUsd = Number(((estimatedTokens / 1_000_000) * 3).toFixed(4))

    const [users, workspaces, instagramAccounts, posts, conversations, publishLogs, media] = await Promise.all([
      fastify.prisma.user.findMany({
        orderBy: { createdAt: "desc" },
        take: 12,
        include: {
          memberships: { include: { organization: { include: { workspaces: { include: { instagramAccount: true } } } } } },
          _count: { select: { createdPosts: true, conversations: true } },
        },
      }),
      fastify.prisma.workspace.findMany({
        orderBy: { createdAt: "desc" },
        take: 12,
        include: {
          organization: { include: { owner: true, members: true } },
          instagramAccount: true,
          _count: { select: { conversations: true, mediaFiles: true } },
        },
      }),
      fastify.prisma.instagramAccount.findMany({
        orderBy: { updatedAt: "desc" },
        take: 12,
        include: { workspace: { include: { organization: true } }, posts: { orderBy: { publishedAt: "desc" }, take: 1 }, publishLogs: { orderBy: { attemptedAt: "desc" }, take: 3 } },
      }),
      fastify.prisma.post.findMany({
        orderBy: { updatedAt: "desc" },
        take: 16,
        include: { organization: true, instagramAccount: true, createdBy: true, publishLogs: { orderBy: { attemptedAt: "desc" }, take: 2 } },
      }),
      fastify.prisma.agentConversation.findMany({
        orderBy: { updatedAt: "desc" },
        take: 12,
        include: { user: true, workspace: { include: { organization: true } }, messages: { orderBy: { createdAt: "desc" }, take: 2 } },
      }),
      fastify.prisma.publishLog.findMany({
        orderBy: { attemptedAt: "desc" },
        take: 20,
        include: { post: { include: { organization: true } }, instagramAccount: true },
      }),
      fastify.prisma.mediaFile.findMany({
        orderBy: { createdAt: "desc" },
        take: 12,
        include: { organization: true, workspace: true, post: true },
      }),
    ])

    return {
      data: {
        generatedAt: now.toISOString(),
        metrics: {
          totalUsers,
          totalOrganizations,
          totalWorkspaces,
          totalInstagramAccounts,
          totalPosts,
          scheduledPosts,
          publishedPosts,
          failedPosts,
          aiGeneratedContent: agentMessages,
          agentConversations,
          estimatedTokens,
          estimatedCostUsd,
          mrr: 0,
          activeUsersToday: await fastify.prisma.agentConversation.count({ where: { updatedAt: { gte: today } } }),
          activeUsersWeek: await fastify.prisma.agentConversation.count({ where: { updatedAt: { gte: week } } }),
          activeUsersMonth: await fastify.prisma.agentConversation.count({ where: { updatedAt: { gte: month } } }),
          accountsWithProblems,
          pendingPublishQueue,
          scheduledToday,
          failedPublishLogs,
          mediaFiles,
          mediaStorageBytes: mediaStorage._sum.size ?? 0,
        },
        distributions: {
          plans: planGroups.map((item) => ({ key: item.plan, value: item._count._all, limits: planLimits[item.plan] })),
          postsByStatus: postStatusGroups.map((item) => ({ key: item.status, value: item._count._all })),
          postsByType: contentTypeGroups.map((item) => ({ key: item.contentType, value: item._count._all })),
          accountsByStatus: accountStatusGroups.map((item) => ({ key: item.status, value: item._count._all })),
        },
        health: {
          database: "healthy",
          publishQueue: pendingPublishQueue > 0 ? "attention" : "healthy",
          instagram: accountsWithProblems > 0 ? "attention" : "healthy",
          media: mediaStorage._sum.size ? "healthy" : "idle",
          agent: agentConversations > 0 ? "healthy" : "idle",
        },
        users,
        workspaces,
        instagramAccounts,
        posts,
        conversations,
        publishLogs,
        media,
      },
    }
  })

  fastify.get("/super-admin/users", async (request) => {
    const query = listQuerySchema.parse(request.query)
    const where = query.q ? {
      OR: [
        { name: { contains: query.q, mode: "insensitive" as const } },
        { email: { contains: query.q, mode: "insensitive" as const } },
        { id: { contains: query.q, mode: "insensitive" as const } },
        { memberships: { some: { organization: { name: { contains: query.q, mode: "insensitive" as const } } } } },
      ],
    } : {}
    const [items, total] = await Promise.all([
      fastify.prisma.user.findMany({ where, skip: query.offset, take: query.limit, orderBy: { createdAt: "desc" }, include: { memberships: { include: { organization: true } }, _count: { select: { createdPosts: true, conversations: true } } } }),
      fastify.prisma.user.count({ where }),
    ])
    return { data: items, meta: { total, limit: query.limit, offset: query.offset } }
  })

  fastify.get("/super-admin/workspaces", async (request) => {
    const query = listQuerySchema.parse(request.query)
    const where = query.q ? { OR: [{ name: { contains: query.q, mode: "insensitive" as const } }, { organization: { name: { contains: query.q, mode: "insensitive" as const } } }] } : {}
    const [items, total] = await Promise.all([
      fastify.prisma.workspace.findMany({ where, skip: query.offset, take: query.limit, orderBy: { createdAt: "desc" }, include: { organization: { include: { owner: true, members: true } }, instagramAccount: true, _count: { select: { conversations: true, mediaFiles: true } } } }),
      fastify.prisma.workspace.count({ where }),
    ])
    return { data: items, meta: { total, limit: query.limit, offset: query.offset } }
  })

  fastify.get("/super-admin/instagram-accounts", async (request) => {
    const query = listQuerySchema.parse(request.query)
    const where = { ...normalizePostStatus(undefined), ...(query.status ? { status: query.status.toUpperCase() as any } : {}), ...(query.q ? { OR: [{ username: { contains: query.q, mode: "insensitive" as const } }, { displayName: { contains: query.q, mode: "insensitive" as const } }, { externalAccountId: { contains: query.q, mode: "insensitive" as const } }] } : {}) }
    const [items, total] = await Promise.all([
      fastify.prisma.instagramAccount.findMany({ where, skip: query.offset, take: query.limit, orderBy: { updatedAt: "desc" }, include: { workspace: { include: { organization: true } }, posts: { orderBy: { publishedAt: "desc" }, take: 1 }, publishLogs: { orderBy: { attemptedAt: "desc" }, take: 3 } } }),
      fastify.prisma.instagramAccount.count({ where }),
    ])
    return { data: items, meta: { total, limit: query.limit, offset: query.offset } }
  })

  fastify.get("/super-admin/posts", async (request) => {
    const query = listQuerySchema.parse(request.query)
    const where = { ...normalizePostStatus(query.status), ...(query.q ? { OR: [{ title: { contains: query.q, mode: "insensitive" as const } }, { caption: { contains: query.q, mode: "insensitive" as const } }, { id: { contains: query.q, mode: "insensitive" as const } }] } : {}) }
    const [items, total] = await Promise.all([
      fastify.prisma.post.findMany({ where, skip: query.offset, take: query.limit, orderBy: { updatedAt: "desc" }, include: { organization: true, instagramAccount: true, createdBy: true, publishLogs: { orderBy: { attemptedAt: "desc" }, take: 3 } } }),
      fastify.prisma.post.count({ where }),
    ])
    return { data: items, meta: { total, limit: query.limit, offset: query.offset } }
  })

  fastify.patch("/super-admin/organizations/:id/plan", async (request) => {
    const { id } = request.params as { id: string }
    const body = planSchema.parse(request.body)
    const organization = await fastify.prisma.organization.update({ where: { id }, data: { plan: body.plan } })
    return { data: organization }
  })

  fastify.patch("/super-admin/instagram-accounts/:id/status", async (request) => {
    const { id } = request.params as { id: string }
    const body = accountStatusSchema.parse(request.body)
    const account = await fastify.prisma.instagramAccount.update({ where: { id }, data: { status: body.status } })
    return { data: account }
  })

  fastify.patch("/super-admin/posts/:id/status", async (request) => {
    const { id } = request.params as { id: string }
    const body = postStatusSchema.parse(request.body)
    const post = await fastify.prisma.post.update({ where: { id }, data: { status: body.status } })
    return { data: post }
  })
}
