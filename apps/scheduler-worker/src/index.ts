import { Queue, Worker } from "bullmq"
import Redis from "ioredis"
import Fastify from "fastify"
import { prisma } from "@viralyzer/database"
import { env } from "./config/env.js"
import { z } from "zod"

const fastify = Fastify({ logger: true })
const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null })
const queueOptions = { connection, skipVersionCheck: true }
const redisCompatibility = await checkBullMqCompatibility(connection)
const bullMqEnabled = redisCompatibility.ok
const publishQueue = bullMqEnabled ? new Queue("publish-jobs", queueOptions as any) : null
const metrics = { requests: 0, errors: 0, enqueued: 0, published: 0, failed: 0, startedAt: new Date().toISOString() }

const CHECK_INTERVAL_MS = 60_000
const publishJobSchema = z.object({
  postId: z.string().min(1),
  workspaceId: z.string().min(1),
  instagramAccountId: z.string().min(1),
  scheduledAt: z.string().datetime().optional(),
  requestedByUserId: z.string().optional(),
})

type PublishJobData = z.infer<typeof publishJobSchema>

function publishJobId(postId: string) {
  return `publish:${postId}`
}

function publishDelay(scheduledAt?: string) {
  if (!scheduledAt) return 0
  const at = new Date(scheduledAt).getTime()
  return Number.isFinite(at) ? Math.max(at - Date.now(), 0) : 0
}

async function addPublishJob(data: PublishJobData) {
  if (!publishQueue) {
    throw new Error(redisCompatibility.error ?? "BullMQ indisponivel")
  }
  const jobId = publishJobId(data.postId)
  const job = await publishQueue.add("publish-post", data, {
    jobId,
    delay: publishDelay(data.scheduledAt),
    attempts: 3,
    backoff: { type: "exponential", delay: 5000 },
    removeOnComplete: true,
    removeOnFail: false,
  })
  metrics.enqueued += 1
  return { jobId: job.id ?? jobId, queued: true, delayedUntil: data.scheduledAt ?? null }
}

async function audit(event: string, data: PublishJobData, status: string, metadata?: unknown) {
  await prisma.auditLog.create({
    data: {
      workspaceId: data.workspaceId,
      userId: data.requestedByUserId,
      event,
      entityType: "post",
      entityId: data.postId,
      status,
      metadata: metadata as any,
    },
  }).catch(() => undefined)
}

async function enqueueDuePosts() {
  if (!publishQueue) {
    fastify.log.error({ err: redisCompatibility.error }, "publish queue disabled")
    return
  }
  const duePosts = await prisma.post.findMany({
    where: {
      status: "SCHEDULED",
      scheduledAt: { lte: new Date() },
      instagramAccount: { status: "ACTIVE" },
    },
    include: { instagramAccount: true },
    orderBy: { scheduledAt: "asc" },
    take: 100,
  })

  for (const post of duePosts) {
    const lockKey = `publish-lock:${post.id}`
    const acquired = await connection.set(lockKey, "1", "EX", 120, "NX")
    if (!acquired) continue

    const job = await addPublishJob({
      postId: post.id,
      workspaceId: post.instagramAccount.workspaceId,
      instagramAccountId: post.instagramAccountId,
      scheduledAt: post.scheduledAt?.toISOString(),
    })
    await prisma.post.update({
      where: { id: post.id },
      data: { status: "QUEUED", queuedAt: new Date(), lastPublishJobId: job.jobId },
    })
    await audit("publication_job_created", {
      postId: post.id,
      workspaceId: post.instagramAccount.workspaceId,
      instagramAccountId: post.instagramAccountId,
      scheduledAt: post.scheduledAt?.toISOString(),
    }, "QUEUED", job)
  }
}

function startScheduler() {
  void enqueueDuePosts().catch((error) => console.error("[scheduler] erro", error))
  setInterval(() => {
    void enqueueDuePosts().catch((error) => console.error("[scheduler] erro", error))
  }, CHECK_INTERVAL_MS)
}

