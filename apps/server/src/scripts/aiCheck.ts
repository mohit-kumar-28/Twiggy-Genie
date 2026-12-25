import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { tool } from "ai";
import { z } from "zod";
import { getAgentConfig } from "../agent/agent.config.js";
import {
  classifyProviderError,
  createLlmProvider,
  isProviderCredentialConfigured
} from "../agent/providers/providerFactory.js";

async function main() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(__dirname, "../../../..");
  dotenv.config({ path: path.join(repoRoot, ".env") });

  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run") || process.env.npm_config_dry_run === "true";
  const providerArg =
    args.find((a) => a.startsWith("--provider="))?.split("=")[1] ??
    process.env.npm_config_provider;
  const modelArg =
    args.find((a) => a.startsWith("--model="))?.split("=")[1] ??
    process.env.npm_config_model;

  const env = { ...process.env };
  if (providerArg) env.AI_PROVIDER = providerArg;
  if (modelArg) env.AI_MODEL = modelArg;

  const config = getAgentConfig(env);
  const configured = isProviderCredentialConfigured(config);

  console.log("=== Twiggy Genie AI Provider Check ===");
  console.log(`Selected provider:      ${config.provider}`);
  console.log(`Configured model:       ${config.model}`);
  console.log(`Credential configured:  ${configured ? "yes" : "no"}`);
  console.log(`SDK tool-calling ready: yes (@ai-sdk/* + ai)`);
  console.log(`SDK streaming ready:    yes (streamText)`);

  if (dryRun) {
    console.log("Dry-run mode: skipped live provider connectivity probe.");
    return;
  }

  if (!configured) {
    console.log("Connectivity status:    SKIPPED (missing provider credential)");
    process.exitCode = 1;
    return;
  }

  try {
    const provider = createLlmProvider(config);
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 15_000);
    try {
      const res = await provider.generate({
        system: "Reply with OK.",
        messages: [{ role: "user", content: "Ping" }],
        tools: {
          ping_check: tool({
            description: "Health ping tool",
            inputSchema: z.object({ ok: z.boolean() }),
            execute: async ({ ok }) => ({ ok })
          })
        },
        abortSignal: ac.signal
      });
      console.log(`Connectivity status:    OK (requests=${res.modelRequests}, in=${res.inputTokens ?? "n/a"}, out=${res.outputTokens ?? "n/a"})`);
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    const classified = classifyProviderError(err);
    console.log(`Connectivity status:    FAILED (${classified.code}: ${classified.message})`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("ai:check failed:", err);
  process.exit(1);
});
