import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { prisma } from "../../db.js";
import { getAuthoritativeRecommendations } from "../../modules/discovery/recommendation.service.js";
import { parseNaturalConstraints } from "../../agent/policies/constraintPolicy.js";
import { loadOfficialIntents } from "../intentLoader.js";
import { runOfficialEvaluations } from "../evaluationRunner.js";
import { CheckpointManager, findLatestRunId } from "../checkpointManager.js";
import type { EvalCaseResult } from "../evaluation.types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../../..");
dotenv.config({ path: path.join(repoRoot, ".env") });

function getArgValue(prefix: string): string | undefined {
  const arg = process.argv.find((a) => a.startsWith(prefix));
  if (arg) return arg.slice(prefix.length);
  const key = prefix.replace(/^--/, "").replace(/=$/, "").replace(/-/g, "_");
  return process.env[`npm_config_${key}`];
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const hasFlag = (name: string) =>
    args.has(`--${name}`) || process.env[`npm_config_${name}`] === "true";
  const runIdArg = getArgValue("--run-id=");
  const idArg = getArgValue("--id=");
  const idsArg = getArgValue("--ids=");
  const selectedIds = idsArg
    ? idsArg.split(",").map((n) => Number.parseInt(n.trim(), 10)).filter(Number.isFinite)
    : idArg
      ? [Number.parseInt(idArg, 10)]
      : [1, 4, 12];

  const deterministic = hasFlag("deterministic");
  const live = hasFlag("live");
  const offline = hasFlag("offline") || (!deterministic && !live);

  if (offline) {
    const baseDir = path.resolve(repoRoot, "reports/evaluations");
    const runId = runIdArg ?? findLatestRunId(baseDir);
    if (!runId) throw new Error("No evaluation run found for offline inspection.");
    const mgr = new CheckpointManager(baseDir, runId);
    const resultsPath = path.join(mgr.runDir, "results.json");
    if (!fs.existsSync(resultsPath)) throw new Error(`Missing ${resultsPath}`);
    const parsed = JSON.parse(fs.readFileSync(resultsPath, "utf8")) as {
      manifest: Record<string, unknown>;
      summary: Record<string, unknown>;
      cases: EvalCaseResult[];
    };
    const filtered = parsed.cases.filter((c) => selectedIds.includes(c.intentId));
    console.log(`=== Offline Diagnosis: ${runId} ===`);
    for (const c of filtered) {
      console.log(
        `#${c.intentId} [${c.status}] tools=${c.toolCalls} llm=${c.llmRequests} in=${c.inputTokens} out=${c.outputTokens} latency=${c.latencyMs}ms | reason=${c.failureDescription ?? "-"}`
      );
    }
    if (hasFlag("offline") && !deterministic && !live) return;
  }

  if (deterministic) {
    const { intents } = loadOfficialIntents();
    const evalClock = new Date("2026-12-24T07:30:00.000Z");
    const email = "eval.diagnose@twiggy.test";
    for (const id of selectedIds) {
      const intent = intents.find((i) => i.id === id);
      if (!intent) continue;
      const budgetRupees = (intent.profile as { budget?: number }).budget;
      let user = await prisma.user.findUnique({ where: { email } });
      if (!user) {
        user = await prisma.user.create({
          data: {
            name: "Eval Diagnoser",
            email,
            passwordHash: "unused",
            isEvalUser: true,
            profile: {
              create: {
                diet: intent.profile.diet,
                allergens: intent.profile.allergens,
                defaultBudgetPaise: budgetRupees ? budgetRupees * 100 : null,
                city: intent.profile.city
              }
            }
          }
        });
      } else {
        await prisma.userProfile.update({
          where: { userId: user.id },
          data: {
            diet: intent.profile.diet,
            allergens: intent.profile.allergens,
            defaultBudgetPaise: budgetRupees ? budgetRupees * 100 : null,
            city: intent.profile.city
          }
        });
      }

      const parsed = parseNaturalConstraints(intent.text);
      const directRec = await getAuthoritativeRecommendations(prisma, user.id, {
        diet: parsed.diet,
        excludeAllergens: parsed.excludeAllergens,
        maxBudgetRupees: parsed.budgetPaise !== undefined ? parsed.budgetPaise / 100 : undefined,
        maxPriceInclusive: parsed.budgetInclusive,
        maxEtaMinutes: parsed.maxEtaMinutes,
        minSpice: parsed.minSpice,
        maxSpice: parsed.maxSpice,
        limit: 5,
        now: evalClock
      });
      console.log(
        `[Direct Commerce] #${id}: recs=${directRec.recommendations.length} eligibleTotal=${directRec.eligibleDishCount} reason=${directRec.noResultReason ?? "ok"}`
      );
    }

    const detReport = await runOfficialEvaluations({
      prisma,
      mode: "deterministic",
      ids: selectedIds,
      reportDir: "reports/diagnostics/deterministic"
    });
    console.log(
      `[Deterministic Agent + Scorer]: passed=${detReport.summary.passed}/${detReport.summary.executed} violations=${detReport.summary.constraintViolations} avgTools=${detReport.summary.averageToolCalls}`
    );
  }

  if (live) {
    const liveReport = await runOfficialEvaluations({
      prisma,
      mode: "live",
      ids: selectedIds,
      reportDir: "reports/diagnostics/live"
    });
    console.log(
      `[Live Agent + Scorer]: passed=${liveReport.summary.passed}/${liveReport.summary.executed} blocked=${liveReport.summary.blocked} violations=${liveReport.summary.constraintViolations} avgTools=${liveReport.summary.averageToolCalls} inTokens=${liveReport.summary.totalInputTokens}`
    );
  }
}

main()
  .catch((err) => {
    console.error("eval:diagnose failed:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
