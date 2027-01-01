import React, { useState } from "react";
import traitsData from "../data/traits.json";
import classesData from "../data/classes.json";

const CLASS_TRAIT_SET = new Set([
  ...(classesData || []).map((c) => String(c.name || "").trim().toLowerCase()),
  "alchemist",
  "animist",
  "barbarian",
  "bard",
  "champion",
  "cleric",
  "druid",
  "exemplar",
  "fighter",
  "gunslinger",
  "inventor",
  "investigator",
  "kineticist",
  "magus",
  "monk",
  "oracle",
  "psychic",
  "ranger",
  "rogue",
  "sorcerer",
  "summoner",
  "swashbuckler",
  "thaumaturge",
  "witch",
  "wizard"
]);

const TRAIT_MAP = new Map();
for (const t of traitsData || []) {
  TRAIT_MAP.set(String(t.id || "").toLowerCase(), t);
  TRAIT_MAP.set(String(t.name || "").toLowerCase(), t);
}

function slugifyTrait(str) {
  return String(str || "")
    .toLowerCase()
    .trim()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function lookupTrait(rawTrait) {
  const clean = String(rawTrait || "").replace(/[’‘]/g, "'").trim();
  if (!clean) return null;
  const low = clean.toLowerCase();
  const slug = slugifyTrait(clean);

  if (TRAIT_MAP.has(low)) return TRAIT_MAP.get(low);
  if (TRAIT_MAP.has(slug)) return TRAIT_MAP.get(slug);

  // Auto-resolve all FF2E Fusion <Element> variants (Fusion Fire, Fusion Shadow, Fusion All, etc.) to the blue FF2E Fusion trait
  if (/^fusion\s+[a-z]+$/i.test(low) && TRAIT_MAP.has("fusion")) {
    const baseFusion = TRAIT_MAP.get("fusion");
    return {
      ...baseFusion,
      name: clean,
      system: "FF2E"
    };
  }

  // Strip parentheticals or trailing dice/numbers/damage letters: "Fatal d12" -> "fatal", "Versatile P" -> "versatile", "Professional (Arcana)" -> "professional"
  const stripped = low
    .replace(/\s*\([^)]*\)/g, "")
    .replace(
      /\s+(?:d\d+|\d+\s*(?:ft\.?|feet)?|[bps]|slashing|piercing|bludgeoning|fire|ice|cold|wind|air|earth|water|lightning|electricity|acid|poison|sonic|mental|force|spirit|vitality|void|holy|shadow)$/i,
      ""
    )
    .trim();

  if (stripped && TRAIT_MAP.has(stripped)) return TRAIT_MAP.get(stripped);
  const strippedSlug = slugifyTrait(stripped);
  if (strippedSlug && TRAIT_MAP.has(strippedSlug)) return TRAIT_MAP.get(strippedSlug);

  // Try first word fallback for traits like "Two-Hand d10" or "Modular B, P, or S"
  const twoWord = stripped.split(/\s+/).slice(0, 2).join(" ");
  if (twoWord && TRAIT_MAP.has(twoWord)) return TRAIT_MAP.get(twoWord);
  const firstWord = stripped.split(/\s+/)[0];
  if (firstWord && TRAIT_MAP.has(firstWord)) return TRAIT_MAP.get(firstWord);

  return null;
}

function resolveTraitSystem(label, info) {
  const upper = String(label || "").trim().toUpperCase();
  if (upper === "SF2E" || info?.system === "SF2E") return "SF2E";
  if (upper === "FF2E" || info?.system === "FF2E") return "FF2E";
  return "PF2E";
}

