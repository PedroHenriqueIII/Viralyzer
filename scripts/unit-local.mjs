import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { spawnSync } from "node:child_process"

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit", shell: process.platform === "win32" })
  assert.equal(result.status, 0, `${command} ${args.join(" ")} failed`)
}

const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm"
run(pnpm, ["--filter", "@viralyzer/utils", "build"])
run(pnpm, ["--filter", "@viralyzer/crypto", "build"])

const utils = await import("../packages/utils/dist/index.js")
const crypto = await import("../packages/crypto/dist/index.js")

assert.equal(utils.slugify("Conteudo Ágil 2026!"), "conteudo-agil-2026")
assert.equal(utils.truncate("viralyzer", 20), "viralyzer")
assert.equal(utils.truncate("viralyzer", 6), "vir...")
assert.equal(utils.canRole("OWNER", ["ADMIN", "OWNER"]), true)
assert.equal(utils.canRole("VIEWER", ["ADMIN", "OWNER"]), false)
assert.ok(utils.rolePermissions.OWNER > utils.rolePermissions.VIEWER)

const encrypted = crypto.encryptToken("dev:token:placeholder")
assert.notEqual(encrypted, "dev:token:placeholder")
assert.equal(crypto.decryptToken(encrypted), "dev:token:placeholder")

const migrationPath = "packages/database/prisma/migrations/20260524000000_init/migration.sql"
assert.equal(existsSync(migrationPath), true)
const migration = readFileSync(migrationPath, "utf8")
assert.match(migration, /CREATE TABLE "Organization"/)
assert.match(migration, /CREATE TABLE "MediaFile"/)
assert.match(migration, /CREATE TABLE "PublishLog"/)

const operationalMigrationPath = "packages/database/prisma/migrations/20260529010000_operational_flow/migration.sql"
assert.equal(existsSync(operationalMigrationPath), true)
const operationalMigration = readFileSync(operationalMigrationPath, "utf8")
assert.match(operationalMigration, /CREATE TABLE "AgentPostProposal"/)
assert.match(operationalMigration, /CREATE TABLE "AuditLog"/)
assert.match(operationalMigration, /ADD VALUE 'QUEUED'/)

const schema = readFileSync("packages/database/prisma/schema.prisma", "utf8")
assert.match(schema, /model AgentPostProposal/)
assert.match(schema, /model AuditLog/)
assert.match(schema, /publishPayloadJson/)

const credentials = readFileSync("CREDENCIALS.md", "utf8")
assert.match(credentials, /Anthropic/)
assert.match(credentials, /Meta Graph API/)
assert.match(credentials, /Cloudflare R2/)

console.log("unit-local: ok")
