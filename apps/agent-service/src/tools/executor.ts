import type { CoreClient } from "./core-client.js"

interface AgentContext {
  organizationId: string
  workspaceId: string
  instagramAccountId?: string
  userId: string
  coreServiceUrl: string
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

async function callExa(_query: string): Promise<ToolResult> {
  // Stub: real implementation uses @exa/sdk
  return { results: [{ url: "https://example.com", title: "Resultado de busca (stub)" }] }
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
