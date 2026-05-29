import { randomUUID } from "node:crypto"
import { prisma } from "@viralyzer/database"
import type { CoreClient } from "./core-client.js"

interface AgentContext {
  organizationId: string
  workspaceId: string
  conversationId?: string
  messageId?: string
  instagramAccountId?: string
  userId: string
  coreServiceUrl: string
  accessToken?: string
  imageModel?: MediaGenerationModel | null
  videoModel?: MediaGenerationModel | null
}

type ToolInput = Record<string, unknown>

type ToolResult = Record<string, unknown>

type MediaGenerationModel = {
  id: string
  provider: string
  apiKey: string
  model: string
  baseUrl?: string | null
  imageEndpoint?: string | null
  videoEndpoint?: string | null
}

const FIRECRAWL_DEFAULT_BASE_URL = "https://api.firecrawl.dev"
const FIRECRAWL_SEARCH_SOURCES = new Set(["web", "images", "news"])
const FIRECRAWL_SCRAPE_FORMATS = new Set(["markdown", "summary", "links", "html", "rawHtml", "screenshot"])
const FIRECRAWL_TIME_RANGES: Record<string, string> = {
  hour: "qdr:h",
  day: "qdr:d",
  week: "qdr:w",
  month: "qdr:m",
  year: "qdr:y",
}

async function callCore<T = any>(
  client: CoreClient,
  method: "get" | "post" | "patch" | "delete",
  path: string,
  body?: ToolInput,
) {
  return client.request<T>(method, path, body)
}

function isUsableSecret(value?: string) {
  return Boolean(value && value !== "placeholder" && !value.startsWith("your_"))
}

function hasUsableOpenAiKey() {
  return isUsableSecret(process.env.OPENAI_API_KEY)
}

function openAiMediaEndpoint(model: MediaGenerationModel, kind: "image" | "video") {
  const configured = kind === "image" ? model.imageEndpoint : model.videoEndpoint
  if (configured) return configured
  const baseUrl = (model.baseUrl || (model.provider === "OPENAI" ? "https://api.openai.com/v1" : "")).replace(/\/+$/, "")
  return kind === "image" ? `${baseUrl}/images/generations` : `${baseUrl}/videos`
}

async function recordModelUsage(input: {
  ctx: AgentContext
  integration?: MediaGenerationModel | null
  provider: string
  model: string
  operation: string
  inputJson?: unknown
  outputJson?: unknown
  status: string
  errorMessage?: string
}) {
  try {
    await prisma.aiModelUsageLog.create({
      data: {
        workspaceId: input.ctx.workspaceId,
        userId: input.ctx.userId,
        integrationId: input.integration?.id,
        provider: input.provider,
        model: input.model,
        operation: input.operation,
        inputJson: input.inputJson as any,
        outputJson: input.outputJson as any,
        status: input.status,
        errorMessage: input.errorMessage,
      },
    })
  } catch {
    // Usage logs must not break agent actions.
  }
}

const APPROVAL_PATTERNS = [
  "sim",
  "aprovado",
  "pode criar",
  "envia para posts",
  "salva esse post",
  "ok pode seguir",
  "ok, pode seguir",
  "pode seguir",
  "crie o post",
  "salvar em posts",
]

function normalizeApprovalText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[.!?]/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

export function isApprovalIntent(value: string) {
  const normalized = normalizeApprovalText(value)
  if (!normalized) return false
  return APPROVAL_PATTERNS.some((pattern) => normalized === pattern || normalized.includes(pattern))
}

function proposalStringArray(value: unknown) {
  return (Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [])
    .map((item) => String(item).trim())
    .filter(Boolean)
}

function normalizeProposalContentType(value: unknown) {
  const type = typeof value === "string" ? value.toUpperCase() : "IMAGE"
  return ["IMAGE", "CAROUSEL", "REELS", "STORY"].includes(type) ? type : "IMAGE"
}

function proposalPreview(proposal: any) {
  return {
    id: proposal.id,
    status: proposal.status,
    title: proposal.title,
    contentType: proposal.contentType,
    caption: proposal.caption,
    hashtags: proposal.hashtags,
    mediaUrls: proposal.mediaUrls,
    imagePrompt: proposal.imagePrompt,
    videoPrompt: proposal.videoPrompt,
    scheduledAt: proposal.scheduledAt,
    instagramAccountId: proposal.instagramAccountId,
  }
}

async function recordAudit(input: {
  organizationId: string
  workspaceId?: string | null
  userId?: string | null
  event: string
  entityType?: string
  entityId?: string
  status?: string
  metadata?: unknown
}) {
  try {
    await prisma.auditLog.create({
      data: {
        organizationId: input.organizationId,
        workspaceId: input.workspaceId ?? undefined,
        userId: input.userId ?? undefined,
        event: input.event,
        entityType: input.entityType,
        entityId: input.entityId,
        status: input.status,
        metadata: input.metadata as any,
      },
    })
  } catch {
    // Audit logs must not break agent actions.
  }
}

