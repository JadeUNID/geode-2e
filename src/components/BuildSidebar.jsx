/**
 * BuildSidebar.jsx
 * ---------------------------------------------------------------------------
 * Renders the full Level 1–20 character progression navigator and slot list.
 * ---------------------------------------------------------------------------
 */

import React, { useMemo, useState } from "react";
import ActionGlyph from "./ActionGlyph";
import TraitList from "./TraitBadge";
import FormattedRulesText from "./FormattedRulesText";
import generalFeatsData from "../data/generalFeats.json";
import skillFeatsData from "../data/skillFeats.json";
import archetypesData from "../data/archetypes.json";
import {
  computeSkillRankMap,
  doesWeaponProficiencyNeedAdvancedChoice,
  getAdoptedAncestryId,
  getClassBonusTrainedSkillsBase,
  getSkillTrainingSourceMap
} from "../engine/featEffectsEngine";
import {
  getGrantedAbilitiesAtLevel,
  getClassChoiceSlotsForLevel,
  getGrantedRouteLabel
} from "../engine/grantedAbilitiesEngine";
import { getBackgroundCustomChoices } from "../engine/spellHeighteningEngine";

function IncompleteDot({ title = "Selection needed" }) {
  return (
    <span
      title={title}
      aria-label={title}
      className="pointer-events-none absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-400 shadow-sm ring-2 ring-slate-900"
    />
  );
}

const ABILITY_BOOST_LEVELS = new Set([5, 10, 15, 20]);
const ANCESTRY_FEAT_LEVELS = new Set([5, 9, 13, 17]);
const GENERAL_FEAT_LEVELS = new Set([3, 7, 11, 15, 19]);
const SKILL_INCREASE_LEVELS = new Set([3, 5, 7, 9, 11, 13, 15, 17, 19]);
const SKILL_FEAT_LEVELS = new Set([2, 4, 6, 8, 10, 12, 14, 16, 18, 20]);
const CLASS_FEAT_LEVELS = new Set([
  1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20
]);
const LIMIT_BREAK_FEAT_LEVELS = new Set([1, 5, 10, 15, 20]);

const CANNY_ACUMEN_OPTIONS = [
  "Fortitude",
  "Perception",
  "Reflex",
  "Will"
];

/**
 * Returns sub-choice definitions for a selected feat object
 * (Canny Acumen, Weapon Proficiency, Adopted Ancestry, Ancestral Paragon).
 */
