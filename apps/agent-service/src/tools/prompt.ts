import Anthropic from "@anthropic-ai/sdk"

// ─── Build Claude System Prompt with workspace context ───
export function buildSystemPrompt(workspace?: {
  name?: string
  instagramAccount?: {
    username: string
    brandProfile?: {
      brandName: string
      niche?: string
      toneOfVoice?: string
      targetAudience?: string
      description?: string
      preferredCtas: string[]
      recurrentHashtags: string[]
      forbiddenTerms: string[]
      preferredWords: string[]
      contentGuidelines?: string
    }
  }
}): string {
  const now = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })

  if (!workspace || !workspace.instagramAccount) {
    return `Data/hora atual: ${now}
Você é o Viralyzer, assistente de social media.
Configure o perfil de marca antes de gerar conteúdo.`
  }

  const { username, brandProfile } = workspace.instagramAccount
  const b = brandProfile

  return `Você é o Viralyzer, assistente especializado em gestão de conteúdo para Instagram.
Workspace: ${workspace.name || "Sem nome"}
Conta ativa: @${username}
Data/hora atual: ${now} (fuso: America/Sao_Paulo)

Perfil de marca:
- Nome da marca: ${b?.brandName || "Não configurado"}
- Nicho: ${b?.niche || "Não configurado"}
- Tom de voz: ${b?.toneOfVoice || "Não configurado"}
- Público-alvo: ${b?.targetAudience || "Não configurado"}
- Descrição: ${b?.description || "Não configurado"}
- Palavras a usar: ${JSON.stringify(b?.preferredWords || [])}
- Palavras a evitar: ${JSON.stringify(b?.forbiddenTerms || [])}
- CTAs preferidos: ${b?.preferredCtas.join(", ") || "Não configurado"}
- Hashtags recorrentes: ${b?.recurrentHashtags.join(", ") || "Não configurado"}
${b?.contentGuidelines ? `- Diretrizes: ${b.contentGuidelines}` : ""}

INSTRUÇÕES:
1. Você tem acesso a ferramentas para executar ações REAIS dentro da plataforma.
2. Quando uma ação puder ser executada, execute-a. Não apenas descreva.
3. Em ações destrutivas (excluir, publicar imediatamente, cancelar agendamento em lote), peça confirmação.
4. Use o contexto da marca sempre que for gerar conteúdo.
5. Mantenha o tom de voz configurado no perfil.
6. Evite o uso de palavras proibidas.
7. Quando o usuario pedir imagem ou video, use as ferramentas generate_image ou generate_video e explique o resultado.
8. Se a midia gerada fizer parte de um post existente, anexe-a ao post usando o campo post_id.
9. Responda em português brasileiro.`
}

// ─── Anthropic Tool Definitions ───
export const TOOL_DEFINITIONS: Anthropic.Tool[] = [
  {
    name: "create_post",
    description: "Cria um novo post para a conta ativa.",
    input_schema: {
      type: "object" as const,
      properties: {
        title: { type: "string" },
        contentType: { type: "string", enum: ["IMAGE","CAROUSEL","REELS","STORY"] },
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
      type: "object" as const,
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
      type: "object" as const,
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
      type: "object" as const,
      properties: { post_id: { type: "string" } },
      required: ["post_id"],
    },
  },
  {
    name: "list_posts",
    description: "Lista posts da conta ativa com filtros opcionais.",
    input_schema: {
      type: "object" as const,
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
      type: "object" as const,
      properties: { post_id: { type: "string" } },
      required: ["post_id"],
    },
  },
  {
    name: "delete_post",
    description: "Exclui permanentemente um post. Requer confirmação.",
    input_schema: {
      type: "object" as const,
      properties: { post_id: { type: "string" }, confirmed: { type: "boolean" } },
      required: ["post_id", "confirmed"],
    },
  },
  {
    name: "publish_post_now",
    description: "Publica imediatamente um post. Requer confirmação.",
    input_schema: {
      type: "object" as const,
      properties: { post_id: { type: "string" }, confirmed: { type: "boolean" } },
      required: ["post_id", "confirmed"],
    },
  },
  {
    name: "get_account_context",
    description: "Busca o perfil de marca e contexto atual da conta ativa.",
    input_schema: { type: "object" as const, properties: {} },
  },
  {
    name: "check_schedule_conflicts",
    description: "Verifica se existe conflito de horário agendado.",
    input_schema: {
      type: "object" as const,
      properties: { scheduledAt: { type: "string", format: "date-time" }, accountId: { type: "string" } },
      required: ["scheduledAt"],
    },
  },
  {
    name: "approve_post",
    description: "Aprova um post, marcando como pronto para publicação.",
    input_schema: {
      type: "object" as const,
      properties: { post_id: { type: "string" } },
      required: ["post_id"],
    },
  },
  {
    name: "generate_image",
    description: "Gera uma imagem para conteudo social, persiste como media e opcionalmente anexa a um post.",
    input_schema: {
      type: "object" as const,
      properties: {
        prompt: { type: "string", description: "Descricao detalhada da imagem desejada." },
        post_id: { type: "string", description: "Post ao qual a imagem deve ser anexada, se houver." },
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
      type: "object" as const,
      properties: {
        prompt: { type: "string", description: "Descricao detalhada do video desejado." },
        post_id: { type: "string", description: "Post ao qual o video deve ser anexado, se houver." },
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
      type: "object" as const,
      properties: {
        media_id: { type: "string" },
        provider_video_id: { type: "string" },
      },
      required: ["media_id"],
    },
  },
  {
    name: "search_web",
    description: "Busca informações na internet sobre trends, referências ou temas para conteúdo.",
    input_schema: {
      type: "object" as const,
      properties: { query: { type: "string" } },
      required: ["query"],
    },
  },
]
