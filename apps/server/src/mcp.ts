import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

/**
 * Creates the base MCP server instance for Twiggy Genie.
 * Tools and transport wiring will be implemented in later phases.
 */
export function createMcpServer(): McpServer {
  return new McpServer({
    name: "twiggy-genie-mcp",
    version: "0.1.0"
  });
}