export function getSubChoicesForFeat(featObj, context = {}) {
  if (!featObj || typeof featObj !== "object") return [];

  if (Array.isArray(featObj.subChoices) && featObj.subChoices.length > 0) {
    return featObj.subChoices;
  }

  const normalizedName = String(featObj.name || "").trim().toLowerCase();
  const normalizedId = String(featObj.id || "").trim().toLowerCase();

  // 1. Canny Acumen
  if (normalizedName === "canny acumen" || normalizedId === "canny-acumen") {
    return [
      {
        key: "acumen",
        label: "Select Acumen",
        options: CANNY_ACUMEN_OPTIONS.map((opt) => ({
          id: opt,
          name: opt,
          level: featObj.level ?? 1,
          actionCost: "passive",
          traits: ["Canny Acumen", opt],
          description: `Become expert in ${opt} with Canny Acumen (upgrades to master at 17th level).`
        }))
      }
    ];
  }

  // 2. Weapon Proficiency -> if already trained in Martial, pick 1 Advanced Weapon
  if (
    normalizedName === "weapon proficiency" ||
    normalizedId === "weapon-proficiency"
  ) {
    const needsAdvanced = doesWeaponProficiencyNeedAdvancedChoice(
      context.character,
      context.activeClass,
      context.slotKey
    );
    if (!needsAdvanced) return [];

    const advancedWeapons = (context.catalogWeapons || []).filter(
      (w) => String(w.category || "").toLowerCase() === "advanced"
    );

    return [
      {
        key: "advancedWeapon",
        label: "Select Advanced Weapon",
        options: advancedWeapons.map((w) => ({
          id: w.id,
          name: w.name,
          level: 1,
          actionCost: "passive",
          traits: ["Advanced Weapon", ...(w.traits || [])],
          description: `Become trained in ${w.name} (and expert at 11th level).\n\nDamage: ${w.damageDie || w.damage || "1d8"} ${w.damageType || ""} • Hands: ${w.hands ?? 1} • Bulk: ${w.bulk ?? "1"}`
        }))
      }
    ];
  }

  // 3. Adopted Ancestry -> choose a secondary ancestry to unlock its feats
  if (
    normalizedName === "adopted ancestry" ||
    normalizedId === "adopted-ancestry"
  ) {
    const primaryId = context.ancestry?.id || context.character?.ancestryId;
    const candidates = (context.allAncestries || []).filter(
      (a) => a.id !== primaryId
    );
    return [
      {
        key: "adoptedAncestry",
        label: "Select Adopted Ancestry",
        pickerSubMode: "ancestry",
        options: candidates.map((a) => ({
          id: a.id,
          name: a.name,
          level: 1,
          actionCost: "passive",
          contentTier: a.contentTier || "core",
          source:
            a.contentTier === "additional"
              ? "FF2E Additional Content"
              : "FF2E Core",
          traits: ["Adopted Ancestry", ...(a.traits || [])],
          rawAncestry: a,
          description: `Unlock ${a.name} ancestry feats for future Ancestry Feat selections.\n\n${a.summary || ""}`
        }))
      }
    ];
  }

  // 4. Ancestral Paragon -> pick an additional 1st-level Ancestry Feat
  if (
    normalizedName === "ancestral paragon" ||
    normalizedId === "ancestral-paragon"
  ) {
    const primaryAnc = context.ancestry;
    const adoptedId = getAdoptedAncestryId(context.character);
    const adoptedAnc = adoptedId
      ? (context.allAncestries || []).find((a) => a.id === adoptedId) || null
      : null;

    const pool = [
      ...(primaryAnc?.feats || [])
        .filter((f) => (f.level ?? 1) === 1)
        .map((f) => ({
          ...f,
          traits: Array.from(
            new Set([...(f.traits || []), primaryAnc?.name].filter(Boolean))
          )
        })),
      ...(adoptedAnc?.feats || [])
        .filter((f) => (f.level ?? 1) === 1)
        .map((f) => ({
          ...f,
          traits: Array.from(
            new Set(
              [...(f.traits || []), adoptedAnc?.name, "Adopted"].filter(Boolean)
            )
          )
        }))
    ];

    return [
      {
        key: "paragonFeat",
        label: "Select 1st-Level Ancestry Feat",
        options: pool
      }
    ];
  }

  // 5. Assurance / Skill Training / Automatic Knowledge / Consult the Spirits -> pick a Skill
  const ALL_SKILLS = [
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
  if (
    normalizedName === "assurance" ||
    normalizedId === "assurance"
  ) {
    return [
      {
        key: "chosenSkill",
        label: `Select Skill (${featObj.name})`,
        requiresTrained: true,
        minRank: 1,
        options: ALL_SKILLS.map((sk) => ({
          id: sk.toLowerCase(),
          name: sk,
          level: featObj.level ?? 1,
          actionCost: "passive",
          traits: [featObj.name, "Skill"],
          description: `Apply ${featObj.name} to ${sk} (must be at least Trained in ${sk}).`
        }))
      }
    ];
  }

  if (
    normalizedName === "skill training" ||
    normalizedId === "skill-training"
  ) {
    return [
      {
        key: "chosenSkill",
        label: `Select Skill (${featObj.name})`,
        requiresTrained: false,
        options: ALL_SKILLS.map((sk) => ({
          id: sk.toLowerCase(),
          name: sk,
          level: featObj.level ?? 1,
          actionCost: "passive",
          traits: [featObj.name, "Skill"],
          description: `Become Trained in ${sk}.`
        }))
      }
    ];
  }

  if (
    normalizedName === "automatic knowledge" ||
    normalizedId === "automatic-knowledge"
  ) {
    const recallSkills = [
      "Arcana",
      "Crafting",
      "Medicine",
      "Nature",
      "Occultism",
      "Religion",
      "Society"
    ];
    return [
      {
        key: "chosenSkill",
        label: "Select Recall Knowledge Skill",
        requiresTrained: true,
        minRank: 2,
        options: recallSkills.map((sk) => ({
          id: sk.toLowerCase(),
          name: sk,
          level: featObj.level ?? 2,
          actionCost: "passive",
          traits: ["Automatic Knowledge", "Skill"],
          description: `Use Automatic Knowledge with ${sk} (requires Expert & Assurance in ${sk}).`
        }))
      }
    ];
  }

  if (
    normalizedName === "consult the spirits" ||
    normalizedId === "consult-the-spirits"
  ) {
    return [
      {
        key: "chosenSkill",
        label: "Select Spirit Tradition Skill",
        requiresTrained: true,
        minRank: 3,
        options: ["Nature", "Occultism", "Religion"].map((sk) => ({
          id: sk.toLowerCase(),
          name: sk,
          level: featObj.level ?? 7,
          actionCost: "passive",
          traits: ["Consult the Spirits", "Skill"],
          description: `Consult spirits using ${sk} (requires Master in ${sk}).`
        }))
      }
    ];
  }

  if (
    normalizedName === "additional lore" ||
    normalizedId === "additional-lore"
  ) {
    const lorePresets = [
      "Academia Lore",
      "Aetherology Lore",
      "Allagan Lore",
      "Architecture Lore",
      "Art Lore",
      "Astrology Lore",
      "Cooking Lore",
      "Eorzean Lore",
      "Farming Lore",
      "Fishing Lore",
      "Garlean Lore",
      "Heraldry Lore",
      "Legal Lore",
      "Magitek Lore",
      "Mercantile Lore",
      "Mining Lore",
      "Primals Lore",
      "Sailing Lore",
      "Scouting Lore",
      "Theater Lore",
      "Underworld Lore",
      "Warfare Lore"
    ];
    return [
      {
        key: "chosenLore",
        label: "Select Additional Lore",
        options: lorePresets.map((l) => ({
          id: l.toLowerCase().replace(/\s+/g, "-"),
          name: l,
          level: 1,
          actionCost: "passive",
          traits: ["Additional Lore", "Skill"],
          description: `Become Trained in ${l} (automatically upgrades to Expert at Lv 3, Master at Lv 7, Legendary at Lv 15).`
        }))
      }
    ];
  }

  if (
    normalizedName.startsWith("specialty crafting") ||
    normalizedId.startsWith("specialty-crafting")
  ) {
    const craftSpecs = [
      "Alchemy",
      "Artistry",
      "Blacksmithing",
      "Bookmaking",
      "Cooking",
      "Glassmaking",
      "Leatherworking",
      "Magitek",
      "Stonemasonry",
      "Tailoring",
      "Weaving",
      "Woodworking"
    ];
    return [
      {
        key: "craftSpecialty",
        label: "Select Crafting Specialty",
        options: craftSpecs.map((sp) => ({
          id: sp.toLowerCase(),
          name: sp,
          level: 1,
          actionCost: "passive",
          traits: ["Specialty Crafting", "Skill"],
          description: `Gain a +1 circumstance bonus to Crafting checks for ${sp} (+2 at Master in Crafting).`
        }))
      }
    ];
  }

  if (
    normalizedName === "terrain expertise" ||
    normalizedId === "terrain-expertise" ||
    normalizedName === "terrain stalker" ||
    normalizedId === "terrain-stalker" ||
    normalizedName === "wilderness spotter" ||
    normalizedId === "wilderness-spotter"
  ) {
    const terrains = [
      "Aquatic",
      "Arctic",
      "Desert",
      "Forest",
      "Mountain",
      "Plains",
      "Rubble",
      "Sky",
      "Snow",
      "Swamp",
      "Underbrush",
      "Underground",
      "Urban"
    ];
    return [
      {
        key: "chosenTerrain",
        label: `Select Terrain (${featObj.name})`,
        options: terrains.map((tr) => ({
          id: tr.toLowerCase(),
          name: tr,
          level: featObj.level ?? 1,
          actionCost: "passive",
          traits: [featObj.name, "Skill"],
          description: `Apply ${featObj.name} benefits in ${tr} terrain.`
        }))
      }
    ];
  }

  // -------------------------------------------------------------------------
  // 6. Heritages & Ancestry/General/Class Feats that grant bonus FEATS or SKILLS
  //    (Natural Ambition, Hume, General Training, Multitalented, Natural Skill,
  //     Midlander, Cetra, Tool Training, Eclectic Knowledge, Plug-In Chips, etc.)
  // -------------------------------------------------------------------------
  const desc = String(featObj.description || "");
  const dynamicChoices = [];
  const charLevel = Number(context.character?.level) || 1;
  const savedForParent =
    (context.slotKey && context.character?.featSubChoices?.[context.slotKey]) ||
    {};

  const buildSkillOptions = (skillList, reasonText, excludeName = "") =>
    skillList
      .filter(
        (sk) =>
          !excludeName ||
          sk.toLowerCase() !== String(excludeName).trim().toLowerCase()
      )
      .map((sk) => ({
        id: sk.toLowerCase(),
        name: sk,
        level: featObj.level ?? 1,
        actionCost: "passive",
        traits: [featObj.name, "Skill"],
        isBonusSkillChoice: true,
        description: reasonText(sk)
      }));

  // 6a. Bonus 1st-level Class Feat (e.g., Natural Ambition)
  if (
    normalizedName === "natural ambition" ||
    normalizedId === "natural-ambition" ||
    /you gain a 1st-level class feat/i.test(desc)
  ) {
    const classFeatsLv1 = (context.activeClass?.feats || []).filter(
      (f) => (Number(f.level) || 1) === 1
    );
    dynamicChoices.push({
      key: "bonusClassFeat",
      label: `Select 1st-Level ${context.activeClass?.name || "Class"} Feat`,
      pickerSubMode: "class-feat",
      options: classFeatsLv1
    });
  }

  // 6a2. Alternative Subclass Explorer (e.g., Conjurer Order Explorer, Samurai Style Explorer,
  //      or any class feat letting you choose another order/style/path/oath/field + its Lv 1 feat)
  const isSubclassExplorer =
    normalizedName === "order explorer" ||
    normalizedId === "order-explorer" ||
    normalizedName === "style explorer" ||
    normalizedId === "style-explorer" ||
    /choose\s+(?:an?|another|a\s+second)\s+(?:order|style|oath|path|field|instinct|muse|thesis|doctrine|school|tradition|expertise)\s+other\s+than\s+your\s+own/i.test(
      desc
    );

  if (
    isSubclassExplorer &&
    Array.isArray(context.activeClass?.subclasses) &&
    context.activeClass.subclasses.length > 1
  ) {
    const subLabel = context.activeClass.subclassLabel || "Order";
    const primarySubId = String(context.character?.subclassId || "").toLowerCase();
    // Exclude primary subclass and any subclass already explored in OTHER slots
    const otherExploredIds = new Set();
    for (const [otherSlotKey, subMap] of Object.entries(
      context.character?.featSubChoices || {}
    )) {
      if (otherSlotKey === context.slotKey) continue;
      const exId = subMap?.exploredSubclass?.id;
      if (exId) otherExploredIds.add(String(exId).toLowerCase());
    }

    const alternateSubclasses = context.activeClass.subclasses
      .filter((sub) => {
        const sid = String(sub.id || "").toLowerCase();
        return sid && sid !== primarySubId && !otherExploredIds.has(sid);
      })
      .map((sub) => ({
        ...sub,
        level: featObj.level ?? 2,
        actionCost: "passive",
        traits: [context.activeClass.name, subLabel]
      }));

    dynamicChoices.push({
      key: "exploredSubclass",
      label: `Select Another ${subLabel}`,
      pickerSubMode: "class-feat",
      options: alternateSubclasses
    });

    const pickedAltSub = savedForParent?.exploredSubclass || null;
    const altSubNameLower = String(pickedAltSub?.name || "").trim().toLowerCase();
    const altSubCore = altSubNameLower
      .replace(/\s+(?:order|style|oath|path|field|instinct|muse|thesis|doctrine|school|tradition)$/i, "")
      .trim();

    const lv1ClassFeats = (context.activeClass?.feats || []).filter(
      (f) => (Number(f.level) || 1) === 1
    );

    let matchingAltFeats = lv1ClassFeats;
    if (pickedAltSub) {
      const subDescLower = String(pickedAltSub.description || "").toLowerCase();
      const filtered = lv1ClassFeats.filter((f) => {
        const pre = String(f.prerequisites || "").toLowerCase();
        const fNameLower = String(f.name || "").toLowerCase();
        return (
          (altSubNameLower && pre.includes(altSubNameLower)) ||
          (altSubCore && altSubCore.length >= 3 && pre.includes(altSubCore)) ||
          (fNameLower && subDescLower.includes(fNameLower))
        );
      });
      if (filtered.length > 0) {
        matchingAltFeats = filtered;
      }
    } else {
      // Before an alternate order/style is chosen, show all Lv 1 feats that belong to any alternate order
      const altNames = alternateSubclasses.map((s) =>
        String(s.name || "")
          .toLowerCase()
          .replace(/\s+(?:order|style|oath|path|field|instinct|muse|thesis|doctrine|school|tradition)$/i, "")
          .trim()
      );
      const filteredAnyAlt = lv1ClassFeats.filter((f) => {
        const pre = String(f.prerequisites || "").toLowerCase();
        return pre && altNames.some((nm) => nm && pre.includes(nm));
      });
      if (filteredAnyAlt.length > 0) {
        matchingAltFeats = filteredAnyAlt;
      }
    }

    dynamicChoices.push({
      key: "exploredSubclassFeat",
      label: pickedAltSub
        ? `Select 1st-Level ${pickedAltSub.name} Feat`
        : `Select 1st-Level ${subLabel} Feat`,
      pickerSubMode: "class-feat",
      options: matchingAltFeats
    });
  }

  // 6a3. Order Magic (Lv 4 Conjurer) -> Choose an Order unlocked via Order Explorer to gain its initial Focus Spell
  if (normalizedName === "order magic" || normalizedId === "order-magic") {
    const primarySubId = String(context.character?.subclassId || "").toLowerCase();
    const exploredList = [];
    const seenExplored = new Set();
    const alreadyPickedInOtherOrderMagic = new Set();

    for (const [otherSlotKey, subMap] of Object.entries(
      context.character?.featSubChoices || {}
    )) {
      if (!subMap || typeof subMap !== "object") continue;
      const ex = subMap.exploredSubclass;
      if (ex?.id) {
        const exId = String(ex.id).toLowerCase();
        if (exId !== primarySubId && !seenExplored.has(exId)) {
          seenExplored.add(exId);
          exploredList.push(ex);
        }
      }
      if (otherSlotKey !== context.slotKey && subMap.orderMagicOrder?.id) {
        alreadyPickedInOtherOrderMagic.add(String(subMap.orderMagicOrder.id).toLowerCase());
      }
    }

    const orderSpellMap = {
      "baronian-order": { focusSpellName: "Shooting Star - Conjurer", display: "Shooting Star" },
      "geomancer-order": { focusSpellName: "Elemental Wrath", display: "Elemental Wrath" },
      "white-mage-order": { focusSpellName: "Glare - Conjurer", display: "Glare" }
    };

    const availableOrders = exploredList
      .filter((ex) => !alreadyPickedInOtherOrderMagic.has(String(ex.id || "").toLowerCase()))
      .map((ex) => {
        const meta = orderSpellMap[String(ex.id || "").toLowerCase()];
        return {
          ...ex,
          level: featObj.level ?? 4,
          actionCost: "passive",
          focusSpellName: meta?.focusSpellName || null,
          traits: [context.activeClass?.name || "Conjurer", "Order Magic"],
          description:
            (meta
              ? `Gain the ${meta.display} initial focus spell from ${ex.name} (+1 Focus Point to your Focus Pool, max 3).\n\n`
              : "") + (ex.description || "")
        };
      });

    dynamicChoices.push({
      key: "orderMagicOrder",
      label:
        availableOrders.length > 0
          ? "Select Explored Order (Gain Focus Spell)"
          : "Select Order in Order Explorer first",
      pickerSubMode: "class-feat",
      options: availableOrders
    });
  }

  // 6b. Bonus 1st-level General Feat (e.g., Hume heritage, General Training)
  if (
    normalizedName === "general training" ||
    normalizedId === "general-training" ||
    normalizedName === "hume" ||
    /you gain (?:a |an )?(?:1st-level|level 1) general feat/i.test(desc)
  ) {
    const genLv1 = (generalFeatsData || []).filter(
      (f) => (Number(f.level) || 1) === 1
    );
    dynamicChoices.push({
      key: "bonusGeneralFeat",
      label: "Select 1st-Level General Feat",
      pickerSubMode: "general-feat",
      options: genLv1
    });
  } else if (
    normalizedName === "advanced general training" ||
    /you gain a general feat of 7th level or lower/i.test(desc)
  ) {
    const genLv7 = (generalFeatsData || []).filter(
      (f) => (Number(f.level) || 1) <= 7
    );
    dynamicChoices.push({
      key: "bonusGeneralFeat",
      label: "Select General Feat (Lv 1–7)",
      pickerSubMode: "general-feat",
      options: genLv7
    });
  }

  // 6c. Bonus Multiclass / Dedication Feat (e.g., Multitalented)
  if (
    normalizedName === "multitalented" ||
    normalizedId === "multitalented" ||
    /you gain a 2nd-level multiclass dedication feat/i.test(desc)
  ) {
    const dedications = (archetypesData || [])
      .map((a) => a.dedicationFeat)
      .filter((d) => d && (Number(d.level) || 2) <= 2);
    dynamicChoices.push({
      key: "bonusDedicationFeat",
      label: "Select 2nd-Level Dedication Feat",
      pickerSubMode: "feat",
      options: dedications
    });
  }

  // 6d. Bonus Skill Feats (e.g., Animated Tool Training / Toolkit For Buffoons -> two skill feats)
  if (/you gain two skill feats?/i.test(desc)) {
    const eligibleSkillFeats = (skillFeatsData || []).filter(
      (f) => (Number(f.level) || 1) <= charLevel
    );
    dynamicChoices.push(
      {
        key: "bonusSkillFeat1",
        label: `Select Bonus Skill Feat #1 (${featObj.name})`,
        pickerSubMode: "feat",
        options: eligibleSkillFeats
      },
      {
        key: "bonusSkillFeat2",
        label: `Select Bonus Skill Feat #2 (${featObj.name})`,
        pickerSubMode: "feat",
        options: eligibleSkillFeats
      }
    );
  } else if (/you gain (?:a |an |one )?(?:1st-level )?skill feat of your choice/i.test(desc)) {
    const maxLv = /1st-level/i.test(desc) ? 1 : charLevel;
    dynamicChoices.push({
      key: "bonusSkillFeat1",
      label: `Select Bonus Skill Feat (${featObj.name})`,
      pickerSubMode: "feat",
      options: (skillFeatsData || []).filter((f) => (Number(f.level) || 1) <= maxLv)
    });
  }

  // 6e. Restricted 2-skill choice (e.g., Hyur Cetra heritage: "two skills of your choice from Arcana, Nature, Religion, or Occult")
  const restrictedTwoMatch = desc.match(
    /(?:become trained in|gain the trained proficiency rank in)\s+two\s+skills\s+of\s+your\s+choice\s+from\s+([^.]+)/i
  );
  if (restrictedTwoMatch) {
    const rawList = restrictedTwoMatch[1];
    const allowedSkills = ALL_SKILLS.filter((sk) =>
      new RegExp(`\\b${sk.replace(/ism$/i, "")}`, "i").test(rawList)
    );
    const pool = allowedSkills.length >= 2 ? allowedSkills : ALL_SKILLS;
    const picked1 = savedForParent?.bonusSkill1?.name || "";
    const picked2 = savedForParent?.bonusSkill2?.name || "";
    dynamicChoices.push(
      {
        key: "bonusSkill1",
        label: `Select Trained Skill #1 (${featObj.name})`,
        options: buildSkillOptions(
          pool,
          (sk) => `Become Trained in ${sk} via ${featObj.name}.`,
          picked2
        )
      },
      {
        key: "bonusSkill2",
        label: `Select Trained Skill #2 (${featObj.name})`,
        options: buildSkillOptions(
          pool,
          (sk) => `Become Trained in ${sk} via ${featObj.name}.`,
          picked1
        )
      }
    );
  } else if (
    // 6f. Unrestricted 2 skills of your choice (e.g., Natural Skill, Name That Way, Cloudkin Lore, Lupin Lore)
    normalizedName === "natural skill" ||
    normalizedId === "natural-skill" ||
    /(?:become trained in|gain the trained proficiency rank in)\s+two\s+(?:additional\s+)?skills\s+of\s+your\s+choice/i.test(
      desc
    )
  ) {
    const picked1 = savedForParent?.bonusSkill1?.name || "";
    const picked2 = savedForParent?.bonusSkill2?.name || "";
    dynamicChoices.push(
      {
        key: "bonusSkill1",
        label: `Select Trained Skill #1 (${featObj.name})`,
        options: buildSkillOptions(
          ALL_SKILLS,
          (sk) => `Become Trained in ${sk} via ${featObj.name}.`,
          picked2
        )
      },
      {
        key: "bonusSkill2",
        label: `Select Trained Skill #2 (${featObj.name})`,
        options: buildSkillOptions(
          ALL_SKILLS,
          (sk) => `Become Trained in ${sk} via ${featObj.name}.`,
          picked1
        )
      }
    );
  } else if (
    // 6g. One Lore skill of your choice (e.g., Lalafell Eclectic Knowledge)
    /(?:become trained in|gain the trained proficiency rank in)\s+(?:a|an|one)\s+(?:additional\s+)?lore\s+skill/i.test(
      desc
    )
  ) {
    const lorePresets = [
      "Academia Lore",
      "Aetherology Lore",
      "Allagan Lore",
      "Architecture Lore",
      "Art Lore",
      "Astrology Lore",
      "Cooking Lore",
      "Eorzean Lore",
      "Garlean Lore",
      "Heraldry Lore",
      "Legal Lore",
      "Magitek Lore",
      "Mercantile Lore",
      "Primals Lore",
      "Sailing Lore",
      "Scouting Lore",
      "Theater Lore",
      "Underworld Lore",
      "Warfare Lore"
    ];
    dynamicChoices.push({
      key: "chosenLore",
      label: `Select Bonus Lore Skill (${featObj.name})`,
      options: lorePresets.map((l) => ({
        id: l.toLowerCase().replace(/\s+/g, "-"),
        name: l,
        level: featObj.level ?? 1,
        actionCost: "passive",
        traits: [featObj.name, "Lore"],
        description: `Become Trained in ${l} via ${featObj.name}.`
      }))
    });
  } else if (
    // 6h. One skill of your choice (e.g., Midlander heritage, Technological Object, Uruki, Monster Hunter, Plug-In Chips, Too Few Cooks)
    //     Exclude conditional fallback phrasing ("instead become trained in a skill of your choice")
    normalizedName === "midlander" ||
    /(?<!instead\s)(?:become trained in|gain the trained proficiency rank in)\s+(?:a|an|one)\s+(?:additional\s+)?skill(?:\s+of\s+your\s+choice)?(?!\s+determined)/i.test(
      desc
    ) &&
      !/instead\s+become\s+trained\s+in\s+(?:a|another|one)\s+skill/i.test(desc)
  ) {
    const isMidlander = normalizedName === "midlander";
    dynamicChoices.push({
      key: "bonusSkill1",
      label: isMidlander
        ? "Select Trained Skill (Expert at Lv 5)"
        : `Select Trained Skill (${featObj.name})`,
      options: buildSkillOptions(
        ALL_SKILLS,
        (sk) =>
          isMidlander
            ? `Become Trained in ${sk} via Midlander heritage (automatically upgrades to Expert at 5th level).`
            : `Become Trained in ${sk} via ${featObj.name}.`
      )
    });
  }

  // -------------------------------------------------------------------------
  // 6f. Bonus Feat Class Feats (3.2: Knightly Education, SeeD Skill Training,
  //     In Another Fate, Defender's Training, Ultimate Flexibility)
  // -------------------------------------------------------------------------
  if (normalizedName === "knightly education") {
    dynamicChoices.push({
      key: "bonusGeneralFeat",
      label: "Select General Feat (Knightly Education)",
      pickerSubMode: "general-feat",
      options: (generalFeatsData || []).filter((f) => (Number(f.level) || 1) <= charLevel)
    });
  } else if (normalizedName === "seed skill training") {
    dynamicChoices.push({
      key: "bonusSkillFeat1",
      label: "Select Skill Feat (SeeD Skill Training)",
      pickerSubMode: "feat",
      options: (skillFeatsData || []).filter((f) => (Number(f.level) || 1) <= charLevel)
    });
  } else if (normalizedName === "in another fate") {
    const primaryAnc = context.ancestry;
    const adoptedId = getAdoptedAncestryId(context.character);
    const adoptedAnc = adoptedId
      ? (context.allAncestries || []).find((a) => a.id === adoptedId) || null
      : null;
    const ancPool = [
      ...(primaryAnc?.feats || []).filter((f) => (Number(f.level) || 1) <= charLevel),
      ...(adoptedAnc?.feats || []).filter((f) => (Number(f.level) || 1) <= charLevel)
    ];
    dynamicChoices.push({
      key: "bonusAncestryFeat",
      label: "Select Ancestry Feat (In Another Fate)",
      pickerSubMode: "feat",
      options: ancPool
    });
  } else if (normalizedName === "defender's training" || normalizedName === "ultimate flexibility") {
    const maxBonusLvl = Math.min(14, charLevel);
    const clsPool = (context.activeClass?.feats || []).filter(
      (f) => (Number(f.level) || 1) <= maxBonusLvl && f.name !== featObj.name
    );
    dynamicChoices.push({
      key: "bonusClassFeat",
      label: `Select ${context.activeClass?.name || "Class"} Feat (${featObj.name})`,
      pickerSubMode: "class-feat",
      options: clsPool
    });
  }

  // -------------------------------------------------------------------------
  // 6g. Permanent Element / Damage Type / Option Sub-Choices on Class Feats (3.2 & 2.6)
  // -------------------------------------------------------------------------
  const FF2E_ELEMENTS = ["Fire", "Ice", "Lightning", "Earth", "Water", "Wind", "Holy", "Shadow"];
  const PF2E_ENERGY_5 = ["Acid", "Cold", "Electricity", "Fire", "Poison"];
  const ELEMENT_CHOICE_FEATS = new Set([
    "crossover blasts",
    "elemental fusion",
    "elemental seal",
    "high bar",
    "elemental star",
    "elemental incarnation",
    "elemental punishment",
    "second favored element"
  ]);
  const makeChoiceOptions = (list, labelPrefix) =>
    list.map((opt) => ({
      id: opt.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      name: opt,
      level: featObj.level ?? 1,
      actionCost: "passive",
      traits: [featObj.name],
      description: `${labelPrefix}: ${opt}.`
    }));

  if (ELEMENT_CHOICE_FEATS.has(normalizedName)) {
    dynamicChoices.push({
      key: "chosenElement",
      label: `Choose Element (${featObj.name})`,
      options: makeChoiceOptions(FF2E_ELEMENTS, `${featObj.name} element`)
    });
  } else if (normalizedName === "adaptable hunter") {
    dynamicChoices.push({
      key: "chosenTrait",
      label: "Choose Avatar Unarmed Trait (Adaptable Hunter)",
      options: makeChoiceOptions(
        [
          "Disarm",
          "Grapple",
          "Nonlethal",
          "Shove",
          "Trip",
          "Versatile B",
          "Versatile P",
          "Versatile S"
        ],
        "Grants this trait to your Avatar's chosen starting melee unarmed attack (and eligible ancestry/reaper unarmed attack)"
      )
    });
  } else if (normalizedName === "dual studies") {
    const pickedReaper = savedForParent?.reaperSkill?.name || "";
    const pickedAvatar = savedForParent?.avatarSkill?.name || "";
    dynamicChoices.push(
      {
        key: "reaperSkill",
        label: "Select Reaper Skill (Dual Studies — Expert at Lv 7)",
        options: buildSkillOptions(
          ALL_SKILLS,
          (sk) =>
            `Your Reaper becomes Trained in ${sk} (automatically upgrades to Expert at 7th level; not shared with Avatar).`,
          pickedAvatar
        )
      },
      {
        key: "avatarSkill",
        label: "Select Avatar Skill (Dual Studies — Expert at Lv 7)",
        options: buildSkillOptions(
          ALL_SKILLS,
          (sk) =>
            `Your Avatar becomes Trained in ${sk} (automatically upgrades to Expert at 7th level; shown on the Pets / Avatar tab).`,
          pickedReaper
        )
      }
    );
  } else if (normalizedName === "harpe") {
    dynamicChoices.push({
      key: "harpeMode",
      label: "Choose Harpe Mode (Standard STR or Mystic WIS)",
      options: [
        {
          id: "standard",
          name: "Standard (STR)",
          level: 1,
          actionCost: "passive",
          traits: ["Harpe"],
          description:
            "Use your Strength modifier for Harpe ranged attack rolls (20 ft, 1d4 base; +STR damage while in Hunter's Shroud; 1d8 + persistent shadow on crit while Enshrouded)."
        },
        {
          id: "mystic",
          name: "Mystic (WIS)",
          level: 1,
          actionCost: "passive",
          traits: ["Harpe", "Mystic"],
          description:
            "Grants Harpe the Mystic trait: use your Wisdom modifier instead of Strength for attack rolls, add half your Wisdom modifier to damage (full Wisdom while in Hunter's Shroud), and use Harpe as a ranged attack for melee-attack Avatar Spells."
        }
      ]
    });
  } else if (normalizedName === "dual heart") {
    dynamicChoices.push({
      key: "chosenElement",
      label: "Choose Secondary Element (Dual Heart)",
      options: makeChoiceOptions(
        ["Earth", "Fire", "Ice", "Lightning", "Water", "Wind"],
        "Dual Heart secondary element (grants Versatile damage trait & resistance = half level, or full level with Avatar's Blessing; Wyvern can alternate Breath & Smiting Breath element)"
      )
    });
  } else if (normalizedName === "smiting breath") {
    dynamicChoices.push({
      key: "breathArea",
      label: "Choose Smiting Breath Area",
      options: [
        {
          id: "30-foot-cone",
          name: "30-foot cone",
          level: 6,
          actionCost: "passive",
          traits: ["Smiting Breath"],
          description: "Your Smiting Breath Avatar spell affects a 30-foot cone."
        },
        {
          id: "60-foot-line",
          name: "60-foot line",
          level: 6,
          actionCost: "passive",
          traits: ["Smiting Breath"],
          description: "Your Smiting Breath Avatar spell affects a 60-foot line."
        },
        {
          id: "10-foot-burst-30",
          name: "10-foot radius burst within 30 feet",
          level: 6,
          actionCost: "passive",
          traits: ["Smiting Breath"],
          description:
            "Your Smiting Breath Avatar spell affects a 10-foot radius burst within 30 feet."
        }
      ]
    });
  } else if (normalizedName === "dragon shape") {
    dynamicChoices.push({
      key: "chosenElement",
      label: "Choose Dragon Energy Type",
      options: makeChoiceOptions(PF2E_ENERGY_5, "Dragon Shape resistance & breath energy")
    });
  } else if (normalizedName === "tempera coat") {
    dynamicChoices.push({
      key: "chosenElement",
      label: "Choose Tempera Coat Protection",
      options: makeChoiceOptions(["Fire", "Ice", "Lightning", "Earth", "Water", "Wind", "Physical", "Mental"], "Tempera Coat resistance 5")
    });
  } else if (normalizedName === "favored prey") {
    dynamicChoices.push({
      key: "chosenOption",
      label: "Choose Favored Prey Creature Type",
      options: makeChoiceOptions(
        ["Aberration", "Animal", "Beast", "Construct", "Dragon", "Elemental", "Fey", "Fiend", "Giant", "Humanoid", "Monitor", "Ooze", "Plant", "Undead", "Voidsent"],
        "Favored Prey target trait"
      )
    });
  } else if (normalizedName === "divine circle") {
    dynamicChoices.push({
      key: "chosenElement",
      label: "Choose Element (Holy or Shadow)",
      options: makeChoiceOptions(["Holy", "Shadow"], "Divine Circle element")
    });
  } else if (
    normalizedName === "ranged combatant" ||
    normalizedName === "built-in tools" ||
    normalizedName === "dual–form weapon" ||
    normalizedName === "dual-form weapon" ||
    normalizedName === "bifurcated weaponry" ||
    normalizedName === "full metal field" ||
    normalizedName === "convertible chassis" ||
    normalizedName === "phantasmal aurora" ||
    normalizedName === "heart of chaos"
  ) {
    // Parse bullet or inline options when available, otherwise offer clean preset choices
    const defaultByFeat = {
      "ranged combatant": ["Thrown (20 ft)", "Ranged Attack (30 ft)"],
      "built-in tools": ["Artisan's Tools", "Healer's Tools", "Repair Toolkit", "Thieves' Tools", "Alchemist's Tools", "Disguise Kit"],
      "dual–form weapon": ["Melee Form", "Ranged Form"],
      "dual-form weapon": ["Melee Form", "Ranged Form"],
      "bifurcated weaponry": ["Agile", "Backstabber", "Finesse", "Forceful", "Parry", "Reach", "Sweep", "Trip"],
      "full metal field": ["Fire", "Ice", "Lightning", "Earth", "Water", "Wind", "Physical"],
      "convertible chassis": ["Agile Frame", "Armored Frame", "Flight Frame", "Aquatic Frame"],
      "phantasmal aurora": ["Inspire Courage", "Protective Shimmer", "Dazzling Glare"],
      "heart of chaos": ["Fire", "Ice", "Lightning", "Earth", "Water", "Wind", "Holy", "Shadow"]
    };
    dynamicChoices.push({
      key: "chosenOption",
      label: `Select Option (${featObj.name})`,
      options: makeChoiceOptions(defaultByFeat[normalizedName] || ["Option A", "Option B"], featObj.name)
    });
  } else if (normalizedName === "fuse stance") {
    const ownedStances = Object.values(context.character?.selectedFeats || [])
      .filter((f) => f && (f.traits || []).some((t) => String(t).toLowerCase() === "stance") && f.name !== featObj.name)
      .map((f) => f.name);
    const stanceOpts = ownedStances.length > 0 ? Array.from(new Set(ownedStances)) : ["Select your two Monk Stances"];
    dynamicChoices.push(
      { key: "fusedStance1", label: "Fused Stance #1", options: makeChoiceOptions(stanceOpts, "Primary fused stance") },
      { key: "fusedStance2", label: "Fused Stance #2", options: makeChoiceOptions(stanceOpts, "Secondary fused stance") }
    );
  }

  return dynamicChoices;
}

function ClassCombatIcon({ className = "h-4 w-4" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 2L4 5.5v6.2c0 5.1 3.4 9.8 8 11.3 4.6-1.5 8-6.2 8-11.3V5.5L12 2zm0 2.3l6 2.6v4.8c0 4.1-2.6 7.9-6 9.3V4.3z" />
    </svg>
  );
}

function BackgroundBookIcon({ className = "h-4 w-4" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm1 2v12h10V5H7zm0 14h10v-1H7v1z" />
    </svg>
  );
}

function LimitCrystalIcon({ className = "h-4 w-4" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 1.8L5.5 8.5 8.2 21.8h7.6l2.7-13.3L12 1.8zm0 3.3l4.3 4.4-1.9 9.8H9.6L7.7 9.5 12 5.1z" />
    </svg>
  );
}

function SkillHammerIcon({ className = "h-4 w-4" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M14.5 3l6.5 6.5-2.1 2.1-1.4-1.4-5.4 5.4-2.1-2.1 5.4-5.4-1.4-1.4L14.5 3zM9.7 13.8l2.1 2.1-6.2 6.2c-.6.6-1.5.6-2.1 0-.6-.6-.6-1.5 0-2.1l6.2-6.2z" />
    </svg>
  );
}

function GeneralPlusIcon({ className = "h-4 w-4" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function AttributeBoostIcon({ className = "h-4 w-4" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 19V5" />
      <path d="M6 11l6-6 6 6" />
      <path d="M5 19h14" />
    </svg>
  );
}

/**
 * Builds the list of progression slots for a given character level (1–20).
 * Archetype Feat slots are intentionally omitted; applicable archetype & dedication
 * feats live under Class Feat.
 */
export function getSlotsForLevel(level, character = null) {
  const slots = [];

  if (level > 1 && ABILITY_BOOST_LEVELS.has(level)) {
    slots.push({
      key: `boosts-lvl-${level}`,
      label: `Attribute Boosts (4)`,
      pickerMode: "ability-boosts",
      level
    });
  }

  if (ANCESTRY_FEAT_LEVELS.has(level)) {
    slots.push({
      key: `ancestry-feat-${level}`,
      label: "Ancestry Feat",
      pickerMode: "ancestry-feat",
      level
    });
  }

  if (level > 1 && CLASS_FEAT_LEVELS.has(level)) {
    slots.push({
      key: `class-feat-${level}`,
      label: "Class Feat",
      pickerMode: "class-feat",
      level
    });
  }

  if (SKILL_INCREASE_LEVELS.has(level)) {
    slots.push({
      key: `skill-increase-${level}`,
      label: "Skill Increase",
      pickerMode: "skill-increase",
      level
    });
  }

  if (SKILL_FEAT_LEVELS.has(level)) {
    slots.push({
      key: `skill-feat-${level}`,
      label: "Skill Feat",
      pickerMode: "skill-feat",
      level
    });
  }

  if (GENERAL_FEAT_LEVELS.has(level)) {
    slots.push({
      key: `general-feat-${level}`,
      label: "General Feat",
      pickerMode: "general-feat",
      level
    });
  }

  if (
    LIMIT_BREAK_FEAT_LEVELS.has(level) &&
    Boolean(character?.enableLimitBreaks) &&
    Boolean(character?.limitStyle)
  ) {
    slots.push({
      key: `limit-feat-${level}`,
      label: "Limit Break Feat",
      pickerMode: "limit-feat",
      level
    });
  }

  return slots;
}

export function computeRemainingLevel1AbilityChoices(
  character,
  ancestry,
  heritage,
  background
) {
  const useHeritageStats =
    Boolean(ancestry?.boostsFromHeritage) ||
    (Array.isArray(heritage?.boosts) && heritage.boosts.length > 0);
  const rawBoosts = useHeritageStats
    ? heritage?.boosts || []
    : ancestry?.boosts || [];

  const ancFreeNeeded = rawBoosts.filter(
    (b) => String(b || "").trim().toUpperCase() === "FREE"
  ).length;
  const ancFreePicked = Array.isArray(character?.ancestryFreeBoosts)
    ? character.ancestryFreeBoosts.filter(Boolean).length
    : 0;
  const ancFreeRemaining = Math.max(0, ancFreeNeeded - ancFreePicked);

  const bgPredeterminedRemaining =
    Array.isArray(character?.backgroundBoosts) &&
    character.backgroundBoosts.filter(Boolean).length >= 1
      ? 0
      : 1;

  const bgHasFree =
    background?.hasFreeBoost !== false && (background?.freeBoosts ?? 1) > 0;
  const bgFreeRemaining = bgHasFree
    ? Array.isArray(character?.backgroundFreeBoosts) &&
      character.backgroundFreeBoosts.filter(Boolean).length >= 1
      ? 0
      : 1
    : 0;

  const classRemaining =
    Array.isArray(character?.classBoosts) &&
    character.classBoosts.filter(Boolean).length >= 1
      ? 0
      : 1;

  const generalFreeNeeded = 4;
  const generalFreePicked = Array.isArray(character?.freeBoosts)
    ? character.freeBoosts.filter(Boolean).length
    : 0;
  const generalFreeRemaining = Math.max(0, generalFreeNeeded - generalFreePicked);

  return (
    ancFreeRemaining +
    bgPredeterminedRemaining +
    bgFreeRemaining +
    classRemaining +
    generalFreeRemaining
  );
}

export function computeRemainingSkillSelections(character, activeClass, mods) {
  if (!activeClass) return 0;
  const intMod = mods?.INT ?? 0;
  const baseCount = getClassBonusTrainedSkillsBase(activeClass);

  const hasPrimalFist =
    String(activeClass?.id || character?.classId || "").toLowerCase() === "monk" &&
    Object.values(character?.selectedFeats || {}).some(
      (f) =>
        f &&
        typeof f === "object" &&
        (String(f.id || "").toLowerCase() === "primal-fist-dedication" ||
          String(f.name || "").trim().toLowerCase() === "primal fist dedication")
    );
  const totalSelectable = Math.max(0, baseCount + intMod - (hasPrimalFist ? 2 : 0));
  const picked = Array.isArray(character?.classTrainedSkills)
    ? character.classTrainedSkills.filter(Boolean).length
    : 0;

  return Math.max(0, totalSelectable - picked);
}

const SKILL_ATTR_MAP = {
  Acrobatics: "DEX",
  Arcana: "INT",
  Athletics: "STR",
  Computers: "INT",
  Crafting: "INT",
  Deception: "CHA",
  Diplomacy: "CHA",
  Intimidation: "CHA",
  Medicine: "WIS",
  Nature: "WIS",
  Occultism: "INT",
  Performance: "CHA",
  Religion: "WIS",
  Society: "INT",
  Stealth: "DEX",
  Survival: "WIS",
  Thievery: "DEX",
  Vehicles: "DEX"
};

const SKILL_ATTR_SHORT = {
  STR: "Str",
  DEX: "Dex",
  CON: "Con",
  INT: "Int",
  WIS: "Wis",
  CHA: "Cha"
};

function isSkillTrainingSubChoice(sub) {
  return (
    sub?.key === "bonusSkill1" ||
    sub?.key === "bonusSkill2" ||
    sub?.key === "chosenSkill"
  );
}

function getSubChoiceCardTheme(sub) {
  const key = sub?.key || "";
  const mode = sub?.pickerSubMode || "";

  // Extra General Feat (Hume, General Training, Advanced General Training) -> White General Feat card!
  if (key === "bonusGeneralFeat" || mode === "general-feat") {
    return {
      railClass: "border-white/30",
      hoverBorder: "hover:border-white/70",
      iconWrap: "border-white/50 bg-white/15 text-white",
      icon: <GeneralPlusIcon className="h-4 w-4" />
    };
  }

  // Extra Class / Dedication Feat (Natural Ambition, Multitalented) -> Red Class Feat card!
  if (
    key === "bonusClassFeat" ||
    key === "bonusDedicationFeat" ||
    mode === "class-feat"
  ) {
    return {
      railClass: "border-rose-500/35",
      hoverBorder: "hover:border-rose-400/70",
      iconWrap: "border-rose-500/40 bg-rose-500/15 text-rose-300",
      icon: <ClassCombatIcon className="h-4 w-4" />
    };
  }

  // Extra Ancestry Feat / Adopted Ancestry (Ancestral Paragon, Adopted Ancestry) -> Emerald Ancestry card!
  if (key === "paragonFeat" || key === "adoptedAncestry" || mode === "ancestry") {
    return {
      railClass: "border-emerald-500/35",
      hoverBorder: "hover:border-emerald-400/70",
      iconWrap: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300 text-sm font-bold",
      icon: "❦"
    };
  }

  // Extra Trained Skills / Skill Feats / Lore / Terrain / Crafting Specialty -> Blue Skill card!
  if (
    isSkillTrainingSubChoice(sub) ||
    key === "chosenLore" ||
    key === "bonusSkillFeat1" ||
    key === "bonusSkillFeat2" ||
    key === "craftSpecialty" ||
    key === "chosenTerrain"
  ) {
    return {
      railClass: "border-sky-500/35",
      hoverBorder: "hover:border-sky-400/70",
      iconWrap: "border-sky-500/40 bg-sky-500/15 text-sky-300",
      icon: <SkillHammerIcon className="h-4 w-4" />
    };
  }

  // Fallback (e.g. Canny Acumen, Advanced Weapon) -> Amber accent card
  return {
    railClass: "border-amber-500/35",
    hoverBorder: "hover:border-amber-400/70",
    iconWrap: "border-amber-500/40 bg-amber-500/15 text-amber-300 text-xs font-extrabold",
    icon: "✦"
  };
}

function renderFeatSubChoices(
  slot,
  featObj,
  character,
  onOpenPicker,
  subChoiceContext = {}
) {
  const subChoices = getSubChoicesForFeat(featObj, {
    ...subChoiceContext,
    character,
    slotKey: slot.key
  });
  if (!subChoices.length) return null;

  const firstTheme = getSubChoiceCardTheme(subChoices[0]);

  return (
    <div className={`ml-4 space-y-1.5 border-l-2 pl-2.5 ${firstTheme.railClass}`}>
      {subChoices.map((sub) => {
        const theme = getSubChoiceCardTheme(sub);
        const savedSub = character?.featSubChoices?.[slot.key]?.[sub.key];
        const subDisplayName =
          (typeof savedSub === "object" && savedSub?.name) ||
          savedSub ||
          "Not Selected";
        const isSubIncomplete = !savedSub;

        const handleClick = () => {
          if (
            isSkillTrainingSubChoice(sub) &&
            typeof subChoiceContext.onOpenBonusSkillModal === "function"
          ) {
            subChoiceContext.onOpenBonusSkillModal({
              parentSlotKey: slot.key,
              subChoiceKey: sub.key,
              label: sub.label,
              options: sub.options || [],
              currentChoice: savedSub || null,
              requiresTrained: Boolean(sub.requiresTrained),
              minRank: Number(sub.minRank) || 1
            });
            return;
          }
          onOpenPicker?.({
            key: `${slot.key}__sub__${sub.key}`,
            parentSlotKey: slot.key,
            subChoiceKey: sub.key,
            label: sub.label,
            level: slot.level,
            pickerMode: "feat-subchoice",
            subChoicePickerMode: sub.pickerSubMode || "feat",
            subChoiceOptions: sub.options || []
          });
        };

        return (
          <button
            key={`${slot.key}-${sub.key}`}
            type="button"
            onClick={handleClick}
            className={`relative flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/85 px-3 py-2 text-left transition ${theme.hoverBorder}`}
          >
            {isSubIncomplete && <IncompleteDot title={`${sub.label} needed`} />}
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${theme.iconWrap}`}
            >
              {theme.icon}
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-200">
                {sub.label}
              </div>
              <div className="truncate text-xs text-slate-400">
                {subDisplayName}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}

function renderLimitBreakFeatButton(slot, character, resolvedNames, onOpenPicker) {
  const currentValueId = character?.selectedFeats?.[slot.key];
  const displayName =
    resolvedNames[slot.key] || currentValueId?.name || currentValueId || "Not Selected";
  const isIncomplete = !currentValueId;

  return (
    <div key={slot.key} className="ml-4 border-l-2 border-cyan-500/30 pl-2.5">
      <button
        type="button"
        onClick={() => onOpenPicker?.(slot)}
        className="relative flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-left transition hover:border-cyan-400/70"
      >
        {isIncomplete && <IncompleteDot title={`${slot.label} needed`} />}
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-cyan-500/40 bg-cyan-500/15 text-cyan-300">
          <LimitCrystalIcon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-200">{slot.label}</div>
          <div className="truncate text-xs text-slate-400">{displayName}</div>
        </div>
      </button>
    </div>
  );
}

export default function BuildSidebar({
  character,
  selectedLevel = 1,
  onSelectLevel,
  onOpenPicker,
  onOpenSetAbilities,
  onOpenLevelBoosts,
  onOpenSkillTraining,
  onSelectSubChoice,
  ancestry,
  heritage,
  background,
  activeClass,
  subclass,
  mods,
  resolvedNames = {},
  allAncestries = [],
  catalogWeapons = [],
  grantedAbilities = [],
  incompleteByLevel = {},
  onUpdateCharacter = null
}) {
  const [inspectingGranted, setInspectingGranted] = useState(null);
  const [bonusSkillModal, setBonusSkillModal] = useState(null);
  const [bgLoreModalOpen, setBgLoreModalOpen] = useState(false);
  const [bgLoreDraft, setBgLoreDraft] = useState("");
  const [bgSkillModalOpen, setBgSkillModalOpen] = useState(false);

  const bgCustomChoices = useMemo(
    () => getBackgroundCustomChoices(background),
    [background]
  );

  const subChoiceContext = useMemo(
    () => ({
      activeClass,
      ancestry,
      allAncestries,
      catalogWeapons,
      onOpenBonusSkillModal: onSelectSubChoice
        ? (payload) => setBonusSkillModal(payload)
        : null
    }),
    [activeClass, ancestry, allAncestries, catalogWeapons, onSelectSubChoice]
  );

  const currentSkillRankMap = useMemo(
    () =>
      computeSkillRankMap(
        character,
        activeClass,
        ancestry,
        heritage,
        background
      ),
    [character, activeClass, ancestry, heritage, background]
  );

  const currentSkillSourceMap = useMemo(
    () =>
      getSkillTrainingSourceMap(
        character,
        activeClass,
        ancestry,
        heritage,
        background
      ),
    [character, activeClass, ancestry, heritage, background]
  );

  const levelGrantedAbilities = useMemo(
    () => getGrantedAbilitiesAtLevel(grantedAbilities, selectedLevel),
    [grantedAbilities, selectedLevel]
  );

  const classChoiceSlots = useMemo(
    () => getClassChoiceSlotsForLevel(activeClass, selectedLevel, character),
    [activeClass, selectedLevel, character]
  );

  const levels = useMemo(() => Array.from({ length: 20 }, (_, i) => i + 1), []);
  const activeSlots = useMemo(
    () =>
      getSlotsForLevel(selectedLevel, character).filter(
        (s) => s.pickerMode !== "archetype-feat"
      ),
    [selectedLevel, character]
  );

  const remainingAbilityChoices = useMemo(
    () =>
      computeRemainingLevel1AbilityChoices(
        character,
        ancestry,
        heritage,
        background
      ),
    [character, ancestry, heritage, background]
  );

  const remainingSkillChoices = useMemo(
    () => computeRemainingSkillSelections(character, activeClass, mods),
    [character, activeClass, mods]
  );

  const selectedAncestryFeatObj =
    character?.selectedFeats?.["ancestry-feat-1"] ||
    character?.selectedFeats?.["ancestry-feat-lvl-1"] ||
    null;
  const selectedAncestryFeatName =
    selectedAncestryFeatObj?.name || "Not Selected";

  const selectedLevel1ClassFeatObj =
    character?.selectedFeats?.["class-feat-1"] ||
    character?.selectedFeats?.["class-feat-lvl-1"] ||
    null;
  const selectedLevel1ClassFeatName =
    selectedLevel1ClassFeatObj?.name || "Not Selected";

  const subclassLabel = activeClass?.subclassLabel || "Subclass";
  const subclassValue = subclass?.name || "Not Selected";
  const limitStyleLabel = character?.limitStyle || "Not Selected";

  const level1LimitFeatSlot = useMemo(
    () =>
      selectedLevel === 1 && Boolean(character?.limitStyle)
        ? activeSlots.find((s) => s.pickerMode === "limit-feat") || null
        : null,
    [selectedLevel, character?.limitStyle, activeSlots]
  );

  const remainingSlots = useMemo(
    () =>
      selectedLevel === 1
        ? activeSlots.filter((s) => s.pickerMode !== "limit-feat")
        : activeSlots,
    [selectedLevel, activeSlots]
  );

  const totalSlotCount =
    (selectedLevel === 1 ? activeSlots.length + 8 : activeSlots.length) +
    classChoiceSlots.length;

  const renderClassChoiceButton = (cSlot) => {
    const chosenObj = character?.selectedFeats?.[cSlot.key];
    const chosenName =
      (typeof chosenObj === "object" && chosenObj?.name) ||
      (cSlot.saveCharacterField && character?.[cSlot.saveCharacterField]) ||
      "Not Selected";
    const isIncomplete = chosenName === "Not Selected";
    return (
      <button
        key={cSlot.key}
        type="button"
        onClick={() => onOpenPicker?.(cSlot)}
        className="relative flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-left transition hover:border-rose-400/70"
      >
        {isIncomplete && <IncompleteDot title={`${cSlot.label} needed`} />}
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-rose-500/40 bg-rose-500/15 text-rose-300">
          <ClassCombatIcon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-200">{cSlot.label}</div>
          <div className="truncate text-xs text-slate-400">{chosenName}</div>
        </div>
      </button>
    );
  };

  return (
    <aside className="flex flex-col gap-4 rounded-xl border border-slate-800 bg-slate-900/90 p-4 text-slate-100">
      {/* Level 1–20 Selector Strip */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider text-amber-300">
            Level 1–20 Progression
          </h2>
          <span className="text-xs text-slate-400">
            Active Lv {character?.level ?? 1}
          </span>
        </div>

        <div className="grid grid-cols-5 gap-1.5">
          {levels.map((lvl) => {
            const isViewing = lvl === selectedLevel;
            const isWithinCharLevel = lvl <= (character?.level ?? 1);
            const missingAtLevel = incompleteByLevel?.[lvl] || [];
            const showDot = isWithinCharLevel && missingAtLevel.length > 0;
            return (
              <button
                key={lvl}
                type="button"
                onClick={() => onSelectLevel?.(lvl)}
                title={
                  showDot
                    ? `Level ${lvl}: ${missingAtLevel.length} selection(s) remaining (${missingAtLevel.join(", ")})`
                    : `View Level ${lvl}`
                }
                className={`relative rounded-md border px-2 py-1.5 font-mono text-xs font-semibold transition ${
                  isViewing
                    ? "border-amber-400 bg-amber-500 text-slate-950"
                    : isWithinCharLevel
                    ? "border-slate-700 bg-slate-800 text-slate-100 hover:border-slate-500"
                    : "border-slate-800 bg-slate-950/60 text-slate-500 hover:text-slate-300"
                }`}
              >
                {lvl}
                {showDot && (
                  <span className="pointer-events-none absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-400 ring-2 ring-slate-900" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Slots for the Currently Selected Level */}
      <div className="border-t border-slate-800 pt-3">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">
            Level {selectedLevel} Choices
          </h3>
          <span className="text-xs text-slate-400">{totalSlotCount} slots</span>
        </div>

        {/* Level 1 Only: Set Abilities + Skill Training + Themed Icon Rows */}
        {selectedLevel === 1 && (
          <div className="mb-3 space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/90 p-3">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onOpenSetAbilities?.()}
                className="relative flex flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 p-3 text-center transition hover:border-amber-400"
              >
                {remainingAbilityChoices > 0 && (
                  <IncompleteDot
                    title={`${remainingAbilityChoices} ability boost(s) left`}
                  />
                )}
                <span className="flex h-11 w-11 items-center justify-center rounded-full border border-amber-500/50 bg-amber-500/15 font-mono text-base font-extrabold text-amber-300">
                  ⚙ {remainingAbilityChoices}
                </span>
                <span className="text-xs font-bold text-slate-100">
                  Set Abilities
                </span>
              </button>

              <button
                type="button"
                onClick={() => onOpenSkillTraining?.("initial")}
                className="relative flex flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 p-3 text-center transition hover:border-sky-400"
              >
                {remainingSkillChoices > 0 && (
                  <IncompleteDot
                    title={`${remainingSkillChoices} skill training(s) left`}
                  />
                )}
                <span className="flex h-11 w-11 items-center justify-center rounded-full border border-sky-500/50 bg-sky-500/15 font-mono text-base font-extrabold text-sky-300">
                  ❖ {remainingSkillChoices}
                </span>
                <span className="text-xs font-bold text-slate-100">
                  Skill Training
                </span>
              </button>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() =>
                  onOpenPicker?.({
                    key: "ancestry",
                    label: "Ancestry",
                    level: 1,
                    pickerMode: "ancestry"
                  })
                }
                className="relative flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-left transition hover:border-emerald-400/70"
              >
                {!ancestry && <IncompleteDot title="Select Ancestry" />}
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-emerald-500/40 bg-emerald-500/15 text-sm font-bold text-emerald-300">
                  ❦
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-200">
                    Ancestry
                  </div>
                  <div className="truncate text-xs text-slate-400">
                    {ancestry?.name || "Not Selected"}
                  </div>
                </div>
              </button>

              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onOpenPicker?.({
                      key: "heritage",
                      label: "Heritage",
                      level: 1,
                      pickerMode: "heritage"
                    })
                  }
                  className="relative flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-left transition hover:border-emerald-400/70"
                >
                  {!heritage && <IncompleteDot title="Select Heritage" />}
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-emerald-500/40 bg-emerald-500/15 text-sm font-bold text-emerald-300">
                    ❦
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-200">
                      Heritage
                    </div>
                    <div className="truncate text-xs text-slate-400">
                      {heritage?.name || "Not Selected"}
                    </div>
                  </div>
                </button>
                {renderFeatSubChoices(
                  { key: "heritage", level: 1 },
                  heritage,
                  character,
                  onOpenPicker,
                  subChoiceContext
                )}
              </div>

              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onOpenPicker?.({
                      key: "ancestry-feat-1",
                      label: "Ancestry Feat",
                      level: 1,
                      pickerMode: "ancestry-feat"
                    })
                  }
                  className="relative flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-left transition hover:border-emerald-400/70"
                >
                  {!selectedAncestryFeatObj && (
                    <IncompleteDot title="Select 1st-level Ancestry Feat" />
                  )}
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-emerald-500/40 bg-emerald-500/15 text-sm font-bold text-emerald-300">
                    ❦
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-200">
                      Ancestry Feat
                    </div>
                    <div className="truncate text-xs text-slate-400">
                      {selectedAncestryFeatName}
                    </div>
                  </div>
                </button>
                {renderFeatSubChoices(
                  { key: "ancestry-feat-1", level: 1 },
                  selectedAncestryFeatObj,
                  character,
                  onOpenPicker,
                  subChoiceContext
                )}
              </div>

              {/* Background + Indented Custom Lore / Ambiguous Skill Sub-Choices (e.g., Bandit terrain Lore, Martial Disciple skill choice) */}
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onOpenPicker?.({
                      key: "background",
                      label: "Background",
                      level: 1,
                      pickerMode: "background"
                    })
                  }
                  className="relative flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-left transition hover:border-amber-400/70"
                >
                  {!background && <IncompleteDot title="Select Background" />}
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-amber-500/40 bg-amber-500/15 text-amber-300">
                    <BackgroundBookIcon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-200">
                      Background
                    </div>
                    <div className="truncate text-xs text-slate-400">
                      {background?.name || "Not Selected"}
                    </div>
                  </div>
                </button>

                {background &&
                  (bgCustomChoices.needsCustomLore ||
                    bgCustomChoices.needsSkillChoice) && (
                    <div className="ml-4 space-y-1.5 border-l-2 border-amber-500/35 pl-2.5">
                      {bgCustomChoices.needsSkillChoice && (
                        <button
                          type="button"
                          onClick={() => setBgSkillModalOpen(true)}
                          className="relative flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-left transition hover:border-sky-400/70"
                        >
                          {!character?.backgroundChosenSkill && (
                            <IncompleteDot
                              title={`Choose ${background.name} Background Skill`}
                            />
                          )}
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-sky-500/40 bg-sky-500/15 text-sky-300">
                            <SkillHammerIcon className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-200">
                              Background Skill
                            </div>
                            <div className="truncate text-xs text-slate-400">
                              {character?.backgroundChosenSkill ||
                                `Choose (${bgCustomChoices.skillOptions.slice(0, 3).join(" / ")}${bgCustomChoices.skillOptions.length > 3 ? "..." : ""})`}
                            </div>
                          </div>
                        </button>
                      )}

                      {bgCustomChoices.needsCustomLore && (
                        <button
                          type="button"
                          onClick={() => {
                            setBgLoreDraft(character?.backgroundCustomLore || "");
                            setBgLoreModalOpen(true);
                          }}
                          className="relative flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-left transition hover:border-amber-400/70"
                        >
                          {!String(character?.backgroundCustomLore || "").trim() && (
                            <IncompleteDot
                              title={`Enter ${background.name} Custom Lore`}
                            />
                          )}
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-sky-500/40 bg-sky-500/15 text-sky-300">
                            <SkillHammerIcon className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-200">
                              Background Lore
                            </div>
                            <div className="truncate text-xs text-slate-400">
                              {String(character?.backgroundCustomLore || "").trim() ||
                                "Click to enter custom Lore..."}
                            </div>
                          </div>
                        </button>
                      )}
                    </div>
                  )}
              </div>

              {/* Class + Indented Subclass + Indented Level-1 Class Sub-Choices (Arcanima Breakthrough, Bushido Code, etc.) */}
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onOpenPicker?.({
                      key: "class",
                      label: "Class",
                      level: 1,
                      pickerMode: "class"
                    })
                  }
                  className="relative flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-left transition hover:border-rose-400/70"
                >
                  {!activeClass && <IncompleteDot title="Select Class" />}
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-rose-500/40 bg-rose-500/15 text-rose-300">
                    <ClassCombatIcon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-200">
                      Class
                    </div>
                    <div className="truncate text-xs text-slate-400">
                      {activeClass?.name || "Not Selected"}
                    </div>
                  </div>
                </button>

                {(!activeClass ||
                  (Array.isArray(activeClass.subclasses) &&
                    activeClass.subclasses.length > 0) ||
                  classChoiceSlots.length > 0) && (
                  <div className="ml-4 space-y-1.5 border-l-2 border-rose-500/30 pl-2.5">
                    {(!activeClass ||
                      (Array.isArray(activeClass.subclasses) &&
                        activeClass.subclasses.length > 0)) && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenPicker?.({
                            key: "subclass",
                            label: subclassLabel,
                            level: 1,
                            pickerMode: "subclass"
                          })
                        }
                        className="relative flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-left transition hover:border-rose-400/70"
                      >
                        {activeClass &&
                          Array.isArray(activeClass.subclasses) &&
                          activeClass.subclasses.length > 0 &&
                          !subclass && (
                            <IncompleteDot title={`Select ${subclassLabel}`} />
                          )}
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-rose-500/40 bg-rose-500/15 text-rose-300">
                          <ClassCombatIcon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-200">
                            {subclassLabel}
                          </div>
                          <div className="truncate text-xs text-slate-400">
                            {subclassValue}
                          </div>
                        </div>
                      </button>
                    )}

                    {/* Indented Level 1 Class Feature Choices (e.g. Arcanima Breakthrough, Bushido Code) */}
                    {classChoiceSlots.map((cSlot) => renderClassChoiceButton(cSlot))}
                  </div>
                )}
              </div>

              {(() => {
                const hasPrimalFist = Object.values(character?.selectedFeats || {}).some(
                  (f) =>
                    f &&
                    (String(f.id || "").toLowerCase() === "primal-fist-dedication" ||
                      String(f.name || "").trim().toLowerCase() === "primal fist dedication")
                );
                if (hasPrimalFist && activeClass?.id === "monk") {
                  return (
                    <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 px-3 py-2 text-[11px] text-amber-200">
                      <span className="font-extrabold">Primal Fist Adjustment:</span> No 1st-level Class Feat (replaced by Elemental Benefits).
                    </div>
                  );
                }
                return (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onOpenPicker?.({
                      key: "class-feat-1",
                      label: "Class Feat",
                      level: 1,
                      pickerMode: "class-feat"
                    })
                  }
                  className="relative flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-left transition hover:border-rose-400/70"
                >
                  {!selectedLevel1ClassFeatObj && (
                    <IncompleteDot title="Select 1st-level Class Feat" />
                  )}
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-rose-500/40 bg-rose-500/15 text-rose-300">
                    <ClassCombatIcon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-200">
                      Class Feat
                    </div>
                    <div className="truncate text-xs text-slate-400">
                      {selectedLevel1ClassFeatName}
                    </div>
                  </div>
                </button>
                {renderFeatSubChoices(
                  { key: "class-feat-1", level: 1 },
                  selectedLevel1ClassFeatObj,
                  character,
                  onOpenPicker,
                  subChoiceContext
                )}
              </div>
                );
              })()}

              {/* Limit Break Style + Indented Child Limit Break Feat (only when enabled in Settings) */}
              {Boolean(character?.enableLimitBreaks) && (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenPicker?.({
                        key: "limit-style",
                        label: "Limit Break Style",
                        level: 1,
                        pickerMode: "limit-style"
                      })
                    }
                    className="relative flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-left transition hover:border-cyan-400/70"
                  >
                    {!character?.limitStyle && (
                      <IncompleteDot title="Select Limit Break Style" />
                    )}
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-cyan-500/40 bg-cyan-500/15 text-cyan-300">
                      <LimitCrystalIcon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-200">
                        Limit Break Style
                      </div>
                      <div className="truncate text-xs text-slate-400">
                        {limitStyleLabel}
                      </div>
                    </div>
                  </button>

                  {level1LimitFeatSlot &&
                    renderLimitBreakFeatButton(
                      level1LimitFeatSlot,
                      character,
                      resolvedNames,
                      onOpenPicker
                    )}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2">
          {remainingSlots.map((slot) => {
            const currentValue = character?.selectedFeats?.[slot.key];
            const currentFeatObj =
              typeof currentValue === "object" ? currentValue : null;
            const currentValueId = currentFeatObj ? currentFeatObj.id : currentValue;
            const emptyLabel =
              slot.pickerMode === "limit-feat"
                ? "Choose Limit Break Feat"
                : slot.pickerMode === "ancestry-feat"
                ? "Not Selected"
                : `Choose ${slot.label}`;
            const displayName =
              currentFeatObj?.name ||
              resolvedNames[slot.key] ||
              currentValueId ||
              emptyLabel;
            const isSlotIncomplete = !currentValue;

            if (slot.pickerMode === "ancestry-feat") {
              return (
                <div key={slot.key} className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenPicker?.(slot)}
                    className="relative flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-left transition hover:border-emerald-400/70"
                  >
                    {isSlotIncomplete && <IncompleteDot title={`${slot.label} needed`} />}
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-emerald-500/40 bg-emerald-500/15 text-sm font-bold text-emerald-300">
                      ❦
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-200">
                        {slot.label}
                      </div>
                      <div className="truncate text-xs text-slate-400">
                        {displayName}
                      </div>
                    </div>
                  </button>
                  {renderFeatSubChoices(
                    slot,
                    currentFeatObj,
                    character,
                    onOpenPicker,
                    subChoiceContext
                  )}
                </div>
              );
            }

            if (slot.pickerMode === "class-feat") {
              return (
                <div key={slot.key} className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenPicker?.(slot)}
                    className="relative flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-left transition hover:border-rose-400/70"
                  >
                    {isSlotIncomplete && <IncompleteDot title={`${slot.label} needed`} />}
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-rose-500/40 bg-rose-500/15 text-rose-300">
                      <ClassCombatIcon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-200">
                        {slot.label}
                      </div>
                      <div className="truncate text-xs text-slate-400">
                        {displayName}
                      </div>
                    </div>
                  </button>
                  {renderFeatSubChoices(
                    slot,
                    currentFeatObj,
                    character,
                    onOpenPicker,
                    subChoiceContext
                  )}
                </div>
              );
            }

            if (slot.pickerMode === "skill-feat") {
              return (
                <div key={slot.key} className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenPicker?.(slot)}
                    className="relative flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-left transition hover:border-sky-400/70"
                  >
                    {isSlotIncomplete && <IncompleteDot title={`${slot.label} needed`} />}
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/40 bg-sky-500/15 text-sky-300">
                      <SkillHammerIcon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-200">
                        {slot.label}
                      </div>
                      <div className="truncate text-xs text-slate-400">
                        {displayName}
                      </div>
                    </div>
                  </button>
                  {renderFeatSubChoices(
                    slot,
                    currentFeatObj,
                    character,
                    onOpenPicker,
                    subChoiceContext
                  )}
                </div>
              );
            }

            if (slot.pickerMode === "general-feat") {
              return (
                <div key={slot.key} className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenPicker?.(slot)}
                    className="relative flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-left transition hover:border-white/70"
                  >
                    {isSlotIncomplete && <IncompleteDot title={`${slot.label} needed`} />}
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/50 bg-white/15 text-white">
                      <GeneralPlusIcon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-200">
                        {slot.label}
                      </div>
                      <div className="truncate text-xs text-slate-400">
                        {displayName}
                      </div>
                    </div>
                  </button>
                  {renderFeatSubChoices(
                    slot,
                    currentFeatObj,
                    character,
                    onOpenPicker,
                    subChoiceContext
                  )}
                </div>
              );
            }

            if (slot.pickerMode === "skill-increase") {
              const incEntries = Object.entries(
                character?.skillIncreasesBySkill || {}
              ).filter(([, v]) => Number(v) > 0);
              const totalIncreasesUsed = incEntries.reduce(
                (acc, [, v]) => acc + Number(v || 0),
                0
              );
              const expectedIncreasesByThisLvl = [3, 5, 7, 9, 11, 13, 15, 17, 19].filter(
                (l) => l <= slot.level
              ).length;
              const isSkillIncIncomplete =
                totalIncreasesUsed < expectedIncreasesByThisLvl;
              const incLabel =
                incEntries.length > 0
                  ? incEntries.map(([k]) => k).join(", ")
                  : displayName;

              return (
                <button
                  key={slot.key}
                  type="button"
                  onClick={() => onOpenSkillTraining?.("increase", slot)}
                  className="relative flex w-full items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-left transition hover:border-sky-400/70"
                >
                  {isSkillIncIncomplete && (
                    <IncompleteDot title="Skill Increase needed" />
                  )}
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/40 bg-sky-500/15 text-sky-300">
                    <SkillHammerIcon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-200">
                      {slot.label}
                    </div>
                    <div className="truncate text-xs text-slate-400">
                      {incLabel}
                    </div>
                  </div>
                </button>
              );
            }

            if (slot.pickerMode === "ability-boosts") {
              const rawBoosts =
                character?.attributeBoostsByLevel?.[slot.level] ||
                character?.attributeBoostsByLevel?.[String(slot.level)] ||
                character?.levelBoosts?.[String(slot.level)] ||
                [];
              const pickedBoosts = Array.isArray(rawBoosts)
                ? rawBoosts.filter(Boolean)
                : [];
              const isBoostIncomplete = pickedBoosts.length < 4;
              const boostSummary =
                pickedBoosts.length > 0
                  ? `${pickedBoosts.join(", ")} (${pickedBoosts.length}/4)`
                  : resolvedNames[slot.key] || "Choose 4 Attribute Boosts";

              return (
                <button
                  key={slot.key}
                  type="button"
                  onClick={() =>
                    onOpenLevelBoosts
                      ? onOpenLevelBoosts(slot.level)
                      : onOpenPicker?.(slot)
                  }
                  className="relative flex w-full items-center gap-3 rounded-xl border border-emerald-500/35 bg-slate-950/85 px-3 py-2 text-left transition hover:border-emerald-400"
                >
                  {isBoostIncomplete && (
                    <IncompleteDot
                      title={`${4 - pickedBoosts.length} Attribute Boost(s) remaining`}
                    />
                  )}
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-emerald-500/50 bg-emerald-500/15 text-emerald-300">
                    <AttributeBoostIcon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-emerald-200">
                      {slot.label}
                    </div>
                    <div className="truncate text-xs text-slate-300">
                      {boostSummary}
                    </div>
                  </div>
                </button>
              );
            }

            if (slot.pickerMode === "limit-feat") {
              return renderLimitBreakFeatButton(
                slot,
                character,
                resolvedNames,
                onOpenPicker
              );
            }

            return (
              <button
                key={slot.key}
                type="button"
                onClick={() => onOpenPicker?.(slot)}
                className="relative flex w-full items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2.5 text-left transition hover:border-amber-500/60 hover:bg-slate-800/70"
              >
                {isSlotIncomplete && <IncompleteDot title={`${slot.label} needed`} />}
                <div className="min-w-0 pr-2">
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    {slot.label}
                  </div>
                  <div className="truncate text-sm font-medium text-amber-200">
                    {displayName}
                  </div>
                </div>
                <span className="shrink-0 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-200">
                  Pick
                </span>
              </button>
            );
          })}

          {/* Higher-Level Class Feature Sub-Choices (e.g. Monk Path to Perfection Lv 7/11/15) — Left-indented under granting class */}
          {selectedLevel > 1 && classChoiceSlots.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-rose-300/90">
                {activeClass?.name || "Class"} Feature Choice
              </div>
              <div className="ml-4 space-y-1.5 border-l-2 border-rose-500/30 pl-2.5">
                {classChoiceSlots.map((cSlot) => renderClassChoiceButton(cSlot))}
              </div>
            </div>
          )}
        </div>

        {/* Automatic / Free Granted Abilities for this Level */}
        {levelGrantedAbilities.length > 0 && (
          <div className="mt-4 space-y-2 border-t border-slate-800 pt-3">
            <div className="flex items-center justify-between">
              <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                Granted at Level {selectedLevel}
              </h4>
              <span className="font-mono text-[10px] text-slate-500">
                {levelGrantedAbilities.length} automatic
              </span>
            </div>

            <div className="space-y-1.5">
              {levelGrantedAbilities.map((ability) => {
                const routeLabel = getGrantedRouteLabel(ability);
                return (
                  <button
                    key={ability.id}
                    type="button"
                    onClick={() => setInspectingGranted(ability)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-800/90 bg-slate-950/60 px-3 py-2 text-left transition hover:border-amber-400/60 hover:bg-slate-900/90"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-slate-100">
                          {ability.name}
                        </span>
                        {ability.actionCost &&
                          ability.actionCost !== "passive" && (
                            <ActionGlyph cost={ability.actionCost} />
                          )}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {ability.source} • Added to {routeLabel}
                      </div>
                    </div>
                    <span className="shrink-0 rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                      Info
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Granted Ability Full Description Modal */}
      {inspectingGranted && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setInspectingGranted(null)}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-800 bg-slate-950 px-5 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-extrabold text-white">
                    {inspectingGranted.name}
                  </h3>
                  {inspectingGranted.actionCost &&
                    inspectingGranted.actionCost !== "passive" && (
                      <ActionGlyph cost={inspectingGranted.actionCost} />
                    )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono font-bold text-amber-300">
                    Level {inspectingGranted.level}
                  </span>
                  <span>
                    Granted by {inspectingGranted.source} (
                    {inspectingGranted.sourceName})
                  </span>
                  <span>•</span>
                  <span className="font-semibold text-emerald-300">
                    Added to {getGrantedRouteLabel(inspectingGranted)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectingGranted(null)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-amber-400"
              >
                Close
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {Array.isArray(inspectingGranted.traits) &&
                inspectingGranted.traits.length > 0 && (
                  <TraitList traits={inspectingGranted.traits} size="xs" />
                )}
              <FormattedRulesText
                text={
                  inspectingGranted.description ||
                  "Automatic feature granted at this level."
                }
                ignoreConditions={inspectingGranted.ignoreConditions}
              />
            </div>
          </div>
        </div>
      )}

      {/* Skill Training-Style Picker Modal for Bonus Skill Sub-Choices (Natural Skill, Midlander, Cetra, etc.) */}
      {bonusSkillModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setBonusSkillModal(null)}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-sky-500/40 bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-slate-800 bg-slate-950 px-5 py-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-extrabold tracking-wide text-white">
                  {bonusSkillModal.label}
                </h2>
                <span className="rounded bg-sky-500/15 px-2.5 py-0.5 font-mono text-xs font-bold text-sky-300">
                  {bonusSkillModal.currentChoice?.name || "Choose 1 Skill"}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                {bonusSkillModal.requiresTrained
                  ? `Select a skill you are at least ${
                      bonusSkillModal.minRank >= 3
                        ? "Master"
                        : bonusSkillModal.minRank >= 2
                        ? "Expert"
                        : "Trained"
                    } in.`
                  : "Click a skill row or its T bubble to select your bonus skill training."}
              </p>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto px-5 py-3">
              {(bonusSkillModal.options || []).map((opt) => {
                const skillName = opt.name;
                const attr = SKILL_ATTR_MAP[skillName] || "INT";
                const attrMod = mods?.[attr] ?? 0;
                const charLvl = Number(character?.level) || 1;
                const currentChosenName =
                  character?.featSubChoices?.[bonusSkillModal.parentSlotKey]?.[
                    bonusSkillModal.subChoiceKey
                  ]?.name || "";
                const isSelectedHere =
                  currentChosenName.toLowerCase() === skillName.toLowerCase();

                const currentRank = currentSkillRankMap[skillName.toLowerCase()] || 0;
                const reqTrainedMode = Boolean(bonusSkillModal.requiresTrained);
                const minReqRank = Number(bonusSkillModal.minRank) || 1;
                const minReqLabel =
                  minReqRank >= 3 ? "Master" : minReqRank >= 2 ? "Expert" : "Trained";

                // Check if this skill is already trained by Skill Training, Heritage, Ancestry, Background, Class, or another bonus slot
                const allSources = currentSkillSourceMap[skillName] || [];
                const otherSources = allSources.filter(
                  (s) =>
                    !(
                      s.category === "subchoice" &&
                      s.parentSlotKey === bonusSkillModal.parentSlotKey &&
                      s.subChoiceKey === bonusSkillModal.subChoiceKey
                    )
                );
                const isTrainedElsewhere = !reqTrainedMode && otherSources.length > 0;
                const otherSourceLabel = otherSources.map((s) => s.label).join(", ");
                const lacksRequiredRank = reqTrainedMode && currentRank < minReqRank;
                const isBlocked = (isTrainedElsewhere || lacksRequiredRank) && !isSelectedHere;

                const displayRank =
                  !reqTrainedMode && isSelectedHere ? Math.max(1, currentRank) : currentRank;
                const profBonus = displayRank > 0 ? displayRank * 2 + charLvl : 0;
                const totalMod = attrMod + profBonus;
                const isAssurancePicker = String(bonusSkillModal.label || "")
                  .toLowerCase()
                  .includes("assurance");
                const rankCircles = [
                  { label: "T", rank: 1 },
                  { label: "E", rank: 2 },
                  { label: "M", rank: 3 },
                  { label: "L", rank: 4 }
                ];

                return (
                  <div
                    key={opt.id || skillName}
                    onClick={() => {
                      if (isBlocked) return;
                      onSelectSubChoice?.(
                        bonusSkillModal.parentSlotKey,
                        bonusSkillModal.subChoiceKey,
                        opt
                      );
                      setBonusSkillModal(null);
                    }}
                    title={
                      lacksRequiredRank && !isSelectedHere
                        ? `Requires at least ${minReqLabel} proficiency in ${skillName}.`
                        : isTrainedElsewhere && !isSelectedHere
                        ? `Already trained via ${otherSourceLabel}. Deselect it there first if you want to assign it here.`
                        : `Select ${skillName}`
                    }
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2 transition ${
                      isSelectedHere
                        ? "cursor-pointer border-sky-400 bg-sky-500/15"
                        : isBlocked
                        ? "cursor-not-allowed border-slate-800/70 bg-slate-950/40 opacity-55"
                        : "cursor-pointer border-slate-800/90 bg-slate-950/75 hover:border-sky-400/60"
                    }`}
                  >
                    <div className="min-w-[165px] flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-white">
                          {skillName}{" "}
                          <span className="font-mono text-amber-300">
                            {totalMod >= 0 ? `+${totalMod}` : totalMod}
                          </span>
                        </span>
                        {isSelectedHere && (
                          <span className="rounded bg-sky-500/25 px-1.5 py-0.5 text-[10px] font-bold text-sky-200">
                            Selected Here
                          </span>
                        )}
                        {isAssurancePicker && currentRank >= 1 && (
                          <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-200">
                            Assurance: {10 + profBonus}
                          </span>
                        )}
                      </div>
                      {lacksRequiredRank && (
                        <div className="mt-0.5 text-[10px] font-semibold text-slate-400">
                          Requires at least {minReqLabel} proficiency in {skillName}
                        </div>
                      )}
                      {isTrainedElsewhere && (
                        <div className="mt-0.5 text-[10px] font-semibold text-amber-300/90">
                          From: {otherSourceLabel} — deselect there to pick here
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {rankCircles.map((b) => {
                        const isFilled = displayRank >= b.rank;
                        return (
                          <span
                            key={b.label}
                            className={`flex h-6 w-6 items-center justify-center rounded-full font-mono text-[11px] font-extrabold ${
                              isFilled
                                ? isSelectedHere && b.rank === 1
                                  ? "bg-sky-400 text-slate-950 shadow-sm"
                                  : "bg-orange-500 text-white shadow-sm"
                                : b.rank === 1 && !isBlocked && !reqTrainedMode
                                ? "border border-sky-500/50 bg-slate-800/80 text-sky-200"
                                : "border border-slate-800 bg-slate-900/40 text-slate-600"
                            }`}
                          >
                            {b.label}
                          </span>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-3 text-center font-mono text-[11px]">
                      <div>
                        <div className="text-[10px] text-slate-400">
                          {SKILL_ATTR_SHORT[attr] || attr}
                        </div>
                        <div className="font-bold text-slate-200">{attrMod}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400">Prof</div>
                        <div className="font-bold text-slate-200">{profBonus}</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-800 bg-slate-950 px-5 py-3">
              <button
                type="button"
                onClick={() => setBonusSkillModal(null)}
                className="rounded-lg border border-slate-600 bg-slate-900 px-4 py-1.5 text-xs font-bold text-white hover:border-sky-400"
              >
                Finished
              </button>
              {bonusSkillModal.currentChoice && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectSubChoice?.(
                      bonusSkillModal.parentSlotKey,
                      bonusSkillModal.subChoiceKey,
                      null
                    );
                    setBonusSkillModal(null);
                  }}
                  className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
                >
                  Clear Selection
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Background Custom Lore Modal (e.g., Bandit terrain Lore, Nomad, Hermit, Guard, Driver) */}
      {bgLoreModalOpen && background && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-amber-500/40 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-extrabold text-amber-200">
                  {background.name} — Background Lore
                </h3>
                <p className="text-[11px] text-slate-400">
                  Automatically added as Trained in Skills &amp; Skill Training
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBgLoreModalOpen(false)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-300 hover:border-amber-400"
              >
                Close
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleaned = bgLoreDraft.trim();
                const normalized =
                  cleaned && !/\blore\b/i.test(cleaned)
                    ? `${cleaned} Lore`
                    : cleaned;
                onUpdateCharacter?.((prev) => ({
                  ...prev,
                  backgroundCustomLore: normalized
                }));
                setBgLoreModalOpen(false);
              }}
              className="space-y-4 p-5"
            >
              {bgCustomChoices.lorePrompt && (
                <p className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs leading-relaxed text-slate-300">
                  {bgCustomChoices.lorePrompt}
                </p>
              )}

              {bgCustomChoices.loreSuggestions.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Quick Pick / Examples
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {bgCustomChoices.loreSuggestions.map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => setBgLoreDraft(sug)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-bold transition ${
                          bgLoreDraft.trim().toLowerCase() === sug.toLowerCase()
                            ? "border-amber-400 bg-amber-500/20 text-amber-200"
                            : "border-slate-700 bg-slate-950 text-slate-200 hover:border-amber-400/70"
                        }`}
                      >
                        {sug}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Lore Name
                </label>
                <input
                  type="text"
                  autoFocus
                  value={bgLoreDraft}
                  onChange={(e) => setBgLoreDraft(e.target.value)}
                  placeholder="e.g., Desert Lore, Plains Lore, Forest Lore..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                />
                <p className="mt-1 text-[10px] text-slate-500">
                  You can click Background Lore again anytime to rename it.
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="submit"
                  className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400"
                >
                  Save Lore
                </button>
                {character?.backgroundCustomLore && (
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateCharacter?.((prev) => ({
                        ...prev,
                        backgroundCustomLore: ""
                      }));
                      setBgLoreDraft("");
                      setBgLoreModalOpen(false);
                    }}
                    className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
                  >
                    Clear
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Background Ambiguous Skill Choice Modal (e.g., Martial Disciple, Scholar, Hermit) */}
      {bgSkillModalOpen && background && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="flex max-h-[82vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-sky-500/40 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-extrabold text-sky-200">
                  {background.name} — Choose Trained Skill
                </h3>
                <p className="text-[11px] text-slate-400">
                  Automatically synced to Skills &amp; Skill Training at Trained
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBgSkillModalOpen(false)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-300 hover:border-sky-400"
              >
                Close
              </button>
            </div>

            {bgCustomChoices.skillPrompt && (
              <div className="border-b border-slate-800/80 bg-slate-950/60 px-5 py-2.5 text-xs text-slate-300">
                {bgCustomChoices.skillPrompt}
              </div>
            )}

            <div className="flex-1 space-y-2 overflow-y-auto p-4">
              {bgCustomChoices.skillOptions.map((sk) => {
                const isPicked = character?.backgroundChosenSkill === sk;
                const otherSources = (currentSkillSourceMap[sk] || []).filter(
                  (src) => src.category !== "background"
                );
                return (
                  <button
                    key={sk}
                    type="button"
                    onClick={() => {
                      onUpdateCharacter?.((prev) => ({
                        ...prev,
                        backgroundChosenSkill: sk
                      }));
                      setBgSkillModalOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                      isPicked
                        ? "border-sky-400 bg-sky-500/20 text-white"
                        : "border-slate-800 bg-slate-950/80 text-slate-200 hover:border-sky-400/70"
                    }`}
                  >
                    <div>
                      <div className="text-sm font-bold">{sk}</div>
                      {otherSources.length > 0 && (
                        <div className="text-[10px] text-amber-300">
                          Already trained via {otherSources.map((s) => s.label).join(", ")}
                        </div>
                      )}
                    </div>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                        isPicked
                          ? "bg-sky-400 text-slate-950"
                          : "border border-slate-700 bg-slate-900 text-slate-300"
                      }`}
                    >
                      {isPicked ? "Selected" : "Choose"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}