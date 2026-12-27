import { useState } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Loader2,
  XCircle
} from "lucide-react";
import type { LiveToolItem } from "../../hooks/useGenieChat";

interface ToolActivityProps {
  items: LiveToolItem[];
}

const TOOL_LABELS: Record<string, string> = {
  search_restaurants: "Finding matching restaurants",
  get_menu: "Checking available dishes",
  add_to_cart: "Updating your cart",
  view_cart: "Reviewing your cart",
  preview_order: "Preparing your order preview",
  place_order: "Confirming your order",
  track_order: "Checking order status",
  cancel_order: "Cancelling order"
};

function isPolicyRejectionItem(item: LiveToolItem): boolean {
  if (item.status === "rejected") return true;
  if (item.status !== "error") return false;
  return Boolean(
    (item.errorCode && /BUDGET|ALLERGEN|DIET|CLOSED|CONFLICT|UNAVAILABLE|CONFIRMATION/i.test(item.errorCode)) ||
      (item.summary && /BUDGET|ALLERGEN|DIET|CLOSED|CONFLICT|UNAVAILABLE|CONFIRMATION/i.test(item.summary))
  );
}

function summarizeToolActivity(items: LiveToolItem[]): string {
  const running = items.find((i) => i.status === "running");
  if (running) {
    return running.label || TOOL_LABELS[running.toolName] || "Checking kitchen availability…";
  }

  const okItems = items.filter((i) => i.status === "success");
  const rejectedItems = items.filter((i) => isPolicyRejectionItem(i));
  const cancelledCount = items.filter((i) => i.status === "cancelled").length;
  const timedOutCount = items.filter((i) => i.status === "timed_out").length;
  const failedItems = items.filter(
    (i) => i.status === "error" && !isPolicyRejectionItem(i)
  );

  const okCount = okItems.length;
  const rejectedCount = rejectedItems.length;
  const errCount = failedItems.length + timedOutCount;

  if (items.length === 1) {
    const only = items[0];
    if (only.status === "success") {
      if (only.toolName === "search_restaurants") return "Found matching restaurants";
      if (only.toolName === "get_menu") return "Loaded kitchen menu";
      if (only.toolName === "add_to_cart") return "Updated your cart";
      if (only.toolName === "preview_order") return "Prepared order preview";
      if (only.toolName === "place_order") return "Order placed";
      if (only.toolName === "track_order") return "Checked delivery status";
      if (only.toolName === "cancel_order") return "Prepared cancellation";
      return "1 step completed";
    }
    if (isPolicyRejectionItem(only)) {
      if (/CLOSED|UNAVAILABLE/i.test(`${only.errorCode ?? ""} ${only.summary ?? ""}`)) {
        return "Item unavailable";
      }
      return "Blocked by safety or budget rule";
    }
    if (only.status === "timed_out") return "Request timed out";
    if (only.status === "cancelled") return "Action cancelled";
    if (only.toolName === "search_restaurants") return "Restaurant search unsuccessful";
    return "Step could not complete";
  }

  const parts: string[] = [];
  if (okCount > 0) parts.push(`${okCount} step${okCount === 1 ? "" : "s"} completed`);
  if (rejectedCount > 0) parts.push(`${rejectedCount} blocked by policy`);
  if (cancelledCount > 0) parts.push(`${cancelledCount} cancelled`);
  if (errCount > 0) parts.push(`${errCount} unsuccessful`);
  return parts.join(" · ") || "Activity recorded";
}

function getRowStatusLabel(item: LiveToolItem): string {
  if (item.status === "running") {
    return item.label || TOOL_LABELS[item.toolName] || "Checking…";
  }
  if (item.status === "success") {
    return item.label || TOOL_LABELS[item.toolName] || item.toolName;
  }
  if (isPolicyRejectionItem(item)) {
    return /CLOSED|UNAVAILABLE/i.test(`${item.errorCode ?? ""} ${item.summary ?? ""}`)
      ? "Item unavailable"
      : `${item.label || item.toolName} (protected by your preferences)`;
  }
  if (item.status === "timed_out") return `${item.label || item.toolName} timed out`;
  if (item.status === "cancelled") return `${item.label || item.toolName} cancelled`;
  if (item.toolName === "search_restaurants") return "Restaurant search unsuccessful";
  return `${item.label || item.toolName} unsuccessful`;
}

export function ToolActivity({ items }: ToolActivityProps) {
  const [expanded, setExpanded] = useState(false);
  if (items.length === 0) return null;

  const hasError = items.some(
    (i) => (i.status === "error" && !isPolicyRejectionItem(i)) || i.status === "timed_out"
  );
  const hasRejection = items.some((i) => isPolicyRejectionItem(i));

  return (
    <div
      className={`tool-activity-box ${
        hasError
          ? "tool-activity-has-error"
          : hasRejection
            ? "tool-activity-has-warning"
            : ""
      }`}
      data-testid="tool-activity"
    >
      <button
        type="button"
        className="tool-activity-toggle"
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
      >
        <span style={{ display: "inline-flex", alignItems: "center" }}>
          {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </span>
        <span data-testid="tool-activity-summary">{summarizeToolActivity(items)}</span>
      </button>

      <ul className="tool-trace-list">
        {items.map((item, idx) => {
          const policyRejected = isPolicyRejectionItem(item);
          const rowLabel = getRowStatusLabel(item);

          return (
            <li
              key={`${item.toolName}-${idx}`}
              className="tool-trace-row"
              data-tool-status={policyRejected ? "rejected" : item.status}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem", minWidth: 0 }}>
                {item.status === "running" ? (
                  <Loader2 size={14} className="spin" aria-hidden="true" />
                ) : item.status === "success" ? (
                  <CheckCircle2 size={14} style={{ color: "var(--color-success)", flexShrink: 0 }} aria-hidden="true" />
                ) : policyRejected ? (
                  <AlertTriangle size={14} style={{ color: "var(--color-warning)", flexShrink: 0 }} aria-hidden="true" />
                ) : item.status === "cancelled" ? (
                  <Ban size={14} style={{ color: "var(--color-text-muted)", flexShrink: 0 }} aria-hidden="true" />
                ) : item.status === "timed_out" ? (
                  <Clock size={14} style={{ color: "var(--color-warning)", flexShrink: 0 }} aria-hidden="true" />
                ) : (
                  <XCircle size={14} style={{ color: "var(--color-error)", flexShrink: 0 }} aria-hidden="true" />
                )}
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {rowLabel}
                </span>
              </span>
              {typeof item.durationMs === "number" && item.status !== "running" && (
                <span className="muted" style={{ fontSize: "0.74rem", flexShrink: 0 }}>
                  {item.durationMs} ms
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {expanded && (
        <div className="tool-trace-details">
          {items.map((item, idx) => (
            <div key={`detail-${idx}`} className="muted" style={{ fontSize: "0.76rem" }}>
              <strong>{item.label || item.toolName}:</strong>{" "}
              {item.summary && !/token|confirmation_id|password/i.test(item.summary)
                ? item.summary.slice(0, 120)
                : item.status}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
