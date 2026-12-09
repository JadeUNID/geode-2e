import React, { useMemo, useState } from "react";
import packageJson from "../package.json";

// 1. Data imports
import ancestriesData from "./data/ancestries.json";
import classesData from "./data/classes.json";
import limitBreaksData from "./data/limitBreaks.json";
import equipmentData from "./data/equipment.json";
import backgroundsData from "./data/backgrounds.json";
import spellsData from "./data/spells.json";
import archetypesData from "./data/archetypes.json";
import generalFeatsData from "./data/generalFeats.json";
import skillFeatsData from "./data/skillFeats.json";

// 2. Rules & Math Engine imports
import { ATTRIBUTE_KEYS } from "./engine/statsEngine";
import {
  computeSpeedStats,
  computeMaxHPStats,
  computePerceptionStats,
  computeInitiativeStats,
  computeSkillRankMap,
  getAdoptedAncestryId,
  getAncestralParagonFeats
} from "./engine/featEffectsEngine";
import {
  getGrantedAbilitiesForCharacter,
  getActiveGrantedAbilities
} from "./engine/grantedAbilitiesEngine";
import {
  buildPrimarySpellSlots,
  getEligibleTraditions
} from "./engine/spellEngine";

// 3. UI Component imports
import BuildSidebar from "./components/BuildSidebar";
import PreviewAcceptModal from "./components/PreviewAcceptModal";
import StatBreakdownModal, { BuffBadge } from "./components/StatBreakdownModal";
import ActionsPage from "./components/ActionsPage";
import StartScreen from "./components/StartScreen";
import AboutTab from "./components/AboutTab";
import SetAbilitiesModal from "./components/SetAbilitiesModal";
import SkillTrainingModal from "./components/SkillTrainingModal";
import DefenseTab, { computeConditionPenalties } from "./components/DefenseTab";
import OffenseTab from "./components/OffenseTab";
import GearTab from "./components/GearTab";
import SkillsTab from "./components/SkillsTab";
import SpellsTab from "./components/SpellsTab";
import PetsTab from "./components/PetsTab";
import FeatsTab from "./components/FeatsTab";
import NotesTab from "./components/NotesTab";
import WikiTab from "./components/WikiTab";

const HOTBAR_TABS = [
  { id: "build", label: "Build" },
  { id: "about", label: "About" },
  { id: "defense", label: "Defense" },
  { id: "offense", label: "Offense" },
  { id: "gear", label: "Gear" },
  { id: "skills", label: "Skills" },
  { id: "spells", label: "Spells" },
  { id: "pets", label: "Pets" },
  { id: "feats", label: "Feats" },
  { id: "actions", label: "Actions" },
  { id: "notes", label: "Notes" },
  { id: "wiki", label: "Wiki" }
];

const ATTRIBUTE_FULL_NAMES = {
  STR: "Strength",
  DEX: "Dexterity",
  CON: "Constitution",
  INT: "Intelligence",
  WIS: "Wisdom",
  CHA: "Charisma"
};

const CATALOG_WEAPONS = (equipmentData.weapons || []).map((w) => ({
  ...w,
  priceGil: w.priceGil ?? (w.priceGp ? w.priceGp * 10 : 10),
  pbGroup: w.pbGroup || "Gear",
  pbSubcategory: w.pbSubcategory || "Weapons"
}));

const CATALOG_ARMOR = (equipmentData.armor || []).map((a) => ({
  ...a,
  priceGil: a.priceGil ?? (a.priceGp ? a.priceGp * 10 : 20),
  pbGroup: a.pbGroup || "Gear",
  pbSubcategory: a.pbSubcategory || "Armor"
}));

const CATALOG_SHIELDS = (equipmentData.shields || []).map((s) => ({
  ...s,
  priceGil: s.priceGil ?? (s.priceGp ? s.priceGp * 10 : 10),
  pbGroup: s.pbGroup || "Gear",
  pbSubcategory: s.pbSubcategory || "Shields"
}));

const CATALOG_GEAR = [
  ...CATALOG_ARMOR.map((a) => ({ ...a, category: a.pbSubcategory || "Armor" })),
  ...CATALOG_SHIELDS.map((s) => ({ ...s, category: s.pbSubcategory || "Shields" })),
  ...CATALOG_WEAPONS.map((w) => ({ ...w, category: w.pbSubcategory || "Weapons" })),
  ...(equipmentData.consumables || []).map((c) => ({
    ...c,
    category: c.pbSubcategory || "Alchemical",
    pbGroup: c.pbGroup || "Consumables",
    pbSubcategory: c.pbSubcategory || "Alchemical",
    priceGil: c.priceGil ?? 5
  })),
  ...(equipmentData.materia || []).map((m) => ({
    ...m,
    category: "Materia",
    pbGroup: "Magic Items",
    pbSubcategory: "Materia",
    priceGil: m.priceGil ?? 200
  })),
  ...(equipmentData.stellazio || []).map((st) => ({
    ...st,
    category: "Stellazio",
    pbGroup: "Consumables",
    pbSubcategory: "Stellazio",
    priceGil: st.priceGil ?? 150
  })),
  ...(equipmentData.ammunition || []).map((am) => ({
    ...am,
    category: "Ammunition",
    pbGroup: "Gear",
    pbSubcategory: "Ammunition",
    priceGil: am.priceGil ?? 1
  })),
  ...(equipmentData.magicItems || []).map((mi) => ({
    ...mi,
    category: mi.pbSubcategory || "Worn Items",
    pbGroup: mi.pbGroup || "Magic Items",
    pbSubcategory: mi.pbSubcategory || "Worn Items",
    priceGil: mi.priceGil ?? 50
  })),
  ...(equipmentData.gear || equipmentData.items || []).map((g) => ({
    ...g,
    category: g.pbSubcategory || g.category || "Adventuring",
    pbGroup: g.pbGroup || "Gear",
    pbSubcategory: g.pbSubcategory || "Adventuring",
    priceGil: g.priceGil ?? (g.priceGp ? g.priceGp * 10 : 5)
  }))
];

function getSlotLevelFromKey(slotKey = "") {
  const lvlMatch = String(slotKey).match(/lvl-(\d+)/i);
  if (lvlMatch) return Number(lvlMatch[1]);
  const trailingMatch = String(slotKey).match(/-(\d+)$/);
  return trailingMatch ? Number(trailingMatch[1]) : 1;
}

function hasSelectedFeat(selectedFeats = {}, targetIdOrName = "") {
  const needle = String(targetIdOrName || "").trim().toLowerCase();
  if (!needle) return false;
  return Object.values(selectedFeats).some((entry) => {
    if (!entry || typeof entry !== "object") return false;
    const idMatch = String(entry.id || "").trim().toLowerCase() === needle;
    const nameMatch = String(entry.name || "").trim().toLowerCase() === needle;
    return idMatch || nameMatch;
  });
}

