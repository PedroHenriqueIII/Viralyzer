import Fastify from "fastify"
import cors from "@fastify/cors"
import multipart from "@fastify/multipart"
import rateLimit from "@fastify/rate-limit"
import { prisma } from "@viralyzer/database"
import { env } from "./config/env.js"
import path from "node:path"
import { z } from "zod"
import { Queue, Worker } from "bullmq"
import Redis from "ioredis"
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"

const fastify = Fastify({ logger: env.NODE_ENV === "development" })
const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null })
const queueOptions = { connection, skipVersionCheck: true }
const redisCompatibility = await checkBullMqCompatibility(connection)
const bullMqEnabled = redisCompatibility.ok
const mediaQueue = bullMqEnabled ? new Queue("media-processing", queueOptions as any) : null
const s3 = createS3Client()
const metrics = { requests: 0, errors: 0, inlineProcessed: 0, queued: 0, startedAt: new Date().toISOString() }

await fastify.register(cors, { origin: true, credentials: true })
await fastify.register(multipart, { limits: { fileSize: 1_073_741_824 } })
await fastify.register(rateLimit, { max: 50, timeWindow: "1 minute" })

fastify.addHook("onResponse", async (_request, reply) => {
  metrics.requests += 1
  if (reply.statusCode >= 500) metrics.errors += 1
})

const mediaWorker = bullMqEnabled
  ? new Worker<{ mediaId: string }>(
      "media-processing",
      async (job) => processMedia(job.data.mediaId),
      { ...queueOptions, concurrency: 3 } as any,
    )
  : null

const ALLOWED_IMAGE = new Set(["image/jpeg", "image/png", "image/webp"])
const ALLOWED_VIDEO = new Set(["video/mp4", "video/quicktime", "video/mov"])
const ALLOWED_AUDIO = new Set(["audio/mpeg", "audio/mp3", "audio/wav", "audio/webm", "audio/ogg", "audio/mp4"])
const ALLOWED = new Set([...ALLOWED_IMAGE, ...ALLOWED_VIDEO, ...ALLOWED_AUDIO])

const MAX_SIZES: Record<string, number> = {
  "image/jpeg": 8 * 1024 * 1024,
  "image/png": 8 * 1024 * 1024,
  "image/webp": 8 * 1024 * 1024,
  "video/mp4": 1 * 1024 * 1024 * 1024,
  "video/quicktime": 1 * 1024 * 1024 * 1024,
  "video/mov": 1 * 1024 * 1024 * 1024,
  "audio/mpeg": 100 * 1024 * 1024,
  "audio/mp3": 100 * 1024 * 1024,
  "audio/wav": 100 * 1024 * 1024,
  "audio/webm": 100 * 1024 * 1024,
  "audio/ogg": 100 * 1024 * 1024,
  "audio/mp4": 100 * 1024 * 1024,
}

const uploadUrlSchema = z.object({
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  orgId: z.string().min(1),
  context: z.enum(["post", "reference", "avatar"]),
  contentType: z.enum(["IMAGE", "CAROUSEL", "REELS", "STORY"]).optional(),
  contextId: z.string().optional(),
  workspaceId: z.string().optional(),
  instagramAccountId: z.string().optional(),
})

const confirmUploadSchema = uploadUrlSchema.extend({
  key: z.string().min(1),
  size: z.coerce.number().int().positive(),
  url: z.string().url().optional(),
  width: z.coerce.number().int().positive().optional(),
  height: z.coerce.number().int().positive().optional(),
  durationSeconds: z.coerce.number().int().positive().optional(),
})
const updateMediaSchema = z.object({
  postId: z.string().nullable().optional(),
  workspaceId: z.string().nullable().optional(),
  instagramAccountId: z.string().nullable().optional(),
  thumbnailUrl: z.string().url().nullable().optional(),
  status: z.enum(["PENDING", "READY", "PROCESSING", "FAILED"]).optional(),
})

if (!bullMqEnabled) {
  fastify.log.warn({ err: redisCompatibility.error }, "media queue disabled; falling back to inline processing")
}

fastify.get("/health", async () => ({ status: "ok", service: "media-service", bullMqEnabled, redisCompatibility }))
fastify.get("/metrics", async () => ({ data: { ...metrics, bullMqEnabled, redisCompatibility } }))

