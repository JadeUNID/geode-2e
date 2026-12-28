/**
 * reaperSynergies.js
 * ---------------------------------------------------------------------------
 * Computes Reaper-specific combat summaries, Harpe ranged unarmed Strike stats,
 * and interactive `Special:` feat/spell synergies when prerequisites are met.
 * ---------------------------------------------------------------------------
 */

import {
  computeWeaponProficiencies,
  getEffectiveReaperState,
  getReaperAvatarInfo,
  getWeaponProficiencyForWeapon
} from "./featEffectsEngine";

const STEP_DIE = {
  d4: "d6",
  d6: "d8",
  d8: "d10",
  d10: "d12",
  d12: "d12"
};

export function stepUpDie(dieStr) {
  const s = String(dieStr || "1d4").trim().toLowerCase();
  const m = s.match(/^(\d*)(d\d+)$/);
  if (!m) return dieStr;
  const count = m[1] || "1";
  const next = STEP_DIE[m[2]] || m[2];
  return `${count}${next}`;
}

export function getOwnedFeatNamesLower(character) {
  const names = new Set();
  const add = (f) => {
    if (!f) return;
    if (typeof f === "string") {
      const s = f.trim().toLowerCase();
      if (s) names.add(s);
    } else if (typeof f === "object") {
      const s = String(f.name || "").trim().toLowerCase();
      if (s) names.add(s);
    }
  };
  Object.values(character?.selectedFeats || {}).forEach(add);
  Object.values(character?.featSubChoices || {}).forEach((sub) => {
    if (sub && typeof sub === "object") Object.values(sub).forEach(add);
  });
  return names;
}

/**
 * Returns a specific feat's saved sub-choice object (if selected at or below current level).
 */
export function getReaperFeatSubChoice(character, featNameLower) {
  const level = Number(character?.level) || 1;
  for (const [slotKey, val] of Object.entries(character?.selectedFeats || {})) {
    if (!val || typeof val !== "object") continue;
    const nm = String(val.name || "").trim().toLowerCase();
    if (nm !== featNameLower) continue;
    const m = String(slotKey).match(/lvl-(\d+)/i) || String(slotKey).match(/(\d+)$/);
    const slotLvl = Number(val.slotLevel ?? (m ? m[1] : val.level)) || 1;
    if (slotLvl <= level) {
      return character?.featSubChoices?.[slotKey] || {};
    }
  }
  return null;
}

/**
 * Returns the active Hunter's Path combat summary for Reaper based on subclass,
 * level, and current Reaper combat state (`shrouded` | `called` | `enshrouded`).
 */
export function getHuntersPathCombatSummary(subclass, level = 1, reaperState = "shrouded", avatarInfo = null) {
  const subName = String(subclass?.name || "").trim().toLowerCase();
  if (!subName) return null;

  const isEnshrouded = reaperState === "enshrouded";
  const die = isEnshrouded ? "d8" : "d6";
  const el = avatarInfo?.element || "Avatar Element";

  if (subName.includes("brand of death")) {
    const firstDice = level >= 19 ? 3 : level >= 11 ? 2 : 1;
    let detail = `1st hit vs Prey: +${firstDice}${die} ${el}`;
    if (level >= 19) {
      detail += ` • 2nd hit: +2${die} • 3rd hit: +1${die}`;
    } else if (level >= 17) {
      detail += ` • 2nd hit: +1${die}`;
    }
    if (isEnshrouded) detail += " (Enshrouded d8)";
    return {
      pathName: "Brand of Death",
      shortBadge: `+${firstDice}${die} ${el} vs Prey`,
      detail
    };
  }

  if (subName.includes("cooperation")) {
    const mapText = level >= 17 ? "-2 / -1 (agile) MAP (Master)" : "-3 / -2 (agile) MAP";
    const chainText = isEnshrouded
      ? "First 2 Strikes chained (Enshrouded)"
      : "First Strike each chained";
    return {
      pathName: "Cooperation",
      shortBadge: `${mapText} vs Prey`,
      detail: `${chainText} • ${mapText} vs Hunted Prey`
    };
  }

  if (subName.includes("patience")) {
    const skillBonus = level >= 17 ? "+2 (+4 Master)" : "+2";
    const acBonus = level >= 17 ? "+2 AC (Master)" : "+1 AC";
    const saveText = isEnshrouded
      ? level >= 17
        ? " • +2 (+4 Master) Saves vs Prey (Enshrouded)"
        : " • +2 Saves vs Prey (Enshrouded)"
      : "";
    return {
      pathName: "Patience",
      shortBadge: `${acBonus} & ${skillBonus} Skills vs Prey`,
      detail: `${acBonus} vs Prey • ${skillBonus} Deception/Intimidation/Stealth/Recall Knowledge${saveText}`
    };
  }

  return null;
}