function normalizeProposalInput(input: ToolInput, ctx: AgentContext) {
  const mediaUrls = proposalStringArray(input.mediaUrls ?? input.media_urls)
  const contentType = normalizeProposalContentType(input.contentType ?? input.content_type)
  const scheduledRaw = input.scheduledAt ?? input.scheduled_at
  const scheduledAt = scheduledRaw ? new Date(String(scheduledRaw)) : null
  return {
    organizationId: ctx.organizationId,
    workspaceId: ctx.workspaceId,
    conversationId: ctx.conversationId,
    messageId: ctx.messageId,
    userId: ctx.userId,
    instagramAccountId: String(input.instagramAccountId ?? input.instagram_account_id ?? ctx.instagramAccountId ?? "") || null,
    title: typeof input.title === "string" ? input.title : null,
    contentType,
    caption: typeof input.caption === "string" ? input.caption : null,
    hashtags: proposalStringArray(input.hashtags),
    mentions: proposalStringArray(input.mentions),
    mediaUrls,
    imagePrompt: typeof input.imagePrompt === "string" ? input.imagePrompt : typeof input.image_prompt === "string" ? input.image_prompt : null,
    videoPrompt: typeof input.videoPrompt === "string" ? input.videoPrompt : typeof input.video_prompt === "string" ? input.video_prompt : null,
    referenceBrief: input.referenceBrief ?? input.reference_brief ?? undefined,
    briefing: typeof input.briefing === "string" ? input.briefing : null,
    callToAction: typeof input.callToAction === "string" ? input.callToAction : typeof input.call_to_action === "string" ? input.call_to_action : null,
    objective: typeof input.objective === "string" ? input.objective : null,
    scheduledAt: scheduledAt && !Number.isNaN(scheduledAt.getTime()) ? scheduledAt : null,
  }
}

export async function createPostProposal(input: ToolInput, ctx: AgentContext): Promise<ToolResult> {
  if (!ctx.conversationId) return { error: "Conversa obrigatoria para criar proposta." }
  const payload = normalizeProposalInput(input, ctx)
  await prisma.agentPostProposal.updateMany({
    where: { conversationId: ctx.conversationId, workspaceId: ctx.workspaceId, status: "PENDING" },
    data: { status: "SUPERSEDED" },
  })
  const proposal = await prisma.agentPostProposal.create({
    data: {
      ...payload,
      conversationId: ctx.conversationId,
      messageId: ctx.messageId,
      payload: payload as any,
    } as any,
  })
  await recordAudit({
    organizationId: ctx.organizationId,
    workspaceId: ctx.workspaceId,
    userId: ctx.userId,
    event: "agent_generated_post_proposal",
    entityType: "agent_post_proposal",
    entityId: proposal.id,
    status: proposal.status,
    metadata: proposalPreview(proposal),
  })
  return {
    proposal: proposalPreview(proposal),
    requiresApproval: true,
    message: "Proposta criada. Mostre a previa e peca aprovacao explicita antes de enviar para Posts.",
  }
}

export async function updatePostProposal(input: ToolInput, ctx: AgentContext): Promise<ToolResult> {
  const proposalId = String(input.proposal_id ?? input.proposalId ?? "")
  const where = proposalId
    ? { id: proposalId, organizationId: ctx.organizationId, workspaceId: ctx.workspaceId }
    : { conversationId: ctx.conversationId ?? "", organizationId: ctx.organizationId, workspaceId: ctx.workspaceId, status: "PENDING" as const }
  const proposal = await prisma.agentPostProposal.findFirst({ where: where as any, orderBy: { createdAt: "desc" } })
  if (!proposal) return { error: "Proposta pendente nao encontrada." }
  if (proposal.status !== "PENDING") return { error: "Somente propostas pendentes podem ser ajustadas." }
  const patch = normalizeProposalInput({ ...((proposal.payload as any) ?? {}), ...input }, { ...ctx, instagramAccountId: proposal.instagramAccountId ?? ctx.instagramAccountId })
  const updated = await prisma.agentPostProposal.update({
    where: { id: proposal.id },
    data: {
      title: patch.title,
      contentType: patch.contentType as any,
      caption: patch.caption,
      hashtags: patch.hashtags,
      mentions: patch.mentions,
      mediaUrls: patch.mediaUrls,
      imagePrompt: patch.imagePrompt,
      videoPrompt: patch.videoPrompt,
      referenceBrief: patch.referenceBrief as any,
      briefing: patch.briefing,
      callToAction: patch.callToAction,
      objective: patch.objective,
      scheduledAt: patch.scheduledAt,
      payload: patch as any,
    },
  })
  await recordAudit({
    organizationId: ctx.organizationId,
    workspaceId: ctx.workspaceId,
    userId: ctx.userId,
    event: "agent_updated_post_proposal",
    entityType: "agent_post_proposal",
    entityId: updated.id,
    status: updated.status,
    metadata: proposalPreview(updated),
  })
  return { proposal: proposalPreview(updated), requiresApproval: true }
}

export async function approvePostProposal(proposalId: string | undefined, ctx: AgentContext): Promise<ToolResult> {
  const proposal = proposalId
    ? await prisma.agentPostProposal.findFirst({ where: { id: proposalId, organizationId: ctx.organizationId, workspaceId: ctx.workspaceId } })
    : await prisma.agentPostProposal.findFirst({
        where: { conversationId: ctx.conversationId ?? "", organizationId: ctx.organizationId, workspaceId: ctx.workspaceId, status: "PENDING" },
        orderBy: { createdAt: "desc" },
      })
  if (!proposal) return { error: "Proposta pendente nao encontrada." }
  if (proposal.status !== "PENDING") return { error: `Proposta nao esta pendente (${proposal.status}).` }
  if (!proposal.instagramAccountId) return { error: "Proposta sem conta Instagram selecionada." }
  const account = await prisma.instagramAccount.findFirst({
    where: { id: proposal.instagramAccountId, organizationId: ctx.organizationId, workspaceId: ctx.workspaceId },
  })
  if (!account) return { error: "Conta Instagram da proposta nao encontrada no workspace." }

  const post = await prisma.post.create({
    data: {
      organizationId: ctx.organizationId,
      instagramAccountId: proposal.instagramAccountId,
      createdById: ctx.userId,
      title: proposal.title,
      contentType: proposal.contentType,
      caption: proposal.caption,
      hashtags: proposal.hashtags,
      mentions: proposal.mentions,
      mediaUrls: proposal.mediaUrls,
      imagePrompt: proposal.imagePrompt,
      videoPrompt: proposal.videoPrompt,
      referenceBrief: proposal.referenceBrief as any,
      briefing: proposal.briefing,
      callToAction: proposal.callToAction,
      objective: proposal.objective,
      scheduledAt: proposal.scheduledAt,
      status: "PENDING_REVIEW",
    } as any,
    include: { instagramAccount: { select: { id: true, username: true, displayName: true, workspaceId: true } } },
  })
  await prisma.postVersion.create({
    data: {
      postId: post.id,
      caption: post.caption,
      hashtags: post.hashtags,
      mentions: post.mentions,
      mediaUrls: post.mediaUrls,
      changedById: ctx.userId,
      changeReason: "Criado a partir de proposta aprovada no agente",
    },
  })
  await prisma.agentPostProposal.update({
    where: { id: proposal.id },
    data: { status: "APPROVED", approvedAt: new Date(), createdPostId: post.id },
  })
  await recordAudit({
    organizationId: ctx.organizationId,
    workspaceId: ctx.workspaceId,
    userId: ctx.userId,
    event: "user_approved_agent_proposal",
    entityType: "agent_post_proposal",
    entityId: proposal.id,
    status: "APPROVED",
    metadata: { postId: post.id },
  })
  await recordAudit({
    organizationId: ctx.organizationId,
    workspaceId: ctx.workspaceId,
    userId: ctx.userId,
    event: "post_created_pending_approval",
    entityType: "post",
    entityId: post.id,
    status: post.status,
    metadata: { proposalId: proposal.id },
  })
  return {
    post,
    proposal: { id: proposal.id, status: "APPROVED" },
    message: "Proposta aprovada. O post foi enviado para Posts com status PENDING_REVIEW.",
  }
}

