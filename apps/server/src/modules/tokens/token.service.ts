import type { PrismaClient } from "@prisma/client";
import type { CreateApiTokenRequest } from "@twiggy-genie/shared";
import { hashToken } from "../../security/tokenHash.js";
import { NotFoundError } from "../../utils/errors.js";
import { generateOpaqueToken } from "../../utils/tokenGenerator.js";

const DEFAULT_MCP_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

export interface SafeTokenMetadata {
  id: string;
  name: string | null;
  type: "MCP_BEARER" | "EVAL";
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  lastUsedAt: Date | null;
}

function getMcpTokenTtlSeconds(): number {
  const parsed = Number(process.env.MCP_TOKEN_TTL ?? DEFAULT_MCP_TOKEN_TTL_SECONDS);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MCP_TOKEN_TTL_SECONDS;
}

export async function createMcpToken(
  prisma: PrismaClient,
  userId: string,
  input: CreateApiTokenRequest
): Promise<{ token: string; metadata: SafeTokenMetadata }> {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + getMcpTokenTtlSeconds() * 1000);

  const created = await prisma.apiToken.create({
    data: {
      userId,
      type: "MCP_BEARER",
      name: input.name,
      tokenHash,
      expiresAt
    },
    select: {
      id: true,
      name: true,
      type: true,
      createdAt: true,
      expiresAt: true,
      revokedAt: true,
      lastUsedAt: true
    }
  });

  return {
    token: rawToken,
    metadata: { ...created, type: created.type as SafeTokenMetadata["type"] }
  };
}

export async function listMcpTokens(
  prisma: PrismaClient,
  userId: string
): Promise<SafeTokenMetadata[]> {
  const rows = await prisma.apiToken.findMany({
    where: { userId, type: "MCP_BEARER" },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      type: true,
      createdAt: true,
      expiresAt: true,
      revokedAt: true,
      lastUsedAt: true
    }
  });
  return rows.map((r) => ({ ...r, type: r.type as SafeTokenMetadata["type"] }));
}

export async function revokeMcpToken(
  prisma: PrismaClient,
  userId: string,
  tokenId: string
): Promise<void> {
  const existing = await prisma.apiToken.findFirst({
    where: { id: tokenId, userId, type: "MCP_BEARER" }
  });
  if (!existing) {
    throw new NotFoundError("Token not found.");
  }

  await prisma.apiToken.update({
    where: { id: existing.id },
    data: { revokedAt: existing.revokedAt ?? new Date() }
  });
}
