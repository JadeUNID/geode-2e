/**
 * spellEngine.js
 * ---------------------------------------------------------------------------
 * Enforces spellcasting rules in FF2E:
 * 1. Martial classes have NO spell slots unless granted by a feat, heritage,
 *    or multiclass dedication.
 * 2. Spellcasters can only slot spells from traditions they actually qualify
 *    for (e.g., Arcanima, Conjury, Thaumaturgy, Blue, Bard Songs).
 * 3. Multiclass spellcasting slots from an Archetype Dedication stay in their
 *    own isolated pool so they don't mix with primary class slots.
 * ---------------------------------------------------------------------------
 */

import { getReaperAvatarInfo } from "./featEffectsEngine";

/**
 * Returns the list of magical traditions a character can legally cast from.
 * Garlean heritage characters are blocked from innate/class spell slots unless
 * an item explicitly bypasses the restriction.
 */
export function getEligibleTraditions(character, classObj = null, heritageObj = null) {
  if (heritageObj?.noSpellcasting) {
    return [];
  }

  const traditions = new Set();

  if (classObj?.spellcasting?.traditions) {
    for (const t of classObj.spellcasting.traditions) {
      traditions.add(t);
    }
  }

  for (const extraT of character.unlockedTraditions || []) {
    traditions.add(extraT);
  }

  // Seiken Saint Dedication grants Conjury cantrips / spellcasting
  const hasSeikenSaint = Object.values(character?.selectedFeats || {}).some(
    (f) =>
      f &&
      typeof f === "object" &&
      (String(f.id || "").toLowerCase() === "seiken-saint-dedication" ||
        String(f.name || "").trim().toLowerCase() === "seiken saint dedication")
  );
  if (hasSeikenSaint) {
    traditions.add("Conjury");
  }

  return Array.from(traditions);
}

const EXTRA_10TH_SLOT_FEATS = new Set([
  "arcane efficiency",
  "high astromancer's might",
  "double zenith",
  "celebrant's culmination",
  "one with the planet",
  "immaculate gift",
  "transcended existence",
  "jinx research",
  "valedictorian",
  "supreme magus"
]);

/**
 * Builds the primary spell slot structure (cantrips + ranks 1..maxRank) for
 * the character's current level. Automatically applies extra-slot class feats
 * (e.g., Lv 20 caster capstones granting an extra 10th-rank slot, Ranger's
 * Mystical Breadth granting an extra 1st-rank slot).
 */
export function buildPrimarySpellSlots(classObj, level = 1, character = null) {
  const progression = classObj?.spellcasting?.slotsByLevel?.[String(level)];
  if (!progression) return null;

  const slots = Object.entries(progression).map(([rankKey, count]) => ({
    rank: rankKey === "cantrips" ? 0 : Number(rankKey),
    label: rankKey === "cantrips" ? "Cantrips" : `Rank ${rankKey}`,
    totalSlots: count
  }));

  if (character?.selectedFeats && typeof character.selectedFeats === "object") {
    const charLvl = Number(character.level ?? level) || 1;
    let extra10th = 0;
    let extra1st = 0;

    for (const [slotKey, feat] of Object.entries(character.selectedFeats)) {
      if (!feat || typeof feat !== "object") continue;
      const m = String(slotKey).match(/lvl-(\d+)/i) || String(slotKey).match(/(\d+)$/);
      const slotLvl = Number(feat.slotLevel ?? (m ? m[1] : feat.level)) || 1;
      if (slotLvl > charLvl) continue;
      const nm = String(feat.name || "").trim().toLowerCase();
      if (EXTRA_10TH_SLOT_FEATS.has(nm)) extra10th += 1;
      if (nm === "mystical breadth") extra1st += 1;
    }

    if (extra10th > 0) {
      const r10 = slots.find((s) => s.rank === 10);
      if (r10) {
        r10.totalSlots += extra10th;
      } else if (charLvl >= 19) {
        slots.push({ rank: 10, label: "Rank 10", totalSlots: extra10th });
      }
    }
    if (extra1st > 0) {
      const r1 = slots.find((s) => s.rank === 1);
      if (r1) {
        r1.totalSlots += extra1st;
      } else {
        slots.push({ rank: 1, label: "Rank 1", totalSlots: extra1st });
      }
    }
  }

  return slots;
}

/**
 * Filters a spell list so a player can only pick spells that:
 * - Match one of the allowed traditions for that slot/pool, AND
 * - Have a spell rank less than or equal to the selected slot's rank (cantrips = 0).
 */
