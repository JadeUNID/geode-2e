/**
 * featEffectsEngine.js
 * ---------------------------------------------------------------------------
 * Central calculator for how General Feats (and later Skill Feats) modify
 * character numbers (Speed, Max HP, Perception, Initiative, Saving Throws,
 * and Skill Proficiencies).
 *
 * Why keep this in its own file?
 * Instead of repeating math inside 5 different UI tabs, every tab asks this
 * engine for both:
 *   1. The final number (e.g., Initiative +9)
 *   2. Visible "buff badges" (e.g., "+2 Circumstance • Incredible Initiative")
 *   3. A step-by-step `breakdown` array so clicking the stat opens a clear
 *      Math Breakdown modal showing exactly how the number was calculated.
 * ---------------------------------------------------------------------------
 */

import { getArmorMaterialAdjustments, getMaterialById } from "../data/materials";

export const RANK_NUM_TO_CODE = {
  0: "U",
  1: "T",
  2: "E",
  3: "M",
  4: "L"
};

export const RANK_NUM_TO_LABEL = {
  0: "Untrained",
  1: "Trained",
  2: "Expert",
  3: "Master",
  4: "Legendary"
};

export const RANK_TOKEN_TO_NUM = {
  U: 0,
  T: 1,
  E: 2,
  M: 3,
  L: 4,
  UNTRAINED: 0,
  TRAINED: 1,
  EXPERT: 2,
  MASTER: 3,
  LEGENDARY: 4
};

export const CORE_SKILL_NAMES = [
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

export function rankTokenToNum(raw) {
  if (raw === undefined || raw === null) return 0;
  if (typeof raw === "number") return Math.max(0, Math.min(4, raw));
  const code = String(raw).trim().toUpperCase();
  if (RANK_TOKEN_TO_NUM[code] !== undefined) return RANK_TOKEN_TO_NUM[code];
  if (code.includes("LEGENDARY")) return 4;
  if (code.includes("MASTER")) return 3;
  if (code.includes("EXPERT")) return 2;
  if (code.includes("TRAINED")) return 1;
  return 0;
}

export function formatSigned(num) {
  const n = Number(num) || 0;
  return n >= 0 ? `+${n}` : `${n}`;
}

/**
 * Returns the automatic trained core skills defined by a class's initialProficiencies
 * (falling back to legacy automaticTrainedSkills).
 */
export function getClassInitialTrainedSkills(activeClass = null) {
  const raw = Array.isArray(activeClass?.initialProficiencies?.trainedSkills)
    ? activeClass.initialProficiencies.trainedSkills
    : Array.isArray(activeClass?.automaticTrainedSkills)
    ? activeClass.automaticTrainedSkills
    : String(activeClass?.id || activeClass?.name || "")
        .toLowerCase()
        .includes("samurai")
    ? ["Society"]
    : [];
  return raw.filter((s) => typeof s === "string" && s.trim().length > 0);
}

/**
 * Parses a class's bonus trained skill count base (e.g. "4 + INT" -> 4) from
 * initialProficiencies.bonusTrainedSkillsFormula (falling back to legacy fields).
 */
export function getClassBonusTrainedSkillsBase(activeClass = null) {
  const formula = String(
    activeClass?.initialProficiencies?.bonusTrainedSkillsFormula || ""
  ).trim();
  const m = formula.match(/(\d+)/);
  if (m) return Number(m[1]);
  if (typeof activeClass?.skillTrainings === "number") return activeClass.skillTrainings;
  if (typeof activeClass?.skillCount === "number") return activeClass.skillCount;
  if (String(activeClass?.id || activeClass?.name || "").toLowerCase().includes("samurai")) {
    return 5;
  }
  return 3;
}

/**
 * Returns the active Reaper Avatar Type info (synced across Level 1 Build choice
 * `class-choice-reaper-avatar` and Pets tab `classCompanion.typeId`).
 */
export function getReaperAvatarInfo(character = {}) {
  const buildChoice = character?.selectedFeats?.["class-choice-reaper-avatar"];
  const rawId = String(
    buildChoice?.id ||
      character?.classCompanion?.typeId ||
      ""
  )
    .trim()
    .toLowerCase();
  const rawName = String(buildChoice?.name || "").trim().toLowerCase();

  let typeId = null;
  if (rawId === "voidsent" || rawName.includes("voidsent")) typeId = "voidsent";
  else if (rawId === "sin-eater" || rawName.includes("sin eater")) typeId = "sin-eater";
  else if (rawId === "wyvern" || rawName.includes("wyvern")) typeId = "wyvern";

  if (!typeId) {
    return { typeId: null, name: null, element: null, tradition: null };
  }
  if (typeId === "voidsent") {
    return {
      typeId: "voidsent",
      name: "Voidsent Avatar",
      element: "Shadow",
      tradition: "Thaumaturgy"
    };
  }
  if (typeId === "sin-eater") {
    return {
      typeId: "sin-eater",
      name: "Sin Eater Avatar",
      element: "Holy",
      tradition: "Conjury"
    };
  }
  return {
    typeId: "wyvern",
    name: "Wyvern Avatar",
    element: character?.classCompanion?.element || "Fire",
    tradition: "Blue"
  };
}

/**
 * Returns the active Reaper combat state: "shrouded" (default Hunter's Shroud),
 * "called" (Avatar Called), or "enshrouded" (unlocked at Lv 11 or Ideal Host).
 */
export function getEffectiveReaperState(character = {}) {
  const level = Number(character?.level) || 1;
  const raw = String(character?.reaperState || "").trim().toLowerCase();
  const hasIdealHost =
    level >= 20 && hasActiveFeat(character?.selectedFeats, "ideal host");
  if (raw === "enshrouded") {
    return level >= 11 ? "enshrouded" : "shrouded";
  }
  if (raw === "called") return "called";
  if (raw === "shrouded") return "shrouded";
  return hasIdealHost ? "enshrouded" : "shrouded";
}

/**
 * Identifies farming/botanist weapons affected by Reaper's Level 1 feat Tools of the Trade.
 */
export function isFarmerBotanistWeapon(weapon = {}) {
  const nm = String(weapon?.name || "").toLowerCase();
  return /\b(?:hatchet|scythe|switchscythe|sickle|kama|pitchfork|shears|hoe|pick|adze|machete|mattock|spade|shovel)\b/i.test(
    nm
  );
}

/**
 * Class feats that automatically grant a specific General, Skill, or Class feat
 * when selected (with optional equipment condition notes for live conflict alerts).
 */
export const CLASS_FEAT_AUTO_GRANTS = [
  { sourceFeat: "knight's refrain", grantsName: "Shield Block", grantsId: "shield-block", category: "General Feat" },
  { sourceFeat: "byregot's brow", grantsName: "Shield Block", grantsId: "shield-block", category: "General Feat" },
  { sourceFeat: "red shield", grantsName: "Shield Block", grantsId: "shield-block", category: "General Feat" },
  { sourceFeat: "dragon force", grantsName: "Shield Block", grantsId: "shield-block", category: "General Feat" },
  { sourceFeat: "ranger's preparedness", grantsName: "Incredible Investiture", grantsId: "incredible-investiture", category: "General Feat" },
  { sourceFeat: "magically stylish", grantsName: "Incredible Investiture", grantsId: "incredible-investiture", category: "General Feat" },
  { sourceFeat: "arcanum ace", grantsName: "Magical Shorthand", grantsId: "magical-shorthand", category: "Skill Feat" },
  { sourceFeat: "gifts unseen", grantsName: "Terrain Stalker", grantsId: "terrain-stalker", category: "Skill Feat" },
  { sourceFeat: "built to last", grantsName: "Improvised Repair", grantsId: "improvised-repair", category: "General Feat" },
  { sourceFeat: "mystical breadth", grantsName: "Assault Spellcasting", grantsId: "assault-spellcasting", category: "Class Feat" },
  {
    sourceFeat: "red sword",
    grantsName: "Cat Fall",
    grantsId: "cat-fall",
    category: "Skill Feat",
    conditionNote: "Only active while wearing light or no armor and not using a shield."
  },
  { sourceFeat: "treatment", grantsName: "Battle Medicine", grantsId: "battle-medicine", category: "Skill Feat" },
  { sourceFeat: "accessory-rf", grantsName: "Magical Crafting", grantsId: "magical-crafting", category: "Skill Feat" },
  { sourceFeat: "brooding", grantsName: "Intimidating Glare", grantsId: "intimidating-glare", category: "Skill Feat" },
  { sourceFeat: "dark stillness", grantsName: "Breath Control", grantsId: "breath-control", category: "General Feat" },
  { sourceFeat: "walking dead", grantsName: "Eyes of Darkness", grantsId: "eyes-of-darkness", category: "Class Feat" },
  { sourceFeat: "simple hunt", grantsName: "Experienced Tracker", grantsId: "experienced-tracker", category: "Skill Feat" },
  { sourceFeat: "simple hunt", grantsName: "Survey Wildlife", grantsId: "survey-wildlife", category: "Skill Feat" }
];

export function getAutoGrantedFeatsFromClassFeats(character = {}) {
  const charLevel = Number(character?.level) || 1;
  const results = [];
  const seen = new Set();

  for (const [slotKey, entry] of Object.entries(character?.selectedFeats || {})) {
    if (!entry || typeof entry !== "object") continue;
    const m = String(slotKey).match(/lvl-(\d+)/i) || String(slotKey).match(/(\d+)$/);
    const slotLvl = Number(entry.slotLevel ?? (m ? m[1] : entry.level)) || 1;
    if (slotLvl > charLevel) continue;
    const nm = String(entry.name || "").trim().toLowerCase();
    for (const rule of CLASS_FEAT_AUTO_GRANTS) {
      if (nm === rule.sourceFeat) {
        const key = `${rule.grantsId}-${slotKey}`;
        if (!seen.has(key)) {
          seen.add(key);
          results.push({
            id: rule.grantsId,
            name: rule.grantsName,
            category: rule.category,
            level: slotLvl,
            grantedBy: entry.name,
            conditionNote: rule.conditionNote || null
          });
        }
      }
    }
  }
  return results;
}

export function computeFeatEquipmentConflicts(
  character = {},
  equippedArmor = null,
  equippedShield = null
) {
  const conflicts = [];
  const charLevel = Number(character?.level) || 1;
  const armorCat = String(equippedArmor?.category || "unarmored").toLowerCase();
  const isUnarmored = !equippedArmor || equippedArmor.id === "unarmored" || armorCat === "unarmored";
  const isLightOrUnarmored = isUnarmored || armorCat === "light";
  const hasShield = Boolean(equippedShield && equippedShield.id && equippedShield.id !== "none");

  for (const [slotKey, entry] of Object.entries(character?.selectedFeats || {})) {
    if (!entry || typeof entry !== "object") continue;
    const m = String(slotKey).match(/lvl-(\d+)/i) || String(slotKey).match(/(\d+)$/);
    const slotLvl = Number(entry.slotLevel ?? (m ? m[1] : entry.level)) || 1;
    if (slotLvl > charLevel) continue;

    const nm = String(entry.name || "").trim();
    const nmLow = nm.toLowerCase();
    const desc = String(entry.description || "");

    if (nmLow === "red sword") {
      const issues = [];
      if (!isLightOrUnarmored) {
        issues.push(`wearing ${equippedArmor?.name || armorCat} (${armorCat} armor)`);
      }
      if (hasShield) {
        issues.push(`using a shield (${equippedShield?.name || "Shield"})`);
      }
      if (issues.length > 0) {
        conflicts.push({
          id: "conflict-red-sword",
          featName: "Red Sword",
          affectedBenefit: "Cat Fall & Red Sword Stance",
          area: "defense",
          message: `Red Sword (and its granted Cat Fall feat) requires wearing light or no armor and not using a shield — currently ${issues.join(" and ")}.`
        });
      }
    }

    if (nmLow === "red shield" && !hasShield) {
      conflicts.push({
        id: "conflict-red-shield",
        featName: "Red Shield",
        affectedBenefit: "Shield Block & Red Shield Stance",
        area: "defense",
        message: "Red Shield (and its granted Shield Block reaction) requires a shield equipped — no shield is currently equipped."
      });
    }

    if (nmLow === "red speed" && !isUnarmored) {
      conflicts.push({
        id: "conflict-red-speed",
        featName: "Red Speed",
        affectedBenefit: "+10 ft Unarmored Speed Bonus",
        area: "defense",
        severity: "info",
        message: `Red Speed grants +5 ft while wearing ${equippedArmor?.name || "armor"} instead of the full +10 ft unarmored bonus.`
      });
    }

    if (
      !isUnarmored &&
      (entry.traits || []).some((t) => String(t).toLowerCase() === "stance") &&
      /requirements[^.\n]*(?:you are unarmored|unarmored)/i.test(desc)
    ) {
      conflicts.push({
        id: `conflict-unarmored-${entry.id || nmLow}`,
        featName: nm,
        affectedBenefit: `${nm} Stance`,
        area: "defense",
        message: `${nm} requires being unarmored — currently wearing ${equippedArmor?.name || `${armorCat} armor`}.`
      });
    }

    if (
      !hasShield &&
      nmLow !== "red shield" &&
      /requirements[^.\n]*(?:wielding a shield|have a shield equipped)/i.test(desc) &&
      (entry.traits || []).some((t) => String(t).toLowerCase() === "stance")
    ) {
      conflicts.push({
        id: `conflict-shield-${entry.id || nmLow}`,
        featName: nm,
        affectedBenefit: `${nm} Stance`,
        area: "defense",
        message: `${nm} requires wielding a shield — no shield is currently equipped.`
      });
    }
  }

  return conflicts;
}

/**
 * Checks if the character currently has a given feat active (by id or name),
 * including feats auto-granted by selected class feats (e.g., Knight's Refrain -> Shield Block).
 */
export function hasActiveFeat(selectedFeats = {}, targetIdOrName = "") {
  const needle = String(targetIdOrName || "").trim().toLowerCase();
  if (!needle) return false;
  return Object.values(selectedFeats || {}).some((entry) => {
    if (!entry || typeof entry !== "object") return false;
    const idNorm = String(entry.id || "").trim().toLowerCase();
    const nameNorm = String(entry.name || "").trim().toLowerCase();
    if (idNorm === needle || nameNorm === needle) return true;
    for (const rule of CLASS_FEAT_AUTO_GRANTS) {
      if (
        nameNorm === rule.sourceFeat &&
        (rule.grantsId === needle || rule.grantsName.toLowerCase() === needle)
      ) {
        return true;
      }
    }
    return false;
  });
}

/**
 * Applies Pathfinder 2e / FF2E typed bonus stacking rules:
 * - Bonuses of the SAME type ("circumstance", "status", "item") do NOT stack:
 *   only the highest bonus of each type applies.
 * - "untyped" bonuses always stack.
 *
 * Each bonus object looks like:
 *   { source: "Incredible Initiative", type: "circumstance", value: 2, note: "..." }
 */
export function resolveTypedBonuses(bonuses = []) {
  const bestByType = {};
  const untyped = [];
  const suppressed = [];

  for (const b of bonuses) {
    if (!b || !b.value) continue;
    const type = String(b.type || "untyped").toLowerCase();
    if (type === "untyped") {
      untyped.push(b);
      continue;
    }
    const existing = bestByType[type];
    if (!existing || b.value > existing.value) {
      if (existing) suppressed.push(existing);
      bestByType[type] = b;
    } else {
      suppressed.push(b);
    }
  }

  const active = [...Object.values(bestByType), ...untyped];
  const total = active.reduce((sum, item) => sum + (Number(item.value) || 0), 0);

  return {
    total,
    active,
    suppressed
  };
}

/**
 * Finds whether Canny Acumen is selected for a given target
 * ("perception", "fortitude", "reflex", or "will").
 * Per PF2e rules: Expert at levels 1–16, upgrading to Master at level 17+.
 */
export function getCannyAcumenInfo(targetKey, character = {}) {
  const target = String(targetKey || "").trim().toLowerCase();
  const level = Number(character?.level) || 1;
  const selectedFeats = character?.selectedFeats || {};
  const featSubChoices = character?.featSubChoices || {};

  for (const [slotKey, featObj] of Object.entries(selectedFeats)) {
    if (!featObj || typeof featObj !== "object") continue;
    const isCanny =
      featObj.id === "canny-acumen" ||
      String(featObj.name || "").trim().toLowerCase() === "canny acumen";
    if (!isCanny) continue;

    const sub = featSubChoices?.[slotKey]?.acumen;
    const picked = String(
      (typeof sub === "object" ? sub?.id || sub?.name : sub) ||
        featObj.chosenOption ||
        ""
    )
      .trim()
      .toLowerCase();

    if (picked === target) {
      const rankNum = level >= 17 ? 3 : 2; // Expert, then Master at Level 17
      return {
        applied: true,
        rankNum,
        rankLabel: RANK_NUM_TO_LABEL[rankNum],
        source: "Canny Acumen",
        note:
          level >= 17
            ? "Canny Acumen upgrades this proficiency to Master at Level 17+"
            : "Canny Acumen grants Expert proficiency (upgrades to Master at Lv 17)"
      };
    }
  }

  return {
    applied: false,
    rankNum: 0,
    rankLabel: "Untrained",
    source: null,
    note: ""
  };
}

/**
 * Extracts explicit additional movement speeds (Swim, Fly, Climb, Burrow)
 * from a rules description string while ignoring conditional/temporary mentions.
 */
function extractAdditionalSpeedsFromText(text = "", sourceLabel = "", landSpeed = 25) {
  const results = [];
  const raw = String(text || "");
  if (!/(?:swim|fly|climb|burrow)\s+speed/i.test(raw)) return results;

  // Split into sentences so conditional mentions like "doesn't affect you if you're using a climb Speed" are skipped
  const sentences = raw.split(/(?<=[.!?\n])\s+/);
  for (const sent of sentences) {
    if (!/(?:swim|fly|climb|burrow)\s+speed/i.test(sent)) continue;
    // Skip negative/conditional or temporary-action-only speed text
    if (
      /doesn['’]t affect you|if you['’]?re using|if you (?:already )?have a|for this movement|for 1 round|until the end of your|when you (?:stride|leap|fly|swim|climb)/i.test(
        sent
      )
    ) {
      continue;
    }

    // 1. "you gain/have a swim/fly/climb/burrow Speed of 15 feet"
    const fixedRe =
      /(?:you\s+)?(?:gain|have)\s+(?:a\s+|your choice of a\s+)?(swim|fly|climb|burrow)\s+speed\s+of\s+(\d+)\s*feet/gi;
    let m;
    while ((m = fixedRe.exec(sent)) !== null) {
      const type = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase();
      results.push({
        type,
        speed: Number(m[2]),
        mode: "grant",
        source: sourceLabel
      });
    }

    // 2. "gain/have a fly/swim/climb/burrow Speed [and X Speed] equal to [half|double] your [land] Speed"
    const equalRe =
      /(?:gain|have)\s+a\s+(swim|fly|climb|burrow)\s+speed\s+(?:and\s+(swim|fly|climb|burrow)\s+speed\s+)?equal\s+to\s+(half\s+|double\s+)?your\s+(?:land\s+)?speed/gi;
    while ((m = equalRe.exec(sent)) !== null) {
      const types = [m[1], m[2]].filter(Boolean);
      const mult = m[3] ? (m[3].toLowerCase().startsWith("half") ? 0.5 : 2) : 1;
      const spd =
        mult === 0.5
          ? Math.max(5, Math.floor((landSpeed * 0.5) / 5) * 5)
          : Math.round(landSpeed * mult);
      for (const rawT of types) {
        const type = rawT.charAt(0).toUpperCase() + rawT.slice(1).toLowerCase();
        results.push({
          type,
          speed: spd,
          mode: "grant",
          source: sourceLabel
        });
      }
    }

    // 3. "increase your swim Speed to 25 feet" / "your swim Speed increases to 30 feet"
    const incRe =
      /(?:increase\s+your|your)\s+(swim|fly|climb|burrow)\s+speed\s+(?:increases\s+)?to\s+(\d+)\s*feet/gi;
    while ((m = incRe.exec(sent)) !== null) {
      const type = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase();
      results.push({
        type,
        speed: Number(m[2]),
        mode: "upgrade",
        source: sourceLabel
      });
    }
  }
  return results;
}

/**
 * Computes Land Speed + Additional Movement Speeds (Swim, Fly, Climb, Burrow)
 * plus active badges and a full math breakdown.
 */
export function computeSpeedStats(
  character = {},
  ancestry = null,
  gearEffects = null,
  heritage = null
) {
  let baseSpeed = Number(ancestry?.speed) || 25;
  const hDesc = String(heritage?.description || "");
  const heritageBaseOverride = hDesc.match(
    /your\s+base\s+speed\s+is\s+(?:only\s+)?(\d+)\s*feet/i
  );
  if (heritageBaseOverride) {
    baseSpeed = Number(heritageBaseOverride[1]) || baseSpeed;
  }

  const hasFleet = hasActiveFeat(character.selectedFeats, "fleet");
  const speedItem = gearEffects?.speedItemBonus || null;
  const charLevel = Number(character?.level) || 1;
  const isUnarmored = !character?.equippedArmorId || character.equippedArmorId === "unarmored";

  // Permanent class feat status bonuses to Speed (non-stacking highest status bonus)
  let bestClassStatusBonus = 0;
  let bestClassStatusSource = "";
  const PERMANENT_CLASS_SPEED_FEATS = [
    { name: "living lightning", bonus: 20 },
    { name: "on the road", bonus: 10 },
    { name: "steam knight", bonus: 10 },
    { name: "bahamut's legs", bonus: 10 },
    { name: "scout's speed", bonus: 10 },
    { name: "red speed", bonus: isUnarmored ? 10 : 5 },
    { name: "armor of disquiet", bonus: 5 }
  ];
  for (const [slotKey, feat] of Object.entries(character?.selectedFeats || {})) {
    if (!feat || typeof feat !== "object") continue;
    const mLvl = String(slotKey).match(/lvl-(\d+)/i) || String(slotKey).match(/(\d+)$/);
    const slotLvl = Number(feat.slotLevel ?? (mLvl ? mLvl[1] : feat.level)) || 1;
    if (slotLvl > charLevel) continue;
    const fLow = String(feat.name || "").trim().toLowerCase();
    for (const rule of PERMANENT_CLASS_SPEED_FEATS) {
      if (fLow === rule.name && rule.bonus > bestClassStatusBonus) {
        bestClassStatusBonus = rule.bonus;
        bestClassStatusSource = feat.name;
      }
    }
  }

  const steps = [
    {
      source: ancestry?.name ? `Base Speed (${ancestry.name})` : "Base Speed",
      note: heritageBaseOverride
        ? `Adjusted to ${baseSpeed} ft by ${heritage?.name || "Heritage"}`
        : "Starting ancestry land Speed",
      bonusType: "Base",
      delta: baseSpeed,
      displayChange: `${baseSpeed} ft`
    }
  ];

  const activeBadges = [];

  if (hasFleet) {
    steps.push({
      source: "Fleet",
      note: "General Feat: increases your Speed by 5 feet",
      bonusType: "Feat",
      delta: 5,
      displayChange: "+5 ft"
    });
    activeBadges.push({
      label: "+5 ft (Fleet)",
      type: "feat",
      source: "Fleet"
    });
  }

  if (bestClassStatusBonus > 0) {
    steps.push({
      source: bestClassStatusSource,
      note: `Class Feat: +${bestClassStatusBonus}-foot status bonus to Speed`,
      bonusType: "Status",
      delta: bestClassStatusBonus,
      displayChange: `+${bestClassStatusBonus} ft`
    });
    activeBadges.push({
      label: `+${bestClassStatusBonus} ft (${bestClassStatusSource})`,
      type: "status",
      source: bestClassStatusSource
    });
  }

  if (speedItem?.bonus > 0) {
    steps.push({
      source: speedItem.source || "Magic Item",
      note: `Item bonus to Speed from ${speedItem.source}`,
      bonusType: "Item",
      delta: speedItem.bonus,
      displayChange: `+${speedItem.bonus} ft`
    });
    activeBadges.push({
      label: `+${speedItem.bonus} ft Item (${speedItem.source})`,
      type: "item",
      source: speedItem.source
    });
  }

  const isEncumbered = (Array.isArray(character?.conditions) ? character.conditions : []).some(
    (c) => String(c?.id || "").toLowerCase() === "encumbered"
  );

  if (isEncumbered) {
    steps.push({
      source: "Encumbered",
      note: "Condition: -10 ft penalty to all Speeds (minimum 5 ft)",
      bonusType: "Penalty",
      delta: -10,
      displayChange: "-10 ft"
    });
    activeBadges.push({
      label: "-10 ft (Encumbered)",
      type: "penalty",
      source: "Encumbered"
    });
  }

  let running = 0;
  const breakdown = steps.map((step) => {
    running += step.delta;
    const clamped = step.delta < 0 ? Math.max(5, running) : running;
    running = clamped;
    return {
      ...step,
      runningTotal: `${running} ft`
    };
  });

  // Collect Additional Movement Speeds (Swim, Fly, Climb, Burrow)
  const rawExtras = [];

  if (Array.isArray(ancestry?.additionalSpeeds)) {
    for (const s of ancestry.additionalSpeeds) {
      if (s?.type && s?.speed) {
        rawExtras.push({
          type: s.type,
          speed: Number(s.speed),
          mode: "grant",
          source: ancestry.name || "Ancestry"
        });
      }
    }
  }
  for (const af of ancestry?.ancestryFeatures || []) {
    if ((Number(af?.level) || 1) <= charLevel) {
      rawExtras.push(
        ...extractAdditionalSpeedsFromText(
          af.description,
          `${ancestry?.name || "Ancestry"} — ${af.name}`,
          running
        )
      );
    }
  }
  if (heritage?.description) {
    rawExtras.push(
      ...extractAdditionalSpeedsFromText(
        heritage.description,
        `Heritage — ${heritage.name}`,
        running
      )
    );
  }
  for (const [slotKey, feat] of Object.entries(character?.selectedFeats || {})) {
    if (!feat || typeof feat !== "object" || !feat.description) continue;
    const fLow = String(feat.name || "").trim().toLowerCase();
    // Reaper Airborne Hunter & Fly High are computed state-accurately below (Shrouded / Called / Enshrouded)
    if (fLow === "airborne hunter" || fLow === "fly high") continue;
    const mLvl = String(slotKey).match(/lvl-(\d+)/i) || String(slotKey).match(/(\d+)$/);
    const slotLvl = Number(feat.slotLevel ?? (mLvl ? mLvl[1] : feat.level)) || 1;
    if (slotLvl > charLevel) continue;
    rawExtras.push(
      ...extractAdditionalSpeedsFromText(feat.description, `Feat — ${feat.name}`, running)
    );
  }
  for (const item of Array.isArray(character?.inventory) ? character.inventory : []) {
    if (!item?.description) continue;
    const hasInvestedTrait = (item.traits || []).some(
      (t) => String(t).toLowerCase() === "invested"
    );
    if (hasInvestedTrait && !item.invested) continue;
    rawExtras.push(
      ...extractAdditionalSpeedsFromText(item.description, `Item — ${item.name}`, running)
    );
  }

  // Reaper Fly Speed state scaling (Airborne Hunter Lv 14 & Fly High Lv 18)
  const isReaperCls =
    String(character?.classId || "").toLowerCase() === "reaper";
  if (isReaperCls) {
    const rState = getEffectiveReaperState(character);
    const hasFlyHigh = hasActiveFeat(character?.selectedFeats, "fly high");
    const hasAirborne = hasActiveFeat(character?.selectedFeats, "airborne hunter");
    if (hasFlyHigh) {
      const flyStatusBonus =
        rState === "enshrouded" ? 30 : rState === "shrouded" ? 15 : 0;
      const flySpd = running + flyStatusBonus;
      rawExtras.push({
        type: "Fly",
        speed: flySpd,
        mode: "grant",
        source:
          flyStatusBonus > 0
            ? `Feat — Fly High (+${flyStatusBonus} ft ${
                rState === "enshrouded" ? "Enshrouded" : "Hunter's Shroud"
              })`
            : "Feat — Fly High"
      });
    } else if (hasAirborne && (rState === "shrouded" || rState === "enshrouded")) {
      rawExtras.push({
        type: "Fly",
        speed: running,
        mode: "grant",
        source: `Feat — Airborne Hunter (${
          rState === "enshrouded" ? "Enshrouded" : "Hunter's Shroud"
        })`
      });
    }
  }

  // Float (Lv 16 Arcanist / Conjurer / Thaumaturge): constant Fly spell -> Fly Speed equal to Land Speed
  if (hasActiveFeat(character?.selectedFeats, "float")) {
    rawExtras.push({
      type: "Fly",
      speed: running,
      mode: "grant",
      source: "Feat — Float (Constant Fly)"
    });
  }

  // Merge by movement type (highest granted speed wins; apply Encumbered -10 ft min 5 ft)
  const byType = new Map();
  for (const ex of rawExtras) {
    const prev = byType.get(ex.type);
    if (!prev || ex.speed > prev.baseExtraSpeed) {
      byType.set(ex.type, {
        type: ex.type,
        baseExtraSpeed: ex.speed,
        source: ex.source
      });
    }
  }

  const ORDER = ["Swim", "Climb", "Fly", "Burrow"];
  const additionalSpeeds = Array.from(byType.values())
    .map((entry) => {
      const finalSpd = isEncumbered
        ? Math.max(5, entry.baseExtraSpeed - 10)
        : entry.baseExtraSpeed;
      return {
        type: entry.type,
        speed: finalSpd,
        baseSpeed: entry.baseExtraSpeed,
        source: entry.source,
        note: isEncumbered
          ? `${entry.source} (${entry.baseExtraSpeed} ft − 10 ft Encumbered)`
          : entry.source
      };
    })
    .sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));

  return {
    baseSpeed,
    speedBonus: running - baseSpeed,
    totalSpeed: running,
    additionalSpeeds,
    activeBadges,
    breakdown
  };
}

