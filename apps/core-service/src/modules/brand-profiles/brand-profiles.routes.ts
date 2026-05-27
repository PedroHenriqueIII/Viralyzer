import type { FastifyInstance } from "fastify"
import { z } from "zod"

const brandProfileSchema = z.object({
  brandName: z.string().min(1),
  niche: z.string().optional(),
  targetAudience: z.string().optional(),
  toneOfVoice: z.string().optional(),
  description: z.string().optional(),
  preferredCtas: z.array(z.string()).default([]),
  recurrentHashtags: z.array(z.string()).default([]),
  forbiddenTerms: z.array(z.string()).default([]),
  preferredWords: z.array(z.string()).default([]),
  contentGuidelines: z.string().optional(),
  timezone: z.string().default("America/Sao_Paulo"),
  bestPostingTimes: z.record(z.array(z.string())).optional(),
})

function canEditBrand(request: any) {
  return ["OWNER", "ADMIN", "EDITOR"].includes(request.userRole)
}

function forbidden(reply: any) {
  return reply.status(403).send({ error: { code: "FORBIDDEN", message: "Permissao insuficiente" } })
}

export default async function brandProfilesRoutes(fastify: FastifyInstance) {
  fastify.get("/instagram-accounts/:accountId/brand-profile", async (request, reply) => {
    const { accountId } = request.params as { accountId: string }
    const { organizationId } = request as any
    const account = await fastify.prisma.instagramAccount.findFirst({
      where: { id: accountId, organizationId },
      select: { id: true },
    })
    if (!account) {
      return reply.status(404).send({ error: { code: "ACCOUNT_NOT_FOUND", message: "Conta de Instagram não encontrada" } })
    }
    const profile = await fastify.prisma.brandProfile.findUnique({
      where: { instagramAccountId: accountId },
    })
    if (!profile) {
      return reply.status(404).send({ error: { code: "PROFILE_NOT_FOUND", message: "Perfil de marca não encontrado" } })
    }
    return { data: profile }
  })

  fastify.put("/instagram-accounts/:accountId/brand-profile", async (request, reply) => {
    if (!canEditBrand(request)) return forbidden(reply)
    const { accountId } = request.params as { accountId: string }
    const { organizationId } = request as any
    const body = brandProfileSchema.parse(request.body)
    const account = await fastify.prisma.instagramAccount.findFirst({
      where: { id: accountId, organizationId },
      select: { id: true },
    })
    if (!account) {
      return reply.status(404).send({ error: { code: "ACCOUNT_NOT_FOUND", message: "Conta de Instagram não encontrada" } })
    }
    const profile = await fastify.prisma.brandProfile.upsert({
      where: { instagramAccountId: accountId },
      create: { ...body, instagramAccountId: accountId },
      update: body,
    } as any)
    return { data: profile }
  })

  fastify.delete("/instagram-accounts/:accountId/brand-profile", async (request, reply) => {
    if (!canEditBrand(request)) return forbidden(reply)
    const { accountId } = request.params as { accountId: string }
    const { organizationId } = request as any

    const account = await fastify.prisma.instagramAccount.findFirst({
      where: { id: accountId, organizationId },
      select: { id: true },
    })
    if (!account) {
      return reply.status(404).send({ error: { code: "ACCOUNT_NOT_FOUND", message: "Conta de Instagram nao encontrada" } })
    }

    await fastify.prisma.brandProfile.deleteMany({ where: { instagramAccountId: accountId } })
    return { data: { success: true } }
  })
}
