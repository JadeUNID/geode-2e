import React, { useMemo, useState } from "react";
import traitsData from "../data/traits.json";
import conditionsData from "../data/conditions.json";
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
 *  - Clickable inline Condition highlights (e.g., Frightened 2, Sickened 1,
 *    Off-Guard, Flat-Footed, Dazzled, Paralyzed, Prone, etc.) that open the
 *    Condition Definition modal in-place.
 *  - Clickable inline FF2E Key Term / Trait highlights (e.g., Enshrouded,
 *    Hunter's Shroud, Darkside, Furinkazan, Runic, etc.) that open the Trait
 *    Definition modal in-place.
 * ---------------------------------------------------------------------------
 */

const MILESTONE_LINE_REGEX =
  /^(?:(At\s+\d+(?:st|nd|rd|th)\s+level|Level\s+\d+|Heightened\s*\([^)]+\)|(?:Trained|Expert|Master|Legendary)(?:\s*\([^)]+\))?|Upgrade\s*\([^)]+\))\b[:,]?)(.*)$/i;

const DEGREE_LINE_REGEX =
  /^(Critical Success|Success|Failure|Critical Failure)\b\s*[:\-–]?\s*(.*)$/i;

// ---------------------------------------------------------------------------
// Condition Lookup & Regex (all 43 PF2E/FF2E conditions + legacy Flat-Footed)
// ---------------------------------------------------------------------------
const CONDITION_MAP = new Map();
for (const c of conditionsData || []) {
  const key = String(c.name || "").trim().toLowerCase();
  if (key) {
    CONDITION_MAP.set(key, c);
    CONDITION_MAP.set(String(c.id || "").trim().toLowerCase(), c);
  }
}
// Legacy PF2E alias: "flat-footed" / "flat footed" -> "Off-Guard"
const OFF_GUARD_COND = CONDITION_MAP.get("off-guard");
if (OFF_GUARD_COND) {
  CONDITION_MAP.set("flat-footed", OFF_GUARD_COND);
  CONDITION_MAP.set("flat footed", OFF_GUARD_COND);
  CONDITION_MAP.set("off guard", OFF_GUARD_COND);
}

export function lookupCondition(rawText) {
  const clean = String(rawText || "")
    .trim()
    .toLowerCase()
    .replace(/\s+\d+$/, "")
    .trim();
  if (!clean) return null;
  return CONDITION_MAP.get(clean) || null;
}

const CONDITION_PATTERNS = (() => {
  const items = [];
  for (const c of conditionsData || []) {
    const name = String(c.name || "").trim();
    if (!name) continue;
    const escaped = name
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/[-\s]+/g, "[-\\s]+");
    items.push({
      sortLen: name.length,
      pattern: c.valued ? `${escaped}(?:\\s+\\d+)?` : escaped
    });
  }
  // Legacy PF2E "flat-footed" alias -> Off-Guard
  items.push({ sortLen: 11, pattern: "flat[-\\s]+footed" });
  items.sort((a, b) => b.sortLen - a.sortLen);
  return items.map((x) => x.pattern);
})();

