import { PrismaClient } from "@prisma/client";
import type { DatabaseHealthSchema } from "@twiggy-genie/shared";
import type { z } from "zod";

export type DatabaseHealth = z.infer<typeof DatabaseHealthSchema>;

export const prisma = new PrismaClient();

/**
 * Checks PostgreSQL connectivity using a lightweight SELECT 1 query.
 */
export async function checkDatabaseHealth(
  client: Pick<PrismaClient, "$queryRawUnsafe"> = prisma
): Promise<DatabaseHealth> {
  const startedAt = Date.now();
  try {
    await client.$queryRawUnsafe("SELECT 1");
    return {
      status: "connected",
      latencyMs: Date.now() - startedAt
    };
  } catch (err) {
    return {
      status: "disconnected",
      error: err instanceof Error ? err.message : "Unknown database error"
    };
  }
}
