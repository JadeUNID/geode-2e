/**
 * creatureAdjustments.js
 * ---------------------------------------------------------------------------
 * Official PF2E / FF2E Weak & Elite creature adjustment rules (Monster Core pg. 6).
 *
 * Returns structured adjustment metadata for every modified stat (level, AC, HP,
 * saves, perception, skills, Strike attack bonuses, Strike damage expressions,
 * and ability/spell DCs & spell attack rolls) so the UI can highlight every
 * changed number and display the exact delta + original value on hover.
 * ---------------------------------------------------------------------------
 */

export function formatSigned(val) {
  const n = Number(val) || 0;
  return n >= 0 ? `+${n}` : `${n}`;
}

export function getLevelAdjustment(baseLevel, mode) {
  const lvl = Number(baseLevel) || 0;
  if (mode === "elite") {
    const adjusted = lvl <= 0 ? lvl + 2 : lvl + 1;
    const delta = adjusted - lvl;
    return {
      original: lvl,
      adjusted,
      delta,
      changeLabel: `Elite: ${formatSigned(delta)} Level (Original: Creature ${lvl})`
    };
  }
  if (mode === "weak") {
    const adjusted = lvl === 1 ? -1 : lvl - 1;
    const delta = adjusted - lvl;
    return {
      original: lvl,
      adjusted,
      delta,
      changeLabel: `Weak: ${formatSigned(delta)} Level (Original: Creature ${lvl})`
    };
  }
  return { original: lvl, adjusted: lvl, delta: 0, changeLabel: "" };
}

export function getHpAdjustment(baseLevel, baseHp, mode) {
  const lvl = Number(baseLevel) || 0;
  const hp = Math.max(1, Number(baseHp) || 1);
  if (mode === "elite") {
    const delta = lvl >= 20 ? 30 : lvl >= 5 ? 20 : lvl >= 2 ? 15 : 10;
    return {
      original: hp,
      adjusted: hp + delta,
      delta,
      changeLabel: `Elite: +${delta} HP (Original: ${hp})`
    };
  }
  if (mode === "weak") {
    const rawDelta = lvl >= 21 ? -30 : lvl >= 6 ? -20 : lvl >= 3 ? -15 : -10;
    const adjusted = Math.max(1, hp + rawDelta);
    const actualDelta = adjusted - hp;
    return {
      original: hp,
      adjusted,
      delta: actualDelta,
      changeLabel: `Weak: ${formatSigned(actualDelta)} HP (Original: ${hp})`
    };
  }
  return { original: hp, adjusted: hp, delta: 0, changeLabel: "" };
}

/**
 * Adjusts a dice damage expression like "1d6+2", "2d8-1", "1d4", or "12" by delta (+2 or -2).
 */
export function adjustDamageExpression(expr, delta) {
  const raw = String(expr || "").trim();
  if (!raw || !delta) return { original: raw, adjusted: raw, changed: false };

  // Dice expression: NdM(+/-K)?
  const diceMatch = raw.match(/^(\d+d\d+)(?:\s*([+-])\s*(\d+))?$/i);
  if (diceMatch) {
    const dicePart = diceMatch[1];
    const sign = diceMatch[2] === "-" ? -1 : 1;
    const flat = diceMatch[3] ? sign * Number(diceMatch[3]) : 0;
    const nextFlat = flat + delta;
    let adjusted;
    if (nextFlat === 0) adjusted = dicePart;
    else if (nextFlat > 0) adjusted = `${dicePart}+${nextFlat}`;
    else adjusted = `${dicePart}${nextFlat}`;
    return { original: raw, adjusted, changed: true };
  }

  // Flat numeric damage: e.g. "6"
  if (/^\d+$/.test(raw)) {
    const orig = Number(raw);
    const next = Math.max(1, orig + delta);
    return { original: raw, adjusted: String(next), changed: next !== orig };
  }

  return { original: raw, adjusted: raw, changed: false };
}

/**
 * Splits a Perception string like "+7; low-light vision, scent (imprecise) 30 feet"
 * into segments so only the leading modifier is marked as adjusted.
 */