/**
 * Computes Max HP plus active badges and a full math breakdown.
 * Currently wired for: Toughness (+1 HP per level, recovery check DC -1).
 */
export function computeMaxHPStats(
  character = {},
  mods = {},
  ancestry = null,
  heritage = null,
  activeClass = null,
  condPenalties = {}
) {
  const level = Number(character.level) || 1;
  const ancestryHP = heritage?.hpOverride ?? ancestry?.hp ?? 8;
  const classHPPerLevel = activeClass?.hpPerLevel ?? 8;
  const conMod = Number(mods?.CON) || 0;
  const classAndConPerLevel = Math.max(1, classHPPerLevel + conMod);
  const classAndConTotal = classAndConPerLevel * level;

  const hasToughness = hasActiveFeat(character.selectedFeats, "toughness");
  const toughnessBonus = hasToughness ? level : 0;
  const drainedLoss = (Number(condPenalties?.hpPenaltyPerLevel) || 0) * level;

  const steps = [
    {
      source: ancestry?.name
        ? `Ancestry HP (${ancestry.name})`
        : "Ancestry Base HP",
      note: "One-time starting Hit Points from ancestry",
      bonusType: "Base",
      delta: ancestryHP,
      displayChange: `+${ancestryHP}`
    },
    {
      source: activeClass?.name
        ? `Class + CON (${activeClass.name})`
        : "Class + CON per Level",
      note: `(${classHPPerLevel} Class ${conMod >= 0 ? `+ ${conMod}` : `- ${Math.abs(conMod)}`} CON) × Level ${level}`,
      bonusType: "Level",
      delta: classAndConTotal,
      displayChange: `+${classAndConTotal}`
    }
  ];

  const activeBadges = [];
  const extraNotes = [];

  if (hasToughness) {
    steps.push({
      source: "Toughness",
      note: `General Feat: +1 Max HP per level (Level ${level})`,
      bonusType: "Feat",
      delta: toughnessBonus,
      displayChange: `+${toughnessBonus}`
    });
    activeBadges.push({
      label: `+${toughnessBonus} HP (Toughness)`,
      type: "feat",
      source: "Toughness"
    });
    extraNotes.push(
      "Toughness: Recovery check DC is reduced by 1 (DC 9 + dying value instead of 10 + dying value)."
    );
  }

  if (drainedLoss > 0) {
    steps.push({
      source: "Drained Condition",
      note: `Reduces Max HP by ${condPenalties.hpPenaltyPerLevel} per level`,
      bonusType: "Penalty",
      delta: -drainedLoss,
      displayChange: `-${drainedLoss}`
    });
    activeBadges.push({
      label: `-${drainedLoss} HP (Drained)`,
      type: "penalty",
      source: "Drained"
    });
  }

  let running = 0;
  const breakdown = steps.map((step) => {
    running += step.delta;
    return {
      ...step,
      runningTotal: `${Math.max(1, running)} HP`
    };
  });

  return {
    totalMaxHP: Math.max(1, running),
    toughnessBonus,
    drainedLoss,
    activeBadges,
    extraNotes,
    breakdown
  };
}

