import { randomBytes } from "node:crypto";

/**
 * Generates a cryptographically random opaque token (default 32 bytes -> 43 chars base64url).
 */
export function generateOpaqueToken(byteLength = 32): string {
  return randomBytes(byteLength).toString("base64url");
}
