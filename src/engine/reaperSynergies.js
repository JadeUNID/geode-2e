/**
 * reaperSynergies.js
 * ---------------------------------------------------------------------------
 * Computes Reaper-specific combat summaries, Harpe ranged unarmed Strike stats,
 * and interactive `Special:` feat/spell synergies when prerequisites are met.
 * ---------------------------------------------------------------------------
 */

import companionsData from "../data/companions.json";
import runesData from "../data/runes.json";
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
  // Enshrouded explicitly treats Hunter's Shroud as active!
  const isEnshrouded = rState === "enshrouded";
  const isShrouded = rState === "shrouded" || isEnshrouded;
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
    const wUp = hw.upgrades || {};
    const wMode = wUp.upgradeMode || "pf2e";
    const potList =
      wMode === "materia"
        ? runesData.weaponMateriaPotency || runesData.weaponPotency
        : runesData.weaponPotency;
    const strkList =
      wMode === "materia"
        ? runesData.weaponMateriaStriking || runesData.weaponStriking
        : runesData.weaponStriking;
    const pObj = potList.find((r) => r.id === wUp.potencyId);
    const sObj = strkList.find((r) => r.id === wUp.strikingId);
    potencyBonus =
      Number(pObj?.attackBonus || 0) ||
      Number(hw.potencyRune || hw.potency || 0) ||
      (hw.runeId === "potency-1" || hw.runeId === "potency-1-striking" ? 1 : 0);
    const extraS = Number(sObj?.extraDice || 0);
    if (extraS > 0) {
      strikingDice = 1 + extraS;
    } else {
      const s = String(hw.strikingRune || hw.striking || hw.runeId || "").toLowerCase();
      if (s.includes("major")) strikingDice = 4;
      else if (s.includes("greater")) strikingDice = 3;
      else if (s.includes("striking")) strikingDice = 2;
    }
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
  // Standard: +0 base, +STR while Hunter's Shroud (including Enshrouded!)
  // Mystic: +floor(WIS/2) base, +WIS while Hunter's Shroud (including Enshrouded!)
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
    shroudNote: isEnshrouded
      ? isMystic
        ? "Enshrouded (Shroud Active): 1d8 base + Full WIS to damage"
        : "Enshrouded (Shroud Active): 1d8 base + STR to damage"
      : isShrouded
      ? isMystic
        ? "Hunter's Shroud: Full WIS to damage"
        : "Hunter's Shroud: +STR to damage"
      : isMystic
      ? "Mystic: Attack w/ WIS, +½ WIS dmg, ranged Avatar Spells"
      : "Standard: 20 ft ranged unarmed attack"
  };
}

/**
 * Helper: resolves the Reaper's active Avatar type + effective variant stats
 * (including Lv 17 Bond of Blood +1 boost).
 */
function resolveActiveReaperAvatarData(character = {}) {
  const level = Number(character?.level) || 1;
  const avInfo = getReaperAvatarInfo(character);
  const avType =
    (companionsData?.reaper?.types || []).find(
      (t) => t.id === (avInfo.typeId || "voidsent")
    ) || companionsData?.reaper?.types?.[0];
  if (!avType) return null;
  const rawVar =
    (avType.variants || []).find(
      (v) => v.id === character?.classCompanion?.variantId
    ) || avType.variants?.[0];
  if (!rawVar) return null;
  const bondStat =
    level >= 17
      ? String(character?.classCompanion?.bondOfBloodBoost || "").toLowerCase()
      : "";
  const effVar =
    bondStat && ["str", "dex", "con", "int", "wis", "cha"].includes(bondStat)
      ? { ...rawVar, [bondStat]: Number(rawVar[bondStat] ?? 0) + 1 }
      : rawVar;
  return { avInfo, avType, effVar };
}

/**
 * While Enshrouded (Reaper Lv 11+), you gain ALL of your Avatar's unarmed strikes
 * with their damage dice increased by ONE SIZE (1d8 -> 1d10, 1d6 -> 1d8; plus another
 * +1 step with Lv 20 Ideal Host!).
 */
