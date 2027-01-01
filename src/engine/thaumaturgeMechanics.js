/**
 * thaumaturgeMechanics.js
 * ---------------------------------------------------------------------------
 * Dedicated rules & combat-state engine for the FF2E Thaumaturge class:
 *   - Enochian 3-round (or 6-round w/ Enhanced Enochian) state & 2-round
 *     Recovery cooldown tracker with automatic Stupefied 1 application
 *   - Enochian (+2 x Rank) & Dangerous Magicks (+Rank) non-stacking status
 *     damage bonus math + clickable Spell Damage breakdown helper
 *   - Live auto-heightened Astral Cantrip Manifestation damage/effect previews
 *   - Live scaled Enochian action previews (Scathing Stare, Calamity, Foul, Manafont)
 *   - Conditional defense notes (Dark Mind, Undying Conviction, Necromancer's
 *     Visage, Energy Ablation)
 * ---------------------------------------------------------------------------
 */

import { computeSpellcastingProficiencies } from "./featEffectsEngine";

export function isThaumaturgeClass(character = {}, activeClass = null) {
  return (
    String(activeClass?.id || character?.classId || "").trim().toLowerCase() ===
    "thaumaturge"
  );
}

export function getOwnedThaumaturgeFeatNames(character = {}) {
  const level = Number(character?.level) || 1;
  const set = new Set();
  const add = (val, slotLvl = 1) => {
    if (!val || slotLvl > level) return;
    if (typeof val === "string") {
      const s = val.trim().toLowerCase();
      if (s) set.add(s);
    } else if (typeof val === "object") {
      const s = String(val.name || "").trim().toLowerCase();
      if (s) set.add(s);
    }
  };
  for (const [slotKey, val] of Object.entries(character?.selectedFeats || {})) {
    if (!val || typeof val !== "object") continue;
    const m = String(slotKey).match(/lvl-(\d+)/i) || String(slotKey).match(/(\d+)$/);
    const slotLvl = Number(val.slotLevel ?? (m ? m[1] : val.level)) || 1;
    add(val, slotLvl);
  }
  for (const [parentKey, subMap] of Object.entries(character?.featSubChoices || {})) {
    if (!subMap || typeof subMap !== "object") continue;
    const m = String(parentKey).match(/(\d+)$/);
    const slotLvl = m ? Number(m[1]) : 1;
    for (const subVal of Object.values(subMap)) {
      add(subVal, parentKey === "heritage" ? 1 : slotLvl);
    }
  }
  return set;
}

/**
 * Resolves the Thaumaturge's live Enochian tracker state & owned Enochian/Focus feats.
 */
export function getThaumaturgeEnochianState(character = {}, activeClass = null) {
  const isThm = isThaumaturgeClass(character, activeClass);
  const owned = getOwnedThaumaturgeFeatNames(character);
  const hasEnhancedEnochian = owned.has("enhanced enochian");
  const maxRounds = hasEnhancedEnochian ? 6 : 3;

  const raw = character?.enochianState || {};
  const phase =
    raw.phase === "active" || raw.phase === "recovery" ? raw.phase : "ready";
  const roundsLeft =
    phase === "active"
      ? Math.max(1, Math.min(maxRounds, Number(raw.roundsLeft) || maxRounds))
      : 0;
  const currentRound =
    phase === "active" ? Math.max(1, maxRounds - roundsLeft + 1) : 0;
  const recoveryRoundsLeft =
    phase === "recovery"
      ? Math.max(1, Math.min(2, Number(raw.recoveryRoundsLeft) || 2))
      : 0;

  return {
    isThaumaturge: isThm,
    phase, // "ready" | "active" | "recovery"
    isActive: isThm && phase === "active",
    isRecovery: isThm && phase === "recovery",
    roundsLeft,
    currentRound,
    maxRounds,
    recoveryRoundsLeft,
    stupefiedNotified: Boolean(raw.stupefiedNotified && phase === "recovery"),
    hasEnhancedEnochian,
    hasDangerousMagicks: owned.has("dangerous magicks"),
    hasVoidpactPresence: owned.has("voidpact presence"),
    hasCalamity: owned.has("calamity"),
    hasBetweenTheLines: owned.has("between the lines"),
    hasFoul: owned.has("foul"),
    hasOsmose: owned.has("osmose"),
    hasScathingStare: owned.has("scathing stare"),
    hasManafont: owned.has("manafont"),
    hasDeepestWellspring: owned.has("deepest wellspring"),
    hasSignatureExpansion: owned.has("signature spell expansion"),
    hasDarkMind: owned.has("dark mind"),
    hasUndyingConviction: owned.has("undying conviction"),
    hasNecromancersVisage: owned.has("necromancer's visage"),
    hasEnergyAblation: owned.has("energy ablation"),
    osmoseUsed: Boolean(character?.thaumaturgeDaily?.osmoseUsed)
  };
}

