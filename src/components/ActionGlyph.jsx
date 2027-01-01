/**
 * ActionGlyph.jsx
 * ---------------------------------------------------------------------------
 * Renders PF2e-style diamond action symbols instead of written-out action
 * counts ("1 Action", "2 Actions", etc.).
 *
 * How props work in React:
 * A component is just a JavaScript function that receives a `props` object
 * (here we destructure `{ cost, className = "" }`) and returns JSX (UI markup).
 * ---------------------------------------------------------------------------
 */

import React from "react";

const GLYPH_MAP = {
  "1": { symbol: "◆", label: "Single Action" },
  "2": { symbol: "◆◆", label: "Two Actions" },
  "3": { symbol: "◆◆◆", label: "Three Actions" },
  "1 to 2": { symbol: "◆ to ◆◆", label: "1 to 2 Actions" },
  "1-to-2": { symbol: "◆ to ◆◆", label: "1 to 2 Actions" },
  "1-2": { symbol: "◆ to ◆◆", label: "1 to 2 Actions" },
  "1 or 2": { symbol: "◆ or ◆◆", label: "1 or 2 Actions" },
  "1-or-2": { symbol: "◆ or ◆◆", label: "1 or 2 Actions" },
  "1 to 3": { symbol: "◆ to ◆◆◆", label: "1 to 3 Actions" },
  "1-to-3": { symbol: "◆ to ◆◆◆", label: "1 to 3 Actions" },
  "1-3": { symbol: "◆ to ◆◆◆", label: "1 to 3 Actions" },
  "1 or 3": { symbol: "◆ or ◆◆◆", label: "1 or 3 Actions" },
  "1-or-3": { symbol: "◆ or ◆◆◆", label: "1 or 3 Actions" },
  "2 to 3": { symbol: "◆◆ to ◆◆◆", label: "2 to 3 Actions" },
  "2-to-3": { symbol: "◆◆ to ◆◆◆", label: "2 to 3 Actions" },
  "2-3": { symbol: "◆◆ to ◆◆◆", label: "2 to 3 Actions" },
  "2 or 3": { symbol: "◆◆ or ◆◆◆", label: "2 or 3 Actions" },
  "2-or-3": { symbol: "◆◆ or ◆◆◆", label: "2 or 3 Actions" },
  "1-or-reaction": { symbol: "◆ or ⤺", label: "One Action or Reaction" },
  "2-or-reaction": { symbol: "◆◆ or ⤺", label: "Two Actions or Reaction" },
  "2 or reaction": { symbol: "◆◆ or ⤺", label: "Two Actions or Reaction" },
  "3-or-reaction": { symbol: "◆◆◆ or ⤺", label: "Three Actions or Reaction" },
  "reaction-or-2": { symbol: "⤺ or ◆◆", label: "Reaction or Two Actions" },
  "reaction-to-2": { symbol: "⤺ to ◆◆", label: "Reaction to Two Actions" },
  "free-or-reaction-or-1": { symbol: "◇ / ⤺ / ◆", label: "Free Action, Reaction, or 1 Action" },
  "2-to-2-rounds": { symbol: "◆◆ to 2 Rds", label: "2 Actions to 2 Rounds" },
  "2-to-10-min": { symbol: "◆◆ to 10 min", label: "2 Actions to 10 Minutes" },
  reaction: { symbol: "⤺", label: "Reaction" },
  free: { symbol: "◇", label: "Free Action" },
  exploration: { symbol: "EXP", label: "Exploration Activity" },
  passive: { symbol: "—", label: "Passive" }
};

export default function ActionGlyph({ cost = "passive", className = "" }) {
  // Normalize incoming values (e.g., 1 -> "1", "FREE" -> "free", "1 minute")
  const normalizedKey = String(cost || "passive").toLowerCase().trim();
  const entry =
    GLYPH_MAP[normalizedKey] ||
    (/\d+\s*(?:min|hour|round|day)/i.test(normalizedKey)
      ? { symbol: String(cost).trim(), label: `Casting / Activation Time: ${cost}` }
      : GLYPH_MAP.passive);

  return (
    <span
      title={entry.label}
      aria-label={entry.label}
      className={`inline-flex items-center justify-center font-mono text-xs font-semibold tracking-tight px-1.5 py-0.5 rounded border border-slate-600 bg-slate-800/80 text-amber-300 select-none ${className}`}
    >
      {entry.symbol}
    </span>
  );
}