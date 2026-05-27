# CREDENCIALS

Este arquivo lista as credenciais externas necessarias para testar as funcionalidades reais do Viralyzer. Durante o desenvolvimento local, os testes sem credenciais externas podem rodar com os fallbacks/dev mocks do projeto. Os testes abaixo marcados como "pular sem credencial" devem ser executados somente quando as chaves reais estiverem configuradas.

## Credenciais basicas locais

Estas credenciais nao dependem de provedor externo e sao necessarias para o app local:

| Funcionalidade | Variaveis | Observacao |
| --- | --- | --- |
| Banco local | `DATABASE_URL` | Deve apontar para o Postgres do `docker-compose.yml`: usuario `dev`, porta `15432`. |
| Redis local | `REDIS_URL` | Usado por refresh sessions, blacklist, filas BullMQ e locks do scheduler. |
| JWT e token interno | `JWT_SECRET`, `INTERNAL_SERVICE_TOKEN`, `ENCRYPTION_KEY` | Podem usar valores locais longos em desenvolvimento; em producao precisam ser secretos reais. |

## Funcionalidades com credenciais externas

| Funcionalidade | Servico externo | Variaveis | Teste sem credencial |
| --- | --- | --- | --- |
| Agente com resposta LLM real | Anthropic | `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Pular teste de resposta real. O app usa fallback dev quando a chave e `placeholder`. |
| Tool calling com modelos OpenAI-compatible | OpenAI, Groq ou provedor compativel | API key cadastrada na aba Integracoes; para Groq usar Base URL `https://api.groq.com/openai/v1` | Pular teste de execucao real por LLM. O executor das tools pode ser validado em modo dev/local. |
| Geracao real de imagens pelo agente | OpenAI Images | `OPENAI_API_KEY`, `OPENAI_IMAGE_MODEL` | Sem credencial, a tool `generate_image` cria uma midia placeholder persistida para testar o fluxo. |
| Geracao real de videos pelo agente | OpenAI Video/Sora | `OPENAI_API_KEY`, `OPENAI_VIDEO_MODEL` | Sem credencial, a tool `generate_video` cria uma midia placeholder persistida. Teste real pode demorar e deve ser feito com chave valida. |
| Busca web do agente | Exa | `EXA_API_KEY` | Pular teste de busca real. A tool retorna resultado dev quando a chave nao existe. |
| OAuth Instagram | Meta Graph API | `META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI`, `META_GRAPH_BASE_URL` | Pular teste de conexao OAuth real. O endpoint informa modo nao configurado sem credenciais. |
| Publicacao real no Instagram | Meta Graph API | Credenciais Meta acima, conta Instagram Business/Creator vinculada, permissoes Graph aprovadas e token valido salvo na conta | Pular teste de publicacao real. Em dev, contas com token `dev:*` simulam sucesso. |
| Upload/presigned storage real | Cloudflare R2 ou S3 compativel | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL` | Pular teste de upload real para bucket externo. Fluxo local pode confirmar media usando URL dev. |
| Envio de convites/e-mails | Resend | `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Pular teste de entrega real. Em dev, convite retorna codigo sem envio externo. |
| Notificacoes por e-mail | Resend | `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Pular teste de entrega real de notificacao. A fila pode ser testada sem verificar entrega externa. |
| Billing e webhooks assinados | Stripe | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_AGENCY` | Pular teste de checkout/webhook assinado real. O webhook dev aceita payload simples para atualizar plano. |
| Observabilidade LLM | LangFuse | `LANGFUSE_SECRET_KEY`, `LANGFUSE_PUBLIC_KEY` | Pular teste de trace real. Logs locais continuam disponiveis. |
| Erros em producao | Sentry | `SENTRY_DSN` | Pular teste de envio real de erro. |

## Suite local recomendada sem credenciais externas

Execute estes checks antes de configurar provedores externos:

```bash
pnpm db:generate
pnpm db:push
pnpm db:seed
pnpm test:integration
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

## Suite manual com credenciais reais

Quando as credenciais estiverem configuradas, testar:

1. Login, refresh, logout e `/auth/me`.
2. Convite com envio real via Resend.
3. Chat do agente usando Anthropic e busca real Exa.
4. Upload real para R2/S3, confirmacao de media e thumbnail.
5. OAuth Meta, cadastro de conta Instagram e renovacao de token.
6. Agendamento, scheduler, publicacao real e logs de publish.
7. Notificacoes de sucesso/falha de publicacao e convite.
8. Webhook Stripe assinado e limites por plano.
9. Traces LangFuse/Sentry quando habilitados.
