import { useCallback, useEffect, useState } from "react";
import {
  HealthResponseSchema,
  SIX_CITIES,
  type HealthResponse
} from "@twiggy-genie/shared";

type ConnectionState =
  | { kind: "loading" }
  | { kind: "connected"; data: HealthResponse }
  | { kind: "error"; message: string };

export function App() {
  const [state, setState] = useState<ConnectionState>({ kind: "loading" });
  const [refreshing, setRefreshing] = useState(false);

  const checkHealth = useCallback(async () => {
    setRefreshing(true);
    try {
      const response = await fetch("/health");
      const json: unknown = await response.json();
      const parsed = HealthResponseSchema.parse(json);
      setState({ kind: "connected", data: parsed });
    } catch (err) {
      setState({
        kind: "error",
        message: err instanceof Error ? err.message : "Failed to reach API"
      });
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  const badgeClass =
    state.kind === "loading"
      ? "loading"
      : state.kind === "error"
        ? "error"
        : state.data.status;

  const badgeLabel =
    state.kind === "loading"
      ? "Checking API..."
      : state.kind === "error"
        ? "API Unreachable"
        : state.data.status === "ok"
          ? "API & DB Connected"
          : "API Degraded (DB Offline)";

  return (
    <main className="shell">
      <header className="header">
        <div className="brand">
          <h1>Twiggy Genie</h1>
          <p>Six-city food delivery commerce API, MCP server &amp; ordering assistant</p>
        </div>
        <span className={`badge ${badgeClass}`} role="status" data-testid="health-badge">
          {badgeLabel}
        </span>
      </header>

      <section className="grid">
        <article className="card">
          <h2>API Connectivity</h2>
          {state.kind === "loading" && <p>Contacting <code>GET /health</code>...</p>}
          {state.kind === "error" && (
            <p role="alert">Error: {state.message}</p>
          )}
          {state.kind === "connected" && (
            <dl className="kv">
              <dt>Service</dt>
              <dd>{state.data.service}</dd>
              <dt>Status</dt>
              <dd>{state.data.status}</dd>
              <dt>Database</dt>
              <dd>
                {state.data.database.status}
                {state.data.database.latencyMs !== undefined
                  ? ` (${state.data.database.latencyMs} ms)`
                  : ""}
              </dd>
              <dt>Last Checked</dt>
              <dd>{new Date(state.data.timestamp).toLocaleTimeString()}</dd>
            </dl>
          )}
          <div className="actions">
            <button type="button" onClick={() => void checkHealth()} disabled={refreshing}>
              {refreshing ? "Checking..." : "Refresh Health"}
            </button>
          </div>
        </article>

        <article className="card">
          <h2>Active Cities</h2>
          <ul className="pills">
            {(state.kind === "connected" ? state.data.cities : [...SIX_CITIES]).map((city) => (
              <li key={city} className="pill">
                {city}
              </li>
            ))}
          </ul>
        </article>

        <article className="card">
          <h2>Reserved Endpoints</h2>
          <ul className="pills">
            {(state.kind === "connected"
              ? state.data.reservedEndpoints
              : ["POST /api/eval/token", "/mcp"]
            ).map((endpoint) => (
              <li key={endpoint} className="pill">
                <code>{endpoint}</code>
              </li>
            ))}
          </ul>
        </article>
      </section>
    </main>
  );
}
