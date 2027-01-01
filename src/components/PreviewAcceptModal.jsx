import React, { useEffect, useMemo, useState } from "react";
import ActionGlyph from "./ActionGlyph";
import TraitList, { TraitDefinitionModal } from "./TraitBadge";
import FormattedRulesText, {
  ConditionDefinitionModal,
  FeatDefinitionModal,
  lookupFeat,
  renderTextWithClickableTerms
} from "./FormattedRulesText";
import { fuzzyScoreText } from "../utils/fuzzySearch";
import {
  computeArmorProficiencies,
  computeWeaponProficiencies,
  computeSavingThrowProficiencies,
  computePerceptionStats,
  getReaperAvatarInfo
} from "../engine/featEffectsEngine";
import generalFeatsData from "../data/generalFeats.json";
import skillFeatsData from "../data/skillFeats.json";
import spellsData from "../data/spells.json";
import pf2eSpellsData from "../data/pf2eSpells.json";

const STAT_NAME_TO_KEY = {
  strength: "STR",
  str: "STR",
  dexterity: "DEX",
  dex: "DEX",
  constitution: "CON",
  con: "CON",
  intelligence: "INT",
  int: "INT",
  wisdom: "WIS",
  wis: "WIS",
  charisma: "CHA",
  cha: "CHA"
};

const FULL_STAT_NAMES = {
  STR: "Strength",
  DEX: "Dexterity",
  CON: "Constitution",
  INT: "Intelligence",
  WIS: "Wisdom",
  CHA: "Charisma"
};

const PROF_CODE_LABELS = {
  U: "Untrained",
  T: "Trained",
  E: "Expert",
  M: "Master",
  L: "Legendary"
};

const PROF_WORD_TO_RANK = {
  trained: 1,
  expert: 2,
  master: 3,
  legendary: 4
};

const SKILL_NAME_SET = new Set([
  "acrobatics",
  "arcana",
  "athletics",
  "computers",
  "crafting",
  "deception",
  "diplomacy",
  "intimidation",
  "lore",
  "medicine",
  "nature",
  "occultism",
  "performance",
  "religion",
  "society",
  "stealth",
  "survival",
  "thievery",
  "vehicles"
]);

function normalizeFeatText(str) {
  return String(str || "")
    .trim()
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ");
}

function formatProfLabel(val) {
  if (!val) return "Untrained";
  const upper = String(val).trim().toUpperCase();
  return PROF_CODE_LABELS[upper] || String(val);
}

const MULTI_SELECT_FEAT_NAMES = new Set([
  "armor proficiency",
  "weapon proficiency",
  "additional lore",
  "assurance",
  "multilingual",
  "skill training",
  "specialty crafting",
  "specialty crafting (ff2e cooking)",
  "terrain expertise",
  "terrain stalker",
  "automatic knowledge",
  "wilderness spotter",
  "consult the spirits"
]);

export function canSelectFeatMultipleTimes(feat) {
  if (!feat) return false;
  const nameLower = normalizeFeatText(feat.name);
  if (
    MULTI_SELECT_FEAT_NAMES.has(nameLower) ||
    nameLower.startsWith("specialty crafting")
  ) {
    return true;
  }
  const desc = String(feat.description || "");
  return /(?:select|take)\s+this\s+feat\s+(?:more\s+than\s+once|multiple\s+times)/i.test(desc);
}

