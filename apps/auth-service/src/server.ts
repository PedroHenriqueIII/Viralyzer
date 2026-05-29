import Fastify from "fastify"
import type { FastifyReply } from "fastify"
import cors from "@fastify/cors"
import jwt from "@fastify/jwt"
import rateLimit from "@fastify/rate-limit"
import bcrypt from "bcrypt"
import { generateSlug } from "@viralyzer/utils"
import { env } from "./config/env.js"
import { prisma } from "@viralyzer/database"
import { AppError, Errors } from "./shared/errors/http-errors.js"
import { v4 as uuidv4 } from "uuid"
import Redis from "ioredis"

const fastify = Fastify({ logger: env.NODE_ENV === "development" })
const redis = new Redis(env.REDIS_URL)
const metrics = { requests: 0, errors: 0, startedAt: new Date().toISOString() }

fastify.addHook("onClose", async () => {
  redis.disconnect()
})

await fastify.register(cors, { origin: true, credentials: true })

// ─── JWT with typed secrets ───

fastify.register(jwt, {
  secret: env.JWT_SECRET,
})

await fastify.register(rateLimit, { max: 100, timeWindow: "1 minute" })

fastify.addHook("onResponse", async (_request, reply) => {
  metrics.requests += 1
  if (reply.statusCode >= 500) metrics.errors += 1
})

fastify.get("/metrics", async () => ({ data: metrics }))

const REFRESH_TTL_SECONDS = 60 * 60 * 24 * 7
const rolePermissions: Record<string, number> = {
  SUPER_ADMIN: 0xffff,
  OWNER: 0xffff,
  ADMIN: 0xffff,
  EDITOR: 0x0fff,
  REVIEWER: 0x00ff,
  CLIENT: 0x003f,
  VIEWER: 0x0001,
}

// ══════════════════════════════════════════════════════
//  HELPERS
// ══════════════════════════════════════════════════════

async function hashPassword(pw: string): Promise<string> {
  return bcrypt.hash(pw, 12)
}

async function comparePassword(pw: string, hash: string): Promise<boolean> {
  return bcrypt.compare(pw, hash)
}

function superAdminEmails() {
  return env.SUPER_ADMIN_EMAILS.split(",").map((email) => email.trim().toLowerCase()).filter(Boolean)
}

function isSuperAdminEmail(email: string) {
  return superAdminEmails().includes(email.toLowerCase())
}

async function signAccessToken(userId: string, organizationId?: string | null): Promise<string> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } })
  if (user?.email && isSuperAdminEmail(user.email)) {
    return fastify.jwt.sign(
      { sub: userId, organizationId: null, role: "SUPER_ADMIN", permissions: rolePermissions.SUPER_ADMIN, type: "access", scope: "platform" },
      { expiresIn: env.JWT_ACCESS_EXPIRES_IN },
    )
  }

  if (!organizationId) throw new AppError(401, "NO_ORG", "Usuario nao pertence a nenhuma organizacao")

  const role = await prisma.organizationMember.findFirst({
    where: { userId, organizationId },
    select: { role: true },
  }).then(m => m?.role ?? "VIEWER")

  return fastify.jwt.sign(
    { sub: userId, organizationId, role, permissions: rolePermissions[role] ?? 0, type: "access" },
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN },
  )
}

async function signRefreshToken(userId: string): Promise<string> {
  const jti = uuidv4()
  const token = fastify.jwt.sign(
    { sub: userId, jti, type: "refresh" },
    { expiresIn: env.JWT_REFRESH_EXPIRES_IN },
  )
  await redis.set(`refresh:${jti}`, userId, "EX", REFRESH_TTL_SECONDS)
  return token
}

function setRefreshCookie(reply: FastifyReply, token: string): void {
  const secure = env.NODE_ENV === "production" ? "; Secure" : ""
  reply.header(
    "Set-Cookie",
    `refresh_token=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${60 * 60 * 24 * 7}${secure}`,
  )
}

function clearRefreshCookie(reply: FastifyReply): void {
  reply.header("Set-Cookie", "refresh_token=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0")
}

