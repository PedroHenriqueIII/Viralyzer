const dotenv = require("dotenv")

// Simulate what Prisma does when loading .env files
dotenv.config({ path: "prisma/.env" })
dotenv.config({ path: "../prisma/.env" })
dotenv.config({ path: "../../prisma/.env" })

console.log("DATABASE_URL from process.env:", process.env.DATABASE_URL ? "SET" : "MISSING")
console.log("Value:", process.env.DATABASE_URL || "NOT SET")

// Now test actual Prisma DMMF loading
async function testDmmf() {
  const { getDmmf } = require("@prisma/client/getDMMF")
  const fs = require("fs")
  try {
    const dmmf = await getDmmf({ cwd: "D:\\dev\\viralyzer\\packages\\database" })
    console.log("DMMF loaded OK:", typeof dmmf)
  } catch(e) {
    console.error("DMMF error:", e.message)
  }
}
testDmmf()
