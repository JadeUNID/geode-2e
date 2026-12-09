/**
 * gearEffectsEngine.js
 * ---------------------------------------------------------------------------
 * Evaluates active mechanical effects from a character's inventory & equipped
 * items (including Spellhearts, Materia, and Apex items):
 *   1. Invested gating: items with the "Invested" trait ONLY grant bonuses,
 *      spells, and actions while `item.invested === true`. Non-invested items
 *      (like Dragon's Eye Charm) are active as long as held/carried (qty > 0).
 *   2. Apex item detection & PF2E Remaster normalization (+1 or set to +4,
 *      automatically converting legacy "by 2 or to 18" wording).
 *   3. Non-stacking highest Item Bonus per stat (Skills, Perception, Saves,
 *      Speed, AC).
 *   4. Item-Granted Spells (Scrolls, Wands, Staves, Spellhearts, Summon Materia,
 *      and items that let you Cast a Spell like Dragon's Eye Charm -> Ignition).
 *   5. Item-Granted Actions: splits multi-Activate items into individual
 *      collapsible Gear actions on the Actions tab.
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

const ATTR_WORD_TO_KEY = {
  strength: "STR",
  dexterity: "DEX",
  constitution: "CON",
  intelligence: "INT",
  wisdom: "WIS",
  charisma: "CHA"
};

export function itemRequiresInvestiture(item) {
  return (item?.traits || []).some(
    (t) => String(t).trim().toLowerCase() === "invested"
  );
}

export function isApexItem(item) {
  return (item?.traits || []).some(
    (t) => String(t).trim().toLowerCase() === "apex"
  );
}

/**
 * Parses an Apex item's attribute boost (always normalized to PF2E Remaster:
 * increase attribute modifier by +1 or set it to +4, whichever is higher).
 * Returns { attrs: ["STR"] | ["STR", "CON"], anyAttr: boolean } or null.
 */
