import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Check, Copy, KeyRound, PlugZap, Plus, Trash2, Wrench } from "lucide-react";
import { MCP_TOOL_NAMES } from "@twiggy-genie/shared";
import { api, ApiClientError, type TokenMetadata } from "../lib/api";

const DEV_FALLBACK_MCP_URL = import.meta.env.PROD ? "" : "http://localhost:4000/mcp";

const MCP_ENDPOINT_DISPLAY =
  (import.meta.env.VITE_PUBLIC_MCP_URL
    ? String(import.meta.env.VITE_PUBLIC_MCP_URL).trim()
    : "") ||
  (import.meta.env.VITE_API_BASE_URL
    ? `${String(import.meta.env.VITE_API_BASE_URL).replace(/\/+$/, "")}/mcp`
    : typeof window !== "undefined" && import.meta.env.PROD
      ? `${window.location.origin}/mcp`
      : DEV_FALLBACK_MCP_URL);

const SAFE_CLIENT_CONFIG = JSON.stringify(
  {
    mcpServers: {
      "twiggy-genie": {
        type: "streamable-http",
        url: MCP_ENDPOINT_DISPLAY,
        headers: {
          Authorization: "Bearer <YOUR_MCP_BEARER_TOKEN>"
        }
      }
    }
  },
  null,
  2
);

