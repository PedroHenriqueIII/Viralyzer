export type Plan = "STARTER" | "PRO" | "AGENCY"
export type MemberRole = "OWNER" | "ADMIN" | "EDITOR" | "REVIEWER" | "CLIENT" | "VIEWER"
export type AccountStatus = "ACTIVE" | "TOKEN_EXPIRING_SOON" | "TOKEN_EXPIRED" | "DISCONNECTED"
export type ContentType = "IMAGE" | "CAROUSEL" | "REELS" | "STORY"
export type PostStatus = "DRAFT" | "PENDING_REVIEW" | "APPROVED" | "SCHEDULED" | "QUEUED" | "PUBLISHING" | "PUBLISHED" | "FAILED" | "CANCELLED" | "ARCHIVED"
export type AgentPostProposalStatus = "PENDING" | "APPROVED" | "REJECTED" | "SUPERSEDED"
export type ReferenceType = "TEXT" | "URL" | "IMAGE" | "VIDEO" | "BRIEFING" | "TREND" | "COMPETITOR"
export type MessageRole = "USER" | "ASSISTANT"
export type PublishStatus = "SUCCESS" | "FAILED" | "RETRYING"
export type MediaContext = "POST" | "REFERENCE" | "AVATAR"
export type MediaStatus = "PENDING" | "READY" | "PROCESSING" | "FAILED"

export interface Organization {
  id: string
  name: string
  slug: string
  ownerId: string
  plan: Plan
  stripeCustomerId?: string | null
  createdAt: Date
  updatedAt: Date
}

export interface User {
  id: string
  name: string
  email: string
  passwordHash?: string
  avatarUrl?: string | null
  createdAt: Date
  updatedAt: Date
}

export interface OrganizationMember {
  id: string
  organizationId: string
  userId: string
  role: MemberRole
  createdAt: Date
}

export interface Workspace {
  id: string
  organizationId: string
  name: string
  createdAt: Date
  updatedAt: Date
}

export interface InstagramAccount {
  id: string
  workspaceId: string
  organizationId: string
  username: string
  displayName: string
  profilePictureUrl?: string | null
  externalAccountId: string
  accessTokenEncrypted?: string
  tokenExpiresAt?: Date | null
  status: AccountStatus
  createdAt: Date
  updatedAt: Date
}

export interface BrandProfile {
  id: string
  instagramAccountId: string
  brandName: string
  niche?: string | null
  targetAudience?: string | null
  toneOfVoice?: string | null
  description?: string | null
  preferredCtas: string[]
  recurrentHashtags: string[]
  forbiddenTerms: string[]
  preferredWords: string[]
  contentGuidelines?: string | null
  timezone: string
  bestPostingTimes?: Record<string, string[]> | null
  createdAt: Date
  updatedAt: Date
}

export interface Post {
  id: string
  organizationId: string
  instagramAccountId: string
  title?: string | null
  contentType: ContentType
  caption?: string | null
  hashtags: string[]
  mentions: string[]
  location?: string | null
  mediaUrls: string[]
  status: PostStatus
  scheduledAt?: Date | null
  publishedAt?: Date | null
  externalPostId?: string | null
  publishPayloadJson?: unknown | null
  lastPublishJobId?: string | null
  queuedAt?: Date | null
  briefing?: string | null
  callToAction?: string | null
  objective?: string | null
  failureReason?: string | null
  createdById: string
  approvedById?: string | null
  approvedAt?: Date | null
  createdAt: Date
  updatedAt: Date
}

export interface PostVersion {
  id: string
  postId: string
  caption?: string | null
  hashtags: string[]
  mentions: string[]
  mediaUrls: string[]
  scheduledAt?: Date | null
  changedById: string
  changeReason?: string | null
  createdAt: Date
}

export interface AgentPostProposal {
  id: string
  organizationId: string
  workspaceId: string
  conversationId: string
  messageId?: string | null
  userId: string
  instagramAccountId?: string | null
  createdPostId?: string | null
  status: AgentPostProposalStatus
  title?: string | null
  contentType: ContentType
  caption?: string | null
  hashtags: string[]
  mentions: string[]
  mediaUrls: string[]
  imagePrompt?: string | null
  videoPrompt?: string | null
  referenceBrief?: unknown | null
  briefing?: string | null
  callToAction?: string | null
  objective?: string | null
  scheduledAt?: Date | null
  payload: unknown
  approvedAt?: Date | null
  rejectedAt?: Date | null
  createdAt: Date
  updatedAt: Date
}

