import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, "../..");

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@localhost:5434/twiggy_genie_test?schema=public";

/**
 * Ensures the isolated test database has all migrations applied and returns a PrismaClient.
 * Never targets the development database.
 */
export function createTestPrismaClient(): PrismaClient {
  if (!TEST_DATABASE_URL.includes("_test")) {
    throw new Error("Refusing to run destructive tests against a non-test database.");
  }

  execSync("npx prisma migrate deploy --schema=prisma/schema.prisma", {
    cwd: serverRoot,
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: "pipe"
  });

  return new PrismaClient({
    datasources: { db: { url: TEST_DATABASE_URL } }
  });
}
