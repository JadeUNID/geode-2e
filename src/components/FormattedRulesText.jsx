import React, { useMemo, useState } from "react";
import traitsData from "../data/traits.json";
import conditionsData from "../data/conditions.json";
import generalFeatsData from "../data/generalFeats.json";
import skillFeatsData from "../data/skillFeats.json";
import classesData from "../data/classes.json";
import ancestriesData from "../data/ancestries.json";
import archetypesData from "../data/archetypes.json";
import ActionGlyph from "./ActionGlyph";
import TraitList, { TraitDefinitionModal, lookupTrait } from "./TraitBadge";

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
  /^(?:(At\s+\d+(?:st|nd|rd|th)\s+level|Level\s+\d+|Heightened\s*\([^)]+\)|(?:Trained|Expert|Master|Legendary)(?:\s*\([^)]+\))?|Upgrade\s*\([^)]+\))\b[:,]?)([\s\S]*)$/i;

const DEGREE_LINE_REGEX =
  /^(Critical Success|Success|Failure|Critical Failure)\b\s*[:\-–]?\s*([\s\S]*)$/i;

const INLINE_DEGREE_PHRASE_REGEX =
  /\b(?:(?:on\s+a|rolls?\s+a|gets?\s+a|as\s+a|becomes?\s+a|instead\s+of\s+a|upgrade[ds]?\s+(?:a\s+|the\s+)?|downgrade[ds]?\s+(?:a\s+|the\s+)?)\s+(critical\s+success|critical\s+failure|success|failure)\b|(critical\s+success|critical\s+failure)\b)/gi;

function getDegreeColorClass(label) {
  const lower = String(label || "").toLowerCase();
  if (lower.includes("critical success")) return "text-emerald-300";
  if (lower.includes("critical failure")) return "text-rose-400";
  if (lower.includes("success")) return "text-sky-300";
  return "text-orange-400";
}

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
    if (t.system !== "FF2E" && t.system !== "SF2E") continue;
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

// ---------------------------------------------------------------------------
// Global Feat Lookup Map (O(1) — covers General, Skill, Class, Ancestry & Archetype Feats)
// ---------------------------------------------------------------------------
const FEAT_STOP_NAMES = new Set([
  "hit points",
  "saving throw",
  "saving throws",
  "armor class",
  "spell attack",
  "spell dc",
  "class dc",
  "focus point",
  "focus points",
  "focus pool",
  "focus spell",
  "free action",
  "single action",
  "critical hit",
  "critical success",
  "critical failure",
  "daily preparations",
  "make a strike",
  "melee strike",
  "ranged strike",
  "unarmed attack",
  "skill feat",
  "general feat",
  "class feat",
  "ancestry feat",
  "archetype feat",
  "dedication feat",
  "skill increase",
  "attribute boost",
  "limit break",
  "weapon art",
  "light armor",
  "medium armor",
  "heavy armor",
  "simple weapons",
  "martial weapons",
  "advanced weapons",
  "darkvision",
  "low-light vision",
  "scent"
]);

const SINGLE_WORD_AUTO_FEATS = new Set([
  "assurance",
  "diehard",
  "toughness",
  "fleet",
  "forager",
  "multilingual",
  "streetwise",
  "catfall",
  "healer",
  "cackle",
  "counterspell"
]);

function normFeatKey(str) {
  return String(str || "")
    .trim()
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ");
}

