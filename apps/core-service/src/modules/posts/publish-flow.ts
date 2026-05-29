import type { PrismaClient } from "@prisma/client"
import { env } from "../../config/env.js"

type PublishablePost = Awaited<ReturnType<typeof loadPublishablePost>>

export type PublishJobPayload = {
  postId: string
  workspaceId: string
  instagramAccountId: string
  scheduledAt?: string
  requestedByUserId?: string
}

export class PublishQueueError extends Error {
  details: Record<string, unknown>

  constructor(message: string, details: Record<string, unknown> = {}) {
    super(message)
    this.name = "PublishQueueError"
    this.details = details
  }
}

export async function loadPublishablePost(prisma: PrismaClient, postId: string, organizationId: string) {
  return prisma.post.findFirst({
    where: { id: postId, organizationId },
    include: {
      instagramAccount: true,
      mediaFiles: true,
    },
  })
}

export function buildPostPublishPayload(post: NonNullable<PublishablePost>) {
  const mediaFromRecords = post.mediaFiles.map((media) => ({
    kind: media.mimeType.startsWith("video/") ? "video" : "image",
    url: media.url,
    mimeType: media.mimeType,
  }))
  const mediaFromUrls = post.mediaUrls.map((url) => {
    const videoLike = post.contentType === "REELS" || post.contentType === "STORY" || /\.(mp4|mov|webm)(\?|$)/i.test(url)
    return {
      kind: videoLike ? "video" : "image",
      url,
      mimeType: videoLike ? "video/mp4" : "image/jpeg",
    }
  })
  const media = mediaFromRecords.length ? mediaFromRecords : mediaFromUrls

  return {
    postId: post.id,
    workspaceId: post.instagramAccount.workspaceId,
    instagramAccountId: post.instagramAccountId,
    postType: post.contentType.toLowerCase(),
    caption: post.caption ?? "",
    hashtags: post.hashtags,
    mentions: post.mentions,
    media,
    scheduledAt: post.scheduledAt?.toISOString(),
  }
}

export function validatePostPublishPayload(post: NonNullable<PublishablePost>, payload: ReturnType<typeof buildPostPublishPayload>) {
  const errors: Array<{ code: string; message: string }> = []
  const blockedStatuses = new Set(["PUBLISHED", "CANCELLED", "ARCHIVED", "PUBLISHING", "QUEUED"])

  if (blockedStatuses.has(post.status)) {
    errors.push({ code: "INVALID_STATUS", message: `Post em status ${post.status} nao pode ser enfileirado.` })
  }
  if (post.instagramAccount.status !== "ACTIVE") {
    errors.push({ code: "ACCOUNT_INACTIVE", message: "Conta Instagram precisa estar ativa para publicacao." })
  }
  if (!post.instagramAccount.externalAccountId) {
    errors.push({ code: "ACCOUNT_EXTERNAL_ID_MISSING", message: "Conta Instagram nao possui ID externo da Meta." })
  }
  if (!payload.media.length) {
    errors.push({ code: "MEDIA_REQUIRED", message: "Adicione uma imagem ou video antes de aprovar para publicacao." })
  }
  if ((post.contentType === "IMAGE" || post.contentType === "CAROUSEL") && payload.media.some((media) => media.kind !== "image")) {
    errors.push({ code: "INVALID_MEDIA_KIND", message: "Posts de imagem/carrossel devem conter apenas imagens." })
  }
  if ((post.contentType === "REELS" || post.contentType === "STORY") && !payload.media.some((media) => media.kind === "video")) {
    errors.push({ code: "VIDEO_REQUIRED", message: "Reels/Story exigem pelo menos um video." })
  }

  return { ok: errors.length === 0, errors }
}

export async function enqueuePublishJob(input: PublishJobPayload) {
  const schedulerUrl = env.SCHEDULER_WORKER_URL.replace(/\/+$/, "")
  let response: Response
  try {
    response = await fetch(`${schedulerUrl}/publish-jobs`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-token": env.INTERNAL_SERVICE_TOKEN,
      },
      body: JSON.stringify(input),
    })
  } catch (error) {
    throw new PublishQueueError(
      `Scheduler worker indisponivel em ${schedulerUrl}. Inicie o scheduler-worker e confirme que o Redis 7 do Docker esta ativo.`,
      {
        schedulerWorkerUrl: schedulerUrl,
        command: "pnpm.cmd --filter @viralyzer/scheduler-worker dev",
        redis: redactUrl(env.REDIS_URL),
        cause: error instanceof Error ? error.message : "fetch failed",
      },
    )
  }
  const body = await response.json().catch(() => ({}))
  if (!response.ok || body.error) {
    const message = body.error?.message || `Scheduler retornou ${response.status}`
    throw new PublishQueueError(message, {
      schedulerWorkerUrl: schedulerUrl,
      command: "pnpm.cmd --filter @viralyzer/scheduler-worker dev",
      redis: redactUrl(env.REDIS_URL),
      schedulerStatus: response.status,
      schedulerError: body.error,
    })
  }
  return body.data as { jobId: string; queued: boolean; delayedUntil?: string | null }
}

function redactUrl(value: string) {
  try {
    const url = new URL(value)
    if (url.password) url.password = "***"
    if (url.username) url.username = "***"
    return url.toString()
  } catch {
    return value.replace(/:\/\/([^:@]+):([^@]+)@/, "://***:***@")
  }
}

export async function recordAudit(
  prisma: PrismaClient,
  input: {
    organizationId?: string | null
    workspaceId?: string | null
    userId?: string | null
    event: string
    entityType: string
    entityId?: string | null
    status?: string | null
    metadata?: unknown
  },
) {
  await prisma.auditLog.create({
    data: {
      organizationId: input.organizationId ?? undefined,
      workspaceId: input.workspaceId ?? undefined,
      userId: input.userId ?? undefined,
      event: input.event,
      entityType: input.entityType,
      entityId: input.entityId ?? undefined,
      status: input.status ?? undefined,
      metadata: input.metadata as any,
    },
  }).catch(() => undefined)
}

export function nextQueuedStatus(scheduledAt?: Date | null) {
  return scheduledAt && scheduledAt.getTime() > Date.now() ? "SCHEDULED" : "QUEUED"
}