/**
 * Computes the Reaper's live Harpe ranged unarmed Strike profile when Lv 1 Harpe is owned.
 */
export function getHarpeStrikeProfile(character, mods = {}, activeClass = null) {
  const owned = getOwnedFeatNamesLower(character);
  if (!owned.has("harpe")) return null;

  const level = Number(character?.level) || 1;
  const rState = getEffectiveReaperState(character);
  const isShrouded = rState === "shrouded";
  const isEnshrouded = rState === "enshrouded";
  const hasIdealHost = owned.has("ideal host");
  const hasPrimordialHeart = owned.has("primordial heart");
  const hasDualHeart = owned.has("dual heart");
  const avInfo = getReaperAvatarInfo(character);

  const harpeSub = getReaperFeatSubChoice(character, "harpe");
  const isMystic =
    String(harpeSub?.harpeMode?.id || harpeSub?.harpeMode?.name || "")
      .toLowerCase()
      .includes("mystic");

  const dualHeartSub = getReaperFeatSubChoice(character, "dual heart");
  const dualEl = dualHeartSub?.chosenElement?.name || null;

  const strMod = Number(mods?.STR ?? 0);
  const wisMod = Number(mods?.WIS ?? 0);
  const atkAttrKey = isMystic ? "WIS" : "STR";
  const atkAttrMod = isMystic ? wisMod : strMod;

  const weaponProfs = computeWeaponProficiencies(character, activeClass);
  const unarmedProf = getWeaponProficiencyForWeapon(
    { category: "unarmed", traits: ["unarmed"], group: "sling" },
    weaponProfs
  );
  const profBonus = unarmedProf?.rankNum > 0 ? level + unarmedProf.rankNum * 2 : 0;

  // Check Handwraps of Mighty Blows runes if equipped
  let potencyBonus = 0;
  let strikingDice = 1;
  const hw = (character?.weapons || []).find((w) =>
    /handwraps/i.test(String(w?.name || ""))
  );
  if (hw) {
    potencyBonus = Number(hw.potencyRune || hw.potency || 0);
    const s = String(hw.strikingRune || hw.striking || "").toLowerCase();
    if (s.includes("major")) strikingDice = 4;
    else if (s.includes("greater")) strikingDice = 3;
    else if (s.includes("striking")) strikingDice = 2;
  }

  // Weapon Specialization (Tandem Weapon Specialization Lv 7, Greater Tandem Specialization Lv 15)
  let specBonus = 0;
  if (level >= 15 && activeClass?.id === "reaper") {
    specBonus = unarmedProf.rankNum >= 4 ? 8 : unarmedProf.rankNum >= 3 ? 6 : 4;
  } else if (level >= 7 && activeClass?.id === "reaper") {
    specBonus = unarmedProf.rankNum >= 4 ? 4 : unarmedProf.rankNum >= 3 ? 3 : 2;
  }

  // Damage die: 1d4 base, 1d8 while Enshrouded; Ideal Host steps up die size by 1 when dealing Avatar damage
  let baseDie = isEnshrouded ? "d8" : "d4";
  if (isEnshrouded && hasIdealHost) {
    baseDie = STEP_DIE[baseDie] || baseDie;
  }
  const damageDiceStr = `${strikingDice}${baseDie}`;

  // Damage modifier:
  // Standard: +0 base, +STR while Hunter's Shroud
  // Mystic: +floor(WIS/2) base, +WIS while Hunter's Shroud
  let attrDmgBonus = 0;
  if (isMystic) {
    attrDmgBonus = isShrouded ? wisMod : Math.floor(wisMod / 2);
  } else {
    attrDmgBonus = isShrouded ? strMod : 0;
  }

  const totalAttack = atkAttrMod + profBonus + potencyBonus;
  const totalDamageMod = attrDmgBonus + specBonus;

  const traits = ["Unarmed", "Sling"];
  if (avInfo.typeId === "sin-eater") {
    traits.push("White", "Holy");
  } else if (avInfo.typeId === "wyvern") {
    traits.push("Black", avInfo.element || "Fire");
  } else {
    traits.push("Black", "Shadow");
  }
  if (isMystic) traits.push("Mystic");
  if ((isShrouded && hasPrimordialHeart) || (isEnshrouded && hasIdealHost)) {
    traits.push("Fusion");
  }
  if (hasDualHeart && dualEl && (isShrouded || owned.has("avatar's blessing"))) {
    traits.push(`Versatile ${dualEl}`);
  }

  const damageType = avInfo.element || "Shadow";
  const critNote = isEnshrouded
    ? `Crit: +${strikingDice}d6 persistent Shadow damage (Enshrouded)`
    : null;

  return {
    name: isMystic ? "Harpe (Mystic)" : "Harpe",
    isMystic,
    range: "20 ft",
    attackBonus: totalAttack,
    attackAttrKey: atkAttrKey,
    profCode: unarmedProf?.code || "T",
    damageDice: damageDiceStr,
    damageMod: totalDamageMod,
    damageType,
    traits: Array.from(new Set(traits)),
    critNote,
    shroudNote: isShrouded
      ? isMystic
        ? "Hunter's Shroud: Full WIS to damage"
        : "Hunter's Shroud: +STR to damage"
      : isMystic
      ? "Mystic: Attack w/ WIS, +½ WIS dmg, ranged Avatar Spells"
      : "Standard: 20 ft ranged unarmed attack"
  };
}

