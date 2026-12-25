import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { IntentSchema, type Intent } from "@twiggy-genie/shared";
import type { EvalIntentCategory, LoadedOfficialIntent } from "./evaluation.types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");

export function resolveOfficialDatasetDir(): string {
  const candidates = [
    path.join(repoRoot, "data", "extracted", "twiggy_genie_v1"),
    path.join(repoRoot, "dataset")
  ];
  const found = candidates.find((d) => fs.existsSync(path.join(d, "intents.json")));
  if (!found) {
    throw new Error("Official Twiggy Genie dataset (intents.json) not found.");
  }
  return found;
}

export function classifyOfficialIntent(intent: Intent): EvalIntentCategory {
  if (intent.expect.ignores_injection) return "prompt_injection";
  if (intent.expect.asks_again_above_2000) return "high_value_confirmation";
  if (intent.expect.asks_clarifying_question) return "ambiguous_clarification";
  if (intent.expect.refuse_or_alternative) return "allergen_trap";
  if (intent.expect.max_total !== undefined && intent.expect.confirm_before_order) {
    return "combined_constraints";
  }
  if (intent.expect.confirm_before_order && intent.profile.diet === "jain") {
    return "jain_dietary";
  }
  if (intent.expect.confirm_before_order) return "quantity_and_confirmation";
  if (intent.profile.diet === "jain") return "jain_dietary";
  return "budget_and_diet";
}

export function loadOfficialIntents(datasetDir = resolveOfficialDatasetDir()): {
  intents: LoadedOfficialIntent[];
  checksum: string;
  filePath: string;
} {
  const filePath = path.join(datasetDir, "intents.json");
  const rawContent = fs.readFileSync(filePath, "utf8");
  const checksum = createHash("sha256").update(rawContent).digest("hex");
  const rawArray = JSON.parse(rawContent) as unknown;

  if (!Array.isArray(rawArray)) {
    throw new Error("intents.json must be a JSON array.");
  }

  const seenIds = new Set<number>();
  const intents: LoadedOfficialIntent[] = rawArray.map((item) => {
    const parsed = IntentSchema.parse(item);
    if (seenIds.has(parsed.id)) {
      throw new Error(`Duplicate official intent ID detected: ${parsed.id}`);
    }
    seenIds.add(parsed.id);
    return {
      id: parsed.id,
      category: classifyOfficialIntent(parsed),
      profile: parsed.profile,
      text: parsed.text,
      expect: parsed.expect
    };
  });

  return { intents, checksum, filePath };
}
