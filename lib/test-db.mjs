const { PrismaClient } = require("@prisma/client")

const p = new PrismaClient({
  log: ['query', 'error', 'warn']
})

const url = "postgresql://dev:@127.0.0.1:5432/viralyzer?sslmode=disable&maxProtocolVersion=3"

// Use direct connection to test
p.\$connect()
  .then(async () => {
    console.log("DB Connected!")
    const count = await p.user.count()
    console.log("User count:", count)
  })
  .catch(e => {
    console.error("Code:", e.code)
    console.error("Message:", e.message)
    if (e.meta) console.error("Meta:", JSON.stringify(e.meta))
    console.error("Stack:", e.stack)
  })
  .finally(() => p.\$disconnect())