export async function rejectPostProposal(proposalId: string, ctx: AgentContext): Promise<ToolResult> {
  const proposal = await prisma.agentPostProposal.findFirst({
    where: { id: proposalId, organizationId: ctx.organizationId, workspaceId: ctx.workspaceId, status: "PENDING" },
  })
  if (!proposal) return { error: "Proposta pendente nao encontrada." }
  const updated = await prisma.agentPostProposal.update({
    where: { id: proposal.id },
    data: { status: "REJECTED", rejectedAt: new Date() },
  })
  await recordAudit({
    organizationId: ctx.organizationId,
    workspaceId: ctx.workspaceId,
    userId: ctx.userId,
    event: "agent_post_proposal_rejected",
    entityType: "agent_post_proposal",
    entityId: updated.id,
    status: updated.status,
  })
  return { proposal: { id: updated.id, status: updated.status }, message: "Proposta rejeitada." }
}

function hasUsableFirecrawlKey() {
  return isUsableSecret(process.env.FIRECRAWL_API_KEY)
}

function firecrawlBaseUrl() {
  return (process.env.FIRECRAWL_BASE_URL || FIRECRAWL_DEFAULT_BASE_URL).replace(/\/+$/, "")
}

function clampNumber(value: unknown, fallback: number, min: number, max: number) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(Math.max(Math.trunc(parsed), min), max)
}

function toStringArray(value: unknown, allowed?: Set<string>) {
  const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : []
  const cleaned = raw
    .map((item) => String(item).trim())
    .filter(Boolean)
    .filter((item) => !allowed || allowed.has(item))
  return Array.from(new Set(cleaned))
}

function truncateText(value: unknown, maxLength: number) {
  const text = typeof value === "string" ? value : ""
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text
}

function firecrawlTbs(input: ToolInput) {
  const explicit = typeof input.tbs === "string" ? input.tbs.trim() : ""
  if (explicit) return explicit
  const range = typeof input.timeRange === "string" ? input.timeRange.trim() : ""
  return FIRECRAWL_TIME_RANGES[range] ?? undefined
}

async function postFirecrawl(path: string, body: ToolInput): Promise<{ payload?: any; error?: string }> {
  try {
    const response = await fetch(`${firecrawlBaseUrl()}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.FIRECRAWL_API_KEY}`,
      },
      body: JSON.stringify(body),
    })

    if (!response.ok) {
      const details = truncateText(await response.text().catch(() => ""), 600)
      return { error: `Firecrawl API error (${response.status}) ${details}`.trim() }
    }

    const payload = (await response.json()) as any
    if (payload?.success === false) {
      return { error: payload.error || payload.message || "Firecrawl retornou success=false." }
    }
    return { payload }
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Falha inesperada ao chamar Firecrawl." }
  }
}

function mapFirecrawlSearchPayload(payload: any, query: string) {
  const data = payload?.data ?? {}
  const web = Array.isArray(data.web) ? data.web : []
  const news = Array.isArray(data.news) ? data.news : []
  const images = Array.isArray(data.images) ? data.images : []

  return {
    provider: "firecrawl",
    mode: "real",
    query,
    id: payload?.id,
    warning: payload?.warning,
    creditsUsed: payload?.creditsUsed,
    results: web.map((item: any) => ({
      source: "web",
      title: item.title ?? item.metadata?.title ?? item.url,
      url: item.url ?? item.metadata?.sourceURL,
      description: item.description ?? item.metadata?.description,
      category: item.category,
      content: truncateText(item.markdown ?? item.summary, 4000),
      metadata: item.metadata,
    })),
    news: news.map((item: any) => ({
      source: "news",
      title: item.title ?? item.url,
      url: item.url,
      description: item.snippet ?? item.description,
      date: item.date,
      content: truncateText(item.markdown ?? item.summary, 2500),
      imageUrl: item.imageUrl,
    })),
    images: images.map((item: any) => ({
      source: "images",
      title: item.title ?? item.url,
      url: item.url,
      imageUrl: item.imageUrl,
      width: item.imageWidth,
      height: item.imageHeight,
      position: item.position,
    })),
  }
}

