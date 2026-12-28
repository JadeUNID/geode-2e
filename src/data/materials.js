/**
 * materials.js
 * ---------------------------------------------------------------------------
 * Official PF2E Remaster / Archives of Nethys data & helpers for:
 *  1. Armor Specialization Effects (by Armor Group + Armor Potency Rune)
 *  2. Precious Materials for Weapons & Armor (grades, Bulk-based Gil pricing,
 *     armor/weapon material-compatibility checks, and live stat adjustments)
 *
 * Currency note: 1 gp = 10 Gil, 1 sp = 1 Gil, 1 cp = 0.1 Gil.
 * ---------------------------------------------------------------------------
 */

// ===========================================================================
// 1. PF2E ARMOR SPECIALIZATION EFFECTS (Archives of Nethys / Player Core)
// ===========================================================================
export const ARMOR_SPECIALIZATION_BY_GROUP = {
  plate: {
    group: "Plate",
    summary: (potency, isHeavy) =>
      `Gain resistance to slashing damage equal to ${(isHeavy ? 2 : 1) + potency} (${
        isHeavy ? "2" : "1"
      } + armor potency ${potency}).`,
    resistance: (potency, isHeavy) => ({
      type: "Slashing",
      value: (isHeavy ? 2 : 1) + potency
    })
  },
  chain: {
    group: "Chain",
    summary: (potency, isHeavy) =>
      `The armor fills in weak points against devastating blows: reduce the extra damage from critical hits by ${
        (isHeavy ? 6 : 4) + potency
      } (${isHeavy ? "6" : "4"} + armor potency ${potency}).`,
    resistance: () => null
  },
  composite: {
    group: "Composite",
    summary: (potency, isHeavy) =>
      `Gain resistance to piercing damage equal to ${(isHeavy ? 2 : 1) + potency} (${
        isHeavy ? "2" : "1"
      } + armor potency ${potency}).`,
    resistance: (potency, isHeavy) => ({
      type: "Piercing",
      value: (isHeavy ? 2 : 1) + potency
    })
  },
  leather: {
    group: "Leather",
    summary: (potency, isHeavy) =>
      `Gain resistance to bludgeoning damage equal to ${(isHeavy ? 2 : 1) + potency} (${
        isHeavy ? "2" : "1"
      } + armor potency ${potency}).`,
    resistance: (potency, isHeavy) => ({
      type: "Bludgeoning",
      value: (isHeavy ? 2 : 1) + potency
    })
  },
  wood: {
    group: "Wood",
    summary: (potency, isHeavy) =>
      `Gain resistance to piercing damage equal to ${(isHeavy ? 2 : 1) + potency} (${
        isHeavy ? "2" : "1"
      } + armor potency ${potency}), and you don't take extra damage from wooden splinters.`,
    resistance: (potency, isHeavy) => ({
      type: "Piercing",
      value: (isHeavy ? 2 : 1) + potency
    })
  },
  cloth: {
    group: "Cloth",
    summary: (potency) =>
      `Gain resistance to piercing damage equal to ${1 + potency} (1 + armor potency ${potency}).`,
    resistance: (potency) => ({
      type: "Piercing",
      value: 1 + potency
    })
  },
  skeletal: {
    group: "Skeletal",
    summary: (potency, isHeavy) =>
      `Gain resistance to slashing damage equal to ${(isHeavy ? 2 : 1) + potency} (${
        isHeavy ? "2" : "1"
      } + armor potency ${potency}).`,
    resistance: (potency, isHeavy) => ({
      type: "Slashing",
      value: (isHeavy ? 2 : 1) + potency
    })
  }
};

/**
 * Checks whether the character currently has Armor Specialization active for the
 * equipped armor category (light / medium / heavy) from their class features or feats.
 */
