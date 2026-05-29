import Fastify from "fastify"
import cors from "@fastify/cors"
import jwt from "@fastify/jwt"
import rateLimit from "@fastify/rate-limit"
import fp from "fastify-plugin"
import { env } from "./config/env.js"
import { prisma } from "@viralyzer/database"
import postsRoutes from "./modules/posts/posts.routes.js"
import organizationsRoutes from "./modules/organizations/organizations.routes.js"
import instagramRoutes from "./modules/instagram-accounts/instagram-accounts.routes.js"
import brandRoutes from "./modules/brand-profiles/brand-profiles.routes.js"
import calendarRoutes from "./modules/calendar/calendar.routes.js"
import llmIntegrationsRoutes from "./modules/llm-integrations/llm-integrations.routes.js"
import superAdminRoutes from "./modules/super-admin/super-admin.routes.js"

interface JwtPayload {
  sub: string
  organizationId?: string | null
  role: string
}

declare module "fastify" {
  interface FastifyInstance {
    prisma: typeof prisma
    authenticate: (request: any, reply: any) => Promise<void>
  }
}

const fastify = Fastify({
  logger: env.NODE_ENV === "development" ? true : { level: "info" },
  disableRequestLogging: env.NODE_ENV === "test",
})
const metrics = { requests: 0, errors: 0, startedAt: new Date().toISOString() }

// ─── Prisma Plugin ───
await fastify.register(fp(async (instance) => {
  instance.decorate("prisma", prisma)
  instance.addHook("onClose", async () => {
    await prisma.$disconnect()
  })
}))

// ─── JWT Plugin ───
await fastify.register(jwt, {
  secret: env.JWT_SECRET,
})

// ─── Auth Middleware Plugin ───
await fastify.register(fp(async (instance) => {
  instance.decorate(
    "authenticate",
    async (request: any, reply: any) => {
      try {
        const token = request.headers.authorization?.replace("Bearer ", "")
        if (!token) {
          return reply.status(401).send({ error: { code: "UNAUTHORIZED", message: "Token de autenticação não fornecido" } })
        }
        const payload = await instance.jwt.verify<JwtPayload>(token)
        request.user = payload
        request.organizationId = payload.organizationId
        request.userRole = payload.role
      } catch (err) {
        return reply.status(401).send({ error: { code: "INVALID_TOKEN", message: "Token inválido ou expirado" } })
      }
    }
  )
}))

// ─── CORS & Rate Limit ───
await fastify.register(cors, { origin: true, credentials: true })
await fastify.register(rateLimit, { max: 500, timeWindow: "1 minute" })
fastify.addHook("onResponse", async (_request, reply) => {
  metrics.requests += 1
  if (reply.statusCode >= 500) metrics.errors += 1
})

// ─── Health ───
fastify.get("/health", async () => ({
  status: "ok",
  service: "core-service",
  timestamp: new Date().toISOString(),
}))
fastify.get("/metrics", async () => ({ data: metrics }))

await fastify.register(async (instance) => {
  instance.addHook("onRequest", instance.authenticate)
  await instance.register(superAdminRoutes)
}, { prefix: "/api/v1" })

// ─── Protected Routes ───
await fastify.register(async (instance) => {
  instance.addHook("onRequest", instance.authenticate)
  instance.addHook("onRequest", async (request: any, reply: any) => {
    if (!request.organizationId) {
      return reply.status(401).send({ error: { code: "UNAUTHORIZED", message: "Organização não identificada" } })
    }
    const isMember = await instance.prisma.organizationMember.findFirst({
      where: { organizationId: request.organizationId, userId: request.user.sub },
    })
    if (!isMember) {
      return reply.status(403).send({ error: { code: "FORBIDDEN", message: "Você não tem acesso a esta organização" } })
    }
  })

  await instance.register(postsRoutes)
  await instance.register(organizationsRoutes)
  await instance.register(instagramRoutes)
  await instance.register(brandRoutes)
  await instance.register(calendarRoutes)
  await instance.register(llmIntegrationsRoutes)
}, { prefix: "/api/v1" })

// ─── Error Handler ───
fastify.setErrorHandler((error, request, reply) => {
  fastify.log.error({ err: error }, request.method + " " + request.url + " erro")
  return reply.status(error.statusCode || 500).send({
    error: {
      code: (error as any).code || "INTERNAL_SERVER_ERROR",
      message: error.message || "Erro interno do servidor",
    },
  })
})

// ─── Start ───
const port = env.PORT || 3002
try {
  await fastify.listen({ port, host: "0.0.0.0" })
  console.log(`[core-service] Running on port ${port}`)
} catch (err) {
  fastify.log.error(err)
  process.exit(1)
}
