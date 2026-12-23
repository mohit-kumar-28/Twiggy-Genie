/**
 * Original inline SVG cuisine illustrations kept separate from core catalogue records.
 * Avoids external random image dependencies while providing consistent aspect-ratio visuals.
 */

const CUISINE_PALETTE: Record<string, { bg: string; fg: string; label: string }> = {
  "South Indian": { bg: "#FFF1EB", fg: "#E85A24", label: "Dosa & Idli" },
  "North Indian": { bg: "#FEF3C7", fg: "#D97706", label: "Curries & Naan" },
  Biryani: { bg: "#FFEDD5", fg: "#C2410C", label: "Aromatic Biryani" },
  Chinese: { bg: "#FEE2E2", fg: "#DC2626", label: "Wok & Noodles" },
  "Street Food": { bg: "#ECFDF5", fg: "#059669", label: "Chaat & Snacks" },
  Healthy: { bg: "#DCFCE7", fg: "#16A34A", label: "Fresh Bowls" },
  Desserts: { bg: "#FCE7F3", fg: "#DB2777", label: "Sweets & Treats" },
  Seafood: { bg: "#E0F2FE", fg: "#0284C7", label: "Coastal Catch" }
};

export function getCuisineImageDataUri(cuisine: string): string {
  const theme = CUISINE_PALETTE[cuisine] ?? {
    bg: "#FFF1EB",
    fg: "#FF6B35",
    label: cuisine
  };

  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 160'>
    <rect width='320' height='160' fill='${theme.bg}'/>
    <circle cx='270' cy='36' r='44' fill='${theme.fg}' opacity='0.14'/>
    <circle cx='52' cy='128' r='36' fill='${theme.fg}' opacity='0.1'/>
    <circle cx='160' cy='68' r='34' fill='${theme.fg}' opacity='0.18'/>
    <circle cx='160' cy='68' r='22' fill='${theme.fg}'/>
    <text x='160' y='132' text-anchor='middle' font-family='system-ui,sans-serif' font-size='15' font-weight='700' fill='${theme.fg}'>${theme.label.replace(/&/g, "&amp;")}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
