import { z } from "zod"

export const envSchema = z.object({
  // Server
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(3000),

  // Database / Redis
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),

  // Auth
  JWT_SECRET: z.string().min(16),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),
  ENCRYPTION_KEY: z.string().length(64), // 32 bytes hex

  // CORS
  CORS_ORIGIN: z.string().optional(),

  // Internal inter-service token
  INTERNAL_SERVICE_TOKEN: z.string().min(32),

  // Anthropic Claude
  ANTHROPIC_API_KEY: z.string().min(1),
  ANTHROPIC_MODEL: z.string().default("claude-sonnet-4-20250514"),

  // Exa API (legacy optional)
  EXA_API_KEY: z.string().optional(),

  // Firecrawl API
  FIRECRAWL_API_KEY: z.string().optional(),
  FIRECRAWL_BASE_URL: z.string().url().default("https://api.firecrawl.dev"),

  // Meta / Instagram
  META_APP_ID: z.string().min(1),
  META_APP_SECRET: z.string().min(1),
  META_REDIRECT_URI: z.string().url(),
  META_GRAPH_BASE_URL: z.string().default("https://graph.facebook.com/v19.0"),

  // Storage (R2)
  R2_ACCOUNT_ID: z.string().min(1),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_BUCKET_NAME: z.string().min(1),
  R2_PUBLIC_BASE_URL: z.string().url().optional(),

  // Notification (Resend)
  RESEND_API_KEY: z.string().optional(),

  // Billing (Stripe)
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_STARTER: z.string().optional(),
  STRIPE_PRICE_PRO: z.string().optional(),
  STRIPE_PRICE_AGENCY: z.string().optional(),

  // Observability
  LANGFUSE_SECRET_KEY: z.string().optional(),
  LANGFUSE_PUBLIC_KEY: z.string().optional(),
  SENTRY_DSN: z.string().optional().nullable(),
})

// Partial schema for client-side (no secrets)
export const publicEnvSchema = envSchema.pick({
  NODE_ENV: true,
  PORT: true,
  CORS_ORIGIN: true,
  ANTHROPIC_MODEL: true,
  FIRECRAWL_BASE_URL: true,
  META_GRAPH_BASE_URL: true,
  R2_PUBLIC_BASE_URL: true,
})

export const env = envSchema.parse(process.env)
export type Env = z.infer<typeof envSchema>