export function getAvailableSpellsForSlot(allSpells = [], allowedTraditions = [], slotRank = 0) {
  const allowedSet = new Set(allowedTraditions.map((t) => t.toLowerCase()));

  return allSpells.filter((spell) => {
    if (spell.isFocus) return false;
    const spellTraditions = (spell.traditions || []).map((t) => t.toLowerCase());
    const matchesTradition = spellTraditions.some((t) => allowedSet.has(t));
    const spRank = Number(spell.rank ?? 0);
    const withinRank =
      slotRank === 0 ? spRank === 0 : spRank >= 1 && spRank <= slotRank;
    return matchesTradition && withinRank;
  });
}

function normSpellName(s) {
  return String(s || "")
    .trim()
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/\s+/g, " ");
}

function splitSpellNameList(rawListStr) {
  return String(rawListStr || "")
    .replace(/\b(?:the|spells?|cantrips?)\b/gi, " ")
    .split(/,|\band\b|\bor\b/i)
    .map((s) => s.replace(/^[\s.;:]+|[\s.;:]+$/g, "").trim())
    .filter((s) => s.length >= 2 && s.length <= 42);
}

function detectExplicitFrequency(text) {
  const m = String(text || "").match(
    /\b(once per day|twice per day|three times per day|\d+\s+times per day|once per hour|once per 10 minutes|once per minute|1\/day|2\/day)\b/i
  );
  return m ? m[1] : null;
}

/**
 * Extracts all Innate Spells & Cantrips granted by the character's active
 * Ancestry Features, Heritage, Ancestry Feats (including Ancestral Paragon &
 * sub-choice feats), and other selected Feats up to `character.level`.
 *
 * Cantrips are marked `unlimited: true` (At-Will) UNLESS the source feat
 * explicitly specifies a frequency limit (e.g. "once per day").
 */
