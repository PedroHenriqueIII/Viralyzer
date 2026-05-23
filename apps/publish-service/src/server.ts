import Fastify from "fastify"
import cors from "@fastify/cors"
import rateLimit from "@fastify/rate-limit"
import { prisma } from "@viralyzer/database"
import { decryptToken } from "@viralyzer/crypto"
import { env } from "./config/env.js"
import { Errors } from "./shared/errors/http-errors.js"

const fastify = Fastify({ logger: env.NODE_ENV === "development" })

await fastify.register(cors, { origin: true })

await fastify.register(rateLimit, { max: 100, timeWindow: "1 minute" })

fastify.get("/health", async () => ({ status: "ok", service: "publish-service" }))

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
    accessToken = decryptToken(instagramAccount.accessTokenEncrypted)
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
fastify.setErrorHandler((error, request, reply) => {
  reply.status(error.statusCode || 500).send({ error: { code: error.code || "INTERNAL_ERROR", message: error.message } })
})

// ─── Start ───
const port = env.PORT || 3005
fastify.listen({ port, host: "0.0.0.0" }).then(() => console.log(`[publish-service] port ${port}`)).catch(console.error)
