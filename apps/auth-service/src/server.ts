import Fastify from "fastify"
import cors from "@fastify/cors"
import jwt from "@fastify/jwt"
import rateLimit from "@fastify/rate-limit"
import * as jose from "jose"
import bcrypt from "bcrypt"
import { prisma } from "@viralyzer/database"
import { env } from "./config/env.js"
import { Errors } from "./shared/errors/http-errors.js"
import { v4 as uuidv4 } from "uuid"

const fastify = Fastify({ logger: env.NODE_ENV === "development" })

await fastify.register(cors, { origin: true, credentials: true })

// ─── JWT with typed secrets ───

fastify.decorate(
  "verifyJwt",
  async <T extends jose.JWTPayload = jose.JWTPayload>(
    token: string,
    secret?: string,
  ): Promise<T> => {
    const secretKey = secret ?? env.INTERNAL_SERVICE_TOKEN
    const { payload, protectedHeader } = await jose.jwtVerify(token as string, secretKey)
    return payload as any as T
  }
)

fastify.register(jwt, {
  secret: env.INTERNAL_SERVICE_TOKEN.slice(0, 32),
})

await fastify.register(rateLimit, { max: 100, timeWindow: "1 minute" })

// ══════════════════════════════════════════════════════
//  HELPERS
// ══════════════════════════════════════════════════════

function getAccessTokenSecret(): string {
  return env.INTERNAL_SERVICE_TOKEN
}

async function hashPassword(pw: string): Promise<string> {
  return bcrypt.hash(pw, 12)
}

async function comparePassword(pw: string, hash: string): Promise<boolean> {
  return bcrypt.compare(pw, hash)
}

async function signAccessToken(userId: string, organizationId: string): Promise<string> {
  const role = await prisma.organizationMember.findFirst({
    where: { userId, organizationId },
    select: { role: true },
  }).then(m => m?.role ?? "VIEWER")

  return fastify.jwt.sign(
    { sub: userId, organizationId, role, type: "access" },
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN },
  )
}

async function signRefreshToken(userId: string): Promise<string> {
  return fastify.jwt.sign(
    { sub: userId, type: "refresh" },
    { expiresIn: env.JWT_REFRESH_EXPIRES_IN },
  )
}

// ══════════════════════════════════════════════════════
//  HEALTH
// ══════════════════════════════════════════════════════
fastify.get("/health", async () => ({ status: "ok", service: "auth-service" }))

// ══════════════════════════════════════════════════════
//  REGISTER
// ══════════════════════════════════════════════════════
fastify.post<{
  Body: { name: string; email: string; password: string; orgName?: string }
}>("/auth/register", async (request, reply) => {
  const { name, email, password, orgName } = request.body
  if (!name || !email || !password) {
    return Errors.BadRequest("MISSING_FIELDS", "Nome, e-mail e senha são obrigatórios")
  }
  if (password.length < 6) {
    return Errors.BadRequest("WEAK_PASSWORD", "Senha deve ter pelo menos 6 caracteres")
  }

  const existing = await prisma.user.findUnique({ where: { email } })
  if (existing) return Errors.Conflict("EMAIL_EXISTS", "E-mail já cadastrado")

  const passwordHash = await hashPassword(password)
  const user = await prisma.user.create({
    data: { name, email, passwordHash },
    select: { id: true, name: true, email: true, createdAt: true },
  })

  const org = await prisma.organization.create({
    data: {
      name: orgName || `${name}'s Org`,
      ownerId: user.id,
      plan: "STARTER",
    },
  })

  await prisma.workspace.create({
    data: { organizationId: org.id, name: `${org.name} - Workspace 1` },
  })

  await prisma.organizationMember.create({
    data: { organizationId: org.id, userId: user.id, role: "OWNER" },
  })

  const accessToken = await signAccessToken(user.id, org.id)
  const refreshToken = await signRefreshToken(user.id)
  reply.setCookie("refresh_token", refreshToken, {
    httpOnly: true,
    path: "/",
    sameSite: "strict",
    secure: env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 7,
  })
  return { data: { user, org, accessToken } }
})