export function getEnshroudedAvatarStrikes(character = {}, mods = {}, activeClass = null) {
  const isReaper =
    String(activeClass?.id || character?.classId || "").toLowerCase() === "reaper";
  if (!isReaper || getEffectiveReaperState(character) !== "enshrouded") return [];

  const resolved = resolveActiveReaperAvatarData(character);
  if (!resolved) return [];
  const { avInfo, avType } = resolved;

  const level = Number(character?.level) || 1;
  const owned = getOwnedFeatNamesLower(character);
  const hasIdealHost = owned.has("ideal host");
  const hasPrimHeart = owned.has("primordial heart");
  const hasPrimExemplar = owned.has("primordial exemplar");
  const hasDualHeart = owned.has("dual heart");
  const hasBloodyClaws = owned.has("bloody claws");
  const hasWyvernVenom = owned.has("wyvern venom");
  const adaptTrait = getReaperFeatSubChoice(character, "adaptable hunter")?.chosenTrait?.name || null;
  const dualEl = getReaperFeatSubChoice(character, "dual heart")?.chosenElement?.name || null;

  const weaponProfs = computeWeaponProficiencies(character, activeClass);
  const unarmedProf = getWeaponProficiencyForWeapon(
    { category: "unarmed", traits: ["unarmed"] },
    weaponProfs
  );
  const profRankNum = unarmedProf?.rankNum || 1;
  const profBonus = profRankNum > 0 ? level + profRankNum * 2 : 0;

  // Best Potency & Striking runes from Handwraps or active non-stowed weapons
  let potencyBonus = 0;
  let extraStrikingDice = 0;
  for (const wep of character?.weapons || []) {
    if (!wep || wep.stowed) continue;
    const wUp = wep.upgrades || {};
    const wMode = wUp.upgradeMode || "pf2e";
    const potList =
      wMode === "materia"
        ? runesData.weaponMateriaPotency || runesData.weaponPotency
        : runesData.weaponPotency;
    const strkList =
      wMode === "materia"
        ? runesData.weaponMateriaStriking || runesData.weaponStriking
        : runesData.weaponStriking;
    const pObj = potList.find((r) => r.id === wUp.potencyId);
    const sObj = strkList.find((r) => r.id === wUp.strikingId);
    const pVal =
      Number(pObj?.attackBonus || 0) ||
      (wep.runeId === "potency-1" || wep.runeId === "potency-1-striking" ? 1 : 0);
    const sVal =
      Number(sObj?.extraDice || 0) ||
      (wep.runeId === "striking-1" || wep.runeId === "potency-1-striking" ? 1 : 0);
    if (pVal > potencyBonus) potencyBonus = pVal;
    if (sVal > extraStrikingDice) extraStrikingDice = sVal;
  }

  // Tandem / Greater Tandem Weapon Specialization
  let wepSpecBonus = 0;
  if (profRankNum >= 2 && level >= 7) {
    const baseSpec = profRankNum >= 4 ? 4 : profRankNum === 3 ? 3 : 2;
    wepSpecBonus = level >= 15 ? baseSpec * 2 : baseSpec;
  }

  const strMod = Number(mods?.STR ?? 0);
  const dexMod = Number(mods?.DEX ?? 0);
  const diceCount = 1 + extraStrikingDice;

  // Parse suggestedAttacks string into primary (1d8 -> 1d10 Enshrouded) & agile (1d6 -> 1d8 Enshrouded) strikes
  const rawParts = String(avType.suggestedAttacks || "Claw (slashing), Jaws (piercing)")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  return rawParts.map((part, idx) => {
    const m = part.match(/^([^(]+)(?:\(([^)]+)\))?/);
    const name = (m ? m[1] : part).trim();
    const damageType = (m && m[2] ? m[2] : "slashing").trim();
    const isAgile = idx > 0 || /claw|fist|wing|tentacle/i.test(name);

    // Base Avatar die (1d6 agile / 1d8 primary) -> Enshrouded steps up +1 die size (1d8 / 1d10)!
    // Ideal Host (Lv 20) steps up +1 more size when dealing Avatar element / Fusion damage!
    let dieSide = isAgile ? "d6" : "d8";
    dieSide = STEP_DIE[dieSide] || dieSide; // Enshrouded +1 size!
    if (hasIdealHost) {
      dieSide = STEP_DIE[dieSide] || dieSide;
    }

    const useDex = isAgile && dexMod > strMod;
    const atkAttrKey = useDex ? "DEX" : "STR";
    const atkAttrMod = useDex ? dexMod : strMod;
    const totalAttack = atkAttrMod + profBonus + potencyBonus;
    const flatDamage = strMod + wepSpecBonus;

    // Voidsent Shadow Strike (+1 shadow) & Sin Eater Hallowed Strikes (+1 holy)
    const extraElementalBonus =
      avType.id === "voidsent"
        ? "+1 shadow"
        : avType.id === "sin-eater"
        ? "+1 holy"
        : null;

    const riderNotes = [];
    if (hasWyvernVenom) {
      const poisonAmt = diceCount >= 3 ? 2 : 1;
      riderNotes.push(`+${poisonAmt} persistent poison (Wyvern Venom)`);
    }
    if (hasBloodyClaws && /slashing|piercing/i.test(damageType)) {
      riderNotes.push(
        `Crit: 1d6${potencyBonus > 0 ? `+${potencyBonus}` : ""} persistent bleed (Bloody Claws)`
      );
    }

    const traits = ["Unarmed"];
    if (isAgile) traits.push("Agile", "Finesse");
    if (avType.id === "sin-eater") traits.push("Holy");
    if (level >= 5 || hasIdealHost) traits.push("Reach");
    if (adaptTrait && idx === 0) traits.push(adaptTrait);
    if (hasIdealHost || hasPrimExemplar || (hasPrimHeart && idx === 0)) {
      traits.push("Fusion", avInfo.element || "Shadow");
    }
    if (hasDualHeart && dualEl && (hasPrimExemplar || idx === 0)) {
      traits.push(`Versatile ${dualEl}`);
    }

    return {
      id: `enshrouded-strike-${idx}`,
      name,
      isAgile,
      attackBonus: totalAttack,
      attackAttrKey: atkAttrKey,
      attackAttrMod: atkAttrMod,
      profBonus,
      profRankNum,
      potencyBonus,
      damageDice: `${diceCount}${dieSide}`,
      baseAvatarDie: isAgile ? "1d6" : "1d8",
      extraStrikingDice,
      flatDamage,
      strMod,
      wepSpecBonus,
      damageType,
      extraElementalBonus,
      riderNotes,
      traits: Array.from(new Set(traits)),
      hasIdealHost
    };
  });
}