async function callFirecrawlSearch(input: ToolInput): Promise<ToolResult> {
  const query = String(input.query || "").trim()
  if (!query) return { error: "Consulta vazia." }

  const limit = clampNumber(input.limit, 5, 1, 10)
  const sourceTypes = toStringArray(input.sourceTypes ?? input.sources, FIRECRAWL_SEARCH_SOURCES)
  const sources = sourceTypes.length ? sourceTypes : ["web"]
  const includeDomains = toStringArray(input.includeDomains)
  const excludeDomains = toStringArray(input.excludeDomains)

  if (includeDomains.length && excludeDomains.length) {
    return { error: "Use includeDomains ou excludeDomains, nao ambos na mesma busca." }
  }

  if (!hasUsableFirecrawlKey()) {
    return {
      provider: "firecrawl",
      mode: "dev",
      query,
      results: [
        {
          source: "web",
          title: "Busca web Firecrawl (modo dev)",
          url: "https://docs.firecrawl.dev/api-reference/endpoint/search",
          description: "Configure FIRECRAWL_API_KEY para executar buscas reais na web.",
          content: `Consulta solicitada: ${query}`,
        },
      ],
    }
  }

  const body: ToolInput = {
    query,
    limit,
    sources,
    country: typeof input.country === "string" ? input.country : "BR",
    timeout: clampNumber(input.timeout, 30000, 1000, 60000),
    ignoreInvalidURLs: true,
  }
  const tbs = firecrawlTbs(input)
  if (tbs) body.tbs = tbs
  if (typeof input.location === "string" && input.location.trim()) body.location = input.location.trim()
  if (includeDomains.length) body.includeDomains = includeDomains
  if (excludeDomains.length) body.excludeDomains = excludeDomains
  if (input.scrape === true) {
    body.scrapeOptions = {
      formats: [{ type: "markdown" }],
      onlyMainContent: true,
      timeout: clampNumber(input.timeout, 30000, 1000, 60000),
    }
  }

  const { payload, error } = await postFirecrawl("/v2/search", body)
  if (error) return { provider: "firecrawl", mode: "error", query, error }
  return mapFirecrawlSearchPayload(payload, query)
}

