import React, { useEffect, useMemo, useState } from "react";
import packageJson from "../package.json";

// 1. Data imports
import ancestriesData from "./data/ancestries.json";
import classesData from "./data/classes.json";
import limitBreaksData from "./data/limitBreaks.json";
import equipmentData from "./data/equipment.json";
import backgroundsData from "./data/backgrounds.json";
import spellsData from "./data/spells.json";
import pf2eSpellsData from "./data/pf2eSpells.json";
import archetypesData from "./data/archetypes.json";
import generalFeatsData from "./data/generalFeats.json";
import skillFeatsData from "./data/skillFeats.json";
import runesData from "./data/runes.json";

const ALL_SPELLS_COMBINED = [...spellsData, ...pf2eSpellsData];

// 2. Rules & Math Engine imports
import { ATTRIBUTE_KEYS } from "./engine/statsEngine";
import {
  computeSpeedStats,
  computeMaxHPStats,
  computePerceptionStats,
  computeInitiativeStats,
  computeSkillRankMap,
  computeArmorProficiencies,
  computeSavingThrowProficiencies,
  getActiveClassArchetypeAdjustments,
  getCannyAcumenInfo,
  rankTokenToNum,
  getAdoptedAncestryId,
  getAncestralParagonFeats,
  getSubChoiceBonusFeats
} from "./engine/featEffectsEngine";
import {
  getGrantedAbilitiesForCharacter,
  getActiveGrantedAbilities,
  getClassChoiceSlotsForLevel,
  computeFocusPoolStats
} from "./engine/grantedAbilitiesEngine";
import { computeGearEffects } from "./engine/gearEffectsEngine";
import { computeCharacterDefenses } from "./engine/defensesEngine";
import {
  buildPrimarySpellSlots,
  getEligibleTraditions,
  extractFeatInnateSpells
} from "./engine/spellEngine";

