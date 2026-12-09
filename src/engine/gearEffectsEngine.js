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
import ff2eSpellsData from "../data/spells.json";
import pf2eSpellsData from "../data/pf2eSpells.json";

// Build fast case-insensitive spell lookup map (PF2E + FF2E)
const SPELL_LOOKUP_MAP = (() => {
  const map = new Map();
  const add = (sp) => {
    const key = String(sp?.name || "").trim().toLowerCase();
    if (!key) return;
    // Prefer non-ritual, non-focus base spell when names collide, otherwise keep first
    const existing = map.get(key);
    if (!existing || (existing.isFocus && !sp.isFocus) || (existing.isRitual && !sp.isRitual)) {
      map.set(key, sp);
    }
  };
  for (const sp of pf2eSpellsData || []) add(sp);
  for (const sp of ff2eSpellsData || []) add(sp);
  return map;
})();

const SPELL_NAMES_BY_LENGTH = Array.from(SPELL_LOOKUP_MAP.keys())
  .filter((n) => n.length >= 3)
  .sort((a, b) => b.length - a.length);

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
  if (/\[1-action\]\s*to\s*\[3-actions?\]|◆\s*to\s*◆◆◆|\b1\s*to\s*3\s*actions?/i.test(s)) {
    return "1 to 3";
  }
  if (/\[1-action\]\s*to\s*\[2-actions?\]|◆\s*to\s*◆◆|\b1\s*to\s*2\s*actions?/i.test(s)) {
    return "1 to 2";
  }
  if (/\[2-actions?\]\s*to\s*\[3-actions?\]|◆◆\s*to\s*◆◆◆|\b2\s*to\s*3\s*actions?/i.test(s)) {
    return "2 to 3";
  }
  if (/\[3-actions?\]|◆◆◆|\b3[-\s]actions?\b/i.test(s)) return "3";
  if (/\[2-actions?\]|◆◆|\b2[-\s]actions?\b/i.test(s)) return "2";
  if (/\[1-action\]|◆|\b1[-\s]action\b/i.test(s)) return "1";
  if (/\[reaction\]|⟳|\breaction\b/i.test(s)) return "reaction";
  if (/\[free-action\]|◇|\bfree\s+action\b/i.test(s)) return "free";
  const timeMatch = s.match(/\b(\d+\s*(?:minutes?|hours?|rounds?))\b/i);
  if (timeMatch) return timeMatch[1];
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

function lookupCatalogSpell(rawName) {
  const clean = String(rawName || "")
    .trim()
    .replace(/^the\s+/i, "")
    .replace(/\s+(?:focus\s+)?spell$/i, "")
    .replace(/[.,;:!?]+$/, "")
    .trim()
    .toLowerCase();
  if (!clean) return null;
  if (SPELL_LOOKUP_MAP.has(clean)) return SPELL_LOOKUP_MAP.get(clean);
  // Try stripping trailing words if a sentence tail was captured (e.g. "blazing bolt with the rays")
  for (const knownName of SPELL_NAMES_BY_LENGTH) {
    if (
      clean === knownName ||
      clean.startsWith(`${knownName} `) ||
      clean.startsWith(`${knownName},`)
    ) {
      return SPELL_LOOKUP_MAP.get(knownName);
    }
  }
  return null;
}

/**
 * Extracts override metadata (cast rank, spell DC, spell attack roll,
 * counteract rank/mod, frequency) from an item's Activate / Effect block.
 */
