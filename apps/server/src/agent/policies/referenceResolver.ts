import type { GenieDisplayedDish } from "@twiggy-genie/shared";

export type ReferenceResolution =
  | { status: "resolved"; dish: GenieDisplayedDish }
  | { status: "ambiguous"; candidates: GenieDisplayedDish[] }
  | { status: "none" };

const ORDINAL_MAP: Array<{ pattern: RegExp; index: number }> = [
  { pattern: /\b(first|1st|number\s*1|#1)\b/i, index: 0 },
  { pattern: /\b(second|2nd|number\s*2|#2)\b/i, index: 1 },
  { pattern: /\b(third|3rd|number\s*3|#3)\b/i, index: 2 }
];

export function resolveDisplayedDishReference(
  message: string,
  displayed: GenieDisplayedDish[]
): ReferenceResolution {
  if (displayed.length === 0) return { status: "none" };

  for (const ord of ORDINAL_MAP) {
    if (ord.pattern.test(message)) {
      const dish = displayed[ord.index];
      return dish ? { status: "resolved", dish } : { status: "none" };
    }
  }

  if (/\blast\s+one\b/i.test(message)) {
    return { status: "resolved", dish: displayed[displayed.length - 1] };
  }

  if (/\bcheapest\b/i.test(message)) {
    const sorted = [...displayed].sort((a, b) => a.price_paise - b.price_paise);
    return { status: "resolved", dish: sorted[0] };
  }

  if (/\bfastest\b/i.test(message)) {
    const sorted = [...displayed].sort(
      (a, b) => a.estimated_delivery_minutes - b.estimated_delivery_minutes
    );
    return { status: "resolved", dish: sorted[0] };
  }

  if (/\b(less\s+spicy|mildest)\b/i.test(message)) {
    const sorted = [...displayed].sort((a, b) => a.spice_level - b.spice_level);
    return { status: "resolved", dish: sorted[0] };
  }

  // Substring match against displayed dish names
  const lower = message.toLowerCase();
  const matched = displayed.filter((d) => {
    const words = d.name
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 4);
    return lower.includes(d.name.toLowerCase()) || words.some((w) => lower.includes(w));
  });

  if (matched.length === 1) return { status: "resolved", dish: matched[0] };
  if (matched.length > 1) return { status: "ambiguous", candidates: matched };

  if (displayed.length === 1 && /\b(that|this|it)\b/i.test(message)) {
    return { status: "resolved", dish: displayed[0] };
  }

  return { status: "ambiguous", candidates: displayed };
}
