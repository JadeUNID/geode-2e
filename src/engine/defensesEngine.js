/**
 * defensesEngine.js
 * ---------------------------------------------------------------------------
 * Computes a character's full Resistances, Immunities, and Weaknesses from:
 *  1. Armor Property Runes (including Energy-Resistant / Greater with chosen type)
 *  2. Armor & Weapon Spellhearts (strictly respecting • Armor vs • Weapon clauses,
 *     e.g., Jolt Coil -> Electricity resistance 2/3/5 when affixed to Armor)
 *  3. Equipped Materia
 *  4. Active Inventory Items (respecting Invested trait gating, e.g., Aeon Stone
 *     (Pearly White Spindle) -> Void resistance 1, Ring of Energy Resistance, etc.)
 *  5. Active Feats, Sub-choice Feats, Class Features, Ancestry & Heritage Features
 *     (e.g., Level 2 Poison Resistance -> poison resistance equal to half level)
 *  6. Custom user-added Resistances, Immunities, and Weaknesses
 *
 * Also exports `parseDamageTypeChoiceInfo(entry)` so EquipmentUpgradeModal and
 * GearTab prompt the player to pick a damage/energy type BEFORE adding/investing
 * items like Energy-Resistant runes or Rings of Energy Resistance.
 * ---------------------------------------------------------------------------
 */

import runesData from "../data/runes.json";
import equipmentData from "../data/equipment.json";
import companionsData from "../data/companions.json";
import {
  computeArmorSpecializationInfo,
  getArmorMaterialAdjustments
} from "../data/materials";
import {
  getReaperAvatarInfo,
  getEffectiveReaperState,
  hasActiveFeat
} from "./featEffectsEngine";
import { itemRequiresInvestiture } from "./gearEffectsEngine.js";

export const COMMON_DAMAGE_TYPES = [
  "Acid",
  "Bludgeoning",
  "Cold",
  "Electricity",
  "Fire",
  "Force",
  "Holy",
  "Ice",
  "Lightning",
  "Mental",
  "Physical",
  "Piercing",
  "Poison",
  "Precision",
  "Shadow",
  "Slashing",
  "Sonic",
  "Spirit",
  "Unholy",
  "Vitality",
  "Void",
  "Water",
  "Wind",
  "Earth",
  "All Damage",
  "Persistent Bleed"
];

const KNOWN_TYPES_PATTERN =
  "persistent\\s+bleed|all\\s+damage|non-elemental|bludgeoning|piercing|slashing|electricity|lightning|precision|physical|vitality|positive|negative|shadow|mental|poison|spirit|unholy|sonic|force|earth|water|acid|cold|fire|holy|void|wind|ice";

