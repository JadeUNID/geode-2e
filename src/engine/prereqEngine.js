/**
 * prereqEngine.js
 * ---------------------------------------------------------------------------
 * Evaluates whether a character meets the prerequisites for a Feat,
 * Archetype Dedication, or Spell Slot so the UI can show clear "Met" vs.
 * "Missing" indicators in the Two-Pane Preview & Accept picker.
 * ---------------------------------------------------------------------------
 */

/**
 * Checks a structured `prereqSpec` object on a feat or archetype.
 * Keeping prerequisites structured as data (rather than only free-text strings)
 * lets our code check stats, levels, and feats reliably.
 *
 * Example `prereqSpec`:
 * {
 *   minLevel: 2,
 *   minAbilities: { STR: 2, DEX: 2 },
 *   requiredFeats: ["shield-block"],
 *   requiredHeritages: ["sea-wolf"]
 * }
 */
export function evaluatePrerequisites(prereqSpec, character, mods = {}) {
  if (!prereqSpec) {
    return { met: true, reasons: [] };
  }

  const reasons = [];
  const level = character.level || 1;

  if (prereqSpec.minLevel && level < prereqSpec.minLevel) {
    reasons.push(`Requires Level ${prereqSpec.minLevel}`);
  }

  if (prereqSpec.minAbilities) {
    for (const [attr, minMod] of Object.entries(prereqSpec.minAbilities)) {
      const actual = mods[attr] ?? 0;
      if (actual < minMod) {
        reasons.push(`Requires ${attr} +${minMod} (currently +${actual})`);
      }
    }
  }

  const ownedFeatIds = new Set(Object.values(character.selectedFeats || {}).filter(Boolean));
  for (const reqFeatId of prereqSpec.requiredFeats || []) {
    if (!ownedFeatIds.has(reqFeatId)) {
      reasons.push(`Missing prerequisite feat: ${reqFeatId}`);
    }
  }

  if (prereqSpec.requiredHeritages?.length) {
    if (!prereqSpec.requiredHeritages.includes(character.heritageId)) {
      reasons.push(`Requires heritage: ${prereqSpec.requiredHeritages.join(" or ")}`);
    }
  }

  return {
    met: reasons.length === 0,
    reasons
  };
}