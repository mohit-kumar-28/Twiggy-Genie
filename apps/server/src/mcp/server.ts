import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PrismaClient } from "@prisma/client";
import type { McpAuthContext } from "./context.js";
import { registerAllMcpTools } from "./toolRegistry.js";

export const MCP_SERVER_INFO = {
  name: "twiggy-genie-mcp",
  version: "0.1.0"
} as const;

export function createBaseMcpServer(): McpServer {
  return new McpServer(MCP_SERVER_INFO, {
    capabilities: {
      tools: {}
    }
  });
}

export function createAuthenticatedMcpServer(
  prisma: PrismaClient,
  auth: McpAuthContext,
  clock: () => Date = () => new Date()
): McpServer {
  const server = createBaseMcpServer();
  registerAllMcpTools(server, prisma, auth, clock);
  return server;
}
