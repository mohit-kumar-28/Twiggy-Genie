import type { PrismaClient } from "@prisma/client";
import { hashToken } from "../../security/tokenHash.js";
import { generateOpaqueToken } from "../../utils/tokenGenerator.js";

export interface InternalAgentCredential {
  rawToken: string;
  tokenId: string;
  expiresAt: Date;
}

/**
 * Issues a short-lived, user-bound AGENT_INTERNAL bearer token for Genie -> /mcp calls.
 * Stored exclusively as a SHA-256 digest and kept separate from MCP_BEARER user tokens.
 */
export async function issueInternalAgentToken(
  prisma: PrismaClient,
  userId: string,
  ttlSeconds: number
): Promise<InternalAgentCredential> {
  const rawToken = `tg_agent_${generateOpaqueToken(32)}`;
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

  const created = await prisma.apiToken.create({
    data: {
      userId,
      type: "AGENT_INTERNAL",
      name: "Genie Internal MCP Bridge",
      tokenHash,
      expiresAt
    },
    select: { id: true }
  });

  return {
    rawToken,
    tokenId: created.id,
    expiresAt
  };
}

export async function revokeInternalAgentToken(
  prisma: PrismaClient,
  tokenId: string
): Promise<void> {
  await prisma.apiToken
    .updateMany({
      where: { id: tokenId, revokedAt: null },
      data: { revokedAt: new Date() }
    })
    .catch(() => {});
}
