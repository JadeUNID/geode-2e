/**
 * spellEngine.js
 * ---------------------------------------------------------------------------
 * Enforces spellcasting rules in FF2E:
 * 1. Martial classes have NO spell slots unless granted by a feat, heritage,
 *    or multiclass dedication.
 * 2. Spellcasters can only slot spells from traditions they actually qualify
 *    for (e.g., Arcanima, Conjury, Thaumaturgy, Blue, Bard Songs).
 * 3. Multiclass spellcasting slots from an Archetype Dedication stay in their
 *    own isolated pool so they don't mix with primary class slots.
 * ---------------------------------------------------------------------------
 */

/**
 * Returns the list of magical traditions a character can legally cast from.
 * Garlean heritage characters are blocked from innate/class spell slots unless
 * an item explicitly bypasses the restriction.
 */
export function getEligibleTraditions(character, classObj = null, heritageObj = null) {
  if (heritageObj?.noSpellcasting) {
    return [];
  }

  const traditions = new Set();

  if (classObj?.spellcasting?.traditions) {
    for (const t of classObj.spellcasting.traditions) {
      traditions.add(t);
    }
  }

  for (const extraT of character.unlockedTraditions || []) {
    traditions.add(extraT);
  }

  return Array.from(traditions);
}

/**
 * Builds the primary spell slot structure (cantrips + ranks 1..maxRank) for
 * the character's current level. Returns `null` if the character has no
 * primary spellcasting progression.
 */
export function buildPrimarySpellSlots(classObj, level = 1) {
  const progression = classObj?.spellcasting?.slotsByLevel?.[String(level)];
  if (!progression) return null;

  // progression is an object like { cantrips: 5, 1: 3, 2: 2 }
  return Object.entries(progression).map(([rankKey, count]) => ({
    rank: rankKey === "cantrips" ? 0 : Number(rankKey),
    label: rankKey === "cantrips" ? "Cantrips" : `Rank ${rankKey}`,
    totalSlots: count
  }));
}

/**
 * Filters a spell list so a player can only pick spells that:
 * - Match one of the allowed traditions for that slot/pool, AND
 * - Have a spell rank less than or equal to the selected slot's rank (cantrips = 0).
 */
export function getAvailableSpellsForSlot(allSpells = [], allowedTraditions = [], slotRank = 0) {
  const allowedSet = new Set(allowedTraditions.map((t) => t.toLowerCase()));

  return allSpells.filter((spell) => {
    if (spell.isFocus) return false;
    const spellTraditions = (spell.traditions || []).map((t) => t.toLowerCase());
    const matchesTradition = spellTraditions.some((t) => allowedSet.has(t));
    const spRank = Number(spell.rank ?? 0);
    const withinRank =
      slotRank === 0 ? spRank === 0 : spRank >= 1 && spRank <= slotRank;
    return matchesTradition && withinRank;
  });
}