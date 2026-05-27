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
  PORT: z.coerce.number().default(3004),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET_NAME: z.string().optional(),
  R2_PUBLIC_BASE_URL: z.string().url().optional(),
})

export const env = envSchema.parse(process.env)
