-- CreateEnum
CREATE TYPE "LlmProvider" AS ENUM ('CLAUDE', 'OPENAI', 'CUSTOM');

-- CreateTable
CREATE TABLE "LlmIntegration" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "provider" "LlmProvider" NOT NULL,
    "name" TEXT NOT NULL,
    "apiKeyEncrypted" TEXT NOT NULL,
    "baseUrl" TEXT,
    "model" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LlmIntegration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LlmIntegration_organizationId_workspaceId_idx" ON "LlmIntegration"("organizationId", "workspaceId");

-- CreateIndex
CREATE INDEX "LlmIntegration_workspaceId_provider_idx" ON "LlmIntegration"("workspaceId", "provider");

-- AddForeignKey
ALTER TABLE "LlmIntegration" ADD CONSTRAINT "LlmIntegration_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LlmIntegration" ADD CONSTRAINT "LlmIntegration_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