function readCookie(cookieHeader: string | undefined, name: string): string | undefined {
  return cookieHeader
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1)
}

async function verifyToken<T extends Record<string, unknown>>(token: string): Promise<T> {
  return fastify.jwt.verify<T>(token)
}

function getRefreshToken(request: any): string | undefined {
  return readCookie(request.headers.cookie, "refresh_token") || request.body?.refreshToken
}

async function requireOrgAdmin(request: any, reply: any, organizationId: string) {
  const token = (request.headers.authorization as string)?.replace(/^Bearer\s+/i, "")
  if (!token) return reply.status(401).send({ error: { code: "NO_TOKEN", message: "Token nao fornecido" } })
  const { sub: userId } = await verifyToken<{ sub: string }>(token)
  const membership = await prisma.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId, userId } },
  })
  if (!membership || !["OWNER", "ADMIN"].includes(membership.role)) {
    return reply.status(403).send({ error: { code: "FORBIDDEN", message: "Voce nao pode gerenciar convites nesta organizacao" } })
  }
  return { userId }
}

async function requireAccessUser(request: any, reply: any) {
  const token = (request.headers.authorization as string)?.replace(/^Bearer\s+/i, "")
  if (!token) return reply.status(401).send({ error: { code: "NO_TOKEN", message: "Token nao fornecido" } })
  const payload = await verifyToken<{ sub: string }>(token)
  return { userId: payload.sub }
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
      slug: generateSlug(orgName || name),
      owner: { connect: { id: user.id } },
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
  setRefreshCookie(reply, refreshToken)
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
  if (!membership && !isSuperAdminEmail(user.email)) return Errors.Unauthorized("NO_ORG", "Usuário não pertence a nenhuma organização")

  const accessToken = await signAccessToken(user.id, membership?.organizationId)
  const refreshToken = await signRefreshToken(user.id)
  setRefreshCookie(reply, refreshToken)
  return {
    data: {
      user: { id: user.id, name: user.name, email: user.email },
      organizationId: membership?.organizationId ?? null,
      role: isSuperAdminEmail(user.email) ? "SUPER_ADMIN" : membership?.role,
      isSuperAdmin: isSuperAdminEmail(user.email),
      accessToken,
    },
  }
})

// ══════════════════════════════════════════════════════
//  REFRESH
// ══════════════════════════════════════════════════════

fastify.post("/auth/refresh", async (request, reply) => {
  const token = getRefreshToken(request)
  if (!token) return Errors.Unauthorized("NO_TOKEN", "Refresh token não fornecido")

  try {
    const payload = await verifyToken<{ sub: string; type: string; jti?: string }>(token)
    if (payload.type !== "refresh" || !payload.jti) {
      return Errors.Unauthorized("INVALID_REFRESH_TOKEN", "Refresh token inválido")
    }
    const [sessionUserId, blacklisted] = await Promise.all([
      redis.get(`refresh:${payload.jti}`),
      redis.get(`blacklist:${payload.jti}`),
    ])
    if (blacklisted || sessionUserId !== payload.sub) {
      return Errors.Unauthorized("REVOKED_REFRESH_TOKEN", "Refresh token revogado")
    }
    const membership = await prisma.organizationMember.findFirst({
      where: { userId: payload.sub },
      select: { organizationId: true },
    })
    const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: { email: true } })
    if (!membership && (!user?.email || !isSuperAdminEmail(user.email))) {
      return Errors.Unauthorized("NO_ORG", "Usuário não pertence a nenhuma organização")
    }
    const accessToken = await signAccessToken(payload.sub, membership?.organizationId)
    return { data: { accessToken } }
  } catch {
    return Errors.Unauthorized("INVALID_REFRESH_TOKEN", "Refresh token inválido")
  }
})

