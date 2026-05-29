ALTER TYPE "PostStatus" ADD VALUE 'QUEUED';

CREATE TYPE "AgentPostProposalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'SUPERSEDED');

ALTER TABLE "Post"
  ADD COLUMN "publishPayloadJson" JSONB,
  ADD COLUMN "lastPublishJobId" TEXT,
  ADD COLUMN "queuedAt" TIMESTAMP(3);

CREATE TABLE "AgentPostProposal" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "messageId" TEXT,
  "userId" TEXT NOT NULL,
  "instagramAccountId" TEXT,
  "createdPostId" TEXT,
  "status" "AgentPostProposalStatus" NOT NULL DEFAULT 'PENDING',
  "title" TEXT,
  "contentType" "ContentType" NOT NULL DEFAULT 'IMAGE',
  "caption" TEXT,
  "hashtags" TEXT[],
  "mentions" TEXT[],
  "mediaUrls" TEXT[],
  "imagePrompt" TEXT,
  "videoPrompt" TEXT,
  "referenceBrief" JSONB,
  "briefing" TEXT,
  "callToAction" TEXT,
  "objective" TEXT,
  "scheduledAt" TIMESTAMP(3),
  "payload" JSONB NOT NULL,
  "approvedAt" TIMESTAMP(3),
  "rejectedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AgentPostProposal_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AgentPostProposal_conversationId_status_idx" ON "AgentPostProposal"("conversationId", "status");
CREATE INDEX "AgentPostProposal_workspaceId_status_idx" ON "AgentPostProposal"("workspaceId", "status");
CREATE INDEX "AgentPostProposal_createdPostId_idx" ON "AgentPostProposal"("createdPostId");

ALTER TABLE "AgentPostProposal" ADD CONSTRAINT "AgentPostProposal_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgentPostProposal" ADD CONSTRAINT "AgentPostProposal_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgentPostProposal" ADD CONSTRAINT "AgentPostProposal_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgentPostProposal" ADD CONSTRAINT "AgentPostProposal_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "AgentMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AgentPostProposal" ADD CONSTRAINT "AgentPostProposal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgentPostProposal" ADD CONSTRAINT "AgentPostProposal_instagramAccountId_fkey" FOREIGN KEY ("instagramAccountId") REFERENCES "InstagramAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "AuditLog" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT,
  "workspaceId" TEXT,
  "userId" TEXT,
  "event" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT,
  "status" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AuditLog_organizationId_event_idx" ON "AuditLog"("organizationId", "event");
CREATE INDEX "AuditLog_workspaceId_event_idx" ON "AuditLog"("workspaceId", "event");
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