export function computeArmorSpecializationInfo(
  character = {},
  activeClass = null,
  equippedArmor = null
) {
  if (!equippedArmor || equippedArmor.id === "unarmored") return null;
  const cat = String(equippedArmor.category || "").trim().toLowerCase();
  if (cat === "unarmored") return null;

  const level = Number(character?.level) || 1;
  const groupKey = String(equippedArmor.group || "").trim().toLowerCase();
  const specDef = ARMOR_SPECIALIZATION_BY_GROUP[groupKey];
  if (!specDef) return null;

  // Scan active class grantedFeatures + selectedFeats for "armor specialization"
  let grantedBy = null;
  const allowedCats = new Set();

  const inspectSource = (name, desc) => {
    const txt = `${name || ""} ${desc || ""}`.toLowerCase();
    if (!txt.includes("armor specialization")) return;
    if (/medium\s+and\s+heavy\s+armor/i.test(txt)) {
      allowedCats.add("medium");
      allowedCats.add("heavy");
    } else if (/light,?\s+medium,?\s+and\s+heavy/i.test(txt)) {
      allowedCats.add("light");
      allowedCats.add("medium");
      allowedCats.add("heavy");
    } else if (/heavy\s+armor/i.test(txt)) {
      allowedCats.add("heavy");
    } else if (/medium\s+armor/i.test(txt)) {
      allowedCats.add("medium");
    } else if (/light\s+armor/i.test(txt)) {
      allowedCats.add("light");
    } else {
      // General "armor specialization effects" applies to all worn armor categories
      allowedCats.add("light");
      allowedCats.add("medium");
      allowedCats.add("heavy");
    }
    if (!grantedBy) grantedBy = name || "Class Feature";
  };

  for (const gf of activeClass?.grantedFeatures || []) {
    if ((Number(gf.level) || 1) <= level) {
      inspectSource(gf.name, gf.description);
    }
  }
  for (const [slotKey, feat] of Object.entries(character?.selectedFeats || {})) {
    if (!feat || typeof feat !== "object") continue;
    const m = String(slotKey).match(/lvl-(\d+)/i) || String(slotKey).match(/(\d+)$/);
    const slotLvl = Number(feat.slotLevel ?? (m ? m[1] : feat.level)) || 1;
    if (slotLvl <= level) {
      inspectSource(feat.name, feat.description);
    }
  }

  if (!grantedBy || !allowedCats.has(cat)) return null;

  // Determine active Armor Potency rune value (0..3)
  const armorUp = character?.armorUpgrades || {};
  const potId = String(armorUp.potencyId || "none").toLowerCase();
  const potency = potId.includes("3") ? 3 : potId.includes("2") ? 2 : potId.includes("1") ? 1 : 0;
  const isHeavy = cat === "heavy";

  return {
    group: specDef.group,
    potency,
    isHeavy,
    grantedBy,
    effectText: specDef.summary(potency, isHeavy),
    resistance: specDef.resistance(potency, isHeavy)
  };
}

