"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import FullCalendar from "@fullcalendar/react"
import dayGridPlugin from "@fullcalendar/daygrid"
import interactionPlugin from "@fullcalendar/interaction"
import type { LucideIcon } from "lucide-react"
import {
  BarChart3,
  Bot,
  BrainCircuit,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FileText,
  GaugeCircle,
  ImageIcon,
  KeyRound,
  Link2,
  LayoutDashboard,
  Loader2,
  LogIn,
  Megaphone,
  MessageSquare,
  Mic2,
  MoreHorizontal,
  Pencil,
  Plug,
  Plus,
  RefreshCw,
  Save,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  Upload,
  UsersRound,
  Video,
  Webhook,
  Zap,
} from "lucide-react"
import {
  agentApi,
  authApi,
  coreApi,
  mediaApi,
  restoreAccessToken,
  setAccessToken,
} from "@/lib/api-client"
import { useWorkspaceStore } from "@/stores/workspace.store"

type User = {
  id: string
  name: string
  email: string
  avatarUrl?: string | null
}

type Workspace = {
  id: string
  name: string
}

type InstagramAccount = {
  id: string
  username: string
  displayName?: string | null
  externalAccountId?: string | null
}

type Organization = {
  id: string
  name: string
  plan?: string | null
  role: string
  workspaces: Workspace[]
}

type AgentConversation = {
  id: string
  title?: string | null
  updatedAt?: string | null
  proposals?: AgentPostProposal[]
}

type SessionPayload = {
  user?: User
  id?: string
  name?: string
  email?: string
  organizations?: Organization[]
}

type Post = {
  id: string
  title?: string | null
  caption?: string | null
  hashtags?: string[]
  mentions?: string[]
  status: string
  contentType: string
  scheduledAt?: string | null
  queuedAt?: string | null
  mediaUrls: string[]
  imagePrompt?: string | null
  videoPrompt?: string | null
  instagramAccount?: {
    id: string
    username: string
    displayName?: string | null
  } | null
  mediaFiles?: AgentGeneratedMedia[]
}

type AgentPostProposal = {
  id: string
  status: "PENDING" | "APPROVED" | "REJECTED" | "SUPERSEDED"
  title?: string | null
  caption?: string | null
  hashtags?: string[]
  mediaUrls?: string[]
  imagePrompt?: string | null
  videoPrompt?: string | null
  contentType: string
  scheduledAt?: string | null
  instagramAccountId?: string | null
  createdAt?: string | null
}

type AgentGeneratedMedia = {
  id?: string
  url: string
  thumbnailUrl?: string | null
  mimeType?: string
  fileName?: string | null
  status?: string
  size?: number
}

type AgentInputMode = "text" | "audio"

type AgentAttachment = AgentGeneratedMedia & {
  localId?: string
  file?: File
}

type ChatEntry = {
  role: "user" | "assistant"
  content: string
  media?: AgentAttachment[]
}

type AgentAction = {
  label: string
  detail: string
  icon: LucideIcon
  color: string
  prompt: string
}

type BrandProfile = {
  brandName: string
  niche?: string | null
  toneOfVoice?: string | null
  targetAudience?: string | null
  contentGuidelines?: string | null
}

type SuperAdminData = {
  generatedAt: string
  metrics: Record<string, number>
  distributions: {
    plans: Array<{ key: string; value: number; limits?: Record<string, number | null> }>
    postsByStatus: Array<{ key: string; value: number }>
    postsByType: Array<{ key: string; value: number }>
    accountsByStatus: Array<{ key: string; value: number }>
  }
  health: Record<string, string>
  users: any[]
  workspaces: any[]
  instagramAccounts: any[]
  posts: any[]
  conversations: any[]
  publishLogs: any[]
  media: any[]
}

type ViewId = "agent" | "dashboard" | "posts" | "approvals" | "integrations" | "settings" | "super-admin"

const viewRoutes: Record<ViewId, string> = {
  agent: "/agent",
  dashboard: "/dashboard",
  posts: "/posts",
  approvals: "/approvals",
  integrations: "/integrations",
  settings: "/settings",
  "super-admin": "/super-admin",
}

const routeViews: Record<string, ViewId> = {
  "/": "agent",
  "/agent": "agent",
  "/dashboard": "dashboard",
  "/posts": "posts",
  "/approvals": "approvals",
  "/integrations": "integrations",
  "/settings": "settings",
  "/super-admin": "super-admin",
}

function viewFromPathname(pathname: string | null): ViewId {
  const normalized = pathname && pathname !== "/" ? pathname.replace(/\/$/, "") : "/"
  return routeViews[normalized] ?? "agent"
}

function extractGeneratedMedia(toolResults: any[]): AgentAttachment[] {
  return toolResults
    .filter((item) => ["generate_image", "generate_video"].includes(item?.toolName))
    .map((item) => item?.output?.media)
    .filter((media): media is AgentGeneratedMedia => Boolean(media?.url))
}

function chatEntriesFromAgentMessages(messages: any[]): ChatEntry[] {
  return messages.map((message) => {
    const content = message.content
    const text = typeof content === "string" ? content : content?.text ?? ""
    const generatedMedia = Array.isArray(content?.toolResults) ? extractGeneratedMedia(content.toolResults) : []
    const attachments = Array.isArray(content?.attachments) ? content.attachments : []
    return {
      role: message.role === "ASSISTANT" ? "assistant" : "user",
      content: text,
      media: [...attachments, ...generatedMedia],
    }
  })
}

function generatedConversationTitle(seed?: string) {
  const trimmed = seed?.trim()
  if (trimmed) return trimmed.slice(0, 42)
  return `Conversa ${new Date().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`
}

function createLocalAttachment(file: File): AgentAttachment {
  const mimeType = file.type || "application/octet-stream"
  return {
    localId: `${Date.now()}-${file.name}`,
    url: URL.createObjectURL(file),
    file,
    fileName: file.name,
    mimeType,
    size: file.size,
    status: "LOCAL",
  } as AgentAttachment & { size: number }
}

const initialPostForm = {
  title: "",
  caption: "",
  contentType: "IMAGE",
  scheduledAt: "",
  mediaUrls: [] as string[],
}

const initialBrandForm: BrandProfile = {
  brandName: "",
  niche: "",
  toneOfVoice: "",
  targetAudience: "",
  contentGuidelines: "",
}

const navItems: Array<{ id: ViewId; label: string; icon: LucideIcon }> = [
  { id: "agent", label: "Agente IA", icon: Bot },
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "posts", label: "Posts", icon: FileText },
  { id: "approvals", label: "Aprovacoes", icon: CheckCircle2 },
  { id: "integrations", label: "Integracoes", icon: Plug },
  { id: "settings", label: "Configuracoes", icon: Settings2 },
]

const statusTone: Record<string, string> = {
  DRAFT: "text-zinc-300 border-white/10 bg-white/[0.04]",
  PENDING_REVIEW: "text-orange-300 border-orange-400/20 bg-orange-400/10",
  APPROVED: "text-[#8A5FD0] border-[#8A5FD0]/30 bg-[#8A5FD0]/10",
  SCHEDULED: "text-[#E43E89] border-[#E43E89]/30 bg-[#E43E89]/10",
  QUEUED: "text-sky-300 border-sky-400/20 bg-sky-400/10",
  PUBLISHING: "text-cyan-300 border-cyan-400/20 bg-cyan-400/10",
  PUBLISHED: "text-emerald-300 border-emerald-400/20 bg-emerald-400/10",
  FAILED: "text-red-300 border-red-400/20 bg-red-400/10",
  CANCELLED: "text-zinc-400 border-white/10 bg-white/[0.04]",
  ARCHIVED: "text-zinc-500 border-white/10 bg-white/[0.03]",
}

const planMonthlyPostLimits: Record<string, number | null> = {
  STARTER: 30,
  PRO: 200,
  AGENCY: null,
}

function errorMessage(error: unknown) {
  if (typeof error === "object" && error && "response" in error) {
    const response = (error as { response?: { data?: { error?: { message?: string; details?: Record<string, unknown> } } } }).response
    const apiError = response?.data?.error
    const hint = typeof apiError?.details?.command === "string" ? ` Rode: ${apiError.details.command}` : ""
    return apiError?.message ? `${apiError.message}${hint}` : "A requisicao falhou."
  }
  if (error instanceof Error) return error.message
  return "A requisicao falhou."
}

function postMediaUrls(post?: Post, fallback: string[] = []) {
  const recordUrls = post?.mediaFiles?.map((media) => media.url).filter(Boolean) ?? []
  const explicitUrls = post?.mediaUrls ?? fallback
  return recordUrls.length > 0 ? recordUrls : explicitUrls
}

function normalizeSession(data: SessionPayload) {
  const user = data.user ?? (data.id && data.name && data.email ? { id: data.id, name: data.name, email: data.email } : null)
  return {
    user,
    organizations: data.organizations ?? [],
  }
}

