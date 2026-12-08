/**
 * statsEngine.js
 * ---------------------------------------------------------------------------
 * Computes core derived character statistics from raw character build choices
 * and SRD data (such as ancestries.json, classes.json, and equipment).
 *
 * Key learning concepts demonstrated here:
 * 1. Pure helper functions: we never modify `character` in place; we return
 *    new calculated objects/values.
 * 2. PF2e/FF2E attribute modifiers: in PF2e Remaster, attribute scores are
 *    represented directly as modifiers (e.g., +0, +1, +2, +3, +4), where
 *    raising a score to +4 or higher is subject to the "diminishing boost"
 *    rule (+1 per boost below +4, and +1 per TWO boosts once already at +4).
 * 3. Reactive AC calculation: toggles like `shieldRaised` immediately add
 *    circumstance bonuses and produce a human-readable breakdown.
 * ---------------------------------------------------------------------------
 */

export const ATTRIBUTE_KEYS = ["STR", "DEX", "CON", "INT", "WIS", "CHA"];

// Standard PF2e/FF2E proficiency rank multipliers (Trained = +2, Expert = +4, etc.)
export const PROFICIENCY_BONUSES = {
  U: 0, // Untrained
  T: 2, // Trained
  E: 4, // Expert
  M: 6, // Master
  L: 8  // Legendary
};

/**
 * Converts a proficiency rank ("U", "T", "E", "M", "L") and character level
 * into the total numeric proficiency modifier added to d20 rolls or DCs.
 * Untrained characters add 0 (not level), matching PF2e Remaster rules.
 */
export function getProficiencyBonus(rank = "U", level = 1) {
  const rankBonus = PROFICIENCY_BONUSES[rank] ?? 0;
  if (rankBonus === 0) return 0;
  return rankBonus + level;
}

/**
 * Applies a single attribute boost to a current modifier using PF2e/FF2E
 * diminishing-returns rules:
 * - Below +4: increases by +1.
 * - At +4 or higher: requires 2 boosts (tracked via half-step accumulator)
 *   to increase by +1.
 */
function applySingleBoost(currentMod, halfBoostBank) {
  if (currentMod < 4) {
    return { nextMod: currentMod + 1, nextHalfBank: halfBoostBank };
  }
  const combined = halfBoostBank + 1;
  if (combined >= 2) {
    return { nextMod: currentMod + 1, nextHalfBank: combined - 2 };
  }
  return { nextMod: currentMod, nextHalfBank: combined };
}

/**
 * Calculates final attribute modifiers across Level 1..character.level.
 * Reads boosts/flaws from the selected Ancestry and Heritage in ancestries.json,
 * plus Level 1 and every-5-levels (5, 10, 15, 20) boost arrays on `character`.
 */
export function computeAbilityModifiers(character, ancestriesData = []) {
  const mods = { STR: 0, DEX: 0, CON: 0, INT: 0, WIS: 0, CHA: 0 };
  const halfBanks = { STR: 0, DEX: 0, CON: 0, INT: 0, WIS: 0, CHA: 0 };

  const ancestry = ancestriesData.find((a) => a.id === character.ancestryId);
  const heritage = ancestry?.heritages?.find((h) => h.id === character.heritageId);

  // 1. Ancestry-level boosts and flaws (if not overridden by heritage)
  if (ancestry && !ancestry.boostsFromHeritage) {
    for (const boost of ancestry.boosts || []) {
      const target = boost === "FREE" ? character.ancestryFreeBoosts?.shift() : boost;
      if (target && mods[target] !== undefined) {
        mods[target] += 1;
      }
    }
    for (const flaw of ancestry.flaws || []) {
      if (mods[flaw] !== undefined) {
        mods[flaw] -= 1;
      }
    }
  }

  // 2. Heritage boosts/flaws (such as Au Ra Xaela/Raen heritages)
  if (heritage) {
    const heritageFreeQueue = [...(character.heritageFreeBoosts || [])];
    for (const boost of heritage.boosts || []) {
      const attr = boost === "FREE" ? heritageFreeQueue.shift() : boost;
      if (attr && mods[attr] !== undefined) {
        mods[attr] += 1;
      }
    }
    for (const flaw of heritage.flaws || []) {
      if (mods[flaw] !== undefined) {
        mods[flaw] -= 1;
      }
    }
  }

  // 3. Background boost(s)
  for (const attr of character.backgroundBoosts || []) {
    if (mods[attr] !== undefined) {
      mods[attr] += 1;
    }
  }

  // 4. Level 1 boosts + milestone boosts at levels 5, 10, 15, 20
  const milestones = [1, 5, 10, 15, 20].filter((lvl) => lvl <= (character.level || 1));
  for (const lvl of milestones) {
    const boostsAtLevel = character.attributeBoostsByLevel?.[lvl] || [];
    for (const attr of boostsAtLevel) {
      if (mods[attr] !== undefined) {
        const res = applySingleBoost(mods[attr], halfBanks[attr]);
        mods[attr] = res.nextMod;
        halfBanks[attr] = res.nextHalfBank;
      }
    }
  }

  return mods;
}

