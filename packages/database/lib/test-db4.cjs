require("dotenv").config({ path: "prisma/.env" })
const { PrismaClient } = require("@prisma/client")
const p = new PrismaClient({ log: ["error"] })

async function main() {
  console.log("DATABASE_URL:", process.env.DATABASE_URL)
  try {
    const c = await p.user.count()
    console.log("Users:", c)
  } catch (e) {
    console.error("ERROR:", e.message)
  } finally {
    await p.$disconnect()
  }
}
main()