// ===========================================================================
// 2. PF2E PRECIOUS MATERIALS (Weapons & Armor — Archives of Nethys)
// ===========================================================================
// Prices are stored in Gil (1 gp = 10 Gil): totalCost = baseGil + perBulkGil * bulk
export const PRECIOUS_MATERIALS = [
  {
    id: "cold-iron",
    name: "Cold Iron",
    category: "metal",
    compatibleArmorGroups: ["plate", "chain", "composite"],
    compatibleWeaponNote: "Metal weapons",
    grades: [
      {
        grade: "low",
        label: "Low-Grade",
        armorLevel: 5,
        weaponLevel: 2,
        armorBaseGil: 1400,
        armorPerBulkGil: 140,
        weaponBaseGil: 400,
        weaponPerBulkGil: 40
      },
      {
        grade: "standard",
        label: "Standard-Grade",
        armorLevel: 11,
        weaponLevel: 10,
        armorBaseGil: 12000,
        armorPerBulkGil: 1200,
        weaponBaseGil: 8800,
        weaponPerBulkGil: 880
      },
      {
        grade: "high",
        label: "High-Grade",
        armorLevel: 18,
        weaponLevel: 16,
        armorBaseGil: 200000,
        armorPerBulkGil: 20000,
        weaponBaseGil: 90000,
        weaponPerBulkGil: 9000
      }
    ],
    armorDescription:
      "Cold iron armor sickens certain creatures (such as demons and fey) that touch it, and counts as cold iron for magical interactions. Low-grade holds runes up to Lv 8; Standard-grade up to Lv 15; High-grade holds any runes.",
    weaponDescription:
      "Cold iron weapons trigger weaknesses of fey, demons, and other creatures vulnerable to cold iron. Low-grade holds runes up to Lv 8; Standard-grade up to Lv 15; High-grade holds any runes."
  },
  {
    id: "silver",
    name: "Silver",
    category: "metal",
    compatibleArmorGroups: ["plate", "chain", "composite"],
    compatibleWeaponNote: "Metal weapons",
    grades: [
      {
        grade: "low",
        label: "Low-Grade",
        armorLevel: 5,
        weaponLevel: 2,
        armorBaseGil: 1400,
        armorPerBulkGil: 140,
        weaponBaseGil: 400,
        weaponPerBulkGil: 40
      },
      {
        grade: "standard",
        label: "Standard-Grade",
        armorLevel: 11,
        weaponLevel: 10,
        armorBaseGil: 12000,
        armorPerBulkGil: 1200,
        weaponBaseGil: 8800,
        weaponPerBulkGil: 880
      },
      {
        grade: "high",
        label: "High-Grade",
        armorLevel: 18,
        weaponLevel: 16,
        armorBaseGil: 200000,
        armorPerBulkGil: 20000,
        weaponBaseGil: 90000,
        weaponPerBulkGil: 9000
      }
    ],
    armorDescription:
      "Silver armor gleams cleanly and harms devils, werecreatures, and other silver-weak foes that strike you with unarmed attacks. Low-grade holds runes up to Lv 8; Standard-grade up to Lv 15; High-grade holds any runes.",
    weaponDescription:
      "Silver weapons trigger weaknesses of devils, vampires, and werecreatures. Low-grade holds runes up to Lv 8; Standard-grade up to Lv 15; High-grade holds any runes."
  },
  {
    id: "dawnsilver",
    name: "Dawnsilver (Mithral)",
    category: "metal",
    compatibleArmorGroups: ["plate", "chain", "composite"],
    compatibleWeaponNote: "Metal weapons",
    reducesBulkBy: 1,
    armorCheckPenaltyDelta: -1,
    armorStrengthReqDelta: -2,
    armorSpeedPenaltyDelta: 5,
    grades: [
      {
        grade: "standard",
        label: "Standard-Grade",
        armorLevel: 12,
        weaponLevel: 11,
        armorBaseGil: 16000,
        armorPerBulkGil: 1600,
        weaponBaseGil: 14000,
        weaponPerBulkGil: 1400
      },
      {
        grade: "high",
        label: "High-Grade",
        armorLevel: 19,
        weaponLevel: 17,
        armorBaseGil: 320000,
        armorPerBulkGil: 32000,
        weaponBaseGil: 135000,
        weaponPerBulkGil: 13500
      }
    ],
    armorDescription:
      "Dawnsilver (formerly Mithral) is remarkably light and strong, and counts as silver for weaknesses. Dawnsilver armor is 1 Bulk lighter (minimum L), reduces its Check Penalty by 1 (minimum 0), reduces its Strength requirement by 2 (minimum 0), and reduces its Speed penalty by 5 feet (minimum 0).",
    weaponDescription:
      "Dawnsilver (formerly Mithral) weapons count as silver for weaknesses and are 1 Bulk lighter than normal (minimum L)."
  },
  {
    id: "adamantine",
    name: "Adamantine",
    category: "metal",
    compatibleArmorGroups: ["plate", "chain", "composite"],
    compatibleWeaponNote: "Metal weapons",
    grades: [
      {
        grade: "standard",
        label: "Standard-Grade",
        armorLevel: 12,
        weaponLevel: 11,
        armorBaseGil: 16000,
        armorPerBulkGil: 1600,
        weaponBaseGil: 14000,
        weaponPerBulkGil: 1400
      },
      {
        grade: "high",
        label: "High-Grade",
        armorLevel: 19,
        weaponLevel: 17,
        armorBaseGil: 320000,
        armorPerBulkGil: 32000,
        weaponBaseGil: 135000,
        weaponPerBulkGil: 13500
      }
    ],
    armorDescription:
      "Adamantine armor is extraordinarily resilient and resistant to damage. High-grade adamantine armor grants resistance 1 to physical damage from non-adamantine weapons (increased by Armor Specialization).",
    weaponDescription:
      "Adamantine weapons ignore half the Hardness of any object they Strike (if Hardness is less than the weapon's Hardness) and trigger adamantine weaknesses (such as golems and constructs)."
  },
  {
    id: "orichalcum",
    name: "Orichalcum",
    category: "metal",
    compatibleArmorGroups: ["plate", "chain", "composite"],
    compatibleWeaponNote: "Metal weapons",
    initiativeCircumstanceBonus: 1,
    grades: [
      {
        grade: "high",
        label: "High-Grade",
        armorLevel: 20,
        weaponLevel: 18,
        armorBaseGil: 550000,
        armorPerBulkGil: 55000,
        weaponBaseGil: 225000,
        weaponPerBulkGil: 22500
      }
    ],
    armorDescription:
      "The rarest time-touched skymetal. High-grade orichalcum armor grants a +1 circumstance bonus to Initiative rolls, can hold an extra property rune (up to 4), and slowly repairs itself (regains 10 HP per hour).",
    weaponDescription:
      "High-grade orichalcum weapons grant a +1 circumstance bonus to Initiative rolls when wielded, can hold an extra property rune (up to 4), and slowly repair themselves."
  },
  {
    id: "dragonhide",
    name: "Dragonhide",
    category: "leather-or-metal",
    compatibleArmorGroups: ["leather", "plate", "chain", "composite"],
    compatibleWeaponNote: "Armor & shields only (non-metal weapons rarely)",
    armorOnly: true,
    needsEnergyChoice: true,
    energyOptions: ["Acid", "Cold", "Electricity", "Fire", "Poison"],
    grades: [
      {
        grade: "standard",
        label: "Standard-Grade",
        armorLevel: 12,
        armorBaseGil: 16000,
        armorPerBulkGil: 1600
      },
      {
        grade: "high",
        label: "High-Grade",
        armorLevel: 19,
        armorBaseGil: 320000,
        armorPerBulkGil: 32000
      }
    ],
    armorDescription:
      "Crafted from dragon scales and hide; can be used to craft both Leather/Hide and Metal-group armors (without counting as metal, making it druid/anathema-safe!). Dragonhide armor is immune to the dragon's associated energy type and grants resistance 1 (Standard-Grade) or resistance 2 (High-Grade) against that energy type.",
    weaponDescription: "Dragonhide is used primarily for armor and shields."
  },
  {
    id: "grisantian-pelt",
    name: "Grisantian Pelt",
    category: "leather",
    compatibleArmorGroups: ["leather"],
    compatibleWeaponNote: "Leather & hide armor only",
    armorOnly: true,
    grades: [
      {
        grade: "standard",
        label: "Standard-Grade",
        armorLevel: 12,
        armorBaseGil: 16000,
        armorPerBulkGil: 1600
      },
      {
        grade: "high",
        label: "High-Grade",
        armorLevel: 19,
        armorBaseGil: 320000,
        armorPerBulkGil: 32000
      }
    ],
    armorDescription:
      "Shed fur and hide of a celestial grisantian lion. Leather and hide armor made from Grisantian Pelt resists fire and grants a +1 item bonus to saving throws against fire effects (High-Grade: +2 and resistance 5 to fire).",
    weaponDescription: "Grisantian Pelt is used for leather and hide armor."
  },
  {
    id: "duskwood",
    name: "Duskwood (Darkwood)",
    category: "wood",
    compatibleArmorGroups: ["wood"],
    compatibleWeaponNote: "Wooden weapons (bows, staves, clubs, spears, etc.)",
    reducesBulkBy: 1,
    armorCheckPenaltyDelta: -1,
    armorStrengthReqDelta: -2,
    grades: [
      {
        grade: "standard",
        label: "Standard-Grade",
        armorLevel: 12,
        weaponLevel: 11,
        armorBaseGil: 16000,
        armorPerBulkGil: 1600,
        weaponBaseGil: 14000,
        weaponPerBulkGil: 1400
      },
      {
        grade: "high",
        label: "High-Grade",
        armorLevel: 19,
        weaponLevel: 17,
        armorBaseGil: 320000,
        armorPerBulkGil: 32000,
        weaponBaseGil: 135000,
        weaponPerBulkGil: 13500
      }
    ],
    armorDescription:
      "Duskwood (formerly Darkwood) is lightweight, dense dark timber. Duskwood wooden armor is 1 Bulk lighter (minimum L), reduces Check Penalty by 1 (minimum 0), and reduces Strength requirement by 2 (minimum 0).",
    weaponDescription:
      "Duskwood (formerly Darkwood) wooden weapons are 1 Bulk lighter than normal (minimum L) and unusually durable."
  },
  {
    id: "peachwood",
    name: "Peachwood",
    category: "wood",
    compatibleArmorGroups: ["wood"],
    compatibleWeaponNote: "Wooden weapons",
    grades: [
      {
        grade: "standard",
        label: "Standard-Grade",
        armorLevel: 12,
        weaponLevel: 11,
        armorBaseGil: 16000,
        armorPerBulkGil: 1600,
        weaponBaseGil: 14000,
        weaponPerBulkGil: 1400
      },
      {
        grade: "high",
        label: "High-Grade",
        armorLevel: 19,
        weaponLevel: 17,
        armorBaseGil: 320000,
        armorPerBulkGil: 32000,
        weaponBaseGil: 135000,
        weaponPerBulkGil: 13500
      }
    ],
    armorDescription:
      "Sacred Tian peachwood repels undead and spirits. Wearing Peachwood wooden armor grants a +1 item bonus to saves against undead abilities.",
    weaponDescription:
      "Peachwood weapons disrupt undead and bypass resistances of incorporeal undead as if ghost touch against spirit/undead foes."
  },
  {
    id: "noqual",
    name: "Noqual",
    category: "metal",
    compatibleArmorGroups: ["plate", "chain", "composite"],
    compatibleWeaponNote: "Metal weapons",
    reducesBulkBy: 1,
    grades: [
      {
        grade: "standard",
        label: "Standard-Grade",
        armorLevel: 12,
        weaponLevel: 11,
        armorBaseGil: 16000,
        armorPerBulkGil: 1600,
        weaponBaseGil: 14000,
        weaponPerBulkGil: 1400
      },
      {
        grade: "high",
        label: "High-Grade",
        armorLevel: 19,
        weaponLevel: 17,
        armorBaseGil: 320000,
        armorPerBulkGil: 32000,
        weaponBaseGil: 135000,
        weaponPerBulkGil: 13500
      }
    ],
    armorDescription:
      "Pale green anti-magic skymetal. Noqual armor is 1 Bulk lighter and grants a +1 circumstance bonus to AC and saving throws against magic (note: also imposes a -2 penalty to your own spellcasting checks while worn).",
    weaponDescription:
      "Noqual weapons are 1 Bulk lighter and deal an extra 1 damage (High-Grade: 2) against constructs, creatures with magical traits, or active spells."
  },
  {
    id: "siccatite",
    name: "Siccatite",
    category: "metal",
    compatibleArmorGroups: ["plate", "chain", "composite"],
    compatibleWeaponNote: "Metal weapons",
    needsEnergyChoice: true,
    energyOptions: ["Fire", "Cold"],
    grades: [
      {
        grade: "standard",
        label: "Standard-Grade",
        armorLevel: 12,
        weaponLevel: 11,
        armorBaseGil: 16000,
        armorPerBulkGil: 1600,
        weaponBaseGil: 14000,
        weaponPerBulkGil: 1400
      },
      {
        grade: "high",
        label: "High-Grade",
        armorLevel: 19,
        weaponLevel: 17,
        armorBaseGil: 320000,
        armorPerBulkGil: 32000,
        weaponBaseGil: 135000,
        weaponPerBulkGil: 13500
      }
    ],
    armorDescription:
      "Thermal skymetal forged as Hot (Fire) or Cold. Hot siccatite armor grants resistance 5 to cold (High-Grade: 10); Cold siccatite armor grants resistance 5 to fire (High-Grade: 10).",
    weaponDescription:
      "Hot siccatite weapons deal +1 extra fire damage on Strikes; Cold siccatite weapons deal +1 extra cold damage on Strikes."
  },
  {
    id: "sovereign-steel",
    name: "Sovereign Steel",
    category: "metal",
    compatibleArmorGroups: ["plate", "chain", "composite"],
    compatibleWeaponNote: "Metal weapons",
    grades: [
      {
        grade: "standard",
        label: "Standard-Grade",
        armorLevel: 12,
        weaponLevel: 11,
        armorBaseGil: 16000,
        armorPerBulkGil: 1600,
        weaponBaseGil: 14000,
        weaponPerBulkGil: 1400
      },
      {
        grade: "high",
        label: "High-Grade",
        armorLevel: 19,
        weaponLevel: 17,
        armorBaseGil: 320000,
        armorPerBulkGil: 32000,
        weaponBaseGil: 135000,
        weaponPerBulkGil: 13500
      }
    ],
    armorDescription:
      "Dampens mental and magical interference: grants a +1 item bonus to Will saves against mental effects while worn.",
    weaponDescription:
      "Deals +1 extra damage against spellcasters or creatures with mental traits and helps disrupt concentration."
  }
];

