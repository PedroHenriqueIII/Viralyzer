const { PrismaClient } = require("@prisma/client")
const p = new PrismaClient({ log: ["query","error","warn"] })
const DB_URL = "postgresql://dev:@127.0.0.1:5432/viralyzer"

p.$connect()
  .then(async () => { console.log("DB OK!"); const n = await p.user.count(); console.log("Users:", n) })
  .catch(e => { console.error("ERR:", e.code); console.error("Msg:", e.message.substring(0, 200)) })
  .finally(() => p.$disconnect())
