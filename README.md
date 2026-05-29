# Viralyzer

Viralyzer is a monorepo for an Instagram content management SaaS with a conversational AI agent, Fastify services, Next.js frontend, PostgreSQL/pgvector, Redis, Prisma and BullMQ.

## Requirements

- Node.js 20+
- pnpm 8+
- Docker Desktop

## Local Setup

1. Install dependencies:

```bash
pnpm install
```

2. Start infrastructure:

```bash
docker compose up -d postgres redis
```

Make sure `REDIS_URL=redis://localhost:16379` is pointing to the Docker Redis 7 container. The compose file exposes Redis on `16379` to avoid conflicts with old local Redis installs on `6379`. If `REDIS_URL` points to an old Redis, BullMQ will be disabled and integration tests will fail with a message like `Redis 3.0.504 nao suporta BullMQ`.

3. Confirm the database URL uses the local compose port:

```bash
DATABASE_URL=postgresql://dev:11112006phr@127.0.0.1:15432/viralyzer
```

4. Generate Prisma Client and sync the schema:

```bash
pnpm db:generate
pnpm db:migrate
pnpm db:seed
```

5. Run validation:

```bash
pnpm typecheck
pnpm build
```

6. Run all services in development:

```bash
pnpm dev
```

## Ports

- Web: `3000`
- Auth service: `3001`
- Core service: `3002`
- Agent service: `3003`
- Media service: `3004`
- Publish service: `3005`
- Scheduler worker health: `3100`
- PostgreSQL: `15432`
- Redis: `16379`

## Notes

- The root `.env` is used by local services.
- External integrations such as Anthropic, Meta Graph API, Firecrawl, Resend, R2 and Stripe can run with real credentials when configured, but development fallbacks should remain safe.