/**
 * Enshrouded Skill Benefit (Reaper Lv 11+):
 * Applies to Athletics, Acrobatics, and Intimidation:
 * - If Avatar's total bonus > Reaper's total bonus, use Avatar's total bonus!
 * - If Reaper's total bonus >= Avatar's total bonus, gain a +2 status bonus!
 */
const ENSHROUDED_SKILL_ATTR = {
  athletics: "str",
  acrobatics: "dex",
  intimidation: "cha"
};

export function getEnshroudedSkillBonus(
  skillName,
  reaperTotal,
  reaperRank = 0,
  character = {},
  activeClass = null
) {
  const isReaper =
    String(activeClass?.id || character?.classId || "").toLowerCase() === "reaper";
  if (!isReaper || getEffectiveReaperState(character) !== "enshrouded") return null;

  const key = String(skillName || "").trim().toLowerCase();
  const attrKey = ENSHROUDED_SKILL_ATTR[key];
  if (!attrKey) return null;

  const resolved = resolveActiveReaperAvatarData(character);
  if (!resolved) return null;
  const { avType, effVar } = resolved;

  const level = Number(character?.level) || 1;
  const avStat = Number(effVar?.[attrKey] ?? 0);

  // Avatar shares Reaper's skill proficiency rank, plus its own starting trained skills & Dual Studies Avatar skill
  let avRank = Number(reaperRank) || 0;
  if (
    (avType.skills || []).some((s) => String(s || "").trim().toLowerCase() === key)
  ) {
    avRank = Math.max(avRank, 1);
  }
  const dualAvSkill = String(
    getReaperFeatSubChoice(character, "dual studies")?.avatarSkill?.name || ""
  )
    .trim()
    .toLowerCase();
  if (dualAvSkill && dualAvSkill === key) {
    avRank = Math.max(avRank, level >= 7 ? 2 : 1);
  }

  const avProf = avRank > 0 ? level + avRank * 2 : 0;
  const avTotal = avStat + avProf;

  if (avTotal > reaperTotal) {
    return {
      mode: "override",
      finalTotal: avTotal,
      delta: avTotal - reaperTotal,
      avatarTotal: avTotal,
      badgeLabel: `Enshrouded (Avatar ${avTotal >= 0 ? `+${avTotal}` : avTotal})`,
      source: "Enshrouded (Avatar Skill Bonus)",
      note: `Your Avatar's ${skillName} (+${avTotal}) is higher than yours (${reaperTotal >= 0 ? `+${reaperTotal}` : reaperTotal}), so you use your Avatar's total bonus while Enshrouded.`
    };
  }

  return {
    mode: "status",
    finalTotal: reaperTotal + 2,
    delta: 2,
    avatarTotal: avTotal,
    badgeLabel: "+2 Enshrouded (Status)",
    source: "Enshrouded (+2 Status Bonus)",
    note: `Your ${skillName} (${reaperTotal >= 0 ? `+${reaperTotal}` : reaperTotal}) is at least as high as your Avatar's (${avTotal >= 0 ? `+${avTotal}` : avTotal}), so you gain a +2 status bonus while Enshrouded.`
  };
}

