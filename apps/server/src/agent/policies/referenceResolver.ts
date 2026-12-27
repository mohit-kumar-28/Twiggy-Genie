import type { GenieDisplayedDish } from "@twiggy-genie/shared";

export type ReferenceResolution =
  | { status: "resolved"; dish: GenieDisplayedDish }
  | { status: "ambiguous"; candidates: GenieDisplayedDish[] }
  | { status: "none" };

const ORDINAL_MAP: Array<{ pattern: RegExp; index: number }> = [
  {
    pattern: /\b(first|1st|number\s*1|#1|pehla(\s+wala)?|pehle\s+wala)\b/i,
    index: 0
  },
  {
    pattern: /\b(second|2nd|number\s*2|#2|doosra(\s+wala)?|dusra(\s+wala)?)\b/i,
    index: 1
  },
  {
    pattern: /\b(third|3rd|number\s*3|#3|teesra(\s+wala)?|tisra(\s+wala)?)\b/i,
    index: 2
  }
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

  if (/\b(last\s+one|aakhri(\s+wala)?|sabse\s+last)\b/i.test(message)) {
    const idx = displayed.length - 1;
    return { status: "resolved", dish: displayed[idx] };
  }

  if (/\b(cheapest|sabse\s+sasta)\b/i.test(message)) {
    const sorted = [...displayed].sort((a, b) => a.price_paise - b.price_paise);
    return { status: "resolved", dish: sorted[0] };
  }

  if (/\b(fastest|sabse\s+jaldi)\b/i.test(message)) {
    const sorted = [...displayed].sort(
      (a, b) => a.estimated_delivery_minutes - b.estimated_delivery_minutes
    );
    return { status: "resolved", dish: sorted[0] };
  }

  if (/\b(less\s+spicy|mildest|kam\s+spicy|halka)\b/i.test(message)) {
    const sorted = [...displayed].sort((a, b) => a.spice_level - b.spice_level);
    return { status: "resolved", dish: sorted[0] };
  }

  // Substring match against displayed dish names
  const lower = message.toLowerCase();
  const matched = displayed.filter((dish) => {
    const words = dish.name
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 4);
    return lower.includes(dish.name.toLowerCase()) || words.some((w) => lower.includes(w));
  });

  if (matched.length === 1) {
    return { status: "resolved", dish: matched[0] };
  }
  if (matched.length > 1) {
    return { status: "ambiguous", candidates: matched };
  }

  if (displayed.length === 1 && /\b(that|this|it|yeh|ye|woh|wo)\b/i.test(message)) {
    return { status: "resolved", dish: displayed[0] };
  }

  return { status: "ambiguous", candidates: displayed };
}

export function parseRequestedQuantity(message: string): number | null {
  const lower = message.toLowerCase();
  const digitMatch = lower.match(
    /\b(?:make\s+it|add|set(?:\s+quantity\s+to)?|kar\s+do|chahiye)?\s*(\d{1,2})\b/
  );
  if (digitMatch) {
    const n = Number.parseInt(digitMatch[1]!, 10);
    if (n >= 1 && n <= 20) return n;
  }

  const wordMap: Array<[RegExp, number]> = [
    [/\b(one|ek)\b/i, 1],
    [/\b(two|do)\b/i, 2],
    [/\b(three|teen)\b/i, 3],
    [/\b(four|char)\b/i, 4],
    [/\b(five|paanch)\b/i, 5]
  ];
  for (const [pat, val] of wordMap) {
    if (pat.test(lower)) return val;
  }
  return null;
}