fastify.post("/media/upload-url", async (request, reply) => {
  const parsed = uploadUrlSchema.safeParse(request.body)
  if (!parsed.success) {
    return reply.status(400).send({ error: { code: "VALIDATION_ERROR", message: parsed.error.message } })
  }

  const { fileName, mimeType, orgId, context, contextId, contentType } = parsed.data
  const validationError = validateMedia({ mimeType, size: 1, contentType })
  if (validationError) {
    return reply.status(400).send({ error: validationError })
  }

  const key = buildKey(orgId, context, contextId, fileName)
  const publicUrl = publicMediaUrl(key)
  if (!s3 || !env.R2_BUCKET_NAME) {
    return { data: { url: publicUrl, key, expiresIn: 300, mode: "dev" } }
  }

  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({
      Bucket: env.R2_BUCKET_NAME,
      Key: key,
      ContentType: mimeType,
    }),
    { expiresIn: 300 },
  )

  return { data: { url: uploadUrl, publicUrl, key, expiresIn: 300, mode: "presigned" } }
})

fastify.post("/media/confirm-upload", async (request, reply) => {
  const parsed = confirmUploadSchema.safeParse(request.body)
  if (!parsed.success) {
    return reply.status(400).send({ error: { code: "VALIDATION_ERROR", message: parsed.error.message } })
  }

  const { key, mimeType, size, orgId, context, contextId, fileName, workspaceId, instagramAccountId, width, height, durationSeconds, contentType } = parsed.data
  const validationError = validateMedia({ mimeType, size, width, height, durationSeconds, contentType })
  if (validationError) {
    return reply.status(400).send({ error: validationError })
  }

  const url = parsed.data.url ?? publicMediaUrl(key)
  const media = await prisma.mediaFile.upsert({
    where: { key },
    update: {
      url,
      mimeType,
      size,
      width,
      height,
      durationSeconds,
      status: "PROCESSING",
    },
    create: {
      organizationId: orgId,
      workspaceId,
      instagramAccountId,
      postId: context === "post" ? contextId : undefined,
      key,
      url,
      fileName,
      mimeType,
      size,
      width,
      height,
      durationSeconds,
      context: context.toUpperCase() as "POST" | "REFERENCE" | "AVATAR",
      status: "PROCESSING",
    },
  })
  let result = media
  if (mediaQueue) {
    await mediaQueue.add("process-media", { mediaId: media.id }, { attempts: 3, removeOnComplete: true })
    metrics.queued += 1
  } else {
    result = (await processMedia(media.id)) ?? media
    metrics.inlineProcessed += 1
  }

  return { data: result }
})

fastify.get("/media", async (request) => {
  const query = request.query as {
    orgId?: string
    organizationId?: string
    workspaceId?: string
    postId?: string
    context?: "POST" | "REFERENCE" | "AVATAR"
    status?: "PENDING" | "READY" | "PROCESSING" | "FAILED"
    limit?: string
    offset?: string
  }
  const organizationId = query.organizationId ?? query.orgId
  const limit = Math.min(Number(query.limit ?? 50), 100)
  const offset = Number(query.offset ?? 0)
  const where = {
    ...(organizationId ? { organizationId } : {}),
    ...(query.workspaceId ? { workspaceId: query.workspaceId } : {}),
    ...(query.postId ? { postId: query.postId } : {}),
    ...(query.context ? { context: query.context } : {}),
    ...(query.status ? { status: query.status } : {}),
  }
  const [items, total] = await Promise.all([
    prisma.mediaFile.findMany({ where, skip: offset, take: limit, orderBy: { createdAt: "desc" } }),
    prisma.mediaFile.count({ where }),
  ])
  return { data: items, meta: { total, limit, offset } }
})

fastify.get("/media/:id", async (request, reply) => {
  const { id } = request.params as { id: string }
  const file = await prisma.mediaFile.findUnique({ where: { id } })
  if (!file) {
    return reply.status(404).send({ error: { code: "MEDIA_NOT_FOUND", message: "Midia nao encontrada" } })
  }
  return { data: file }
})

fastify.patch("/media/:id", async (request, reply) => {
  const { id } = request.params as { id: string }
  const parsed = updateMediaSchema.safeParse(request.body)
  if (!parsed.success) {
    return reply.status(400).send({ error: { code: "VALIDATION_ERROR", message: parsed.error.message } })
  }
  const file = await prisma.mediaFile.update({
    where: { id },
    data: parsed.data,
  })
  return { data: file }
})