const FEAT_LOOKUP_MAP = (() => {
  const map = new Map();
  const register = (feat, categoryLabel) => {
    if (!feat || !feat.name) return;
    const rawName = String(feat.name).trim();
    const key = normFeatKey(rawName);
    if (!key || key.length < 3 || FEAT_STOP_NAMES.has(key)) return;
    if (CONDITION_MAP.has(key)) return;
    if (!map.has(key)) {
      map.set(key, {
        ...feat,
        _featCategory: categoryLabel
      });
    }
    // Also index stripped parenthetical name if unique (e.g., "Specialty Crafting")
    const noParen = key.replace(/\s*\([^)]*\)/g, "").trim();
    if (noParen && noParen !== key && noParen.length >= 4 && !FEAT_STOP_NAMES.has(noParen) && !map.has(noParen)) {
      map.set(noParen, {
        ...feat,
        _featCategory: categoryLabel
      });
    }
  };

  for (const f of skillFeatsData || []) register(f, "Skill Feat");
  for (const f of generalFeatsData || []) register(f, "General Feat");
  for (const c of classesData || []) {
    for (const f of c.feats || []) register(f, `${c.name} Class Feat`);
  }
  for (const a of ancestriesData || []) {
    for (const f of a.feats || []) register(f, `${a.name} Ancestry Feat`);
  }
  for (const arch of archetypesData || []) {
    if (arch.dedicationFeat) register(arch.dedicationFeat, `${arch.name} Dedication`);
    for (const f of arch.feats || []) register(f, `${arch.name} Archetype Feat`);
  }
  return map;
})();

export function lookupFeat(rawName) {
  const key = normFeatKey(rawName);
  if (!key) return null;
  return FEAT_LOOKUP_MAP.get(key) || null;
}

function capitalizeFirst(str) {
  const s = String(str || "").trim();
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Finds inline feat references in plain text using fast O(1) dictionary lookups
 * (zero huge regexes):
 *  1) Any feat explicitly followed by "[skill|general|class|ancestry|...] feat"
 *     (supports 1-word and multi-word feats like "Assurance skill feat", "Holy Castigation feat").
 *  2) Any Title-Cased 2–4 word feat name (e.g., "Experienced Tracker", "Shield Block",
 *     "Battle Medicine", "SeeD Dedication") or unambiguous single-word feat.
 */
function findInlineFeatMatches(text) {
  if (!text || text.length < 4) return [];
  const matches = [];
  const occupied = [];
  const overlaps = (start, end) =>
    occupied.some(([s, e]) => start < e && end > s);

  const FEAT_QUAL =
    "(?:(?:skill|general|class|ancestry|archetype|dedication|bonus|ranger|conjurer|knight|monk|fighter|arcanist|thaumaturge|samurai|reaper|berserker|gunner|thief|bard|chemist|dancer|dragoon|engineer|healer|illusionist|jammer|machinist|sage|viper|warmage|red mage|blue mage|sword saint|rune fencer)\\s+)*";

  // Pass 1: Explicit "<Feat Name> [qualifier] feat" context (allows 1..5 words, including single-word feats)
  const ctxRe = new RegExp(
    `([A-Z][A-Za-z0-9'’\\-]*(?:\\s+(?:of|the|to|in|and|for|on|with|a|an|[A-Z][A-Za-z0-9'’\\-]*)){0,4})(?=\\s+${FEAT_QUAL}feats?\\b)`,
    "g"
  );
  let m;
  while ((m = ctxRe.exec(text)) !== null) {
    const fullPhrase = m[1];
    const words = fullPhrase.split(/\s+/);
    // Try longest suffix of the captured phrase (handles leading words like "You gain the Holy Castigation")
    for (let i = 0; i < words.length; i += 1) {
      const candidate = words.slice(i).join(" ");
      const feat = lookupFeat(candidate);
      if (feat) {
        const offsetInFull = fullPhrase.lastIndexOf(candidate);
        const start = m.index + offsetInFull;
        const end = start + candidate.length;
        if (!overlaps(start, end)) {
          matches.push({ start, end, text: candidate, feat });
          occupied.push([start, end]);
        }
        break;
      }
    }
  }

  // Pass 2: Title-Cased multi-word spans (2..5 words) anywhere in prose -> O(1) FEAT_LOOKUP_MAP check
  const titleSpanRe =
    /\b([A-Z][A-Za-z0-9'’\-]+(?:\s+(?:of|the|to|in|and|for|on|with|a|an|[A-Z][A-Za-z0-9'’\-]+)){1,4})\b/g;
  while ((m = titleSpanRe.exec(text)) !== null) {
    const span = m[1];
    const spanStart = m.index;
    const tokens = span.split(/\s+/);
    // Walk windows longest-first inside this Title-Cased span
    let cursor = 0;
    while (cursor < tokens.length) {
      let matchedLen = 0;
      for (let len = Math.min(5, tokens.length - cursor); len >= 2; len -= 1) {
        const sub = tokens.slice(cursor, cursor + len).join(" ");
        if (!/^[A-Z]/.test(sub) || sub.length < 7) continue;
        const feat = lookupFeat(sub);
        if (feat) {
          // Compute exact character offset
          const prefixStr = tokens.slice(0, cursor).join(" ");
          const start = spanStart + (prefixStr ? prefixStr.length + 1 : 0);
          const end = start + sub.length;
          if (!overlaps(start, end)) {
            matches.push({ start, end, text: sub, feat });
            occupied.push([start, end]);
          }
          matchedLen = len;
          break;
        }
      }
      cursor += matchedLen > 0 ? matchedLen : 1;
    }
  }

  // Pass 3: Unambiguous Title-Cased single-word feats (e.g. Diehard, Toughness, Assurance)
  const singleRe = /\b([A-Z][a-z]{4,18})\b/g;
  while ((m = singleRe.exec(text)) !== null) {
    const word = m[1];
    if (!SINGLE_WORD_AUTO_FEATS.has(word.toLowerCase())) continue;
    const feat = lookupFeat(word);
    if (!feat) continue;
    const start = m.index;
    const end = start + word.length;
    if (!overlaps(start, end)) {
      matches.push({ start, end, text: word, feat });
      occupied.push([start, end]);
    }
  }

  return matches.sort((a, b) => a.start - b.start);
}