/**
 * Returns active Enshrouded Avatar abilities, size/reach, Quickened & Wyvern Breath summary
 * for OffenseTab and ReaperCombatBar.
 */
export function getEnshroudedBenefitsSummary(character = {}, mods = {}, activeClass = null) {
  const isReaper =
    String(activeClass?.id || character?.classId || "").toLowerCase() === "reaper";
  if (!isReaper || getEffectiveReaperState(character) !== "enshrouded") return null;

  const resolved = resolveActiveReaperAvatarData(character);
  if (!resolved) return null;
  const { avInfo, avType } = resolved;
  const level = Number(character?.level) || 1;
  const owned = getOwnedFeatNamesLower(character);

  const keyAttrMod = Math.max(Number(mods?.STR ?? 0), Number(mods?.WIS ?? 0));
  const classDcRank = level >= 17 ? 3 : level >= 9 ? 2 : 1;
  const classDC = 10 + keyAttrMod + level + classDcRank * 2;

  const sizeLabel = owned.has("towering avatar")
    ? "Huge (15 ft reach — Towering Avatar)"
    : owned.has("hulking avatar")
    ? "Large (10 ft reach — Hulking Avatar)"
    : "Medium / Base Size";

  const avatarAbilities = (avType.abilities || []).filter(
    (ab) => (Number(ab?.level) || 1) <= level
  );

  const breathWeapon =
    avType.id === "wyvern"
      ? {
          dice: `${Math.max(1, Math.ceil(level / 2))}d6`,
          element: avInfo.element || "Fire",
          area: character?.classCompanion?.breathArea || "30-foot cone",
          dc: classDC
        }
      : null;

  const hasSpiritSurge =
    owned.has("spirit surge (reaper)") || owned.has("spirit surge");

  return {
    avatarName: avInfo.typeName || avType.name,
    element: avInfo.element || "Shadow",
    sizeLabel,
    classDC,
    avatarAbilities,
    breathWeapon,
    hasIdealHost: owned.has("ideal host"),
    hasPrimordialResilience: owned.has("primordial resilience"),
    hasPreternaturalSenses: owned.has("preternatural senses"),
    hasBloodyClaws: owned.has("bloody claws"),
    hasWyvernVenom: owned.has("wyvern venom"),
    spiritSurge: hasSpiritSurge
      ? {
          dice: level >= 16 ? "2d6" : "1d6",
          acSaveBonus: level >= 16 ? 2 : 1
        }
      : null
  };
}

/**
 * Returns Reaper conditional save & defensive protection notes for DefenseTab
 * (Primordial Resilience, Avatar's Protection saves, Preternatural Senses, Spirit Surge).
 */
export function getReaperDefenseNotes(character = {}, activeClass = null) {
  const isReaper =
    String(activeClass?.id || character?.classId || "").toLowerCase() === "reaper";
  if (!isReaper) return [];

  const level = Number(character?.level) || 1;
  const owned = getOwnedFeatNamesLower(character);
  const rState = getEffectiveReaperState(character);
  const isShroudOn = rState === "shrouded" || rState === "enshrouded";
  const avInfo = getReaperAvatarInfo(character);
  const el = avInfo.element || "Avatar Element";
  const notes = [];

  if (owned.has("primordial resilience") && isShroudOn) {
    notes.push({
      id: "reaper-primordial-resilience",
      title: `Primordial Resilience (${rState === "enshrouded" ? "Enshrouded" : "Hunter's Shroud"})`,
      detail: "+1 status bonus to all saving throws against magic while Hunter's Shroud or Enshrouded is active."
    });
  }

  if (owned.has("avatar's protection")) {
    notes.push({
      id: "reaper-avatars-protection-save",
      title: `Avatar's Protection (${el} Saves)`,
      detail: `+1 status bonus to all saving throws against effects with the ${el} damage type.`
    });
  }

  if (owned.has("preternatural senses")) {
    notes.push({
      id: "reaper-preternatural-senses",
      title: "Preternatural Senses (Adaptation)",
      detail: "No flat check required to target concealed creatures; you are not off-guard to hidden creatures."
    });
  }

  if (
    rState === "enshrouded" &&
    (owned.has("spirit surge (reaper)") || owned.has("spirit surge"))
  ) {
    const bonus = level >= 16 ? "+2" : "+1";
    const dice = level >= 16 ? "2d6" : "1d6";
    notes.push({
      id: "reaper-spirit-surge",
      title: "Spirit Surge (Enshrouded — 1 min)",
      detail: `${bonus} bonus to AC & all saving throws (doubled vs sleep/paralysis) while Enshrouded; spear/polearm Strikes deal +${dice} ${el} damage.`
    });
  }

  return notes;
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
