const { PrismaClient } = require("@prisma/client")
const p = new PrismaClient({ log: ["error","warn"] })
async function main() {
  const url = "postgresql://dev:@127.0.0.1:5432/viralyzer"
  console.log("Testing URL:", url.replace(/:[^@]*@/, ":***@"))
  console.log("Direct connect result:", p.constructor.name)
  // Override DATABASE_URL via JavaScript before the query engine initializes
  process.env.DATABASE_URL = url
  const c = await (require("@prisma/client").PrismaClient).dmmf
  console.log("DMMF loaded OK")
  try { const n = await p.user.count(); console.log("Users:", n) }
  catch(e) { console.error("Connect error:", e.message) }
  finally { await p.$disconnect() }
}
main()
