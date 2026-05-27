import { PrismaClient } from "@prisma/client"

const prisma = new PrismaClient()

async function main() {
  const passwordHash = "$2b$12$FtApjXaAyANxJERHk7q3OOBW2RvPhKTY/ifuQ4CpUIdmEjdOd0P/u"

  const user = await prisma.user.upsert({
    where: { email: "owner@viralyzer.local" },
    update: {},
    create: {
      name: "Viralyzer Owner",
      email: "owner@viralyzer.local",
      passwordHash,
    },
  })

  const organization = await prisma.organization.upsert({
    where: { slug: "viralyzer-demo" },
    update: {},
    create: {
      name: "Viralyzer Demo",
      slug: "viralyzer-demo",
      ownerId: user.id,
      plan: "PRO",
    },
  })

  await prisma.organizationMember.upsert({
    where: {
      organizationId_userId: {
        organizationId: organization.id,
        userId: user.id,
      },
    },
    update: { role: "OWNER" },
    create: {
      organizationId: organization.id,
      userId: user.id,
      role: "OWNER",
    },
  })

  const workspace = await prisma.workspace.upsert({
    where: { id: "demo-workspace" },
    update: {
      organizationId: organization.id,
      name: "Workspace Demo",
    },
    create: {
      id: "demo-workspace",
      organizationId: organization.id,
      name: "Workspace Demo",
    },
  })

  const account = await prisma.instagramAccount.upsert({
    where: { workspaceId: workspace.id },
    update: {
      organizationId: organization.id,
      username: "viralyzer_demo",
      displayName: "Viralyzer Demo",
      externalAccountId: "demo_ig_account",
      accessTokenEncrypted: "dev:token:placeholder",
      status: "ACTIVE",
    },
    create: {
      workspaceId: workspace.id,
      organizationId: organization.id,
      username: "viralyzer_demo",
      displayName: "Viralyzer Demo",
      externalAccountId: "demo_ig_account",
      accessTokenEncrypted: "dev:token:placeholder",
      status: "ACTIVE",
    },
  })

  await prisma.brandProfile.upsert({
    where: { instagramAccountId: account.id },
    update: {},
    create: {
      instagramAccountId: account.id,
      brandName: "Viralyzer Demo",
      niche: "Marketing digital",
      targetAudience: "Pequenas empresas e criadores",
      toneOfVoice: "Claro, pratico e confiante",
      description: "Perfil de demonstracao para validar o fluxo editorial.",
      preferredCtas: ["Comente", "Chame no direct"],
      recurrentHashtags: ["#socialmedia", "#conteudo"],
      forbiddenTerms: ["garantido"],
      preferredWords: ["planejamento", "consistencia"],
      contentGuidelines: "Evitar promessas absolutas e manter linguagem objetiva.",
    },
  })

  const postFixtures = [
    {
      id: "demo-post-draft",
      title: "Ideia de conteudo",
      status: "DRAFT" as const,
      scheduledAt: null,
      caption: "Rascunho inicial para validar o editor.",
    },
    {
      id: "demo-post-review",
      title: "Post para aprovacao",
      status: "PENDING_REVIEW" as const,
      scheduledAt: null,
      caption: "Conteudo aguardando revisao do time.",
    },
    {
      id: "demo-post-scheduled",
      title: "Post agendado",
      status: "SCHEDULED" as const,
      scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      caption: "Conteudo pronto para publicacao automatica.",
    },
  ]

  for (const fixture of postFixtures) {
    await prisma.post.upsert({
      where: { id: fixture.id },
      update: {
        title: fixture.title,
        status: fixture.status,
        scheduledAt: fixture.scheduledAt,
        caption: fixture.caption,
      },
      create: {
        id: fixture.id,
        organizationId: organization.id,
        instagramAccountId: account.id,
        createdById: user.id,
        title: fixture.title,
        contentType: "IMAGE",
        status: fixture.status,
        scheduledAt: fixture.scheduledAt,
        caption: fixture.caption,
        hashtags: ["#demo"],
        mentions: [],
        mediaUrls: [],
      },
    })
  }
}

main()
  .then(async () => {
    await prisma.$disconnect()
  })
  .catch(async (error) => {
    console.error(error)
    await prisma.$disconnect()
    process.exit(1)
  })