const publishWorker = bullMqEnabled
  ? new Worker<PublishJobData>(
      "publish-jobs",
      async (job) => publishPost(job.data, job.attemptsMade + 1, Number(job.opts.attempts ?? 1)),
      { ...queueOptions, concurrency: 5 } as any,
    )
  : null

publishWorker?.on("failed", async (job, error) => {
  if (!job || job.attemptsMade < 3) return
  const postId = job.data.postId
  metrics.failed += 1
  await prisma.post.update({
    where: { id: postId },
    data: { status: "FAILED", failureReason: error.message },
  }).catch(() => undefined)
  await audit("publication_failed", job.data, "FAILED", { error: error.message, attemptsMade: job.attemptsMade })
})

fastify.get("/health", async () => {
  return {
    status: publishQueue ? "ok" : "degraded",
    service: "scheduler-worker",
    queueDepth: publishQueue ? await publishQueue.count() : 0,
    bullMqEnabled,
    redisCompatibility,
  }
})
fastify.addHook("onResponse", async (_request, reply) => {
  metrics.requests += 1
  if (reply.statusCode >= 500) metrics.errors += 1
})
fastify.get("/metrics", async () => ({ data: metrics }))
fastify.post("/publish-jobs", async (request, reply) => {
  const token = request.headers["x-internal-token"]
  if (token !== env.INTERNAL_SERVICE_TOKEN) {
    return reply.status(401).send({ error: { code: "UNAUTHORIZED", message: "Token interno invalido" } })
  }
  const parsed = publishJobSchema.safeParse(request.body)
  if (!parsed.success) {
    return reply.status(400).send({ error: { code: "VALIDATION_ERROR", message: "Payload de job invalido", details: parsed.error.flatten() } })
  }
  if (!publishQueue) {
    return reply.status(503).send({ error: { code: "BULLMQ_UNAVAILABLE", message: redisCompatibility.error ?? "BullMQ indisponivel" } })
  }
  const job = await addPublishJob(parsed.data)
  const nextStatus = parsed.data.scheduledAt && new Date(parsed.data.scheduledAt).getTime() > Date.now() ? "SCHEDULED" : "QUEUED"
  await prisma.post.updateMany({
    where: { id: parsed.data.postId },
    data: { status: nextStatus as any, queuedAt: new Date(), lastPublishJobId: job.jobId },
  })
  await audit("publication_job_created", parsed.data, nextStatus, job)
  return { data: job }
})

fastify.addHook("onClose", async () => {
  await publishWorker?.close()
  await publishQueue?.close()
  connection.disconnect()
})

async function publishPost(data: PublishJobData, attemptNumber: number, maxAttempts: number) {
  await audit("publication_started", data, "PUBLISHING")
  const response = await fetch(`${env.PUBLISH_SERVICE_URL}/publish/${data.postId}`, {
    method: "POST",
    headers: {
      "x-internal-token": env.INTERNAL_SERVICE_TOKEN,
      "x-job-attempt": String(attemptNumber),
      "x-job-max-attempts": String(maxAttempts),
    },
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok || body.error) {
    throw new Error(body.error?.message || `Publish service failed with ${response.status}`)
  }
  metrics.published += 1
  await audit("publication_succeeded", data, "PUBLISHED", { response: body.meta ?? body.data })
  return body
}

async function checkBullMqCompatibility(redis: Redis): Promise<{ ok: boolean; version?: string; error?: string }> {
  try {
    const info = await redis.info("server")
    const version = /redis_version:(\d+)\.(\d+)\.(\d+)/.exec(info)
    if (!version) return { ok: true }
    const label = `${version[1]}.${version[2]}.${version[3]}`
    if (Number(version[1]) >= 5) return { ok: true, version: label }
    return { ok: false, version: label, error: `Redis ${label} nao suporta BullMQ. Use o Redis 7 do Docker.` }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Falha ao verificar Redis" }
  }
}

const port = env.PORT || 3100

startScheduler()
fastify.listen({ port, host: "0.0.0.0" }).then(() => {
  console.log(`[scheduler-worker] web/health on :${port}; cron ${CHECK_INTERVAL_MS / 1000}s`)
}).catch(console.error)
