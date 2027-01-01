import React, { useMemo, useState } from "react";
import ActionGlyph from "./ActionGlyph";
import StatBreakdownModal, { BuffBadge } from "./StatBreakdownModal";
import TraitList from "./TraitBadge";
import FormattedRulesText from "./FormattedRulesText";
import EquipmentUpgradeModal from "./EquipmentUpgradeModal";
import conditionsData from "../data/conditions.json";
import runesData from "../data/runes.json";
import {
  getCannyAcumenInfo,
  computeArmorProficiencies,
  computeSavingThrowProficiencies,
  computeSkillRankMap,
  getDiehardInfo,
  hasShieldBlockFeat,
  computeFeatEquipmentConflicts,
  formatSigned
} from "../engine/featEffectsEngine";
import {
  computeCharacterDefenses,
  COMMON_DAMAGE_TYPES
} from "../engine/defensesEngine";
import { getConjurerDefenseNotes } from "../engine/conjurerMechanics";
import { getReaperDefenseNotes } from "../engine/reaperSynergies";
import { getThaumaturgeDefenseNotes } from "../engine/thaumaturgeMechanics";
import {
  computeArmorSpecializationInfo,
  getArmorMaterialAdjustments,
  checkMaterialCompatibility
} from "../data/materials";
import {
  RARITY_OPTIONS,
  getItemRarity,
  isMagicItem,
  formatGilAmount
} from "../utils/equipmentFilters";
import { fuzzyFilterAndSort } from "../utils/fuzzySearch";

const ARMOR_PRIMARY_CATEGORIES = [
  "All",
  "Light",
  "Medium",
  "Heavy",
  "Unarmored",
  "Proficient"
];

const ARMOR_SUBCATEGORIES = ["All", "Standard", "Magic"];

const PROF_BONUS = {
  U: 0,
  T: 2,
  E: 4,
  M: 6,
  L: 8
};

const RANK_CIRCLES = [
  { code: "T", rank: 1 },
  { code: "E", rank: 2 },
  { code: "M", rank: 3 },
  { code: "L", rank: 4 }
];

const RANK_TO_NUM = {
  U: 0,
  T: 1,
  E: 2,
  M: 3,
  L: 4
};

const RANK_LABELS = {
  0: "Untrained",
  1: "Trained",
  2: "Expert",
  3: "Master",
  4: "Legendary"
};

const PF2E_CONDITIONS = (conditionsData || []).map((c) => ({
  ...c,
  hasValue: Boolean(c.valued)
}));

const ARMOR_RUNES = [
  { id: "none", name: "No Potency Rune", acBonus: 0, saveBonus: 0, costGil: 0 },
  { id: "potency-1", name: "Armor Potency +1", acBonus: 1, saveBonus: 0, costGil: 160 },
  { id: "potency-2", name: "Armor Potency +2", acBonus: 2, saveBonus: 0, costGil: 1060 },
  { id: "potency-3", name: "Armor Potency +3", acBonus: 3, saveBonus: 0, costGil: 7300 }
];

const ARMOR_MATERIA = [
  { id: "none", name: "No Materia", acBonus: 0, saveBonus: 0, costGil: 0 },
  { id: "aegis-materia", name: "Aegis Materia (+1 AC)", acBonus: 1, saveBonus: 0, costGil: 120 },
  { id: "ward-materia", name: "Ward Materia (+1 All Saves)", acBonus: 0, saveBonus: 1, costGil: 150 },
  { id: "bastion-materia", name: "Bastion Materia (+1 AC & +1 Saves)", acBonus: 1, saveBonus: 1, costGil: 300 }
];

function rankTokenToNum(raw) {
  if (raw === undefined || raw === null) return 0;
  if (typeof raw === "number") return Math.max(0, Math.min(4, raw));
  const code = String(raw).trim().toUpperCase();
  if (RANK_TO_NUM[code] !== undefined) return RANK_TO_NUM[code];
  if (code.includes("LEGENDARY")) return 4;
  if (code.includes("MASTER")) return 3;
  if (code.includes("EXPERT")) return 2;
  if (code.includes("TRAINED")) return 1;
  return 0;
}

function getClassFeatureSaveRank(saveKey, classObj, character, level) {
  let rank = 0;
  const features = Array.isArray(classObj?.classFeatures)
    ? classObj.classFeatures
    : [];

  const saveNamesByKey = {
    fortitude: ["fortitude"],
    reflex: ["reflex"],
    will: ["will"]
  };
  const targetNames = saveNamesByKey[saveKey] || [saveKey];

  for (const feat of features) {
    const featLvl = Number(feat?.level) || 1;
    if (featLvl > level) continue;

    const text = `${feat?.name || ""} ${feat?.description || ""}`.toLowerCase();

    for (const sName of targetNames) {
      if (
        text.includes(`${sName} increases to legendary`) ||
        text.includes(`${sName} becomes legendary`) ||
        text.includes(`${sName} saving throw proficiency to legendary`) ||
        text.includes(`${sName} saves become legendary`)
      ) {
        rank = Math.max(rank, 4);
      } else if (
        text.includes(`${sName} increases to master`) ||
        text.includes(`${sName} becomes master`) ||
        text.includes(`${sName} saving throw proficiency to master`) ||
        text.includes(`${sName} saves become master`)
      ) {
        rank = Math.max(rank, 3);
      } else if (
        text.includes(`${sName} increases to expert`) ||
        text.includes(`${sName} becomes expert`) ||
        text.includes(`${sName} saving throw proficiency to expert`) ||
        text.includes(`${sName} saves become expert`)
      ) {
        rank = Math.max(rank, 2);
      } else if (
        text.includes(`${sName} increases to trained`) ||
        text.includes(`${sName} becomes trained`)
      ) {
        rank = Math.max(rank, 1);
      }
    }

    if (
      text.includes("all saving throws become master") ||
      text.includes("all saves become master")
    ) {
      rank = Math.max(rank, 3);
    } else if (
      text.includes("all saving throws become expert") ||
      text.includes("all saves become expert")
    ) {
      rank = Math.max(rank, 2);
    }
  }

  const chosenPerfectionSaves = [
    character?.perfectionSave,
    character?.secondPerfectionSave,
    character?.thirdPerfectionSave,
    ...(Array.isArray(character?.pathToPerfectionSaves)
      ? character.pathToPerfectionSaves
      : [])
  ]
    .map((s) => String(s || "").trim().toLowerCase())
    .filter(Boolean);

  if (chosenPerfectionSaves.includes(saveKey)) {
    if (level >= 15) rank = Math.max(rank, 4);
    else if (level >= 7) rank = Math.max(rank, 3);
  }

  return rank;
}

function getCannyAcumenSaveRank(saveKey, character) {
  return getCannyAcumenInfo(saveKey, character).rankNum;
}

export function computeConditionPenalties(conditions = []) {
  // Per PF2e rules, status penalties don't stack with each other (use highest status penalty per stat); circumstance penalties (off-guard, prone, unconscious) apply separately.
  let acStatus = 0;
  let acCirc = 0;
  let fortStatus = 0;
  let refStatus = 0;
  let willStatus = 0;
  let attackStatus = 0;
  let attackCirc = 0;
  let damageStatus = 0;
  let hpPenaltyPerLevel = 0;

  for (const c of conditions) {
    const id = String(c.id || "").toLowerCase();
    const val = Math.max(1, Number(c.value) || 1);
    if (id === "clumsy") {
      acStatus = Math.max(acStatus, val);
      refStatus = Math.max(refStatus, val);
    } else if (id === "encumbered") {
      // Encumbered makes you clumsy 1
      acStatus = Math.max(acStatus, 1);
      refStatus = Math.max(refStatus, 1);
    } else if (id === "drained") {
      fortStatus = Math.max(fortStatus, val);
      hpPenaltyPerLevel = Math.max(hpPenaltyPerLevel, val);
    } else if (id === "enfeebled") {
      attackStatus = Math.max(attackStatus, val);
      damageStatus = Math.max(damageStatus, val);
    } else if (id === "stupefied") {
      willStatus = Math.max(willStatus, val);
    } else if (id === "fatigued") {
      acStatus = Math.max(acStatus, 1);
      fortStatus = Math.max(fortStatus, 1);
      refStatus = Math.max(refStatus, 1);
      willStatus = Math.max(willStatus, 1);
    } else if (id === "frightened" || id === "sickened") {
      acStatus = Math.max(acStatus, val);
      fortStatus = Math.max(fortStatus, val);
      refStatus = Math.max(refStatus, val);
      willStatus = Math.max(willStatus, val);
      attackStatus = Math.max(attackStatus, val);
    } else if (id === "off-guard" || id === "flat-footed") {
      acCirc = Math.max(acCirc, 2);
    } else if (id === "prone") {
      acCirc = Math.max(acCirc, 2);
      attackCirc = Math.max(attackCirc, 2);
    } else if (id === "unconscious") {
      acStatus = Math.max(acStatus, 4);
      acCirc = Math.max(acCirc, 2);
    } else if (id === "grabbed" || id === "restrained" || id === "paralyzed") {
      acCirc = Math.max(acCirc, 2);
    }
  }

  return {
    acPenalty: acStatus + acCirc,
    fortPenalty: fortStatus,
    refPenalty: refStatus,
    willPenalty: willStatus,
    attackPenalty: attackStatus + attackCirc,
    damagePenalty: damageStatus,
    hpPenaltyPerLevel
  };
}