function titleCase(str = "") {
  return String(str || "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function normalizeDefenseType(raw = "") {
  let clean = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\s+damage$/i, "")
    .replace(/\s+effects?$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return "";
  if (clean === "negative") clean = "void";
  if (clean === "positive") clean = "vitality";
  return titleCase(clean);
}

/**
 * Checks whether a rune, spellheart, or item requires choosing a damage/energy type
 * when etched, equipped, or invested (e.g., Energy-Resistant armor rune, Ring of
 * Energy Resistance, Backfire/Elemental items with "choose acid, cold, electricity, or fire").
 *
 * Returns `{ label, options: string[], amount?: number }` or `null`.
 */
export function parseDamageTypeChoiceInfo(entry) {
  if (!entry) return null;
  const name = String(entry.name || "");
  const desc = String(entry.description || "");
  const cleanDesc = desc.replace(/\s+/g, " ");

  // Explicit Energy-Resistant & Energy-Absorbing (Standard / Greater) armor property runes
  if (/energy[-\s]?(?:resistant|absorbing)/i.test(name)) {
    const amtMatch = cleanDesc.match(/(?:resistance\s+(\d+)|(\d+)\s+resistance)/i);
    return {
      label: "Choose Energy Resistance Type",
      options: ["Acid", "Cold", "Electricity", "Fire"],
      amount: amtMatch ? Number(amtMatch[1] || amtMatch[2]) : 5
    };
  }

  // Detect explicit "resistance N to A, B, C, or D" OR "N resistance to A, B, C, or D" combined with choose/crafter
  const choiceListMatch = cleanDesc.match(
    new RegExp(
      `(?:resistance\\s+(\\d+)|(\\d+)\\s+resistance)\\s+to\\s+((?:(?:${KNOWN_TYPES_PATTERN})(?:,\\s*|\\s+or\\s+)){1,6}(?:${KNOWN_TYPES_PATTERN}))`,
      "i"
    )
  );
  if (
    choiceListMatch &&
    /\b(?:choose|chooses|chosen|select|pick|crafter\s+chooses)\b/i.test(cleanDesc)
  ) {
    const rawList = choiceListMatch[3];
    const opts = rawList
      .split(/,\s*|\s+or\s+/i)
      .map((t) => normalizeDefenseType(t))
      .filter(Boolean);
    const uniqueOpts = Array.from(new Set(opts));
    if (uniqueOpts.length >= 2) {
      return {
        label: "Choose Damage Type",
        options: uniqueOpts,
        amount: Number(choiceListMatch[1] || choiceListMatch[2]) || 5
      };
    }
  }

  // Detect "choose acid, cold, electricity, or fire" in non-activated passive item text
  const explicitChoose = cleanDesc.match(
    new RegExp(
      `choose\\s+((?:(?:${KNOWN_TYPES_PATTERN})(?:,\\s*|\\s+or\\s+)){1,6}(?:${KNOWN_TYPES_PATTERN}))\\s+when\\s+you\\s+(?:etch|craft|invest|create|attune|gain)`,
      "i"
    )
  );
  if (explicitChoose) {
    const opts = explicitChoose[1]
      .split(/,\s*|\s+or\s+/i)
      .map((t) => normalizeDefenseType(t))
      .filter(Boolean);
    const uniqueOpts = Array.from(new Set(opts));
    if (uniqueOpts.length >= 2) {
      return {
        label: "Choose Damage Type",
        options: uniqueOpts
      };
    }
  }

  return null;
}

/**
 * Extracts only the Armor-affixed or Weapon-affixed passive section from a
 * Spellheart's description so Armor resistances only apply when on Armor!
 */
function extractSpellheartSection(desc = "", hostKind = "armor") {
  const txt = String(desc || "");
  const armorIdx = txt.search(/[•*]\s*Armor\b/i);
  const weaponIdx = txt.search(/[•*]\s*Weapon\b/i);
  if (armorIdx === -1 && weaponIdx === -1) return txt;

  const endMarker = (startIdx) => {
    const rest = txt.slice(startIdx + 1);
    const nextBullet = rest.search(/\n\s*(?:[•*]\s*(?:Armor|Weapon)\b|Activate\b|Effect:)/i);
    return nextBullet === -1 ? txt.length : startIdx + 1 + nextBullet;
  };

  if (hostKind === "armor" && armorIdx !== -1) {
    return txt.slice(armorIdx, endMarker(armorIdx));
  }
  if (hostKind === "weapon" && weaponIdx !== -1) {
    return txt.slice(weaponIdx, endMarker(weaponIdx));
  }
  return "";
}

/**
 * Evaluates a dynamic resistance/weakness amount expression against character level.
 */
function resolveAmount(rawAmt, level) {
  const s = String(rawAmt || "").trim().toLowerCase();
  if (/^\d+$/.test(s)) return Number(s);
  if (/half\s+your\s+level/.test(s)) return Math.max(1, Math.floor((Number(level) || 1) / 2));
  if (/your\s+level/.test(s)) return Math.max(1, Number(level) || 1);
  return 0;
}

/**
 * Parses passive resistances, immunities, and weaknesses from a single source's text.
 * Skips temporary "After you cast..." / "until the end of your next turn" / "Activate" riders.
 */
function parseDefensesFromText({
  text = "",
  sourceName = "",
  sourceCategory = "Feature",
  fullDescription = "",
  level = 1,
  chosenDamageType = null,
  allowActivate = false
}) {
  const found = {
    resistances: [],
    immunities: [],
    weaknesses: []
  };
  if (!text) return found;

  // Strip Activate sections (temporary active buffs shouldn't show as permanent passive resistances)
  let cleanText = String(text);
  if (!allowActivate) {
    const actIdx = cleanText.search(/\n\s*Activate\b/i);
    if (actIdx !== -1) {
      cleanText = cleanText.slice(0, actIdx);
    }
  }
  const sentences = cleanText
    .replace(/\r\n/g, "\n")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const sent of sentences) {
    const lower = sent.toLowerCase();
    // Skip temporary combat trigger lines like "After you cast a spell, you gain resistance ... until the end of your next turn"
    if (
      /\b(?:after\s+you\s+cast|until\s+the\s+end\s+of\s+your\s+next\s+turn|until\s+the\s+start\s+of\s+your\s+next\s+turn|for\s+1\s+round|while\s+raging|when\s+you\s+enter)\b/i.test(
        lower
      )
    ) {
      continue;
    }

    // 1. Choice-based resistance (e.g., Energy-Resistant / Energy-Absorbing rune with chosenDamageType)
    if (chosenDamageType) {
      const amtChoice = sent.match(
        /(?:resistance\s+(\d+|equal\s+to\s+half\s+your\s+level|equal\s+to\s+your\s+level)|(\d+)\s+resistance)\s+to\s+/i
      );
      if (amtChoice) {
        const val = resolveAmount(amtChoice[1] || amtChoice[2], level);
        if (val > 0) {
          found.resistances.push({
            type: normalizeDefenseType(chosenDamageType),
            value: val,
            sourceName,
            sourceCategory,
            description: fullDescription || sent
          });
          continue;
        }
      }
    }

    // 2. "gain resistance N to <type>" / "grants you resistance N to <type>" / "resistance equal to half your level to <type>"
    const resRe1 = new RegExp(
      `(?:gain|grants?(?:\\s+you)?|have)\\s+resistance\\s+(?:(\\d+)|equal\\s+to\\s+(half\\s+your\\s+level|your\\s+level))\\s+to\\s+(${KNOWN_TYPES_PATTERN})(?:\\s+and\\s+(${KNOWN_TYPES_PATTERN}))?`,
      "gi"
    );
    let m;
    while ((m = resRe1.exec(sent)) !== null) {
      const val = resolveAmount(m[1] || m[2], level);
      if (val <= 0) continue;
      // Skip if this is a multi-"or" choice sentence without a chosenDamageType
      if (/\bor\b/i.test(sent.slice(m.index, m.index + m[0].length + 25)) && /choose|crafter/i.test(cleanText)) {
        continue;
      }
      const t1 = normalizeDefenseType(m[3]);
      if (t1) {
        found.resistances.push({
          type: t1,
          value: val,
          sourceName,
          sourceCategory,
          description: fullDescription || sent
        });
      }
      if (m[4]) {
        const t2 = normalizeDefenseType(m[4]);
        if (t2) {
          found.resistances.push({
            type: t2,
            value: val,
            sourceName,
            sourceCategory,
            description: fullDescription || sent
          });
        }
      }
    }

    // 3. "gain <type> resistance equal to half your level / your level / N" (e.g., Lv 2 Poison Resistance!)
    const resRe2 = new RegExp(
      `(?:gain|grants?(?:\\s+you)?|have)\\s+(${KNOWN_TYPES_PATTERN})\\s+resistance\\s+(?:(\\d+)|equal\\s+to\\s+(half\\s+your\\s+level|your\\s+level))`,
      "gi"
    );
    while ((m = resRe2.exec(sent)) !== null) {
      const val = resolveAmount(m[2] || m[3], level);
      const t = normalizeDefenseType(m[1]);
      if (val > 0 && t) {
        found.resistances.push({
          type: t,
          value: val,
          sourceName,
          sourceCategory,
          description: fullDescription || sent
        });
      }
    }

    // 4. "gain resistance to <type> equal to half your level / your level"
    const resRe3 = new RegExp(
      `(?:gain|grants?(?:\\s+you)?|have)\\s+resistance\\s+to\\s+(${KNOWN_TYPES_PATTERN})\\s+(?:damage\\s+)?equal\\s+to\\s+(half\\s+your\\s+level|your\\s+level|\\d+)`,
      "gi"
    );
    while ((m = resRe3.exec(sent)) !== null) {
      const val = resolveAmount(m[2], level);
      const t = normalizeDefenseType(m[1]);
      if (val > 0 && t) {
        found.resistances.push({
          type: t,
          value: val,
          sourceName,
          sourceCategory,
          description: fullDescription || sent
        });
      }
    }

    // 5. Immunities: "immune to <type>" / "immunity to <type>"
    const immRe = new RegExp(
      `(?:you\\s+(?:are|become)\\s+immune\\s+to|gain\\s+immunity\\s+to|grants?\\s+(?:you\\s+)?immunity\\s+to)\\s+(${KNOWN_TYPES_PATTERN}|disease|diseases|sleep|paralyzed|poison|bleed|critical\\s+hits|death\\s+effects|precision|drained|sickened|frightened|fascinated|dazzled|blinded)`,
      "gi"
    );
    while ((m = immRe.exec(sent)) !== null) {
      const t = normalizeDefenseType(m[1]);
      if (t) {
        found.immunities.push({
          type: t,
          sourceName,
          sourceCategory,
          description: fullDescription || sent
        });
      }
    }

    // 6. Weaknesses: "weakness N to <type>" / "weakness to <type> equal to ..."
    const weakRe = new RegExp(
      `(?:gain|have|suffer)\\s+weakness\\s+(?:(\\d+)|equal\\s+to\\s+(half\\s+your\\s+level|your\\s+level))\\s+to\\s+(${KNOWN_TYPES_PATTERN}|silver|cold\\s+iron|adamantine)`,
      "gi"
    );
    while ((m = weakRe.exec(sent)) !== null) {
      const val = resolveAmount(m[1] || m[2], level);
      const t = normalizeDefenseType(m[3]);
      if (val > 0 && t) {
        found.weaknesses.push({
          type: t,
          value: val,
          sourceName,
          sourceCategory,
          description: fullDescription || sent
        });
      }
    }
  }

  return found;
}

