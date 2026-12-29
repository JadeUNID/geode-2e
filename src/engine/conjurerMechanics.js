/**
 * conjurerMechanics.js
 * ---------------------------------------------------------------------------
 * Centralized Conjurer class helpers:
 *   - Owned Conjurer feats (including Order-granted Lv 1 bonus feats & Order Explorer sub-choices)
 *   - Order -> Focus Spell & Bonus Feat mappings
 *   - Active Cure / Healing Font modifier pills
 *   - Blood Lily (Afflatus Solace / Misery / Rapture) damage scaling & checks
 *   - Conditional defense notes (Steadying Stone, Poison Resistance, Wandering Oasis, Friend of the Elementals)
 * ---------------------------------------------------------------------------
 */

export const CONJURER_ORDER_META = {
  "baronian-order": {
    id: "baronian-order",
    name: "Baronian Order",
    skill: "Society",
    bonusFeatName: "Archer of Baron",
    focusSpellName: "Shooting Star - Conjurer",
    focusSpellDisplay: "Shooting Star"
  },
  "geomancer-order": {
    id: "geomancer-order",
    name: "Geomancer Order",
    skill: "Nature",
    bonusFeatName: "Steadying Stone",
    focusSpellName: "Elemental Wrath",
    focusSpellDisplay: "Elemental Wrath"
  },
  "white-mage-order": {
    id: "white-mage-order",
    name: "White Mage Order",
    skill: "Medicine",
    bonusFeatName: "Holy Castigation",
    focusSpellName: "Glare - Conjurer",
    focusSpellDisplay: "Glare"
  }
};

export function getAllOwnedFeatNamesLower(character = {}, activeClass = null, activeSubclass = null) {
  const names = new Set();
  const level = Number(character?.level) || 1;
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

  for (const [slotKey, val] of Object.entries(character?.selectedFeats || {})) {
    if (!val || typeof val !== "object") continue;
    const m = String(slotKey).match(/lvl-(\d+)/i) || String(slotKey).match(/(\d+)$/);
    const slotLvl = Number(val.slotLevel ?? (m ? m[1] : val.level)) || 1;
    if (slotLvl <= level) add(val);
  }
  for (const [parentKey, subMap] of Object.entries(character?.featSubChoices || {})) {
    if (!subMap || typeof subMap !== "object") continue;
    const m = String(parentKey).match(/(\d+)$/);
    const slotLvl = m ? Number(m[1]) : 1;
    if (parentKey !== "heritage" && slotLvl > level) continue;
    for (const subVal of Object.values(subMap)) {
      if (subVal && typeof subVal === "object") add(subVal);
    }
  }

  // Also include auto-granted Lv 1 Order bonus feat for Conjurer!
  const subId = String(activeSubclass?.id || character?.subclassId || "").trim().toLowerCase();
  const orderMeta = CONJURER_ORDER_META[subId];
  if (orderMeta?.bonusFeatName) {
    names.add(orderMeta.bonusFeatName.toLowerCase());
  }

  return names;
}

export function hasConjurerArcherOfBaron(character = {}, activeSubclass = null) {
  const names = getAllOwnedFeatNamesLower(character, null, activeSubclass);
  return names.has("archer of baron");
}

/**
 * Returns all Conjurer Orders unlocked via Order Explorer (excluding primary order).
 */
export function getExploredConjurerOrders(character = {}) {
  const primarySubId = String(character?.subclassId || "").trim().toLowerCase();
  const level = Number(character?.level) || 1;
  const out = [];
  const seen = new Set();

  for (const [parentKey, subMap] of Object.entries(character?.featSubChoices || {})) {
    if (!subMap?.exploredSubclass) continue;
    const m = String(parentKey).match(/(\d+)$/);
    const slotLvl = m ? Number(m[1]) : 1;
    if (slotLvl > level) continue;
    const ex = subMap.exploredSubclass;
    const id = String(ex.id || "").trim().toLowerCase();
    if (!id || id === primarySubId || seen.has(id)) continue;
    seen.add(id);
    const meta = CONJURER_ORDER_META[id];
    out.push(
      meta || {
        id,
        name: ex.name || id,
        focusSpellName: null,
        focusSpellDisplay: null
      }
    );
  }
  return out;
}

