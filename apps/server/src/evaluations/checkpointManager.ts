import fs from "node:fs";
import path from "node:path";
import type { EvalCaseResult, EvalMode, EvalRunManifest } from "./evaluation.types.js";

export interface EvalCheckpoint {
  runId: string;
  mode: EvalMode;
  model: string;
  datasetChecksum: string;
  completedIds: number[];
  updatedAt: string;
}

export class CheckpointManager {
  public readonly runDir: string;
  private readonly casesDir: string;
  private readonly manifestPath: string;
  private readonly checkpointPath: string;

  constructor(baseReportDir: string, runId: string) {
    // Prevent path traversal outside baseReportDir
    const safeRunId = runId.replace(/[^a-zA-Z0-9_-]/g, "_");
    this.runDir = path.resolve(baseReportDir, safeRunId);
    this.casesDir = path.join(this.runDir, "cases");
    this.manifestPath = path.join(this.runDir, "manifest.json");
    this.checkpointPath = path.join(this.runDir, "checkpoint.json");
  }

  initRun(manifest: EvalRunManifest): void {
    fs.mkdirSync(this.casesDir, { recursive: true });
    fs.writeFileSync(this.manifestPath, JSON.stringify(manifest, null, 2), "utf8");
    const cp: EvalCheckpoint = {
      runId: manifest.runId,
      mode: manifest.mode,
      model: manifest.model,
      datasetChecksum: manifest.datasetChecksum,
      completedIds: [],
      updatedAt: new Date().toISOString()
    };
    fs.writeFileSync(this.checkpointPath, JSON.stringify(cp, null, 2), "utf8");
  }

  saveCase(result: EvalCaseResult): void {
    fs.mkdirSync(this.casesDir, { recursive: true });
    fs.writeFileSync(
      path.join(this.casesDir, `${result.intentId}.json`),
      JSON.stringify(result, null, 2),
      "utf8"
    );
    const cp = this.loadCheckpoint();
    if (cp && !cp.completedIds.includes(result.intentId)) {
      cp.completedIds.push(result.intentId);
      cp.updatedAt = new Date().toISOString();
      fs.writeFileSync(this.checkpointPath, JSON.stringify(cp, null, 2), "utf8");
    }
  }

  updateManifest(manifest: EvalRunManifest): void {
    fs.writeFileSync(this.manifestPath, JSON.stringify(manifest, null, 2), "utf8");
  }

  loadManifest(): EvalRunManifest | null {
    if (!fs.existsSync(this.manifestPath)) return null;
    return JSON.parse(fs.readFileSync(this.manifestPath, "utf8")) as EvalRunManifest;
  }

  loadCheckpoint(): EvalCheckpoint | null {
    if (!fs.existsSync(this.checkpointPath)) return null;
    return JSON.parse(fs.readFileSync(this.checkpointPath, "utf8")) as EvalCheckpoint;
  }

  loadCompletedCases(): EvalCaseResult[] {
    if (!fs.existsSync(this.casesDir)) return [];
    return fs
      .readdirSync(this.casesDir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => JSON.parse(fs.readFileSync(path.join(this.casesDir, f), "utf8")) as EvalCaseResult)
      .sort((a, b) => a.intentId - b.intentId);
  }

  assertCompatibleForResume(expected: {
    mode: EvalMode;
    model: string;
    datasetChecksum: string;
  }): EvalRunManifest {
    const manifest = this.loadManifest();
    if (!manifest) {
      throw new Error(`No manifest found at ${this.manifestPath}`);
    }
    if (
      manifest.mode !== expected.mode ||
      manifest.model !== expected.model ||
      manifest.datasetChecksum !== expected.datasetChecksum
    ) {
      throw new Error(
        `Incompatible evaluation checkpoint: expected (${expected.mode}, ${expected.model}), found (${manifest.mode}, ${manifest.model}).`
      );
    }
    return manifest;
  }
}

export function findLatestRunId(baseReportDir: string): string | null {
  if (!fs.existsSync(baseReportDir)) return null;
  const dirs = fs
    .readdirSync(baseReportDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(baseReportDir, d.name, "manifest.json")))
    .map((d) => d.name)
    .sort()
    .reverse();
  return dirs[0] ?? null;
}
