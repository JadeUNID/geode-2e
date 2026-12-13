/**
 * StatBreakdownModal.jsx
 * ---------------------------------------------------------------------------
 * Reusable modal that shows the step-by-step math behind any character stat
 * (Speed, Max HP, Perception, Initiative, Saves, etc.) so players can click
 * any modified number and see exactly where every bonus comes from.
 * ---------------------------------------------------------------------------
 */

import React from "react";

const BADGE_STYLE_BY_TYPE = {
  circumstance: "border-cyan-400/50 bg-cyan-500/20 text-cyan-200",
  status: "border-purple-400/50 bg-purple-500/20 text-purple-200",
  item: "border-amber-400/50 bg-amber-500/20 text-amber-200",
  feat: "border-emerald-400/50 bg-emerald-500/20 text-emerald-200",
  penalty: "border-rose-400/50 bg-rose-500/20 text-rose-200",
  proficiency: "border-orange-400/50 bg-orange-500/15 text-orange-200",
  base: "border-slate-700 bg-slate-800/80 text-slate-300",
  level: "border-slate-700 bg-slate-800/80 text-slate-300",
  attribute: "border-sky-500/40 bg-sky-500/15 text-sky-200"
};

/**
 * Small pill badge shown next to/below a stat number when a feat or buff
 * is actively modifying that number.
 */
export function BuffBadge({ label, type = "feat", title = "" }) {
  const style =
    BADGE_STYLE_BY_TYPE[String(type || "feat").toLowerCase()] ||
    BADGE_STYLE_BY_TYPE.feat;

  return (
    <span
      title={title || label}
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${style}`}
    >
      {label}
    </span>
  );
}

export default function StatBreakdownModal({
  isOpen,
  onClose,
  title,
  subtitle = "",
  breakdown = [],
  finalLabel = "Final Total",
  finalValue = "",
  extraNotes = [],
  extraContent = null
}) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md space-y-4 rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div>
            <h3 className="text-base font-extrabold text-white">{title}</h3>
            {subtitle && (
              <p className="text-xs text-slate-400">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-amber-400 hover:text-white"
          >
            Close
          </button>
        </div>

        <div className="divide-y divide-slate-800 rounded-lg border border-slate-800 bg-slate-950">
          {breakdown.map((row, idx) => {
            const typeKey = String(row.bonusType || "").toLowerCase();
            const pillClass =
              BADGE_STYLE_BY_TYPE[typeKey] || BADGE_STYLE_BY_TYPE.base;

            return (
              <div
                key={`${row.source}-${idx}`}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-slate-100">
                      {row.source}
                    </span>
                    {row.bonusType && (
                      <span
                        className={`rounded border px-1.5 py-0.2 text-[9px] font-bold uppercase tracking-wider ${pillClass}`}
                      >
                        {row.bonusType}
                      </span>
                    )}
                  </div>
                  {row.note && (
                    <div className="text-[11px] text-slate-400">{row.note}</div>
                  )}
                </div>

                <div className="shrink-0 text-right font-mono">
                  <span
                    className={`font-bold ${
                      row.delta < 0
                        ? "text-rose-400"
                        : row.delta > 0
                        ? "text-emerald-300"
                        : "text-slate-400"
                    }`}
                  >
                    {row.displayChange}
                  </span>
                  {row.runningTotal !== undefined && (
                    <div className="text-[11px] text-slate-400">
                      Total: {row.runningTotal}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {extraContent}

        {Array.isArray(extraNotes) && extraNotes.length > 0 && (
          <div className="space-y-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-[11px] text-emerald-200">
            {extraNotes.map((note, idx) => (
              <p key={idx} className="leading-relaxed">
                • {note}
              </p>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5">
          <span className="text-xs font-bold uppercase tracking-wider text-amber-200">
            {finalLabel}
          </span>
          <span className="font-mono text-xl font-extrabold text-amber-300">
            {finalValue}
          </span>
        </div>
      </div>
    </div>
  );
}
