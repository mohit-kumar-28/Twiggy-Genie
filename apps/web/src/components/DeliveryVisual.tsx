import type { OrderStatusType } from "@twiggy-genie/shared";

function getCurvePoint(pct: number): { x: number; y: number } {
  // Cubic Bezier route matching SVG road path: M 72 104 C 155 68, 265 132, 348 104
  const t = Math.max(0, Math.min(1, pct / 100));
  const mt = 1 - t;
  const x =
    mt * mt * mt * 72 +
    3 * mt * mt * t * 155 +
    3 * mt * t * t * 265 +
    t * t * t * 348;
  const y =
    mt * mt * mt * 104 +
    3 * mt * mt * t * 68 +
    3 * mt * t * t * 132 +
    t * t * t * 104;
  return { x, y };
}

function getStageCaption(status: OrderStatusType, safePct: number): string {
  switch (status) {
    case "PLACED":
      return "Order received — awaiting kitchen confirmation";
    case "ACCEPTED":
      return "Kitchen accepted — preparing to cook";
    case "PREPARING":
      return "Chef is cooking your meal";
    case "OUT_FOR_DELIVERY":
      return `Courier on the way (${safePct}% along route)`;
    case "DELIVERED":
      return "Delivered at your destination";
    case "CANCELLED":
      return "Delivery cancelled";
  }
}

export function DeliveryVisual({
  status,
  progressPercentage
}: {
  status: OrderStatusType;
  progressPercentage: number;
}) {
  const safePct = Math.max(0, Math.min(100, progressPercentage));
  // Keep scooter parked at the restaurant until OUT_FOR_DELIVERY / DELIVERED
  const routePct =
    status === "PLACED" || status === "ACCEPTED" || status === "PREPARING"
      ? 0
      : status === "DELIVERED"
        ? 100
        : safePct;
  const rider = getCurvePoint(routePct);
  const showSteam = status === "ACCEPTED" || status === "PREPARING";
  const isMoving = status === "OUT_FOR_DELIVERY";
  const isDelivered = status === "DELIVERED";
  const isCancelled = status === "CANCELLED";

  return (
    <div
      className={`delivery-scene-card delivery-state-${status.toLowerCase()}`}
      data-testid="delivery-visual"
      data-status={status}
      aria-label="Simulated delivery stage visualization"
    >
      <div className="delivery-scene-head">
        <span className="delivery-scene-stage-label">{getStageCaption(status, safePct)}</span>
        <span className="delivery-scene-sim-tag">Simulated delivery progress ({safePct}%)</span>
      </div>

      <svg
        viewBox="0 0 420 144"
        className="delivery-scene-svg"
        role="img"
        aria-label={`${getStageCaption(status, safePct)}. ${isCancelled ? "Animations stopped." : ""}`}
      >
        {/* Warm neighborhood backdrop horizon & trees */}
        <rect x="0" y="0" width="420" height="144" rx="14" className="dv-sky" />
        <path d="M0 112 Q 110 96, 215 110 T 420 106 L 420 144 L 0 144 Z" className="dv-ground" />

        {/* Subtle background cityscape & trees */}
        <rect x="128" y="48" width="22" height="44" rx="3" className="dv-city-block" />
        <rect x="155" y="38" width="26" height="54" rx="3" className="dv-city-block" />
        <rect x="242" y="44" width="24" height="48" rx="3" className="dv-city-block" />
        <rect x="272" y="54" width="18" height="38" rx="3" className="dv-city-block" />
        <circle cx="114" cy="84" r="10" className="dv-tree" />
        <circle cx="308" cy="86" r="11" className="dv-tree" />

        {/* Curved delivery road */}
        <path
          d="M 72 104 C 155 68, 265 132, 348 104"
          fill="none"
          strokeWidth="14"
          strokeLinecap="round"
          className="dv-road-base"
        />
        <path
          d="M 72 104 C 155 68, 265 132, 348 104"
          fill="none"
          strokeWidth="2"
          strokeDasharray="6 6"
          strokeLinecap="round"
          className="dv-road-dashes"
        />
        {!isCancelled && routePct > 0 && (
          <path
            d="M 72 104 C 155 68, 265 132, 348 104"
            fill="none"
            strokeWidth="6"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${routePct} 100`}
            className="dv-road-active"
          />
        )}

        {/* Left: Kitchen Storefront */}
        <g transform="translate(22, 48)">
          <rect x="0" y="14" width="54" height="46" rx="6" className="dv-building" />
          <path d="M-3 16 L 57 16 L 52 4 L 2 4 Z" className="dv-awning" />
          <rect x="9" y="26" width="18" height="14" rx="3" className={status !== "CANCELLED" ? "dv-window-lit" : "dv-window-dim"} />
          <rect x="33" y="28" width="13" height="32" rx="2" className="dv-door" />
          {showSteam && (
            <g className="dv-steam-group" aria-hidden="true">
              <circle cx="15" cy="-2" r="4" className="dv-steam dv-steam-1" />
              <circle cx="24" cy="-6" r="5" className="dv-steam dv-steam-2" />
              <circle cx="33" cy="-1" r="3.5" className="dv-steam dv-steam-3" />
            </g>
          )}
          {status === "PLACED" && (
            <circle cx="48" cy="6" r="6" className="dv-pulse-badge" />
          )}
        </g>

        {/* Right: Customer Home & Pin */}
        <g transform="translate(342, 46)">
          <path d="M4 24 L 28 4 L 52 24 L 52 58 L 4 58 Z" className="dv-home-body" />
          <path d="M0 24 L 28 0 L 56 24" fill="none" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" className="dv-home-roof" />
          <rect x="20" y="34" width="16" height="24" rx="2" className="dv-home-door" />
          <circle
            cx="47"
            cy="12"
            r="9"
            className={isDelivered ? "dv-pin-done" : "dv-pin-wait"}
          />
          <text x="47" y="15.5" textAnchor="middle" fontSize="10" fontWeight="700" fill="#FFFFFF">
            {isDelivered ? "✓" : "●"}
          </text>
        </g>

        {/* Scooter Rider */}
        {!isCancelled && (
          <g
            transform={`translate(${rider.x}, ${rider.y - 11})`}
            className={`dv-scooter ${isMoving ? "is-moving" : ""}`}
            data-testid="delivery-scooter"
          >
            {/* Wheels */}
            <circle cx="-8" cy="9" r="4.5" className="dv-wheel" />
            <circle cx="9" cy="9" r="4.5" className="dv-wheel" />
            {/* Delivery insulated box */}
            <rect x="-13" y="-6" width="13" height="11" rx="3" className="dv-box" />
            {/* Scooter body */}
            <path d="M-8 7 L 7 7 L 11 -1 L 5 -3 L 3 3 L -6 3 Z" className="dv-scooter-frame" />
            {/* Rider helmet */}
            <circle cx="3" cy="-8" r="4" className="dv-helmet" />
          </g>
        )}

        {isCancelled && (
          <g transform="translate(210, 74)">
            <circle cx="0" cy="0" r="14" className="dv-cancel-badge" />
            <path d="M-5 -5 L5 5 M5 -5 L-5 5" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
          </g>
        )}
      </svg>

      <div className="delivery-scene-endpoints">
        <span>Restaurant kitchen</span>
        <span>Your delivery address</span>
      </div>
    </div>
  );
}