function ViralyzerApp() {
  const router = useRouter()
  const pathname = usePathname()
  const view = useMemo(() => viewFromPathname(pathname), [pathname])
  const setView = (nextView: ViewId) => {
    router.push(viewRoutes[nextView])
  }
  const [mode, setMode] = useState<"login" | "register">("login")
  const [user, setUser] = useState<User | null>(null)
  const [organizations, setOrganizations] = useState<Organization[]>([])
  const [posts, setPosts] = useState<Post[]>([])
  const [accounts, setAccounts] = useState<InstagramAccount[]>([])
  const [agentConversations, setAgentConversations] = useState<AgentConversation[]>([])
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null)
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null)
  const [conversationTitle, setConversationTitle] = useState("")
  const [message, setMessage] = useState("")
  const [agentInputMode, setAgentInputMode] = useState<AgentInputMode>("text")
  const [agentAttachments, setAgentAttachments] = useState<AgentAttachment[]>([])
  const [chatLog, setChatLog] = useState<ChatEntry[]>([])
  const [agentProposals, setAgentProposals] = useState<AgentPostProposal[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [authForm, setAuthForm] = useState({
    name: "",
    email: "",
    password: "",
  })
  const [postForm, setPostForm] = useState(initialPostForm)
  const [brandForm, setBrandForm] = useState<BrandProfile>(initialBrandForm)
  const [llmIntegrations, setLlmIntegrations] = useState<SavedLlmIntegration[]>([])
  const [aiModelSettings, setAiModelSettings] = useState<AiModelSettings>({})
  const [selectedLlmIntegrationId, setSelectedLlmIntegrationId] = useState<string | null>(null)
  const [superAdminData, setSuperAdminData] = useState<SuperAdminData | null>(null)

  const { organizationId, workspaceId, instagramAccountId, setActiveContext } = useWorkspaceStore()

  const selectedOrganization = useMemo(
    () => organizations.find((organization) => organization.id === organizationId) ?? organizations[0],
    [organizationId, organizations],
  )

  const selectedWorkspace = useMemo(
    () => selectedOrganization?.workspaces.find((workspace) => workspace.id === workspaceId) ?? selectedOrganization?.workspaces[0],
    [selectedOrganization, workspaceId],
  )

  const selectedPost = useMemo(() => posts.find((post) => post.id === selectedPostId) ?? posts[0], [posts, selectedPostId])

  const selectedLlmIntegration = useMemo(
    () => llmIntegrations.find((integration) => integration.id === selectedLlmIntegrationId) ?? null,
    [llmIntegrations, selectedLlmIntegrationId],
  )

  const calendarEvents = useMemo(
    () =>
      posts
        .filter((post) => post.scheduledAt)
        .map((post) => ({
          id: post.id,
          title: post.title || post.caption?.slice(0, 38) || "Post sem titulo",
          date: post.scheduledAt!,
          backgroundColor: post.status === "PUBLISHED" ? "#10b981" : post.status === "FAILED" ? "#ef4444" : "#8A5FD0",
          borderColor: "transparent",
        })),
    [posts],
  )

  useEffect(() => {
    const token = restoreAccessToken()
    if (token) void loadSession()
  }, [])

  useEffect(() => {
    if (user && view === "super-admin") void loadSuperAdmin()
  }, [user, view])

  useEffect(() => {
    if (llmIntegrations.length === 0) {
      setSelectedLlmIntegrationId(null)
      return
    }
    if (!selectedLlmIntegrationId || !llmIntegrations.some((integration) => integration.id === selectedLlmIntegrationId && integration.supportsChat)) {
      setSelectedLlmIntegrationId(aiModelSettings.conversationModelIntegrationId ?? llmIntegrations.find((integration) => integration.supportsChat)?.id ?? null)
    }
  }, [llmIntegrations, selectedLlmIntegrationId, aiModelSettings.conversationModelIntegrationId])

  async function loadSession() {
    setLoading(true)
    setError(null)
    try {
      const response = await authApi.get("/auth/me")
      const session = normalizeSession(response.data.data)
      if (!session.user) throw new Error("Sessao autenticada sem usuario.")

      setUser(session.user)
      setOrganizations(session.organizations)

      const org = session.organizations[0]
      const workspace = org?.workspaces?.[0]
      if (org && workspace) {
        setActiveContext({
          organizationId: org.id,
          workspaceId: workspace.id,
          instagramAccountId: null,
        })
        await Promise.all([
          loadPosts(org.id, workspace.id),
          loadAccounts(workspace.id),
          loadLlmIntegrations(workspace.id),
          loadAiModelSettings(workspace.id),
          loadAgentConversations(workspace.id, true),
        ]).catch((caught) => {
          setError(errorMessage(caught))
        })
      }
    } catch (caught) {
      setAccessToken(null)
      setUser(null)
      setOrganizations([])
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function loadPosts(org = organizationId, workspace = workspaceId) {
    if (!org || !workspace) return
    const response = await coreApi.get("/api/v1/posts", {
      params: { organizationId: org, workspaceId: workspace, limit: 100 },
    })
    const nextPosts = response.data.data.items ?? response.data.data ?? []
    setPosts(nextPosts)
    setSelectedPostId((current) => current ?? nextPosts[0]?.id ?? null)
  }

  async function loadAccounts(workspace = workspaceId) {
    if (!workspace) return
    const response = await coreApi.get(`/api/v1/workspaces/${workspace}/instagram-accounts`)
    const nextAccounts = response.data.data.items ?? response.data.data ?? []
    setAccounts(nextAccounts)
    setActiveContext({ instagramAccountId: nextAccounts[0]?.id ?? null })
  }

  async function loadLlmIntegrations(workspace = workspaceId) {
    if (!workspace) return
    const response = await coreApi.get(`/api/v1/workspaces/${workspace}/llm-integrations`)
    const nextIntegrations = response.data.data ?? []
    setLlmIntegrations(
      nextIntegrations.map((integration: any) => ({
        id: integration.id,
        provider: String(integration.provider).toLowerCase() as LlmProvider,
        name: integration.name,
        model: integration.model,
        apiFormat: integration.apiFormat,
        baseUrl: integration.baseUrl ?? undefined,
        chatEndpoint: integration.chatEndpoint ?? undefined,
        imageEndpoint: integration.imageEndpoint ?? undefined,
        videoEndpoint: integration.videoEndpoint ?? undefined,
        apiKeyMasked: integration.apiKeyMasked,
        supportsChat: Boolean(integration.supportsChat),
        supportsToolCalling: Boolean(integration.supportsToolCalling),
        supportsStructuredOutput: Boolean(integration.supportsStructuredOutput),
        supportsVisionInput: Boolean(integration.supportsVisionInput),
        supportsImageGeneration: Boolean(integration.supportsImageGeneration),
        supportsImageEditing: Boolean(integration.supportsImageEditing),
        supportsVideoGeneration: Boolean(integration.supportsVideoGeneration),
        supportsAudioTranscription: Boolean(integration.supportsAudioTranscription),
        supportsEmbeddings: Boolean(integration.supportsEmbeddings),
        lastTestStatus: integration.lastTestStatus,
        lastTestError: integration.lastTestError,
      })),
    )
  }

  async function loadAiModelSettings(workspace = workspaceId) {
    if (!workspace) return
    const response = await coreApi.get(`/api/v1/workspaces/${workspace}/ai-model-settings`)
    const nextSettings = response.data.data ?? {}
    setAiModelSettings(nextSettings)
    if (nextSettings.conversationModelIntegrationId) {
      setSelectedLlmIntegrationId(nextSettings.conversationModelIntegrationId)
    }
  }

  async function loadSuperAdmin() {
    setLoading(true)
    setError(null)
    try {
      const response = await coreApi.get("/api/v1/super-admin/overview")
      setSuperAdminData(response.data.data)
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function loadAgentConversations(workspace = workspaceId, selectLatest = false) {
    if (!workspace) return
    const response = await agentApi.get("/conversations", { params: { workspaceId: workspace } })
    const nextConversations = response.data.data.items ?? response.data.data ?? []
    setAgentConversations(nextConversations)

    if (selectLatest) {
      const latestConversation = nextConversations[0]
      if (latestConversation?.id) {
        await openAgentConversation(latestConversation.id)
      } else {
        setActiveConversationId(null)
        setConversationTitle("")
        setChatLog([])
        setAgentProposals([])
      }
    }
  }

  async function openAgentConversation(conversationId: string) {
    const response = await agentApi.get(`/conversations/${conversationId}`)
    const conversation = response.data.data
    setActiveConversationId(conversation.id)
    setConversationTitle(conversation.title ?? "")
    setChatLog(chatEntriesFromAgentMessages(conversation.messages ?? []))
    setAgentProposals((conversation.proposals ?? []).filter((proposal: AgentPostProposal) => proposal.status === "PENDING"))
  }

  async function submitAuth() {
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      const endpoint = mode === "login" ? "/auth/login" : "/auth/register"
      const payload =
        mode === "login"
          ? { email: authForm.email, password: authForm.password }
          : { name: authForm.name, email: authForm.email, password: authForm.password }
      const response = await authApi.post(endpoint, payload)
      setAccessToken(response.data.data.accessToken)
      const authenticatedUser = response.data.data.user
      if (authenticatedUser) setUser(authenticatedUser)
      await loadSession()
      setNotice("Sessao iniciada.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function savePost() {
    if (!organizationId || !workspaceId) {
      setError("Entre em uma organizacao antes de criar posts.")
      return
    }
    if (!instagramAccountId) {
      setError("Crie ou conecte uma conta Instagram antes de salvar posts.")
      return
    }

    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      const payload = {
        organizationId,
        workspaceId,
        instagramAccountId,
        title: postForm.title || null,
        caption: postForm.caption,
        contentType: postForm.contentType,
        mediaUrls: postForm.mediaUrls,
        scheduledAt: postForm.scheduledAt ? new Date(postForm.scheduledAt).toISOString() : null,
      }

      if (selectedPostId) {
        await coreApi.patch(`/api/v1/posts/${selectedPostId}`, payload)
      } else {
        const response = await coreApi.post("/api/v1/posts", payload)
        setSelectedPostId(response.data.data.id)
      }
      await loadPosts()
      setNotice("Post salvo.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function approvePost() {
    if (!selectedPost) return
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      await coreApi.post(`/api/v1/posts/${selectedPost.id}/approve`)
      await loadPosts()
      setNotice("Post aprovado.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function publishSelectedPost() {
    if (!selectedPost) return
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      await coreApi.post(`/api/v1/posts/${selectedPost.id}/publish-now`)
      await loadPosts()
      setNotice("Publicacao enfileirada.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function deleteSelectedPost() {
    if (!selectedPost) return
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      await coreApi.delete(`/api/v1/posts/${selectedPost.id}`)
      setSelectedPostId(null)
      setPostForm(initialPostForm)
      await loadPosts()
      setNotice("Post excluido.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function uploadDevMedia(file: File) {
    if (!organizationId || !workspaceId || !instagramAccountId) {
      setError("Selecione organizacao, workspace e conta antes do upload.")
      return
    }

    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      const uploadResponse = await mediaApi.post("/media/upload-url", {
        fileName: file.name,
        mimeType: file.type,
        orgId: organizationId,
        context: "post",
        contextId: selectedPostId ?? undefined,
        contentType: postForm.contentType,
      })

      const uploadData = uploadResponse.data.data
      const confirmation = await mediaApi.post("/media/confirm-upload", {
        key: uploadData.key,
        url: uploadData.publicUrl ?? uploadData.url,
        fileName: file.name,
        size: file.size,
        mimeType: file.type,
        orgId: organizationId,
        context: "post",
        contextId: selectedPostId ?? undefined,
        workspaceId,
        instagramAccountId,
        contentType: postForm.contentType,
      })

      const url = confirmation.data.data.url
      setPostForm((current) => ({ ...current, mediaUrls: [...current.mediaUrls, url] }))
      setNotice("Midia registrada.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function uploadAgentAttachment(file: File, conversationId: string) {
    if (!organizationId || !workspaceId) throw new Error("Contexto do workspace nao carregado.")
    const uploadResponse = await mediaApi.post("/media/upload-url", {
      fileName: file.name,
      mimeType: file.type,
      orgId: organizationId,
      context: "reference",
      contextId: conversationId,
      workspaceId,
      instagramAccountId: instagramAccountId ?? undefined,
    })

    const uploadData = uploadResponse.data.data
    if (uploadData.mode === "presigned") {
      await fetch(uploadData.url, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      })
    }

    const confirmation = await mediaApi.post("/media/confirm-upload", {
      key: uploadData.key,
      url: uploadData.publicUrl ?? uploadData.url,
      fileName: file.name,
      size: file.size,
      mimeType: file.type,
      orgId: organizationId,
      context: "reference",
      contextId: conversationId,
      workspaceId,
      instagramAccountId: instagramAccountId ?? undefined,
    })
    return confirmation.data.data as AgentAttachment
  }

  async function createAgentConversation() {
    if (!organizationId || !workspaceId || !user?.id) return
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      const response = await agentApi.post("/conversations", {
        organizationId,
        workspaceId,
        userId: user.id,
        title: generatedConversationTitle(conversationTitle),
      })
      setActiveConversationId(response.data.data.id)
      setConversationTitle(response.data.data.title ?? "")
      setChatLog([])
      setAgentProposals([])
      setAgentAttachments([])
      await loadAgentConversations(workspaceId)
      setNotice("Conversa criada.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function renameAgentConversation() {
    if (!activeConversationId) return
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      const response = await agentApi.patch(`/conversations/${activeConversationId}`, {
        title: generatedConversationTitle(conversationTitle),
      })
      setConversationTitle(response.data.data.title ?? conversationTitle)
      await loadAgentConversations(workspaceId ?? undefined)
      setNotice("Conversa atualizada.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function deleteAgentConversation() {
    if (!activeConversationId) return
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      await agentApi.delete(`/conversations/${activeConversationId}`)
      setActiveConversationId(null)
      setConversationTitle("")
      setChatLog([])
      setAgentProposals([])
      setAgentAttachments([])
      await loadAgentConversations(workspaceId ?? undefined, true)
      setNotice("Conversa excluida.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function approveAgentProposal(proposalId: string) {
    if (!activeConversationId) return
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      await agentApi.post(`/proposals/${proposalId}/approve`)
      await Promise.all([loadPosts(), openAgentConversation(activeConversationId), loadAgentConversations(workspaceId ?? undefined)])
      setNotice("Proposta enviada para Posts.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function rejectAgentProposal(proposalId: string) {
    if (!activeConversationId) return
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      await agentApi.post(`/proposals/${proposalId}/reject`)
      await openAgentConversation(activeConversationId)
      setNotice("Proposta rejeitada.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function saveBrandProfile() {
    if (!instagramAccountId) {
      setError("Crie ou selecione uma conta Instagram primeiro.")
      return
    }
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      await coreApi.put(`/api/v1/instagram-accounts/${instagramAccountId}/brand-profile`, brandForm)
      setNotice("Perfil de marca salvo.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function deleteBrandProfile() {
    if (!instagramAccountId) {
      setError("Crie ou selecione uma conta Instagram primeiro.")
      return
    }
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      await coreApi.delete(`/api/v1/instagram-accounts/${instagramAccountId}/brand-profile`)
      setBrandForm(initialBrandForm)
      setNotice("Perfil de marca excluido.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function createInstagramAccount(payload: { username: string; displayName: string; externalAccountId: string; accessTokenEncrypted: string }) {
    if (!workspaceId) {
      setError("Entre em um workspace antes de criar a conta.")
      return
    }
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      await coreApi.post(`/api/v1/workspaces/${workspaceId}/instagram-accounts`, {
        username: payload.username,
        displayName: payload.displayName,
        externalAccountId: payload.externalAccountId,
        accessTokenEncrypted: payload.accessTokenEncrypted,
      })
      await loadAccounts(workspaceId)
      setNotice("Conta criada.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function updateInstagramAccount(id: string, payload: { username?: string; displayName?: string }) {
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      await coreApi.patch(`/api/v1/instagram-accounts/${id}`, payload)
      await loadAccounts()
      setNotice("Conta Instagram atualizada.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function deleteInstagramAccount(id: string) {
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      await coreApi.delete(`/api/v1/instagram-accounts/${id}`)
      if (instagramAccountId === id) setActiveContext({ instagramAccountId: null })
      await loadAccounts()
      setNotice("Conta Instagram excluida.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function updateCurrentUser(payload: { name?: string; avatarUrl?: string; password?: string }) {
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      const response = await authApi.patch("/auth/me", payload)
      setUser(response.data.data)
      setNotice("Usuario atualizado.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function deleteCurrentUser() {
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      await authApi.delete("/auth/me")
      setAccessToken(null)
      setUser(null)
      setOrganizations([])
      setPosts([])
      setAccounts([])
      setLlmIntegrations([])
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function updateOrganizationName(name: string) {
    if (!organizationId) return
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      await coreApi.put(`/api/v1/organizations/${organizationId}`, { name })
      await loadSession()
      setNotice("Organizacao atualizada.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function deleteOrganization() {
    if (!organizationId) return
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      await coreApi.delete(`/api/v1/organizations/${organizationId}`)
      setAccessToken(null)
      setUser(null)
      setOrganizations([])
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function createWorkspace(name: string) {
    if (!organizationId) return
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      await coreApi.post(`/api/v1/organizations/${organizationId}/workspaces`, { name })
      await loadSession()
      setNotice("Workspace criado.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function updateWorkspaceName(name: string) {
    if (!workspaceId) return
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      await coreApi.patch(`/api/v1/workspaces/${workspaceId}`, { name })
      await loadSession()
      setNotice("Workspace atualizado.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function deleteWorkspace() {
    if (!workspaceId) return
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      await coreApi.delete(`/api/v1/workspaces/${workspaceId}`)
      await loadSession()
      setNotice("Workspace excluido.")
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  async function sendAgentMessage() {
    if (!organizationId || !workspaceId || !user?.id || (!message.trim() && agentAttachments.length === 0)) return
    const content = message.trim()
    const pendingAttachments = agentAttachments
    setMessage("")
    setAgentAttachments([])
    setChatLog((current) => [...current, { role: "user", content: content || (agentInputMode === "audio" ? "Audio enviado" : "Anexos enviados"), media: pendingAttachments }])
    setLoading(true)
    setError(null)

    try {
      const createdConversation =
        activeConversationId
          ? null
          : (await agentApi.post("/conversations", {
              organizationId,
              workspaceId,
              userId: user.id,
              title: generatedConversationTitle(conversationTitle || content),
            })).data.data
      const conversationId = activeConversationId ?? createdConversation.id
      if (!activeConversationId) {
        setActiveConversationId(conversationId)
        setConversationTitle(createdConversation?.title ?? "")
        await loadAgentConversations(workspaceId)
      }

      const uploadedAttachments = await Promise.all(
        pendingAttachments.map(async (attachment) => attachment.file ? uploadAgentAttachment(attachment.file, conversationId) : attachment),
      )

      const response = await agentApi.post(`/conversations/${conversationId}/messages`, {
        workspaceId,
        organizationId,
        userId: user?.id,
        message: content,
        inputMode: agentInputMode,
        attachments: uploadedAttachments.map((attachment) => ({
          id: attachment.id,
          url: attachment.url,
          thumbnailUrl: attachment.thumbnailUrl,
          mimeType: attachment.mimeType,
          fileName: attachment.fileName,
          size: attachment.size,
          status: attachment.status,
        })),
        llmIntegrationId: selectedLlmIntegration?.id ?? null,
      })
      const toolResults = response.data.data.toolResults ?? []
      const generatedMedia = extractGeneratedMedia(toolResults)
      setChatLog((current) => [
        ...current,
        { role: "assistant", content: response.data.data.content ?? response.data.data.reply ?? "", media: generatedMedia },
      ])
      await Promise.all([loadPosts(), loadAgentConversations(workspaceId), openAgentConversation(conversationId)])
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  function selectPost(post: Post) {
    setSelectedPostId(post.id)
    setPostForm({
      title: post.title ?? "",
      caption: post.caption ?? "",
      contentType: post.contentType,
      scheduledAt: post.scheduledAt ? post.scheduledAt.slice(0, 16) : "",
      mediaUrls: post.mediaUrls ?? [],
    })
    setView("posts")
  }

  function newPost() {
    setSelectedPostId(null)
    setPostForm(initialPostForm)
    setView("posts")
  }

  if (!user) {
    return (
      <AuthScreen
        mode={mode}
        setMode={setMode}
        authForm={authForm}
        setAuthForm={setAuthForm}
        loading={loading}
        error={error}
        onSubmit={submitAuth}
      />
    )
  }

  return (
    <main className="app-shell h-screen overflow-hidden text-white">
      <div className="flex h-full">
        <Sidebar
          user={user}
          organization={selectedOrganization}
          workspace={selectedWorkspace}
          postsCount={posts.length}
          view={view}
          onView={setView}
          onNewPost={newPost}
        />

        <section className="workspace-canvas relative flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_16%,rgba(138,95,208,0.14)_0%,rgba(228,62,137,0.06)_40%,transparent_68%)]" />
          <Header
            view={view}
            workspaceName={selectedWorkspace?.name ?? "Workspace"}
            postsCount={posts.length}
            loading={loading}
            onRefresh={() => view === "super-admin" ? loadSuperAdmin() : Promise.all([loadPosts(), loadAccounts(), loadLlmIntegrations(), loadAiModelSettings(), loadAgentConversations()])}
            onNewPost={newPost}
          />

          <div className="relative flex-1 overflow-hidden">
            <StatusToast error={error} notice={notice} />

            {view === "agent" && (
              <AgentHome
                message={message}
                setMessage={setMessage}
                inputMode={agentInputMode}
                setInputMode={setAgentInputMode}
                attachments={agentAttachments}
                setAttachments={setAgentAttachments}
                chatLog={chatLog}
                proposals={agentProposals}
                loading={loading}
                user={user}
                organization={selectedOrganization}
                workspace={selectedWorkspace}
                accounts={accounts}
                posts={posts}
                conversations={agentConversations}
                activeConversationId={activeConversationId}
                conversationTitle={conversationTitle}
                setConversationTitle={setConversationTitle}
                llmIntegrations={llmIntegrations}
                selectedLlmIntegrationId={selectedLlmIntegrationId}
                onSelectLlmIntegration={setSelectedLlmIntegrationId}
                onSelectConversation={openAgentConversation}
                onCreateConversation={createAgentConversation}
                onRenameConversation={renameAgentConversation}
                onDeleteConversation={deleteAgentConversation}
                onApproveProposal={approveAgentProposal}
                onRejectProposal={rejectAgentProposal}
                onSend={sendAgentMessage}
              />
            )}

            {view === "dashboard" && (
              <div className="page-content h-full">
                <Dashboard posts={posts} calendarEvents={calendarEvents} onSelectPost={selectPost} onView={setView} />
              </div>
            )}

            {view === "posts" && (
              <div className="page-content h-full">
                <PostsWorkspace
                posts={posts}
                selectedPost={selectedPost}
                postForm={postForm}
                setPostForm={setPostForm}
                loading={loading}
                onNewPost={newPost}
                onSelectPost={selectPost}
                onSave={savePost}
                onApprove={approvePost}
                onPublish={publishSelectedPost}
                onDelete={deleteSelectedPost}
                onUpload={uploadDevMedia}
                />
              </div>
            )}

            {view === "approvals" && (
              <div className="page-content h-full">
                <Approvals posts={posts} onSelectPost={selectPost} onApprove={approvePost} loading={loading} />
              </div>
            )}

            {view === "integrations" && (
              <div className="page-content h-full">
                <Integrations
                llmIntegrations={llmIntegrations}
                aiModelSettings={aiModelSettings}
                selectedLlmIntegrationId={selectedLlmIntegrationId}
                setSelectedLlmIntegrationId={setSelectedLlmIntegrationId}
                workspaceId={workspaceId}
                onCreateLlmIntegration={async (payload) => {
                  if (!workspaceId) {
                    setError("Workspace nao selecionado.")
                    return null
                  }
                  try {
                    setError(null)
                    setNotice(null)
                    const response = await coreApi.post(`/api/v1/workspaces/${workspaceId}/llm-integrations`, payload)
                    await loadLlmIntegrations(workspaceId)
                    await loadAiModelSettings(workspaceId)
                    setNotice("Modelo de IA cadastrado.")
                    return response.data.data
                  } catch (caught) {
                    setError(errorMessage(caught))
                    return null
                  }
                }}
                onUpdateLlmIntegration={async (id, payload) => {
                  try {
                    setError(null)
                    setNotice(null)
                    const response = await coreApi.patch(`/api/v1/llm-integrations/${id}`, payload)
                    await loadLlmIntegrations(workspaceId ?? undefined)
                    await loadAiModelSettings(workspaceId ?? undefined)
                    setNotice("Modelo de IA atualizado.")
                    return response.data.data
                  } catch (caught) {
                    setError(errorMessage(caught))
                    return null
                  }
                }}
                onDeleteLlmIntegration={async (id) => {
                  try {
                    setError(null)
                    setNotice(null)
                    await coreApi.delete(`/api/v1/llm-integrations/${id}`)
                    await loadLlmIntegrations(workspaceId ?? undefined)
                    await loadAiModelSettings(workspaceId ?? undefined)
                    setNotice("Modelo de IA removido.")
                  } catch (caught) {
                    setError(errorMessage(caught))
                  }
                }}
                onTestLlmIntegration={async (id) => {
                  try {
                    setError(null)
                    setNotice(null)
                    const response = await coreApi.post(`/api/v1/llm-integrations/${id}/test`)
                    await loadLlmIntegrations(workspaceId ?? undefined)
                    setNotice(response.data.data.results?.some((item: any) => item.status === "failed") ? "Teste concluido com avisos." : "Teste da integracao concluido.")
                  } catch (caught) {
                    setError(errorMessage(caught))
                  }
                }}
                onUpdateAiModelSettings={async (payload) => {
                  if (!workspaceId) return
                  try {
                    setError(null)
                    setNotice(null)
                    const response = await coreApi.patch(`/api/v1/workspaces/${workspaceId}/ai-model-settings`, payload)
                    setAiModelSettings(response.data.data)
                    setSelectedLlmIntegrationId(response.data.data.conversationModelIntegrationId ?? null)
                    setNotice("Configuracao de modelos atualizada.")
                  } catch (caught) {
                    setError(errorMessage(caught))
                  }
                }}
                />
              </div>
            )}

            {view === "settings" && (
              <div className="page-content h-full">
                <Settings
                user={user}
                organization={selectedOrganization}
                workspace={selectedWorkspace}
                accounts={accounts}
                activeAccountId={instagramAccountId}
                brandForm={brandForm}
                setBrandForm={setBrandForm}
                loading={loading}
                onUpdateUser={updateCurrentUser}
                onDeleteUser={deleteCurrentUser}
                onUpdateOrganization={updateOrganizationName}
                onDeleteOrganization={deleteOrganization}
                onCreateWorkspace={createWorkspace}
                onUpdateWorkspace={updateWorkspaceName}
                onDeleteWorkspace={deleteWorkspace}
                onCreateAccount={createInstagramAccount}
                onUpdateAccount={updateInstagramAccount}
                onDeleteAccount={deleteInstagramAccount}
                onSaveBrand={saveBrandProfile}
                onDeleteBrand={deleteBrandProfile}
                onSelectAccount={(id) => setActiveContext({ instagramAccountId: id })}
                />
              </div>
            )}

            {view === "super-admin" && (
              <div className="page-content h-full">
                <SuperAdminPanel data={superAdminData} loading={loading} onRefresh={loadSuperAdmin} />
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  )
}

export default ViralyzerApp

function AuthScreen({
  mode,
  setMode,
  authForm,
  setAuthForm,
  loading,
  error,
  onSubmit,
}: {
  mode: "login" | "register"
  setMode: (mode: "login" | "register") => void
  authForm: { name: string; email: string; password: string }
  setAuthForm: (form: { name: string; email: string; password: string }) => void
  loading: boolean
  error: string | null
  onSubmit: () => void
}) {
  return (
    <main className="app-shell flex min-h-screen items-center justify-center overflow-hidden px-4 text-white">
      <section className="surface-card relative w-full max-w-[440px] p-6 shadow-[0_30px_100px_rgba(0,0,0,0.45)]">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-[14px] bg-[linear-gradient(135deg,#8A5FD0,#E43E89,#F97316)] shadow-[0_18px_44px_rgba(138,95,208,0.28)]">
            <Sparkles size={20} />
          </div>
          <div>
            <p className="text-sm font-semibold">Viralyzer</p>
            <p className="text-xs text-zinc-500">AI Content Workspace</p>
          </div>
        </div>

        <div className="mb-5 grid grid-cols-2 gap-2 rounded-[14px] bg-white/[0.05] p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
          <button
            type="button"
            className={`rounded-[10px] px-4 py-2 text-sm ${mode === "login" ? "primary-gradient-button text-white" : "text-zinc-400 hover:bg-white/[0.05] hover:text-white"}`}
            onClick={() => setMode("login")}
          >
            Login
          </button>
          <button
            type="button"
            className={`rounded-[10px] px-4 py-2 text-sm ${mode === "register" ? "primary-gradient-button text-white" : "text-zinc-400 hover:bg-white/[0.05] hover:text-white"}`}
            onClick={() => setMode("register")}
          >
            Cadastro
          </button>
        </div>

        <div className="space-y-3">
          {mode === "register" && (
            <Field label="Nome">
              <input
                value={authForm.name}
                onChange={(event) => setAuthForm({ ...authForm, name: event.target.value })}
                className="field-input"
              />
            </Field>
          )}
          <Field label="Email">
            <input
              value={authForm.email}
              onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })}
              className="field-input"
            />
          </Field>
          <Field label="Senha">
            <input
              type="password"
              value={authForm.password}
              onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })}
              className="field-input"
            />
          </Field>
        </div>

        {error && <p className="mt-4 rounded-[10px] border border-red-400/20 bg-red-400/10 px-3 py-2 text-sm text-red-200">{error}</p>}

        <button
          type="button"
          onClick={onSubmit}
          disabled={loading}
          className="primary-gradient-button mt-5 flex w-full items-center justify-center gap-2 rounded-[14px] px-4 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />}
          Entrar no workspace
        </button>
      </section>
    </main>
  )
}

function Sidebar({
  user,
  organization,
  workspace,
  postsCount,
  view,
  onView,
  onNewPost,
}: {
  user: User
  organization?: Organization
  workspace?: Workspace
  postsCount: number
  view: ViewId
  onView: (view: ViewId) => void
  onNewPost: () => void
}) {
  const plan = organization?.plan ?? "STARTER"
  const monthlyLimit = planMonthlyPostLimits[plan] ?? null
  const usagePercent = monthlyLimit ? Math.min(Math.round((postsCount / monthlyLimit) * 100), 100) : null

  return (
    <aside className="modern-sidebar hidden h-full w-[232px] shrink-0 flex-col rounded-r-[22px] px-4 py-5 md:flex">
      <div className="workspace-switcher mb-7 rounded-[18px] p-4">
        <div className="flex items-center gap-2">
          <div className="size-9 rounded-[12px] bg-[linear-gradient(135deg,#8A5FD0,#E43E89,#F97316)] shadow-[0_12px_34px_rgba(138,95,208,0.35)]" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">{organization?.name ?? "Viralyzer"}</p>
            <p className="truncate text-[11px] text-zinc-500">{organization?.role ?? "Proprietario"}</p>
          </div>
        </div>
        <button
          type="button"
          className="mt-4 flex w-full items-center justify-between rounded-[12px] bg-black/10 px-2 py-2 text-left text-xs text-[#c9b6ff] hover:bg-white/[0.06]"
        >
          <span className="truncate">{workspace?.name ?? "Workspace"}</span>
          <Check size={14} />
        </button>
      </div>

      <button
        type="button"
        onClick={onNewPost}
        className="primary-gradient-button mb-6 flex w-full items-center justify-center gap-2 rounded-[14px] px-4 py-3 text-sm font-semibold text-white"
      >
        <Plus size={15} />
        Novo post
      </button>

      <nav className="space-y-1.5">
        {navItems.map((item) => {
          const Icon = item.icon
          const active = item.id === view
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onView(item.id)}
              className={`nav-button flex w-full items-center gap-2 rounded-[14px] px-3.5 py-3 text-sm ${
                active
                  ? "nav-button-active font-medium text-white"
                  : "text-zinc-500 hover:translate-x-0.5 hover:bg-white/[0.045] hover:text-zinc-200"
              }`}
            >
              <Icon size={16} />
              <span className="truncate">{item.label}</span>
              {active && <Check size={14} className="ml-auto" />}
            </button>
          )
        })}
      </nav>

      <div className="mt-auto space-y-3">
        <div className="flex items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-full bg-[#8A5FD0] text-sm font-semibold">
            {user.name.slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm text-white">{user.name}</p>
            <p className="text-[11px] text-zinc-500">{plan}</p>
          </div>
        </div>

        <div className="rounded-[16px] bg-white/[0.045] p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
          <div className="mb-2 flex items-center justify-between text-[11px] uppercase text-zinc-500">
            <span>Posts</span>
            <span>{monthlyLimit ? `${postsCount}/${monthlyLimit}` : `${postsCount}`}</span>
          </div>
          <div className="h-1 rounded-full bg-white/[0.08]">
            <div
              className="h-1 rounded-full bg-[linear-gradient(90deg,#8A5FD0,#E43E89)]"
              style={{ width: `${usagePercent ?? 100}%` }}
            />
          </div>
        </div>
      </div>
    </aside>
  )
}

function Header({
  view,
  workspaceName,
  postsCount,
  loading,
  onRefresh,
  onNewPost,
}: {
  view: ViewId
  workspaceName: string
  postsCount: number
  loading: boolean
  onRefresh: () => Promise<unknown>
  onNewPost: () => void
}) {
  const title = navItems.find((item) => item.id === view)?.label ?? "Viralyzer"

  return (
    <header className="modern-header relative z-10 flex h-[72px] items-center justify-between px-5 md:px-8">
      <div className="min-w-0">
        <p className="text-[11px] uppercase tracking-[0.08em] text-zinc-500">{workspaceName}</p>
        <h2 className="truncate text-sm font-semibold text-white md:text-base">{title}</h2>
      </div>

      <div className="flex items-center gap-2">
        <span className="hidden rounded-full bg-[#8A5FD0]/10 px-3 py-1 text-xs text-[#c9b6ff] shadow-[inset_0_0_0_1px_rgba(138,95,208,0.16)] md:inline-flex">
          {postsCount} posts
        </span>
        <button
          type="button"
          onClick={() => void onRefresh()}
          className="icon-button grid size-9 place-items-center rounded-full text-zinc-300 hover:text-white"
          aria-label="Atualizar"
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
        </button>
        <button
          type="button"
          onClick={onNewPost}
          className="primary-gradient-button grid size-9 place-items-center rounded-full text-white"
          aria-label="Novo post"
        >
          <Plus size={17} />
        </button>
      </div>
    </header>
  )
}

function StatusToast({ error, notice }: { error: string | null; notice: string | null }) {
  if (!error && !notice) return null
  return (
    <div className="toast-panel absolute right-4 top-4 z-20 max-w-sm rounded-[16px] border border-white/10 bg-[#1a1a1a]/95 px-4 py-3 text-sm shadow-[0_18px_50px_rgba(0,0,0,0.3)]">
      <p className={error ? "text-red-200" : "text-white"}>{error ?? notice}</p>
    </div>
  )
}

function formatMetric(value: unknown) {
  if (typeof value !== "number") return "0"
  return new Intl.NumberFormat("pt-BR").format(value)
}

function formatCurrencyUsd(value: unknown) {
  const amount = typeof value === "number" ? value : 0
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD" }).format(amount)
}

function formatBytes(value: unknown) {
  const bytes = typeof value === "number" ? value : 0
  if (bytes < 1024) return `${bytes} B`
  const units = ["KB", "MB", "GB", "TB"]
  let size = bytes / 1024
  let index = 0
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024
    index += 1
  }
  return `${size.toFixed(size >= 10 ? 1 : 2)} ${units[index]}`
}

function AgentHome({
  message,
  setMessage,
  inputMode,
  setInputMode,
  attachments,
  setAttachments,
  chatLog,
  proposals,
  loading,
  user,
  organization,
  workspace,
  accounts,
  posts,
  conversations,
  activeConversationId,
  conversationTitle,
  setConversationTitle,
  llmIntegrations,
  selectedLlmIntegrationId,
  onSelectLlmIntegration,
  onSelectConversation,
  onCreateConversation,
  onRenameConversation,
  onDeleteConversation,
  onApproveProposal,
  onRejectProposal,
  onSend,
}: {
  message: string
  setMessage: (message: string) => void
  inputMode: AgentInputMode
  setInputMode: (mode: AgentInputMode) => void
  attachments: AgentAttachment[]
  setAttachments: (attachments: AgentAttachment[] | ((attachments: AgentAttachment[]) => AgentAttachment[])) => void
  chatLog: ChatEntry[]
  proposals: AgentPostProposal[]
  loading: boolean
  user: User
  organization?: Organization
  workspace?: Workspace
  accounts: InstagramAccount[]
  posts: Post[]
  conversations: AgentConversation[]
  activeConversationId: string | null
  conversationTitle: string
  setConversationTitle: (title: string) => void
  llmIntegrations: SavedLlmIntegration[]
  selectedLlmIntegrationId: string | null
  onSelectLlmIntegration: (id: string | null) => void
  onSelectConversation: (id: string) => void
  onCreateConversation: () => void
  onRenameConversation: () => void
  onDeleteConversation: () => void
  onApproveProposal: (proposalId: string) => void
  onRejectProposal: (proposalId: string) => void
  onSend: () => void
}) {
  const imageInputRef = useRef<HTMLInputElement | null>(null)
  const videoInputRef = useRef<HTMLInputElement | null>(null)
  const audioInputRef = useRef<HTMLInputElement | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const [recording, setRecording] = useState(false)
  const selectedLlm = llmIntegrations.find((integration) => integration.id === selectedLlmIntegrationId)
  const chatLlmIntegrations = llmIntegrations.filter((integration) => integration.supportsChat)
  const activeAccount = accounts[0]
  const scheduledPosts = posts.filter((post) => post.status === "SCHEDULED").length
  const reviewPosts = posts.filter((post) => post.status === "PENDING_REVIEW").length
  const publishedPosts = posts.filter((post) => post.status === "PUBLISHED").length
  const agentStatus = selectedLlm
    ? `${selectedLlm.provider.toUpperCase()} · ${selectedLlm.model}`
    : `${llmIntegrations.length} modelos cadastrados`
  const actionItems: AgentAction[] = [
    {
      label: "Posts",
      detail: `${posts.length} no workspace`,
      icon: FileText,
      color: "#8A5FD0",
      prompt: `Analise os ${posts.length} posts do workspace ${workspace?.name ?? ""} e recomende proximas acoes.`,
    },
    {
      label: "Calendario",
      detail: `${scheduledPosts} agendados`,
      icon: CalendarDays,
      color: "#E43E89",
      prompt: `Revise o calendario editorial com ${scheduledPosts} posts agendados e aponte lacunas de publicacao.`,
    },
    {
      label: "Aprovacoes",
      detail: `${reviewPosts} em revisao`,
      icon: CheckCircle2,
      color: "#F97316",
      prompt: `Liste prioridades para aprovar os ${reviewPosts} posts em revisao.`,
    },
    {
      label: "Conta",
      detail: activeAccount ? `@${activeAccount.username}` : "Nenhuma conta",
      icon: UsersRound,
      color: "#8A5FD0",
      prompt: activeAccount
        ? `Use o contexto da conta @${activeAccount.username} para sugerir ideias de conteudo.`
        : "Oriente quais dados faltam para conectar uma conta Instagram ao workspace.",
    },
    {
      label: "Modelos",
      detail: `${llmIntegrations.length} cadastrados`,
      icon: BrainCircuit,
      color: "#E43E89",
      prompt: `Compare os ${llmIntegrations.length} modelos de IA cadastrados e recomende qual usar para criar posts.`,
    },
    {
      label: "Publicados",
      detail: `${publishedPosts} publicados`,
      icon: BarChart3,
      color: "#F97316",
      prompt: `Com base nos ${publishedPosts} posts publicados carregados no sistema, sugira proximos testes editoriais.`,
    },
  ]

  function addFiles(files: FileList | null) {
    if (!files?.length) return
    setAttachments((current) => [...current, ...Array.from(files).map(createLocalAttachment)])
  }

  function removeAttachment(localIdOrUrl: string) {
    setAttachments((current) => current.filter((attachment) => (attachment.localId ?? attachment.url) !== localIdOrUrl))
  }

  async function toggleRecording() {
    if (recording) {
      recorderRef.current?.stop()
      return
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const recorder = new MediaRecorder(stream)
    chunksRef.current = []
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunksRef.current.push(event.data)
    }
    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" })
      const file = new File([blob], `audio-${Date.now()}.webm`, { type: blob.type })
      setAttachments((current) => [...current, createLocalAttachment(file)])
      stream.getTracks().forEach((track) => track.stop())
      setRecording(false)
    }
    recorderRef.current = recorder
    recorder.start()
    setRecording(true)
  }

  return (
    <section className="agent-shell flex h-full flex-col items-center justify-center overflow-hidden px-4 py-7">
      <div className="flex w-full max-w-[820px] flex-1 flex-col items-center justify-center gap-5">
        <div className="agent-blob-wrap">
          <div className="agent-blob" />
        </div>
        <span className="rounded-full bg-[#8A5FD0]/10 px-3.5 py-1.5 text-[11px] uppercase tracking-[0.1em] text-[#c9b6ff] shadow-[inset_0_0_0_1px_rgba(138,95,208,0.22)]">
          {agentStatus}
        </span>
        <div className="text-center">
          <h1 className="text-[36px] font-semibold leading-tight text-white">Ola, {user.name.split(" ")[0]}</h1>
          <p className="mx-auto mt-3 max-w-[500px] text-sm leading-6 text-zinc-400">
            {workspace?.name ? `${workspace.name} · ${organization?.name ?? "organizacao"} · ${posts.length} posts carregados` : "Nenhum workspace carregado."}
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-2">
          {actionItems.map((action) => {
            const Icon = action.icon
            return (
              <button
                key={action.label}
                type="button"
                onClick={() => setMessage(action.prompt)}
                className="flex items-center gap-2 rounded-full bg-white/[0.06] px-3.5 py-2 text-[13px] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:-translate-y-0.5 hover:bg-[#8A5FD0]/15"
                title={action.detail}
              >
                <Icon size={15} style={{ color: action.color }} />
                <span>{action.label}</span>
                <span className="max-w-[120px] truncate text-[11px] text-zinc-500">{action.detail}</span>
              </button>
            )
          })}
        </div>

        {chatLog.length > 0 && (
          <div className="w-full max-w-[720px] space-y-2 overflow-y-auto rounded-[20px] bg-black/20 p-4 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.05)]">
            {chatLog.slice(-4).map((entry, index) => (
              <div
                key={`${entry.role}-${index}`}
                className={`rounded-[14px] px-3 py-2 text-sm ${entry.role === "user" ? "ml-auto max-w-[85%] bg-[#8A5FD0] text-white" : "mr-auto max-w-[92%] bg-white/[0.06] text-zinc-200"}`}
              >
                <div>{entry.content}</div>
                {entry.media && entry.media.length > 0 && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {entry.media.map((media) => {
                      const isImage = media.mimeType?.startsWith("image/") || media.url.startsWith("data:image")
                      const isVideo = media.mimeType?.startsWith("video/")
                      const isAudio = media.mimeType?.startsWith("audio/")
                      return (
                        <a
                          key={media.id ?? media.url}
                          href={media.url}
                          target="_blank"
                          rel="noreferrer"
                          className="group/media overflow-hidden rounded-[14px] bg-black/30 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]"
                        >
                          {isImage ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={media.url} alt={media.fileName ?? "Midia gerada"} className="aspect-square w-full object-cover" />
                          ) : isVideo && !media.url.includes("api.openai.com") ? (
                            <video src={media.url} controls className="aspect-video w-full bg-black object-cover" />
                          ) : isAudio ? (
                            <div className="flex min-h-24 items-center justify-center bg-white/[0.04] px-3">
                              <audio src={media.url} controls className="w-full" />
                            </div>
                          ) : (
                            <div className="flex min-h-28 items-center justify-center bg-white/[0.04]">
                              {isVideo ? <Video size={24} className="text-[#E43E89]" /> : <ImageIcon size={24} className="text-[#8A5FD0]" />}
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-2 px-3 py-2 text-[11px] text-zinc-400">
                            <span className="truncate">{media.fileName ?? (isVideo ? "Video gerado" : "Imagem gerada")}</span>
                            <span className="shrink-0 text-[#c9b6ff]">{media.status ?? "READY"}</span>
                          </div>
                        </a>
                      )
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {proposals.length > 0 && (
          <div className="w-full max-w-[720px] space-y-3 rounded-[20px] bg-[#151515]/90 p-4 shadow-[inset_0_0_0_1px_rgba(138,95,208,0.18),0_18px_60px_rgba(0,0,0,0.22)]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.08em] text-[#c9b6ff]">Proposta pendente</p>
                <p className="mt-1 text-sm text-zinc-400">Aprove para enviar para Posts como PENDING_REVIEW.</p>
              </div>
              <span className="rounded-full bg-[#8A5FD0]/15 px-3 py-1 text-xs text-[#c9b6ff]">{proposals.length}</span>
            </div>
            {proposals.map((proposal) => (
              <article key={proposal.id} className="rounded-[16px] bg-white/[0.045] p-4 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-white">{proposal.title || `${proposal.contentType} proposto`}</h3>
                    <p className="mt-1 text-xs text-zinc-500">{proposal.scheduledAt ? new Date(proposal.scheduledAt).toLocaleString("pt-BR") : "Sem agendamento"}</p>
                  </div>
                  <span className="rounded-full bg-orange-400/10 px-2.5 py-1 text-[11px] font-medium text-orange-200">{proposal.status}</span>
                </div>
                <p className="line-clamp-4 text-sm leading-6 text-zinc-300">{proposal.caption || proposal.imagePrompt || proposal.videoPrompt || "Sem texto definido."}</p>
                {proposal.hashtags && proposal.hashtags.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {proposal.hashtags.slice(0, 8).map((tag) => (
                      <span key={tag} className="rounded-full bg-black/25 px-2 py-1 text-[11px] text-zinc-400">{tag.startsWith("#") ? tag : `#${tag}`}</span>
                    ))}
                  </div>
                )}
                {proposal.mediaUrls && proposal.mediaUrls.length > 0 && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {proposal.mediaUrls.slice(0, 2).map((url) => (
                      <a key={url} href={url} target="_blank" rel="noreferrer" className="truncate rounded-[12px] bg-black/30 px-3 py-2 text-xs text-zinc-400 hover:text-white">
                        {url}
                      </a>
                    ))}
                  </div>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onApproveProposal(proposal.id)}
                    disabled={loading}
                    className="btn-primary rounded-[10px] bg-[#8A5FD0] px-3 py-2 text-xs font-semibold text-white hover:bg-[#E43E89] disabled:opacity-50"
                  >
                    Aprovar proposta
                  </button>
                  <button
                    type="button"
                    onClick={() => setMessage(`Ajuste a proposta ${proposal.id}: `)}
                    disabled={loading}
                    className="rounded-[10px] border border-white/10 px-3 py-2 text-xs text-zinc-200 hover:bg-white/[0.06] disabled:opacity-50"
                  >
                    Ajustar
                  </button>
                  <button
                    type="button"
                    onClick={() => onRejectProposal(proposal.id)}
                    disabled={loading}
                    className="rounded-[10px] border border-red-400/20 px-3 py-2 text-xs text-red-200 hover:bg-red-400/10 disabled:opacity-50"
                  >
                    Rejeitar
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      <div className="composer-shell group w-full max-w-[720px] rounded-[22px] p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <MessageSquare size={14} className="shrink-0 text-[#8A5FD0]" />
            {conversations.length > 0 && (
              <select
                value={activeConversationId ?? ""}
                onChange={(event) => {
                  if (event.target.value) void onSelectConversation(event.target.value)
                }}
                className="max-w-[180px] rounded-full border-0 bg-white/[0.065] px-3 py-1.5 text-xs text-zinc-200 outline-none shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]"
                aria-label="Conversas"
              >
                {conversations.map((conversation) => (
                  <option key={conversation.id} value={conversation.id}>
                    {conversation.title || conversation.id}
                  </option>
                ))}
              </select>
            )}
            <input
              value={conversationTitle}
              onChange={(event) => setConversationTitle(event.target.value)}
              className="min-w-[160px] flex-1 border-0 bg-transparent px-0 py-1 text-xs font-medium text-zinc-200 outline-none placeholder:text-zinc-600"
              placeholder="Nome da conversa"
            />
          </div>
          <div className="relative flex items-center gap-1">
            <button
              type="button"
              onClick={onCreateConversation}
              disabled={loading}
              className="icon-button grid size-8 place-items-center rounded-full text-white disabled:opacity-50"
              aria-label="Nova conversa"
            >
              <Plus size={14} />
            </button>
            <div className="relative">
              <button
                type="button"
                disabled={!activeConversationId}
                className="icon-button grid size-8 place-items-center rounded-full text-zinc-400 hover:text-white disabled:opacity-40"
                aria-label="Acoes da conversa"
              >
                <MoreHorizontal size={15} />
              </button>
              <div className="pointer-events-none absolute right-0 top-9 z-10 w-36 translate-y-1 rounded-[14px] bg-[#191919] p-1 opacity-0 shadow-[0_18px_50px_rgba(0,0,0,0.38),0_0_0_1px_rgba(255,255,255,0.06)] group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100">
                <button
                  type="button"
                  onClick={onRenameConversation}
                  disabled={loading || !activeConversationId}
                  className="flex w-full items-center gap-2 rounded-[8px] px-2 py-2 text-left text-xs text-zinc-300 hover:bg-white/[0.06] hover:text-white disabled:opacity-40"
                >
                  <Pencil size={13} />
                  Renomear
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm("Excluir esta conversa?")) onDeleteConversation()
                  }}
                  disabled={loading || !activeConversationId}
                  className="flex w-full items-center gap-2 rounded-[8px] px-2 py-2 text-left text-xs text-red-200 hover:bg-red-400/10 disabled:opacity-40"
                >
                  <Trash2 size={13} />
                  Excluir
                </button>
              </div>
            </div>
          </div>
        </div>
        <textarea
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === "Enter") onSend()
          }}
          placeholder="Peça uma ideia, campanha ou post..."
          rows={2}
          className="max-h-28 min-h-12 w-full resize-none border-0 bg-transparent text-sm text-zinc-100 outline-none placeholder:text-zinc-600"
        />
        {attachments.length > 0 && (
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {attachments.map((attachment) => {
              const key = attachment.localId ?? attachment.url
              const isImage = attachment.mimeType?.startsWith("image/")
              const isVideo = attachment.mimeType?.startsWith("video/")
              const isAudio = attachment.mimeType?.startsWith("audio/")
              return (
                <div key={key} className="relative overflow-hidden rounded-[14px] bg-black/30 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]">
                  <button
                    type="button"
                    onClick={() => removeAttachment(key)}
                    className="absolute right-2 top-2 z-10 grid size-6 place-items-center rounded-full bg-black/70 text-white hover:bg-red-500"
                    aria-label="Remover anexo"
                  >
                    <Trash2 size={12} />
                  </button>
                  {isImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={attachment.url} alt={attachment.fileName ?? "Imagem anexada"} className="aspect-square w-full object-cover" />
                  ) : isVideo ? (
                    <video src={attachment.url} controls className="aspect-video w-full bg-black object-cover" />
                  ) : isAudio ? (
                    <div className="flex min-h-24 items-center justify-center px-3">
                      <audio src={attachment.url} controls className="w-full" />
                    </div>
                  ) : (
                    <div className="flex min-h-24 items-center justify-center text-xs text-zinc-500">{attachment.fileName}</div>
                  )}
                  <div className="truncate px-3 py-2 text-[11px] text-zinc-400">{attachment.fileName}</div>
                </div>
              )
            })}
          </div>
        )}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <BrainCircuit size={14} className="text-[#E43E89]" />
            <select
              value={selectedLlmIntegrationId ?? ""}
              onChange={(event) => onSelectLlmIntegration(event.target.value || null)}
              disabled={chatLlmIntegrations.length === 0}
              className="max-w-[220px] rounded-full border-0 bg-white/[0.065] px-3 py-1.5 text-xs text-zinc-200 outline-none shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)] focus:shadow-[0_0_0_3px_rgba(138,95,208,0.08),inset_0_0_0_1px_rgba(138,95,208,0.45)] disabled:text-zinc-600"
            >
              {chatLlmIntegrations.length === 0 ? (
                <option value="">Nenhum modelo de conversa</option>
              ) : (
                chatLlmIntegrations.map((integration) => (
                  <option key={integration.id} value={integration.id}>
                    {integration.name} · {integration.model}
                  </option>
                ))
              )}
            </select>
            {selectedLlm && <span className="hidden truncate text-[11px] text-zinc-600 sm:inline">{selectedLlm.provider}</span>}
          </div>
          <div className="flex items-center gap-2">
            <input ref={imageInputRef} type="file" accept="image/*" multiple hidden onChange={(event) => addFiles(event.target.files)} />
            <input ref={videoInputRef} type="file" accept="video/*" multiple hidden onChange={(event) => addFiles(event.target.files)} />
            <input ref={audioInputRef} type="file" accept="audio/*" hidden onChange={(event) => addFiles(event.target.files)} />
            <button
              type="button"
              onClick={() => setInputMode("text")}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${inputMode === "text" ? "bg-[#8A5FD0] text-white" : "bg-white/[0.06] text-zinc-400 hover:text-white"}`}
            >
              Texto
            </button>
            <button
              type="button"
              onClick={() => setInputMode("audio")}
              className={`icon-button grid size-8 place-items-center rounded-full ${inputMode === "audio" ? "bg-[#8A5FD0] text-white" : "text-zinc-400"}`}
              aria-label="Modo voz"
            >
              <Mic2 size={15} />
            </button>
            <button type="button" onClick={() => imageInputRef.current?.click()} className="icon-button grid size-8 place-items-center rounded-full text-zinc-400 hover:text-white" aria-label="Anexar imagem">
              <ImageIcon size={15} />
            </button>
            <button type="button" onClick={() => videoInputRef.current?.click()} className="icon-button grid size-8 place-items-center rounded-full text-zinc-400 hover:text-white" aria-label="Anexar video">
              <Video size={15} />
            </button>
            {inputMode === "audio" && (
              <>
                <button type="button" onClick={() => audioInputRef.current?.click()} className="icon-button grid size-8 place-items-center rounded-full text-zinc-400 hover:text-white" aria-label="Anexar audio">
                  <Upload size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => void toggleRecording().catch(() => window.alert("Nao foi possivel acessar o microfone."))}
                  className={`grid size-8 place-items-center rounded-full ${recording ? "bg-red-500 text-white" : "bg-white/[0.06] text-zinc-300 hover:text-white"}`}
                  aria-label={recording ? "Parar gravacao" : "Gravar audio"}
                >
                  {recording ? <Loader2 size={15} className="animate-spin" /> : <Mic2 size={15} />}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onSend}
              disabled={loading || (!message.trim() && attachments.length === 0)}
              className="primary-gradient-button grid size-9 place-items-center rounded-full text-white disabled:cursor-not-allowed disabled:opacity-50"
              aria-label="Enviar"
            >
              {loading ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}

function SuperAdminPanel({ data, loading, onRefresh }: { data: SuperAdminData | null; loading: boolean; onRefresh: () => Promise<void> }) {
  const [tab, setTab] = useState<"overview" | "customers" | "instagram" | "content" | "agent" | "system">("overview")
  const metrics = data?.metrics ?? {}
  const metricCards = [
    ["Usuarios", "totalUsers", UsersRound, "#8A5FD0"],
    ["Workspaces", "totalWorkspaces", LayoutDashboard, "#E43E89"],
    ["Instagram", "totalInstagramAccounts", Plug, "#F97316"],
    ["Posts", "totalPosts", FileText, "#8A5FD0"],
    ["Agendados", "scheduledPosts", CalendarDays, "#E43E89"],
    ["Publicados", "publishedPosts", CheckCircle2, "#10b981"],
    ["Falhas", "failedPosts", GaugeCircle, "#ef4444"],
    ["Conversas IA", "agentConversations", Bot, "#8A5FD0"],
    ["Tokens estimados", "estimatedTokens", BrainCircuit, "#E43E89"],
    ["Custo IA", "estimatedCostUsd", Sparkles, "#F97316"],
    ["Contas com problema", "accountsWithProblems", Webhook, "#ef4444"],
    ["Fila pendente", "pendingPublishQueue", RefreshCw, "#F97316"],
  ] as const

  async function updatePlan(organizationId: string, plan: string) {
    await coreApi.patch(`/api/v1/super-admin/organizations/${organizationId}/plan`, { plan })
    await onRefresh()
  }

  async function updateAccountStatus(accountId: string, status: string) {
    await coreApi.patch(`/api/v1/super-admin/instagram-accounts/${accountId}/status`, { status })
    await onRefresh()
  }

  async function updatePostStatus(postId: string, status: string) {
    await coreApi.patch(`/api/v1/super-admin/posts/${postId}/status`, { status })
    await onRefresh()
  }

  if (!data && loading) {
    return (
      <section className="grid h-full place-items-center">
        <Loader2 className="animate-spin text-[#8A5FD0]" />
      </section>
    )
  }

  if (!data) {
    return (
      <section className="h-full overflow-y-auto px-4 py-6 md:px-7">
        <div className="surface-card p-6">
          <p className="text-sm text-zinc-300">Dados SuperAdmin indisponiveis.</p>
          <button type="button" onClick={() => void onRefresh()} className="btn-primary mt-4 rounded-[10px] bg-[#8A5FD0] px-4 py-2 text-sm font-semibold text-white">
            Carregar painel
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="h-full overflow-y-auto px-4 py-6 md:px-7">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.08em] text-zinc-500">Operacao global</p>
          <h1 className="mt-1 text-xl font-semibold text-white">SuperAdmin</h1>
          <p className="mt-2 text-sm text-zinc-500">Atualizado em {new Date(data.generatedAt).toLocaleString("pt-BR")}</p>
        </div>
        <button type="button" onClick={() => void onRefresh()} className="primary-gradient-button flex items-center gap-2 rounded-[12px] px-4 py-2 text-sm font-semibold text-white">
          {loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
          Atualizar
        </button>
      </div>

      <div className="mb-6 flex flex-wrap gap-2">
        {[
          ["overview", "Dashboard"],
          ["customers", "Clientes"],
          ["instagram", "Instagram"],
          ["content", "Conteudos"],
          ["agent", "Agente IA"],
          ["system", "Sistema"],
        ].map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id as any)} className={`rounded-full px-4 py-2 text-sm ${tab === id ? "bg-[#8A5FD0] text-white" : "bg-white/[0.05] text-zinc-400 hover:text-white"}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="space-y-6">
          <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-4">
            {metricCards.map(([label, key, Icon, color]) => (
              <div key={key} className="surface-card p-4">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] uppercase tracking-[0.08em] text-zinc-500">{label}</p>
                  <Icon size={18} style={{ color }} />
                </div>
                <p className="mt-3 text-2xl font-semibold text-white">{key === "estimatedCostUsd" ? formatCurrencyUsd(metrics[key]) : formatMetric(metrics[key])}</p>
              </div>
            ))}
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <DistributionCard title="Posts por status" items={data.distributions.postsByStatus} />
            <DistributionCard title="Contas por status" items={data.distributions.accountsByStatus} />
            <DistributionCard title="Planos" items={data.distributions.plans} />
            <DistributionCard title="Tipos de conteudo" items={data.distributions.postsByType} />
          </div>
        </div>
      )}

      {tab === "customers" && (
        <div className="grid gap-4 xl:grid-cols-2">
          <AdminTable title="Usuarios" columns={["Nome", "Email", "Empresas", "Posts", "Conversas"]}>
            {data.users.map((user) => (
              <tr key={user.id} className="border-t border-white/[0.06]">
                <td className="px-3 py-3 text-white">{user.name}</td>
                <td className="px-3 py-3 text-zinc-400">{user.email}</td>
                <td className="px-3 py-3 text-zinc-400">{user.memberships?.map((item: any) => item.organization?.name).join(", ") || "-"}</td>
                <td className="px-3 py-3 text-zinc-400">{user._count?.createdPosts ?? 0}</td>
                <td className="px-3 py-3 text-zinc-400">{user._count?.conversations ?? 0}</td>
              </tr>
            ))}
          </AdminTable>
          <AdminTable title="Workspaces" columns={["Workspace", "Empresa", "Dono", "Plano", "Limites"]}>
            {data.workspaces.map((workspace) => (
              <tr key={workspace.id} className="border-t border-white/[0.06]">
                <td className="px-3 py-3 text-white">{workspace.name}</td>
                <td className="px-3 py-3 text-zinc-400">{workspace.organization?.name}</td>
                <td className="px-3 py-3 text-zinc-400">{workspace.organization?.owner?.email}</td>
                <td className="px-3 py-3">
                  <select value={workspace.organization?.plan} onChange={(event) => void updatePlan(workspace.organizationId, event.target.value)} className="rounded-full bg-white/[0.06] px-2 py-1 text-xs text-white">
                    <option value="STARTER">STARTER</option>
                    <option value="PRO">PRO</option>
                    <option value="AGENCY">AGENCY</option>
                  </select>
                </td>
                <td className="px-3 py-3 text-zinc-400">{workspace.organization?.members?.length ?? 0} membros</td>
              </tr>
            ))}
          </AdminTable>
        </div>
      )}

      {tab === "instagram" && (
        <AdminTable title="Contas Instagram" columns={["Conta", "Workspace", "Meta ID", "Status", "Token", "Falhas"]}>
          {data.instagramAccounts.map((account) => (
            <tr key={account.id} className="border-t border-white/[0.06]">
              <td className="px-3 py-3 text-white">@{account.username}</td>
              <td className="px-3 py-3 text-zinc-400">{account.workspace?.name}</td>
              <td className="px-3 py-3 text-zinc-500">{account.externalAccountId}</td>
              <td className="px-3 py-3">
                <select value={account.status} onChange={(event) => void updateAccountStatus(account.id, event.target.value)} className="rounded-full bg-white/[0.06] px-2 py-1 text-xs text-white">
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="TOKEN_EXPIRING_SOON">TOKEN_EXPIRING_SOON</option>
                  <option value="TOKEN_EXPIRED">TOKEN_EXPIRED</option>
                  <option value="DISCONNECTED">DISCONNECTED</option>
                </select>
              </td>
              <td className="px-3 py-3 text-zinc-400">{account.tokenExpiresAt ? new Date(account.tokenExpiresAt).toLocaleDateString("pt-BR") : "-"}</td>
              <td className="px-3 py-3 text-zinc-400">{account.publishLogs?.filter((log: any) => log.status === "FAILED").length ?? 0}</td>
            </tr>
          ))}
        </AdminTable>
      )}

      {tab === "content" && (
        <div className="grid gap-4">
          <AdminTable title="Posts" columns={["Post", "Empresa", "Conta", "Tipo", "Status", "Agendamento", "Acoes"]}>
            {data.posts.map((post) => (
              <tr key={post.id} className="border-t border-white/[0.06]">
                <td className="max-w-[260px] px-3 py-3 text-white"><span className="line-clamp-2">{post.title || post.caption || post.id}</span></td>
                <td className="px-3 py-3 text-zinc-400">{post.organization?.name}</td>
                <td className="px-3 py-3 text-zinc-400">@{post.instagramAccount?.username}</td>
                <td className="px-3 py-3 text-zinc-400">{post.contentType}</td>
                <td className="px-3 py-3 text-zinc-400">{post.status}</td>
                <td className="px-3 py-3 text-zinc-400">{post.scheduledAt ? new Date(post.scheduledAt).toLocaleString("pt-BR") : "-"}</td>
                <td className="px-3 py-3">
                  <div className="flex gap-2">
                    <button type="button" onClick={() => void updatePostStatus(post.id, "CANCELLED")} className="rounded-full bg-white/[0.06] px-2 py-1 text-xs text-zinc-300 hover:text-white">Cancelar</button>
                    <button type="button" onClick={() => void updatePostStatus(post.id, "SCHEDULED")} className="rounded-full bg-[#8A5FD0]/20 px-2 py-1 text-xs text-[#c9b6ff]">Retry</button>
                  </div>
                </td>
              </tr>
            ))}
          </AdminTable>
          <AdminTable title="Mídias e storage" columns={["Arquivo", "Workspace", "Tipo", "Tamanho", "Status"]}>
            {data.media.map((media) => (
              <tr key={media.id} className="border-t border-white/[0.06]">
                <td className="px-3 py-3 text-white">{media.fileName ?? media.key}</td>
                <td className="px-3 py-3 text-zinc-400">{media.workspace?.name ?? "-"}</td>
                <td className="px-3 py-3 text-zinc-400">{media.mimeType}</td>
                <td className="px-3 py-3 text-zinc-400">{formatBytes(media.size)}</td>
                <td className="px-3 py-3 text-zinc-400">{media.status}</td>
              </tr>
            ))}
          </AdminTable>
        </div>
      )}

      {tab === "agent" && (
        <AdminTable title="Conversas do agente" columns={["Titulo", "Usuario", "Workspace", "Mensagens recentes", "Atualizado"]}>
          {data.conversations.map((conversation) => (
            <tr key={conversation.id} className="border-t border-white/[0.06]">
              <td className="px-3 py-3 text-white">{conversation.title ?? conversation.id}</td>
              <td className="px-3 py-3 text-zinc-400">{conversation.user?.email}</td>
              <td className="px-3 py-3 text-zinc-400">{conversation.workspace?.name}</td>
              <td className="max-w-[360px] px-3 py-3 text-zinc-500">{conversation.messages?.map((msg: any) => (typeof msg.content === "string" ? msg.content : msg.content?.text)).filter(Boolean).join(" / ")}</td>
              <td className="px-3 py-3 text-zinc-400">{new Date(conversation.updatedAt).toLocaleString("pt-BR")}</td>
            </tr>
          ))}
        </AdminTable>
      )}

      {tab === "system" && (
        <div className="grid gap-4 xl:grid-cols-2">
          <DistributionCard title="Health técnico" items={Object.entries(data.health).map(([key, value]) => ({ key, value: String(value) }))} />
          <AdminTable title="Logs de publicação" columns={["Post", "Conta", "Status", "Erro", "Tentativa"]}>
            {data.publishLogs.map((log) => (
              <tr key={log.id} className="border-t border-white/[0.06]">
                <td className="px-3 py-3 text-white">{log.post?.title ?? log.postId}</td>
                <td className="px-3 py-3 text-zinc-400">@{log.instagramAccount?.username}</td>
                <td className="px-3 py-3 text-zinc-400">{log.status}</td>
                <td className="max-w-[360px] px-3 py-3 text-zinc-500">{log.errorMessage ?? "-"}</td>
                <td className="px-3 py-3 text-zinc-400">{log.attemptNumber}</td>
              </tr>
            ))}
          </AdminTable>
        </div>
      )}
    </section>
  )
}

function DistributionCard({ title, items }: { title: string; items: Array<{ key: string; value: number | string; limits?: Record<string, number | null> }> }) {
  return (
    <div className="surface-card p-5">
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      <div className="mt-4 space-y-3">
        {items.length === 0 && <p className="text-sm text-zinc-500">Sem dados.</p>}
        {items.map((item) => (
          <div key={item.key} className="flex items-center justify-between gap-3 rounded-[12px] bg-white/[0.035] px-3 py-2">
            <span className="text-sm text-zinc-300">{item.key}</span>
            <span className="text-sm font-semibold text-white">{typeof item.value === "number" ? formatMetric(item.value) : item.value}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function AdminTable({ title, columns, children }: { title: string; columns: string[]; children: any }) {
  return (
    <div className="surface-card overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
        <h3 className="text-sm font-semibold text-white">{title}</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="text-[11px] uppercase tracking-[0.08em] text-zinc-500">
            <tr>{columns.map((column) => <th key={column} className="px-3 py-3 font-medium">{column}</th>)}</tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </div>
  )
}

function Dashboard({
  posts,
  calendarEvents,
  onSelectPost,
  onView,
}: {
  posts: Post[]
  calendarEvents: Array<{ id: string; title: string; date: string; backgroundColor: string; borderColor: string }>
  onSelectPost: (post: Post) => void
  onView: (view: ViewId) => void
}) {
  const scheduled = posts.filter((post) => post.status === "SCHEDULED").length
  const approved = posts.filter((post) => post.status === "APPROVED").length
  const pending = posts.filter((post) => post.status === "PENDING_REVIEW").length

  return (
    <section className="h-full overflow-y-auto px-4 py-6 md:px-7">
      <div className="metrics-row">
        <Metric icon={CalendarDays} label="Agendados" value={scheduled} tone="#8A5FD0" variant="scheduled" />
        <Metric icon={CheckCircle2} label="Aprovados" value={approved} tone="#E43E89" variant="approved" />
        <Metric icon={GaugeCircle} label="Revisao" value={pending} tone="#F97316" variant="review" />
      </div>

      <div className={`mt-7 grid gap-6 ${posts.length > 0 ? "xl:grid-cols-[1fr_340px]" : ""}`}>
        <section className="calendar-container">
          <div className="calendar-header">
            <h3 className="calendar-title">Calendario editorial</h3>
            <button
              type="button"
              onClick={() => onView("posts")}
              title="Editar posts"
              className="btn-edit-icon"
              aria-label="Editar posts"
            >
              <Pencil size={14} />
            </button>
          </div>
          <FullCalendar
            plugins={[dayGridPlugin, interactionPlugin]}
            initialView="dayGridMonth"
            height="auto"
            events={calendarEvents}
            eventClick={(event) => {
              const post = posts.find((item) => item.id === event.event.id)
              if (post) onSelectPost(post)
            }}
          />
        </section>

        {posts.length > 0 && (
          <section className="surface-card p-5">
            <h3 className="mb-4 text-sm font-semibold text-white">Fila recente</h3>
            <div className="space-y-2">
              {posts.slice(0, 6).map((post) => (
                <PostRow key={post.id} post={post} onClick={() => onSelectPost(post)} />
              ))}
            </div>
          </section>
        )}
      </div>
    </section>
  )
}

function PostsWorkspace({
  posts,
  selectedPost,
  postForm,
  setPostForm,
  loading,
  onNewPost,
  onSelectPost,
  onSave,
  onApprove,
  onPublish,
  onDelete,
  onUpload,
}: {
  posts: Post[]
  selectedPost?: Post
  postForm: typeof initialPostForm
  setPostForm: (form: typeof initialPostForm | ((form: typeof initialPostForm) => typeof initialPostForm)) => void
  loading: boolean
  onNewPost: () => void
  onSelectPost: (post: Post) => void
  onSave: () => void
  onApprove: () => void
  onPublish: () => void
  onDelete: () => void
  onUpload: (file: File) => void
}) {
  return (
    <section className="grid h-full gap-7 overflow-hidden px-4 py-6 md:grid-cols-[300px_1fr] md:px-7">
      <aside className="surface-card min-h-0 overflow-y-auto p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Posts</h3>
          <button type="button" onClick={onNewPost} className="grid size-8 place-items-center rounded-full bg-[#8A5FD0] text-white" aria-label="Novo post">
            <Plus size={15} />
          </button>
        </div>
        <div className="space-y-2">
          {posts.map((post) => (
            <PostRow key={post.id} post={post} active={post.id === selectedPost?.id} onClick={() => onSelectPost(post)} />
          ))}
          {posts.length === 0 && <EmptyState text="Nenhum post criado." />}
        </div>
      </aside>

      <section className="surface-card min-h-0 overflow-y-auto p-5">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-[0.08em] text-zinc-500">Editor</p>
            <h3 className="text-base font-semibold text-white">{selectedPost ? "Editar post" : "Novo post"}</h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onApprove}
              disabled={loading || !selectedPost}
              className="rounded-[10px] border border-[#8A5FD0]/25 px-3 py-2 text-xs text-white hover:bg-[#8A5FD0]/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Aprovar
            </button>
            <button
              type="button"
              onClick={onPublish}
              disabled={loading || !selectedPost}
              className="rounded-[10px] border border-[#E43E89]/25 px-3 py-2 text-xs text-white hover:bg-[#E43E89]/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Publicar
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm("Excluir este post?")) onDelete()
              }}
              disabled={loading || !selectedPost}
              className="flex items-center gap-2 rounded-[10px] border border-red-400/20 bg-red-400/10 px-3 py-2 text-xs font-semibold text-red-200 hover:bg-red-400/20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 size={14} />
              Excluir
            </button>
            <button
              type="button"
              onClick={onSave}
              disabled={loading}
              className="btn-primary flex items-center gap-2 rounded-[10px] bg-[#8A5FD0] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E43E89] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              Salvar
            </button>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
          <div className="space-y-3">
            <Field label="Titulo">
              <input
                value={postForm.title}
                onChange={(event) => setPostForm((current) => ({ ...current, title: event.target.value }))}
                className="field-input"
                placeholder="Ex: 3 erros em marketing de conteudo"
              />
            </Field>
            <Field label="Legenda">
              <textarea
                value={postForm.caption}
                onChange={(event) => setPostForm((current) => ({ ...current, caption: event.target.value }))}
                className="field-input min-h-[220px] resize-none"
                placeholder="Escreva a legenda do post..."
              />
            </Field>
          </div>

          <div className="space-y-3">
            <Field label="Formato">
              <select
                value={postForm.contentType}
                onChange={(event) => setPostForm((current) => ({ ...current, contentType: event.target.value }))}
                className="field-input"
              >
                <option value="IMAGE">Imagem</option>
                <option value="CAROUSEL">Carrossel</option>
                <option value="REELS">Reels</option>
                <option value="STORY">Story</option>
              </select>
            </Field>
            <Field label="Agendamento">
              <input
                type="datetime-local"
                value={postForm.scheduledAt}
                onChange={(event) => setPostForm((current) => ({ ...current, scheduledAt: event.target.value }))}
                className="field-input"
              />
            </Field>
            <label className="flex min-h-[108px] cursor-pointer flex-col items-center justify-center rounded-[16px] border border-dashed border-[#8A5FD0]/30 bg-white/[0.03] px-4 py-5 text-center hover:-translate-y-0.5 hover:border-[#8A5FD0]/60 hover:bg-[#8A5FD0]/10">
              <Upload size={20} className="mb-2 text-[#E43E89]" />
              <span className="text-sm text-white">Adicionar midia</span>
              <span className="mt-1 text-xs text-zinc-500">{postForm.mediaUrls.length} arquivo(s)</span>
              <input
                type="file"
                className="hidden"
                accept="image/*,video/*"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) onUpload(file)
                  event.currentTarget.value = ""
                }}
              />
            </label>
            {postForm.mediaUrls.length > 0 && (
              <div className="rounded-[14px] border border-white/10 bg-black/10 p-3">
                <p className="mb-2 text-[11px] uppercase tracking-[0.08em] text-zinc-500">Midias anexadas</p>
                <div className="space-y-2">
                  {postForm.mediaUrls.map((url, index) => (
                    <div key={`${url}-${index}`} className="flex items-center gap-2 rounded-[8px] border border-white/10 bg-white/[0.03] px-2 py-2">
                      <span className="min-w-0 flex-1 truncate text-xs text-zinc-400">{url}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setPostForm((current) => ({
                            ...current,
                            mediaUrls: current.mediaUrls.filter((_, mediaIndex) => mediaIndex !== index),
                          }))
                        }
                        className="grid size-7 place-items-center rounded-full border border-red-400/20 text-red-200 transition hover:bg-red-400/10"
                        aria-label="Remover midia"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="rounded-[14px] border border-white/10 bg-black/10 p-3">
              <p className="mb-2 text-[11px] uppercase tracking-[0.08em] text-zinc-500">Status</p>
              {selectedPost ? <StatusPill status={selectedPost.status} /> : <StatusPill status="DRAFT" />}
            </div>
            <div className="rounded-[16px] bg-black/15 p-3 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]">
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-[11px] uppercase tracking-[0.08em] text-zinc-500">Preview</p>
                <span className="truncate text-xs text-zinc-500">
                  {selectedPost?.instagramAccount?.username ? `@${selectedPost.instagramAccount.username}` : "Conta nao selecionada"}
                </span>
              </div>
              {postMediaUrls(selectedPost, postForm.mediaUrls).length > 0 ? (
                <div className="space-y-2">
                  {postMediaUrls(selectedPost, postForm.mediaUrls).slice(0, 2).map((url) => {
                    const videoLike = selectedPost?.contentType === "REELS" || selectedPost?.contentType === "STORY" || /\.(mp4|mov|webm)(\?|$)/i.test(url)
                    return videoLike ? (
                      <video key={url} src={url} controls className="aspect-video w-full rounded-[12px] bg-black object-cover" />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={url} src={url} alt="Preview do post" className="aspect-square w-full rounded-[12px] bg-black object-cover" />
                    )
                  })}
                </div>
              ) : (
                <div className="flex min-h-[120px] items-center justify-center rounded-[12px] bg-white/[0.035] px-4 text-center text-xs text-zinc-500">
                  {selectedPost?.imagePrompt || selectedPost?.videoPrompt ? "Midia ainda nao gerada; prompt salvo no post." : "Sem midia anexada."}
                </div>
              )}
              <p className="mt-3 line-clamp-5 text-sm leading-6 text-zinc-300">{postForm.caption || selectedPost?.caption || "Sem legenda."}</p>
              {selectedPost?.hashtags && selectedPost.hashtags.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {selectedPost.hashtags.slice(0, 10).map((tag) => (
                    <span key={tag} className="rounded-full bg-white/[0.06] px-2 py-1 text-[11px] text-zinc-400">{tag.startsWith("#") ? tag : `#${tag}`}</span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </section>
  )
}

function Approvals({
  posts,
  onSelectPost,
  onApprove,
  loading,
}: {
  posts: Post[]
  onSelectPost: (post: Post) => void
  onApprove: () => void
  loading: boolean
}) {
  const pending = posts.filter((post) => post.status === "PENDING_REVIEW")

  return (
    <section className="h-full overflow-y-auto px-4 py-6 md:px-7">
      <div className="grid gap-3 xl:grid-cols-2">
        {pending.map((post) => (
          <article key={post.id} className="surface-card p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="truncate text-sm font-semibold text-white">{post.title || "Post sem titulo"}</h3>
              <StatusPill status={post.status} />
            </div>
            <p className="line-clamp-4 text-sm leading-6 text-zinc-400">{post.caption || "Sem legenda."}</p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => onSelectPost(post)}
                className="rounded-[10px] border border-white/10 px-3 py-2 text-xs text-white hover:bg-white/[0.06]"
              >
                Revisar
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectPost(post)
                  onApprove()
                }}
                disabled={loading}
                className="btn-primary rounded-[10px] bg-[#8A5FD0] px-3 py-2 text-xs font-semibold text-white hover:bg-[#E43E89] disabled:opacity-60"
              >
                Aprovar
              </button>
            </div>
          </article>
        ))}
        {pending.length === 0 && <EmptyState text="Nada aguardando aprovacao." />}
      </div>
    </section>
  )
}

type IntegrationTab = "llms" | "webhooks" | "apps" | "credentials"

const integrationTabs: Array<{ id: IntegrationTab; label: string; icon: LucideIcon }> = [
  { id: "llms", label: "LLMs", icon: BrainCircuit },
  { id: "webhooks", label: "Webhooks", icon: Webhook },
  { id: "apps", label: "Apps externos", icon: Plug },
  { id: "credentials", label: "Credenciais", icon: KeyRound },
]

const integrationConnectors = [
  {
    name: "Meta Instagram",
    description: "OAuth, contas profissionais e publicacao via Graph API.",
    icon: Megaphone,
    color: "#8A5FD0",
    action: "Conectar",
  },
  {
    name: "Cloudflare R2",
    description: "Storage S3-compativel para midias, thumbnails e assets.",
    icon: Upload,
    color: "#E43E89",
    action: "Conectar",
  },
  {
    name: "Resend",
    description: "Convites, alertas operacionais e emails transacionais.",
    icon: Send,
    color: "#F97316",
    action: "Conectar",
  },
  {
    name: "Stripe",
    description: "Planos, limites de uso e eventos de assinatura.",
    icon: Zap,
    color: "#8A5FD0",
    soon: true,
  },
]

type LlmProvider = "claude" | "anthropic" | "openai" | "openai_compatible" | "groq" | "custom"
type LlmApiFormat = "OPENAI_CHAT_COMPLETIONS" | "OPENAI_RESPONSES" | "OPENAI_IMAGES" | "OPENAI_VIDEOS" | "ANTHROPIC_MESSAGES" | "CUSTOM"

type LlmCapabilities = {
  supportsChat: boolean
  supportsToolCalling: boolean
  supportsStructuredOutput: boolean
  supportsVisionInput: boolean
  supportsImageGeneration: boolean
  supportsImageEditing: boolean
  supportsVideoGeneration: boolean
  supportsAudioTranscription: boolean
  supportsEmbeddings: boolean
}

type AiModelSettings = {
  conversationModelIntegrationId?: string | null
  referenceAnalysisModelIntegrationId?: string | null
  imageGenerationModelIntegrationId?: string | null
  videoGenerationModelIntegrationId?: string | null
  visionAnalysisModelIntegrationId?: string | null
  embeddingModelIntegrationId?: string | null
}

type LlmFormState = {
  provider: LlmProvider
  apiFormat: LlmApiFormat
  name: string
  apiKey: string
  model: string
  baseUrl: string
  chatEndpoint: string
  imageEndpoint: string
  videoEndpoint: string
  capabilities: LlmCapabilities
}

type SavedLlmIntegration = {
  id: string
  provider: LlmProvider
  apiFormat?: LlmApiFormat
  name: string
  model: string
  baseUrl?: string
  chatEndpoint?: string
  imageEndpoint?: string
  videoEndpoint?: string
  apiKeyMasked?: string
  lastTestStatus?: string | null
  lastTestError?: string | null
} & LlmCapabilities

const MAX_LLM_INTEGRATIONS = 5

const llmProviders: Array<{
  id: LlmProvider
  label: string
  description: string
  color: string
  models?: string[]
}> = [
  {
    id: "claude",
    label: "Claude",
    description: "Modelos Anthropic para criacao, revisao e planejamento.",
    color: "#8A5FD0",
    models: ["claude-sonnet-4.5", "claude-3.5-sonnet-latest", "claude-3.5-haiku-latest", "claude-opus-4.5"],
  },
  {
    id: "groq",
    label: "Groq",
    description: "OpenAI-compatible para conversa rapida e tool calling quando suportado.",
    color: "#F97316",
    models: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "openai/gpt-oss-120b"],
  },
  {
    id: "openai",
    label: "OpenAI",
    description: "Modelos OpenAI para conteudo, agentes e automacoes.",
    color: "#E43E89",
    models: ["gpt-4o", "gpt-4o-mini", "o1-preview"],
  },
  {
    id: "custom",
    label: "Custom",
    description: "Endpoint compativel com OpenAI chat/completions.",
    color: "#F97316",
  },
]

const capabilityOptions: Array<{ key: keyof LlmCapabilities; label: string }> = [
  { key: "supportsChat", label: "Conversacao" },
  { key: "supportsToolCalling", label: "Tool calling" },
  { key: "supportsStructuredOutput", label: "JSON estruturado" },
  { key: "supportsVisionInput", label: "Entrada de imagem/visao" },
  { key: "supportsImageGeneration", label: "Geracao de imagem" },
  { key: "supportsImageEditing", label: "Edicao de imagem" },
  { key: "supportsVideoGeneration", label: "Geracao de video" },
  { key: "supportsAudioTranscription", label: "Transcricao de audio" },
  { key: "supportsEmbeddings", label: "Embeddings" },
]

const defaultCapabilities: LlmCapabilities = {
  supportsChat: true,
  supportsToolCalling: true,
  supportsStructuredOutput: false,
  supportsVisionInput: false,
  supportsImageGeneration: false,
  supportsImageEditing: false,
  supportsVideoGeneration: false,
  supportsAudioTranscription: false,
  supportsEmbeddings: false,
}

const initialLlmForm: LlmFormState = {
  provider: "claude",
  apiFormat: "ANTHROPIC_MESSAGES",
  name: "",
  apiKey: "",
  model: "claude-sonnet-4.5",
  baseUrl: "",
  chatEndpoint: "",
  imageEndpoint: "",
  videoEndpoint: "",
  capabilities: defaultCapabilities,
}

function Integrations({
  llmIntegrations,
  aiModelSettings,
  selectedLlmIntegrationId,
  setSelectedLlmIntegrationId,
  workspaceId,
  onCreateLlmIntegration,
  onUpdateLlmIntegration,
  onDeleteLlmIntegration,
  onTestLlmIntegration,
  onUpdateAiModelSettings,
}: {
  llmIntegrations: SavedLlmIntegration[]
  aiModelSettings: AiModelSettings
  selectedLlmIntegrationId: string | null
  setSelectedLlmIntegrationId: (id: string | null) => void
  workspaceId: string | null
  onCreateLlmIntegration: (payload: {
    provider: "CLAUDE" | "ANTHROPIC" | "OPENAI" | "OPENAI_COMPATIBLE" | "GROQ" | "CUSTOM"
    apiFormat?: LlmApiFormat
    name: string
    apiKey: string
    baseUrl?: string
    model: string
    chatEndpoint?: string
    imageEndpoint?: string
    videoEndpoint?: string
  } & Partial<LlmCapabilities>) => Promise<any | null>
  onUpdateLlmIntegration: (id: string, payload: {
    provider?: "CLAUDE" | "ANTHROPIC" | "OPENAI" | "OPENAI_COMPATIBLE" | "GROQ" | "CUSTOM"
    apiFormat?: LlmApiFormat
    name?: string
    apiKey?: string
    baseUrl?: string
    model?: string
    chatEndpoint?: string
    imageEndpoint?: string
    videoEndpoint?: string
  } & Partial<LlmCapabilities>) => Promise<any | null>
  onDeleteLlmIntegration: (id: string) => Promise<void>
  onTestLlmIntegration: (id: string) => Promise<void>
  onUpdateAiModelSettings: (payload: AiModelSettings) => Promise<void>
}) {
  const [activeTab, setActiveTab] = useState<IntegrationTab>("llms")
  const [showLlmForm, setShowLlmForm] = useState(false)
  const [llmForm, setLlmForm] = useState<LlmFormState>(initialLlmForm)
  const [editingLlmId, setEditingLlmId] = useState<string | null>(null)
  const activeTabLabel = integrationTabs.find((tab) => tab.id === activeTab)?.label ?? "LLMs"
  const selectedProvider = llmProviders.find((provider) => provider.id === llmForm.provider) ?? llmProviders[0]
  const isCustomProvider = llmForm.provider === "custom"
  const isEditingLlm = Boolean(editingLlmId)
  const reachedLlmLimit = llmIntegrations.length >= MAX_LLM_INTEGRATIONS
  const canSaveLlm = Boolean(
    (!reachedLlmLimit || isEditingLlm) &&
      Boolean(workspaceId) &&
      llmForm.name.trim() &&
      (isEditingLlm || llmForm.apiKey.trim()) &&
      llmForm.model.trim() &&
      (!isCustomProvider || llmForm.baseUrl.trim()),
  )

  function selectLlmProvider(provider: LlmProvider) {
    const providerConfig = llmProviders.find((item) => item.id === provider)
    const isAnthropic = provider === "claude" || provider === "anthropic"
    const isGroq = provider === "groq"
    setLlmForm((current) => ({
      ...current,
      provider,
      apiFormat: isAnthropic ? "ANTHROPIC_MESSAGES" : "OPENAI_CHAT_COMPLETIONS",
      model: providerConfig?.models?.[0] ?? "",
      baseUrl: provider === "custom" ? current.baseUrl : provider === "groq" ? "https://api.groq.com/openai/v1" : "",
      capabilities: {
        ...current.capabilities,
        supportsChat: true,
        supportsToolCalling: !isGroq,
        supportsStructuredOutput: !isAnthropic,
        supportsImageGeneration: false,
        supportsVideoGeneration: false,
      },
    }))
  }

  function providerForApi(provider: LlmProvider) {
    if (provider === "claude") return "CLAUDE"
    return provider.toUpperCase() as "CLAUDE" | "ANTHROPIC" | "OPENAI" | "OPENAI_COMPATIBLE" | "GROQ" | "CUSTOM"
  }

  async function saveLlmIntegration() {
    if (!canSaveLlm) return
    const payload = {
      provider: providerForApi(llmForm.provider),
      apiFormat: llmForm.apiFormat,
      name: llmForm.name.trim(),
      model: llmForm.model.trim(),
      baseUrl: llmForm.baseUrl.trim() || undefined,
      chatEndpoint: llmForm.chatEndpoint.trim() || undefined,
      imageEndpoint: llmForm.imageEndpoint.trim() || undefined,
      videoEndpoint: llmForm.videoEndpoint.trim() || undefined,
      ...llmForm.capabilities,
      ...(llmForm.apiKey.trim() ? { apiKey: llmForm.apiKey.trim() } : {}),
    }
    const saved = editingLlmId
      ? await onUpdateLlmIntegration(editingLlmId, payload)
      : await onCreateLlmIntegration(payload as typeof payload & { apiKey: string })
    if (!saved) return
    setSelectedLlmIntegrationId(saved.id)
    setLlmForm(initialLlmForm)
    setEditingLlmId(null)
    setShowLlmForm(false)
  }

  function editLlmIntegration(integration: SavedLlmIntegration) {
    setEditingLlmId(integration.id)
    setLlmForm({
      provider: integration.provider,
      apiFormat: integration.apiFormat ?? "OPENAI_CHAT_COMPLETIONS",
      name: integration.name,
      apiKey: "",
      model: integration.model,
      baseUrl: integration.baseUrl ?? "",
      chatEndpoint: integration.chatEndpoint ?? "",
      imageEndpoint: integration.imageEndpoint ?? "",
      videoEndpoint: integration.videoEndpoint ?? "",
      capabilities: {
        supportsChat: integration.supportsChat,
        supportsToolCalling: integration.supportsToolCalling,
        supportsStructuredOutput: integration.supportsStructuredOutput,
        supportsVisionInput: integration.supportsVisionInput,
        supportsImageGeneration: integration.supportsImageGeneration,
        supportsImageEditing: integration.supportsImageEditing,
        supportsVideoGeneration: integration.supportsVideoGeneration,
        supportsAudioTranscription: integration.supportsAudioTranscription,
        supportsEmbeddings: integration.supportsEmbeddings,
      },
    })
    setShowLlmForm(true)
  }

  function closeLlmForm() {
    setShowLlmForm(false)
    setEditingLlmId(null)
    setLlmForm(initialLlmForm)
  }

  function modelsForCapability(capability: keyof LlmCapabilities) {
    return llmIntegrations.filter((integration) => integration[capability])
  }

  async function updateWorkspaceModelSetting(key: keyof AiModelSettings, value: string | null) {
    const nextSettings = { ...aiModelSettings, [key]: value || null }
    await onUpdateAiModelSettings(nextSettings)
  }

  return (
    <section className="h-full overflow-y-auto px-4 py-6 md:px-7">
      <div className="mb-7 flex items-start gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-[12px] bg-[#8A5FD0]/20 text-white">
          <Plug size={17} />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-white">Integracoes</h2>
          <p className="mt-0.5 text-xs text-zinc-500">LLMs · Webhooks · Apps externos</p>
        </div>
      </div>

      <div className="grid gap-7 lg:grid-cols-[190px_1fr]">
        <aside className="h-fit rounded-[16px] bg-[#1a1a1a] p-2">
          {integrationTabs.map((tab) => {
            const Icon = tab.icon
            const active = tab.id === activeTab
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex w-full items-center gap-2 rounded-[10px] px-3.5 py-3 text-sm ${
                  active ? "bg-[#8A5FD0] font-medium text-white" : "text-zinc-400 hover:translate-x-0.5 hover:bg-[#8A5FD0]/[0.08] hover:text-white"
                }`}
              >
                <Icon size={16} />
                <span className="truncate">{tab.label}</span>
              </button>
            )
          })}
        </aside>

        <div className="min-w-0 space-y-8">
          <IntegrationPanel className="flex items-center gap-4">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-[#8A5FD0]/15 text-[#8A5FD0]">
              <Bot size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[15px] font-semibold text-white">Viralyzer AI</h3>
                <IntegrationBadge variant="active" icon={CheckCircle2}>
                  Ativo por padrao
                </IntegrationBadge>
              </div>
              <p className="mt-1 truncate text-[13px] leading-5 text-zinc-500">
                Agente nativo para planejamento editorial, criacao de posts, calendario e operacoes do workspace.
              </p>
            </div>
          </IntegrationPanel>

          <section>
            <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-600">Conectores unicos</p>
            <div className="grid gap-3 xl:grid-cols-2">
              {integrationConnectors.map((connector) => {
                const Icon = connector.icon
                return (
                  <IntegrationPanel key={connector.name} className="group flex items-center justify-between gap-3" title={connector.description}>
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-white/[0.04]">
                        <Icon size={19} style={{ color: connector.color }} />
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-white">{connector.name}</h3>
                        <p className="mt-1 truncate text-[13px] leading-5 text-zinc-600 opacity-0 group-hover:opacity-100">{connector.description}</p>
                      </div>
                    </div>
                    {connector.soon ? (
                      <IntegrationBadge variant="soon">Em breve</IntegrationBadge>
                    ) : (
                      <button
                        type="button"
                        className="btn-primary flex shrink-0 items-center gap-1.5 rounded-[10px] border border-[#8A5FD0]/30 bg-[#8A5FD0]/15 px-3.5 py-2 text-[13px] font-medium text-[#8A5FD0] hover:bg-[#8A5FD0]/25"
                      >
                        <Link2 size={14} />
                        {connector.action}
                      </button>
                    )}
                  </IntegrationPanel>
                )
              })}
            </div>
          </section>

          <section>
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-600">Modelos de IA · {llmIntegrations.length}/{MAX_LLM_INTEGRATIONS}</p>
              <button
                type="button"
                onClick={() => (showLlmForm ? closeLlmForm() : setShowLlmForm(true))}
                disabled={reachedLlmLimit && !showLlmForm}
                className="btn-primary flex items-center gap-1.5 rounded-[10px] border border-[#8A5FD0]/30 bg-[#8A5FD0]/10 px-3.5 py-2 text-[13px] font-medium text-[#8A5FD0] hover:bg-[#8A5FD0]/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus size={14} />
                {showLlmForm ? "Fechar" : "Adicionar LLM"}
              </button>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-white/[0.06] bg-white/[0.025] px-4 py-2.5">
                <p className="text-xs text-zinc-500">Selecione o modelo ativo no chat do agente.</p>
                {selectedLlmIntegrationId && (
                  <p className="truncate text-xs text-zinc-600">
                    Em uso: {llmIntegrations.find((integration) => integration.id === selectedLlmIntegrationId)?.name ?? "modelo selecionado"}
                  </p>
                )}
              </div>

              <IntegrationPanel className="space-y-4">
                <div>
                  <h3 className="text-[15px] font-semibold text-white">Configuracao de modelos do workspace</h3>
                  <p className="mt-1 text-[13px] text-zinc-500">Defina qual integracao sera usada em cada papel operacional do agente.</p>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <Field label="Modelo principal do agente">
                    <select className="field-input" value={aiModelSettings.conversationModelIntegrationId ?? ""} onChange={(event) => void updateWorkspaceModelSetting("conversationModelIntegrationId", event.target.value || null)}>
                      <option value="">Nao configurado</option>
                      {modelsForCapability("supportsChat").map((integration) => <option key={integration.id} value={integration.id}>{integration.name} · {integration.model}</option>)}
                    </select>
                  </Field>
                  <Field label="Analise de referencias">
                    <select className="field-input" value={aiModelSettings.referenceAnalysisModelIntegrationId ?? ""} onChange={(event) => void updateWorkspaceModelSetting("referenceAnalysisModelIntegrationId", event.target.value || null)}>
                      <option value="">Usar modelo principal</option>
                      {modelsForCapability("supportsChat").map((integration) => <option key={integration.id} value={integration.id}>{integration.name} · {integration.model}</option>)}
                    </select>
                  </Field>
                  <Field label="Geracao de imagem">
                    <select className="field-input" value={aiModelSettings.imageGenerationModelIntegrationId ?? ""} onChange={(event) => void updateWorkspaceModelSetting("imageGenerationModelIntegrationId", event.target.value || null)}>
                      <option value="">Sem geracao de imagem</option>
                      {modelsForCapability("supportsImageGeneration").map((integration) => <option key={integration.id} value={integration.id}>{integration.name} · {integration.model}</option>)}
                    </select>
                  </Field>
                  <Field label="Geracao de video">
                    <select className="field-input" value={aiModelSettings.videoGenerationModelIntegrationId ?? ""} onChange={(event) => void updateWorkspaceModelSetting("videoGenerationModelIntegrationId", event.target.value || null)}>
                      <option value="">Sem geracao de video</option>
                      {modelsForCapability("supportsVideoGeneration").map((integration) => <option key={integration.id} value={integration.id}>{integration.name} · {integration.model}</option>)}
                    </select>
                  </Field>
                </div>
              </IntegrationPanel>

              {showLlmForm && (
                <IntegrationPanel className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-[15px] font-semibold text-white">{isEditingLlm ? "Editar LLM personalizada" : "Nova LLM personalizada"}</h3>
                      <p className="mt-1 text-[13px] text-zinc-500">
                        Configure Claude, OpenAI ou qualquer endpoint compativel com OpenAI chat/completions.
                      </p>
                    </div>
                    <IntegrationBadge variant="active" icon={KeyRound}>
                      Chave privada
                    </IntegrationBadge>
                  </div>

                  <div className="grid gap-2 md:grid-cols-3">
                    {llmProviders.map((provider) => {
                      const active = provider.id === llmForm.provider
                      return (
                        <button
                          key={provider.id}
                          type="button"
                          onClick={() => selectLlmProvider(provider.id)}
                          className={`rounded-[10px] border p-3 text-left transition ${
                            active
                              ? "border-[#8A5FD0]/45 bg-[#8A5FD0]/10"
                              : "border-white/10 bg-white/[0.03] hover:border-[#8A5FD0]/30 hover:bg-white/[0.05]"
                          }`}
                        >
                          <div className="mb-2 flex items-center gap-2">
                            <span className="grid size-7 place-items-center rounded-[8px] bg-white/[0.05]">
                              <BrainCircuit size={15} style={{ color: provider.color }} />
                            </span>
                            <span className="text-sm font-semibold text-white">{provider.label}</span>
                          </div>
                          <p className="text-xs leading-5 text-zinc-500">{provider.description}</p>
                        </button>
                      )
                    })}
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    <Field label="Nome da integracao">
                      <input
                        value={llmForm.name}
                        onChange={(event) => setLlmForm((current) => ({ ...current, name: event.target.value }))}
                        className="field-input"
                        placeholder={`Ex: ${selectedProvider.label} principal`}
                      />
                    </Field>
                    <Field label="API key">
                      <input
                        type="password"
                        value={llmForm.apiKey}
                        onChange={(event) => setLlmForm((current) => ({ ...current, apiKey: event.target.value }))}
                        className="field-input"
                        placeholder={isEditingLlm ? "Manter chave atual" : "sk-..."}
                      />
                    </Field>

                    {isCustomProvider && (
                      <Field label="Base URL">
                        <input
                          value={llmForm.baseUrl}
                          onChange={(event) => setLlmForm((current) => ({ ...current, baseUrl: event.target.value }))}
                          className="field-input"
                          placeholder="https://api.seu-provedor.com/v1"
                        />
                      </Field>
                    )}

                    <Field label="Modelo">
                      {selectedProvider.models ? (
                        <select
                          value={llmForm.model}
                          onChange={(event) => setLlmForm((current) => ({ ...current, model: event.target.value }))}
                          className="field-input"
                        >
                          {selectedProvider.models.map((model) => (
                            <option key={model} value={model}>
                              {model}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          value={llmForm.model}
                          onChange={(event) => setLlmForm((current) => ({ ...current, model: event.target.value }))}
                          className="field-input"
                          placeholder="nome-do-modelo"
                        />
                      )}
                    </Field>
                  </div>

                  <div className="grid gap-3 md:grid-cols-3">
                    <Field label="Formato da API">
                      <select
                        value={llmForm.apiFormat}
                        onChange={(event) => setLlmForm((current) => ({ ...current, apiFormat: event.target.value as LlmApiFormat }))}
                        className="field-input"
                      >
                        <option value="OPENAI_CHAT_COMPLETIONS">OpenAI chat/completions</option>
                        <option value="OPENAI_RESPONSES">OpenAI responses</option>
                        <option value="OPENAI_IMAGES">OpenAI images</option>
                        <option value="OPENAI_VIDEOS">OpenAI videos</option>
                        <option value="ANTHROPIC_MESSAGES">Anthropic messages</option>
                        <option value="CUSTOM">Custom</option>
                      </select>
                    </Field>
                    <Field label="Endpoint chat">
                      <input value={llmForm.chatEndpoint} onChange={(event) => setLlmForm((current) => ({ ...current, chatEndpoint: event.target.value }))} className="field-input" placeholder="Opcional" />
                    </Field>
                    <Field label="Endpoint imagem">
                      <input value={llmForm.imageEndpoint} onChange={(event) => setLlmForm((current) => ({ ...current, imageEndpoint: event.target.value }))} className="field-input" placeholder="Opcional" />
                    </Field>
                    <Field label="Endpoint video">
                      <input value={llmForm.videoEndpoint} onChange={(event) => setLlmForm((current) => ({ ...current, videoEndpoint: event.target.value }))} className="field-input" placeholder="Opcional" />
                    </Field>
                  </div>

                  <div className="rounded-[14px] border border-white/[0.06] bg-white/[0.025] p-4">
                    <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-600">Capacidades</p>
                    <div className="grid gap-2 md:grid-cols-3">
                      {capabilityOptions.map((capability) => (
                        <label key={capability.key} className="flex items-center gap-2 rounded-[10px] border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-zinc-300">
                          <input
                            type="checkbox"
                            checked={llmForm.capabilities[capability.key]}
                            onChange={(event) => setLlmForm((current) => ({
                              ...current,
                              capabilities: { ...current.capabilities, [capability.key]: event.target.checked },
                            }))}
                          />
                          {capability.label}
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
                    <p className="max-w-[520px] text-xs leading-5 text-zinc-500">
                      {reachedLlmLimit && !isEditingLlm
                        ? "Limite de modelos atingido para este workspace."
                        : "O provedor custom deve expor um endpoint compativel com a API OpenAI em chat/completions."}
                    </p>
                    <button
                      type="button"
                      onClick={saveLlmIntegration}
                      disabled={!canSaveLlm}
                      className="flex items-center gap-1.5 rounded-[8px] bg-[#8A5FD0] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#E43E89] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Save size={15} />
                      {isEditingLlm ? "Atualizar LLM" : "Salvar LLM"}
                    </button>
                  </div>
                </IntegrationPanel>
              )}

              {llmIntegrations.length > 0 ? (
                <div className="grid gap-3 xl:grid-cols-2">
                  {llmIntegrations.map((integration) => {
                    const provider = llmProviders.find((item) => item.id === integration.provider) ?? llmProviders[0]
                    const active = integration.id === selectedLlmIntegrationId
                    return (
                      <IntegrationPanel
                        key={integration.id}
                        className={`flex items-center justify-between gap-3 ${active ? "border-[#8A5FD0]/35 bg-[#8A5FD0]/10" : ""}`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-white/[0.04]">
                            <BrainCircuit size={19} style={{ color: provider.color }} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="truncate text-sm font-semibold text-white">{integration.name}</h3>
                              {active ? (
                                <IntegrationBadge variant="active" icon={CheckCircle2}>
                                  Em uso
                                </IntegrationBadge>
                              ) : (
                                <IntegrationBadge variant="active" icon={CheckCircle2}>
                                  Configurado
                                </IntegrationBadge>
                              )}
                            </div>
                            <p className="mt-1 truncate text-[13px] text-zinc-500">
                              {provider.label} · {integration.model}
                            </p>
                            <p className="mt-1 line-clamp-1 text-[11px] text-zinc-600">
                              {[
                                integration.supportsChat && "chat",
                                integration.supportsToolCalling && "tools",
                                integration.supportsImageGeneration && "imagem",
                                integration.supportsVideoGeneration && "video",
                                integration.supportsEmbeddings && "embeddings",
                              ].filter(Boolean).join(" · ") || "sem capacidades marcadas"}
                            </p>
                            {integration.lastTestStatus && (
                              <p className={`mt-1 text-[11px] ${integration.lastTestStatus === "success" ? "text-emerald-300" : "text-orange-300"}`}>
                                Teste: {integration.lastTestStatus}{integration.lastTestError ? ` · ${integration.lastTestError.slice(0, 80)}` : ""}
                              </p>
                            )}
                            {integration.baseUrl && <p className="mt-0.5 truncate text-xs text-zinc-600">{integration.baseUrl}</p>}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedLlmIntegrationId(integration.id)
                              if (integration.supportsChat) void updateWorkspaceModelSetting("conversationModelIntegrationId", integration.id)
                            }}
                            disabled={!integration.supportsChat}
                            className="rounded-[8px] border border-[#8A5FD0]/30 bg-[#8A5FD0]/10 px-3 py-2 text-xs font-medium text-[#8A5FD0] transition hover:bg-[#8A5FD0]/20 disabled:opacity-40"
                          >
                            Usar
                          </button>
                          <button
                            type="button"
                            onClick={() => void onTestLlmIntegration(integration.id)}
                            className="rounded-[8px] border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-zinc-300 transition hover:text-white"
                          >
                            Testar
                          </button>
                          <button
                            type="button"
                            onClick={() => editLlmIntegration(integration)}
                            className="rounded-[8px] border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-zinc-300 transition hover:text-white"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteLlmIntegration(integration.id)}
                            className="rounded-[8px] border border-red-400/20 bg-red-400/10 px-3 py-2 text-xs font-medium text-red-200 transition hover:bg-red-400/20"
                          >
                            Excluir
                          </button>
                        </div>
                      </IntegrationPanel>
                    )
                  })}
                </div>
              ) : (
                <IntegrationPanel className="flex flex-col items-center justify-center px-6 py-12 text-center">
                  <BrainCircuit size={34} className="mb-2 text-zinc-700" />
                  <h3 className="text-[15px] font-medium text-zinc-200">Nenhum modelo customizado</h3>
                  <p className="mt-1 max-w-[340px] text-[13px] leading-5 text-zinc-500">
                    {activeTabLabel} ainda esta usando somente a configuracao nativa do Viralyzer AI.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowLlmForm(true)}
                    disabled={reachedLlmLimit}
                    className="mt-4 flex items-center gap-1.5 rounded-[8px] bg-[#8A5FD0] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#E43E89] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ExternalLink size={15} />
                    Configurar primeiro modelo
                  </button>
                </IntegrationPanel>
              )}
            </div>
          </section>
        </div>
      </div>
    </section>
  )
}

function IntegrationPanel({ children, className = "", title }: { children: React.ReactNode; className?: string; title?: string }) {
  return (
    <div title={title} className={`surface-card p-5 ${className}`}>
      {children}
    </div>
  )
}

function IntegrationBadge({
  children,
  variant,
  icon: Icon,
}: {
  children: React.ReactNode
  variant: "active" | "soon"
  icon?: LucideIcon
}) {
  const classes =
    variant === "active"
      ? "border-[#8A5FD0]/30 bg-[#8A5FD0]/10 text-[#8A5FD0]"
      : "border-[#F97316]/30 bg-[#F97316]/10 text-[#F97316]"

  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] ${classes}`}>
      {Icon && <Icon size={12} />}
      {children}
    </span>
  )
}

function Settings({
  user,
  organization,
  workspace,
  accounts,
  activeAccountId,
  brandForm,
  setBrandForm,
  loading,
  onUpdateUser,
  onDeleteUser,
  onUpdateOrganization,
  onDeleteOrganization,
  onCreateWorkspace,
  onUpdateWorkspace,
  onDeleteWorkspace,
  onCreateAccount,
  onUpdateAccount,
  onDeleteAccount,
  onSaveBrand,
  onDeleteBrand,
  onSelectAccount,
}: {
  user: User
  organization?: Organization
  workspace?: Workspace
  accounts: InstagramAccount[]
  activeAccountId: string | null
  brandForm: BrandProfile
  setBrandForm: (form: BrandProfile | ((form: BrandProfile) => BrandProfile)) => void
  loading: boolean
  onUpdateUser: (payload: { name?: string; avatarUrl?: string; password?: string }) => void
  onDeleteUser: () => void
  onUpdateOrganization: (name: string) => void
  onDeleteOrganization: () => void
  onCreateWorkspace: (name: string) => void
  onUpdateWorkspace: (name: string) => void
  onDeleteWorkspace: () => void
  onCreateAccount: (payload: { username: string; displayName: string; externalAccountId: string; accessTokenEncrypted: string }) => void
  onUpdateAccount: (id: string, payload: { username?: string; displayName?: string }) => void
  onDeleteAccount: (id: string) => void
  onSaveBrand: () => void
  onDeleteBrand: () => void
  onSelectAccount: (id: string) => void
}) {
  const [userForm, setUserForm] = useState({ name: user.name, avatarUrl: user.avatarUrl ?? "", password: "" })
  const [organizationName, setOrganizationName] = useState(organization?.name ?? "")
  const [workspaceName, setWorkspaceName] = useState(workspace?.name ?? "")
  const [newWorkspaceName, setNewWorkspaceName] = useState("")
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null)
  const [settingsTab, setSettingsTab] = useState<"account" | "organization" | "workspace" | "instagram">("account")
  const [showGuidelines, setShowGuidelines] = useState(false)
  const [accountForm, setAccountForm] = useState({
    username: "",
    displayName: "",
    externalAccountId: "",
    accessTokenEncrypted: "",
  })

  useEffect(() => {
    setUserForm({ name: user.name, avatarUrl: user.avatarUrl ?? "", password: "" })
  }, [user])

  useEffect(() => {
    setOrganizationName(organization?.name ?? "")
  }, [organization?.name])

  useEffect(() => {
    setWorkspaceName(workspace?.name ?? "")
  }, [workspace?.name])

  function resetAccountForm() {
    setEditingAccountId(null)
    setAccountForm({
      username: "",
      displayName: "",
      externalAccountId: "",
      accessTokenEncrypted: "",
    })
  }

  function saveAccountForm() {
    const payload = {
      username: accountForm.username.trim(),
      displayName: accountForm.displayName.trim(),
      externalAccountId: accountForm.externalAccountId.trim(),
      accessTokenEncrypted: accountForm.accessTokenEncrypted.trim(),
    }
    if (!payload.username || !payload.displayName) return
    if (editingAccountId) {
      onUpdateAccount(editingAccountId, { username: payload.username, displayName: payload.displayName })
    } else {
      if (!payload.externalAccountId || !payload.accessTokenEncrypted) return
      onCreateAccount(payload)
    }
    resetAccountForm()
  }

  function saveActiveSettings() {
    if (settingsTab === "account") {
      onUpdateUser({
        name: userForm.name.trim(),
        avatarUrl: userForm.avatarUrl.trim() || undefined,
        password: userForm.password.trim() || undefined,
      })
      return
    }
    if (settingsTab === "organization") {
      onUpdateOrganization(organizationName.trim())
      return
    }
    if (settingsTab === "workspace") {
      onUpdateWorkspace(workspaceName.trim())
      return
    }
    saveAccountForm()
  }

  function deleteActiveSettings() {
    if (settingsTab === "account" && window.confirm("Excluir seu usuario e encerrar a sessao?")) onDeleteUser()
    if (settingsTab === "organization" && window.confirm("Excluir esta organizacao?")) onDeleteOrganization()
    if (settingsTab === "workspace" && window.confirm("Excluir este workspace?")) onDeleteWorkspace()
    if (settingsTab === "instagram" && editingAccountId && window.confirm("Excluir esta conta Instagram?")) onDeleteAccount(editingAccountId)
  }

  const canSaveSettings =
    settingsTab === "account"
      ? Boolean(userForm.name.trim())
      : settingsTab === "organization"
        ? Boolean(organizationName.trim() && organization)
        : settingsTab === "workspace"
          ? Boolean(workspaceName.trim() && workspace)
          : Boolean(accountForm.username.trim() && accountForm.displayName.trim())

  const canDeleteSettings =
    settingsTab === "account" ||
    (settingsTab === "organization" && Boolean(organization)) ||
    (settingsTab === "workspace" && Boolean(workspace)) ||
    (settingsTab === "instagram" && Boolean(editingAccountId))

  const settingsTabs = [
    { id: "account", label: "Conta" },
    { id: "organization", label: "Organizacao" },
    { id: "workspace", label: "Workspace" },
    { id: "instagram", label: "Instagram" },
  ] as const

  return (
    <section className="h-full overflow-y-auto px-4 py-6 md:px-7">
      <div className="grid gap-7 xl:grid-cols-[360px_1fr]">
      <aside className="surface-card flex min-h-[520px] flex-col p-5">
        <div className="mb-5 grid grid-cols-2 gap-2 rounded-[14px] border border-white/10 bg-white/[0.03] p-1">
          {settingsTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSettingsTab(tab.id)}
              className={`rounded-[10px] px-3 py-2 text-xs font-medium ${settingsTab === tab.id ? "bg-[#8A5FD0] text-white" : "text-zinc-500 hover:bg-white/[0.05] hover:text-white"}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
          {settingsTab === "account" && (
            <div className="space-y-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.08em] text-zinc-500">Conta</p>
                <h3 className="mt-1 text-sm font-semibold text-white">Usuario</h3>
              </div>
              <Field label="Nome">
                <input value={userForm.name} onChange={(event) => setUserForm((current) => ({ ...current, name: event.target.value }))} className="field-input" />
              </Field>
              <Field label="Avatar URL">
                <input value={userForm.avatarUrl} onChange={(event) => setUserForm((current) => ({ ...current, avatarUrl: event.target.value }))} className="field-input" placeholder="https://..." />
              </Field>
              <Field label="Nova senha">
                <input type="password" value={userForm.password} onChange={(event) => setUserForm((current) => ({ ...current, password: event.target.value }))} className="field-input" placeholder="Opcional" />
              </Field>
            </div>
          )}

          {settingsTab === "organization" && (
            <div className="space-y-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.08em] text-zinc-500">Organizacao</p>
                <h3 className="mt-1 text-sm font-semibold text-white">Dados da organizacao</h3>
              </div>
              <Field label="Nome da organizacao">
                <input value={organizationName} onChange={(event) => setOrganizationName(event.target.value)} className="field-input" />
              </Field>
              <p className="rounded-[14px] border border-white/10 bg-white/[0.03] px-3 py-3 text-xs leading-5 text-zinc-500">
                Alteracoes na organizacao afetam todos os workspaces vinculados ao usuario autenticado.
              </p>
            </div>
          )}

          {settingsTab === "workspace" && (
            <div className="space-y-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.08em] text-zinc-500">Workspace</p>
                <h3 className="mt-1 text-sm font-semibold text-white">Workspace atual</h3>
              </div>
              <Field label="Nome do workspace">
                <input value={workspaceName} onChange={(event) => setWorkspaceName(event.target.value)} className="field-input" />
              </Field>
              <div className="rounded-[14px] border border-white/10 bg-white/[0.03] p-3">
                <Field label="Novo workspace">
                  <input value={newWorkspaceName} onChange={(event) => setNewWorkspaceName(event.target.value)} className="field-input" placeholder="Nome do workspace" />
                </Field>
                <button
                  type="button"
                  onClick={() => {
                    onCreateWorkspace(newWorkspaceName.trim())
                    setNewWorkspaceName("")
                  }}
                  disabled={loading || !newWorkspaceName.trim() || !organization}
                  className="btn-primary mt-3 flex items-center gap-2 rounded-[10px] bg-[#8A5FD0] px-3 py-2 text-xs font-semibold text-white hover:bg-[#E43E89] disabled:opacity-60"
                >
                  <Plus size={14} />
                  Criar workspace
                </button>
              </div>
            </div>
          )}

          {settingsTab === "instagram" && (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.08em] text-zinc-500">Instagram</p>
                  <h3 className="mt-1 text-sm font-semibold text-white">{editingAccountId ? "Editar conta" : "Nova conta"}</h3>
                </div>
                <button type="button" onClick={resetAccountForm} disabled={loading} className="grid size-8 place-items-center rounded-full bg-[#8A5FD0] text-white disabled:opacity-60" aria-label="Nova conta">
                  <Plus size={15} />
                </button>
              </div>
              <Field label="Usuario">
                <input value={accountForm.username} onChange={(event) => setAccountForm((current) => ({ ...current, username: event.target.value }))} className="field-input" placeholder="usuario_da_conta" />
              </Field>
              <Field label="Nome de exibicao">
                <input value={accountForm.displayName} onChange={(event) => setAccountForm((current) => ({ ...current, displayName: event.target.value }))} className="field-input" placeholder="Nome exibido no Instagram" />
              </Field>
              {!editingAccountId && (
                <div className="grid gap-3">
                  <Field label="External account ID">
                    <input value={accountForm.externalAccountId} onChange={(event) => setAccountForm((current) => ({ ...current, externalAccountId: event.target.value }))} className="field-input" placeholder="ID retornado pela Meta" />
                  </Field>
                  <Field label="Access token">
                    <input value={accountForm.accessTokenEncrypted} onChange={(event) => setAccountForm((current) => ({ ...current, accessTokenEncrypted: event.target.value }))} className="field-input" />
                  </Field>
                </div>
              )}

              <div className="space-y-2 pt-1">
                {accounts.map((account) => (
                  <div
                    key={account.id}
                    className={`flex w-full items-center justify-between rounded-[14px] border px-3 py-2.5 text-left text-sm ${
                      account.id === activeAccountId
                        ? "border-[#8A5FD0]/40 bg-[#8A5FD0]/10 text-white"
                        : "border-white/10 bg-white/[0.03] text-zinc-400 hover:border-[#8A5FD0]/25 hover:text-white"
                    }`}
                  >
                    <button type="button" onClick={() => onSelectAccount(account.id)} className="min-w-0 flex-1 text-left">
                      <span className="block truncate">@{account.username}</span>
                      <span className="block truncate text-[11px] text-zinc-500">{account.displayName ?? "Sem nome"}</span>
                    </button>
                    <div className="flex items-center gap-1">
                      {account.id === activeAccountId && <Check size={15} className="text-[#8A5FD0]" />}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAccountId(account.id)
                          setAccountForm({
                            username: account.username,
                            displayName: account.displayName ?? account.username,
                            externalAccountId: account.externalAccountId ?? "",
                            accessTokenEncrypted: "",
                          })
                        }}
                        className="grid size-7 place-items-center rounded-full border border-white/10 text-zinc-300 hover:bg-white/[0.06] hover:text-white"
                        aria-label="Editar conta"
                      >
                        <Pencil size={13} />
                      </button>
                    </div>
                  </div>
                ))}
                {accounts.length === 0 && <EmptyState text="Nenhuma conta conectada." />}
              </div>
            </div>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-4">
          <button
            type="button"
            onClick={deleteActiveSettings}
            disabled={loading || !canDeleteSettings}
            className="flex items-center gap-2 rounded-[10px] border border-red-400/20 bg-red-400/10 px-3 py-2 text-xs font-semibold text-red-200 hover:bg-red-400/20 disabled:opacity-50"
          >
            <Trash2 size={14} />
            Excluir
          </button>
          <button
            type="button"
            onClick={saveActiveSettings}
            disabled={loading || !canSaveSettings}
            className="btn-primary flex items-center gap-2 rounded-[10px] bg-[#8A5FD0] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E43E89] disabled:opacity-60"
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Salvar alteracoes
          </button>
        </div>
      </aside>

      <section className="surface-card p-6">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-[0.08em] text-zinc-500">Marca</p>
            <h3 className="text-base font-semibold text-white">Brand profile</h3>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                if (window.confirm("Excluir o perfil de marca da conta ativa?")) onDeleteBrand()
              }}
              disabled={loading || !activeAccountId}
              className="flex items-center gap-2 rounded-[10px] border border-red-400/20 bg-red-400/10 px-3 py-2 text-xs font-semibold text-red-200 hover:bg-red-400/20 disabled:opacity-60"
            >
              <Trash2 size={14} />
              Excluir
            </button>
            <button
              type="button"
              onClick={onSaveBrand}
              disabled={loading || !activeAccountId}
              className="btn-primary flex items-center gap-2 rounded-[10px] bg-[#8A5FD0] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E43E89] disabled:opacity-60"
            >
              {loading ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              Salvar
            </button>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <Field label="Nome da marca">
            <input
              value={brandForm.brandName}
              onChange={(event) => setBrandForm((current) => ({ ...current, brandName: event.target.value }))}
              className="field-input"
            />
          </Field>
          <Field label="Nicho">
            <input
              value={brandForm.niche ?? ""}
              onChange={(event) => setBrandForm((current) => ({ ...current, niche: event.target.value }))}
              className="field-input"
            />
          </Field>
          <Field label="Tom de voz">
            <input
              value={brandForm.toneOfVoice ?? ""}
              onChange={(event) => setBrandForm((current) => ({ ...current, toneOfVoice: event.target.value }))}
              className="field-input"
            />
          </Field>
          <Field label="Publico alvo">
            <input
              value={brandForm.targetAudience ?? ""}
              onChange={(event) => setBrandForm((current) => ({ ...current, targetAudience: event.target.value }))}
              className="field-input"
            />
          </Field>
          <div className="md:col-span-2">
            <button
              type="button"
              onClick={() => setShowGuidelines((current) => !current)}
              className="mb-3 flex w-full items-center justify-between rounded-[14px] border border-white/10 bg-white/[0.03] px-4 py-3 text-left text-sm font-medium text-white hover:border-[#8A5FD0]/30"
            >
              Diretrizes
              <ChevronDown size={15} className={showGuidelines ? "rotate-180 text-[#8A5FD0]" : "text-zinc-500"} />
            </button>
            {showGuidelines && (
              <Field label="Diretrizes de conteudo">
                <textarea
                  value={brandForm.contentGuidelines ?? ""}
                  onChange={(event) => setBrandForm((current) => ({ ...current, contentGuidelines: event.target.value }))}
                  className="field-input min-h-36 resize-none"
                />
              </Field>
            )}
          </div>
        </div>
      </section>
      </div>
    </section>
  )
}

function Metric({
  icon: Icon,
  label,
  value,
  tone,
  variant,
}: {
  icon: LucideIcon
  label: string
  value: number
  tone: string
  variant: "scheduled" | "approved" | "review"
}) {
  return (
    <div className={`metric-card ${variant}`}>
      <div>
        <span className="metric-label">{label}</span>
        <p className="metric-value">{value}</p>
      </div>
      <div className="metric-icon">
        <Icon size={18} style={{ color: tone }} />
      </div>
    </div>
  )
}

function PostRow({ post, active, onClick }: { post: Post; active?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full rounded-[14px] border p-3 text-left ${
        active ? "border-[#8A5FD0]/45 bg-[#8A5FD0]/10" : "border-white/10 bg-white/[0.03] hover:border-[#8A5FD0]/30 hover:bg-[#8A5FD0]/10"
      }`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="truncate text-sm font-medium text-white">{post.title || "Post sem titulo"}</p>
        <StatusPill status={post.status} />
      </div>
      <p className="line-clamp-2 text-xs leading-5 text-zinc-500">{post.caption || "Sem legenda."}</p>
    </button>
  )
}

function StatusPill({ status }: { status: string }) {
  return (
    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-[0.06em] ${statusTone[status] ?? statusTone.DRAFT}`}>
      {status.replaceAll("_", " ")}
    </span>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] uppercase tracking-[0.08em] text-zinc-500">{label}</span>
      {children}
    </label>
  )
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-[16px] border border-dashed border-white/10 bg-white/[0.02] px-4 py-6 text-center text-sm text-zinc-500">
      {text}
    </div>
  )
}