export function TraitDefinitionModal({ traitLabel, traitInfo, onClose }) {
  if (!traitLabel) return null;
  const sys = resolveTraitSystem(traitLabel, traitInfo);
  const sysBadgeClass =
    sys === "FF2E"
      ? "border border-sky-500/50 bg-sky-500/20 text-sky-200"
      : sys === "SF2E"
      ? "border border-purple-500/50 bg-purple-500/20 text-purple-200"
      : "border border-red-500/50 bg-red-500/20 text-red-200";

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-extrabold text-white">
              {traitInfo?.name || traitLabel}
            </h3>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${sysBadgeClass}`}
            >
              {sys} Trait
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-bold text-slate-300 hover:border-amber-400"
          >
            Close
          </button>
        </div>
        <div className="mt-3 max-h-72 overflow-y-auto whitespace-pre-line text-xs leading-relaxed text-slate-300">
          {traitInfo?.description ||
            `Trait "${traitLabel}". No additional glossary description is recorded for this trait.`}
        </div>
      </div>
    </div>
  );
}

export default function TraitList({
  traits = [],
  size = "sm",
  className = ""
}) {
  const [activeTrait, setActiveTrait] = useState(null);
  const [classesExpanded, setClassesExpanded] = useState(false);

  if (!Array.isArray(traits) || traits.length === 0) return null;

  const sizeClass =
    size === "xs"
      ? "px-1.5 py-0.5 text-[10px]"
      : "px-2 py-0.5 text-[11px]";

  const cleanTraits = traits
    .map((t) => String(t || "").trim())
    .filter(Boolean);

  const classTraits = [];
  const otherTraits = [];
  for (const label of cleanTraits) {
    if (CLASS_TRAIT_SET.has(label.toLowerCase())) {
      classTraits.push(label);
    } else {
      otherTraits.push(label);
    }
  }
  const shouldGroupClasses = classTraits.length >= 2;
  const visibleTraits = shouldGroupClasses ? otherTraits : cleanTraits;

  const renderTraitPill = (label, key) => {
    const info = lookupTrait(label);
    const sys = resolveTraitSystem(label, info);
    const isRare = label.toLowerCase() === "rare";
    const isUncommon = label.toLowerCase() === "uncommon";

    // System color coding: FF2E = Blue, PF2E = Red, SF2E = Purple (Rare/Uncommon keep rarity accents)
    let styleClass =
      "border-red-500/45 bg-red-500/15 text-red-200 hover:border-red-400 hover:bg-red-500/25";
    if (isRare) {
      styleClass =
        "border-indigo-500/50 bg-indigo-500/20 text-indigo-200 hover:border-indigo-400";
    } else if (isUncommon) {
      styleClass =
        "border-orange-500/50 bg-orange-500/20 text-orange-200 hover:border-orange-400";
    } else if (sys === "FF2E") {
      styleClass =
        "border-sky-500/50 bg-sky-500/20 text-sky-200 hover:border-sky-400 hover:bg-sky-500/30";
    } else if (sys === "SF2E") {
      styleClass =
        "border-purple-500/50 bg-purple-500/20 text-purple-200 hover:border-purple-400 hover:bg-purple-500/30";
    }

    return (
      <button
        key={key}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setActiveTrait({ label, info });
        }}
        title={info ? `${label} (${sys}): Click for trait rules` : `${label} (${sys})`}
        className={`rounded border font-bold transition ${sizeClass} ${styleClass} ${
          info ? "cursor-pointer" : "cursor-default"
        }`}
      >
        {label}
      </button>
    );
  };

  // Match the collapsible "Classes (N)" pill color to its classes' system (Blue for FF2E, Red for PF2E, Purple for SF2E)
  const classGroupSys = classTraits.some((lbl) => resolveTraitSystem(lbl, lookupTrait(lbl)) === "FF2E")
    ? "FF2E"
    : classTraits.some((lbl) => resolveTraitSystem(lbl, lookupTrait(lbl)) === "SF2E")
    ? "SF2E"
    : "PF2E";
  const classGroupBtnStyle =
    classGroupSys === "FF2E"
      ? "border-sky-500/60 bg-sky-500/20 text-sky-100 hover:border-sky-400 hover:bg-sky-500/30"
      : classGroupSys === "SF2E"
      ? "border-purple-500/60 bg-purple-500/20 text-purple-100 hover:border-purple-400 hover:bg-purple-500/30"
      : "border-red-500/60 bg-red-500/20 text-red-100 hover:border-red-400 hover:bg-red-500/30";

  return (
    <>
      <div className={`flex flex-wrap items-center gap-1.5 ${className}`}>
        {shouldGroupClasses && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setClassesExpanded((v) => !v);
              }}
              title={`Class traits: ${classTraits.join(", ")} (click to ${
                classesExpanded ? "collapse" : "expand"
              })`}
              className={`rounded border font-extrabold transition ${classGroupBtnStyle} ${sizeClass}`}
            >
              Classes ({classTraits.length}) {classesExpanded ? "▾" : "▸"}
            </button>
            {classesExpanded &&
              classTraits.map((label, idx) =>
                renderTraitPill(label, `cls-${label}-${idx}`)
              )}
          </>
        )}

        {visibleTraits.map((label, idx) => renderTraitPill(label, `${label}-${idx}`))}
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
