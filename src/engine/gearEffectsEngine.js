/**
 * gearEffectsEngine.js
 * ---------------------------------------------------------------------------
 * Evaluates active mechanical effects from a character's inventory & equipped
 * items (including Spellhearts and Materia):
 *   1. Invested gating: items with the "Invested" trait ONLY grant bonuses,
 *      spells, and actions while `item.invested === true`.
 *   2. Non-stacking highest Item Bonus per stat:
 *      - Individual Skills (Acrobatics..Vehicles, Lore)
 *      - Perception
 *      - Saves (Fortitude, Reflex, Will)
 *      - Speed (+5/+10 ft item bonus)
 *      - AC (from non-armor items like Bracers of Armor / Mystic Armor)
 *   3. Item-Granted Spells (Scrolls, Wands, Staves, Spellhearts, Summon Materia,
 *      and Activate -> Cast a Spell magic items) for the Spells tab.
 *   4. Item-Granted Actions (Activate [1-action / 2-actions / 3-actions /
 *      reaction / free-action]) for the Actions tab (Gear category).
 * ---------------------------------------------------------------------------
 */

import runesData from "../data/runes.json";

const SKILL_NAMES = [
  "Acrobatics",
  "Arcana",
  "Athletics",
  "Computers",
  "Crafting",
  "Deception",
  "Diplomacy",
  "Intimidation",
  "Medicine",
  "Nature",
  "Occultism",
  "Performance",
  "Religion",
  "Society",
  "Stealth",
  "Survival",
  "Thievery",
  "Vehicles"
];

export function itemRequiresInvestiture(item) {
  return (item?.traits || []).some(
    (t) => String(t).trim().toLowerCase() === "invested"
  );
}

function isItemActive(item) {
  if (!item) return false;
  if (Number(item.qty ?? 1) <= 0) return false;
  if (itemRequiresInvestiture(item)) {
    return Boolean(item.invested);
  }
  return true;
}

function detectActionCost(text = "") {
  const s = String(text || "");
  if (/\[3-actions?\]|◆◆◆/i.test(s)) return "3";
  if (/\[2-actions?\]|◆◆/i.test(s)) return "2";
  if (/\[1-action\]|◆/i.test(s)) return "1";
  if (/\[reaction\]|⟳/i.test(s)) return "reaction";
  if (/\[free-action\]|◇/i.test(s)) return "free";
  return null;
}

function recordHighest(map, key, bonus, sourceName) {
  const num = Number(bonus) || 0;
  if (num <= 0) return;
  const prev = map[key];
  if (!prev || num > prev.bonus) {
    map[key] = { bonus: num, source: sourceName };
  }
}

/**
 * Computes all active item bonuses, item-granted spells, and item-granted actions.
 */
