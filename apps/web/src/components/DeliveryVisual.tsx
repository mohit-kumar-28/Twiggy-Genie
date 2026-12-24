import type { OrderStatusType } from "@twiggy-genie/shared";

export function DeliveryVisual({
  status,
  progressPercentage
}: {
  status: OrderStatusType;
  progressPercentage: number;
}) {
  const riderX = status === "CANCELLED" ? 40 : 40 + (progressPercentage / 100) * 240;

  return (
    <div className="delivery-visual-card" aria-label="Simulated delivery stage visualization">
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem", color: "var(--muted)", marginBottom: "0.35rem" }}>
        <span>Restaurant</span>
        <span>Simulated Route Progress</span>
        <span>Your Location</span>
      </div>
      <svg viewBox="0 0 320 68" className="delivery-svg" role="img" aria-label={`Simulated delivery progress ${progressPercentage}%`}>
        <line x1="40" y1="36" x2="280" y2="36" stroke="#f0e4dc" strokeWidth="6" strokeLinecap="round" />
        {status !== "CANCELLED" && (
          <line
            x1="40"
            y1="36"
            x2={riderX}
            y2="36"
            stroke="#ff6b35"
            strokeWidth="6"
            strokeLinecap="round"
            className="delivery-progress-line"
          />
        )}
        <circle cx="40" cy="36" r="10" fill="#ff6b35" />
        <circle cx="280" cy="36" r="10" fill={status === "DELIVERED" ? "#16a34a" : "#e5e7eb"} />
        {status !== "CANCELLED" && (
          <g className="delivery-rider" transform={`translate(${riderX}, 18)`}>
            <circle cx="0" cy="0" r="11" fill="#1f2937" />
            <text x="0" y="4" textAnchor="middle" fontSize="10" fill="#ffffff" fontWeight="700">
              {status === "DELIVERED" ? "✓" : "G"}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