function collectClassFeaturesUpToLevel(classObj, level) {
  const seen = new Set();
  const out = [];
  const pools = [
    ...(Array.isArray(classObj?.grantedFeatures) ? classObj.grantedFeatures : []),
    ...(Array.isArray(classObj?.classFeatures) ? classObj.classFeatures : [])
  ];
  for (const feat of pools) {
    if (!feat) continue;
    const featLvl = Number(feat?.level) || 1;
    if (featLvl > level) continue;
    const key = `${featLvl}::${String(feat?.name || "").trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(feat);
  }
  return out;
}

function splitProficiencySentences(description = "") {
  return String(description || "")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function isSentenceGatedByHigherLevel(sentence = "", level = 1) {
  // e.g. Celebrant's Truth at Lv 1 lists "Fourth Truth (7th): ...", "Final Truth (19th): ..."
  const m = sentence.match(/(?:truth|stage|tier|level)\s*\((\d+)(?:st|nd|rd|th)\)/i);
  if (m && Number(m[1]) > level) return true;
  const m2 = sentence.match(/^at\s+(\d+)(?:st|nd|rd|th)\s+level\b/i);
  if (m2 && Number(m2[1]) > level) return true;
  return false;
}

function isConditionalOrCompanionOnlySentence(lower = "") {
  if (
    lower.startsWith("if you ") ||
    lower.startsWith("if your ") ||
    lower.startsWith("when you have ") ||
    lower.startsWith("whenever you ") ||
    lower.includes("treat your proficiency")
  ) {
    return true;
  }
  // Skip sentences that ONLY upgrade a companion/pet/avatar/machine (not the PC)
  if (
    lower.startsWith("its proficiency") ||
    lower.startsWith("your beast") ||
    lower.startsWith("your avatar") ||
    lower.startsWith("your companion") ||
    lower.startsWith("your robot") ||
    lower.startsWith("your mech") ||
    lower.startsWith("your turret")
  ) {
    return true;
  }
  return false;
}

function extractRankFromSentence(lower = "") {
  if (!lower.includes("proficienc")) return 0;
  if (
    /(?:increase|increases|becomes?|gain)[^.;]*?\blegendary\b/.test(lower) ||
    /\blegendary\s+proficienc/.test(lower)
  ) {
    return 4;
  }
  if (
    /(?:increase|increases|becomes?|gain)[^.;]*?\bmaster\b/.test(lower) ||
    /\bmaster\s+proficienc/.test(lower)
  ) {
    return 3;
  }
  if (
    /(?:increase|increases|becomes?|gain)[^.;]*?\bexpert\b/.test(lower) ||
    /\bexpert\s+proficienc/.test(lower)
  ) {
    return 2;
  }
  if (/\bgain\s+trained\s+proficienc/.test(lower)) {
    return 1;
  }
  return 0;
}

/**
 * Checks class features up to `level` for Perception proficiency upgrades.
 */
function getClassFeaturePerceptionRank(classObj, level) {
  let rank = 0;
  let sourceName = null;
  const features = collectClassFeaturesUpToLevel(classObj, level);

  for (const feat of features) {
    const sentences = splitProficiencySentences(feat?.description || "");
    for (const rawSent of sentences) {
      if (isSentenceGatedByHigherLevel(rawSent, level)) continue;
      const lower = rawSent.toLowerCase();
      if (isConditionalOrCompanionOnlySentence(lower)) continue;
      if (!lower.includes("perception")) continue;

      // Split on " and your " / ", and your " in case a sentence mentions multiple stats
      const clauses = lower.split(/(?:,\s*and\s+|\band\s+)(?=your\s+proficienc)/i);
      for (const clause of clauses) {
        if (!clause.includes("perception")) continue;
        if (
          clause.startsWith("your beast") ||
          clause.startsWith("your avatar") ||
          clause.startsWith("its ")
        ) {
          continue;
        }
        const r = extractRankFromSentence(clause);
        if (r > rank) {
          rank = r;
          sourceName = feat.name;
        }
      }
    }
  }

  return { rank, sourceName };
}

/**
 * Computes Perception proficiency rank, modifier, buff badges, and math breakdown.
 * Wired for: Class initial proficiency, Class features (Perception Expertise),
 * and Canny Acumen (Perception -> Expert, Master at Lv 17).
 */
export function computePerceptionStats(
  character = {},
  mods = {},
  activeClass = null,
  condPenalties = {},
  gearEffects = null
) {
  const level = Number(character?.level) || 1;
  const wisMod = Number(mods?.WIS) || 0;
  const percItem = gearEffects?.perceptionItemBonus || null;
  const itemBonus = Number(percItem?.bonus) || 0;

  // Base rank from class (defaults to Trained = 1 if no class picked yet)
  const initialRank = activeClass?.initialProficiencies?.perception
    ? rankTokenToNum(activeClass.initialProficiencies.perception)
    : 1;

  const featureInfo = getClassFeaturePerceptionRank(activeClass, level);
  const cannyInfo = getCannyAcumenInfo("perception", character);

  let bestRank = initialRank;
  let rankSource = activeClass?.name
    ? `${activeClass.name} Initial Proficiency`
    : "Base Trained Proficiency";

  if (featureInfo.rank > bestRank) {
    bestRank = featureInfo.rank;
    rankSource = featureInfo.sourceName || "Class Feature";
  }

  let cannyUpgraded = false;
  if (cannyInfo.applied && cannyInfo.rankNum > bestRank) {
    bestRank = cannyInfo.rankNum;
    rankSource = `Canny Acumen (${cannyInfo.rankLabel})`;
    cannyUpgraded = true;
  }

  // Class feats upgrading Perception proficiency (e.g., Sword Saint Lv 18 Dragonsight -> Legendary)
  if (hasActiveFeat(character?.selectedFeats, "dragonsight") && bestRank < 4) {
    bestRank = 4;
    rankSource = "Dragonsight (Legendary)";
  }

  const profBonus = bestRank > 0 ? bestRank * 2 + level : 0;

  // Condition penalties that apply to all checks (Frightened / Sickened)
  const allChecksPenalty = (character.conditions || []).reduce((maxPen, c) => {
    if (c.id === "frightened" || c.id === "sickened") {
      return Math.max(maxPen, Math.max(1, Number(c.value) || 1));
    }
    return maxPen;
  }, 0);

  const steps = [
    {
      source: `Proficiency (${RANK_NUM_TO_LABEL[bestRank]})`,
      note:
        bestRank > 0
          ? `${rankSource} • Level ${level} + ${bestRank * 2}`
          : "Untrained (+0)",
      bonusType: cannyUpgraded ? "Feat" : "Proficiency",
      delta: profBonus,
      displayChange: `+${profBonus}`
    },
    {
      source: "WIS Modifier",
      note: "Wisdom modifier added to Perception",
      bonusType: "Attribute",
      delta: wisMod,
      displayChange: formatSigned(wisMod)
    }
  ];

  const activeBadges = [];
  if (cannyUpgraded) {
    activeBadges.push({
      label: `Canny Acumen (${RANK_NUM_TO_LABEL[bestRank]})`,
      type: "feat",
      source: "Canny Acumen"
    });
  }

  if (itemBonus > 0) {
    steps.push({
      source: percItem.source || "Magic Item",
      note: `Item bonus to Perception from ${percItem.source}`,
      bonusType: "Item",
      delta: itemBonus,
      displayChange: `+${itemBonus}`
    });
    activeBadges.push({
      label: `+${itemBonus} Item (${percItem.source})`,
      type: "item",
      source: percItem.source
    });
  }

  // Reaper Lv 3 Eyes of the Avatar (Darkvision) -> upgrades to Greater Darkvision while Enshrouded (Lv 11+)
  const isReaperPerc =
    String(activeClass?.id || character?.classId || "").toLowerCase() === "reaper";
  const reaperPercState = isReaperPerc ? getEffectiveReaperState(character) : "shrouded";
  const isReaperShroudOn =
    reaperPercState === "shrouded" || reaperPercState === "enshrouded";

  if (isReaperPerc && reaperPercState === "enshrouded") {
    activeBadges.push({
      label: "Greater Darkvision (Enshrouded)",
      type: "feat",
      source: "Enshroud"
    });
  } else if (isReaperPerc && level >= 3) {
    activeBadges.push({
      label: "Darkvision (Eyes of the Avatar)",
      type: "feat",
      source: "Eyes of the Avatar"
    });
  }

  if (
    isReaperPerc &&
    hasActiveFeat(character?.selectedFeats, "view the veil of death")
  ) {
    activeBadges.push({
      label: "Soulsight 60 ft (Imprecise)",
      type: "feat",
      source: "View The Veil Of Death"
    });
  }

  // Aether Sight (Lv 12 Arcanist / Conjurer / Red Mage / Sage / Thaumaturge): constant 1st-rank Detect Magic in vision (3rd-rank when Seeking)
  if (hasActiveFeat(character?.selectedFeats, "aether sight")) {
    activeBadges.push({
      label: "Aether Sight (Constant Detect Magic)",
      type: "feat",
      source: "Aether Sight"
    });
  }

  // Reaper Lv 16 Vigilant Hunters: +2 circumstance bonus to Perception & See Invisible while Hunter's Shroud is active (including Enshrouded!)
  if (
    isReaperPerc &&
    hasActiveFeat(character?.selectedFeats, "vigilant hunters") &&
    isReaperShroudOn
  ) {
    const stateLabel =
      reaperPercState === "enshrouded" ? "Enshrouded (Shroud Active)" : "Hunter's Shroud";
    steps.push({
      source: `Vigilant Hunters (${stateLabel})`,
      note: "Circumstance bonus to Perception while Hunter's Shroud is active (+ See Invisible)",
      bonusType: "Circumstance",
      delta: 2,
      displayChange: "+2"
    });
    activeBadges.push({
      label: "+2 Vigilant Hunters & See Invisible",
      type: "feat",
      source: "Vigilant Hunters"
    });
  }

  if (allChecksPenalty > 0) {
    steps.push({
      source: "Condition Penalty",
      note: "Frightened / Sickened status penalty to checks",
      bonusType: "Penalty",
      delta: -allChecksPenalty,
      displayChange: `-${allChecksPenalty}`
    });
    activeBadges.push({
      label: `-${allChecksPenalty} (Condition)`,
      type: "penalty",
      source: "Condition"
    });
  }

  let running = 0;
  const breakdown = steps.map((step) => {
    running += step.delta;
    return {
      ...step,
      runningTotal: formatSigned(running)
    };
  });

  return {
    rankNum: bestRank,
    rankCode: RANK_NUM_TO_CODE[bestRank],
    rankLabel: RANK_NUM_TO_LABEL[bestRank],
    rankSource,
    wisMod,
    profBonus,
    itemBonus,
    itemBonusSource: percItem?.source || null,
    cannyUpgraded,
    total: running,
    activeBadges,
    breakdown
  };
}

/**
 * Computes Initiative Bonus ONLY (the feat/item/status bonus added to
 * Perception or Stealth when rolling Initiative, e.g. +2 Incredible Initiative).
 */
export function computeInitiativeStats(
  character = {},
  perceptionStats = null,
  gearEffects = null
) {
  const basePerception = perceptionStats?.total ?? 0;
  const bonusList = [];

  if (hasActiveFeat(character.selectedFeats, "incredible-initiative")) {
    bonusList.push({
      source: "Incredible Initiative",
      type: "circumstance",
      value: 2,
      note: "General Feat: +2 circumstance bonus to initiative rolls"
    });
  }

  // Orichalcum armor or active weapon grants +1 circumstance bonus to Initiative
  const armorMatAdj = getArmorMaterialAdjustments(character?.armorUpgrades);
  const hasOrichalcumWeapon = (Array.isArray(character?.weapons) ? character.weapons : []).some(
    (w) => !w.stowed && String(w.materialId || "").toLowerCase() === "orichalcum"
  );
  if (armorMatAdj.initiativeBonus > 0 || hasOrichalcumWeapon) {
    const srcLabel = armorMatAdj.initiativeBonus > 0 ? "Orichalcum Armor" : "Orichalcum Weapon";
    bonusList.push({
      source: srcLabel,
      type: "circumstance",
      value: 1,
      note: `${srcLabel}: +1 circumstance bonus to Initiative rolls`
    });
  }

  if (gearEffects?.initiativeItemBonus?.bonus > 0) {
    bonusList.push({
      source: gearEffects.initiativeItemBonus.source || "Magic Item",
      type: "item",
      value: gearEffects.initiativeItemBonus.bonus,
      note: `Item bonus to initiative rolls from ${gearEffects.initiativeItemBonus.source || "Magic Item"}`
    });
  }

  const resolved = resolveTypedBonuses(bonusList);

  const steps = [];
  const activeBadges = [];

  if (resolved.active.length === 0) {
    steps.push({
      source: "Base Initiative Bonus",
      note: "Add to Perception or Stealth when rolling Initiative (no feat/item bonuses active)",
      bonusType: "Base",
      delta: 0,
      displayChange: "+0"
    });
  } else {
    for (const b of resolved.active) {
      const typeLabel =
        b.type.charAt(0).toUpperCase() + b.type.slice(1);
      steps.push({
        source: b.source,
        note: b.note,
        bonusType: typeLabel,
        delta: b.value,
        displayChange: formatSigned(b.value)
      });
      activeBadges.push({
        label: `${formatSigned(b.value)} ${typeLabel} (${b.source})`,
        shortLabel: `${formatSigned(b.value)} ${b.type === "circumstance" ? "Circ." : typeLabel}`,
        type: b.type,
        source: b.source
      });
    }
  }

  let running = 0;
  const breakdown = steps.map((step) => {
    running += step.delta;
    return {
      ...step,
      runningTotal: formatSigned(running)
    };
  });

  const extraNotes = [
    `Add ${formatSigned(running)} to your Perception (${formatSigned(basePerception)} → ${formatSigned(basePerception + running)}) or Stealth when rolling Initiative.`
  ];
  if (resolved.suppressed.length > 0) {
    extraNotes.push(
      `Non-stacking bonuses ignored: ${resolved.suppressed
        .map((s) => `${s.source} (${formatSigned(s.value)} ${s.type})`)
        .join(", ")}`
    );
  }

  return {
    basePerception,
    bonusTotal: resolved.total,
    total: running,
    perceptionInitiativeTotal: basePerception + running,
    activeBadges,
    extraNotes,
    breakdown
  };
}

/**
 * Computes every core skill's proficiency rank number (0=U, 1=T, 2=E, 3=M, 4=L).
 * Used by both SkillsTab and PreviewAcceptModal (for prerequisite checks!).
 */
/**
 * Builds a complete map of EVERY trained skill -> array of granting sources,
 * so Skill Training and Heritage/Ancestry/Background/Feat Bonus Skill pickers
 * stay bidirectionally synced and display exact source tips.
 *
 * Keys are exact Core Skill names (plus custom Lore names).
 * Each source entry:
 *   { category: "class-auto"|"background"|"ancestry"|"heritage"|"class-training"|"subchoice",
 *     label: string,
 *     parentSlotKey?: string,
 *     subChoiceKey?: string }
 */
export function getSkillTrainingSourceMap(
  character = {},
  activeClass = null,
  ancestry = null,
  heritage = null,
  background = null
) {
  const sourcesBySkill = {};
  const addSource = (rawSkillName, entry) => {
    const cleaned = String(rawSkillName || "").trim();
    if (!cleaned) return;
    const matchedCore = CORE_SKILL_NAMES.find(
      (c) => c.toLowerCase() === cleaned.toLowerCase()
    );
    const key = matchedCore || cleaned;
    if (!sourcesBySkill[key]) sourcesBySkill[key] = [];
    const dup = sourcesBySkill[key].some(
      (s) =>
        s.category === entry.category &&
        s.label === entry.label &&
        s.parentSlotKey === entry.parentSlotKey &&
        s.subChoiceKey === entry.subChoiceKey
    );
    if (!dup) sourcesBySkill[key].push(entry);
  };

  // 1. Class Automatic Trained Skills (from initialProficiencies.trainedSkills)
  const classAuto = getClassInitialTrainedSkills(activeClass);
  for (const s of classAuto) {
    addSource(s, {
      category: "class-auto",
      label: activeClass?.name ? `Class (${activeClass.name})` : "Class"
    });
  }

  // 1b. Subclass Automatic Trained Skills (e.g., Conjurer's Order -> Society / Nature / Medicine)
  const activeSub =
    Array.isArray(activeClass?.subclasses) && character?.subclassId
      ? activeClass.subclasses.find((sc) => sc.id === character.subclassId)
      : null;
  for (const s of activeSub?.grantedSkills || []) {
    addSource(s, {
      category: "class-auto",
      label: activeSub?.name ? `Subclass (${activeSub.name})` : "Subclass"
    });
  }

  // 1c. Dedication & Class Feat Granted Skills (Seiken Saint -> Medicine, Berserker -> Athletics,
  //     Healer Bonds, SeeD Treatment / Triad Jack, Disciple Gifts Unseen, etc.)
  const skillGrantCharLevel = Number(character?.level) || 1;
  const CORE_SKILL_LOOKUP = new Map(CORE_SKILL_NAMES.map((n) => [n.toLowerCase(), n]));
  const featSkillGrantRe =
    /you\s+become\s+(?:trained|expert|master|legendary)\s+in\s+(Acrobatics|Arcana|Athletics|Computers|Crafting|Deception|Diplomacy|Intimidation|Medicine|Nature|Occultism|Performance|Religion|Society|Stealth|Survival|Thievery|Vehicles|[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\s+Lore)\b/gi;

  for (const [slotKey, featObj] of Object.entries(character?.selectedFeats || {})) {
    if (!featObj || typeof featObj !== "object") continue;
    const mLvl = String(slotKey).match(/lvl-(\d+)/i) || String(slotKey).match(/(\d+)$/);
    const slotLvl = Number(featObj.slotLevel ?? (mLvl ? mLvl[1] : featObj.level)) || 1;
    if (slotLvl > skillGrantCharLevel) continue;

    const fName = String(featObj.name || "").trim().toLowerCase();
    if (fName === "seiken saint dedication") {
      addSource("Medicine", {
        category: "class-auto",
        label: "Seiken Saint Dedication"
      });
    } else if (fName === "berserker dedication") {
      addSource("Athletics", {
        category: "class-auto",
        label: "Berserker Dedication"
      });
    }

    const fDesc = String(featObj.description || "");
    if (/you\s+become\s+(?:trained|expert|master|legendary)\s+in\s+/i.test(fDesc)) {
      featSkillGrantRe.lastIndex = 0;
      let sm;
      while ((sm = featSkillGrantRe.exec(fDesc)) !== null) {
        const rawSk = sm[1].trim();
        const canonicalCore = CORE_SKILL_LOOKUP.get(rawSk.toLowerCase());
        const targetName = canonicalCore
          ? canonicalCore
          : rawSk.toLowerCase().endsWith("lore")
          ? `Lore: ${rawSk}`
          : rawSk;
        addSource(targetName, {
          category: "feat",
          label: featObj.name || "Class Feat"
        });
      }
    }
  }

  // 2. Background Automatic Trained Skills (fixed + custom Lore / ambiguous skill choice)
  const bgSourceLabel = background?.name
    ? `Background (${background.name})`
    : "Background";
  for (const s of background?.trainedSkills || []) {
    addSource(s, {
      category: "background",
      label: bgSourceLabel
    });
  }
  if (character?.backgroundChosenSkill) {
    addSource(character.backgroundChosenSkill, {
      category: "background",
      label: bgSourceLabel
    });
  }
  if (background?.loreSkill) {
    const bgLore = background.loreSkill.startsWith("Lore:")
      ? background.loreSkill
      : `Lore: ${background.loreSkill}`;
    addSource(bgLore, {
      category: "background",
      label: bgSourceLabel
    });
  }
  if (character?.backgroundCustomLore) {
    const rawBgCustom = String(character.backgroundCustomLore).trim();
    if (rawBgCustom) {
      const formattedCustom = rawBgCustom.startsWith("Lore:")
        ? rawBgCustom
        : `Lore: ${rawBgCustom}`;
      addSource(formattedCustom, {
        category: "background",
        label: bgSourceLabel
      });
    }
  }

  // 3. Ancestry Automatic Trained Skills
  for (const s of ancestry?.trainedSkills || []) {
    addSource(s, {
      category: "ancestry",
      label: ancestry?.name ? `Ancestry (${ancestry.name})` : "Ancestry"
    });
  }

  // 4. Heritage Automatic Trained Skills (array + description grants like Garlean/Al Bhed -> Crafting)
  for (const s of heritage?.trainedSkills || []) {
    addSource(s, {
      category: "heritage",
      label: heritage?.name ? `Heritage (${heritage.name})` : "Heritage"
    });
  }
  const hDesc = String(heritage?.description || "");
  for (const sk of CORE_SKILL_NAMES) {
    if (new RegExp(`you become trained in\\s+${sk}\\b`, "i").test(hDesc)) {
      addSource(sk, {
        category: "heritage",
        label: heritage?.name ? `Heritage (${heritage.name})` : "Heritage"
      });
    }
  }

  // 5. Bonus Skills picked via Heritage or Feat indented sub-choices (Natural Skill, Midlander, Cetra, Skill Training, etc.)
  const charLevel = Number(character?.level) || 1;
  for (const [parentKey, subMap] of Object.entries(character?.featSubChoices || {})) {
    if (!subMap || typeof subMap !== "object") continue;
    const lvlMatch = String(parentKey).match(/(\d+)$/);
    const slotLvl = lvlMatch ? Number(lvlMatch[1]) : 1;
    if (parentKey !== "heritage" && slotLvl > charLevel) continue;

    const parentFeat = character?.selectedFeats?.[parentKey];
    const parentFeatLow = String(parentFeat?.name || "").trim().toLowerCase();
    const parentIsSkillTraining = parentFeatLow === "skill training";
    const parentIsDualStudies = parentFeatLow === "dual studies";
    const parentLabel =
      parentKey === "heritage"
        ? `Heritage (${heritage?.name || "Heritage"})`
        : parentFeat?.name
        ? `Feat (${parentFeat.name})`
        : "Bonus Skill Choice";

    for (const [subKey, subVal] of Object.entries(subMap)) {
      const skName =
        typeof subVal === "object" ? subVal?.name : typeof subVal === "string" ? subVal : "";
      if (!skName) continue;
      if (
        subKey === "bonusSkill1" ||
        subKey === "bonusSkill2" ||
        (subKey === "reaperSkill" && parentIsDualStudies) ||
        (subKey === "chosenSkill" && parentIsSkillTraining)
      ) {
        addSource(skName, {
          category: "subchoice",
          label: parentLabel,
          parentSlotKey: parentKey,
          subChoiceKey: subKey
        });
      }
    }
  }

  // 6. Initial Class Skill Training Picks
  for (const s of Array.isArray(character?.classTrainedSkills)
    ? character.classTrainedSkills
    : []) {
    addSource(s, {
      category: "class-training",
      label: "Skill Training"
    });
  }

  return sourcesBySkill;
}

export function computeSkillRankMap(
  character = {},
  activeClass = null,
  ancestry = null,
  heritage = null,
  background = null
) {
  const automaticTrainedSet = new Set();
  const classAuto = getClassInitialTrainedSkills(activeClass);

  classAuto.forEach((s) => automaticTrainedSet.add(s));
  (background?.trainedSkills || []).forEach((s) => automaticTrainedSet.add(s));
  (heritage?.trainedSkills || []).forEach((s) => automaticTrainedSet.add(s));
  (ancestry?.trainedSkills || []).forEach((s) => automaticTrainedSet.add(s));

  // Fixed heritage skill grants from description (e.g., Al Bhed / Garlean -> Crafting)
  const hDesc = String(heritage?.description || "");
  for (const sk of CORE_SKILL_NAMES) {
    if (new RegExp(`you become trained in\\s+${sk}\\b`, "i").test(hDesc)) {
      automaticTrainedSet.add(sk);
    }
  }

  // Bonus skills picked via Heritage or Feat indented sub-choices (Natural Skill, Midlander, Cetra, Skill Training, Dual Studies, etc.)
  const charLevel = Number(character?.level) || 1;
  const automaticExpertSet = new Set();

  // Reaper Lv 4 Simple Hunt: become Expert in Survival
  if (hasActiveFeat(character?.selectedFeats, "simple hunt")) {
    automaticTrainedSet.add("Survival");
    automaticExpertSet.add("Survival");
  }

  // Class feats that grant fixed core skill trainings (Healer Bonds, SeeD Treatment, etc.)
  const sourceMapForFeats = getSkillTrainingSourceMap(
    character,
    activeClass,
    ancestry,
    heritage,
    background
  );
  for (const [skName, srcList] of Object.entries(sourceMapForFeats)) {
    if (
      CORE_SKILL_NAMES.includes(skName) &&
      Array.isArray(srcList) &&
      srcList.some((s) => s.category === "feat")
    ) {
      automaticTrainedSet.add(skName);
    }
  }

  for (const [parentKey, subMap] of Object.entries(character?.featSubChoices || {})) {
    if (!subMap || typeof subMap !== "object") continue;
    // Skip higher-level slots above active character level
    const lvlMatch = String(parentKey).match(/(\d+)$/);
    const slotLvl = lvlMatch ? Number(lvlMatch[1]) : 1;
    if (parentKey !== "heritage" && slotLvl > charLevel) continue;

    const parentFeat = character?.selectedFeats?.[parentKey];
    const parentFeatLow = String(parentFeat?.name || "").trim().toLowerCase();
    const parentIsSkillTraining = parentFeatLow === "skill training";
    const parentIsDualStudies = parentFeatLow === "dual studies";
    const isMidlanderHeritage =
      parentKey === "heritage" &&
      String(heritage?.name || "").trim().toLowerCase() === "midlander";

    for (const [subKey, subVal] of Object.entries(subMap)) {
      const skName =
        typeof subVal === "object" ? subVal?.name : typeof subVal === "string" ? subVal : "";
      if (!skName) continue;
      const matchedCore = CORE_SKILL_NAMES.find(
        (c) => c.toLowerCase() === String(skName).trim().toLowerCase()
      );
      if (
        matchedCore &&
        (subKey === "bonusSkill1" ||
          subKey === "bonusSkill2" ||
          (subKey === "reaperSkill" && parentIsDualStudies) ||
          (subKey === "chosenSkill" && parentIsSkillTraining))
      ) {
        automaticTrainedSet.add(matchedCore);
        if (
          (isMidlanderHeritage && charLevel >= 5) ||
          (parentIsDualStudies && subKey === "reaperSkill" && charLevel >= 7)
        ) {
          automaticExpertSet.add(matchedCore);
        }
      }
    }
  }

  const classTrainedSet = new Set(
    Array.isArray(character?.classTrainedSkills)
      ? character.classTrainedSkills
      : []
  );

  const map = {};
  for (const skillName of CORE_SKILL_NAMES) {
    const isBaseTrained =
      automaticTrainedSet.has(skillName) || classTrainedSet.has(skillName);
    const minAutoRank = automaticExpertSet.has(skillName)
      ? 2
      : isBaseTrained
      ? 1
      : 0;
    const increases = Number(character?.skillIncreasesBySkill?.[skillName]) || 0;
    const explicitRank = Number(character?.skillRanks?.[skillName]) || 0;

    let rank;
    if (increases > 0) {
      const baseRank = isBaseTrained ? 1 : 0;
      rank = Math.min(4, Math.max(baseRank + increases, minAutoRank, explicitRank));
    } else {
      rank = Math.min(4, Math.max(minAutoRank, explicitRank));
    }
    map[skillName.toLowerCase()] = rank;
  }

  // Also track Lore proficiency — both individual named Lore ranks (e.g. "gambling lore": 2)
  // AND overall best Lore rank (map.lore) for generic "trained/expert/legendary in Lore" prerequisites.
  let bestLoreRank = 0;
  const recordLoreRank = (rawLoreName, baseRank = 1) => {
    const clean = String(rawLoreName || "")
      .replace(/^Lore:\s*/i, "")
      .trim();
    if (!clean) return;
    const withLoreWord = /\blore\b/i.test(clean) ? clean : `${clean} Lore`;
    const loreKeyFull = `Lore: ${withLoreWord}`;
    const inc =
      Number(character?.skillIncreasesBySkill?.[loreKeyFull]) ||
      Number(character?.skillIncreasesBySkill?.[withLoreWord]) ||
      Number(character?.skillIncreasesBySkill?.[clean]) ||
      0;
    const explicit =
      Number(character?.skillRanks?.[loreKeyFull]) ||
      Number(character?.skillRanks?.[withLoreWord]) ||
      Number(character?.skillRanks?.[clean]) ||
      0;
    const finalRank = Math.min(4, Math.max(baseRank + inc, explicit));
    const normKey = withLoreWord.toLowerCase();
    map[normKey] = Math.max(map[normKey] || 0, finalRank);
    bestLoreRank = Math.max(bestLoreRank, finalRank);
  };

  if (background?.loreSkill) {
    recordLoreRank(background.loreSkill, 1);
  }
  if (String(character?.backgroundCustomLore || "").trim()) {
    recordLoreRank(character.backgroundCustomLore, 1);
  }
  // Ranger's Esoteric Lore auto-scales: T@1, E@3, M@7, L@15
  if (String(activeClass?.id || "").toLowerCase() === "ranger") {
    const esoRank = charLevel >= 15 ? 4 : charLevel >= 7 ? 3 : charLevel >= 3 ? 2 : 1;
    recordLoreRank("Esoteric Lore", esoRank);
  }
  // Additional Lore / Eclectic Knowledge sub-choices
  const addLoreAutoRank = charLevel >= 15 ? 4 : charLevel >= 7 ? 3 : charLevel >= 3 ? 2 : 1;
  for (const [parentKey, subMap] of Object.entries(character?.featSubChoices || {})) {
    if (subMap?.chosenLore?.name) {
      const parentFeat = character?.selectedFeats?.[parentKey];
      const isAdditionalLore =
        String(parentFeat?.name || "").toLowerCase() === "additional lore" ||
        String(parentFeat?.id || "").toLowerCase() === "additional-lore";
      recordLoreRank(subMap.chosenLore.name, isAdditionalLore ? addLoreAutoRank : 1);
    }
  }
  for (const lore of character?.customLores || []) {
    if (lore?.name) {
      recordLoreRank(lore.name, 1);
    }
  }
  map.lore = bestLoreRank;

  return map;
}

/**
 * Helper: returns all active feat entries matching a given feat id or name,
 * sorted by slot level ascending so repeatable feats (Armor Proficiency,
 * Weapon Proficiency) apply in progression order.
 */
export function getActiveFeatEntries(selectedFeats = {}, targetIdOrName = "") {
  const needle = String(targetIdOrName || "").trim().toLowerCase();
  if (!needle) return [];
  return Object.entries(selectedFeats || {})
    .filter(([, entry]) => {
      if (!entry || typeof entry !== "object") return false;
      const idMatch = String(entry.id || "").trim().toLowerCase() === needle;
      const nameMatch = String(entry.name || "").trim().toLowerCase() === needle;
      return idMatch || nameMatch;
    })
    .sort(([, a], [, b]) => {
      const lvlA = Number(a?.slotLevel ?? a?.level ?? 1);
      const lvlB = Number(b?.slotLevel ?? b?.level ?? 1);
      return lvlA - lvlB;
    });
}

/**
 * Computes all 4 Armor Proficiencies (Unarmored, Light, Medium, Heavy) from
 * class initial proficiencies, class features up to active level, and the
 * Armor Proficiency General Feat (repeatable; upgrades to Expert at Lv 13+).
 */
export function resolveCelebrantTruth(character = {}, activeClass = null, activeSubclass = null) {
  const direct = String(
    character?.celebrantTruth ||
      character?.selectedFeats?.["class-choice-celebrant-truth"]?.id ||
      character?.selectedFeats?.["class-choice-celebrant-truth"]?.name ||
      ""
  )
    .trim()
    .toLowerCase();
  if (direct.includes("knight")) return "knights-truth";
  if (direct.includes("cleric")) return "clerics-truth";
  // Infer from Celebrant Order subclass if chosen (Ark/Heaven/Hell/Temple Knight -> Knight's Truth)
  const subName = String(
    activeSubclass?.name ||
      character?.subclassId ||
      ""
  )
    .trim()
    .toLowerCase();
  if (subName.includes("knight")) return "knights-truth";
  return "clerics-truth";
}

export function resolveSwordSaintWeaponGroup(character = {}) {
  const raw =
    character?.swordSaintWeaponGroup ||
    character?.selectedFeats?.["class-choice-sword-saint-group"]?.weaponGroup ||
    character?.selectedFeats?.["class-choice-sword-saint-group"]?.name ||
    null;
  return raw ? String(raw).trim() : null;
}

export function computeArmorProficiencies(character = {}, activeClass = null) {
  const level = Number(character?.level) || 1;
  const initDef = activeClass?.initialProficiencies?.defenses || {};

  const categories = {
    unarmored: {
      key: "unarmored",
      label: "Unarmored",
      rankNum: initDef.unarmored ? rankTokenToNum(initDef.unarmored) : 1,
      source: activeClass?.name ? `${activeClass.name} Initial` : "Base",
      upgradedByFeat: false
    },
    light: {
      key: "light",
      label: "Light Armor",
      rankNum: initDef.light ? rankTokenToNum(initDef.light) : 0,
      source: initDef.light ? `${activeClass?.name || "Class"} Initial` : "Untrained",
      upgradedByFeat: false
    },
    medium: {
      key: "medium",
      label: "Medium Armor",
      rankNum: initDef.medium ? rankTokenToNum(initDef.medium) : 0,
      source: initDef.medium ? `${activeClass?.name || "Class"} Initial` : "Untrained",
      upgradedByFeat: false
    },
    heavy: {
      key: "heavy",
      label: "Heavy Armor",
      rankNum: initDef.heavy ? rankTokenToNum(initDef.heavy) : 0,
      source: initDef.heavy ? `${activeClass?.name || "Class"} Initial` : "Untrained",
      upgradedByFeat: false
    }
  };

  // Check class features up to current level for armor proficiency upgrades
  const features = collectClassFeaturesUpToLevel(activeClass, level);
  const clsId = String(activeClass?.id || "").toLowerCase();

  for (const feat of features) {
    const featNameLow = String(feat?.name || "").toLowerCase();
    // Skip Sword Saint's bleed-through stubs on Lv 10 "2 rounds" / Lv 12 "Skilled Blade"
    if (clsId === "sword-saint" && (featNameLow === "2 rounds" || featNameLow === "skilled blade")) {
      continue;
    }
    // Skip Celebrant's Truth Lv 1 lump text (handled cleanly by level/truth below)
    if (
      clsId === "celebrant" &&
      (featNameLow === "celebrant's truth" || featNameLow === "celebrant’s truth")
    ) {
      continue;
    }
    const sentences = splitProficiencySentences(feat?.description || "");
    for (const rawSent of sentences) {
      if (isSentenceGatedByHigherLevel(rawSent, level)) continue;
      const lower = rawSent.toLowerCase();
      if (isConditionalOrCompanionOnlySentence(lower)) continue;
      if (
        !lower.includes("armor") &&
        !lower.includes("unarmored") &&
        !lower.includes("unarmed defense")
      ) {
        continue;
      }

      // Split compound clauses like "...unarmored defense increases to expert, and your Avatar's..."
      const clauses = lower.split(/(?:,\s*and\s+|\band\s+)(?=your\s+(?:proficienc|avatar|beast|companion))/i);
      for (const clause of clauses) {
        if (
          clause.startsWith("your avatar") ||
          clause.startsWith("your beast") ||
          clause.startsWith("your companion") ||
          clause.startsWith("its ")
        ) {
          continue;
        }
        const targetRank = extractRankFromSentence(clause);
        if (targetRank <= 0) continue;

        const hasUnarmored =
          clause.includes("unarmored") || clause.includes("unarmed defense");
        const hasAllArmor = /\ball\s+armors?\b/.test(clause);
        const hasLight =
          hasAllArmor ||
          /\blight\s+armor\b/.test(clause) ||
          /\blight(?:,\s*and\s+|,\s*|\s+and\s+)medium\b/.test(clause) ||
          /\blight,\s*medium,\s*(?:and\s+)?heavy\b/.test(clause);
        const hasMedium =
          hasAllArmor ||
          /\bmedium\s+armor\b/.test(clause) ||
          /\blight(?:,\s*and\s+|,\s*|\s+and\s+)medium\b/.test(clause) ||
          /\blight,\s*medium,\s*(?:and\s+)?heavy\b/.test(clause);
        const hasHeavy =
          hasAllArmor ||
          /\bheavy\s+armor\b/.test(clause) ||
          /\blight,\s*medium,\s*(?:and\s+)?heavy\b/.test(clause);

        if (hasUnarmored && targetRank > categories.unarmored.rankNum) {
          categories.unarmored.rankNum = targetRank;
          categories.unarmored.source = feat.name;
        }
        if (hasLight && targetRank > categories.light.rankNum) {
          categories.light.rankNum = targetRank;
          categories.light.source = feat.name;
        }
        if (hasMedium && targetRank > categories.medium.rankNum) {
          categories.medium.rankNum = targetRank;
          categories.medium.source = feat.name;
        }
        if (hasHeavy && targetRank > categories.heavy.rankNum) {
          categories.heavy.rankNum = targetRank;
          categories.heavy.source = feat.name;
        }
      }
    }
  }

  // Celebrant's Truth level-gated armor progression
  if (clsId === "celebrant") {
    const truth = resolveCelebrantTruth(character, activeClass);
    if (truth === "knights-truth") {
      if (1 > categories.light.rankNum) {
        categories.light.rankNum = 1;
        categories.light.source = "Knight's Truth (1st)";
      }
      if (1 > categories.medium.rankNum) {
        categories.medium.rankNum = 1;
        categories.medium.source = "Knight's Truth (1st)";
      }
      if (level >= 9 && 1 > categories.heavy.rankNum) {
        categories.heavy.rankNum = 1;
        categories.heavy.source = "Knight's Truth (9th)";
      }
      if (level >= 13) {
        for (const k of ["unarmored", "light", "medium", "heavy"]) {
          if (2 > categories[k].rankNum) {
            categories[k].rankNum = 2;
            categories[k].source = "Knight's Truth (13th)";
          }
        }
      }
    } else if (level >= 13 && 2 > categories.unarmored.rankNum) {
      categories.unarmored.rankNum = 2;
      categories.unarmored.source = "Cleric's Truth (13th)";
    }
  }

  // Apply Armor Proficiency General Feat(s): Light -> Medium -> Heavy
  // Remaster rule: Trained, scaling to Expert at Level 13+.
  const armorFeatEntries = getActiveFeatEntries(
    character?.selectedFeats,
    "armor-proficiency"
  );
  const featGrantedRank = level >= 13 ? 2 : 1;
  const featGrantedLabel = RANK_NUM_TO_LABEL[featGrantedRank];

  for (let i = 0; i < armorFeatEntries.length; i += 1) {
    const nextTier =
      categories.light.rankNum === 0
        ? "light"
        : categories.medium.rankNum === 0
        ? "medium"
        : categories.heavy.rankNum === 0
        ? "heavy"
        : null;

    if (nextTier) {
      categories[nextTier].rankNum = Math.max(
        categories[nextTier].rankNum,
        featGrantedRank
      );
      categories[nextTier].source = `Armor Proficiency (${featGrantedLabel})`;
      categories[nextTier].upgradedByFeat = true;
      categories[nextTier].featBadge = `Armor Proficiency (${featGrantedLabel})`;
    }
  }

  // Apply Class Feats granting/scaling Armor Proficiencies (Disciple Hand/Soul feats, Dragoon Heavy Dragoon)
  const unarmRank = Math.max(1, categories.unarmored.rankNum);
  const mediumOrLightRank = Math.max(1, categories.medium.rankNum, categories.light.rankNum);

  if (hasActiveFeat(character?.selectedFeats, "hand of the weaver")) {
    if (categories.light.rankNum < unarmRank) {
      categories.light.rankNum = unarmRank;
      categories.light.source = "Hand of the Weaver";
      categories.light.upgradedByFeat = true;
    }
  }
  if (hasActiveFeat(character?.selectedFeats, "hand of the leatherworker")) {
    if (categories.medium.rankNum < unarmRank) {
      categories.medium.rankNum = unarmRank;
      categories.medium.source = "Hand of the Leatherworker";
      categories.medium.upgradedByFeat = true;
    }
  }
  if (hasActiveFeat(character?.selectedFeats, "hand of the armorsmith")) {
    if (categories.heavy.rankNum < unarmRank) {
      categories.heavy.rankNum = unarmRank;
      categories.heavy.source = "Hand of the Armorsmith";
      categories.heavy.upgradedByFeat = true;
    }
  }
  if (hasActiveFeat(character?.selectedFeats, "soul of the weaver")) {
    const target = Math.min(4, unarmRank + 1);
    if (categories.light.rankNum < target) {
      categories.light.rankNum = target;
      categories.light.source = "Soul of the Weaver (+1 rank)";
      categories.light.upgradedByFeat = true;
    }
  }
  if (hasActiveFeat(character?.selectedFeats, "soul of the leatherworker")) {
    const target = Math.min(4, unarmRank + 1);
    if (categories.medium.rankNum < target) {
      categories.medium.rankNum = target;
      categories.medium.source = "Soul of the Leatherworker (+1 rank)";
      categories.medium.upgradedByFeat = true;
    }
  }
  if (hasActiveFeat(character?.selectedFeats, "soul of the armorsmith")) {
    const target = Math.min(4, unarmRank + 1);
    if (categories.heavy.rankNum < target) {
      categories.heavy.rankNum = target;
      categories.heavy.source = "Soul of the Armorsmith (+1 rank)";
      categories.heavy.upgradedByFeat = true;
    }
  }
  if (hasActiveFeat(character?.selectedFeats, "heavy dragoon")) {
    if (categories.heavy.rankNum < mediumOrLightRank) {
      categories.heavy.rankNum = mediumOrLightRank;
      categories.heavy.source = "Heavy Dragoon";
      categories.heavy.upgradedByFeat = true;
    }
  }

  // Finalize codes & labels
  for (const cat of Object.values(categories)) {
    cat.rankCode = RANK_NUM_TO_CODE[cat.rankNum];
    cat.rankLabel = RANK_NUM_TO_LABEL[cat.rankNum];
  }

  return categories;
}

/**
 * Helper: checks whether the character's class is already trained in Martial weapons
 * (used to decide if the FIRST Weapon Proficiency feat immediately unlocks an
 * Advanced Weapon sub-choice!).
 */
export function isClassTrainedInMartial(activeClass = null) {
  const initAtk = activeClass?.initialProficiencies?.attacks || {};
  return rankTokenToNum(initAtk.martial) >= 1;
}

/**
 * Helper: returns true if the specific Weapon Proficiency feat slot at `slotKey`
 * should display the indented "Select Advanced Weapon" sub-choice UI.
 */
export function doesWeaponProficiencyNeedAdvancedChoice(
  character = {},
  activeClass = null,
  slotKey = ""
) {
  if (isClassTrainedInMartial(activeClass)) {
    return true;
  }
  const allEntries = getActiveFeatEntries(
    character?.selectedFeats,
    "weapon-proficiency"
  );
  const idx = allEntries.findIndex(([k]) => k === slotKey);
  // 1st pick grants Martial weapons; 2nd+ pick grants a chosen Advanced weapon
  return idx > 0;
}

/**
 * Helper to resolve a Fighter weapon group choice saved at Level 5 or Level 13.
 */
function resolveFighterWeaponGroup(character = {}, levelSlot = 5) {
  const featKey =
    levelSlot === 5
      ? "class-choice-fighter-weapon-mastery-5"
      : "class-choice-fighter-weapon-legend-13";
  const fieldKey =
    levelSlot === 5 ? "fighterWeaponGroup5" : "fighterWeaponGroup13";
  const featVal = character?.selectedFeats?.[featKey];
  if (featVal && typeof featVal === "object") {
    return featVal.weaponGroup || featVal.name || "";
  }
  if (typeof featVal === "string" && featVal.trim()) {
    return featVal.trim();
  }
  const rawField = character?.[fieldKey];
  if (typeof rawField === "string" && rawField.trim()) {
    // Convert slug like "gun-arm" back to Title Case "Gun Arm"
    return rawField
      .split("-")
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
      .join(" ");
  }
  return "";
}

/**
 * Computes Weapon Category Proficiencies (Unarmed, Simple, Martial, Advanced),
 * Class-specific extra weapon proficiency categories (Gunner ranged groups,
 * Fighter Weapon Mastery / Legend chosen weapon groups, Caster Power Weapons,
 * Chemist Bombs, Dragoon Weapons), and any specific Advanced Weapons granted
 * by the Weapon Proficiency General Feat (Trained, scaling to Expert at Lv 11+).
 */
export function computeWeaponProficiencies(character = {}, activeClass = null) {
  const level = Number(character?.level) || 1;
  const clsId = String(activeClass?.id || "").toLowerCase();
  const initAtk = activeClass?.initialProficiencies?.attacks || {};

  const categories = {
    unarmed: {
      key: "unarmed",
      label: "Unarmed",
      rankNum: initAtk.unarmed ? rankTokenToNum(initAtk.unarmed) : 1,
      source: activeClass?.name ? `${activeClass.name} Initial` : "Base",
      upgradedByFeat: false
    },
    simple: {
      key: "simple",
      label: "Simple",
      rankNum: initAtk.simple ? rankTokenToNum(initAtk.simple) : 1,
      source: activeClass?.name ? `${activeClass.name} Initial` : "Base",
      upgradedByFeat: false
    },
    martial: {
      key: "martial",
      label: "Martial",
      rankNum: initAtk.martial ? rankTokenToNum(initAtk.martial) : 0,
      source: initAtk.martial ? `${activeClass?.name || "Class"} Initial` : "Untrained",
      upgradedByFeat: false
    },
    advanced: {
      key: "advanced",
      label: "Advanced",
      rankNum: initAtk.advanced ? rankTokenToNum(initAtk.advanced) : 0,
      source: initAtk.advanced ? `${activeClass?.name || "Class"} Initial` : "Untrained",
      upgradedByFeat: false
    }
  };

  // Class-specific extra weapon proficiency categories (rendered on OffenseTab & used in Strike math)
  const extraCategories = [];

  // Power Weapons (Arcanist, Astrologian, Blue Mage, Conjurer, Illusionist, Sage, Thaumaturge)
  if (initAtk.power) {
    extraCategories.push({
      key: "power-weapons",
      label: "Power Weapons",
      rankNum: rankTokenToNum(initAtk.power),
      source: `${activeClass?.name || "Class"} Initial`,
      groups: ["Power Weapon"],
      categories: ["simple", "martial", "advanced"],
      traitMatch: "power"
    });
  }

  // Gunner Ranged Specialty: Firearms, Bows, Gun Arms, and Crossbows
  if (clsId === "gunner") {
    const rangedGroups = Array.isArray(initAtk.rangedGroups)
      ? initAtk.rangedGroups
      : ["Firearm", "Bow", "Gun Arm", "Crossbow"];
    extraCategories.push(
      {
        key: "gunner-simple-martial-ranged",
        label: "Simple & Martial Firearms / Bows / Gun Arms / Crossbows",
        shortLabel: "Firearms/Bows/Gun Arms/Crossbows (S/M)",
        rankNum: initAtk.rangedSimpleMartial
          ? rankTokenToNum(initAtk.rangedSimpleMartial)
          : 2,
        source: "Gunner Initial",
        groups: rangedGroups,
        categories: ["simple", "martial"]
      },
      {
        key: "gunner-advanced-ranged",
        label: "Advanced Firearms / Bows / Gun Arms / Crossbows",
        shortLabel: "Firearms/Bows/Gun Arms/Crossbows (Adv)",
        rankNum: initAtk.rangedAdvanced
          ? rankTokenToNum(initAtk.rangedAdvanced)
          : 1,
        source: "Gunner Initial",
        groups: rangedGroups,
        categories: ["advanced"]
      }
    );
  }

  // Dragoon Weapons (Polearms & Spears — starts Expert in Simple/Martial, Trained in Advanced)
  if (clsId === "dragoon") {
    extraCategories.push(
      {
        key: "dragoon-simple-martial",
        label: "Dragoon Weapons (Polearms & Spears — S/M)",
        rankNum: 2,
        source: "Dragoon Initial",
        groups: ["Polearm", "Spear"],
        categories: ["simple", "martial"]
      },
      {
        key: "dragoon-advanced",
        label: "Dragoon Weapons (Polearms & Spears — Adv)",
        rankNum: 1,
        source: "Dragoon Initial",
        groups: ["Polearm", "Spear"],
        categories: ["advanced"]
      }
    );
  }

  // Attacker Paradigm Weapons (starts Expert in S/M, Trained in Advanced; scales via Master/Legendary/Advanced Commando)
  if (clsId === "attacker") {
    extraCategories.push(
      {
        key: "attacker-paradigm-sm",
        label: "Paradigm Weapons (Simple & Martial)",
        rankNum: 2,
        source: "Attacker Initial",
        groups: [],
        categories: ["simple", "martial"]
      },
      {
        key: "attacker-paradigm-adv",
        label: "Paradigm Weapons (Advanced)",
        rankNum: 1,
        source: "Attacker Initial",
        groups: [],
        categories: ["advanced"]
      }
    );
  }

  // Chemist Alchemical Bombs
  if (clsId === "chemist") {
    extraCategories.push({
      key: "alchemical-bombs",
      label: "Alchemical Bombs",
      rankNum: 1,
      source: "Chemist Initial",
      groups: ["Bomb"],
      categories: ["simple", "martial"]
    });
  }

  // Scan class features up to active level
  const features = collectClassFeaturesUpToLevel(activeClass, level);

  for (const feat of features) {
    const featNameLow = String(feat?.name || "").toLowerCase();

    // Skip Celebrant's Truth Lv 1 lump description (applied accurately by level/truth below)
    if (
      clsId === "celebrant" &&
      (featNameLow === "celebrant's truth" || featNameLow === "celebrant’s truth")
    ) {
      continue;
    }

    const sentences = splitProficiencySentences(feat?.description || "");

    // Special handling: Gunner Lv 5 (Gunner Weapon Mastery) & Lv 13 (Gunslinging Legend)
    if (clsId === "gunner") {
      if (featNameLow.includes("gunner weapon mastery")) {
        const sm = extraCategories.find((e) => e.key === "gunner-simple-martial-ranged");
        const adv = extraCategories.find((e) => e.key === "gunner-advanced-ranged");
        if (sm && 3 > sm.rankNum) { sm.rankNum = 3; sm.source = feat.name; }
        if (adv && 2 > adv.rankNum) { adv.rankNum = 2; adv.source = feat.name; }
        for (const k of ["simple", "martial", "unarmed"]) {
          if (2 > categories[k].rankNum) { categories[k].rankNum = 2; categories[k].source = feat.name; }
        }
        continue;
      }
      if (featNameLow.includes("gunslinging legend")) {
        const sm = extraCategories.find((e) => e.key === "gunner-simple-martial-ranged");
        const adv = extraCategories.find((e) => e.key === "gunner-advanced-ranged");
        if (sm && 4 > sm.rankNum) { sm.rankNum = 4; sm.source = feat.name; }
        if (adv && 3 > adv.rankNum) { adv.rankNum = 3; adv.source = feat.name; }
        for (const k of ["simple", "martial", "unarmed"]) {
          if (3 > categories[k].rankNum) { categories[k].rankNum = 3; categories[k].source = feat.name; }
        }
        continue;
      }
    }

    // Special handling: Dragoon Lancers (Polearms & Spears + general Simple/Martial/Unarmed scaling)
    if (clsId === "dragoon") {
      const sm = extraCategories.find((e) => e.key === "dragoon-simple-martial");
      const adv = extraCategories.find((e) => e.key === "dragoon-advanced");
      if (featNameLow.includes("expert lancer")) {
        if (sm && 3 > sm.rankNum) { sm.rankNum = 3; sm.source = feat.name; }
        if (adv && 2 > adv.rankNum) { adv.rankNum = 2; adv.source = feat.name; }
        for (const k of ["simple", "martial", "unarmed"]) {
          if (2 > categories[k].rankNum) { categories[k].rankNum = 2; categories[k].source = feat.name; }
        }
        continue;
      }
      if (featNameLow.includes("master lancer")) {
        if (adv && 3 > adv.rankNum) { adv.rankNum = 3; adv.source = feat.name; }
        for (const k of ["simple", "martial", "unarmed"]) {
          if (3 > categories[k].rankNum) { categories[k].rankNum = 3; categories[k].source = feat.name; }
        }
        continue;
      }
      if (featNameLow.includes("legendary lancer")) {
        if (sm && 4 > sm.rankNum) { sm.rankNum = 4; sm.source = feat.name; }
        continue;
      }
    }

    // Special handling: Attacker Commando progression (Paradigm Weapons + general weapons)
    if (clsId === "attacker") {
      const sm = extraCategories.find((e) => e.key === "attacker-paradigm-sm");
      const adv = extraCategories.find((e) => e.key === "attacker-paradigm-adv");
      if (featNameLow.includes("master commando")) {
        if (sm && 3 > sm.rankNum) { sm.rankNum = 3; sm.source = feat.name; }
        if (adv && 2 > adv.rankNum) { adv.rankNum = 2; adv.source = feat.name; }
        continue;
      }
      if (featNameLow.includes("legendary commando")) {
        if (sm && 4 > sm.rankNum) { sm.rankNum = 4; sm.source = feat.name; }
        if (adv && 3 > adv.rankNum) { adv.rankNum = 3; adv.source = feat.name; }
        for (const k of ["simple", "martial", "unarmed"]) {
          if (2 > categories[k].rankNum) { categories[k].rankNum = 2; categories[k].source = feat.name; }
        }
        continue;
      }
      if (featNameLow.includes("advanced commando")) {
        if (adv && 4 > adv.rankNum) { adv.rankNum = 4; adv.source = feat.name; }
        continue;
      }
    }

    // Special handling: Astrologian Weapon Expertise (Lv 11) also upgrades Power Weapons to Expert
    if (clsId === "astrologian" && featNameLow.includes("weapon expertise")) {
      const pw = extraCategories.find((e) => e.key === "power-weapons");
      if (pw && 2 > pw.rankNum) {
        pw.rankNum = 2;
        pw.source = feat.name;
      }
    }

    // Special handling: Blue Mage Blue Weapon Mastery (Lv 13) also upgrades Power Weapons to Master
    if (clsId === "blue-mage" && featNameLow.includes("blue weapon mastery")) {
      const pw = extraCategories.find((e) => e.key === "power-weapons");
      if (pw && 3 > pw.rankNum) {
        pw.rankNum = 3;
        pw.source = feat.name;
      }
    }

    // Special handling: Fighter Lv 5 Fighter Weapon Mastery (only upgrades chosen group, NOT global)
    if (clsId === "fighter" && featNameLow.includes("fighter weapon mastery")) {
      continue;
    }

    // Special handling: Sword Saint group-specific features (Singular Focus Lv 5 & Legendary Saint Lv 15)
    if (
      clsId === "sword-saint" &&
      (featNameLow.includes("singular focus") || featNameLow.includes("legendary saint"))
    ) {
      if (featNameLow.includes("legendary saint")) {
        for (const k of ["simple", "martial", "unarmed"]) {
          if (2 > categories[k].rankNum) {
            categories[k].rankNum = 2;
            categories[k].source = feat.name;
          }
        }
      }
      continue;
    }

    for (const rawSent of sentences) {
      if (isSentenceGatedByHigherLevel(rawSent, level)) continue;
      const lower = rawSent.toLowerCase();
      if (isConditionalOrCompanionOnlySentence(lower)) continue;
      if (
        /in that (?:weapon )?group/.test(lower) ||
        lower.includes("in your chosen") ||
        lower.includes("same group as")
      ) {
        continue;
      }
      if (
        !lower.includes("weapon") &&
        !lower.includes("unarmed") &&
        !lower.includes("bomb")
      ) {
        continue;
      }

      // Split compound clauses like "simple/martial/unarmed increase to legendary, and your proficiency rank for advanced weapons increases to master."
      const clauses = lower.split(/(?:,\s*and\s+|\band\s+)(?=your\s+(?:proficienc|avatar|beast|companion)|to\s+(?:expert|master|legendary))/i);
      for (const clause of clauses) {
        if (
          clause.startsWith("your avatar") ||
          clause.startsWith("your beast") ||
          clause.startsWith("your companion") ||
          clause.startsWith("its ")
        ) {
          continue;
        }
        const targetRank = extractRankFromSentence(clause);
        if (targetRank <= 0) continue;

        if (
          (clause.includes("unarmed attack") ||
            clause.includes("unarmed strike") ||
            /\bunarmed\b/.test(clause)) &&
          targetRank > categories.unarmed.rankNum
        ) {
          categories.unarmed.rankNum = targetRank;
          categories.unarmed.source = feat.name;
        }
        if (
          (/\bsimple\s+weapons?\b/.test(clause) ||
            /\bsimple\s+and\s+martial\s+weapons?\b/.test(clause)) &&
          targetRank > categories.simple.rankNum
        ) {
          categories.simple.rankNum = targetRank;
          categories.simple.source = feat.name;
        }
        if (
          (/\bmartial\s+weapons?\b/.test(clause) ||
            /\bsimple\s+and\s+martial\s+weapons?\b/.test(clause)) &&
          targetRank > categories.martial.rankNum
        ) {
          categories.martial.rankNum = targetRank;
          categories.martial.source = feat.name;
        }
        if (
          /\badvanced\s+weapons?\b/.test(clause) &&
          targetRank > categories.advanced.rankNum
        ) {
          categories.advanced.rankNum = targetRank;
          categories.advanced.source = feat.name;
        }
        if (/\bpower\s+weapons?\b/.test(clause)) {
          const pw = extraCategories.find((e) => e.key === "power-weapons");
          if (pw && targetRank > pw.rankNum) {
            pw.rankNum = targetRank;
            pw.source = feat.name;
          }
        }
        if (/\balchemical\s+bombs?\b/.test(clause)) {
          const bm = extraCategories.find((e) => e.key === "alchemical-bombs");
          if (bm && targetRank > bm.rankNum) {
            bm.rankNum = targetRank;
            bm.source = feat.name;
          }
        }
      }
    }
  }

  // Celebrant's Truth level-gated weapon progression
  if (clsId === "celebrant") {
    const truth = resolveCelebrantTruth(character, activeClass);
    if (truth === "knights-truth") {
      if (level >= 3 && 1 > categories.martial.rankNum) {
        categories.martial.rankNum = 1;
        categories.martial.source = "Knight's Truth (3rd)";
      }
      if (level >= 7) {
        for (const k of ["unarmed", "simple", "martial"]) {
          if (2 > categories[k].rankNum) {
            categories[k].rankNum = 2;
            categories[k].source = "Knight's Truth (7th)";
          }
        }
      }
      if (level >= 17) {
        for (const k of ["unarmed", "simple", "martial"]) {
          if (3 > categories[k].rankNum) {
            categories[k].rankNum = 3;
            categories[k].source = "Knight's Truth (17th)";
          }
        }
      }
    } else if (level >= 11) {
      if (2 > categories.simple.rankNum) {
        categories.simple.rankNum = 2;
        categories.simple.source = "Cleric's Truth (11th)";
      }
      if (2 > categories.unarmed.rankNum) {
        categories.unarmed.rankNum = 2;
        categories.unarmed.source = "Cleric's Truth (11th)";
      }
    }
  }

  // Sword Saint Singular Focus (Lv 5) & Legendary Saint (Lv 15) Weapon Group Proficiencies
  if (clsId === "sword-saint" && level >= 5) {
    const ssGroup = resolveSwordSaintWeaponGroup(character);
    const isLeg = level >= 15;
    if (ssGroup) {
      extraCategories.push(
        {
          key: "sword-saint-focus-sm",
          label: `${ssGroup} Group (Simple & Martial)`,
          rankNum: isLeg ? 4 : 3,
          source: isLeg ? "Legendary Saint (Lv 15)" : "Singular Focus (Lv 5)",
          groups: [ssGroup],
          categories: ["simple", "martial"]
        },
        {
          key: "sword-saint-focus-adv",
          label: `${ssGroup} Group (Advanced)`,
          rankNum: isLeg ? 3 : 2,
          source: isLeg ? "Legendary Saint (Lv 15)" : "Singular Focus (Lv 5)",
          groups: [ssGroup],
          categories: ["advanced"]
        }
      );
    } else {
      extraCategories.push({
        key: "sword-saint-focus-unpicked",
        label: isLeg
          ? "Singular Focus Group — Legendary (Choose at Lv 5)"
          : "Singular Focus Group — Master (Choose at Lv 5)",
        rankNum: isLeg ? 4 : 3,
        source: "Singular Focus (Pending)",
        groups: [],
        categories: [],
        pendingChoice: true
      });
    }
  }

  // Fighter Weapon Mastery (Lv 5) & Weapon Legend (Lv 13) Weapon Group Proficiencies
  if (clsId === "fighter" && level >= 5) {
    const group5 = resolveFighterWeaponGroup(character, 5);
    if (group5) {
      extraCategories.push(
        {
          key: "fighter-mastery-smu",
          label: `${group5} Group (Simple / Martial / Unarmed)`,
          rankNum: Math.max(3, categories.martial.rankNum),
          source: "Fighter Weapon Mastery (Lv 5)",
          groups: [group5],
          categories: ["unarmed", "simple", "martial"]
        },
        {
          key: "fighter-mastery-adv",
          label: `${group5} Group (Advanced)`,
          rankNum: Math.max(2, categories.advanced.rankNum),
          source: "Fighter Weapon Mastery (Lv 5)",
          groups: [group5],
          categories: ["advanced"]
        }
      );
    } else if (level < 13) {
      extraCategories.push({
        key: "fighter-mastery-unpicked",
        label: "Weapon Mastery Group (Choose at Lv 5)",
        rankNum: 3,
        source: "Fighter Weapon Mastery (Pending)",
        groups: [],
        categories: [],
        pendingChoice: true
      });
    }
  }
  if (clsId === "fighter" && level >= 13) {
    const group13 = resolveFighterWeaponGroup(character, 13);
    if (group13) {
      // If same group as Lv 5, upgrade those cards cleanly instead of duplicating
      const existingSmu = extraCategories.find(
        (e) =>
          e.key === "fighter-mastery-smu" &&
          String(e.groups?.[0] || "").toLowerCase() === group13.toLowerCase()
      );
      const existingAdv = extraCategories.find(
        (e) =>
          e.key === "fighter-mastery-adv" &&
          String(e.groups?.[0] || "").toLowerCase() === group13.toLowerCase()
      );
      if (existingSmu) {
        existingSmu.rankNum = 4;
        existingSmu.source = "Weapon Legend (Lv 13)";
      } else {
        extraCategories.push({
          key: "fighter-legend-smu",
          label: `${group13} Group (Simple / Martial / Unarmed)`,
          rankNum: 4,
          source: "Weapon Legend (Lv 13)",
          groups: [group13],
          categories: ["unarmed", "simple", "martial"]
        });
      }
      if (existingAdv) {
        existingAdv.rankNum = 3;
        existingAdv.source = "Weapon Legend (Lv 13)";
      } else {
        extraCategories.push({
          key: "fighter-legend-adv",
          label: `${group13} Group (Advanced)`,
          rankNum: 3,
          source: "Weapon Legend (Lv 13)",
          groups: [group13],
          categories: ["advanced"]
        });
      }
    } else if (level < 19) {
      extraCategories.push({
        key: "fighter-legend-unpicked",
        label: "Weapon Legend Group (Choose at Lv 13)",
        rankNum: 4,
        source: "Weapon Legend (Pending)",
        groups: [],
        categories: [],
        pendingChoice: true
      });
    }
  }

  // Apply Weapon Proficiency General Feat(s)
  // Remaster rule: Trained in all Martial weapons; if already trained in Martial,
  // Trained in one chosen Advanced weapon. Upgrades to Expert at Level 11+.
  const weaponFeatEntries = getActiveFeatEntries(
    character?.selectedFeats,
    "weapon-proficiency"
  );
  const featGrantedRank = level >= 11 ? 2 : 1;
  const featGrantedLabel = RANK_NUM_TO_LABEL[featGrantedRank];
  const specificWeapons = [];

  for (const [slotKey] of weaponFeatEntries) {
    if (categories.martial.rankNum === 0) {
      categories.martial.rankNum = Math.max(
        categories.martial.rankNum,
        featGrantedRank
      );
      categories.martial.source = `Weapon Proficiency (${featGrantedLabel})`;
      categories.martial.upgradedByFeat = true;
      categories.martial.featBadge = `Weapon Proficiency (${featGrantedLabel})`;
    } else {
      const sub = character?.featSubChoices?.[slotKey]?.advancedWeapon;
      if (sub) {
        const wId = typeof sub === "object" ? sub.id : String(sub);
        const wName = typeof sub === "object" ? sub.name : String(sub);
        specificWeapons.push({
          id: wId,
          name: wName,
          rankNum: featGrantedRank,
          rankCode: RANK_NUM_TO_CODE[featGrantedRank],
          rankLabel: featGrantedLabel,
          source: "Weapon Proficiency"
        });
      }
    }
  }

  // Apply Class Feats granting Weapon Proficiencies (Archer of Baron, Arrow Ace, Scarlet Sixte, Katana Lore)
  const hasArcherOfBaronFromSubChoice = Object.values(character?.featSubChoices || {}).some(
    (subMap) =>
      subMap &&
      typeof subMap === "object" &&
      Object.values(subMap).some(
        (sv) =>
          sv &&
          typeof sv === "object" &&
          String(sv.name || "").trim().toLowerCase() === "archer of baron"
      )
  );
  const hasArcherOfBaron =
    hasActiveFeat(character?.selectedFeats, "archer of baron") ||
    hasArcherOfBaronFromSubChoice ||
    (String(activeClass?.id || character?.classId || "").toLowerCase() === "conjurer" &&
      String(character?.subclassId || "").toLowerCase() === "baronian-order");
  const hasArrowAce = hasActiveFeat(character?.selectedFeats, "arrow ace");

  if (hasArcherOfBaron || hasArrowAce) {
    // Archer of Baron scales with simple/class weapon expertise ("expert or greater proficiency");
    // Arrow Ace (Lv 8, no prereq) grants flat Expert (rank 2) in simple & martial bows.
    const archerRank = hasArcherOfBaron ? Math.max(1, categories.simple.rankNum) : 0;
    const arrowAceRank = hasArrowAce ? 2 : 0;
    const bowRank = Math.max(archerRank, arrowAceRank);
    const bowSource =
      hasArrowAce && arrowAceRank > archerRank
        ? "Arrow Ace (Expert)"
        : hasArcherOfBaron && hasArrowAce
        ? "Archer of Baron + Arrow Ace"
        : String(character?.subclassId || "").toLowerCase() === "baronian-order" &&
          !hasActiveFeat(character?.selectedFeats, "archer of baron")
        ? "Baronian Order (Archer of Baron)"
        : "Archer of Baron";
    extraCategories.push({
      key: "archer-of-baron-bows",
      id: "archer-of-baron-bows",
      label: "Simple & Martial Bows",
      rankNum: bowRank,
      source: bowSource,
      grantsCritSpec: hasArcherOfBaron && bowRank >= 2,
      matcher: (w) =>
        String(w?.group || "").toLowerCase() === "bow" &&
        ["simple", "martial"].includes(String(w?.category || "").toLowerCase())
    });
  }
  if (hasActiveFeat(character?.selectedFeats, "scarlet sixte")) {
    for (const key of ["simple", "martial"]) {
      if (categories[key].rankNum < 4) {
        categories[key].rankNum = 4;
        categories[key].source = "Scarlet Sixte (Legendary)";
        categories[key].upgradedByFeat = true;
      }
    }
  }
  if (hasActiveFeat(character?.selectedFeats, "katana lore")) {
    const bestMeleeRank = Math.max(categories.martial.rankNum, categories.simple.rankNum, 1);
    extraCategories.push({
      key: "katana-lore-doman",
      id: "katana-lore-doman",
      label: "Doman Weapons (Katana Lore)",
      rankNum: bestMeleeRank,
      source: "Katana Lore",
      matcher: (w) =>
        (w?.traits || []).some((t) => /doman/i.test(t)) ||
        /\b(?:katana|nodachi|wakizashi|naginata|tachi)\b/i.test(String(w?.name || ""))
    });
  }

  for (const cat of Object.values(categories)) {
    cat.rankCode = RANK_NUM_TO_CODE[cat.rankNum];
    cat.rankLabel = RANK_NUM_TO_LABEL[cat.rankNum];
  }

  for (const ec of extraCategories) {
    ec.rankCode = RANK_NUM_TO_CODE[ec.rankNum];
    ec.rankLabel = RANK_NUM_TO_LABEL[ec.rankNum];
  }

  return {
    categories,
    extraCategories: extraCategories.filter((ec) => ec.rankNum > 0 || ec.pendingChoice),
    specificWeapons,
    classTrainedInMartial: isClassTrainedInMartial(activeClass),
    hasToolsOfTheTrade: hasActiveFeat(character?.selectedFeats, "tools of the trade")
  };
}

/**
 * Resolves the highest matching weapon proficiency for a specific weapon item
 * across base categories (Unarmed/Simple/Martial/Advanced), class-specific
 * extraCategories (Gunner firearms/bows/gun arms/crossbows, Fighter Weapon
 * Mastery/Legend groups, Power Weapons, Dragoon Weapons, Bombs), and specific
 * Advanced Weapons granted by the Weapon Proficiency general feat.
 */
export function getWeaponProficiencyForWeapon(weapon = {}, weaponProfs = null) {
  let wepCat = String(weapon?.category || "simple").toLowerCase();
  const wepGroup = String(weapon?.group || "").trim().toLowerCase();
  const wepId = String(weapon?.id || "").toLowerCase();
  const wepName = String(weapon?.name || "").toLowerCase();
  const wepTraits = Array.isArray(weapon?.traits)
    ? weapon.traits.map((t) => String(t).trim().toLowerCase())
    : [];

  let toolsSimplified = false;
  if (weaponProfs?.hasToolsOfTheTrade && isFarmerBotanistWeapon(weapon)) {
    if (wepCat === "advanced") {
      wepCat = "martial";
      toolsSimplified = true;
    } else if (wepCat === "martial") {
      wepCat = "simple";
      toolsSimplified = true;
    }
  }

  const catProf =
    weaponProfs?.categories?.[wepCat] || weaponProfs?.categories?.simple || null;

  let bestRankNum = catProf?.rankNum ?? 0;
  let bestSource = toolsSimplified
    ? `${catProf?.source || "Proficiency"} (Tools of the Trade)`
    : catProf?.source || "Untrained";
  let upgradedByFeat = Boolean(catProf?.upgradedByFeat) || toolsSimplified;

  // Check class-specific extraCategories (Gunner ranged, Fighter weapon group, Power weapons, etc.)
  for (const ec of weaponProfs?.extraCategories || []) {
    if (ec.pendingChoice || !ec.rankNum) continue;
    const catMatch =
      !Array.isArray(ec.categories) ||
      ec.categories.length === 0 ||
      ec.categories.includes(wepCat);
    if (!catMatch) continue;

    const groupMatch =
      Array.isArray(ec.groups) &&
      ec.groups.some((g) => String(g).trim().toLowerCase() === wepGroup);
    const traitMatch =
      ec.traitMatch &&
      (wepGroup.includes(ec.traitMatch) ||
        wepTraits.some((t) => t.includes(ec.traitMatch)));
    const customMatch = typeof ec.matcher === "function" && ec.matcher(weapon);

    if ((groupMatch || traitMatch || customMatch) && ec.rankNum > bestRankNum) {
      bestRankNum = ec.rankNum;
      bestSource = ec.source || ec.label;
      upgradedByFeat = false;
    }
  }

  // Check specific Advanced Weapons granted by Weapon Proficiency general feat
  for (const sw of weaponProfs?.specificWeapons || []) {
    const idMatch = sw.id && String(sw.id).toLowerCase() === wepId;
    const nameMatch = sw.name && String(sw.name).toLowerCase() === wepName;
    if ((idMatch || nameMatch) && sw.rankNum > bestRankNum) {
      bestRankNum = sw.rankNum;
      bestSource = `Weapon Proficiency (${sw.name})`;
      upgradedByFeat = true;
    }
  }

  return {
    rankNum: bestRankNum,
    rankCode: RANK_NUM_TO_CODE[bestRankNum] || "U",
    rankLabel: RANK_NUM_TO_LABEL[bestRankNum] || "Untrained",
    source: bestSource,
    upgradedByFeat
  };
}

/**
 * Computes Spell Attack, Spell DC, and Class DC proficiencies across all 38
 * classes from initialProficiencies + level-based class features up to active
 * character level (Trained -> Expert -> Master -> Legendary).
 */
export function computeSpellcastingProficiencies(
  character = {},
  activeClass = null
) {
  const level = Number(character?.level) || 1;
  const initProf = activeClass?.initialProficiencies || {};

  const spellAttack = {
    rankNum: initProf.spellAttack ? rankTokenToNum(initProf.spellAttack) : 0,
    source: initProf.spellAttack
      ? `${activeClass?.name || "Class"} Initial`
      : "Untrained"
  };
  const spellDC = {
    rankNum: initProf.spellDC ? rankTokenToNum(initProf.spellDC) : 0,
    source: initProf.spellDC
      ? `${activeClass?.name || "Class"} Initial`
      : "Untrained"
  };
  const classDC = {
    rankNum: initProf.classDC ? rankTokenToNum(initProf.classDC) : 1,
    source: initProf.classDC
      ? `${activeClass?.name || "Class"} Initial`
      : "Base"
  };

  // Some classes with focus spells (e.g., Knight, Monk, Rune Fencer, Dragoon, Samurai, SeeD)
  // start Trained in spell attack/DC when casting focus spells even if initialProficiencies omitted it
  const hasSpellcastingBlock =
    Boolean(activeClass?.spellcasting) ||
    Boolean(initProf.spellAttack) ||
    Boolean(initProf.spellDC);

  const clsId = String(activeClass?.id || "").toLowerCase();
  const features = collectClassFeaturesUpToLevel(activeClass, level);

  for (const feat of features) {
    const featNameLow = String(feat?.name || "").toLowerCase();
    // Skip Celebrant's Truth Lv 1 lump text (handled cleanly by level/truth below)
    if (
      clsId === "celebrant" &&
      (featNameLow === "celebrant's truth" || featNameLow === "celebrant’s truth")
    ) {
      continue;
    }
    const sentences = splitProficiencySentences(feat?.description || "");
    for (const rawSent of sentences) {
      if (isSentenceGatedByHigherLevel(rawSent, level)) continue;
      const lower = rawSent.toLowerCase();
      if (isConditionalOrCompanionOnlySentence(lower)) continue;

      const hasSpellRef =
        /spell\s+attack/.test(lower) || /\bspell\s+dcs?\b/.test(lower);
      const hasClassDcRef =
        /\bclass\s+dcs?\b/.test(lower) ||
        /\b(?:viper|rune fencer|arcanist|alchemist|chemist|fighter|gunner|knight|monk|ranger|reaper|samurai|thief|warmage|defender|berserker|dancer|elementalist|engineer|enhancer|machinist|seed|dragoon|disciple|beastmaster|blue mage|jammer|bard|sword saint)\s+(?:class\s+)?dc\b/.test(
          lower
        );

      if (!hasSpellRef && !hasClassDcRef) continue;

      // Split multi-stat clauses like "unarmored defense increases to legendary, and your proficiency rank for your monk class DC increases to master."
      const clauses = lower.split(
        /(?:,\s*and\s+|\band\s+)(?=your\s+proficienc)/i
      );
      for (const clause of clauses) {
        const targetRank = extractRankFromSentence(clause);
        if (targetRank <= 0) continue;

        const clauseSpellAtk =
          /spell\s+attack/.test(clause) ||
          (/spell\s+dcs?/.test(clause) && /spell/.test(clause));
        const clauseSpellDC =
          /\bspell\s+dcs?\b/.test(clause) || /spell\s+attack/.test(clause);
        const clauseClassDC =
          /\bclass\s+dcs?\b/.test(clause) ||
          /\b(?:viper|rune fencer)\s+dc\b/.test(clause);

        if (clauseSpellAtk && targetRank > spellAttack.rankNum) {
          spellAttack.rankNum = targetRank;
          spellAttack.source = feat.name;
        }
        if (clauseSpellDC && targetRank > spellDC.rankNum) {
          spellDC.rankNum = targetRank;
          spellDC.source = feat.name;
        }
        if (clauseClassDC && targetRank > classDC.rankNum) {
          classDC.rankNum = targetRank;
          classDC.source = feat.name;
        }
      }
    }
  }

  // Celebrant's Truth level-gated spellcasting progression
  if (clsId === "celebrant") {
    const truth = resolveCelebrantTruth(character, activeClass);
    if (truth === "knights-truth") {
      if (level >= 19) {
        if (3 > spellAttack.rankNum) { spellAttack.rankNum = 3; spellAttack.source = "Knight's Truth (19th)"; }
        if (3 > spellDC.rankNum) { spellDC.rankNum = 3; spellDC.source = "Knight's Truth (19th)"; }
      } else if (level >= 11) {
        if (2 > spellAttack.rankNum) { spellAttack.rankNum = 2; spellAttack.source = "Knight's Truth (11th)"; }
        if (2 > spellDC.rankNum) { spellDC.rankNum = 2; spellDC.source = "Knight's Truth (11th)"; }
      }
    } else {
      if (level >= 19) {
        if (4 > spellAttack.rankNum) { spellAttack.rankNum = 4; spellAttack.source = "Cleric's Truth (19th)"; }
        if (4 > spellDC.rankNum) { spellDC.rankNum = 4; spellDC.source = "Cleric's Truth (19th)"; }
      } else if (level >= 15) {
        if (3 > spellAttack.rankNum) { spellAttack.rankNum = 3; spellAttack.source = "Cleric's Truth (15th)"; }
        if (3 > spellDC.rankNum) { spellDC.rankNum = 3; spellDC.source = "Cleric's Truth (15th)"; }
      } else if (level >= 7) {
        if (2 > spellAttack.rankNum) { spellAttack.rankNum = 2; spellAttack.source = "Cleric's Truth (7th)"; }
        if (2 > spellDC.rankNum) { spellDC.rankNum = 2; spellDC.source = "Cleric's Truth (7th)"; }
      }
    }
  }

  // Bard Symphonic Spells (Focus Spells) scale directly with Bard Class DC
  // (Excellent Performer Lv 7 -> E, Masterful Performer Lv 13 -> M, Legendary Performer Lv 19 -> L)
  if (clsId === "bard" && classDC.rankNum > 0) {
    if (classDC.rankNum > spellAttack.rankNum) {
      spellAttack.rankNum = classDC.rankNum;
      spellAttack.source = classDC.source;
    }
    if (classDC.rankNum > spellDC.rankNum) {
      spellDC.rankNum = classDC.rankNum;
      spellDC.source = classDC.source;
    }
  }

  // Sword Saint Weapon Art / Class DC scales on the martial chassis (Expert Lv 11, Master Lv 19)
  if (clsId === "sword-saint") {
    if (level >= 19 && 3 > classDC.rankNum) {
      classDC.rankNum = 3;
      classDC.source = "Battlefield Brilliance (Lv 19)";
    } else if (level >= 11 && 2 > classDC.rankNum) {
      classDC.rankNum = 2;
      classDC.source = "Skilled Blade (Lv 11)";
    }
  }

  // Full casters whose spell proficiency scales also keep their Class DC at least at their spell DC rank
  // (e.g., Arcanist Lv 7 Expert Spellcaster / Lv 15 Master / Lv 19 Legendary, Conjurer, Thaumaturge, etc.)
  if (hasSpellcastingBlock && spellDC.rankNum > classDC.rankNum) {
    classDC.rankNum = spellDC.rankNum;
    classDC.source = spellDC.source;
  }

  // -------------------------------------------------------------------------
  // Per-Tradition (School of Magic) Proficiencies
  // Each school starts Untrained (0) unless granted by the character's class,
  // a spellcasting Dedication / Expert / Master Archetype feat, or an innate
  // spell feat for that specific tradition.
  // -------------------------------------------------------------------------
  const TRADITION_DEFS = [
    { key: "arcanima", label: "Arcanima" },
    { key: "conjury", label: "Conjury" },
    { key: "thaumaturgy", label: "Thaumaturgy" },
    { key: "blue", label: "Blue" },
    { key: "bard-song", label: "Bard Song" }
  ];

  const traditions = {};
  for (const t of TRADITION_DEFS) {
    traditions[t.key] = {
      key: t.key,
      label: t.label,
      rankNum: 0,
      source: "Untrained",
      upgradedByFeat: false
    };
  }

  const normalizeTraditionKey = (raw = "") => {
    const low = String(raw || "").trim().toLowerCase();
    if (low === "arcanima" || low === "arcane") return "arcanima";
    if (low === "conjury" || low === "divine" || low === "primal") return "conjury";
    if (low === "thaumaturgy") return "thaumaturgy";
    if (low === "blue" || low === "blue magic") return "blue";
    if (low === "bard song" || low === "bard-song" || low === "occult") return "bard-song";
    return null;
  };

  const applyTraditionRank = (tradKey, rankNum, source, upgradedByFeat = false) => {
    const entry = traditions[tradKey];
    if (!entry) return;
    if (rankNum > entry.rankNum) {
      entry.rankNum = rankNum;
      entry.source = source;
      entry.upgradedByFeat = upgradedByFeat;
    }
  };

  // 1. Apply primary class spellcasting traditions ONLY (e.g., Arcanist -> Arcanima only; Conjury/Thaumaturgy stay Untrained)
  const classTraditions = Array.isArray(activeClass?.spellcasting?.traditions)
    ? activeClass.spellcasting.traditions
    : [];
  const classSpellRank = Math.max(
    spellAttack.rankNum,
    spellDC.rankNum,
    classTraditions.length > 0 ? 1 : 0
  );
  const classSpellSource =
    spellDC.rankNum > 0
      ? spellDC.source
      : `${activeClass?.name || "Class"} Spellcasting`;

  for (const rawTrad of classTraditions) {
    const tKey = normalizeTraditionKey(rawTrad);
    if (tKey && classSpellRank > 0) {
      applyTraditionRank(tKey, classSpellRank, classSpellSource, false);
    }
  }

  // 2. Scan selected feats (Dedications, Expert/Master Spellcasting archetype feats, Devotion feats, Innate spell feats)
  const DEDICATION_TRADITION_MAP = [
    { match: /arcanist/i, trads: ["arcanima"] },
    { match: /astrologian/i, trads: ["arcanima"] },
    { match: /disciple/i, trads: ["arcanima"] },
    { match: /illusionist/i, trads: ["arcanima"] },
    { match: /jammer/i, trads: ["arcanima"] },
    { match: /conjurer/i, trads: ["conjury"] },
    { match: /celebrant/i, trads: ["conjury"] },
    { match: /healer/i, trads: ["conjury"] },
    { match: /sage/i, trads: ["conjury"] },
    { match: /seiken\s*saint/i, trads: ["conjury"] },
    { match: /thaumaturge/i, trads: ["thaumaturgy"] },
    { match: /blaster/i, trads: ["thaumaturgy"] },
    { match: /blue(?:\s+mage)?/i, trads: ["blue"] },
    { match: /\bbard\b/i, trads: ["bard-song", "arcanima"] },
    { match: /red\s*mage/i, trads: ["arcanima", "conjury", "thaumaturgy"] },
    { match: /dragoon/i, trads: ["arcanima", "conjury", "thaumaturgy"] }
  ];

  const DEVOTION_EXPERTISE_MAP = [
    { match: /draconic\s+expertise/i, trads: ["arcanima"] },
    { match: /vortex\s+expertise|whirlpool\s+expertise|quake\s+expertise/i, trads: ["conjury"] },
    { match: /inferno\s+expertise|shadow\s+expertise|lore\s+of\s+levin|growing\s+chill/i, trads: ["thaumaturgy"] }
  ];

  const allSelectedFeatObjs = [];
  if (character?.selectedFeats && typeof character.selectedFeats === "object") {
    for (const val of Object.values(character.selectedFeats)) {
      if (val && typeof val === "object" && (val.name || val.id)) {
        allSelectedFeatObjs.push(val);
      } else if (typeof val === "string" && val.trim()) {
        allSelectedFeatObjs.push({ id: val, name: val, description: "" });
      }
    }
  }
  if (character?.featSubChoices && typeof character.featSubChoices === "object") {
    for (const subMap of Object.values(character.featSubChoices)) {
      if (!subMap || typeof subMap !== "object") continue;
      for (const subVal of Object.values(subMap)) {
        if (subVal && typeof subVal === "object" && (subVal.name || subVal.id)) {
          allSelectedFeatObjs.push(subVal);
        }
      }
    }
  }

  for (const featObj of allSelectedFeatObjs) {
    const fName = String(featObj?.name || featObj?.id || "").trim();
    const fDesc = String(featObj?.description || "");
    if (!fName) continue;

    // 2a. Master / Expert / Basic / Dedication archetype spellcasting feats
    if (/saint\s+bringer/i.test(fName)) {
      applyTraditionRank("conjury", 3, fName, true);
      continue;
    }

    const isMasterSpell = /^master\s+.+\s+spellcasting$/i.test(fName);
    const isExpertSpell = /^expert\s+.+\s+spellcasting$/i.test(fName);
    const isBasicSpell = /^basic\s+.+\s+spellcasting$/i.test(fName);
    const isDedication = /dedication$/i.test(fName);

    if (isMasterSpell || isExpertSpell || isBasicSpell || isDedication) {
      const targetRank = isMasterSpell ? 3 : isExpertSpell ? 2 : 1;
      for (const row of DEDICATION_TRADITION_MAP) {
        if (row.match.test(fName)) {
          // Only grant from Dedication if it actually grants spellcasting (not martial-only dedications)
          for (const tk of row.trads) {
            applyTraditionRank(tk, targetRank, fName, true);
          }
          break;
        }
      }
      continue;
    }

    // 2b. Primal Devotion Expertise feats (Lv 10 -> Expert in innate tradition)
    for (const row of DEVOTION_EXPERTISE_MAP) {
      if (row.match.test(fName)) {
        for (const tk of row.trads) {
          applyTraditionRank(tk, 2, fName, true);
        }
      }
    }

    // 2b2. Class feats that upgrade Spell Attack/DC or Class DC (Basic Spellblade, Bushi Promotion, Crimson Prefulgence)
    const fNameLow = fName.toLowerCase();
    if (fNameLow === "basic spellblade") {
      applyTraditionRank("arcanima", 1, "Basic Spellblade", true);
    } else if (fNameLow === "bushi promotion") {
      if (classDC.rankNum < 2) {
        classDC.rankNum = 2;
        classDC.source = "Bushi Promotion (Expert)";
      }
      applyTraditionRank("conjury", 2, "Bushi Promotion", true);
      applyTraditionRank("arcanima", 2, "Bushi Promotion", true);
    } else if (fNameLow === "crimson prefulgence") {
      for (const tk of ["arcanima", "conjury", "thaumaturgy"]) {
        if (traditions[tk]) applyTraditionRank(tk, 4, "Crimson Prefulgence", true);
      }
    }

    // 2c. Innate spell feats (e.g., Mist Sensitivity -> innate Blue cantrip; Devotion innate spells)
    const innateMatch = fDesc.match(
      /\binnate\s+(arcanima|conjury|thaumaturgy|blue|bard\s+song)\b|\b(arcanima|conjury|thaumaturgy|blue|bard\s+song)\s+innate\s+(?:spell|cantrip)/i
    );
    if (innateMatch) {
      const tKey = normalizeTraditionKey(innateMatch[1] || innateMatch[2]);
      if (tKey) {
        applyTraditionRank(tKey, 1, `${fName} (Innate)`, true);
      }
    }
  }

  // Sync top-level spellAttack / spellDC with highest trained tradition (so e.g. Fighter + Conjurer Dedication reflects Trained!)
  let highestTrad = null;
  for (const entry of Object.values(traditions)) {
    entry.rankCode = RANK_NUM_TO_CODE[entry.rankNum] || "U";
    entry.rankLabel = RANK_NUM_TO_LABEL[entry.rankNum] || "Untrained";
    entry.profBonus = entry.rankNum > 0 ? entry.rankNum * 2 + level : 0;
    if (entry.rankNum > (highestTrad?.rankNum || 0)) {
      highestTrad = entry;
    }
  }

  if (highestTrad && highestTrad.rankNum > spellAttack.rankNum) {
    spellAttack.rankNum = highestTrad.rankNum;
    spellAttack.source = highestTrad.source;
  }
  if (highestTrad && highestTrad.rankNum > spellDC.rankNum) {
    spellDC.rankNum = highestTrad.rankNum;
    spellDC.source = highestTrad.source;
  }

  const finalize = (obj, fallbackMinRank = 0) => {
    const effRank = Math.max(fallbackMinRank, obj.rankNum);
    return {
      rankNum: obj.rankNum,
      effectiveRankNum: effRank,
      rankCode: RANK_NUM_TO_CODE[obj.rankNum] || "U",
      rankLabel: RANK_NUM_TO_LABEL[obj.rankNum] || "Untrained",
      effectiveRankCode: RANK_NUM_TO_CODE[effRank] || "U",
      effectiveRankLabel: RANK_NUM_TO_LABEL[effRank] || "Untrained",
      profBonus: obj.rankNum > 0 ? obj.rankNum * 2 + level : 0,
      effectiveProfBonus: effRank > 0 ? effRank * 2 + level : 0,
      source: obj.source
    };
  };

  const trainedTraditionNames = TRADITION_DEFS.filter(
    (t) => traditions[t.key].rankNum > 0
  ).map((t) => t.label);

  return {
    spellAttack: finalize(spellAttack, 0),
    spellDC: finalize(spellDC, 0),
    classDC: finalize(classDC, 1),
    traditions,
    traditionList: TRADITION_DEFS.map((t) => traditions[t.key]),
    trainedTraditionNames,
    primaryTradition: highestTrad
  };
}

/**
 * Resolves the spellcasting proficiency entry for a specific spell tradition
 * (e.g., "Arcanima", "Conjury", "Thaumaturgy", "Blue", "Bard Song").
 * Returns Untrained (rankNum 0, profBonus 0) if the character is untrained in that school.
 */
export function getSpellProficiencyForTradition(traditionName = "", spellProfs = null) {
  const low = String(traditionName || "").trim().toLowerCase();
  const mapKey =
    low === "arcanima" || low === "arcane"
      ? "arcanima"
      : low === "conjury" || low === "divine" || low === "primal"
      ? "conjury"
      : low === "thaumaturgy"
      ? "thaumaturgy"
      : low === "blue" || low === "blue magic"
      ? "blue"
      : low === "bard song" || low === "bard-song" || low === "occult"
      ? "bard-song"
      : null;

  if (mapKey && spellProfs?.traditions?.[mapKey]) {
    return spellProfs.traditions[mapKey];
  }
  return {
    key: mapKey || "unknown",
    label: traditionName || "Unknown",
    rankNum: 0,
    rankCode: "U",
    rankLabel: "Untrained",
    profBonus: 0,
    source: "Untrained",
    upgradedByFeat: false
  };
}

/**
 * Computes Untrained Improvisation bonus to Untrained skill checks.
 * Per PF2e Remaster (Player Core pg. 264):
 * - Level 1–4: level - 2 (minimum 0)
 * - Level 5–6: level - 1
 * - Level 7+:  full level
 */
export function computeUntrainedImprovisationStats(character = {}) {
  const active = hasActiveFeat(character?.selectedFeats, "untrained-improvisation");
  const level = Number(character?.level) || 1;
  if (!active) {
    return { active: false, bonus: 0, formulaLabel: "" };
  }
  if (level >= 7) {
    return {
      active: true,
      bonus: level,
      formulaLabel: `Full Level (+${level})`
    };
  }
  if (level >= 5) {
    return {
      active: true,
      bonus: Math.max(0, level - 1),
      formulaLabel: `Level - 1 (+${Math.max(0, level - 1)})`
    };
  }
  return {
    active: true,
    bonus: Math.max(0, level - 2),
    formulaLabel: `Level - 2 (+${Math.max(0, level - 2)})`
  };
}

/**
 * Computes Diehard dying threshold (4 normally, 5 with Diehard).
 */
export function getDiehardInfo(character = {}) {
  const active = hasActiveFeat(character?.selectedFeats, "diehard");
  return {
    active,
    maxDying: active ? 5 : 4
  };
}

/**
 * Checks if Shield Block general feat is active.
 */
export function hasShieldBlockFeat(character = {}) {
  return hasActiveFeat(character?.selectedFeats, "shield-block");
}

/**
 * Checks if Pet general feat is active.
 */
export function hasPetFeat(character = {}) {
  return hasActiveFeat(character?.selectedFeats, "pet");
}

/**
 * Computes Invested Magic Item limit (10 base, +2 with Incredible Investiture = 12)
 * with buff badges and clickable breakdown rows.
 */
export function computeInvestitureStats(character = {}) {
  const baseLimit = 10;
  const hasIncredible = hasActiveFeat(
    character?.selectedFeats,
    "incredible-investiture"
  );
  const bonus = hasIncredible ? 2 : 0;
  const maxInvested = baseLimit + bonus;

  const steps = [
    {
      source: "Base Invested Limit",
      note: "Standard limit on invested magic items",
      bonusType: "Base",
      delta: baseLimit,
      displayChange: `${baseLimit}`
    }
  ];

  const activeBadges = [];
  if (hasIncredible) {
    steps.push({
      source: "Incredible Investiture",
      note: "General Feat (Lv 11): increases invested item limit from 10 to 12",
      bonusType: "Feat",
      delta: 2,
      displayChange: "+2"
    });
    activeBadges.push({
      label: "+2 Max (Incredible Investiture)",
      type: "feat",
      source: "Incredible Investiture"
    });
  }

  let running = 0;
  const breakdown = steps.map((step) => {
    running += step.delta;
    return {
      ...step,
      runningTotal: `${running} items`
    };
  });

  return {
    baseLimit,
    bonus,
    maxInvested,
    activeBadges,
    breakdown
  };
}

/**
 * Returns the Adopted Ancestry id (if the character took Adopted Ancestry and
 * picked a secondary ancestry in its indented sub-choice).
 */
export function getAdoptedAncestryId(character = {}) {
  const entries = getActiveFeatEntries(
    character?.selectedFeats,
    "adopted-ancestry"
  );
  for (const [slotKey] of entries) {
    const sub = character?.featSubChoices?.[slotKey]?.adoptedAncestry;
    if (sub) {
      return typeof sub === "object" ? sub.id : String(sub);
    }
  }
  return null;
}

/**
 * Returns all bonus 1st-level Ancestry Feats selected via Ancestral Paragon.
 */
export function getAncestralParagonFeats(character = {}) {
  const entries = getActiveFeatEntries(
    character?.selectedFeats,
    "ancestral-paragon"
  );
  const feats = [];
  for (const [slotKey] of entries) {
    const sub = character?.featSubChoices?.[slotKey]?.paragonFeat;
    if (sub && typeof sub === "object") {
      feats.push({
        ...sub,
        grantedBy: "Ancestral Paragon",
        parentSlotKey: slotKey
      });
    }
  }
  return feats;
}

const BONUS_FEAT_SUBCHOICE_KEYS = new Set([
  "bonusClassFeat",
  "exploredSubclassFeat",
  "bonusGeneralFeat",
  "bonusDedicationFeat",
  "bonusSkillFeat1",
  "bonusSkillFeat2",
  "paragonFeat"
]);

/**
 * Returns ALL bonus feats selected via Heritage or Feat indented sub-choices
 * (e.g. Hume -> 1st-level General Feat, Natural Ambition -> 1st-level Class Feat,
 * Order Explorer / Style Explorer -> 1st-level alternate subclass feat,
 * General Training -> 1st-level General Feat, Multitalented -> 2nd-level Dedication,
 * Ancestral Paragon -> 1st-level Ancestry Feat, Tool Training -> 2 Skill Feats).
 */
export function getSubChoiceBonusFeats(character = {}) {
  const charLevel = Number(character?.level) || 1;
  const results = [];
  for (const [parentKey, subMap] of Object.entries(character?.featSubChoices || {})) {
    if (!subMap || typeof subMap !== "object") continue;
    const lvlMatch = String(parentKey).match(/(\d+)$/);
    const slotLvl = lvlMatch ? Number(lvlMatch[1]) : 1;
    if (parentKey !== "heritage" && slotLvl > charLevel) continue;

    // Ensure the parent slot still has a feat (or is heritage)
    const parentFeat =
      parentKey === "heritage" ? { name: "Heritage" } : character?.selectedFeats?.[parentKey];
    if (!parentFeat) continue;

    for (const [subKey, subVal] of Object.entries(subMap)) {
      if (!BONUS_FEAT_SUBCHOICE_KEYS.has(subKey)) continue;
      if (!subVal || typeof subVal !== "object" || !subVal.name) continue;
      results.push({
        ...subVal,
        slotKey: `subfeat__${parentKey}__${subKey}`,
        slotLevel: slotLvl,
        pickerMode:
          subKey === "bonusClassFeat" || subKey === "exploredSubclassFeat"
            ? "class-feat"
            : subKey === "bonusGeneralFeat"
            ? "general-feat"
            : subKey === "bonusSkillFeat1" || subKey === "bonusSkillFeat2"
            ? "skill-feat"
            : subKey === "paragonFeat"
            ? "ancestry-feat"
            : "class-feat",
        grantedBy: parentFeat.name || "Bonus Choice",
        parentSlotKey: parentKey
      });
    }
  }
  return results;
}

/**
 * Quick-reference summaries for situational / passive General Feats that belong
 * in the dedicated Notes tab's "Situational & Feat Notes" section.
 */
const SITUATIONAL_GENERAL_SUMMARIES = {
  "breath-control": "Hold your breath 25× longer; +1 circumstance bonus to saves vs. inhaled threats (gain success on critical failure).",
  "fast-recovery": "Regain 2× HP from rest (CON × 2 × level); improve recovery from diseases, poisons, and drained.",
  "feather-step": "You can Step into difficult terrain.",
  ride: "Automatically succeed at Command an Animal to make your mount move; mount moves on your command without a Nature check.",
  "robust-health": "+level bonus to HP healed by Treat Wounds / Battle Medicine; immune to Battle Medicine for only 1 hour instead of 1 day.",
  "thorough-search": "Spend twice as long Searching to gain a +2 circumstance bonus to Perception checks to find hidden things.",
  "keen-follower": "Gain +2 circumstance bonus when Following the Expert (+3 if ally is Master, +4 if Legendary).",
  "numb-to-death": "First time each day you regain HP while dying, gain extra HP equal to your level; reduce dying recovery DC.",
  "incredible-scout": "When using the Scout exploration activity, grant allies a +2 circumstance bonus to initiative (instead of +1).",
  "true-perception": "Constantly gain the effects of a 6th-rank Truesight spell using your Perception modifier.",
  "prescient-planner": "Produce a piece of common adventuring gear you 'packed earlier' once you pay its cost.",
  "prescient-consumable": "Use Prescient Planner to also procure common consumable items.",
  "expeditious-search": "Search areas in half the normal time.",
  "pick-up-the-pace": "Allies Hustling with you can Hustle for 20 minutes longer.",
  "caravan-leader": "Allies Hustling with you can Hustle for twice as long.",
  skitter: "Crawl up to half your Speed.",
  supertaster: "Detect poisons or abnormalities in food and drink with a secret Perception check.",
  "a-home-in-every-port": "Find free comfortable lodging in towns and villages you've visited.",
  "improvised-repair": "3-action activity to hastily patch a broken item so it's usable until it takes damage again.",
  "hireling-manager": "Your hirelings gain a +2 circumstance bonus to skill checks.",
  "different-worlds": "Maintain a second identity with a different name, history, and background.",
  "steel-your-resolve": "1-action: spend 1 Resolve Point to regain half your max Stamina Points.",
  bloodsense: "Imprecise bloodsense (30 ft) to detect living bleeding creatures.",
  "sanguine-tenacity": "Permanent regenerative resilience tied to your blood.",
  toughness: "Recovery check DC reduced by 1 (DC 9 + dying value instead of 10 + dying value).",
  diehard: "You die at Dying 5 instead of Dying 4."
};

// Pure stat-only feats that are fully represented on sheet numbers (unless they also have a situational note above)
const PURE_STAT_ONLY_IDS = new Set([
  "fleet",
  "incredible-initiative",
  "canny-acumen",
  "armor-proficiency",
  "weapon-proficiency",
  "untrained-improvisation",
  "adopted-ancestry",
  "ancestral-paragon",
  "shield-block",
  "pet",
  "incredible-investiture"
]);

/**
 * Collects all active feats that provide situational bonuses, passive rules,
 * or reminders for the Notes tab's "Feat Notes" section.
 */
export function getSituationalFeatNotes(character = {}) {
  const notes = [];
  const seen = new Set();

  for (const [, feat] of Object.entries(character?.selectedFeats || {})) {
    if (!feat || typeof feat !== "object") continue;
    const id = String(feat.id || "").trim().toLowerCase();
    if (!id || seen.has(id)) continue;

    // Skip skill increase placeholders
    if (feat.pickerMode === "skill-increase" || id.startsWith("skill-inc")) {
      continue;
    }

    const customSummary = SITUATIONAL_GENERAL_SUMMARIES[id];
    const isGeneralOrSkill =
      feat.pickerMode === "general-feat" ||
      feat.pickerMode === "skill-feat" ||
      (feat.traits || []).some((t) =>
        ["general", "skill"].includes(String(t).toLowerCase())
      );

    if (customSummary) {
      seen.add(id);
      notes.push({
        id,
        name: feat.name,
        level: feat.level ?? 1,
        traits: feat.traits || [],
        actionCost: feat.actionCost || "passive",
        quickSummary: customSummary,
        description: feat.description || customSummary
      });
    } else if (isGeneralOrSkill && !PURE_STAT_ONLY_IDS.has(id)) {
      seen.add(id);
      const firstSentence = String(feat.description || "")
        .split(/(?<=[.!?])\s+/)[0]
        ?.slice(0, 180);
      notes.push({
        id,
        name: feat.name,
        level: feat.level ?? 1,
        traits: feat.traits || [],
        actionCost: feat.actionCost || "passive",
        quickSummary: firstSentence || "Situational feat ability.",
        description: feat.description || ""
      });
    }
  }

  return notes.sort((a, b) => (a.level - b.level) || a.name.localeCompare(b.name));
}

/**
 * Returns active Class Archetype adjustments when Primal Fist Dedication (Monk)
 * or Seiken Saint Dedication (Sword Saint) has been taken on the build.
 */
export function getActiveClassArchetypeAdjustments(character = {}, activeClass = null) {
  const level = Number(character?.level) || 1;
  const clsId = String(activeClass?.id || character?.classId || "").toLowerCase();

  let hasPrimalFist = false;
  let hasSeikenSaint = false;

  for (const [slotKey, feat] of Object.entries(character?.selectedFeats || {})) {
    if (!feat || typeof feat !== "object") continue;
    const m = String(slotKey).match(/(\d+)$/);
    const slotLvl = m ? Number(m[1]) : Number(feat.level) || 1;
    // Class archetypes alter level 1 features retroactively once chosen at Lv 2
    if (slotLvl > Math.max(2, level)) continue;
    const nm = String(feat.name || "").trim().toLowerCase();
    const fid = String(feat.id || "").trim().toLowerCase();
    if (nm === "primal fist dedication" || fid === "primal-fist-dedication") {
      hasPrimalFist = true;
    }
    if (nm === "seiken saint dedication" || fid === "seiken-saint-dedication") {
      hasSeikenSaint = true;
    }
  }

  return {
    hasPrimalFist: hasPrimalFist && (!clsId || clsId === "monk"),
    hasSeikenSaint: hasSeikenSaint && (!clsId || clsId === "sword-saint"),
    noLevel1ClassFeat: hasPrimalFist && (!clsId || clsId === "monk"),
    noIncredibleMovement: hasPrimalFist && (!clsId || clsId === "monk"),
    skillTrainingDelta: hasPrimalFist && (!clsId || clsId === "monk") ? -2 : 0,
    seikenStyleActive: hasSeikenSaint && (!clsId || clsId === "sword-saint"),
    seikenGrantsConjury: hasSeikenSaint && (!clsId || clsId === "sword-saint")
  };
}

/**
 * Extracts saving throw proficiency rank upgrades from a rules description string,
 * carefully ignoring pet/machine-only lines ("its proficiency rank...").
 */
function parseSaveRankUpgradesFromText(text = "", saveKey = "") {
  const raw = String(text || "");
  if (!raw || !saveKey) return 0;

  let best = 0;
  const sentences = raw.split(/(?<=[.!?\n])\s+/);
  for (const sent of sentences) {
    const lower = sent.toLowerCase();
    if (!lower.includes(saveKey) && !lower.includes("all saving throws") && !lower.includes("all saves")) {
      continue;
    }
    // Skip lines that ONLY describe a companion/machine/familiar save upgrade without "your"
    if (
      /\bits\s+proficiency\s+rank/i.test(lower) &&
      !/\byour\b/i.test(lower)
    ) {
      continue;
    }

    const rankWordToNum = {
      trained: 1,
      expert: 2,
      master: 3,
      legendary: 4
    };

    // Pattern A: "Your [and your Avatar's/Beast's] proficiency rank[s] for [Perception and] <Save> saves [and ...] increase[s] to <Rank>"
    const mA = lower.match(
      new RegExp(
        `your\\b[^.]*?proficiency\\s+ranks?\\s+(?:for|in)\\s+[^.]*?\\b${saveKey}\\s+saves?[^.]*?(?:increases?|becomes?)\\s+to\\s+(trained|expert|master|legendary)\\b`,
        "i"
      )
    );
    if (mA) {
      best = Math.max(best, rankWordToNum[mA[1].toLowerCase()] || 0);
    }

    // Pattern B: "you have/gain/become <Rank> proficiency in <Save> saves"
    const mB = lower.match(
      new RegExp(
        `\\b(?:have|gain|become)\\s+(trained|expert|master|legendary)(?:\\s+proficiency)?\\s+(?:in|with)\\s+[^.]*?\\b${saveKey}\\s+saves?\\b`,
        "i"
      )
    );
    if (mB) {
      best = Math.max(best, rankWordToNum[mB[1].toLowerCase()] || 0);
    }

    // Pattern C: "<Save> [saves|saving throw proficiency] increases/becomes [to] <Rank>"
    const mC = lower.match(
      new RegExp(
        `\\b${saveKey}\\s+(?:saves?|saving\\s+throws?|saving\\s+throw\\s+proficiency)?\\s*(?:increases?\\s+to|becomes?)\\s+(trained|expert|master|legendary)\\b`,
        "i"
      )
    );
    if (mC) {
      best = Math.max(best, rankWordToNum[mC[1].toLowerCase()] || 0);
    }

    // Pattern D: "all saving throws / all saves become/increase to <Rank>"
    const mD = lower.match(
      /\ball\s+(?:saving\s+throws|saves)\s+(?:becomes?|increases?\s+to)\s+(trained|expert|master|legendary)\b/i
    );
    if (mD) {
      best = Math.max(best, rankWordToNum[mD[1].toLowerCase()] || 0);
    }
  }
  return best;
}

/**
 * Detects saving-throw degree-of-success upgrade clauses for a given save
 * ("fortitude" | "reflex" | "will"), e.g.:
 *  - Resolve / Juggernaut / Evasion / Twinned Resolve: Success -> Critical Success
 *  - Greater Resolve / Improved Evasion / Unshakable Juggernaut: Crit Fail -> Failure & Failure -> Half Damage
 */
function parseSaveDegreeUpgradesFromText(text, saveKey) {
  const result = {
    hasSuccessToCrit: false,
    hasCritFailToFail: false,
    hasFailHalfDamage: false
  };
  if (!text) return result;
  const sentences = String(text)
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/);

  const actor = "(?:you|you\\s+or\\s+your\\s+avatar)";
  const savePhrase = `(?:a|an|the)?\\s*${saveKey}\\s+sav(?:e|ing\\s+throw)`;
  const s2cRe = new RegExp(
    `(?:when|if)\\s+${actor}\\s+rolls?\\s+a\\s+success\\s+(?:on|at)\\s+${savePhrase}[^.]{0,65}critical\\s+success\\s+instead`,
    "i"
  );
  const cf2fRe = new RegExp(
    `(?:when|if)\\s+${actor}\\s+rolls?\\s+a\\s+critical\\s+failure\\s+(?:on|at)\\s+${savePhrase}[^.]{0,65}failure\\s+instead`,
    "i"
  );
  const fHalfRe = new RegExp(
    `(?:when|if)\\s+${actor}\\s+(?:rolls?\\s+a\\s+failure\\s+(?:on|at)|fails?)\\s+${savePhrase}[^.]{0,110}\\bhal(?:f|ve)\\b`,
    "i"
  );

  let conditionNote = "";
  for (const raw of sentences) {
    const lower = raw.toLowerCase();
    if (!lower.includes(saveKey)) continue;
    if (s2cRe.test(lower)) {
      result.hasSuccessToCrit = true;
      const condM = lower.match(
        new RegExp(`${savePhrase}\\s+against\\s+(?:a|an)?\\s*([a-z0-9\\s-]{2,28}?)\\s*(?:effect|spell|trap|hazard)?(?:,|\\s+you)`, "i")
      );
      if (condM && condM[1] && !/damaging|deals damage/i.test(condM[1])) {
        conditionNote = condM[1].trim();
      }
    }
    if (cf2fRe.test(lower)) result.hasCritFailToFail = true;
    if (fHalfRe.test(lower)) result.hasFailHalfDamage = true;
  }
  if (conditionNote) result.conditionNote = conditionNote;
  return result;
}

/**
 * Computes Fortitude, Reflex, and Will saving throw proficiency ranks AND
 * degree-of-success upgrades (e.g. Resolve, Twinned Resolve, Juggernaut,
 * Evasion, Path to Perfection) across ALL 38 FF2E classes:
 *  - Initial class proficiencies
 *  - All level-gated `grantedFeatures` (e.g., Reflex Expertise at Lv 5,
 *    Magical Fortitude at Lv 9, Resolve at Lv 11, Juggernaut, Evasion, etc.)
 *  - Subclass level-gated abilities & milestone clauses (e.g., Celebrant's Truth,
 *    Healer Connection Stages)
 *  - Monk Path to Perfection (Lv 7, 11, 15)
 *  - Canny Acumen general feat (Expert Lv 1–16, Master Lv 17+)
 */
export function computeSavingThrowProficiencies(
  character = {},
  activeClass = null,
  activeSubclass = null
) {
  const level = Number(character?.level) || 1;
  const classObj = activeClass || character?.activeClass || null;
  const subObj = activeSubclass || null;

  const computeOne = (saveKey) => {
    const candidateSources = [
      character?.saveProficiencies?.[saveKey],
      character?.savingThrowRanks?.[saveKey],
      character?.saveRanks?.[saveKey],
      character?.proficiencies?.[saveKey],
      classObj?.initialProficiencies?.[saveKey],
      classObj?.savingThrows?.[saveKey],
      classObj?.saves?.[saveKey],
      classObj?.saveProficiencies?.[saveKey],
      classObj?.proficiencies?.[saveKey]
    ];

    let baseRank = 0;
    let source = classObj?.name ? `${classObj.name} Base` : "Base";
    for (const raw of candidateSources) {
      const r = rankTokenToNum(raw);
      if (r > baseRank) baseRank = r;
    }

    const saveUpgrades = [];
    const seenUpgradeKeys = new Set();
    const pushUpgrade = (entry) => {
      if (
        !entry.hasSuccessToCrit &&
        !entry.hasCritFailToFail &&
        !entry.hasFailHalfDamage
      ) {
        return;
      }
      const key = `${String(entry.name || "").trim().toLowerCase()}|${entry.level || 1}`;
      if (seenUpgradeKeys.has(key)) return;
      seenUpgradeKeys.add(key);
      saveUpgrades.push(entry);
    };

    // Scan class grantedFeatures (and legacy classFeatures fallback) up to active level
    const featureLists = [
      ...(Array.isArray(classObj?.grantedFeatures) ? classObj.grantedFeatures : []),
      ...(Array.isArray(classObj?.classFeatures) ? classObj.classFeatures : [])
    ];

    for (const feat of featureLists) {
      if (!feat) continue;
      const featLvl = Number(feat.level) || 1;
      if (featLvl > level) continue;
      // Skip Celebrant's Truth lump description at Lv 1 (handled by subclass stage milestones below)
      const featNameLower = String(feat.name || "").trim().toLowerCase();
      if (featNameLower === "celebrant’s truth" || featNameLower === "celebrant's truth") {
        continue;
      }
      const fullText = `${feat.name || ""}. ${feat.description || ""}`;
      const parsed = parseSaveRankUpgradesFromText(fullText, saveKey);
      if (parsed > baseRank) {
        baseRank = parsed;
        source = `${feat.name} (Lv ${featLvl})`;
      }
      const deg = parseSaveDegreeUpgradesFromText(feat.description || "", saveKey);
      pushUpgrade({
        name: feat.name || "Class Feature",
        level: featLvl,
        source: `${classObj?.name || "Class"} Feature (Lv ${featLvl})`,
        description: feat.description || "",
        ...deg
      });
    }

    // Scan subclass structured abilities up to active level
    if (subObj && Array.isArray(subObj.abilities)) {
      for (const ab of subObj.abilities) {
        if (!ab) continue;
        const abLvl = Number(ab.level) || 1;
        if (abLvl > level) continue;
        const parsed = parseSaveRankUpgradesFromText(
          `${ab.name || ""}. ${ab.description || ""}`,
          saveKey
        );
        if (parsed > baseRank) {
          baseRank = parsed;
          source = `${ab.name} (Lv ${abLvl})`;
        }
        const deg = parseSaveDegreeUpgradesFromText(ab.description || "", saveKey);
        pushUpgrade({
          name: ab.name || subObj.name || "Subclass Ability",
          level: abLvl,
          source: `${subObj.name || "Subclass"} (Lv ${abLvl})`,
          description: ab.description || "",
          ...deg
        });
      }
    }

    // Scan subclass description for level-tagged milestone clauses like "Third Truth (5th): ..." or "Second Stage (3rd) ..."
    if (subObj && subObj.description) {
      const lines = String(subObj.description).split(/\n+/);
      for (const line of lines) {
        const lvlMatch = line.match(/\((\d+)(?:st|nd|rd|th)\)/i);
        const lineLvl = lvlMatch ? Number(lvlMatch[1]) : 1;
        if (lineLvl > level) continue;
        const parsed = parseSaveRankUpgradesFromText(line, saveKey);
        if (parsed > baseRank) {
          baseRank = parsed;
          source = `${subObj.name} (Lv ${lineLvl})`;
        }
        const deg = parseSaveDegreeUpgradesFromText(line, saveKey);
        pushUpgrade({
          name: `${subObj.name} (Lv ${lineLvl})`,
          level: lineLvl,
          source: `${subObj.name} (Lv ${lineLvl})`,
          description: line.trim(),
          ...deg
        });
      }
    }

    // Celebrant's Truth saving throw progression & Success -> Critical Success upgrades
    const clsIdLow = String(classObj?.id || "").toLowerCase();
    if (clsIdLow === "celebrant") {
      const truth = resolveCelebrantTruth(character, classObj, subObj);
      if (truth === "knights-truth") {
        if (saveKey === "fortitude") {
          if (level >= 15) {
            if (3 > baseRank) {
              baseRank = 3;
              source = "Knight's Truth (15th)";
            }
            pushUpgrade({
              name: "Eighth Truth — Knight's Truth",
              level: 15,
              source: "Celebrant Feature (Lv 15)",
              description:
                "Your proficiency rank for Fortitude saves increases to master. When you roll a success on a Fortitude save, you get a critical success instead.",
              hasSuccessToCrit: true,
              hasCritFailToFail: false,
              hasFailHalfDamage: false
            });
          } else if (2 > baseRank) {
            baseRank = 2;
            source = "Knight's Truth (1st)";
          }
        } else if (saveKey === "reflex" && level >= 5 && 2 > baseRank) {
          baseRank = 2;
          source = "Knight's Truth (5th)";
        }
      } else {
        if (saveKey === "fortitude" && level >= 5 && 2 > baseRank) {
          baseRank = 2;
          source = "Cleric's Truth (5th)";
        } else if (saveKey === "reflex" && level >= 9 && 2 > baseRank) {
          baseRank = 2;
          source = "Cleric's Truth (9th)";
        } else if (saveKey === "will" && level >= 17) {
          if (3 > baseRank) {
            baseRank = 3;
            source = "Cleric's Truth (17th)";
          }
          pushUpgrade({
            name: "Ninth Truth — Cleric's Truth",
            level: 17,
            source: "Celebrant Feature (Lv 17)",
            description:
              "Your proficiency rank for Will saves increases to master. When you roll a success at a Will save, you get a critical success instead.",
            hasSuccessToCrit: true,
            hasCritFailToFail: false,
            hasFailHalfDamage: false
          });
        }
      }
    }

    // Disciple Gifted Defenses (Lv 7 -> 1st preferred save Master, Lv 11 -> 2nd Master, Lv 15 -> 1st Legendary)
    if (clsIdLow === "disciple" && level >= 7) {
      const primarySave = String(
        character?.disciplePrimarySave ||
          character?.selectedFeats?.["class-choice-disciple-save-7"]?.id ||
          character?.selectedFeats?.["class-choice-disciple-save-7"]?.name ||
          "fortitude"
      )
        .trim()
        .toLowerCase();
      const rawSecondary = String(
        character?.discipleSecondarySave ||
          character?.selectedFeats?.["class-choice-disciple-save-11"]?.id ||
          character?.selectedFeats?.["class-choice-disciple-save-11"]?.name ||
          (primarySave === "will" ? "fortitude" : "will")
      )
        .trim()
        .toLowerCase();
      if (saveKey === primarySave) {
        const targetR = level >= 15 ? 4 : 3;
        if (targetR > baseRank) {
          baseRank = targetR;
          source =
            level >= 15
              ? "Greater Gifted Defenses (Lv 15)"
              : "Gifted Defenses (Lv 7)";
        }
      } else if (level >= 11 && saveKey === rawSecondary) {
        if (3 > baseRank) {
          baseRank = 3;
          source = "Improved Gifted Defenses (Lv 11)";
        }
      }
    }

    // Monk Path to Perfection (Lv 7 -> Master + S->CS, Lv 11 -> Master + S->CS, Lv 15 -> Legendary + CF->F & Fail->Half)
    const isMonkClass = clsIdLow === "monk";
    const chosenPerfectionSaves = [];
    if (isMonkClass) {
      if (level >= 7 && character?.perfectionSave) {
        chosenPerfectionSaves.push({ lvl: 7, key: String(character.perfectionSave).trim().toLowerCase() });
      }
      if (level >= 11 && character?.secondPerfectionSave) {
        chosenPerfectionSaves.push({ lvl: 11, key: String(character.secondPerfectionSave).trim().toLowerCase() });
      }
      if (level >= 15 && character?.thirdPerfectionSave) {
        chosenPerfectionSaves.push({ lvl: 15, key: String(character.thirdPerfectionSave).trim().toLowerCase() });
      }
      if (Array.isArray(character?.pathToPerfectionSaves)) {
        for (const rawS of character.pathToPerfectionSaves) {
          if (rawS) chosenPerfectionSaves.push({ lvl: level, key: String(rawS).trim().toLowerCase() });
        }
      }
    }
    const perfMatches = chosenPerfectionSaves.filter((p) => p.key === saveKey);
    if (perfMatches.length > 0) {
      const isThird = level >= 15 && (perfMatches.length >= 2 || baseRank >= 3);
      const targetPerfRank = isThird ? 4 : 3;
      if (targetPerfRank > baseRank) {
        baseRank = targetPerfRank;
        source = isThird ? "Third Path to Perfection (Lv 15)" : "Path to Perfection";
      }
      const savePretty = saveKey.charAt(0).toUpperCase() + saveKey.slice(1);
      if (isThird) {
        pushUpgrade({
          name: "Third Path to Perfection",
          level: 15,
          source: "Monk Feature (Lv 15)",
          description: `Your proficiency rank for ${savePretty} saves increases to legendary. When you roll a success on a ${savePretty} save, you get a critical success instead. When you roll a critical failure on a ${savePretty} save, you get a failure instead. When you fail a ${savePretty} save against a damaging effect, you take half damage.`,
          hasSuccessToCrit: true,
          hasCritFailToFail: true,
          hasFailHalfDamage: true
        });
      } else {
        const matchLvl = perfMatches[0]?.lvl || 7;
        pushUpgrade({
          name: matchLvl === 11 ? "Second Path to Perfection" : "Path to Perfection",
          level: matchLvl,
          source: `Monk Feature (Lv ${matchLvl})`,
          description: `Your proficiency rank for ${savePretty} saves increases to master. When you roll a success on a ${savePretty} save, you get a critical success instead.`,
          hasSuccessToCrit: true,
          hasCritFailToFail: false,
          hasFailHalfDamage: false
        });
      }
    }

    // Scan selected feats (up to active level) for explicit permanent save degree upgrades
    for (const [slotKey, val] of Object.entries(character?.selectedFeats || {})) {
      if (!val || typeof val !== "object" || !val.description) continue;
      const m = String(slotKey).match(/(\d+)$/);
      const slotLvl = m ? Number(m[1]) : Number(val.level) || 1;
      if (slotLvl > level) continue;
      const deg = parseSaveDegreeUpgradesFromText(val.description, saveKey);
      pushUpgrade({
        name: val.name || "Feat",
        level: slotLvl,
        source: `Selected Feat (Lv ${slotLvl})`,
        description: val.description,
        ...deg
      });
    }

    // Canny Acumen general feat
    const cannyInfo = getCannyAcumenInfo(saveKey, character);
    const cannyUpgraded = cannyInfo.applied && cannyInfo.rankNum > baseRank;
    const bestRank = Math.max(baseRank, cannyInfo.rankNum);
    if (cannyUpgraded) {
      source = cannyInfo.source || "Canny Acumen";
    }

    const hasSuccessToCrit = saveUpgrades.some((u) => u.hasSuccessToCrit);
    const hasCritFailToFail = saveUpgrades.some((u) => u.hasCritFailToFail);
    const hasFailHalfDamage = saveUpgrades.some((u) => u.hasFailHalfDamage);

    return {
      rankNum: bestRank,
      rankCode: RANK_NUM_TO_CODE[bestRank] || "U",
      rankLabel: RANK_NUM_TO_LABEL[bestRank] || "Untrained",
      source,
      cannyUpgraded,
      saveUpgrades,
      hasSuccessToCrit,
      hasCritFailToFail,
      hasFailHalfDamage
    };
  };

  return {
    fortitude: computeOne("fortitude"),
    reflex: computeOne("reflex"),
    will: computeOne("will")
  };
}