function getAllBoostsAndFlaws(effectiveCharacter, ancestry, heritage) {
  const positiveBoosts = [];
  const negativeFlaws = [];

  const useHeritageStats =
    Boolean(ancestry?.boostsFromHeritage) ||
    (Array.isArray(heritage?.boosts) && heritage.boosts.length > 0);

  const rawFixedBoosts = useHeritageStats
    ? heritage?.boosts || []
    : ancestry?.boosts || [];
  const rawFixedFlaws = useHeritageStats
    ? heritage?.flaws || []
    : ancestry?.flaws || [];

  for (const b of rawFixedBoosts) {
    const attr = String(b || "").trim().toUpperCase();
    if (ATTRIBUTE_KEYS.includes(attr)) positiveBoosts.push(attr);
  }
  for (const f of rawFixedFlaws) {
    const attr = String(f || "").trim().toUpperCase();
    if (ATTRIBUTE_KEYS.includes(attr)) negativeFlaws.push(attr);
  }

  for (const attr of [
    ...(effectiveCharacter.ancestryFreeBoosts || []),
    ...(effectiveCharacter.backgroundBoosts || []),
    ...(effectiveCharacter.backgroundFreeBoosts || []),
    ...(effectiveCharacter.classBoosts || []),
    ...(effectiveCharacter.freeBoosts || [])
  ]) {
    const key = String(attr || "").trim().toUpperCase();
    if (ATTRIBUTE_KEYS.includes(key)) positiveBoosts.push(key);
  }

  const sortedLevels = Object.keys(
    effectiveCharacter.attributeBoostsByLevel || {}
  )
    .map(Number)
    .filter((lvl) => lvl > 1)
    .sort((a, b) => a - b);

  for (const lvl of sortedLevels) {
    for (const attr of effectiveCharacter.attributeBoostsByLevel[lvl] || []) {
      const key = String(attr || "").trim().toUpperCase();
      if (ATTRIBUTE_KEYS.includes(key)) positiveBoosts.push(key);
    }
  }

  return { positiveBoosts, negativeFlaws, useHeritageStats };
}

function computeResolvedModifiers(effectiveCharacter, ancestry, heritage) {
  const { positiveBoosts, negativeFlaws } = getAllBoostsAndFlaws(
    effectiveCharacter,
    ancestry,
    heritage
  );

  const computed = {};
  for (const attr of ATTRIBUTE_KEYS) {
    let running = 0;
    let hasHalfBoost = false;

    for (const flaw of negativeFlaws) {
      if (flaw === attr) running -= 1;
    }

    for (const boost of positiveBoosts) {
      if (boost === attr) {
        if (running >= 4) {
          if (hasHalfBoost) {
            running += 1;
            hasHalfBoost = false;
          } else {
            hasHalfBoost = true;
          }
        } else {
          running += 1;
        }
      }
    }

    computed[attr] = running;
  }

  if (!effectiveCharacter.overrideAbilityMods) return computed;

  const overridden = { ...computed };
  for (const attr of ATTRIBUTE_KEYS) {
    if (
      effectiveCharacter.abilityModOverrides &&
      effectiveCharacter.abilityModOverrides[attr] !== undefined
    ) {
      overridden[attr] = Number(effectiveCharacter.abilityModOverrides[attr]) || 0;
    }
  }
  return overridden;
}

function buildAttributeBreakdown(
  attr,
  effectiveCharacter,
  ancestry,
  heritage,
  background,
  activeClass
) {
  if (effectiveCharacter.overrideAbilityMods) {
    const overrideVal = Number(effectiveCharacter.abilityModOverrides?.[attr]) || 0;
    return [
      {
        source: "Manual Override",
        delta: overrideVal,
        note: "Override character creation ability modifiers enabled",
        displayChange: overrideVal >= 0 ? `+${overrideVal}` : `${overrideVal}`,
        runningTotal: overrideVal >= 0 ? `+${overrideVal}` : `${overrideVal}`
      }
    ];
  }

  const steps = [
    { source: "Base Modifier", delta: 0, note: "Starting baseline" }
  ];

  const useHeritageStats =
    Boolean(ancestry?.boostsFromHeritage) ||
    (Array.isArray(heritage?.boosts) && heritage.boosts.length > 0);

  const fixedBoosts = (
    useHeritageStats ? heritage?.boosts || [] : ancestry?.boosts || []
  ).filter((b) => String(b).trim().toUpperCase() !== "FREE");

  const fixedFlaws = useHeritageStats
    ? heritage?.flaws || []
    : ancestry?.flaws || [];

  if (Array.isArray(fixedBoosts)) {
    fixedBoosts.forEach((b) => {
      if (String(b).toUpperCase() === attr) {
        steps.push({
          source: useHeritageStats
            ? `Heritage (${heritage?.name || "Heritage"})`
            : `Ancestry (${ancestry?.name || "Ancestry"})`,
          delta: 1,
          note: "Fixed Ancestry/Heritage Boost"
        });
      }
    });
  }

  if (Array.isArray(fixedFlaws)) {
    fixedFlaws.forEach((f) => {
      if (String(f).toUpperCase() === attr) {
        steps.push({
          source: useHeritageStats
            ? `Heritage Flaw (${heritage?.name || "Heritage"})`
            : `Ancestry Flaw (${ancestry?.name || "Ancestry"})`,
          delta: -1,
          note: "Ancestry/Heritage Penalty"
        });
      }
    });
  }

  (effectiveCharacter.ancestryFreeBoosts || []).forEach((b) => {
    if (String(b).toUpperCase() === attr) {
      steps.push({
        source: `Ancestry Free Boost (${ancestry?.name || "Ancestry"})`,
        delta: 1,
        note: "Free Ancestry/Heritage Pick"
      });
    }
  });

  (effectiveCharacter.backgroundBoosts || []).forEach((b) => {
    if (String(b).toUpperCase() === attr) {
      steps.push({
        source: `Background Boost (${background?.name || "Background"})`,
        delta: 1,
        note: "Predetermined Background Choice"
      });
    }
  });

  (effectiveCharacter.backgroundFreeBoosts || []).forEach((b) => {
    if (String(b).toUpperCase() === attr) {
      steps.push({
        source: `Background Free Pick (${background?.name || "Background"})`,
        delta: 1,
        note: "Background Free Boost"
      });
    }
  });

  (effectiveCharacter.classBoosts || []).forEach((b) => {
    if (String(b).toUpperCase() === attr) {
      steps.push({
        source: `Class Boost (${activeClass?.name || "Class"})`,
        delta: 1,
        note: "Key Ability Boost"
      });
    }
  });

  (effectiveCharacter.freeBoosts || []).forEach((b) => {
    if (String(b).toUpperCase() === attr) {
      steps.push({
        source: "Starting Free Boost",
        delta: 1,
        note: "Set Abilities Free Boost"
      });
    }
  });

  const sortedLevels = Object.keys(
    effectiveCharacter.attributeBoostsByLevel || {}
  )
    .map(Number)
    .filter((lvl) => lvl > 1)
    .sort((a, b) => a - b);

  for (const lvl of sortedLevels) {
    const boosts = effectiveCharacter.attributeBoostsByLevel[lvl] || [];
    boosts.forEach((b) => {
      if (String(b).toUpperCase() === attr) {
        steps.push({
          source: `Level ${lvl} Attribute Boost`,
          delta: 1,
          note: `Active at Level ${lvl}`
        });
      }
    });
  }

  let running = 0;
  let hasHalfBoost = false;
  return steps.map((step, idx) => {
    if (idx === 0) {
      return { ...step, displayChange: "0", runningTotal: "+0" };
    }
    if (step.delta < 0) {
      running += step.delta;
      return {
        ...step,
        displayChange: `${step.delta}`,
        runningTotal: `${running >= 0 ? `+${running}` : running}${
          hasHalfBoost ? " (partial)" : ""
        }`
      };
    }
    if (running >= 4) {
      if (hasHalfBoost) {
        running += 1;
        hasHalfBoost = false;
        return {
          ...step,
          displayChange: "+1 (2nd partial)",
          runningTotal: `+${running}`
        };
      } else {
        hasHalfBoost = true;
        return {
          ...step,
          displayChange: "+0.5 (partial)",
          runningTotal: `+${running} (partial)`
        };
      }
    }
    running += 1;
    return {
      ...step,
      displayChange: "+1",
      runningTotal: running >= 0 ? `+${running}` : `${running}`
    };
  });
}

