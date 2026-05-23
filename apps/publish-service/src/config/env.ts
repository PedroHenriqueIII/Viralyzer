import { z } from "zod"

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(3005),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  ENCRYPTION_KEY: z.string().length(64),
  INTERNAL_SERVICE_TOKEN: z.string().min(32),
  META_GRAPH_BASE_URL: z.string().url(),
})

export const env = envSchema.parse(process.env)