/**
 * Returns active Cure / Healing Font modifier pills for a Conjurer character.
 */
export function getActiveCureModifiers(character = {}, activeClass = null, activeSubclass = null) {
  const owned = getAllOwnedFeatNamesLower(character, activeClass, activeSubclass);
  const pills = [];

  if (owned.has("healing hands")) {
    pills.push({
      id: "healing-hands",
      label: "Healing Hands: d10s",
      detail: "Roll d10s instead of d8s whenever you cast Cure."
    });
  }
  if (owned.has("holy castigation")) {
    pills.push({
      id: "holy-castigation",
      label: "Holy Castigation: Damages Fiends",
      detail: "Cure spells damage fiends as though they were undead."
    });
  }
  if (owned.has("communal healing")) {
    pills.push({
      id: "communal-healing",
      label: "Communal Healing: +Rank HP 2nd Ally",
      detail: "Single-target Cure also heals another willing living creature in range by Cure's rank."
    });
  }
  if (owned.has("panic the dead")) {
    pills.push({
      id: "panic-the-dead",
      label: "Panic The Dead: Frightened/Fleeing",
      detail: "Undead failing save vs Cure become frightened 1 (fleeing on crit fail; mindless not immune)."
    });
  }
  if (owned.has("medica")) {
    pills.push({
      id: "medica",
      label: "Medica: 60-ft Cone Option",
      detail: "Area Cure can be shaped as a 60-foot cone instead of a 30-foot emanation."
    });
  }
  if (owned.has("radiant infusion")) {
    pills.push({
      id: "radiant-infusion",
      label: "Radiant Infusion (◆): +1d6–3d6 Holy",
      detail: "Spellshape: Single-target Cure ally deals +1d6 holy (+2d6 at R5+, +3d6 at R8+) on melee/unarmed Strikes."
    });
  }
  if (owned.has("martyr")) {
    pills.push({
      id: "martyr",
      label: "Martyr (◆): Sacrifice 1d8/Rank HP",
      detail: "Spellshape (Font): Lose 1d8 HP/rank to restore an equal bonus amount to a single ally."
    });
  }
  if (owned.has("heroic recovery")) {
    pills.push({
      id: "heroic-recovery",
      label: "Heroic Recovery (◆): +5 ft, +1 Atk/Dmg, Free Stand",
      detail: "Spellshape: Target gains +5 ft Speed, +1 status atk/dmg for 1 round & free Stand."
    });
  }
  if (owned.has("defensive recovery")) {
    pills.push({
      id: "defensive-recovery",
      label: "Defensive Recovery (◆): +2 AC & Saves",
      detail: "Spellshape: Target gains +2 status bonus to AC and saving throws for 1 round."
    });
  }
  if (owned.has("purifying spell")) {
    pills.push({
      id: "purifying-spell",
      label: "Purifying Spell (◆): Counteract Disease/Poison",
      detail: "Spellshape: Also attempt to counteract a disease or poison on the target (gains Water trait)."
    });
  }
  if (owned.has("fast channel")) {
    pills.push({
      id: "fast-channel",
      label: "Fast Channel: 2A = 3A Effect",
      detail: "Spending 2 actions on Cure can produce the 3-action emanation/cone effect."
    });
  }
  if (owned.has("resurrectionist")) {
    pills.push({
      id: "resurrectionist",
      label: "Resurrectionist: Fast Healing 5",
      detail: "Healing a dying or revived creature grants Fast Healing 5 for 1 minute."
    });
  }
  if (owned.has("plenary indulgence")) {
    pills.push({
      id: "plenary-indulgence",
      label: "Plenary Indulgence (◆): Free 1A Splash Cure",
      detail: "Spellshape: After 2-action Cure, also hit an adjacent creature with a free 1-action Cure of same rank."
    });
  }
  if (owned.has("divine benison")) {
    pills.push({
      id: "divine-benison",
      label: "Divine Benison (↺): Mitigate Damage",
      detail: "Reaction: Cast Cure to reduce incoming ally damage by a 1-action Cure roll."
    });
  }

  return pills;
}

