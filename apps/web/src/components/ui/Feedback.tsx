import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type HTMLAttributes,
  type ReactNode
} from "react";
import { AlertCircle, CheckCircle2, Info, Loader2, RefreshCw, Sparkles, X } from "lucide-react";

export type BadgeTone = "neutral" | "primary" | "success" | "warning" | "error" | "info";

export function Badge({
  tone = "neutral",
  children,
  className = ""
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}) {
  return <span className={`ui-badge ui-badge-${tone} ${className}`.trim()}>{children}</span>;
}

export function Chip({
  active = false,
  onClick,
  onRemove,
  children,
  disabled
}: {
  active?: boolean;
  onClick?: () => void;
  onRemove?: () => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  if (onRemove) {
    return (
      <span className={`ui-chip ${active ? "active" : ""}`}>
        <span>{children}</span>
        <button
          type="button"
          className="ui-chip-remove"
          onClick={onRemove}
          aria-label="Remove filter"
        >
          <X size={13} />
        </button>
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`chip ${active ? "active" : ""}`}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase()
      : (name.trim().slice(0, 2) || "TG").toUpperCase();
  return (
    <span className={`ui-avatar ui-avatar-${size}`} aria-hidden="true">
      {initials}
    </span>
  );
}

export function Card({
  elevated = false,
  interactive = false,
  className = "",
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { elevated?: boolean; interactive?: boolean }) {
  return (
    <div
      className={[
        "card",
        elevated ? "ui-card-elevated" : "",
        interactive ? "ui-card-interactive" : "",
        className
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {children}
    </div>
  );
}

export function Alert({
  variant = "info",
  title,
  children,
  action
}: {
  variant?: "info" | "success" | "warning" | "error";
  title?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  const Icon =
    variant === "success" ? CheckCircle2 : variant === "error" || variant === "warning" ? AlertCircle : Info;
  return (
    <div className={`alert alert-${variant}`} role={variant === "error" ? "alert" : "status"}>
      <Icon size={18} style={{ flexShrink: 0, marginTop: "2px" }} aria-hidden="true" />
      <div className="ui-alert-body">
        {title && <strong>{title}</strong>}
        <div>{children}</div>
      </div>
      {action}
    </div>
  );
}

export function Spinner({ size = 18, label = "Loading..." }: { size?: number; label?: string }) {
  return (
    <span className="ui-spinner" role="status" aria-label={label}>
      <Loader2 size={size} className="spin" aria-hidden="true" />
    </span>
  );
}

export function Skeleton({
  width = "100%",
  height = 16,
  radius = "8px",
  className = ""
}: {
  width?: string | number;
  height?: string | number;
  radius?: string;
  className?: string;
}) {
  return (
    <div
      className={`skeleton ${className}`.trim()}
      style={{ width, height, borderRadius: radius }}
      aria-hidden="true"
    />
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="ui-empty-state">
      <div className="ui-empty-icon" aria-hidden="true">
        {icon ?? <Sparkles size={24} />}
      </div>
      <h3>{title}</h3>
      <p className="muted">{description}</p>
      {action && <div className="ui-empty-actions">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  message,
  onRetry,
  retryLabel = "Try again"
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div className="ui-error-state" role="alert">
      <AlertCircle size={24} className="ui-error-icon" aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        <p className="muted">{message}</p>
      </div>
      {onRetry && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          <RefreshCw size={14} />
          <span>{retryLabel}</span>
        </button>
      )}
    </div>
  );
}

export function SectionHeading({
  title,
  subtitle,
  action,
  icon
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="section-head">
      <div>
        <h2 className="section-title">
          {icon}
          <span>{title}</span>
        </h2>
        {subtitle && <p className="section-subtitle">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export interface ToastItem {
  id: string;
  message: string;
  tone: "info" | "success" | "error";
}

interface ToastContextValue {
  pushToast: (message: string, tone?: ToastItem["tone"]) => void;
}

const ToastContext = createContext<ToastContextValue>({ pushToast: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((message: string, tone: ToastItem["tone"] = "info") => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  const value = useMemo(() => ({ pushToast }), [pushToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="ui-toast-stack" aria-live="polite" aria-atomic="true">
        {toasts.map((t) => (
          <div key={t.id} className={`ui-toast ui-toast-${t.tone}`}>
            <span>{t.message}</span>
            <button
              type="button"
              className="ui-toast-close"
              aria-label="Dismiss notification"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