export function computeGearEffects(character = {}) {
  const skillItemBonuses = {}; // { Athletics: { bonus: 1, source: "Lifting Belt" } }
  const saveItemBonuses = {
    fortitude: null,
    reflex: null,
    will: null
  };
  let perceptionItemBonus = null;
  let speedItemBonus = null;
  let acItemBonus = null;
  const itemSpells = [];
  const itemActions = [];
  const seenSpells = new Set();
  const seenActions = new Set();

  // Gather inventory items + equipped weapon/armor spellhearts & materia
  const inventory = Array.isArray(character?.inventory) ? character.inventory : [];
  const activeEntries = [];

  for (const item of inventory) {
    if (!isItemActive(item)) continue;
    activeEntries.push(item);
  }

  // Also include equipped weapon Spellhearts / Materia and armor Spellheart / Materia
  const collectUpgradeItems = (up, hostName) => {
    if (!up || typeof up !== "object") return;
    if (up.upgradeMode !== "materia" && up.spellheartId) {
      const sh = (runesData.spellhearts || []).find((s) => s.id === up.spellheartId);
      if (sh) {
        activeEntries.push({
          ...sh,
          id: `equipped-sh-${sh.id}-${hostName}`,
          name: `${sh.name} (${hostName})`,
          invested: true,
          qty: 1
        });
      }
    }
    if (up.upgradeMode === "materia" && Array.isArray(up.materiaIds)) {
      for (const mid of up.materiaIds) {
        const mat = (runesData.materia || []).find((m) => m.id === mid);
        if (mat) {
          activeEntries.push({
            ...mat,
            id: `equipped-mat-${mat.id}-${hostName}`,
            name: `${mat.name} (${hostName})`,
            invested: true,
            qty: 1
          });
        }
      }
    }
  };

  for (const wep of character?.weapons || []) {
    if (!wep?.stowed) collectUpgradeItems(wep.upgrades, wep.name || "Weapon");
  }
  collectUpgradeItems(character?.armorUpgrades, "Armor");

  for (const item of activeEntries) {
    const name = item.name || "Item";
    const desc = String(item.description || "");
    const descLower = desc.toLowerCase();
    const traits = Array.isArray(item.traits) ? item.traits : [];
    const traitsLower = traits.map((t) => String(t).toLowerCase());

    // 1. Parse Item Bonuses to Skills
    // Matches e.g. "+1 item bonus to Athletics checks", "+2 item bonus to Stealth and Thievery checks"
    const bonusPhrases = [
      ...desc.matchAll(
        /\+(\d+)\s+item\s+bonus\s+to\s+([^.;\n]{3,90})/gi
      )
    ];
    for (const m of bonusPhrases) {
      const val = Number(m[1]) || 0;
      const target = m[2].toLowerCase();
      if (val <= 0 || val > 5) continue;

      // Skip conditional/circumstantial phrases that only apply to very narrow sub-uses
      // unless it's a general skill check or Perception/Save
      for (const skill of SKILL_NAMES) {
        if (new RegExp(`\\b${skill.toLowerCase()}\\b`).test(target)) {
          recordHighest(skillItemBonuses, skill, val, name);
        }
      }
      if (/\bperception\b/.test(target)) {
        if (!perceptionItemBonus || val > perceptionItemBonus.bonus) {
          perceptionItemBonus = { bonus: val, source: name };
        }
      }
      if (/\ball\s+saving\s+throws\b|\bsaving\s+throws\b/.test(target) && !/against\b/.test(target)) {
        for (const sk of ["fortitude", "reflex", "will"]) {
          if (!saveItemBonuses[sk] || val > saveItemBonuses[sk].bonus) {
            saveItemBonuses[sk] = { bonus: val, source: name };
          }
        }
      } else {
        if (/\bfortitude\b/.test(target) && !/against\b/.test(target)) {
          if (!saveItemBonuses.fortitude || val > saveItemBonuses.fortitude.bonus) {
            saveItemBonuses.fortitude = { bonus: val, source: name };
          }
        }
        if (/\breflex\b/.test(target) && !/against\b/.test(target)) {
          if (!saveItemBonuses.reflex || val > saveItemBonuses.reflex.bonus) {
            saveItemBonuses.reflex = { bonus: val, source: name };
          }
        }
        if (/\bwill\b/.test(target) && !/against\b/.test(target)) {
          if (!saveItemBonuses.will || val > saveItemBonuses.will.bonus) {
            saveItemBonuses.will = { bonus: val, source: name };
          }
        }
      }
      if (/\bac\b|\barmor class\b/.test(target) && !/against\b/.test(target)) {
        if (!acItemBonus || val > acItemBonus.bonus) {
          acItemBonus = { bonus: val, source: name };
        }
      }
    }

    // Parse Speed item bonus: "+5-foot item bonus to your Speed" / "+10-foot item bonus to Speed"
    const speedMatch = desc.match(
      /\+(\d+)[-\s]foot\s+item\s+bonus\s+to\s+(?:your\s+)?(?:land\s+)?speed/i
    );
    if (speedMatch) {
      const spVal = Number(speedMatch[1]) || 0;
      if (spVal > 0 && (!speedItemBonus || spVal > speedItemBonus.bonus)) {
        speedItemBonus = { bonus: spVal, source: name };
      }
    }

    // 2. Detect Item-Granted Spells (Scrolls, Wands, Staves, Spellhearts, Summon Materia, or Activate Cast a Spell)
    const isSpellSubcat = ["Scrolls", "Wands", "Staves"].includes(
      item.pbSubcategory
    );
    const hasSpellTrait =
      traitsLower.includes("spellheart") ||
      traitsLower.includes("staff") ||
      traitsLower.includes("wand") ||
      traitsLower.includes("scroll");
    const hasCastSpellText =
      /activate[^\n]*cast a spell/i.test(desc) ||
      /you can cast [a-z]/i.test(desc) ||
      /effect\s+you\s+(?:summon\s+[^.;]+to\s+)?cast\s+/i.test(desc);

    if (isSpellSubcat || hasSpellTrait || hasCastSpellText) {
      // Extract specific spell lines if available, else add item entry
      const spellKey = `item-spell-${item.uid || item.id}`;
      if (!seenSpells.has(spellKey)) {
        seenSpells.add(spellKey);
        const castCost = detectActionCost(desc) || "2";
        // Try to pull a concise summary of what spells it casts
        const castMatches = [
          ...desc.matchAll(/(?:cast|casting)\s+([a-z][a-z'’ -]{2,34})(?:[.,;]| as| at)/gi)
        ]
          .map((m) => m[1].trim())
          .filter((s) => !/^(?:a spell|the spell|spells|this spell|it)$/i.test(s));
        const uniqueSpellNames = Array.from(new Set(castMatches)).slice(0, 4);

        itemSpells.push({
          id: spellKey,
          name:
            uniqueSpellNames.length === 1 && !isSpellSubcat
              ? `${uniqueSpellNames[0].replace(/\b\w/g, (c) => c.toUpperCase())} (${name})`
              : name,
          sourceItemName: name,
          sourceItemId: item.uid || item.id,
          level: item.level ?? 0,
          actionCost: castCost,
          traits: traits.length > 0 ? traits : ["Item Spell"],
          grantedSpellNames: uniqueSpellNames,
          description: desc || `Spell granted by ${name}.`
        });
      }
    }

    // 3. Detect Item-Granted Actions (Activate [1-action / 2-actions / 3-actions / reaction / free-action])
    const actMatches = [
      ...desc.matchAll(
        /Activate\s*(\[1-action\]|\[2-actions?\]|\[3-actions?\]|\[reaction\]|\[free-action\]|◆+|⟳|◇)[^\n]*/gi
      )
    ];
    if (actMatches.length > 0) {
      const actKey = `item-act-${item.uid || item.id}`;
      if (!seenActions.has(actKey)) {
        seenActions.add(actKey);
        const actCost = detectActionCost(actMatches[0][1]) || "1";
        itemActions.push({
          id: actKey,
          name: `Activate: ${name}`,
          category: "Gear",
          actionCost: actCost,
          traits: traits.length > 0 ? traits : ["Gear"],
          description: desc
        });
      }
    }
  }

  return {
    skillItemBonuses,
    saveItemBonuses,
    perceptionItemBonus,
    speedItemBonus,
    acItemBonus,
    itemSpells,
    itemActions
  };
}