export function checkFeatPrerequisites(
  feat,
  character = {},
  mods = {},
  subclass = null,
  allSubclasses = [],
  skillRanks = {},
  perceptionRank = 1,
  slotLevel = null,
  allOptionNames = null,
  activeClass = null,
  activeHeritage = null,
  allHeritages = [],
  currentSlotKey = null,
  mode = "feat"
) {
  const reasons = [];
  let alreadySelected = false;
  const charLevel = Number(character?.level) || 1;
  const effectiveLevel = Math.max(charLevel, Number(slotLevel) || 1);
  const featLevel = Number(feat?.level) || 1;

  if (featLevel > effectiveLevel) {
    reasons.push(`Requires Level ${featLevel}`);
  }

  // 0. Check if feat was already selected in ANOTHER slot or already granted for free by Subclass (unless repeatable)
  const isFeatPicker =
    mode === "feat" || mode === "class-feat" || mode === "general-feat";
  if (isFeatPicker && feat?.name && !canSelectFeatMultipleTimes(feat)) {
    const featNameNorm = normalizeFeatText(feat.name);
    const featIdNorm = normalizeFeatText(feat.id);
    for (const [sKey, entry] of Object.entries(character?.selectedFeats || {})) {
      if (!entry || typeof entry !== "object") continue;
      if (currentSlotKey && sKey === currentSlotKey) continue;
      const eName = normalizeFeatText(entry.name);
      const eId = normalizeFeatText(entry.id);
      if (
        (featNameNorm && eName === featNameNorm) ||
        (featIdNorm && eId && eId === featIdNorm)
      ) {
        alreadySelected = true;
        reasons.push("Already selected at another level");
        break;
      }
    }
    // Check if already granted for free by chosen Subclass (e.g. Baronian Order -> Archer of Baron, Geomancer -> Steadying Stone, White Mage -> Holy Castigation)
    if (!alreadySelected && subclass?.description && featNameNorm) {
      const subDescNorm = normalizeFeatText(subclass.description);
      const escapedFeat = featNameNorm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (
        new RegExp(
          `\\b(?:you\\s+(?:also\\s+)?gain|grants?\\s+you)\\s+the\\s+${escapedFeat}\\s+(?:class\\s+|general\\s+|skill\\s+)?feat\\b`,
          "i"
        ).test(subDescNorm)
      ) {
        alreadySelected = true;
        reasons.push(`Already granted by ${subclass.name || "your subclass"}`);
      }
    }
  }

  const resolvedClass = activeClass || character?.activeClass || null;
  const resolvedClassId = String(resolvedClass?.id || character?.classId || "")
    .trim()
    .toLowerCase();

  // 0b. Block taking your own class's Multiclass Dedication
  if (resolvedClassId) {
    const dedMulticlassId = String(feat?.multiclassClassId || "")
      .trim()
      .toLowerCase();
    const isMulticlassDed =
      Boolean(dedMulticlassId) ||
      ((feat?.traits || []).some((t) => String(t).toLowerCase() === "multiclass") &&
        normalizeFeatText(feat?.name) ===
          normalizeFeatText(`${resolvedClass?.name || ""} dedication`));

    if (
      (dedMulticlassId && dedMulticlassId === resolvedClassId) ||
      (isMulticlassDed &&
        normalizeFeatText(feat?.name) ===
          normalizeFeatText(`${resolvedClass?.name || ""} dedication`))
    ) {
      reasons.push(
        `Cannot take ${resolvedClass?.name || "your own class"}'s multiclass dedication`
      );
    }
  }

  // 0c. Class Archetype requirements (e.g. Primal Fist -> Monk Lv 2; Seiken Saint -> Sword Saint Lv 2)
  if (feat?.requiredClass) {
    const reqCls = String(feat.requiredClass).trim().toLowerCase();
    if (!resolvedClassId || resolvedClassId !== reqCls) {
      const niceName = reqCls
        .split("-")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
      reasons.push(`Requires class: ${niceName}`);
    }
  }
  if (feat?.requiredSlotLevel && slotLevel && Number(slotLevel) !== Number(feat.requiredSlotLevel)) {
    const ord =
      Number(feat.requiredSlotLevel) === 2
        ? "2nd"
        : Number(feat.requiredSlotLevel) === 1
        ? "1st"
        : `${feat.requiredSlotLevel}th`;
    reasons.push(`Must be taken as your ${ord}-level class feat`);
  }

  // Build normalized set of ALL feats currently owned by this character (selectedFeats + sub-choice bonus feats)
  const ownedFeatNames = new Set();
  const addOwned = (f) => {
    if (!f) return;
    if (typeof f === "string") {
      const norm = normalizeFeatText(f);
      if (norm) ownedFeatNames.add(norm);
      return;
    }
    if (typeof f === "object") {
      for (const raw of [f.name, f.id]) {
        const norm = normalizeFeatText(raw);
        if (norm) {
          ownedFeatNames.add(norm);
          const noParen = norm.replace(/\s*\([^)]*\)/g, "").trim();
          if (noParen) ownedFeatNames.add(noParen);
          const slug = norm.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
          if (slug) ownedFeatNames.add(slug);
        }
      }
    }
  };
  Object.values(character?.selectedFeats || {}).forEach(addOwned);
  Object.values(character?.featSubChoices || {}).forEach((subObj) => {
    if (subObj && typeof subObj === "object") {
      Object.values(subObj).forEach(addOwned);
    }
  });

  const hasOwnedFeat = (candidateStr) => {
    const norm = normalizeFeatText(candidateStr);
    if (!norm) return false;
    const noParen = norm.replace(/\s*\([^)]*\)/g, "").trim();
    const slug = norm.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return (
      ownedFeatNames.has(norm) ||
      (noParen && ownedFeatNames.has(noParen)) ||
      (slug && ownedFeatNames.has(slug))
    );
  };

  // 0d. Parent dedication check for non-dedication archetype feats
  if (
    feat?.parentDedicationName &&
    !hasOwnedFeat(feat.parentDedicationName) &&
    !(feat?.parentDedicationId && hasOwnedFeat(feat.parentDedicationId))
  ) {
    reasons.push(`Requires ${feat.parentDedicationName}`);
  }

  const activeSubId = String(subclass?.id || "").trim().toLowerCase();
  const activeSubName = String(subclass?.name || "").trim().toLowerCase();
  const exploredSubs = [];
  for (const subMap of Object.values(character?.featSubChoices || {})) {
    const ex = subMap?.exploredSubclass;
    if (ex && typeof ex === "object") {
      exploredSubs.push({
        id: String(ex.id || "").trim().toLowerCase(),
        name: String(ex.name || "").trim().toLowerCase()
      });
    }
  }
  const allOwnedSubs = [
    ...(activeSubId || activeSubName ? [{ id: activeSubId, name: activeSubName }] : []),
    ...exploredSubs
  ];

  const explicitSubclassList = [
    ...(Array.isArray(feat?.subclasses) ? feat.subclasses : []),
    ...(Array.isArray(feat?.allowedSubclasses) ? feat.allowedSubclasses : []),
    ...(feat?.subclass ? [feat.subclass] : []),
    ...(feat?.requiredSubclass ? [feat.requiredSubclass] : [])
  ]
    .map((s) => String(s || "").trim().toLowerCase())
    .filter(Boolean);

  if (explicitSubclassList.length > 0) {
    const matchesExplicitSub = explicitSubclassList.some((reqSub) =>
      allOwnedSubs.some(
        (owned) =>
          (owned.id && reqSub === owned.id) ||
          (owned.name && reqSub === owned.name) ||
          (owned.name && owned.name.includes(reqSub))
      )
    );
    if (!matchesExplicitSub) {
      reasons.push("Requires a specific subclass");
    }
  }

  // Build Access clause from description if present (e.g. "Access Al Bhed heritage", "Access Adapted Cantrip")
  const descStr = String(feat?.description || "");
  const accessMatch = descStr.match(/^(?:Access\s+)([^\n]+)/i);
  const accessText = accessMatch ? accessMatch[1].trim() : "";

  const prereqText = String(
    feat?.prerequisites || feat?.prerequisite || ""
  ).trim();

  // Check Heritage requirements in BOTH prerequisites AND description Access line
  const activeHerName = normalizeFeatText(activeHeritage?.name);
  const activeHerId = normalizeFeatText(activeHeritage?.id);
  const heritageCandidates = (allHeritages || []).filter((h) => h && h.name);

  if (heritageCandidates.length > 0 && (prereqText || accessText)) {
    const combinedHeritageSearch = normalizeFeatText(
      [prereqText, accessText].filter(Boolean).join("; ")
    );
    const matchedHeritages = heritageCandidates.filter((h) => {
      const hName = normalizeFeatText(h.name);
      const hId = normalizeFeatText(h.id);
      if (!hName) return false;
      const escaped = hName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return (
        new RegExp(`\\b${escaped}\\b`, "i").test(combinedHeritageSearch) ||
        (hId && new RegExp(`\\b${hId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(combinedHeritageSearch))
      );
    });

    if (matchedHeritages.length > 0) {
      const hasMatchingHeritage = matchedHeritages.some((h) => {
        const hName = normalizeFeatText(h.name);
        const hId = normalizeFeatText(h.id);
        return (
          (activeHerName && activeHerName === hName) ||
          (activeHerId && activeHerId === hId)
        );
      });
      if (!hasMatchingHeritage) {
        const reqNames = matchedHeritages.map((h) => h.name).join(" or ");
        reasons.push(
          activeHeritage?.name
            ? `Requires ${reqNames} heritage (currently ${activeHeritage.name})`
            : `Requires ${reqNames} heritage (no heritage selected)`
        );
      }
    }
  }

  const combinedPrereqAndAccess = [prereqText, accessText]
    .filter(Boolean)
    .join("; ");

  if (!combinedPrereqAndAccess) {
    return { met: reasons.length === 0, reasons, alreadySelected };
  }

  const prereqLower = normalizeFeatText(prereqText);
  const mentionedSubclasses = (allSubclasses || []).filter((sc) => {
    const scName = normalizeFeatText(sc?.name);
    const scId = normalizeFeatText(sc?.id);
    return (
      (scName && prereqLower.includes(scName)) ||
      (scId && prereqLower.includes(scId))
    );
  });

  if (mentionedSubclasses.length > 0) {
    const matchesMentionedSub = mentionedSubclasses.some((sc) => {
      const scName = normalizeFeatText(sc?.name);
      const scId = normalizeFeatText(sc?.id);
      return allOwnedSubs.some(
        (owned) =>
          (owned.name && scName && scName === normalizeFeatText(owned.name)) ||
          (owned.id && scId && scId === normalizeFeatText(owned.id))
      );
    });
    const satisfiedByHealersBond =
      resolvedClassId === "healer" &&
      /\bor\s+healer['’]?s\s+bond\b/i.test(prereqLower);
    if (!matchesMentionedSub && !satisfiedByHealersBond) {
      reasons.push("Requires matching subclass");
    }
  }

  // Determine whether the character has a Spellcasting class feature
  const hasSpellcastingClassFeature = Boolean(
    resolvedClass?.spellcasting &&
      ((Array.isArray(resolvedClass.spellcasting.traditions) &&
        resolvedClass.spellcasting.traditions.length > 0) ||
        Boolean(resolvedClass.spellcasting.slotsByLevel) ||
        resolvedClass.spellcasting.enabled === true)
  );

  // Compute weapon & armor proficiencies once for proficiency prereqs (e.g. Dragoon spear/polearm, Blitzer blitzballs, martial weapons, heavy armor)
  const weaponProfs = computeWeaponProficiencies(character, resolvedClass);
  const armorProfs = computeArmorProficiencies(character, resolvedClass);

  // Build normalized set of owned Lore skills (from background + customLores)
  const ownedLores = new Set();
  for (const lore of character?.customLores || []) {
    const n = normalizeFeatText(typeof lore === "string" ? lore : lore?.name);
    if (n) ownedLores.add(n);
  }
  for (const skKey of Object.keys(skillRanks || {})) {
    if (skKey.toLowerCase().includes("lore") && Number(skillRanks[skKey]) >= 1) {
      ownedLores.add(normalizeFeatText(skKey));
    }
  }

  // Helper: evaluate Attribute modifier requirements in a single clause
  // Handles: "Strength +2", "+2 Strength", "WIS +2", "Wisdom 14", "+2 Strength and Dexterity",
  // "Strength or Dexterity +2", "+2 Intelligence or +2 Charisma", "INT +2 or CHA +2"
  const STAT_WORD_RE = "(?:strength|dexterity|constitution|intelligence|wisdom|charisma|str|dex|con|int|wis|cha)";
  const toRequiredMod = (rawNum, hasPlus) =>
    !hasPlus && rawNum >= 10 ? Math.floor((rawNum - 10) / 2) : rawNum;

  const evaluateAttributeClause = (clauseStr) => {
    const c = String(clauseStr || "").trim();
    if (!c) return false;
    // Skip HP-per-level clauses like "class granting no more Hit Points per level than 8 + your Constitution modifier"
    if (/hit\s+points\s+per\s+level/i.test(c)) return false;

    const pairs = []; // { attrKey, reqMod }

    // Case 1: "+2 Strength and Dexterity" or "+2 Strength or Dexterity"
    const sharedPrefix = c.match(
      new RegExp(`([+])?(\\d+)\\s+(${STAT_WORD_RE})\\s+(and|or)\\s+(${STAT_WORD_RE})\\b`, "i")
    );
    if (sharedPrefix) {
      const reqMod = toRequiredMod(Number(sharedPrefix[2]), Boolean(sharedPrefix[1]));
      const a1 = STAT_NAME_TO_KEY[sharedPrefix[3].toLowerCase()];
      const a2 = STAT_NAME_TO_KEY[sharedPrefix[5].toLowerCase()];
      const isOr = sharedPrefix[4].toLowerCase() === "or";
      if (a1 && a2) {
        if (isOr) {
          if ((Number(mods?.[a1]) || 0) < reqMod && (Number(mods?.[a2]) || 0) < reqMod) {
            reasons.push(`Needs ${a1} +${reqMod} or ${a2} +${reqMod}`);
          }
        } else {
          for (const k of [a1, a2]) {
            const cur = Number(mods?.[k]) || 0;
            if (cur < reqMod) {
              reasons.push(`Needs ${k} +${reqMod} (currently ${cur >= 0 ? `+${cur}` : cur})`);
            }
          }
        }
        return true;
      }
    }

    // Case 2: "Strength or Dexterity +2" / "Strength and Dexterity +2"
    const sharedSuffix = c.match(
      new RegExp(`\\b(${STAT_WORD_RE})\\s+(and|or)\\s+(${STAT_WORD_RE})\\s*([+])?(\\d+)\\b`, "i")
    );
    if (sharedSuffix) {
      const a1 = STAT_NAME_TO_KEY[sharedSuffix[1].toLowerCase()];
      const a2 = STAT_NAME_TO_KEY[sharedSuffix[3].toLowerCase()];
      const isOr = sharedSuffix[2].toLowerCase() === "or";
      const reqMod = toRequiredMod(Number(sharedSuffix[5]), Boolean(sharedSuffix[4]));
      if (a1 && a2) {
        if (isOr) {
          if ((Number(mods?.[a1]) || 0) < reqMod && (Number(mods?.[a2]) || 0) < reqMod) {
            reasons.push(`Needs ${a1} +${reqMod} or ${a2} +${reqMod}`);
          }
        } else {
          for (const k of [a1, a2]) {
            const cur = Number(mods?.[k]) || 0;
            if (cur < reqMod) {
              reasons.push(`Needs ${k} +${reqMod} (currently ${cur >= 0 ? `+${cur}` : cur})`);
            }
          }
        }
        return true;
      }
    }

    // Case 3: General scan for BOTH "STR +2" / "Wisdom 14" AND "+2 Strength" pairs (supports "or" between them!)
    const suffixMatches = [
      ...c.matchAll(new RegExp(`\\b(${STAT_WORD_RE})\\s*(\\+)?(-?\\d+)\\b`, "gi"))
    ];
    for (const m of suffixMatches) {
      const k = STAT_NAME_TO_KEY[m[1].toLowerCase()];
      const reqMod = toRequiredMod(Number(m[3]), Boolean(m[2]));
      if (k && !Number.isNaN(reqMod)) pairs.push({ attrKey: k, reqMod });
    }
    const prefixMatches = [
      ...c.matchAll(new RegExp(`(\\+)(\\d+)\\s+(${STAT_WORD_RE})\\b`, "gi"))
    ];
    for (const m of prefixMatches) {
      const k = STAT_NAME_TO_KEY[m[3].toLowerCase()];
      const reqMod = toRequiredMod(Number(m[2]), true);
      if (k && !Number.isNaN(reqMod) && !pairs.some((p) => p.attrKey === k)) {
        pairs.push({ attrKey: k, reqMod });
      }
    }

    if (pairs.length === 0) return false;

    const isOrClause = pairs.length >= 2 && /\bor\b/i.test(c);
    if (isOrClause) {
      const metAny = pairs.some((p) => (Number(mods?.[p.attrKey]) || 0) >= p.reqMod);
      if (!metAny) {
        reasons.push(
          `Needs ${pairs.map((p) => `${p.attrKey} +${p.reqMod}`).join(" or ")}`
        );
      }
    } else {
      for (const p of pairs) {
        const cur = Number(mods?.[p.attrKey]) || 0;
        if (cur < p.reqMod) {
          reasons.push(
            `Needs ${p.attrKey} +${p.reqMod} (currently ${cur >= 0 ? `+${cur}` : cur})`
          );
        }
      }
    }
    return true;
  };

  // 2. Check Attribute, Skill, Perception, Weapon/Armor Proficiency, Spellcasting, Dedication, and Feat prerequisites
  // Split on semicolons first, and only split on commas when the comma is NOT inside a "trained/expert/master/legendary in X, Y, or Z" list
  const clauses = [];
  for (const semiPart of combinedPrereqAndAccess.split(";").map((s) => s.trim()).filter(Boolean)) {
    if (
      /\b(trained|expert|master|legendary)\s+in\s+/i.test(semiPart) &&
      /\bor\b/i.test(semiPart)
    ) {
      clauses.push(semiPart);
    } else {
      for (const cPart of semiPart.split(",").map((s) => s.trim()).filter(Boolean)) {
        clauses.push(cPart);
      }
    }
  }

  const knownFeatPrereqs = new Set([
    "fleet",
    "diehard",
    "prescient planner",
    "pick up the pace",
    "quick jump",
    "battle medicine",
    "alchemical crafting",
    "magical crafting",
    "specialty crafting",
    "snare crafting",
    "group impression",
    "intimidating glare",
    "bon mot",
    "cat fall",
    "combat climber",
    "fascinating performance",
    "trick magic item",
    "recognize spell",
    "quiet allies",
    "swift sneak",
    "quick disguise",
    "lie to me",
    "multilingual",
    "courtly graces",
    "streetwise",
    "forager",
    "ride",
    "hefty hauler",
    "expert chef",
    "master chef",
    "gimmick rider",
    "load bearing",
    "adapted cantrip",
    "clever improviser"
  ]);

  const checkSingleLoreRank = (rawLorePhrase, reqRank) => {
    const norm = normalizeFeatText(rawLorePhrase)
      .replace(/^(?:a|an|the|any)\s+/i, "")
      .replace(/\s+skill$/i, "")
      .trim();

    // Generic Lore prereqs ("trained in Lore", "expert in Lore", "a Lore skill", "Lore about a specific terrain")
    const isGenericLore =
      norm === "lore" ||
      norm === "any lore" ||
      /^lore\s+about\b/.test(norm) ||
      /^lore\s+related\b/.test(norm) ||
      /^a\s+lore\b/.test(norm);

    if (isGenericLore) {
      return (Number(skillRanks?.lore) || 0) >= reqRank;
    }

    // Specific named Lore (e.g., "hero-god lore", "legendary beast lore", "gambling lore", "warfare lore")
    // NEVER allow generic "lore" to satisfy a specific Lore requirement!
    const exactRank = Number(skillRanks?.[norm]) || 0;
    if (exactRank >= reqRank) return true;

    // Also check normalized keys in skillRanks that end in " lore" (excluding bare "lore")
    for (const [skKey, rk] of Object.entries(skillRanks || {})) {
      if (skKey === "lore" || !skKey.endsWith(" lore")) continue;
      if (normalizeFeatText(skKey) === norm && Number(rk) >= reqRank) {
        return true;
      }
    }
    return false;
  };

  for (const clause of clauses) {
    const clauseLower = normalizeFeatText(clause);

    // 0. Attribute modifier checks in this clause
    evaluateAttributeClause(clause);

    // 1. Spellcasting class feature / ability to cast spells checks (e.g. Adapted Cantrip, Adaptive Adept)
    if (
      clauseLower.includes("spellcasting class feature") ||
      clauseLower.includes("ability to cast spells from spell slots") ||
      clauseLower.includes("can cast 3rd-rank spells") ||
      clauseLower === "spellcasting"
    ) {
      if (!hasSpellcastingClassFeature) {
        reasons.push(
          resolvedClass?.name
            ? `Requires a spellcasting class feature (${resolvedClass.name} is not a spellcaster)`
            : "Requires a spellcasting class feature (no class selected)"
        );
      }
      continue;
    }

    // 2. Weapon / Armor / Blitzball proficiency checks
    if (
      /trained in at least one weapon from the spear or polearm/i.test(clauseLower)
    ) {
      // Spears include simple weapons (spear, longspear); polearms are martial weapons
      const hasSpearOrPolearm =
        (weaponProfs?.martial?.rankNum || 0) >= 1 ||
        (weaponProfs?.simple?.rankNum || 0) >= 1;
      if (!hasSpearOrPolearm) {
        reasons.push("Requires trained proficiency in a spear or polearm weapon");
      }
      continue;
    }

    if (/proficient with blitzballs?/i.test(clauseLower)) {
      const hasMartial = (weaponProfs?.categories?.martial?.rankNum || 0) >= 1;
      if (!hasMartial) {
        reasons.push("Requires proficiency with Blitzballs (Martial Weapons)");
      }
      continue;
    }

    const wepProfMatch = clauseLower.match(
      /\b(trained|expert|master|legendary)\s+(?:in|with)\s+(simple|martial|advanced|unarmed)\s+(?:weapons?|attacks?)\b/i
    );
    if (wepProfMatch) {
      const reqRank = PROF_WORD_TO_RANK[wepProfMatch[1].toLowerCase()] || 1;
      const cat = wepProfMatch[2].toLowerCase();
      const curRank = weaponProfs?.categories?.[cat]?.rankNum || 0;
      if (curRank < reqRank) {
        reasons.push(`Requires ${wepProfMatch[1]} in ${cat} weapons`);
      }
      continue;
    }

    const armProfMatch = clauseLower.match(
      /\b(trained|expert|master|legendary)\s+(?:in|with)\s+(unarmored|light|medium|heavy)\s+armor\b/i
    );
    if (armProfMatch) {
      const reqRank = PROF_WORD_TO_RANK[armProfMatch[1].toLowerCase()] || 1;
      const cat = armProfMatch[2].toLowerCase();
      const curRank = armorProfs?.[cat]?.rankNum ?? armorProfs?.categories?.[cat]?.rankNum ?? 0;
      if (curRank < reqRank) {
        reasons.push(`Requires ${armProfMatch[1]} in ${cat} armor`);
      }
      continue;
    }

    // 3. Skill, Lore, & Perception proficiency checks ("trained/expert/master/legendary in <target>")
    const rankRegex = /\b(trained|expert|master|legendary)\s+in\s+([a-z0-9,\s'-]+)/gi;
    const rankMatches = [...clauseLower.matchAll(rankRegex)];

    if (rankMatches.length > 0) {
      const computedPercRank = resolvedClass
        ? computePerceptionStats(character, mods, resolvedClass)?.rankNum || 0
        : 0;
      const effectivePerceptionRank = Math.max(
        Number(perceptionRank) || 0,
        computedPercRank
      );
      const hasOr = /\bor\b/i.test(clauseLower);
      const subChecks = [];

      for (const rm of rankMatches) {
        const reqRank = PROF_WORD_TO_RANK[rm[1].toLowerCase()] || 1;
        const rawTarget = rm[2].trim();

        // Split multi-option lists like "hero-god lore or legendary beast lore" or "crafting, herbalism lore, or medicine"
        const parts = rawTarget
          .split(/,\s*(?:or|and)\s+|\s+or\s+|,\s*/i)
          .map((p) => p.trim())
          .filter(Boolean);

        for (const part of parts) {
          const cleanPart = part.replace(/^(?:either|a|an|the)\s+/i, "").trim();
          if (!cleanPart) continue;

          if (cleanPart.startsWith("perception")) {
            subChecks.push({
              ok: effectivePerceptionRank >= reqRank,
              label: `${rm[1]} in Perception`
            });
          } else if (
            cleanPart.includes("at least one skill") ||
            cleanPart === "skill" ||
            cleanPart.includes("a skill")
          ) {
            const bestSkill = Math.max(0, ...Object.values(skillRanks || {}));
            subChecks.push({
              ok: bestSkill >= reqRank,
              label: `${rm[1]} in at least one skill`
            });
          } else if (/\blore\b/i.test(cleanPart)) {
            subChecks.push({
              ok: checkSingleLoreRank(cleanPart, reqRank),
              label: `${rm[1]} in ${cleanPart}`
            });
          } else {
            // Handle FF2E alias "piloting" -> "vehicles"
            const phraseNormalized = cleanPart.replace(/\bpiloting\b/gi, "vehicles");
            for (const sk of SKILL_NAME_SET) {
              if (new RegExp(`\\b${sk}\\b`, "i").test(phraseNormalized)) {
                const cur = Number(skillRanks?.[sk]) || 0;
                subChecks.push({
                  ok: cur >= reqRank,
                  label: `${rm[1]} in ${sk.charAt(0).toUpperCase() + sk.slice(1)}`
                });
              }
            }
          }
        }
      }

      if (subChecks.length > 0) {
        const passed = hasOr
          ? subChecks.some((c) => c.ok)
          : subChecks.every((c) => c.ok);
        if (!passed) {
          reasons.push(clause);
        }
      }
      continue;
    }

    // 3b. Saving throw proficiency checks (e.g., "expert in Fortitude saves")
    const savePrereqMatch = clauseLower.match(
      /\b(trained|expert|master|legendary)\s+in\s+(fortitude|reflex|will)\s+saves?\b/i
    );
    if (savePrereqMatch) {
      const reqRank = PROF_WORD_TO_RANK[savePrereqMatch[1].toLowerCase()] || 1;
      const saveKey = savePrereqMatch[2].toLowerCase();
      const saveProfs = computeSavingThrowProficiencies(character, resolvedClass);
      const curRank = Number(saveProfs?.[saveKey]?.rankNum) || 0;
      if (curRank < reqRank) {
        reasons.push(`Requires ${clause}`);
      }
      continue;
    }

    // 3c. Weapon proficiency rank checks (e.g., "Your proficiency rank with at least one weapon is legendary.")
    const wepRankMatch = clauseLower.match(
      /proficiency rank with at least one weapon is (trained|expert|master|legendary)/i
    );
    if (wepRankMatch) {
      const reqRank = PROF_WORD_TO_RANK[wepRankMatch[1].toLowerCase()] || 1;
      const bestWepRank = Math.max(
        weaponProfs?.categories?.unarmed?.rankNum || 0,
        weaponProfs?.categories?.simple?.rankNum || 0,
        weaponProfs?.categories?.martial?.rankNum || 0,
        weaponProfs?.categories?.advanced?.rankNum || 0,
        ...(weaponProfs?.extraCategories || [])
          .filter((ec) => !ec.pendingChoice)
          .map((ec) => ec.rankNum || 0)
      );
      if (bestWepRank < reqRank) {
        reasons.push(`Requires ${wepRankMatch[1]} proficiency with at least one weapon`);
      }
      continue;
    }

    // 3c2. Reaper Avatar Type prerequisites ("Voidsent Avatar", "Sin Eater Avatar", "Wyvern Avatar", "Sin Eater or Voidsent Avatar(s)")
    if (/\b(?:voidsent|sin\s*eater|wyvern)\b.*\bavatars?\b/i.test(clauseLower)) {
      const reqTypes = [];
      if (/\bvoidsent\b/i.test(clauseLower)) reqTypes.push("voidsent");
      if (/\bsin\s*eater\b/i.test(clauseLower)) reqTypes.push("sin-eater");
      if (/\bwyvern\b/i.test(clauseLower)) reqTypes.push("wyvern");
      const avInfo = getReaperAvatarInfo(character);
      const curType = avInfo?.typeId || "";
      if (!curType) {
        reasons.push(`Requires ${clause} (select Avatar Type at Lv 1)`);
      } else if (!reqTypes.includes(curType)) {
        reasons.push(`Requires ${clause} (currently ${avInfo.typeName})`);
      }
      continue;
    }

    // 3c3. Reaper "Enshroud" class feature prerequisite (unlocked at Reaper Lv 11)
    if (clauseLower === "enshroud") {
      const hasEnshroud =
        (resolvedClassId === "reaper" && effectiveLevel >= 11) ||
        hasOwnedFeat("enshroud");
      if (!hasEnshroud) {
        reasons.push("Requires Enshroud (Reaper Lv 11)");
      }
      continue;
    }

    // 3c4. Reaper "Avatar Spells" prerequisite (unlocked via any Avatar Spell feat or Lv 11 Enshroud)
    if (clauseLower === "avatar spells" || clauseLower === "avatar spell") {
      const hasAvatarSpellFeat = Object.values(character?.selectedFeats || {}).some(
        (sf) =>
          sf &&
          typeof sf === "object" &&
          /you gain the [^\n]{2,50} avatar spell/i.test(String(sf.description || ""))
      );
      const hasAvatarSpells =
        (resolvedClassId === "reaper" && effectiveLevel >= 11) ||
        hasAvatarSpellFeat;
      if (!hasAvatarSpells) {
        reasons.push("Requires Avatar Spells (take an Avatar Spell feat or reach Reaper Lv 11)");
      }
      continue;
    }

    // 3c5. Conjurer / Healer / Class feature prerequisites: Healing Font, Healer's Bond, Will of the Elementals, Focus spells
    if (clauseLower === "healing font") {
      const hasFont =
        resolvedClassId === "conjurer" ||
        (resolvedClass?.grantedFeatures || []).some(
          (gf) => (Number(gf?.level) || 1) <= effectiveLevel && /healing\s+font/i.test(gf?.name || "")
        );
      if (!hasFont) {
        reasons.push("Requires Healing Font class feature");
      }
      continue;
    }
    if (
      /healing\s+connection\s+or\s+healer['’]?s\s+bond/i.test(clauseLower) ||
      clauseLower === "healer's bond" ||
      clauseLower === "healer’s bond"
    ) {
      const hasHealersBond =
        resolvedClassId === "healer" ||
        /healing/i.test(subclass?.name || "") ||
        (resolvedClass?.grantedFeatures || []).some(
          (gf) =>
            (Number(gf?.level) || 1) <= effectiveLevel &&
            /healer['’]?s\s+bond/i.test(gf?.name || "")
        ) ||
        hasOwnedFeat("healer's bond");
      if (!hasHealersBond) {
        reasons.push("Requires Healing Connection or Healer's Bond");
      }
      continue;
    }
    if (clauseLower === "will of the elementals") {
      const hasWill =
        (resolvedClass?.grantedFeatures || []).some(
          (gf) =>
            (Number(gf?.level) || 1) <= effectiveLevel &&
            /will\s+of\s+the\s+elementals/i.test(gf?.name || "")
        ) || hasOwnedFeat("will of the elementals");
      if (!hasWill) {
        reasons.push("Requires Will of the Elementals (Conjurer Lv 19)");
      }
      continue;
    }
    if (clauseLower === "focus spells" || clauseLower === "focus spell") {
      const hasFocus =
        Boolean(resolvedClass?.hasFocusPool) ||
        (Array.isArray(character?.knownFocusSpells) && character.knownFocusSpells.length > 0) ||
        hasOwnedFeat("beast boost") ||
        (resolvedClass?.grantedFeatures || []).some(
          (gf) =>
            (Number(gf?.level) || 1) <= effectiveLevel &&
            /\b(?:focus|order|devotion|ki|avatar|mirage|symphonic|epiphany|revelation|warp)\s+spell|\bfocus\s+pool\b/i.test(
              `${gf?.name || ""} ${gf?.description || ""}`
            )
        ) ||
        Object.values(character?.selectedFeats || {}).some(
          (sf) =>
            sf &&
            typeof sf === "object" &&
            /\b(?:focus|order|devotion|ki|avatar|mirage|symphonic|epiphany|revelation|warp)\s+spell|\bfocus\s+pool\b|\bfocus\s+point/i.test(
              String(sf.description || "")
            )
        );
      if (!hasFocus) {
        reasons.push("Requires Focus Spells (a Focus Pool or Focus Spell feature/feat)");
      }
      continue;
    }

    // 3d. Familiar / Companion prerequisites synced against class, subclass, Illusionist Image, PetsTab, and selected feats
    if (/^(?:a\s+)?familiar$/i.test(clauseLower)) {
      const illImage = character?.selectedFeats?.["class-choice-illusionist-image"];
      const familiarGrantingFeat = Object.values(character?.selectedFeats || {}).some((sf) => {
        if (!sf || typeof sf !== "object") return false;
        const nm = String(sf.name || "").toLowerCase();
        const ds = String(sf.description || "").toLowerCase();
        return (
          nm.includes("familiar") ||
          nm.includes("noulith") ||
          nm.includes("carbuncle geometry") ||
          nm.includes("faerie geometry") ||
          /you\s+gain\s+(?:a|an)\s+(?:[a-z]+\s+)?familiar|gain\s+the\s+familiar\s+(?:class\s+|general\s+)?feat/.test(ds)
        );
      });
      const familiarGrantingFeature = (resolvedClass?.grantedFeatures || []).some((gf) => {
        if ((Number(gf?.level) || 1) > effectiveLevel) return false;
        const nm = String(gf?.name || "").toLowerCase();
        const ds = String(gf?.description || "").toLowerCase();
        return (
          nm.includes("familiar") ||
          nm.includes("noulith") ||
          /you\s+gain\s+(?:a|an)\s+(?:[a-z]+\s+)?familiar|gain\s+the\s+familiar\s+feat/.test(ds)
        );
      });
      const hasFamiliar =
        familiarGrantingFeat ||
        familiarGrantingFeature ||
        hasOwnedFeat("familiar") ||
        hasOwnedFeat("alchemical familiar") ||
        hasOwnedFeat("carbuncle geometry") ||
        hasOwnedFeat("faerie geometry") ||
        hasOwnedFeat("dragon familiar") ||
        hasOwnedFeat("elemental familiar") ||
        hasOwnedFeat("magitek familiar") ||
        hasOwnedFeat("noulith companion") ||
        hasOwnedFeat("pet") ||
        hasOwnedFeat("phantasmal familiar") ||
        Boolean(character?.pet?.enabled) ||
        (illImage && /familiar/i.test(illImage.name || "")) ||
        /familiar|summoner|noulith/i.test(subclass?.name || "");
      if (!hasFamiliar) {
        reasons.push("Requires a familiar (e.g., Familiar feat, Noulith, Carbuncle/Faerie Geometry, or Familiar subclass/image)");
      }
      continue;
    }
    if (/(?:construct|carbuncle|egi|animal|palico|palamute|chocobo)\b.*(?:companion|beast)/i.test(clauseLower)) {
      const hasCompanion =
        resolvedClassId === "beastmaster" ||
        resolvedClassId === "reaper" ||
        /puppeteer|machinist|summoner|handler|companion/i.test(subclass?.name || "") ||
        hasOwnedFeat("animal companion") ||
        hasOwnedFeat("construct companion") ||
        hasOwnedFeat("craft companion") ||
        hasOwnedFeat("craft minion") ||
        hasOwnedFeat("carbuncle") ||
        hasOwnedFeat("phantasmal companion") ||
        hasOwnedFeat("hunter's companion");
      if (!hasCompanion) {
        reasons.push(`Requires ${clause}`);
      }
      continue;
    }

    // 3e. Trait-category feat prerequisites (e.g., "any red mage stance feat")
    const anyStanceMatch = clauseLower.match(/any\s+([a-z\s]+?)\s+stance\s+feat/i);
    if (anyStanceMatch) {
      const hasStance = Object.values(character?.selectedFeats || {}).some(
        (sf) => sf && (sf.traits || []).some((t) => String(t).toLowerCase() === "stance")
      );
      if (!hasStance) {
        reasons.push(`Requires ${clause}`);
      }
      continue;
    }

    // 4. Dedication / Esper Bond / Archetype / Known Feat / OR-chain Feat prerequisite check
    const cleanClause = clauseLower
      .replace(/\s*\([^)]*\)/g, "")
      .replace(/\s+(?:avatar\s+spell|focus\s+spell|feat)$/i, "")
      .trim();
    const orParts = cleanClause
      .split(/\s+or\s+/i)
      .map((p) =>
        p.replace(/\s+(?:avatar\s+spell|focus\s+spell|feat)$/i, "").trim()
      )
      .filter(Boolean);

    const isDedicationOrBond =
      clauseLower.includes("dedication") ||
      /\b[a-z]+'s\s+bond\b/.test(clauseLower);
    const matchesKnownOrOption = (part) =>
      knownFeatPrereqs.has(part) ||
      (allOptionNames && allOptionNames.has(part));
    const isKnownFeat =
      knownFeatPrereqs.has(cleanClause) ||
      knownFeatPrereqs.has(clauseLower) ||
      (allOptionNames &&
        (allOptionNames.has(clauseLower) || allOptionNames.has(cleanClause))) ||
      (orParts.length >= 2 && orParts.some(matchesKnownOrOption));

    if (isDedicationOrBond || isKnownFeat) {
      const anyOwned = orParts.some((part) => hasOwnedFeat(part));
      if (!anyOwned) {
        const msg = `Requires ${clause}`;
        if (!reasons.includes(msg)) {
          reasons.push(msg);
        }
      }
    }
  }

  return {
    met: reasons.length === 0,
    reasons,
    alreadySelected
  };
}

function classifyFeatTab(feat, mode) {
  if (mode === "ancestry") {
    return feat?.contentTier === "additional" ? "additional" : "core";
  }

  const explicit = String(feat?.category || feat?.tab || "").toLowerCase();

  if (mode === "general-feat") {
    if (explicit === "skill") return "skill";
    if (explicit === "general") return "general";
    const traitsLower = (feat?.traits || []).map((t) => String(t).toLowerCase());
    return traitsLower.includes("skill") ? "skill" : "general";
  }

  if (
    explicit === "dedication" ||
    explicit === "archetype" ||
    explicit === "class"
  ) {
    return explicit;
  }

  const nameLower = String(feat?.name || "").toLowerCase();
  const traitsLower = (feat?.traits || []).map((t) => String(t).toLowerCase());

  if (
    nameLower.includes("dedication") ||
    traitsLower.includes("dedication")
  ) {
    return "dedication";
  }

  if (traitsLower.includes("archetype") || traitsLower.includes("multiclass")) {
    return "archetype";
  }

  return "class";
}

function formatBoostCode(code) {
  const up = String(code || "").toUpperCase();
  if (up === "FREE") return "Free";
  return FULL_STAT_NAMES[up] || code;
}

function AncestryDetailsSheet({ ancestryObj }) {
  const raw = ancestryObj?.rawAncestry || ancestryObj;
  const isAdditional = raw?.contentTier === "additional";
  const boostsText = raw?.boostsFromHeritage
    ? raw?.boosts?.length > 0
      ? `${raw.boosts.map(formatBoostCode).join(", ")}, plus 1 boost based on your heritage`
      : "Varies (determined by your chosen Heritage)"
    : Array.isArray(raw?.boosts) && raw.boosts.length > 0
    ? raw.boosts.map(formatBoostCode).join(", ")
    : "Two Free";

  const flawsText = raw?.boostsFromHeritage
    ? "Varies by Heritage"
    : Array.isArray(raw?.flaws) && raw.flaws.length > 0
    ? raw.flaws.map(formatBoostCode).join(", ")
    : "None";

  const speedText = raw?.swimSpeed
    ? `${raw.speed ?? 25} feet (Swim ${raw.swimSpeed} feet)`
    : `${raw?.speed ?? 25} feet`;

  const langText =
    Array.isArray(raw?.languages) && raw.languages.length > 0
      ? `${raw.languages.join(", ")} (+ Int modifier additional)`
      : "Common";

  const sensesText =
    Array.isArray(raw?.senses) && raw.senses.length > 0
      ? raw.senses.join(", ")
      : "Normal Vision";

  const heritages = Array.isArray(raw?.heritages) ? raw.heritages : [];
  const features = Array.isArray(raw?.ancestryFeatures) ? raw.ancestryFeatures : [];
  const featCount = Array.isArray(raw?.feats) ? raw.feats.length : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`rounded-md border px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide ${
            isAdditional
              ? "border-purple-500/50 bg-purple-500/15 text-purple-200"
              : "border-emerald-500/50 bg-emerald-500/15 text-emerald-200"
          }`}
        >
          {isAdditional ? "Additional Content (Non-Core)" : "Core FF2E Ancestry"}
        </span>
        {Array.isArray(raw?.traits) && raw.traits.length > 0 && (
          <TraitList traits={raw.traits} />
        )}
      </div>

      {raw?.summary && (
        <p className="text-sm leading-relaxed text-slate-200">{raw.summary}</p>
      )}

      <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 sm:grid-cols-3">
        <div>
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-orange-400">
            Hit Points
          </div>
          <div className="text-xs font-bold text-slate-100">{raw?.hp ?? 8}</div>
        </div>
        <div>
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-orange-400">
            Size
          </div>
          <div className="text-xs font-bold text-slate-100">
            {raw?.size || "Medium"}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-orange-400">
            Speed
          </div>
          <div className="text-xs font-bold text-slate-100">{speedText}</div>
        </div>
        <div className="col-span-2 sm:col-span-3">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-orange-400">
            Attribute Boosts
          </div>
          <div className="text-xs text-slate-100">{boostsText}</div>
        </div>
        <div>
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-orange-400">
            Attribute Flaw
          </div>
          <div className="text-xs text-slate-100">{flawsText}</div>
        </div>
        <div className="col-span-1 sm:col-span-2">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-orange-400">
            Senses
          </div>
          <div className="text-xs text-slate-100">{sensesText}</div>
        </div>
        <div className="col-span-2 sm:col-span-3">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-orange-400">
            Languages
          </div>
          <div className="text-xs text-slate-100">{langText}</div>
        </div>
      </div>

      {features.length > 0 && (
        <div className="space-y-2 border-t border-slate-800 pt-3">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-orange-400">
            Ancestry Features
          </div>
          {features.map((feat, idx) => (
            <div
              key={`${feat.name}-${idx}`}
              className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5"
            >
              <div className="text-xs font-bold text-amber-200">{feat.name}</div>
              <div className="mt-1">
                <FormattedRulesText text={feat.description} compact />
              </div>
            </div>
          ))}
        </div>
      )}

      {heritages.length > 0 && (
        <div className="space-y-1.5 border-t border-slate-800 pt-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-orange-400">
              Heritages ({heritages.length})
            </span>
            <span className="text-[11px] font-semibold text-slate-400">
              {featCount} Ancestry Feats Available
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {heritages.map((h) => (
              <span
                key={h.id}
                className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] font-semibold text-slate-200"
              >
                {h.name}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ClassDetailsSheet({ classObj }) {
  const rawClass = classObj?.rawClass || classObj;
  const initProf = rawClass?.initialProficiencies || {};

  const keyAbilityText = Array.isArray(rawClass?.keyAttributeOptions)
    ? rawClass.keyAttributeOptions
        .map((k) => FULL_STAT_NAMES[String(k).toUpperCase()] || k)
        .join(" or ")
    : "Strength or Dexterity";

  const hpText = `${rawClass?.hpPerLevel ?? 8} plus your Constitution modifier`;

  const perceptionText = `${formatProfLabel(initProf.perception)} in Perception`;

  const saveLines = [
    `${formatProfLabel(initProf.fortitude)} in Fortitude`,
    `${formatProfLabel(initProf.reflex)} in Reflex`,
    `${formatProfLabel(initProf.will)} in Will`
  ];

  const skillLines = [];
  if (Array.isArray(initProf.trainedSkills) && initProf.trainedSkills.length > 0) {
    skillLines.push(`Trained in ${initProf.trainedSkills.join(", ")}`);
  }
  if (initProf.bonusTrainedSkillsFormula) {
    skillLines.push(
      `Trained in a number of additional skills equal to ${initProf.bonusTrainedSkillsFormula}`
    );
  }
  if (skillLines.length === 0) {
    skillLines.push("Trained in additional skills per class rules");
  }

  const rawAtk = initProf.attacks || {};
  const attackLines = [];
  if (rawAtk.rangedSimpleMartial) {
    const grpList = Array.isArray(rawAtk.rangedGroups)
      ? rawAtk.rangedGroups.map((g) => {
          const low = String(g).toLowerCase();
          return low.endsWith("s") ? low : `${low}s`;
        })
      : ["firearms", "bows", "gun arms", "crossbows"];
    const grpLabel =
      grpList.length > 1
        ? `${grpList.slice(0, -1).join(", ")}, and ${grpList[grpList.length - 1]}`
        : grpList[0];
    attackLines.push(
      `${formatProfLabel(rawAtk.rangedSimpleMartial)} in simple ${grpLabel}`,
      `${formatProfLabel(rawAtk.rangedSimpleMartial)} in martial ${grpLabel}`
    );
    if (rawAtk.rangedAdvanced) {
      attackLines.push(
        `${formatProfLabel(rawAtk.rangedAdvanced)} in advanced ${grpLabel}`
      );
    }
  }
  const atkLabelMap = {
    simple: "simple weapons",
    martial: "martial weapons",
    advanced: "advanced weapons",
    power: "power weapons",
    unarmed: "unarmed attacks"
  };
  for (const [k, v] of Object.entries(rawAtk)) {
    if (["rangedSimpleMartial", "rangedAdvanced", "rangedGroups"].includes(k)) {
      continue;
    }
    if (String(v || "").toUpperCase() === "U") continue;
    attackLines.push(
      `${formatProfLabel(v)} in ${atkLabelMap[k] || `${k} weapons`}`
    );
  }
  if (attackLines.length === 0) {
    attackLines.push("Trained in simple weapons and unarmed attacks");
  }

  const defenseLines = Object.entries(initProf.defenses || {}).map(
    ([k, v]) =>
      `${formatProfLabel(v)} in ${
        k === "unarmored" ? "unarmored defense" : `${k} armor`
      }`
  );
  if (defenseLines.length === 0) {
    defenseLines.push("Trained in unarmored defense");
  }

  const classDcText = `${formatProfLabel(initProf.classDC)} in ${String(
    rawClass?.name || "class"
  ).toLowerCase()} class DC`;

  const spellLines = [];
  if (initProf.spellAttack) {
    spellLines.push(`${formatProfLabel(initProf.spellAttack)} in spell attack modifier`);
  }
  if (initProf.spellDC) {
    spellLines.push(`${formatProfLabel(initProf.spellDC)} in spell DC`);
  }
  if (Array.isArray(rawClass?.spellcasting?.traditions) && rawClass.spellcasting.traditions.length > 0) {
    spellLines.push(`Tradition: ${rawClass.spellcasting.traditions.join(", ")}`);
  }

  const sections = [
    { label: "KEY ABILITY", items: [keyAbilityText] },
    { label: "HIT POINTS", items: [hpText] },
    { label: "PERCEPTION", items: [perceptionText] },
    { label: "SAVING THROWS", items: saveLines },
    { label: "SKILLS", items: skillLines },
    { label: "ATTACKS", items: attackLines },
    { label: "DEFENSES", items: defenseLines },
    { label: "CLASS DC", items: [classDcText] }
  ];

  if (spellLines.length > 0) {
    sections.push({ label: "SPELLS", items: spellLines });
  }

  const [flavorExpanded, setFlavorExpanded] = useState(false);
  useEffect(() => {
    setFlavorExpanded(false);
  }, [rawClass?.id]);
  const fullFlavorText =
    rawClass?.fullFlavor ||
    rawClass?.summary ||
    rawClass?.description ||
    `Master the ${rawClass?.name || "class"} discipline across Eorzea.`;
  const shortFlavorText =
    rawClass?.summary ||
    rawClass?.description ||
    `Master the ${rawClass?.name || "class"} discipline across Eorzea.`;
  const hasMoreFlavor = fullFlavorText.length > shortFlavorText.length + 20 || shortFlavorText.length > 200;

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => setFlavorExpanded((prev) => !prev)}
        className="w-full rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 text-left transition hover:border-amber-400/50"
        title={flavorExpanded ? "Click to collapse flavor text" : "Click to expand full class flavor text"}
      >
        <div
          className={`whitespace-pre-line text-sm leading-relaxed text-slate-200 ${
            flavorExpanded ? "" : "line-clamp-3"
          }`}
        >
          {flavorExpanded ? fullFlavorText : shortFlavorText}
        </div>
        {hasMoreFlavor && (
          <div className="mt-1.5 text-[11px] font-bold text-amber-300">
            {flavorExpanded
              ? "Click to collapse flavor text ▴"
              : "Click to expand full class lore & roleplay ▾"}
          </div>
        )}
      </button>

      <div className="space-y-3.5 border-t border-slate-800 pt-3.5">
        {sections.map((sec) => (
          <div key={sec.label} className="space-y-0.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-orange-400">
              {sec.label}
            </div>
            {sec.items.map((line, i) => (
              <div key={i} className="text-xs leading-snug text-slate-100">
                {line}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function lookupFeatDetailsByName(featName, activeClass = null) {
  const target = normalizeFeatText(featName);
  if (!target) return null;
  if (Array.isArray(activeClass?.feats)) {
    const clsHit = activeClass.feats.find(
      (f) =>
        normalizeFeatText(f?.name) === target ||
        normalizeFeatText(f?.id) === target
    );
    if (clsHit) return { ...clsHit, _featCategory: `${activeClass.name} Class Feat` };
  }
  const globalHit = lookupFeat(featName);
  if (globalHit) return globalHit;
  const pools = [
    ...(Array.isArray(skillFeatsData) ? skillFeatsData : []),
    ...(Array.isArray(generalFeatsData) ? generalFeatsData : [])
  ];
  return (
    pools.find(
      (f) =>
        normalizeFeatText(f?.name) === target ||
        normalizeFeatText(f?.id) === target
    ) || null
  );
}

function lookupSpellDetailsByName(spellName) {
  const target = normalizeFeatText(spellName);
  if (!target) return null;
  const ffHit = (spellsData || []).find(
    (s) => normalizeFeatText(s?.name) === target || normalizeFeatText(s?.id) === target
  );
  if (ffHit) return { ...ffHit, system: ffHit.system || "FF2E" };
  const pfHit = (pf2eSpellsData || []).find(
    (s) => normalizeFeatText(s?.name) === target || normalizeFeatText(s?.id) === target
  );
  if (pfHit) return { ...pfHit, system: pfHit.system || "PF2E" };
  return null;
}

const CORE_SKILL_LIST = [
  "Acrobatics",
  "Arcana",
  "Athletics",
  "Computers",
  "Crafting",
  "Deception",
  "Diplomacy",
  "Intimidation",
  "Medicine",
  "Nature",
  "Occultism",
  "Performance",
  "Religion",
  "Society",
  "Stealth",
  "Survival",
  "Thievery",
  "Vehicles"
];

function cleanLoreLabel(raw) {
  const s = String(raw || "")
    .trim()
    .replace(/^(?:Lore:\s*)+/i, "")
    .trim();
  if (!s) return "";
  return /\blore\b/i.test(s) ? s : `${s} Lore`;
}

/**
 * Extracts ALL automatically granted skills/skill increases, feats, actions,
 * and structured abilities for ANY choice item (Subclass, Background, Heritage,
 * Dedication, Feat) so every choice UI displays them uniformly inside
 * "Granted Abilities".
 */
export function extractChoiceGrants(item, activeClass = null) {
  if (!item || typeof item !== "object") {
    return { skills: [], feats: [], actions: [], abilities: [] };
  }

  const skills = [];
  const seenSkills = new Set();
  const addSkill = (name, rankLabel = "Trained") => {
    const clean = String(name || "").trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seenSkills.has(key)) return;
    seenSkills.add(key);
    skills.push({
      name: clean,
      rankLabel,
      detail: `${rankLabel} in ${clean}`
    });
  };

  // 1a. Explicit structured skills
  for (const sk of item.grantedSkills || []) addSkill(sk, "Trained");
  for (const sk of item.trainedSkills || []) addSkill(sk, "Trained");
  if (item.trainedSkill) addSkill(item.trainedSkill, "Trained");
  if (item.loreSkill) {
    const lore = cleanLoreLabel(item.loreSkill);
    if (lore) addSkill(lore, "Trained");
  }

  // 1b. Text-detected skill trainings & proficiency increases (for Heritages, Dedications, Feats, Subclasses without explicit arrays)
  const textCorpus = [item.summary, item.description].filter(Boolean).join("\n\n");
  if (textCorpus) {
    // Core skills: "you are/become trained/expert/master/legendary in <Skill>" or "proficiency rank in <Skill> increases to <Rank>"
    for (const sk of CORE_SKILL_LIST) {
      const mRank = textCorpus.match(
        new RegExp(
          `(?:you(?:'re|’re|\\s+are|\\s+become|\\s+gain)?\\s+(trained|expert|master|legendary)(?:\\s+proficiency)?\\s+in\\s+(?:the\\s+)?(?:[a-z]+\\s+and\\s+)?${sk}\\b|proficiency\\s+rank\\s+(?:in|with)\\s+${sk}\\s+increases?\\s+to\\s+(trained|expert|master|legendary)\\b)`,
          "i"
        )
      );
      if (mRank) {
        const rawRank = (mRank[1] || mRank[2] || "trained").toLowerCase();
        const niceRank = rawRank.charAt(0).toUpperCase() + rawRank.slice(1);
        addSkill(sk, niceRank);
      }
    }

    // Specific Lore skills: "trained in Hunting Lore", "trained in Thievery and Underworld Lore"
    // Skip any leading "<CoreSkill> [skill] and [the]" so we never capture "Thievery and Underworld Lore" as one skill!
    const loreRe =
      /(?:trained|expert|master|legendary)\s+in\s+(?:the\s+)?(?:[a-z]+(?:\s+skill)?\s+and\s+(?:the\s+)?)?([A-Z][A-Za-z'’-]{1,22}(?:\s+[A-Z][A-Za-z'’-]{1,22})?\s+Lore)\b/g;
    let lm;
    while ((lm = loreRe.exec(textCorpus)) !== null) {
      let loreName = lm[1].trim();
      // Safety strip if a core skill + "and"/"or" was still captured
      for (const sk of CORE_SKILL_LIST) {
        loreName = loreName
          .replace(new RegExp(`^${sk}\\s+(?:and|or)\\s+`, "i"), "")
          .trim();
      }
      if (
        loreName &&
        !/^a\s+lore$/i.test(loreName) &&
        !/\b(?:and|or)\b/i.test(loreName)
      ) {
        addSkill(loreName, "Trained");
      }
    }
  }

  // 2. Granted Feats (explicit + text-detected)
  const feats = [];
  const seenFeats = new Set();
  const selfNameNorm = normalizeFeatText(item.name);
  const addFeat = (rawName, lvl = 1) => {
    const clean = String(rawName || "").trim();
    if (!clean) return;
    const key = normalizeFeatText(clean);
    if (!key || key === selfNameNorm || seenFeats.has(key)) return;
    const matched = lookupFeatDetailsByName(clean, activeClass);
    const resolvedKey = normalizeFeatText(matched?.name || clean);
    if (resolvedKey === selfNameNorm || seenFeats.has(resolvedKey)) return;
    seenFeats.add(key);
    seenFeats.add(resolvedKey);
    feats.push({
      name: matched?.name || clean,
      level: Number(lvl) || Number(matched?.level) || 1,
      featObj: matched || {
        name: clean,
        level: Number(lvl) || 1,
        traits: [activeClass?.name, "Granted Feat"].filter(Boolean),
        description: `Granted automatically by ${item.name || "this selection"}.`
      }
    });
  };

  for (const gf of item.grantedFeats || []) {
    if (typeof gf === "string") addFeat(gf, 1);
    else if (gf?.name) addFeat(gf.name, gf.level ?? 1);
  }
  if (item.grantedFeat) addFeat(item.grantedFeat, 1);

  // Text fallback: "You [also] gain the <Feat Name> [skill|general|class|ranger|...] feat"
  if (textCorpus) {
    const featQual =
      "(?:(?:skill|general|class|ancestry|archetype|dedication|bonus|ranger|conjurer|knight|monk|fighter|arcanist|thaumaturge|samurai|reaper|berserker|gunner|thief|bard|chemist|dancer|dragoon|engineer|healer|illusionist|jammer|machinist|sage|viper|warmage|red mage|blue mage|sword saint|rune fencer)\\s+)*";
    const fRe = new RegExp(
      `(?:you\\s+(?:also\\s+)?)?(?:gain|receive|get)\\s+(?:the\\s+)?([A-Z][A-Za-z0-9'’\\- ]{2,42}?)\\s+${featQual}feats?\\b`,
      "g"
    );
    let fm;
    while ((fm = fRe.exec(textCorpus)) !== null) {
      const raw = fm[1]
        .replace(/^(?:the|a|an)\s+/i, "")
        .replace(/\s+(?:skill|general|class|ancestry|archetype|bonus|ranger|conjurer|knight|monk|arcanist)$/i, "")
        .trim();
      if (!raw || raw.length < 3) continue;
      // Only auto-add from prose if it resolves to a real feat in our compendium (prevents false positives like "1st-level class feat")
      const matched = lookupFeatDetailsByName(raw, activeClass);
      if (matched) {
        const before = textCorpus.slice(Math.max(0, fm.index - 45), fm.index);
        const lm = before.match(/at\s+(\d+)(?:st|nd|rd|th)\s+level/i);
        addFeat(matched.name, lm ? Number(lm[1]) : Number(matched.level) || 1);
      }
    }
  }

  // 3. Granted Actions (e.g. Berserker Dedication -> Rage)
  const actions = Array.isArray(item.grantedActions)
    ? item.grantedActions.filter((a) => a && a.name)
    : [];

  // 4. Structured Subclass Abilities (e.g. Glare, Scarlet Delirium, Mysidian Fire)
  const abilities = Array.isArray(item.abilities)
    ? item.abilities.filter((a) => a && a.name)
    : [];

  return { skills, feats, actions, abilities };
}

function BackgroundBoostsCard({ item }) {
  const boostOpts = Array.isArray(item?.boostOptions) ? item.boostOptions : [];
  if (boostOpts.length === 0) return null;
  const freeCount =
    typeof item.freeBoostCount === "number"
      ? item.freeBoostCount
      : typeof item.freeBoosts === "number"
      ? item.freeBoosts
      : item.hasFreeBoost === false
      ? 0
      : 1;

  return (
    <div className="space-y-2 border-t border-slate-800 pt-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
          Attribute Boosts
        </span>
        <span className="text-[10px] text-slate-400">
          Applied in Set Abilities
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-950/15 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {boostOpts.map((code, idx) => (
            <React.Fragment key={code}>
              {idx > 0 && (
                <span className="text-[11px] font-bold uppercase text-slate-400">
                  or
                </span>
              )}
              <span className="rounded-md border border-emerald-500/50 bg-emerald-500/20 px-2.5 py-1 text-xs font-extrabold text-emerald-100">
                {formatBoostCode(code)}
              </span>
            </React.Fragment>
          ))}
        </div>
        {freeCount > 0 && (
          <>
            <span className="font-bold text-slate-400">+</span>
            <span className="rounded-md border border-amber-500/45 bg-amber-500/15 px-2.5 py-1 text-xs font-extrabold text-amber-200">
              {freeCount} Free Boost{freeCount > 1 ? "s" : ""}
            </span>
          </>
        )}
      </div>
    </div>
  );
}

function UnifiedGrantedAbilitiesSection({
  item,
  activeClass = null,
  onInspectAbility,
  onInspectFeat,
  onInspectSpell
}) {
  const { skills, feats, actions, abilities } = useMemo(
    () => extractChoiceGrants(item, activeClass),
    [item, activeClass]
  );

  const spellsGranted = Array.isArray(item?.spellsGranted) ? item.spellsGranted : [];
  const empoweredCantrips = Array.isArray(item?.empoweredCantrips)
    ? item.empoweredCantrips
    : [];
  const hasSpells = spellsGranted.length > 0 || empoweredCantrips.length > 0;
  const totalCount = skills.length + feats.length + actions.length + abilities.length;

  const ordRank = (r) =>
    r === 1 ? "1st" : r === 2 ? "2nd" : r === 3 ? "3rd" : `${r}th`;

  if (!hasSpells && totalCount === 0) return null;

  return (
    <div className="space-y-4">
      {/* Spells Granted & Empowered Cantrips (Thaumaturge Fields of Study) */}
      {hasSpells && (
        <div className="space-y-2.5 border-t border-slate-800 pt-3.5">
          <div className="space-y-2.5 rounded-xl border border-indigo-500/30 bg-indigo-950/15 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-300">
                Spells Granted &amp; Empowered Cantrips
              </span>
              <span className="text-[10px] text-slate-400">
                Click any spell to view full wiki details
              </span>
            </div>

            {empoweredCantrips.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-fuchsia-300">
                  Empowered Cantrips
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {empoweredCantrips.map((cName) => {
                    const matched = lookupSpellDetailsByName(cName);
                    return (
                      <button
                        key={cName}
                        type="button"
                        onClick={() =>
                          onInspectSpell?.(
                            matched || {
                              name: cName,
                              rank: 0,
                              traits: ["Cantrip", "Thaumaturgy"],
                              description: `Empowered cantrip: ${cName}.`
                            }
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-md border border-fuchsia-500/50 bg-fuchsia-500/20 px-2.5 py-1 text-xs font-bold text-fuchsia-100 transition hover:border-fuchsia-300 hover:bg-fuchsia-500/30"
                        title={`Click to view ${cName} spell rules`}
                      >
                        <span>{cName}</span>
                        {matched?.actionCost && matched.actionCost !== "passive" && (
                          <ActionGlyph cost={matched.actionCost} />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {spellsGranted.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                  Spells Granted
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {spellsGranted.map((sp) => {
                    const matched = lookupSpellDetailsByName(sp.name);
                    return (
                      <button
                        key={`${sp.rank}-${sp.name}`}
                        type="button"
                        onClick={() =>
                          onInspectSpell?.(
                            matched || {
                              name: sp.name,
                              rank: sp.rank,
                              traits: ["Thaumaturgy"],
                              description: `${ordRank(sp.rank)}-rank granted spell: ${sp.name}.`
                            }
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-md border border-indigo-500/45 bg-indigo-500/15 px-2 py-1 text-xs font-semibold text-indigo-100 transition hover:border-indigo-300 hover:bg-indigo-500/30"
                        title={`Click to view ${sp.name} (${ordRank(sp.rank)} rank)`}
                      >
                        <span className="rounded bg-slate-950/70 px-1 font-mono text-[10px] font-bold text-amber-300">
                          {ordRank(sp.rank)}
                        </span>
                        <span>{sp.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Unified Granted Abilities (Skills, Feats, Actions & Abilities) */}
      {totalCount > 0 && (
        <div className="space-y-2 border-t border-slate-800 pt-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              Granted Abilities ({totalCount})
            </span>
            <span className="text-[10px] text-slate-400">
              Click any feat or ability to read its full rules
            </span>
          </div>

          <div className="space-y-1.5">
            {/* 1. Granted Skill Trainings / Increases */}
            {skills.map((sk) => (
              <div
                key={`sk-${sk.name}`}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-sky-500/30 bg-slate-950/85 px-3.5 py-2.5 text-left"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] font-extrabold uppercase text-sky-300">
                      Skill
                    </span>
                    <span className="text-sm font-bold text-white">
                      {sk.name}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {sk.detail}
                  </div>
                </div>
                <span className="shrink-0 rounded-md border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[11px] font-bold text-sky-200">
                  {sk.rankLabel}
                </span>
              </div>
            ))}

            {/* 2. Clickable Granted Feats */}
            {feats.map((gf) => {
              const hasAct =
                gf.featObj?.actionCost && gf.featObj.actionCost !== "passive";
              return (
                <button
                  key={`gf-${gf.name}`}
                  type="button"
                  onClick={() => onInspectFeat?.(gf.featObj)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-slate-950/85 px-3.5 py-2.5 text-left transition hover:border-emerald-400 hover:bg-slate-900"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-extrabold uppercase text-emerald-300">
                        Feat
                      </span>
                      <span className="text-sm font-bold text-white">
                        {gf.name}
                      </span>
                      {hasAct && <ActionGlyph cost={gf.featObj.actionCost} />}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {gf.featObj?._featCategory || "Granted Feat"} • Level{" "}
                      {gf.level}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md border border-emerald-500/40 bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                    Read
                  </span>
                </button>
              );
            })}

            {/* 3. Clickable Granted Actions (e.g. Berserker Dedication -> Rage) */}
            {actions.map((act) => (
              <button
                key={`act-${act.id || act.name}`}
                type="button"
                onClick={() =>
                  onInspectAbility?.({
                    ...act,
                    level: item?.level ?? 1,
                    slotLabel: `Granted Action (${item?.name || "Selection"})`
                  })
                }
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/85 px-3.5 py-2.5 text-left transition hover:border-amber-400/70 hover:bg-slate-900"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-extrabold uppercase text-amber-300">
                      Action
                    </span>
                    <span className="text-sm font-bold text-white">
                      {act.name}
                    </span>
                    {act.actionCost && act.actionCost !== "passive" && (
                      <ActionGlyph cost={act.actionCost} />
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    Added automatically to Actions
                  </div>
                </div>
                <span className="shrink-0 rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                  Read
                </span>
              </button>
            ))}

            {/* 4. Clickable Structured Subclass Abilities by Level */}
            {abilities.map((ab) => {
              const lvl = Number(ab.level) || 1;
              const hasAct = ab.actionCost && ab.actionCost !== "passive";
              const ord =
                lvl === 1 ? "1st" : lvl === 2 ? "2nd" : lvl === 3 ? "3rd" : `${lvl}th`;
              return (
                <button
                  key={ab.id || `${ab.name}-${lvl}`}
                  type="button"
                  onClick={() => onInspectAbility?.(ab)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/85 px-3.5 py-2.5 text-left transition hover:border-amber-400/70 hover:bg-slate-900"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-amber-300">
                        Lv {lvl}
                      </span>
                      <span className="text-sm font-bold text-white">
                        {ab.name}
                        {lvl > 1 && !/\(\d+(?:st|nd|rd|th)/.test(ab.name)
                          ? ` (${ord})`
                          : ""}
                      </span>
                      {hasAct && <ActionGlyph cost={ab.actionCost} />}
                    </div>
                    {ab.slotLabel && (
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {ab.slotLabel}
                      </div>
                    )}
                  </div>
                  <span className="shrink-0 rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                    Read
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function SubclassDetailsSheet({ subclassObj, activeClass = null }) {
  const [inspectingAbility, setInspectingAbility] = useState(null);
  const [inspectingFeat, setInspectingFeat] = useState(null);
  const [inspectingSpell, setInspectingSpell] = useState(null);
  const [inspectingTrait, setInspectingTrait] = useState(null);
  const [inspectingCondition, setInspectingCondition] = useState(null);
  const abilities = Array.isArray(subclassObj?.abilities)
    ? subclassObj.abilities
    : [];
  const summaryText =
    abilities.length > 0 ||
    (Array.isArray(subclassObj?.spellsGranted) && subclassObj.spellsGranted.length > 0)
      ? subclassObj?.summary || subclassObj?.description || ""
      : subclassObj?.description || "";

  const openTrait = (label, info) => {
    setInspectingCondition(null);
    setInspectingFeat(null);
    setInspectingTrait({ label, info });
  };
  const openCondition = (label, info) => {
    setInspectingTrait(null);
    setInspectingFeat(null);
    setInspectingCondition({ label, info });
  };
  const openFeat = (_label, info) => {
    setInspectingTrait(null);
    setInspectingCondition(null);
    setInspectingFeat(info);
  };

  // Build lookup regex for clicking ability names directly inside the summary lines
  const abilityByLower = useMemo(() => {
    const map = new Map();
    for (const ab of abilities) {
      if (ab?.name) map.set(String(ab.name).trim().toLowerCase(), ab);
    }
    return map;
  }, [abilities]);

  const summaryAbilityRegex = useMemo(() => {
    const names = abilities
      .map((a) => String(a?.name || "").trim())
      .filter((n) => n.length >= 3)
      .sort((a, b) => b.length - a.length);
    if (names.length === 0) return null;
    const escaped = names.map((n) =>
      n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/['’]/g, "['’]")
    );
    return new RegExp(`\\b(${escaped.join("|")})\\b`, "gi");
  }, [abilities]);

  const renderSummaryLineWithAbilityLinks = (line) => {
    if (!summaryAbilityRegex) {
      return renderTextWithClickableTerms(line, openTrait, openCondition, null, openFeat);
    }
    const parts = [];
    let lastIdx = 0;
    let m;
    summaryAbilityRegex.lastIndex = 0;
    while ((m = summaryAbilityRegex.exec(line)) !== null) {
      if (m.index > lastIdx) {
        parts.push(
          <React.Fragment key={`seg-${lastIdx}`}>
            {renderTextWithClickableTerms(
              line.slice(lastIdx, m.index),
              openTrait,
              openCondition,
              null,
              openFeat
            )}
          </React.Fragment>
        );
      }
      const matched = m[0];
      const ab =
        abilityByLower.get(matched.toLowerCase()) ||
        abilities.find(
          (a) =>
            String(a.name || "")
              .toLowerCase()
              .replace(/['’]/g, "'") === matched.toLowerCase().replace(/['’]/g, "'")
        );
      if (ab) {
        parts.push(
          <button
            key={`${m.index}-${matched}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setInspectingAbility(ab);
            }}
            title={`Click to read ${ab.name} (Level ${ab.level ?? 1})`}
            className="inline-flex items-center gap-1 font-bold text-amber-300 underline decoration-amber-400/70 decoration-dotted underline-offset-2 transition hover:text-amber-200"
          >
            <span>{matched}</span>
            {ab.actionCost && ab.actionCost !== "passive" && (
              <ActionGlyph cost={ab.actionCost} />
            )}
          </button>
        );
      } else {
        parts.push(matched);
      }
      lastIdx = m.index + matched.length;
    }
    if (lastIdx < line.length) {
      parts.push(
        <React.Fragment key={`seg-end-${lastIdx}`}>
          {renderTextWithClickableTerms(
            line.slice(lastIdx),
            openTrait,
            openCondition,
            null,
            openFeat
          )}
        </React.Fragment>
      );
    }
    return parts;
  };

  const summaryParas = useMemo(
    () =>
      String(summaryText || "")
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean),
    [summaryText]
  );

  const META_LABEL_RE =
    /^(Gunner['’]s Reload|Deeds|Style Skill|Formulas|Paradigm Weapons|Darkness spell|Order Spell|Domain Spell|Granted Spell|Level 1 Feat|Skills?|Damage|Tradition|Anathema|Instinct Ability|Acts of Leadership|Knight['’]s Prowess)\s*:?\s+(.+)$/i;

  return (
    <div className="space-y-4">
      {Array.isArray(subclassObj?.traits) && subclassObj.traits.length > 0 && (
        <TraitList traits={subclassObj.traits} />
      )}

      {/* Clean Pathbuilder-Style Subclass Overview (with clickable Abilities, Feats, Conditions & Traits) */}
      {abilities.length > 0 ? (
        <div className="space-y-2.5 text-sm leading-relaxed text-slate-200">
          {summaryParas.map((para, idx) => {
            const meta = para.match(META_LABEL_RE);
            if (meta) {
              return (
                <p key={idx} className="leading-relaxed">
                  <strong className="font-extrabold text-white">
                    {meta[1]}:
                  </strong>{" "}
                  {renderSummaryLineWithAbilityLinks(meta[2])}
                </p>
              );
            }
            if (summaryAbilityRegex && summaryAbilityRegex.test(para)) {
              summaryAbilityRegex.lastIndex = 0;
              return (
                <p key={idx} className="whitespace-pre-line leading-relaxed">
                  {renderSummaryLineWithAbilityLinks(para)}
                </p>
              );
            }
            return <FormattedRulesText key={idx} text={para} />;
          })}
        </div>
      ) : (
        <FormattedRulesText text={summaryText} />
      )}

      {/* Unified Granted Abilities (Skills, Feats, Actions, Abilities & Thaumaturge Spells) */}
      <UnifiedGrantedAbilitiesSection
        item={subclassObj}
        activeClass={activeClass}
        onInspectAbility={setInspectingAbility}
        onInspectFeat={setInspectingFeat}
        onInspectSpell={setInspectingSpell}
      />

      {/* Popup Modal for Inspecting a Clicked Subclass Ability */}
      {inspectingAbility && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setInspectingAbility(null)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-amber-500/40 bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-800 bg-slate-950 px-5 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-base font-extrabold text-white">
                    {inspectingAbility.name}
                  </h4>
                  {inspectingAbility.actionCost &&
                    inspectingAbility.actionCost !== "passive" && (
                      <ActionGlyph cost={inspectingAbility.actionCost} />
                    )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono font-bold text-amber-300">
                    Level {inspectingAbility.level ?? 1}
                  </span>
                  {inspectingAbility.slotLabel && (
                    <span>{inspectingAbility.slotLabel}</span>
                  )}
                  <span>•</span>
                  <span className="font-semibold text-emerald-300">
                    {inspectingAbility.actionCost &&
                    inspectingAbility.actionCost !== "passive"
                      ? "Added to Build & Actions"
                      : "Added to Build & Notes"}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectingAbility(null)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-bold text-slate-200 hover:border-amber-400"
              >
                Close
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {Array.isArray(inspectingAbility.traits) &&
                inspectingAbility.traits.length > 0 && (
                  <TraitList traits={inspectingAbility.traits} size="xs" />
                )}
              <FormattedRulesText
                text={
                  inspectingAbility.description ||
                  "No additional description available."
                }
              />
            </div>
          </div>
        </div>
      )}

      {/* Popup Modal for Inspecting a Clicked Granted / Inline Feat */}
      {inspectingFeat && (
        <FeatDefinitionModal
          featInfo={inspectingFeat}
          onClose={() => setInspectingFeat(null)}
          onSelectTrait={openTrait}
          onSelectCondition={openCondition}
          onSelectFeat={openFeat}
        />
      )}

      {inspectingTrait && (
        <TraitDefinitionModal
          traitLabel={inspectingTrait.label}
          traitInfo={inspectingTrait.info}
          onClose={() => setInspectingTrait(null)}
        />
      )}

      {inspectingCondition && (
        <ConditionDefinitionModal
          matchedLabel={inspectingCondition.label}
          conditionInfo={inspectingCondition.info}
          onClose={() => setInspectingCondition(null)}
          onSelectTrait={openTrait}
          onSelectCondition={openCondition}
          onSelectFeat={openFeat}
        />
      )}

      {/* Popup Modal for Inspecting a Clicked Granted Spell / Cantrip */}
      {inspectingSpell && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setInspectingSpell(null)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-indigo-500/45 bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-800 bg-slate-950 px-5 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-base font-extrabold text-white">
                    {inspectingSpell.name}
                  </h4>
                  {inspectingSpell.actionCost &&
                    inspectingSpell.actionCost !== "passive" && (
                      <ActionGlyph cost={inspectingSpell.actionCost} />
                    )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                  <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 font-mono font-bold text-indigo-200">
                    {inspectingSpell.rank === 0
                      ? "Cantrip"
                      : `Rank ${inspectingSpell.rank ?? 1}`}
                  </span>
                  {Array.isArray(inspectingSpell.traditions) &&
                    inspectingSpell.traditions.length > 0 && (
                      <span>{inspectingSpell.traditions.join(", ")}</span>
                    )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectingSpell(null)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-bold text-slate-200 hover:border-indigo-400"
              >
                Close
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {Array.isArray(inspectingSpell.traits) &&
                inspectingSpell.traits.length > 0 && (
                  <TraitList traits={inspectingSpell.traits} size="xs" />
                )}
              <FormattedRulesText
                text={
                  inspectingSpell.description ||
                  "No detailed spell rules available."
                }
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PreviewAcceptModal({
  isOpen,
  title,
  mode = "feat",
  options = [],
  currentSelectionId = null,
  currentSlotKey = null,
  character = {},
  activeClass = null,
  activeHeritage = null,
  allHeritages = [],
  subclass = null,
  availableSubclasses = [],
  mods = {},
  skillRanks = {},
  perceptionRank = 1,
  slotLevel = null,
  onAccept,
  onClose
}) {
  const [activeTab, setActiveTab] = useState("class");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [inspectingGrantedFeat, setInspectingGrantedFeat] = useState(null);
  const [inspectingGrantedAbility, setInspectingGrantedAbility] = useState(null);
  const [inspectingGrantedTrait, setInspectingGrantedTrait] = useState(null);
  const [inspectingGrantedCondition, setInspectingGrantedCondition] = useState(null);

  const showClassTabs = mode === "class-feat";
  const showGeneralTabs = mode === "general-feat";
  const showAncestryTabs = mode === "ancestry";

  const enrichedOptions = useMemo(() => {
    const allOptionNames = new Set();
    for (const o of options || []) {
      const norm = normalizeFeatText(o?.name);
      if (norm) {
        allOptionNames.add(norm);
        const noParen = norm.replace(/\s*\([^)]*\)/g, "").trim();
        if (noParen) allOptionNames.add(noParen);
      }
    }

    return (options || []).map((opt) => {
      const check = checkFeatPrerequisites(
        opt,
        character,
        mods,
        subclass,
        availableSubclasses,
        skillRanks,
        perceptionRank,
        slotLevel,
        allOptionNames,
        activeClass,
        activeHeritage,
        allHeritages,
        currentSlotKey,
        mode
      );
      return {
        ...opt,
        _tab: classifyFeatTab(opt, mode),
        _qualified: check.met,
        _alreadySelected: Boolean(check.alreadySelected),
        _unmetReasons: check.reasons
      };
    });
  }, [
    options,
    character,
    activeClass,
    activeHeritage,
    allHeritages,
    currentSlotKey,
    mods,
    subclass,
    availableSubclasses,
    skillRanks,
    perceptionRank,
    slotLevel,
    mode
  ]);

  const generalCounts = useMemo(() => {
    if (!showGeneralTabs) return { general: 0, skill: 0, all: 0 };
    let general = 0;
    let skill = 0;
    for (const opt of enrichedOptions) {
      if (opt._tab === "skill") skill += 1;
      else general += 1;
    }
    return { general, skill, all: enrichedOptions.length };
  }, [enrichedOptions, showGeneralTabs]);

  const ancestryCounts = useMemo(() => {
    if (!showAncestryTabs) return { core: 0, additional: 0, all: 0 };
    let core = 0;
    let additional = 0;
    for (const opt of enrichedOptions) {
      if (opt._tab === "additional") additional += 1;
      else core += 1;
    }
    return { core, additional, all: enrichedOptions.length };
  }, [enrichedOptions, showAncestryTabs]);

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim();

    const tabMatches = enrichedOptions.filter((opt) => {
      if (showClassTabs && opt._tab !== activeTab) {
        return false;
      }
      if (showGeneralTabs && activeTab !== "all" && opt._tab !== activeTab) {
        return false;
      }
      if (showAncestryTabs && activeTab !== "all" && opt._tab !== activeTab) {
        return false;
      }
      return true;
    });

    if (!q) {
      return [...tabMatches].sort((a, b) => {
        if (a._qualified !== b._qualified) {
          return a._qualified ? -1 : 1;
        }
        const lvlA = Number(a.level) || 1;
        const lvlB = Number(b.level) || 1;
        if (lvlA !== lvlB) {
          return lvlA - lvlB;
        }
        return String(a.name || "").localeCompare(String(b.name || ""));
      });
    }

    const scored = [];
    for (let i = 0; i < tabMatches.length; i += 1) {
      const opt = tabMatches[i];
      const secondary = [
        opt.prerequisites,
        opt.source,
        opt.subclass,
        ...(opt.subclasses || []),
        ...(opt.traits || []),
        ...(opt.rawAncestry?.heritages || []).map((h) => h.name),
        opt.description
      ]
        .filter(Boolean)
        .join(" ");
      const score = fuzzyScoreText(q, opt.name, secondary);
      if (score > 0) {
        scored.push({ opt, score });
      }
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.opt._qualified !== b.opt._qualified) {
        return a.opt._qualified ? -1 : 1;
      }
      const lvlA = Number(a.opt.level) || 1;
      const lvlB = Number(b.opt.level) || 1;
      if (lvlA !== lvlB) return lvlA - lvlB;
      return String(a.opt.name || "").localeCompare(String(b.opt.name || ""));
    });

    return scored.map((entry) => entry.opt);
  }, [
    enrichedOptions,
    showClassTabs,
    showGeneralTabs,
    showAncestryTabs,
    activeTab,
    searchQuery
  ]);

  useEffect(() => {
    if (!isOpen) return;
    setSearchQuery("");

    const matchedCurrent = currentSelectionId
      ? enrichedOptions.find((item) => item.id === currentSelectionId)
      : null;

    if (showClassTabs) {
      setActiveTab(matchedCurrent?._tab || "class");
    } else if (showGeneralTabs) {
      setActiveTab(matchedCurrent?._tab || "general");
    } else if (showAncestryTabs) {
      setActiveTab(matchedCurrent?._tab || "core");
    } else {
      setActiveTab("class");
    }

    if (matchedCurrent) {
      setSelectedId(matchedCurrent.id);
    } else {
      setSelectedId(filteredAndSorted[0]?.id ?? null);
    }
  }, [isOpen, title, mode]);

  useEffect(() => {
    if (
      filteredAndSorted.length > 0 &&
      !filteredAndSorted.some((item) => item.id === selectedId)
    ) {
      setSelectedId(filteredAndSorted[0].id);
    }
  }, [filteredAndSorted, selectedId]);

  if (!isOpen) return null;

  const activeFeat =
    filteredAndSorted.find((item) => item.id === selectedId) ||
    filteredAndSorted[0] ||
    null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="flex h-[85vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950 px-5 py-3.5">
          <h2 className="text-base font-extrabold tracking-wide text-white">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-amber-400"
          >
            Close
          </button>
        </div>

        {/* Category Tabs for Class Feats */}
        {showClassTabs && (
          <div className="flex items-center gap-2 border-b border-slate-800 bg-slate-950/70 px-5 py-2.5">
            {[
              { id: "class", label: "Class" },
              { id: "dedication", label: "Dedication" },
              { id: "archetype", label: "Archetype" }
            ].map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                    active
                      ? "bg-amber-500 text-slate-950"
                      : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Category Tabs for General Feats (General Only | Skill Feats | All) */}
        {showGeneralTabs && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/70 px-5 py-2.5">
            <div className="flex items-center gap-2">
              {[
                { id: "general", label: `General (${generalCounts.general})` },
                { id: "skill", label: `Skill Feats (${generalCounts.skill})` },
                { id: "all", label: `All (${generalCounts.all})` }
              ].map((t) => {
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                      active
                        ? "bg-amber-500 text-slate-950"
                        : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
            <span className="text-[11px] text-slate-400">
              PF2e Rule: General Feat slots can take either General or Skill feats.
            </span>
          </div>
        )}

        {/* Sub-Menu Tabs for Ancestries (Core Ancestries | Additional Content | All) */}
        {showAncestryTabs && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/70 px-5 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: "core", label: `Core Ancestries (${ancestryCounts.core})` },
                {
                  id: "additional",
                  label: `Additional Content (${ancestryCounts.additional})`
                },
                { id: "all", label: `All (${ancestryCounts.all})` }
              ].map((t) => {
                const active = activeTab === t.id;
                const isAdd = t.id === "additional";
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                      active
                        ? isAdd
                          ? "bg-purple-500 text-white"
                          : "bg-amber-500 text-slate-950"
                        : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
            <span className="text-[11px] text-slate-400">
              {activeTab === "additional"
                ? "Non-Core FF2E ancestries — check with your GM before selecting."
                : "8 Core Eorzean Ancestries + 22 Additional Content Ancestries."}
            </span>
          </div>
        )}

        {/* Two-Column Body: Left List + Right Detail Preview */}
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-12">
          {/* Left Column */}
          <div className="flex min-h-0 flex-col border-b border-slate-800 md:col-span-5 md:border-b-0 md:border-r">
            <div className="border-b border-slate-800 p-3">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  showAncestryTabs
                    ? "Search by ancestry, heritage, or trait..."
                    : "Search by name, trait, prerequisite, or text..."
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
              {filteredAndSorted.map((item) => {
                const isSelected = activeFeat?.id === item.id;
                const isFaded = !item._qualified;
                const isAdditionalAnc =
                  showAncestryTabs && item.contentTier === "additional";
                const isArchetypeOrDed =
                  showClassTabs &&
                  (activeTab === "archetype" || activeTab === "dedication");
                const isFF2ESkillFeat =
                  !showAncestryTabs &&
                  (String(item.system || "").toUpperCase() === "FF2E" ||
                    String(item.source || "").toUpperCase() === "FF2E") &&
                  (mode === "general-feat" ||
                    item.category === "skill" ||
                    (item.traits || []).some(
                      (t) => String(t).toLowerCase() === "skill"
                    ));

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`flex w-full items-center justify-between gap-2.5 rounded-lg border px-3 py-2 text-left transition ${
                      isSelected
                        ? "border-amber-500/80 bg-amber-500/15"
                        : isFaded
                        ? "border-slate-800/60 bg-slate-950/30 opacity-45 hover:opacity-75"
                        : isArchetypeOrDed
                        ? "border-emerald-500/45 bg-emerald-500/10 hover:border-emerald-400"
                        : "border-slate-800 bg-slate-950/85 hover:border-slate-600"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {showAncestryTabs ? (
                        <span className="flex h-6 min-w-[2.5rem] shrink-0 items-center justify-center rounded bg-slate-800 px-1.5 font-mono text-[11px] font-extrabold text-emerald-300">
                          {item.rawAncestry?.hp ?? 8} HP
                        </span>
                      ) : (
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded font-mono text-xs font-extrabold ${
                            isFaded
                              ? "bg-slate-900 text-slate-600"
                              : isArchetypeOrDed
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-slate-800 text-amber-300"
                          }`}
                        >
                          {item.level ?? 1}
                        </span>
                      )}
                      <span
                        className={`truncate text-sm font-bold ${
                          isFaded ? "text-slate-500" : "text-slate-100"
                        }`}
                      >
                        {item.name}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {isFF2ESkillFeat && (
                        <span className="rounded border border-fuchsia-500/50 bg-fuchsia-500/20 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-fuchsia-200">
                          FF2E
                        </span>
                      )}
                      {isAdditionalAnc && (
                        <span className="rounded border border-purple-500/40 bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-bold text-purple-200">
                          Additional
                        </span>
                      )}
                      {showAncestryTabs && item.rawAncestry && (
                        <span className="font-mono text-[10px] text-slate-400">
                          {item.rawAncestry.speed ?? 25}ft
                        </span>
                      )}
                      {!showAncestryTabs &&
                        item.actionCost &&
                        item.actionCost !== "passive" && (
                          <ActionGlyph cost={item.actionCost} />
                        )}
                      {isArchetypeOrDed && !isFaded && (
                        <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                          Eligible
                        </span>
                      )}
                      {item._alreadySelected ? (
                        <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
                          Already Selected
                        </span>
                      ) : (
                        isFaded && (
                          <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                            Prereqs
                          </span>
                        )
                      )}
                    </div>
                  </button>
                );
              })}

              {filteredAndSorted.length === 0 && (
                <div className="py-8 text-center text-xs text-slate-500">
                  {showAncestryTabs
                    ? "No matching ancestries found."
                    : showClassTabs && activeTab === "archetype"
                    ? "No Archetype feats unlocked yet. Take a Dedication feat first to unlock its Archetype feats."
                    : "No matching feats found."}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Feat/Class/Ancestry Detail & Accept */}
          <div className="flex min-h-0 flex-col justify-between overflow-y-auto p-5 md:col-span-7">
            {activeFeat ? (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    {mode !== "class" && mode !== "ancestry" && (
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-amber-500 font-mono text-xs font-extrabold text-slate-950">
                        {activeFeat.level ?? 1}
                      </span>
                    )}
                    <h3
                      className={`text-xl font-extrabold ${
                        activeFeat._qualified ? "text-white" : "text-slate-400"
                      }`}
                    >
                      {mode === "class"
                        ? activeFeat.className || activeFeat.name
                        : activeFeat.name}
                    </h3>
                    {activeFeat.system === "FF2E" && mode !== "class" && mode !== "ancestry" && (
                      <span className="rounded border border-fuchsia-500/50 bg-fuchsia-500/20 px-2 py-0.5 text-[10px] font-extrabold uppercase text-fuchsia-200">
                        FF2E
                      </span>
                    )}
                    {mode !== "class" &&
                      mode !== "ancestry" &&
                      activeFeat.actionCost &&
                      activeFeat.actionCost !== "passive" && (
                        <ActionGlyph cost={activeFeat.actionCost} />
                      )}
                  </div>

                  <button
                    type="button"
                    disabled={activeFeat._alreadySelected}
                    onClick={() => onAccept?.(activeFeat)}
                    className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-extrabold transition ${
                      activeFeat._alreadySelected
                        ? "cursor-not-allowed border-slate-700 bg-slate-800 text-slate-500"
                        : "border-amber-400/60 bg-amber-500/20 text-amber-200 hover:bg-amber-500 hover:text-slate-950"
                    }`}
                  >
                    {activeFeat._alreadySelected ? "Already Selected" : "Select"}
                  </button>
                </div>

                {mode === "class" ? (
                  <ClassDetailsSheet classObj={activeFeat} />
                ) : mode === "ancestry" ? (
                  <AncestryDetailsSheet ancestryObj={activeFeat} />
                ) : mode === "subclass" ||
                  (Array.isArray(activeFeat.abilities) &&
                    activeFeat.abilities.length > 0) ? (
                  <SubclassDetailsSheet
                    subclassObj={activeFeat}
                    activeClass={activeClass}
                  />
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {Array.isArray(activeFeat.traits) &&
                        activeFeat.traits.length > 0 && (
                          <TraitList traits={activeFeat.traits} />
                        )}
                      {activeFeat.source && (
                        <span className="text-[11px] text-slate-400">
                          Source: {activeFeat.source}
                        </span>
                      )}
                    </div>

                    {(activeFeat.prerequisites || !activeFeat._qualified) && (
                      <div
                        className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                          activeFeat._alreadySelected
                            ? "border-slate-700 bg-slate-950/90 text-slate-300"
                            : activeFeat._qualified
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-100"
                            : "border-slate-800 bg-slate-950/80 text-slate-300"
                        }`}
                      >
                        {activeFeat.prerequisites && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold">
                              Prerequisites: {activeFeat.prerequisites}
                            </span>
                            {activeFeat._qualified && (
                              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                Met ✓
                              </span>
                            )}
                          </div>
                        )}
                        {activeFeat._alreadySelected ? (
                          <p className="mt-1 text-[11px] text-slate-400">
                            This feat has already been selected at another level and cannot be taken multiple times.
                          </p>
                        ) : (
                          !activeFeat._qualified && (
                            <p className="mt-1 text-[11px] text-amber-300/90">
                              Unmet:{" "}
                              {(activeFeat._unmetReasons || []).join(" • ") ||
                                "Prerequisites not currently met"}{" "}
                              (you can still select it for a planned build).
                            </p>
                          )
                        )}
                      </div>
                    )}

                    <FormattedRulesText
                      text={activeFeat.description}
                      ignoreConditions={activeFeat.ignoreConditions}
                    />

                    {/* Background Attribute Boosts at a Glance */}
                    <BackgroundBoostsCard item={activeFeat} />

                    {/* Unified Granted Abilities (Skills, Clickable Feats, Actions & Abilities) */}
                    <UnifiedGrantedAbilitiesSection
                      item={activeFeat}
                      activeClass={activeClass}
                      onInspectAbility={setInspectingGrantedAbility}
                      onInspectFeat={setInspectingGrantedFeat}
                    />
                  </>
                )}
              </div>
            ) : (
              <div className="my-auto text-center text-sm text-slate-500">
                Select an option on the left to inspect its details.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Popup Modal for Inspecting a Clicked Granted Feat (Backgrounds, Heritages, Dedications, etc.) */}
      {inspectingGrantedFeat && (
        <FeatDefinitionModal
          featInfo={inspectingGrantedFeat}
          onClose={() => setInspectingGrantedFeat(null)}
          onSelectTrait={(lbl, info) => {
            setInspectingGrantedCondition(null);
            setInspectingGrantedTrait({ label: lbl, info });
          }}
          onSelectCondition={(lbl, info) => {
            setInspectingGrantedTrait(null);
            setInspectingGrantedCondition({ label: lbl, info });
          }}
          onSelectFeat={(_lbl, info) => setInspectingGrantedFeat(info)}
        />
      )}

      {/* Popup Modal for Inspecting a Clicked Granted Action / Ability (e.g. Berserker Dedication -> Rage) */}
      {inspectingGrantedAbility && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setInspectingGrantedAbility(null)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-amber-500/40 bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-800 bg-slate-950 px-5 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-base font-extrabold text-white">
                    {inspectingGrantedAbility.name}
                  </h4>
                  {inspectingGrantedAbility.actionCost &&
                    inspectingGrantedAbility.actionCost !== "passive" && (
                      <ActionGlyph cost={inspectingGrantedAbility.actionCost} />
                    )}
                </div>
                {inspectingGrantedAbility.slotLabel && (
                  <div className="mt-1 text-[11px] text-slate-400">
                    {inspectingGrantedAbility.slotLabel}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setInspectingGrantedAbility(null)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-bold text-slate-200 hover:border-amber-400"
              >
                Close
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {Array.isArray(inspectingGrantedAbility.traits) &&
                inspectingGrantedAbility.traits.length > 0 && (
                  <TraitList traits={inspectingGrantedAbility.traits} size="xs" />
                )}
              <FormattedRulesText
                text={
                  inspectingGrantedAbility.description ||
                  "No detailed description available."
                }
              />
            </div>
          </div>
        </div>
      )}

      {inspectingGrantedTrait && (
        <TraitDefinitionModal
          traitLabel={inspectingGrantedTrait.label}
          traitInfo={inspectingGrantedTrait.info}
          onClose={() => setInspectingGrantedTrait(null)}
        />
      )}

      {inspectingGrantedCondition && (
        <ConditionDefinitionModal
          matchedLabel={inspectingGrantedCondition.label}
          conditionInfo={inspectingGrantedCondition.info}
          onClose={() => setInspectingGrantedCondition(null)}
          onSelectTrait={(lbl, info) => {
            setInspectingGrantedCondition(null);
            setInspectingGrantedTrait({ label: lbl, info });
          }}
          onSelectCondition={(lbl, info) =>
            setInspectingGrantedCondition({ label: lbl, info })
          }
          onSelectFeat={(_lbl, info) => {
            setInspectingGrantedCondition(null);
            setInspectingGrantedFeat(info);
          }}
        />
      )}
    </div>
  );
}