import React, { useMemo, useState } from "react";
import ActionGlyph from "./ActionGlyph";
import TraitList from "./TraitBadge";
import FormattedRulesText from "./FormattedRulesText";
import StatBreakdownModal, { BuffBadge } from "./StatBreakdownModal";
import ReaperCombatBar from "./ReaperCombatBar";
import companionsData from "../data/companions.json";
import runesData from "../data/runes.json";
import skillFeatsData from "../data/skillFeats.json";
import {
  hasPetFeat,
  formatSigned,
  computeArmorProficiencies,
  computeWeaponProficiencies,
  computeSavingThrowProficiencies,
  computePerceptionStats,
  getEffectiveReaperState,
  getReaperAvatarInfo
} from "../engine/featEffectsEngine";
import {
  getOwnedFeatNamesLower,
  getReaperFeatSubChoice,
  getHarpeStrikeProfile,
  stepUpDie
} from "../engine/reaperSynergies";
import { fuzzyFilterAndSort } from "../utils/fuzzySearch";
import SummonSpellsSection, {
  collectCharacterSummonSpells
} from "./SummonSpellsSection";

const PET_ABILITIES = [
  {
    id: "amphibious",
    name: "Amphibious",
    summary: "Breathes air and water; gains both Land and Swim Speeds equal to its highest speed."
  },
  {
    id: "burrower",
    name: "Burrower",
    summary: "Gains a Burrow Speed of 5 feet to dig Tiny holes."
  },
  {
    id: "climber",
    name: "Climber",
    summary: "Gains a Climb Speed of 25 feet."
  },
  {
    id: "darkvision",
    name: "Darkvision",
    summary: "Gains Darkvision."
  },
  {
    id: "echolocation",
    name: "Echolocation",
    summary: "Uses hearing as a precise sense within 20 feet."
  },
  {
    id: "fast-movement",
    name: "Fast Movement",
    summary: "Increases one of the pet's Speeds from 25 feet to 40 feet."
  },
  {
    id: "flier",
    name: "Flier",
    summary: "Gains a Fly Speed of 25 feet."
  },
  {
    id: "manual-dexterity",
    name: "Manual Dexterity",
    summary: "Can use up to two limbs as hands for manipulate actions."
  },
  {
    id: "scent",
    name: "Scent",
    summary: "Uses scent as an imprecise sense within 30 feet."
  },
  {
    id: "tough",
    name: "Tough",
    summary: "Pet's Max HP increases by +2 per level (7 × level total)."
  }
];

const FAMILIAR_ABILITIES = [
  {
    id: "amphibious",
    kind: "Familiar",
    name: "Amphibious",
    summary: "Gains a Swim Speed equal to its Land Speed (or vice versa) and breathes air and water."
  },
  {
    id: "burrower",
    kind: "Familiar",
    name: "Burrower",
    summary: "Gains a Burrow Speed of 5 feet, allowing it to dig Tiny holes."
  },
  {
    id: "climber",
    kind: "Familiar",
    name: "Climber",
    summary: "Gains a Climb Speed of 25 feet."
  },
  {
    id: "darkvision",
    kind: "Familiar",
    name: "Darkvision",
    summary: "Gains darkvision."
  },
  {
    id: "fast-movement",
    kind: "Familiar",
    name: "Fast Movement",
    summary: "Increases one of the familiar's Speeds from 25 feet to 40 feet."
  },
  {
    id: "flier",
    kind: "Familiar",
    name: "Flier",
    summary: "Gains a Fly Speed of 25 feet."
  },
  {
    id: "independent",
    kind: "Familiar",
    name: "Independent",
    summary: "In an encounter, if you don't Command your familiar, it still gains 1 action each round."
  },
  {
    id: "manual-dexterity",
    kind: "Familiar",
    name: "Manual Dexterity",
    summary: "Can use up to two limbs as hands to perform manipulate actions."
  },
  {
    id: "scent",
    kind: "Familiar",
    name: "Scent",
    summary: "Gains scent (imprecise 30 feet)."
  },
  {
    id: "speech",
    kind: "Familiar",
    name: "Speech",
    summary: "Understands and speaks one language you know."
  },
  {
    id: "tough",
    kind: "Familiar",
    name: "Tough",
    summary: "Familiar's Max HP increases by +2 per level (7 × level total)."
  },
  {
    id: "valet",
    kind: "Familiar",
    name: "Valet",
    summary: "When Commanded, can retrieve and hand you up to two Light/negligible items you wear."
  },
  {
    id: "cantrip-connection",
    kind: "Master",
    name: "Cantrip Connection",
    summary: "Prepare an extra cantrip or add an extra cantrip to your repertoire."
  },
  {
    id: "familiar-focus",
    kind: "Master",
    name: "Familiar Focus",
    summary: "Once per day, your familiar uses 2 actions with the concentrate trait to restore 1 Focus Point."
  },
  {
    id: "spell-battery",
    kind: "Master",
    name: "Spell Battery",
    summary: "Gain 1 additional spell slot at least 3 ranks lower than your highest-rank spell slot."
  },
  {
    id: "share-senses",
    kind: "Master",
    name: "Share Senses",
    summary: "Once every 10 minutes, spend 1 action to project your senses into your familiar for 1 minute."
  },
  {
    id: "partner-in-crime",
    kind: "Master",
    name: "Partner in Crime",
    summary: "Your familiar automatically Aids you on Deception or Thievery checks using its reaction."
  },
  {
    id: "extra-reagents",
    kind: "Master",
    name: "Extra Reagents",
    summary: "Your familiar grows extra alchemical/infused reagents in its body (+1 infused reagent per day)."
  }
];

const ELEMENT_CHOICES = ["Fire", "Ice", "Lightning", "Earth", "Water", "Wind"];

const COMPANION_KEYWORDS = [
  "avatar",
  "adaptation",
  "beast",
  "companion",
  "familiar",
  "carbuncle",
  "egi",
  "faerie",
  "construct",
  "autoturret",
  "turret",
  "machine",
  "eidolon",
  "phantasm",
  "dragon",
  "wyvern",
  "palico",
  "palamute",
  "minion"
];

function isCompanionFeat(feat) {
  if (!feat) return false;
  const txt = `${feat.name || ""} ${(feat.traits || []).join(" ")} ${feat.description || ""}`.toLowerCase();
  return COMPANION_KEYWORDS.some((kw) => txt.includes(kw));
}

const AGILE_ATTACK_KEYWORDS = ["claw", "fist", "wing", "talon", "paw", "fang", "foot"];

