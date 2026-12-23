import { createHash } from "node:crypto";

/**
 * Computes a deterministic SHA-256 hex digest for a raw session or API token.
 * Raw tokens must never be persisted directly in the database.
 */
export function hashToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}