export default function DefenseTab({
  character,
  onUpdateCharacter,
  mods,
  maxHP,
  maxHPStats = null,
  armorList = [],
  shieldList = [],
  activeClass = null,
  activeSubclass = null,
  activeHeritage = null,
  grantedAbilities = [],
  gearEffects = null
}) {
  const [hpDeltaInput, setHpDeltaInput] = useState(1);
  const [tempHpInput, setTempHpInput] = useState(5);
  const [showConditionModal, setShowConditionModal] = useState(false);
  const [conditionSearch, setConditionSearch] = useState("");
  const [showArmorModal, setShowArmorModal] = useState(false);
  const [armorSearch, setArmorSearch] = useState("");
  const [armorSysFilter, setArmorSysFilter] = useState("BOTH"); // "BOTH" | "FF2E" | "PF2E"
  const [armorCategoryTab, setArmorCategoryTab] = useState("All");
  const [armorSubTab, setArmorSubTab] = useState("All");
  const [showArmorFilters, setShowArmorFilters] = useState(false);
  const [armorRarityFilter, setArmorRarityFilter] = useState("ALL");
  const [armorGroupFilter, setArmorGroupFilter] = useState("ALL");
  const [armorAcFilter, setArmorAcFilter] = useState("ALL");
  const [armorDexCapFilter, setArmorDexCapFilter] = useState("ALL");
  const [armorTraitFilter, setArmorTraitFilter] = useState("ALL");
  const [armorVisibleLimit, setArmorVisibleLimit] = useState(80);
  const [showShieldModal, setShowShieldModal] = useState(false);
  const [shieldSearch, setShieldSearch] = useState("");
  const [showRunesModal, setShowRunesModal] = useState(false);
  const [inspectingSaveKey, setInspectingSaveKey] = useState(null);
  const [inspectingSaveUpgrade, setInspectingSaveUpgrade] = useState(null);
  const [inspectingDefense, setInspectingDefense] = useState(null); // { kind, entry }
  const [showCustomDefenseModal, setShowCustomDefenseModal] = useState(false);
  const [customDefenseForm, setCustomDefenseForm] = useState({
    kind: "resistances", // "resistances" | "immunities" | "weaknesses"
    type: "Fire",
    customType: "",
    value: "5",
    source: "",
    note: ""
  });
  const [showHpBreakdown, setShowHpBreakdown] = useState(false);
  const [showAcBreakdown, setShowAcBreakdown] = useState(false);

  const level = Number(character.level) || 1;
  const gil = Number(character.gil) || 0;
  const currentHP = character.currentHP ?? maxHP;
  const tempHP = Number(character.tempHP) || 0;
  const conditions = Array.isArray(character.conditions) ? character.conditions : [];

  const diehardInfo = useMemo(() => getDiehardInfo(character), [character]);
  const characterDefenses = useMemo(
    () =>
      computeCharacterDefenses(
        character,
        activeClass,
        activeSubclass,
        activeHeritage,
        grantedAbilities,
        mods
      ),
    [character, activeClass, activeSubclass, activeHeritage, grantedAbilities, mods]
  );

  const handleAddCustomDefense = () => {
    const chosenType = (
      customDefenseForm.type === "__custom__"
        ? customDefenseForm.customType
        : customDefenseForm.type
    ).trim();
    if (!chosenType) return;
    const bucketKey = customDefenseForm.kind;
    const entry = {
      id: `cdef-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: chosenType,
      ...(bucketKey !== "immunities"
        ? { value: Math.max(1, Number(customDefenseForm.value) || 1) }
        : {}),
      source: customDefenseForm.source.trim() || "Custom",
      note: customDefenseForm.note.trim() || ""
    };
    onUpdateCharacter((prev) => {
      const prevDef = prev.customDefenses || {};
      const prevList = Array.isArray(prevDef[bucketKey]) ? prevDef[bucketKey] : [];
      return {
        ...prev,
        customDefenses: {
          ...prevDef,
          [bucketKey]: [...prevList, entry]
        }
      };
    });
    setCustomDefenseForm({
      kind: bucketKey,
      type: "Fire",
      customType: "",
      value: "5",
      source: "",
      note: ""
    });
    setShowCustomDefenseModal(false);
  };

  const handleRemoveCustomDefense = (bucketKey, customId) => {
    if (!customId) return;
    onUpdateCharacter((prev) => {
      const prevDef = prev.customDefenses || {};
      const prevList = Array.isArray(prevDef[bucketKey]) ? prevDef[bucketKey] : [];
      return {
        ...prev,
        customDefenses: {
          ...prevDef,
          [bucketKey]: prevList.filter((item) => item.id !== customId)
        }
      };
    });
    setInspectingDefense(null);
  };
  const hasShieldBlock = useMemo(() => hasShieldBlockFeat(character), [character]);
  const armorProfs = useMemo(
    () => computeArmorProficiencies(character, activeClass),
    [character, activeClass]
  );

  const isArmorProficient = (arm) => {
    const rawCat = String(arm?.category || "unarmored").toLowerCase();
    const normCat = rawCat.startsWith("light")
      ? "light"
      : rawCat.startsWith("heavy")
      ? "heavy"
      : rawCat;
    return (armorProfs[normCat]?.rankNum ?? 0) >= 1;
  };

  const armorFilterOptions = useMemo(() => {
    const groups = new Set();
    const acBonuses = new Set();
    const dexCaps = new Set();
    const traits = new Set();
    for (const a of armorList) {
      if (a.group) groups.add(String(a.group));
      const ac = a.itemBonus ?? a.acBonus;
      if (ac !== undefined && ac !== null) acBonuses.add(Number(ac));
      if (a.dexCap !== undefined && a.dexCap !== null) dexCaps.add(Number(a.dexCap));
      if (Array.isArray(a.traits)) {
        for (const t of a.traits) {
          const clean = String(t || "").trim();
          if (clean) traits.add(clean);
        }
      }
    }
    return {
      groups: Array.from(groups).sort((a, b) => a.localeCompare(b)),
      acBonuses: Array.from(acBonuses).sort((a, b) => a - b),
      dexCaps: Array.from(dexCaps).sort((a, b) => a - b),
      traits: Array.from(traits).sort((a, b) => a.localeCompare(b))
    };
  }, [armorList]);

  const activeArmorFilterCount = [
    armorRarityFilter,
    armorGroupFilter,
    armorAcFilter,
    armorDexCapFilter,
    armorTraitFilter
  ].filter((v) => v !== "ALL").length;

  const resetArmorFilters = () => {
    setArmorRarityFilter("ALL");
    setArmorGroupFilter("ALL");
    setArmorAcFilter("ALL");
    setArmorDexCapFilter("ALL");
    setArmorTraitFilter("ALL");
    setArmorVisibleLimit(80);
  };

  const filteredArmorList = useMemo(() => {
    const base = armorList.filter((arm) => {
      if (armorSysFilter !== "BOTH") {
        const sys = String(arm.system || "PF2E").toUpperCase();
        if (sys !== armorSysFilter) return false;
      }
      if (armorCategoryTab !== "All") {
        if (armorCategoryTab === "Proficient") {
          if (!isArmorProficient(arm)) return false;
        } else {
          const rawCat = String(arm.category || "unarmored").toLowerCase();
          const want = armorCategoryTab.toLowerCase();
          if (want === "light") {
            if (rawCat !== "light" && rawCat !== "light-barding") return false;
          } else if (want === "heavy") {
            if (rawCat !== "heavy" && rawCat !== "heavy-barding") return false;
          } else if (rawCat !== want) {
            return false;
          }
        }
      }
      if (armorSubTab === "Magic" && !isMagicItem(arm)) return false;
      if (armorSubTab === "Standard" && isMagicItem(arm)) return false;

      if (armorRarityFilter !== "ALL" && getItemRarity(arm) !== armorRarityFilter) {
        return false;
      }
      if (armorGroupFilter !== "ALL" && String(arm.group || "") !== armorGroupFilter) {
        return false;
      }
      if (armorAcFilter !== "ALL") {
        const acVal = arm.itemBonus ?? arm.acBonus ?? 0;
        if (String(acVal) !== armorAcFilter) return false;
      }
      if (armorDexCapFilter !== "ALL") {
        const dcVal = arm.dexCap ?? 5;
        if (String(dcVal) !== armorDexCapFilter) return false;
      }
      if (armorTraitFilter !== "ALL") {
        const matchTrait = (arm.traits || []).some(
          (t) => String(t).trim().toLowerCase() === armorTraitFilter.toLowerCase()
        );
        if (!matchTrait) return false;
      }
      return true;
    });

    const q = armorSearch.trim();
    if (!q) return base;
    return fuzzyFilterAndSort(
      base,
      q,
      (arm) => arm.name || "",
      (arm) =>
        [arm.category, arm.group, ...(arm.traits || []), arm.description]
          .filter(Boolean)
          .join(" ")
    );
  }, [
    armorList,
    armorSearch,
    armorSysFilter,
    armorCategoryTab,
    armorSubTab,
    armorRarityFilter,
    armorGroupFilter,
    armorAcFilter,
    armorDexCapFilter,
    armorTraitFilter,
    armorProfs
  ]);

  const equippedArmor =
    armorList.find((a) => a.id === character.equippedArmorId) ||
    armorList.find((a) => a.id === "scale-mail") ||
    armorList[0] || {
      id: "unarmored",
      name: "Unarmored",
      category: "Unarmored",
      itemBonus: 0,
      acBonus: 0,
      dexCap: 5,
      priceGil: 0,
      bulk: "—"
    };

  const equippedShield =
    shieldList.find((s) => s.id === character.equippedShieldId) ||
    shieldList.find((s) => s.id === "steel-shield") ||
    shieldList[0] || {
      id: "buckler",
      name: "Buckler",
      acBonus: 1,
      hardness: 3,
      hp: 6,
      breakThreshold: 3,
      priceGil: 100,
      bulk: "L"
    };

  const rawArmorUp = character.armorUpgrades || {};
  const armorUpgradeMode = rawArmorUp.upgradeMode || "pf2e";
  const resolvedArmorPotencyId =
    rawArmorUp.potencyId ||
    (character.armorRuneId === "potency-1"
      ? "armor-potency-1"
      : character.armorRuneId === "potency-2"
      ? "armor-potency-2"
      : character.armorRuneId === "potency-3"
      ? "armor-potency-3"
      : "none");
  const resolvedArmorResilientId = rawArmorUp.resilientId || "none";

  const armorPotencyList =
    armorUpgradeMode === "materia"
      ? runesData.armorMateriaPotency || runesData.armorPotency
      : runesData.armorPotency;
  const armorResilientList =
    armorUpgradeMode === "materia"
      ? runesData.armorMateriaResilient || runesData.armorResilient
      : runesData.armorResilient;
  const armorPotencyObj =
    armorPotencyList.find((r) => r.id === resolvedArmorPotencyId) ||
    armorPotencyList[0];
  const armorResilientObj =
    armorResilientList.find((r) => r.id === resolvedArmorResilientId) ||
    armorResilientList[0];
  const armorPropRuneObjs = (rawArmorUp.propertyRuneIds || [])
    .map((id) => runesData.armorPropertyRunes.find((r) => r.id === id))
    .filter(Boolean);
  const armorSpellheartObj = rawArmorUp.spellheartId
    ? runesData.spellhearts.find((s) => s.id === rawArmorUp.spellheartId) || null
    : null;
  const armorMateriaObjs = (rawArmorUp.materiaIds || [])
    .map((id) => runesData.materia.find((m) => m.id === id))
    .filter(Boolean);

  const armorSpecInfo = useMemo(
    () => computeArmorSpecializationInfo(character, activeClass, equippedArmor),
    [character, activeClass, equippedArmor]
  );
  const armorMaterialInfo = useMemo(
    () => getArmorMaterialAdjustments(rawArmorUp),
    [rawArmorUp]
  );
  const armorMaterialCompat = useMemo(
    () =>
      armorMaterialInfo.material
        ? checkMaterialCompatibility(armorMaterialInfo.material, "armor", equippedArmor)
        : { compatible: true, warning: "" },
    [armorMaterialInfo.material, equippedArmor]
  );
  const featConflicts = useMemo(
    () => computeFeatEquipmentConflicts(character, equippedArmor, equippedShield),
    [character, equippedArmor, equippedShield]
  );

  // Maintain compatibility with breakdown label objects
  const armorRune = {
    id: armorPotencyObj.id,
    name: armorPotencyObj.name,
    acBonus: armorPotencyObj.acBonus || 0,
    saveBonus: armorResilientObj.saveBonus || 0
  };
  const armorMateria =
    ARMOR_MATERIA.find((m) => m.id === character.armorMateriaId) || ARMOR_MATERIA[0];

  const condPenalties = useMemo(
    () => computeConditionPenalties(conditions),
    [conditions]
  );

  const armorCategory = (equippedArmor.category || "unarmored").toLowerCase();
  const activeArmorProf = armorProfs[armorCategory] || armorProfs.unarmored;
  const armorProfRankNum = activeArmorProf?.rankNum ?? 0;
  const armorProfBonus =
    armorProfRankNum > 0 ? level + armorProfRankNum * 2 : 0;

  const dexMod = mods.DEX ?? 0;
  const cappedDex =
    typeof equippedArmor.dexCap === "number"
      ? Math.min(dexMod, equippedArmor.dexCap)
      : dexMod;

  const baseArmorItemBonus =
    Number(equippedArmor.itemBonus ?? equippedArmor.acBonus) || 0;

  const armorCombinedItemAc =
    baseArmorItemBonus +
    (armorRune.acBonus || 0) +
    (armorMateria.acBonus || 0);
  const gearAcBonus = Number(gearEffects?.acItemBonus?.bonus) || 0;
  const usingGearAcItem = gearAcBonus > armorCombinedItemAc;
  const itemAcBonus = Math.max(armorCombinedItemAc, gearAcBonus);

  const shieldAcBonus = character.shieldRaised
    ? Number(equippedShield.acBonus) || 1
    : 0;

  const totalAC =
    10 +
    cappedDex +
    armorProfBonus +
    itemAcBonus +
    shieldAcBonus -
    condPenalties.acPenalty;

  const acBreakdown = useMemo(() => {
    const steps = [
      {
        source: "Base AC",
        note: "Starting Armor Class baseline",
        bonusType: "Base",
        delta: 10,
        displayChange: "10"
      },
      {
        source: `DEX Modifier${
          typeof equippedArmor.dexCap === "number"
            ? ` (Cap +${equippedArmor.dexCap})`
            : ""
        }`,
        note:
          typeof equippedArmor.dexCap === "number" && dexMod > equippedArmor.dexCap
            ? `Capped from +${dexMod} to +${equippedArmor.dexCap} by ${equippedArmor.name}`
            : "Added to Armor Class",
        bonusType: "Attribute",
        delta: cappedDex,
        displayChange: formatSigned(cappedDex)
      },
      {
        source: `${activeArmorProf.label} Proficiency (${activeArmorProf.rankLabel})`,
        note:
          armorProfRankNum > 0
            ? `${activeArmorProf.source} • Level ${level} + ${armorProfRankNum * 2}`
            : `Untrained in ${activeArmorProf.label} (+0)`,
        bonusType: activeArmorProf.upgradedByFeat ? "Feat" : "Proficiency",
        delta: armorProfBonus,
        displayChange: `+${armorProfBonus}`
      }
    ];

    if (itemAcBonus !== 0) {
      steps.push({
        source: usingGearAcItem
          ? gearEffects?.acItemBonus?.source || "Magic Item AC Bonus"
          : equippedArmor.name || "Armor Item Bonus",
        note: usingGearAcItem
          ? `Item bonus to AC from ${gearEffects?.acItemBonus?.source}`
          : [
              baseArmorItemBonus ? `${equippedArmor.name} (+${baseArmorItemBonus})` : null,
              armorRune.acBonus ? `${armorRune.name} (+${armorRune.acBonus})` : null,
              armorMateria.acBonus ? `${armorMateria.name} (+${armorMateria.acBonus})` : null
            ]
              .filter(Boolean)
              .join(" • "),
        bonusType: "Item",
        delta: itemAcBonus,
        displayChange: formatSigned(itemAcBonus)
      });
    }

    if (shieldAcBonus > 0) {
      steps.push({
        source: `Raised Shield (${equippedShield.name})`,
        note: "Circumstance bonus while shield is raised",
        bonusType: "Circumstance",
        delta: shieldAcBonus,
        displayChange: `+${shieldAcBonus}`
      });
    }

    if (condPenalties.acPenalty > 0) {
      steps.push({
        source: "Condition Penalty",
        note: "Active condition penalty to AC",
        bonusType: "Penalty",
        delta: -condPenalties.acPenalty,
        displayChange: `-${condPenalties.acPenalty}`
      });
    }

    let running = 0;
    return steps.map((step) => {
      running += step.delta;
      return {
        ...step,
        runningTotal: `${running}`
      };
    });
  }, [
    equippedArmor,
    dexMod,
    cappedDex,
    activeArmorProf,
    armorProfRankNum,
    armorProfBonus,
    level,
    itemAcBonus,
    usingGearAcItem,
    gearEffects,
    baseArmorItemBonus,
    armorRune,
    armorMateria,
    shieldAcBonus,
    equippedShield,
    condPenalties.acPenalty
  ]);

  const armorSaveItemBonus =
    (armorRune.saveBonus || 0) + (armorMateria.saveBonus || 0);

  const resolveSaveItemBonus = (saveKey) => {
    const gearEntry = gearEffects?.saveItemBonuses?.[saveKey] || null;
    const gearVal = Number(gearEntry?.bonus) || 0;
    if (gearVal > armorSaveItemBonus) {
      return {
        bonus: gearVal,
        source: gearEntry.source || "Magic Item",
        note: `Item bonus to ${saveKey} saves from ${gearEntry.source}`
      };
    }
    if (armorSaveItemBonus > 0) {
      return {
        bonus: armorSaveItemBonus,
        source: "Armor / Materia Bonus",
        note:
          [
            armorRune.saveBonus ? armorRune.name : null,
            armorMateria.saveBonus ? armorMateria.name : null
          ]
            .filter(Boolean)
            .join(" • ") || "Item bonus to saves"
      };
    }
    return { bonus: 0, source: null, note: "" };
  };

  const fortItemInfo = resolveSaveItemBonus("fortitude");
  const refItemInfo = resolveSaveItemBonus("reflex");
  const willItemInfo = resolveSaveItemBonus("will");

  const saveProfs = useMemo(
    () =>
      computeSavingThrowProficiencies(
        character,
        activeClass || character?.activeClass || null,
        activeSubclass
      ),
    [character, activeClass, activeSubclass]
  );

  const fortInfo = saveProfs.fortitude;
  const refInfo = saveProfs.reflex;
  const willInfo = saveProfs.will;

  const fortRankNum = fortInfo.rankNum;
  const refRankNum = refInfo.rankNum;
  const willRankNum = willInfo.rankNum;

  const fortProfBonus = fortRankNum > 0 ? level + fortRankNum * 2 : 0;
  const refProfBonus = refRankNum > 0 ? level + refRankNum * 2 : 0;
  const willProfBonus = willRankNum > 0 ? level + willRankNum * 2 : 0;

  const fortTotal =
    fortProfBonus +
    (mods.CON ?? 0) +
    fortItemInfo.bonus -
    condPenalties.fortPenalty;

  const refTotal =
    refProfBonus +
    (mods.DEX ?? 0) +
    refItemInfo.bonus -
    condPenalties.refPenalty;

  const willTotal =
    willProfBonus +
    (mods.WIS ?? 0) +
    willItemInfo.bonus -
    condPenalties.willPenalty;

  const savesData = useMemo(() => {
    const buildSave = ({
      key,
      label,
      attr,
      rankNum,
      cannyUpgraded,
      profBonus,
      itemInfo,
      condPenalty,
      total,
      saveUpgrades = [],
      hasSuccessToCrit = false,
      hasCritFailToFail = false,
      hasFailHalfDamage = false
    }) => {
      const attrMod = mods?.[attr] ?? 0;
      const rankFlat = rankNum * 2;
      const steps = [
        {
          source: cannyUpgraded
            ? `Proficiency (${RANK_LABELS[rankNum]} — Canny Acumen)`
            : `Proficiency (${RANK_LABELS[rankNum] || "Untrained"})`,
          note:
            rankNum > 0
              ? cannyUpgraded
                ? `Upgraded by General Feat: Canny Acumen • Level ${level} + ${rankFlat}`
                : `Level ${level} + ${rankFlat}`
              : "Untrained (+0)",
          delta: profBonus,
          displayChange: profBonus > 0 ? `+${profBonus}` : "+0"
        },
        {
          source: `${attr} Modifier`,
          note: `Added to ${label} proficiency`,
          delta: attrMod,
          displayChange: attrMod >= 0 ? `+${attrMod}` : `${attrMod}`
        }
      ];

      if (itemInfo?.bonus > 0) {
        steps.push({
          source: itemInfo.source || "Item Bonus",
          note: itemInfo.note || "Item bonus to saves",
          bonusType: "Item",
          delta: itemInfo.bonus,
          displayChange: `+${itemInfo.bonus}`
        });
      }

      if (condPenalty > 0) {
        steps.push({
          source: "Condition Penalty",
          note: "Active condition penalty to save",
          delta: -condPenalty,
          displayChange: `-${condPenalty}`
        });
      }

      let running = 0;
      const breakdown = steps.map((step) => {
        running += step.delta;
        return {
          ...step,
          runningTotal: running >= 0 ? `+${running}` : `${running}`
        };
      });

      return {
        key,
        label,
        attr,
        rankNum,
        cannyUpgraded,
        attrMod,
        profBonus,
        itemBonus: itemInfo?.bonus || 0,
        itemBonusSource: itemInfo?.source || null,
        condPenalty,
        total,
        breakdown,
        saveUpgrades,
        hasSuccessToCrit,
        hasCritFailToFail,
        hasFailHalfDamage
      };
    };

    return [
      buildSave({
        key: "fortitude",
        label: "Fortitude",
        attr: "CON",
        rankNum: fortRankNum,
        cannyUpgraded: fortInfo.cannyUpgraded,
        profBonus: fortProfBonus,
        itemInfo: fortItemInfo,
        condPenalty: condPenalties.fortPenalty,
        total: fortTotal,
        saveUpgrades: fortInfo.saveUpgrades || [],
        hasSuccessToCrit: Boolean(fortInfo.hasSuccessToCrit),
        hasCritFailToFail: Boolean(fortInfo.hasCritFailToFail),
        hasFailHalfDamage: Boolean(fortInfo.hasFailHalfDamage)
      }),
      buildSave({
        key: "reflex",
        label: "Reflex",
        attr: "DEX",
        rankNum: refRankNum,
        cannyUpgraded: refInfo.cannyUpgraded,
        profBonus: refProfBonus,
        itemInfo: refItemInfo,
        condPenalty: condPenalties.refPenalty,
        total: refTotal,
        saveUpgrades: refInfo.saveUpgrades || [],
        hasSuccessToCrit: Boolean(refInfo.hasSuccessToCrit),
        hasCritFailToFail: Boolean(refInfo.hasCritFailToFail),
        hasFailHalfDamage: Boolean(refInfo.hasFailHalfDamage)
      }),
      buildSave({
        key: "will",
        label: "Will",
        attr: "WIS",
        rankNum: willRankNum,
        cannyUpgraded: willInfo.cannyUpgraded,
        profBonus: willProfBonus,
        itemInfo: willItemInfo,
        condPenalty: condPenalties.willPenalty,
        total: willTotal,
        saveUpgrades: willInfo.saveUpgrades || [],
        hasSuccessToCrit: Boolean(willInfo.hasSuccessToCrit),
        hasCritFailToFail: Boolean(willInfo.hasCritFailToFail),
        hasFailHalfDamage: Boolean(willInfo.hasFailHalfDamage)
      })
    ];
  }, [
    mods,
    level,
    fortItemInfo,
    refItemInfo,
    willItemInfo,
    condPenalties,
    fortRankNum,
    fortInfo,
    fortProfBonus,
    fortTotal,
    refRankNum,
    refInfo,
    refProfBonus,
    refTotal,
    willRankNum,
    willInfo,
    willProfBonus,
    willTotal
  ]);

  const inspectingSave = useMemo(
    () => savesData.find((s) => s.key === inspectingSaveKey) || null,
    [savesData, inspectingSaveKey]
  );

  const applyDamage = (amount) => {
    const dmg = Math.max(0, Number(amount) || 0);
    if (dmg === 0) return;
    onUpdateCharacter((prev) => {
      const prevTemp = Number(prev.tempHP) || 0;
      const absorbedByTemp = Math.min(prevTemp, dmg);
      const remainingDmg = dmg - absorbedByTemp;
      const prevHp = prev.currentHP ?? maxHP;
      return {
        ...prev,
        tempHP: prevTemp - absorbedByTemp,
        currentHP: Math.max(0, prevHp - remainingDmg)
      };
    });
  };

  const applyHeal = (amount) => {
    const heal = Math.max(0, Number(amount) || 0);
    if (heal === 0) return;
    onUpdateCharacter((prev) => {
      const prevHp = prev.currentHP ?? maxHP;
      return {
        ...prev,
        currentHP: Math.min(maxHP, prevHp + heal)
      };
    });
  };

  const addTempHP = (amount) => {
    const val = Math.max(0, Number(amount) || 0);
    if (val === 0) return;
    onUpdateCharacter((prev) => ({
      ...prev,
      tempHP: Math.max(Number(prev.tempHP) || 0, val)
    }));
  };

  const toggleCondition = (cond) => {
    onUpdateCharacter((prev) => {
      const list = Array.isArray(prev.conditions) ? prev.conditions : [];
      const exists = list.find((c) => c.id === cond.id);
      if (exists) {
        return { ...prev, conditions: list.filter((c) => c.id !== cond.id) };
      }
      return {
        ...prev,
        conditions: [...list, { id: cond.id, name: cond.name, value: 1 }]
      };
    });
  };

  const stepConditionValue = (condId, delta) => {
    onUpdateCharacter((prev) => {
      const list = Array.isArray(prev.conditions) ? prev.conditions : [];
      return {
        ...prev,
        conditions: list
          .map((c) =>
            c.id === condId
              ? { ...c, value: Math.max(1, (Number(c.value) || 1) + delta) }
              : c
          )
      };
    });
  };

  const handleSelectArmor = (arm, mode) => {
    const price = Number(arm.priceGil) || 0;
    if (mode === "buy") {
      if (gil < price) return;
      onUpdateCharacter((prev) => ({
        ...prev,
        gil: (Number(prev.gil) || 0) - price,
        equippedArmorId: arm.id,
        inventory: [
          ...(Array.isArray(prev.inventory) ? prev.inventory : []),
          {
            id: `inv-${arm.id}-${Date.now()}`,
            name: arm.name,
            category: "Armor",
            bulk: arm.bulk || "1",
            priceGil: price,
            qty: 1,
            containerId: "main"
          }
        ]
      }));
    } else {
      onUpdateCharacter((prev) => ({
        ...prev,
        equippedArmorId: arm.id
      }));
    }
    setShowArmorModal(false);
  };

  const handleSelectShield = (sh, mode) => {
    const price = Number(sh.priceGil) || 0;
    if (mode === "buy" && gil < price) return;
    onUpdateCharacter((prev) => ({
      ...prev,
      gil: mode === "buy" ? (Number(prev.gil) || 0) - price : Number(prev.gil) || 0,
      equippedShieldId: sh.id
    }));
    setShowShieldModal(false);
  };

  const hpPercent = Math.max(0, Math.min(100, (currentHP / Math.max(1, maxHP)) * 100));
  const tempHpPercent = Math.max(
    0,
    Math.min(100, (tempHP / Math.max(1, maxHP)) * 100)
  );

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/90 p-5">
      {/* Top AC + Interactive HP / Temp HP Life Tracker */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
        <button
          type="button"
          onClick={() => setShowAcBreakdown(true)}
          title="Click to view Armor Class math breakdown"
          className={`group flex flex-col items-center justify-center rounded-xl border p-4 text-center transition md:col-span-3 ${
            activeArmorProf?.upgradedByFeat
              ? "border-emerald-500/50 bg-emerald-500/5 hover:border-emerald-400"
              : character.shieldRaised
              ? "border-cyan-400/60 bg-cyan-500/10 hover:border-cyan-300"
              : "border-sky-500/40 bg-slate-950 hover:border-amber-400/70"
          }`}
        >
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
              Armor Class
            </span>
            <span className="text-[9px] font-bold uppercase text-amber-400/80 opacity-0 transition group-hover:opacity-100">
              Math
            </span>
          </div>
          <span
            className={`mt-1 font-mono text-4xl font-extrabold ${
              character.shieldRaised
                ? "text-cyan-300"
                : activeArmorProf?.upgradedByFeat
                ? "text-emerald-300"
                : "text-white"
            }`}
          >
            {totalAC}
          </span>
          <span className="mt-1 text-[11px] text-slate-400">
            {character.shieldRaised
              ? `Shield Raised (+${shieldAcBonus} Circ.)`
              : "Shield Lowered"}
          </span>
          <div className="mt-1.5 flex flex-wrap justify-center gap-1">
            {character.shieldRaised && (
              <BuffBadge label={`+${shieldAcBonus} Circ.`} type="circumstance" />
            )}
            {activeArmorProf?.upgradedByFeat && (
              <BuffBadge label={activeArmorProf.featBadge} type="feat" />
            )}
          </div>
        </button>

        <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4 md:col-span-9">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => maxHPStats && setShowHpBreakdown(true)}
                title={maxHPStats ? "Click to view Max HP math breakdown" : undefined}
                className="group flex items-center gap-2 rounded-lg px-1.5 py-0.5 text-left transition hover:bg-slate-900"
              >
                <span className="font-mono text-lg font-extrabold text-white">
                  HP {currentHP} /{" "}
                  <span
                    className={
                      maxHPStats?.toughnessBonus > 0
                        ? "text-emerald-300"
                        : "text-white"
                    }
                  >
                    {maxHP}
                  </span>
                </span>
                {maxHPStats && (
                  <span className="text-[9px] font-bold uppercase text-amber-400/80 opacity-0 transition group-hover:opacity-100">
                    Math
                  </span>
                )}
              </button>
              {tempHP > 0 && (
                <span className="rounded-md border border-cyan-400/50 bg-cyan-500/20 px-2 py-0.5 text-xs font-bold text-cyan-200">
                  +{tempHP} Temp HP
                </span>
              )}
              {(maxHPStats?.activeBadges || []).map((b, i) => (
                <BuffBadge key={i} label={b.label} type={b.type} />
              ))}
            </div>
            <span className="font-mono text-xs text-amber-300">Gil: {gil}</span>
          </div>

          {/* Layered HP & Temp HP Bar */}
          <div className="relative h-5 w-full overflow-hidden rounded-full border border-slate-700 bg-slate-900">
            <div
              className="h-full bg-rose-600 transition-all duration-200"
              style={{ width: `${hpPercent}%` }}
            />
            {tempHP > 0 && (
              <div
                className="absolute inset-y-0 left-0 bg-blue-500/85 transition-all duration-200"
                style={{
                  width: `${Math.min(100, tempHpPercent)}%`
                }}
                title={`Temp HP: ${tempHP}`}
              />
            )}
          </div>

          {/* Life Tracker Controls: Damage, Heal, Add Temp HP */}
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <input
              type="number"
              min={1}
              value={hpDeltaInput}
              onChange={(e) => setHpDeltaInput(Math.max(1, Number(e.target.value) || 1))}
              className="w-20 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-white"
              aria-label="HP Adjustment Amount"
            />
            <button
              type="button"
              onClick={() => applyDamage(hpDeltaInput)}
              className="rounded border border-rose-500/40 bg-rose-500/20 px-2.5 py-1 font-semibold text-rose-200 hover:bg-rose-500/30"
            >
- Damage
            </button>
            <button
              type="button"
              onClick={() => applyHeal(hpDeltaInput)}
              className="rounded border border-emerald-500/40 bg-emerald-500/20 px-2.5 py-1 font-semibold text-emerald-200 hover:bg-emerald-500/30"
            >
              + Heal
            </button>

            <div className="ml-auto flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                value={tempHpInput}
                onChange={(e) => setTempHpInput(Math.max(1, Number(e.target.value) || 1))}
                className="w-16 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-white"
                aria-label="Temp HP Amount"
              />
              <button
                type="button"
                onClick={() => addTempHP(tempHpInput)}
                className="rounded border border-cyan-500/40 bg-cyan-500/20 px-2.5 py-1 font-semibold text-cyan-200 hover:bg-cyan-500/30"
              >
                + Temp HP
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Saving Throws */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {savesData.map((save) => {
          const s2cSources = (save.saveUpgrades || []).filter((u) => u.hasSuccessToCrit);
          const allS2cConditional =
            s2cSources.length > 0 && s2cSources.every((u) => Boolean(u.conditionNote));
          const condSuffix =
            allS2cConditional && s2cSources[0]?.conditionNote
              ? ` (vs ${s2cSources[0].conditionNote})`
              : "";
          return (
            <div
              key={save.key}
              role="button"
              tabIndex={0}
              onClick={() => setInspectingSaveKey(save.key)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setInspectingSaveKey(save.key);
                }
              }}
              title={`Click to view ${save.label} math breakdown`}
              className={`group flex cursor-pointer items-center justify-between gap-2.5 rounded-xl border px-4 py-3 text-left transition ${
                save.cannyUpgraded
                  ? "border-emerald-500/50 bg-emerald-500/5 hover:border-emerald-400"
                  : "border-slate-800 bg-slate-950 hover:border-amber-400/70 hover:bg-slate-900"
              }`}
            >
              <div className="min-w-0 shrink-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold uppercase text-slate-400 group-hover:text-slate-200">
                    {save.label}
                  </span>
                  <span className="text-[9px] font-bold uppercase text-amber-400/80 opacity-0 transition group-hover:opacity-100">
                    Math
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-1">
                  {RANK_CIRCLES.map((circle) => {
                    const active = save.rankNum >= circle.rank;
                    return (
                      <span
                        key={circle.code}
                        className={`flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10px] font-extrabold ${
                          active
                            ? "bg-orange-500 text-white"
                            : "border border-slate-700 bg-slate-900 text-slate-500"
                        }`}
                      >
                        {circle.code}
                      </span>
                    );
                  })}
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  {save.attr} {save.attrMod >= 0 ? `+${save.attrMod}` : save.attrMod} •{" "}
                  {RANK_LABELS[save.rankNum] || "Untrained"}
                </div>
                {save.cannyUpgraded && (
                  <div className="mt-1.5">
                    <BuffBadge
                      label={`Canny Acumen (${RANK_LABELS[save.rankNum]})`}
                      type="feat"
                    />
                  </div>
                )}
              </div>

              {/* Center Save Degree-of-Success Upgrade Badges (Resolve, Juggernaut, Evasion, Twinned Resolve, etc.) */}
              {(save.saveUpgrades || []).length > 0 && (
                <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1">
                  {save.hasSuccessToCrit && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setInspectingSaveUpgrade({
                          saveLabel: save.label,
                          upgrades: save.saveUpgrades
                        });
                      }}
                      title="Click to see which ability grants this saving throw upgrade"
                      className="inline-flex max-w-full items-center gap-1 rounded-md border border-emerald-500/45 bg-emerald-500/15 px-2 py-1 text-center text-[10px] font-extrabold leading-tight text-emerald-200 transition hover:border-emerald-400 hover:bg-emerald-500/25"
                    >
                      <span>Success → Crit{condSuffix}</span>
                    </button>
                  )}
                  {(save.hasCritFailToFail || save.hasFailHalfDamage) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setInspectingSaveUpgrade({
                          saveLabel: save.label,
                          upgrades: save.saveUpgrades
                        });
                      }}
                      title="Click to see which ability grants this saving throw upgrade"
                      className="inline-flex max-w-full items-center gap-1 rounded-md border border-sky-500/45 bg-sky-500/15 px-2 py-0.5 text-center text-[10px] font-bold leading-tight text-sky-200 transition hover:border-sky-400 hover:bg-sky-500/25"
                    >
                      <span>
                        {save.hasCritFailToFail && save.hasFailHalfDamage
                          ? "Crit Fail → Fail • ½ Dmg"
                          : save.hasCritFailToFail
                          ? "Crit Fail → Fail"
                          : "Fail → ½ Dmg"}
                      </span>
                    </button>
                  )}
                </div>
              )}

              <div
                className={`shrink-0 font-mono text-2xl font-extrabold ${
                  save.cannyUpgraded ? "text-emerald-300" : "text-amber-300"
                }`}
              >
                {save.total >= 0 ? `+${save.total}` : save.total}
              </div>
            </div>
          );
        })}
      </div>

      {/* Armor Proficiencies (Unarmored, Light, Medium, Heavy) */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/90 p-3.5">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Armor Proficiencies
          </span>
          <span className="text-[11px] text-slate-500">
            Active: {activeArmorProf?.label} ({activeArmorProf?.rankLabel})
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {["unarmored", "light", "medium", "heavy"].map((key) => {
            const prof = armorProfs[key];
            const isEquippedCat = armorCategory === key;
            return (
              <div
                key={key}
                className={`rounded-lg border px-3 py-2.5 transition ${
                  prof.upgradedByFeat
                    ? "border-emerald-500/50 bg-emerald-500/5"
                    : isEquippedCat
                    ? "border-sky-500/40 bg-slate-900/90"
                    : "border-slate-800 bg-slate-900/50"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-slate-100">
                    {prof.label}
                  </span>
                  {isEquippedCat && (
                    <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-sky-300">
                      Worn
                    </span>
                  )}
                </div>
                <div className="mt-1.5 flex items-center gap-1">
                  {RANK_CIRCLES.map((circle) => {
                    const active = prof.rankNum >= circle.rank;
                    return (
                      <span
                        key={circle.code}
                        className={`flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10px] font-extrabold ${
                          active
                            ? "bg-orange-500 text-white"
                            : "border border-slate-700 bg-slate-950 text-slate-500"
                        }`}
                      >
                        {circle.code}
                      </span>
                    );
                  })}
                </div>
                <div className="mt-1 text-[10px] text-slate-400">
                  {prof.rankLabel}
                </div>
                {prof.upgradedByFeat && (
                  <div className="mt-1">
                    <BuffBadge label={prof.featBadge} type="feat" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Resistances, Immunities & Weaknesses */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/90 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Resistances, Immunities &amp; Weaknesses
            </span>
            <p className="text-[10px] text-slate-500">
              Auto-linked from armor runes, spellhearts, invested items, feats &amp; features. Click any badge for its source.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCustomDefenseModal(true)}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-bold text-emerald-200 transition hover:bg-emerald-500/25"
          >
            + Add Custom
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {/* Resistances */}
          <div className="rounded-lg border border-slate-800/90 bg-slate-900/50 p-2.5">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
              Resistances ({characterDefenses.resistances.length})
            </div>
            {characterDefenses.resistances.length === 0 ? (
              <div className="mt-1.5 text-[11px] text-slate-500">None</div>
            ) : (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {characterDefenses.resistances.map((entry) => (
                  <button
                    key={entry.type}
                    type="button"
                    onClick={() =>
                      setInspectingDefense({ kind: "resistances", entry })
                    }
                    title={`Click to view source of ${entry.type} Resistance ${entry.value}`}
                    className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/45 bg-emerald-500/15 px-2 py-1 text-[11px] font-bold text-emerald-200 transition hover:border-emerald-400 hover:bg-emerald-500/25"
                  >
                    <span>{entry.type}</span>
                    <span className="rounded bg-emerald-500/25 px-1 font-mono text-[10px] font-extrabold text-emerald-100">
                      {entry.value}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Immunities */}
          <div className="rounded-lg border border-slate-800/90 bg-slate-900/50 p-2.5">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
              Immunities ({characterDefenses.immunities.length})
            </div>
            {characterDefenses.immunities.length === 0 ? (
              <div className="mt-1.5 text-[11px] text-slate-500">None</div>
            ) : (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {characterDefenses.immunities.map((entry) => (
                  <button
                    key={entry.type}
                    type="button"
                    onClick={() =>
                      setInspectingDefense({ kind: "immunities", entry })
                    }
                    title={`Click to view source of ${entry.type} Immunity`}
                    className="inline-flex items-center gap-1 rounded-md border border-sky-500/45 bg-sky-500/15 px-2 py-1 text-[11px] font-bold text-sky-200 transition hover:border-sky-400 hover:bg-sky-500/25"
                  >
                    <span>{entry.type}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Weaknesses */}
          <div className="rounded-lg border border-slate-800/90 bg-slate-900/50 p-2.5">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-rose-300">
              Weaknesses ({characterDefenses.weaknesses.length})
            </div>
            {characterDefenses.weaknesses.length === 0 ? (
              <div className="mt-1.5 text-[11px] text-slate-500">None</div>
            ) : (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {characterDefenses.weaknesses.map((entry) => (
                  <button
                    key={entry.type}
                    type="button"
                    onClick={() =>
                      setInspectingDefense({ kind: "weaknesses", entry })
                    }
                    title={`Click to view source of ${entry.type} Weakness ${entry.value}`}
                    className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/45 bg-rose-500/15 px-2 py-1 text-[11px] font-bold text-rose-200 transition hover:border-rose-400 hover:bg-rose-500/25"
                  >
                    <span>{entry.type}</span>
                    <span className="rounded bg-rose-500/25 px-1 font-mono text-[10px] font-extrabold text-rose-100">
                      {entry.value}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Conditional Save Bonuses & Environmental / Aura Protections */}
        {(() => {
          const skMap = computeSkillRankMap(
            character,
            activeClass,
            null,
            activeHeritage,
            null,
            activeSubclass
          );
          const condNotes = [
            ...getConjurerDefenseNotes(
              character,
              activeClass,
              activeSubclass,
              null,
              skMap
            ),
            ...getReaperDefenseNotes(character, activeClass),
            ...getThaumaturgeDefenseNotes(character, activeClass)
          ];
          if (condNotes.length === 0) return null;
          return (
            <div className="mt-3 space-y-1.5 border-t border-slate-800 pt-2.5">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                Conditional Saves &amp; Aura Protections
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {condNotes.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-lg border border-sky-500/30 bg-sky-950/20 px-2.5 py-2 text-[11px]"
                  >
                    <div className="font-bold text-sky-200">{n.title}</div>
                    <div className="mt-0.5 text-slate-300">{n.detail}</div>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Resistance / Immunity / Weakness Source Detail Modal */}
      {inspectingDefense && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setInspectingDefense(null)}
        >
          <div
            className="flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-800 bg-slate-950 px-5 py-4">
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                  {inspectingDefense.kind === "resistances"
                    ? "Active Resistance"
                    : inspectingDefense.kind === "immunities"
                    ? "Active Immunity"
                    : "Active Weakness"}
                </div>
                <h3 className="mt-0.5 text-lg font-extrabold text-white">
                  {inspectingDefense.entry.type}
                  {inspectingDefense.entry.value
                    ? ` ${inspectingDefense.entry.value}`
                    : ""}
                </h3>
                {inspectingDefense.kind !== "immunities" &&
                  (inspectingDefense.entry.sources || []).length > 1 && (
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Multiple sources found — highest value applies (non-stacking).
                    </p>
                  )}
              </div>
              <button
                type="button"
                onClick={() => setInspectingDefense(null)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-bold text-slate-200 hover:border-amber-400"
              >
                Close
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {(inspectingDefense.entry.sources || []).map((src, sIdx) => (
                <div
                  key={`${src.sourceName}-${sIdx}`}
                  className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-white">
                        {src.sourceName}
                      </span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                        {src.sourceCategory}
                      </span>
                      {src.value && (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-200">
                          Value {src.value}
                        </span>
                      )}
                    </div>
                    {src.customId && (
                      <button
                        type="button"
                        onClick={() =>
                          handleRemoveCustomDefense(
                            inspectingDefense.kind,
                            src.customId
                          )
                        }
                        className="rounded border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-200 hover:bg-rose-500/25"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  {src.description && (
                    <FormattedRulesText text={src.description} compact />
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Add Custom Resistance / Immunity / Weakness Modal */}
      {showCustomDefenseModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setShowCustomDefenseModal(false)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-2xl border border-emerald-500/40 bg-slate-900 p-5 text-slate-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-extrabold text-white">
                Add Custom Defense
              </h3>
              <button
                type="button"
                onClick={() => setShowCustomDefenseModal(false)}
                className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-bold text-slate-300 hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-bold uppercase text-slate-400">
                  Category
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: "resistances", label: "Resistance" },
                    { id: "immunities", label: "Immunity" },
                    { id: "weaknesses", label: "Weakness" }
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setCustomDefenseForm((p) => ({ ...p, kind: opt.id }))
                      }
                      className={`rounded-lg border py-2 font-bold transition ${
                        customDefenseForm.kind === opt.id
                          ? "border-amber-400 bg-amber-500/20 text-amber-100"
                          : "border-slate-700 bg-slate-950 text-slate-300"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-bold uppercase text-slate-400">
                    Damage / Effect Type
                  </label>
                  <select
                    value={customDefenseForm.type}
                    onChange={(e) =>
                      setCustomDefenseForm((p) => ({ ...p, type: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                  >
                    {COMMON_DAMAGE_TYPES.map((dt) => (
                      <option key={dt} value={dt}>
                        {dt}
                      </option>
                    ))}
                    <option value="__custom__">Other (Custom)...</option>
                  </select>
                </div>

                {customDefenseForm.kind !== "immunities" && (
                  <div>
                    <label className="mb-1 block font-bold uppercase text-slate-400">
                      Value
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={customDefenseForm.value}
                      onChange={(e) =>
                        setCustomDefenseForm((p) => ({
                          ...p,
                          value: e.target.value
                        }))
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {customDefenseForm.type === "__custom__" && (
                <div>
                  <label className="mb-1 block font-bold uppercase text-slate-400">
                    Custom Type Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., Disease, Critical Hits, Silver..."
                    value={customDefenseForm.customType}
                    onChange={(e) =>
                      setCustomDefenseForm((p) => ({
                        ...p,
                        customType: e.target.value
                      }))
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block font-bold uppercase text-slate-400">
                  Source (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g., Boon, Homebrew Ring, Potion..."
                  value={customDefenseForm.source}
                  onChange={(e) =>
                    setCustomDefenseForm((p) => ({ ...p, source: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold uppercase text-slate-400">
                  Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Optional details or conditions..."
                  value={customDefenseForm.note}
                  onChange={(e) =>
                    setCustomDefenseForm((p) => ({ ...p, note: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => setShowCustomDefenseModal(false)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAddCustomDefense}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
              >
                Save Defense
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Armor Class Breakdown Modal */}
      <StatBreakdownModal
        isOpen={showAcBreakdown}
        onClose={() => setShowAcBreakdown(false)}
        title="Armor Class (AC)"
        subtitle={`Active Level ${level} Armor Class Breakdown`}
        breakdown={acBreakdown}
        finalLabel="Final Armor Class"
        finalValue={`${totalAC}`}
      />

      {/* Max HP Breakdown Modal */}
      {maxHPStats && (
        <StatBreakdownModal
          isOpen={showHpBreakdown}
          onClose={() => setShowHpBreakdown(false)}
          title="Maximum Hit Points"
          subtitle={`Active Level ${level} Max HP Breakdown`}
          breakdown={maxHPStats.breakdown}
          finalLabel="Final Max HP"
          finalValue={`${maxHPStats.totalMaxHP} HP`}
          extraNotes={maxHPStats.extraNotes}
        />
      )}

      {/* Save Modifier Breakdown Modal */}
      {inspectingSave && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md space-y-4 rounded-xl border border-slate-700 bg-slate-900 p-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div>
                <h3 className="text-base font-extrabold text-white">
                  {inspectingSave.label} ({inspectingSave.attr})
                </h3>
                <p className="text-xs text-slate-400">
                  {RANK_LABELS[inspectingSave.rankNum] || "Untrained"} • Active Level{" "}
                  {level} Modifier Breakdown
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingSaveKey(null)}
                className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="divide-y divide-slate-800 rounded-lg border border-slate-800 bg-slate-950">
              {inspectingSave.breakdown.map((row, idx) => (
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

            {(inspectingSave.saveUpgrades || []).length > 0 && (
              <div className="space-y-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/5 p-3">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
                  Degree-of-Success Upgrades
                </div>
                {inspectingSave.saveUpgrades.map((up, uIdx) => (
                  <div key={`${up.name}-${uIdx}`} className="text-xs text-slate-200">
                    <span className="font-bold text-white">{up.name}</span>{" "}
                    <span className="text-[10px] text-emerald-300">({up.source})</span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-200">
                Final {inspectingSave.label} Modifier
              </span>
              <span className="font-mono text-xl font-extrabold text-amber-300">
                {inspectingSave.total >= 0
                  ? `+${inspectingSave.total}`
                  : inspectingSave.total}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Saving Throw Degree Upgrade Source Modal */}
      {inspectingSaveUpgrade && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setInspectingSaveUpgrade(null)}
        >
          <div
            className="flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-emerald-500/45 bg-slate-900 text-slate-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-800 bg-slate-950 px-5 py-4">
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                  Saving Throw Degree Upgrade
                </div>
                <h3 className="mt-0.5 text-lg font-extrabold text-white">
                  {inspectingSaveUpgrade.saveLabel} Save Upgrades
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectingSaveUpgrade(null)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-bold text-slate-200 hover:border-emerald-400"
              >
                Close
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {(inspectingSaveUpgrade.upgrades || []).map((up, idx) => (
                <div
                  key={`${up.name}-${idx}`}
                  className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-white">
                        {up.name}
                      </span>
                      <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                        Lv {up.level}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-emerald-300">
                      {up.source}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {up.hasSuccessToCrit && (
                      <span className="rounded border border-emerald-500/45 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                        Success → Critical Success
                        {up.conditionNote ? ` (vs ${up.conditionNote})` : ""}
                      </span>
                    )}
                    {up.hasCritFailToFail && (
                      <span className="rounded border border-sky-500/45 bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-200">
                        Critical Failure → Failure
                      </span>
                    )}
                    {up.hasFailHalfDamage && (
                      <span className="rounded border border-amber-500/45 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                        Failure → Half Damage
                      </span>
                    )}
                  </div>
                  <FormattedRulesText text={up.description} compact />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Conditions & Raise Shield Row */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => setShowConditionModal(true)}
          className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
        >
          + Add / Manage Conditions ({conditions.length})
        </button>

        <button
          type="button"
          onClick={() =>
            onUpdateCharacter((prev) => ({
              ...prev,
              shieldRaised: !prev.shieldRaised
            }))
          }
          className={`rounded-lg border px-3.5 py-2 text-xs font-bold transition ${
            character.shieldRaised
              ? "border-sky-400 bg-sky-500/25 text-sky-100"
              : "border-slate-700 bg-slate-950 text-slate-300 hover:border-sky-400"
          }`}
        >
          {character.shieldRaised
            ? `Shield Raised (+${equippedShield.acBonus || 1} AC)`
            : `Raise Shield (+${equippedShield.acBonus || 1} AC)`}
        </button>

        {diehardInfo.active && (
          <BuffBadge
            label={`Diehard: Die at Dying ${diehardInfo.maxDying} (instead of 4)`}
            type="feat"
          />
        )}
      </div>

      {/* Shield Block Reaction Box (shown when Shield Block feat is active) */}
      {hasShieldBlock && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ActionGlyph cost="reaction" />
              <span className="text-sm font-extrabold text-amber-200">
                Shield Block
              </span>
              <BuffBadge label="General Feat Reaction" type="feat" />
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
              <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-slate-200">
                Shield: <strong className="text-white">{equippedShield.name}</strong>
              </span>
              <span className="rounded border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-sky-200">
                Hardness {equippedShield.hardness ?? 3}
              </span>
              <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-emerald-200">
                HP {equippedShield.hp ?? 12} (BT{" "}
                {equippedShield.breakThreshold ?? Math.floor((equippedShield.hp ?? 12) / 2)})
              </span>
            </div>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">
            <strong className="text-slate-100">Trigger:</strong> While your shield is
            raised, you would take physical damage (bludgeoning, piercing, or slashing)
            from an attack. Your shield prevents up to{" "}
            <strong className="text-amber-300">
              {equippedShield.hardness ?? 3} damage
            </strong>
            ; you and the shield each take any remaining damage.
          </p>
        </div>
      )}

      {/* Active Conditions Chips */}
      {conditions.length > 0 && (
        <div className="flex flex-wrap gap-2 rounded-xl border border-rose-500/30 bg-rose-950/20 p-3">
          {conditions.map((cond) => {
            const def = PF2E_CONDITIONS.find((d) => d.id === cond.id);
            const isDying = cond.id === "dying";
            return (
              <div
                key={cond.id}
                className="flex items-center gap-2 rounded-lg border border-rose-500/40 bg-slate-950 px-2.5 py-1 text-xs"
              >
                <span className="font-bold text-rose-200">
                  {cond.name}{" "}
                  {def?.hasValue
                    ? isDying
                      ? `${cond.value} / ${diehardInfo.maxDying}`
                      : cond.value
                    : ""}
                </span>
                {def?.hasValue && (
                  <>
                    <button
                      type="button"
                      onClick={() => stepConditionValue(cond.id, -1)}
                      className="rounded bg-slate-800 px-1.5 font-mono text-slate-200"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      onClick={() => stepConditionValue(cond.id, 1)}
                      className="rounded bg-slate-800 px-1.5 font-mono text-slate-200"
                    >
                      +
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => toggleCondition(cond)}
                  className="font-bold text-rose-400 hover:text-rose-200"
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Feat Equipment Conflict Warnings (e.g., Red Sword with heavy armor/shield, unarmored stances) */}
      {featConflicts.length > 0 && (
        <div className="space-y-2 rounded-xl border border-amber-500/45 bg-amber-950/20 p-3.5">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-300">
            <span>⚠ Feat Equipment Conflict{featConflicts.length > 1 ? "s" : ""}</span>
          </div>
          <div className="space-y-1.5">
            {featConflicts.map((cf, idx) => (
              <div
                key={`${cf.featName}-${idx}`}
                className="rounded-lg border border-amber-500/30 bg-slate-950/75 px-3 py-2 text-xs text-slate-200"
              >
                <span className="font-extrabold text-amber-200">{cf.featName}:</span>{" "}
                <span>{cf.reason}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Equipped Armor & Shield Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
          <div
            className={
              armorSpecInfo
                ? "grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start"
                : "flex items-start justify-between gap-2"
            }
          >
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase text-slate-400">
                Equipped Armor
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="text-base font-bold text-white">{equippedArmor.name}</div>
                {armorMaterialInfo.material && (
                  <span className="rounded border border-cyan-500/45 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-extrabold text-cyan-200">
                    {armorMaterialInfo.material.name}
                    {armorMaterialInfo.grade
                      ? ` (${armorMaterialInfo.grade[0].toUpperCase()}${armorMaterialInfo.grade.slice(1)})`
                      : ""}
                    {armorMaterialInfo.choice ? ` • ${armorMaterialInfo.choice}` : ""}
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-400">
                Category: {equippedArmor.category || "Light"}
                {equippedArmor.group ? ` (${equippedArmor.group})` : ""} • Item AC +
                {itemAcBonus} • Dex Cap {equippedArmor.dexCap ?? 5}
                {armorMaterialInfo.material &&
                  (armorMaterialInfo.checkPenaltyDelta !== 0 ||
                    armorMaterialInfo.strengthReqDelta !== 0) && (
                    <span className="ml-1 text-cyan-300">
                      • Material: Check {armorMaterialInfo.checkPenaltyDelta}, STR Req{" "}
                      {armorMaterialInfo.strengthReqDelta}
                    </span>
                  )}
              </div>
              {armorMaterialInfo.material &&
                !armorMaterialCompat.compatible &&
                armorMaterialCompat.warning && (
                  <div className="mt-1.5 rounded border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[10px] font-semibold text-amber-200">
                    ⚠ {armorMaterialCompat.warning}
                  </div>
                )}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {armorPotencyObj.id !== "none" && (
                  <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-200">
                    {armorPotencyObj.name}
                  </span>
                )}
                {armorResilientObj.id !== "none" && (
                  <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-200">
                    {armorResilientObj.name}
                  </span>
                )}
                {armorUpgradeMode === "pf2e" &&
                  armorPropRuneObjs.map((r) => (
                    <span
                      key={r.id}
                      className="rounded border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-200"
                    >
                      Rune: {r.name}
                    </span>
                  ))}
                {armorUpgradeMode === "pf2e" && armorSpellheartObj && (
                  <span className="rounded border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 text-[11px] font-semibold text-violet-200">
                    Spellheart: {armorSpellheartObj.name}
                  </span>
                )}
                {armorUpgradeMode === "materia" &&
                  armorMateriaObjs.map((m, mi) => (
                    <span
                      key={`${m.id}-${mi}`}
                      className="rounded border border-fuchsia-500/40 bg-fuchsia-500/15 px-2 py-0.5 text-[11px] font-semibold text-fuchsia-200"
                    >
                      Materia: {m.name}
                    </span>
                  ))}
                {armorPotencyObj.id === "none" &&
                  armorResilientObj.id === "none" &&
                  armorPropRuneObjs.length === 0 &&
                  !armorSpellheartObj &&
                  armorMateriaObjs.length === 0 &&
                  !armorMaterialInfo.material && (
                    <span className="text-[11px] text-slate-500">
                      No material, runes, spellheart, or materia equipped
                    </span>
                  )}
              </div>
            </div>

            {/* Armor Specialization Box (right-hand side of Equipped Armor card when unlocked) */}
            {armorSpecInfo && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/20 p-2.5 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                    Armor Specialization ({armorSpecInfo.group})
                  </span>
                  <span className="rounded bg-slate-900/90 px-1.5 py-0.5 text-[9px] font-bold text-slate-300">
                    {armorSpecInfo.grantedBy}
                  </span>
                </div>
                <p className="text-[11px] leading-snug text-emerald-100/95">
                  {armorSpecInfo.effectText}
                </p>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowArmorModal(true)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-semibold text-slate-200 hover:border-amber-400"
            >
              Armor
            </button>
            <button
              type="button"
              onClick={() => setShowRunesModal(true)}
              className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
            >
              Materials / Runes / Materia
            </button>
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
          <div className="text-[11px] font-bold uppercase text-slate-400">
            Equipped Shield
          </div>
          <div className="text-base font-bold text-white">{equippedShield.name}</div>
          <div className="text-xs text-slate-400">
            AC Bonus: +{equippedShield.acBonus ?? 1} • Hardness:{" "}
            {equippedShield.hardness ?? 3} • HP: {equippedShield.hp ?? 6}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowShieldModal(true)}
              className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-amber-400"
            >
              Shield
            </button>
          </div>
        </div>
      </div>

      {/* PF2E Conditions Modal (All 43 Official Conditions) */}
      {showConditionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950 px-5 py-3">
              <h3 className="text-base font-extrabold text-white">
                PF2E Status Conditions ({PF2E_CONDITIONS.length})
              </h3>
              <button
                type="button"
                onClick={() => setShowConditionModal(false)}
                className="rounded border border-slate-700 px-2.5 py-1 text-xs font-bold text-slate-300 hover:border-amber-400"
              >
                Done
              </button>
            </div>
            <div className="border-b border-slate-800 p-3">
              <input
                type="text"
                placeholder="Search all 43 PF2E conditions (e.g., Off-Guard, Frightened, Stupefied, Slowed...)"
                value={conditionSearch}
                onChange={(e) => setConditionSearch(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
              />
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-4">
              {fuzzyFilterAndSort(
                PF2E_CONDITIONS,
                conditionSearch,
                (cond) => cond.name || "",
                (cond) => `${cond.summary || ""} ${cond.description || ""}`
              ).map((cond) => {
                const active = conditions.some((c) => c.id === cond.id);
                return (
                  <button
                    key={cond.id}
                    type="button"
                    onClick={() => toggleCondition(cond)}
                    className={`w-full rounded-lg border p-3 text-left transition ${
                      active
                        ? "border-rose-400 bg-rose-500/15"
                        : "border-slate-800 bg-slate-950 hover:border-slate-600"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">{cond.name}</span>
                        {cond.hasValue && (
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                            Valued
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-semibold text-amber-300">
                        {active ? "Active ✓" : "+ Add"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">
                      {cond.summary}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Armor Picker Modal (Cohesive Amber/Slate Theme • Categories & Collapsible Filters) */}
      {showArmorModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 sm:p-6">
          <div className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl">
            {/* Header */}
            <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-800 bg-slate-950 px-6 py-4">
              <div>
                <h3 className="text-lg font-extrabold text-white">
                  Select Armor • Wallet:{" "}
                  <span className="font-mono text-amber-300">
                    {formatGilAmount(gil)} Gil
                  </span>
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  {armorList.length.toLocaleString()} FF2E &amp; PF2E armors available
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowArmorModal(false)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-200 transition hover:border-amber-400 hover:text-white"
              >
                Close
              </button>
            </div>

            {/* Row 1: Primary Armor Categories */}
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-950/80 px-6 py-3">
              {ARMOR_PRIMARY_CATEGORIES.map((cat) => {
                const active = armorCategoryTab === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setArmorCategoryTab(cat);
                      setArmorVisibleLimit(80);
                    }}
                    className={`rounded-lg border px-3.5 py-1.5 text-xs font-bold transition ${
                      active
                        ? "border-amber-400/70 bg-amber-500/20 text-amber-200 shadow-sm"
                        : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:text-white"
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            {/* Row 2: Subcategory Pills (All / Standard / Magic) */}
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800/80 bg-slate-900/90 px-6 py-2.5">
              <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Subcategory:
              </span>
              {ARMOR_SUBCATEGORIES.map((sub) => {
                const active = armorSubTab === sub;
                return (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => {
                      setArmorSubTab(sub);
                      setArmorVisibleLimit(80);
                    }}
                    className={`rounded-md border px-3 py-1 text-xs font-semibold transition ${
                      active
                        ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                        : "border-transparent bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                    }`}
                  >
                    {sub}
                  </button>
                );
              })}
            </div>

            {/* Search, System Dropdown & Filters Toggle */}
            <div className="shrink-0 space-y-3 border-b border-slate-800 bg-slate-950/40 px-6 py-3.5">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  placeholder="Search armor by name, category, group, or trait..."
                  value={armorSearch}
                  onChange={(e) => {
                    setArmorSearch(e.target.value);
                    setArmorVisibleLimit(80);
                  }}
                  className="min-w-[220px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                />

                <div className="flex items-center gap-2">
                  <label
                    htmlFor="armor-system-select"
                    className="text-xs font-bold uppercase tracking-wider text-slate-400"
                  >
                    System
                  </label>
                  <select
                    id="armor-system-select"
                    value={armorSysFilter}
                    onChange={(e) => {
                      setArmorSysFilter(e.target.value);
                      setArmorVisibleLimit(80);
                    }}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-slate-100 focus:border-amber-400 focus:outline-none"
                  >
                    <option value="BOTH">Both (FF2E &amp; PF2E)</option>
                    <option value="FF2E">FF2E</option>
                    <option value="PF2E">PF2E</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => setShowArmorFilters((prev) => !prev)}
                  className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-bold transition ${
                    showArmorFilters || activeArmorFilterCount > 0
                      ? "border-amber-400/70 bg-amber-500/20 text-amber-200"
                      : "border-slate-700 bg-slate-950 text-slate-200 hover:border-amber-400"
                  }`}
                >
                  <span>Filters</span>
                  {activeArmorFilterCount > 0 && (
                    <span className="rounded-full bg-amber-400 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-slate-950">
                      {activeArmorFilterCount}
                    </span>
                  )}
                  <span className="text-[10px]">{showArmorFilters ? "▲" : "▼"}</span>
                </button>

                {activeArmorFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={resetArmorFilters}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-rose-400 hover:text-rose-200"
                  >
                    Reset
                  </button>
                )}
              </div>

              {/* Collapsible Filters Drawer */}
              {showArmorFilters && (
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-slate-950/90 p-3.5 sm:grid-cols-3 lg:grid-cols-5">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Rarity
                    </label>
                    <select
                      value={armorRarityFilter}
                      onChange={(e) => {
                        setArmorRarityFilter(e.target.value);
                        setArmorVisibleLimit(80);
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                    >
                      <option value="ALL">All Rarities</option>
                      {RARITY_OPTIONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Group
                    </label>
                    <select
                      value={armorGroupFilter}
                      onChange={(e) => {
                        setArmorGroupFilter(e.target.value);
                        setArmorVisibleLimit(80);
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                    >
                      <option value="ALL">All Groups</option>
                      {armorFilterOptions.groups.map((grp) => (
                        <option key={grp} value={grp}>
                          {grp}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      AC Bonus
                    </label>
                    <select
                      value={armorAcFilter}
                      onChange={(e) => {
                        setArmorAcFilter(e.target.value);
                        setArmorVisibleLimit(80);
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                    >
                      <option value="ALL">Any AC Bonus</option>
                      {armorFilterOptions.acBonuses.map((ac) => (
                        <option key={ac} value={String(ac)}>
                          +{ac} AC
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Dex Cap
                    </label>
                    <select
                      value={armorDexCapFilter}
                      onChange={(e) => {
                        setArmorDexCapFilter(e.target.value);
                        setArmorVisibleLimit(80);
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                    >
                      <option value="ALL">Any Dex Cap</option>
                      {armorFilterOptions.dexCaps.map((dc) => (
                        <option key={dc} value={String(dc)}>
                          +{dc} Dex Cap
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Traits
                    </label>
                    <select
                      value={armorTraitFilter}
                      onChange={(e) => {
                        setArmorTraitFilter(e.target.value);
                        setArmorVisibleLimit(80);
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                    >
                      <option value="ALL">All Traits</option>
                      {armorFilterOptions.traits.map((tr) => (
                        <option key={tr} value={tr}>
                          {tr}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="text-xs text-slate-400">
                Showing{" "}
                <strong className="text-slate-100">
                  {Math.min(armorVisibleLimit, filteredArmorList.length)}
                </strong>{" "}
                of{" "}
                <strong className="text-slate-100">
                  {filteredArmorList.length.toLocaleString()}
                </strong>{" "}
                matching armors
              </div>
            </div>

            {/* Armor Results List */}
            <div className="flex-1 space-y-3 overflow-y-auto px-6 py-4">
              {filteredArmorList.slice(0, armorVisibleLimit).map((arm) => {
                const price = Math.round((Number(arm.priceGil) || 0) * 10) / 10;
                const canAfford = gil + 1e-6 >= price;
                const acVal = arm.itemBonus ?? arm.acBonus ?? 0;
                const isFF2E = String(arm.system || "PF2E").toUpperCase() === "FF2E";
                const proficient = isArmorProficient(arm);
                return (
                  <div
                    key={arm.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/90 p-4 transition hover:border-slate-700 sm:flex-row sm:items-start"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                          Lv {arm.level ?? 0}
                        </span>
                        <span className="text-sm font-bold text-white">{arm.name}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                            isFF2E
                              ? "border border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-200"
                              : "border border-slate-700 bg-slate-800 text-slate-300"
                          }`}
                        >
                          {isFF2E ? "FF2E" : "PF2E"}
                        </span>
                        {proficient && (
                          <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                            Proficient
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-400">
                        <span className="capitalize">{arm.category || "Light"}</span>
                        {arm.group ? ` • ${arm.group}` : ""} •{" "}
                        <span className="font-mono font-semibold text-slate-200">
                          AC +{acVal}
                        </span>{" "}
                        • Dex Cap +{arm.dexCap ?? 5}
                        {arm.checkPenalty ? ` • Check ${arm.checkPenalty}` : ""} • Bulk{" "}
                        {arm.bulk ?? "—"} • Cost:{" "}
                        <span className="font-mono font-semibold text-amber-300">
                          {formatGilAmount(price)} Gil
                        </span>
                      </div>
                      {Array.isArray(arm.traits) && arm.traits.length > 0 && (
                        <TraitList traits={arm.traits} size="xs" />
                      )}
                      {arm.description && (
                        <p className="line-clamp-2 whitespace-pre-line text-xs leading-relaxed text-slate-400">
                          {arm.description}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 gap-2 self-end sm:self-start">
                      <button
                        type="button"
                        onClick={() => handleSelectArmor(arm, "give")}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-amber-400 hover:text-white"
                      >
                        Give
                      </button>
                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => handleSelectArmor(arm, "buy")}
                        className="rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/30 disabled:opacity-40"
                      >
                        Buy ({formatGilAmount(price)} Gil)
                      </button>
                    </div>
                  </div>
                );
              })}

              {filteredArmorList.length > armorVisibleLimit && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setArmorVisibleLimit((n) => n + 80)}
                    className="rounded-lg border border-amber-500/50 bg-amber-500/15 px-5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
                  >
                    Load More ({filteredArmorList.length - armorVisibleLimit} remaining)
                  </button>
                </div>
              )}

              {filteredArmorList.length === 0 && (
                <div className="py-10 text-center text-sm text-slate-500">
                  No armor matches these filters. Try adjusting or resetting your filters.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Shield Picker Modal */}
      {showShieldModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950 px-5 py-3">
              <h3 className="text-base font-bold text-white">
                Select Shield ({shieldList.length}) • Gil: {gil}
              </h3>
              <button
                type="button"
                onClick={() => setShowShieldModal(false)}
                className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300"
              >
                Cancel
              </button>
            </div>
            <div className="border-b border-slate-800 p-3">
              <input
                type="text"
                placeholder="Search shields by name or trait..."
                value={shieldSearch}
                onChange={(e) => setShieldSearch(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-4">
              {fuzzyFilterAndSort(
                shieldList,
                shieldSearch,
                (sh) => sh.name || "",
                (sh) => `${(sh.traits || []).join(" ")} ${sh.description || ""}`
              )
                .slice(0, 80)
                .map((sh) => {
                  const price = Number(sh.priceGil) || 0;
                  return (
                    <div
                      key={sh.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 p-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">{sh.name}</span>
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-300">
                            {sh.system || "PF2E"}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400">
                          AC +{sh.acBonus ?? 2} • Hardness {sh.hardness ?? 5} • HP{" "}
                          {sh.hp ?? 20} (BT {sh.breakThreshold ?? 10}) • Cost: {price} Gil
                        </div>
                        {Array.isArray(sh.traits) && sh.traits.length > 0 && (
                          <TraitList traits={sh.traits} size="xs" />
                        )}
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleSelectShield(sh, "give")}
                          className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200"
                        >
                          Give
                        </button>
                        <button
                          type="button"
                          disabled={gil + 1e-6 < price}
                          onClick={() => handleSelectShield(sh, "buy")}
                          className="rounded border border-emerald-500/40 bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-200 disabled:opacity-40"
                        >
                          Buy ({price} Gil)
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* Full Armor Materials, Runes, Spellhearts, & Materia Modal */}
      <EquipmentUpgradeModal
        isOpen={showRunesModal}
        onClose={() => setShowRunesModal(false)}
        itemType="armor"
        itemName={equippedArmor.name}
        itemData={equippedArmor}
        gil={Number(character?.gil) || 0}
        onSpendGil={(cost) =>
          onUpdateCharacter((prev) => ({
            ...prev,
            gil: Math.max(
              0,
              Math.round(((Number(prev.gil) || 0) - Number(cost || 0)) * 100) / 100
            )
          }))
        }
        config={{
          upgradeMode: armorUpgradeMode,
          potencyId: resolvedArmorPotencyId,
          resilientId: resolvedArmorResilientId,
          propertyRuneIds: rawArmorUp.propertyRuneIds || [],
          propertyRuneChoices: rawArmorUp.propertyRuneChoices || {},
          spellheartId: rawArmorUp.spellheartId || null,
          spellheartChoice: rawArmorUp.spellheartChoice || null,
          materiaIds: rawArmorUp.materiaIds || [],
          materialId: rawArmorUp.materialId || "none",
          materialGrade: rawArmorUp.materialGrade || "standard",
          materialChoice: rawArmorUp.materialChoice || null
        }}
        onChange={(nextCfg) =>
          onUpdateCharacter((prev) => ({
            ...prev,
            armorUpgrades: nextCfg,
            armorRuneId: "none",
            armorMateriaId: "none"
          }))
        }
      />
    </section>
  );
}