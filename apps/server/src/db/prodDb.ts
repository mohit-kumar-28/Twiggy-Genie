import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";
import { resolveDatasetDir, seedDataset } from "./seed.js";
import { getDatabaseStats } from "./verify.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");
const serverRoot = path.resolve(__dirname, "../..");

function maskHost(rawUrl: string): string {
  const u = new URL(rawUrl);
  const parts = u.hostname.split(".");
  const prefix = parts[0] ? `${parts[0].slice(0, 6)}...` : "host";
  const tail = parts.slice(-2).join(".");
  return `${prefix}.${tail}/${u.pathname.replace(/^\//, "")}`;
}

function loadAndValidateProdEnv(): { pooledUrl: string; unpooledUrl: string } {
  const prodEnvPath = path.join(repoRoot, ".env.production");
  if (!fs.existsSync(prodEnvPath)) {
    throw new Error("Missing .env.production in repository root.");
  }

  const parsed = dotenv.parse(fs.readFileSync(prodEnvPath));
  const pooledUrl = parsed.DATABASE_URL?.trim();
  const unpooledUrl = parsed.DATABASE_URL_UNPOOLED?.trim();

  if (!pooledUrl || !unpooledUrl) {
    throw new Error(
      "Both DATABASE_URL and DATABASE_URL_UNPOOLED must be set in .env.production."
    );
  }

  for (const [label, val] of [
    ["DATABASE_URL", pooledUrl],
    ["DATABASE_URL_UNPOOLED", unpooledUrl]
  ] as const) {
    const u = new URL(val);
    const host = u.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
      throw new Error(`Safety abort: ${label} in .env.production points to localhost.`);
    }
    if (!host.includes("neon.tech") && u.searchParams.get("sslmode") !== "require") {
      throw new Error(`Safety abort: ${label} must target a TLS-enabled Neon host.`);
    }
  }

  return { pooledUrl, unpooledUrl };
}

async function runCheck(pooledUrl: string, unpooledUrl: string) {
  console.log("=== Neon Production Database Check ===");
  console.log(`Pooled target:   ${maskHost(pooledUrl)}`);
  console.log(`Unpooled target: ${maskHost(unpooledUrl)}`);

  const pooled = new PrismaClient({ datasources: { db: { url: pooledUrl } } });
  const unpooled = new PrismaClient({ datasources: { db: { url: unpooledUrl } } });
  try {
    await pooled.$queryRaw`SELECT 1`;
    console.log("Pooled connection:   OK");
    await unpooled.$queryRaw`SELECT 1`;
    console.log("Unpooled connection: OK");
  } finally {
    await pooled.$disconnect();
    await unpooled.$disconnect();
  }

  const prismaBin = path.join(repoRoot, "node_modules", "prisma", "build", "index.js");
  execFileSync(process.execPath, [prismaBin, "migrate", "status"], {
    cwd: serverRoot,
    env: { ...process.env, DATABASE_URL: unpooledUrl },
    stdio: "inherit"
  });
}

function runMigrate(unpooledUrl: string) {
  console.log(`=== Deploying Prisma Migrations to ${maskHost(unpooledUrl)} ===`);
  const prismaBin = path.join(repoRoot, "node_modules", "prisma", "build", "index.js");
  execFileSync(process.execPath, [prismaBin, "migrate", "deploy"], {
    cwd: serverRoot,
    env: { ...process.env, DATABASE_URL: unpooledUrl },
    stdio: "inherit"
  });
}

async function runSeed(unpooledUrl: string) {
  console.log(`=== Seeding Official Dataset to ${maskHost(unpooledUrl)} ===`);
  const prisma = new PrismaClient({ datasources: { db: { url: unpooledUrl } } });
  try {
    const datasetDir = resolveDatasetDir(repoRoot);
    const summary = await seedDataset(prisma, datasetDir);
    console.log("Neon Dataset Seed Summary:");
    console.log(`  Restaurants upserted: ${summary.restaurantsUpserted}`);
    console.log(`  Dishes upserted:      ${summary.dishesUpserted}`);
    console.log(`  Cities covered:       ${summary.citiesCount}`);
    console.log(`  Overnight venues:     ${summary.overnightRestaurantsCount}`);
  } finally {
    await prisma.$disconnect();
  }
}

async function runVerify(pooledUrl: string) {
  console.log(`=== Verifying Neon Database via Pooled Connection (${maskHost(pooledUrl)}) ===`);
  const prisma = new PrismaClient({ datasources: { db: { url: pooledUrl } } });
  try {
    const stats = await getDatabaseStats(prisma);
    console.log(`Total restaurants:       ${stats.totalRestaurants}`);
    console.log(`Total dishes:            ${stats.totalDishes}`);
    console.log(`Total cities:            ${stats.totalCities}`);
    console.log("Restaurants per city:   ", stats.restaurantsPerCity);
    console.log("Dishes per city:        ", stats.dishesPerCity);
    console.log(`Vegetarian dishes:       ${stats.vegDishCount}`);
    console.log(`Non-vegetarian dishes:   ${stats.nonVegDishCount}`);
    console.log(`Egg dishes:              ${stats.eggDishCount}`);
    console.log(`Jain-friendly dishes:    ${stats.jainFriendlyDishCount}`);
    console.log("Allergen distribution:  ", stats.allergenDistribution);
    console.log(`Orphan dish count:       ${stats.orphanDishCount}`);
    console.log(`Duplicate source IDs:    ${stats.duplicateSourceIdCount}`);

    if (
      stats.totalRestaurants !== 120 ||
      stats.totalDishes !== 3000 ||
      stats.totalCities !== 6 ||
      stats.orphanDishCount !== 0 ||
      stats.duplicateSourceIdCount !== 0
    ) {
      throw new Error("Neon dataset verification failed integrity thresholds.");
    }

    const [userCount, orderCount] = await Promise.all([
      prisma.user.count(),
      prisma.order.count()
    ]);
    console.log(`Production users/orders: ${userCount} users, ${orderCount} orders`);
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  const action = process.argv[2];
  const { pooledUrl, unpooledUrl } = loadAndValidateProdEnv();

  if (action === "check") {
    await runCheck(pooledUrl, unpooledUrl);
  } else if (action === "migrate") {
    runMigrate(unpooledUrl);
  } else if (action === "seed") {
    await runSeed(unpooledUrl);
  } else if (action === "verify") {
    await runVerify(pooledUrl);
  } else {
    throw new Error("Usage: tsx src/db/prodDb.ts <check|migrate|seed|verify>");
  }
}

main().catch((err) => {
  console.error("db:prod failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
