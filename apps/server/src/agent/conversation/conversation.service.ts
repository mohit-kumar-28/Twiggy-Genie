import type { Prisma, PrismaClient } from "@prisma/client";
import type {
  AgentConversationState,
  GenieConversationDetail,
  GenieConversationSummary,
  GenieStructuredContext,
  PendingActionType
} from "@twiggy-genie/shared";
import { ConflictError, NotFoundError } from "../../utils/errors.js";

export async function createConversation(
  prisma: PrismaClient,
  userId: string,
  title?: string
): Promise<GenieConversationSummary> {
  const conv = await prisma.conversation.create({
    data: {
      userId,
      title: title ?? "New Genie Chat",
      status: "ACTIVE",
      state: "IDLE",
      stateVersion: 1
    },
    include: { _count: { select: { messages: true } } }
  });

  return {
    id: conv.id,
    title: conv.title,
    status: conv.status,
    state: conv.state as AgentConversationState,
    lastMessageAt: conv.lastMessageAt.toISOString(),
    createdAt: conv.createdAt.toISOString(),
    messageCount: conv._count.messages
  };
}

export async function listConversations(
  prisma: PrismaClient,
  userId: string
): Promise<GenieConversationSummary[]> {
  const rows = await prisma.conversation.findMany({
    where: { userId, status: "ACTIVE" },
    orderBy: { lastMessageAt: "desc" },
    take: 50,
    include: { _count: { select: { messages: true } } }
  });

  return rows.map((conv) => ({
    id: conv.id,
    title: conv.title,
    status: conv.status,
    state: conv.state as AgentConversationState,
    lastMessageAt: conv.lastMessageAt.toISOString(),
    createdAt: conv.createdAt.toISOString(),
    messageCount: conv._count.messages
  }));
}

export async function getConversationDetail(
  prisma: PrismaClient,
  userId: string,
  conversationId: string
): Promise<GenieConversationDetail> {
  const conv = await prisma.conversation.findFirst({
    where: { id: conversationId, userId, status: "ACTIVE" },
    include: {
      messages: {
        orderBy: { sequence: "asc" }
      }
    }
  });

  if (!conv) {
    throw new NotFoundError("Conversation not found.", "CONVERSATION_NOT_FOUND");
  }

  return {
    id: conv.id,
    title: conv.title,
    status: conv.status,
    state: conv.state as AgentConversationState,
    stateVersion: conv.stateVersion,
    lastMessageAt: conv.lastMessageAt.toISOString(),
    structuredContext: (conv.structuredContext as GenieStructuredContext | null) ?? null,
    messages: conv.messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      sequence: m.sequence,
      toolName: m.toolName,
      createdAt: m.createdAt.toISOString(),
      metadata: (m.metadata as Record<string, unknown> | null) ?? null
    }))
  };
}

/**
 * Deletes (archives) a conversation owned by `userId`.
 * Preserves the user's commerce cart and orders independently.
 */
export async function deleteConversation(
  prisma: PrismaClient,
  userId: string,
  conversationId: string
): Promise<void> {
  const updated = await prisma.conversation.updateMany({
    where: { id: conversationId, userId, status: "ACTIVE" },
    data: {
      status: "ARCHIVED",
      pendingActionType: null,
      pendingActionPayload: undefined,
      pendingActionExpiresAt: null
    }
  });

  if (updated.count === 0) {
    throw new NotFoundError("Conversation not found.", "CONVERSATION_NOT_FOUND");
  }
}

export async function findDuplicateClientMessage(
  prisma: PrismaClient,
  conversationId: string,
  clientMessageId: string
) {
  return prisma.message.findFirst({
    where: { conversationId, clientMessageId, role: "USER" }
  });
}

export async function persistConversationTurn(params: {
  prisma: PrismaClient;
  userId: string;
  conversationId: string;
  expectedStateVersion: number;
  userMessage: string;
  clientMessageId?: string;
  assistantMessage: string;
  nextState: AgentConversationState;
  structuredContext: GenieStructuredContext;
  pendingActionType: PendingActionType | null;
  pendingActionPayload: Record<string, unknown> | null;
  pendingActionExpiresAt: Date | null;
  assistantMetadata?: Record<string, unknown>;
}): Promise<{ assistantMessageId: string }> {
  return params.prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string; state_version: number }>>`
      SELECT id, state_version FROM conversations
      WHERE id = ${params.conversationId} AND user_id = ${params.userId} AND status = 'ACTIVE'
      FOR UPDATE
    `;
    const row = locked[0];
    if (!row) {
      throw new NotFoundError("Conversation not found.", "CONVERSATION_NOT_FOUND");
    }
    if (row.state_version !== params.expectedStateVersion) {
      throw new ConflictError(
        "Another message was processed concurrently in this conversation. Please retry.",
        "CONVERSATION_CONFLICT"
      );
    }

    const lastMsg = await tx.message.findFirst({
      where: { conversationId: params.conversationId },
      orderBy: { sequence: "desc" },
      select: { sequence: true }
    });
    const nextSeq = (lastMsg?.sequence ?? 0) + 1;

    await tx.message.create({
      data: {
        conversationId: params.conversationId,
        role: "USER",
        content: params.userMessage,
        sequence: nextSeq,
        clientMessageId: params.clientMessageId ?? null
      }
    });

    const assistantMsg = await tx.message.create({
      data: {
        conversationId: params.conversationId,
        role: "ASSISTANT",
        content: params.assistantMessage,
        sequence: nextSeq + 1,
        metadata: (params.assistantMetadata ?? {}) as Prisma.InputJsonValue
      }
    });

    await tx.conversation.update({
      where: { id: params.conversationId },
      data: {
        state: params.nextState,
        stateVersion: { increment: 1 },
        lastMessageAt: new Date(),
        structuredContext: params.structuredContext as unknown as Prisma.InputJsonValue,
        pendingActionType: params.pendingActionType,
        pendingActionPayload: (params.pendingActionPayload ?? undefined) as
          | Prisma.InputJsonValue
          | undefined,
        pendingActionExpiresAt: params.pendingActionExpiresAt
      }
    });

    return { assistantMessageId: assistantMsg.id };
  });
}
