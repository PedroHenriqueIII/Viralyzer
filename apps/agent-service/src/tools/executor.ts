import { randomUUID } from "node:crypto"
import { prisma } from "@viralyzer/database"
import type { CoreClient } from "./core-client.js"

interface AgentContext {
  organizationId: string
  workspaceId: string
  instagramAccountId?: string
  userId: string
  coreServiceUrl: string
  accessToken?: string
}

type ToolInput = Record<string, unknown>

type ToolResult = Record<string, unknown>

async function callCore<T = any>(
  client: CoreClient,
  method: "get" | "post" | "patch" | "delete",
  path: string,
  body?: ToolInput,
) {
  return client.request<T>(method, path, body)
}

async function callExa(query: string): Promise<ToolResult> {
  const apiKey = process.env.EXA_API_KEY
  if (!apiKey || apiKey === "placeholder") {
    return { results: [{ url: "https://example.com", title: "Resultado de busca (modo dev)", query }] }
  }

  const response = await fetch("https://api.exa.ai/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify({ query, numResults: 5 }),
  })
  if (!response.ok) {
    throw new Error(`Exa API error ${response.status}`)
  }
  return response.json() as Promise<ToolResult>
}

function hasUsableOpenAiKey() {
  const key = process.env.OPENAI_API_KEY
  return Boolean(key && key !== "placeholder" && !key.startsWith("your_"))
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

  if (!hasUsableOpenAiKey()) {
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

  const response = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: process.env.OPENAI_IMAGE_MODEL || "gpt-image-1",
      prompt,
      size,
      quality: input.quality ? String(input.quality) : "medium",
      n: 1,
    }),
  })
  if (!response.ok) {
    const details = await response.text().catch(() => "")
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
  return { mode: "real", provider: "openai", prompt, size, ...persisted }
}

async function generateVideo(input: ToolInput, ctx: AgentContext): Promise<ToolResult> {
  const prompt = String(input.prompt || "").trim()
  if (!prompt) return { error: "Prompt de video vazio." }

  const postId = input.post_id ? String(input.post_id) : undefined
  const size = videoSizeFromAspectRatio(input.aspectRatio ? String(input.aspectRatio) : undefined, input.size ? String(input.size) : undefined)
  const [width, height] = size.split("x").map((part) => Number(part))
  const durationSeconds = Math.min(Math.max(Number(input.durationSeconds ?? 4), 2), 12)
  const fileName = input.fileName ? String(input.fileName) : `viralyzer-video-${Date.now()}.mp4`

  if (!hasUsableOpenAiKey()) {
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

  const response = await fetch("https://api.openai.com/v1/videos", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: process.env.OPENAI_VIDEO_MODEL || "sora-2",
      prompt,
      size,
      seconds: String(durationSeconds),
    }),
  })
  if (!response.ok) {
    const details = await response.text().catch(() => "")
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
  return { mode: "real", provider: "openai", providerVideoId, status: video.status, progress: video.progress, prompt, size, durationSeconds, ...persisted }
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
    name: "create_post",
    description: "Cria um novo post para a conta ativa. Salva como rascunho.",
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
        scheduledAt: { type: "string", format: "date-time" },
        status: { type: "string", enum: ["DRAFT","PENDING_REVIEW","APPROVED","SCHEDULED","PUBLISHING","PUBLISHED","FAILED","CANCELLED","ARCHIVED"] },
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
        status: { type: "string", enum: ["draft","pending_review","approved","scheduled","published","failed","cancelled","archived"] },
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
    description: "Busca informações na internet sobre trends, referências ou temas para conteúdo.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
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
  const orgId = ctx.organizationId
  const wsId = ctx.workspaceId
  const igId = ctx.instagramAccountId
  const userId = ctx.userId

  switch (toolName) {
    // ─── Posts ───────────────────────────────────────
    case "create_post": {
      const payload: Record<string, unknown> = {
        ...input,
        instagramAccountId: igId,
        createdById: userId,
      }
      return callCore(client, "post", `/api/v1/posts`, payload)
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
      return await callExa(String(input.query || ""))
    }

    default:
      return { error: `Tool desconhecida: ${toolName}` }
  }
}
