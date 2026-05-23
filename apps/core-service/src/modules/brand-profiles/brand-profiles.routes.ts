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

export default async function brandProfilesRoutes(fastify: FastifyInstance) {
  fastify.get("/instagram-accounts/:accountId/brand-profile", async (request, reply) => {
    const { accountId } = request.params as { accountId: string }
    const profile = await fastify.prisma.brandProfile.findUnique({
      where: { instagramAccountId: accountId },
    })
    if (!profile) {
      return reply.status(404).send({ error: { code: "PROFILE_NOT_FOUND", message: "Perfil de marca não encontrado" } })
    }
    return { data: profile }
  })

  fastify.put("/instagram-accounts/:accountId/brand-profile", async (request, reply) => {
    const { accountId } = request.params as { accountId: string }
    const body = brandProfileSchema.parse(request.body)
    const profile = await fastify.prisma.brandProfile.upsert({
      where: { instagramAccountId: accountId },
      create: { instagramAccountId: accountId, brandName: body.brandName || "New Brand" },
      update: body,
    } as any)
    return { data: profile }
  })
}