function parseCompanionAttacks(suggestedAttacksText, activeType, activeVariant, level) {
  const raw = String(suggestedAttacksText || "").trim();
  const strMod = Number(activeVariant?.str ?? 2);
  const dexMod = Number(activeVariant?.dex ?? 2);
  const parts = raw
    ? raw
        .split(/,(?![^(]*\))/)
        .map((s) => s.trim())
        .filter(Boolean)
    : ["Claw (slashing)", "Jaws (piercing)"];

  const typeId = String(activeType?.id || "").toLowerCase();
  let extraTag = "";
  if (typeId === "voidsent") extraTag = " + 1 shadow";
  else if (typeId === "sin-eater") extraTag = " + 1 holy";

  const strikingDice = level >= 19 ? 4 : level >= 12 ? 3 : level >= 4 ? 2 : 1;

  return parts.map((part, idx) => {
    const m = part.match(/^([^(]+?)(?:\s*\(([^)]+)\))?$/);
    const name = (m ? m[1] : part).trim();
    const dmgTypeRaw = (m && m[2] ? m[2] : "bludgeoning").trim();
    const lowerName = name.toLowerCase();
    const isAgile = AGILE_ATTACK_KEYWORDS.some((kw) => lowerName.includes(kw));
    const dieSize = isAgile ? 6 : 8;
    const traits = isAgile ? ["Unarmed", "Agile", "Finesse"] : ["Unarmed"];
    if (lowerName.includes("tentacle") || lowerName.includes("tail")) {
      traits.push("Reach");
    }
    const statMod = isAgile ? Math.max(strMod, dexMod) : strMod;
    return {
      id: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${idx}`,
      name,
      damageType: dmgTypeRaw,
      dieSize,
      diceLabel: `${strikingDice}d${dieSize}${strMod >= 0 ? `+${strMod}` : strMod} ${dmgTypeRaw}${extraTag}`,
      isAgile,
      traits,
      statMod
    };
  });
}

export default function PetsTab({
  character,
  onUpdateCharacter,
  activeClass = null,
  subclass = null,
  mods = {},
  grantedAbilities = [],
  maxHP = null,
  primarySpellSlots = [],
  itemGrantedSpells = [],
  innateSpells = { fixedSpells: [], choiceSlots: [] },
  spellsCatalog = []
}) {
  const [showPetHpMath, setShowPetHpMath] = useState(false);
  const [showCompanionFeatPicker, setShowCompanionFeatPicker] = useState(false);
  const [compFeatSearch, setCompFeatSearch] = useState("");
  const [expandedAbilityId, setExpandedAbilityId] = useState(null);
  const [customAbilityName, setCustomAbilityName] = useState("");
  const [customAbilityDesc, setCustomAbilityDesc] = useState("");
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [sharedHpAction, setSharedHpAction] = useState(null); // null | "damage" | "heal" | "temp"
  const [sharedHpInput, setSharedHpInput] = useState("");

  const level = Number(character?.level) || 1;
  const hasPet = useMemo(() => hasPetFeat(character), [character]);

  // Active selected feats at or below current character level
  const activeSelectedFeatEntries = useMemo(() => {
    return Object.entries(character?.selectedFeats || {}).filter(([slotKey, f]) => {
      if (!f || typeof f !== "object") return false;
      const m = String(slotKey).match(/lvl-(\d+)/i) || String(slotKey).match(/(\d+)$/);
      const slotLvl = Number(f.slotLevel ?? (m ? m[1] : f.level)) || 1;
      return slotLvl <= level;
    });
  }, [character?.selectedFeats, level]);

  const hasFeatMatching = (rx) =>
    activeSelectedFeatEntries.some(([, f]) =>
      rx.test(`${f.name || ""} ${f.id || ""}`)
    );

  // Detect Class Companion definition with strict gating on enabling subclass / Image / feat
  const classId = String(activeClass?.id || "").toLowerCase();
  const classCompanionDef = useMemo(() => {
    const subName = String(subclass?.name || "").toLowerCase();
    const illImage = character?.selectedFeats?.["class-choice-illusionist-image"];
    const illImageName = String(illImage?.name || illImage?.id || "").trim().toLowerCase();

    // Archetype Call Wyvern unlocks Dragoon Wyvern sheet for any class
    if (classId !== "dragoon" && hasFeatMatching(/\bcall\s+wyvern\b/i)) {
      return companionsData.dragoon || null;
    }

    if (!classId || !companionsData[classId]) return null;

    if (classId === "reaper" || classId === "beastmaster" || classId === "machinist") {
      return companionsData[classId];
    }

    if (classId === "arcanist") {
      const hasThesisPet =
        subName.includes("academician") ||
        subName.includes("summoner") ||
        subName.includes("nymian");
      const hasCompFeat = hasFeatMatching(
        /\b(?:carbuncle|egi|faerie|summon\s+carbuncle|prototype\s+companion|animal\s+companion)\b/i
      );
      return hasThesisPet || hasCompFeat ? companionsData.arcanist : null;
    }

    if (classId === "illusionist") {
      // Strictly gate Illusionist's Phantasmal Companion to Companion Image or Phantasmal Companion feat!
      const isCompanionImage = illImageName === "companion";
      const hasPhantCompFeat = hasFeatMatching(/\bphantasmal\s+companion\b/i);
      return isCompanionImage || hasPhantCompFeat ? companionsData.illusionist : null;
    }

    if (classId === "engineer") {
      const hasConstructPath =
        subName.includes("puppeteer") || subName.includes("magitek pilot");
      const hasConstructFeat = hasFeatMatching(
        /\b(?:prototype\s+companion|advanced\s+construct)\b/i
      );
      return hasConstructPath || hasConstructFeat ? companionsData.engineer : null;
    }

    if (classId === "ranger") {
      const hasAnimalCompFeat = hasFeatMatching(
        /\b(?:animal\s+companion|mature\s+animal\s+companion|incredible\s+companion|specialized\s+animal\s+companion)\b/i
      );
      return hasAnimalCompFeat ? companionsData.ranger : null;
    }

    if (classId === "viper") {
      const isHandler = subName.includes("handler");
      const hasViperCompFeat = hasFeatMatching(
        /\b(?:hunter'?s?\s+companion|mature\s+companion|incredible\s+companion|specialized\s+companion)\b/i
      );
      return isHandler || hasViperCompFeat ? companionsData.viper : null;
    }

    if (classId === "dragoon") {
      const isSibling = subName.includes("sibling");
      const hasWyvernFeat = hasFeatMatching(
        /\b(?:call\s+wyvern|mature\s+partner|incredible\s+partner|specialized\s+partner)\b/i
      );
      return isSibling || hasWyvernFeat ? companionsData.dragoon : null;
    }

    if (classId === "disciple") {
      const hasCraftCompFeat = hasFeatMatching(
        /\b(?:craft\s+companion|craft\s+minion|craft\s+mount|upgrade\s+companion|upgrade\s+minion|incredible\s+construct|paragon\s+construct)\b/i
      );
      return hasCraftCompFeat ? companionsData.disciple : null;
    }

    return companionsData[classId];
  }, [classId, subclass, character?.selectedFeats, activeSelectedFeatEntries]);

  // Detect Familiar unlocking from any Familiar feat or Illusionist's Familiar Image
  const familiarInfo = useMemo(() => {
    const illImage = character?.selectedFeats?.["class-choice-illusionist-image"];
    const illImageName = String(illImage?.name || illImage?.id || "").trim().toLowerCase();
    const hasIllusionistFamiliarImg =
      classId === "illusionist" && illImageName === "familiar";

    const familiarFeats = activeSelectedFeatEntries
      .map(([, f]) => f)
      .filter((f) =>
        /\b(?:familiar|alchemical\s+familiar|dragon\s+familiar|elemental\s+familiar|magitek\s+familiar|phantasmal\s+familiar|enhanced\s+familiar|improved\s+familiar|incredible\s+familiar|familiar\s+master)\b/i.test(
          String(f?.name || "")
        )
      );

    const hasFamiliar = hasIllusionistFamiliarImg || familiarFeats.length > 0;
    const hasIncredible = familiarFeats.some((f) =>
      /\bincredible\s+familiar\b/i.test(String(f?.name || ""))
    );
    const hasEnhanced = familiarFeats.some((f) =>
      /\benhanced\s+familiar\b/i.test(String(f?.name || ""))
    );
    const maxAbilities = hasIncredible ? 6 : hasEnhanced ? 4 : 2;
    const sourceLabel = hasIllusionistFamiliarImg
      ? "Illusionist Image: Familiar"
      : familiarFeats[0]?.name || "Familiar Feat";

    return { hasFamiliar, maxAbilities, sourceLabel };
  }, [classId, character?.selectedFeats, activeSelectedFeatEntries]);

  // Default companion type (auto-matches Arcanist thesis or Disciple craft feat)
  const defaultCompanionTypeId = useMemo(() => {
    if (!classCompanionDef) return null;
    if (classId === "arcanist") {
      const subName = String(subclass?.name || "").toLowerCase();
      if (subName.includes("summoner")) return "egi";
      if (subName.includes("nymian")) return "faerie";
      return "carbuncle";
    }
    if (classId === "disciple") {
      if (hasFeatMatching(/\bcraft\s+mount\b/i) && !hasFeatMatching(/\bcraft\s+companion\b/i)) {
        return "craft-mount";
      }
      if (hasFeatMatching(/\bcraft\s+minion\b/i) && !hasFeatMatching(/\bcraft\s+companion\b/i)) {
        return "craft-minion";
      }
      return "craft-companion";
    }
    return classCompanionDef.types?.[0]?.id || null;
  }, [classCompanionDef, classId, subclass, activeSelectedFeatEntries]);

  const classCompanionState = character?.classCompanion || {};
  const isReaperSharedHp = classId === "reaper";
  const reaperOwnedFeats = useMemo(
    () => (isReaperSharedHp ? getOwnedFeatNamesLower(character) : new Set()),
    [isReaperSharedHp, character]
  );
  const reaperAvatarInfo = useMemo(
    () => (isReaperSharedHp ? getReaperAvatarInfo(character) : null),
    [isReaperSharedHp, character]
  );
  const reaperState = isReaperSharedHp ? getEffectiveReaperState(character) : "shrouded";

  const activeType = useMemo(() => {
    if (!classCompanionDef) return null;
    const preferredTypeId =
      classCompanionState.typeId ||
      (isReaperSharedHp ? reaperAvatarInfo?.typeId : null) ||
      defaultCompanionTypeId;
    return (
      classCompanionDef.types.find((t) => t.id === preferredTypeId) ||
      classCompanionDef.types[0] ||
      null
    );
  }, [
    classCompanionDef,
    classCompanionState.typeId,
    isReaperSharedHp,
    reaperAvatarInfo?.typeId,
    defaultCompanionTypeId
  ]);

  const activeVariant = useMemo(() => {
    if (!activeType || !Array.isArray(activeType.variants)) return null;
    return (
      activeType.variants.find((v) => v.id === classCompanionState.variantId) ||
      activeType.variants[0] ||
      null
    );
  }, [activeType, classCompanionState.variantId]);

  const updateClassCompanion = (patch) => {
    onUpdateCharacter?.((prev) => {
      const nextComp = {
        ...(prev.classCompanion || {}),
        ...patch
      };
      // Two-way sync: changing Reaper Avatar Type on PetsTab also updates Lv 1 Build choice
      if (isReaperSharedHp && patch?.typeId && classCompanionDef?.types) {
        const matchedType = classCompanionDef.types.find((t) => t.id === patch.typeId);
        if (matchedType) {
          return {
            ...prev,
            classCompanion: nextComp,
            selectedFeats: {
              ...(prev.selectedFeats || {}),
              "class-choice-reaper-avatar": {
                id: matchedType.id,
                name: matchedType.name,
                level: 1,
                slotLevel: 1,
                actionCost: "passive",
                traits: ["Reaper", ...(matchedType.traits || [])],
                description:
                  matchedType.summary ||
                  `Avatar Type: ${matchedType.name} (${matchedType.tradition || "Reaper"}).`
              }
            }
          };
        }
      }
      return {
        ...prev,
        classCompanion: nextComp
      };
    });
  };

  // Effective variant modifiers (applies Lv 17 Bond of Blood +1 Ability Boost for Reaper!)
  const bondOfBloodStat =
    isReaperSharedHp && level >= 17
      ? String(classCompanionState.bondOfBloodBoost || "").toLowerCase()
      : "";
  const effectiveVariant = useMemo(() => {
    if (!activeVariant) return null;
    if (!bondOfBloodStat || !["str", "dex", "con", "int", "wis", "cha"].includes(bondOfBloodStat)) {
      return activeVariant;
    }
    return {
      ...activeVariant,
      [bondOfBloodStat]: Number(activeVariant[bondOfBloodStat] ?? 0) + 1
    };
  }, [activeVariant, bondOfBloodStat]);

  // Shared Reaper Armor & Weapon Runes/Materia ("Gear And Your Avatar")
  const reaperSharedGear = useMemo(() => {
    if (!isReaperSharedHp) {
      return { armorPotency: 0, resilientBonus: 0, weaponPotency: 0, extraStrikingDice: 0 };
    }
    // Equipped armor potency + resilient (or FF2E Battledance / Savage Might)
    const armUp = character?.armorUpgrades || {};
    const armMode = armUp.upgradeMode || "pf2e";
    const armPotList =
      armMode === "materia"
        ? runesData.armorMateriaPotency || runesData.armorPotency
        : runesData.armorPotency;
    const armResList =
      armMode === "materia"
        ? runesData.armorMateriaResilient || runesData.armorResilient
        : runesData.armorResilient;
    const armPotObj = armPotList.find((r) => r.id === armUp.potencyId);
    const armResObj = armResList.find((r) => r.id === armUp.resilientId);
    let armorPotency = Number(armPotObj?.acBonus || 0);
    let resilientBonus = Number(armResObj?.saveBonus || 0);
    // Legacy fallback if armorRuneId is used
    if (!armorPotency && character?.armorRuneId) {
      const legacyStr = String(character.armorRuneId).toLowerCase();
      if (legacyStr.includes("potency-3")) armorPotency = 3;
      else if (legacyStr.includes("potency-2")) armorPotency = 2;
      else if (legacyStr.includes("potency-1")) armorPotency = 1;
      if (legacyStr.includes("major-resilient")) resilientBonus = 3;
      else if (legacyStr.includes("greater-resilient")) resilientBonus = 2;
      else if (legacyStr.includes("resilient")) resilientBonus = 1;
    }

    // Best Weapon Potency & Striking from Handwraps of Mighty Blows or equipped weapons
    let weaponPotency = 0;
    let extraStrikingDice = 0;
    for (const wep of character?.weapons || []) {
      if (!wep || wep.stowed) continue;
      const wUp = wep.upgrades || {};
      const wMode = wUp.upgradeMode || "pf2e";
      const potList =
        wMode === "materia"
          ? runesData.weaponMateriaPotency || runesData.weaponPotency
          : runesData.weaponPotency;
      const strkList =
        wMode === "materia"
          ? runesData.weaponMateriaStriking || runesData.weaponStriking
          : runesData.weaponStriking;
      const pObj = potList.find((r) => r.id === wUp.potencyId);
      const sObj = strkList.find((r) => r.id === wUp.strikingId);
      const pVal =
        Number(pObj?.attackBonus || 0) ||
        (wep.runeId === "potency-1" || wep.runeId === "potency-1-striking" ? 1 : 0);
      const sVal =
        Number(sObj?.extraDice || 0) ||
        (wep.runeId === "striking-1" || wep.runeId === "potency-1-striking" ? 1 : 0);
      if (pVal > weaponPotency) weaponPotency = pVal;
      if (sVal > extraStrikingDice) extraStrikingDice = sVal;
    }
    return { armorPotency, resilientBonus, weaponPotency, extraStrikingDice };
  }, [isReaperSharedHp, character?.armorUpgrades, character?.armorRuneId, character?.weapons]);

  // Class companion stats scaled cleanly to character level (with exact Reaper shared proficiencies!)
  const compStats = useMemo(() => {
    if (!effectiveVariant) return null;
    if (isReaperSharedHp) {
      const armorProfs = computeArmorProficiencies(character, activeClass);
      const weaponProfs = computeWeaponProficiencies(character, activeClass);
      const saveProfs = computeSavingThrowProficiencies(character, activeClass);
      const percStats = computePerceptionStats(character, mods, activeClass);

      const acRankNum =
        armorProfs?.unarmored?.rankNum ||
        armorProfs?.categories?.unarmored?.rankNum ||
        1;
      const atkRankNum = weaponProfs?.categories?.unarmed?.rankNum || 1;
      const fortRankNum = saveProfs?.fortitude?.rankNum || 2;
      const refRankNum = saveProfs?.reflex?.rankNum || 1;
      const willRankNum = saveProfs?.will?.rankNum || 2;

      const acProf = level + acRankNum * 2;
      const atkProf = level + atkRankNum * 2;
      const fortProf = level + fortRankNum * 2;
      const refProf = level + refRankNum * 2;
      const willProf = level + willRankNum * 2;

      const cappedDex = Math.min(effectiveVariant.dex ?? 2, effectiveVariant.dexCap ?? 4);
      const ac =
        10 +
        cappedDex +
        (effectiveVariant.acBonus ?? 1) +
        acProf +
        reaperSharedGear.armorPotency;
      const attack =
        Math.max(effectiveVariant.str ?? 2, effectiveVariant.dex ?? 2) +
        atkProf +
        reaperSharedGear.weaponPotency;

      // Tandem Weapon Specialization (+2 Lv 7, +3 Lv 13) & Greater Tandem Specialization (+4 E / +6 M Lv 15+)
      let wepSpecBonus = 0;
      if (atkRankNum >= 2 && level >= 7) {
        const baseSpec = atkRankNum >= 4 ? 4 : atkRankNum === 3 ? 3 : 2;
        wepSpecBonus = level >= 15 ? baseSpec * 2 : baseSpec;
      }

      // Reaper Class DC (STR or WIS key attr; T Lv 1 -> E Lv 9 -> M Lv 17)
      const keyAttrMod = Math.max(Number(mods?.STR ?? 0), Number(mods?.WIS ?? 0));
      const classDcRank = level >= 17 ? 3 : level >= 9 ? 2 : 1;
      const classDC = 10 + keyAttrMod + level + classDcRank * 2;

      return {
        ac,
        attack,
        prof: atkProf,
        atkRankNum,
        acRankNum,
        wepSpecBonus,
        weaponPotency: reaperSharedGear.weaponPotency,
        extraStrikingDice: reaperSharedGear.extraStrikingDice,
        armorPotency: reaperSharedGear.armorPotency,
        resilientBonus: reaperSharedGear.resilientBonus,
        maxHp: Number(maxHP) || 10,
        fort: (effectiveVariant.con ?? 2) + fortProf + reaperSharedGear.resilientBonus,
        ref: (effectiveVariant.dex ?? 2) + refProf + reaperSharedGear.resilientBonus,
        will: (effectiveVariant.wis ?? 1) + willProf + reaperSharedGear.resilientBonus,
        fortSuccessToCrit: Boolean(saveProfs?.fortitude?.successToCrit) || level >= 7,
        willSuccessToCrit: Boolean(saveProfs?.will?.successToCrit) || level >= 17,
        perceptionTotal: percStats?.total ?? level + 4 + Number(mods?.WIS ?? 0),
        perceptionRankLabel: percStats?.rankLabel || "Expert",
        classDC
      };
    }

    const prof = level + (level >= 15 ? 6 : level >= 7 ? 4 : 2);
    const acProf = level + (level >= 13 ? 4 : 2);
    const cappedDex = Math.min(effectiveVariant.dex ?? 2, effectiveVariant.dexCap ?? 4);
    const ac = 10 + cappedDex + (effectiveVariant.acBonus ?? 1) + acProf;
    const attack = Math.max(effectiveVariant.str ?? 2, effectiveVariant.dex ?? 2) + prof;
    const maxHp = 6 + (6 + (effectiveVariant.con ?? 2)) * level;
    return {
      ac,
      attack,
      prof,
      atkRankNum: level >= 15 ? 3 : level >= 7 ? 2 : 1,
      acRankNum: level >= 13 ? 2 : 1,
      wepSpecBonus: 0,
      weaponPotency: 0,
      extraStrikingDice: 0,
      armorPotency: 0,
      resilientBonus: 0,
      maxHp,
      fort: (effectiveVariant.con ?? 2) + prof,
      ref: (effectiveVariant.dex ?? 2) + prof,
      will: (effectiveVariant.wis ?? 1) + prof,
      fortSuccessToCrit: false,
      willSuccessToCrit: false,
      perceptionTotal: null,
      perceptionRankLabel: null,
      classDC: null
    };
  }, [effectiveVariant, isReaperSharedHp, character, activeClass, mods, level, reaperSharedGear, maxHP]);

  const companionAttacks = useMemo(() => {
    if (!activeType || !effectiveVariant) return [];
    const baseList = parseCompanionAttacks(
      activeType.suggestedAttacks,
      activeType,
      effectiveVariant,
      level
    );
    if (!isReaperSharedHp) return baseList;

    const adaptSub = getReaperFeatSubChoice(character, "adaptable hunter");
    const adaptTrait = adaptSub?.chosenTrait?.name || null;
    const dualHeartSub = getReaperFeatSubChoice(character, "dual heart");
    const dualEl = dualHeartSub?.chosenElement?.name || null;
    const hasPrimHeart = reaperOwnedFeats.has("primordial heart");
    const hasPrimExemplar = reaperOwnedFeats.has("primordial exemplar");
    const hasDualHeart = reaperOwnedFeats.has("dual heart");
    const avEl = reaperAvatarInfo?.element || "Shadow";
    const totalDice = 1 + (compStats?.extraStrikingDice || 0);
    const specBonus = compStats?.wepSpecBonus || 0;

    const enhanced = baseList.map((atk, idx) => {
      const dieSize = atk.isAgile ? "d6" : "d8";
      const totalDmgMod = (effectiveVariant.str ?? 2) + specBonus;
      const extraTraits = [];
      if (adaptTrait && idx === 0) extraTraits.push(adaptTrait);
      if (hasPrimExemplar || (hasPrimHeart && idx === 0)) {
        extraTraits.push("Fusion", avEl);
      }
      if (hasDualHeart && dualEl && (hasPrimExemplar || idx === 0)) {
        extraTraits.push(`Versatile ${dualEl}`);
      }
      return {
        ...atk,
        statMod: atk.isAgile
          ? Math.max(effectiveVariant.str ?? 2, effectiveVariant.dex ?? 2)
          : effectiveVariant.str ?? 2,
        diceLabel: `${totalDice}${dieSize}${totalDmgMod >= 0 ? `+${totalDmgMod}` : totalDmgMod} ${atk.damageType}`,
        traits: Array.from(new Set([...(atk.traits || []), ...extraTraits]))
      };
    });

    // Include Harpe ranged unarmed Strike when Reaper owns Harpe (Lv 1)
    if (reaperOwnedFeats.has("harpe")) {
      const harpe = getHarpeStrikeProfile(character, mods, activeClass);
      if (harpe) {
        enhanced.push({
          id: "harpe-ranged",
          name: `${harpe.name} (20 ft Ranged)`,
          damageType: harpe.damageType,
          diceLabel: `${harpe.damageDice}${harpe.damageMod > 0 ? `+${harpe.damageMod}` : harpe.damageMod < 0 ? `${harpe.damageMod}` : ""} ${harpe.damageType}`,
          isAgile: false,
          traits: harpe.traits,
          statMod: harpe.isMystic
            ? Number(mods?.WIS ?? 0)
            : Number(effectiveVariant.str ?? mods?.STR ?? 0),
          overrideTotalAtk: harpe.attackBonus
        });
      }
    }

    return enhanced;
  }, [
    activeType,
    effectiveVariant,
    level,
    isReaperSharedHp,
    character,
    reaperOwnedFeats,
    reaperAvatarInfo,
    compStats?.extraStrikingDice,
    compStats?.wepSpecBonus,
    mods,
    activeClass
  ]);

  const selectedAttack = useMemo(() => {
    if (companionAttacks.length === 0) return null;
    return (
      companionAttacks.find((a) => a.id === classCompanionState.selectedAttackId) ||
      companionAttacks[0]
    );
  }, [companionAttacks, classCompanionState.selectedAttackId]);

  const syncedMaxHp =
    isReaperSharedHp && Number.isFinite(Number(maxHP)) && Number(maxHP) > 0
      ? Number(maxHP)
      : compStats?.maxHp || 10;
  const syncedCurrentHp = isReaperSharedHp
    ? Math.max(
        0,
        Math.min(
          syncedMaxHp,
          character?.currentHP !== undefined && character?.currentHP !== null
            ? Number(character.currentHP)
            : syncedMaxHp
        )
      )
    : compStats?.maxHp || 10;
  const syncedTempHp = isReaperSharedHp
    ? Math.max(0, Number(character?.tempHP) || 0)
    : 0;

  const isCooperationPath =
    classId === "reaper" &&
    String(subclass?.name || "").toLowerCase().includes("cooperation");

  const applySharedHpSubmit = (e) => {
    e?.preventDefault?.();
    const val = Math.max(0, Math.floor(Number(sharedHpInput) || 0));
    if (val <= 0 || !sharedHpAction) {
      setSharedHpAction(null);
      setSharedHpInput("");
      return;
    }
    onUpdateCharacter?.((prev) => {
      const curHp =
        prev.currentHP !== undefined && prev.currentHP !== null
          ? Number(prev.currentHP)
          : syncedMaxHp;
      const curTemp = Math.max(0, Number(prev.tempHP) || 0);
      if (sharedHpAction === "damage") {
        const absorbed = Math.min(curTemp, val);
        const rem = val - absorbed;
        return {
          ...prev,
          tempHP: Math.max(0, curTemp - absorbed),
          currentHP: Math.max(0, curHp - rem)
        };
      }
      if (sharedHpAction === "heal") {
        return {
          ...prev,
          currentHP: Math.min(syncedMaxHp, curHp + val)
        };
      }
      if (sharedHpAction === "temp") {
        return {
          ...prev,
          tempHP: Math.max(0, val)
        };
      }
      return prev;
    });
    setSharedHpAction(null);
    setSharedHpInput("");
  };

  // Companion-relevant feats from activeClass (for assigning on Pets page)
  const assignableClassCompanionFeats = useMemo(() => {
    const classFeats = Array.isArray(activeClass?.feats) ? activeClass.feats : [];
    const relevant = classFeats.filter((f) => isCompanionFeat(f));
    const q = compFeatSearch.trim();
    if (!q) {
      return [...relevant].sort(
        (a, b) => (a.level ?? 1) - (b.level ?? 1) || a.name.localeCompare(b.name)
      );
    }
    return fuzzyFilterAndSort(
      relevant,
      q,
      (f) => f.name || "",
      (f) => `${(f.traits || []).join(" ")} ${f.description || ""}`
    );
  }, [activeClass, compFeatSearch]);

  // Feats selected on Build page that affect the companion + feats assigned directly on Pets page
  const buildCompanionFeats = useMemo(() => {
    const activeClsName = String(activeClass?.name || "").trim().toLowerCase();
    return Object.entries(character?.selectedFeats || {})
      .filter(([slotKey, f]) => {
        if (!f || typeof f !== "object") return false;
        if (String(f.id || "").toLowerCase() === "pet") return false;
        if (!isCompanionFeat(f)) return false;
        // Never leak another class's breakthrough / class feature choice into a different class!
        if (
          slotKey.startsWith("class-choice-") &&
          activeClsName &&
          !(f.traits || []).some(
            (t) => String(t).trim().toLowerCase() === activeClsName
          )
        ) {
          return false;
        }
        return true;
      })
      .map(([, f]) => f);
  }, [character?.selectedFeats, activeClass?.name]);

  const assignedCompanionFeats = Array.isArray(classCompanionState.assignedFeats)
    ? classCompanionState.assignedFeats
    : [];

  const toggleAssignCompanionFeat = (feat) => {
    const exists = assignedCompanionFeats.some((f) => f.id === feat.id);
    const next = exists
      ? assignedCompanionFeats.filter((f) => f.id !== feat.id)
      : [
          ...assignedCompanionFeats,
          {
            id: feat.id,
            name: feat.name,
            level: feat.level ?? 1,
            actionCost: feat.actionCost || "passive",
            traits: feat.traits || [],
            description: feat.description || ""
          }
        ];
    updateClassCompanion({ assignedFeats: next });
  };

  const handleAddCustomAbility = (e) => {
    e.preventDefault();
    const nm = customAbilityName.trim();
    if (!nm) return;
    const entry = {
      id: `custom-comp-${Date.now()}`,
      name: nm,
      level,
      actionCost: "passive",
      traits: ["Custom"],
      description: customAbilityDesc.trim() || "Custom companion ability."
    };
    updateClassCompanion({
      assignedFeats: [...assignedCompanionFeats, entry]
    });
    setCustomAbilityName("");
    setCustomAbilityDesc("");
    setShowCustomForm(false);
  };

  // Class granted features that relate to the companion (e.g., Call Avatar, Act Together, Hunter's Prey, Hunter's Shroud, Arcane Gourd, Share Senses, Sic, Heel, Embrace, Peep, Deploy Autoturret)
  const grantedCompanionFeatures = useMemo(() => {
    return (grantedAbilities || []).filter(
      (g) => g && (Boolean(g.affectsPet) || isCompanionFeat(g))
    );
  }, [grantedAbilities]);

  const grantedCompanionActions = useMemo(
    () =>
      grantedCompanionFeatures.filter(
        (g) => g.actionCost && g.actionCost !== "passive"
      ),
    [grantedCompanionFeatures]
  );

  const grantedCompanionPassives = useMemo(
    () =>
      grantedCompanionFeatures.filter(
        (g) => !g.actionCost || g.actionCost === "passive"
      ),
    [grantedCompanionFeatures]
  );

  // --- Loyal Pet General Feat State ---
  const petProfile = character?.petProfile || {
    name: "Loyal Pet",
    species: "Chocobo Chick",
    aquatic: false,
    abilities: [],
    currentHP: null,
    notes: ""
  };

  const selectedAbilities = Array.isArray(petProfile.abilities)
    ? petProfile.abilities
    : [];

  const updatePetProfile = (patch) => {
    onUpdateCharacter?.((prev) => ({
      ...prev,
      petProfile: {
        name: "Loyal Pet",
        species: "Chocobo Chick",
        aquatic: false,
        abilities: [],
        currentHP: null,
        notes: "",
        ...(prev.petProfile || {}),
        ...patch
      }
    }));
  };

  const togglePetAbility = (abilityId) => {
    const exists = selectedAbilities.includes(abilityId);
    if (exists) {
      updatePetProfile({
        abilities: selectedAbilities.filter((a) => a !== abilityId)
      });
    } else if (selectedAbilities.length < 2) {
      updatePetProfile({
        abilities: [...selectedAbilities, abilityId]
      });
    }
  };

  const hasTough = selectedAbilities.includes("tough");
  const hasFast = selectedAbilities.includes("fast-movement");
  const hasAmphibious = selectedAbilities.includes("amphibious");
  const hasClimber = selectedAbilities.includes("climber");
  const hasFlier = selectedAbilities.includes("flier");
  const hasBurrower = selectedAbilities.includes("burrower");

  const petMaxHP = (hasTough ? 7 : 5) * level;
  const petHpBreakdown = useMemo(() => {
    const steps = [
      {
        source: "Base Pet HP",
        note: `5 HP × Level ${level}`,
        bonusType: "Base",
        delta: 5 * level,
        displayChange: `+${5 * level}`,
        runningTotal: `${5 * level} HP`
      }
    ];
    if (hasTough) {
      steps.push({
        source: "Tough (Pet Ability)",
        note: `+2 HP × Level ${level}`,
        bonusType: "Feat",
        delta: 2 * level,
        displayChange: `+${2 * level}`,
        runningTotal: `${7 * level} HP`
      });
    }
    return steps;
  }, [level, hasTough]);

  const petSpeeds = useMemo(() => {
    const base = hasFast ? 40 : 25;
    const list = [];
    if (hasAmphibious) {
      list.push(`Land ${base} ft`);
      list.push(`Swim ${base} ft`);
    } else if (petProfile.aquatic) {
      list.push(`Swim ${base} ft (Aquatic)`);
    } else {
      list.push(`Land ${base} ft`);
    }
    if (hasClimber) list.push("Climb 25 ft");
    if (hasFlier) list.push("Fly 25 ft");
    if (hasBurrower) list.push("Burrow 5 ft");
    return list;
  }, [hasFast, hasAmphibious, petProfile.aquatic, hasClimber, hasFlier, hasBurrower]);

  const petSenses = useMemo(() => {
    const senses = ["Low-Light Vision"];
    if (selectedAbilities.includes("darkvision")) senses.push("Darkvision");
    if (selectedAbilities.includes("echolocation")) {
      senses.push("Echolocation (precise 20 ft)");
    }
    if (selectedAbilities.includes("scent")) {
      senses.push("Scent (imprecise 30 ft)");
    }
    return senses;
  }, [selectedAbilities]);

  // --- Familiar State (for Familiar feats across any class & Illusionist Familiar Image) ---
  const familiarProfile = character?.familiarProfile || {
    name: "Familiar",
    species: "Spirit Sprite",
    abilities: [],
    notes: ""
  };
  const selectedFamiliarAbilities = Array.isArray(familiarProfile.abilities)
    ? familiarProfile.abilities
    : [];
  const updateFamiliarProfile = (patch) => {
    onUpdateCharacter?.((prev) => ({
      ...prev,
      familiarProfile: {
        name: "Familiar",
        species: "Spirit Sprite",
        abilities: [],
        notes: "",
        ...(prev.familiarProfile || {}),
        ...patch
      }
    }));
  };
  const toggleFamiliarAbility = (abilityId) => {
    const exists = selectedFamiliarAbilities.includes(abilityId);
    if (exists) {
      updateFamiliarProfile({
        abilities: selectedFamiliarAbilities.filter((a) => a !== abilityId)
      });
    } else if (selectedFamiliarAbilities.length < familiarInfo.maxAbilities) {
      updateFamiliarProfile({
        abilities: [...selectedFamiliarAbilities, abilityId]
      });
    }
  };
  const familiarMaxHP =
    (selectedFamiliarAbilities.includes("tough") ? 7 : 5) * level;

  // Non-class companions from feats (excluding feats already handled by classCompanionDef or Familiar sheet)
  const extraFeatCompanions = useMemo(() => {
    if (classCompanionDef) return [];
    return buildCompanionFeats
      .filter((m) => {
        const nm = String(m?.name || "").toLowerCase();
        if (familiarInfo.hasFamiliar && nm.includes("familiar")) return false;
        // Don't show generic illusionist Image non-companion choices as pets
        if (
          classId === "illusionist" &&
          ["aurora", "element", "shield", "weapon", "familiar"].includes(nm)
        ) {
          return false;
        }
        return true;
      })
      .map((m, idx) => ({
        id: m.id || `comp-${idx}`,
        name: m.name,
        kind: "Companion",
        hp: 10 + level * 4,
        ac: 14 + level,
        summary: m.description || "Granted by active feat or class feature."
      }));
  }, [classCompanionDef, buildCompanionFeats, familiarInfo.hasFamiliar, classId, level]);

  // Summon spells (Summon Animal, Summon Fiend, Summon Giant, Animate Dead, etc.)
  const summonSpells = useMemo(
    () =>
      collectCharacterSummonSpells({
        character,
        activeClass,
        subclass,
        primarySpellSlots,
        itemGrantedSpells,
        innateSpells,
        spellsCatalog
      }),
    [
      character,
      activeClass,
      subclass,
      primarySpellSlots,
      itemGrantedSpells,
      innateSpells,
      spellsCatalog
    ]
  );

  if (
    !classCompanionDef &&
    !familiarInfo.hasFamiliar &&
    !hasPet &&
    extraFeatCompanions.length === 0 &&
    summonSpells.length === 0
  ) {
    return (
      <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/90 p-5">
        <h2 className="text-base font-bold text-white">Pets &amp; Companions</h2>
        <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs leading-relaxed text-slate-300 space-y-2">
          <p>
            Reaper Avatars, Beastmaster Beasts, Arcanist Carbuncles/Egis/Faeries,
            Viper Hunter&apos;s Companions, Dragoon Wyverns, Disciple Crafted Companions,
            Engineer Constructs, Machinist Autoturrets, Illusionist Phantasmal Companions,
            Animal Companions, Familiars, Loyal Pets, and <strong>Summon Spells</strong>{" "}
            are customized and tracked here.
          </p>
          <p className="text-amber-300/90">
            Tip: Select an enabling class/subclass or companion feat to unlock your
            companion sheet here!
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-5 rounded-xl border border-slate-800 bg-slate-900/90 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-base font-bold text-white">Pets &amp; Companions</h2>
          <p className="text-xs text-slate-400">
            Active Level {level} • Customize your Avatar, Beast, Wyvern, Construct, Familiar, Loyal Pet, or Summoned Minions
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {classCompanionDef && (
            <BuffBadge label={classCompanionDef.title} type="feat" />
          )}
          {familiarInfo.hasFamiliar && (
            <BuffBadge
              label={`Familiar (${familiarInfo.maxAbilities} Abilities)`}
              type="feat"
            />
          )}
          {hasPet && <BuffBadge label="General Feat: Pet" type="feat" />}
          {summonSpells.length > 0 && (
            <BuffBadge
              label={`Summon Spells (${summonSpells.length})`}
              type="item"
            />
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SUMMON SPELLS (CAST -> PICK CREATURE BY RANK -> STATBLOCK + SUSTAIN)  */}
      {/* ===================================================================== */}
      {summonSpells.length > 0 && (
        <SummonSpellsSection
          character={character}
          onUpdateCharacter={onUpdateCharacter}
          summonSpells={summonSpells}
        />
      )}

      {/* ===================================================================== */}
      {/* CLASS COMPANION / AVATAR / BEAST WORKSPACE                            */}
      {/* ===================================================================== */}
      {classCompanionDef && activeType && activeVariant && compStats && (
        <div className="space-y-4 rounded-xl border border-rose-500/35 bg-slate-950 p-5">
          {/* Header & Customization Controls */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-rose-300">
                {classCompanionDef.title}
              </div>
              <p className="text-xs text-slate-400">{classCompanionDef.subtitle}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setCompFeatSearch("");
                  setShowCompanionFeatPicker(true);
                }}
                className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
              >
                + Assign Companion Feat / Ability
              </button>
              <button
                type="button"
                onClick={() => setShowCustomForm((p) => !p)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-400"
              >
                {showCustomForm ? "Cancel Custom" : "+ Custom Ability"}
              </button>
            </div>
          </div>

          {/* Reaper 3-Way Combat State Bar */}
          {isReaperSharedHp && (
            <ReaperCombatBar
              character={character}
              activeClass={activeClass}
              subclass={subclass}
              onUpdateCharacter={(patch) =>
                onUpdateCharacter?.((prev) =>
                  typeof patch === "function" ? patch(prev) : { ...prev, ...patch }
                )
              }
            />
          )}

          {isReaperSharedHp && reaperState === "enshrouded" && (
            <div className="rounded-xl border border-rose-500/45 bg-rose-950/25 px-3.5 py-2.5 text-xs text-rose-100">
              <div className="flex flex-wrap items-center gap-2 font-bold">
                <span className="rounded border border-rose-400/50 bg-rose-500/20 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-rose-100">
                  Enshrouded Active
                </span>
                <span>You and your Avatar are one being (cannot Act Together • Hunter&apos;s Shroud Active)</span>
              </div>
              <p className="mt-1 text-[11px] text-rose-200/90">
                Your <strong>Quickened (Strike only)</strong>, <strong>Greater Darkvision</strong>,{" "}
                <strong>Immunity to {reaperAvatarInfo?.element || "Avatar Element"}</strong>,{" "}
                <strong>Avatar Unarmed Strikes (+1 die size)</strong>, <strong>Avatar Abilities</strong>,{" "}
                <strong>Adaptations</strong>, and <strong>Athletics / Acrobatics / Intimidation</strong>{" "}
                bonuses are automatically applied across your Offense, Defense, and Skills tabs.
              </p>
            </div>
          )}

          {/* Companion Identity & Type/Variant Pickers */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Companion Name
              </label>
              <input
                type="text"
                placeholder={activeType.name}
                value={classCompanionState.name || ""}
                onChange={(e) => updateClassCompanion({ name: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-bold text-amber-300 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {classCompanionDef.typeLabel || "Type"}
              </label>
              <select
                value={activeType.id}
                onChange={(e) => {
                  const nextType = classCompanionDef.types.find(
                    (t) => t.id === e.target.value
                  );
                  updateClassCompanion({
                    typeId: e.target.value,
                    variantId: nextType?.variants?.[0]?.id || ""
                  });
                }}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white focus:border-amber-400 focus:outline-none"
              >
                {classCompanionDef.types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {classCompanionDef.variantLabel || "Form"}
              </label>
              <select
                value={activeVariant.id}
                onChange={(e) => updateClassCompanion({ variantId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white focus:border-amber-400 focus:outline-none"
              >
                {activeType.variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>

            {activeType.hasElementChoice ? (
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Elemental Affinity
                </label>
                <select
                  value={classCompanionState.element || "Fire"}
                  onChange={(e) =>
                    updateClassCompanion({ element: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-amber-200 focus:border-amber-400 focus:outline-none"
                >
                  {ELEMENT_CHOICES.map((el) => (
                    <option key={el} value={el}>
                      {el}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  Size, Reach &amp; Tradition
                </div>
                <div className="mt-0.5 text-xs font-semibold text-sky-300">
                  {isReaperSharedHp && reaperOwnedFeats.has("towering avatar")
                    ? "Huge (15 ft reach)"
                    : isReaperSharedHp && reaperOwnedFeats.has("hulking avatar")
                    ? "Large (10 ft reach)"
                    : activeType.size}{" "}
                  • {activeType.tradition || "None"}
                </div>
              </div>
            )}
          </div>

          {/* Companion Traits */}
          {Array.isArray(activeType.traits) && activeType.traits.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <TraitList
                traits={[
                  ...activeType.traits,
                  ...(activeType.hasElementChoice
                    ? [classCompanionState.element || "Fire"]
                    : [])
                ]}
                size="xs"
              />
              {isReaperSharedHp && activeType.hasElementChoice && (
                <span className="rounded border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[10px] font-bold text-sky-200">
                  Size:{" "}
                  {reaperOwnedFeats.has("towering avatar")
                    ? "Huge (15 ft reach)"
                    : reaperOwnedFeats.has("hulking avatar")
                    ? "Large (10 ft reach)"
                    : `${activeType.size} (5 ft reach)`}
                </span>
              )}
            </div>
          )}

          {/* Reaper Shared HP Live Visual Bar & Quick Combat Controls */}
          {isReaperSharedHp && (
            <div className="space-y-2.5 rounded-xl border border-rose-500/35 bg-slate-950/90 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-rose-300">
                    Shared HP (Synced with Reaper)
                  </span>
                  <span className="font-mono text-base font-extrabold text-white">
                    {syncedCurrentHp} / {syncedMaxHp}
                  </span>
                  {syncedTempHp > 0 && (
                    <span className="rounded border border-sky-400/40 bg-sky-500/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-sky-300">
                      +{syncedTempHp} Temp
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setSharedHpAction(sharedHpAction === "damage" ? null : "damage");
                      setSharedHpInput("");
                    }}
                    className={`rounded-lg border px-2.5 py-1 font-bold transition ${
                      sharedHpAction === "damage"
                        ? "border-rose-400 bg-rose-500 text-white"
                        : "border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                    }`}
                  >
                    Damage
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSharedHpAction(sharedHpAction === "heal" ? null : "heal");
                      setSharedHpInput("");
                    }}
                    className={`rounded-lg border px-2.5 py-1 font-bold transition ${
                      sharedHpAction === "heal"
                        ? "border-emerald-400 bg-emerald-500 text-slate-950"
                        : "border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                    }`}
                  >
                    Heal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSharedHpAction(sharedHpAction === "temp" ? null : "temp");
                      setSharedHpInput("");
                    }}
                    className={`rounded-lg border px-2.5 py-1 font-bold transition ${
                      sharedHpAction === "temp"
                        ? "border-sky-400 bg-sky-500 text-slate-950"
                        : "border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
                    }`}
                  >
                    Temp HP
                  </button>
                </div>
              </div>

              {/* Visual HP Bar with left-to-right Temp HP blue overlay */}
              {(() => {
                const hpPct =
                  syncedMaxHp > 0
                    ? Math.max(0, Math.min(100, (syncedCurrentHp / syncedMaxHp) * 100))
                    : 0;
                const tempPct =
                  syncedMaxHp > 0 && syncedTempHp > 0
                    ? Math.max(0, Math.min(100, (syncedTempHp / syncedMaxHp) * 100))
                    : 0;
                const hpColor =
                  hpPct <= 25
                    ? "bg-rose-500"
                    : hpPct <= 50
                    ? "bg-amber-400"
                    : "bg-emerald-500";
                return (
                  <div className="relative h-3 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full transition-all duration-300 ${hpColor}`}
                      style={{ width: `${hpPct}%` }}
                    />
                    {tempPct > 0 && (
                      <div
                        className="absolute inset-y-0 left-0 bg-sky-400/90 transition-all duration-300"
                        style={{ width: `${tempPct}%` }}
                      />
                    )}
                  </div>
                );
              })()}

              {/* Inline Numeric Input for Damage / Heal / Temp HP */}
              {sharedHpAction && (
                <form
                  onSubmit={applySharedHpSubmit}
                  className="flex flex-wrap items-center gap-2 pt-1 text-xs"
                >
                  <span className="font-bold capitalize text-slate-300">
                    {sharedHpAction === "temp"
                      ? "Set Temp HP:"
                      : sharedHpAction === "heal"
                      ? "Heal Amount:"
                      : "Damage Amount:"}
                  </span>
                  <input
                    type="number"
                    min="1"
                    autoFocus
                    value={sharedHpInput}
                    onChange={(e) => setSharedHpInput(e.target.value)}
                    placeholder="Enter number..."
                    className="w-28 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-xs font-bold text-white focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-amber-500 px-3 py-1 font-extrabold text-slate-950 hover:bg-amber-400"
                  >
                    Apply
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSharedHpAction(null);
                      setSharedHpInput("");
                    }}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-semibold text-slate-300 hover:text-white"
                  >
                    Cancel
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Combat Stat Strip + Ability Modifiers */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                AC {isReaperSharedHp ? `(${["U", "T", "E", "M", "L"][compStats.acRankNum] || "T"})` : ""}
              </div>
              <div className="mt-0.5 font-mono text-xl font-extrabold text-amber-300">
                {compStats.ac}
              </div>
              <div className="text-[10px] text-slate-400">
                Item +{effectiveVariant.acBonus} (Dex Cap +{effectiveVariant.dexCap})
                {compStats.armorPotency > 0 ? ` • Rune +${compStats.armorPotency}` : ""}
              </div>
            </div>

            {!isReaperSharedHp ? (
              <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  Max HP
                </div>
                <div className="mt-0.5 font-mono text-xl font-extrabold text-white">
                  {compStats.maxHp}
                </div>
                <div className="text-[10px] text-slate-400">
                  6 + ({6 + effectiveVariant.con}×Lv)
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-rose-500/30 bg-slate-900/70 p-3">
                <div className="text-[10px] font-bold uppercase text-rose-300">
                  Shared HP &amp; Class DC
                </div>
                <div className="mt-0.5 font-mono text-xl font-extrabold text-white">
                  {syncedCurrentHp} / {syncedMaxHp}
                </div>
                <div className="text-[10px] text-slate-400">
                  Synced HP • Reaper DC {compStats.classDC}
                </div>
              </div>
            )}

            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Saves (F / R / W)
              </div>
              <div className="mt-1 font-mono text-sm font-extrabold text-sky-300">
                {formatSigned(compStats.fort)} / {formatSigned(compStats.ref)} /{" "}
                {formatSigned(compStats.will)}
              </div>
              {isReaperSharedHp && (
                <div className="mt-1 flex flex-wrap gap-1 text-[9px] font-bold">
                  {compStats.fortSuccessToCrit && (
                    <span className="rounded bg-emerald-500/20 px-1 py-0.5 text-emerald-300">
                      Fort S→C
                    </span>
                  )}
                  {compStats.willSuccessToCrit && (
                    <span className="rounded bg-emerald-500/20 px-1 py-0.5 text-emerald-300">
                      Will S→C
                    </span>
                  )}
                  {compStats.resilientBonus > 0 && (
                    <span className="rounded bg-amber-500/15 px-1 py-0.5 text-amber-200">
                      Resilient +{compStats.resilientBonus}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Speed &amp; Senses
              </div>
              <div className="mt-0.5 text-xs font-bold text-white">
                {activeType.speed}
                {isReaperSharedHp && reaperOwnedFeats.has("fly high")
                  ? ` • Fly (${reaperState === "enshrouded" ? "+30 ft" : reaperState === "shrouded" ? "+15 ft" : "Land"})`
                  : isReaperSharedHp && reaperOwnedFeats.has("airborne hunter")
                  ? " • Fly Speed (Airborne Hunter)"
                  : ""}
              </div>
              <div className="text-[10px] text-slate-400">
                {activeType.senses}
                {isReaperSharedHp && level >= 3 ? " • Shared (Eyes of the Avatar)" : ""}
                {isReaperSharedHp && reaperOwnedFeats.has("vigilant hunters")
                  ? " • +2 Perception & See Invisible"
                  : ""}
              </div>
            </div>
          </div>

          {/* Reaper Avatar Resistances Strip (Primordial Heart / Dual Heart / Avatar's Blessing / Primordial Shell) */}
          {isReaperSharedHp && (() => {
            const avRes = [];
            const halfLvl = Math.max(1, Math.floor(level / 2));
            const hasBlessing = reaperOwnedFeats.has("avatar's blessing");
            const avEl = reaperAvatarInfo?.element || "Shadow";
            if (reaperOwnedFeats.has("primordial heart")) {
              avRes.push({
                label: `${avEl} ${hasBlessing ? level : halfLvl}`,
                source: hasBlessing ? "Primordial Heart + Avatar's Blessing" : "Primordial Heart"
              });
            }
            const dualSub = getReaperFeatSubChoice(character, "dual heart");
            if (reaperOwnedFeats.has("dual heart") && dualSub?.chosenElement?.name) {
              avRes.push({
                label: `${dualSub.chosenElement.name} ${hasBlessing ? level : halfLvl}`,
                source: hasBlessing ? "Dual Heart + Avatar's Blessing" : "Dual Heart"
              });
            }
            if (reaperOwnedFeats.has("primordial shell")) {
              const avCon = Math.max(1, Number(effectiveVariant?.con ?? 2));
              avRes.push({
                label: `Physical ${avCon}`,
                source: `Primordial Shell (Avatar CON +${avCon})`
              });
            }
            if (avRes.length === 0) return null;
            return (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-950/20 px-3 py-2 text-xs">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                  Avatar Resistances:
                </span>
                {avRes.map((r, i) => (
                  <span
                    key={i}
                    title={r.source}
                    className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-100"
                  >
                    {r.label}{" "}
                    <span className="font-normal text-emerald-300/90">({r.source})</span>
                  </span>
                ))}
              </div>
            );
          })()}

          {/* Wyvern Breath Weapon Live Tracker (Reaper Wyvern Avatar) */}
          {isReaperSharedHp && activeType.id === "wyvern" && (() => {
            const breathDice = Math.max(1, Math.ceil(level / 2));
            const dualSub = getReaperFeatSubChoice(character, "dual heart");
            const dualEl = dualSub?.chosenElement?.name || null;
            const useDualEl = Boolean(
              dualEl && classCompanionState.breathUseDualElement
            );
            const activeBreathEl = useDualEl
              ? dualEl
              : classCompanionState.element || "Fire";
            const breathArea = classCompanionState.breathArea || "30-foot cone";
            return (
              <div className="space-y-2 rounded-xl border border-amber-500/35 bg-amber-950/15 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                      Wyvern Breath Weapon
                    </span>
                    <ActionGlyph cost="2" />
                    <span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono text-xs font-extrabold text-amber-100">
                      {breathDice}d6 {activeBreathEl}
                    </span>
                    <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-sky-300">
                      Basic Reflex DC {compStats.classDC}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={breathArea}
                      onChange={(e) =>
                        updateClassCompanion({ breathArea: e.target.value })
                      }
                      aria-label="Wyvern Breath Weapon Area"
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white focus:border-amber-400 focus:outline-none"
                    >
                      <option value="30-foot cone">30-foot cone</option>
                      <option value="60-foot line">60-foot line</option>
                      <option value="10-foot burst within 30 ft">
                        10-foot burst (within 30 ft)
                      </option>
                    </select>
                    {dualEl && (
                      <button
                        type="button"
                        onClick={() =>
                          updateClassCompanion({
                            breathUseDualElement: !useDualEl
                          })
                        }
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                          useDualEl
                            ? "border-violet-400 bg-violet-500/25 text-violet-100"
                            : "border-slate-700 bg-slate-900 text-slate-300 hover:border-violet-400"
                        }`}
                      >
                        {useDualEl
                          ? `Dual Heart: ${dualEl}`
                          : `Switch to ${dualEl} (Dual Heart)`}
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-slate-300">
                  Recharges in 1d4 rounds • Scales +1d6 every 2 levels ({breathDice}d6 at Lv {level}). Area: <strong>{breathArea}</strong>.
                </p>
              </div>
            );
          })()}

          {/* Interactive Strike Attack Selector + Multiple Attack Penalty (MAP) */}
          {selectedAttack && (() => {
            const strikeAtk =
              selectedAttack.overrideTotalAtk !== undefined
                ? selectedAttack.overrideTotalAtk
                : selectedAttack.statMod +
                  compStats.prof +
                  (compStats.weaponPotency || 0);
            const isMasterCoop =
              isCooperationPath && level >= 17 && (compStats.atkRankNum || 1) >= 3;
            const mapStep = selectedAttack.isAgile
              ? isMasterCoop
                ? 1
                : isCooperationPath
                ? 2
                : 4
              : isMasterCoop
              ? 2
              : isCooperationPath
              ? 3
              : 5;
            const secondAtk = strikeAtk - mapStep;
            const thirdAtk = strikeAtk - mapStep * 2;

            return (
              <div className="space-y-2.5 rounded-xl border border-emerald-500/30 bg-slate-900/80 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-[200px] flex-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                      Strike Attack (Select Attack Type)
                    </label>
                    <select
                      value={selectedAttack.id}
                      onChange={(e) =>
                        updateClassCompanion({ selectedAttackId: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-white focus:border-emerald-400 focus:outline-none"
                    >
                      {companionAttacks.map((atk) => (
                        <option key={atk.id} value={atk.id}>
                          {atk.name} ({atk.damageType}) — {atk.diceLabel}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Live 1st / 2nd / 3rd+ MAP Strip */}
                  <div className="flex flex-wrap items-center gap-2 font-mono">
                    <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-center">
                      <div className="text-[9px] font-bold uppercase text-emerald-300">
                        1st Strike
                      </div>
                      <div className="text-sm font-extrabold text-white">
                        {formatSigned(strikeAtk)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-center">
                      <div className="text-[9px] font-bold uppercase text-amber-300">
                        2nd (-{mapStep})
                      </div>
                      <div className="text-sm font-extrabold text-amber-200">
                        {formatSigned(secondAtk)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-center">
                      <div className="text-[9px] font-bold uppercase text-rose-300">
                        3rd+ (-{mapStep * 2})
                      </div>
                      <div className="text-sm font-extrabold text-rose-200">
                        {formatSigned(thirdAtk)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-bold uppercase text-slate-400">
                      Damage:
                    </span>
                    <span className="rounded bg-slate-950 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                      {selectedAttack.diceLabel}
                    </span>
                    {compStats.wepSpecBonus > 0 && (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                        Incl. +{compStats.wepSpecBonus} Spec
                      </span>
                    )}
                    {compStats.weaponPotency > 0 && (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                        Shared +{compStats.weaponPotency} Rune
                      </span>
                    )}
                    <TraitList traits={selectedAttack.traits} size="xs" />
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {selectedAttack.isAgile ? "Agile MAP" : "Standard MAP"}
                    {isMasterCoop
                      ? " • Cooperation Masterful Hunter (-2 / -1 agile)"
                      : isCooperationPath
                      ? " • Cooperation Path (-3 / -2 agile)"
                      : ""}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Lv 17 Bond of Blood +1 Avatar Ability Boost Picker */}
          {isReaperSharedHp && level >= 17 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/35 bg-rose-950/20 px-3 py-2">
              <div className="text-xs">
                <span className="font-bold text-rose-200">
                  Bond of Blood (Lv 17):
                </span>{" "}
                <span className="text-slate-300">
                  Choose 1 Avatar ability modifier to increase by +1
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {["str", "dex", "con", "int", "wis", "cha"].map((sk) => {
                  const isPicked = bondOfBloodStat === sk;
                  return (
                    <button
                      key={sk}
                      type="button"
                      onClick={() =>
                        updateClassCompanion({
                          bondOfBloodBoost: isPicked ? "" : sk
                        })
                      }
                      className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold uppercase transition ${
                        isPicked
                          ? "border-rose-400 bg-rose-500/30 text-white"
                          : "border-slate-700 bg-slate-900 text-slate-400 hover:border-rose-400/60 hover:text-slate-200"
                      }`}
                    >
                      {sk} {isPicked ? "+1" : ""}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 6 Companion Attributes */}
          <div className="grid grid-cols-6 gap-2">
            {[
              ["STR", effectiveVariant.str, "str"],
              ["DEX", effectiveVariant.dex, "dex"],
              ["CON", effectiveVariant.con, "con"],
              ["INT", effectiveVariant.int, "int"],
              ["WIS", effectiveVariant.wis, "wis"],
              ["CHA", effectiveVariant.cha, "cha"]
            ].map(([lbl, val, statKey]) => {
              const isBoosted = bondOfBloodStat === statKey;
              return (
                <div
                  key={lbl}
                  className={`rounded-lg border p-2 text-center ${
                    isBoosted
                      ? "border-rose-400/60 bg-rose-950/25"
                      : "border-slate-800 bg-slate-900/60"
                  }`}
                >
                  <div className="text-[10px] font-bold text-slate-400">
                    {lbl}
                    {isBoosted && (
                      <span className="ml-0.5 text-rose-300">↑</span>
                    )}
                  </div>
                  <div className="font-mono text-sm font-extrabold text-amber-300">
                    {formatSigned(val)}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Trained Skills + Shared Perception + Dual Studies + Skilled Avatar */}
          <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400">
                  Trained Skills:{" "}
                </span>
                <span className="font-semibold text-white">
                  {(activeType.skills || []).join(", ") || "Athletics, Acrobatics"}
                </span>
              </div>
              {isReaperSharedHp && compStats.perceptionTotal !== null && (
                <span className="rounded border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 font-mono text-[11px] font-bold text-sky-200">
                  Shared Perception: {formatSigned(compStats.perceptionTotal)} ({compStats.perceptionRankLabel})
                </span>
              )}
            </div>

            {isReaperSharedHp && (() => {
              const dualStudiesSub = getReaperFeatSubChoice(character, "dual studies");
              const avDualSkill = dualStudiesSub?.avatarSkill?.name || null;
              if (!avDualSkill) return null;
              const avDualRank = level >= 7 ? "Expert" : "Trained";
              const avDualProf = level + (level >= 7 ? 4 : 2);
              return (
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-2">
                  <span className="rounded border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 text-[11px] font-bold text-violet-200">
                    Dual Studies (Avatar): {avDualSkill} — {avDualRank} (Prof +{avDualProf})
                  </span>
                </div>
              );
            })()}

            {isReaperSharedHp && reaperOwnedFeats.has("skilled avatar") && (() => {
              const savedSkilled = classCompanionState.skilledAvatarFeats || {};
              const slots = [
                { key: "lv1", label: "Lv 1 Skill Feat", maxLvl: 1 },
                { key: "lv2", label: "Lv 2 (or lower) Skill Feat", maxLvl: 2 },
                ...(level >= 7
                  ? [{ key: "lv7", label: "Lv 7 (or lower) Skill Feat", maxLvl: 7 }]
                  : [])
              ];
              return (
                <div className="space-y-2 border-t border-slate-800/80 pt-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Skilled Avatar — Avatar Skill Feats
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {slots.map((sl) => {
                      const opts = (skillFeatsData || [])
                        .filter((f) => (Number(f.level) || 1) <= sl.maxLvl)
                        .sort((a, b) => (a.level || 1) - (b.level || 1) || a.name.localeCompare(b.name));
                      return (
                        <div key={sl.key}>
                          <label className="block text-[10px] font-semibold text-slate-400">
                            {sl.label}
                          </label>
                          <select
                            value={savedSkilled[sl.key] || ""}
                            onChange={(e) =>
                              updateClassCompanion({
                                skilledAvatarFeats: {
                                  ...savedSkilled,
                                  [sl.key]: e.target.value
                                }
                              })
                            }
                            className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] font-semibold text-white focus:border-amber-400 focus:outline-none"
                          >
                            <option value="">-- Choose Skill Feat --</option>
                            {opts.map((sf) => (
                              <option key={sf.id} value={sf.name}>
                                {sf.name} (Lv {sf.level || 1})
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Custom Ability Form */}
          {showCustomForm && (
            <form
              onSubmit={handleAddCustomAbility}
              className="space-y-2.5 rounded-xl border border-amber-500/40 bg-slate-900/80 p-3.5"
            >
              <div className="text-xs font-bold text-amber-300">
                Add Custom Companion Ability / Feat
              </div>
              <input
                type="text"
                value={customAbilityName}
                onChange={(e) => setCustomAbilityName(e.target.value)}
                placeholder="Ability name (e.g., Mature Companion, Glide, Specialized Trick)..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
              />
              <textarea
                rows={2}
                value={customAbilityDesc}
                onChange={(e) => setCustomAbilityDesc(e.target.value)}
                placeholder="Rules text or notes..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30"
                >
                  Save Ability
                </button>
              </div>
            </form>
          )}

          {/* Core Type Abilities (Auto-unlocked by Level) */}
          <div className="space-y-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
              {activeType.name} Abilities
            </div>
            <div className="space-y-2">
              {(activeType.abilities || []).map((ab) => {
                const unlocked = level >= (ab.level || 1);
                const abKey = `type-${activeType.id}-${ab.name}`;
                const isOpen = expandedAbilityId === abKey;
                return (
                  <div
                    key={abKey}
                    className={`rounded-lg border p-3 transition ${
                      unlocked
                        ? "border-slate-800 bg-slate-900/80"
                        : "border-slate-800/60 bg-slate-900/35 opacity-60"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedAbilityId(isOpen ? null : abKey)}
                      className="flex w-full items-center justify-between gap-2 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                          Lv {ab.level || 1}
                        </span>
                        <span className="text-sm font-bold text-white">
                          {ab.name}
                        </span>
                        {ab.actionCost && ab.actionCost !== "passive" && (
                          <ActionGlyph cost={ab.actionCost} />
                        )}
                        {!unlocked && (
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                            Unlocks at Lv {ab.level}
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-slate-400">
                        {isOpen ? "Hide" : "Details"}
                      </span>
                    </button>
                    {isOpen && (
                      <p className="mt-2 border-t border-slate-800 pt-2 text-xs leading-relaxed text-slate-300 whitespace-pre-line">
                        {ab.description}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Companion & Tandem Actions (Actions affecting your pet or both you and your pet) */}
          {grantedCompanionActions.length > 0 && (
            <div className="space-y-2 border-t border-slate-800 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                  Companion &amp; Tandem Actions ({grantedCompanionActions.length})
                </span>
                <span className="text-[10px] text-slate-400">
                  Actions for your {classCompanionDef.title.toLowerCase()} or shared between you both
                </span>
              </div>
              <div className="space-y-1.5">
                {grantedCompanionActions.map((act) => {
                  const key = `pet-act-${act.id}`;
                  const isOpen = expandedAbilityId === key;
                  return (
                    <div
                      key={key}
                      className="rounded-lg border border-amber-500/35 bg-slate-900/85 p-3"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedAbilityId(isOpen ? null : key)}
                        className="flex w-full items-center justify-between gap-2 text-left"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                            Lv {act.level ?? 1}
                          </span>
                          <span className="text-sm font-bold text-white">
                            {act.name}
                          </span>
                          <ActionGlyph cost={act.actionCost} />
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                            {act.sourceName || act.source}
                          </span>
                        </div>
                        <span className="shrink-0 text-xs text-slate-400">
                          {isOpen ? "Hide" : "Rules"}
                        </span>
                      </button>
                      {isOpen && (
                        <div className="mt-2.5 space-y-2 border-t border-slate-800 pt-2.5">
                          {Array.isArray(act.traits) && act.traits.length > 0 && (
                            <TraitList traits={act.traits} size="xs" />
                          )}
                          <FormattedRulesText text={act.description} compact />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Assigned Companion Feats, Build Companion Feats & Granted Companion Passives */}
          <div className="space-y-2 border-t border-slate-800 pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
                Companion Feats &amp; Features (
                {assignedCompanionFeats.length +
                  buildCompanionFeats.length +
                  grantedCompanionPassives.length}
                )
              </span>
            </div>

            {assignedCompanionFeats.length === 0 &&
            buildCompanionFeats.length === 0 &&
            grantedCompanionPassives.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-800 bg-slate-900/40 p-3 text-center text-xs text-slate-500">
                No companion feats assigned yet. Click{" "}
                <strong>+ Assign Companion Feat / Ability</strong> above to customize
                your {classCompanionDef.title.toLowerCase()}.
              </div>
            ) : (
              <div className="space-y-2">
                {assignedCompanionFeats.map((feat) => {
                  const key = `assigned-${feat.id}`;
                  const isOpen = expandedAbilityId === key;
                  return (
                    <div
                      key={key}
                      className="rounded-lg border border-sky-500/30 bg-slate-900/80 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedAbilityId(isOpen ? null : key)
                          }
                          className="flex flex-1 flex-wrap items-center gap-2 text-left"
                        >
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                            Lv {feat.level ?? 1}
                          </span>
                          <span className="text-sm font-bold text-white">
                            {feat.name}
                          </span>
                          {feat.actionCost && feat.actionCost !== "passive" && (
                            <ActionGlyph cost={feat.actionCost} />
                          )}
                          <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200">
                            Assigned on Pets
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleAssignCompanionFeat(feat)}
                          className="rounded border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/20"
                        >
                          Remove
                        </button>
                      </div>
                      {isOpen && (
                        <div className="mt-2 space-y-1.5 border-t border-slate-800 pt-2">
                          {feat.traits?.length > 0 && (
                            <TraitList traits={feat.traits} size="xs" />
                          )}
                          <FormattedRulesText text={feat.description} compact />
                        </div>
                      )}
                    </div>
                  );
                })}

                {buildCompanionFeats.map((feat) => {
                  const key = `build-${feat.id}`;
                  const isOpen = expandedAbilityId === key;
                  return (
                    <div
                      key={key}
                      className="rounded-lg border border-emerald-500/30 bg-slate-900/80 p-3"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedAbilityId(isOpen ? null : key)}
                        className="flex w-full items-center justify-between gap-2 text-left"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                            Lv {feat.level ?? 1}
                          </span>
                          <span className="text-sm font-bold text-white">
                            {feat.name}
                          </span>
                          {feat.actionCost && feat.actionCost !== "passive" && (
                            <ActionGlyph cost={feat.actionCost} />
                          )}
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-200">
                            From Build
                          </span>
                        </div>
                        <span className="text-xs text-slate-400">
                          {isOpen ? "Hide" : "Details"}
                        </span>
                      </button>
                      {isOpen && (
                        <div className="mt-2 space-y-1.5 border-t border-slate-800 pt-2">
                          {feat.traits?.length > 0 && (
                            <TraitList traits={feat.traits} size="xs" />
                          )}
                          <FormattedRulesText text={feat.description} compact />
                        </div>
                      )}
                    </div>
                  );
                })}

                {grantedCompanionPassives.map((feat) => {
                  const key = `granted-pet-${feat.id}`;
                  const isOpen = expandedAbilityId === key;
                  return (
                    <div
                      key={key}
                      className="rounded-lg border border-fuchsia-500/25 bg-slate-900/80 p-3"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedAbilityId(isOpen ? null : key)}
                        className="flex w-full items-center justify-between gap-2 text-left"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                            Lv {feat.level ?? 1}
                          </span>
                          <span className="text-sm font-bold text-white">
                            {feat.name}
                          </span>
                          <span className="rounded bg-fuchsia-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-fuchsia-200">
                            Class Feature
                          </span>
                        </div>
                        <span className="text-xs text-slate-400">
                          {isOpen ? "Hide" : "Rules"}
                        </span>
                      </button>
                      {isOpen && (
                        <div className="mt-2 space-y-1.5 border-t border-slate-800 pt-2">
                          {feat.traits?.length > 0 && (
                            <TraitList traits={feat.traits} size="xs" />
                          )}
                          <FormattedRulesText text={feat.description} compact />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Companion Notes */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Appearance, Tactics &amp; Companion Notes
            </label>
            <textarea
              rows={2}
              value={classCompanionState.notes || ""}
              onChange={(e) => updateClassCompanion({ notes: e.target.value })}
              placeholder="Describe your companion's appearance, Bestiary entries, equipped companion items, or battle tactics..."
              className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-900 p-2.5 text-xs text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* LOYAL PET SHEET (from Pet General Feat)                               */}
      {/* ===================================================================== */}
      {hasPet && (
        <div className="space-y-4 rounded-xl border border-emerald-500/40 bg-slate-950 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400">
                  Pet Name
                </label>
                <input
                  type="text"
                  value={petProfile.name || ""}
                  onChange={(e) => updatePetProfile({ name: e.target.value })}
                  className="mt-0.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm font-bold text-amber-300 focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400">
                  Animal Type
                </label>
                <input
                  type="text"
                  value={petProfile.species || ""}
                  onChange={(e) => updatePetProfile({ species: e.target.value })}
                  placeholder="Cat, Owl, Chocobo Chick..."
                  className="mt-0.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold text-sky-300">
                Tiny • Minion • Lv {level}
              </span>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200">
                <input
                  type="checkbox"
                  checked={Boolean(petProfile.aquatic)}
                  onChange={(e) =>
                    updatePetProfile({ aquatic: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-950 text-sky-400"
                />
                <span>Aquatic</span>
              </label>
            </div>
          </div>

          {/* Core Pet Stat Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => setShowPetHpMath(true)}
              title="Click to view Pet Max HP breakdown"
              className={`group rounded-lg border p-3 text-left transition ${
                hasTough
                  ? "border-emerald-500/50 bg-emerald-500/10 hover:border-emerald-400"
                  : "border-slate-800 bg-slate-900/70 hover:border-amber-400/70"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase text-slate-400">
                  Max HP
                </span>
                <span className="text-[9px] font-bold uppercase text-amber-400/80 opacity-0 transition group-hover:opacity-100">
                  Math
                </span>
              </div>
              <div
                className={`mt-1 font-mono text-xl font-extrabold ${
                  hasTough ? "text-emerald-300" : "text-white"
                }`}
              >
                {petMaxHP}
              </div>
              {hasTough && (
                <div className="mt-1">
                  <BuffBadge label="Tough (+2/Lv)" type="feat" />
                </div>
              )}
            </button>

            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                AC &amp; Saves
              </div>
              <div className="mt-1 text-xs font-bold text-sky-300">
                Uses Master&apos;s AC &amp; Saves
              </div>
              <div className="mt-0.5 text-[10px] text-slate-400">
                Before circumstance/status mods
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Perc / Acrob / Stealth
              </div>
              <div className="mt-1 font-mono text-xl font-extrabold text-amber-300">
                {formatSigned(3 + level)}
              </div>
              <div className="text-[10px] text-slate-400">3 + Level ({level})</div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Other Skills
              </div>
              <div className="mt-1 font-mono text-xl font-extrabold text-slate-100">
                {formatSigned(level)}
              </div>
              <div className="text-[10px] text-slate-400">Equal to Level</div>
            </div>
          </div>

          {/* Speeds & Senses */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-xs">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Speeds
              </div>
              <div className="mt-1 font-semibold text-white">
                {petSpeeds.join(" • ")}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-xs">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Senses
              </div>
              <div className="mt-1 font-semibold text-white">
                {petSenses.join(" • ")}
              </div>
            </div>
          </div>

          {/* Pet Abilities Picker (Choose 2) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                Pet Abilities ({selectedAbilities.length} / 2 Selected)
              </span>
              <span className="text-[11px] text-slate-400">
                Select up to 2 abilities for your pet
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {PET_ABILITIES.map((ab) => {
                const picked = selectedAbilities.includes(ab.id);
                const disabled = !picked && selectedAbilities.length >= 2;
                return (
                  <button
                    key={ab.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => togglePetAbility(ab.id)}
                    className={`rounded-lg border p-2.5 text-left transition ${
                      picked
                        ? "border-emerald-400 bg-emerald-500/15"
                        : disabled
                        ? "cursor-not-allowed border-slate-800 bg-slate-900/40 opacity-45"
                        : "border-slate-800 bg-slate-900/70 hover:border-slate-600"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">
                        {ab.name}
                      </span>
                      {picked && (
                        <span className="rounded bg-emerald-500/30 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                      {ab.summary}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Familiar Sheet (PF2E / FF2E Familiar Feats & Illusionist Familiar Image) */}
      {familiarInfo.hasFamiliar && (
        <div className="space-y-4 rounded-xl border border-violet-500/40 bg-slate-950 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-extrabold text-violet-300">
                  {familiarProfile.name || "Familiar"}
                </h3>
                <span className="rounded border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-violet-200">
                  Tiny Minion • Familiar
                </span>
                <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                  {familiarInfo.sourceLabel}
                </span>
                {Object.values(character?.selectedFeats || {}).some(
                  (f) => f && /improved\s+familiar/i.test(String(f.name || ""))
                ) && (
                  <span
                    title="Improved Familiar: Specific familiar ability requirement is reduced by 2"
                    className="rounded border border-amber-500/45 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200"
                  >
                    Improved Familiar (Specific Cost −2)
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Uses your Spellcasting / Class DC &amp; defenses • Command 1 action to give your Familiar 2 actions.
              </p>
            </div>
            <span className="rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 font-mono text-xs font-bold text-violet-200">
              {selectedFamiliarAbilities.length} / {familiarInfo.maxAbilities} Abilities
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase text-slate-400">
                Familiar Name
              </label>
              <input
                type="text"
                value={familiarProfile.name || ""}
                onChange={(e) => updateFamiliarProfile({ name: e.target.value })}
                placeholder="e.g., Carbuncle Wisp, Baby Moogle, Imp..."
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-violet-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase text-slate-400">
                Species / Form
              </label>
              <input
                type="text"
                value={familiarProfile.species || ""}
                onChange={(e) => updateFamiliarProfile({ species: e.target.value })}
                placeholder="e.g., Owl, Cat, Dragonet, Clockwork Sprite..."
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-violet-400 focus:outline-none"
              />
            </div>
          </div>

          {/* Familiar Core Stats */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">Max HP</div>
              <div className="mt-1 font-mono text-xl font-extrabold text-emerald-300">
                {familiarMaxHP} HP
              </div>
              <div className="text-[10px] text-slate-400">
                {selectedFamiliarAbilities.includes("tough") ? "7" : "5"} × Level ({level})
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                AC &amp; Saves
              </div>
              <div className="mt-1 text-xs font-extrabold text-white">
                Equals Yours
              </div>
              <div className="text-[10px] text-slate-400">
                Without item/status/circ.
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Perc / Acrob / Stealth
              </div>
              <div className="mt-1 font-mono text-xl font-extrabold text-amber-300">
                {formatSigned(level + 3)}
              </div>
              <div className="text-[10px] text-slate-400">Level + Spell/Key Mod</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Other Skills
              </div>
              <div className="mt-1 font-mono text-xl font-extrabold text-slate-100">
                {formatSigned(level)}
              </div>
              <div className="text-[10px] text-slate-400">Equal to Level</div>
            </div>
          </div>

          {/* Familiar & Master Abilities Picker */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-violet-300">
                Familiar &amp; Master Abilities ({selectedFamiliarAbilities.length} /{" "}
                {familiarInfo.maxAbilities})
              </span>
              <span className="text-[11px] text-slate-400">
                Choose daily during preparations
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {FAMILIAR_ABILITIES.map((ab) => {
                const picked = selectedFamiliarAbilities.includes(ab.id);
                const disabled =
                  !picked && selectedFamiliarAbilities.length >= familiarInfo.maxAbilities;
                return (
                  <button
                    key={ab.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => toggleFamiliarAbility(ab.id)}
                    className={`rounded-lg border p-2.5 text-left transition ${
                      picked
                        ? "border-violet-400 bg-violet-500/15"
                        : disabled
                        ? "cursor-not-allowed border-slate-800 bg-slate-900/40 opacity-45"
                        : "border-slate-800 bg-slate-900/70 hover:border-slate-600"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-white">{ab.name}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                            ab.kind === "Master"
                              ? "bg-amber-500/20 text-amber-200"
                              : "bg-sky-500/20 text-sky-200"
                          }`}
                        >
                          {ab.kind}
                        </span>
                      </div>
                      {picked && (
                        <span className="rounded bg-violet-500/30 px-1.5 py-0.5 text-[10px] font-bold text-violet-200">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                      {ab.summary}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase text-slate-400">
              Familiar Notes
            </label>
            <textarea
              rows={2}
              value={familiarProfile.notes || ""}
              onChange={(e) => updateFamiliarProfile({ notes: e.target.value })}
              placeholder="Track stored spells, focus recovery, specific familiar traits, or RP notes..."
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-violet-400 focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Extra Feat-Granted Companions (for non-companion classes with other Companion feats) */}
      {extraFeatCompanions.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {extraFeatCompanions.map((pet) => (
            <div
              key={pet.id}
              className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-base font-bold text-amber-300">
                  {pet.name}
                </span>
                <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
                  {pet.kind}
                </span>
              </div>
              <div className="flex gap-4 font-mono text-xs text-slate-300">
                <span>AC: {pet.ac}</span>
                <span>HP: {pet.hp}</span>
              </div>
              <p className="text-xs text-slate-400">{pet.summary}</p>
            </div>
          ))}
        </div>
      )}

      {/* Assign Companion Feat / Ability Modal */}
      {showCompanionFeatPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 sm:p-6">
          <div className="flex h-[84vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-800 bg-slate-950 px-6 py-4">
              <div>
                <h3 className="text-base font-extrabold text-white">
                  Assign {classCompanionDef?.title || "Companion"} Feats &amp; Abilities
                </h3>
                <p className="text-xs text-slate-400">
                  Browse companion, avatar, beast, and adaptation feats for{" "}
                  {activeClass?.name || "your class"} ({assignableClassCompanionFeats.length} available)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCompanionFeatPicker(false)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-1.5 text-xs font-bold text-slate-200 hover:border-amber-400"
              >
                Done
              </button>
            </div>

            <div className="shrink-0 border-b border-slate-800 bg-slate-950/50 px-6 py-3">
              <input
                type="text"
                placeholder="Search companion feats by name, trait, or effect..."
                value={compFeatSearch}
                onChange={(e) => setCompFeatSearch(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto px-6 py-4">
              {assignableClassCompanionFeats.map((feat) => {
                const assigned = assignedCompanionFeats.some(
                  (f) => f.id === feat.id
                );
                const overLevel = (feat.level ?? 1) > level;
                return (
                  <div
                    key={feat.id}
                    className={`rounded-xl border p-3.5 transition ${
                      assigned
                        ? "border-amber-400/60 bg-amber-500/10"
                        : "border-slate-800 bg-slate-950 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold ${
                              overLevel
                                ? "bg-slate-800 text-slate-400"
                                : "bg-amber-500/20 text-amber-300"
                            }`}
                          >
                            Lv {feat.level ?? 1}
                          </span>
                          <span className="text-sm font-bold text-white">
                            {feat.name}
                          </span>
                          {feat.actionCost && feat.actionCost !== "passive" && (
                            <ActionGlyph cost={feat.actionCost} />
                          )}
                        </div>
                        {feat.traits?.length > 0 && (
                          <TraitList traits={feat.traits} size="xs" />
                        )}
                        {feat.description && (
                          <p className="line-clamp-3 whitespace-pre-line text-xs leading-relaxed text-slate-400">
                            {feat.description}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleAssignCompanionFeat(feat)}
                        className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                          assigned
                            ? "border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                            : "border-emerald-500/40 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                        }`}
                      >
                        {assigned ? "Remove" : "+ Assign"}
                      </button>
                    </div>
                  </div>
                );
              })}

              {assignableClassCompanionFeats.length === 0 && (
                <div className="py-10 text-center text-xs text-slate-500">
                  No companion feats match your search.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <StatBreakdownModal
        isOpen={showPetHpMath}
        onClose={() => setShowPetHpMath(false)}
        title={`${petProfile.name || "Pet"} Max HP`}
        subtitle={`Active Level ${level} Pet HP Breakdown`}
        breakdown={petHpBreakdown}
        finalLabel="Final Pet Max HP"
        finalValue={`${petMaxHP} HP`}
      />
    </section>
  );
}