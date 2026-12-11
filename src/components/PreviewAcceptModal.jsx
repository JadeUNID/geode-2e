import React, { useEffect, useMemo, useState } from "react";
import ActionGlyph from "./ActionGlyph";
import TraitList from "./TraitBadge";
import FormattedRulesText from "./FormattedRulesText";
import { fuzzyScoreText } from "../utils/fuzzySearch";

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
  return /select this feat (?:more than once|multiple times)/i.test(desc);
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

  // 0. Check if feat was already selected in ANOTHER slot (unless it can be taken multiple times)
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
  }

  const activeSubId = String(subclass?.id || "").trim().toLowerCase();
  const activeSubName = String(subclass?.name || "").trim().toLowerCase();

  const explicitSubclassList = [
    ...(Array.isArray(feat?.subclasses) ? feat.subclasses : []),
    ...(Array.isArray(feat?.allowedSubclasses) ? feat.allowedSubclasses : []),
    ...(feat?.subclass ? [feat.subclass] : []),
    ...(feat?.requiredSubclass ? [feat.requiredSubclass] : [])
  ]
    .map((s) => String(s || "").trim().toLowerCase())
    .filter(Boolean);

  if (explicitSubclassList.length > 0) {
    const matchesExplicitSub = explicitSubclassList.some(
      (reqSub) =>
        (activeSubId && reqSub === activeSubId) ||
        (activeSubName && reqSub === activeSubName) ||
        (activeSubName && activeSubName.includes(reqSub))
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
      return (
        (activeSubName && scName === normalizeFeatText(activeSubName)) ||
        (activeSubId && scId === normalizeFeatText(activeSubId))
      );
    });
    if (!matchesMentionedSub) {
      reasons.push("Requires matching subclass");
    }
  }

  // 1. Check Attribute prerequisites (supports both Remaster "+2" and Legacy "14")
  const statMatches = [
    ...prereqText.matchAll(
      /\b(strength|dexterity|constitution|intelligence|wisdom|charisma|str|dex|con|int|wis|cha)\s*(\+)?(-?\d+)\b/gi
    )
  ];

  for (const match of statMatches) {
    const attrKey = STAT_NAME_TO_KEY[String(match[1]).toLowerCase()];
    const hasPlus = Boolean(match[2]);
    let rawNum = Number(match[3]);
    if (!attrKey || Number.isNaN(rawNum)) continue;
    const requiredMod =
      !hasPlus && rawNum >= 10 ? Math.floor((rawNum - 10) / 2) : rawNum;
    const currentMod = Number(mods?.[attrKey]) ?? 0;
    if (currentMod < requiredMod) {
      reasons.push(
        `Needs ${attrKey} +${requiredMod} (currently ${currentMod >= 0 ? `+${currentMod}` : currentMod})`
      );
    }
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

  // Determine whether the character has a Spellcasting class feature
  const resolvedClass = activeClass || character?.activeClass || null;
  const hasSpellcastingClassFeature = Boolean(
    resolvedClass?.spellcasting &&
      ((Array.isArray(resolvedClass.spellcasting.traditions) &&
        resolvedClass.spellcasting.traditions.length > 0) ||
        Boolean(resolvedClass.spellcasting.slotsByLevel) ||
        resolvedClass.spellcasting.enabled === true)
  );

  // 2. Check Skill, Perception, Spellcasting, Dedication, Archetype, and Feat prerequisites
  const clauses = combinedPrereqAndAccess
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter(Boolean);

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

  for (const clause of clauses) {
    const clauseLower = normalizeFeatText(clause);

    // 0. Spellcasting class feature / ability to cast spells checks (e.g. Adapted Cantrip, Adaptive Adept)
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

    // A. Skill & Perception proficiency checks ("trained/expert/master/legendary in <target>")
    const rankRegex = /\b(trained|expert|master|legendary)\s+in\s+([a-z\s'-]+)/gi;
    const rankMatches = [...clauseLower.matchAll(rankRegex)];

    if (rankMatches.length > 0) {
      const hasOr = /\bor\b/i.test(clauseLower);
      const subChecks = [];

      for (const rm of rankMatches) {
        const reqRank = PROF_WORD_TO_RANK[rm[1].toLowerCase()] || 1;
        const targetPhrase = rm[2].trim();

        if (targetPhrase.startsWith("perception")) {
          subChecks.push({
            ok: (Number(perceptionRank) || 0) >= reqRank,
            label: `${rm[1]} in Perception`
          });
        } else if (
          targetPhrase.includes("at least one skill") ||
          targetPhrase.includes("a skill")
        ) {
          const bestSkill = Math.max(0, ...Object.values(skillRanks || {}));
          subChecks.push({
            ok: bestSkill >= reqRank,
            label: `${rm[1]} in at least one skill`
          });
        } else {
          const matchedSkills = [];
          for (const sk of SKILL_NAME_SET) {
            if (new RegExp(`\\b${sk}\\b`, "i").test(targetPhrase)) {
              matchedSkills.push(sk);
            }
          }
          if (matchedSkills.length > 0) {
            for (const sk of matchedSkills) {
              const cur = Number(skillRanks?.[sk]) || 0;
              subChecks.push({
                ok: cur >= reqRank,
                label: `${rm[1]} in ${sk.charAt(0).toUpperCase() + sk.slice(1)}`
              });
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

    // B. Dedication / Esper Bond / Archetype / Known Feat prerequisite check
    const cleanClause = clauseLower.replace(/\s*\([^)]*\)/g, "").trim();
    const isDedicationOrBond =
      clauseLower.includes("dedication") ||
      /\b[a-z]+'s\s+bond\b/.test(clauseLower);
    const isKnownFeat =
      knownFeatPrereqs.has(cleanClause) ||
      knownFeatPrereqs.has(clauseLower) ||
      (allOptionNames &&
        (allOptionNames.has(clauseLower) || allOptionNames.has(cleanClause)));

    if (isDedicationOrBond || isKnownFeat) {
      const orParts = clauseLower
        .split(/\s+or\s+/i)
        .map((p) => p.trim())
        .filter(Boolean);
      const anyOwned = orParts.some((part) => hasOwnedFeat(part));
      if (!anyOwned) {
        reasons.push(`Requires ${clause}`);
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
              <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-300">
                {feat.description}
              </p>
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

  const attackLines = Object.entries(initProf.attacks || {}).map(
    ([k, v]) => `${formatProfLabel(v)} in ${k} attacks/weapons`
  );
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

function SubclassDetailsSheet({ subclassObj }) {
  const [inspectingAbility, setInspectingAbility] = useState(null);
  const abilities = Array.isArray(subclassObj?.abilities)
    ? subclassObj.abilities
    : [];
  const summaryText =
    abilities.length > 0
      ? subclassObj?.summary || subclassObj?.description || ""
      : subclassObj?.description || "";

  // Build lookup regex for clicking ability names directly inside the summary lines
  // (e.g., "Solid Barrel", "Rough Divide", "Danger Zone", "Lion Heart")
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
    if (!summaryAbilityRegex) return line;
    const parts = [];
    let lastIdx = 0;
    let m;
    summaryAbilityRegex.lastIndex = 0;
    while ((m = summaryAbilityRegex.exec(line)) !== null) {
      if (m.index > lastIdx) parts.push(line.slice(lastIdx, m.index));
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
    if (lastIdx < line.length) parts.push(line.slice(lastIdx));
    return parts;
  };

  // Format summary paragraphs cleanly (bolding metadata labels like Gunner's Reload, Deeds, Style Skill, Formulas)
  const summaryParas = useMemo(
    () =>
      String(summaryText || "")
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean),
    [summaryText]
  );

  const META_LABEL_RE =
    /^(Gunner['’]s Reload|Deeds|Style Skill|Formulas|Paradigm Weapons|Darkness spell|Order Spell|Domain Spell|Granted Spell|Level 1 Feat|Skills?|Damage|Tradition|Anathema|Instinct Ability|Acts of Leadership)\s*:?\s+(.+)$/i;

  return (
    <div className="space-y-4">
      {Array.isArray(subclassObj?.traits) && subclassObj.traits.length > 0 && (
        <TraitList traits={subclassObj.traits} />
      )}

      {/* Clean Pathbuilder-Style Subclass Overview */}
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
            // If this paragraph contains an inline ability name, render clickable links; else full FormattedRulesText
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

      {/* Clickable Granted Abilities by Level */}
      {abilities.length > 0 && (
        <div className="space-y-2 border-t border-slate-800 pt-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              Granted Abilities ({abilities.length})
            </span>
            <span className="text-[10px] text-slate-400">
              Click any ability to read its full rules • Added automatically at each level
            </span>
          </div>

          <div className="space-y-1.5">
            {abilities.map((ab) => {
              const lvl = Number(ab.level) || 1;
              const hasAct = ab.actionCost && ab.actionCost !== "passive";
              const ord =
                lvl === 1 ? "1st" : lvl === 2 ? "2nd" : lvl === 3 ? "3rd" : `${lvl}th`;
              return (
                <button
                  key={ab.id || `${ab.name}-${lvl}`}
                  type="button"
                  onClick={() => setInspectingAbility(ab)}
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

      {/* Popup Modal for Inspecting a Clicked Subclass Ability */}
      {inspectingAbility && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/80 p-4"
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
                  <SubclassDetailsSheet subclassObj={activeFeat} />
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
    </div>
  );
}