// Build clickable inline FF2E Key Term regex (strictly mechanical key terms, skipping everyday words & class/ancestry nouns)
const FF2E_INLINE_TERMS = (() => {
  const terms = [];
  const skipGeneric = new Set([
    // Generic English / everyday game words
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
    "ff2e",
    "time",
    "ice",
    "wind",
    "white",
    "black",
    "blue",
    "green",
    "holy",
    "shadow",
    "cycle",
    "palette",
    "reckless",
    "professional",
    "summoning",
    "conjury",
    "geomancy",
    "necromancy",
    "thaumaturgy",
    "arcanima",
    "bardic",
    "mystic",
    // Class & Ancestry nouns (those show as badges on cards, not noisy inline prose links)
    "arcanist",
    "astrologian",
    "attacker",
    "bard",
    "beastmaster",
    "berserker",
    "blaster",
    "blue mage",
    "celebrant",
    "chemist",
    "conjurer",
    "culinarian",
    "dancer",
    "defender",
    "disciple",
    "dragoon",
    "elementalist",
    "engineer",
    "enhancer",
    "fighter",
    "gunner",
    "healer",
    "illusionist",
    "jammer",
    "knight",
    "machinist",
    "monk",
    "ranger",
    "reaper",
    "red mage",
    "rune fencer",
    "sage",
    "samurai",
    "seed",
    "sword saint",
    "thaumaturge",
    "thief",
    "viper",
    "warmage",
    "au ra",
    "elezen",
    "hrothgar",
    "hyur",
    "lalafell",
    "miqo'te",
    "roegadyn",
    "viera",
    "aetherkin",
    "android",
    "animated",
    "bangaa",
    "burmecian",
    "chocokin",
    "cloudkin",
    "dwarf",
    "forgekin",
    "gria",
    "loporrit",
    "lupin",
    "lynian",
    "mandragora",
    "moogle",
    "nimblekin",
    "nu mou",
    "proudkin",
    "qu",
    "slood",
    "wavekin",
    "yeti",
    // Generic metadata / subclass-label nouns (badges on cards, not noisy inline prose links)
    "class",
    "subclass",
    "heritage",
    "ancestry",
    "background",
    "anchor",
    "connection",
    "instinct",
    "muse",
    "particles",
    "phenomena",
    "sentiment",
    "techniques",
    "lightning"
  ]);
  for (const t of traitsData || []) {
    if (t.system !== "FF2E") continue;
    const name = String(t.name || "").trim();
    if (!name || name.length < 3) continue;
    if (skipGeneric.has(name.toLowerCase())) continue;
    // Skip if already matched as a condition (e.g., Cursebound)
    if (CONDITION_MAP.has(name.toLowerCase())) continue;
    terms.push(name);
  }
  return Array.from(new Set(terms)).sort((a, b) => b.length - a.length);
})();

const TRAIT_PATTERNS = FF2E_INLINE_TERMS.map((t) =>
  t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/['’]/g, "['’]")
);

// Combined single-pass regex matching BOTH Conditions and FF2E Key Terms (longest first)
const COMBINED_INLINE_REGEX = (() => {
  const all = [...CONDITION_PATTERNS, ...TRAIT_PATTERNS];
  if (all.length === 0) return null;
  return new RegExp(`\\b(${all.join("|")})\\b`, "gi");
})();