export function parseItemBulkNumber(rawBulk) {
  if (rawBulk === null || rawBulk === undefined) return 1;
  const s = String(rawBulk).trim().toUpperCase();
  if (!s || s === "—" || s === "-" || s === "0") return 0;
  if (s === "L") return 0.1;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : 1;
}

/**
 * Computes exact Gil price for crafting/upgrading an item with a Precious Material grade
 * based on Archives of Nethys Bulk pricing: Base + (Per-Bulk * max(1, ceil(bulk)))
 * (items of Bulk L or 0 use Base price only per PF2E crafting rules).
 */
export function computeMaterialPriceGil(material, gradeId, itemKind = "armor", rawBulk = 1) {
  if (!material) return 0;
  const gradeObj =
    (material.grades || []).find((g) => g.grade === gradeId) || material.grades?.[0];
  if (!gradeObj) return 0;
  const bulkNum = parseItemBulkNumber(rawBulk);
  const wholeBulks = bulkNum >= 1 ? Math.floor(bulkNum) : 0;
  if (itemKind === "weapon") {
    const base = Number(gradeObj.weaponBaseGil ?? gradeObj.armorBaseGil) || 0;
    const perBulk = Number(gradeObj.weaponPerBulkGil ?? gradeObj.armorPerBulkGil) || 0;
    return base + perBulk * wholeBulks;
  }
  const base = Number(gradeObj.armorBaseGil) || 0;
  const perBulk = Number(gradeObj.armorPerBulkGil) || 0;
  return base + perBulk * wholeBulks;
}