export function TokensPage() {
  const [tokens, setTokens] = useState<TokenMetadata[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [generatedToken, setGeneratedToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedEndpoint, setCopiedEndpoint] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);

  const [testToken, setTestToken] = useState("");
  const [testingConn, setTestingConn] = useState(false);
  const [connResult, setConnResult] = useState<{
    ok: boolean;
    message: string;
    tools?: string[];
  } | null>(null);

  const loadTokens = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listTokens();
      setTokens(res.tokens);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to load tokens.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTokens();
  }, [loadTokens]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setGeneratedToken(null);
    setCopied(false);

    if (!name.trim()) {
      setError("Please enter a token name.");
      return;
    }

    setCreating(true);
    try {
      const res = await api.createToken({ name: name.trim() });
      setGeneratedToken(res.token);
      setTestToken(res.token);
      setName("");
      await loadTokens();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to create token.");
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = async () => {
    if (!generatedToken) return;
    await navigator.clipboard.writeText(generatedToken);
    setCopied(true);
  };

  const handleCopyEndpoint = async () => {
    await navigator.clipboard.writeText(MCP_ENDPOINT_DISPLAY);
    setCopiedEndpoint(true);
    setTimeout(() => setCopiedEndpoint(false), 2000);
  };

  const handleTestConnection = async () => {
    const bearer = testToken.trim();
    if (!bearer) {
      setConnResult({ ok: false, message: "Enter or create a bearer token to test /mcp." });
      return;
    }
    setTestingConn(true);
    setConnResult(null);
    try {
      const initRes = await fetch("/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${bearer}`
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-03-26",
            capabilities: {},
            clientInfo: { name: "twiggy-genie-settings-check", version: "0.1.0" }
          }
        })
      });
      if (!initRes.ok) {
        const errBody = (await initRes.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(errBody?.error?.message ?? `HTTP ${initRes.status}`);
      }

      const listRes = await fetch("/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${bearer}`
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/list",
          params: {}
        })
      });
      const listRaw = await listRes.text();
      const jsonLine = listRaw
        .split("\n")
        .find((l) => l.startsWith("data:"))
        ?.replace(/^data:\s*/, "") ?? listRaw;
      const parsed = JSON.parse(jsonLine) as {
        result?: { tools?: Array<{ name: string }> };
      };
      const discovered = parsed.result?.tools?.map((t) => t.name) ?? [];
      setConnResult({
        ok: true,
        message: `Connected to /mcp (${discovered.length} tools discovered).`,
        tools: discovered
      });
    } catch (err) {
      setConnResult({
        ok: false,
        message: err instanceof Error ? err.message : "MCP connection test failed."
      });
    } finally {
      setTestingConn(false);
    }
  };

  const handleRevoke = async (id: string) => {
    setError(null);
    try {
      await api.revokeToken(id);
      setConfirmRevokeId(null);
      await loadTokens();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to revoke token.");
    }
  };

  return (
    <div className="narrow" style={{ display: "grid", gap: "1.25rem", gridTemplateColumns: "minmax(0, 1fr)" }}>
      <div>
        <h1 style={{ margin: 0, fontSize: "1.5rem" }}>MCP Connection &amp; Bearer Tokens</h1>
        <p className="muted" style={{ marginTop: "0.35rem" }}>
          Connect external MCP clients (Official MCP Inspector, Cursor, or custom SDK agents) to
          your Twiggy Genie account over Streamable HTTP.
        </p>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <section className="card" data-testid="mcp-connection-card" style={{ display: "grid", gap: "0.85rem", gridTemplateColumns: "minmax(0, 1fr)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
          <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Remote MCP Endpoint</h2>
          <span className="badge-default">Streamable HTTP</span>
        </div>

        <div className="token-box">
          <code data-testid="mcp-endpoint-url">{MCP_ENDPOINT_DISPLAY}</code>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void handleCopyEndpoint()}
          >
            {copiedEndpoint ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedEndpoint ? "Copied" : "Copy Endpoint"}</span>
          </button>
        </div>

        <div>
          <strong style={{ fontSize: "0.88rem", display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
            <Wrench size={14} /> Available MCP Tools ({MCP_TOOL_NAMES.length})
          </strong>
          <div className="chip-group" style={{ marginTop: "0.5rem" }} data-testid="mcp-tools-chips">
            {MCP_TOOL_NAMES.map((tool) => (
              <span key={tool} className="tag-soft">
                {tool}
              </span>
            ))}
          </div>
        </div>

        <div style={{ minWidth: 0 }}>
          <strong style={{ fontSize: "0.88rem" }}>Example Client Configuration</strong>
          <pre
            style={{
              margin: "0.4rem 0 0",
              padding: "0.75rem",
              borderRadius: "10px",
              background: "var(--bg)",
              border: "1px solid var(--border)",
              fontSize: "0.78rem",
              overflowX: "auto"
            }}
          >
            {SAFE_CLIENT_CONFIG}
          </pre>
        </div>

        <div style={{ display: "grid", gap: "0.5rem" }}>
          <label htmlFor="mcp-test-token" style={{ fontSize: "0.88rem", fontWeight: 600 }}>
            Test Connection (in-memory only, never stored)
          </label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.6rem" }}>
            <input
              id="mcp-test-token"
              type="password"
              className="input"
              style={{ flex: "1 1 220px" }}
              value={testToken}
              onChange={(e) => setTestToken(e.target.value)}
              placeholder="Paste a personal MCP bearer token"
            />
            <button
              type="button"
              className="btn btn-secondary"
              disabled={testingConn}
              onClick={() => void handleTestConnection()}
              data-testid="mcp-test-conn-btn"
            >
              <PlugZap size={15} />
              <span>{testingConn ? "Testing..." : "Test Connection"}</span>
            </button>
          </div>
          {connResult && (
            <div
              className={`alert ${connResult.ok ? "alert-success" : "alert-error"}`}
              role="status"
              data-testid="mcp-test-conn-result"
            >
              {connResult.message}
            </div>
          )}
        </div>
      </section>

      <div className="card">
        <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>Create New Token</h2>
        <form
          onSubmit={(e) => void handleCreate(e)}
          style={{ display: "flex", flexWrap: "wrap", gap: "0.65rem" }}
        >
          <input
            aria-label="Token name"
            className="input"
            style={{ flex: "1 1 220px" }}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. MCP Inspector or Cursor"
            required
          />
          <button type="submit" className="btn btn-primary" disabled={creating}>
            <Plus size={16} />
            <span>{creating ? "Creating..." : "Create Token"}</span>
          </button>
        </form>

        {generatedToken && (
          <div style={{ marginTop: "1rem", display: "grid", gap: "0.6rem" }}>
            <div className="alert alert-info">
              <AlertTriangle size={16} />
              <span>
                Copy this token now. For your security, it will never be shown again.
              </span>
            </div>
            <div className="token-box">
              <span data-testid="generated-token-value">{generatedToken}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void handleCopy()}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                <span>{copied ? "Copied" : "Copy Token"}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>Your Tokens</h2>
        {loading ? (
          <p className="muted">Loading tokens...</p>
        ) : tokens.length === 0 ? (
          <div style={{ textAlign: "center", padding: "1rem 0" }}>
            <KeyRound size={24} color="#ff6b35" />
            <p className="muted">No personal MCP tokens created yet.</p>
          </div>
        ) : (
          <div className="card-list">
            {tokens.map((tok) => (
              <div
                key={tok.id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: "12px",
                  padding: "0.9rem 1rem",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "0.75rem"
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <strong>{tok.name ?? "MCP Token"}</strong>
                    {tok.revokedAt ? (
                      <span className="badge-revoked">Revoked</span>
                    ) : (
                      <span className="badge-default">Active</span>
                    )}
                  </div>
                  <p className="muted" style={{ margin: "0.25rem 0 0" }}>
                    Created {new Date(tok.createdAt).toLocaleDateString()} · Expires{" "}
                    {new Date(tok.expiresAt).toLocaleDateString()}
                  </p>
                </div>

                {!tok.revokedAt && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => setConfirmRevokeId(tok.id)}
                  >
                    <Trash2 size={14} />
                    <span>Revoke</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {confirmRevokeId && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="rev-tok-title">
          <div className="modal-card">
            <h2 id="rev-tok-title" style={{ marginTop: 0 }}>Revoke Token?</h2>
            <p className="muted">
              Any MCP client using this token will immediately lose access.
            </p>
            <div style={{ display: "flex", gap: "0.6rem", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmRevokeId(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => void handleRevoke(confirmRevokeId)}
              >
                Revoke Token
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