// ══════════════════════════════════════════════════════
//  LOGOUT
// ══════════════════════════════════════════════════════
fastify.post("/auth/logout", async (request, reply) => {
  const token = getRefreshToken(request)
  if (token) {
    try {
      const payload = await verifyToken<{ jti?: string; exp?: number; type?: string }>(token)
      if (payload.type === "refresh" && payload.jti) {
        const ttl = payload.exp ? Math.max(payload.exp - Math.floor(Date.now() / 1000), 1) : REFRESH_TTL_SECONDS
        await Promise.all([
          redis.del(`refresh:${payload.jti}`),
          redis.set(`blacklist:${payload.jti}`, "1", "EX", ttl),
        ])
      }
    } catch {
      // Cookie is cleared even when the token is already invalid.
    }
  }
  clearRefreshCookie(reply)
  return { data: { success: true } }
})

// ══════════════════════════════════════════════════════
//  ME
// ══════════════════════════════════════════════════════
fastify.get("/auth/me", async (request, reply) => {
  const token = (request.headers.authorization as string)?.replace(/^Bearer\s+/i, "")
  if (!token) return Errors.Unauthorized("NO_TOKEN", "Token não fornecido")

  try {
    const payload = await verifyToken<{ sub: string }>(token)
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        name: true,
        email: true,
        avatarUrl: true,
        createdAt: true,
        memberships: {
          include: {
            organization: {
              include: { workspaces: true },
            },
          },
        },
      },
    })
    if (!user) return Errors.Unauthorized("USER_NOT_FOUND", "Usuário não encontrado")
    return {
      data: {
        id: user.id,
        name: user.name,
        email: user.email,
        avatarUrl: user.avatarUrl,
        createdAt: user.createdAt,
        isSuperAdmin: isSuperAdminEmail(user.email),
        organizations: user.memberships.map((membership) => ({
          id: membership.organization.id,
          name: membership.organization.name,
          slug: membership.organization.slug,
          plan: membership.organization.plan,
          role: membership.role,
          workspaces: membership.organization.workspaces,
        })),
      },
    }
  } catch {
    return Errors.Unauthorized("INVALID_TOKEN", "Token inválido")
  }
})

// ══════════════════════════════════════════════════════
//  INVITE
// ══════════════════════════════════════════════════════
fastify.patch<{
  Body: { name?: string; avatarUrl?: string; password?: string }
}>("/auth/me", async (request, reply) => {
  const auth = await requireAccessUser(request, reply)
  if (!auth || "statusCode" in auth) return auth
  const { name, avatarUrl, password } = request.body
  const user = await prisma.user.update({
    where: { id: auth.userId },
    data: {
      ...(name ? { name } : {}),
      ...(avatarUrl !== undefined ? { avatarUrl } : {}),
      ...(password ? { passwordHash: await hashPassword(password) } : {}),
    },
    select: { id: true, name: true, email: true, avatarUrl: true, createdAt: true, updatedAt: true },
  })
  return { data: user }
})

fastify.delete("/auth/me", async (request, reply) => {
  const auth = await requireAccessUser(request, reply)
  if (!auth || "statusCode" in auth) return auth
  await prisma.$transaction(async (tx) => {
    const ownedOrgs = await tx.organization.findMany({ where: { ownerId: auth.userId }, select: { id: true } })
    await tx.organization.deleteMany({ where: { id: { in: ownedOrgs.map((org) => org.id) } } })
    await tx.organizationMember.deleteMany({ where: { userId: auth.userId } })
    await tx.user.delete({ where: { id: auth.userId } })
  })
  clearRefreshCookie(reply)
  return { data: { success: true } }
})

fastify.post<{
  Body: { organizationId: string; email: string; role: string }
}>("/auth/invite", async (request, reply) => {
  const { organizationId, email, role } = request.body as { organizationId: string; email: string; role: string }
  const token = (request.headers.authorization as string)?.replace(/^Bearer\s+/i, "")
  if (!token) return Errors.Unauthorized("NO_TOKEN", "Token não fornecido")

  // Verify inviter belongs to org
  const { sub: inviterId } = await verifyToken<{ sub: string }>(token)
  const membership = await prisma.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId, userId: inviterId } },
  })
  if (!membership || !["OWNER", "ADMIN"].includes(membership.role)) {
    return Errors.Forbidden("FORBIDDEN", "Você não pode convidar membros nesta organização")
  }

  const inviteCode = uuidv4()
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  const invite = await prisma.invitation.create({
    data: {
      organizationId,
      email,
      role: role as any,
      token: inviteCode,
      invitedById: inviterId,
      expiresAt,
    },
  })

  return {
    data: {
      inviteCode: invite.token,
      organizationId,
      email,
      role: invite.role,
      expiresAt: invite.expiresAt.toISOString(),
      emailSent: false,
    },
  }
})

