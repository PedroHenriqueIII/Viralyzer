export type Organization = any
export type User = any
export type OrganizationMember = any
export type Workspace = any
export type InstagramAccount = any
export type BrandProfile = any
export type Post = any
export type PostVersion = any
export type PostReference = any
export type PostComment = any
export type AgentConversation = any
export type AgentMessage = any
export type PublishLog = any

export type Plan = "STARTER" | "PRO" | "AGENCY"
export type MemberRole = "OWNER" | "ADMIN" | "EDITOR" | "REVIEWER" | "CLIENT" | "VIEWER"
export type AccountStatus = "ACTIVE" | "TOKEN_EXPIRING_SOON" | "TOKEN_EXPIRED" | "DISCONNECTED"
export type ContentType = "IMAGE" | "CAROUSEL" | "REELS" | "STORY"
export type PostStatus = "DRAFT" | "PENDING_REVIEW" | "APPROVED" | "SCHEDULED" | "PUBLISHING" | "PUBLISHED" | "FAILED" | "CANCELLED" | "ARCHIVED"
export type ReferenceType = "TEXT" | "URL" | "IMAGE" | "VIDEO" | "BRIEFING" | "TREND" | "COMPETITOR"
export type MessageRole = "USER" | "ASSISTANT"
export type PublishStatus = "SUCCESS" | "FAILED" | "RETRYING"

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