export default function App() {
  const [activeTab, setActiveTab] = useState("build");
  const [screen, setScreen] = useState("start");
  const [saveNotice, setSaveNotice] = useState("");
  const [inspectingAttr, setInspectingAttr] = useState(null);
  const [inspectingHeaderStat, setInspectingHeaderStat] = useState(null); // "speed" | "maxhp" | null
  const [showSetAbilitiesModal, setShowSetAbilitiesModal] = useState(false);
  const [showSkillTrainingModal, setShowSkillTrainingModal] = useState(false);
  const [skillModalMode, setSkillModalMode] = useState("initial");

  const [savedCharacters, setSavedCharacters] = useState(() => {
    try {
      const raw = localStorage.getItem("ff2e_saved_characters");
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [selectedLevel, setSelectedLevel] = useState(1);

  const [pickerState, setPickerState] = useState({
    isOpen: false,
    slot: null
  });

  const createFreshCharacter = () => ({
    saveId: `char-${Date.now()}`,
    name: "New Adventurer",
    level: 1,
    heroPoints: 1,
    gender: "",
    deity: "",
    age: "",
    languages: ["Common"],
    notes: "",
    customNotes: [],
    portraitUrl: "",
    gil: 500,
    currentHP: null,
    tempHP: 0,
    conditions: [],
    equippedArmorId: CATALOG_ARMOR[0]?.id || "scale-mail",
    equippedShieldId: CATALOG_SHIELDS[0]?.id || "steel-shield",
    armorRuneId: "none",
    armorMateriaId: "none",
    weapons: [],
    inventory: [],
    containers: [],
    formulas: [],
    spellbook: [],
    preparedSpells: {},
    expendedSpellSlots: {},
    bonusSpellsByRank: {},
    focusPoints: 1,
    companions: [],
    petProfile: null,
    ancestryId: "",
    heritageId: "",
    backgroundId: "",
    classId: "",
    subclassId: "",
    limitStyle: null,
    secondLimitStyle: null,
    ancestryFreeBoosts: [],
    backgroundBoosts: [],
    backgroundFreeBoosts: [],
    classBoosts: [],
    freeBoosts: [],
    classTrainedSkills: [],
    skillRanks: {},
    skillIncreasesBySkill: {},
    customLores: [],
    overrideAbilityMods: false,
    abilityModOverrides: {},
    attributeBoostsByLevel: {
      5: [],
      10: [],
      15: [],
      20: []
    },
    selectedFeats: {},
    featSubChoices: {},
    shieldRaised: false,
    weaponGrips: {}
  });

  const [character, setCharacter] = useState(() => createFreshCharacter());

  const activeAncestry = useMemo(
    () =>
      character.ancestryId
        ? ancestriesData.find((a) => a.id === character.ancestryId) || null
        : null,
    [character.ancestryId]
  );

  const activeHeritage = useMemo(
    () =>
      activeAncestry && character.heritageId
        ? activeAncestry.heritages?.find((h) => h.id === character.heritageId) ||
          null
        : null,
    [activeAncestry, character.heritageId]
  );

  const activeBackground = useMemo(
    () =>
      character.backgroundId
        ? backgroundsData.find((b) => b.id === character.backgroundId) || null
        : null,
    [character.backgroundId]
  );

  const activeClass = useMemo(
    () =>
      character.classId
        ? classesData.find((c) => c.id === character.classId) || null
        : null,
    [character.classId]
  );

  const activeSubclass = useMemo(
    () =>
      activeClass && character.subclassId
        ? activeClass.subclasses?.find((s) => s.id === character.subclassId) ||
          null
        : null,
    [activeClass, character.subclassId]
  );

  const effectiveCharacter = useMemo(() => {
    const activeLvl = Number(character.level) || 1;
    const activeBoostsByLevel = Object.fromEntries(
      Object.entries(character.attributeBoostsByLevel || {}).filter(
        ([lvlKey]) => Number(lvlKey) > 1 && Number(lvlKey) <= activeLvl
      )
    );
    const activeSelectedFeats = Object.fromEntries(
      Object.entries(character.selectedFeats || {}).filter(([slotKey, featObj]) => {
        const slotLvl = featObj?.slotLevel ?? getSlotLevelFromKey(slotKey);
        const featLvl = featObj?.level ?? 1;
        const reqLevel = Math.max(slotLvl, featLvl);
        return reqLevel <= activeLvl;
      })
    );

    const draftChar = {
      ...character,
      attributeBoostsByLevel: activeBoostsByLevel,
      selectedFeats: activeSelectedFeats,
      secondLimitStyle: activeLvl >= 10 ? character.secondLimitStyle : null
    };

    const computedSpeed = computeSpeedStats(draftChar, activeAncestry);

    return {
      ...draftChar,
      baseSpeed: computedSpeed.baseSpeed,
      speedBonus: computedSpeed.speedBonus,
      totalSpeed: computedSpeed.totalSpeed
    };
  }, [character, activeAncestry]);

  const speedStats = useMemo(
    () => computeSpeedStats(effectiveCharacter, activeAncestry),
    [effectiveCharacter, activeAncestry]
  );

  const handleSaveCharacter = () => {
    const idToUse = character.saveId || `char-${Date.now()}`;
    const savedName = character.name || "Unnamed Adventurer";
    const entryToSave = { ...character, saveId: idToUse };
    setCharacter(entryToSave);
    setSavedCharacters((prev) => {
      const next = [entryToSave, ...prev.filter((c) => c.saveId !== idToUse)];
      localStorage.setItem("ff2e_saved_characters", JSON.stringify(next));
      return next;
    });
    setSaveNotice(`Saved "${savedName}" to browser storage!`);
    window.clearTimeout(window.__ff2eSaveTimer);
    window.__ff2eSaveTimer = window.setTimeout(() => {
      setSaveNotice("");
    }, 3000);
  };

  const handleLoadCharacter = (entry) => {
    setCharacter({
      ...createFreshCharacter(),
      ...entry
    });
    setSelectedLevel(entry.level || 1);
    setActiveTab("build");
    setScreen("builder");
  };

  const handleDeleteCharacter = (saveId) => {
    setSavedCharacters((prev) => {
      const next = prev.filter((c) => c.saveId !== saveId);
      localStorage.setItem("ff2e_saved_characters", JSON.stringify(next));
      return next;
    });
  };

  const abilityMods = useMemo(
    () =>
      computeResolvedModifiers(
        effectiveCharacter,
        activeAncestry,
        activeHeritage
      ),
    [effectiveCharacter, activeAncestry, activeHeritage]
  );

  const condPenalties = useMemo(
    () => computeConditionPenalties(character.conditions || []),
    [character.conditions]
  );

  const maxHPStats = useMemo(
    () =>
      computeMaxHPStats(
        effectiveCharacter,
        abilityMods,
        activeAncestry,
        activeHeritage,
        activeClass,
        condPenalties
      ),
    [
      effectiveCharacter,
      abilityMods,
      activeAncestry,
      activeHeritage,
      activeClass,
      condPenalties
    ]
  );

  const maxHP = maxHPStats.totalMaxHP;

  const perceptionStats = useMemo(
    () =>
      computePerceptionStats(
        effectiveCharacter,
        abilityMods,
        activeClass,
        condPenalties
      ),
    [effectiveCharacter, abilityMods, activeClass, condPenalties]
  );

  const initiativeStats = useMemo(
    () => computeInitiativeStats(effectiveCharacter, perceptionStats),
    [effectiveCharacter, perceptionStats]
  );

  const skillRankMap = useMemo(
    () =>
      computeSkillRankMap(
        effectiveCharacter,
        activeClass,
        activeAncestry,
        activeHeritage,
        activeBackground
      ),
    [
      effectiveCharacter,
      activeClass,
      activeAncestry,
      activeHeritage,
      activeBackground
    ]
  );

  const eligibleTraditions = useMemo(
    () => getEligibleTraditions(effectiveCharacter, activeClass, activeHeritage),
    [effectiveCharacter, activeClass, activeHeritage]
  );

  const primarySpellSlots = useMemo(
    () => buildPrimarySpellSlots(activeClass, effectiveCharacter.level),
    [activeClass, effectiveCharacter.level]
  );

  const chosenFeatObjects = useMemo(
    () => [
      ...Object.values(effectiveCharacter.selectedFeats || {}).filter(
        (entry) => entry && typeof entry === "object"
      ),
      ...getAncestralParagonFeats(effectiveCharacter)
    ],
    [effectiveCharacter]
  );

  const allGrantedAbilities = useMemo(
    () =>
      getGrantedAbilitiesForCharacter({
        character,
        ancestry: activeAncestry,
        heritage: activeHeritage,
        background: activeBackground,
        activeClass,
        subclass: activeSubclass,
        skillFeats: skillFeatsData,
        generalFeats: generalFeatsData
      }),
    [
      character,
      activeAncestry,
      activeHeritage,
      activeBackground,
      activeClass,
      activeSubclass
    ]
  );

  const activeGrantedAbilities = useMemo(
    () => getActiveGrantedAbilities(allGrantedAbilities, effectiveCharacter.level),
    [allGrantedAbilities, effectiveCharacter.level]
  );

  const inspectingBreakdown = useMemo(() => {
    if (!inspectingAttr) return [];
    return buildAttributeBreakdown(
      inspectingAttr,
      effectiveCharacter,
      activeAncestry,
      activeHeritage,
      activeBackground,
      activeClass
    );
  }, [
    inspectingAttr,
    effectiveCharacter,
    activeAncestry,
    activeHeritage,
    activeBackground,
    activeClass
  ]);

  const resolvedNames = useMemo(() => {
    const names = {
      ancestry: activeAncestry?.name || "Not Selected",
      heritage: activeHeritage?.name || "Not Selected",
      background: activeBackground?.name || "Not Selected",
      class: activeClass?.name || "Not Selected",
      subclass: activeSubclass?.name || "Not Selected",
      "limit-style": character.limitStyle || "Choose Limit Break Style",
      "limit-style-2":
        character.secondLimitStyle || "Choose Second Limit Break Style (Lv 10)"
    };
    for (const [key, val] of Object.entries(character.selectedFeats || {})) {
      if (val && typeof val === "object") {
        names[key] = val.name;
      }
    }
    for (const [lvlKey, boostList] of Object.entries(
      character.attributeBoostsByLevel || {}
    )) {
      if (Array.isArray(boostList) && boostList.length > 0) {
        names[`boosts-lvl-${lvlKey}`] = boostList.join(", ");
      }
    }
    return names;
  }, [
    activeAncestry,
    activeHeritage,
    activeBackground,
    activeClass,
    activeSubclass,
    character
  ]);

  const pickerConfig = useMemo(() => {
    const slot = pickerState.slot;
    if (!slot) return { title: "", mode: "feat", options: [] };

    if (slot.pickerMode === "feat-subchoice") {
      return {
        title: slot.label || "Select Option",
        mode: slot.subChoicePickerMode || "feat",
        options: slot.subChoiceOptions || []
      };
    }

    if (slot.pickerMode === "class-feature-choice") {
      return {
        title: slot.label || "Select Class Feature",
        mode: "feat",
        options: slot.options || []
      };
    }

    if (slot.pickerMode === "ability-boosts") {
      const currentBoosts = character.attributeBoostsByLevel?.[slot.level] || [];
      return {
        title: `Level ${slot.level} Attribute Boosts (Planned: ${currentBoosts.join(", ") || "None"})`,
        mode: "feat",
        options: ATTRIBUTE_KEYS.map((attr) => ({
          id: attr,
          name: `Boost ${attr}`,
          level: slot.level,
          actionCost: "passive",
          traits: ["Attribute", attr],
          description: `Plan a +1 attribute boost to ${attr} at Level ${slot.level}.`
        }))
      };
    }

    if (slot.pickerMode === "ancestry") {
      return {
        title: "Choose Ancestry",
        mode: "ancestry",
        options: ancestriesData.map((a) => ({
          id: a.id,
          name: a.name,
          level: 1,
          actionCost: "passive",
          contentTier: a.contentTier || "core",
          source:
            a.contentTier === "additional"
              ? "FF2E Additional Content"
              : "FF2E Core",
          traits: a.traits || [],
          rawAncestry: a,
          description: `${a.summary}\n\nHP: ${a.hp} • Speed: ${a.speed} ft • Size: ${a.size}`
        }))
      };
    }

    if (slot.pickerMode === "heritage") {
      return {
        title: activeAncestry
          ? `Choose ${activeAncestry.name} Heritage`
          : "Choose Heritage (Select an Ancestry First)",
        mode: "feat",
        options: (activeAncestry?.heritages || []).map((h) => ({
          id: h.id,
          name: h.name,
          level: 1,
          actionCost: "passive",
          traits: h.traits || [activeAncestry?.name].filter(Boolean),
          description: h.description
        }))
      };
    }

    if (slot.pickerMode === "background") {
      return {
        title: "Choose Background",
        mode: "feat",
        options: backgroundsData.map((b) => ({
          id: b.id,
          name: b.name,
          level: 1,
          actionCost: "passive",
          traits: ["Background"],
          description: `${b.description}\n\nAttribute Boosts: ${(b.boostOptions || []).join(" or ")} + 1 Free Boost\nTrained Skill: ${(b.trainedSkills || []).join(", ")} • Lore: ${b.loreSkill || "Lore"}`
        }))
      };
    }

    if (slot.pickerMode === "class") {
      return {
        title: "Choose Class",
        mode: "class",
        options: classesData.map((c) => {
          const subclassLine =
            c.subclassLabel && c.subclasses?.length
              ? `\n\n${c.subclassLabel}: ${c.subclasses.map((s) => s.name).join(", ")}`
              : "";
          return {
            id: c.id,
            name: `${c.name} (${c.code})`,
            className: c.name,
            rawClass: c,
            level: 1,
            actionCost: "passive",
            traits: ["Class"],
            description: `Key Attribute: ${(c.keyAttributeOptions || []).join(" or ")} • HP per Level: ${c.hpPerLevel}${subclassLine}`
          };
        })
      };
    }

    if (slot.pickerMode === "subclass") {
      const label = activeClass?.subclassLabel || "Subclass";
      return {
        title: activeClass
          ? `Choose ${activeClass.name} ${label}`
          : "Choose Subclass (Select a Class First)",
        mode: "feat",
        options: (activeClass?.subclasses || []).map((sc) => ({
          id: sc.id,
          name: sc.name,
          level: 1,
          actionCost: "passive",
          traits: [activeClass?.name, label].filter(Boolean),
          description:
            sc.description || `Select the ${sc.name} ${label.toLowerCase()}.`
        }))
      };
    }

    if (slot.pickerMode === "ancestry-feat") {
      // Check if character has Adopted Ancestry at or before this slot's level
      const featsUpToSlot = Object.fromEntries(
        Object.entries(character.selectedFeats || {}).filter(([k, v]) => {
          const sLvl = v?.slotLevel ?? getSlotLevelFromKey(k);
          return sLvl <= (slot.level ?? 1);
        })
      );
      const adoptedId = getAdoptedAncestryId({
        ...character,
        selectedFeats: featsUpToSlot
      });
      const adoptedAncestry = adoptedId
        ? ancestriesData.find((a) => a.id === adoptedId) || null
        : null;

      const primaryOptions = (activeAncestry?.feats || [])
        .filter((f) => (f.level ?? 1) <= slot.level)
        .map((f) => ({
          ...f,
          traits: Array.from(
            new Set([...(f.traits || []), activeAncestry?.name].filter(Boolean))
          )
        }));

      const adoptedOptions = adoptedAncestry
        ? (adoptedAncestry.feats || [])
            .filter((f) => (f.level ?? 1) <= slot.level)
            .map((f) => ({
              ...f,
              traits: Array.from(
                new Set(
                  [...(f.traits || []), adoptedAncestry.name, "Adopted"].filter(
                    Boolean
                  )
                )
              )
            }))
        : [];

      return {
        title: adoptedAncestry
          ? `Level ${slot.level} Ancestry Feat (${activeAncestry?.name || "Ancestry"} + Adopted: ${adoptedAncestry.name})`
          : `Level ${slot.level} Ancestry Feat`,
        mode: "feat",
        options: [...primaryOptions, ...adoptedOptions]
      };
    }

    if (slot.pickerMode === "class-feat") {
      const classFeats = (activeClass?.feats || [])
        .filter((f) => (f.level ?? 1) <= slot.level)
        .map((f) => ({
          ...f,
          category: "class",
          tab: "class",
          traits: Array.from(new Set([...(f.traits || []), "Class"]))
        }));

      const archetypeFeats = [];
      const dedicationFeats = [];

      const activeClassTokens = [
        activeClass?.id,
        activeClass?.name,
        activeClass?.code
      ]
        .filter(Boolean)
        .map((x) => String(x).toLowerCase());

      for (const arch of archetypesData || []) {
        const classRestrictions =
          arch.allowedClasses || arch.classes || arch.prerequisites;

        const classMatch =
          !Array.isArray(classRestrictions) ||
          classRestrictions.length === 0 ||
          activeClassTokens.length === 0 ||
          classRestrictions.some((c) => {
            const target = String(c || "").toLowerCase();
            return (
              activeClassTokens.includes(target) ||
              activeClassTokens.some((tok) => target.includes(tok))
            );
          });

        if (!classMatch) continue;

        if (
          arch.dedicationFeat &&
          (arch.dedicationFeat.level ?? 2) <= slot.level
        ) {
          dedicationFeats.push({
            ...arch.dedicationFeat,
            category: "dedication",
            tab: "dedication",
            traits: Array.from(
              new Set(
                [
                  ...(arch.dedicationFeat.traits || []),
                  "Dedication",
                  arch.type,
                  arch.name
                ].filter(Boolean)
              )
            )
          });
        }

        for (const af of arch.feats || []) {
          if ((af.level ?? 2) <= slot.level) {
            const isDedication =
              String(af.name || "").toLowerCase().includes("dedication") ||
              (af.traits || []).some(
                (t) => String(t).toLowerCase() === "dedication"
              );
            const bucket = isDedication ? dedicationFeats : archetypeFeats;
            bucket.push({
              ...af,
              category: isDedication ? "dedication" : "archetype",
              tab: isDedication ? "dedication" : "archetype",
              traits: Array.from(
                new Set(
                  [
                    ...(af.traits || []),
                    isDedication ? "Dedication" : "Archetype",
                    arch.name
                  ].filter(Boolean)
                )
              )
            });
          }
        }
      }

      return {
        title: `Level ${slot.level} Class Feat (Includes Archetype & Dedications)`,
        mode: "class-feat",
        options: [...classFeats, ...archetypeFeats, ...dedicationFeats]
      };
    }

    if (slot.pickerMode === "skill-increase") {
      const coreSkills = [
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
      return {
        title: `Level ${slot.level} Skill Increase`,
        mode: "feat",
        options: coreSkills.map((skillName) => ({
          id: `skill-inc-${skillName.toLowerCase()}`,
          name: `${skillName} Increase`,
          level: slot.level,
          actionCost: "passive",
          traits: ["Skill", skillName],
          description: `Increase your proficiency rank in ${skillName} at Level ${slot.level}.`
        }))
      };
    }

    if (slot.pickerMode === "skill-feat") {
      return {
        title: `Level ${slot.level} Skill Feat`,
        mode: "feat",
        options: (skillFeatsData || []).filter(
          (item) => (item.level ?? 1) <= slot.level
        )
      };
    }

    if (slot.pickerMode === "general-feat") {
      const combinedPool = [
        ...(generalFeatsData || []),
        ...(skillFeatsData || [])
      ].filter((item) => (item.level ?? 1) <= slot.level);

      return {
        title: `Level ${slot.level} General Feat`,
        mode: "general-feat",
        options: combinedPool
      };
    }

    if (slot.pickerMode === "limit-style" || slot.pickerMode === "limit-style-2") {
      const isSecond = slot.pickerMode === "limit-style-2";
      return {
        title: isSecond
          ? "Choose Second Limit Break Style (Level 10)"
          : "Choose Limit Break Style (Level 1)",
        mode: "feat",
        options: (limitBreaksData.styles || []).map((s) => ({
          id: s.name,
          name: s.name,
          level: isSecond ? 10 : 1,
          actionCost: "passive",
          traits: ["Limit Break"],
          description: s.description
        }))
      };
    }

    if (slot.pickerMode === "limit-feat") {
      const activeStyles = [character.limitStyle, character.secondLimitStyle]
        .filter(Boolean)
        .map((s) => s.toLowerCase());

      return {
        title: `Level ${slot.level} Limit Break Feat`,
        mode: "feat",
        options: (limitBreaksData.feats || []).filter((f) => {
          const levelOk = (f.level ?? 1) <= slot.level;
          if (!levelOk) return false;
          if (activeStyles.length === 0) return true;
          return activeStyles.includes(String(f.style || "").toLowerCase());
        })
      };
    }

    return {
      title: slot.label,
      mode: "feat",
      options: []
    };
  }, [pickerState.slot, activeAncestry, activeClass, character]);

  const handleAcceptOption = (chosen) => {
    const slot = pickerState.slot;
    if (!slot || !chosen) return;

    setCharacter((prev) => {
      if (slot.pickerMode === "feat-subchoice") {
        const parentKey = slot.parentSlotKey;
        const subKey = slot.subChoiceKey;
        if (!parentKey || !subKey) return prev;
        return {
          ...prev,
          featSubChoices: {
            ...(prev.featSubChoices || {}),
            [parentKey]: {
              ...((prev.featSubChoices || {})[parentKey] || {}),
              [subKey]: chosen
            }
          }
        };
      }
      if (slot.pickerMode === "class-feature-choice") {
        const next = {
          ...prev,
          selectedFeats: {
            ...(prev.selectedFeats || {}),
            [slot.key]: chosen
          }
        };
        if (slot.saveCharacterField) {
          next[slot.saveCharacterField] = chosen.id || chosen.name;
        }
        return next;
      }
      if (slot.pickerMode === "ancestry") {
        return {
          ...prev,
          ancestryId: chosen.id,
          heritageId: "",
          ancestryFreeBoosts: []
        };
      }
      if (slot.pickerMode === "heritage") {
        return {
          ...prev,
          heritageId: chosen.id,
          ancestryFreeBoosts: []
        };
      }
      if (slot.pickerMode === "background") {
        return {
          ...prev,
          backgroundId: chosen.id,
          backgroundBoosts: [],
          backgroundFreeBoosts: []
        };
      }
      if (slot.pickerMode === "class") {
        return {
          ...prev,
          classId: chosen.id,
          subclassId: "",
          classBoosts: [],
          classTrainedSkills: []
        };
      }
      if (slot.pickerMode === "subclass") {
        return {
          ...prev,
          subclassId: chosen.id
        };
      }
      if (slot.pickerMode === "limit-style") {
        return { ...prev, limitStyle: chosen.id };
      }
      if (slot.pickerMode === "limit-style-2") {
        return { ...prev, secondLimitStyle: chosen.id };
      }
      if (slot.pickerMode === "ability-boosts") {
        const lvl = slot.level ?? 1;
        const existing = prev.attributeBoostsByLevel?.[lvl] || [];
        let nextList;
        if (existing.includes(chosen.id)) {
          nextList = existing.filter((a) => a !== chosen.id);
        } else if (existing.length < 4) {
          nextList = [...existing, chosen.id];
        } else {
          nextList = [...existing.slice(1), chosen.id];
        }
        return {
          ...prev,
          attributeBoostsByLevel: {
            ...prev.attributeBoostsByLevel,
            [lvl]: nextList
          }
        };
      }

      const nextSubChoices = { ...(prev.featSubChoices || {}) };
      delete nextSubChoices[slot.key];

      return {
        ...prev,
        featSubChoices: nextSubChoices,
        selectedFeats: {
          ...prev.selectedFeats,
          [slot.key]: {
            ...chosen,
            pickerMode: slot.pickerMode,
            level: chosen.level ?? slot.level ?? 1,
            slotLevel: slot.level ?? getSlotLevelFromKey(slot.key)
          }
        }
      };
    });

    setPickerState({ isOpen: false, slot: null });
  };

  if (screen === "start") {
    return (
      <StartScreen
        savedCharacters={savedCharacters}
        onNewCharacter={() => {
          setCharacter(createFreshCharacter());
          setSelectedLevel(1);
          setActiveTab("build");
          setScreen("builder");
        }}
        onLoadCharacter={handleLoadCharacter}
        onDeleteCharacter={handleDeleteCharacter}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {saveNotice && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-xl border border-emerald-400/50 bg-slate-900 px-4 py-3 text-sm font-semibold text-emerald-200 shadow-2xl">
          <span>{saveNotice}</span>
          <button
            type="button"
            onClick={() => setSaveNotice("")}
            className="rounded border border-emerald-500/30 px-2 py-0.5 text-xs text-emerald-300 hover:bg-emerald-500/15"
          >
            OK
          </button>
        </div>
      )}

      {/* Top Character Header Bar + Blueprint v1.1 11-Tab Hotbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-900/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setScreen("start")}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-amber-400 hover:text-white"
            >
              ← Menu
            </button>
            <button
              type="button"
              onClick={handleSaveCharacter}
              className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
            >
              Save
            </button>
            <input
              type="text"
              value={character.name}
              onChange={(e) => setCharacter((prev) => ({ ...prev, name: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-base font-bold text-white focus:border-amber-400 focus:outline-none"
            />
            <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300">
              {activeAncestry?.name || "No Ancestry"} • {activeClass?.name || "No Class"} • Active Lv {character.level}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setInspectingHeaderStat("speed")}
              title="Click to view Speed math breakdown"
              className={`group rounded-lg border px-3 py-1 text-center transition ${
                speedStats.activeBadges.length > 0
                  ? "border-emerald-400/60 bg-emerald-500/15 hover:border-emerald-300"
                  : "border-sky-500/30 bg-sky-500/10 hover:border-sky-400"
              }`}
            >
              <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-sky-300">
                <span>Speed</span>
                <span className="text-[8px] text-amber-300 opacity-0 transition group-hover:opacity-100">
                  Math
                </span>
              </div>
              <div
                className={`font-mono text-base font-extrabold ${
                  speedStats.activeBadges.length > 0
                    ? "text-emerald-200"
                    : "text-white"
                }`}
              >
                {speedStats.totalSpeed} ft
              </div>
              {speedStats.activeBadges.length > 0 && (
                <div className="mt-0.5 flex justify-center">
                  <BuffBadge
                    label={speedStats.activeBadges[0].label}
                    type={speedStats.activeBadges[0].type}
                  />
                </div>
              )}
            </button>
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-center">
              <div className="text-[10px] font-bold uppercase text-amber-300">Gil</div>
              <div className="font-mono text-base font-extrabold text-white">
                {character.gil ?? 0}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setInspectingHeaderStat("maxhp")}
              title="Click to view Max HP math breakdown"
              className={`group rounded-lg border px-3 py-1 text-center transition ${
                maxHPStats.toughnessBonus > 0
                  ? "border-emerald-400/70 bg-emerald-500/20 hover:border-emerald-300"
                  : "border-emerald-500/40 bg-emerald-500/10 hover:border-emerald-400"
              }`}
            >
              <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-emerald-300">
                <span>Max HP</span>
                <span className="text-[8px] text-amber-300 opacity-0 transition group-hover:opacity-100">
                  Math
                </span>
              </div>
              <div
                className={`font-mono text-base font-extrabold ${
                  maxHPStats.toughnessBonus > 0
                    ? "text-emerald-200"
                    : "text-white"
                }`}
              >
                {maxHP}
              </div>
              {maxHPStats.activeBadges.length > 0 && (
                <div className="mt-0.5 flex justify-center">
                  <BuffBadge
                    label={maxHPStats.activeBadges[0].label}
                    type={maxHPStats.activeBadges[0].type}
                  />
                </div>
              )}
            </button>
          </div>
        </div>

        <nav
          aria-label="Character Sheet Sections"
          className="border-t border-slate-800/90 bg-slate-950/90 px-6"
        >
          <div className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto py-1.5">
            {HOTBAR_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition ${
                    isActive
                      ? "bg-amber-500 text-slate-950 shadow-sm"
                      : "text-slate-300 hover:bg-slate-800 hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      {/* Main Workspace */}
      <main className="mx-auto max-w-7xl space-y-6 p-6">
        <section
          aria-label="Attribute Modifiers"
          className="grid grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-slate-900/90 p-3 sm:grid-cols-6"
        >
          {ATTRIBUTE_KEYS.map((attr) => {
            const mod = abilityMods[attr] ?? 0;
            return (
              <button
                key={attr}
                type="button"
                onClick={() => setInspectingAttr(attr)}
                title={`Click to view ${ATTRIBUTE_FULL_NAMES[attr] || attr} math breakdown`}
                className="group rounded-lg border border-slate-800 bg-slate-950/80 py-2 text-center transition hover:border-amber-400/70 hover:bg-slate-900"
              >
                <div className="flex items-center justify-center gap-1 text-[11px] font-bold tracking-wider text-slate-400 group-hover:text-slate-200">
                  <span>{attr}</span>
                  <span className="text-[9px] text-amber-400/80 opacity-0 transition group-hover:opacity-100">
                    Math
                  </span>
                </div>
                <div className="font-mono text-lg font-extrabold text-amber-300">
                  {mod >= 0 ? `+${mod}` : mod}
                </div>
              </button>
            );
          })}
        </section>

        {activeTab === "build" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <BuildSidebar
                character={character}
                selectedLevel={selectedLevel}
                onSelectLevel={setSelectedLevel}
                onOpenPicker={(slot) => setPickerState({ isOpen: true, slot })}
                onOpenSetAbilities={() => setShowSetAbilitiesModal(true)}
                onOpenSkillTraining={(mode = "initial", slot = null) => {
                  if (mode === "increase" && slot?.key) {
                    setCharacter((prev) => ({
                      ...prev,
                      selectedFeats: {
                        ...prev.selectedFeats,
                        [slot.key]: prev.selectedFeats?.[slot.key] || {
                          id: slot.key,
                          name: `Skill Increase (Lv ${slot.level || selectedLevel})`,
                          pickerMode: "skill-increase",
                          level: slot.level || selectedLevel
                        }
                      }
                    }));
                  }
                  setSkillModalMode(mode);
                  setShowSkillTrainingModal(true);
                }}
                ancestry={activeAncestry}
                heritage={activeHeritage}
                background={activeBackground}
                activeClass={activeClass}
                subclass={activeSubclass}
                mods={abilityMods}
                resolvedNames={resolvedNames}
                allAncestries={ancestriesData}
                catalogWeapons={CATALOG_WEAPONS}
                grantedAbilities={allGrantedAbilities}
              />
            </div>

            <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/80 p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <h2 className="text-base font-bold text-white">
                  Build Planner • Viewing Level {selectedLevel}
                </h2>
                <span className="rounded bg-slate-800 px-2.5 py-1 font-mono text-xs text-amber-300">
                  Active Sheet Level: {character.level}
                </span>
              </div>

              <p className="text-sm text-slate-300">
                Plan choices across Levels 1–20 on the left. Planned choices above Level{" "}
                {character.level} stay saved until you raise your active level on the{" "}
                <button
                  type="button"
                  onClick={() => setActiveTab("about")}
                  className="font-semibold text-amber-300 underline hover:text-amber-200"
                >
                  About
                </button>{" "}
                tab.
              </p>
            </div>
          </div>
        )}

        {activeTab === "about" && (
          <AboutTab
            character={effectiveCharacter}
            onUpdateCharacter={setCharacter}
            mods={abilityMods}
            ancestry={activeAncestry}
            heritage={activeHeritage}
            background={activeBackground}
            classObj={activeClass}
            subclass={activeSubclass}
            speedStats={speedStats}
          />
        )}

        {activeTab === "defense" && (
          <DefenseTab
            character={effectiveCharacter}
            onUpdateCharacter={setCharacter}
            mods={abilityMods}
            maxHP={maxHP}
            maxHPStats={maxHPStats}
            armorList={CATALOG_ARMOR}
            shieldList={CATALOG_SHIELDS}
            activeClass={activeClass}
          />
        )}

        {activeTab === "offense" && (
          <OffenseTab
            character={effectiveCharacter}
            onUpdateCharacter={setCharacter}
            mods={abilityMods}
            catalogWeapons={CATALOG_WEAPONS}
            activeClass={activeClass}
            perceptionStats={perceptionStats}
            initiativeStats={initiativeStats}
          />
        )}

        {activeTab === "gear" && (
          <GearTab
            character={effectiveCharacter}
            onUpdateCharacter={setCharacter}
            mods={abilityMods}
            catalogItems={CATALOG_GEAR}
          />
        )}

        {activeTab === "skills" && (
          <SkillsTab
            character={effectiveCharacter}
            mods={abilityMods}
            activeClass={activeClass}
            ancestry={activeAncestry}
            heritage={activeHeritage}
            background={activeBackground}
            perceptionStats={perceptionStats}
          />
        )}

        {activeTab === "spells" && (
          <SpellsTab
            character={effectiveCharacter}
            onUpdateCharacter={setCharacter}
            mods={abilityMods}
            activeClass={activeClass}
            eligibleTraditions={eligibleTraditions}
            primarySpellSlots={primarySpellSlots}
            spellsCatalog={spellsData}
          />
        )}

        {activeTab === "pets" && (
          <PetsTab
            character={effectiveCharacter}
            onUpdateCharacter={setCharacter}
            activeClass={activeClass}
            subclass={activeSubclass}
            grantedAbilities={activeGrantedAbilities}
          />
        )}

        {activeTab === "feats" && (
          <FeatsTab
            character={effectiveCharacter}
            ancestry={activeAncestry}
            heritage={activeHeritage}
            background={activeBackground}
            classObj={activeClass}
            subclass={activeSubclass}
            grantedAbilities={activeGrantedAbilities}
          />
        )}

        {activeTab === "actions" && (
          <ActionsPage
            selectedFeats={chosenFeatObjects}
            equippedItems={CATALOG_SHIELDS[0] ? [CATALOG_SHIELDS[0]] : []}
            grantedAbilities={activeGrantedAbilities}
          />
        )}

        {activeTab === "notes" && (
          <NotesTab
            character={effectiveCharacter}
            onUpdateCharacter={setCharacter}
            grantedAbilities={activeGrantedAbilities}
          />
        )}

        {activeTab === "wiki" && (
          <WikiTab
            ancestries={ancestriesData}
            classes={classesData}
            backgrounds={backgroundsData}
            archetypes={archetypesData}
            limitBreaks={limitBreaksData}
            equipment={equipmentData}
            spells={spellsData}
            generalFeats={generalFeatsData}
            skillFeats={skillFeatsData}
          />
        )}
      </main>

      {/* Set Starting Ability Boosts Modal */}
      <SetAbilitiesModal
        isOpen={showSetAbilitiesModal}
        onClose={() => setShowSetAbilitiesModal(false)}
        character={character}
        onUpdateCharacter={setCharacter}
        ancestry={activeAncestry}
        heritage={activeHeritage}
        background={activeBackground}
        activeClass={activeClass}
        computedMods={abilityMods}
      />

      {/* Skill Training Modal */}
      <SkillTrainingModal
        isOpen={showSkillTrainingModal}
        onClose={() => setShowSkillTrainingModal(false)}
        character={character}
        onUpdateCharacter={setCharacter}
        mods={abilityMods}
        activeClass={activeClass}
        ancestry={activeAncestry}
        heritage={activeHeritage}
        background={activeBackground}
        mode={skillModalMode}
      />

      {/* Attribute Modifier Breakdown Modal */}
      {inspectingAttr && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div>
                <h3 className="text-base font-extrabold text-white">
                  {ATTRIBUTE_FULL_NAMES[inspectingAttr] || inspectingAttr} ({inspectingAttr})
                </h3>
                <p className="text-xs text-slate-400">
                  Active Level {character.level} Modifier Breakdown
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingAttr(null)}
                className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="divide-y divide-slate-800 rounded-lg border border-slate-800 bg-slate-950">
              {inspectingBreakdown.map((row, idx) => (
                <div
                  key={`${row.source}-${idx}`}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-100">{row.source}</div>
                    <div className="text-[11px] text-slate-400">{row.note}</div>
                  </div>
                  <div className="text-right font-mono">
                    <span
                      className={`font-bold ${
                        row.delta < 0
                          ? "text-rose-400"
                          : row.delta > 0
                          ? "text-emerald-300"
                          : "text-slate-400"
                      }`}
                    >
                      {row.displayChange}
                    </span>
                    <div className="text-[11px] text-slate-400">
                      Total: {row.runningTotal}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-200">
                Final {inspectingAttr} Modifier
              </span>
              <span className="font-mono text-xl font-extrabold text-amber-300">
                {(abilityMods[inspectingAttr] ?? 0) >= 0
                  ? `+${abilityMods[inspectingAttr] ?? 0}`
                  : abilityMods[inspectingAttr] ?? 0}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Header Speed & Max HP Breakdown Modals */}
      <StatBreakdownModal
        isOpen={inspectingHeaderStat === "speed"}
        onClose={() => setInspectingHeaderStat(null)}
        title="Movement Speed"
        subtitle={`Active Level ${character.level} Speed Breakdown`}
        breakdown={speedStats.breakdown}
        finalLabel="Final Speed"
        finalValue={`${speedStats.totalSpeed} ft`}
      />

      <StatBreakdownModal
        isOpen={inspectingHeaderStat === "maxhp"}
        onClose={() => setInspectingHeaderStat(null)}
        title="Maximum Hit Points"
        subtitle={`Active Level ${character.level} Max HP Breakdown`}
        breakdown={maxHPStats.breakdown}
        finalLabel="Final Max HP"
        finalValue={`${maxHPStats.totalMaxHP} HP`}
        extraNotes={maxHPStats.extraNotes}
      />

      {/* Footer Utilities */}
      <footer className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 pb-8 text-xs text-slate-400">
        <span>FF2E Character Builder • v{packageJson.version}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(JSON.stringify(character, null, 2));
            }}
            className="rounded-md border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-200 hover:border-amber-400"
          >
            Copy Build JSON
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedLevel(1);
              setCharacter(createFreshCharacter());
            }}
            className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 font-medium text-rose-200 hover:bg-rose-500/20"
          >
            Reset Build
          </button>
        </div>
      </footer>

      <PreviewAcceptModal
        isOpen={pickerState.isOpen}
        title={pickerConfig.title}
        mode={pickerConfig.mode}
        options={pickerConfig.options}
        currentSelectionId={
          pickerState.slot?.pickerMode === "feat-subchoice"
            ? character.featSubChoices?.[pickerState.slot.parentSlotKey]?.[
                pickerState.slot.subChoiceKey
              ]?.id || null
            : pickerState.slot?.pickerMode === "ancestry"
            ? character.ancestryId
            : pickerState.slot?.pickerMode === "heritage"
            ? character.heritageId
            : pickerState.slot?.pickerMode === "background"
            ? character.backgroundId
            : pickerState.slot?.pickerMode === "class"
            ? character.classId
            : pickerState.slot?.pickerMode === "subclass"
            ? character.subclassId
            : pickerState.slot?.pickerMode === "limit-style"
            ? character.limitStyle
            : pickerState.slot?.pickerMode === "limit-style-2"
            ? character.secondLimitStyle
            : pickerState.slot?.key
            ? character.selectedFeats?.[pickerState.slot.key]?.id || null
            : null
        }
        character={effectiveCharacter}
        subclass={activeSubclass}
        availableSubclasses={activeClass?.subclasses || []}
        mods={abilityMods}
        skillRanks={skillRankMap}
        perceptionRank={perceptionStats.rankNum}
        slotLevel={pickerState.slot?.level ?? null}
        onAccept={handleAcceptOption}
        onClose={() => setPickerState({ isOpen: false, slot: null })}
      />
    </div>
  );
}