function renderPlainSegmentWithFeats(text, keyPrefix, onClickFeat) {
  if (!text || !onClickFeat) return text;
  const featMatches = findInlineFeatMatches(text);
  if (featMatches.length === 0) return text;

  const out = [];
  let cursor = 0;
  for (const fm of featMatches) {
    if (fm.start > cursor) {
      out.push(text.slice(cursor, fm.start));
    }
    out.push(
      <button
        key={`${keyPrefix}-feat-${fm.start}-${fm.text}`}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClickFeat(fm.text, fm.feat);
        }}
        title={`Click to view ${fm.feat.name} feat rules`}
        className="inline cursor-pointer font-semibold text-emerald-300 underline decoration-emerald-400/80 decoration-dotted underline-offset-2 transition hover:text-emerald-200"
      >
        {fm.text}
      </button>
    );
    cursor = fm.end;
  }
  if (cursor < text.length) {
    out.push(text.slice(cursor));
  }
  return out;
}

export function renderTextWithClickableTerms(
  text,
  onClickTrait,
  onClickCondition,
  ignoreConditionSet = null,
  onClickFeat = null
) {
  if (!text) return text;
  if (!COMBINED_INLINE_REGEX) {
    return onClickFeat ? renderPlainSegmentWithFeats(text, "root", onClickFeat) : text;
  }

  // First find inline feat matches so multi-word feat names (e.g. "Experienced Tracker") aren't broken up mid-phrase
  const featMatches = onClickFeat ? findInlineFeatMatches(text) : [];
  const isInsideFeat = (start, end) =>
    featMatches.some((fm) => start < fm.end && end > fm.start);

  // Collect all non-overlapping tokens (Inline Action Glyphs + Feats + Conditions + FF2E Traits)
  const tokens = [];

  const INLINE_ACTION_TOKEN_REGEX =
    /\[(1-action|2-actions|3-actions|reaction|free-action)\]/gi;
  let actMatch;
  while ((actMatch = INLINE_ACTION_TOKEN_REGEX.exec(text)) !== null) {
    const rawKey = actMatch[1].toLowerCase();
    const mappedCost =
      rawKey === "1-action"
        ? "1"
        : rawKey === "2-actions"
        ? "2"
        : rawKey === "3-actions"
        ? "3"
        : rawKey === "reaction"
        ? "reaction"
        : "free";
    tokens.push({
      kind: "action",
      start: actMatch.index,
      end: actMatch.index + actMatch[0].length,
      text: actMatch[0],
      cost: mappedCost
    });
  }

  const overlapsAction = (s, e) => tokens.some((t) => s < t.end && e > t.start);
  for (const fm of featMatches) {
    if (overlapsAction(fm.start, fm.end)) continue;
    tokens.push({
      kind: "feat",
      start: fm.start,
      end: fm.end,
      text: fm.text,
      data: fm.feat
    });
  }

  let match;
  COMBINED_INLINE_REGEX.lastIndex = 0;
  while ((match = COMBINED_INLINE_REGEX.exec(text)) !== null) {
    const start = match.index;
    const end = start + match[0].length;
    if (isInsideFeat(start, end) || overlapsAction(start, end)) continue;
    tokens.push({
      kind: "term",
      start,
      end,
      text: match[0]
    });
  }

  // Also color-code inline degree-of-success phrases (e.g., "on a critical failure", "roll a success", "get a critical success")
  const overlapsExisting = (s, e) => tokens.some((t) => s < t.end && e > t.start);
  INLINE_DEGREE_PHRASE_REGEX.lastIndex = 0;
  while ((match = INLINE_DEGREE_PHRASE_REGEX.exec(text)) !== null) {
    const degText = match[1] || match[2];
    if (!degText) continue;
    const degOffset = match[0].toLowerCase().lastIndexOf(degText.toLowerCase());
    if (degOffset < 0) continue;
    const start = match.index + degOffset;
    const end = start + degText.length;
    if (overlapsExisting(start, end)) continue;
    tokens.push({
      kind: "degree",
      start,
      end,
      text: text.slice(start, end)
    });
  }

  if (tokens.length === 0) return text;
  tokens.sort((a, b) => a.start - b.start);

  const parts = [];
  let lastIndex = 0;

  for (const tok of tokens) {
    if (tok.start < lastIndex) continue;
    if (tok.start > lastIndex) {
      parts.push(text.slice(lastIndex, tok.start));
    }

    if (tok.kind === "action") {
      parts.push(
        <ActionGlyph
          key={`act-${tok.start}-${tok.cost}`}
          cost={tok.cost}
          className="mx-0.5 align-middle"
        />
      );
      lastIndex = tok.end;
      continue;
    }

    if (tok.kind === "degree") {
      parts.push(
        <strong
          key={`deg-${tok.start}-${tok.text}`}
          className={`font-bold ${getDegreeColorClass(tok.text)}`}
        >
          {tok.text}
        </strong>
      );
      lastIndex = tok.end;
      continue;
    }

    if (tok.kind === "feat") {
      parts.push(
        <button
          key={`feat-${tok.start}-${tok.text}`}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClickFeat(tok.text, tok.data);
          }}
          title={`Click to view ${tok.data.name} feat rules`}
          className="inline cursor-pointer font-semibold text-emerald-300 underline decoration-emerald-400/80 decoration-dotted underline-offset-2 transition hover:text-emerald-200"
        >
          {tok.text}
        </button>
      );
      lastIndex = tok.end;
      continue;
    }

    const matchedText = tok.text;
    const condInfo = lookupCondition(matchedText);
    const isIgnoredCond =
      condInfo &&
      ignoreConditionSet &&
      (ignoreConditionSet.has(matchedText.toLowerCase()) ||
        ignoreConditionSet.has(String(condInfo.name || "").toLowerCase()));

    if (condInfo && !isIgnoredCond) {
      parts.push(
        <button
          key={`cond-${tok.start}-${matchedText}`}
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
        const traitLinkColor =
          traitInfo.system === "SF2E"
            ? "text-purple-300 decoration-purple-400/80 hover:text-purple-200"
            : traitInfo.system === "FF2E"
            ? "text-sky-300 decoration-sky-400/80 hover:text-sky-200"
            : "text-red-300 decoration-red-400/80 hover:text-red-200";
        parts.push(
          <button
            key={`trait-${tok.start}-${matchedText}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClickTrait(matchedText, traitInfo);
            }}
            title={`Click to view ${traitInfo.name} (${traitInfo.system || "PF2E"}) trait rules`}
            className={`inline cursor-pointer font-semibold underline decoration-dotted underline-offset-2 transition ${traitLinkColor}`}
          >
            {matchedText}
          </button>
        );
      } else {
        parts.push(matchedText);
      }
    }
    lastIndex = tok.end;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export function FeatDefinitionModal({
  featInfo,
  onClose,
  onSelectCondition,
  onSelectTrait,
  onSelectFeat
}) {
  if (!featInfo) return null;

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-emerald-500/45 bg-slate-900 text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-800 bg-slate-950 px-5 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                {featInfo._featCategory || "Feat"}
              </span>
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                Level {featInfo.level ?? 1}
              </span>
              {featInfo.system === "FF2E" && (
                <span className="rounded border border-sky-500/50 bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-sky-200">
                  FF2E
                </span>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-extrabold text-white">
                {featInfo.name}
              </h3>
              {featInfo.actionCost && featInfo.actionCost !== "passive" && (
                <ActionGlyph cost={featInfo.actionCost} />
              )}
            </div>
            {featInfo.prerequisites && (
              <div className="mt-1 text-[11px] font-semibold text-slate-400">
                Prerequisites: {featInfo.prerequisites}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-bold text-slate-200 hover:border-emerald-400"
          >
            Close
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {Array.isArray(featInfo.traits) && featInfo.traits.length > 0 && (
            <TraitList traits={featInfo.traits} size="xs" />
          )}
          <div className="whitespace-pre-line text-sm leading-relaxed text-slate-200">
            {renderTextWithClickableTerms(
              featInfo.description || "No detailed feat description available.",
              (lbl, info) => onSelectTrait?.(lbl, info),
              (lbl, info) => onSelectCondition?.(lbl, info),
              null,
              (lbl, info) => onSelectFeat?.(lbl, info)
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ConditionDefinitionModal({
  matchedLabel,
  conditionInfo,
  onClose,
  onSelectCondition,
  onSelectTrait,
  onSelectFeat
}) {
  if (!conditionInfo) return null;
  const isLegacyFlatFooted = /flat[-\s]?footed/i.test(String(matchedLabel || ""));
  const valueMatch = String(matchedLabel || "").match(/\s+(\d+)$/);
  const matchedVal = valueMatch ? valueMatch[1] : null;

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/75 p-4"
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
            (lbl, info) => onSelectCondition?.(lbl, info),
            null,
            (lbl, info) => onSelectFeat?.(lbl, info)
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
  // Ensure single-newline-delimited Degrees of Success, Heightened tiers, poison Stages,
  // and spell/item statblock metadata lines each start their own structured block.
  const normalizedText = String(rawText || "")
    .replace(/\r\n/g, "\n")
    .replace(
      /\n(?=(?:Critical\s+Success|Success|Failure|Critical\s+Failure|Heightened\s*\([^)]+\)|Stage\s+\d+|At\s+\d+(?:st|nd|rd|th)\s+level|Traditions?|Area|Range|Targets?|Defense|Saving\s+Throw|Duration|Requirements|Trigger|Frequency|Maximum\s+Duration|Onset)\b)/gi,
      "\n\n"
    );

  const rawParas = normalizedText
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
      /^(Requirements|Prerequisites|Trigger|Frequency|Tradition|Traditions|Range|Area|Target|Targets|Duration|Maximum Duration|Onset|Defense|Saving Throw|Stage\s+\d+|Cost|Blood Price|Special|Formulas|Style Skill|Deeds|Gunner['’]s Reload|Paradigm Weapons|Field Benefit|Field Vials|Instinct Ability|Specialization Ability|Raging Resistance|Anathema|Acts of Leadership|Granted Spell|Level 1 Feat|Darkness spell)\s*:?\s+(.+)$/s
    );
    if (labelMatch) {
      blocks.push({
        type: "labeled",
        label: labelMatch[1].trim(),
        body: labelMatch[2].trim()
      });
      continue;
    }

    // Pattern: Standalone sub-heading (e.g., "Gear And Your Avatar", "Minor Boon", "Minor Boon:", "Lost And Altered Actions")
    const strippedHeading = cur.replace(/:\s*$/, "").trim();
    if (
      strippedHeading.length >= 4 &&
      strippedHeading.length <= 44 &&
      !strippedHeading.includes("\n") &&
      !/[.!?;]$/.test(strippedHeading) &&
      /^[A-Z][A-Za-z0-9'’ -]+$/.test(strippedHeading) &&
      next &&
      next.length > 20
    ) {
      blocks.push({ type: "subheading", title: strippedHeading });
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
  const [activeFeat, setActiveFeat] = useState(null);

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
    setActiveFeat(null);
    setActiveTrait({ label, info });
  };
  const openCondition = (label, info) => {
    setActiveTrait(null);
    setActiveFeat(null);
    setActiveCondition({ label, info });
  };
  const openFeat = (_label, info) => {
    setActiveTrait(null);
    setActiveCondition(null);
    setActiveFeat(info);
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
                  ignoreConditionSet,
                  openFeat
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
            const isSpellHeighten = /heightened/i.test(String(blk.title || ""));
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
                    {isSpellHeighten ? `${ord} Level Spell` : `Lv ${blk.level}`}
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
                      ignoreConditionSet,
                      openFeat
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
                  ignoreConditionSet,
                  openFeat
                )}
              </p>
            );
          }

          if (blk.type === "milestone") {
            const hMatch = String(blk.heading || "").match(
              /^Heightened\s*\(([^)]+)\)$/i
            );
            let heightenPill = null;
            if (hMatch) {
              const inner = hMatch[1].trim();
              if (/^\+\d+$/.test(inner)) {
                heightenPill = `${inner} Ranks`;
              } else if (/^\d+(?:st|nd|rd|th)$/i.test(inner)) {
                heightenPill = `${inner} Level Spell`;
              } else {
                heightenPill = inner;
              }
            }
            return (
              <div
                key={idx}
                className={
                  hMatch
                    ? "mt-3 space-y-1 border-t border-slate-800/80 pt-2.5 first:mt-0 first:border-t-0 first:pt-0"
                    : "space-y-0.5 pt-1.5"
                }
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={
                      hMatch
                        ? "text-sm font-extrabold tracking-tight text-white"
                        : "text-sm font-extrabold tracking-wide text-amber-300"
                    }
                  >
                    {blk.heading}
                  </span>
                  {heightenPill && (
                    <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-amber-300">
                      {heightenPill}
                    </span>
                  )}
                </div>
                {blk.body && (
                  <p
                    className={`whitespace-pre-line leading-relaxed text-slate-200 ${textSize}`}
                  >
                    {renderTextWithClickableTerms(
                      blk.body,
                      openTrait,
                      openCondition,
                      ignoreConditionSet,
                      openFeat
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
                  ignoreConditionSet,
                  openFeat
                )}
              </p>
            );
          }

          if (blk.type === "degree") {
            const color = getDegreeColorClass(blk.label);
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
                  ignoreConditionSet,
                  openFeat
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
                ignoreConditionSet,
                openFeat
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
          onSelectFeat={openFeat}
        />
      )}

      {activeFeat && (
        <FeatDefinitionModal
          featInfo={activeFeat}
          onClose={() => setActiveFeat(null)}
          onSelectCondition={openCondition}
          onSelectTrait={openTrait}
          onSelectFeat={openFeat}
        />
      )}
    </>
  );
}
