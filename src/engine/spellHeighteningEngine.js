/**
 * spellHeighteningEngine.js
 * ---------------------------------------------------------------------------
 * Computes live heightened damage / healing / temporary HP dice formulas
 * for FF2E and PF2E spells at any cast rank (slotted spell rank, or
 * auto-heightened rank = Math.ceil(level / 2) for Cantrips & Focus Spells).
 *
 * Also exports `getBackgroundCustomChoices(background)` to detect backgrounds
 * that grant a custom-typed Lore (like Bandit, Nomad, Hermit, Scout, etc.),
 * a choice of Lores (Driver, Guard, Noble), or an ambiguous core skill choice
 * (Martial Disciple, Scholar, Hermit, etc.).
 * ---------------------------------------------------------------------------
 */

const CORE_SKILL_NAMES = [
  "Acrobatics",
  "Arcana",
  "Athletics",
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
  "Thievery"
];

const DAMAGE_TYPES = [
  "non-elemental",
  "fire",
  "cold",
  "ice",
  "lightning",
  "electricity",
  "wind",
  "air",
  "water",
  "earth",
  "acid",
  "poison",
  "sonic",
  "force",
  "mental",
  "spirit",
  "holy",
  "shadow",
  "dark",
  "unaspected",
  "vitality",
  "void",
  "positive",
  "negative",
  "bleed",
  "bludgeoning",
  "piercing",
  "slashing",
  "precision",
  "untyped"
];

const DAMAGE_TYPE_PAT = DAMAGE_TYPES.join("|");
// Matches single OR multi-type lists like "bludgeoning, piercing, or slashing" or "slashing or piercing"
const MULTI_DAMAGE_TYPE_PAT = `(?:${DAMAGE_TYPE_PAT})(?:(?:,\\s*(?:${DAMAGE_TYPE_PAT}))*,?\\s+or\\s+(?:${DAMAGE_TYPE_PAT}))?`;