export function buildAdjustedPerceptionSegments(perceptionStr, mode) {
  const text = String(perceptionStr || "");
  if (!text || mode === "normal") return [{ text, changed: false }];
  const delta = mode === "elite" ? 2 : -2;
  const labelPrefix = mode === "elite" ? "Elite" : "Weak";

  const m = text.match(/^([+-]?\d+)(.*)$/);
  if (!m) return [{ text, changed: false }];
  const origNum = Number(m[1]);
  const adjNum = origNum + delta;
  return [
    {
      text: formatSigned(adjNum),
      changed: true,
      tooltip: `${labelPrefix}: ${formatSigned(delta)} Perception (Original: ${formatSigned(origNum)})`
    },
    ...(m[2] ? [{ text: m[2], changed: false }] : [])
  ];
}

/**
 * Splits a Skills string like "Acrobatics +7, Athletics +6, Stealth +7, Survival +7"
 * into segments so every numeric skill modifier is highlighted with its own hover tooltip.
 */
export function buildAdjustedSkillsSegments(skillsStr, mode) {
  const text = String(skillsStr || "");
  if (!text || mode === "normal") return [{ text, changed: false }];
  const delta = mode === "elite" ? 2 : -2;
  const labelPrefix = mode === "elite" ? "Elite" : "Weak";

  const segments = [];
  const re = /([+-]\d+)/g;
  let lastIndex = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, m.index), changed: false });
    }
    const origNum = Number(m[1]);
    const adjNum = origNum + delta;
    segments.push({
      text: formatSigned(adjNum),
      changed: true,
      tooltip: `${labelPrefix}: ${formatSigned(delta)} Skill modifier (Original: ${formatSigned(origNum)})`
    });
    lastIndex = re.lastIndex;
  }
  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), changed: false });
  }
  return segments;
}

/**
 * Parses a Strike line like:
 *   "Melee ◆ Jaws +9 (unarmed); Damage 1d6+2 piercing plus Knockdown"
 * and marks:
 *   - Attack bonus (+9 -> +7 / +11)
 *   - Primary Strike damage (1d6+2 -> 1d6 / 1d6+4)
 *   - Any inline DC inside attack text
 */
export function buildAdjustedAttackSegments(attackStr, mode) {
  const text = String(attackStr || "");
  if (!text || mode === "normal") return [{ text, changed: false }];
  const delta = mode === "elite" ? 2 : -2;
  const labelPrefix = mode === "elite" ? "Elite" : "Weak";

  const segments = [];
  // Match attack bonus right after Strike name (first [+-]\d+ before '(' or ';'),
  // and primary damage expression immediately following "Damage "
  const dmgIdx = text.search(/;\s*Damage\s+/i);
  const attackPart = dmgIdx >= 0 ? text.slice(0, dmgIdx) : text;
  const damagePart = dmgIdx >= 0 ? text.slice(dmgIdx) : "";

  // 1. Adjust attack bonus in attackPart (first signed number)
  const atkMatch = attackPart.match(/([+-]\d+)/);
  if (atkMatch) {
    const idx = atkMatch.index;
    if (idx > 0) segments.push({ text: attackPart.slice(0, idx), changed: false });
    const origNum = Number(atkMatch[1]);
    const adjNum = origNum + delta;
    segments.push({
      text: formatSigned(adjNum),
      changed: true,
      tooltip: `${labelPrefix}: ${formatSigned(delta)} Strike attack (Original: ${formatSigned(origNum)})`
    });
    const rest = attackPart.slice(idx + atkMatch[1].length);
    if (rest) segments.push({ text: rest, changed: false });
  } else if (attackPart) {
    segments.push({ text: attackPart, changed: false });
  }

  // 2. Adjust primary damage expression in damagePart (only the first Damage roll per PF2E Elite/Weak rules)
  if (damagePart) {
    const dmgMatch = damagePart.match(/(;\s*Damage\s+)(\d+d\d+(?:\s*[+-]\s*\d+)?|\d+)/i);
    if (dmgMatch) {
      const start = dmgMatch.index;
      if (start > 0) segments.push({ text: damagePart.slice(0, start), changed: false });
      segments.push({ text: dmgMatch[1], changed: false });
      const dmgRes = adjustDamageExpression(dmgMatch[2], delta);
      if (dmgRes.changed) {
        segments.push({
          text: dmgRes.adjusted,
          changed: true,
          tooltip: `${labelPrefix}: ${formatSigned(delta)} Strike damage (Original: ${dmgRes.original})`
        });
      } else {
        segments.push({ text: dmgMatch[2], changed: false });
      }
      const afterDmg = damagePart.slice(start + dmgMatch[0].length);
      if (afterDmg) {
        segments.push(...buildAdjustedAbilitySegments(afterDmg, mode));
      }
    } else {
      segments.push(...buildAdjustedAbilitySegments(damagePart, mode));
    }
  }

  return segments;
}