/**
 * Adds Stupefied 1 (tagged source: "Enochian") if the character doesn't already
 * have a higher Stupefied value.
 */
function applyEnochianStupefiedCondition(conditions = []) {
  const list = Array.isArray(conditions) ? [...conditions] : [];
  const idx = list.findIndex(
    (c) => String(c?.id || c?.name || "").trim().toLowerCase() === "stupefied"
  );
  if (idx === -1) {
    list.push({
      id: "stupefied",
      name: "Stupefied",
      value: 1,
      source: "Enochian"
    });
    return list;
  }
  const existing = list[idx];
  const val = Math.max(1, Number(existing?.value) || 1);
  if (val <= 1) {
    list[idx] = { ...existing, value: 1, source: existing.source || "Enochian" };
  }
  return list;
}

/**
 * Removes Stupefied 1 ONLY if it was auto-applied by Enochian (and still value 1).
 */
function clearEnochianStupefiedCondition(conditions = []) {
  const list = Array.isArray(conditions) ? conditions : [];
  return list.filter((c) => {
    const isStup =
      String(c?.id || c?.name || "").trim().toLowerCase() === "stupefied";
    if (!isStup) return true;
    const val = Math.max(1, Number(c?.value) || 1);
    return !(c?.source === "Enochian" && val === 1);
  });
}

/**
 * Pure state-transition reducer for the Enochian Tracker Bar.
 * Handles auto-toggling Stupefied 1 upon entering Recovery and clearing it
 * when Recovery finishes (or when Reset is clicked).
 */
export function transitionEnochianState(prev = {}, action = "enter") {
  const owned = getOwnedThaumaturgeFeatNames(prev);
  const maxRounds = owned.has("enhanced enochian") ? 6 : 3;
  const cur = prev?.enochianState || { phase: "ready" };

  if (action === "enter") {
    return {
      ...prev,
      enochianState: {
        phase: "active",
        roundsLeft: maxRounds,
        recoveryRoundsLeft: 0,
        stupefiedNotified: false
      }
    };
  }

  if (action === "calamity" || action === "end") {
    return {
      ...prev,
      conditions: applyEnochianStupefiedCondition(prev.conditions),
      enochianState: {
        phase: "recovery",
        roundsLeft: 0,
        recoveryRoundsLeft: 2,
        stupefiedNotified: true
      }
    };
  }

  if (action === "nextRound") {
    if (cur.phase === "active") {
      const nextRounds = (Number(cur.roundsLeft) || maxRounds) - 1;
      if (nextRounds <= 0) {
        return {
          ...prev,
          conditions: applyEnochianStupefiedCondition(prev.conditions),
          enochianState: {
            phase: "recovery",
            roundsLeft: 0,
            recoveryRoundsLeft: 2,
            stupefiedNotified: true
          }
        };
      }
      return {
        ...prev,
        enochianState: {
          phase: "active",
          roundsLeft: nextRounds,
          recoveryRoundsLeft: 0,
          stupefiedNotified: false
        }
      };
    }

    if (cur.phase === "recovery") {
      const nextRec = (Number(cur.recoveryRoundsLeft) || 2) - 1;
      if (nextRec <= 0) {
        return {
          ...prev,
          conditions: clearEnochianStupefiedCondition(prev.conditions),
          enochianState: {
            phase: "ready",
            roundsLeft: 0,
            recoveryRoundsLeft: 0,
            stupefiedNotified: false
          }
        };
      }
      return {
        ...prev,
        enochianState: {
          phase: "recovery",
          roundsLeft: 0,
          recoveryRoundsLeft: nextRec,
          stupefiedNotified: false
        }
      };
    }
    return prev;
  }

  if (action === "dismissStupefiedNotice") {
    return {
      ...prev,
      enochianState: {
        ...cur,
        stupefiedNotified: false
      }
    };
  }

  // "reset"
  return {
    ...prev,
    conditions: clearEnochianStupefiedCondition(prev.conditions),
    enochianState: {
      phase: "ready",
      roundsLeft: 0,
      recoveryRoundsLeft: 0,
      stupefiedNotified: false
    }
  };
}

