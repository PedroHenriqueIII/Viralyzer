import Fastify from "fastify"
import cors from "@fastify/cors"
import rateLimit from "@fastify/rate-limit"
import { prisma } from "@viralyzer/database"
import { decryptToken, encryptToken } from "@viralyzer/crypto"
import { env } from "./config/env.js"
import { Errors } from "./shared/errors/http-errors.js"
import { Queue } from "bullmq"
import Redis from "ioredis"

const fastify = Fastify({ logger: env.NODE_ENV === "development" })
const connection = new Redis(env.REDIS_URL)
const notificationQueue = new Queue("notification-queue", { connection, skipVersionCheck: true } as any)
const metrics = { requests: 0, errors: 0, startedAt: new Date().toISOString() }

fastify.addHook("onClose", async () => {
  await notificationQueue.close()
  connection.disconnect()
})

fastify.addHook("onResponse", async (_request, reply) => {
  metrics.requests += 1
  if (reply.statusCode >= 500) metrics.errors += 1
})

await fastify.register(cors, { origin: true, credentials: true })

await fastify.register(rateLimit, { max: 100, timeWindow: "1 minute" })

fastify.get("/health", async () => ({ status: "ok", service: "publish-service" }))
fastify.get("/metrics", async () => ({ data: metrics }))

fastify.get("/instagram/oauth/start", async (request) => {
  const query = request.query as { organizationId?: string; workspaceId?: string }
  if (!env.META_APP_ID || !env.META_REDIRECT_URI) {
    return { data: { mode: "not_configured", message: "Configure META_APP_ID e META_REDIRECT_URI para conectar Instagram." } }
  }
  const state = Buffer.from(JSON.stringify(query)).toString("base64url")
  const url = new URL("https://www.facebook.com/dialog/oauth")
  url.searchParams.set("client_id", env.META_APP_ID)
  url.searchParams.set("redirect_uri", env.META_REDIRECT_URI)
  url.searchParams.set("state", state)
  url.searchParams.set("scope", "instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement")
  return { data: { url: url.toString() } }
})

fastify.get("/instagram/oauth/callback", async (request, reply) => {
  const query = request.query as { code?: string; state?: string; error?: string; error_description?: string }
  if (query.error) {
    return reply.status(400).send({
      error: {
        code: "META_OAUTH_ERROR",
        message: query.error_description || query.error,
      },
    })
  }

  if (!query.code || !query.state) {
    return reply.status(400).send({ error: { code: "INVALID_CALLBACK", message: "Callback Meta sem code/state" } })
  }

  if (!env.META_APP_ID || !env.META_APP_SECRET || !env.META_REDIRECT_URI) {
    return reply.status(503).send({
      error: { code: "META_NOT_CONFIGURED", message: "Configure META_APP_ID, META_APP_SECRET e META_REDIRECT_URI" },
    })
  }

  const state = parseOAuthState(query.state)
  if (!state.organizationId || !state.workspaceId) {
    return reply.status(400).send({
      error: { code: "INVALID_STATE", message: "State OAuth deve conter organizationId e workspaceId" },
    })
  }

  const workspace = await prisma.workspace.findFirst({
    where: { id: state.workspaceId, organizationId: state.organizationId },
  })
  if (!workspace) {
    return reply.status(404).send({ error: { code: "WORKSPACE_NOT_FOUND", message: "Workspace nao encontrado" } })
  }

  const shortToken = await fetchMeta<{ access_token: string; expires_in?: number }>("/oauth/access_token", {
    client_id: env.META_APP_ID,
    client_secret: env.META_APP_SECRET,
    redirect_uri: env.META_REDIRECT_URI,
    code: query.code,
  })

  const longToken = await fetchMeta<{ access_token: string; expires_in?: number }>("/oauth/access_token", {
    grant_type: "fb_exchange_token",
    client_id: env.META_APP_ID,
    client_secret: env.META_APP_SECRET,
    fb_exchange_token: shortToken.access_token,
  })

  const pages = await fetchMeta<{ data?: Array<{ id: string; name?: string; access_token?: string }> }>("/me/accounts", {
    access_token: longToken.access_token,
  })
  const page = pages.data?.find((item) => item.access_token)
  if (!page?.access_token) {
    return reply.status(422).send({
      error: { code: "NO_FACEBOOK_PAGE", message: "Nenhuma pagina Facebook com token foi retornada pela Meta" },
    })
  }

  const pageDetails = await fetchMeta<{ instagram_business_account?: { id: string } }>(`/${page.id}`, {
    fields: "instagram_business_account",
    access_token: page.access_token,
  })
  const igId = pageDetails.instagram_business_account?.id
  if (!igId) {
    return reply.status(422).send({
      error: { code: "NO_INSTAGRAM_ACCOUNT", message: "Pagina nao possui Instagram Business/Creator vinculado" },
    })
  }

  const ig = await fetchMeta<{ id: string; username?: string; name?: string; profile_picture_url?: string }>(`/${igId}`, {
    fields: "id,username,name,profile_picture_url",
    access_token: page.access_token,
  })

  const expiresIn = longToken.expires_in ?? 60 * 24 * 60 * 60
  const account = await prisma.instagramAccount.upsert({
    where: { workspaceId: workspace.id },
    update: {
      username: ig.username || ig.id,
      displayName: ig.name || ig.username || page.name || ig.id,
      profilePictureUrl: ig.profile_picture_url,
      externalAccountId: ig.id,
      accessTokenEncrypted: encryptToken(page.access_token),
      tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
      status: "ACTIVE",
    },
    create: {
      organizationId: workspace.organizationId,
      workspaceId: workspace.id,
      username: ig.username || ig.id,
      displayName: ig.name || ig.username || page.name || ig.id,
      profilePictureUrl: ig.profile_picture_url,
      externalAccountId: ig.id,
      accessTokenEncrypted: encryptToken(page.access_token),
      tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
      status: "ACTIVE",
    },
  })

  return { data: account }
})