export interface AuditLog {
  id: string
  organizationId?: string | null
  workspaceId?: string | null
  userId?: string | null
  event: string
  entityType: string
  entityId?: string | null
  status?: string | null
  metadata?: unknown | null
  createdAt: Date
}

export interface PostReference {
  id: string
  postId: string
  type: ReferenceType
  url?: string | null
  text?: string | null
  fileUrl?: string | null
  notes?: string | null
  createdAt: Date
}

export interface PostComment {
  id: string
  postId: string
  authorId: string
  content: string
  createdAt: Date
}

export interface AgentConversation {
  id: string
  organizationId: string
  workspaceId: string
  userId: string
  title?: string | null
  createdAt: Date
  updatedAt: Date
}

export interface AgentMessage {
  id: string
  conversationId: string
  role: MessageRole
  content: unknown
  createdAt: Date
}

export interface PublishLog {
  id: string
  postId: string
  instagramAccountId: string
  status: PublishStatus
  externalPostId?: string | null
  errorMessage?: string | null
  errorCode?: string | null
  requestPayload?: unknown
  responsePayload?: unknown
  attemptNumber: number
  attemptedAt: Date
}

export interface MediaFile {
  id: string
  organizationId: string
  workspaceId?: string | null
  instagramAccountId?: string | null
  postId?: string | null
  key: string
  url: string
  thumbnailUrl?: string | null
  fileName?: string | null
  mimeType: string
  size: number
  width?: number | null
  height?: number | null
  durationSeconds?: number | null
  context: MediaContext
  status: MediaStatus
  createdAt: Date
  updatedAt: Date
}

export interface Invitation {
  id: string
  organizationId: string
  email: string
  role: MemberRole
  token: string
  invitedById: string
  acceptedAt?: Date | null
  expiresAt: Date
  createdAt: Date
}

// ─── Extended input types ───

export interface CreatePostInput {
  organizationId: string
  instagramAccountId: string
  createdById: string
  title?: string | null
  contentType: ContentType
  caption?: string | null
  hashtags?: string[]
  mentions?: string[]
  location?: string | null
  mediaUrls?: string[]
  briefing?: string | null
  callToAction?: string | null
  objective?: string | null
  scheduledAt?: Date | null
}

export interface UpdatePostInput {
  caption?: string | null
  hashtags?: string[]
  mentions?: string[]
  location?: string | null
  mediaUrls?: string[]
  scheduledAt?: Date | null
  status?: PostStatus
  failureReason?: string | null
  approvedById?: string | null
  approvedAt?: Date | null
}

export interface PostFilters {
  organizationId: string
  instagramAccountId?: string
  status?: PostStatus | PostStatus[]
  contentType?: ContentType | ContentType[]
  startDate?: string
  endDate?: string
  search?: string
  page?: number
  limit?: number
}

export type PaginatedPosts = {
  data: Post[]
  meta: { page: number; limit: number; total: number }
}

export interface SchedulePostInput {
  scheduledAt: Date
}

export interface BrandProfileInput {
  brandName: string
  niche?: string | null
  targetAudience?: string | null
  toneOfVoice?: string | null
  description?: string | null
  preferredCtas?: string[]
  recurrentHashtags?: string[]
  forbiddenTerms?: string[]
  preferredWords?: string[]
  contentGuidelines?: string | null
  timezone?: string
  bestPostingTimes?: Record<string, string[]> | null
}

export interface JwtPayload {
  sub: string
  email: string
  name: string
  organizationId: string
  role: MemberRole
  permissions: number
  iat: number
  exp: number
}

export type ListPostsParams = {
  account_id?: string
  status?: string
  start_date?: string
  end_date?: string
  content_type?: string
  limit?: number
  offset?: number
}

export type CalendarView = "day" | "week" | "month"
export type CalendarPost = Post & {
  instagramAccount: { id: string; username: string; displayName: string; profilePictureUrl: string | null }
}