// 3. UI Component imports
import BuildSidebar, {
  getSlotsForLevel,
  computeRemainingLevel1AbilityChoices,
  computeRemainingSkillSelections
} from "./components/BuildSidebar";
import BuildSummaryPanel from "./components/BuildSummaryPanel";
import LevelAttributeBoostModal from "./components/LevelAttributeBoostModal";
import CombatModeBar from "./components/CombatModeBar";
import CharactersManagerModal from "./components/CharactersManagerModal";
import GlobalQuickSearch from "./components/GlobalQuickSearch";
import MenuSettingsDrawer from "./components/MenuSettingsDrawer";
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
import DMModeScreen from "./components/DMModeScreen";
import BestiaryPage from "./components/BestiaryPage";
import CloudSyncModal from "./components/CloudSyncModal";
import ToolsModal from "./components/ToolsModal";
import {
  checkForAppUpdates,
  installOrDownloadUpdate
} from "./services/appUpdater";
import {
  onAuthChange,
  pushCharacterToCloud,
  deleteCharacterFromCloud,
  syncRosterWithCloud,
  joinCampaignWithCharacter,
  pushMemberSnapshot,
  pushMemberRollToCampaign,
  leaveCampaign,
  subscribeToPlayerCommands
} from "./services/firebaseSync";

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
  const partialBoosts = {};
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

    // Apply daily Apex Item boost (PF2E Remaster: +1 or set to +4, whichever is higher)
    if (
      effectiveCharacter?.apexBoost?.attr &&
      String(effectiveCharacter.apexBoost.attr).toUpperCase() === attr
    ) {
      running = Math.max(running + 1, 4);
    }

    computed[attr] = running;
    partialBoosts[attr] = hasHalfBoost;
  }

  if (!effectiveCharacter.overrideAbilityMods) {
    return { mods: computed, partialBoosts };
  }

  const overridden = { ...computed };
  const overriddenPartials = {};
  for (const attr of ATTRIBUTE_KEYS) {
    if (
      effectiveCharacter.abilityModOverrides &&
      effectiveCharacter.abilityModOverrides[attr] !== undefined
    ) {
      overridden[attr] = Number(effectiveCharacter.abilityModOverrides[attr]) || 0;
      overriddenPartials[attr] = false;
    } else {
      overriddenPartials[attr] = partialBoosts[attr];
    }
  }
  return { mods: overridden, partialBoosts: overriddenPartials };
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
  const rows = steps.map((step, idx) => {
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

  if (
    effectiveCharacter?.apexBoost?.attr &&
    String(effectiveCharacter.apexBoost.attr).toUpperCase() === attr
  ) {
    const before = running;
    const after = Math.max(before + 1, 4);
    const gain = after - before;
    rows.push({
      source: `Apex Item (${effectiveCharacter.apexBoost.itemName || "Apex"})`,
      delta: gain,
      note:
        before < 3
          ? "Apex boost sets modifier to +4 (PF2E Remaster)"
          : "Apex boost increases modifier by +1 (PF2E Remaster)",
      displayChange: before < 3 ? `Set +4 (+${gain})` : "+1 (Apex)",
      runningTotal: `+${after}${hasHalfBoost ? " (partial)" : ""}`
    });
  }

  return rows;
}

export default function App() {
  const [activeTab, setActiveTab] = useState("build");
  const [screen, setScreen] = useState("start");
  const [bestiaryReturnScreen, setBestiaryReturnScreen] = useState("start");
  const [saveNotice, setSaveNotice] = useState("");
  const [inspectingAttr, setInspectingAttr] = useState(null);
  const [inspectingHeaderStat, setInspectingHeaderStat] = useState(null); // "speed" | "maxhp" | null
  const [showSetAbilitiesModal, setShowSetAbilitiesModal] = useState(false);
  const [showSkillTrainingModal, setShowSkillTrainingModal] = useState(false);
  const [skillModalMode, setSkillModalMode] = useState("initial");
  const [combatMode, setCombatMode] = useState(false);
  const [showCharactersModal, setShowCharactersModal] = useState(false);
  const [showQuickSearch, setShowQuickSearch] = useState(false);
  const [showMenuDrawer, setShowMenuDrawer] = useState(false);
  const [showToolsModal, setShowToolsModal] = useState(false);
  const [updateState, setUpdateState] = useState(null);
  const [levelBoostModalLevel, setLevelBoostModalLevel] = useState(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetNameInput, setResetNameInput] = useState("");
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("ff2e_theme") || "dark";
    } catch {
      return "dark";
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("ff2e_theme", theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && String(e.key || "").toLowerCase() === "k") {
        e.preventDefault();
        setShowQuickSearch((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Quietly check GitHub Releases once on startup (shows badge in Menu when an update is live)
  useEffect(() => {
    let active = true;
    checkForAppUpdates()
      .then((res) => {
        if (active && res && res.status === "update-available") {
          setUpdateState(res);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleCheckForUpdates = async () => {
    const res = await checkForAppUpdates();
    setUpdateState(res);
    if (res?.status === "update-available") {
      showToast(`Update available: v${res.latestVersion}!`);
    } else if (res?.status === "up-to-date") {
      showToast(`You're up to date on v${res.currentVersion}!`);
    }
    return res;
  };

  const handleInstallUpdate = async (info, onProgress) => {
    const res = await installOrDownloadUpdate(info, onProgress);
    if (!res?.ok) {
      showToast(`Update download failed: ${res?.error || "Unknown error"}`);
    } else if (res.launched) {
      showToast("Update downloaded and installer launched!");
    } else if (res.revealedInFolder) {
      showToast("Update downloaded — opened folder to run installer.");
    }
    return res;
  };

  const [authUser, setAuthUser] = useState(null);
  const [cloudSyncModal, setCloudSyncModal] = useState({
    isOpen: false,
    tab: "dm"
  });

  useEffect(() => {
    const unsub = onAuthChange((u) => setAuthUser(u));
    return () => unsub?.();
  }, []);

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
    enableLimitBreaks: false,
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

    // Include bonus feats selected via Heritage or Feat indented sub-choices (Hume, Natural Ambition, General Training, etc.)
    const bonusSubFeats = getSubChoiceBonusFeats({
      ...character,
      level: activeLvl,
      selectedFeats: activeSelectedFeats
    });
    for (const bsf of bonusSubFeats) {
      if (bsf.slotKey && !activeSelectedFeats[bsf.slotKey]) {
        activeSelectedFeats[bsf.slotKey] = bsf;
      }
    }

    const draftChar = {
      ...character,
      attributeBoostsByLevel: activeBoostsByLevel,
      selectedFeats: activeSelectedFeats,
      secondLimitStyle: activeLvl >= 10 ? character.secondLimitStyle : null
    };

    const draftGear = computeGearEffects(draftChar);
    const computedSpeed = computeSpeedStats(
      draftChar,
      activeAncestry,
      draftGear,
      activeHeritage
    );

    return {
      ...draftChar,
      baseSpeed: computedSpeed.baseSpeed,
      speedBonus: computedSpeed.speedBonus,
      totalSpeed: computedSpeed.totalSpeed
    };
  }, [character, activeAncestry, activeHeritage]);

  const gearEffects = useMemo(
    () => computeGearEffects(effectiveCharacter),
    [effectiveCharacter]
  );

  const speedStats = useMemo(
    () =>
      computeSpeedStats(
        effectiveCharacter,
        activeAncestry,
        gearEffects,
        activeHeritage
      ),
    [effectiveCharacter, activeAncestry, gearEffects, activeHeritage]
  );

  const showToast = (msg) => {
    setSaveNotice(msg);
    window.clearTimeout(window.__ff2eSaveTimer);
    window.__ff2eSaveTimer = window.setTimeout(() => {
      setSaveNotice("");
    }, 3000);
  };

  const persistRoster = (nextList) => {
    try {
      localStorage.setItem("ff2e_saved_characters", JSON.stringify(nextList));
    } catch {
      // ignore quota errors
    }
  };

  const handleSaveCharacter = () => {
    const idToUse = character.saveId || `char-${Date.now()}`;
    const savedName = character.name || "Unnamed Adventurer";
    const entryToSave = { ...character, saveId: idToUse, updatedAtMs: Date.now() };
    setCharacter(entryToSave);
    setSavedCharacters((prev) => {
      const next = [entryToSave, ...prev.filter((c) => c.saveId !== idToUse)];
      persistRoster(next);
      return next;
    });
    if (authUser && !authUser.isAnonymous && authUser.email) {
      pushCharacterToCloud(entryToSave)
        .then(() => showToast(`Saved "${savedName}" locally & synced to Cloud!`))
        .catch(() => showToast(`Saved "${savedName}" locally (cloud offline).`));
    } else {
      showToast(`Saved "${savedName}" to local storage!`);
    }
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
      persistRoster(next);
      return next;
    });
    if (authUser && !authUser.isAnonymous && authUser.email) {
      deleteCharacterFromCloud(saveId).catch(() => {});
    }
  };

  const handleSyncRosterWithCloud = async () => {
    const res = await syncRosterWithCloud(savedCharacters);
    setSavedCharacters(res.roster);
    persistRoster(res.roster);
    return res;
  };

  const handleDuplicateCharacter = (entry) => {
    const copy = {
      ...createFreshCharacter(),
      ...entry,
      saveId: `char-${Date.now()}`,
      name: `${entry.name || "Character"} (Copy)`
    };
    setSavedCharacters((prev) => {
      const next = [copy, ...prev];
      persistRoster(next);
      return next;
    });
    setCharacter(copy);
    setSelectedLevel(copy.level || 1);
    showToast(`Duplicated "${copy.name}"!`);
  };

  const handleImportCharacter = (parsed) => {
    const imported = {
      ...createFreshCharacter(),
      ...parsed,
      saveId: `char-${Date.now()}`
    };
    setSavedCharacters((prev) => {
      const next = [imported, ...prev];
      persistRoster(next);
      return next;
    });
    setCharacter(imported);
    setSelectedLevel(imported.level || 1);
    setShowCharactersModal(false);
    setScreen("builder");
    showToast(`Imported "${imported.name}"!`);
  };

  // Roster list always includes the currently active character (live) + all saved characters
  const combinedRoster = useMemo(() => {
    const curId = character.saveId || "active-char";
    const others = (savedCharacters || []).filter((c) => c.saveId !== curId);
    return [{ ...character, saveId: curId }, ...others];
  }, [character, savedCharacters]);

  const resolvedAttributes = useMemo(
    () =>
      computeResolvedModifiers(
        effectiveCharacter,
        activeAncestry,
        activeHeritage
      ),
    [effectiveCharacter, activeAncestry, activeHeritage]
  );

  const abilityMods = resolvedAttributes.mods;
  const partialBoosts = resolvedAttributes.partialBoosts;

  const featInnateSpells = useMemo(
    () =>
      extractFeatInnateSpells(
        effectiveCharacter,
        activeAncestry,
        activeHeritage,
        ALL_SPELLS_COMBINED
      ),
    [effectiveCharacter, activeAncestry, activeHeritage]
  );

  // Auto-apply / auto-remove the Encumbered condition whenever carried Bulk crosses 5 + STR
  const carriedBulkTotal = useMemo(() => {
    const inv = Array.isArray(character.inventory) ? character.inventory : [];
    const sum = inv.reduce((acc, item) => {
      const raw = String(item?.bulk ?? "").trim().toUpperCase();
      let val = 0;
      if (raw === "L") val = 0.1;
      else if (raw && raw !== "-" && raw !== "—" && raw !== "NEGLIGIBLE") {
        const n = Number(raw);
        val = Number.isFinite(n) && n > 0 ? n : 0;
      }
      return acc + val * (Number(item?.qty) || 1);
    }, 0);
    return (
      Math.floor(sum + 1e-6) +
      Math.round((sum - Math.floor(sum + 1e-6)) * 10) / 10
    );
  }, [character.inventory]);

  useEffect(() => {
    const encumberedThreshold = Math.max(1, 5 + (abilityMods?.STR ?? 0));
    const shouldBeEncumbered = carriedBulkTotal > encumberedThreshold;
    const list = Array.isArray(character.conditions) ? character.conditions : [];
    const existing = list.find(
      (c) => String(c?.id || "").toLowerCase() === "encumbered"
    );

    if (shouldBeEncumbered && !existing) {
      setCharacter((prev) => {
        const prevList = Array.isArray(prev.conditions) ? prev.conditions : [];
        if (prevList.some((c) => String(c?.id || "").toLowerCase() === "encumbered")) {
          return prev;
        }
        return {
          ...prev,
          conditions: [
            ...prevList,
            { id: "encumbered", name: "Encumbered", value: 1, autoEncumbered: true }
          ]
        };
      });
    } else if (!shouldBeEncumbered && existing?.autoEncumbered) {
      setCharacter((prev) => ({
        ...prev,
        conditions: (Array.isArray(prev.conditions) ? prev.conditions : []).filter(
          (c) => String(c?.id || "").toLowerCase() !== "encumbered"
        )
      }));
    }
  }, [carriedBulkTotal, abilityMods?.STR, character.conditions]);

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
        condPenalties,
        gearEffects
      ),
    [effectiveCharacter, abilityMods, activeClass, condPenalties, gearEffects]
  );

  const initiativeStats = useMemo(
    () =>
      computeInitiativeStats(effectiveCharacter, perceptionStats, gearEffects),
    [effectiveCharacter, perceptionStats, gearEffects]
  );

  const focusPoolStats = useMemo(
    () =>
      computeFocusPoolStats(
        effectiveCharacter,
        activeClass,
        ALL_SPELLS_COMBINED,
        activeSubclass
      ),
    [effectiveCharacter, activeClass, activeSubclass]
  );

  // Quick AC & Saving Throws summary for BuildSummaryPanel & CombatModeBar
  const quickDefenseStats = useMemo(() => {
    const lvl = Number(effectiveCharacter.level) || 1;
    const armorProfs = computeArmorProficiencies(effectiveCharacter, activeClass);
    const eqArmor =
      CATALOG_ARMOR.find((a) => a.id === effectiveCharacter.equippedArmorId) ||
      CATALOG_ARMOR.find((a) => a.id === "scale-mail") ||
      CATALOG_ARMOR[0] || { category: "unarmored", itemBonus: 0, dexCap: 5 };
    const eqShield =
      CATALOG_SHIELDS.find((s) => s.id === effectiveCharacter.equippedShieldId) ||
      CATALOG_SHIELDS.find((s) => s.id === "steel-shield") ||
      CATALOG_SHIELDS[0] || { acBonus: 1 };

    const rawUp = effectiveCharacter.armorUpgrades || {};
    const upMode = rawUp.upgradeMode || "pf2e";
    const potList =
      upMode === "materia"
        ? runesData.armorMateriaPotency || runesData.armorPotency
        : runesData.armorPotency;
    const resList =
      upMode === "materia"
        ? runesData.armorMateriaResilient || runesData.armorResilient
        : runesData.armorResilient;
    const potId =
      rawUp.potencyId ||
      (effectiveCharacter.armorRuneId === "potency-1"
        ? "armor-potency-1"
        : effectiveCharacter.armorRuneId === "potency-2"
        ? "armor-potency-2"
        : effectiveCharacter.armorRuneId === "potency-3"
        ? "armor-potency-3"
        : "none");
    const potBonus = potList.find((r) => r.id === potId)?.acBonus || 0;
    const resBonus =
      resList.find((r) => r.id === (rawUp.resilientId || "none"))?.saveBonus || 0;

    const armCat = String(eqArmor.category || "unarmored").toLowerCase();
    const armRank = armorProfs[armCat]?.rankNum ?? 0;
    const armProf = armRank > 0 ? lvl + armRank * 2 : 0;
    const dexCap =
      typeof eqArmor.dexCap === "number"
        ? Math.min(abilityMods.DEX ?? 0, eqArmor.dexCap)
        : abilityMods.DEX ?? 0;
    const armItemAc = (Number(eqArmor.itemBonus ?? eqArmor.acBonus) || 0) + potBonus;
    const itemAc = Math.max(armItemAc, Number(gearEffects?.acItemBonus?.bonus) || 0);
    const shieldBonus = effectiveCharacter.shieldRaised
      ? Number(eqShield.acBonus) || 1
      : 0;
    const acTotal =
      10 + dexCap + armProf + itemAc + shieldBonus - condPenalties.acPenalty;

    const saveProfs = computeSavingThrowProficiencies(
      effectiveCharacter,
      activeClass,
      activeSubclass
    );

    const calcSave = (key, attr, pen) => {
      const bestRank = saveProfs?.[key]?.rankNum ?? 0;
      const prof = bestRank > 0 ? lvl + bestRank * 2 : 0;
      const gearBonus = Number(gearEffects?.saveItemBonuses?.[key]?.bonus) || 0;
      const itemBonus = Math.max(resBonus, gearBonus);
      return prof + (abilityMods[attr] ?? 0) + itemBonus - pen;
    };

    return {
      acTotal,
      saves: {
        fort: calcSave("fortitude", "CON", condPenalties.fortPenalty),
        ref: calcSave("reflex", "DEX", condPenalties.refPenalty),
        will: calcSave("will", "WIS", condPenalties.willPenalty)
      }
    };
  }, [effectiveCharacter, activeClass, activeSubclass, abilityMods, gearEffects, condPenalties]);

  // Compute incomplete choices per level (1–20) for Build yellow-dot badges & summary checklist
  const incompleteByLevel = useMemo(() => {
    const map = {};
    const totalSkillIncreasesUsed = Object.values(
      character?.skillIncreasesBySkill || {}
    ).reduce((acc, v) => acc + (Number(v) || 0), 0);
    const classArchAdj = getActiveClassArchetypeAdjustments(character, activeClass);

    for (let lvl = 1; lvl <= 20; lvl += 1) {
      const missing = [];
      if (lvl === 1) {
        if (
          computeRemainingLevel1AbilityChoices(
            character,
            activeAncestry,
            activeHeritage,
            activeBackground
          ) > 0
        ) {
          missing.push("Set Abilities");
        }
        if (computeRemainingSkillSelections(character, activeClass, abilityMods) > 0) {
          missing.push("Skill Training");
        }
        if (!activeAncestry) missing.push("Ancestry");
        if (!activeHeritage) missing.push("Heritage");
        if (
          !character?.selectedFeats?.["ancestry-feat-1"] &&
          !character?.selectedFeats?.["ancestry-feat-lvl-1"]
        ) {
          missing.push("Ancestry Feat");
        }
        if (!activeBackground) missing.push("Background");
        if (!activeClass) missing.push("Class");
        if (
          activeClass &&
          Array.isArray(activeClass.subclasses) &&
          activeClass.subclasses.length > 0 &&
          !activeSubclass
        ) {
          missing.push(activeClass.subclassLabel || "Subclass");
        }
        if (
          !classArchAdj.noLevel1ClassFeat &&
          !character?.selectedFeats?.["class-feat-1"] &&
          !character?.selectedFeats?.["class-feat-lvl-1"]
        ) {
          missing.push("Class Feat");
        }
        if (Boolean(character?.enableLimitBreaks) && !character?.limitStyle) {
          missing.push("Limit Break Style");
        }
      }

      const levelSlots = getSlotsForLevel(lvl, character).filter(
        (s) => s.pickerMode !== "archetype-feat"
      );
      for (const s of levelSlots) {
        if (s.pickerMode === "ability-boosts") {
          const picked = (character?.attributeBoostsByLevel?.[lvl] || []).filter(Boolean);
          if (picked.length < 4) missing.push(`Attribute Boosts (${picked.length}/4)`);
        } else if (s.pickerMode === "skill-increase") {
          const expected = [3, 5, 7, 9, 11, 13, 15, 17, 19].filter((x) => x <= lvl).length;
          if (totalSkillIncreasesUsed < expected) missing.push("Skill Increase");
        } else {
          if (!character?.selectedFeats?.[s.key]) {
            missing.push(s.label);
          }
        }
      }

      const cChoices = getClassChoiceSlotsForLevel(activeClass, lvl, character);
      for (const cSlot of cChoices) {
        const chosenObj = character?.selectedFeats?.[cSlot.key];
        const chosenName =
          (typeof chosenObj === "object" && chosenObj?.name) ||
          (cSlot.saveCharacterField && character?.[cSlot.saveCharacterField]);
        if (!chosenName) missing.push(cSlot.label);
      }

      if (missing.length > 0) map[lvl] = missing;
    }
    return map;
  }, [
    character,
    activeAncestry,
    activeHeritage,
    activeBackground,
    activeClass,
    activeSubclass,
    abilityMods
  ]);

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

  const stealthStats = useMemo(() => {
    const lvl = Number(effectiveCharacter.level) || 1;
    const rankNum = Number(skillRankMap?.stealth ?? 0);
    const rankLabels = ["Untrained", "Trained", "Expert", "Master", "Legendary"];
    const rankLabel = rankLabels[rankNum] || "Untrained";
    const dexMod = Number(abilityMods?.DEX ?? 0);
    const hasUntrainedImp = Object.values(
      effectiveCharacter.selectedFeats || {}
    ).some(
      (f) =>
        f &&
        (String(f.id || "").toLowerCase() === "untrained-improvisation" ||
          String(f.name || "").toLowerCase() === "untrained improvisation")
    );
    const profBonus =
      rankNum > 0
        ? rankNum * 2 + lvl
        : hasUntrainedImp
        ? lvl >= 7
          ? lvl
          : Math.floor(lvl / 2)
        : 0;
    const itemBonusObj = gearEffects?.skillItemBonuses?.Stealth || null;
    const itemBonus = Number(itemBonusObj?.bonus ?? itemBonusObj ?? 0) || 0;
    const itemSource =
      typeof itemBonusObj === "object" && itemBonusObj?.source
        ? itemBonusObj.source
        : "Magic Item";

    // Condition penalties affecting DEX-based skill checks (Frightened, Sickened, Clumsy, Encumbered)
    const conds = Array.isArray(effectiveCharacter.conditions)
      ? effectiveCharacter.conditions
      : [];
    let statusPen = 0;
    for (const c of conds) {
      const cid = String(c?.id || "").toLowerCase();
      const val = Math.max(1, Number(c?.value) || 1);
      if (cid === "frightened" || cid === "sickened" || cid === "clumsy") {
        statusPen = Math.max(statusPen, val);
      } else if (cid === "encumbered") {
        statusPen = Math.max(statusPen, 1);
      }
    }

    const steps = [
      {
        source: "Dexterity Modifier",
        note: "Key attribute for Stealth",
        bonusType: "Attribute",
        delta: dexMod,
        displayChange: dexMod >= 0 ? `+${dexMod}` : `${dexMod}`
      },
      {
        source:
          rankNum > 0
            ? `Proficiency (${rankLabel})`
            : hasUntrainedImp
            ? "Untrained Improvisation"
            : "Proficiency (Untrained)",
        note:
          rankNum > 0
            ? `Rank ${rankNum} (+${rankNum * 2}) + Level ${lvl}`
            : hasUntrainedImp
            ? lvl >= 7
              ? `Full Level (+${lvl}) to untrained skills`
              : `Half Level (+${Math.floor(lvl / 2)}) to untrained skills`
            : "Untrained (+0)",
        bonusType: rankNum > 0 ? "Proficiency" : hasUntrainedImp ? "Feat" : "Base",
        delta: profBonus,
        displayChange: `+${profBonus}`
      }
    ];
    const activeBadges = [];
    if (itemBonus > 0) {
      steps.push({
        source: itemSource,
        note: "Item bonus to Stealth",
        bonusType: "Item",
        delta: itemBonus,
        displayChange: `+${itemBonus}`
      });
      activeBadges.push({ label: `+${itemBonus} Item`, type: "item", source: itemSource });
    }
    if (statusPen > 0) {
      steps.push({
        source: "Conditions",
        note: "Status penalty to DEX checks (Clumsy / Encumbered / Frightened / Sickened)",
        bonusType: "Penalty",
        delta: -statusPen,
        displayChange: `-${statusPen}`
      });
      activeBadges.push({ label: `-${statusPen} Cond`, type: "penalty", source: "Conditions" });
    }

    let running = 0;
    const breakdown = steps.map((s) => {
      running += s.delta;
      return {
        ...s,
        runningTotal: running >= 0 ? `+${running}` : `${running}`
      };
    });

    return {
      total: running,
      rankNum,
      rankLabel,
      activeBadges,
      breakdown
    };
  }, [effectiveCharacter, skillRankMap, abilityMods?.DEX, gearEffects]);

  const eligibleTraditions = useMemo(
    () => getEligibleTraditions(effectiveCharacter, activeClass, activeHeritage),
    [effectiveCharacter, activeClass, activeHeritage]
  );

  const primarySpellSlots = useMemo(
    () => buildPrimarySpellSlots(activeClass, effectiveCharacter.level, effectiveCharacter),
    [activeClass, effectiveCharacter]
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
          ...h,
          id: h.id,
          name: h.name,
          level: 1,
          actionCost: h.actionCost || "passive",
          traits: h.traits || [activeAncestry?.name, "Heritage"].filter(Boolean),
          ignoreConditions: h.ignoreConditions,
          description: h.description
        }))
      };
    }

    if (slot.pickerMode === "background") {
      return {
        title: "Choose Background",
        mode: "feat",
        options: backgroundsData.map((b) => ({
          ...b,
          id: b.id,
          name: b.name,
          level: 1,
          actionCost: "passive",
          isBackground: true,
          traits: Array.from(
            new Set(
              [
                "Background",
                b.rarity && b.rarity !== "Common" ? b.rarity : null
              ].filter(Boolean)
            )
          ),
          description: b.description || ""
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
        mode: "subclass",
        options: (activeClass?.subclasses || []).map((sc) => ({
          ...sc,
          id: sc.id,
          name: sc.name,
          level: 1,
          actionCost: sc.actionCost || "passive",
          traits: Array.from(
            new Set([
              activeClass?.name,
              label,
              ...(Array.isArray(sc.traits) ? sc.traits : [])
            ].filter(Boolean))
          ),
          summary: sc.summary || "",
          abilities: Array.isArray(sc.abilities) ? sc.abilities : [],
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

      // Collect owned dedication ids/names so Archetype tab ONLY shows feats whose Dedication has been taken
      const normDedKey = (s) =>
        String(s || "")
          .trim()
          .toLowerCase()
          .replace(/[’‘`]/g, "'")
          .replace(/\s+/g, " ");
      const ownedDedicationKeys = new Set();
      for (const [sKey, entry] of Object.entries(character?.selectedFeats || {})) {
        if (!entry || typeof entry !== "object") continue;
        // Ignore the slot currently being edited when checking if a dedication is already owned
        if (slot?.key && sKey === slot.key) continue;
        const nName = normDedKey(entry.name);
        const nId = normDedKey(entry.id);
        if (nName) ownedDedicationKeys.add(nName);
        if (nId) ownedDedicationKeys.add(nId);
      }

      for (const arch of archetypesData || []) {
        const dedObj = arch.dedicationFeat || null;
        const dedOwned = Boolean(
          dedObj &&
            (ownedDedicationKeys.has(normDedKey(dedObj.name)) ||
              ownedDedicationKeys.has(normDedKey(dedObj.id)))
        );

        if (dedObj && (dedObj.level ?? 2) <= slot.level) {
          dedicationFeats.push({
            ...dedObj,
            multiclassClassId: dedObj.multiclassClassId || arch.multiclassClassId || null,
            requiredClass: dedObj.requiredClass || (Array.isArray(arch.allowedClasses) && arch.allowedClasses.length === 1 ? arch.allowedClasses[0] : null),
            requiredSlotLevel: dedObj.requiredSlotLevel || null,
            category: "dedication",
            tab: "dedication",
            traits: Array.from(
              new Set(
                [
                  ...(dedObj.traits || []),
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
            // Non-dedication archetype feats ONLY show after the user has taken the archetype's Dedication!
            if (!isDedication && !dedOwned) {
              continue;
            }
            const bucket = isDedication ? dedicationFeats : archetypeFeats;
            bucket.push({
              ...af,
              parentDedicationId: af.parentDedicationId || dedObj?.id || null,
              parentDedicationName: af.parentDedicationName || dedObj?.name || null,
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
        const nextSub = { ...(prev.featSubChoices || {}) };
        delete nextSub.heritage;
        return {
          ...prev,
          ancestryId: chosen.id,
          heritageId: "",
          ancestryFreeBoosts: [],
          featSubChoices: nextSub
        };
      }
      if (slot.pickerMode === "heritage") {
        const isSwitchingHeritage = prev.heritageId && prev.heritageId !== chosen.id;
        const nextSub = { ...(prev.featSubChoices || {}) };
        if (isSwitchingHeritage) delete nextSub.heritage;
        return {
          ...prev,
          heritageId: chosen.id,
          ancestryFreeBoosts: [],
          featSubChoices: nextSub
        };
      }
      if (slot.pickerMode === "background") {
        const isSwitchingBg = prev.backgroundId && prev.backgroundId !== chosen.id;
        return {
          ...prev,
          backgroundId: chosen.id,
          backgroundBoosts: [],
          backgroundFreeBoosts: [],
          backgroundCustomLore: isSwitchingBg ? "" : prev.backgroundCustomLore || "",
          backgroundChosenSkill: isSwitchingBg ? "" : prev.backgroundChosenSkill || ""
        };
      }
      if (slot.pickerMode === "class") {
        const isSwitchingClass = prev.classId && prev.classId !== chosen.id;
        const cleanedFeats = isSwitchingClass
          ? Object.fromEntries(
              Object.entries(prev.selectedFeats || {}).filter(
                ([k]) =>
                  !k.startsWith("class-choice-") && !k.startsWith("class-feat-")
              )
            )
          : prev.selectedFeats || {};
        const cleanedSubChoices = isSwitchingClass
          ? Object.fromEntries(
              Object.entries(prev.featSubChoices || {}).filter(
                ([k]) =>
                  !k.startsWith("class-choice-") && !k.startsWith("class-feat-")
              )
            )
          : prev.featSubChoices || {};

        return {
          ...prev,
          classId: chosen.id,
          subclassId: "",
          classBoosts: [],
          classTrainedSkills: [],
          selectedFeats: cleanedFeats,
          featSubChoices: cleanedSubChoices,
          ...(isSwitchingClass
            ? {
                classCompanion: null,
                perfectionSave: "",
                secondPerfectionSave: "",
                thirdPerfectionSave: "",
                fighterWeaponGroup5: "",
                fighterWeaponGroup13: "",
                preparedSpells: {},
                expendedSpellSlots: {},
                expendedPoolSlots: {},
                signatureSpells: {},
                spellbook: [],
                bonusSpellsByRank: {},
                knownFocusSpells: [],
                currentFocusPoints: undefined,
                activeSummons: {}
              }
            : {})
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

      const extraPatch = {};
      if (slot.key === "class-choice-reaper-avatar" && chosen?.id) {
        const defaultVariants = {
          voidsent: "marauding",
          "sin-eater": "unforgiven",
          wyvern: "offensive"
        };
        const prevComp = prev.classCompanion || {};
        extraPatch.classCompanion = {
          ...prevComp,
          typeId: chosen.id,
          variantId:
            prevComp.typeId === chosen.id && prevComp.variantId
              ? prevComp.variantId
              : defaultVariants[chosen.id] || "marauding"
        };
      }

      return {
        ...prev,
        ...extraPatch,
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

  // Gather all heritages from primary + adopted ancestry so PreviewAcceptModal checks heritage prerequisites accurately
  const allRelevantHeritages = useMemo(() => {
    const adoptedId = getAdoptedAncestryId(character);
    const adoptedAnc = adoptedId
      ? ancestriesData.find((a) => a.id === adoptedId) || null
      : null;
    return [
      ...(activeAncestry?.heritages || []),
      ...(adoptedAnc?.heritages || [])
    ];
  }, [activeAncestry, character]);

  // Live DM Campaign summary snapshot (used ONLY when this character is shared with a DM)
  const dmMemberSummary = useMemo(() => {
    const lvl = Number(effectiveCharacter.level) || 1;
    const condPen = computeConditionPenalties(effectiveCharacter.conditions || []);
    const SKILL_STATS = {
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
    const skillMods = {};
    for (const [skName, rankVal] of Object.entries(skillRankMap || {})) {
      const statKey = SKILL_STATS[skName] || "INT";
      const statMod = Number(abilityMods?.[statKey]) || 0;
      const r = Number(rankVal) || 0;
      const profBonus = r > 0 ? lvl + r * 2 : 0;
      const itemBonus = Number(gearEffects?.skillItemBonuses?.[skName]) || 0;
      const total = statMod + profBonus + itemBonus + (condPen.globalCheckPenalty || 0);
      skillMods[skName] = { total, rank: r };
    }
    const curHP =
      character.currentHP === null || character.currentHP === undefined
        ? maxHP
        : Number(character.currentHP);

    const charDefenses = computeCharacterDefenses(
      effectiveCharacter,
      activeClass,
      activeSubclass,
      activeHeritage,
      activeGrantedAbilities,
      abilityMods
    );
    const compactDefenses = {
      resistances: (charDefenses.resistances || []).map((r) => ({
        type: r.type,
        value: r.value,
        sources: (r.sources || []).map((s) => s.sourceName).filter(Boolean)
      })),
      immunities: (charDefenses.immunities || []).map((im) => ({
        type: im.type,
        sources: (im.sources || []).map((s) => s.sourceName).filter(Boolean)
      })),
      weaknesses: (charDefenses.weaknesses || []).map((w) => ({
        type: w.type,
        value: w.value,
        sources: (w.sources || []).map((s) => s.sourceName).filter(Boolean)
      }))
    };

    const activeSummonsSummary = Object.values(character.activeSummons || {})
      .filter((s) => s && s.creature)
      .map((s) => ({
        spellName: s.spellName || "Summon",
        castRank: Number(s.castRank) || 1,
        creatureName: s.creature.name || "Summoned Creature",
        creatureLevel: s.creature.level ?? 0,
        ac: s.creature.ac ?? 10,
        currentHp:
          s.currentHp !== null && s.currentHp !== undefined
            ? Number(s.currentHp)
            : Number(s.creature.hp) || 10,
        maxHp: Number(s.creature.hp) || 10,
        tempHp: Number(s.tempHp) || 0
      }));

    return {
      level: lvl,
      ancestryName: activeAncestry?.name || "No Ancestry",
      className: activeClass?.name || "No Class",
      subclassName: activeSubclass?.name || "",
      currentHP: curHP,
      maxHP,
      tempHP: Number(character.tempHP) || 0,
      ac: quickDefenseStats.acTotal,
      fort: quickDefenseStats.saves?.fortitude ?? 0,
      ref: quickDefenseStats.saves?.reflex ?? 0,
      will: quickDefenseStats.saves?.will ?? 0,
      perception: perceptionStats.total,
      initiativeBonus: initiativeStats.total,
      initiative:
        initiativeStats.perceptionInitiativeTotal ??
        perceptionStats.total + initiativeStats.total,
      stealth: skillMods.Stealth?.total ?? (Number(abilityMods?.DEX) || 0),
      speed: speedStats.totalSpeed,
      senses: activeAncestry?.senses || ["Normal Vision"],
      languages: Array.isArray(character.languages) ? character.languages : ["Common"],
      focusPoints: Number(character.focusPoints) || 0,
      maxFocusPoints: focusPoolStats.maxFocusPoints || 0,
      conditions: Array.isArray(character.conditions) ? character.conditions : [],
      defenses: compactDefenses,
      activeSummons: activeSummonsSummary,
      gil: Number(character.gil) || 0,
      skillMods
    };
  }, [
    effectiveCharacter,
    character,
    skillRankMap,
    abilityMods,
    gearEffects,
    maxHP,
    activeAncestry,
    activeHeritage,
    activeClass,
    activeSubclass,
    activeGrantedAbilities,
    quickDefenseStats,
    perceptionStats,
    initiativeStats,
    speedStats,
    focusPoolStats
  ]);

  // Debounced auto-push to DM Campaign ONLY when this character is actively shared
  const activeCampaignCode = character?.campaignSync?.code || null;
  const activeCampaignMemberId = character?.campaignSync?.memberId || null;
  const activeCampaignOwnerUid = character?.campaignSync?.ownerUid || null;
  const activeCampaignPlayerName = character?.campaignSync?.playerName || "Player";

  const handleRollCompleted = (rollEntry, updatedHistory) => {
    if (!activeCampaignCode || !activeCampaignMemberId || !rollEntry) return;
    pushMemberRollToCampaign({
      code: activeCampaignCode,
      memberId: activeCampaignMemberId,
      rollEntry,
      recentHistory: updatedHistory
    }).catch(() => {});
  };

  useEffect(() => {
    if (!activeCampaignCode || !activeCampaignMemberId) return undefined;
    const timer = setTimeout(() => {
      pushMemberSnapshot({
        code: activeCampaignCode,
        memberId: activeCampaignMemberId,
        playerName: activeCampaignPlayerName,
        character,
        summary: dmMemberSummary
      }).catch(() => {
        // Silent retry on next change if offline
      });
    }, 1800);
    return () => clearTimeout(timer);
  }, [
    activeCampaignCode,
    activeCampaignMemberId,
    activeCampaignPlayerName,
    character,
    dmMemberSummary
  ]);

  // Real-time DM Command receiver (HP, Temp HP, Conditions, Gear, Gil)
  useEffect(() => {
    if (!activeCampaignCode || !activeCampaignOwnerUid || !activeCampaignMemberId) {
      return undefined;
    }
    const unsub = subscribeToPlayerCommands(
      activeCampaignCode,
      activeCampaignOwnerUid,
      activeCampaignMemberId,
      (cmd, markDone) => {
        const p = cmd.payload || {};
        if (cmd.type === "damage") {
          const amt = Math.max(0, Math.floor(Number(p.amount) || 0));
          setCharacter((prev) => {
            const curTemp = Number(prev.tempHP) || 0;
            const curHp =
              prev.currentHP === null || prev.currentHP === undefined
                ? maxHP
                : Number(prev.currentHP);
            const absorbed = Math.min(curTemp, amt);
            const rem = amt - absorbed;
            return {
              ...prev,
              tempHP: curTemp - absorbed,
              currentHP: Math.max(0, curHp - rem)
            };
          });
          showToast(`DM dealt ${amt} damage!`);
        } else if (cmd.type === "heal") {
          const amt = Math.max(0, Math.floor(Number(p.amount) || 0));
          setCharacter((prev) => {
            const curHp =
              prev.currentHP === null || prev.currentHP === undefined
                ? maxHP
                : Number(prev.currentHP);
            return {
              ...prev,
              currentHP: Math.min(maxHP, curHp + amt)
            };
          });
          showToast(`DM healed you for ${amt} HP!`);
        } else if (cmd.type === "tempHP") {
          const amt = Math.max(0, Math.floor(Number(p.amount) || 0));
          setCharacter((prev) => ({ ...prev, tempHP: amt }));
          showToast(`DM set your Temp HP to ${amt}!`);
        } else if (cmd.type === "addCondition" && p.name) {
          setCharacter((prev) => {
            const prevConds = Array.isArray(prev.conditions) ? prev.conditions : [];
            const filtered = prevConds.filter(
              (c) =>
                String(c.id || c.name).toLowerCase() !==
                String(p.id || p.name).toLowerCase()
            );
            return {
              ...prev,
              conditions: [
                ...filtered,
                {
                  id: p.id || String(p.name).toLowerCase().replace(/\s+/g, "-"),
                  name: p.name,
                  hasValue: Boolean(p.hasValue),
                  value: p.hasValue ? Number(p.value) || 1 : null
                }
              ]
            };
          });
          showToast(
            `DM applied ${p.name}${p.hasValue && p.value ? ` ${p.value}` : ""}!`
          );
        } else if (cmd.type === "removeCondition") {
          setCharacter((prev) => ({
            ...prev,
            conditions: (prev.conditions || []).filter(
              (c) =>
                String(c.id || "").toLowerCase() !== String(p.id || "").toLowerCase() &&
                String(c.name || "").toLowerCase() !== String(p.name || "").toLowerCase()
            )
          }));
          showToast(`DM removed ${p.name || "condition"}!`);
        } else if (cmd.type === "giveItem" && p.item?.name) {
          setCharacter((prev) => {
            const inv = Array.isArray(prev.inventory) ? [...prev.inventory] : [];
            const idx = inv.findIndex((x) => x.id === p.item.id);
            if (idx >= 0) {
              inv[idx] = { ...inv[idx], qty: (Number(inv[idx].qty) || 1) + 1 };
            } else {
              inv.push({
                ...p.item,
                qty: 1,
                invested: false
              });
            }
            return { ...prev, inventory: inv };
          });
          showToast(`DM gave you ${p.item.name}!`);
        } else if (cmd.type === "removeItem" && p.itemId) {
          setCharacter((prev) => {
            const inv = (prev.inventory || [])
              .map((x) =>
                x.id === p.itemId
                  ? { ...x, qty: (Number(x.qty) || 1) - 1 }
                  : x
              )
              .filter((x) => (Number(x.qty) || 0) > 0);
            return { ...prev, inventory: inv };
          });
          showToast(`DM removed 1× ${p.itemName || "item"}.`);
        } else if (cmd.type === "adjustGil") {
          const delta = Number(p.delta) || 0;
          setCharacter((prev) => ({
            ...prev,
            gil: Math.max(0, Math.round(((Number(prev.gil) || 0) + delta) * 100) / 100)
          }));
          showToast(
            delta >= 0
              ? `DM gave you +${delta} Gil!`
              : `DM deducted ${Math.abs(delta)} Gil.`
          );
        }
        markDone?.();
      }
    );
    return () => unsub?.();
  }, [activeCampaignCode, activeCampaignOwnerUid, activeCampaignMemberId, maxHP]);

  const handleJoinCampaign = async ({ code, playerName }) => {
    const ensuredSaveId = character.saveId || `char-${Date.now()}`;
    const charWithId = { ...character, saveId: ensuredSaveId };
    const syncInfo = await joinCampaignWithCharacter({
      code,
      playerName,
      character: charWithId,
      summary: dmMemberSummary
    });
    const updated = { ...charWithId, campaignSync: syncInfo };
    setCharacter(updated);
    setSavedCharacters((prev) => {
      const next = [updated, ...prev.filter((c) => c.saveId !== ensuredSaveId)];
      persistRoster(next);
      return next;
    });
  };

  const handleLeaveCampaign = async () => {
    if (character?.campaignSync) {
      await leaveCampaign({
        code: character.campaignSync.code,
        memberId: character.campaignSync.memberId
      });
    }
    setCharacter((prev) => {
      const next = { ...prev };
      delete next.campaignSync;
      return next;
    });
  };

  if (screen === "dm") {
    return (
      <>
        {saveNotice && (
          <div className="fixed bottom-5 right-4 left-4 z-50 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-xl border border-emerald-400/50 bg-slate-900 px-4 py-3 text-sm font-semibold text-emerald-200 shadow-2xl sm:left-auto sm:right-5">
            <span>{saveNotice}</span>
            <button
              type="button"
              onClick={() => setSaveNotice("")}
              className="rounded border border-emerald-500/30 px-2 py-0.5 text-xs text-emerald-300"
            >
              OK
            </button>
          </div>
        )}
        <DMModeScreen
          onBack={() => setScreen("start")}
          onGoBuilder={() => setScreen("builder")}
          onOpenQuickSearch={() => setShowQuickSearch(true)}
          onOpenTools={() => setShowToolsModal(true)}
          onOpenBestiary={() => {
            setBestiaryReturnScreen("dm");
            setScreen("bestiary");
          }}
          showToast={showToast}
        />
        <GlobalQuickSearch
          isOpen={showQuickSearch}
          onClose={() => setShowQuickSearch(false)}
          spells={ALL_SPELLS_COMBINED}
          generalFeats={generalFeatsData}
          skillFeats={skillFeatsData}
          classes={classesData}
          ancestries={ancestriesData}
          backgrounds={backgroundsData}
          archetypes={archetypesData}
          equipment={equipmentData}
          includeBestiary={true}
        />
        <ToolsModal
          isOpen={showToolsModal}
          onClose={() => setShowToolsModal(false)}
          theme={theme}
          onChangeTheme={setTheme}
          onRollCompleted={handleRollCompleted}
        />
      </>
    );
  }

  if (screen === "bestiary") {
    return (
      <BestiaryPage
        onBack={() => setScreen(bestiaryReturnScreen || "start")}
      />
    );
  }

  if (screen === "start") {
    return (
      <>
        <StartScreen
          savedCharacters={savedCharacters}
          ancestries={ancestriesData}
          classes={classesData}
          theme={theme}
          onChangeTheme={setTheme}
          authUser={authUser}
          updateState={updateState}
          onCheckForUpdates={handleCheckForUpdates}
          onInstallUpdate={handleInstallUpdate}
          onNewCharacter={() => {
            setCharacter(createFreshCharacter());
            setSelectedLevel(1);
            setActiveTab("build");
            setScreen("builder");
          }}
          onLoadCharacter={handleLoadCharacter}
          onDeleteCharacter={handleDeleteCharacter}
          onOpenQuickSearch={() => setShowQuickSearch(true)}
          onOpenDMMode={() => setScreen("dm")}
          onOpenBestiary={() => {
            setBestiaryReturnScreen("start");
            setScreen("bestiary");
          }}
          onOpenCloudSync={() =>
            setCloudSyncModal({ isOpen: true, tab: "account" })
          }
        />
        <GlobalQuickSearch
          isOpen={showQuickSearch}
          onClose={() => setShowQuickSearch(false)}
          spells={ALL_SPELLS_COMBINED}
          generalFeats={generalFeatsData}
          skillFeats={skillFeatsData}
          classes={classesData}
          ancestries={ancestriesData}
          backgrounds={backgroundsData}
          archetypes={archetypesData}
          equipment={equipmentData}
        />
        <CloudSyncModal
          isOpen={cloudSyncModal.isOpen}
          initialTab={cloudSyncModal.tab}
          onClose={() => setCloudSyncModal((prev) => ({ ...prev, isOpen: false }))}
          character={character}
          authUser={authUser}
          onJoinCampaign={handleJoinCampaign}
          onPushSnapshotNow={() =>
            pushMemberSnapshot({
              code: activeCampaignCode,
              memberId: activeCampaignMemberId,
              playerName: activeCampaignPlayerName,
              character,
              summary: dmMemberSummary
            })
          }
          onLeaveCampaign={handleLeaveCampaign}
          onSyncRosterNow={handleSyncRosterWithCloud}
          onOpenDMMode={() => setScreen("dm")}
        />
      </>
    );
  }

  return (
    <div className="mobile-safe-bottom min-h-screen bg-slate-950 text-slate-100">
      {saveNotice && (
        <div className="fixed bottom-5 right-4 left-4 z-50 mx-auto flex max-w-sm items-center justify-between gap-3 rounded-xl border border-emerald-400/50 bg-slate-900 px-4 py-3 text-sm font-semibold text-emerald-200 shadow-2xl sm:left-auto sm:right-5">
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

      {/* Top Character Header Bar + 12-Tab Hotbar (Mobile Safe-Area Aware) */}
      <header className="mobile-safe-top sticky top-0 z-30 border-b border-slate-800 bg-slate-900/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 sm:px-6 sm:py-3">
          {/* Top-Left Settings/Menu Button + Character Name & Summary */}
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMenuDrawer(true)}
              aria-label="Open Menu and Settings"
              title="Menu, Save, Characters, Copy JSON, Theme & Settings"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-base font-bold text-slate-200 transition hover:border-amber-400 hover:text-amber-300"
            >
              ☰
            </button>
            <input
              type="text"
              value={character.name}
              onChange={(e) => setCharacter((prev) => ({ ...prev, name: e.target.value }))}
              className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm font-bold text-white focus:border-amber-400 focus:outline-none sm:max-w-[210px] sm:text-base"
            />
            <span className="hidden rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300 md:inline-block">
              {activeAncestry?.name || "No Ancestry"} • {activeClass?.name || "No Class"} • Active Lv {character.level}
            </span>
            {activeCampaignCode && (
              <button
                type="button"
                onClick={() => setCloudSyncModal({ isOpen: true, tab: "dm" })}
                className="flex items-center gap-1.5 rounded-md border border-emerald-500/45 bg-emerald-500/15 px-2 py-1 font-mono text-[11px] font-bold text-emerald-200 transition hover:bg-emerald-500/25"
                title="Live synced with DM — click to manage"
              >
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>DM: {activeCampaignCode}</span>
              </button>
            )}
          </div>

          {/* Right Controls: Combat Mode, Quick Search, Fixed-Height Speed / Gil / Max HP */}
          <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCombatMode((prev) => !prev)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-extrabold transition ${
                  combatMode
                    ? "border-rose-400 bg-rose-500 text-white shadow-sm"
                    : "border-rose-500/40 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20"
                }`}
                title="Toggle sticky Combat HUD across all pages"
              >
                ⚔ {combatMode ? "Combat ON" : "Combat"}
              </button>

              <button
                type="button"
                onClick={() => setShowQuickSearch(true)}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-amber-400 hover:text-white"
                title="Quick Search Compendium (Ctrl+K)"
              >
                <span>Search</span>
                <kbd className="hidden rounded border border-slate-700 bg-slate-900 px-1 py-0.5 font-mono text-[10px] text-slate-400 lg:inline">
                  Ctrl+K
                </kbd>
              </button>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setInspectingHeaderStat("speed")}
                title={
                  [
                    `Speed: ${speedStats.totalSpeed} ft`,
                    speedStats.additionalSpeeds?.length > 0
                      ? speedStats.additionalSpeeds
                          .map((s) => `${s.type} ${s.speed} ft`)
                          .join(", ")
                      : "",
                    speedStats.activeBadges.length > 0
                      ? speedStats.activeBadges.map((b) => b.label).join(", ")
                      : ""
                  ]
                    .filter(Boolean)
                    .join(" • ") + " • Click for details"
                }
                className={`group rounded-lg border px-2.5 py-1 text-center transition sm:px-3 ${
                  speedStats.activeBadges.length > 0 ||
                  speedStats.additionalSpeeds?.length > 0
                    ? "border-emerald-400/60 bg-emerald-500/15 hover:border-emerald-300"
                    : "border-sky-500/30 bg-sky-500/10 hover:border-sky-400"
                }`}
              >
                <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-sky-300">
                  <span>Speed</span>
                  {speedStats.additionalSpeeds?.length > 0 && (
                    <span className="rounded bg-sky-500/25 px-1 font-mono text-[9px] text-sky-200">
                      +{speedStats.additionalSpeeds.length}
                    </span>
                  )}
                </div>
                <div
                  className={`font-mono text-sm font-extrabold sm:text-base ${
                    speedStats.activeBadges.length > 0
                      ? "text-emerald-200"
                      : "text-white"
                  }`}
                >
                  {speedStats.totalSpeed} ft
                </div>
              </button>

              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-center sm:px-3">
                <div className="text-[10px] font-bold uppercase text-amber-300">Gil</div>
                <div className="font-mono text-sm font-extrabold text-white sm:text-base">
                  {character.gil ?? 0}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setInspectingHeaderStat("maxhp")}
                title="Click to view Max HP math breakdown"
                className={`group rounded-lg border px-2.5 py-1 text-center transition sm:px-3 ${
                  maxHPStats.toughnessBonus > 0
                    ? "border-emerald-400/70 bg-emerald-500/20 hover:border-emerald-300"
                    : "border-emerald-500/40 bg-emerald-500/10 hover:border-emerald-400"
                }`}
              >
                <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-emerald-300">
                  <span>Max HP</span>
                </div>
                <div
                  className={`font-mono text-sm font-extrabold sm:text-base ${
                    maxHPStats.toughnessBonus > 0
                      ? "text-emerald-200"
                      : "text-white"
                  }`}
                >
                  {maxHP}
                </div>
              </button>
            </div>
          </div>
        </div>

        <nav
          aria-label="Character Sheet Sections"
          className="border-t border-slate-800/90 bg-slate-950/90 px-3 sm:px-6"
        >
          <div className="no-scrollbar mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto py-1.5">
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

        {/* Toggleable Combat Mode Sticky HUD */}
        {combatMode && (
          <CombatModeBar
            character={effectiveCharacter}
            onUpdateCharacter={setCharacter}
            mods={abilityMods}
            activeClass={activeClass}
            subclass={activeSubclass}
            catalogWeapons={CATALOG_WEAPONS}
            maxHP={maxHP}
            acTotal={quickDefenseStats.acTotal}
            saves={quickDefenseStats.saves}
            perceptionTotal={perceptionStats.total}
            initiativeTotal={initiativeStats.total}
            focusPoolStats={focusPoolStats}
            onOpenOffense={() => setActiveTab("offense")}
            onClose={() => setCombatMode(false)}
          />
        )}
      </header>

      {/* Main Workspace */}
      <main className="mx-auto max-w-7xl space-y-5 p-3 sm:space-y-6 sm:p-6">
        <section
          aria-label="Attribute Modifiers"
          className="grid grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-slate-900/90 p-3 sm:grid-cols-6"
        >
          {ATTRIBUTE_KEYS.map((attr) => {
            const mod = abilityMods[attr] ?? 0;
            const isPartial = Boolean(partialBoosts?.[attr]);
            return (
              <button
                key={attr}
                type="button"
                onClick={() => setInspectingAttr(attr)}
                title={
                  isPartial
                    ? `${ATTRIBUTE_FULL_NAMES[attr] || attr} has a partial boost (1 more boost needed to reach +${mod + 1}) • Click for breakdown`
                    : `Click to view ${ATTRIBUTE_FULL_NAMES[attr] || attr} math breakdown`
                }
                className={`group rounded-lg border py-2 text-center transition hover:border-amber-400/70 hover:bg-slate-900 ${
                  isPartial
                    ? "border-emerald-500/40 bg-emerald-950/20"
                    : "border-slate-800 bg-slate-950/80"
                }`}
              >
                <div className="flex items-center justify-center gap-1 text-[11px] font-bold tracking-wider text-slate-400 group-hover:text-slate-200">
                  <span>{attr}</span>
                  <span className="text-[9px] text-amber-400/80 opacity-0 transition group-hover:opacity-100">
                    Math
                  </span>
                </div>
                <div className="inline-flex items-center justify-center gap-0.5 font-mono text-lg font-extrabold text-amber-300">
                  <span>{mod >= 0 ? `+${mod}` : mod}</span>
                  {isPartial && (
                    <span className="text-xs font-black text-emerald-400">↑</span>
                  )}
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
                onOpenLevelBoosts={(lvl) => setLevelBoostModalLevel(lvl)}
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
                onSelectSubChoice={(parentKey, subKey, chosen) => {
                  if (!parentKey || !subKey) return;
                  setCharacter((prev) => {
                    const prevParent = { ...((prev.featSubChoices || {})[parentKey] || {}) };
                    if (chosen === null || chosen === undefined) {
                      delete prevParent[subKey];
                    } else {
                      prevParent[subKey] = chosen;
                    }
                    return {
                      ...prev,
                      featSubChoices: {
                        ...(prev.featSubChoices || {}),
                        [parentKey]: prevParent
                      }
                    };
                  });
                }}
                ancestry={activeAncestry}
                heritage={activeHeritage}
                background={activeBackground}
                activeClass={activeClass}
                subclass={activeSubclass}
                onUpdateCharacter={setCharacter}
                mods={abilityMods}
                resolvedNames={resolvedNames}
                allAncestries={ancestriesData}
                catalogWeapons={CATALOG_WEAPONS}
                grantedAbilities={allGrantedAbilities}
                incompleteByLevel={incompleteByLevel}
              />
            </div>

            <div className="lg:col-span-7">
              <BuildSummaryPanel
                character={character}
                selectedLevel={selectedLevel}
                onSelectLevel={setSelectedLevel}
                onNavigateTab={setActiveTab}
                ancestry={activeAncestry}
                heritage={activeHeritage}
                background={activeBackground}
                activeClass={activeClass}
                subclass={activeSubclass}
                mods={abilityMods}
                partialBoosts={partialBoosts}
                maxHP={maxHP}
                acTotal={quickDefenseStats.acTotal}
                speedTotal={speedStats.totalSpeed}
                perceptionTotal={perceptionStats.total}
                initiativeTotal={initiativeStats.total}
                saves={quickDefenseStats.saves}
                incompleteByLevel={incompleteByLevel}
                gearEffects={gearEffects}
              />
            </div>
          </div>
        )}

        {activeTab === "about" && (
          <AboutTab
            character={effectiveCharacter}
            onUpdateCharacter={setCharacter}
            mods={abilityMods}
            partialBoosts={partialBoosts}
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
            activeSubclass={activeSubclass}
            activeHeritage={activeHeritage}
            grantedAbilities={activeGrantedAbilities}
            gearEffects={gearEffects}
          />
        )}

        {activeTab === "offense" && (
          <OffenseTab
            character={effectiveCharacter}
            onUpdateCharacter={setCharacter}
            mods={abilityMods}
            catalogWeapons={CATALOG_WEAPONS}
            activeClass={activeClass}
            subclass={activeSubclass}
            perceptionStats={perceptionStats}
            initiativeStats={initiativeStats}
            stealthStats={stealthStats}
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
            gearEffects={gearEffects}
          />
        )}

        {activeTab === "spells" && (
          <SpellsTab
            character={effectiveCharacter}
            onUpdateCharacter={setCharacter}
            mods={abilityMods}
            activeClass={activeClass}
            activeSubclass={activeSubclass}
            eligibleTraditions={eligibleTraditions}
            primarySpellSlots={primarySpellSlots}
            spellsCatalog={spellsData}
            pf2eSpellsCatalog={pf2eSpellsData}
            itemGrantedSpells={gearEffects.itemSpells}
            innateSpells={featInnateSpells}
          />
        )}

        {activeTab === "pets" && (
          <PetsTab
            character={effectiveCharacter}
            onUpdateCharacter={setCharacter}
            activeClass={activeClass}
            subclass={activeSubclass}
            mods={abilityMods}
            grantedAbilities={activeGrantedAbilities}
            maxHP={maxHP}
            primarySpellSlots={primarySpellSlots}
            itemGrantedSpells={gearEffects.itemSpells}
            innateSpells={featInnateSpells}
            spellsCatalog={ALL_SPELLS_COMBINED}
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
            itemActions={gearEffects.itemActions}
            character={effectiveCharacter}
            onUpdateCharacter={setCharacter}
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
            spells={ALL_SPELLS_COMBINED}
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
        partialBoosts={partialBoosts}
      />

      {/* Level 5 / 10 / 15 / 20 Attribute Boosts Modal */}
      <LevelAttributeBoostModal
        isOpen={Boolean(levelBoostModalLevel)}
        onClose={() => setLevelBoostModalLevel(null)}
        level={levelBoostModalLevel || 5}
        selectedBoosts={
          character.attributeBoostsByLevel?.[levelBoostModalLevel || 5] || []
        }
        computedMods={abilityMods}
        partialBoosts={partialBoosts}
        onChangeBoosts={(nextList) => {
          const targetLvl = levelBoostModalLevel || 5;
          setCharacter((prev) => ({
            ...prev,
            attributeBoostsByLevel: {
              ...(prev.attributeBoostsByLevel || {}),
              [targetLvl]: nextList
            }
          }));
        }}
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

      {/* Characters Manager (Multi-Character Roster + Export/Import JSON + Print/PDF) */}
      <CharactersManagerModal
        isOpen={showCharactersModal}
        onClose={() => setShowCharactersModal(false)}
        roster={combinedRoster}
        activeCharacterId={character.saveId || "active-char"}
        onSelectCharacter={(entry) => {
          handleLoadCharacter(entry);
          setShowCharactersModal(false);
        }}
        onCreateCharacter={() => {
          handleSaveCharacter();
          const fresh = createFreshCharacter();
          setCharacter(fresh);
          setSelectedLevel(1);
          setActiveTab("build");
          setShowCharactersModal(false);
        }}
        onDuplicateCharacter={handleDuplicateCharacter}
        onDeleteCharacter={(saveId) => {
          handleDeleteCharacter(saveId);
        }}
        onImportCharacter={handleImportCharacter}
        ancestries={ancestriesData}
        classes={classesData}
      />

      {/* Global Quick Search (Ctrl+K / ⌘+K) */}
      <GlobalQuickSearch
        isOpen={showQuickSearch}
        onClose={() => setShowQuickSearch(false)}
        spells={ALL_SPELLS_COMBINED}
        generalFeats={generalFeatsData}
        skillFeats={skillFeatsData}
        classes={classesData}
        ancestries={ancestriesData}
        backgrounds={backgroundsData}
        archetypes={archetypesData}
        equipment={equipmentData}
      />

      {/* Reset Build Confirmation Modal (Requires typing Character Name) */}
      {showResetConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-rose-500/40 bg-slate-900 p-5 shadow-2xl">
            <div className="border-b border-slate-800 pb-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-rose-400">
                Confirm Reset
              </div>
              <h3 className="mt-0.5 text-lg font-extrabold text-white">
                Reset Character Build?
              </h3>
            </div>
            <p className="text-xs leading-relaxed text-slate-300">
              This will permanently clear all current choices, feats, gear, and
              stats for{" "}
              <strong className="text-amber-300">
                {character.name || "New Adventurer"}
              </strong>
              . To prevent accidental resets, type your character&apos;s exact
              name below to confirm:
            </p>
            <input
              type="text"
              autoFocus
              value={resetNameInput}
              onChange={(e) => setResetNameInput(e.target.value)}
              placeholder={character.name || "New Adventurer"}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-semibold text-white placeholder-slate-500 focus:border-rose-400 focus:outline-none"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowResetConfirm(false);
                  setResetNameInput("");
                }}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  resetNameInput.trim() !==
                  String(character.name || "New Adventurer").trim()
                }
                onClick={() => {
                  setSelectedLevel(1);
                  setCharacter(createFreshCharacter());
                  setShowResetConfirm(false);
                  setResetNameInput("");
                  showToast("Character build has been reset.");
                }}
                className="rounded-lg border border-rose-500/60 bg-rose-600 px-3.5 py-2 text-xs font-extrabold text-white transition hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Confirm Reset
              </button>
            </div>
          </div>
        </div>
      )}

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
              <span className="inline-flex items-center gap-1 font-mono text-xl font-extrabold text-amber-300">
                <span>
                  {(abilityMods[inspectingAttr] ?? 0) >= 0
                    ? `+${abilityMods[inspectingAttr] ?? 0}`
                    : abilityMods[inspectingAttr] ?? 0}
                </span>
                {partialBoosts?.[inspectingAttr] && (
                  <span className="text-sm font-black text-emerald-400">↑</span>
                )}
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
        finalLabel="Final Land Speed"
        finalValue={`${speedStats.totalSpeed} ft`}
        extraContent={
          Array.isArray(speedStats.additionalSpeeds) &&
          speedStats.additionalSpeeds.length > 0 ? (
            <div className="space-y-2 rounded-lg border border-sky-500/35 bg-sky-950/25 p-3">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                Additional Speeds
              </div>
              <div className="divide-y divide-slate-800/80">
                {speedStats.additionalSpeeds.map((sp) => (
                  <div
                    key={sp.type}
                    className="flex items-center justify-between gap-2 py-1.5 text-xs first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white">
                        {sp.type} Speed
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {sp.note}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-sm font-extrabold text-sky-300">
                      {sp.speed} ft
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null
        }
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

      {/* Top-Left Menu & Settings Drawer */}
      <MenuSettingsDrawer
        isOpen={showMenuDrawer}
        onClose={() => setShowMenuDrawer(false)}
        theme={theme}
        onChangeTheme={setTheme}
        enableLimitBreaks={Boolean(character.enableLimitBreaks)}
        onToggleLimitBreaks={(nextVal) => {
          setCharacter((prev) => ({
            ...prev,
            enableLimitBreaks: Boolean(nextVal)
          }));
          showToast(
            nextVal
              ? "Limit Break System enabled — Limit Break Style is now available at Level 1!"
              : "Limit Break System disabled."
          );
        }}
        rosterCount={combinedRoster.length}
        campaignCode={activeCampaignCode}
        cloudEmail={
          authUser && !authUser.isAnonymous ? authUser.email : null
        }
        onGoMainMenu={() => setScreen("start")}
        onSaveCharacter={handleSaveCharacter}
        onOpenCharacters={() => setShowCharactersModal(true)}
        onOpenTools={() => setShowToolsModal(true)}
        onOpenCloudSync={(tab = "dm") =>
          setCloudSyncModal({ isOpen: true, tab })
        }
        onOpenDMMode={() => setScreen("dm")}
        onCopyJson={() => {
          navigator.clipboard?.writeText(JSON.stringify(character, null, 2));
          showToast("Copied Build JSON to clipboard!");
        }}
        onOpenResetBuild={() => {
          setResetNameInput("");
          setShowResetConfirm(true);
        }}
        updateState={updateState}
        onCheckForUpdates={handleCheckForUpdates}
        onInstallUpdate={handleInstallUpdate}
      />

      {/* Tabletop Tools Modal (Dice Calculator, Counteract Calculator & Color Themes) */}
      <ToolsModal
        isOpen={showToolsModal}
        onClose={() => setShowToolsModal(false)}
        theme={theme}
        onChangeTheme={setTheme}
        onRollCompleted={handleRollCompleted}
      />

      <CloudSyncModal
        isOpen={cloudSyncModal.isOpen}
        initialTab={cloudSyncModal.tab}
        onClose={() =>
          setCloudSyncModal((prev) => ({ ...prev, isOpen: false }))
        }
        character={character}
        authUser={authUser}
        onJoinCampaign={handleJoinCampaign}
        onPushSnapshotNow={() =>
          pushMemberSnapshot({
            code: activeCampaignCode,
            memberId: activeCampaignMemberId,
            playerName: activeCampaignPlayerName,
            character,
            summary: dmMemberSummary
          })
        }
        onLeaveCampaign={handleLeaveCampaign}
        onSyncRosterNow={handleSyncRosterWithCloud}
        onOpenDMMode={() => setScreen("dm")}
      />

      <PreviewAcceptModal
        isOpen={pickerState.isOpen}
        title={pickerConfig.title}
        mode={pickerConfig.mode}
        options={pickerConfig.options}
        currentSlotKey={pickerState.slot?.key || null}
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
        activeClass={activeClass}
        activeHeritage={activeHeritage}
        allHeritages={allRelevantHeritages}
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