import {
  forwardRef,
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes
} from "react";
import { Eye, EyeOff, Search, X } from "lucide-react";

interface FieldShellProps {
  id: string;
  label?: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}

export function FieldShell({ id, label, hint, error, children }: FieldShellProps) {
  return (
    <div className="field">
      {label && <label htmlFor={id}>{label}</label>}
      {children}
      {hint && !error && (
        <span className="ui-field-hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
      {error && (
        <span className="field-error" id={`${id}-err`} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  leftAddon?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { id, label, hint, error, leftAddon, className = "", ...rest },
  ref
) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error}>
      <div className={leftAddon ? "ui-input-wrap" : undefined}>
        {leftAddon && <span className="ui-input-addon">{leftAddon}</span>}
        <input
          ref={ref}
          id={fieldId}
          className={[leftAddon ? "ui-input-with-addon" : "", className].filter(Boolean).join(" ")}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? `${fieldId}-err` : hint ? `${fieldId}-hint` : undefined}
          {...rest}
        />
      </div>
    </FieldShell>
  );
});

export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputProps, "type">>(
  function PasswordInput({ id, label, hint, error, className = "", ...rest }, ref) {
    const autoId = useId();
    const fieldId = id ?? autoId;
    const [visible, setVisible] = useState(false);

    return (
      <FieldShell id={fieldId} label={label} hint={hint} error={error}>
        <div className="ui-password-wrap">
          <input
            ref={ref}
            id={fieldId}
            type={visible ? "text" : "password"}
            className={className}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? `${fieldId}-err` : hint ? `${fieldId}-hint` : undefined}
            {...rest}
          />
          <button
            type="button"
            className="ui-password-toggle"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? "Hide password" : "Show password"}
          >
            {visible ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </FieldShell>
    );
  }
);

export interface SearchInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  onClear?: () => void;
}

export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(function SearchInput(
  { value, onClear, className = "", ...rest },
  ref
) {
  const hasVal = typeof value === "string" && value.length > 0;
  return (
    <div className={["ui-search-wrap", className].filter(Boolean).join(" ")}>
      <Search size={17} className="ui-search-icon" aria-hidden="true" />
      <input ref={ref} type="search" value={value} className="ui-search-input" {...rest} />
      {hasVal && onClear && (
        <button
          type="button"
          className="ui-search-clear"
          onClick={onClear}
          aria-label="Clear search"
        >
          <X size={15} />
        </button>
      )}
    </div>
  );
});

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { id, label, hint, error, className = "", ...rest },
  ref
) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error}>
      <textarea
        ref={ref}
        id={fieldId}
        className={className}
        aria-invalid={Boolean(error) || undefined}
        {...rest}
      />
    </FieldShell>
  );
});

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { id, label, hint, error, className = "", children, ...rest },
  ref
) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error}>
      <select ref={ref} id={fieldId} className={className} {...rest}>
        {children}
      </select>
    </FieldShell>
  );
});

export function Checkbox({
  label,
  description,
  checked,
  onChange,
  disabled,
  id
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
}) {
  const autoId = useId();
  const cid = id ?? autoId;
  return (
    <label htmlFor={cid} className={`ui-check-label ${checked ? "checked" : ""}`}>
      <input
        id={cid}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span className="ui-check-title">{label}</span>
        {description && <span className="ui-check-desc">{description}</span>}
      </span>
    </label>
  );
}

export function RadioGroup<T extends string>({
  name,
  value,
  onChange,
  options,
  ariaLabel
}: {
  name: string;
  value: T;
  onChange: (next: T) => void;
  options: Array<{ value: T; label: string; description?: string; badge?: string }>;
  ariaLabel?: string;
}) {
  return (
    <div className="ui-radio-grid" role="radiogroup" aria-label={ariaLabel ?? name}>
      {options.map((opt) => {
        const selected = value === opt.value;
        return (
          <label
            key={opt.value}
            className={`ui-radio-card ${selected ? "selected" : ""}`}
          >
            <input
              type="radio"
              name={name}
              value={opt.value}
              checked={selected}
              onChange={() => onChange(opt.value)}
            />
            <div className="ui-radio-content">
              <div className="ui-radio-head">
                <strong>{opt.label}</strong>
                {opt.badge && <span className="tag-soft">{opt.badge}</span>}
              </div>
              {opt.description && <span className="muted ui-radio-desc">{opt.description}</span>}
            </div>
          </label>
        );
      })}
    </div>
  );
}

export function Toggle({
  label,
  description,
  checked,
  onChange,
  disabled
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className="ui-toggle-row"
      onClick={() => onChange(!checked)}
    >
      <span className="ui-toggle-text">
        <strong>{label}</strong>
        {description && <span className="muted">{description}</span>}
      </span>
      <span className={`ui-toggle-track ${checked ? "on" : ""}`} aria-hidden="true">
        <span className="ui-toggle-thumb" />
      </span>
    </button>
  );
}