async function callFirecrawlScrape(input: ToolInput): Promise<ToolResult> {
  const url = String(input.url || "").trim()
  if (!/^https?:\/\//i.test(url)) return { error: "Informe uma URL valida iniciando com http:// ou https://." }

  const formats = toStringArray(input.formats, FIRECRAWL_SCRAPE_FORMATS)
  const requestedFormats = formats.length ? formats : ["markdown"]

  if (!hasUsableFirecrawlKey()) {
    return {
      provider: "firecrawl",
      mode: "dev",
      url,
      title: "Scrape Firecrawl (modo dev)",
      markdown: `Configure FIRECRAWL_API_KEY para extrair conteudo real de ${url}.`,
      links: [],
    }
  }

  const body: ToolInput = {
    url,
    formats: requestedFormats,
    onlyMainContent: input.onlyMainContent !== false,
    onlyCleanContent: input.onlyCleanContent === true,
    removeBase64Images: true,
    blockAds: true,
    timeout: clampNumber(input.timeout, 30000, 1000, 60000),
  }

  const { payload, error } = await postFirecrawl("/v2/scrape", body)
  if (error) return { provider: "firecrawl", mode: "error", url, error }

  const data = payload?.data ?? {}
  const metadata = data.metadata ?? {}
  return {
    provider: "firecrawl",
    mode: "real",
    url,
    title: metadata.title ?? metadata.ogTitle,
    description: metadata.description ?? metadata.ogDescription,
    markdown: truncateText(data.markdown, 8000),
    summary: truncateText(data.summary, 3000),
    links: Array.isArray(data.links) ? data.links.slice(0, 40) : [],
    screenshot: data.screenshot,
    warning: data.warning ?? payload?.warning,
    metadata,
  }
}

function mediaSizeFromAspectRatio(aspectRatio?: string, fallback?: string) {
  if (fallback) return fallback
  switch (aspectRatio) {
    case "4:5":
    case "9:16":
      return "1024x1536"
    case "16:9":
      return "1536x1024"
    default:
      return "1024x1024"
  }
}

function videoSizeFromAspectRatio(aspectRatio?: string, fallback?: string) {
  if (fallback) return fallback
  switch (aspectRatio) {
    case "9:16":
      return "720x1280"
    case "16:9":
      return "1280x720"
    default:
      return "1024x1024"
  }
}

function createDevImageDataUrl(prompt: string) {
  const safePrompt = prompt.slice(0, 220).replace(/[<>&"]/g, (char) => {
    const entities: Record<string, string> = { "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }
    return entities[char] ?? char
  })
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#8A5FD0"/><stop offset=".68" stop-color="#E43E89"/><stop offset="1" stop-color="#F97316"/></linearGradient><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="table" tableValues="0 .2"/></feComponentTransfer><feBlend in="SourceGraphic" mode="overlay"/></filter></defs><rect width="1024" height="1024" fill="#111"/><circle cx="512" cy="430" r="330" fill="url(#g)" filter="url(#n)" opacity=".95"/><text x="512" y="806" fill="#fff" font-family="Inter, Arial, sans-serif" font-size="34" font-weight="700" text-anchor="middle">Viralyzer generated image</text><foreignObject x="162" y="835" width="700" height="120"><div xmlns="http://www.w3.org/1999/xhtml" style="color:#ddd;font:24px Inter,Arial,sans-serif;text-align:center;line-height:1.35">${safePrompt}</div></foreignObject></svg>`
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`
}

async function appendMediaToPost(postId: string, url: string, ctx: AgentContext) {
  const post = await prisma.post.findFirst({
    where: {
      id: postId,
      organizationId: ctx.organizationId,
      instagramAccount: { workspaceId: ctx.workspaceId },
    },
    select: { id: true, mediaUrls: true },
  })
  if (!post) return { attached: false, reason: "Post nao encontrado no workspace atual." }
  const mediaUrls = Array.from(new Set([...(post.mediaUrls ?? []), url]))
  await prisma.post.update({ where: { id: post.id }, data: { mediaUrls } })
  return { attached: true, mediaUrls }
}

async function persistGeneratedMedia(input: {
  ctx: AgentContext
  postId?: string
  url: string
  thumbnailUrl?: string | null
  fileName?: string
  mimeType: string
  size: number
  width?: number
  height?: number
  durationSeconds?: number
  status: "READY" | "PROCESSING" | "FAILED"
}) {
  const media = await prisma.mediaFile.create({
    data: {
      organizationId: input.ctx.organizationId,
      workspaceId: input.ctx.workspaceId,
      instagramAccountId: input.ctx.instagramAccountId,
      postId: input.postId,
      key: `generated/${input.ctx.organizationId}/${randomUUID()}`,
      url: input.url,
      thumbnailUrl: input.thumbnailUrl ?? undefined,
      fileName: input.fileName,
      mimeType: input.mimeType,
      size: input.size,
      width: input.width,
      height: input.height,
      durationSeconds: input.durationSeconds,
      context: input.postId ? "POST" : "REFERENCE",
      status: input.status,
    },
  })
  const attachment = input.postId ? await appendMediaToPost(input.postId, input.url, input.ctx) : undefined
  return { media, attachment }
}

async function generateImage(input: ToolInput, ctx: AgentContext): Promise<ToolResult> {
  const prompt = String(input.prompt || "").trim()
  if (!prompt) return { error: "Prompt de imagem vazio." }

  const postId = input.post_id ? String(input.post_id) : undefined
  const size = mediaSizeFromAspectRatio(input.aspectRatio ? String(input.aspectRatio) : undefined, input.size ? String(input.size) : undefined)
  const [width, height] = size.split("x").map((part) => Number(part))
  const fileName = input.fileName ? String(input.fileName) : `viralyzer-image-${Date.now()}.png`

  if (!ctx.imageModel) {
    if (postId) {
      await prisma.post.updateMany({
        where: { id: postId, organizationId: ctx.organizationId, instagramAccount: { workspaceId: ctx.workspaceId } },
        data: { imagePrompt: prompt },
      })
    }
    await recordModelUsage({
      ctx,
      provider: "none",
      model: "unconfigured",
      operation: "image_prompt_only",
      inputJson: { prompt, postId, size },
      outputJson: { imagePrompt: prompt },
      status: "success",
    })
    return {
      mode: "prompt_only",
      provider: "unconfigured",
      prompt,
      imagePrompt: prompt,
      message: "Nenhum modelo de imagem configurado para este workspace. Salvei apenas o image_prompt.",
    }
  }

  if (!ctx.imageModel.apiKey && !hasUsableOpenAiKey()) {
    const url = createDevImageDataUrl(prompt)
    const persisted = await persistGeneratedMedia({
      ctx,
      postId,
      url,
      fileName,
      mimeType: "image/svg+xml",
      size: Buffer.byteLength(url),
      width,
      height,
      status: "READY",
    })
    return { mode: "dev", provider: "local-placeholder", prompt, size, ...persisted }
  }

  const imageModel = ctx.imageModel
  const response = await fetch(openAiMediaEndpoint(imageModel, "image"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${imageModel.apiKey || process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: imageModel.model || process.env.OPENAI_IMAGE_MODEL || "gpt-image-1",
      prompt,
      size,
      quality: input.quality ? String(input.quality) : "medium",
      n: 1,
    }),
  })
  if (!response.ok) {
    const details = await response.text().catch(() => "")
    await recordModelUsage({
      ctx,
      integration: imageModel,
      provider: imageModel.provider,
      model: imageModel.model,
      operation: "image_generation",
      inputJson: { prompt, postId, size },
      status: "failed",
      errorMessage: `Falha ao gerar imagem (${response.status}) ${details}`.trim(),
    })
    return { error: `Falha ao gerar imagem (${response.status}) ${details}`.trim() }
  }

  const payload = (await response.json()) as any
  const image = payload.data?.[0]
  const url = image?.b64_json ? `data:image/png;base64,${image.b64_json}` : image?.url
  if (!url) return { error: "Provedor nao retornou URL nem b64_json para a imagem." }

  const persisted = await persistGeneratedMedia({
    ctx,
    postId,
    url,
    fileName,
    mimeType: "image/png",
    size: image?.b64_json ? Buffer.byteLength(image.b64_json, "base64") : 0,
    width,
    height,
    status: "READY",
  })
  await recordModelUsage({
    ctx,
    integration: imageModel,
    provider: imageModel.provider,
    model: imageModel.model,
    operation: "image_generation",
    inputJson: { prompt, postId, size },
    outputJson: { mediaId: persisted.media.id, url },
    status: "success",
  })
  return { mode: "real", provider: imageModel.provider, prompt, size, ...persisted }
}

async function generateVideo(input: ToolInput, ctx: AgentContext): Promise<ToolResult> {
  const prompt = String(input.prompt || "").trim()
  if (!prompt) return { error: "Prompt de video vazio." }

  const postId = input.post_id ? String(input.post_id) : undefined
  const size = videoSizeFromAspectRatio(input.aspectRatio ? String(input.aspectRatio) : undefined, input.size ? String(input.size) : undefined)
  const [width, height] = size.split("x").map((part) => Number(part))
  const durationSeconds = Math.min(Math.max(Number(input.durationSeconds ?? 4), 2), 12)
  const fileName = input.fileName ? String(input.fileName) : `viralyzer-video-${Date.now()}.mp4`

  if (!ctx.videoModel) {
    if (postId) {
      await prisma.post.updateMany({
        where: { id: postId, organizationId: ctx.organizationId, instagramAccount: { workspaceId: ctx.workspaceId } },
        data: { videoPrompt: prompt },
      })
    }
    await recordModelUsage({
      ctx,
      provider: "none",
      model: "unconfigured",
      operation: "video_prompt_only",
      inputJson: { prompt, postId, size, durationSeconds },
      outputJson: { videoPrompt: prompt },
      status: "success",
    })
    return {
      mode: "prompt_only",
      provider: "unconfigured",
      prompt,
      videoPrompt: prompt,
      durationSeconds,
      message: "Nenhum modelo de video configurado para este workspace. Salvei apenas o roteiro/video_prompt.",
    }
  }

  if (!ctx.videoModel.apiKey && !hasUsableOpenAiKey()) {
    const mediaId = randomUUID()
    const url = `https://example.com/viralyzer/dev-video-${mediaId}.mp4`
    const persisted = await persistGeneratedMedia({
      ctx,
      postId,
      url,
      fileName,
      mimeType: "video/mp4",
      size: 0,
      width,
      height,
      durationSeconds,
      status: "READY",
    })
    return { mode: "dev", provider: "local-placeholder", prompt, size, durationSeconds, ...persisted }
  }

  const videoModel = ctx.videoModel
  const response = await fetch(openAiMediaEndpoint(videoModel, "video"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${videoModel.apiKey || process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: videoModel.model || process.env.OPENAI_VIDEO_MODEL || "sora-2",
      prompt,
      size,
      seconds: String(durationSeconds),
    }),
  })
  if (!response.ok) {
    const details = await response.text().catch(() => "")
    await recordModelUsage({
      ctx,
      integration: videoModel,
      provider: videoModel.provider,
      model: videoModel.model,
      operation: "video_generation",
      inputJson: { prompt, postId, size, durationSeconds },
      status: "failed",
      errorMessage: `Falha ao iniciar geracao de video (${response.status}) ${details}`.trim(),
    })
    return { error: `Falha ao iniciar geracao de video (${response.status}) ${details}`.trim() }
  }

  const video = (await response.json()) as any
  const providerVideoId = video.id
  const url = providerVideoId ? `https://api.openai.com/v1/videos/${providerVideoId}/content` : `https://api.openai.com/v1/videos`
  const thumbnailUrl = providerVideoId ? `${url}?variant=thumbnail` : undefined
  const persisted = await persistGeneratedMedia({
    ctx,
    postId,
    url,
    thumbnailUrl,
    fileName: providerVideoId ? `${providerVideoId}:${fileName}` : fileName,
    mimeType: "video/mp4",
    size: 0,
    width,
    height,
    durationSeconds,
    status: video.status === "failed" ? "FAILED" : video.status === "completed" ? "READY" : "PROCESSING",
  })
  await recordModelUsage({
    ctx,
    integration: videoModel,
    provider: videoModel.provider,
    model: videoModel.model,
    operation: "video_generation",
    inputJson: { prompt, postId, size, durationSeconds },
    outputJson: { mediaId: persisted.media.id, providerVideoId, status: video.status },
    status: "success",
  })
  return { mode: "real", provider: videoModel.provider, providerVideoId, status: video.status, progress: video.progress, prompt, size, durationSeconds, ...persisted }
}