fastify.get<{ Querystring: { organizationId: string } }>("/auth/invites", async (request, reply) => {
  const { organizationId } = request.query
  const admin = await requireOrgAdmin(request, reply, organizationId)
  if (!admin || "statusCode" in admin) return admin
  const invites = await prisma.invitation.findMany({
    where: { organizationId },
    orderBy: { createdAt: "desc" },
  })
  return { data: invites }
})

fastify.get<{ Params: { id: string }; Querystring: { organizationId: string } }>("/auth/invites/:id", async (request, reply) => {
  const { organizationId } = request.query
  const admin = await requireOrgAdmin(request, reply, organizationId)
  if (!admin || "statusCode" in admin) return admin
  const invite = await prisma.invitation.findFirst({ where: { id: request.params.id, organizationId } })
  if (!invite) return Errors.NotFound("INVITE_NOT_FOUND", "Convite nao encontrado")
  return { data: invite }
})

fastify.patch<{
  Params: { id: string }
  Body: { organizationId: string; role?: string; expiresAt?: string }
}>("/auth/invites/:id", async (request, reply) => {
  const { organizationId, role, expiresAt } = request.body
  const admin = await requireOrgAdmin(request, reply, organizationId)
  if (!admin || "statusCode" in admin) return admin
  const updated = await prisma.invitation.updateMany({
    where: { id: request.params.id, organizationId, acceptedAt: null },
    data: {
      ...(role ? { role: role as any } : {}),
      ...(expiresAt ? { expiresAt: new Date(expiresAt) } : {}),
    },
  })
  if (updated.count === 0) return Errors.NotFound("INVITE_NOT_FOUND", "Convite nao encontrado")
  const invite = await prisma.invitation.findUnique({ where: { id: request.params.id } })
  return { data: invite }
})

fastify.delete<{
  Params: { id: string }
  Querystring: { organizationId: string }
}>("/auth/invites/:id", async (request, reply) => {
  const { organizationId } = request.query
  const admin = await requireOrgAdmin(request, reply, organizationId)
  if (!admin || "statusCode" in admin) return admin
  await prisma.invitation.deleteMany({ where: { id: request.params.id, organizationId } })
  return { data: { success: true } }
})

fastify.post<{
  Body: { type?: string; data?: { object?: { metadata?: Record<string, string>; customer?: string; plan?: string } } }
}>("/billing/stripe/webhook", async (request, reply) => {
  const event = request.body
  const object = event.data?.object
  const organizationId = object?.metadata?.organizationId
  const requestedPlan = object?.metadata?.plan || object?.plan
  const plan = requestedPlan?.toUpperCase()

  if (!organizationId || !["STARTER", "PRO", "AGENCY"].includes(plan ?? "")) {
    return reply.status(202).send({ data: { ignored: true } })
  }

  const org = await prisma.organization.update({
    where: { id: organizationId },
    data: {
      plan: plan as "STARTER" | "PRO" | "AGENCY",
      stripeCustomerId: object?.customer,
    },
  })

  return { data: { organizationId: org.id, plan: org.plan } }
})

// ══════════════════════════════════════════════════════
//  ERROR HANDLER
// ══════════════════════════════════════════════════════
fastify.setErrorHandler((error, request, reply) => {
  if (error instanceof AppError) {
    return reply.status(error.statusCode).send({
      error: { code: (error as any).code || "ERROR", message: error.message },
    })
  }
  return reply.status(error.statusCode || 500).send({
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