function parseItemSpellOverrides(blockText = "") {
  const txt = String(blockText || "");
  const notes = [];

  const freqMatch = txt.match(/Frequency\s+([^\n|]+)/i);
  const frequency = freqMatch ? freqMatch[1].trim() : null;
  if (frequency) notes.push(`Frequency: ${frequency}`);

  const dcMatch =
    txt.match(/(?:spell\s+)?DC\s+(?:for\s+[^0-9]{1,35}\s+is\s+|is\s+|of\s+)?(\d{2})\b/i) ||
    txt.match(/DC\s+(\d{2})\b/i);
  const customDC = dcMatch ? Number(dcMatch[1]) : null;
  if (customDC) notes.push(`Item Spell DC: ${customDC}`);

  const atkMatch = txt.match(
    /spell\s+attack\s+(?:roll|modifier|bonus)\s+(?:of\s+)?([+-]?\d+)/i
  );
  const customAttack = atkMatch ? atkMatch[1] : null;
  if (customAttack) {
    const fmt = String(customAttack).startsWith("+") || String(customAttack).startsWith("-")
      ? customAttack
      : `+${customAttack}`;
    notes.push(`Item Spell Attack: ${fmt}`);
  }

  const counteractRankMatch = txt.match(
    /counteract\s+(?:rank|level)\s+(\d+(?:st|nd|rd|th)?)/i
  );
  const counteractModMatch = txt.match(
    /counteract\s+(?:modifier|check(?:\s+modifier)?)\s+(?:of\s+)?([+-]?\d+)/i
  );
  if (counteractRankMatch || counteractModMatch) {
    const parts = [];
    if (counteractRankMatch) parts.push(`Rank ${counteractRankMatch[1]}`);
    if (counteractModMatch) {
      const mStr = counteractModMatch[1];
      parts.push(`Mod ${mStr.startsWith("+") || mStr.startsWith("-") ? mStr : `+${mStr}`}`);
    }
    notes.push(`Counteract: ${parts.join(", ")}`);
  }

  // Extract the Effect paragraph if present so special item riders aren't lost
  const effectMatch = txt.match(/Effect\s+([\s\S]+?)(?=\nActivate\b|\nCraft Requirements\b|$)/i);
  const itemEffectText = effectMatch ? effectMatch[1].trim() : "";

  return {
    frequency,
    customDC,
    customAttack,
    counteractRank: counteractRankMatch ? counteractRankMatch[1] : null,
    counteractMod: counteractModMatch ? counteractModMatch[1] : null,
    overrideSummary: notes,
    itemEffectText
  };
}

/**
 * Extracts every spell explicitly cast by an item's Activate block or staff/scroll/wand text.
 */