async function checkGeneratedVideo(input: ToolInput, ctx: AgentContext): Promise<ToolResult> {
  const mediaId = String(input.media_id || "")
  const media = await prisma.mediaFile.findFirst({
    where: { id: mediaId, organizationId: ctx.organizationId, workspaceId: ctx.workspaceId },
  })
  if (!media) return { error: "Media nao encontrada." }

  const providerVideoId = input.provider_video_id
    ? String(input.provider_video_id)
    : media.fileName?.startsWith("video_")
      ? media.fileName.split(":")[0]
      : media.url.match(/\/videos\/([^/]+)\/content/)?.[1]

  if (!providerVideoId) return { media, status: media.status, message: "Sem provider_video_id associado." }
  if (!hasUsableOpenAiKey()) return { media, status: media.status, providerVideoId, mode: "dev" }

  const response = await fetch(`https://api.openai.com/v1/videos/${providerVideoId}`, {
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
  })
  if (!response.ok) {
    const details = await response.text().catch(() => "")
    return { error: `Falha ao consultar video (${response.status}) ${details}`.trim() }
  }
  const video = (await response.json()) as any
  const status = video.status === "failed" ? "FAILED" : video.status === "completed" ? "READY" : "PROCESSING"
  const updated = await prisma.mediaFile.update({ where: { id: media.id }, data: { status } })
  return { media: updated, providerVideoId, status: video.status, progress: video.progress }
}

// ══════════════════════════════════════════════════════
//  TOOL DEFINITIONS
// ══════════════════════════════════════════════════════

