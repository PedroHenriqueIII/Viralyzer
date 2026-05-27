import { z } from "zod"
import { existsSync, readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const rootEnvPath = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../.env")

if (existsSync(rootEnvPath)) {
  const envFile = readFileSync(rootEnvPath, "utf8")
  for (const line of envFile.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith("#")) continue
    const separator = trimmed.indexOf("=")
    if (separator === -1) continue

    const key = trimmed.slice(0, separator).trim()
    if (key === "PORT") continue
    const value = trimmed.slice(separator + 1).trim().replace(/^['"]|['"]$/g, "")
    process.env[key] ??= value
  }
}

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(3005),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  ENCRYPTION_KEY: z.string().length(64),
  INTERNAL_SERVICE_TOKEN: z.string().min(32),
  META_APP_ID: z.string().optional(),
  META_APP_SECRET: z.string().optional(),
  META_REDIRECT_URI: z.string().url().optional(),
  META_GRAPH_BASE_URL: z.string().url(),
})

export const env = envSchema.parse(process.env)