/**
 * Checks whether a spell has a non-instantaneous Duration (Enochian & Dangerous
 * Magicks apply ONLY to damaging spells that don't have a duration).
 */
export function spellHasDuration(spell = {}) {
  const durField = String(spell?.duration || "").trim().toLowerCase();
  if (durField && durField !== "—" && durField !== "-" && durField !== "none" && durField !== "instantaneous") {
    return true;
  }
  const desc = String(spell?.description || "");
  const headerLine = desc.split("\n")[0] || "";
  if (/\bDuration\s+(?!—|-|none|instantaneous|varies\s*$)/i.test(headerLine)) {
    return true;
  }
  if (/(?:^|\n)\s*Duration\s+(?!—|-|none|instantaneous)/i.test(desc.slice(0, 260))) {
    return true;
  }
  return false;
}

/**
 * Computes the Thaumaturge's live status damage bonus for a spell cast at `castRank`:
 *   - Enochian Active: +2 * castRank (status bonus, non-duration Thaumaturge spells)
 *   - Dangerous Magicks (Lv 1): +1 * castRank (status bonus, non-duration spell-slot spells)
 * Note: Status bonuses do not stack, so Enochian (+2*Rank) overrides Dangerous Magicks (+Rank) while active.
 */
export function getThaumaturgeSpellDamageBonus(
  character = {},
  activeClass = null,
  spell = null,
  castRank = 0,
  effectResult = null,
  opts = {}
) {
  if (!isThaumaturgeClass(character, activeClass)) return null;
  if (!spell) return null;

  const isCantrip =
    Boolean(opts?.isCantrip) ||
    Number(spell?.rank ?? spell?.level) === 0 ||
    (Array.isArray(spell?.traits) &&
      spell.traits.some((t) => String(t).trim().toLowerCase() === "cantrip"));

  const charLvl = Math.max(1, Number(character?.level) || 1);
  const rk = isCantrip
    ? Math.max(1, Number(castRank) || Math.ceil(charLvl / 2))
    : Number(castRank) || 0;
  if (rk < 1) return null;

  // Only applies to damaging spells
  const effectKind = effectResult?.effectKind;
  if (effectKind && effectKind !== "damage") return null;
  if (!effectKind && !/\bdamage\b/i.test(String(spell.description || ""))) {
    return null;
  }

  // Only applies to spells without a duration
  if (spellHasDuration(spell)) return null;

  const st = getThaumaturgeEnochianState(character, activeClass);
  if (st.isActive) {
    return {
      bonus: rk * 2,
      source: "Enochian",
      shortLabel: `+${rk * 2} Enochian`,
      note:
        !isCantrip && st.hasDangerousMagicks
          ? `Enochian grants +${rk * 2} status bonus to damage (2 × Rank ${rk}). Overrides Dangerous Magicks (+${rk}) because status bonuses don't stack.`
          : `Enochian grants +${rk * 2} status bonus to damage (2 × ${
              isCantrip ? "Cantrip " : ""
            }Rank ${rk}) on non-duration Thaumaturge spells.`
    };
  }

  // Dangerous Magicks applies only to spells cast from spell slots (not cantrips)
  if (!isCantrip && st.hasDangerousMagicks) {
    return {
      bonus: rk,
      source: "Dangerous Magicks",
      shortLabel: `+${rk} Dang. Mag.`,
      note: `Dangerous Magicks (Lv 1) grants +${rk} status bonus to damage (Rank ${rk}) on non-duration spells cast from spell slots.`
    };
  }

  return null;
}