export const TOOL_DEFINITIONS = [
  {
    name: "create_post_proposal",
    description: "Cria uma proposta de post para aprovacao conversacional antes de enviar para a pagina Posts.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        contentType: { type: "string", enum: ["IMAGE", "CAROUSEL", "REELS", "STORY"] },
        caption: { type: "string" },
        hashtags: { type: "array", items: { type: "string" } },
        mentions: { type: "array", items: { type: "string" } },
        location: { type: "string" },
        mediaUrls: { type: "array", items: { type: "string" } },
        imagePrompt: { type: "string" },
        videoPrompt: { type: "string" },
        referenceBrief: { type: "object" },
        scheduledAt: { type: "string", format: "date-time" },
        briefing: { type: "string" },
        callToAction: { type: "string" },
        objective: { type: "string" },
      },
      required: ["contentType"],
    },
  },
  {
    name: "update_post",
    description: "Atualiza campos de um post existente.",
    input_schema: {
      type: "object",
      properties: {
        post_id: { type: "string" },
        caption: { type: "string" },
        hashtags: { type: "array", items: { type: "string" } },
        mentions: { type: "array", items: { type: "string" } },
        location: { type: "string" },
        mediaUrls: { type: "array", items: { type: "string" } },
        imagePrompt: { type: "string" },
        videoPrompt: { type: "string" },
        referenceBrief: { type: "object" },
        scheduledAt: { type: "string", format: "date-time" },
        status: { type: "string", enum: ["DRAFT","PENDING_REVIEW","APPROVED","SCHEDULED","QUEUED","PUBLISHING","PUBLISHED","FAILED","CANCELLED","ARCHIVED"] },
        failureReason: { type: "string" },
      },
      required: ["post_id"],
    },
  },
  {
    name: "schedule_post",
    description: "Define ou atualiza a data e horário de publicação de um post.",
    input_schema: {
      type: "object",
      properties: {
        post_id: { type: "string" },
        scheduled_at: { type: "string", format: "date-time" },
      },
      required: ["post_id", "scheduled_at"],
    },
  },
  {
    name: "cancel_schedule",
    description: "Cancela o agendamento de um post, mantendo-o como rascunho.",
    input_schema: {
      type: "object",
      properties: { post_id: { type: "string" } },
      required: ["post_id"],
    },
  },
  {
    name: "list_posts",
    description: "Lista posts da conta ativa com filtros opcionais.",
    input_schema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["draft","pending_review","approved","scheduled","queued","published","failed","cancelled","archived"] },
        contentType: { type: "string" },
        startDate: { type: "string", format: "date" },
        endDate: { type: "string", format: "date" },
        account_id: { type: "string" },
        limit: { type: "number", default: 10 },
      },
    },
  },
  {
    name: "get_post_details",
    description: "Busca todos os detalhes de um post específico.",
    input_schema: {
      type: "object",
      properties: { post_id: { type: "string" } },
      required: ["post_id"],
    },
  },
  {
    name: "delete_post",
    description: "Exclui permanentemente um post. Requer confirmação.",
    input_schema: {
      type: "object",
      properties: {
        post_id: { type: "string" },
        confirmed: { type: "boolean" },
      },
      required: ["post_id", "confirmed"],
    },
  },
  {
    name: "publish_post_now",
    description: "Publica imediatamente um post no Instagram. Requer confirmação.",
    input_schema: {
      type: "object",
      properties: {
        post_id: { type: "string" },
        confirmed: { type: "boolean" },
      },
      required: ["post_id", "confirmed"],
    },
  },
  {
    name: "get_account_context",
    description: "Busca o perfil de marca e contexto atual da conta ativa.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "check_schedule_conflicts",
    description: "Verifica se existe conflito de horário na data indicada.",
    input_schema: {
      type: "object",
      properties: { scheduledAt: { type: "string", format: "date-time" }, accountId: { type: "string" } },
      required: ["scheduledAt"],
    },
  },
  {
    name: "search_web",
    description: "Busca informacoes atuais na web via Firecrawl sobre tendencias, referencias, noticias ou temas para conteudo.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string" },
        limit: { type: "number", minimum: 1, maximum: 10 },
        sourceTypes: { type: "array", items: { type: "string", enum: ["web", "news", "images"] } },
        timeRange: { type: "string", enum: ["hour", "day", "week", "month", "year"] },
        tbs: { type: "string" },
        country: { type: "string" },
        location: { type: "string" },
        includeDomains: { type: "array", items: { type: "string" } },
        excludeDomains: { type: "array", items: { type: "string" } },
        scrape: { type: "boolean" },
      },
      required: ["query"],
    },
  },
  {
    name: "scrape_url",
    description: "Extrai conteudo de uma URL especifica via Firecrawl, retornando markdown, resumo e links quando solicitado.",
    input_schema: {
      type: "object",
      properties: {
        url: { type: "string" },
        formats: { type: "array", items: { type: "string", enum: ["markdown", "summary", "links", "html", "rawHtml", "screenshot"] } },
        onlyMainContent: { type: "boolean" },
        onlyCleanContent: { type: "boolean" },
        timeout: { type: "number", minimum: 1000, maximum: 60000 },
      },
      required: ["url"],
    },
  },
  {
    name: "update_post_proposal",
    description: "Ajusta a proposta de post pendente antes da aprovacao do usuario.",
    input_schema: {
      type: "object",
      properties: {
        proposal_id: { type: "string" },
        title: { type: "string" },
        contentType: { type: "string", enum: ["IMAGE", "CAROUSEL", "REELS", "STORY"] },
        caption: { type: "string" },
        hashtags: { type: "array", items: { type: "string" } },
        mentions: { type: "array", items: { type: "string" } },
        mediaUrls: { type: "array", items: { type: "string" } },
        imagePrompt: { type: "string" },
        videoPrompt: { type: "string" },
        referenceBrief: { type: "object" },
        scheduledAt: { type: "string", format: "date-time" },
        briefing: { type: "string" },
        callToAction: { type: "string" },
        objective: { type: "string" },
      },
    },
  },
  {
    name: "approve_post_proposal",
    description: "Aprova uma proposta pendente e cria o post definitivo em PENDING_REVIEW.",
    input_schema: {
      type: "object",
      properties: { proposal_id: { type: "string" } },
    },
  },
  {
    name: "reject_post_proposal",
    description: "Rejeita uma proposta pendente quando o usuario nao quiser enviar para Posts.",
    input_schema: {
      type: "object",
      properties: { proposal_id: { type: "string" } },
      required: ["proposal_id"],
    },
  },
  {
    name: "approve_post",
    description: "Aprova um post, marcando como pronto para publicação.",
    input_schema: {
      type: "object",
      properties: { post_id: { type: "string" } },
      required: ["post_id"],
    },
  },
  {
    name: "generate_image",
    description: "Gera uma imagem para conteudo social, persiste como media e opcionalmente anexa a um post.",
    input_schema: {
      type: "object",
      properties: {
        prompt: { type: "string" },
        post_id: { type: "string" },
        aspectRatio: { type: "string", enum: ["1:1", "4:5", "9:16", "16:9"] },
        size: { type: "string", enum: ["1024x1024", "1024x1536", "1536x1024"] },
        quality: { type: "string", enum: ["low", "medium", "high"] },
        fileName: { type: "string" },
      },
      required: ["prompt"],
    },
  },
  {
    name: "generate_video",
    description: "Gera um video curto para conteudo social, persiste como media e opcionalmente anexa a um post.",
    input_schema: {
      type: "object",
      properties: {
        prompt: { type: "string" },
        post_id: { type: "string" },
        aspectRatio: { type: "string", enum: ["1:1", "9:16", "16:9"] },
        size: { type: "string", enum: ["1024x1024", "720x1280", "1280x720"] },
        durationSeconds: { type: "number", minimum: 2, maximum: 12 },
        fileName: { type: "string" },
      },
      required: ["prompt"],
    },
  },
  {
    name: "check_generated_video",
    description: "Consulta o status de um video gerado por provedor externo e atualiza a media persistida.",
    input_schema: {
      type: "object",
      properties: {
        media_id: { type: "string" },
        provider_video_id: { type: "string" },
      },
      required: ["media_id"],
    },
  },
] as const

