-- AlterEnum
ALTER TYPE "ApiTokenType" ADD VALUE IF NOT EXISTS 'AGENT_INTERNAL';

-- AlterTable conversations
ALTER TABLE "conversations"
  ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS "state" TEXT NOT NULL DEFAULT 'IDLE',
  ADD COLUMN IF NOT EXISTS "state_version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "last_message_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN IF NOT EXISTS "structured_context" JSONB,
  ADD COLUMN IF NOT EXISTS "pending_action_type" TEXT,
  ADD COLUMN IF NOT EXISTS "pending_action_payload" JSONB,
  ADD COLUMN IF NOT EXISTS "pending_action_expires_at" TIMESTAMP(3);

-- AlterTable messages
ALTER TABLE "messages"
  ADD COLUMN IF NOT EXISTS "sequence" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "client_message_id" TEXT,
  ADD COLUMN IF NOT EXISTS "metadata" JSONB;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "conversations_user_id_last_message_at_idx" ON "conversations"("user_id", "last_message_at");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "messages_conversation_id_sequence_key" ON "messages"("conversation_id", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "messages_conversation_id_client_message_id_key" ON "messages"("conversation_id", "client_message_id");
