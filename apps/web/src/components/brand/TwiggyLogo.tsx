export function TwiggyLogoMark({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className="tg-logo-mark"
    >
      <rect width="36" height="36" rx="10" fill="var(--color-primary, #F96522)" />
      {/* Serving cloche dome */}
      <path
        d="M8.5 21C8.5 15.7533 12.7533 11.5 18 11.5C23.2467 11.5 27.5 15.7533 27.5 21H8.5Z"
        fill="#FFFFFF"
      />
      {/* Plate rim */}
      <rect x="7" y="23" width="22" height="2.6" rx="1.3" fill="#FFFFFF" />
      {/* Genie AI 4-point star spark */}
      <path
        d="M18 5.8L19.15 8.55L21.9 9.7L19.15 10.85L18 13.6L16.85 10.85L14.1 9.7L16.85 8.55L18 5.8Z"
        fill="#FFF1E8"
      />
    </svg>
  );
}

export function TwiggyBrand({
  variant = "full",
  size = "md"
}: {
  variant?: "full" | "compact" | "mark";
  size?: "sm" | "md" | "lg";
}) {
  const iconSize = size === "lg" ? 40 : size === "sm" ? 30 : 34;

  if (variant === "mark") {
    return <TwiggyLogoMark size={iconSize} />;
  }

  return (
    <span className={`tg-brand tg-brand-${size}`}>
      <TwiggyLogoMark size={iconSize} />
      <span className="tg-brand-wordmark">
        <span className="tg-brand-name">Twiggy</span>
        {variant === "full" && <span className="tg-brand-genie">Genie</span>}
      </span>
    </span>
  );
}

