import http from "node:http";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { getAgentConfig } from "../agent/agent.config.js";
import { runGenieChatTurn } from "../agent/execution/agentRunner.js";
import { createApp } from "../app.js";
import { prisma } from "../db.js";
import { issueEvalToken } from "../modules/eval/eval.service.js";
import { hashToken } from "../security/tokenHash.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

async function main() {
  const app = createApp({ prisma });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  const config = getAgentConfig({
    ...process.env,
    MCP_BASE_URL: `http://127.0.0.1:${port}/mcp`
  });

  const { token } = await issueEvalToken(prisma, {
    diet: "veg",
    allergens: ["peanut"],
    city: "Bengaluru",
    budget: 500
  });
  const tokenRec = await prisma.apiToken.findUniqueOrThrow({
    where: { tokenHash: hashToken(token) },
    select: { userId: true }
  });

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  let conversationId: string | undefined;

  console.log("Twiggy Genie Terminal Chat (type 'exit' to quit)");
  try {
    while (true) {
      const input = (await rl.question("\nYou: ")).trim();
      if (!input || input.toLowerCase() === "exit") break;

      const res = await runGenieChatTurn(
        { prisma, config },
        tokenRec.userId,
        { conversationId, message: input }
      );
      conversationId = res.conversationId;

      console.log(`\nGenie [${res.state}]: ${res.message.content}`);
      if (res.toolTrace.length > 0) {
        console.log("Tools:", res.toolTrace.map((t) => `${t.toolName} (${t.durationMs}ms)`).join(", "));
      }
      console.log(
        `Usage: model=${res.usage.model}, in=${res.usage.inputTokens ?? "n/a"}, out=${res.usage.outputTokens ?? "n/a"}, latency=${res.usage.latencyMs}ms`
      );
    }
  } finally {
    rl.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