/**
 * Adjusts DCs ("DC 16") and spell attack bonuses ("attack +12") inside special
 * abilities, spellcasting entries, and Recall Knowledge blocks.
 */
export function buildAdjustedAbilitySegments(abilityStr, mode) {
  const text = String(abilityStr || "");
  if (!text || mode === "normal") return [{ text, changed: false }];
  const delta = mode === "elite" ? 2 : -2;
  const labelPrefix = mode === "elite" ? "Elite" : "Weak";

  const segments = [];
  const re = /(\bDC\s+)(\d+)|(\battack\s+)([+-]\d+)/gi;
  let lastIndex = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, m.index), changed: false });
    }
    if (m[1] && m[2]) {
      const origDc = Number(m[2]);
      const adjDc = Math.max(1, origDc + delta);
      segments.push({ text: m[1], changed: false });
      segments.push({
        text: String(adjDc),
        changed: true,
        tooltip: `${labelPrefix}: ${formatSigned(delta)} DC (Original: DC ${origDc})`
      });
    } else if (m[3] && m[4]) {
      const origAtk = Number(m[4]);
      const adjAtk = origAtk + delta;
      segments.push({ text: m[3], changed: false });
      segments.push({
        text: formatSigned(adjAtk),
        changed: true,
        tooltip: `${labelPrefix}: ${formatSigned(delta)} Spell Attack (Original: ${formatSigned(origAtk)})`
      });
    }
    lastIndex = re.lastIndex;
  }
  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), changed: false });
  }
  return segments;
}

/**
 * Computes full adjusted top-level statblock numbers for a creature.
 */
export function computeAdjustedCreatureStats(creature, mode = "normal") {
  const m = mode === "elite" || mode === "weak" ? mode : "normal";
  const delta = m === "elite" ? 2 : m === "weak" ? -2 : 0;
  const labelPrefix = m === "elite" ? "Elite" : "Weak";

  const levelInfo = getLevelAdjustment(creature?.level ?? 0, m);
  const hpInfo = getHpAdjustment(creature?.level ?? 0, creature?.hp ?? 1, m);

  const origAc = Number(creature?.ac) || 10;
  const adjAc = origAc + delta;

  const saves = creature?.saves || { fort: 0, ref: 0, will: 0 };
  const origFort = Number(saves.fort) || 0;
  const origRef = Number(saves.ref) || 0;
  const origWill = Number(saves.will) || 0;

  return {
    mode: m,
    isAdjusted: m !== "normal",
    displayName:
      m === "elite"
        ? `Elite ${creature?.name || ""}`
        : m === "weak"
        ? `Weak ${creature?.name || ""}`
        : creature?.name || "",
    level: levelInfo,
    hp: hpInfo,
    ac: {
      original: origAc,
      adjusted: adjAc,
      delta,
      changeLabel: delta ? `${labelPrefix}: ${formatSigned(delta)} AC (Original: ${origAc})` : ""
    },
    saves: {
      fort: {
        original: origFort,
        adjusted: origFort + delta,
        delta,
        changeLabel: delta
          ? `${labelPrefix}: ${formatSigned(delta)} Fortitude (Original: ${formatSigned(origFort)})`
          : ""
      },
      ref: {
        original: origRef,
        adjusted: origRef + delta,
        delta,
        changeLabel: delta
          ? `${labelPrefix}: ${formatSigned(delta)} Reflex (Original: ${formatSigned(origRef)})`
          : ""
      },
      will: {
        original: origWill,
        adjusted: origWill + delta,
        delta,
        changeLabel: delta
          ? `${labelPrefix}: ${formatSigned(delta)} Will (Original: ${formatSigned(origWill)})`
          : ""
      }
    }
  };
}