function formatOrdinal(n) {
  const num = Number(n) || 1;
  const mod100 = num % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${num}th`;
  const mod10 = num % 10;
  if (mod10 === 1) return `${num}st`;
  if (mod10 === 2) return `${num}nd`;
  if (mod10 === 3) return `${num}rd`;
  return `${num}th`;
}

function parseDiceToken(str = "") {
  const m = String(str).match(/(\d+)d(\d+)(?:\s*\+\s*(\d+))?/i);
  if (!m) return null;
  return {
    count: Number(m[1]),
    sides: Number(m[2]),
    flat: m[3] ? Number(m[3]) : 0
  };
}

function formatDiceExpr({ count, sides, flat = 0, addMod = 0, usesMod = false }) {
  const totalFlat = (Number(flat) || 0) + (Number(addMod) || 0);
  if (count > 0 && sides > 0) {
    if (totalFlat > 0) return `${count}d${sides}+${totalFlat}`;
    if (totalFlat < 0) return `${count}d${sides}${totalFlat}`;
    return `${count}d${sides}`;
  }
  if (totalFlat !== 0) return `${totalFlat}`;
  if (usesMod) return `${Math.max(0, Number(addMod) || 0)}`;
  return "";
}

function getBaseSpellRank(spell = {}) {
  const raw = spell?.rank ?? spell?.level;
  if (typeof raw === "number") return raw <= 0 ? 1 : raw;
  const str = String(raw || "").trim().toLowerCase();
  if (!str || str === "cantrip" || str === "0") return 1;
  const m = str.match(/\d+/);
  return m ? Math.max(1, Number(m[0])) : 1;
}

/**
 * Splits a spell's description into its base body (before any Heightened block)
 * and structured heightened entries:
 *   - { kind: "plus", step: Number, header: String, text: String }
 *   - { kind: "fixed", rank: Number, tierName: String|null, header: String, text: String }
 */
function parseSpellSections(description = "") {
  const text = String(description || "").replace(/\r\n/g, "\n");
  // Match both standard "Heightened (+1) ..." / "Heightened (4th) ..." and FF2E "[2nd - Miasma II]: ..." / "Heightened (2nd - Miasma II): ..."
  const headerRe =
    /(?:^|\n)\s*(?:Heightened\s*\(\s*(\+\d+|\d+(?:st|nd|rd|th)(?:\s*[-–—]\s*[^)\n]+)?)\s*\)\s*:?|\b(\d+(?:st|nd|rd|th))\s*[-–—]\s*([A-Z][A-Za-z0-9'’ ]{1,36}?)\s*:)/gi;

  const matches = [];
  let m;
  while ((m = headerRe.exec(text)) !== null) {
    matches.push({
      index: m.index,
      endIndex: m.index + m[0].length,
      rawInside: m[1] || null,
      ffRank: m[2] || null,
      ffName: m[3] || null,
      rawMatch: m[0].trim()
    });
  }

  if (matches.length === 0) {
    return { baseBody: text, heightened: [] };
  }

  const baseBody = text.slice(0, matches[0].index).trim();
  const heightened = [];

  for (let i = 0; i < matches.length; i += 1) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const body = text.slice(cur.endIndex, nextStart).trim();

    if (cur.rawInside) {
      const inside = cur.rawInside.trim();
      const plusMatch = inside.match(/^\+(\d+)$/);
      if (plusMatch) {
        heightened.push({
          kind: "plus",
          step: Number(plusMatch[1]),
          header: `Heightened (+${plusMatch[1]})`,
          text: body
        });
        continue;
      }
      const fixMatch = inside.match(/^(\d+)(?:st|nd|rd|th)(?:\s*[-–—]\s*(.+))?$/i);
      if (fixMatch) {
        const rk = Number(fixMatch[1]);
        const tierName = fixMatch[2] ? fixMatch[2].trim() : null;
        heightened.push({
          kind: "fixed",
          rank: rk,
          tierName,
          header: tierName
            ? `Heightened (${formatOrdinal(rk)} - ${tierName})`
            : `Heightened (${formatOrdinal(rk)})`,
          text: body
        });
      }
    } else if (cur.ffRank) {
      const rk = Number(cur.ffRank.match(/\d+/)?.[0] || 1);
      const tierName = cur.ffName ? cur.ffName.trim() : null;
      heightened.push({
        kind: "fixed",
        rank: rk,
        tierName,
        header: `${formatOrdinal(rk)} - ${tierName}`,
        text: body
      });
    }
  }

  return { baseBody, heightened };
}

/**
 * Extracts primary effect dice (damage, healing, or temp HP) and optional
 * secondary persistent damage dice from the base spell description.
 */
function extractBaseEffect(baseBody = "") {
  const clean = String(baseBody || "").replace(/\s+/g, " ");

  // 1. Check for primary typed damage (single OR multi-type like "bludgeoning, piercing, or slashing")
  // Handles both:
  //   - "6d8 bludgeoning, piercing, or slashing damage"
  //   - "bludgeoning, piercing, or slashing damage—as appropriate for the shape of the energy—equal to 1d6 plus your spellcasting attribute modifier"
  const dmgRe = new RegExp(
    `(\\d+d\\d+(?:\\s*\\+\\s*\\d+)?)(\\s*(?:plus|\\+)\\s*(?:your\\s+)?spellcasting\\s+(?:(?:ability|attribute)\\s+)?modifier)?\\s+(?:(?:points\\s+of|of\\s+your\\s+choice\\s+of)\\s+)?(?:(persistent)\\s+)?(?:(${MULTI_DAMAGE_TYPE_PAT})\\s+)?damage\\b|(?:(${MULTI_DAMAGE_TYPE_PAT})\\s+)?damage(?:\\s*[—–-]\\s*[^—–-]{1,65}[—–-]\\s*|\\s+)equal\\s+to\\s+(\\d+d\\d+(?:\\s*\\+\\s*\\d+)?)(\\s*(?:plus|\\+)\\s*(?:your\\s+)?spellcasting\\s+(?:(?:ability|attribute)\\s+)?modifier)?`,
    "gi"
  );

  let primary = null;
  let persistent = null;
  let m;
  while ((m = dmgRe.exec(clean)) !== null) {
    const diceRaw = m[1] || m[6];
    const parsed = parseDiceToken(diceRaw);
    if (!parsed) continue;
    const isPersistent = Boolean(m[3]);
    const dmgType = (m[4] || m[5] || "").toLowerCase().replace(/\s+/g, " ").trim();
    const usesMod = Boolean(m[2] || m[7]);

    if (isPersistent) {
      if (!persistent) {
        persistent = { ...parsed, type: dmgType || "persistent", usesMod };
      }
    } else if (!primary) {
      primary = {
        ...parsed,
        kind: "damage",
        type: dmgType,
        usesMod
      };
    }
  }

  // 1b. Check for spellcasting-modifier-ONLY base damage (no base dice, e.g. Mysidian Aero, Jammer, Mysidian Stun):
  //   "takes bludgeoning damage equal to your spellcasting attribute modifier"
  //   "deals non-elemental damage equal to your spellcasting ability modifier"
  if (!primary) {
    const modOnlyRe = new RegExp(
      `(?:(${MULTI_DAMAGE_TYPE_PAT})\\s+)?damage(?:\\s*[—–-]\\s*[^—–-]{1,65}[—–-]\\s*|\\s+)equal\\s+to\\s+(?:your\\s+)?spellcasting\\s+(?:(?:ability|attribute)\\s+)?modifier\\b`,
      "i"
    );
    const mm = clean.match(modOnlyRe);
    if (mm) {
      primary = {
        count: 0,
        sides: 0,
        flat: 0,
        kind: "damage",
        type: (mm[1] || "").toLowerCase().replace(/\s+/g, " ").trim(),
        usesMod: true
      };
    }
  }

  // If spell ONLY deals persistent damage (no direct damage), promote it to primary
  if (!primary && persistent) {
    primary = {
      ...persistent,
      kind: "damage",
      type: `persistent ${persistent.type}`.trim()
    };
    persistent = null;
  }

  // 2. Check for Healing (if no damage found, or if healing is primary like Cure / Heal)
  if (!primary) {
    const healRe =
      /(?:heals?|restores?|regains?|recovers?)\s+(?:a\s+number\s+of\s+Hit\s+Points\s+equal\s+to\s+)?(\d+d\d+(?:\s*\+\s*\d+)?)(\s*(?:plus|\+)\s*(?:your\s+)?spellcasting\s+(?:(?:ability|attribute)\s+)?modifier)?(?:\s+Hit\s+Points)?|\b(\d+d\d+(?:\s*\+\s*\d+)?)\s+healing\b/i;
    const hm = clean.match(healRe);
    if (hm) {
      const parsed = parseDiceToken(hm[1] || hm[3]);
      if (parsed) {
        primary = {
          ...parsed,
          kind: "healing",
          type: "healing",
          usesMod: Boolean(hm[2])
        };
      }
    }
  }

  // 3. Check for Temporary Hit Points
  if (!primary) {
    const thpRe =
      /(\d+d\d+(?:\s*\+\s*\d+)?)(\s*(?:plus|\+)\s*(?:your\s+)?spellcasting\s+(?:(?:ability|attribute)\s+)?modifier)?\s+temporary\s+Hit\s+Points/i;
    const tm = clean.match(thpRe);
    if (tm) {
      const parsed = parseDiceToken(tm[1]);
      if (parsed) {
        primary = {
          ...parsed,
          kind: "temp-hp",
          type: "temp HP",
          usesMod: Boolean(tm[2])
        };
      }
    }
  }

  // 4. Fallback: "deals XdY" without the word "damage" right after
  if (!primary) {
    const looseRe =
      /(?:deals?|inflicts?|takes?)\s+(\d+d\d+(?:\s*\+\s*\d+)?)(\s*(?:plus|\+)\s*(?:your\s+)?spellcasting\s+(?:(?:ability|attribute)\s+)?modifier)?/i;
    const lm = clean.match(looseRe);
    if (lm) {
      const parsed = parseDiceToken(lm[1]);
      if (parsed) {
        primary = {
          ...parsed,
          kind: "damage",
          type: "",
          usesMod: Boolean(lm[2])
        };
      }
    }
  }

  return { primary, persistent };
}

/**
 * Computes the scaled spell effect (damage / healing / temp HP) at `castRank`.
 */
export function computeSpellHeightenedEffect(
  spell = null,
  castRank = null,
  { castingMod = 0, healingHands = false } = {}
) {
  if (!spell || !spell.description) return null;

  const baseRank = getBaseSpellRank(spell);
  const effectiveCastRank = Math.max(baseRank, Number(castRank) || baseRank);
  const isHeightened = effectiveCastRank > baseRank;

  const { baseBody, heightened } = parseSpellSections(spell.description);
  const { primary, persistent } = extractBaseEffect(baseBody);

  // Clone mutable copies
  let curPrimary = primary ? { ...primary } : null;
  let curPersistent = persistent ? { ...persistent } : null;
  let activeTierName = null;
  const activeHeightenedNotes = [];

  // Apply fixed-rank heightened tiers first (sorted ascending up to effectiveCastRank)
  const fixedTiers = heightened
    .filter((h) => h.kind === "fixed" && h.rank <= effectiveCastRank)
    .sort((a, b) => a.rank - b.rank);

  for (const tier of fixedTiers) {
    if (tier.tierName) activeTierName = tier.tierName;

    const tLow = tier.text.replace(/\s+/g, " ");

    // "damage/healing increases to XdY (+ F)" or "deals XdY"
    const setRe =
      /(?:(?:initial\s+|base\s+)?(?:damage|healing|temporary\s+Hit\s+Points)\s+(?:increases?|changes?)\s+to\s+|(?:deals?|heals?|restores?|gains?)\s+(?:a\s+total\s+of\s+)?)(\d+d\d+(?:\s*\+\s*\d+)?)/i;
    const sm = tLow.match(setRe);
    if (sm) {
      const parsed = parseDiceToken(sm[1]);
      if (parsed) {
        if (curPrimary) {
          curPrimary.count = parsed.count;
          curPrimary.sides = parsed.sides;
          curPrimary.flat = parsed.flat;
        } else {
          curPrimary = {
            ...parsed,
            kind: /heal|restore|hit points/i.test(tLow) ? "healing" : "damage",
            type: /heal|restore/i.test(tLow) ? "healing" : "",
            usesMod: false
          };
        }
      }
    } else {
      // "increases by XdY" or "Increase the ... damage ... by XdY" inside a fixed tier
      const addRe =
        /(?:(?:damage|healing|temporary\s+Hit\s+Points)\s+increases?\s+by|increase[sd]?\s+(?:the\s+)?[^.;]{0,45}?\bby)\s+(\d+d\d+(?:\s*\+\s*\d+)?)/i;
      const am = tLow.match(addRe);
      if (am && curPrimary) {
        const parsed = parseDiceToken(am[1]);
        if (parsed) {
          if (curPrimary.sides === 0) {
            curPrimary.sides = parsed.sides;
            curPrimary.count = parsed.count;
            curPrimary.flat += parsed.flat;
          } else if (parsed.sides === curPrimary.sides) {
            curPrimary.count += parsed.count;
            curPrimary.flat += parsed.flat;
          }
        }
      }
    }

    // Persistent damage override in fixed tier
    const pSet = tLow.match(
      /persistent(?:\s+[a-z]+)?\s+damage\s+(?:increases?|changes?)\s+to\s+(\d+d\d+(?:\s*\+\s*\d+)?)/i
    );
    if (pSet && curPersistent) {
      const parsed = parseDiceToken(pSet[1]);
      if (parsed) {
        curPersistent.count = parsed.count;
        curPersistent.sides = parsed.sides;
        curPersistent.flat = parsed.flat;
      }
    }
  }

  // Only show the highest matching fixed heightened tier in the yellow "Cast as Nth Level Spell" box
  // (avoids cluttering Cure VIII with superseded 2nd–7th tiers while full history remains in the body below).
  if (fixedTiers.length > 0) {
    const topFixed = fixedTiers[fixedTiers.length - 1];
    activeHeightenedNotes.push({
      header: topFixed.header,
      text: topFixed.text
    });
  }

  // Apply (+N) heightened scaling entries
  const plusTiers = heightened.filter((h) => h.kind === "plus" && h.step > 0);
  for (const tier of plusTiers) {
    const steps = Math.floor((effectiveCastRank - baseRank) / tier.step);
    if (steps <= 0) continue;

    activeHeightenedNotes.push({
      header: `${tier.header} (×${steps})`,
      text: tier.text
    });

    const tClean = tier.text.replace(/\s+/g, " ");

    // Split on sentences AND compound clauses ("...by 1d6 and the persistent bleed damage ... by 1d4")
    // so primary damage and persistent/secondary damage inside the same sentence BOTH scale cleanly!
    const sentences = tClean.split(/(?<=[.!?])\s+/);
    const clauses = [];
    for (const s of sentences) {
      const subParts = s.split(
        /(?:,\s*and\s+|\s+and\s+)(?=(?:the\s+)?(?:persistent|splash|temporary|healing|secondary|bonus|damage|bleed|fire|cold|acid|poison|lightning|void|shadow|holy))/i
      );
      for (const p of subParts) {
        const trimmed = p.trim();
        if (trimmed) clauses.push(trimmed);
      }
    }

    for (const clause of clauses) {
      const isPersClause = /\bpersistent\b/i.test(clause);
      const isSplashOnly = /\bsplash\b/i.test(clause) && !/\binitial\b/i.test(clause);
      if (isSplashOnly) continue;

      const incDice = clause.match(
        /(?:increases?\s+by|increase[sd]?\s+(?:the\s+)?[^.;]{0,55}?\bby|additional|extra|deals?\s+an\s+additional|adds?|\bby)\s+(\d+d\d+(?:\s*\+\s*\d+)?)/i
      );
      if (incDice) {
        const parsed = parseDiceToken(incDice[1]);
        if (parsed) {
          if (isPersClause && curPersistent && parsed.sides === curPersistent.sides) {
            curPersistent.count += parsed.count * steps;
            curPersistent.flat += parsed.flat * steps;
          } else if (!isPersClause && curPrimary) {
            if (curPrimary.sides === 0) {
              // e.g. Mysidian Aero / Jammer / Mysidian Stun: base mod-only damage gains 1d6 per +2 ranks!
              curPrimary.sides = parsed.sides;
              curPrimary.count = parsed.count * steps;
              curPrimary.flat += parsed.flat * steps;
            } else if (parsed.sides === curPrimary.sides) {
              curPrimary.count += parsed.count * steps;
              curPrimary.flat += parsed.flat * steps;
            }
          }
        }
        continue;
      }

      // Flat-only increase like "The healing increases by 8" or "persistent bleed damage on a crit by 2"
      const incFlat = clause.match(
        /(damage|healing|temporary\s+Hit\s+Points|bonus)[^.;]{0,35}?\bby\s+(\d+)\b(?!\s*(?:feet|foot|ft|rounds?|minutes?|hours?|targets?|creatures?|squares?))/i
      );
      if (incFlat) {
        const flatKind = incFlat[1].toLowerCase();
        const amt = Number(incFlat[2]) * steps;
        if (isPersClause && curPersistent) {
          curPersistent.flat += amt;
        } else if (!isPersClause && curPrimary) {
          const matchesKind =
            (curPrimary.kind === "damage" && (flatKind === "damage" || flatKind === "bonus")) ||
            (curPrimary.kind === "healing" && flatKind === "healing") ||
            (curPrimary.kind === "temp-hp" && flatKind.includes("temporary"));
          if (matchesKind) {
            curPrimary.flat += amt;
          }
        }
      }
    }
  }

  if (!curPrimary && !curPersistent && activeHeightenedNotes.length === 0) {
    return null;
  }

  const parts = [];
  let primaryFormula = "";

  if (curPrimary) {
    const isCureOrHeal = /^(?:cure|heal)\b/i.test(String(spell?.name || "").trim());
    const effectiveSides =
      healingHands && isCureOrHeal && curPrimary.sides === 8 ? 10 : curPrimary.sides;
    const addMod = curPrimary.usesMod ? Number(castingMod) || 0 : 0;
    primaryFormula = formatDiceExpr({
      count: curPrimary.count,
      sides: effectiveSides,
      flat: curPrimary.flat,
      addMod,
      usesMod: curPrimary.usesMod
    });
    if (primaryFormula) {
      const labelSuffix = curPrimary.type ? ` ${curPrimary.type}` : "";
      parts.push(`${primaryFormula}${labelSuffix}`);
    }
  }

  if (curPersistent) {
    const pExpr = formatDiceExpr({
      count: curPersistent.count,
      sides: curPersistent.sides,
      flat: curPersistent.flat
    });
    if (pExpr) {
      const pType =
        curPersistent.type && curPersistent.type !== "persistent"
          ? ` persistent ${curPersistent.type}`
          : " persistent";
      parts.push(`${pExpr}${pType}`);
    }
  }

  return {
    baseRank,
    castRank: effectiveCastRank,
    isHeightened,
    primaryFormula,
    effectLabel: parts.join(" + "),
    effectKind: curPrimary?.kind || (curPersistent ? "damage" : null),
    activeTierName,
    activeHeightenedNotes
  };
}

/**
 * Inspects a Background definition to detect ambiguous choices that require
 * an indented sub-choice button beneath Background on the Build page:
 *   1. Custom-typed or choice-based Lore (e.g., Bandit -> terrain Lore,
 *      Nomad, Hermit, Driver -> Driving/Piloting Lore, Guard -> Legal/Warfare Lore)
 *   2. Ambiguous core Skill choice (e.g., Martial Disciple -> Acrobatics or Athletics,
 *      Scholar -> Arcana/Nature/Occultism/Religion, Hermit -> Nature or Occultism)
 */
export function getBackgroundCustomChoices(background = null) {
  if (!background || typeof background !== "object") {
    return {
      needsCustomLore: false,
      lorePrompt: "",
      loreSuggestions: [],
      needsSkillChoice: false,
      skillOptions: [],
      skillPrompt: ""
    };
  }

  const desc = String(background.description || "").replace(/\s+/g, " ");
  const rawFixedLore = String(background.loreSkill || "").trim();
  const isPlaceholderLore =
    !rawFixedLore ||
    /^(?:lore|a lore|custom lore|specific lore|terrain lore|settlement lore|deity lore|chosen lore|any lore|variable lore|one lore)$/i.test(
      rawFixedLore
    );
  const descAsksForVariableLore =
    /lore\s+skill\s+(?:related\s+to|associated\s+with|of\s+your\s+choice|for\s+(?:a|the)\s+specific|appropriate\s+to|of\s+a\s+specific)/i.test(
      desc
    ) ||
    /\b(?:choose|select)\s+(?:a|one)\s+(?:[a-z]+\s+)?lore\b/i.test(desc);
  const hasFixedLore = Boolean(rawFixedLore) && !isPlaceholderLore && !descAsksForVariableLore;
  const hasFixedSkills =
    Array.isArray(background.trainedSkills) && background.trainedSkills.length > 0;

  // 1. Detect Custom / Choice Lore
  let needsCustomLore = false;
  let lorePrompt = "";
  const loreSuggestions = [];
  const seenSug = new Set();

  if (!hasFixedLore && (/\blore\b/i.test(desc) || isPlaceholderLore && rawFixedLore)) {
    needsCustomLore = true;

    // Extract Lore prompt sentence (e.g. "a Lore skill related to the terrain you worked in (such as Desert Lore or Plains Lore)")
    const loreSentence =
      desc
        .split(/(?<=[.!?])\s+/)
        .find((s) => /\blore\b/i.test(s) && /trained|gain|choose|choice|skill/i.test(s)) ||
      "";
    lorePrompt = loreSentence.trim();

    // Extract any named Lore examples/choices (e.g. "Desert Lore", "Plains Lore", "Driving Lore", "Piloting Lore")
    const loreNameRe = /\b([A-Z][A-Za-z'’ -]{1,26}?\s+Lore)\b/g;
    let lm;
    while ((lm = loreNameRe.exec(loreSentence || desc)) !== null) {
      let cand = lm[1].trim();
      // Strip leading filler words like "And ", "Or ", "The ", "Either "
      cand = cand.replace(/^(?:And|Or|The|Either|Such As|A|An)\s+/i, "").trim();
      if (
        !cand ||
        /^Lore$/i.test(cand) ||
        /\b(?:skill|related|associated|choice)\b/i.test(cand)
      ) {
        continue;
      }
      // Strip leading core skill + "and"/"or" if accidentally captured
      for (const sk of CORE_SKILL_NAMES) {
        cand = cand.replace(new RegExp(`^${sk}\\s+(?:and|or)\\s+`, "i"), "").trim();
      }
      const key = cand.toLowerCase();
      if (cand.endsWith("Lore") && cand.length > 5 && !seenSug.has(key)) {
        seenSug.add(key);
        loreSuggestions.push(cand);
      }
    }
  }

  // 2. Detect Ambiguous Core Skill Choice (only when background has no fixed trainedSkills)
  let needsSkillChoice = false;
  let skillOptions = [];
  let skillPrompt = "";

  if (!hasFixedSkills) {
    const skillSentence =
      desc
        .split(/(?<=[.!?])\s+/)
        .find((s) =>
          /trained in|become trained|gain trained/i.test(s) &&
          (/(?:choice|either|or|any one skill|divine skill)/i.test(s) ||
            CORE_SKILL_NAMES.filter((sk) => new RegExp(`\\b${sk}\\b`, "i").test(s)).length >= 2)
        ) || "";

    if (skillSentence) {
      const mentioned = CORE_SKILL_NAMES.filter((sk) =>
        new RegExp(`\\b${sk}\\b`, "i").test(skillSentence)
      );
      if (mentioned.length >= 2) {
        needsSkillChoice = true;
        skillOptions = mentioned;
        skillPrompt = skillSentence.trim();
      } else if (
        /any\s+(?:one\s+)?skill\s+of\s+your\s+choice|deity(?:'s|’s)\s+listed\s+divine\s+skill/i.test(
          skillSentence
        )
      ) {
        needsSkillChoice = true;
        skillOptions = [...CORE_SKILL_NAMES];
        skillPrompt = skillSentence.trim();
      }
    }
  }

  return {
    needsCustomLore,
    lorePrompt,
    loreSuggestions,
    needsSkillChoice,
    skillOptions,
    skillPrompt
  };
}