export function parseApexItemInfo(item) {
  if (!isApexItem(item)) return null;
  const desc = String(item?.description || "");
  const attrs = [];

  // Look specifically in sentences mentioning invest / increase / score / modifier / 18 / +4
  const sentences = desc.split(/(?<=[.!?])\s+|\n+/);
  for (const sent of sentences) {
    if (
      !/invest|increase|either|score|modifier|\+4|\b18\b|attribute|ability/i.test(
        sent
      )
    ) {
      continue;
    }
    if (/any\s+(?:one\s+)?(?:attribute|ability)/i.test(sent)) {
      return {
        attrs: ["STR", "DEX", "CON", "INT", "WIS", "CHA"],
        anyAttr: true
      };
    }
    for (const [word, key] of Object.entries(ATTR_WORD_TO_KEY)) {
      if (new RegExp(`\\b${word}\\b`, "i").test(sent)) {
        if (!attrs.includes(key)) attrs.push(key);
      }
    }
  }

  // Fallback: scan whole description for attribute names
  if (attrs.length === 0) {
    for (const [word, key] of Object.entries(ATTR_WORD_TO_KEY)) {
      if (new RegExp(`\\b${word}\\b`, "i").test(desc)) {
        if (!attrs.includes(key)) attrs.push(key);
      }
    }
  }

  if (attrs.length === 0) {
    return {
      attrs: ["STR", "DEX", "CON", "INT", "WIS", "CHA"],
      anyAttr: true
    };
  }
  return { attrs, anyAttr: false };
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
 * Splits a description containing one or more `Activate [...]` blocks into
 * separate structured activation abilities (so items like Dragon's Eye Charm
 * with 4 distinct Activate abilities appear cleanly on the Actions tab!).
 */
function extractActivateBlocks(itemName, desc) {
  const regex =
    /(?:^|\n)Activate\s*(\[1-action\]|\[2-actions?\]|\[3-actions?\]|\[reaction\]|\[free-action\]|◆+|⟳|◇)([^\n]*)/gi;
  const indices = [];
  let m;
  while ((m = regex.exec(desc)) !== null) {
    indices.push({
      start: m.index,
      costToken: m[1],
      headerRest: (m[2] || "").trim()
    });
  }
  if (indices.length === 0) return [];

  return indices.map((entry, idx) => {
    const nextStart =
      idx + 1 < indices.length ? indices[idx + 1].start : desc.length;
    const blockText = desc.slice(entry.start, nextStart).trim();
    const actCost = detectActionCost(entry.costToken) || "1";

    // Build a helpful concise title when an item has multiple Activate powers
    let title = `Activate: ${itemName}`;
    if (indices.length > 1) {
      const castMatch = blockText.match(
        /cast\s+(?:a\s+)?(?:\d+(?:st|nd|rd|th)[- ]rank\s+)?([A-Z][A-Za-z'’ -]{2,26})\s+spell/i
      );
      const gainMatch = blockText.match(
        /gain\s+(Darkvision|fire resistance|cold resistance|electricity resistance|poison resistance|resistance|invisible|invisibility|fly Speed|[A-Z][a-z]+(?:\s+[a-z]+)?)/i
      );
      if (castMatch) {
        title = `${itemName} — Cast ${castMatch[1].trim()}`;
      } else if (gainMatch) {
        const lbl = gainMatch[1].trim();
        title = `${itemName} — ${lbl.charAt(0).toUpperCase() + lbl.slice(1)}`;
      } else {
        title = `${itemName} — Activate #${idx + 1}`;
      }
    }

    return {
      title,
      actCost,
      blockText
    };
  });
}

/**
 * Computes all active item bonuses, item-granted spells, and item-granted actions.
 */
export function computeGearEffects(character = {}) {
  const skillItemBonuses = {};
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

  const inventory = Array.isArray(character?.inventory) ? character.inventory : [];
  const activeEntries = [];

  for (const item of inventory) {
    if (!isItemActive(item)) continue;
    activeEntries.push(item);
  }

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
    const traits = Array.isArray(item.traits) ? item.traits : [];
    const traitsLower = traits.map((t) => String(t).toLowerCase());

    // 1. Parse Item Bonuses to Skills, Perception, Saves, AC
    const bonusPhrases = [
      ...desc.matchAll(/\+(\d+)\s+item\s+bonus\s+to\s+([^.;\n]{3,90})/gi)
    ];
    for (const m of bonusPhrases) {
      const val = Number(m[1]) || 0;
      const target = m[2].toLowerCase();
      if (val <= 0 || val > 5) continue;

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
      if (
        /\ball\s+saving\s+throws\b|\bsaving\s+throws\b/.test(target) &&
        !/against\b/.test(target)
      ) {
        for (const sk of ["fortitude", "reflex", "will"]) {
          if (!saveItemBonuses[sk] || val > saveItemBonuses[sk].bonus) {
            saveItemBonuses[sk] = { bonus: val, source: name };
          }
        }
      } else {
        if (/\bfortitude\b/.test(target) && !/against\b/.test(target)) {
          if (
            !saveItemBonuses.fortitude ||
            val > saveItemBonuses.fortitude.bonus
          ) {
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

    // Parse Speed item bonus: "+5-foot item bonus to your Speed"
    const speedMatch = desc.match(
      /\+(\d+)[-\s]foot\s+item\s+bonus\s+to\s+(?:your\s+)?(?:land\s+)?speed/i
    );
    if (speedMatch) {
      const spVal = Number(speedMatch[1]) || 0;
      if (spVal > 0 && (!speedItemBonus || spVal > speedItemBonus.bonus)) {
        speedItemBonus = { bonus: spVal, source: name };
      }
    }

    // 2. Detect Item-Granted Spells (Scrolls, Wands, Staves, Spellhearts, Summon Materia,
    //    AND held/worn items like Dragon's Eye Charm that say "You cast a 5th-rank Ignition spell")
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
      /you\s+(?:can\s+)?cast\s+(?:a\s+)?(?:\d+(?:st|nd|rd|th)[- ]rank\s+)?[a-z]/i.test(
        desc
      ) ||
      /effect\s+you\s+(?:summon\s+[^.;]+to\s+)?cast\s+/i.test(desc);

    if (isSpellSubcat || hasSpellTrait || hasCastSpellText) {
      const spellKey = `item-spell-${item.uid || item.id}`;
      if (!seenSpells.has(spellKey)) {
        seenSpells.add(spellKey);
        const castCost = detectActionCost(desc) || "2";
        const castMatches = [
          ...desc.matchAll(
            /(?:cast|casting)\s+(?:a\s+)?(?:\d+(?:st|nd|rd|th)[- ]rank\s+)?([a-z][a-z'’ -]{2,32}?)(?:\s+spell|[.,;]| as\b| at\b)/gi
          )
        ]
          .map((m) => m[1].trim())
          .filter(
            (s) =>
              !/^(?:a spell|the spell|spells|this spell|it|one of|any)$/i.test(s)
          );
        const uniqueSpellNames = Array.from(new Set(castMatches)).slice(0, 4);

        itemSpells.push({
          id: spellKey,
          name:
            uniqueSpellNames.length === 1 && !isSpellSubcat
              ? `${uniqueSpellNames[0].replace(/\b\w/g, (c) =>
                  c.toUpperCase()
                )} (${name})`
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

    // 3. Detect Item-Granted Actions (splitting multiple Activate blocks cleanly!)
    const actBlocks = extractActivateBlocks(name, desc);
    actBlocks.forEach((blk, idx) => {
      const actKey = `item-act-${item.uid || item.id}-${idx}`;
      if (!seenActions.has(actKey)) {
        seenActions.add(actKey);
        itemActions.push({
          id: actKey,
          name: blk.title,
          sourceLabel: name,
          category: "Gear",
          actionCost: blk.actCost,
          traits: traits.length > 0 ? traits : ["Gear"],
          description: blk.blockText
        });
      }
    });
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
