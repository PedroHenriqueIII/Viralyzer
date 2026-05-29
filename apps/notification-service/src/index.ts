import { Worker } from "bullmq"
import Redis from "ioredis"
import { Resend } from "resend"

const resend = new Resend(process.env.RESEND_API_KEY || "")
const connection = new Redis(process.env.REDIS_URL ?? "redis://localhost:16379")
const workerOptions = { connection, concurrency: 5, skipVersionCheck: true }

type NotificationJob = {
  event: "publish_success" | "publish_failure" | "token_expiring" | "post_approved" | "invite"
  payload: Record<string, unknown>
}

// ── Templates de e-mail (stubs) ────────────────────────
function renderEmail(event: string, payload: Record<string, unknown>) {
  switch (event) {
    case "publish_failure": {
      const { postTitle, reason, postId } = payload
      return {
        to: payload.userEmail as string,
        subject: `[Viralyzer] Falha na publicação — ${postTitle ?? postId}`,
        html: `<p>O post <strong>${postTitle ?? postId}</strong> não foi publicado.</p><p>Motivo: ${String(reason)}</p>`,
      }
    }
    case "publish_success": {
      const { postTitle, permalink } = payload
      return {
        to: payload.userEmail as string,
        subject: `[Viralyzer] Post publicado — ${postTitle}`,
        html: `<p>O post <strong>${postTitle}</strong> foi publicado com sucesso!</p>${permalink ? `<p><a href="${String(permalink)}">Ver publicação</a></p>` : ""}`,
      }
    }
    case "token_expiring": {
      return {
        to: payload.userEmail as string,
        subject: "[Viralyzer] Token do Instagram próximo do vencimento",
        html: `<p>O token da conta ${payload.username ?? ""} vence em menos de 7 dias.</p><p>Reconecte a conta em Configurações > Instagram.</p>`,
      }
    }
    case "invite": {
      return {
        to: payload.email as string,
        subject: `[Viralyzer] Convite para entrar em ${payload.orgName ?? "uma organização"}`,
        html: `<p>Você foi convidado para participar da organização <strong>${payload.orgName ?? ""}</strong>.</p>`,
      }
    }
    default:
      return { to: "", subject: "[Viralyzer] Notificação", html: "" }
  }
}

// ── ConsumerWorker ─────────────────────────────────────
const notificationWorker = new Worker<NotificationJob>(
  "notification-queue",
  async (job) => {
    const { event, payload } = job.data
    const email = renderEmail(event, payload)
    await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL ?? "noreply@viralyzer.com",
      to: email.to,
      subject: email.subject,
      html: email.html,
    })
    console.log(`[notification] enviado: ${event} → ${email.to}`)
  },
  workerOptions as any,
)

notificationWorker.on("failed", (job, err) => {
  console.error(`[notification] falhou job ${job?.id}:`, err.message)
})

console.log("[notification-service] aguardando jobs na fila 'notification-queue'...")
