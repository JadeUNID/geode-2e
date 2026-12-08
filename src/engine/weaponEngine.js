/**
 * weaponEngine.js
 * ---------------------------------------------------------------------------
 * Handles weapon calculations when a player toggles between 1-Handed ("1H") and
 * 2-Handed ("2H") grips, swaps weapon modes (such as FF2E Bifurcate weapons
 * splitting or combining), or attaches Materia/runes.
 *
 * Why this is a separate module:
 * Weapon math has lots of conditional rules (two-hand damage dice upgrades,
 * trait toggles, STR vs. FINESSE attack modifiers) that would clutter UI code.
 * ---------------------------------------------------------------------------
 */

import { getProficiencyBonus } from "./statsEngine";

// Ordered ladder of standard RPG damage dice so we can step dice up cleanly
const DIE_LADDER = ["1d4", "1d6", "1d8", "1d10", "1d12"];

/**
 * Steps a base die string (like "1d8") up by `steps` (e.g., +1 step -> "1d10").
 * If the die isn't on the standard ladder, returns the original die safely.
 */
export function stepDamageDie(dieString, steps = 1) {
  const idx = DIE_LADDER.indexOf(dieString);
  if (idx === -1) return dieString;
  const targetIdx = Math.min(DIE_LADDER.length - 1, Math.max(0, idx + steps));
  return DIE_LADDER[targetIdx];
}

/**
 * Computes active stats for an equipped weapon given the chosen grip ("1H" or "2H").
 *
 * Example: A weapon with `damageDie: "1d8"` and `twoHandDie: "1d12"` (or trait
 * `twoHandD10`) automatically upgrades its damage die and adjusts its traits
 * when `grip === "2H"`.
 */
export function computeWeaponProfile(weapon, grip = "1H", mods = {}, level = 1, profRank = "T") {
  if (!weapon) return null;

  const isTwoHanded = grip === "2H";
  const baseTraits = [...(weapon.traits || [])];

  // Start with the weapon's base damage die
  let activeDie = weapon.damageDie || "1d6";

  // If switching to 2H grip:
  // 1. Use explicit `twoHandDie` if defined on the weapon JSON.
  // 2. Otherwise check traits like "two-hand-d10" or "two-hand-d12".
  if (isTwoHanded) {
    if (weapon.twoHandDie) {
      activeDie = weapon.twoHandDie;
    } else {
      const twoHandTrait = baseTraits.find((t) => /^two-hand-d\d+$/i.test(t));
      if (twoHandTrait) {
        activeDie = twoHandTrait.toLowerCase().replace("two-hand-", "1d");
      }
    }
  }

  // Apply striking rune / weapon rank extra dice if present (e.g., striking = 1 extra die)
  const strikingDice = weapon.strikingDice || 0;
  const totalDiceCount = 1 + strikingDice;
  const dieFace = activeDie.replace(/^1/, ""); // turns "1d12" into "d12" for "2d12"
  const damageNotation = `${totalDiceCount}${dieFace}`;

  // Attack modifier: Finesse weapons can use DEX if higher than STR
  const hasFinesse = baseTraits.map((t) => t.toLowerCase()).includes("finesse");
  const strMod = mods.STR ?? 0;
  const dexMod = mods.DEX ?? 0;
  const abilityUsed = hasFinesse && dexMod > strMod ? "DEX" : "STR";
  const abilityMod = mods[abilityUsed] ?? 0;

  const profBonus = getProficiencyBonus(profRank, level);
  const potencyBonus = weapon.potencyBonus ?? 0;
  const attackBonus = abilityMod + profBonus + potencyBonus;

  // Damage flat modifier: melee weapons add STR (or custom damageMod)
  const flatDamageBonus =
    weapon.isRanged && !weapon.propulsive ? 0 : strMod + (weapon.flatDamageBonus ?? 0);

  return {
    id: weapon.id,
    name: weapon.name,
    grip,
    handsUsed: isTwoHanded ? 2 : weapon.hands ?? 1,
    damageNotation,
    damageType: weapon.damageType || "slashing",
    flatDamageBonus,
    attackBonus,
    abilityUsed,
    traits: isTwoHanded ? [...baseTraits, "Two-Hand Active"] : baseTraits
  };
}