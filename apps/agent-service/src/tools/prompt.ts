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
2. Quando o usuario pedir criacao ou enriquecimento de conteudo, crie uma proposta com create_post_proposal e peca aprovacao explicita antes de enviar para Posts.
3. Em ações destrutivas (excluir, publicar imediatamente, cancelar agendamento em lote), peça confirmação.
4. Use o contexto da marca sempre que for gerar conteúdo.
5. Mantenha o tom de voz configurado no perfil.
6. Evite o uso de palavras proibidas.
7. Quando o usuario pedir imagem ou video, use as ferramentas generate_image ou generate_video e explique o resultado.
8. Se a midia gerada fizer parte de uma proposta, inclua a URL em mediaUrls da proposta; se fizer parte de um post existente, anexe-a usando o campo post_id.
9. Quando o usuario pedir tendencias, referencias, noticias, pesquisa de mercado ou informacao atual, use search_web. Quando ele trouxer uma URL especifica, use scrape_url.
10. Ao usar informacoes da web, cite titulos e URLs das fontes consultadas.
11. Se uma ferramenta de imagem/video retornar prompt_only, crie ou atualize o post com imagePrompt/videoPrompt e deixe mediaUrls vazio.
12. Nao tente gerar imagem ou video com modelo de conversa, Groq ou outro provedor sem capacidade marcada.
13. Nunca crie post definitivo sem aprovacao conversacional do usuario; a aprovacao transforma a proposta em post PENDING_REVIEW.
14. Responda em português brasileiro.`
}

// ─── Anthropic Tool Definitions ───
export const TOOL_DEFINITIONS: Anthropic.Tool[] = [
  {
    name: "create_post_proposal",
    description: "Cria uma proposta de post para o usuario aprovar dentro da conversa antes de enviar para Posts.",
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
        imagePrompt: { type: "string", description: "Prompt visual a salvar quando nao houver modelo de imagem configurado." },
        videoPrompt: { type: "string", description: "Prompt tecnico/roteiro a salvar quando nao houver modelo de video configurado." },
        referenceBrief: { type: "object", description: "Briefing condensado de referencias web, se houver." },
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
    name: "update_post_proposal",
    description: "Ajusta a proposta de post pendente antes da aprovacao do usuario.",
    input_schema: {
      type: "object" as const,
      properties: {
        proposal_id: { type: "string" },
        title: { type: "string" },
        contentType: { type: "string", enum: ["IMAGE","CAROUSEL","REELS","STORY"] },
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
      type: "object" as const,
      properties: { proposal_id: { type: "string" } },
    },
  },
  {
    name: "reject_post_proposal",
    description: "Rejeita uma proposta pendente quando o usuario nao quiser enviar para Posts.",
    input_schema: {
      type: "object" as const,
      properties: { proposal_id: { type: "string" } },
      required: ["proposal_id"],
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
    description: "Busca informacoes atuais na web via Firecrawl sobre tendencias, referencias, noticias ou temas para conteudo.",
    input_schema: {
      type: "object" as const,
      properties: {
        query: { type: "string", description: "Consulta de busca." },
        limit: { type: "number", minimum: 1, maximum: 10, description: "Quantidade maxima de resultados." },
        sourceTypes: {
          type: "array",
          items: { type: "string", enum: ["web", "news", "images"] },
          description: "Fontes Firecrawl a consultar. Use news para noticias e images para referencias visuais.",
        },
        timeRange: {
          type: "string",
          enum: ["hour", "day", "week", "month", "year"],
          description: "Recorte temporal quando a busca precisar ser recente.",
        },
        tbs: { type: "string", description: "Filtro temporal Firecrawl/Google, por exemplo qdr:w ou sbd:1,qdr:m." },
        country: { type: "string", description: "Codigo ISO do pais para geotargeting. Padrao BR." },
        location: { type: "string", description: "Localidade para resultados regionais." },
        includeDomains: { type: "array", items: { type: "string" }, description: "Dominios especificos para restringir a busca." },
        excludeDomains: { type: "array", items: { type: "string" }, description: "Dominios a excluir da busca." },
        scrape: { type: "boolean", description: "Use true quando precisar de conteudo markdown completo das paginas." },
      },
      required: ["query"],
    },
  },
  {
    name: "scrape_url",
    description: "Extrai conteudo de uma URL especifica via Firecrawl, retornando markdown, resumo e links quando solicitado.",
    input_schema: {
      type: "object" as const,
      properties: {
        url: { type: "string", description: "URL publica a ser lida." },
        formats: {
          type: "array",
          items: { type: "string", enum: ["markdown", "summary", "links", "html", "rawHtml", "screenshot"] },
          description: "Formatos desejados. Padrao: markdown.",
        },
        onlyMainContent: { type: "boolean", description: "Extrair apenas conteudo principal. Padrao true." },
        onlyCleanContent: { type: "boolean", description: "Pedir limpeza adicional de boilerplate quando suportado." },
        timeout: { type: "number", minimum: 1000, maximum: 60000 },
      },
      required: ["url"],
    },
  },
]
