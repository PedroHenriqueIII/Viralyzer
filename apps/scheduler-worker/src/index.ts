import { Queue } from "bullmq"
import Redis from "ioredis"
import Fastify from "fastify"
import { prisma } from "@viralyzer/database"
import { env } from "./config/env.js"

const fastify = Fastify({ logger: true })
const connection = new Redis(env.REDIS_URL)
const publishQueue = new Queue("publish-jobs", { connection })

// ── Cron: a cada 60s verifica posts agendados ──────────
const CHECK_INTERVAL_MS = 60_000

function startScheduler() {
  setInterval(async () => {
    try {
      const now = new Date()
      const duePosts = await prisma.post.findMany({
        where: {
          status: "SCHEDULED",
          scheduledAt: { lte: now },
          instagramAccount: { status: "ACTIVE" },
        },
        include: { instagramAccount: true },
        orderBy: { scheduledAt: "asc" },
        take: 100,
      })

      for (const post of duePosts) {
        const lockKey = `publish-lock:${post.id}`
        const acquired = await connection.set(lockKey, "1", "EX", 120, "NX")
        if (!acquired) continue // já está sendo processado por outra instância

        await publishQueue.add("publish-post", { postId: post.id }, {
          attempts: 3,
          backoff: { type: "exponential", delay: 5000 },
          removeOnComplete: true, removeOnFail: false,
        })
      }
    } catch (err) {
      console.error("[scheduler] erro", err)
    }
  }, CHECK_INTERVAL_MS)
}

// ── Health para liveness probe ──────────────────────────
fastify.get("/health", async () => {
  return { status: "ok", service: "scheduler-worker", queueDepth: await publishQueue.count }
})

// ── Start ───────────────────────────────────────────────
const port = env.PORT || 3100

startScheduler()
fastify.listen({ port, host: "0.0.0.0" }).then(() => {
  console.log(`[scheduler-worker] web/health on :${port} — cron rodando a cada ${CHECK_INTERVAL_MS/1000}s`)
}).catch(console.error)
