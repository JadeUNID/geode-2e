import React, { useMemo, useState } from "react";
import traitsData from "../data/traits.json";
import { TraitDefinitionModal, lookupTrait } from "./TraitBadge";

/**
 * FormattedRulesText.jsx
 * ---------------------------------------------------------------------------
 * Renders rules descriptions with clean, legible typography:
 *  - Plain bold section headings for higher-level / proficiency scaling
 *    ("At 11th level", "At 19th level", "Heightened (+1)", etc.) with body
 *    text cleanly underneath (no bulky yellow bubble boxes).
 *  - Distinct separated section headers for embedded higher-level abilities
 *    (e.g., "Masterful Hunter Upgrade" + "Level 17" pill).
 *  - Clickable inline FF2E Key Term / Trait highlights (e.g., Enshrouded,
 *    Hunter's Shroud, Tandem, Darkside, Runic, etc.) that open the trait
 *    glossary modal when clicked.
 * ---------------------------------------------------------------------------
 */

const MILESTONE_LINE_REGEX =
  /^(?:(At\s+\d+(?:st|nd|rd|th)\s+level|Level\s+\d+|Heightened\s*\([^)]+\)|(?:Trained|Expert|Master|Legendary)(?:\s*\([^)]+\))?|Upgrade\s*\([^)]+\))\b[:,]?)(.*)$/i;

const DEGREE_LINE_REGEX =
  /^(Critical Success|Success|Failure|Critical Failure)\b\s*[:\-–]?\s*(.*)$/i;

// Build clickable inline FF2E Key Term regex once from traits.json (FF2E system traits)
const FF2E_INLINE_TERMS = (() => {
  const terms = [];
  const skipGeneric = new Set([
    "charge",
    "mark",
    "mod",
    "song",
    "dance",
    "hand",
    "trick",
    "cure",
    "spark",
    "fury",
    "apex",
    "expend",
    "variation",
    "motif",
    "adaptation",
    "avatar",
    "ff2e"
  ]);
  for (const t of traitsData || []) {
    if (t.system !== "FF2E") continue;
    const name = String(t.name || "").trim();
    if (!name || name.length < 3) continue;
    if (skipGeneric.has(name.toLowerCase())) continue;
    terms.push(name);
  }
  // Always include Enshrouded & Enshroud & Hunter's Shroud first (longest first)
  const unique = Array.from(new Set(terms)).sort((a, b) => b.length - a.length);
  return unique;
})();

const INLINE_TRAIT_REGEX =
  FF2E_INLINE_TERMS.length > 0
    ? new RegExp(
        `\\b(${FF2E_INLINE_TERMS.map((t) =>
          t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/['’]/g, "['’]")
        ).join("|")})\\b`,
        "gi"
      )
    : null;

