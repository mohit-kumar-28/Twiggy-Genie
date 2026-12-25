import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { MCP_TOOL_NAMES } from "@twiggy-genie/shared";
import { createApp } from "../app.js";
import { prisma } from "../db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

async function isReachable(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: "GET" });
    return res.status > 0;
  } catch {
    return false;
  }
}

async function main() {
  const configuredMcpUrl = process.env.MCP_BASE_URL ?? "http://localhost:4000/mcp";
  const configuredEvalUrl = process.env.EVAL_TOKEN_URL ?? "http://localhost:4000/api/eval/token";
  const healthUrl = configuredMcpUrl.replace(/\/mcp\/?$/, "/health");

  let ephemeralServer: http.Server | null = null;
  let mcpUrl = configuredMcpUrl;
  let evalUrl = configuredEvalUrl;

  if (!(await isReachable(healthUrl))) {
    const app = createApp({ prisma });
    ephemeralServer = http.createServer(app);
    await new Promise<void>((resolve) => ephemeralServer!.listen(0, "127.0.0.1", resolve));
    const port = (ephemeralServer.address() as { port: number }).port;
    mcpUrl = `http://127.0.0.1:${port}/mcp`;
    evalUrl = `http://127.0.0.1:${port}/api/eval/token`;
  }

  const client = new Client({ name: "twiggy-genie-smoke-client", version: "0.1.0" });
  let transport: StreamableHTTPClientTransport | null = null;

  try {
    const tokenRes = await fetch(evalUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 500
      })
    });
    if (!tokenRes.ok) {
      throw new Error(`Failed to obtain eval token: HTTP ${tokenRes.status}`);
    }
    const { token } = (await tokenRes.json()) as { token: string };
    if (!token) throw new Error("Eval token missing in response.");

    transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    });

    await client.connect(transport);
    const serverInfo = client.getServerVersion();
    const toolsResult = await client.listTools();
    const discoveredNames = toolsResult.tools.map((t) => t.name);

    for (const required of MCP_TOOL_NAMES) {
      if (!discoveredNames.includes(required)) {
        throw new Error(`Missing mandatory MCP tool: ${required}`);
      }
    }

    const searchResult = await client.callTool({
      name: "search_restaurants",
      arguments: { city: "Bengaluru", limit: 3 }
    });
    const searchStructured = searchResult.structuredContent as {
      success: boolean;
      restaurants: Array<{ restaurant_id: string; name: string }>;
    };
    if (!searchStructured?.success) {
      throw new Error("search_restaurants did not return success=true");
    }

    const firstRestaurantId = searchStructured.restaurants[0]?.restaurant_id ?? "R001";
    const menuResult = await client.callTool({
      name: "get_menu",
      arguments: { restaurant_id: firstRestaurantId, limit: 5 }
    });
    const menuStructured = menuResult.structuredContent as {
      success: boolean;
      dishes: unknown[];
    };
    if (!menuStructured?.success) {
      throw new Error("get_menu did not return success=true");
    }

    console.log(
      JSON.stringify(
        {
          status: "ok",
          endpoint: mcpUrl,
          server: serverInfo,
          toolsCount: discoveredNames.length,
          tools: discoveredNames,
          restaurantsReturned: searchStructured.restaurants.length,
          menuDishesReturned: menuStructured.dishes.length
        },
        null,
        2
      )
    );
  } finally {
    if (transport) {
      await transport.close().catch(() => {});
    }
    if (ephemeralServer) {
      await new Promise<void>((resolve) => ephemeralServer!.close(() => resolve()));
    }
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
