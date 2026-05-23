import Fastify from "fastify"
import cors from "@fastify/cors"
import rateLimit from "@fastify/rate-limit"
import Anthropic from "@anthropic-ai/sdk"
import { prisma } from "@viralyzer/database"
import { buildSystemPrompt } from "./tools/prompt.js"
import { executeTool } from "./tools/executor.js"
import { env } from "./config/env.js"
import { Errors } from "./shared/errors/http-errors.js"

const fastify = Fastify({
  logger: env.NODE_ENV === "development" ? true : { level: "info" },
})
const anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY })

await fastify.register(cors, { origin: true })
await fastify.register(rateLimit, { max: 30, timeWindow: "1 minute" })

// ─── HELPERS ───

type ToolCall = { name: string; input: Record<string, unknown> }

function extractToolUse(content: Anthropic.Message.Content[]): ToolCall[] {
  const calls: ToolCall[] = []
  for (const block of content) {
    if (block.type === "tool_use") {
      calls.push({ name: block.name, input: block.input as Record<string, unknown> })
    }
  }
  return calls
}

function extractText(content: Anthropic.Message.Content[]): string | null {
  for (const block of content) {
    if (block.type === "text") return block.text
  }
  return null
}

// ─── CoreClient factory for tool executor ───
import { CoreClient } from "./tools/core-client.js"

function createCoreClient(baseUrl: string): CoreClient {
  return new CoreClient({ baseUrl })
}

// ══════════════════════════════════════════════════════
//  POST /conversations/:id/messages
// ══════════════════════════════════════════════════════

fastify.post<{
  Params: { id: string }
  Body: { workspaceId: string; userId: string; message: string }
}>("/conversations/:id/messages", async (request, reply) => {
  const { id: conversationId } = request.params as { id: string }
  const { workspaceId, userId, message } = request.body as { workspaceId: string; userId: string; message: string }

  if (!message?.trim()) return Errors.BadRequest("EMPTY_MESSAGE", "Mensagem vazia")

  // ─── Load Conversation ───────────────────────────
  const conversation = await prisma.agentConversation.findUnique({
    where: { id: conversationId },
    include: {
      messages: {
        orderBy: { createdAt: "desc" },
        take: 20,
      },
    },
  })
  if (!conversation) return Errors.NotFound("CONV_NOT_FOUND", "Conversa não encontrada")

// ─── Register User Message ─────────────────────────────
   const userMsg = await prisma.agentMessage.create({
     data: {
       conversationId,
       role: "USER",
       content: message,
     },
   })

  // ─── Build Claude messages ───────────────────────
  const history = [...conversation.messages].reverse() // oldest → newest
  const claudeMessages: Anthropic.MessageParam[] = history.map((msg) => {
    switch (msg.role) {
      case "USER":
        return { role: "user", content: msg.content as any }
      case "ASSISTANT":
        return { role: "assistant", content: msg.content as any }
      default:
        return { role: "user", content: [{ type: "text", text: "..." }] }
    }
  })
  claudeMessages.push({ role: "user", content: message })

  // ─── Get Brand Profile ───────────────────────────
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    include: { instagramAccount: { include: { brandProfile: true } } },
  })

  const systemPrompt = buildSystemPrompt(workspace ?? undefined)
  const tools = Anthropic.Tool as any // defined in prompt.ts

  // ─── Call Claude ─────────────────────────────────
  const response = await anthropic.messages.create({
    model: env.ANTHROPIC_MODEL,
    max_tokens: 4096,
    system: systemPrompt,
    tools,
    messages: claudeMessages,
  })

  // ─── Execute tool calls (up to 3 rounds) ─────────
  let currentContent = response.content
  let finalText = extractText(currentContent) ?? ""
  let toolResults: any[] = []

  for (let round = 0; round < 3 && extractToolUse(currentContent).length > 0; round++) {
    const toolCalls = extractToolUse(currentContent)
    const results: any[] = []

    for (const toolCall of toolCalls) {
      const result = await executeTool(toolCall.name, toolCall.input, {
        organizationId: conversation.organizationId,
        workspaceId,
        instagramAccountId: workspace?.instagramAccountId ?? undefined,
        userId,
        coreServiceUrl: process.env.CORE_SERVICE_URL || "http://localhost:3002",
      }, createCoreClient)
      results.push(result)
    }

    toolResults = [...toolResults, ...toolCalls.map((t, i) => ({
      toolName: t.name,
      input: t.input,
      output: results[i],
    }))]

    claudeMessages.push({
      role: "assistant",
      content: currentContent,
    })
    claudeMessages.push({
      role: "user",
      content: results.map((r) => ({
        type: "tool_result" as const,
        tool_use_id: r.toolUseId ?? "",
        content: JSON.stringify(r),
      })),
    })

    const followUp = await anthropic.messages.create({
      model: env.ANTHROPIC_MODEL,
      max_tokens: 4096,
      system: systemPrompt,
      tools,
      messages: claudeMessages,
    })
    currentContent = followUp.content
    if (extractText(currentContent)) finalText = extractText(currentContent) as string
  }

// ─── Save assistant message ───────────────────────
   await prisma.agentMessage.create({
     data: {
       conversationId,
       role: "ASSISTANT",
       content: finalText,
     },
   })

  await prisma.agentConversation.update({
    where: { id: conversationId },
    data: { updatedAt: new Date() },
  })

  return { data: { reply: finalText, toolResults } }
})

// ══════════════════════════════════════════════════════
//  GET /conversations/:id
// ══════════════════════════════════════════════════════
fastify.get<{
  Params: { id: string }
}>("/conversations/:id", async (request) => {
  const { id } = request.params as { id: string }
  const conv = await prisma.agentConversation.findUnique({
    where: { id },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  })
  if (!conv) return Errors.NotFound("CONV_NOT_FOUND", "Conversa não encontrada")
  return { data: conv }
})

// ══════════════════════════════════════════════════════
//  GET /conversations
// ══════════════════════════════════════════════════════
fastify.get<{
  Querystring: { workspaceId: string }
}>("/conversations", async (request) => {
  const { workspaceId } = request.query as { workspaceId: string }
  const convs = await prisma.agentConversation.findMany({
    where: { workspaceId },
    orderBy: { updatedAt: "desc" },
    take: 50,
  })
  return { data: convs }
})

// ══════════════════════════════════════════════════════
//  POST /conversations
// ══════════════════════════════════════════════════════
fastify.post<{
  Body: { organizationId: string; workspaceId: string; userId: string; title?: string }
}>("/conversations", async (request) => {
  const { organizationId, workspaceId, userId, title } = request.body as any
  const conv = await prisma.agentConversation.create({
    data: { organizationId, workspaceId, userId, title: title || "Nova conversa" },
  })
  return { data: conv }
})

// ══════════════════════════════════════════════════════
//  START
// ══════════════════════════════════════════════════════
const port = env.PORT || 3003
try {
  await fastify.listen({ port, host: "0.0.0.0" })
  console.log(`[agent-service] Running on port ${port}`)
} catch (err) {
  console.error(err)
  process.exit(1)
}
