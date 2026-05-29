import { spawn, spawnSync } from "node:child_process"

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")
const services = []

function startService(name) {
  const child = spawn("pnpm.cmd", ["--filter", `@viralyzer/${name}`, "dev"], {
    cwd: root,
    env: { ...process.env, NODE_ENV: "development" },
    shell: true,
    stdio: ["ignore", "pipe", "pipe"],
  })

  child.stdout.on("data", (chunk) => process.stdout.write(`[${name}] ${chunk}`))
  child.stderr.on("data", (chunk) => process.stderr.write(`[${name}] ${chunk}`))
  services.push(child)
  return child
}

async function waitForHealth(url, serviceName) {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url)
      const body = await response.json()
      if (response.ok && body.service === serviceName) return
    } catch {
      // Service is still booting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`Timed out waiting for ${serviceName} at ${url}`)
}

async function jsonRequest(url, options = {}) {
  const headers = {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(options.headers ?? {}),
  }
  const response = await fetch(url, {
    ...options,
    headers,
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok || body.error) {
    throw new Error(`${options.method ?? "GET"} ${url} failed: ${JSON.stringify(body)}`)
  }
  return body
}

async function main() {
  startService("auth-service")
  startService("core-service")
  startService("media-service")
  startService("publish-service")
  startService("scheduler-worker")

  await waitForHealth("http://127.0.0.1:3001/health", "auth-service")
  await waitForHealth("http://127.0.0.1:3002/health", "core-service")
  await waitForHealth("http://127.0.0.1:3004/health", "media-service")
  await waitForHealth("http://127.0.0.1:3005/health", "publish-service")
  await waitForHealth("http://127.0.0.1:3100/health", "scheduler-worker")

  const suffix = Date.now()
  const register = await jsonRequest("http://127.0.0.1:3001/auth/register", {
    method: "POST",
    body: JSON.stringify({
      name: "Smoke User",
      email: `smoke-${suffix}@viralyzer.local`,
      password: "password123",
      orgName: `Smoke Org ${suffix}`,
    }),
  })

  const token = register.data.accessToken
  if (!token) throw new Error("Register did not return accessToken")

  const me = await jsonRequest("http://127.0.0.1:3001/auth/me", {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!me.data.organizations?.length) throw new Error("/auth/me did not return organizations")

  const org = await jsonRequest("http://127.0.0.1:3002/api/v1/organizations/me", {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!org.data?.id) throw new Error("Core organization lookup failed")

  const workspace = await jsonRequest(`http://127.0.0.1:3002/api/v1/organizations/${org.data.id}/workspaces`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: `Smoke Workspace ${suffix}` }),
  })
  if (!workspace.data?.id) throw new Error("Workspace creation failed")

  const account = await jsonRequest(`http://127.0.0.1:3002/api/v1/workspaces/${workspace.data.id}/instagram-accounts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      username: `smoke_${suffix}`,
      displayName: "Smoke Instagram",
      externalAccountId: `dev_${suffix}`,
      accessTokenEncrypted: "dev:token:placeholder",
    }),
  })
  if (!account.data?.id) throw new Error("Instagram account creation failed")

  const upload = await jsonRequest("http://127.0.0.1:3004/media/upload-url", {
    method: "POST",
    body: JSON.stringify({
      fileName: "smoke.png",
      mimeType: "image/png",
      orgId: org.data.id,
      workspaceId: workspace.data.id,
      instagramAccountId: account.data.id,
      context: "post",
      contentType: "IMAGE",
    }),
  })
  if (!upload.data?.key) throw new Error("Media upload-url did not return key")

  const media = await jsonRequest("http://127.0.0.1:3004/media/confirm-upload", {
    method: "POST",
    body: JSON.stringify({
      fileName: "smoke.png",
      mimeType: "image/png",
      orgId: org.data.id,
      workspaceId: workspace.data.id,
      instagramAccountId: account.data.id,
      context: "post",
      contentType: "IMAGE",
      key: upload.data.key,
      url: upload.data.url,
      size: 1024,
      width: 1080,
      height: 1080,
    }),
  })
  if (!media.data?.id) throw new Error("Media confirm-upload failed")

  const post = await jsonRequest("http://127.0.0.1:3002/api/v1/posts", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      instagramAccountId: account.data.id,
      title: `Smoke Post ${suffix}`,
      contentType: "IMAGE",
      caption: "Smoke caption",
      mediaUrls: [media.data.url],
    }),
  })
  if (!post.data?.id || post.data.status !== "DRAFT") throw new Error("Post creation failed")

  const approved = await jsonRequest(`http://127.0.0.1:3002/api/v1/posts/${post.data.id}/approve`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!["QUEUED", "PUBLISHED"].includes(approved.data?.status)) throw new Error(`Post approve/job failed: ${approved.data?.status}`)

  const deadline = Date.now() + 20_000
  let published
  while (Date.now() < deadline) {
    published = await jsonRequest(`http://127.0.0.1:3002/api/v1/posts/${post.data.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (published.data?.status === "PUBLISHED") break
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  if (published?.data?.status !== "PUBLISHED") {
    throw new Error(`Dev publish simulation did not finish. Last status: ${published?.data?.status}`)
  }

  const logs = await jsonRequest(`http://127.0.0.1:3005/publish/logs/${post.data.id}`)
  if (!logs.data?.length) throw new Error("Publish logs not created")

  const metrics = await jsonRequest("http://127.0.0.1:3004/metrics")
  if (typeof metrics.data?.requests !== "number") throw new Error("Media metrics failed")

  console.log("integration-smoke: ok")
}

try {
  await main()
} finally {
  for (const child of services.reverse()) {
    if (child.killed) continue
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" })
    } else {
      child.kill("SIGTERM")
    }
  }
}

process.exit(0)
