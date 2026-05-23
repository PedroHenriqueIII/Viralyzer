const net = require("net")
const client = net.createConnection({ host: "127.0.0.1", port: 5432 }, () => {
  console.log("TCP Connected!")
  // Send connection request
  client.write(Buffer.from("000000080000000300000075"))
  client.on("data", (data) => {
    console.log("Got data:", data.toString("hex"))
    client.end()
  })
})
client.on("error", (err) => {
  console.error("TCP Error:", err.code, err.message)
})
