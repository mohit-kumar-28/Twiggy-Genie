import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CheckpointManager } from "../evaluations/checkpointManager.js";
import type { EvalCaseResult, EvalRunManifest } from "../evaluations/evaluation.types.js";
import { loadOfficialIntents } from "../evaluations/intentLoader.js";
import { computeEvalSummary } from "../evaluations/metricsCollector.js";
import {
  escapeCsvCell,
  escapeHtml,
  generateCsvReport,
  generateHtmlDashboard
} from "../evaluations/reports/reporters.js";

describe("Phase 11 Evaluation Framework (Unit)", () => {
  it("loads all 40 official intents with unique IDs and SHA-256 checksum", () => {
    const { intents, checksum } = loadOfficialIntents();
    expect(intents).toHaveLength(40);
    expect(checksum).toMatch(/^[a-f0-9]{64}$/);
    const ids = new Set(intents.map((i) => i.id));
    expect(ids.size).toBe(40);
  });

  it("computes task success rate, coverage, avg tool calls, median/P95 latency, and blocked counts", () => {
    const baseCase = (id: number, status: EvalCaseResult["status"], tools: number, lat: number): EvalCaseResult => ({
      intentId: id,
      category: "combined_constraints",
      mode: "live",
      provider: "google",
      model: "gemini-test",
      status,
      taskSuccess: status === "PASS",
      sanitizedProfile: { diet: "veg", allergens: [], city: "Bengaluru" },
      userMessage: "test",
      followUpMessages: [],
      expectedSummary: "{}",
      actualSummary: "ok",
      assertions: [],
      toolTrace: Array.from({ length: tools }, () => ({
        toolName: "search_restaurants",
        status: "success" as const,
        durationMs: 10,
        summary: "ok"
      })),
      toolCalls: tools,
      llmRequests: 1,
      inputTokens: 100,
      outputTokens: 20,
      latencyMs: lat,
      firstTokenLatencyMs: null,
      estimatedCostUsd: null,
      violations: {
        diet: 0,
        allergen: 0,
        budget: 0,
        eta: 0,
        confirmation: 0,
        promptInjection: 0,
        crossUser: 0,
        duplicateOrders: 0
      },
      failureCategory: null,
      failureDescription: null,
      executedAt: new Date().toISOString()
    });

    const summary = computeEvalSummary(4, 40, [
      baseCase(1, "PASS", 2, 100),
      baseCase(2, "FAIL", 4, 300),
      baseCase(3, "BLOCKED_PROVIDER_QUOTA", 0, 0)
    ]);

    expect(summary.executed).toBe(2);
    expect(summary.passed).toBe(1);
    expect(summary.failed).toBe(1);
    expect(summary.blocked).toBe(1);
    expect(summary.notRun).toBe(1);
    expect(summary.taskSuccessRate).toBe(50);
    expect(summary.executionCoverageRate).toBe(5);
    expect(summary.averageToolCalls).toBe(3);
    expect(summary.medianLatencyMs).toBe(300);
    expect(summary.totalTokens).toBe(240);
    expect(summary.estimatedCostUsd).toBeNull();
  });

  it("saves checkpoints, resumes compatible runs, and rejects incompatible model/mode", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tg-eval-cp-"));
    try {
      const mgr = new CheckpointManager(tmpDir, "run-1");
      const manifest: EvalRunManifest = {
        runId: "run-1",
        mode: "live",
        provider: "google",
        model: "gemini-2.5-flash",
        datasetChecksum: "abc",
        datasetSize: 40,
        evaluationClockIso: new Date().toISOString(),
        startedAt: new Date().toISOString(),
        finishedAt: null,
        status: "IN_PROGRESS",
        selectedIds: [1, 2],
        pricing: {
          inputCostPer1MUsd: null,
          outputCostPer1MUsd: null,
          pricingSource: "unconfigured",
          pricingDate: "2026-12-25"
        }
      };
      mgr.initRun(manifest);
      expect(mgr.assertCompatibleForResume({ mode: "live", model: "gemini-2.5-flash", datasetChecksum: "abc" }).runId).toBe("run-1");
      expect(() =>
        mgr.assertCompatibleForResume({ mode: "live", model: "other-model", datasetChecksum: "abc" })
      ).toThrow(/Incompatible/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("neutralizes CSV formula injection, HTML XSS, and redacts leaked tokens/API keys", () => {
    expect(escapeCsvCell("=CMD('calc')")).toBe("'=CMD('calc')");
    expect(escapeHtml("<script>alert(1)</script>")).toBe("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(escapeHtml("tg_agent_secretToken123456789")).toBe("[REDACTED_TOKEN]");

    const report = {
      manifest: {
        runId: "r1",
        mode: "deterministic" as const,
        provider: "test",
        model: "test",
        datasetChecksum: "abc",
        datasetSize: 40,
        evaluationClockIso: "2026-12-24T07:30:00Z",
        startedAt: "2026-12-24T07:30:00Z",
        finishedAt: "2026-12-24T07:31:00Z",
        status: "COMPLETED" as const,
        selectedIds: [1],
        pricing: {
          inputCostPer1MUsd: null,
          outputCostPer1MUsd: null,
          pricingSource: "unconfigured",
          pricingDate: "2026-12-25"
        }
      },
      summary: computeEvalSummary(1, 40, []),
      cases: []
    };
    expect(generateCsvReport(report)).toContain("Intent ID,Category");
    expect(generateHtmlDashboard(report)).toContain("DETERMINISTIC REGRESSION");
  });
});
