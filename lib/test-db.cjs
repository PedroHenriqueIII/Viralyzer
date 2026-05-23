const { PrismaClient } = require("@prisma/client")

const p = new PrismaClient({
  log: ['query', 'error', 'warn']
})

const url = "<SECRET_4a75ec2c>"

p.$connect()
  .then(async () => {
    console.log("DB Connected!")
    const count = await p.user.count()
    console.log("User count:", count)
  })
  .catch(e => {
    console.error("Code:", e.code)
    console.error("Message:", e.message)
    if (e.meta) console.error("Meta:", JSON.stringify(e.meta))
  })
  .finally(() => p.$disconnect())