/**
 * Master list of Reaper interactive `Special:` synergies.
 * Each entry appears as a toggleable pill on the relevant spell/action/ability
 * ONLY when the character owns BOTH the target ability and the synergy prerequisite!
 */
export const REAPER_SYNERGY_DEFS = [
  {
    id: "smiting-rejuvenating-breath",
    abilityNames: ["smiting breath"],
    requiredFeats: ["smiting breath", "rejuvenating breath"],
    label: "Apply Rejuvenating Breath",
    shortEffect: "Allies in Smiting Breath area also receive Rejuvenating Breath's healing & condition relief.",
    sourceFeat: "Rejuvenating Breath"
  },
  {
    id: "tandem-spirit-breath",
    abilityNames: ["tandem breath"],
    requiredFeats: ["tandem breath", "spirit breath"],
    label: "Use Spirit Breath (0 FP, 9d6)",
    shortEffect: "Fire Spirit Breath (9d6, 0 Focus Points, 1d4 round cooldown) alongside your Avatar's Breath Weapon.",
    sourceFeat: "Spirit Breath"
  },
  {
    id: "brazen-bull-candlewick",
    abilityNames: ["brazen bull"],
    requiredFeats: ["brazen bull", "candlewick"],
    label: "Candlewick Active (+5-ft Burst)",
    shortEffect: "Other creatures in a 5-ft burst around the target take 1d6 persistent holy damage (basic Reflex vs Class DC).",
    sourceFeat: "Candlewick"
  },
  {
    id: "luminous-trail-ingress",
    abilityNames: ["luminous trail", "ingress"],
    requiredFeats: ["luminous trail", "ingress"],
    label: "Bright Light Ingress (◆◆◆, 0 FP)",
    shortEffect: "Cast Ingress as a 3-action activity without spending a Focus Point while in bright light (no Strike after teleporting).",
    sourceFeat: "Luminous Trail"
  },
  {
    id: "shadow-stalk-ingress",
    abilityNames: ["shadow stalk", "ingress"],
    requiredFeats: ["shadow stalk", "ingress"],
    label: "Dim Light / Darkness Ingress (◆◆◆, 0 FP)",
    shortEffect: "Cast Ingress as a 3-action activity without spending a Focus Point in dim light or darkness (no Strike after teleporting).",
    sourceFeat: "Shadow Stalk"
  },
  {
    id: "dual-heart-wyvern-breath",
    abilityNames: ["smiting breath", "breath weapon"],
    requiredFeats: ["dual heart"],
    requiresAvatarType: "wyvern",
    label: "Use Dual Heart Element",
    shortEffect: "Swap Breath Weapon / Smiting Breath damage to your chosen Dual Heart secondary element for this use.",
    sourceFeat: "Dual Heart"
  }
];

/**
 * Returns all Reaper `Special:` synergies the character currently qualifies for.
 */
export function getAvailableReaperSynergies(character) {
  const owned = getOwnedFeatNamesLower(character);
  const avInfo = getReaperAvatarInfo(character);
  return REAPER_SYNERGY_DEFS.filter((syn) => {
    if (syn.requiresAvatarType && avInfo?.typeId !== syn.requiresAvatarType) {
      return false;
    }
    return syn.requiredFeats.every((req) => owned.has(req));
  });
}

/**
 * Returns available interactive `Special:` synergies for a specific spell/action name.
 */
export function getSynergiesForAbilityName(abilityName, character) {
  const nm = String(abilityName || "").trim().toLowerCase();
  if (!nm) return [];
  return getAvailableReaperSynergies(character).filter((syn) =>
    syn.abilityNames.some((target) => nm === target || nm.includes(target))
  );
}