/**
 * Computes aggregated Resistances, Immunities, and Weaknesses for a character.
 */
export function computeCharacterDefenses(
  character = {},
  activeClass = null,
  activeSubclass = null,
  activeHeritage = null,
  grantedAbilities = [],
  mods = {}
) {
  const level = Number(character?.level) || 1;
  const rawResistances = [];
  const rawImmunities = [];
  const rawWeaknesses = [];

  const pushParsed = (parsed) => {
    rawResistances.push(...parsed.resistances);
    rawImmunities.push(...parsed.immunities);
    rawWeaknesses.push(...parsed.weaknesses);
  };

  // 1. Armor Property Runes (including Energy-Resistant & Energy-Absorbing with chosen damage type!)
  const armorUp = character?.armorUpgrades || {};
  if (armorUp.upgradeMode !== "materia") {
    const propIds = Array.isArray(armorUp.propertyRuneIds) ? armorUp.propertyRuneIds : [];
    const propChoices = armorUp.propertyRuneChoices || {};
    for (const rid of propIds) {
      const rune = (runesData.armorPropertyRunes || []).find((r) => r.id === rid);
      if (!rune) continue;
      const chosenType = propChoices[rid] || null;
      pushParsed(
        parseDefensesFromText({
          text: rune.description,
          sourceName: chosenType ? `${rune.name} (${chosenType}) — Armor Rune` : `${rune.name} — Armor Rune`,
          sourceCategory: "Armor Rune",
          fullDescription: rune.description,
          level,
          chosenDamageType: chosenType
        })
      );
    }

    // 2. Armor Spellheart (only the • Armor section!)
    if (armorUp.spellheartId) {
      const sh = (runesData.spellhearts || []).find((s) => s.id === armorUp.spellheartId);
      if (sh) {
        const armorSec = extractSpellheartSection(sh.description, "armor");
        pushParsed(
          parseDefensesFromText({
            text: armorSec,
            sourceName: `${sh.name} — Armor Spellheart`,
            sourceCategory: "Spellheart",
            fullDescription: sh.description,
            level,
            chosenDamageType: armorUp.spellheartChoice || null
          })
        );
      }
    }
  } else if (Array.isArray(armorUp.materiaIds)) {
    for (const mid of armorUp.materiaIds) {
      const mat = (runesData.materia || []).find((m) => m.id === mid);
      if (!mat) continue;
      pushParsed(
        parseDefensesFromText({
          text: mat.description,
          sourceName: `${mat.name} — Armor Materia`,
          sourceCategory: "Materia",
          fullDescription: mat.description,
          level
        })
      );
    }
  }

  // 2b. Equipped Armor Precious Material resistance (Dragonhide, Siccatite, Grisantian Pelt High-Grade, Adamantine High-Grade)
  const matAdj = getArmorMaterialAdjustments(armorUp);
  if (matAdj.resistance) {
    rawResistances.push({
      type: matAdj.resistance.type,
      value: matAdj.resistance.value,
      sourceName: `${matAdj.material.name} Armor (${matAdj.grade})`,
      sourceCategory: "Precious Material",
      description: matAdj.material.armorDescription || ""
    });
  }

  // 2c. Armor Specialization resistance (Plate/Leather/Composite/Wood/Cloth/Skeletal when class grants Armor Specialization)
  const equippedArmorObj =
    character?.equippedArmorId && character.equippedArmorId !== "unarmored"
      ? (equipmentData?.armor || []).find((a) => a.id === character.equippedArmorId) || null
      : null;
  const armorSpec = computeArmorSpecializationInfo(character, activeClass, equippedArmorObj);
  if (armorSpec?.resistance) {
    rawResistances.push({
      type: armorSpec.resistance.type,
      value: armorSpec.resistance.value,
      sourceName: `Armor Specialization (${armorSpec.group} — ${armorSpec.grantedBy})`,
      sourceCategory: "Armor Specialization",
      description: armorSpec.effectText
    });
  }

  // 3. Active Inventory Items (respecting Invested gating!)
  for (const item of Array.isArray(character?.inventory) ? character.inventory : []) {
    if (!item || Number(item.qty ?? 1) <= 0) continue;
    if (itemRequiresInvestiture(item) && !item.invested) continue;
    pushParsed(
      parseDefensesFromText({
        text: item.description,
        sourceName: item.chosenDamageType
          ? `${item.name} (${item.chosenDamageType})`
          : item.name || "Item",
        sourceCategory: itemRequiresInvestiture(item) ? "Invested Item" : "Item",
        fullDescription: item.description,
        level,
        chosenDamageType: item.chosenDamageType || null
      })
    );
  }

  // 4. Active Selected Feats & Sub-Choice Feats (including attribute-scaled, condition-immunity, & sub-choice element defenses!)
  const seenFeatKeys = new Set();
  const halfLvl = Math.max(1, Math.floor(level / 2));
  const wisMod = Math.max(1, Number(mods?.WIS) || 1);
  const intMod = Math.max(1, Number(mods?.INT) || 1);
  const conMod = Math.max(1, Number(mods?.CON) || 1);

  const scanFeat = (feat, catLabel, slotKey = null) => {
    if (!feat || typeof feat !== "object" || !feat.description) return;
    const fk = String(feat.id || feat.name || "").toLowerCase();
    if (seenFeatKeys.has(fk)) return;
    seenFeatKeys.add(fk);

    const subChoiceObj = slotKey ? character?.featSubChoices?.[slotKey] : null;
    const chosenEl =
      feat.chosenDamageType ||
      subChoiceObj?.chosenElement?.name ||
      subChoiceObj?.chosenOption?.name ||
      null;

    pushParsed(
      parseDefensesFromText({
        text: feat.description,
        sourceName: chosenEl ? `${feat.name} (${chosenEl})` : feat.name || "Feat",
        sourceCategory: catLabel,
        fullDescription: feat.description,
        level,
        chosenDamageType: chosenEl
      })
    );

    const fLow = String(feat.name || "").trim().toLowerCase();
    if (fLow === "umbral aegis") {
      for (const t of ["Earth", "Holy", "Shadow", "Water", "Wind"]) {
        rawResistances.push({ type: t, value: wisMod, sourceName: "Umbral Aegis", sourceCategory: catLabel, description: feat.description });
      }
    } else if (fLow === "astral aegis") {
      for (const t of ["Fire", "Holy", "Ice", "Lightning", "Shadow"]) {
        rawResistances.push({ type: t, value: intMod, sourceName: "Astral Aegis", sourceCategory: catLabel, description: feat.description });
      }
    } else if (fLow === "blood sacrifice") {
      rawResistances.push({ type: "Bleed", value: conMod, sourceName: "Blood Sacrifice", sourceCategory: catLabel, description: feat.description });
    } else if (fLow === "confusion immunity") {
      rawImmunities.push({ type: "Confused", sourceName: "Confusion Immunity", sourceCategory: catLabel, description: feat.description });
    } else if (fLow === "eat anything") {
      rawImmunities.push({ type: "Ingested Poisons", sourceName: "Eat Anything", sourceCategory: catLabel, description: feat.description });
    } else if (fLow === "earthtouched") {
      rawImmunities.push({ type: "Difficult Terrain", sourceName: "Earthtouched", sourceCategory: catLabel, description: feat.description });
    } else if (fLow === "voidtouched") {
      rawImmunities.push({ type: "Poison", sourceName: "Voidtouched", sourceCategory: catLabel, description: feat.description });
      rawResistances.push({ type: "Fire", value: halfLvl, sourceName: "Voidtouched", sourceCategory: catLabel, description: feat.description });
      rawResistances.push({ type: "Cold", value: halfLvl, sourceName: "Voidtouched", sourceCategory: catLabel, description: feat.description });
    } else if (fLow === "tempera coat" && chosenEl) {
      rawResistances.push({ type: chosenEl, value: 5, sourceName: `Tempera Coat (${chosenEl})`, sourceCategory: catLabel, description: feat.description });
    } else if (fLow === "dragon shape" && chosenEl) {
      rawResistances.push({ type: chosenEl, value: 5, sourceName: `Dragon Shape (${chosenEl})`, sourceCategory: catLabel, description: feat.description });
    } else if (fLow === "elemental incarnation" && chosenEl) {
      rawImmunities.push({ type: chosenEl, sourceName: `Elemental Incarnation (${chosenEl})`, sourceCategory: catLabel, description: feat.description });
    } else if (fLow === "elemental punishment" && chosenEl) {
      rawResistances.push({ type: chosenEl, value: level, sourceName: `Elemental Punishment (${chosenEl})`, sourceCategory: catLabel, description: feat.description });
    } else if (fLow === "primordial heart") {
      const avInfo = getReaperAvatarInfo(character);
      const rState = getEffectiveReaperState(character);
      const isShroudOn = rState === "shrouded" || rState === "enshrouded";
      const hasBlessing = hasActiveFeat(character?.selectedFeats, "avatar's blessing");
      const el = avInfo.element || chosenEl || "Avatar Element";
      if (isShroudOn || hasBlessing) {
        rawResistances.push({
          type: el,
          value: hasBlessing ? level : halfLvl,
          sourceName: hasBlessing
            ? `Primordial Heart + Avatar's Blessing (${el})`
            : `Primordial Heart (${rState === "enshrouded" ? "Enshrouded" : "Hunter's Shroud"} — ${el})`,
          sourceCategory: catLabel,
          description: feat.description
        });
      }
    } else if (fLow === "dual heart" && chosenEl) {
      const rState = getEffectiveReaperState(character);
      const isShroudOn = rState === "shrouded" || rState === "enshrouded";
      const hasBlessing = hasActiveFeat(character?.selectedFeats, "avatar's blessing");
      if (isShroudOn || hasBlessing) {
        rawResistances.push({
          type: chosenEl,
          value: hasBlessing ? level : halfLvl,
          sourceName: hasBlessing
            ? `Dual Heart + Avatar's Blessing (${chosenEl})`
            : `Dual Heart (${rState === "enshrouded" ? "Enshrouded" : "Hunter's Shroud"} — ${chosenEl})`,
          sourceCategory: catLabel,
          description: feat.description
        });
      }
    } else if (fLow === "avatar's protection") {
      const avInfo = getReaperAvatarInfo(character);
      const rState = getEffectiveReaperState(character);
      const isShroudOn = rState === "shrouded" || rState === "enshrouded";
      const hasPrimHeart = hasActiveFeat(character?.selectedFeats, "primordial heart");
      const el = avInfo.element || chosenEl || "Avatar Element";
      if (hasPrimHeart && isShroudOn && level >= 11) {
        rawImmunities.push({
          type: el,
          sourceName: `Avatar's Protection + Primordial Heart (${rState === "enshrouded" ? "Enshrouded" : "Shrouded"})`,
          sourceCategory: catLabel,
          description: feat.description
        });
      } else {
        const resVal =
          hasPrimHeart && isShroudOn
            ? 10 + halfLvl
            : level >= 11
            ? level
            : 10;
        rawResistances.push({
          type: el,
          value: resVal,
          sourceName:
            hasPrimHeart && isShroudOn
              ? `Avatar's Protection + Primordial Heart (${el})`
              : `Avatar's Protection (${el})`,
          sourceCategory: catLabel,
          description: feat.description
        });
      }
    } else if (fLow === "primordial shell") {
      const rState = getEffectiveReaperState(character);
      const isShroudOn = rState === "shrouded" || rState === "enshrouded";
      if (isShroudOn) {
        const avInfo = getReaperAvatarInfo(character);
        const avType = (companionsData?.reaper?.types || []).find(
          (t) => t.id === (avInfo.typeId || "voidsent")
        );
        const avVar =
          (avType?.variants || []).find(
            (v) => v.id === character?.classCompanion?.variantId
          ) || avType?.variants?.[0];
        const baseAvCon = Number(avVar?.con ?? 2);
        const lv17Boost =
          level >= 17 &&
          String(character?.classCompanion?.bondOfBloodBoost || "").toLowerCase() === "con"
            ? 1
            : 0;
        const avCon = Math.max(1, baseAvCon + lv17Boost);
        rawResistances.push({
          type: "Physical",
          value: avCon,
          sourceName: `Primordial Shell (${rState === "enshrouded" ? "Enshrouded" : "Hunter's Shroud"} — Avatar CON +${avCon})`,
          sourceCategory: catLabel,
          description: feat.description
        });
      }
    } else if (fLow === "elem-def-j") {
      rawResistances.push({ type: chosenEl || "Primary GF Element", value: halfLvl, sourceName: "Elem-Def-J", sourceCategory: catLabel, description: feat.description });
    } else if (fLow === "valliance") {
      rawResistances.push({ type: chosenEl || "Opposed Rune Element", value: halfLvl, sourceName: "Valliance", sourceCategory: catLabel, description: feat.description });
    } else if (fLow === "runic specialization ii") {
      rawImmunities.push({ type: chosenEl || "Harbored Rune Element", sourceName: "Runic Specialization II", sourceCategory: catLabel, description: feat.description });
    }
  };

  for (const [slotKey, val] of Object.entries(character?.selectedFeats || {})) {
    if (!val || typeof val !== "object") continue;
    const m = String(slotKey).match(/lvl-(\d+)/i) || String(slotKey).match(/(\d+)$/);
    const slotLvl = Number(val.slotLevel ?? (m ? m[1] : val.level)) || 1;
    if (slotLvl <= level) scanFeat(val, "Feat", slotKey);
  }
  for (const [parentKey, subMap] of Object.entries(character?.featSubChoices || {})) {
    if (!subMap || typeof subMap !== "object") continue;
    const m = String(parentKey).match(/(\d+)$/);
    const slotLvl = m ? Number(m[1]) : 1;
    if (parentKey !== "heritage" && slotLvl > level) continue;
    for (const subVal of Object.values(subMap)) {
      if (subVal && typeof subVal === "object") scanFeat(subVal, "Bonus Feat");
    }
  }

  // 5. Heritage, Class Features, Subclass & Granted Abilities (up to active level)
  if (activeHeritage?.description) {
    pushParsed(
      parseDefensesFromText({
        text: activeHeritage.description,
        sourceName: activeHeritage.name || "Heritage",
        sourceCategory: "Heritage",
        fullDescription: activeHeritage.description,
        level
      })
    );
  }
  if (activeSubclass?.description) {
    pushParsed(
      parseDefensesFromText({
        text: activeSubclass.description,
        sourceName: activeSubclass.name || "Subclass",
        sourceCategory: "Subclass",
        fullDescription: activeSubclass.description,
        level
      })
    );
  }
  for (const ab of Array.isArray(grantedAbilities) ? grantedAbilities : []) {
    if (!ab || (Number(ab.level) || 1) > level) continue;
    if (ab.isUpgradeMilestone) continue;
    pushParsed(
      parseDefensesFromText({
        text: ab.description,
        sourceName: ab.name || "Ability",
        sourceCategory: ab.source || "Class Feature",
        fullDescription: ab.description,
        level
      })
    );
  }

  // 5b. Reaper Enshrouded (Lv 11+): automatic immunity to Avatar's damage type!
  if (
    String(activeClass?.id || character?.classId || "").toLowerCase() === "reaper" &&
    getEffectiveReaperState(character) === "enshrouded"
  ) {
    const avInfo = getReaperAvatarInfo(character);
    const el = avInfo.element || "Shadow";
    rawImmunities.push({
      type: el,
      sourceName: `Enshrouded (${avInfo.typeName || "Avatar"} Element Immunity)`,
      sourceCategory: "Class Feature",
      description: `While Enshrouded (Reaper Lv 11+), you gain Greater Darkvision and Immunity to your Avatar's damage type (${el}).`
    });
  }

  // 6. Custom Defenses
  const custom = character?.customDefenses || {};
  for (const r of Array.isArray(custom.resistances) ? custom.resistances : []) {
    if (!r?.type) continue;
    rawResistances.push({
      type: normalizeDefenseType(r.type),
      value: Math.max(1, Number(r.value) || 1),
      sourceName: r.source || "Custom Resistance",
      sourceCategory: "Custom",
      description: r.note || "Added manually as a custom resistance.",
      customId: r.id
    });
  }
  for (const im of Array.isArray(custom.immunities) ? custom.immunities : []) {
    if (!im?.type) continue;
    rawImmunities.push({
      type: normalizeDefenseType(im.type),
      sourceName: im.source || "Custom Immunity",
      sourceCategory: "Custom",
      description: im.note || "Added manually as a custom immunity.",
      customId: im.id
    });
  }
  for (const w of Array.isArray(custom.weaknesses) ? custom.weaknesses : []) {
    if (!w?.type) continue;
    rawWeaknesses.push({
      type: normalizeDefenseType(w.type),
      value: Math.max(1, Number(w.value) || 1),
      sourceName: w.source || "Custom Weakness",
      sourceCategory: "Custom",
      description: w.note || "Added manually as a custom weakness.",
      customId: w.id
    });
  }

  // Group & apply PF2E non-stacking highest-value rule per type
  const aggregateValued = (list) => {
    const byType = new Map();
    for (const entry of list) {
      const key = entry.type.toLowerCase();
      if (!byType.has(key)) {
        byType.set(key, {
          type: entry.type,
          value: entry.value,
          sources: []
        });
      }
      const bucket = byType.get(key);
      if (entry.value > bucket.value) bucket.value = entry.value;
      const dupSource = bucket.sources.some(
        (s) =>
          s.sourceName === entry.sourceName &&
          s.value === entry.value &&
          s.customId === entry.customId
      );
      if (!dupSource) {
        bucket.sources.push(entry);
      }
    }
    return Array.from(byType.values()).sort((a, b) => a.type.localeCompare(b.type));
  };

  const aggregateImmunities = (list) => {
    const byType = new Map();
    for (const entry of list) {
      const key = entry.type.toLowerCase();
      if (!byType.has(key)) {
        byType.set(key, {
          type: entry.type,
          sources: []
        });
      }
      const bucket = byType.get(key);
      const dupSource = bucket.sources.some(
        (s) => s.sourceName === entry.sourceName && s.customId === entry.customId
      );
      if (!dupSource) {
        bucket.sources.push(entry);
      }
    }
    return Array.from(byType.values()).sort((a, b) => a.type.localeCompare(b.type));
  };

  return {
    resistances: aggregateValued(rawResistances),
    immunities: aggregateImmunities(rawImmunities),
    weaknesses: aggregateValued(rawWeaknesses)
  };
}
