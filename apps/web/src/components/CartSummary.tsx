import { formatInrFromPaise, type CartPricingBreakdown } from "@twiggy-genie/shared";

export function CartSummary({
  pricing,
  estimatedDeliveryMinutes,
  totalTestId = "cart-total"
}: {
  pricing: CartPricingBreakdown;
  estimatedDeliveryMinutes?: number | null;
  totalTestId?: string;
}) {
  const budgetPct =
    pricing.effectiveBudgetPaise && pricing.effectiveBudgetPaise > 0
      ? Math.min(100, Math.round((pricing.totalAmountPaise / pricing.effectiveBudgetPaise) * 100))
      : null;

  return (
    <div className="cart-summary">
      <dl className="summary-rows">
        {typeof estimatedDeliveryMinutes === "number" && (
          <div>
            <dt>Estimated delivery</dt>
            <dd>{estimatedDeliveryMinutes} min</dd>
          </div>
        )}
        <div>
          <dt>Subtotal</dt>
          <dd>{formatInrFromPaise(pricing.subtotalPaise)}</dd>
        </div>
        {pricing.deliveryFeePaise > 0 && (
          <div>
            <dt>Delivery fee</dt>
            <dd>{formatInrFromPaise(pricing.deliveryFeePaise)}</dd>
          </div>
        )}
        {pricing.packagingFeePaise > 0 && (
          <div>
            <dt>Packaging fee</dt>
            <dd>{formatInrFromPaise(pricing.packagingFeePaise)}</dd>
          </div>
        )}
        {pricing.taxPaise > 0 && (
          <div>
            <dt>Taxes</dt>
            <dd>{formatInrFromPaise(pricing.taxPaise)}</dd>
          </div>
        )}
        <div className="summary-total">
          <dt>Total to pay</dt>
          <dd data-testid={totalTestId}>{formatInrFromPaise(pricing.totalAmountPaise)}</dd>
        </div>
      </dl>

      {pricing.effectiveBudgetPaise !== null && (
        <div className="budget-box" data-testid="budget-indicator">
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.84rem" }}>
            <span>
              Saved budget ({pricing.effectiveBudgetInclusive ? "up to" : "under"}{" "}
              {formatInrFromPaise(pricing.effectiveBudgetPaise)})
            </span>
            <strong>
              {pricing.remainingBudgetPaise !== null && pricing.remainingBudgetPaise >= 0
                ? `${formatInrFromPaise(pricing.remainingBudgetPaise)} remaining`
                : "Budget exceeded"}
            </strong>
          </div>
          {budgetPct !== null && (
            <div className="budget-bar-track">
              <div
                className={`budget-bar-fill ${
                  pricing.remainingBudgetPaise !== null && pricing.remainingBudgetPaise < 0
                    ? "over"
                    : ""
                }`}
                style={{ width: `${budgetPct}%` }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
