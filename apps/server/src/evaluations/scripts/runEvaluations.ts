import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { prisma } from "../../db.js";
import type { EvalMode } from "../evaluation.types.js";
import { findLatestRunId, CheckpointManager } from "../checkpointManager.js";
import { runOfficialEvaluations } from "../evaluationRunner.js";
import { loadOfficialIntents } from "../intentLoader.js";
import { computeEvalSummary } from "../metricsCollector.js";
import { writeAllEvaluationReports } from "../reports/reporters.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../../..");
dotenv.config({ path: path.join(repoRoot, ".env") });

function getArgValue(prefix: string): string | undefined {
  const arg = process.argv.find((a) => a.startsWith(prefix));
  return arg ? arg.slice(prefix.length) : undefined;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const mode = (getArgValue("--mode=") ?? "deterministic") as EvalMode;
  const limitRaw = getArgValue("--limit=");
  const idsRaw = getArgValue("--ids=");
  const category = getArgValue("--category=");
  const maxReqRaw = getArgValue("--max-provider-requests=");
  const reportDir = getArgValue("--report-dir=") ?? "reports/evaluations";

  if (args.has("--validate")) {
    const { intents, checksum, filePath } = loadOfficialIntents();
    console.log(
      `Validated ${intents.length} official intents from ${filePath} (sha256=${checksum.slice(0, 16)}...)`
    );
    return;
  }

  if (args.has("--report")) {
    const baseDir = path.resolve(repoRoot, reportDir);
    const latest = findLatestRunId(baseDir);
    if (!latest) {
      throw new Error("No evaluation run found to generate report for.");
    }
    const mgr = new CheckpointManager(baseDir, latest);
    const manifest = mgr.loadManifest();
    if (!manifest) throw new Error("Manifest missing.");
    const cases = mgr.loadCompletedCases();
    const summary = computeEvalSummary(manifest.selectedIds.length, manifest.datasetSize, cases);
    writeAllEvaluationReports(mgr.runDir, { manifest, summary, cases });
    console.log(`Regenerated reports in ${mgr.runDir}`);
    return;
  }

  const report = await runOfficialEvaluations({
    prisma,
    mode,
    limit: limitRaw ? Number.parseInt(limitRaw, 10) : args.has("--all") ? undefined : 25,
    ids: idsRaw
      ? idsRaw
          .split(",")
          .map((s) => Number.parseInt(s.trim(), 10))
          .filter((n) => Number.isFinite(n))
      : undefined,
    category,
    resume: args.has("--resume"),
    failedOnly: args.has("--failed-only"),
    dryRun: args.has("--dry-run"),
    maxProviderRequests: maxReqRaw ? Number.parseInt(maxReqRaw, 10) : undefined,
    reportDir
  });

  console.log(
    `=== Evaluation [${report.manifest.mode}] ${report.manifest.runId} ===\n` +
      `Selected=${report.summary.selected}, Executed=${report.summary.executed}, ` +
      `Passed=${report.summary.passed}, Failed=${report.summary.failed}, Blocked=${report.summary.blocked}, ` +
      `Violations=${report.summary.constraintViolations}, AvgTools=${report.summary.averageToolCalls ?? "N/A"}, ` +
      `AvgLatency=${report.summary.averageLatencyMs ?? "N/A"}ms`
  );

  if (report.summary.failed > 0) {
    process.exitCode = 1;
  }
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
