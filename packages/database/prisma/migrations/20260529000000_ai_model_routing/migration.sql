-- Extend AI model integrations with capabilities and routing settings.

ALTER TYPE "LlmProvider" ADD VALUE 'ANTHROPIC';
ALTER TYPE "LlmProvider" ADD VALUE 'OPENAI_COMPATIBLE';
ALTER TYPE "LlmProvider" ADD VALUE 'GROQ';

CREATE TYPE "LlmApiFormat" AS ENUM (
  'OPENAI_CHAT_COMPLETIONS',
  'OPENAI_RESPONSES',
  'OPENAI_IMAGES',
  'OPENAI_VIDEOS',
  'ANTHROPIC_MESSAGES',
  'CUSTOM'
);

ALTER TABLE "Post"
  ADD COLUMN "imagePrompt" TEXT,
  ADD COLUMN "videoPrompt" TEXT,
  ADD COLUMN "referenceBrief" JSONB;

ALTER TABLE "LlmIntegration"
  ADD COLUMN "apiFormat" "LlmApiFormat" NOT NULL DEFAULT 'OPENAI_CHAT_COMPLETIONS',
  ADD COLUMN "supportsChat" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "supportsToolCalling" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "supportsStructuredOutput" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "supportsVisionInput" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "supportsImageGeneration" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "supportsImageEditing" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "supportsVideoGeneration" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "supportsAudioTranscription" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "supportsEmbeddings" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "chatEndpoint" TEXT,
  ADD COLUMN "imageEndpoint" TEXT,
  ADD COLUMN "videoEndpoint" TEXT,
  ADD COLUMN "lastTestStatus" TEXT,
  ADD COLUMN "lastTestError" TEXT,
  ADD COLUMN "lastTestedAt" TIMESTAMP(3);

UPDATE "LlmIntegration"
SET
  "apiFormat" = CASE
    WHEN "provider" = 'CLAUDE' THEN 'ANTHROPIC_MESSAGES'::"LlmApiFormat"
    ELSE 'OPENAI_CHAT_COMPLETIONS'::"LlmApiFormat"
  END,
  "supportsChat" = true,
  "supportsToolCalling" = CASE WHEN "provider" IN ('CLAUDE', 'OPENAI', 'CUSTOM') THEN true ELSE false END,
  "supportsStructuredOutput" = CASE WHEN "provider" IN ('OPENAI', 'CUSTOM') THEN true ELSE false END;

CREATE TABLE "WorkspaceAiModelSettings" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "conversationModelIntegrationId" TEXT,
  "referenceAnalysisModelIntegrationId" TEXT,
  "imageGenerationModelIntegrationId" TEXT,
  "videoGenerationModelIntegrationId" TEXT,
  "visionAnalysisModelIntegrationId" TEXT,
  "embeddingModelIntegrationId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WorkspaceAiModelSettings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WorkspaceAiModelSettings_workspaceId_key" ON "WorkspaceAiModelSettings"("workspaceId");
CREATE INDEX "WorkspaceAiModelSettings_conversationModelIntegrationId_idx" ON "WorkspaceAiModelSettings"("conversationModelIntegrationId");
CREATE INDEX "WorkspaceAiModelSettings_referenceAnalysisModelIntegrationId_idx" ON "WorkspaceAiModelSettings"("referenceAnalysisModelIntegrationId");
CREATE INDEX "WorkspaceAiModelSettings_imageGenerationModelIntegrationId_idx" ON "WorkspaceAiModelSettings"("imageGenerationModelIntegrationId");
CREATE INDEX "WorkspaceAiModelSettings_videoGenerationModelIntegrationId_idx" ON "WorkspaceAiModelSettings"("videoGenerationModelIntegrationId");

CREATE TABLE "AiModelUsageLog" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "userId" TEXT,
  "integrationId" TEXT,
  "provider" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "operation" TEXT NOT NULL,
  "inputJson" JSONB,
  "outputJson" JSONB,
  "inputTokens" INTEGER,
  "outputTokens" INTEGER,
  "estimatedCost" DOUBLE PRECISION,
  "status" TEXT NOT NULL,
  "errorMessage" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AiModelUsageLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AiModelUsageLog_workspaceId_operation_idx" ON "AiModelUsageLog"("workspaceId", "operation");
CREATE INDEX "AiModelUsageLog_integrationId_idx" ON "AiModelUsageLog"("integrationId");
CREATE INDEX "AiModelUsageLog_createdAt_idx" ON "AiModelUsageLog"("createdAt");

ALTER TABLE "WorkspaceAiModelSettings" ADD CONSTRAINT "WorkspaceAiModelSettings_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkspaceAiModelSettings" ADD CONSTRAINT "WorkspaceAiModelSettings_conversationModelIntegrationId_fkey" FOREIGN KEY ("conversationModelIntegrationId") REFERENCES "LlmIntegration"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WorkspaceAiModelSettings" ADD CONSTRAINT "WorkspaceAiModelSettings_referenceAnalysisModelIntegrationId_fkey" FOREIGN KEY ("referenceAnalysisModelIntegrationId") REFERENCES "LlmIntegration"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WorkspaceAiModelSettings" ADD CONSTRAINT "WorkspaceAiModelSettings_imageGenerationModelIntegrationId_fkey" FOREIGN KEY ("imageGenerationModelIntegrationId") REFERENCES "LlmIntegration"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WorkspaceAiModelSettings" ADD CONSTRAINT "WorkspaceAiModelSettings_videoGenerationModelIntegrationId_fkey" FOREIGN KEY ("videoGenerationModelIntegrationId") REFERENCES "LlmIntegration"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WorkspaceAiModelSettings" ADD CONSTRAINT "WorkspaceAiModelSettings_visionAnalysisModelIntegrationId_fkey" FOREIGN KEY ("visionAnalysisModelIntegrationId") REFERENCES "LlmIntegration"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WorkspaceAiModelSettings" ADD CONSTRAINT "WorkspaceAiModelSettings_embeddingModelIntegrationId_fkey" FOREIGN KEY ("embeddingModelIntegrationId") REFERENCES "LlmIntegration"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AiModelUsageLog" ADD CONSTRAINT "AiModelUsageLog_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AiModelUsageLog" ADD CONSTRAINT "AiModelUsageLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AiModelUsageLog" ADD CONSTRAINT "AiModelUsageLog_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "LlmIntegration"("id") ON DELETE SET NULL ON UPDATE CASCADE;
