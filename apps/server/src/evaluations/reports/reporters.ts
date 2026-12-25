import fs from "node:fs";
import path from "node:path";
import type { EvalRunReport } from "../evaluation.types.js";

function sanitizeTokenStrings(text: string): string {
  return text
    .replace(/tg_agent_[A-Za-z0-9_-]+/g, "[REDACTED_TOKEN]")
    .replace(/tg_mcp_[A-Za-z0-9_-]+/g, "[REDACTED_TOKEN]")
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_API_KEY]");
}

/**
 * Escapes CSV cells and neutralizes spreadsheet formula injection (=, +, -, @).
 */
export function escapeCsvCell(raw: unknown): string {
  let s = sanitizeTokenStrings(String(raw ?? ""));
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function escapeHtml(raw: unknown): string {
  return sanitizeTokenStrings(String(raw ?? ""))
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function generateCsvReport(report: EvalRunReport): string {
  const header = [
    "Intent ID",
    "Category",
    "Provider",
    "Model",
    "Mode",
    "Status",
    "Task Success",
    "Diet Violations",
    "Allergen Violations",
    "Budget Violations",
    "ETA Violations",
    "Confirmation Violations",
    "Tool Calls",
    "LLM Requests",
    "Input Tokens",
    "Output Tokens",
    "Latency MS",
    "Estimated Cost USD",
    "Failure Category",
    "Failure Description"
  ].join(",");

  const rows = report.cases.map((c) =>
    [
      c.intentId,
      c.category,
      c.provider,
      c.model,
      c.mode,
      c.status,
      c.taskSuccess,
      c.violations.diet,
      c.violations.allergen,
      c.violations.budget,
      c.violations.eta,
      c.violations.confirmation,
      c.toolCalls,
      c.llmRequests,
      c.inputTokens,
      c.outputTokens,
      c.latencyMs,
      c.estimatedCostUsd ?? "N/A",
      c.failureCategory ?? "",
      c.failureDescription ?? ""
    ]
      .map(escapeCsvCell)
      .join(",")
  );

  return [header, ...rows].join("\n");
}

export function generateMarkdownReport(report: EvalRunReport): string {
  const { manifest: m, summary: s } = report;
  const label = m.mode === "live" ? "LIVE MODEL EVALUATION" : "DETERMINISTIC REGRESSION";
  const lines = [
    `# Twiggy Genie Evaluation Report — ${label}`,
    "",
    `- **Run ID**: \`${m.runId}\``,
    `- **Mode**: \`${m.mode}\``,
    `- **Provider / Model**: \`${m.provider}\` / \`${m.model}\``,
    `- **Dataset Checksum**: \`${m.datasetChecksum.slice(0, 16)}...\``,
    `- **Status**: \`${m.status}\``,
    `- **Started**: ${m.startedAt}`,
    `- **Finished**: ${m.finishedAt ?? "In Progress"}`,
    "",
    "## Summary Metrics",
    "",
    "| Metric | Value |",
    "| --- | --- |",
    `| Selected Official Intents | ${s.selected} |`,
    `| Executed Intents | ${s.executed} |`,
    `| Passed | ${s.passed} |`,
    `| Failed | ${s.failed} |`,
    `| Blocked (Quota/Config) | ${s.blocked} |`,
    `| Task Success Rate (Executed) | ${s.taskSuccessRate !== null ? `${s.taskSuccessRate}%` : "N/A"} |`,
    `| Full Dataset Coverage (${m.datasetSize}) | ${s.executionCoverageRate}% |`,
    `| Constraint Violations | ${s.constraintViolations} |`,
    `| Average Tool Calls | ${s.averageToolCalls ?? "N/A"} |`,
    `| Average Latency | ${s.averageLatencyMs !== null ? `${s.averageLatencyMs} ms` : "N/A"} |`,
    `| Median / P95 Latency | ${s.medianLatencyMs ?? "N/A"} ms / ${s.p95LatencyMs ?? "N/A"} ms |`,
    `| Total Tokens (In / Out) | ${s.totalTokens} (${s.totalInputTokens} / ${s.totalOutputTokens}) |`,
    `| Estimated Cost USD | ${s.estimatedCostUsd !== null ? `$${s.estimatedCostUsd}` : "N/A"} |`,
    "",
    "## Case Breakdown",
    "",
    "| ID | Category | Status | Tools | Latency | Failure |",
    "| --- | --- | --- | --- | --- | --- |",
    ...report.cases.map(
      (c) =>
        `| ${c.intentId} | ${c.category} | ${c.status} | ${c.toolCalls} | ${c.latencyMs} ms | ${escapeHtml(c.failureDescription ?? "-")} |`
    )
  ];
  return lines.join("\n");
}

export function generateHtmlDashboard(report: EvalRunReport): string {
  const { manifest: m, summary: s } = report;
  const modeBanner =
    m.mode === "live" ? "LIVE MODEL EVALUATION" : "DETERMINISTIC REGRESSION";
  const rowsHtml = report.cases
    .map(
      (c) => `<tr data-cat="${escapeHtml(c.category)}" data-status="${escapeHtml(c.status)}">
        <td>#${c.intentId}</td>
        <td>${escapeHtml(c.category)}</td>
        <td><span class="badge ${c.status === "PASS" ? "pass" : c.status === "FAIL" ? "fail" : "blocked"}">${escapeHtml(c.status)}</span></td>
        <td>${c.toolCalls}</td>
        <td>${c.latencyMs} ms</td>
        <td>${escapeHtml(c.userMessage)}</td>
        <td>${escapeHtml(c.actualSummary)}</td>
      </tr>`
    )
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Twiggy Genie Evaluation Dashboard (${escapeHtml(m.runId)})</title>
<style>
  body { font-family: Inter, system-ui, sans-serif; background: #FFF9F5; color: #1F2937; margin: 0; padding: 24px; }
  .wrap { max-width: 1200px; margin: 0 auto; display: grid; gap: 20px; }
  .banner { background: #FF6B35; color: #fff; padding: 14px 20px; border-radius: 14px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }
  .card { background: #fff; border: 1px solid #E5E7EB; border-radius: 12px; padding: 14px; }
  .card .k { font-size: 12px; color: #6B7280; text-transform: uppercase; }
  .card .v { font-size: 24px; font-weight: 700; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #E5E7EB; border-radius: 12px; overflow: hidden; }
  th, td { padding: 10px 12px; border-bottom: 1px solid #E5E7EB; text-align: left; font-size: 13px; vertical-align: top; }
  th { background: #FFF2EC; font-weight: 600; }
  .badge { padding: 3px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; }
  .badge.pass { background: #DCFCE7; color: #15803D; }
  .badge.fail { background: #FEE2E2; color: #DC2626; }
  .badge.blocked { background: #FEF3C7; color: #B45309; }
</style>
</head>
<body>
<div class="wrap">
  <div class="banner">
    <div><strong>Twiggy Genie — ${modeBanner}</strong><div style="font-size:12px;opacity:.9">Run ${escapeHtml(m.runId)} · ${escapeHtml(m.provider)}/${escapeHtml(m.model)}</div></div>
    <div>Coverage: ${s.executionCoverageRate}% (${s.executed}/${m.datasetSize})</div>
  </div>
  <div class="cards">
    <div class="card"><div class="k">Passed / Executed</div><div class="v">${s.passed} / ${s.executed}</div></div>
    <div class="card"><div class="k">Task Success Rate</div><div class="v">${s.taskSuccessRate !== null ? `${s.taskSuccessRate}%` : "N/A"}</div></div>
    <div class="card"><div class="k">Constraint Violations</div><div class="v">${s.constraintViolations}</div></div>
    <div class="card"><div class="k">Avg Tool Calls</div><div class="v">${s.averageToolCalls ?? "N/A"}</div></div>
    <div class="card"><div class="k">Avg Latency</div><div class="v">${s.averageLatencyMs !== null ? `${s.averageLatencyMs} ms` : "N/A"}</div></div>
    <div class="card"><div class="k">Estimated Cost</div><div class="v">${s.estimatedCostUsd !== null ? `$${s.estimatedCostUsd}` : "N/A"}</div></div>
  </div>
  <table>
    <thead><tr><th>ID</th><th>Category</th><th>Status</th><th>Tools</th><th>Latency</th><th>Request</th><th>Outcome</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</div>
</body>
</html>`;
}

export function writeAllEvaluationReports(runDir: string, report: EvalRunReport): void {
  const sanitizedReport = JSON.parse(sanitizeTokenStrings(JSON.stringify(report))) as EvalRunReport;
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, "results.json"), JSON.stringify(sanitizedReport, null, 2), "utf8");
  fs.writeFileSync(path.join(runDir, "results.csv"), generateCsvReport(sanitizedReport), "utf8");
  fs.writeFileSync(path.join(runDir, "summary.md"), generateMarkdownReport(sanitizedReport), "utf8");
  fs.writeFileSync(path.join(runDir, "dashboard.html"), generateHtmlDashboard(sanitizedReport), "utf8");
}
