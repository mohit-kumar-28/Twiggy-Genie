import { useEffect, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { CANCELLATION_REASONS } from "@twiggy-genie/shared";

interface CancelOrderDialogProps {
  open: boolean;
  orderId: string;
  restaurantName: string;
  status: string;
  totalFormatted: string;
  submitting: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

export function CancelOrderDialog({
  open,
  orderId,
  restaurantName,
  status,
  totalFormatted,
  submitting,
  onClose,
  onConfirm
}: CancelOrderDialogProps) {
  const [selectedReason, setSelectedReason] = useState<string>(CANCELLATION_REASONS[0]);
  const [details, setDetails] = useState("");
  const keepBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    keepBtnRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [open, submitting, onClose]);

  if (!open) return null;

  const finalReason =
    selectedReason === "Other" && details.trim()
      ? details.trim()
      : details.trim()
        ? `${selectedReason}: ${details.trim()}`
        : selectedReason;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-order-title"
      data-testid="cancel-order-dialog"
    >
      <div className="modal-card">
        <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", marginBottom: "0.5rem" }}>
          <AlertTriangle size={20} color="#dc2626" />
          <h2 id="cancel-order-title" style={{ margin: 0, fontSize: "1.15rem" }}>
            Cancel Order?
          </h2>
        </div>

        <p className="muted" style={{ marginTop: 0 }}>
          Order #{orderId} from <strong>{restaurantName}</strong> ({status}) · {totalFormatted}
        </p>

        <div className="form-grid" style={{ marginTop: "0.75rem" }}>
          <div className="field">
            <label htmlFor="cancel-reason-select">Reason for cancellation</label>
            <select
              id="cancel-reason-select"
              className="select"
              value={selectedReason}
              disabled={submitting}
              onChange={(e) => setSelectedReason(e.target.value)}
            >
              {CANCELLATION_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="cancel-reason-notes">Additional details (optional)</label>
            <input
              id="cancel-reason-notes"
              className="input"
              maxLength={180}
              disabled={submitting}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Optional note..."
            />
          </div>
        </div>

        <div style={{ display: "flex", gap: "0.6rem", justifyContent: "flex-end", marginTop: "1.25rem" }}>
          <button
            ref={keepBtnRef}
            type="button"
            className="btn btn-secondary"
            disabled={submitting}
            onClick={onClose}
          >
            Keep Order
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={submitting}
            onClick={() => onConfirm(finalReason)}
            data-testid="confirm-cancel-btn"
          >
            {submitting ? "Cancelling..." : "Confirm Cancellation"}
          </button>
        </div>
      </div>
    </div>
  );
}
