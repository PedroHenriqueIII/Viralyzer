# Documentação Técnica — SaaS Agente Conversacional para Instagram

> Versão: 1.0  
> Baseada na documentação de negócio: _Documentação Inicial do SaaS — Agente Conversacional para Gestão de Conteúdo no Instagram_

---

## Sumário

1. [Visão Técnica Geral](#1-visão-técnica-geral)
2. [Tech Stack](#2-tech-stack)
3. [Arquitetura de Microserviços](#3-arquitetura-de-microserviços)
4. [APIs Externas e Integrações](#4-apis-externas-e-integrações)
5. [Arquitetura de Pastas](#5-arquitetura-de-pastas)
6. [Arquitetura de Entidades e Banco de Dados](#6-arquitetura-de-entidades-e-banco-de-dados)
7. [Arquitetura de Relacionamentos](#7-arquitetura-de-relacionamentos)
8. [Arquitetura do Agente Conversacional](#8-arquitetura-do-agente-conversacional)
9. [Fluxo de Publicação e Worker de Agendamento](#9-fluxo-de-publicação-e-worker-de-agendamento)
10. [Autenticação e Segurança](#10-autenticação-e-segurança)
11. [Infraestrutura e DevOps](#11-infraestrutura-e-devops)
12. [Contratos de API Interna](#12-contratos-de-api-interna)
13. [Filas e Mensageria](#13-filas-e-mensageria)
14. [Storage e Gestão de Mídia](#14-storage-e-gestão-de-mídia)
15. [Observabilidade e Monitoramento](#15-observabilidade-e-monitoramento)
16. [Estratégia de Multi-tenancy](#16-estratégia-de-multi-tenancy)
17. [Diagrama de Fluxo de Dados](#17-diagrama-de-fluxo-de-dados)

---

## 1. Visão Técnica Geral

O sistema é composto por uma arquitetura distribuída baseada em microserviços, onde cada domínio de negócio é isolado em seu próprio serviço com responsabilidade bem definida. A comunicação entre serviços ocorre via HTTP/REST para chamadas síncronas e via filas de mensagens para operações assíncronas (publicação, processamento de mídia, notificações).

O agente conversacional é tratado como um microserviço independente, com acesso ao banco de dados central via APIs internas (não acessa o banco diretamente), garantindo separação de responsabilidades e segurança.

```
┌─────────────────────────────────────────────────────────────────────┐
│                          FRONTEND (Next.js)                          │
└─────────────────────────────────────┬───────────────────────────────┘
                                      │ HTTPS
┌─────────────────────────────────────▼───────────────────────────────┐
│                           API GATEWAY (Kong)                         │
│         Autenticação JWT · Rate Limiting · Roteamento               │
└──┬─────────────┬────────────┬──────────┬──────────┬─────────────────┘
   │             │            │          │          │
   ▼             ▼            ▼          ▼          ▼
[auth-svc]  [core-svc]  [agent-svc] [media-svc] [publish-svc]
   │             │            │          │          │
   └─────────────┴────────────┴──────────┴──────────┘
                              │
                    ┌─────────▼─────────┐
                    │  Message Broker   │
                    │  (BullMQ / Redis) │
                    └─────────┬─────────┘
                              │
                    ┌─────────▼─────────┐
                    │  scheduler-worker │
                    └───────────────────┘
```

---

## 2. Tech Stack

### 2.1 Frontend

| Tecnologia | Versão mínima | Justificativa |
|---|---|---|
| **Next.js** | 14+ (App Router) | SSR/SSG, roteamento, API routes, suporte a streaming de respostas do agente |
| **TypeScript** | 5+ | Tipagem estática em toda a aplicação |
| **Tailwind CSS** | 3+ | Utilitários CSS, design system consistente |
| **shadcn/ui** | latest | Componentes acessíveis e customizáveis |
| **React Query (TanStack)** | 5+ | Cache de dados, sincronização de estado servidor/cliente |
| **Zustand** | latest | Estado global leve (workspace ativo, usuário logado) |
| **date-fns** | 3+ | Manipulação de datas e fusos horários |
| **FullCalendar** | 6+ | Componente de calendário editorial interativo |
| **react-dropzone** | latest | Upload de mídias via drag & drop |
| **Vercel AI SDK** | latest | Streaming de respostas do agente via `useChat` |

### 2.2 Backend — Microserviços

| Tecnologia | Versão mínima | Justificativa |
|---|---|---|
| **Node.js** | 20 LTS | Runtime base para todos os serviços |
| **Fastify** | 4+ | Framework HTTP de alta performance, baixo overhead |
| **TypeScript** | 5+ | Tipagem estática e contratos entre serviços |
| **Prisma ORM** | 5+ | Type-safe queries, migrações, schema centralizado |
| **Zod** | 3+ | Validação de schemas em runtime nas bordas da API |
| **BullMQ** | 4+ | Filas e workers para processamento assíncrono |
| **Pino** | latest | Logger estruturado de alta performance |

### 2.3 Banco de Dados

| Tecnologia | Uso |
|---|---|
| **PostgreSQL 16** | Banco relacional principal (multi-tenant por `organization_id`) |
| **Redis 7** | Cache, sessões, filas BullMQ, rate limiting, pub/sub |
| **pgvector** (extensão) | Armazenamento de embeddings para busca semântica de referências e posts |

### 2.4 Agente Conversacional

| Tecnologia | Uso |
|---|---|
| **Anthropic Claude API** (claude-sonnet) | LLM principal para geração de conteúdo e raciocínio |
| **Vercel AI SDK** | Tool calling, streaming, gerenciamento de mensagens |
| **Exa API** | Busca web semântica para pesquisa de trends e referências externas |
| **LangFuse** | Observabilidade de LLM, rastreamento de prompts e tool calls |

### 2.5 Integrações Externas

| Tecnologia | Uso |
|---|---|
| **Meta Graph API** | Publicação no Instagram, autenticação OAuth, gerenciamento de contas |
| **Cloudflare R2** (ou AWS S3) | Storage de mídias, assets e arquivos de referência |
| **Resend** | Envio de e-mails transacionais (convites, notificações, alertas de falha) |
| **Stripe** | Billing, planos de assinatura, webhooks de pagamento |

### 2.6 Infraestrutura

| Tecnologia | Uso |
|---|---|
| **Docker + Docker Compose** | Containerização de todos os serviços |
| **Kubernetes (K8s)** | Orquestração em produção |
| **GitHub Actions** | CI/CD pipelines |
| **Terraform** | Infraestrutura como código |
| **Grafana + Prometheus** | Métricas e dashboards operacionais |
| **Sentry** | Rastreamento de erros em produção |

---

## 3. Arquitetura de Microserviços

O sistema é composto por **7 microserviços** com responsabilidades bem definidas:

### 3.1 `auth-service`

**Responsabilidade**: Autenticação, autorização, gerenciamento de sessões e controle de permissões.

**Endpoints principais**:
- `POST /auth/register` — cadastro de usuário
- `POST /auth/login` — login com JWT
- `POST /auth/refresh` — renovação de token
- `POST /auth/logout` — revogação de sessão
- `GET /auth/me` — dados do usuário autenticado
- `POST /auth/invite` — convite de membro para organização

**Tecnologias específicas**: bcrypt (hash de senhas), jose (JWT), Redis (blacklist de tokens revogados)

**Lógica de permissões**: Implementa RBAC (Role-Based Access Control) com os papéis `owner`, `admin`, `editor`, `reviewer`, `client`, `viewer`. As permissões são codificadas como bitmask e armazenadas no token JWT para validação sem roundtrip ao banco.

---

### 3.2 `core-service`

**Responsabilidade**: Todas as operações CRUD de negócio — organizações, workspaces, contas de Instagram, perfis de marca, posts, agendamentos, versões, referências e aprovações.

**Endpoints principais**:

Organizações:
- `POST /organizations`
- `GET /organizations/:id`
- `PATCH /organizations/:id`

Workspaces:
- `POST /organizations/:orgId/workspaces`
- `GET /organizations/:orgId/workspaces`

Contas de Instagram:
- `POST /workspaces/:workspaceId/instagram-accounts`
- `GET /workspaces/:workspaceId/instagram-accounts`
- `DELETE /instagram-accounts/:id`
- `GET /instagram-accounts/:id/brand-profile`
- `PUT /instagram-accounts/:id/brand-profile`

Posts:
- `POST /posts`
- `GET /posts` (com filtros: `account_id`, `status`, `start_date`, `end_date`, `content_type`)
- `GET /posts/:id`
- `PATCH /posts/:id`
- `DELETE /posts/:id`
- `POST /posts/:id/schedule`
- `DELETE /posts/:id/schedule`
- `POST /posts/:id/approve`
- `POST /posts/:id/publish-now`
- `GET /posts/:id/versions`
- `GET /posts/:id/references`

Calendário:
- `GET /calendar` — retorna posts ordenados por data com suporte a filtros compostos

---

### 3.3 `agent-service`

**Responsabilidade**: Orquestração do agente conversacional. Recebe mensagens do usuário, gerencia o histórico de conversa, executa tool calls, chama o LLM e retorna respostas com streaming.

**Endpoints principais**:
- `POST /conversations` — cria nova conversa para um workspace
- `GET /conversations/:id` — busca histórico de uma conversa
- `POST /conversations/:id/messages` — envia mensagem e recebe resposta via streaming (Server-Sent Events)
- `GET /conversations` — lista conversas do usuário

**Fluxo interno**:
1. Recebe a mensagem do usuário
2. Carrega histórico da conversa do banco
3. Monta o system prompt com contexto do workspace e perfil de marca
4. Envia para o LLM com tool definitions
5. Processa tool calls (cada tool chama internamente o `core-service` via HTTP)
6. Retorna resposta final via streaming

**Comunicação com outros serviços**: O `agent-service` chama o `core-service` via HTTP usando tokens de serviço internos (não expostos ao cliente).

---

### 3.4 `media-service`

**Responsabilidade**: Upload, validação, processamento e gestão de arquivos de mídia (imagens, vídeos, prints de referência).

**Endpoints principais**:
- `POST /media/upload` — recebe arquivo, valida, faz upload para R2/S3 e retorna URL
- `GET /media/:id` — metadados de um arquivo
- `DELETE /media/:id` — remove arquivo do storage
- `POST /media/upload-url` — gera URL de upload presignada para upload direto do cliente

**Processamento**:
- Validação de tipo MIME e tamanho máximo
- Geração de thumbnail para vídeos via `ffmpeg`
- Redimensionamento de imagens fora do spec do Instagram via `sharp`
- Verificação de aspect ratio e resolução mínima exigidos pela Meta API

---

### 3.5 `publish-service`

**Responsabilidade**: Gerenciamento do ciclo de publicação. Recebe eventos de publicação (imediata ou via worker), interage com a Meta Graph API e registra resultados.

**Endpoints principais** (consumidos internamente):
- `POST /publish/:postId` — inicia publicação imediata
- `GET /publish/logs/:postId` — histórico de tentativas de publicação

**Lógica interna**:
1. Busca dados completos do post no `core-service`
2. Recupera e descriptografa o `access_token` da conta do Instagram
3. Faz upload da mídia para o container da Meta
4. Cria o media container via Graph API
5. Publica com a chamada de `publish`
6. Atualiza o status do post via `core-service`
7. Salva `PublishLog` com resultado
8. Emite evento de notificação se houve falha

---

### 3.6 `scheduler-worker`

**Responsabilidade**: Processo background que verifica e dispara publicações agendadas no horário correto.

**Não expõe HTTP**. Roda como worker BullMQ.

**Lógica**:
- A cada minuto (cron), uma job consulta posts com `status = scheduled` e `scheduled_at <= now()`
- Para cada post encontrado, enfileira uma job no BullMQ com `delay = 0`
- O worker consome a fila e chama o `publish-service`
- Implementa retry com backoff exponencial (3 tentativas)
- Após 3 falhas, marca o post como `failed` e emite notificação

**Garantias**: Utiliza locks distribuídos via Redis para evitar publicação duplicada em caso de múltiplas instâncias do worker.

---

### 3.7 `notification-service`

**Responsabilidade**: Envio de notificações por e-mail e (futuramente) push notifications.

**Eventos que disparam notificações**:
- Publicação com sucesso
- Falha de publicação (com motivo)
- Post enviado para aprovação
- Post aprovado
- Convite para organização
- Token do Instagram expirado

**Tecnologia**: Consome fila BullMQ `notification-queue`. Usa Resend para envio de e-mails com templates React Email.

---

## 4. APIs Externas e Integrações

### 4.1 Meta Graph API (Instagram)

**Base URL**: `https://graph.facebook.com/v19.0`

**Autenticação**: OAuth 2.0 com Facebook Login. O fluxo:
1. Frontend redireciona usuário para `https://www.facebook.com/dialog/oauth` com os scopes necessários
2. Meta redireciona para callback com `code`
3. `auth-service` troca `code` por `access_token` de longa duração
4. Token é criptografado com AES-256-GCM e salvo no banco

**Scopes necessários**:
- `instagram_basic`
- `instagram_content_publish`
- `instagram_manage_insights` (para métricas futuras)
- `pages_show_list`
- `pages_read_engagement`

**Endpoints utilizados**:

| Endpoint | Método | Uso |
|---|---|---|
| `/{ig-user-id}/media` | POST | Cria media container (imagem ou vídeo) |
| `/{ig-user-id}/media_publish` | POST | Publica o container criado |
| `/{ig-user-id}?fields=username,profile_picture_url,biography` | GET | Busca dados da conta |
| `/{ig-media-id}?fields=id,timestamp,permalink` | GET | Confirma publicação |
| `/oauth/access_token` | GET | Troca code por token |
| `/debug_token` | GET | Valida e verifica expiração do token |

**Fluxo de publicação de imagem única**:
```
1. POST /{ig-user-id}/media
   { image_url, caption }
   → Retorna: { id: "container_id" }

2. POST /{ig-user-id}/media_publish
   { creation_id: "container_id" }
   → Retorna: { id: "media_id" }
```

**Fluxo de publicação de carrossel**:
```
1. Para cada imagem, POST /{ig-user-id}/media
   { image_url, is_carousel_item: true }
   → Retorna container_id de cada item

2. POST /{ig-user-id}/media (container pai)
   { media_type: "CAROUSEL", children: ["id1","id2",...], caption }
   → Retorna container pai

3. POST /{ig-user-id}/media_publish
   { creation_id: "carousel_container_id" }
```

**Gestão de token expirado**:
- Tokens de longa duração expiram em 60 dias
- O sistema verifica `token_expires_at` antes de publicar
- Caso esteja a menos de 7 dias do vencimento, emite notificação para o usuário reconectar a conta
- A conta é marcada com `status = token_expiring_soon`

---

### 4.2 Anthropic Claude API

**SDK**: `@anthropic-ai/sdk` (Node.js)

**Modelo**: `claude-sonnet-4-20250514` (tradeoff custo/performance ideal para o caso de uso)

**Modo de uso**: Tool use (function calling) com streaming via Server-Sent Events

**System prompt base** (parametrizado por workspace):
```
Você é um assistente especializado em gestão de conteúdo para Instagram.
Você está operando dentro do workspace: {workspace_name}.
Conta de Instagram ativa: @{instagram_username}.

Perfil de marca:
- Nicho: {niche}
- Tom de voz: {tone_of_voice}
- Público-alvo: {target_audience}
- Descrição: {brand_description}
- Palavras a usar: {preferred_words}
- Palavras a evitar: {forbidden_terms}
- CTAs preferidos: {preferred_ctas}
- Hashtags recorrentes: {recurrent_hashtags}

Data e hora atual: {current_datetime} (fuso: {timezone})

Você tem acesso a ferramentas para criar, editar, agendar, consultar e publicar posts.
Sempre que uma ação puder ser executada, execute-a. Não apenas descreva.
Em ações destrutivas ou irreversíveis, peça confirmação antes de executar.
```

**Tools definidas para o agente**:

```typescript
const tools: Tool[] = [
  {
    name: "create_post",
    description: "Cria um novo post para a conta ativa. Salva como rascunho.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        content_type: { type: "string", enum: ["image", "carousel", "reels", "story"] },
        caption: { type: "string" },
        hashtags: { type: "array", items: { type: "string" } },
        mentions: { type: "array", items: { type: "string" } },
        location: { type: "string" },
        media_urls: { type: "array", items: { type: "string" } },
        scheduled_at: { type: "string", format: "date-time" },
        briefing: { type: "string" }
      },
      required: ["content_type", "caption"]
    }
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
        scheduled_at: { type: "string", format: "date-time" }
      },
      required: ["post_id"]
    }
  },
  {
    name: "schedule_post",
    description: "Define ou atualiza a data e horário de publicação de um post.",
    input_schema: {
      type: "object",
      properties: {
        post_id: { type: "string" },
        scheduled_at: { type: "string", format: "date-time" }
      },
      required: ["post_id", "scheduled_at"]
    }
  },
  {
    name: "cancel_schedule",
    description: "Cancela o agendamento de um post, mantendo-o como rascunho.",
    input_schema: {
      type: "object",
      properties: { post_id: { type: "string" } },
      required: ["post_id"]
    }
  },
  {
    name: "list_posts",
    description: "Lista posts da conta ativa com filtros opcionais.",
    input_schema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["draft","pending_review","approved","scheduled","published","failed","cancelled","archived"] },
        content_type: { type: "string" },
        start_date: { type: "string", format: "date" },
        end_date: { type: "string", format: "date" },
        limit: { type: "number", default: 10 }
      }
    }
  },
  {
    name: "get_post_details",
    description: "Busca todos os detalhes de um post específico.",
    input_schema: {
      type: "object",
      properties: { post_id: { type: "string" } },
      required: ["post_id"]
    }
  },
  {
    name: "delete_post",
    description: "Exclui permanentemente um post. Requer confirmação prévia do usuário.",
    input_schema: {
      type: "object",
      properties: {
        post_id: { type: "string" },
        confirmed: { type: "boolean" }
      },
      required: ["post_id", "confirmed"]
    }
  },
  {
    name: "publish_post_now",
    description: "Publica imediatamente um post no Instagram. Requer confirmação.",
    input_schema: {
      type: "object",
      properties: {
        post_id: { type: "string" },
        confirmed: { type: "boolean" }
      },
      required: ["post_id", "confirmed"]
    }
  },
  {
    name: "get_account_context",
    description: "Busca o perfil de marca e contexto atual da conta ativa.",
    input_schema: { type: "object", properties: {} }
  },
  {
    name: "check_schedule_conflicts",
    description: "Verifica se existe conflito de horário na data indicada.",
    input_schema: {
      type: "object",
      properties: { scheduled_at: { type: "string", format: "date-time" } },
      required: ["scheduled_at"]
    }
  },
  {
    name: "search_web",
    description: "Busca informações na internet sobre trends, referências ou temas para conteúdo.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"]
    }
  }
]
```

---

### 4.3 Exa API (Busca Web Semântica)

**Uso**: Chamada interna pela tool `search_web` do agente quando o usuário pede pesquisa de trends, análise de concorrência ou referências externas.

**Endpoint**: `https://api.exa.ai/search`

**Parâmetros relevantes**:
```json
{
  "query": "trends de reels para clínicas estéticas 2025",
  "num_results": 5,
  "use_autoprompt": true,
  "type": "neural",
  "contents": {
    "text": true,
    "highlights": true
  }
}
```

---

### 4.4 Stripe

**Uso**: Gerenciamento de assinaturas, planos e faturamento.

**Integração**:
- Webhook listener no `auth-service` para eventos: `customer.subscription.created`, `customer.subscription.deleted`, `invoice.payment_failed`
- Ao criar organização, cria automaticamente um Customer no Stripe
- Feature flags baseadas no plano ativo (`plan` na entidade `Organization`)

**Planos sugeridos**:
| Plano | Limite de contas Instagram | Limite de posts/mês | Membros |
|---|---|---|---|
| Starter | 1 | 30 | 1 |
| Pro | 5 | 200 | 5 |
| Agency | 20 | ilimitado | 20 |

---

### 4.5 Resend (E-mail)

**Uso**: Envio de e-mails transacionais via templates React Email.

**Templates necessários**:
- `InviteMemberEmail` — convite para entrar em uma organização
- `PublishFailureEmail` — alerta de falha na publicação com detalhes
- `TokenExpiringEmail` — aviso de token do Instagram próximo do vencimento
- `WelcomeEmail` — onboarding do novo usuário

---

## 5. Arquitetura de Pastas

### 5.1 Monorepo — Raiz

```
instagram-saas/
├── apps/
│   ├── web/                    # Frontend Next.js
│   ├── auth-service/           # Microserviço de autenticação
│   ├── core-service/           # Microserviço core (posts, orgs, contas)
│   ├── agent-service/          # Microserviço do agente conversacional
│   ├── media-service/          # Microserviço de mídia
│   ├── publish-service/        # Microserviço de publicação
│   ├── scheduler-worker/       # Worker de agendamento
│   └── notification-service/   # Serviço de notificações
├── packages/
│   ├── database/               # Schema Prisma + migrações compartilhadas
│   ├── types/                  # Tipos TypeScript compartilhados entre serviços
│   ├── utils/                  # Funções utilitárias compartilhadas
│   ├── crypto/                 # Utilitários de criptografia (tokens)
│   └── config/                 # Configurações compartilhadas (Zod schemas de env)
├── infra/
│   ├── terraform/              # Infraestrutura como código
│   ├── k8s/                    # Manifests Kubernetes
│   └── docker-compose.yml      # Ambiente de desenvolvimento local
├── .github/
│   └── workflows/              # Pipelines CI/CD
├── turbo.json                  # Turborepo config
├── pnpm-workspace.yaml
└── package.json
```

### 5.2 Frontend (`apps/web/`)

```
apps/web/
├── app/
│   ├── (auth)/
│   │   ├── login/
│   │   │   └── page.tsx
│   │   ├── register/
│   │   │   └── page.tsx
│   │   └── layout.tsx
│   ├── (dashboard)/
│   │   ├── layout.tsx          # Layout com sidebar e header
│   │   ├── page.tsx            # Dashboard principal
│   │   ├── [workspaceId]/
│   │   │   ├── chat/
│   │   │   │   └── page.tsx    # Interface do agente
│   │   │   ├── calendar/
│   │   │   │   └── page.tsx    # Calendário editorial
│   │   │   ├── posts/
│   │   │   │   ├── page.tsx    # Lista de posts
│   │   │   │   └── [postId]/
│   │   │   │       └── page.tsx # Editor de post
│   │   │   ├── approvals/
│   │   │   │   └── page.tsx
│   │   │   └── settings/
│   │   │       ├── brand/
│   │   │       │   └── page.tsx
│   │   │       └── instagram/
│   │   │           └── page.tsx
│   │   └── organizations/
│   │       └── page.tsx
│   └── api/
│       ├── auth/
│       │   └── [...nextauth]/
│       │       └── route.ts
│       └── agent/
│           └── stream/
│               └── route.ts    # Proxy de streaming para agent-service
├── components/
│   ├── ui/                     # shadcn/ui components
│   ├── agent/
│   │   ├── ChatInterface.tsx
│   │   ├── MessageBubble.tsx
│   │   ├── ToolCallDisplay.tsx
│   │   └── FileDropZone.tsx
│   ├── posts/
│   │   ├── PostCard.tsx
│   │   ├── PostEditor.tsx
│   │   ├── PostStatusBadge.tsx
│   │   └── MediaUploader.tsx
│   ├── calendar/
│   │   ├── EditorialCalendar.tsx
│   │   └── CalendarDayCell.tsx
│   └── layout/
│       ├── Sidebar.tsx
│       ├── WorkspaceSwitcher.tsx
│       └── Header.tsx
├── hooks/
│   ├── useAgentChat.ts
│   ├── usePosts.ts
│   ├── useCalendar.ts
│   └── useWorkspace.ts
├── lib/
│   ├── api-client.ts           # Instância Axios com interceptors JWT
│   ├── auth.ts                 # Configuração NextAuth
│   └── utils.ts
├── stores/
│   └── workspace.store.ts      # Estado global Zustand
└── types/
    └── index.ts
```

### 5.3 Microserviço Backend (padrão aplicado a todos)

Exemplo: `apps/core-service/`

```
apps/core-service/
├── src/
│   ├── app.ts                  # Instância Fastify
│   ├── server.ts               # Bootstrap e listen
│   ├── modules/
│   │   ├── posts/
│   │   │   ├── posts.controller.ts
│   │   │   ├── posts.service.ts
│   │   │   ├── posts.repository.ts
│   │   │   ├── posts.schema.ts  # Schemas Zod para validação
│   │   │   └── posts.routes.ts
│   │   ├── organizations/
│   │   │   └── ... (mesma estrutura)
│   │   ├── instagram-accounts/
│   │   │   └── ...
│   │   └── brand-profiles/
│   │       └── ...
│   ├── shared/
│   │   ├── middleware/
│   │   │   ├── auth.middleware.ts      # Valida JWT e injeta req.user
│   │   │   └── tenant.middleware.ts    # Injeta organization_id em todas as queries
│   │   ├── errors/
│   │   │   └── http-errors.ts
│   │   └── plugins/
│   │       └── prisma.plugin.ts
│   └── config/
│       └── env.ts              # Validação de variáveis de ambiente via Zod
├── prisma/                     # Symlink para packages/database
├── Dockerfile
├── package.json
└── tsconfig.json
```

### 5.4 Package Database (`packages/database/`)

```
packages/database/
├── prisma/
│   ├── schema.prisma           # Schema único centralizado
│   └── migrations/             # Histórico de migrações
├── src/
│   └── client.ts               # Singleton do PrismaClient
└── package.json
```

---

## 6. Arquitetura de Entidades e Banco de Dados

### Schema Prisma completo

```prisma
// packages/database/prisma/schema.prisma

generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ─────────────────────────────────────────────────────────
// ORGANIZAÇÃO E USUÁRIOS
// ─────────────────────────────────────────────────────────

model Organization {
  id           String   @id @default(cuid())
  name         String
  slug         String   @unique
  ownerId      String
  plan         Plan     @default(STARTER)
  stripeCustomerId String? @unique
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  owner        User                @relation("OwnedOrganizations", fields: [ownerId], references: [id])
  members      OrganizationMember[]
  workspaces   Workspace[]

  @@index([ownerId])
}

enum Plan {
  STARTER
  PRO
  AGENCY
}

model User {
  id           String   @id @default(cuid())
  name         String
  email        String   @unique
  passwordHash String
  avatarUrl    String?
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  ownedOrgs    Organization[]      @relation("OwnedOrganizations")
  memberships  OrganizationMember[]
  createdPosts Post[]              @relation("PostCreatedBy")
  approvedPosts Post[]             @relation("PostApprovedBy")
  postVersions PostVersion[]
  conversations AgentConversation[]
}

model OrganizationMember {
  id             String   @id @default(cuid())
  organizationId String
  userId         String
  role           MemberRole @default(VIEWER)
  createdAt      DateTime @default(now())

  organization   Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  user           User         @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([organizationId, userId])
  @@index([organizationId])
}

enum MemberRole {
  OWNER
  ADMIN
  EDITOR
  REVIEWER
  CLIENT
  VIEWER
}

// ─────────────────────────────────────────────────────────
// WORKSPACES E CONTAS DE INSTAGRAM
// ─────────────────────────────────────────────────────────

model Workspace {
  id             String   @id @default(cuid())
  organizationId String
  name           String
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  organization      Organization       @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  instagramAccount  InstagramAccount?
  conversations     AgentConversation[]

  @@index([organizationId])
}

model InstagramAccount {
  id                   String   @id @default(cuid())
  workspaceId          String   @unique
  organizationId       String
  username             String
  displayName          String
  profilePictureUrl    String?
  externalAccountId    String   // Instagram Business Account ID
  accessTokenEncrypted String   // AES-256-GCM encrypted
  tokenExpiresAt       DateTime?
  status               AccountStatus @default(ACTIVE)
  createdAt            DateTime @default(now())
  updatedAt            DateTime @updatedAt

  workspace     Workspace     @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  brandProfile  BrandProfile?
  posts         Post[]
  publishLogs   PublishLog[]

  @@index([organizationId])
}

enum AccountStatus {
  ACTIVE
  TOKEN_EXPIRING_SOON
  TOKEN_EXPIRED
  DISCONNECTED
}

model BrandProfile {
  id                  String   @id @default(cuid())
  instagramAccountId  String   @unique
  brandName           String
  niche               String?
  targetAudience      String?
  toneOfVoice         String?
  description         String?
  preferredCtas       String[] // Array de strings
  recurrentHashtags   String[]
  forbiddenTerms      String[]
  preferredWords      String[]
  contentGuidelines   String?  // Texto livre com diretrizes
  exampleGoodPosts    String?  // Texto descritivo ou URLs
  exampleBadPosts     String?
  timezone            String   @default("America/Sao_Paulo")
  bestPostingTimes    Json?    // { "monday": ["09:00", "18:00"], ... }
  createdAt           DateTime @default(now())
  updatedAt           DateTime @updatedAt

  instagramAccount    InstagramAccount @relation(fields: [instagramAccountId], references: [id], onDelete: Cascade)
}

// ─────────────────────────────────────────────────────────
// POSTS
// ─────────────────────────────────────────────────────────

model Post {
  id                  String      @id @default(cuid())
  organizationId      String
  instagramAccountId  String
  title               String?
  contentType         ContentType
  caption             String?
  hashtags            String[]
  mentions            String[]
  location            String?
  mediaUrls           String[]
  status              PostStatus  @default(DRAFT)
  scheduledAt         DateTime?
  publishedAt         DateTime?
  externalPostId      String?     // ID retornado pelo Instagram após publicação
  briefing            String?     // Instruções originais do usuário
  callToAction        String?
  objective           String?
  failureReason       String?
  createdById         String
  approvedById        String?
  approvedAt          DateTime?
  createdAt           DateTime    @default(now())
  updatedAt           DateTime    @updatedAt

  instagramAccount  InstagramAccount @relation(fields: [instagramAccountId], references: [id])
  createdBy         User             @relation("PostCreatedBy", fields: [createdById], references: [id])
  approvedBy        User?            @relation("PostApprovedBy", fields: [approvedById], references: [id])
  versions          PostVersion[]
  references        PostReference[]
  publishLogs       PublishLog[]
  comments          PostComment[]

  @@index([organizationId])
  @@index([instagramAccountId])
  @@index([status, scheduledAt]) // Index crítico para o scheduler
  @@index([organizationId, instagramAccountId, scheduledAt])
}

enum ContentType {
  IMAGE
  CAROUSEL
  REELS
  STORY
}

enum PostStatus {
  DRAFT
  PENDING_REVIEW
  APPROVED
  SCHEDULED
  PUBLISHING
  PUBLISHED
  FAILED
  CANCELLED
  ARCHIVED
}

model PostVersion {
  id          String   @id @default(cuid())
  postId      String
  caption     String?
  hashtags    String[]
  mentions    String[]
  mediaUrls   String[]
  scheduledAt DateTime?
  changedById String
  changeReason String?
  createdAt   DateTime @default(now())

  post        Post @relation(fields: [postId], references: [id], onDelete: Cascade)
  changedBy   User @relation(fields: [changedById], references: [id])

  @@index([postId])
}

model PostReference {
  id        String        @id @default(cuid())
  postId    String
  type      ReferenceType
  url       String?
  text      String?
  fileUrl   String?
  notes     String?
  createdAt DateTime      @default(now())

  post      Post @relation(fields: [postId], references: [id], onDelete: Cascade)

  @@index([postId])
}

enum ReferenceType {
  TEXT
  URL
  IMAGE
  VIDEO
  BRIEFING
  TREND
  COMPETITOR
}

model PostComment {
  id        String   @id @default(cuid())
  postId    String
  authorId  String
  content   String
  createdAt DateTime @default(now())

  post      Post @relation(fields: [postId], references: [id], onDelete: Cascade)

  @@index([postId])
}

// ─────────────────────────────────────────────────────────
// AGENTE E CONVERSAS
// ─────────────────────────────────────────────────────────

model AgentConversation {
  id             String   @id @default(cuid())
  organizationId String
  workspaceId    String
  userId         String
  title          String?
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  workspace  Workspace @relation(fields: [workspaceId], references: [id])
  user       User      @relation(fields: [userId], references: [id])
  messages   AgentMessage[]

  @@index([workspaceId, userId])
}

model AgentMessage {
  id             String      @id @default(cuid())
  conversationId String
  role           MessageRole
  content        Json        // Array de content blocks (text, tool_use, tool_result)
  createdAt      DateTime    @default(now())

  conversation   AgentConversation @relation(fields: [conversationId], references: [id], onDelete: Cascade)

  @@index([conversationId])
}

enum MessageRole {
  USER
  ASSISTANT
}

// ─────────────────────────────────────────────────────────
// PUBLICAÇÃO
// ─────────────────────────────────────────────────────────

model PublishLog {
  id                 String        @id @default(cuid())
  postId             String
  instagramAccountId String
  status             PublishStatus
  externalPostId     String?
  errorMessage       String?
  errorCode          String?
  requestPayload     Json?         // Payload enviado para a Meta API (para debug)
  responsePayload    Json?         // Resposta da Meta API
  attemptNumber      Int           @default(1)
  attemptedAt        DateTime      @default(now())

  post               Post             @relation(fields: [postId], references: [id])
  instagramAccount   InstagramAccount @relation(fields: [instagramAccountId], references: [id])

  @@index([postId])
}

enum PublishStatus {
  SUCCESS
  FAILED
  RETRYING
}
```

---

## 7. Arquitetura de Relacionamentos

```
Organization (1) ─────────────────── (N) Workspace
     │                                       │
     │ (N)                                   │ (1)
     │                               InstagramAccount (1) ── (1) BrandProfile
OrganizationMember (N) ── (1) User           │
                                             │ (N)
                                            Post
                                         ╱    |    ╲
                                        ╱     |     ╲
                            PostVersion  PostReference  PostComment
                                                |
                                           PublishLog


AgentConversation (1) ─── (N) AgentMessage
     │
     └── pertence a (1) Workspace e (1) User
```

**Cardinalidades relevantes**:

| Relacionamento | Tipo | Observação |
|---|---|---|
| Organization → Workspace | 1:N | Uma org pode ter vários workspaces |
| Workspace → InstagramAccount | 1:1 | Cada workspace representa UMA conta |
| InstagramAccount → BrandProfile | 1:1 | Perfil de marca único por conta |
| InstagramAccount → Post | 1:N | Uma conta tem muitos posts |
| Post → PostVersion | 1:N | Versionamento histórico |
| Post → PostReference | 1:N | Múltiplas referências por post |
| Post → PublishLog | 1:N | Múltiplas tentativas de publicação |
| AgentConversation → AgentMessage | 1:N | Histórico de mensagens |
| User → OrganizationMember | 1:N | Um usuário pode ser membro de múltiplas orgs |

---

## 8. Arquitetura do Agente Conversacional

### 8.1 Fluxo de uma mensagem

```
Usuário digita mensagem
        │
        ▼
[Frontend] useChat hook (Vercel AI SDK)
  - Append message ao histórico local
  - POST /api/agent/stream (Next.js route)
        │
        ▼
[Next.js API Route] (proxy autenticado)
  - Valida sessão JWT
  - Encaminha para agent-service com workspaceId
        │
        ▼
[agent-service]
  1. Carrega histórico de AgentConversation do banco
  2. Busca BrandProfile do workspace
  3. Monta system prompt com contexto
  4. Chama Anthropic API (streaming + tool_use)
        │
        ├── [Anthropic API responde com text] → streama para frontend
        │
        └── [Anthropic API responde com tool_use]
              │
              ├── Executa tool internamente (chamada HTTP para core-service)
              ├── Salva resultado como tool_result na conversa
              └── Faz nova chamada para Anthropic com resultado
                    │
                    └── Streama resposta final para frontend

  5. Persiste mensagens (user + assistant) no banco
  6. Retorna stream completo
        │
        ▼
[Frontend] Renderiza resposta em tempo real
```

### 8.2 Estratégia de contexto de conversa

O histórico de mensagens enviado ao LLM é limitado para evitar excesso de tokens:
- Sempre incluídas: as **últimas 20 mensagens** da conversa
- Se necessário resumo: para conversas longas, é gerado um resumo comprimido das mensagens mais antigas (via chamada separada ao LLM) e injetado como primeira mensagem do tipo `user/assistant` com a nota `[Resumo da conversa anterior]`
- O `AgentMessage.content` armazena o array de content blocks completo (incluindo `tool_use` e `tool_result`) para fidelidade máxima do histórico

### 8.3 Execução de tools

Cada tool definida no agente mapeia para uma chamada ao `core-service`:

```typescript
// apps/agent-service/src/tools/executor.ts

async function executeTool(
  toolName: string,
  toolInput: Record<string, unknown>,
  context: AgentContext
): Promise<unknown> {
  const { organizationId, workspaceId, instagramAccountId, userId } = context

  switch (toolName) {
    case "create_post":
      return coreClient.post("/posts", {
        ...toolInput,
        organizationId,
        instagramAccountId,
        createdById: userId,
      })

    case "list_posts":
      return coreClient.get("/posts", {
        params: { instagramAccountId, ...toolInput },
      })

    case "publish_post_now":
      if (!toolInput.confirmed) {
        return { error: "Publicação não confirmada pelo usuário." }
      }
      return publishClient.post(`/publish/${toolInput.post_id}`)

    case "search_web":
      return exaClient.search(toolInput.query as string)

    // ... outros casos
  }
}
```

---

## 9. Fluxo de Publicação e Worker de Agendamento

### 9.1 Worker de agendamento

```typescript
// apps/scheduler-worker/src/index.ts

import { Queue, Worker } from "bullmq"
import { Redis } from "ioredis"

const connection = new Redis(process.env.REDIS_URL)
const publishQueue = new Queue("publish-jobs", { connection })

// Cron: verifica a cada 60 segundos
const checkScheduledPosts = new CronJob("* * * * *", async () => {
  const duePosts = await coreClient.get("/posts/due-for-publishing")

  for (const post of duePosts) {
    // Lock distribuído para evitar duplicação
    const lockKey = `publish-lock:${post.id}`
    const acquired = await redis.set(lockKey, "1", "EX", 120, "NX")
    if (!acquired) continue

    await publishQueue.add(
      "publish-post",
      { postId: post.id },
      {
        attempts: 3,
        backoff: { type: "exponential", delay: 5000 },
        removeOnComplete: true,
        removeOnFail: false,
      }
    )
  }
})
```

### 9.2 Worker de publicação

```typescript
// apps/scheduler-worker/src/workers/publish.worker.ts

const publishWorker = new Worker(
  "publish-jobs",
  async (job) => {
    const { postId } = job.data

    // Chama o publish-service
    const result = await publishClient.post(`/publish/${postId}`)

    if (!result.success) {
      throw new Error(result.error) // BullMQ faz retry automaticamente
    }

    return result
  },
  { connection, concurrency: 5 }
)

publishWorker.on("failed", async (job, error) => {
  if (job.attemptsMade >= job.opts.attempts) {
    // Última tentativa falhou: notifica usuário
    await notificationQueue.add("publish-failure", {
      postId: job.data.postId,
      error: error.message,
    })
  }
})
```

### 9.3 Fluxo detalhado no `publish-service`

```
1. Recebe POST /publish/:postId

2. Busca post no core-service
   ├── Valida status (deve ser SCHEDULED ou APPROVED para publicação imediata)
   ├── Valida mediaUrls (mínimo 1 para IMAGE/CAROUSEL/REELS)
   ├── Valida caption (obrigatório para todos exceto STORY sem texto)
   └── Valida que conta não está DISCONNECTED ou TOKEN_EXPIRED

3. Atualiza status do post para PUBLISHING

4. Descriptografa access_token da conta
   └── Usa packages/crypto com AES-256-GCM + IV único

5. Upload da mídia para Meta
   └── Para cada URL em mediaUrls:
       - Faz download da mídia do R2/S3
       - Envia para /{ig-user-id}/media
       - Obtém container_id

6. Cria publicação
   ├── IMAGE: POST /{ig-user-id}/media_publish { creation_id }
   ├── CAROUSEL: Cria container pai + media_publish
   └── REELS: POST /{ig-user-id}/media com media_type=REELS

7. Atualiza post
   ├── status = PUBLISHED
   ├── publishedAt = now()
   └── externalPostId = id retornado pelo Instagram

8. Salva PublishLog com status SUCCESS

9. (Em caso de erro em qualquer etapa):
   ├── status permanece PUBLISHING → revertido para SCHEDULED (se retry) ou FAILED
   ├── failureReason = mensagem de erro legível
   └── PublishLog com status FAILED + detalhes
```

---

## 10. Autenticação e Segurança

### 10.1 Autenticação de usuários

- **JWT** com expiração de 15 minutos (access token) + refresh token de 7 dias
- Refresh tokens armazenados no Redis com possibilidade de revogação
- Cookies `HttpOnly`, `Secure`, `SameSite=Strict` para tokens no browser
- Senhas com bcrypt (cost factor 12)

### 10.2 Autenticação entre serviços

- Serviços internos se comunicam usando **Service Tokens** — JWTs estáticos gerados por `auth-service` com `sub: "service"` e `scope: "internal"`
- API Gateway valida tokens de usuário; tokens de serviço são validados por middleware próprio em cada serviço
- Comunicação interna via rede privada Kubernetes (não exposta publicamente)

### 10.3 Criptografia de tokens do Instagram

```typescript
// packages/crypto/src/instagram-token.ts

import { createCipheriv, createDecipheriv, randomBytes } from "crypto"

const ALGORITHM = "aes-256-gcm"
const KEY = Buffer.from(process.env.ENCRYPTION_KEY!, "hex") // 32 bytes

export function encryptToken(plaintext: string): string {
  const iv = randomBytes(16)
  const cipher = createCipheriv(ALGORITHM, KEY, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()])
  const authTag = cipher.getAuthTag()
  // Formato: iv:authTag:encrypted (tudo hex)
  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`
}

export function decryptToken(ciphertext: string): string {
  const [ivHex, authTagHex, encryptedHex] = ciphertext.split(":")
  const iv = Buffer.from(ivHex, "hex")
  const authTag = Buffer.from(authTagHex, "hex")
  const encrypted = Buffer.from(encryptedHex, "hex")
  const decipher = createDecipheriv(ALGORITHM, KEY, iv)
  decipher.setAuthTag(authTag)
  return decipher.update(encrypted) + decipher.final("utf8")
}
```

### 10.4 Multi-tenancy e isolamento de dados

- Toda query ao banco inclui `organizationId` como filtro obrigatório, injetado pelo `tenant.middleware.ts`
- O middleware extrai o `organizationId` do JWT e valida que o usuário tem permissão nessa organização
- Nenhuma query pode omitir o filtro de tenant — validado em runtime por wrapper no PrismaClient

### 10.5 Rate Limiting

- Por usuário: 100 requisições/minuto nas APIs públicas
- Por organização: 500 requisições/minuto
- Para o `agent-service`: 30 mensagens/minuto por usuário (proteção contra abuso de LLM)
- Implementado via plugin Redis no Kong API Gateway

---

## 11. Infraestrutura e DevOps

### 11.1 Ambiente local (`docker-compose.yml`)

```yaml
services:
  postgres:
    image: pgvector/pgvector:pg16
    ports: ["5432:5432"]
    environment:
      POSTGRES_DB: instagram_saas
      POSTGRES_USER: dev
      POSTGRES_PASSWORD: dev

  redis:
    image: redis:7-alpine
    ports: ["6379:6379"]

  auth-service:
    build: ./apps/auth-service
    ports: ["3001:3000"]
    depends_on: [postgres, redis]

  core-service:
    build: ./apps/core-service
    ports: ["3002:3000"]
    depends_on: [postgres, redis]

  agent-service:
    build: ./apps/agent-service
    ports: ["3003:3000"]
    depends_on: [redis, core-service]

  media-service:
    build: ./apps/media-service
    ports: ["3004:3000"]

  publish-service:
    build: ./apps/publish-service
    ports: ["3005:3000"]
    depends_on: [redis, core-service]

  scheduler-worker:
    build: ./apps/scheduler-worker
    depends_on: [redis, core-service, publish-service]

  notification-service:
    build: ./apps/notification-service
    depends_on: [redis]

  web:
    build: ./apps/web
    ports: ["3000:3000"]
    depends_on: [auth-service, core-service, agent-service]
```

### 11.2 Variáveis de Ambiente

Cada serviço valida suas variáveis de ambiente na inicialização via Zod. Exemplo para `agent-service`:

```typescript
// apps/agent-service/src/config/env.ts
import { z } from "zod"

const envSchema = z.object({
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  ANTHROPIC_API_KEY: z.string().min(1),
  EXA_API_KEY: z.string().min(1),
  CORE_SERVICE_URL: z.string().url(),
  PUBLISH_SERVICE_URL: z.string().url(),
  INTERNAL_SERVICE_TOKEN: z.string().min(32),
  LANGFUSE_SECRET_KEY: z.string().optional(),
  LANGFUSE_PUBLIC_KEY: z.string().optional(),
})

export const env = envSchema.parse(process.env)
```

### 11.3 CI/CD Pipeline

```yaml
# .github/workflows/deploy.yml (simplificado)

on:
  push:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v3
      - run: pnpm install
      - run: pnpm turbo run test lint typecheck

  build-and-deploy:
    needs: test
    runs-on: ubuntu-latest
    steps:
      - name: Build Docker images
        run: |
          docker build -t auth-service ./apps/auth-service
          docker build -t core-service ./apps/core-service
          # ... outros serviços
      - name: Push to registry
        run: docker push $REGISTRY/$SERVICE:$SHA
      - name: Deploy to Kubernetes
        run: kubectl set image deployment/$SERVICE $SERVICE=$REGISTRY/$SERVICE:$SHA
```

---

## 12. Contratos de API Interna

### 12.1 Padrão de resposta

Todos os serviços seguem o mesmo envelope de resposta:

```typescript
// Sucesso
{
  "data": { ... },
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 150
  } // apenas em listagens
}

// Erro
{
  "error": {
    "code": "POST_NOT_FOUND",
    "message": "Post com ID xyz não encontrado",
    "details": { ... } // opcional, para erros de validação
  }
}
```

### 12.2 Endpoint crítico — `GET /posts/due-for-publishing`

Usado pelo scheduler-worker. Retorna posts prontos para publicar:

```sql
SELECT * FROM posts
WHERE status = 'SCHEDULED'
  AND scheduled_at <= NOW() + INTERVAL '1 minute'
  AND scheduled_at >= NOW() - INTERVAL '5 minutes' -- evita republicar posts muito atrasados
ORDER BY scheduled_at ASC
LIMIT 100
```

### 12.3 Endpoint de calendário — `GET /calendar`

Query params aceitos:
- `workspaceId` (obrigatório)
- `startDate` (ISO 8601)
- `endDate` (ISO 8601)
- `status` (array, ex: `?status=SCHEDULED&status=PUBLISHED`)
- `contentType` (array)
- `view` (`day` | `week` | `month`)

---

## 13. Filas e Mensageria

O sistema usa **BullMQ** com Redis como broker. As filas são:

| Fila | Producer | Consumer | Descrição |
|---|---|---|---|
| `publish-jobs` | scheduler-worker, publish-service | scheduler-worker | Jobs de publicação com retry |
| `notification-queue` | publish-service, core-service | notification-service | Envio de e-mails e alertas |
| `media-processing` | media-service | media-service | Geração de thumbnails e processamento de vídeo |
| `token-refresh-queue` | scheduler-worker | auth-service | Verificação proativa de tokens expirados |

**Configuração de retry** para `publish-jobs`:
```typescript
{
  attempts: 3,
  backoff: {
    type: "exponential",
    delay: 5000  // 5s, 25s, 125s
  }
}
```

---

## 14. Storage e Gestão de Mídia

### 14.1 Organização de buckets

```
bucket: instagram-saas-media/
├── organizations/{orgId}/
│   ├── posts/{postId}/
│   │   ├── media-1.jpg
│   │   ├── media-2.jpg
│   │   └── thumbnail-1.jpg
│   └── references/{refId}/
│       └── reference-file.mp4
└── avatars/{userId}/
    └── avatar.jpg
```

### 14.2 Fluxo de upload de mídia

**Upload direto (cliente → R2)**:
1. Frontend solicita URL presignada: `POST /media/upload-url`
2. `media-service` gera URL presignada com expiração de 5 minutos
3. Frontend faz upload diretamente para R2 usando a URL presignada
4. Frontend notifica `media-service` que upload foi concluído: `POST /media/confirm-upload`
5. `media-service` valida o arquivo (tipo, tamanho, dimensões) e enfileira processamento
6. Retorna URL pública permanente para uso no post

### 14.3 Validações de mídia para Instagram

| Tipo | Formato aceito | Resolução mínima | Tamanho máximo | Aspect Ratio |
|---|---|---|---|---|
| Image (feed) | JPEG, PNG | 320x320px | 8MB | 4:5 a 1.91:1 |
| Carousel item | JPEG, PNG | 320x320px | 8MB | Uniform |
| Reels | MP4, MOV | 720p | 1GB | 9:16 |
| Story (imagem) | JPEG, PNG | 500x888px | 30MB | 9:16 |

---

## 15. Observabilidade e Monitoramento

### 15.1 Logs estruturados (Pino)

Cada request loga:
```json
{
  "level": "info",
  "time": "2025-01-15T10:30:00Z",
  "service": "core-service",
  "requestId": "req_abc123",
  "userId": "user_xyz",
  "organizationId": "org_789",
  "method": "POST",
  "path": "/posts",
  "statusCode": 201,
  "duration": 45
}
```

### 15.2 Rastreamento do agente (LangFuse)

Cada chamada ao LLM é rastreada com:
- Trace ID vinculado à `conversationId`
- Input completo (mensagens + tools)
- Output (resposta + tool calls)
- Tokens usados (input/output)
- Latência
- Modelo utilizado
- Custo estimado

### 15.3 Métricas Prometheus

Métricas expostas por cada serviço em `/metrics`:

| Métrica | Tipo | Descrição |
|---|---|---|
| `http_requests_total` | Counter | Total de requisições por endpoint e status |
| `http_request_duration_ms` | Histogram | Latência das requisições |
| `posts_created_total` | Counter | Posts criados por organização |
| `posts_published_total` | Counter | Posts publicados com sucesso |
| `posts_failed_total` | Counter | Falhas de publicação |
| `agent_messages_total` | Counter | Mensagens processadas pelo agente |
| `llm_tokens_used_total` | Counter | Tokens LLM consumidos |
| `publish_queue_depth` | Gauge | Tamanho da fila de publicação |

### 15.4 Alertas críticos

- `posts_failed_total` aumenta > 5 em 10 minutos → alerta Slack/PagerDuty
- `publish_queue_depth` > 100 por mais de 5 minutos → alerta de backlog
- `http_request_duration_ms p99` > 2000ms → degradação de performance
- Token de Instagram expirado → e-mail automático para o usuário

---

## 16. Estratégia de Multi-tenancy

O sistema usa **multi-tenancy por discriminação de dados** (shared database, shared schema), onde o isolamento é garantido por `organizationId` em todas as tabelas.

### 16.1 Middleware de tenant

```typescript
// apps/core-service/src/shared/middleware/tenant.middleware.ts

export async function tenantMiddleware(req, reply) {
  const { organizationId } = req.user // Extraído do JWT

  // Verifica se o usuário realmente pertence a essa organização
  const membership = await prisma.organizationMember.findUnique({
    where: {
      organizationId_userId: {
        organizationId,
        userId: req.user.id,
      },
    },
  })

  if (!membership) {
    return reply.status(403).send({ error: "Acesso negado a esta organização." })
  }

  // Injeta no contexto da request para uso nos serviços
  req.organizationId = organizationId
  req.userRole = membership.role
}
```

### 16.2 Wrapper do PrismaClient para garantia de tenant

```typescript
// packages/database/src/client.ts

export function createTenantPrisma(organizationId: string) {
  return prisma.$extends({
    query: {
      post: {
        async findMany({ args, query }) {
          args.where = { ...args.where, organizationId }
          return query(args)
        },
        async findFirst({ args, query }) {
          args.where = { ...args.where, organizationId }
          return query(args)
        },
        // ... outros métodos
      },
      // ... outras entidades com organizationId
    },
  })
}
```

---

## 17. Diagrama de Fluxo de Dados

### Fluxo: Usuário cria e agenda um post via agente

```
[Browser]
  │ 1. Usuário: "Crie um post para sexta às 18h sobre promoção de verão"
  │
  ▼
[Next.js API Route /api/agent/stream]
  │ 2. Valida JWT, extrai workspaceId
  │ 3. Encaminha para agent-service
  │
  ▼
[agent-service]
  │ 4. Carrega últimas 20 msgs da conversa (PostgreSQL)
  │ 5. Busca BrandProfile do workspace
  │ 6. Monta system prompt com contexto da marca
  │ 7. Envia para Anthropic API (streaming)
  │
  ▼
[Anthropic Claude API]
  │ 8. Decide usar tool: create_post + schedule_post
  │ 9. Retorna tool_use block com parâmetros gerados
  │
  ▼
[agent-service — Tool Executor]
  │ 10. Executa create_post → POST /posts para core-service
  │ 11. Executa schedule_post → PATCH /posts/:id para core-service
  │
  ▼
[core-service]
  │ 12. Valida dados (Zod), aplica tenant middleware
  │ 13. Cria Post no PostgreSQL com status=SCHEDULED, scheduledAt=sexta 18h
  │ 14. Cria PostVersion inicial
  │ 15. Retorna dados do post criado
  │
  ▼
[agent-service]
  │ 16. Recebe resultado das tools
  │ 17. Envia tool_result para Anthropic (nova chamada)
  │ 18. Anthropic gera resposta final em linguagem natural
  │ 19. Streama resposta para frontend
  │ 20. Salva AgentMessage no banco
  │
  ▼
[Browser]
  │ 21. Exibe resposta do agente em tempo real
  │ 22. (Opcional) Exibe card do post criado com link para editor

─────────────────── Na sexta-feira às 18h ───────────────────

[scheduler-worker — Cron job]
  │ 23. Query: posts WHERE status=SCHEDULED AND scheduled_at <= now()
  │ 24. Encontra o post, adquire lock Redis
  │ 25. Enfileira job no BullMQ
  │
  ▼
[scheduler-worker — BullMQ worker]
  │ 26. Consome job da fila
  │
  ▼
[publish-service]
  │ 27. Busca post e conta no core-service
  │ 28. Descriptografa access_token
  │ 29. Atualiza status para PUBLISHING
  │ 30. Upload mídia → Meta Graph API
  │ 31. Publica post → Meta Graph API
  │ 32. Recebe external_post_id
  │ 33. Atualiza post: status=PUBLISHED, publishedAt, externalPostId
  │ 34. Cria PublishLog com status SUCCESS
  │ 35. Emite evento para notification-service
  │
  ▼
[notification-service]
  │ 36. Envia e-mail de confirmação de publicação para o usuário
```

---

*Documento gerado a partir da documentação de negócio v1.0. Deve ser revisado e atualizado à medida que decisões arquiteturais forem tomadas pela equipe de engenharia.*