/**
 * POST /publish/:postId
 * Called by scheduler-worker (and immediately by post publish-now)
 */
fastify.post<{Params: {postId: string}}>("/publish/:postId", async (request, reply) => {
  const { postId } = request.params as { postId: string }

  // 1. Busca post completo (inclui igAccount para access_token)
  const post = await prisma.post.findUnique({
    where: { id: postId },
    include: {
      instagramAccount: {
        select: {
          id: true,
          externalAccountId: true,
          accessTokenEncrypted: true,
          tokenExpiresAt: true,
          status: true,
          username: true,
        },
      },
      organization: true,
    },
  })

  if (!post) return Errors.NotFound("POST_NOT_FOUND", `Post ${postId} não encontrado`)
  if (post.status === "PUBLISHED") return { data: { alreadyPublished: true } }

  const { instagramAccount } = post

  // validação da conta
  if (instagramAccount.status === "DISCONNECTED" || !instagramAccount.externalAccountId) {
    await prisma.post.update({
      where: { id: postId },
      data: { status: "FAILED", failureReason: "Conta desconectada" },
    })
    return { error: { code: "ACCOUNT_DISCONNECTED", message: "Conta do Instagram desconectada. Re-conecte antes de publicar." } }
  }

  // 2. Descriptografa access token
  let accessToken: string
  try {
    accessToken = instagramAccount.accessTokenEncrypted.startsWith("dev:")
      ? instagramAccount.accessTokenEncrypted
      : decryptToken(instagramAccount.accessTokenEncrypted)
  } catch {
    await prisma.post.update({
      where: { id: postId },
      data: { status: "FAILED", failureReason: "Falha ao descriptografar token da conta" },
    })
    return { error: { code: "DECRYPT_FAILED", message: "Erro ao acessar credenciais da conta" } }
  }

  // valida token expirado
  if (instagramAccount.tokenExpiresAt && new Date(instagramAccount.tokenExpiresAt) < new Date()) {
    await prisma.publishLog.create({
      data: {
        postId, instagramAccountId: instagramAccount.id,
        status: "FAILED", errorMessage: "Token expirado", errorCode: "TOKEN_EXPIRED",
      },
    })
    return { error: { code: "TOKEN_EXPIRED", message: "Token do Instagram expirado. Re-conecte a conta." } }
  }

  // 3. Atualiza status para PUBLISHING
  await prisma.post.update({
    where: { id: postId },
    data: { status: "PUBLISHING" },
  })

  try {
    const shouldSimulate = accessToken.startsWith("dev:") || env.META_GRAPH_BASE_URL.includes("example.com")

    if (shouldSimulate) {
      const updated = await prisma.post.update({
        where: { id: postId },
        data: {
          status: "PUBLISHED",
          publishedAt: new Date(),
          externalPostId: `dev_${postId}`,
          failureReason: null,
        },
      })
      await prisma.publishLog.create({
        data: {
          postId,
          instagramAccountId: instagramAccount.id,
          status: "SUCCESS",
          externalPostId: `dev_${postId}`,
          attemptNumber: 1,
        },
      })
      await enqueueNotification("publish-success", {
        event: "publish_success",
        payload: {
          postId,
          postTitle: post.title,
          username: instagramAccount.username,
        },
      })
      return { data: updated, meta: { simulated: true } }
    }

    // 4. Upload de mídia + Publicação via Meta API
    // Em produção: usar service worker HTTP para Meta
    const igUserId = instagramAccount.externalAccountId
    let containerId: string

    // Cada URL em mediaUrls deve ser pública (R2) antes de enviar para Meta
    if (!post.mediaUrls?.length) {
      throw new Error("Nenhuma mídia definida para o post")
    }

    const mediaUrl = post.mediaUrls[0]!  // url pública do R2

    // 4a. cria container de mídia
    console.log(`[publish] Criando container para post ${postId}`)
    const createRes = await fetch(
      `${env.META_GRAPH_BASE_URL}/${igUserId}/media`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          image_url: mediaUrl,
          caption: (post.caption ?? "") + (post.mentions?.length ? `\n` + post.mentions.map(m => `@${m}`).join(" ") : ""),
          access_token: accessToken,
        }),
      }
    )
    if (!createRes.ok) {
      const metaErr = await createRes.json()
      throw new Error(`Meta API erro container: ${JSON.stringify(metaErr)}`)
    }
    const { id: mediaId } = await createRes.json()

    // 4b. publica container
    console.log(`[publish] Publicando container ${mediaId}`)
    const publishRes = await fetch(
      `${env.META_GRAPH_BASE_URL}/${igUserId}/media_publish`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          creation_id: mediaId,
          access_token: accessToken,
        }),
      }
    )
    if (!publishRes.ok) {
      const pubErr = await publishRes.json()
      throw new Error(`Meta API erro publish: ${JSON.stringify(pubErr)}`)
    }
    await publishRes.json()

    // 5. Atualiza post como PUBLISHED
    const updated = await prisma.post.update({
      where: { id: postId },
      data: {
        status: "PUBLISHED",
        publishedAt: new Date(),
        failureReason: null,
      },
    })

    await prisma.publishLog.create({
      data: {
        postId, instagramAccountId: instagramAccount.id,
        status: "SUCCESS",
        attemptNumber: 1,
      },
    })
    await enqueueNotification("publish-success", {
      event: "publish_success",
      payload: {
        postId,
        postTitle: post.title,
        username: instagramAccount.username,
        externalPostId: updated.externalPostId,
      },
    })

    return { data: updated }

  } catch (error: any) {
    const startedBy = post.status
    const startedByOther = startedBy !== "PUBLISHING"

    // se esta foi a primeira tentativa publicação durante ciclo — avisar como UNPUBLISHING
    await prisma.publishLog.create({
      data: {
        postId, instagramAccountId: instagramAccount.id,
        status: "FAILED",
        errorMessage: error.message,
        errorCode: "PUBLISH_FAILED",
        attemptNumber: 1,
      },
    })
    await enqueueNotification("publish-failure", {
      event: "publish_failure",
      payload: {
        postId,
        postTitle: post.title,
        reason: error.message,
        username: instagramAccount.username,
      },
    })
    if (startedByOther) {
      return { error: { code: "PUBLISH_FAILED", message: "Post já foi publicado (outra instância do worker)" } }
    }
    await prisma.post.update({
      where: { id: postId },
      data: {
        status: "SCHEDULED",
        failureReason: error.message,
      },
    })
    return { error: { code: "PUBLISH_FAILED", message: `Falha ao publicar: ${error.message}` } }
  }
})

