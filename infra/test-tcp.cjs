const net = require("net")

// Connect to postgres via TCP and check if trust is working
const client = net.connect({ host: "127.0.0.1", port: 5432 }, () => {
  console.log("TCP connected")
  // Send SSL request packet
  const sslRequest = Buffer.alloc(8)
  sslRequest.writeUint32BE(8, 0)    // length
  sslRequest.writeUInt16BE(1234, 4) // SSL request code
  sslRequest.writeUInt16BE(5679, 6)
  client.write(sslRequest)
})

client.on("data", (data) => {
  console.log("Postgres response:", data.toString("hex"))
  
  // Send StartupMessage
  const startup = Buffer.concat([
    Buffer.from([0, 0, 0, 44]), // length = 68
    Buffer.from([0, 3]), // protocol version 3.0
    Buffer.from("user\0"),
    Buffer.from("dev\0"),
    Buffer.from("database\0"),
    Buffer.from("viralyzer\0"),
    Buffer.from("\0"),
  ])
  client.write(startup)
})

client.on("timeout", () => {
  console.error("TCP timeout!")
  client.destroy()
})

client.setTimeout(3000)

// Check what Postgres actually sends back
// By analyzing with net inspector / ts
setTimeout(() => {
    console.error("No response received from Postgres in 3s")
    client.destroy()
    process.exit(1)
  }, 3000
)