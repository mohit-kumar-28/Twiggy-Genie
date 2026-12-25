import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { AppError } from "../../utils/errors.js";

export interface McpToolInvocationResult {
  isError: boolean;
  structuredContent: Record<string, unknown>;
  text: string;
  durationMs: number;
}

/**
 * Connects to the trusted configured `/mcp` endpoint using the official MCP SDK
 * StreamableHTTPClientTransport and a short-lived user-bound bearer token.
 */
export class AgentMcpClient {
  private readonly client: Client;
  private readonly transport: StreamableHTTPClientTransport;
  private connected = false;

  constructor(mcpBaseUrl: string, rawBearerToken: string) {
    // Only allow http/https URLs to trusted configured endpoints
    const parsedUrl = new URL(mcpBaseUrl);
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      throw new AppError(500, "MCP_CONFIG_ERROR", "Invalid MCP endpoint protocol.");
    }

    this.client = new Client({
      name: "twiggy-genie-agent",
      version: "0.1.0"
    });
    this.transport = new StreamableHTTPClientTransport(parsedUrl, {
      requestInit: {
        headers: {
          Authorization: `Bearer ${rawBearerToken}`
        }
      }
    });
  }

  async connect(): Promise<void> {
    if (this.connected) return;
    try {
      await this.client.connect(this.transport);
      this.connected = true;
    } catch {
      throw new AppError(
        503,
        "MCP_UNAVAILABLE",
        "Genie could not connect to the commerce MCP server."
      );
    }
  }

  async callTool(
    name: string,
    args: Record<string, unknown>
  ): Promise<McpToolInvocationResult> {
    await this.connect();
    const t0 = performance.now();
    const res = await this.client.callTool({ name, arguments: args });
    const durationMs = Math.max(1, Math.round(performance.now() - t0));

    const text =
      Array.isArray(res.content) && res.content[0]?.type === "text"
        ? String(res.content[0].text ?? "")
        : "";
    const structuredContent = (res.structuredContent ?? {}) as Record<string, unknown>;

    return {
      isError: Boolean(res.isError),
      structuredContent,
      text,
      durationMs
    };
  }

  async close(): Promise<void> {
    await this.transport.close().catch(() => {});
    this.connected = false;
  }
}