/**
 * GET /publish/logs/:postId
 */
fastify.get<{Params: {postId: string}}>("/publish/logs/:postId", async (request) => {
  const { postId } = request.params as { postId: string }
  const logs = await prisma.publishLog.findMany({
    where: { postId },
    orderBy: { attemptedAt: "desc" },
  })
  return { data: logs }
})

// ─── Error Handler ───
function parseOAuthState(raw: string): { organizationId?: string; workspaceId?: string } {
  try {
    return JSON.parse(Buffer.from(raw, "base64url").toString("utf8"))
  } catch {
    return {}
  }
}

async function fetchMeta<T>(path: string, params: Record<string, string>): Promise<T> {
  const url = new URL(`${env.META_GRAPH_BASE_URL}${path}`)
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value)
  }

  const response = await fetch(url)
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(`Meta API ${path} failed: ${JSON.stringify(body)}`)
  }
  return body as T
}

async function enqueueNotification(name: string, data: unknown) {
  try {
    await notificationQueue.add(name, data)
  } catch (error) {
    fastify.log.warn({ err: error }, "notification queue unavailable; skipping enqueue in local mode")
  }
}

fastify.setErrorHandler((error, request, reply) => {
  reply.status(error.statusCode || 500).send({ error: { code: error.code || "INTERNAL_ERROR", message: error.message } })
})

// ─── Start ───
const port = env.PORT || 3005
fastify.listen({ port, host: "0.0.0.0" }).then(() => console.log(`[publish-service] port ${port}`)).catch(console.error)
