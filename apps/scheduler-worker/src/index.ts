import { Queue, Worker } from "bullmq"
import Redis from "ioredis"
import Fastify from "fastify"
import { prisma } from "@viralyzer/database"
import { env } from "./config/env.js"

const fastify = Fastify({ logger: true })
const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null })
const queueOptions = { connection, skipVersionCheck: true }
const bullMqEnabled = await supportsBullMq(connection)
const publishQueue = bullMqEnabled ? new Queue("publish-jobs", queueOptions as any) : null
const metrics = { requests: 0, errors: 0, enqueued: 0, published: 0, failed: 0, startedAt: new Date().toISOString() }

const CHECK_INTERVAL_MS = 60_000

async function enqueueDuePosts() {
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

    if (publishQueue) {
      await publishQueue.add(
        "publish-post",
        { postId: post.id },
        {
          attempts: 3,
          backoff: { type: "exponential", delay: 5000 },
          removeOnComplete: true,
          removeOnFail: false,
        },
      )
    } else {
      await publishPost(post.id)
    }
    metrics.enqueued += 1
  }
}

function startScheduler() {
  void enqueueDuePosts().catch((error) => console.error("[scheduler] erro", error))
  setInterval(() => {
    void enqueueDuePosts().catch((error) => console.error("[scheduler] erro", error))
  }, CHECK_INTERVAL_MS)
}

const publishWorker = bullMqEnabled
  ? new Worker<{ postId: string }>(
      "publish-jobs",
      async (job) => publishPost(job.data.postId),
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
})

fastify.get("/health", async () => {
  return { status: "ok", service: "scheduler-worker", queueDepth: publishQueue ? await publishQueue.count() : 0, bullMqEnabled }
})
fastify.addHook("onResponse", async (_request, reply) => {
  metrics.requests += 1
  if (reply.statusCode >= 500) metrics.errors += 1
})
fastify.get("/metrics", async () => ({ data: metrics }))

fastify.addHook("onClose", async () => {
  await publishWorker?.close()
  await publishQueue?.close()
  connection.disconnect()
})

async function publishPost(postId: string) {
  const response = await fetch(`${env.PUBLISH_SERVICE_URL}/publish/${postId}`, {
    method: "POST",
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok || body.error) {
    throw new Error(body.error?.message || `Publish service failed with ${response.status}`)
  }
  metrics.published += 1
  return body
}

async function supportsBullMq(redis: Redis): Promise<boolean> {
  try {
    const info = await redis.info("server")
    const version = /redis_version:(\d+)\.(\d+)\.(\d+)/.exec(info)
    if (!version) return true
    return Number(version[1]) >= 5
  } catch {
    return false
  }
}

const port = env.PORT || 3100

startScheduler()
fastify.listen({ port, host: "0.0.0.0" }).then(() => {
  console.log(`[scheduler-worker] web/health on :${port}; cron ${CHECK_INTERVAL_MS / 1000}s`)
}).catch(console.error)