/**
 * Checks whether a Precious Material is normally compatible with an equipped armor
 * or weapon. Returns `{ compatible: boolean, warning: string }`.
 * Players are still allowed to pick incompatible materials (grayed out with warning,
 * matching feat prerequisite UX).
 */
export function checkMaterialCompatibility(material, itemKind = "armor", item = null) {
  if (!material || !item) return { compatible: true, warning: "" };
  const nameLow = String(item.name || "").toLowerCase();
  const groupLow = String(item.group || "").toLowerCase();
  const catLow = String(item.category || "").toLowerCase();

  if (itemKind === "armor") {
    if (catLow === "unarmored" || item.id === "unarmored") {
      return {
        compatible: false,
        warning: "Unarmored Explorer's Clothing is cloth, not rigid armor material."
      };
    }
    const allowed = material.compatibleArmorGroups || [];
    // Cloth armors don't take metal/wood/hide materials by standard rules
    if (groupLow === "cloth" && allowed.length > 0) {
      return {
        compatible: false,
        warning: `${material.name} requires ${allowed.map((g) => g[0].toUpperCase() + g.slice(1)).join(" / ")} armor (equipped armor is Cloth).`
      };
    }
    if (groupLow && allowed.length > 0 && !allowed.includes(groupLow)) {
      return {
        compatible: false,
        warning: `${material.name} is for ${allowed.map((g) => g[0].toUpperCase() + g.slice(1)).join(" / ")} armor (equipped armor is ${groupLow[0].toUpperCase() + groupLow.slice(1)}).`
      };
    }
    return { compatible: true, warning: "" };
  }

  // Weapon compatibility
  if (material.armorOnly) {
    return {
      compatible: false,
      warning: `${material.name} is normally used for armor & shields, not weapons.`
    };
  }
  if (catLow === "unarmed") {
    return {
      compatible: false,
      warning: "Unarmed attacks cannot normally be crafted from precious materials."
    };
  }
  const isWoodWeapon =
    ["bow", "club", "sling", "dart"].includes(groupLow) ||
    /\b(?:staff|quarterstaff|bow|club|greatclub|blowgun|bo staff|crossbow)\b/i.test(nameLow);
  if (material.category === "wood" && !isWoodWeapon) {
    return {
      compatible: false,
      warning: `${material.name} is for wooden weapons (e.g., bows, clubs, staves, crossbows).`
    };
  }
  if (material.category === "metal" && /\b(?:club|quarterstaff|bo staff|sling|blowgun)\b/i.test(nameLow)) {
    return {
      compatible: false,
      warning: `${material.name} is for metal weapons (equipped weapon is typically wood/cloth).`
    };
  }
  return { compatible: true, warning: "" };
}

