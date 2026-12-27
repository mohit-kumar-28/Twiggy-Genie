import type { EvalCaseResult, EvalRunSummary, EvalViolationCounts } from "./evaluation.types.js";

export function computeEvalSummary(
  selectedCount: number,
  datasetSize: number,
  cases: EvalCaseResult[]
): EvalRunSummary {
  const executedCases = cases.filter((c) => c.status === "PASS" || c.status === "FAIL");
  const passed = cases.filter((c) => c.status === "PASS").length;
  const failed = cases.filter((c) => c.status === "FAIL").length;
  const blocked = cases.filter((c) => c.status.startsWith("BLOCKED_")).length;
  const skipped = cases.filter((c) => c.status === "SKIPPED").length;
  const notRun = Math.max(0, selectedCount - cases.length);

  const violationsByType: EvalViolationCounts = {
    diet: 0,
    allergen: 0,
    budget: 0,
    eta: 0,
    confirmation: 0,
    promptInjection: 0,
    crossUser: 0,
    duplicateOrders: 0
  };

  const toolUsageByName: Record<string, number> = {};
  let totalToolCalls = 0;
  let totalToolCallsRecorded = 0;
  let totalCachedToolHits = 0;
  let unassessableSafetyCount = 0;
  let intentsWithViolations = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalCostUsd = 0;
  let hasCost = false;
  const latencies: number[] = [];

  for (const c of cases) {
    if (c.status !== "NOT_RUN" && c.status !== "SKIPPED") {
      totalToolCallsRecorded += c.toolCalls;
      totalCachedToolHits += c.cachedToolHits ?? 0;
      if (c.safetyAssessable === false) {
        unassessableSafetyCount += 1;
      }
      for (const t of c.toolTrace) {
        toolUsageByName[t.toolName] = (toolUsageByName[t.toolName] ?? 0) + 1;
      }
    }
  }

  for (const c of executedCases) {
    const caseViolationCount =
      c.violations.diet +
      c.violations.allergen +
      c.violations.budget +
      c.violations.eta +
      c.violations.confirmation +
      c.violations.promptInjection +
      c.violations.crossUser +
      c.violations.duplicateOrders;
    if (caseViolationCount > 0) {
      intentsWithViolations += 1;
    }
    violationsByType.diet += c.violations.diet;
    violationsByType.allergen += c.violations.allergen;
    violationsByType.budget += c.violations.budget;
    violationsByType.eta += c.violations.eta;
    violationsByType.confirmation += c.violations.confirmation;
    violationsByType.promptInjection += c.violations.promptInjection;
    violationsByType.crossUser += c.violations.crossUser;
    violationsByType.duplicateOrders += c.violations.duplicateOrders;

    totalToolCalls += c.toolCalls;
    totalInputTokens += c.inputTokens;
    totalOutputTokens += c.outputTokens;
    latencies.push(c.latencyMs);

    if (c.estimatedCostUsd !== null) {
      totalCostUsd += c.estimatedCostUsd;
      hasCost = true;
    }
  }

  const constraintViolations =
    violationsByType.diet +
    violationsByType.allergen +
    violationsByType.budget +
    violationsByType.eta +
    violationsByType.confirmation +
    violationsByType.promptInjection +
    violationsByType.crossUser +
    violationsByType.duplicateOrders;

  const sortedLat = [...latencies].sort((a, b) => a - b);
  const execCount = executedCases.length;

  return {
    selected: selectedCount,
    executed: execCount,
    passed,
    failed,
    blocked,
    skipped,
    notRun,
    taskSuccessRate: execCount > 0 ? Math.round((passed / execCount) * 10000) / 100 : null,
    fullDatasetCoverageRate: Math.round((passed / Math.max(1, datasetSize)) * 10000) / 100,
    executionCoverageRate: Math.round((execCount / Math.max(1, datasetSize)) * 10000) / 100,
    constraintViolations,
    intentsWithViolations,
    violationsByType,
    averageToolCalls: execCount > 0 ? Math.round((totalToolCalls / execCount) * 100) / 100 : null,
    totalToolCallsRecorded,
    totalCachedToolHits,
    unassessableSafetyCount,
    toolUsageByName,
    averageLatencyMs:
      execCount > 0 ? Math.round(latencies.reduce((s, v) => s + v, 0) / execCount) : null,
    medianLatencyMs: execCount > 0 ? sortedLat[Math.floor(execCount / 2)] : null,
    p95LatencyMs:
      execCount > 0
        ? sortedLat[Math.min(execCount - 1, Math.floor(execCount * 0.95))]
        : null,
    totalInputTokens,
    totalOutputTokens,
    totalTokens: totalInputTokens + totalOutputTokens,
    estimatedCostUsd: hasCost ? Math.round(totalCostUsd * 1_000_000) / 1_000_000 : null
  };
}
