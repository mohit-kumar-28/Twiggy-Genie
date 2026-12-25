import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, Loader2, XCircle } from "lucide-react";
import type { LiveToolItem } from "../../hooks/useGenieChat";

interface ToolActivityProps {
  items: LiveToolItem[];
}

export function ToolActivity({ items }: ToolActivityProps) {
  const [expanded, setExpanded] = useState(false);
  if (items.length === 0) return null;

  return (
    <div className="tool-activity-box" data-testid="tool-activity">
      <button
        type="button"
        className="tool-activity-toggle"
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
      >
        <span>
          {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </span>
        <span>
          {items.some((i) => i.status === "running")
            ? "Genie is checking Twiggy tools..."
            : `${items.length} tool step${items.length === 1 ? "" : "s"} completed`}
        </span>
      </button>

      <ul className="tool-trace-list">
        {items.map((item, idx) => (
          <li key={`${item.toolName}-${idx}`} className="tool-trace-row">
            <span style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
              {item.status === "running" ? (
                <Loader2 size={14} className="spin-icon" />
              ) : item.status === "success" ? (
                <CheckCircle2 size={14} color="#15803d" />
              ) : (
                <XCircle size={14} color="#dc2626" />
              )}
              <span>{item.label}</span>
            </span>
            {item.durationMs !== undefined && (
              <span className="muted" style={{ fontSize: "0.75rem" }}>
                {item.durationMs} ms
              </span>
            )}
          </li>
        ))}
      </ul>

      {expanded && (
        <div className="tool-trace-details">
          {items.map((item, idx) => (
            <div key={`detail-${idx}`} className="muted" style={{ fontSize: "0.78rem" }}>
              <strong>{item.toolName}:</strong> {item.summary || item.status}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