// ══════════════════════════════════════════════════════
//  TOOL EXECUTOR
// ══════════════════════════════════════════════════════

export async function executeTool(
  toolName: string,
  input: ToolInput,
  ctx: AgentContext,
  clientFactory: (baseUrl: string) => CoreClient,
): Promise<ToolResult> {
  const client = clientFactory(ctx.coreServiceUrl)
  if (ctx.accessToken) {
    ;(client as any).opts.token = ctx.accessToken
  }
  const igId = ctx.instagramAccountId

  switch (toolName) {
    // ─── Posts ───────────────────────────────────────
    case "create_post":
    case "create_post_proposal": {
      return createPostProposal({ ...input, instagramAccountId: input.instagramAccountId ?? igId }, ctx)
    }

    case "update_post_proposal": {
      return updatePostProposal(input, ctx)
    }

    case "approve_post_proposal": {
      return approvePostProposal(String(input.proposal_id ?? input.proposalId ?? "") || undefined, ctx)
    }

    case "reject_post_proposal": {
      return rejectPostProposal(String(input.proposal_id ?? input.proposalId ?? ""), ctx)
    }

    case "update_post": {
      const { post_id, ...body } = input
      return callCore(client, "patch", `/api/v1/posts/${post_id}`, body)
    }

    case "schedule_post": {
      const { post_id, scheduled_at } = input
      return callCore(client, "post", `/api/v1/posts/${post_id}/schedule`, { scheduled_at })
    }

    case "cancel_schedule": {
      const { post_id } = input
      return callCore(client, "delete", `/api/v1/posts/${post_id}/schedule`)
    }

    case "list_posts": {
      const { account_id, status, contentType, startDate, endDate, limit } = input
      const qs: Record<string, string> = {
        ...(account_id ? { account_id: String(account_id) } : {}),
        ...(status ? { status: String(status) } : {}),
        ...(contentType ? { content_type: String(contentType) } : {}),
        ...(startDate ? { start_date: String(startDate) } : {}),
        ...(endDate ? { end_date: String(endDate) } : {}),
        ...(limit ? { limit: String(limit) } : {}),
      }
      return callCore(client, "get", `/api/v1/posts?${new URLSearchParams(qs)}`)
    }

    case "get_post_details": {
      const { post_id } = input
      return callCore(client, "get", `/api/v1/posts/${post_id}`)
    }

    case "delete_post": {
      if (!(input as any).confirmed) {
        return { error: "Ação destrutiva — solicite confirmação ao usuário antes de excluir." }
      }
      const { post_id } = input
      return callCore(client, "delete", `/api/v1/posts/${post_id}`)
    }

    case "publish_post_now": {
      if (!(input as any).confirmed) {
        return { error: "Publicação imediata — solicite confirmação explícita ao usuário antes de publicar." }
      }
      const { post_id } = input
      return callCore(client, "post", `/api/v1/posts/${post_id}/publish-now`)
    }

    case "approve_post": {
      const { post_id } = input
      return callCore(client, "post", `/api/v1/posts/${post_id}/approve`)
    }

    case "generate_image": {
      return generateImage(input, ctx)
    }

    case "generate_video": {
      return generateVideo(input, ctx)
    }

    case "check_generated_video": {
      return checkGeneratedVideo(input, ctx)
    }

    // ─── Account Context ─────────────────────────────
    case "get_account_context": {
      if (!igId) return { error: "Nenhuma conta de Instagram conectada ou selecionada." }
      return callCore(client, "get", `/api/v1/instagram-accounts/${igId}/brand-profile`)
    }

    // ─── Calendar / Conflicts ────────────────────────
    case "check_schedule_conflicts": {
      const { scheduledAt, accountId } = input
      const qs = new URLSearchParams({ ...(accountId ? { account_id: String(accountId) } : {}) })
      const cal = await callCore(client, "get", `/api/v1/calendar?${qs}`)
      const posts = (cal as any).data || []
      const conflict = posts.some(
        (p: any) => p.scheduledAt === scheduledAt && p.status === "SCHEDULED",
      )
      return { hasConflict: conflict, conflictingSlots: conflict ? [scheduledAt] : [] }
    }

    // ─── Web Search ──────────────────────────────────
    case "search_web": {
      return await callFirecrawlSearch(input)
    }

    case "scrape_url": {
      return await callFirecrawlScrape(input)
    }

    default:
      return { error: `Tool desconhecida: ${toolName}` }
  }
}