/**
 * Computes maximum Hit Points from Ancestry HP, Class HP per level,
 * CON modifier per level, and flat per-level bonuses (like Toughness or
 * Stout Heart).
 */
export function computeMaxHP(character, mods, ancestriesData = [], classObj = null) {
  const level = character.level || 1;
  const ancestry = ancestriesData.find((a) => a.id === character.ancestryId);
  const heritage = ancestry?.heritages?.find((h) => h.id === character.heritageId);

  const ancestryHP = heritage?.hpOverride ?? ancestry?.hp ?? 8;
  const classHP = classObj?.hpPerLevel ?? 8;
  const conMod = mods.CON ?? 0;
  const bonusPerLevel = character.bonusHPPerLevel ?? 0;

  const perLevelTotal = Math.max(1, classHP + conMod + bonusPerLevel);
  return ancestryHP + perLevelTotal * level + (character.flatBonusHP || 0);
}

/**
 * Computes Armor Class (AC) and returns BOTH the final number and a detailed
 * `breakdown` array so the UI can show why AC changed when raising a shield
 * or equipping armor.
 */
export function computeArmorClass(character, mods, equippedArmor = null, equippedShield = null) {
  const level = character.level || 1;
  const dexMod = mods.DEX ?? 0;

  // Determine Dex cap from equipped armor (unarmored has no cap)
  const dexCap = typeof equippedArmor?.dexCap === "number" ? equippedArmor.dexCap : Infinity;
  const effectiveDex = Math.min(dexMod, dexCap);

  // Armor item bonus (e.g., +1 to +6) or 0 if unarmored
  const armorItemBonus = equippedArmor?.itemBonus ?? 0;

  // Proficiency bonus for armor category
  const armorRank = character.armorProficiencies?.[equippedArmor?.category || "unarmored"] || "T";
  const profBonus = getProficiencyBonus(armorRank, level);

  // Reactive Raised Shield bonus: only applies when a shield is equipped AND
  // `character.shieldRaised` is true.
  const shieldBonus =
    equippedShield && character.shieldRaised ? (equippedShield.acBonus ?? 2) : 0;

  const statusBonus = character.acStatusBonus ?? 0;
  const circumstanceBonus = (character.acCircumstanceBonus ?? 0) + shieldBonus;
  const itemPenalty = equippedArmor?.checkPenalty ?? 0;

  const totalAC =
    10 +
    effectiveDex +
    armorItemBonus +
    profBonus +
    statusBonus +
    circumstanceBonus +
    itemPenalty;

  const breakdown = [
    { label: "Base", value: 10 },
    {
      label: dexCap < Infinity ? `DEX (capped at +${dexCap})` : "DEX",
      value: effectiveDex
    },
    { label: equippedArmor?.name || "Unarmored", value: armorItemBonus },
    { label: `Proficiency (${armorRank})`, value: profBonus },
    ...(shieldBonus > 0
      ? [{ label: `Raised Shield (${equippedShield.name})`, value: shieldBonus }]
      : []),
    ...(statusBonus !== 0 ? [{ label: "Status", value: statusBonus }] : []),
    ...(circumstanceBonus - shieldBonus !== 0
      ? [{ label: "Circumstance", value: circumstanceBonus - shieldBonus }]
      : []),
    ...(itemPenalty !== 0 ? [{ label: "Armor Penalty", value: itemPenalty }] : [])
  ];

  return { totalAC, breakdown, shieldBonus };
}