function extractSpellsFromTextBlock(blockText, itemName, item, fallbackActionCost = "2") {
  const results = [];
  const seen = new Set();
  const txt = String(blockText || "");
  const overrides = parseItemSpellOverrides(txt);
  const blockActionCost = detectActionCost(txt.split("\n")[0] || txt) || fallbackActionCost;

  const pushSpell = (rawName, castRank = null) => {
    const matched = lookupCatalogSpell(rawName);
    const displayName = matched?.name || String(rawName || "").trim().replace(/\b\w/g, (c) => c.toUpperCase());
    if (!displayName || displayName.length < 2) return;
    const dedupKey = `${displayName.toLowerCase()}::${castRank ?? matched?.rank ?? ""}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);

    const effectiveRank =
      castRank !== null && castRank !== undefined
        ? castRank
        : matched
        ? Number(matched.rank ?? matched.level ?? 1)
        : 1;

    // Build rich description with Item Casting Overrides prominently noted above the base spell
    const headerLines = [
      `Item Source: ${itemName}${item?.level ? ` (Item Lv ${item.level})` : ""}`,
      `Cast Rank: ${effectiveRank === 0 ? "Cantrip" : `${effectiveRank}${effectiveRank === 1 ? "st" : effectiveRank === 2 ? "nd" : effectiveRank === 3 ? "rd" : "th"} Rank`}`,
      ...overrides.overrideSummary
    ];
    const descParts = [`[Item Casting Notes]\n${headerLines.join(" • ")}`];
    if (overrides.itemEffectText) {
      descParts.push(`Item Activation Effect: ${overrides.itemEffectText}`);
    }
    if (matched?.description) {
      descParts.push(`Base Spell (${matched.name}):\n${matched.description}`);
    } else if (!overrides.itemEffectText && txt) {
      descParts.push(txt);
    }

    results.push({
      id: `item-spell-${item?.uid || item?.id || itemName}-${displayName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${effectiveRank}`,
      name:
        effectiveRank > 0
          ? `${displayName} (Rank ${effectiveRank})`
          : `${displayName} (Cantrip)`,
      baseSpellName: displayName,
      rank: effectiveRank,
      isCantrip: effectiveRank === 0 || Boolean(matched?.isCantrip),
      system: matched?.system || item?.system || "PF2E",
      sourceItemName: itemName,
      sourceItemId: item?.uid || item?.id,
      level: item?.level ?? 0,
      actionCost: blockActionCost || matched?.actionCost || "2",
      traits: Array.from(
        new Set([...(matched?.traits || []), ...(item?.traits || []).slice(0, 3)])
      ),
      traditions: matched?.traditions?.length ? matched.traditions : [itemName],
      overrides: overrides.overrideSummary,
      customDC: overrides.customDC,
      customAttack: overrides.customAttack,
      counteractRank: overrides.counteractRank,
      counteractMod: overrides.counteractMod,
      description: descParts.join("\n\n")
    });
  };

  // Pattern 1: "casts a 4th-rank Blazing Bolt", "You cast a 5th-rank Ignition spell",
  //            "has the effects of 6th-rank Blazing Bolt", "casts an 8th-rank Dragon Form",
  //            "casts the Dragon Wings focus spell", "casts One With Plants", "casts Creation"
  const castPatterns = [
    /(?:casts?|casting|effects?\s+of)\s+(?:an?\s+|the\s+)?(?:(\d+)(?:st|nd|rd|th)[-\s]rank\s+)?([A-Z][A-Za-z'’\-]+(?:\s+(?:[A-Z][A-Za-z'’\-]+|of|the|with|and|to|in|from|on|for)){0,5})/g,
    /(?:casts?|casting)\s+(?:an?\s+|the\s+)?(?:(\d+)(?:st|nd|rd|th)[-\s]rank\s+)?([a-z][a-z'’\-]+(?:\s+[a-z'’\-]+){0,3})\s+(?:focus\s+)?spell/gi
  ];

  for (const pat of castPatterns) {
    let cm;
    while ((cm = pat.exec(txt)) !== null) {
      const rankNum = cm[1] ? Number(cm[1]) : null;
      const candidate = (cm[2] || "").trim();
      if (
        /^(?:a|an|the|this|that|any|one|two|three|spell|spells|it|your|each|all|as|from|another|separate)\b/i.test(
          candidate
        )
      ) {
        continue;
      }
      const matched = lookupCatalogSpell(candidate);
      if (matched) {
        pushSpell(matched.name, rankNum);
      } else if (rankNum !== null && candidate.length >= 3 && candidate.length <= 36) {
        // Explicit rank + capitalized spell name (even if homebrew/FF2E variant)
        pushSpell(candidate, rankNum);
      }
    }
  }

  // Pattern 2: Multi-option casts like "casts a 5th-rank Harm, Heal, or..."
  const multiRankMatch = txt.match(
    /casts?\s+(?:an?\s+)?(\d+)(?:st|nd|rd|th)[-\s]rank\s+([A-Z][A-Za-z'’ ]+(?:,\s*[A-Z][A-Za-z'’ ]+)+)/
  );
  if (multiRankMatch) {
    const rankNum = Number(multiRankMatch[1]);
    const parts = multiRankMatch[2].split(/,\s*(?:or\s+)?/);
    for (const part of parts) {
      const matched = lookupCatalogSpell(part);
      if (matched) pushSpell(matched.name, rankNum);
    }
  }

  // Pattern 3: Staff bullet list: "• Cantrip Frostbite", "• 1st Breathe Fire, Pummeling Rubble, Thunderstrike"
  const staffLineRegex = /(?:^|\n)[•\-*]\s*(Cantrip|\d+(?:st|nd|rd|th))\s+([^\n]+)/gi;
  let sm;
  while ((sm = staffLineRegex.exec(txt)) !== null) {
    const rankToken = sm[1].toLowerCase();
    const rk = rankToken === "cantrip" ? 0 : Number(rankToken.replace(/\D/g, "")) || 1;
    const names = sm[2].split(/,\s*/);
    for (const nm of names) {
      const cleaned = nm.replace(/\([^)]*\)/g, "").trim();
      const matched = lookupCatalogSpell(cleaned);
      if (matched) {
        pushSpell(matched.name, rk);
      }
    }
  }

  // Pattern 4: Scroll / Wand named after a spell (e.g. "Scroll of Fireball", "Wand of Heal (3rd-Rank)")
  const itemSpellTitleMatch = String(itemName || "").match(
    /^(?:Scroll|Wand|Spellheart)\s+of\s+([^(]+)/i
  );
  if (itemSpellTitleMatch) {
    const matched = lookupCatalogSpell(itemSpellTitleMatch[1]);
    const rankInTitle = String(itemName || "").match(/(\d+)(?:st|nd|rd|th)[-\s]rank/i);
    if (matched) {
      pushSpell(matched.name, rankInTitle ? Number(rankInTitle[1]) : null);
    }
  }

  return results;
}

/**
 * Splits a description containing one or more `Activate ...` blocks into
 * separate structured activation abilities (handling `[1-action]`, `[1-action] to [3-actions]`,
 * `[reaction]`, `[free-action]`, `Activate - [x] Action`, `Activate 1 minute`, etc.).
 */
function extractActivateBlocks(itemName, desc) {
  const regex =
    /(?:^|\n)Activate\s*(?:[-—–:]\s*)?(\[1-action\]\s*to\s*\[3-actions?\]|\[1-action\]\s*to\s*\[2-actions?\]|\[2-actions?\]\s*to\s*\[3-actions?\]|\[1-action\]|\[2-actions?\]|\[3-actions?\]|\[reaction\]|\[free-action\]|◆+\s*to\s*◆+|◆+|⟳|◇|\d+\s*(?:to\s*\d+\s*)?(?:actions?|minutes?|hours?|rounds?)|reaction|free\s+action|Cast\s+a\s+Spell)([^\n]*)/gi;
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
    const actCost =
      detectActionCost(entry.costToken) ||
      detectActionCost(entry.headerRest) ||
      (/cast\s+a\s+spell/i.test(entry.costToken) ? "2" : "1");

    // Build a helpful concise title when an item has multiple Activate powers
    let title = `Activate: ${itemName}`;
    if (indices.length > 1) {
      const castMatch = blockText.match(
        /casts?\s+(?:an?\s+|the\s+)?(?:\d+(?:st|nd|rd|th)[-\s]rank\s+)?([A-Z][A-Za-z'’ -]{2,28})/i
      );
      const gainMatch = blockText.match(
        /gain\s+(Darkvision|fire resistance|cold resistance|electricity resistance|poison resistance|resistance|invisible|invisibility|fly Speed|[A-Z][a-z]+(?:\s+[a-z]+)?)/i
      );
      const speakMatch = blockText.match(/speak\s+and\s+understand\s+([A-Z][a-z]+)/i);
      if (castMatch && lookupCatalogSpell(castMatch[1])) {
        title = `${itemName} — Cast ${lookupCatalogSpell(castMatch[1]).name}`;
      } else if (gainMatch) {
        const lbl = gainMatch[1].trim();
        title = `${itemName} — ${lbl.charAt(0).toUpperCase() + lbl.slice(1)}`;
      } else if (speakMatch) {
        title = `${itemName} — Speak ${speakMatch[1]}`;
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

    // 2. Detect Item-Granted Actions (splitting multiple Activate blocks cleanly!)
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

    // 3. Detect Item-Granted Spells (per Activate block + full description + Scrolls/Wands/Staves/Spellhearts)
    const isSpellSubcat = ["Scrolls", "Wands", "Staves"].includes(
      item.pbSubcategory
    );
    const hasSpellTrait =
      traitsLower.includes("spellheart") ||
      traitsLower.includes("staff") ||
      traitsLower.includes("wand") ||
      traitsLower.includes("scroll");

    const extractedForThisItem = [];
    if (actBlocks.length > 0) {
      for (const blk of actBlocks) {
        const blkSpells = extractSpellsFromTextBlock(
          blk.blockText,
          name,
          item,
          blk.actCost || "2"
        );
        extractedForThisItem.push(...blkSpells);
      }
    }
    if (extractedForThisItem.length === 0) {
      const descSpells = extractSpellsFromTextBlock(
        desc,
        name,
        item,
        detectActionCost(desc) || "2"
      );
      extractedForThisItem.push(...descSpells);
    }

    if (extractedForThisItem.length > 0) {
      for (const sp of extractedForThisItem) {
        if (!seenSpells.has(sp.id)) {
          seenSpells.add(sp.id);
          itemSpells.push(sp);
        }
      }
    } else if (isSpellSubcat || hasSpellTrait) {
      const spellKey = `item-spell-${item.uid || item.id}`;
      if (!seenSpells.has(spellKey)) {
        seenSpells.add(spellKey);
        itemSpells.push({
          id: spellKey,
          name,
          sourceItemName: name,
          sourceItemId: item.uid || item.id,
          level: item.level ?? 0,
          actionCost: detectActionCost(desc) || "2",
          traits: traits.length > 0 ? traits : ["Item Spell"],
          description: desc || `Spell granted by ${name}.`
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
