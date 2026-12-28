import React, { useMemo, useState } from "react";
import ActionGlyph from "./ActionGlyph";
import TraitList from "./TraitBadge";
import FormattedRulesText from "./FormattedRulesText";
import StatBreakdownModal, { BuffBadge } from "./StatBreakdownModal";
import companionsData from "../data/companions.json";
import { hasPetFeat, formatSigned } from "../engine/featEffectsEngine";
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
  const activeType = useMemo(() => {
    if (!classCompanionDef) return null;
    return (
      classCompanionDef.types.find((t) => t.id === classCompanionState.typeId) ||
      classCompanionDef.types.find((t) => t.id === defaultCompanionTypeId) ||
      classCompanionDef.types[0] ||
      null
    );
  }, [classCompanionDef, classCompanionState.typeId, defaultCompanionTypeId]);

  const activeVariant = useMemo(() => {
    if (!activeType || !Array.isArray(activeType.variants)) return null;
    return (
      activeType.variants.find((v) => v.id === classCompanionState.variantId) ||
      activeType.variants[0] ||
      null
    );
  }, [activeType, classCompanionState.variantId]);

  const updateClassCompanion = (patch) => {
    onUpdateCharacter?.((prev) => ({
      ...prev,
      classCompanion: {
        ...(prev.classCompanion || {}),
        ...patch
      }
    }));
  };

  // Class companion stats scaled cleanly to character level
  const compStats = useMemo(() => {
    if (!activeVariant) return null;
    const prof = level + (level >= 15 ? 6 : level >= 7 ? 4 : 2);
    const acProf = level + (level >= 13 ? 4 : 2);
    const cappedDex = Math.min(activeVariant.dex ?? 2, activeVariant.dexCap ?? 4);
    const ac = 10 + cappedDex + (activeVariant.acBonus ?? 1) + acProf;
    const attack = Math.max(activeVariant.str ?? 2, activeVariant.dex ?? 2) + prof;
    const maxHp = 6 + (6 + (activeVariant.con ?? 2)) * level;
    return {
      ac,
      attack,
      prof,
      maxHp,
      fort: (activeVariant.con ?? 2) + prof,
      ref: (activeVariant.dex ?? 2) + prof,
      will: (activeVariant.wis ?? 1) + prof
    };
  }, [activeVariant, level]);

  const companionAttacks = useMemo(
    () =>
      activeType && activeVariant
        ? parseCompanionAttacks(
            activeType.suggestedAttacks,
            activeType,
            activeVariant,
            level
          )
        : [],
    [activeType, activeVariant, level]
  );

  const selectedAttack = useMemo(() => {
    if (companionAttacks.length === 0) return null;
    return (
      companionAttacks.find((a) => a.id === classCompanionState.selectedAttackId) ||
      companionAttacks[0]
    );
  }, [companionAttacks, classCompanionState.selectedAttackId]);

  const isReaperSharedHp = classId === "reaper";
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
            Tip: Select an enabling class/subclass or companion feat (such as{" "}
            <strong>Reaper</strong>, <strong>Beastmaster</strong>,{" "}
            <strong>Viper (Handler / Hunter&apos;s Companion)</strong>,{" "}
            <strong>Dragoon (Sibling Contract / Call Wyvern)</strong>,{" "}
            <strong>Illusionist (Companion or Familiar Image)</strong>,{" "}
            <strong>Disciple (Craft Companion / Minion)</strong>, a{" "}
            <strong>Familiar</strong> feat, the <strong>Pet</strong> General Feat, or a{" "}
            <strong>Summon</strong> spell) to unlock your companion sheet here!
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
                  Size &amp; Tradition
                </div>
                <div className="mt-0.5 text-xs font-semibold text-sky-300">
                  {activeType.size} • {activeType.tradition || "None"}
                </div>
              </div>
            )}
          </div>

          {/* Companion Traits */}
          {Array.isArray(activeType.traits) && activeType.traits.length > 0 && (
            <TraitList
              traits={[
                ...activeType.traits,
                ...(activeType.hasElementChoice
                  ? [classCompanionState.element || "Fire"]
                  : [])
              ]}
              size="xs"
            />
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
                AC
              </div>
              <div className="mt-0.5 font-mono text-xl font-extrabold text-amber-300">
                {compStats.ac}
              </div>
              <div className="text-[10px] text-slate-400">
                Item +{activeVariant.acBonus} (Dex Cap +{activeVariant.dexCap})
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
                  6 + ({6 + activeVariant.con}×Lv)
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-rose-500/30 bg-slate-900/70 p-3">
                <div className="text-[10px] font-bold uppercase text-rose-300">
                  Shared HP
                </div>
                <div className="mt-0.5 font-mono text-xl font-extrabold text-white">
                  {syncedCurrentHp} / {syncedMaxHp}
                </div>
                <div className="text-[10px] text-slate-400">
                  Synced with character HP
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
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Speed &amp; Senses
              </div>
              <div className="mt-0.5 text-xs font-bold text-white">
                {activeType.speed}
              </div>
              <div className="text-[10px] text-slate-400">{activeType.senses}</div>
            </div>
          </div>

          {/* Interactive Strike Attack Selector + Multiple Attack Penalty (MAP) */}
          {selectedAttack && (() => {
            const strikeAtk = selectedAttack.statMod + compStats.prof;
            const mapStep = selectedAttack.isAgile
              ? isCooperationPath
                ? 3
                : 4
              : isCooperationPath
              ? 4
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
                          {atk.name} ({atk.damageType}) — {atk.isAgile ? "Agile • 1d6" : "Primary • 1d8"}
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
                    <TraitList traits={selectedAttack.traits} size="xs" />
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {selectedAttack.isAgile ? "Agile MAP" : "Standard MAP"}
                    {isCooperationPath ? " • Cooperation Path Reduced MAP" : ""}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 6 Companion Attributes */}
          <div className="grid grid-cols-6 gap-2">
            {[
              ["STR", activeVariant.str],
              ["DEX", activeVariant.dex],
              ["CON", activeVariant.con],
              ["INT", activeVariant.int],
              ["WIS", activeVariant.wis],
              ["CHA", activeVariant.cha]
            ].map(([lbl, val]) => (
              <div
                key={lbl}
                className="rounded-lg border border-slate-800 bg-slate-900/60 p-2 text-center"
              >
                <div className="text-[10px] font-bold text-slate-400">{lbl}</div>
                <div className="font-mono text-sm font-extrabold text-amber-300">
                  {formatSigned(val)}
                </div>
              </div>
            ))}
          </div>

          {/* Trained Skills */}
          <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-xs">
            <span className="text-[10px] font-bold uppercase text-slate-400">
              Trained Skills:{" "}
            </span>
            <span className="font-semibold text-white">
              {(activeType.skills || []).join(", ") || "Athletics, Acrobatics"}
            </span>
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