export function extractFeatInnateSpells(
  character = {},
  activeAncestry = null,
  activeHeritage = null,
  allSpellsCatalog = []
) {
  if (activeHeritage?.noSpellcasting) {
    return { fixedSpells: [], choiceSlots: [] };
  }

  const charLevel = Number(character?.level) || 1;

  // Build fast spell catalog lookup (preferring FF2E on ties for FF2E traditions, fallback to PF2E)
  const spellMap = new Map();
  for (const sp of allSpellsCatalog || []) {
    if (!sp?.name) continue;
    const key = normSpellName(sp.name);
    const prev = spellMap.get(key);
    if (!prev || (sp.system === "FF2E" && prev.system !== "FF2E")) {
      spellMap.set(key, sp);
    }
  }

  // Gather all active feat / heritage / ancestry feature sources up to charLevel
  const sources = [];
  if (activeAncestry && Array.isArray(activeAncestry.ancestryFeatures)) {
    for (const af of activeAncestry.ancestryFeatures) {
      if (af?.description && (Number(af.level) || 1) <= charLevel) {
        sources.push({
          id: `anc-${af.name}`,
          name: af.name,
          sourceType: "Ancestry",
          description: af.description
        });
      }
    }
  }
  if (activeHeritage?.description) {
    sources.push({
      id: `her-${activeHeritage.id || activeHeritage.name}`,
      name: activeHeritage.name,
      sourceType: "Heritage",
      description: activeHeritage.description
    });
  }
  for (const [slotKey, feat] of Object.entries(character?.selectedFeats || {})) {
    if (!feat || typeof feat !== "object" || !feat.description) continue;
    const mLvl = String(slotKey).match(/(\d+)$/);
    const slotLvl = Number(feat.slotLevel ?? (mLvl ? mLvl[1] : feat.level)) || 1;
    if (slotLvl <= charLevel) {
      sources.push({
        id: `feat-${slotKey}-${feat.id || feat.name}`,
        name: feat.name,
        sourceType: "Feat",
        description: feat.description
      });
    }
  }
  for (const [parentKey, subMap] of Object.entries(character?.featSubChoices || {})) {
    if (!subMap || typeof subMap !== "object") continue;
    const mLvl = String(parentKey).match(/(\d+)$/);
    const slotLvl = mLvl ? Number(mLvl[1]) : 1;
    if (slotLvl > charLevel) continue;
    for (const [subKey, val] of Object.entries(subMap)) {
      if (val && typeof val === "object" && val.name && val.description) {
        sources.push({
          id: `sub-${parentKey}-${subKey}-${val.id || val.name}`,
          name: val.name,
          sourceType: "Feat",
          description: val.description
        });
      }
    }
  }

  const fixedSpells = [];
  const choiceSlots = [];
  const seenFixed = new Set();
  const seenChoice = new Set();

  const innateSentenceRe =
    /(?:you\s+(?:can\s+cast|may\s+cast|gain|learn|know)|cast)\s+(?:the\s+)?([^.;\n]{2,110}?)\s+as\s+(?:an?\s+)?(?:(\d+)(?:st|nd|rd|th)[- ]rank\s+)?innate\s+([a-z]+(?:\s+[a-z]+)?)\s+(cantrip|spell)s?/gi;

  const choiceCantripRe =
    /choose\s+(?:one|two|a|an|1)\s+(?:common\s+|non-damaging,?\s+)?(cantrip|\d+(?:st|nd|rd|th)[- ]rank\s+spell|\d+(?:st|nd|rd|th)-\s+or\s+\d+(?:st|nd|rd|th)[- ]rank\s+spells?|spell(?:\s+of\s+\d+(?:st|nd|rd|th)[- ]rank\s+or\s+lower)?)\s+(?:from\s+the\s+([a-z]+)\s+spell\s+list|of\s+(?:your\s+spellcasting|a\s+magical)\s+tradition)[\s\S]{0,180}?\binnate\b/i;

  for (const src of sources) {
    const desc = String(src.description || "");
    const srcNameLow = String(src.name || "").trim().toLowerCase();

    // Explicit Ranger Allies innate Blue summon feats (Natural / Multifarious / Primal Allies)
    if (
      srcNameLow === "natural allies" ||
      srcNameLow === "multifarious allies" ||
      srcNameLow === "primal allies"
    ) {
      const rankByFeat =
        srcNameLow === "primal allies" ? 8 : srcNameLow === "multifarious allies" ? 5 : 1;
      const spellNames =
        srcNameLow === "primal allies"
          ? ["Summon Animal", "Summon Plant or Fungus", "Summon Fey", "Summon Elemental"]
          : srcNameLow === "multifarious allies"
          ? ["Summon Animal", "Summon Plant or Fungus", "Summon Fey"]
          : ["Summon Animal", "Summon Plant or Fungus"];
      for (const spName of spellNames) {
        const spObj = spellMap.get(normSpellName(spName)) || null;
        const fixKey = `innate-${src.id}-${normSpellName(spName)}`;
        if (!seenFixed.has(fixKey)) {
          seenFixed.add(fixKey);
          fixedSpells.push({
            key: fixKey,
            spellId: spObj?.id || normSpellName(spName),
            name: spObj?.name || spName,
            spell: spObj,
            rank: rankByFeat,
            isCantrip: false,
            tradition: "Blue",
            sourceName: src.name,
            sourceType: src.sourceType,
            frequency: "once per day",
            unlimited: false
          });
        }
      }
      continue;
    }

    if (!/\binnate\b/i.test(desc)) continue;

    // 1. Fixed named innate spells/cantrips (e.g. Mist Sensitivity -> Detect Magic, Sun Seeker's Magic -> Aetherial Manipulation & Imperil)
    let m;
    innateSentenceRe.lastIndex = 0;
    let matchedFixedInThisSource = false;

    while ((m = innateSentenceRe.exec(desc)) !== null) {
      const rawSpellPart = m[1];
      const rankNum = m[2] ? Number(m[2]) : null;
      const tradRaw = String(m[3] || "Innate").trim();
      const tradLabel = tradRaw
        .split(/\s+/)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(" ");
      const isCantripWord = String(m[4] || "").toLowerCase() === "cantrip";

      // Skip pronoun phrases like "this spell" / "that spell" / "the chosen spell" (handled by choice slot below!)
      if (/^(?:this|that|it|them|these|one|a|an|the\s+chosen|your\s+choice)\b/i.test(rawSpellPart.trim())) {
        continue;
      }

      const explicitFreq = detectExplicitFrequency(desc);
      const candidates = splitSpellNameList(rawSpellPart);

      for (const cand of candidates) {
        const key = normSpellName(cand);
        const matched = spellMap.get(key);
        const isCantrip = isCantripWord || (matched ? Number(matched.rank ?? 1) === 0 : false);
        const finalRank = isCantrip
          ? 0
          : rankNum ?? (matched ? Number(matched.rank ?? 1) : 1);
        const isAtWill =
          /\bat will\b/i.test(desc) || (isCantrip && !explicitFreq);
        const frequencyLabel = isAtWill
          ? "At-Will (Unlimited)"
          : explicitFreq
          ? explicitFreq.charAt(0).toUpperCase() + explicitFreq.slice(1)
          : "Once per day";

        const dedupeKey = `${normSpellName(matched?.name || cand)}::${finalRank}`;
        if (seenFixed.has(dedupeKey)) continue;
        seenFixed.add(dedupeKey);
        matchedFixedInThisSource = true;

        fixedSpells.push({
          id: `innate-${src.id}-${key}-${finalRank}`,
          name:
            matched?.name ||
            cand
              .split(/\s+/)
              .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
              .join(" "),
          rank: finalRank,
          isCantrip,
          unlimited: isAtWill,
          frequency: frequencyLabel,
          tradition: tradLabel,
          traditions: [tradLabel, "Innate"],
          actionCost: matched?.actionCost || "2",
          traits: Array.from(new Set([...(matched?.traits || []), "Innate"])),
          system: matched?.system || "FF2E",
          sourceFeatName: src.name,
          sourceType: src.sourceType,
          description:
            matched?.description ||
            `Granted as an innate ${tradLabel} ${isCantrip ? "cantrip" : `rank ${finalRank} spell`} by ${src.name}.\n\n${desc}`
        });
      }
    }

    // 2. Reaper Primordial Magic / Adept / Master innate spell slots (tied to Avatar tradition)
    const srcLow = String(src.name || "").trim().toLowerCase();
    if (srcLow === "primordial magic" || srcLow === "primordial adept" || srcLow === "primordial master") {
      const avInfo = getReaperAvatarInfo(character);
      const avTrad = avInfo.tradition || "Thaumaturgy";
      if (srcLow === "primordial magic") {
        for (let ci = 1; ci <= 2; ci++) {
          const sk = `innate-choice-primordial-magic-cantrip-${ci}`;
          if (!seenChoice.has(sk)) {
            seenChoice.add(sk);
            choiceSlots.push({
              slotKey: sk,
              featName: `Primordial Magic (Cantrip ${ci})`,
              tradition: avTrad,
              isCantrip: true,
              maxRank: 0,
              unlimited: true,
              frequency: "At-Will (Unlimited)"
            });
          }
        }
        continue;
      }
      if (srcLow === "primordial adept") {
        for (const rk of [1, 2]) {
          const sk = `innate-choice-primordial-adept-rank-${rk}`;
          if (!seenChoice.has(sk)) {
            seenChoice.add(sk);
            choiceSlots.push({
              slotKey: sk,
              featName: `Primordial Adept (Rank ${rk})`,
              tradition: avTrad,
              isCantrip: false,
              maxRank: rk,
              unlimited: false,
              frequency: "Once per day"
            });
          }
        }
        continue;
      }
      if (srcLow === "primordial master") {
        const coveredRanks = new Set();
        if (seenChoice.has("innate-choice-primordial-adept-rank-1")) coveredRanks.add(1);
        if (seenChoice.has("innate-choice-primordial-adept-rank-2")) coveredRanks.add(2);
        for (let rk = 1; rk <= 7; rk++) {
          if (coveredRanks.has(rk)) continue;
          const sk = `innate-choice-primordial-master-rank-${rk}`;
          if (!seenChoice.has(sk)) {
            seenChoice.add(sk);
            choiceSlots.push({
              slotKey: sk,
              featName: `Primordial Master (Rank ${rk})`,
              tradition: avTrad,
              isCantrip: false,
              maxRank: rk,
              unlimited: false,
              frequency: "Once per day"
            });
          }
        }
        continue;
      }
    }

    // 3. Choice-based innate spell/cantrip feats (e.g., Knack for Wizardry, Magical Adept, Magical Supremacy, Aether Trickster)
    if (!matchedFixedInThisSource) {
      const cm = desc.match(choiceCantripRe);
      if (cm && !seenChoice.has(src.id)) {
        seenChoice.add(src.id);
        const isCantripChoice = /cantrip/i.test(cm[1]);
        const trad = cm[2]
          ? cm[2].charAt(0).toUpperCase() + cm[2].slice(1).toLowerCase()
          : "";
        const explicitFreq = detectExplicitFrequency(desc);
        const isAtWill = /\bat will\b/i.test(desc) || (isCantripChoice && !explicitFreq);
        const rankMatches = [...String(cm[1]).matchAll(/(\d+)/g)].map((x) => Number(x[1]));
        const maxRankVal = isCantripChoice
          ? 0
          : rankMatches.length > 0
          ? Math.max(...rankMatches)
          : 1;
        choiceSlots.push({
          slotKey: `innate-choice-${src.id}`,
          featName: src.name,
          tradition: trad,
          isCantrip: isCantripChoice,
          maxRank: maxRankVal,
          unlimited: isAtWill,
          frequency: isAtWill ? "At-Will (Unlimited)" : explicitFreq || "Once per day"
        });
      }
    }
  }

  fixedSpells.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
  return { fixedSpells, choiceSlots };
}