/**
 * Computes Afflatus Misery heightened damage given heightened focus rank (5..10)
 * and number of Blood Lily Points spent (0..3).
 */
export function computeAfflatusMiseryDamage(focusRank = 5, liliesSpent = 0) {
  const rank = Math.max(5, Number(focusRank) || 5);
  const lilies = Math.max(0, Math.min(3, Number(liliesSpent) || 0));
  const perPacketDice = 4 + (rank - 5); // 4d8 at Rank 5, +1d8 per rank above 5
  const totalDice = perPacketDice * (1 + lilies);
  return {
    perPacketDice,
    totalDice,
    label: `${totalDice}d8 non-elemental${lilies > 0 ? ` (${lilies} Lily${lilies > 1 ? "s" : ""})` : " (Base)"}`
  };
}

/**
 * Returns Conjurer conditional defense / save / environmental notes for DefenseTab.
 */
export function getConjurerDefenseNotes(character = {}, activeClass = null, activeSubclass = null, ancestry = null, skillRankMap = {}) {
  const owned = getAllOwnedFeatNamesLower(character, activeClass, activeSubclass);
  const notes = [];
  const isDwarf =
    String(ancestry?.id || character?.ancestryId || "").toLowerCase().includes("dwarf") ||
    String(ancestry?.name || "").toLowerCase().includes("dwarf");

  if (owned.has("steadying stone")) {
    const bonus = isDwarf ? "+3" : "+2";
    notes.push({
      id: "steadying-stone",
      title: `Steadying Stone (${bonus} vs Shove / Trip / Prone)`,
      source: "Geomancer Order / Feat (Lv 1)",
      detail: `While on the ground, ${bonus} circumstance bonus to Fortitude/Reflex DC vs Shove & Trip and saves vs effects knocking you prone${isDwarf ? " (Dwarf bonus active!)" : " (+3 for Dwarf)"}. Acrobatics Balance successes on earth/rock become critical successes.`
    });
  }
  if (owned.has("poison resistance")) {
    notes.push({
      id: "poison-resistance-save",
      title: "Poison Resistance (+1 Saves vs Poisons)",
      source: "Conjurer Feat (Lv 2)",
      detail: "+1 status bonus to saving throws against poisons (in addition to Poison resistance equal to half your level)."
    });
  }
  if (owned.has("wandering oasis")) {
    const isLegSurv = Number(skillRankMap?.survival || 0) >= 4;
    notes.push({
      id: "wandering-oasis",
      title: isLegSurv
        ? "Wandering Oasis (Severe & Extreme Heat/Cold — 60 ft Aura)"
        : "Wandering Oasis (Severe Heat & Cold — 60 ft Aura)",
      source: "Conjurer Feat (Lv 12)",
      detail: isLegSurv
        ? "You and allies within 60 feet are protected from both severe AND extreme environmental heat and cold (Legendary Survival active)."
        : "You and allies within 60 feet are protected from severe environmental heat and cold (upgrades to extreme at Legendary Survival)."
    });
  }
  if (owned.has("friend of the elementals")) {
    notes.push({
      id: "friend-of-the-elementals",
      title: "Friend of the Elementals (+2 Saves vs Diseases & Conjury)",
      source: "Conjurer Feat (Lv 14)",
      detail: "You cease aging and gain a +2 status bonus to saving throws against diseases and conjury magic."
    });
  }
  if (owned.has("eternal blessing")) {
    const blessRank = Math.ceil((Number(character?.level) || 1) / 2);
    notes.push({
      id: "eternal-blessing",
      title: `Eternal Blessing (Constant Rank ${blessRank} Bless — 15 ft)`,
      source: "Conjurer Feat (Lv 16)",
      detail: "Continuously surrounded by a 15-foot Bless aura (+1 status bonus to attack rolls for you and allies in area)."
    });
  }

  return notes;
}