/**
 * Computes live auto-heightened Manifestation damage / effect previews at the
 * Thaumaturge's current cantrip rank (Math.ceil(level / 2)).
 */
export function computeManifestationPreview(man = {}, level = 1, intMod = 0) {
  const lvl = Math.max(1, Number(level) || 1);
  const cRank = Math.max(1, Math.ceil(lvl / 2));
  const nm = String(man?.name || man?.cantripName || "").trim().toLowerCase();

  if (nm.includes("mysidian fire")) {
    return {
      badge: `${cRank}d10 + ${cRank} splash fire (Melee: ${cRank}d12) • Crit +${cRank}d4 pers.`,
      detail: `Auto-heightened to Rank ${cRank}: Ranged 60 ft (${cRank}d10 + ${cRank} splash fire) or Melee +5 ft reach (${cRank}d12 + ${cRank} splash fire; you ignore splash). Crit: +${cRank}d4 persistent fire.`,
      tone: "rose"
    };
  }

  if (nm.includes("mysidian blizzard")) {
    const weakFail = cRank;
    const weakCrit = cRank + 2;
    return {
      badge: `${cRank}d10 ice • Fail: Weak ${weakFail} Fire (Crit: ${weakCrit})`,
      detail: `Auto-heightened to Rank ${cRank}: 120 ft ray dealing ${cRank}d10 ice damage + Fortitude save (Fail: Weakness ${weakFail} to fire & -1 status to Reflex 1 rd; Crit Fail: Weakness ${weakCrit}).`,
      tone: "sky"
    };
  }

  if (nm.includes("mysidian shadow")) {
    return {
      badge: `${cRank}d8 shadow • Gain ½ dmg Temp HP (1 min)`,
      detail: `Auto-heightened to Rank ${cRank}: 30 ft range dealing ${cRank}d8 shadow damage to living creatures; gain Temp HP equal to half the damage taken (lasts 1 min).`,
      tone: "violet"
    };
  }

  if (nm.includes("ghost sound")) {
    const range = cRank >= 3 ? "180 ft" : "120 ft";
    const targets = cRank >= 5 ? "up to 5 foes" : cRank >= 3 ? "up to 3 foes" : "1 foe";
    return {
      badge: `${range} • ${targets} (Will: Frightened 1 / 2)`,
      detail: `Auto-heightened to Rank ${cRank}: Cast up to ${range} around corners; ${targets} within 15 ft make a Will save (Fail: Frightened 1; Crit Fail: Frightened 2).`,
      tone: "violet"
    };
  }

  if (nm.includes("jammer")) {
    const steps = Math.floor((cRank - 1) / 2);
    const dice = 1 + steps * 2;
    const stupRounds = 1 + steps;
    return {
      badge: `30-ft cone • ${dice}d10 dmg • Fail: Stupefied 1 (${stupRounds} rd${stupRounds > 1 ? "s" : ""})`,
      detail: `Auto-heightened to Rank ${cRank} (+2 heightening steps: ${steps}): 30-ft cone dealing ${dice}d10 non-elemental damage; Fail: Stupefied 1 for ${stupRounds} rd${stupRounds > 1 ? "s" : ""}; Crit Fail: Stupefied 2 + Deafened 1 min.`,
      tone: "amber"
    };
  }

  if (nm.includes("mysidian stun")) {
    const steps = Math.floor((cRank - 1) / 2);
    const dice = 1 + steps * 2;
    const weakFail = 1 + steps;
    const weakCrit = 3 + steps;
    const modStr = intMod >= 0 ? `+${intMod}` : `${intMod}`;
    return {
      badge: `120 ft • ${dice}d10${modStr} mental • Weak ${weakFail}/${weakCrit} Phys`,
      detail: `Auto-heightened to Rank ${cRank} (+2 heightening steps: ${steps}): 120 ft range dealing ${dice}d10${modStr} mental (may drop Nonlethal). Fail: Weakness ${weakFail} physical & -1 Will; Crit Fail: Weakness ${weakCrit} & Stunned 1.`,
      tone: "amber"
    };
  }

  if (nm.includes("manawall")) {
    return {
      badge: `Resistance ${2 + cRank} Physical (1 rd)`,
      detail: `Substitute Manifestation (Rank ${cRank}): Gain resistance ${2 + cRank} to physical damage until the start of your next turn.`,
      tone: "emerald"
    };
  }

  if (nm.includes("rend space")) {
    return {
      badge: `20-ft Aura • ${cRank}d6 shadow (Basic Reflex, Crit: Prone)`,
      detail: `Substitute Manifestation (Rank ${cRank}, 2+ action cantrip): Aura up to 20-ft emanation dealing ${cRank}d6 shadow damage (basic Reflex; Crit Fail: Prone).`,
      tone: "rose"
    };
  }

  if (nm.includes("warped spell")) {
    return {
      badge: `Originate from square within 30 ft`,
      detail: "Substitute Manifestation: Determine range, line of sight, line of effect, and cover from any square within 30 ft.",
      tone: "sky"
    };
  }

  if (nm.includes("aetheric signature")) {
    return {
      badge: `Target Glows 1 min (Invisible→Concealed, Concealed→Visible)`,
      detail: "Substitute Manifestation: Hit/failed-save target glows for 1 minute, reducing Invisible to Concealed and negating Concealed.",
      tone: "sky"
    };
  }

  return null;
}

