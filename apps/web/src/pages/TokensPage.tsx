import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Check, Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { api, ApiClientError, type TokenMetadata } from "../lib/api";

export function TokensPage() {
  const [tokens, setTokens] = useState<TokenMetadata[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [generatedToken, setGeneratedToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);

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
    <div className="narrow">
      <div style={{ marginBottom: "1.25rem" }}>
        <h1 style={{ margin: 0, fontSize: "1.5rem" }}>Personal MCP Bearer Tokens</h1>
        <p className="muted" style={{ marginTop: "0.35rem" }}>
          Generate personal bearer tokens to connect external MCP clients (such as Claude Desktop)
          to your Twiggy Genie account. Remote MCP ordering tools are scheduled for Phase 8.
        </p>
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: "1rem" }}>
          {error}
        </div>
      )}

      <div className="card" style={{ marginBottom: "1.25rem" }}>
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
            placeholder="e.g. Claude Desktop"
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
