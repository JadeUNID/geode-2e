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
  reaction: { symbol: "⤺", label: "Reaction" },
  free: { symbol: "◇", label: "Free Action" },
  exploration: { symbol: "EXP", label: "Exploration Activity" },
  passive: { symbol: "—", label: "Passive" }
};

export default function ActionGlyph({ cost = "passive", className = "" }) {
  // Normalize incoming values (e.g., 1 -> "1", "FREE" -> "free")
  const normalizedKey = String(cost).toLowerCase().trim();
  const entry = GLYPH_MAP[normalizedKey] || GLYPH_MAP.passive;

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