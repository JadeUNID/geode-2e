/**
 * bestiaryLoader.js
 * ---------------------------------------------------------------------------
 * Loads FF2E Core Bestiary (105 creatures, bundled) and lazy-loads PF2E
 * Bestiary (2,465 creatures, separate Vite chunk) on demand so initial app
 * startup stays fast while giving full Bestiary, DM Quick Search, and Summon
 * Spell creature access.
 *
 * Also implements the official PF2E / FF2E Summon Spell Rank -> Max Creature
 * Level table (Player Core pg. 360) and summon trait filtering.
 * ---------------------------------------------------------------------------
 */

import ff2eBestiaryData from "../data/ff2eBestiary.json";
import { fuzzyFilterAndSort } from "./fuzzySearch";

// Exact PF2E Player Core pg. 360 table: Spell Rank -> Maximum Creature Level
export const SUMMON_RANK_TO_MAX_LEVEL = {
  1: -1,
  2: 1,
  3: 2,
  4: 3,
  5: 5,
  6: 7,
  7: 9,
  8: 11,
  9: 13,
  10: 15
};

export function getSummonMaxCreatureLevel(spellRank) {
  const rk = Math.max(1, Math.min(10, Number(spellRank) || 1));
  return SUMMON_RANK_TO_MAX_LEVEL[rk] ?? -1;
}

let cachedPf2ePromise = null;
let cachedPf2eList = null;

export function getFF2EBestiary() {
  return Array.isArray(ff2eBestiaryData) ? ff2eBestiaryData : [];
}

export async function loadPF2EBestiary() {
  if (cachedPf2eList) return cachedPf2eList;
  if (!cachedPf2ePromise) {
    cachedPf2ePromise = import("../data/pf2eBestiary.json").then((mod) => {
      const list = Array.isArray(mod?.default) ? mod.default : [];
      cachedPf2eList = list;
      return list;
    });
  }
  return cachedPf2ePromise;
}

export async function loadAllBestiaryCreatures() {
  const pf2e = await loadPF2EBestiary();
  return [...getFF2EBestiary(), ...pf2e];
}

/**
 * Determines if a spell is a creature-summoning spell (Summon Animal,
 * Summon Fey, Summon Fiend, Summon Giant, Summon Undead / Animate Dead,
 * Summon Construct, Summon Elemental, Summon Dragon, Summon Entity, etc.)
 * and returns its allowed creature trait filters.
 *
 * Excludes non-creature spells like "Summon Instrument" or "Incarnate" spells.
 */
export function getSummonSpellRules(spell) {
  if (!spell) return null;
  const name = String(spell.name || "").trim();
  const lower = name.toLowerCase();
  const traitsLower = (spell.traits || []).map((t) => String(t).trim().toLowerCase());

  // Non-creature summon spells or Incarnate spells don't summon persistent minion statblocks
  if (
    lower.includes("summon instrument") ||
    lower.includes("summon stampede") ||
    lower.includes("summon star") ||
    lower.includes("summon gf") ||
    traitsLower.includes("incarnate")
  ) {
    return null;
  }

  const hasSummonTrait =
    traitsLower.includes("summon") || traitsLower.includes("summoning");
  const isNamedSummon =
    /^summon\s+/i.test(lower) || lower === "animate dead";

  if (!hasSummonTrait && !isNamedSummon) return null;

  // Map each summon spell to its allowed creature traits
  const rulesMap = [
    { re: /summon animal/i, traits: ["animal"], label: "Animals" },
    { re: /summon construct/i, traits: ["construct", "machina"], label: "Constructs / Machina" },
    { re: /summon fey/i, traits: ["fey"], label: "Fey" },
    { re: /summon plant/i, traits: ["plant", "fungus"], label: "Plants & Fungi" },
    { re: /summon undead|animate dead/i, traits: ["undead"], label: "Undead" },
    { re: /summon elemental/i, traits: ["elemental"], label: "Elementals" },
    { re: /summon celestial/i, traits: ["celestial"], label: "Celestials" },
    { re: /summon fiend/i, traits: ["fiend", "demon", "devil", "daemon", "voidsent"], label: "Fiends / Voidsent" },
    { re: /summon voidsent/i, traits: ["voidsent", "fiend", "demon", "daemon"], label: "Voidsent / Fiends" },
    { re: /summon dragon/i, traits: ["dragon"], label: "Dragons" },
    { re: /summon giant/i, traits: ["giant"], label: "Giants" },
    { re: /summon entity/i, traits: ["aberration"], label: "Aberrations" },
    { re: /summon monitor|summon anarch|summon axiom/i, traits: ["monitor", "aeon", "protean", "inevitable", "psychopomp"], label: "Monitors" },
    { re: /summon lesser servitor/i, traits: ["celestial", "fiend", "monitor", "animal"], label: "Lesser Servitors (Celestial, Fiend, Monitor, Animal)" }
  ];

  for (const rule of rulesMap) {
    if (rule.re.test(lower)) {
      return {
        isSummon: true,
        allowedTraits: rule.traits,
        label: rule.label,
        commonOnly: true
      };
    }
  }

  // Fallback for any other creature-summoning spell (e.g. Phantasmal Minion or custom)
  if (hasSummonTrait) {
    return {
      isSummon: true,
      allowedTraits: [],
      label: "All Eligible Creatures",
      commonOnly: true
    };
  }
  return null;
}

/**
 * Filters bestiary creatures eligible for a specific summon spell cast at `castRank`.
 */
export function filterCreaturesForSummon(
  allCreatures = [],
  summonRules = null,
  castRank = 1,
  { systemFilter = "BOTH", includeUncommon = false, search = "" } = {}
) {
  const maxLvl = getSummonMaxCreatureLevel(castRank);
  const allowedTraits = summonRules?.allowedTraits || [];

  const eligible = (allCreatures || []).filter((c) => {
    if (!c) return false;
    if (Number(c.level) > maxLvl) return false;
    if (systemFilter !== "BOTH" && c.system !== systemFilter) return false;

    const rarityLower = String(c.rarity || "Common").toLowerCase();
    if (!includeUncommon && rarityLower !== "common") return false;

    if (allowedTraits.length > 0) {
      const cTraits = [
        ...(c.traits || []),
        c.family || ""
      ].map((t) => String(t).toLowerCase());
      const matchesTrait = allowedTraits.some((req) =>
        cTraits.some((ct) => ct === req || ct.includes(req))
      );
      if (!matchesTrait) return false;
    }

    return true;
  });

  if (!String(search || "").trim()) {
    return eligible.sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
  }

  return fuzzyFilterAndSort(
    eligible,
    search,
    (c) => c.name || "",
    (c) => `${c.family || ""} ${(c.traits || []).join(" ")} ${c.source || ""}`
  );
}