/**
 * Returns live scaled Thaumaturge action previews (Scathing Stare, Calamity, Foul, Manafont).
 */
export function getThaumaturgeActionPreviews(character = {}, activeClass = null, mods = {}) {
  if (!isThaumaturgeClass(character, activeClass)) return null;
  const level = Math.max(1, Number(character?.level) || 1);
  const cRank = Math.max(1, Math.ceil(level / 2));
  const intMod = Number(mods?.INT ?? 0);
  const spProfs = computeSpellcastingProficiencies(character, activeClass);
  const spellDC =
    10 + intMod + (Number(spProfs?.spellDC?.effectiveProfBonus) || (level + 2));

  return {
    cantripRank: cRank,
    spellDC,
    manafontHpCost: cRank * 4,
    scathingStare: {
      dice: `${cRank}d4 unaspected`,
      dc: spellDC,
      label: `${cRank}d4 unaspected • 30 ft • Basic Ref DC ${spellDC}`
    },
    calamity: {
      dice: `${level}d6 shadow`,
      dc: spellDC,
      label: `${level}d6 shadow • 20-ft emanation • Basic Ref DC ${spellDC} (Ends Enochian)`
    },
    foul: {
      dice: "10d6 shadow",
      dc: spellDC,
      label: `10d6 shadow • 15-ft chain burst • Basic Ref DC ${spellDC}`
    }
  };
}

/**
 * Returns Thaumaturge conditional save & defensive notes for DefenseTab.
 */
export function getThaumaturgeDefenseNotes(character = {}, activeClass = null) {
  if (!isThaumaturgeClass(character, activeClass)) return [];
  const st = getThaumaturgeEnochianState(character, activeClass);
  const notes = [];

  if (st.hasDarkMind) {
    notes.push({
      id: "thm-dark-mind",
      title: "Dark Mind (Lv 8)",
      detail: "+1 status bonus to all saving throws against spells and magical effects."
    });
  }

  if (st.hasUndyingConviction) {
    notes.push({
      id: "thm-undying-conviction",
      title: "Undying Conviction (Lv 4 — 30-ft Aura)",
      detail: "Undead minions under your control within 30 feet gain a +2 status bonus to saves against holy damage and Will saves against effects that would make them controlled."
    });
  }

  if (st.hasNecromancersVisage) {
    notes.push({
      id: "thm-necromancers-visage",
      title: "Necromancer's Visage (Lv 12 — Passive Aura)",
      detail: "Undead creatures 2+ levels lower than you must attempt a Will save vs your Spell DC each time they try to attack you (Fail: action wasted & can't attack you this turn; Crit Fail: can't attack while Visage persists)."
    });
  }

  if (st.hasEnergyAblation) {
    notes.push({
      id: "thm-energy-ablation",
      title: "Energy Ablation (Lv 2 — Spellshape)",
      detail: "When casting an energy-damaging spell, gain resistance equal to the spell's rank to an energy damage type of your choice until the end of your next turn."
    });
  }

  return notes;
}
