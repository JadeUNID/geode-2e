import React from "react";

/**
 * FormattedRulesText.jsx
 * ---------------------------------------------------------------------------
 * Renders rules descriptions with clear visual elevation for higher-level
 * and higher-proficiency milestones (e.g., "At 7th level", "Master (15th)",
 * "Heightened (+1)", "Critical Success / Success / Failure / Critical Failure").
 * ---------------------------------------------------------------------------
 */

const MILESTONE_LINE_REGEX =
  /^(?:(At\s+\d+(?:st|nd|rd|th)\s+level|Level\s+\d+|Heightened\s*\([^)]+\)|(?:Trained|Expert|Master|Legendary)(?:\s*\([^)]+\))?|Upgrade\s*\([^)]+\))\b[:,]?)(.*)$/i;

const DEGREE_LINE_REGEX =
  /^(Critical Success|Success|Failure|Critical Failure)\b\s*[:\-–]?\s*(.*)$/i;

export default function FormattedRulesText({ text = "", className = "" }) {
  if (!text) return null;

  const paragraphs = String(text)
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div className={`space-y-2.5 ${className}`}>
      {paragraphs.map((para, idx) => {
        // Check if paragraph begins with a higher-level or proficiency milestone
        const mMatch = para.match(MILESTONE_LINE_REGEX);
        if (mMatch) {
          const heading = mMatch[1].trim();
          const rest = mMatch[2].trim();
          return (
            <div
              key={idx}
              className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 space-y-1"
            >
              <div className="text-sm font-extrabold tracking-wide text-amber-300">
                {heading}
              </div>
              {rest && (
                <p className="whitespace-pre-line text-xs leading-relaxed text-slate-200">
                  {rest}
                </p>
              )}
            </div>
          );
        }

        // Check if paragraph contains an inline sentence starting with "At Nth level," after an initial paragraph
        const inlineLvlMatch = para.match(
          /^(.*?)\s+(At\s+\d+(?:st|nd|rd|th)\s+level\b.*)$/i
        );
        if (inlineLvlMatch && inlineLvlMatch[1].length > 25) {
          const lead = inlineLvlMatch[1].trim();
          const milestone = inlineLvlMatch[2].trim();
          const splitM = milestone.match(/^(At\s+\d+(?:st|nd|rd|th)\s+level)[,:]?\s*(.*)$/i);
          return (
            <div key={idx} className="space-y-2">
              <p className="whitespace-pre-line text-xs leading-relaxed text-slate-200">
                {lead}
              </p>
              {splitM && (
                <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 space-y-1">
                  <div className="text-sm font-extrabold tracking-wide text-amber-300">
                    {splitM[1]}
                  </div>
                  <p className="whitespace-pre-line text-xs leading-relaxed text-slate-200">
                    {splitM[2]}
                  </p>
                </div>
              )}
            </div>
          );
        }

        // Check for Degree of Success lines
        const degMatch = para.match(DEGREE_LINE_REGEX);
        if (degMatch) {
          const label = degMatch[1];
          const rest = degMatch[2];
          const color = /critical success/i.test(label)
            ? "text-emerald-300"
            : /success/i.test(label)
            ? "text-sky-300"
            : /critical failure/i.test(label)
            ? "text-rose-400"
            : "text-amber-300";
          return (
            <p key={idx} className="whitespace-pre-line text-xs leading-relaxed text-slate-200">
              <strong className={`font-extrabold ${color}`}>{label}:</strong> {rest}
            </p>
          );
        }

        return (
          <p
            key={idx}
            className="whitespace-pre-line text-xs leading-relaxed text-slate-200"
          >
            {para}
          </p>
        );
      })}
    </div>
  );
}