function capitalizeFirst(str) {
  const s = String(str || "").trim();
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function renderTextWithClickableTerms(
  text,
  onClickTrait,
  onClickCondition,
  ignoreConditionSet = null
) {
  if (!text || !COMBINED_INLINE_REGEX) return text;
  const parts = [];
  let lastIndex = 0;
  let match;
  COMBINED_INLINE_REGEX.lastIndex = 0;

  while ((match = COMBINED_INLINE_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const matchedText = match[0];

    // Check Condition first (covers valued conditions like "frightened 2" & "flat-footed")
    const condInfo = lookupCondition(matchedText);
    const isIgnoredCond =
      condInfo &&
      ignoreConditionSet &&
      (ignoreConditionSet.has(matchedText.toLowerCase()) ||
        ignoreConditionSet.has(String(condInfo.name || "").toLowerCase()));

    if (condInfo && !isIgnoredCond) {
      parts.push(
        <button
          key={`cond-${match.index}-${matchedText}`}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClickCondition(matchedText, condInfo);
          }}
          title={`Click to view ${condInfo.name} condition rules`}
          className="inline cursor-pointer font-semibold text-rose-300 underline decoration-rose-400/80 decoration-dotted underline-offset-2 transition hover:text-rose-200"
        >
          {matchedText}
        </button>
      );
    } else if (isIgnoredCond) {
      parts.push(matchedText);
    } else {
      const traitInfo = lookupTrait(matchedText);
      if (traitInfo) {
        parts.push(
          <button
            key={`trait-${match.index}-${matchedText}`}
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
    }
    lastIndex = match.index + matchedText.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export function ConditionDefinitionModal({
  matchedLabel,
  conditionInfo,
  onClose,
  onSelectCondition,
  onSelectTrait
}) {
  if (!conditionInfo) return null;
  const isLegacyFlatFooted = /flat[-\s]?footed/i.test(String(matchedLabel || ""));
  const valueMatch = String(matchedLabel || "").match(/\s+(\d+)$/);
  const matchedVal = valueMatch ? valueMatch[1] : null;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[82vh] w-full max-w-md overflow-y-auto rounded-2xl border border-rose-500/45 bg-slate-900 p-5 text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-rose-500/20 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-rose-300">
                Condition
              </span>
              {conditionInfo.valued && (
                <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                  {matchedVal ? `Value ${matchedVal}` : "Valued"}
                </span>
              )}
              {isLegacyFlatFooted && (
                <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                  Remaster: Off-Guard
                </span>
              )}
            </div>
            <h3 className="mt-1.5 text-lg font-extrabold text-white">
              {conditionInfo.name}
              {matchedVal ? ` ${matchedVal}` : ""}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-bold text-slate-300 hover:border-rose-400 hover:text-white"
          >
            Close
          </button>
        </div>

        <div className="mt-3.5 text-sm leading-relaxed text-slate-200">
          {renderTextWithClickableTerms(
            conditionInfo.description || "No condition rules description available.",
            (lbl, info) => onSelectTrait?.(lbl, info),
            (lbl, info) => onSelectCondition?.(lbl, info)
          )}
        </div>
      </div>
    </div>
  );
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

    // Pattern: Thaumaturge "Manifestation\n..." or "Manifestation Heightened (...)\n..."
    const manifHeightMatch = cur.match(
      /^(Manifestation\s+Heightened\s*\([^)]+\))\s*(?:\n|:?\s+)([\s\S]+)$/i
    );
    if (manifHeightMatch) {
      blocks.push({
        type: "milestone",
        heading: manifHeightMatch[1].trim(),
        body: manifHeightMatch[2].trim()
      });
      continue;
    }

    const manifMatch = cur.match(
      /^(Manifestation)\s*(?:\n|:?\s+)([\s\S]+)$/i
    );
    if (manifMatch) {
      blocks.push({
        type: "milestone",
        heading: "Manifestation",
        body: manifMatch[2].trim()
      });
      continue;
    }

    // Pattern: Formatted FF2E upcast line "2nd - Miasma II: The damage increases to 2d6."
    const upcastSpellMatch = cur.match(
      /^(\d+(?:st|nd|rd|th))\s*-\s*([^:\n]{2,45}):\s*(.*)$/s
    );
    if (upcastSpellMatch) {
      blocks.push({
        type: "upcast-spell",
        rank: upcastSpellMatch[1].trim(),
        spellName: upcastSpellMatch[2].trim(),
        body: upcastSpellMatch[3].trim()
      });
      continue;
    }

    // Pattern: "Field Discovery (5th) You have calculated..." / "Advanced Vials (11th) ..."
    const parenLvlMatch = cur.match(
      /^([A-Z][A-Za-z0-9'’\-—– ]{1,48}?)\s*\((\d+)(?:st|nd|rd|th)\)\s*:?\s*(.*)$/s
    );
    if (parenLvlMatch) {
      blocks.push({
        type: "named-level",
        title: parenLvlMatch[1].trim(),
        level: Number(parenLvlMatch[2]) || 1,
        body: parenLvlMatch[3].trim()
      });
      continue;
    }

    // Pattern: Leading bold statblock / subclass metadata label (Requirements, Trigger, Frequency, Special, Formulas, Style Skill, Deeds, Gunner's Reload, etc.)
    const labelMatch = cur.match(
      /^(Requirements|Prerequisites|Trigger|Frequency|Tradition|Traditions|Range|Area|Targets|Duration|Defense|Saving Throw|Cost|Blood Price|Special|Formulas|Style Skill|Deeds|Gunner['’]s Reload|Paradigm Weapons|Field Benefit|Field Vials|Instinct Ability|Specialization Ability|Raging Resistance|Anathema|Acts of Leadership|Granted Spell|Level 1 Feat|Darkness spell)\s*:?\s+(.+)$/s
    );
    if (labelMatch) {
      blocks.push({
        type: "labeled",
        label: labelMatch[1].trim(),
        body: labelMatch[2].trim()
      });
      continue;
    }

    // Pattern: Standalone sub-heading (e.g., "Gear And Your Avatar", "Lost And Altered Actions")
    if (
      cur.length >= 4 &&
      cur.length <= 44 &&
      !cur.includes("\n") &&
      !/[.!?;:]$/.test(cur) &&
      /^[A-Z][A-Za-z0-9'’ -]+$/.test(cur) &&
      next &&
      next.length > 40
    ) {
      blocks.push({ type: "subheading", title: cur });
      continue;
    }

    blocks.push({ type: "paragraph", text: cur });
  }
  return blocks;
}

export default function FormattedRulesText({
  text = "",
  className = "",
  compact = false,
  ignoreConditions = []
}) {
  const [activeTrait, setActiveTrait] = useState(null);
  const [activeCondition, setActiveCondition] = useState(null);

  const ignoreConditionSet = useMemo(() => {
    if (!Array.isArray(ignoreConditions) || ignoreConditions.length === 0) {
      return null;
    }
    return new Set(ignoreConditions.map((c) => String(c || "").trim().toLowerCase()));
  }, [ignoreConditions]);

  const blocks = useMemo(() => parseStructuredBlocks(text), [text]);
  if (!text || blocks.length === 0) return null;

  const textSize = compact ? "text-xs" : "text-sm";
  const openTrait = (label, info) => {
    setActiveCondition(null);
    setActiveTrait({ label, info });
  };
  const openCondition = (label, info) => {
    setActiveTrait(null);
    setActiveCondition({ label, info });
  };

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

          if (blk.type === "upcast-spell") {
            return (
              <p
                key={idx}
                className={`whitespace-pre-line leading-relaxed text-slate-200 ${textSize}`}
              >
                <strong className="font-extrabold text-amber-300">
                  {blk.rank} - {blk.spellName}:
                </strong>{" "}
                {renderTextWithClickableTerms(
                  blk.body,
                  openTrait,
                  openCondition,
                  ignoreConditionSet
                )}
              </p>
            );
          }

          if (blk.type === "named-level") {
            const ord =
              blk.level === 1
                ? "1st"
                : blk.level === 2
                ? "2nd"
                : blk.level === 3
                ? "3rd"
                : `${blk.level}th`;
            return (
              <div
                key={idx}
                className="mt-3 space-y-1 border-t border-slate-800/80 pt-2.5 first:mt-0 first:border-t-0 first:pt-0"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-extrabold tracking-tight text-white">
                    {blk.title} ({ord})
                  </span>
                  <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-amber-300">
                    Lv {blk.level}
                  </span>
                </div>
                {blk.body && (
                  <p
                    className={`whitespace-pre-line leading-relaxed text-slate-200 ${textSize}`}
                  >
                    {renderTextWithClickableTerms(
                      blk.body,
                      openTrait,
                      openCondition,
                      ignoreConditionSet
                    )}
                  </p>
                )}
              </div>
            );
          }

          if (blk.type === "subheading") {
            return (
              <div
                key={idx}
                className="pt-2 text-xs font-extrabold uppercase tracking-wider text-amber-300"
              >
                {blk.title}
              </div>
            );
          }

          if (blk.type === "labeled") {
            return (
              <p
                key={idx}
                className={`whitespace-pre-line leading-relaxed text-slate-200 ${textSize}`}
              >
                <strong className="font-extrabold text-white">
                  {blk.label}:
                </strong>{" "}
                {renderTextWithClickableTerms(
                  blk.body,
                  openTrait,
                  openCondition,
                  ignoreConditionSet
                )}
              </p>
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
                    {renderTextWithClickableTerms(
                      blk.body,
                      openTrait,
                      openCondition,
                      ignoreConditionSet
                    )}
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
                {renderTextWithClickableTerms(
                  blk.body,
                  openTrait,
                  openCondition,
                  ignoreConditionSet
                )}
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
                {renderTextWithClickableTerms(
                  blk.body,
                  openTrait,
                  openCondition,
                  ignoreConditionSet
                )}
              </p>
            );
          }

          return (
            <p
              key={idx}
              className={`whitespace-pre-line leading-relaxed text-slate-200 ${textSize}`}
            >
              {renderTextWithClickableTerms(
                blk.text,
                openTrait,
                openCondition,
                ignoreConditionSet
              )}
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

      {activeCondition && (
        <ConditionDefinitionModal
          matchedLabel={activeCondition.label}
          conditionInfo={activeCondition.info}
          onClose={() => setActiveCondition(null)}
          onSelectCondition={openCondition}
          onSelectTrait={openTrait}
        />
      )}
    </>
  );
}
