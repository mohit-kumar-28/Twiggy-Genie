import { useEffect, useRef } from "react";
import { AlertTriangle } from "lucide-react";
import { formatInrFromPaise } from "@twiggy-genie/shared";

interface HighValueConfirmationDialogProps {
  open: boolean;
  restaurantName: string;
  totalAmountPaise: number;
  submitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function HighValueConfirmationDialog({
  open,
  restaurantName,
  totalAmountPaise,
  submitting,
  onCancel,
  onConfirm
}: HighValueConfirmationDialogProps) {
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const previousActive = document.activeElement as HTMLElement | null;
    // Focus the safe "Go Back" button, never auto-focusing the purchase confirm button
    cancelBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      previousActive?.focus?.();
    };
  }, [open, submitting, onCancel]);

  if (!open) return null;

  const formattedTotal = formatInrFromPaise(totalAmountPaise);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hv-title"
      data-testid="high-value-dialog"
    >
      <div className="modal-card">
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", marginBottom: "0.5rem" }}>
          <AlertTriangle size={22} color="#d97706" />
          <h2 id="hv-title" style={{ margin: 0, fontSize: "1.2rem" }}>
            Additional Confirmation Required
          </h2>
        </div>

        <p style={{ margin: "0.5rem 0" }}>
          Your order from <strong>{restaurantName}</strong> has a total of{" "}
          <strong>{formattedTotal}</strong>. Orders above ₹2,000 require an additional
          confirmation. Do you want to continue?
        </p>

        <div style={{ display: "flex", gap: "0.65rem", justifyContent: "flex-end", marginTop: "1.25rem" }}>
          <button
            ref={cancelBtnRef}
            type="button"
            className="btn btn-secondary"
            disabled={submitting}
            onClick={onCancel}
          >
            Go Back
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={submitting}
            onClick={onConfirm}
            data-testid="high-value-confirm-btn"
          >
            {submitting ? "Placing Order..." : `Confirm ${formattedTotal} Order`}
          </button>
        </div>
      </div>
    </div>
  );
}