// ══════════════════════════════════════════════════════
//  LOGIN
// ══════════════════════════════════════════════════════
fastify.post<{
  Body: { email: string; password: string }
}>("/auth/login", async (request, reply) => {
  const { email, password } = request.body
  const user = await prisma.user.findUnique({ where: { email } })
  if (!user) {
    return Errors.Unauthorized("INVALID_CREDENTIALS", "E-mail ou senha inválidos")
  }

  const ok = await comparePassword(password, user.passwordHash)
  if (!ok) return Errors.Unauthorized("INVALID_CREDENTIALS", "E-mail ou senha inválidos")

  const membership = await prisma.organizationMember.findFirst({
    where: { userId: user.id },
    select: { organizationId: true, role: true },
  })
  if (!membership) return Errors.Unauthorized("NO_ORG", "Usuário não pertence a nenhuma organização")

  const accessToken = await signAccessToken(user.id, membership.organizationId)
  const refreshToken = await signRefreshToken(user.id)
  reply.setCookie("refresh_token", refreshToken, {
    httpOnly: true,
    path: "/",
    sameSite: "strict",
    secure: env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 7,
  })
  return {
    data: {
      user: { id: user.id, name: user.name, email: user.email },
      organizationId: membership.organizationId,
      role: membership.role,
      accessToken,
    },
  }
})

// ══════════════════════════════════════════════════════
//  REFRESH
// ══════════════════════════════════════════════════════

fastify.post("/auth/refresh", async (request, reply) => {
  const token = (request.cookies.refresh_token as string) || (request.body as any)?.refreshToken
  if (!token) return Errors.Unauthorized("NO_TOKEN", "Refresh token não fornecido")

  try {
    const payload = await jose.jwtVerify(token, env.INTERNAL_SERVICE_TOKEN) as any
    const accessToken = await signAccessToken(payload.sub)
    return { data: { accessToken } }
  } catch {
    return Errors.Unauthorized("INVALID_REFRESH_TOKEN", "Refresh token inválido")
  }
})

// ══════════════════════════════════════════════════════
//  LOGOUT
// ══════════════════════════════════════════════════════
fastify.post("/auth/logout", async (request, reply) => {
  reply.clearCookie("refresh_token", { path: "/", sameSite: "strict" })
  // In production: add token to Redis blacklist here
  return { data: { success: true } }
})

// ══════════════════════════════════════════════════════
//  ME
// ══════════════════════════════════════════════════════
fastify.get("/auth/me", async (request, reply) => {
  const token = (request.headers.authorization as string)?.replace(/^Bearer\s+/i, "")
  if (!token) return Errors.Unauthorized("NO_TOKEN", "Token não fornecido")

  try {
    const payload = await fastify.verifyJwt<{ sub: string }>(token)
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, name: true, email: true, avatarUrl: true, createdAt: true },
    })
    if (!user) return Errors.Unauthorized("USER_NOT_FOUND", "Usuário não encontrado")
    return { data: user }
  } catch {
    return Errors.Unauthorized("INVALID_TOKEN", "Token inválido")
  }
})

// ══════════════════════════════════════════════════════
//  INVITE
// ══════════════════════════════════════════════════════
fastify.post<{
  Body: { organizationId: string; email: string; role: string }
}>("/auth/invite", async (request, reply) => {
  const { organizationId, email, role } = request.body as { organizationId: string; email: string; role: string }
  // Verify inviter belongs to org
  const { sub: inviterId } = (request as any).user
  const membership = await prisma.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId, userId: inviterId } },
  })
  if (!membership || !["OWNER", "ADMIN"].includes(membership.role)) {
    return Errors.Forbidden("FORBIDDEN", "Você não pode convidar membros nesta organização")
  }

  const inviteCode = uuidv4()
  // In production: store in Invite model + send email via Resend
  return {
    data: {
      inviteCode,
      organizationId,
      email,
      role,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    },
  }
})

// ══════════════════════════════════════════════════════
//  ERROR HANDLER
// ══════════════════════════════════════════════════════
fastify.setErrorHandler((error, request, reply) => {
  if (error instanceof Errors.NotFound.constructor) {
    return reply.status(error.statusCode).send({
      error: { code: (error as any).code || "ERROR", message: error.message },
    })
  }
  reply.status(error.statusCode || 500).send({
    error: {
      code: (error as any).code || "INTERNAL_ERROR",
      message: error.message || "Erro interno",
    },
  })
})

// ══════════════════════════════════════════════════════
//  START
// ══════════════════════════════════════════════════════
const port = env.PORT || 3001
try {
  await fastify.listen({ port, host: "0.0.0.0" })
  console.log(`[auth-service] Running on port ${port}`)
} catch (err) {
  console.error(err)
  process.exit(1)
}