fastify.delete("/media/:id", async (request) => {
  const { id } = request.params as { id: string }
  await prisma.mediaFile.deleteMany({ where: { id } })
  return { data: { deleted: true } }
})

function validateMedia(input: {
  mimeType: string
  size: number
  width?: number
  height?: number
  durationSeconds?: number
  contentType?: "IMAGE" | "CAROUSEL" | "REELS" | "STORY"
}) {
  const { mimeType, size, width, height, durationSeconds, contentType } = input
  if (!ALLOWED.has(mimeType)) {
    return { code: "UNSUPPORTED_MEDIA_TYPE", message: "Tipo de arquivo nao suportado" }
  }

  const maxSize = MAX_SIZES[mimeType]
  if (maxSize && size > maxSize) {
    return { code: "FILE_TOO_LARGE", message: "Arquivo excede o tamanho maximo permitido" }
  }

  if (width && height) {
    const aspect = width / height
    const isImage = ALLOWED_IMAGE.has(mimeType)
    if (isImage && (width < 320 || height < 320)) {
      return { code: "IMAGE_TOO_SMALL", message: "Imagem deve ter pelo menos 320x320px" }
    }
    if ((contentType === "IMAGE" || contentType === "CAROUSEL") && (aspect < 0.8 || aspect > 1.91)) {
      return { code: "INVALID_ASPECT_RATIO", message: "Imagem feed/carousel deve estar entre 4:5 e 1.91:1" }
    }
    if (contentType === "STORY" && (width < 500 || height < 888 || Math.abs(aspect - 9 / 16) > 0.12)) {
      return { code: "INVALID_STORY_MEDIA", message: "Story deve ter pelo menos 500x888px e proporcao proxima de 9:16" }
    }
    if (contentType === "REELS" && (width < 720 || Math.abs(aspect - 9 / 16) > 0.12)) {
      return { code: "INVALID_REELS_MEDIA", message: "Reels deve ter pelo menos 720px de largura e proporcao proxima de 9:16" }
    }
  }

  if (contentType === "REELS" && durationSeconds && durationSeconds > 900) {
    return { code: "VIDEO_TOO_LONG", message: "Reels excede a duracao maxima local permitida" }
  }

  return null
}

function buildKey(orgId: string, context: string, contextId?: string, fileName?: string): string {
  const ext = fileName ? path.extname(fileName) : ""
  const ts = Date.now()
  return `organizations/${orgId}/${context}${contextId ? `/${contextId}` : ""}/${ts}${ext}`
}

function publicMediaUrl(key: string): string {
  const baseUrl = env.R2_PUBLIC_BASE_URL || "http://localhost:9000"
  return `${baseUrl.replace(/\/$/, "")}/${key}`
}

function createS3Client() {
  if (!env.R2_ACCOUNT_ID || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_BUCKET_NAME) {
    return null
  }

  return new S3Client({
    region: "auto",
    endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    },
  })
}

async function processMedia(mediaId: string) {
  const media = await prisma.mediaFile.findUnique({ where: { id: mediaId } })
  if (!media) return null
  const thumbnailUrl = media.mimeType.startsWith("image/") ? media.url : media.thumbnailUrl
  return prisma.mediaFile.update({
    where: { id: media.id },
    data: {
      status: "READY",
      thumbnailUrl,
    },
  })
}

async function checkBullMqCompatibility(redis: Redis): Promise<{ ok: boolean; version?: string; error?: string }> {
  try {
    const info = await redis.info("server")
    const version = /redis_version:(\d+)\.(\d+)\.(\d+)/.exec(info)
    if (!version) return { ok: true }
    const major = Number(version[1])
    const label = `${version[1]}.${version[2]}.${version[3]}`
    if (major >= 5) return { ok: true, version: label }
    return { ok: false, version: label, error: `Redis ${label} nao suporta BullMQ. Use o Redis 7 do Docker.` }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Falha ao verificar Redis" }
  }
}

fastify.setErrorHandler((error, _request, reply) => {
  reply.status(error.statusCode || 500).send({
    error: {
      code: (error as any).code || "INTERNAL_ERROR",
      message: error.message,
    },
  })
})

fastify.addHook("onClose", async () => {
  await mediaWorker?.close()
  await mediaQueue?.close()
  connection.disconnect()
})

const port = env.PORT || 3004
fastify
  .listen({ port, host: "0.0.0.0" })
  .then(() => console.log(`[media-service] port ${port}`))
  .catch(console.error)
