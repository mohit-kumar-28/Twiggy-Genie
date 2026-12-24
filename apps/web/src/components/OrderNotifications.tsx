import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, X } from "lucide-react";
import type { OrderSseEventPayload } from "@twiggy-genie/shared";
import { useAuth } from "../context/AuthContext";

interface ToastItem {
  key: string;
  orderId: string;
  message: string;
}

export function OrderNotifications() {
  const { auth } = useAuth();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const seenRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!auth || typeof EventSource === "undefined") {
      setToasts([]);
      return;
    }

    const es = new EventSource("/api/orders/events", { withCredentials: true });
    const onEvent = (event: Event) => {
      const data = JSON.parse((event as MessageEvent).data) as OrderSseEventPayload;
      const key = `${data.orderId}:${data.statusVersion}`;
      if (seenRef.current.has(key)) return;
      seenRef.current.add(key);

      setToasts((prev) => [
        { key, orderId: data.orderId, message: data.message },
        ...prev.slice(0, 2)
      ]);
    };

    es.addEventListener("order.status_changed", onEvent);
    es.addEventListener("order.cancelled", onEvent);
    es.addEventListener("order.delivered", onEvent);

    return () => {
      es.close();
    };
  }, [auth]);

  if (toasts.length === 0) return null;

  return (
    <div className="toast-stack" aria-live="polite" aria-label="Order notifications">
      {toasts.map((t) => (
        <div key={t.key} className="toast-item">
          <Bell size={16} color="#ff6b35" />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: "0.88rem", fontWeight: 600 }}>{t.message}</div>
            <Link to={`/orders/${encodeURIComponent(t.orderId)}/track`} style={{ fontSize: "0.8rem" }}>
              Track order
            </Link>
          </div>
          <button
            type="button"
            className="password-toggle"
            style={{ position: "static" }}
            aria-label="Dismiss notification"
            onClick={() => setToasts((prev) => prev.filter((item) => item.key !== t.key))}
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
