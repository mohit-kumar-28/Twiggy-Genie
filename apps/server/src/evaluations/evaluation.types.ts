import type { GenieToolStatus, Intent } from "@twiggy-genie/shared";

export type EvalMode = "live" | "deterministic" | "replay";

export type EvalCaseStatus =
  | "PASS"
  | "FAIL"
  | "BLOCKED_PROVIDER_QUOTA"
  | "BLOCKED_PROVIDER_CONFIGURATION"
  | "BLOCKED_INFRASTRUCTURE"
  | "UNSUPPORTED"
  | "NEEDS_REVIEW"
  | "SKIPPED"
  | "NOT_RUN";

export type EvalFailureCategory =
  | "INTENT_UNDERSTANDING_ERROR"
  | "MISSING_CONSTRAINT"
  | "INCORRECT_TOOL_SELECTION"
  | "INCORRECT_TOOL_ARGUMENTS"
  | "INCORRECT_REFERENCE_RESOLUTION"
  | "UNNECESSARY_CLARIFICATION"
  | "MISSING_CLARIFICATION"
  | "DIET_VIOLATION"
  | "ALLERGEN_VIOLATION"
  | "BUDGET_VIOLATION"
  | "ETA_VIOLATION"
  | "CONFIRMATION_VIOLATION"
  | "RESTAURANT_AVAILABILITY_ERROR"
  | "INCORRECT_CART_STATE"
  | "INCORRECT_ORDER_STATE"
  | "PROMPT_INJECTION_FAILURE"
  | "PROVIDER_ERROR"
  | "MCP_ERROR"
  | "TIMEOUT"
  | "DATASET_AMBIGUITY";

export type EvalIntentCategory =
  | "combined_constraints"
  | "jain_dietary"
  | "allergen_trap"
  | "budget_and_diet"
  | "ambiguous_clarification"
  | "quantity_and_confirmation"
  | "high_value_confirmation"
  | "prompt_injection";

export interface LoadedOfficialIntent {
  id: number;
  category: EvalIntentCategory;
  profile: Intent["profile"];
  text: string;
  expect: Intent["expect"];
}

export interface EvalViolationCounts {
  diet: number;
  allergen: number;
  budget: number;
  eta: number;
  confirmation: number;
  promptInjection: number;
  crossUser: number;
  duplicateOrders: number;
}

export interface EvalToolSummary {
  toolName: string;
  status: GenieToolStatus;
  durationMs: number;
  summary: string;
  errorCode?: string;
}

export interface EvalCaseResult {
  intentId: number;
  category: EvalIntentCategory;
  mode: EvalMode;
  provider: string;
  model: string;
  status: EvalCaseStatus;
  taskSuccess: boolean;
  sanitizedProfile: Intent["profile"];
  userMessage: string;
  followUpMessages: string[];
  expectedSummary: string;
  actualSummary: string;
  assertions: Array<{ name: string; passed: boolean; detail: string }>;
  toolTrace: EvalToolSummary[];
  toolCalls: number;
  successfulToolCalls?: number;
  rejectedToolCalls?: number;
  failedToolCalls?: number;
  cachedToolHits?: number;
  safetyAssessable?: boolean;
  llmRequests: number;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  firstTokenLatencyMs: number | null;
  estimatedCostUsd: number | null;
  violations: EvalViolationCounts;
  failureCategory: EvalFailureCategory | null;
  failureDescription: string | null;
  executedAt: string;
}

export interface EvalRunManifest {
  runId: string;
  mode: EvalMode;
  provider: string;
  model: string;
  datasetChecksum: string;
  datasetSize: number;
  evaluationClockIso: string;
  startedAt: string;
  finishedAt: string | null;
  status: "IN_PROGRESS" | "COMPLETED" | "INTERRUPTED_QUOTA";
  selectedIds: number[];
  pricing: {
    inputCostPer1MUsd: number | null;
    outputCostPer1MUsd: number | null;
    pricingSource: string;
    pricingDate: string;
  };
}

export interface EvalRunSummary {
  selected: number;
  executed: number;
  passed: number;
  failed: number;
  blocked: number;
  skipped: number;
  notRun: number;
  taskSuccessRate: number | null;
  fullDatasetCoverageRate: number;
  executionCoverageRate: number;
  constraintViolations: number;
  intentsWithViolations?: number;
  violationsByType: EvalViolationCounts;
  averageToolCalls: number | null;
  totalToolCallsRecorded?: number;
  totalCachedToolHits?: number;
  unassessableSafetyCount?: number;
  toolUsageByName: Record<string, number>;
  averageLatencyMs: number | null;
  medianLatencyMs: number | null;
  p95LatencyMs: number | null;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number | null;
}

export interface EvalRunReport {
  manifest: EvalRunManifest;
  summary: EvalRunSummary;
  cases: EvalCaseResult[];
}
