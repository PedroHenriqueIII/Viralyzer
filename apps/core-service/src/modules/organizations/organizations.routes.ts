import type { FastifyInstance } from "fastify"
import { z } from "zod"

const createOrgSchema = z.object({
  name: z.string().min(1),
})

const updateWorkspaceSchema = z.object({
  name: z.string().min(1),
})
const memberSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(["OWNER", "ADMIN", "EDITOR", "REVIEWER", "CLIENT", "VIEWER"]),
})
const updateMemberSchema = memberSchema.pick({ role: true })

function canAdmin(request: any) {
  return ["OWNER", "ADMIN"].includes(request.userRole)
}

function forbidden(reply: any) {
  return reply.status(403).send({ error: { code: "FORBIDDEN", message: "Permissao insuficiente" } })
}

function assertCurrentOrg(request: any, reply: any, orgId: string) {
  if (orgId !== request.organizationId) {
    reply.status(403).send({ error: { code: "FORBIDDEN", message: "Organizacao fora do contexto do token" } })
    return false
  }
  return true
}

export default async function organizationsRoutes(fastify: FastifyInstance) {
  fastify.get("/organizations/me", async (request, reply) => {
    const { organizationId } = request as any
    const org = await fastify.prisma.organization.findUnique({
      where: { id: organizationId },
      include: {
        workspaces: { select: { id: true, name: true } },
        members: { select: { id: true, user: { select: { id: true, name: true, email: true } }, role: true } },
      },
    })
    return { data: org }
  })

  fastify.get("/organizations/:orgId", async (request, reply) => {
    const { orgId } = request.params as { orgId: string }
    if (!assertCurrentOrg(request, reply, orgId)) return reply
    const org = await fastify.prisma.organization.findUnique({
      where: { id: orgId },
      include: {
        workspaces: { select: { id: true, name: true } },
        members: { select: { id: true, user: { select: { id: true, name: true, email: true } }, role: true } },
      },
    })
    if (!org) return reply.status(404).send({ error: { code: "ORG_NOT_FOUND", message: "Organizacao nao encontrada" } })
    return { data: org }
  })

  fastify.put("/organizations/:orgId", async (request, reply) => {
    if (!canAdmin(request)) return forbidden(reply)
    const { orgId } = request.params as { orgId: string }
    if (!assertCurrentOrg(request, reply, orgId)) return reply
    const { organizationId } = request as any
    const body = createOrgSchema.parse(request.body)
    const existing = await fastify.prisma.organization.findUnique({ where: { id: organizationId } })
    if (!existing) {
      return reply.status(404).send({ error: { code: "ORG_NOT_FOUND", message: "Organização não encontrada" } })
    }
    await fastify.prisma.organization.update({
      where: { id: organizationId },
      data: { name: body.name },
    })
    return { data: { id: organizationId, ...body } }
  })

  fastify.delete("/organizations/:orgId", async (request, reply) => {
    if ((request as any).userRole !== "OWNER") return forbidden(reply)
    const { orgId } = request.params as { orgId: string }
    if (!assertCurrentOrg(request, reply, orgId)) return reply
    await fastify.prisma.organization.delete({ where: { id: orgId } })
    return { data: { success: true } }
  })

  fastify.get("/organizations/:orgId/workspaces", async (request, reply) => {
    const { orgId } = request.params as { orgId: string }
    if (!assertCurrentOrg(request, reply, orgId)) return reply
    const { organizationId } = request as any
    const workspaces = await fastify.prisma.workspace.findMany({
      where: { organizationId },
      include: { instagramAccount: true },
    })
    return { data: workspaces }
  })

  fastify.post("/organizations/:orgId/workspaces", async (request, reply) => {
    if (!canAdmin(request)) return forbidden(reply)
    const { orgId } = request.params as { orgId: string }
    if (!assertCurrentOrg(request, reply, orgId)) return reply
    const { organizationId } = request as any
    const { name } = request.body as { name: string }
    const workspace = await fastify.prisma.workspace.create({
      data: { organizationId, name },
    })
    return { data: workspace }
  })

  fastify.get("/workspaces/:workspaceId", async (request, reply) => {
    const { workspaceId } = request.params as { workspaceId: string }
    const { organizationId } = request as any
    const workspace = await fastify.prisma.workspace.findFirst({
      where: { id: workspaceId, organizationId },
      include: { instagramAccount: true },
    })
    if (!workspace) return reply.status(404).send({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace nao encontrado" } })
    return { data: workspace }
  })

  fastify.patch("/workspaces/:workspaceId", async (request, reply) => {
    if (!canAdmin(request)) return forbidden(reply)
    const { workspaceId } = request.params as { workspaceId: string }
    const { organizationId } = request as any
    const body = updateWorkspaceSchema.parse(request.body)
    const updated = await fastify.prisma.workspace.updateMany({
      where: { id: workspaceId, organizationId },
      data: { name: body.name },
    })
    if (updated.count === 0) {
      return reply.status(404).send({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace nao encontrado" } })
    }
    const workspace = await fastify.prisma.workspace.findUnique({ where: { id: workspaceId } })
    return { data: workspace }
  })

  fastify.delete("/workspaces/:workspaceId", async (request, reply) => {
    if (!canAdmin(request)) return forbidden(reply)
    const { workspaceId } = request.params as { workspaceId: string }
    const { organizationId } = request as any
    await fastify.prisma.workspace.deleteMany({ where: { id: workspaceId, organizationId } })
    return { data: { success: true } }
  })

  fastify.get("/organizations/:orgId/members", async (request, reply) => {
    const { orgId } = request.params as { orgId: string }
    if (!assertCurrentOrg(request, reply, orgId)) return reply
    const members = await fastify.prisma.organizationMember.findMany({
      where: { organizationId: orgId },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: "asc" },
    })
    return { data: members }
  })

  fastify.post("/organizations/:orgId/members", async (request, reply) => {
    if (!canAdmin(request)) return forbidden(reply)
    const { orgId } = request.params as { orgId: string }
    if (!assertCurrentOrg(request, reply, orgId)) return reply
    const body = memberSchema.parse(request.body)
    const member = await fastify.prisma.organizationMember.create({
      data: { organizationId: orgId, userId: body.userId, role: body.role },
      include: { user: { select: { id: true, name: true, email: true } } },
    })
    return reply.status(201).send({ data: member })
  })

  fastify.patch("/organizations/:orgId/members/:memberId", async (request, reply) => {
    if (!canAdmin(request)) return forbidden(reply)
    const { orgId, memberId } = request.params as { orgId: string; memberId: string }
    if (!assertCurrentOrg(request, reply, orgId)) return reply
    const body = updateMemberSchema.parse(request.body)
    const updated = await fastify.prisma.organizationMember.updateMany({
      where: { id: memberId, organizationId: orgId },
      data: { role: body.role },
    })
    if (updated.count === 0) return reply.status(404).send({ error: { code: "MEMBER_NOT_FOUND", message: "Membro nao encontrado" } })
    const member = await fastify.prisma.organizationMember.findUnique({
      where: { id: memberId },
      include: { user: { select: { id: true, name: true, email: true } } },
    })
    return { data: member }
  })

  fastify.delete("/organizations/:orgId/members/:memberId", async (request, reply) => {
    if (!canAdmin(request)) return forbidden(reply)
    const { orgId, memberId } = request.params as { orgId: string; memberId: string }
    if (!assertCurrentOrg(request, reply, orgId)) return reply
    await fastify.prisma.organizationMember.deleteMany({ where: { id: memberId, organizationId: orgId } })
    return { data: { success: true } }
  })
}
