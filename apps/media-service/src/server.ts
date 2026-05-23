import Fastify from "fastify"
import cors from "@fastify/cors"
import multipart from "@fastify/multipart"
import rateLimit from "@fastify/rate-limit"
import { prisma } from "@viralyzer/database"
import { env } from "./config/env.js"
import { Errors } from "./shared/errors/http-errors.js"
import path from "node:path"

const fastify = Fastify({ logger: env.NODE_ENV === "development" })
await fastify.register(cors, { origin: true })
await fastify.register(multipart, { limits: { fileSize: 1_073_741_824 /* 1 GB */ } })
await fastify.register(rateLimit, { max: 50, timeWindow: "1 minute" })

const ALLOWED_IMAGE = new Set(["image/jpeg", "image/png", "image/webp"])
const ALLOWED_VIDEO = new Set(["video/mp4", "video/quicktime", "video/mov"])
const ALLOWED = new Set([...ALLOWED_IMAGE, ...ALLOWED_VIDEO])

const MAX_SIZES: Record<string, number> = {
  "image/jpeg": 8 * 1024 * 1024,
  "image/png": 8 * 1024 * 1024,
  "image/webp": 8 * 1024 * 1024,
  "video/mp4": 1 * 1024 * 1024 * 1024,
  "video/quicktime": 1 * 1024 * 1024 * 1024,
  "video/mov": 1 * 1024 * 1024 * 1024,
}

// ─── Health ───
fastify.get("/health", async () => ({ status: "ok", service: "media-service" }))

// ─── Generate Presigned Upload URL ───
fastify.post<{
  Body: { fileName: string; mimeType: string; orgId: string; context: "post" | "reference" | "avatar"; contextId?: string }
}>("/media/upload-url", async (request, reply) => {
  const { fileName, mimeType, orgId, context, contextId } = request.body as any
  const key = buildKey(orgId, context, contextId, fileName)
  // Em produção: gerar presign URL real do Cloudflare R2 / S3
  // Aqui usamos uma URL placeholder
  const url = `${env.R2_PUBLIC_BASE_URL || "http://localhost:9000"}/${key}`
  return { data: { url, key, expiresIn: 300 } }
})

// ─── Confirm Upload (faça upload e notifica) ───
fastify.post("/media/confirm-upload", async (request, reply) => {
  const { key, mimeType, size } = request.body as { key: string; mimeType: string; size: number }
  // Em produção: validar que o arquivo existe no storage antes de confirmar
  return { data: { url: `${env.R2_PUBLIC_BASE_URL}/${key}` } }
})

// ─── Get Media Metadata ───
fastify.get("/media/:id", async (request) => {
  const { id } = request.params as { id: string }
  const file = await prisma.$queryRaw<any>`SELECT * FROM media_files WHERE id = ${id} LIMIT 1`
  return { data: file }
})

// ─── Delete Media ───
fastify.delete("/media/:id", async (request) => {
  await prisma.$executeRaw`DELETE FROM media_files WHERE id = ${request.params as any.id}`
  return { data: { deleted: true } }
})

function buildKey(orgId: string, context: string, contextId?: string, fileName?: string): string {
  const ext = fileName ? path.extname(fileName) : ""
  const ts = Date.now()
  return `organizations/${orgId}/${context}${contextId ? `/${contextId}` : ""}/${ts}${ext}`
}

fastify.setErrorHandler((error, request, reply) => {
  reply.status(error.statusCode || 500).send({ error: { code: "INTERNAL_ERROR", message: error.message } })
})

const port = env.PORT || 3004
fastify.listen({ port, host: "0.0.0.0" }).then(() => console.log(`[media-service] port ${port}`)).catch(console.error)