function capitalizeFirst(str) {
  const s = String(str || "").trim();
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function renderTextWithClickableTraits(text, onClickTrait) {
  if (!text || !INLINE_TRAIT_REGEX) return text;
  const parts = [];
  let lastIndex = 0;
  let match;
  INLINE_TRAIT_REGEX.lastIndex = 0;

  while ((match = INLINE_TRAIT_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const matchedText = match[0];
    const traitInfo = lookupTrait(matchedText);
    if (traitInfo) {
      parts.push(
        <button
          key={`${match.index}-${matchedText}`}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClickTrait(matchedText, traitInfo);
          }}
          title={`Click to view ${traitInfo.name} trait rules`}
          className="inline cursor-pointer font-semibold text-fuchsia-300 underline decoration-fuchsia-400/80 decoration-dotted underline-offset-2 transition hover:text-fuchsia-200"
        >
          {matchedText}
        </button>
      );
    } else {
      parts.push(matchedText);
    }
    lastIndex = match.index + matchedText.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

/**
 * Merges consecutive standalone sub-ability title + ordinal level paragraphs
 * (e.g., ["Masterful Hunter Upgrade", "17th"]) into structured upgrade headers.
 */
function parseStructuredBlocks(rawText) {
  const rawParas = String(rawText || "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const blocks = [];
  for (let i = 0; i < rawParas.length; i += 1) {
    const cur = rawParas[i];
    const next = rawParas[i + 1];

    // Pattern: "Masterful Hunter Upgrade" followed by "17th"
    if (
      next &&
      /^\d+(?:st|nd|rd|th)$/i.test(next) &&
      /^[A-Z][A-Za-z0-9'’ -]{3,50}$/.test(cur) &&
      /upgrade|mastery|specialization|advantage|ability|feature/i.test(cur)
    ) {
      const lvlNum = Number(next.replace(/\D/g, "")) || 1;
      blocks.push({ type: "upgrade-header", title: cur, level: lvlNum });
      i += 1;
      continue;
    }

    // Pattern: paragraph starts with a milestone like "At 11th level, ..."
    const mMatch = cur.match(MILESTONE_LINE_REGEX);
    if (mMatch) {
      blocks.push({
        type: "milestone",
        heading: mMatch[1].trim(),
        body: capitalizeFirst(mMatch[2].trim())
      });
      continue;
    }

    // Pattern: inline "At Nth level, ..." inside a longer paragraph
    const inlineLvlMatch = cur.match(
      /^(.*?)\s+(At\s+\d+(?:st|nd|rd|th)\s+level\b.*)$/i
    );
    if (inlineLvlMatch && inlineLvlMatch[1].length > 25) {
      blocks.push({ type: "paragraph", text: inlineLvlMatch[1].trim() });
      const splitM = inlineLvlMatch[2]
        .trim()
        .match(/^(At\s+\d+(?:st|nd|rd|th)\s+level)[,:]?\s*(.*)$/i);
      if (splitM) {
        blocks.push({
          type: "milestone",
          heading: splitM[1].trim(),
          body: capitalizeFirst(splitM[2].trim())
        });
      } else {
        blocks.push({ type: "paragraph", text: inlineLvlMatch[2].trim() });
      }
      continue;
    }

    // Pattern: Degree of Success line
    const degMatch = cur.match(DEGREE_LINE_REGEX);
    if (degMatch) {
      blocks.push({
        type: "degree",
        label: degMatch[1],
        body: degMatch[2]
      });
      continue;
    }

    // Pattern: "Enshrouded The die size..." (starts with an FF2E trait name followed by uppercase sentence)
    const leadingTraitMatch = cur.match(
      /^(Enshrouded|Hunter['’]s Shroud|Darkside|Flourishing|Cursebound)\s+([A-Z].*)$/s
    );
    if (leadingTraitMatch) {
      blocks.push({
        type: "trait-callout",
        traitName: leadingTraitMatch[1],
        body: leadingTraitMatch[2]
      });
      continue;
    }

    blocks.push({ type: "paragraph", text: cur });
  }
  return blocks;
}

export default function FormattedRulesText({
  text = "",
  className = "",
  compact = false
}) {
  const [activeTrait, setActiveTrait] = useState(null);

  const blocks = useMemo(() => parseStructuredBlocks(text), [text]);
  if (!text || blocks.length === 0) return null;

  const textSize = compact ? "text-xs" : "text-sm";
  const openTrait = (label, info) => setActiveTrait({ label, info });

  return (
    <>
      <div className={`space-y-2.5 ${className}`}>
        {blocks.map((blk, idx) => {
          if (blk.type === "upgrade-header") {
            return (
              <div
                key={idx}
                className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-700/80 pt-3"
              >
                <span className="text-base font-extrabold tracking-tight text-white">
                  {blk.title}
                </span>
                <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-extrabold text-amber-300">
                  Level {blk.level}
                </span>
              </div>
            );
          }

          if (blk.type === "milestone") {
            return (
              <div key={idx} className="pt-1.5 space-y-0.5">
                <div className="text-sm font-extrabold tracking-wide text-amber-300">
                  {blk.heading}
                </div>
                {blk.body && (
                  <p
                    className={`whitespace-pre-line leading-relaxed text-slate-200 ${textSize}`}
                  >
                    {renderTextWithClickableTraits(blk.body, openTrait)}
                  </p>
                )}
              </div>
            );
          }

          if (blk.type === "trait-callout") {
            const info = lookupTrait(blk.traitName);
            return (
              <p
                key={idx}
                className={`whitespace-pre-line leading-relaxed text-slate-200 ${textSize}`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openTrait(blk.traitName, info);
                  }}
                  title={`Click to view ${blk.traitName} trait rules`}
                  className="mr-1.5 inline cursor-pointer font-extrabold text-fuchsia-300 underline decoration-fuchsia-400/80 decoration-dotted underline-offset-2 transition hover:text-fuchsia-200"
                >
                  {blk.traitName}:
                </button>
                {renderTextWithClickableTraits(blk.body, openTrait)}
              </p>
            );
          }

          if (blk.type === "degree") {
            const color = /critical success/i.test(blk.label)
              ? "text-emerald-300"
              : /success/i.test(blk.label)
              ? "text-sky-300"
              : /critical failure/i.test(blk.label)
              ? "text-rose-400"
              : "text-amber-300";
            return (
              <p
                key={idx}
                className={`whitespace-pre-line leading-relaxed text-slate-200 ${textSize}`}
              >
                <strong className={`font-extrabold ${color}`}>
                  {blk.label}:
                </strong>{" "}
                {renderTextWithClickableTraits(blk.body, openTrait)}
              </p>
            );
          }

          return (
            <p
              key={idx}
              className={`whitespace-pre-line leading-relaxed text-slate-200 ${textSize}`}
            >
              {renderTextWithClickableTraits(blk.text, openTrait)}
            </p>
          );
        })}
      </div>

      {activeTrait && (
        <TraitDefinitionModal
          traitLabel={activeTrait.label}
          traitInfo={activeTrait.info}
          onClose={() => setActiveTrait(null)}
        />
      )}
    </>
  );
}