export function getMaterialById(materialId) {
  if (!materialId || materialId === "none") return null;
  return PRECIOUS_MATERIALS.find((m) => m.id === materialId) || null;
}

/**
 * Returns live effective armor adjustments from an equipped Precious Material
 * (e.g., Dawnsilver/Duskwood reducing Bulk, Check Penalty, Strength Req, and Speed Penalty).
 */
export function getArmorMaterialAdjustments(armorUpgrades = {}) {
  const mat = getMaterialById(armorUpgrades?.materialId);
  if (!mat) {
    return {
      material: null,
      grade: null,
      bulkDelta: 0,
      checkPenaltyDelta: 0,
      strengthReqDelta: 0,
      speedPenaltyDelta: 0,
      initiativeBonus: 0,
      resistance: null
    };
  }
  const grade = armorUpgrades?.materialGrade || mat.grades?.[0]?.grade || "standard";
  const choice = armorUpgrades?.materialChoice || null;

  let resistance = null;
  if (mat.id === "dragonhide" && choice) {
    resistance = { type: choice, value: grade === "high" ? 2 : 1 };
  } else if (mat.id === "siccatite" && choice) {
    // Hot (Fire) siccatite resists Cold; Cold siccatite resists Fire
    const opposed = choice.toLowerCase() === "fire" ? "Cold" : "Fire";
    resistance = { type: opposed, value: grade === "high" ? 10 : 5 };
  } else if (mat.id === "grisantian-pelt" && grade === "high") {
    resistance = { type: "Fire", value: 5 };
  } else if (mat.id === "adamantine" && grade === "high") {
    resistance = { type: "Physical (Non-Adamantine)", value: 1 };
  }

  return {
    material: mat,
    grade,
    choice,
    bulkDelta: -(Number(mat.reducesBulkBy) || 0),
    checkPenaltyDelta: Number(mat.armorCheckPenaltyDelta) || 0,
    strengthReqDelta: Number(mat.armorStrengthReqDelta) || 0,
    speedPenaltyDelta: Number(mat.armorSpeedPenaltyDelta) || 0,
    initiativeBonus: Number(mat.initiativeCircumstanceBonus) || 0,
    resistance
  };
}
