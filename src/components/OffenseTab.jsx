import React, { useMemo, useState } from "react";
import { computeConditionPenalties } from "./DefenseTab";
import StatBreakdownModal, { BuffBadge } from "./StatBreakdownModal";
import TraitList, { lookupTrait } from "./TraitBadge";
import EquipmentUpgradeModal from "./EquipmentUpgradeModal";
import ReaperCombatBar from "./ReaperCombatBar";
import ActionGlyph from "./ActionGlyph";
import runesData from "../data/runes.json";
import { getMaterialById } from "../data/materials";
import {
  computePerceptionStats,
  computeInitiativeStats,
  computeWeaponProficiencies,
  getWeaponProficiencyForWeapon,
  getEffectiveReaperState,
  getReaperAvatarInfo,
  isFarmerBotanistWeapon,
  RANK_NUM_TO_LABEL,
  formatSigned
} from "../engine/featEffectsEngine";
import {
  getHarpeStrikeProfile,
  getEnshroudedAvatarStrikes,
  getEnshroudedBenefitsSummary,
  getOwnedFeatNamesLower,
  stepUpDie
} from "../engine/reaperSynergies";
import { hasConjurerArcherOfBaron } from "../engine/conjurerMechanics";
import {
  RARITY_OPTIONS,
  getItemRarity,
  isMagicItem,
  getWeaponType,
  getWeaponDice,
  sortDiceList,
  formatGilAmount
} from "../utils/equipmentFilters";
import { fuzzyFilterAndSort } from "../utils/fuzzySearch";

const WEAPON_PRIMARY_CATEGORIES = [
  "All",
  "Simple",
  "Martial",
  "Advanced",
  "Unarmed",
  "Proficient"
];

const WEAPON_SUBCATEGORIES = ["All", "Standard", "Magic"];

const WEAPON_RUNES = [
  { id: "none", name: "No Weapon Potency", attackBonus: 0, extraDice: "" },
  { id: "potency-1", name: "Weapon Potency +1", attackBonus: 1, extraDice: "" },
  { id: "striking-1", name: "Striking (+1 Dice)", attackBonus: 0, extraDice: "+1 die" },
  {
    id: "potency-1-striking",
    name: "+1 Striking",
    attackBonus: 1,
    extraDice: "+1 die"
  }
];

const WEAPON_MATERIA = [
  { id: "none", name: "No Materia", attackBonus: 0, damageBonus: 0, elementTag: "" },
  {
    id: "fire-materia",
    name: "Fire Materia (+1 Fire dmg)",
    attackBonus: 0,
    damageBonus: 1,
    elementTag: "Fire"
  },
  {
    id: "keen-materia",
    name: "Keen Materia (+1 Attack)",
    attackBonus: 1,
    damageBonus: 0,
    elementTag: ""
  },
  {
    id: "thunder-materia",
    name: "Thunder Materia (+2 Lightning dmg)",
    attackBonus: 0,
    damageBonus: 2,
    elementTag: "Electricity"
  }
];

const RANK_CIRCLES = [
  { code: "T", rank: 1 },
  { code: "E", rank: 2 },
  { code: "M", rank: 3 },
  { code: "L", rank: 4 }
];

const TRAIT_DESCRIPTIONS = {
  agile:
    "The multiple attack penalty you take with this weapon on the second attack on your turn is -4 instead of -5, and -8 instead of -10 on the third and subsequent attacks.",
  finesse:
    "You can apply your Dexterity modifier instead of your Strength modifier to attack rolls with this melee weapon (you still use Strength for damage unless a feature specifies otherwise).",
  thrown:
    "You can throw this weapon as a ranged attack using your Strength modifier for attack and damage rolls, with a range increment listed in feet.",
  versatile:
    "This weapon can deal an alternative damage type (such as slashing, piercing, or bludgeoning) in addition to its normal damage type.",
  concussive:
    "When you damage a creature with a concussive weapon, if the creature is resistant or immune to bludgeoning or piercing damage, use whichever of those two defenses is less detrimental to your attack.",
  fatal:
    "If you score a critical hit with this weapon, its damage die increases to the listed fatal die size and you add one extra die of that size.",
  deadly:
    "On a critical hit, the weapon adds extra weapon damage dice of the listed die size (increased by striking runes as normal).",
  kickback:
    "A kickback firearm deals 1 additional damage per weapon damage die, but firing it takes a -2 circumstance penalty to the attack roll unless you have a high enough Strength score or brace it.",
  repeating:
    "A repeating weapon holds multiple rounds or shots in a magazine or cylinder so you can fire multiple times before spending an Interact action to reload.",
  automatic:
    "An automatic firearm can fire bursts or sprays of ammunition across multiple targets or in rapid succession according to its firing rules.",
  "double-barrel":
    "This weapon has two barrels, allowing you to fire both barrels or switch barrels for special shot options.",
  scatter:
    "A scatter weapon blasts a burst of pellets or shrapnel in an area around the target point, dealing splash damage to adjacent creatures.",
  shove:
    "You can use this weapon to Shove a target even when you don't have a free hand.",
  sweep:
    "You gain a +1 circumstance bonus to your attack roll when attacking a different target than the one you attacked on your previous attack this turn.",
  uncommon:
    "Something of uncommon rarity requires special access, training, or GM approval compared to common items.",
  rare:
    "Something of rare rarity is exceptionally scarce, restricted, or tied to specific lore and GM approval.",
  orc:
    "This weapon is traditional to orc weaponry and traits/feats."
};

function extractTwoHandDie(weapon) {
  const rawDie = weapon?.twoHandDie;
  if (rawDie) {
    const match = String(rawDie).match(/\b(d\d+)\b/i);
    if (match) return match[1].toLowerCase();
  }

  const traits = Array.isArray(weapon?.traits) ? weapon.traits : [];
  for (const tr of traits) {
    const match = String(tr).match(/two[-\s]?hand[^d\n]*(d\d+)/i);
    if (match) return match[1].toLowerCase();
  }
  return null;
}

function applyDieSizeToDamage(baseDamage, nextDie) {
  if (!nextDie) return baseDamage || "1d6";
  const normalizedDie = /^d\d+$/i.test(nextDie)
    ? nextDie.toLowerCase()
    : `d${String(nextDie).replace(/\D/g, "")}`;
  const raw = String(baseDamage || "1d6").trim();

  if (/(\d*)d\d+/i.test(raw)) {
    return raw.replace(/(\d*)d\d+/i, (_, count) => `${count || "1"}${normalizedDie}`);
  }
  return `1${normalizedDie}`;
}

function getTraitDescription(traitName) {
  const fromDb = lookupTrait(traitName);
  if (fromDb?.description) return fromDb.description;

  const key = String(traitName || "").trim().toLowerCase();
  if (TRAIT_DESCRIPTIONS[key]) return TRAIT_DESCRIPTIONS[key];

  const twoHandMatch = key.match(/^two[-\s]?hand\s*(d\d+)?$/i);
  if (twoHandMatch) {
    const dieNote = twoHandMatch[1] ? ` (${twoHandMatch[1]})` : "";
    return `This weapon can be wielded in two hands${dieNote}. Using it in two hands changes its damage die to the listed two-hand die size.`;
  }

  for (const [k, desc] of Object.entries(TRAIT_DESCRIPTIONS)) {
    if (key.startsWith(`${k} `)) return desc;
  }

  return `Weapon trait: ${traitName}.`;
}

function resolveWeaponRank(weapon) {
  const explicitRank = Number(weapon?.proficiencyRank ?? weapon?.rank);
  if (!Number.isNaN(explicitRank) && explicitRank >= 0) {
    return Math.max(0, Math.min(4, explicitRank));
  }
  const code = String(weapon?.proficiency || "").trim().toUpperCase();
  if (code === "L" || code === "LEGENDARY") return 4;
  if (code === "M" || code === "MASTER") return 3;
  if (code === "E" || code === "EXPERT") return 2;
  if (code === "T" || code === "TRAINED") return 1;
  return 1;
}

export default function OffenseTab({
  character = {},
  onUpdateCharacter = () => {},
  mods = {},
  catalogWeapons = [],
  activeClass = null,
  subclass = null,
  perceptionStats: perceptionStatsProp = null,
  initiativeStats: initiativeStatsProp = null,
  stealthStats: stealthStatsProp = null
}) {
  const [showAddModal, setShowAddModal] = useState(false);
  const [weaponSearch, setWeaponSearch] = useState("");
  const [weaponSysFilter, setWeaponSysFilter] = useState("BOTH"); // "BOTH" | "FF2E" | "PF2E"
  const [weaponCategoryTab, setWeaponCategoryTab] = useState("All");
  const [weaponSubTab, setWeaponSubTab] = useState("All");
  const [showWeaponFilters, setShowWeaponFilters] = useState(false);
  const [weaponRarityFilter, setWeaponRarityFilter] = useState("ALL");
  const [weaponTypeFilter, setWeaponTypeFilter] = useState("ALL");
  const [weaponGroupFilter, setWeaponGroupFilter] = useState("ALL");
  const [weaponHandsFilter, setWeaponHandsFilter] = useState("ALL");
  const [weaponTraitFilter, setWeaponTraitFilter] = useState("ALL");
  const [weaponDiceFilter, setWeaponDiceFilter] = useState("ALL");
  const [weaponVisibleLimit, setWeaponVisibleLimit] = useState(80);
  const [editingWeaponUid, setEditingWeaponUid] = useState(null);
  const [activeTraitModal, setActiveTraitModal] = useState(null);
  const [inspectingStat, setInspectingStat] = useState(null); // "perception" | "initiative" | null

  const level = Number(character?.level) || 1;
  const gil = Number(character?.gil) || 0;
  const condPenalties = useMemo(
    () => computeConditionPenalties(character?.conditions || []),
    [character?.conditions]
  );

  const activeWeapons = useMemo(() => {
    if (Array.isArray(character.weapons) && character.weapons.length > 0) {
      return character.weapons;
    }
    return catalogWeapons.slice(0, 2).map((w, idx) => ({
      ...w,
      uid: w.uid || `${w.id}-${idx}`,
      runeId: "none",
      materiaId: "none",
      twoHands: false,
      stowed: false
    }));
  }, [character.weapons, catalogWeapons]);

  const updateWeaponsList = (updater) => {
    onUpdateCharacter((prev) => {
      const base =
        Array.isArray(prev.weapons) && prev.weapons.length > 0
          ? prev.weapons
          : catalogWeapons.slice(0, 2).map((w, idx) => ({
              ...w,
              uid: w.uid || `${w.id}-${idx}`,
              runeId: "none",
              materiaId: "none",
              twoHands: false,
              stowed: false
            }));
      return {
        ...prev,
        weapons: updater(base)
      };
    });
  };

  const handleAddWeapon = (wep, mode) => {
    const price = Math.round((Number(wep.priceGil) || 0) * 10) / 10;
    if (mode === "buy" && gil + 1e-6 < price) return;

    const newWep = {
      ...wep,
      uid: `${wep.id}-${Date.now()}`,
      runeId: "none",
      materiaId: "none",
      twoHands: false,
      stowed: false
    };

    onUpdateCharacter((prev) => {
      const existingWeapons =
        Array.isArray(prev.weapons) && prev.weapons.length > 0
          ? prev.weapons
          : catalogWeapons.slice(0, 2).map((w, idx) => ({
              ...w,
              uid: w.uid || `${w.id}-${idx}`,
              runeId: "none",
              materiaId: "none",
              twoHands: false,
              stowed: false
            }));

      return {
        ...prev,
        gil:
          mode === "buy"
            ? Math.max(0, Math.round(((Number(prev.gil) || 0) - price) * 10) / 10)
            : Number(prev.gil) || 0,
        weapons: [...existingWeapons, newWep]
      };
    });

    setShowAddModal(false);
  };

  const [inspectingWeaponAttack, setInspectingWeaponAttack] = useState(null);
  const [inspectingWeaponDamage, setInspectingWeaponDamage] = useState(null);

  const perceptionStats = useMemo(
    () =>
      perceptionStatsProp ||
      computePerceptionStats(character, mods, activeClass, condPenalties),
    [perceptionStatsProp, character, mods, activeClass, condPenalties]
  );

  const initiativeStats = useMemo(
    () =>
      initiativeStatsProp ||
      computeInitiativeStats(character, perceptionStats),
    [initiativeStatsProp, character, perceptionStats]
  );

  const weaponProfs = useMemo(
    () => computeWeaponProficiencies(character, activeClass),
    [character, activeClass]
  );

  const isWeaponProficient = (wep) => {
    return getWeaponProficiencyForWeapon(wep, weaponProfs).rankNum >= 1;
  };

  const weaponFilterOptions = useMemo(() => {
    const groups = new Set();
    const traits = new Set();
    const dice = new Set();
    for (const w of catalogWeapons) {
      if (w.group) groups.add(String(w.group));
      dice.add(getWeaponDice(w));
      if (Array.isArray(w.traits)) {
        for (const t of w.traits) {
          const clean = String(t || "").trim();
          if (clean) traits.add(clean);
        }
      }
    }
    return {
      groups: Array.from(groups).sort((a, b) => a.localeCompare(b)),
      traits: Array.from(traits).sort((a, b) => a.localeCompare(b)),
      dice: sortDiceList(dice)
    };
  }, [catalogWeapons]);

  const activeWeaponFilterCount = [
    weaponRarityFilter,
    weaponTypeFilter,
    weaponGroupFilter,
    weaponHandsFilter,
    weaponTraitFilter,
    weaponDiceFilter
  ].filter((v) => v !== "ALL").length;

  const resetWeaponFilters = () => {
    setWeaponRarityFilter("ALL");
    setWeaponTypeFilter("ALL");
    setWeaponGroupFilter("ALL");
    setWeaponHandsFilter("ALL");
    setWeaponTraitFilter("ALL");
    setWeaponDiceFilter("ALL");
    setWeaponVisibleLimit(80);
  };

  const filteredCatalogWeapons = useMemo(() => {
    const base = catalogWeapons.filter((wep) => {
      if (weaponSysFilter !== "BOTH") {
        const sys = String(wep.system || "FF2E").toUpperCase();
        if (sys !== weaponSysFilter) return false;
      }
      if (weaponCategoryTab !== "All") {
        if (weaponCategoryTab === "Proficient") {
          if (!isWeaponProficient(wep)) return false;
        } else {
          const cat = String(wep.category || "martial").toLowerCase();
          if (cat !== weaponCategoryTab.toLowerCase()) return false;
        }
      }
      if (weaponSubTab === "Magic" && !isMagicItem(wep)) return false;
      if (weaponSubTab === "Standard" && isMagicItem(wep)) return false;

      if (weaponRarityFilter !== "ALL" && getItemRarity(wep) !== weaponRarityFilter) {
        return false;
      }
      if (weaponTypeFilter !== "ALL" && getWeaponType(wep) !== weaponTypeFilter) {
        return false;
      }
      if (
        weaponGroupFilter !== "ALL" &&
        String(wep.group || "") !== weaponGroupFilter
      ) {
        return false;
      }
      if (
        weaponHandsFilter !== "ALL" &&
        String(wep.hands ?? 1) !== weaponHandsFilter
      ) {
        return false;
      }
      if (weaponTraitFilter !== "ALL") {
        const matchTrait = (wep.traits || []).some(
          (t) => String(t).trim().toLowerCase() === weaponTraitFilter.toLowerCase()
        );
        if (!matchTrait) return false;
      }
      if (weaponDiceFilter !== "ALL" && getWeaponDice(wep) !== weaponDiceFilter) {
        return false;
      }
      return true;
    });

    const q = weaponSearch.trim();
    if (!q) return base;
    return fuzzyFilterAndSort(
      base,
      q,
      (wep) => wep.name || "",
      (wep) =>
        [wep.group, wep.category, ...(wep.traits || []), wep.description]
          .filter(Boolean)
          .join(" ")
    );
  }, [
    catalogWeapons,
    weaponSearch,
    weaponSysFilter,
    weaponCategoryTab,
    weaponSubTab,
    weaponRarityFilter,
    weaponTypeFilter,
    weaponGroupFilter,
    weaponHandsFilter,
    weaponTraitFilter,
    weaponDiceFilter,
    weaponProfs
  ]);

  const hasPercBuff = perceptionStats.activeBadges.length > 0;
  const hasInitBuff = initiativeStats.activeBadges.length > 0;

  const isReaperClass =
    String(activeClass?.id || character?.classId || "").toLowerCase() === "reaper";
  const reaperState = isReaperClass ? getEffectiveReaperState(character) : "shrouded";
  const reaperAvatarInfo = isReaperClass ? getReaperAvatarInfo(character) : null;
  const ownedFeatNames = useMemo(
    () => getOwnedFeatNamesLower(character),
    [character]
  );
  const hasToolsOfTheTrade = ownedFeatNames.has("tools of the trade");
  const hasIdealHost = ownedFeatNames.has("ideal host");
  const harpeProfile = useMemo(
    () => (isReaperClass ? getHarpeStrikeProfile(character, mods, activeClass) : null),
    [isReaperClass, character, mods, activeClass]
  );
  const enshroudedStrikes = useMemo(
    () =>
      isReaperClass
        ? getEnshroudedAvatarStrikes(character, mods, activeClass)
        : [],
    [isReaperClass, character, mods, activeClass]
  );
  const enshroudedBenefits = useMemo(
    () =>
      isReaperClass
        ? getEnshroudedBenefitsSummary(character, mods, activeClass)
        : null,
    [isReaperClass, character, mods, activeClass]
  );

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/90 p-5">
      {/* Reaper 3-Way Combat State Bar */}
      {isReaperClass && (
        <ReaperCombatBar
          character={character}
          activeClass={activeClass}
          subclass={subclass}
          onUpdateCharacter={(patch) =>
            onUpdateCharacter((prev) =>
              typeof patch === "function" ? patch(prev) : { ...prev, ...patch }
            )
          }
        />
      )}

      {/* Perception, Initiative & Weapon Category Proficiencies */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
        <div className="flex flex-wrap items-stretch gap-3">
          {/* Clickable Perception Box */}
          <button
            type="button"
            onClick={() => setInspectingStat("perception")}
            title="Click to view Perception math breakdown"
            className={`group flex items-center gap-4 rounded-xl border px-4 py-2.5 text-left transition ${
              hasPercBuff
                ? "border-emerald-500/50 bg-emerald-500/5 hover:border-emerald-400"
                : "border-slate-800 bg-slate-900/70 hover:border-amber-400/70"
            }`}
          >
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold uppercase text-slate-400 group-hover:text-slate-200">
                  Perception
                </span>
                <span className="text-[9px] font-bold uppercase text-amber-400/80 opacity-0 transition group-hover:opacity-100">
                  Math
                </span>
              </div>
              <div className="mt-1 flex items-center gap-1">
                {RANK_CIRCLES.map((circle) => {
                  const active = perceptionStats.rankNum >= circle.rank;
                  return (
                    <span
                      key={circle.code}
                      className={`flex h-4 w-4 items-center justify-center rounded-full font-mono text-[9px] font-extrabold ${
                        active
                          ? "bg-orange-500 text-white"
                          : "border border-slate-700 bg-slate-950 text-slate-500"
                      }`}
                    >
                      {circle.code}
                    </span>
                  );
                })}
                <span className="ml-1 text-[10px] text-slate-400">
                  {perceptionStats.rankLabel}
                </span>
              </div>
              {hasPercBuff && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {perceptionStats.activeBadges.map((b, i) => (
                    <BuffBadge key={i} label={b.label} type={b.type} />
                  ))}
                </div>
              )}
            </div>
            <div
              className={`font-mono text-2xl font-extrabold ${
                hasPercBuff ? "text-emerald-300" : "text-amber-300"
              }`}
            >
              {formatSigned(perceptionStats.total)}
            </div>
          </button>

          {/* Clickable Initiative Bonus Box (Right Next to Perception) */}
          <button
            type="button"
            onClick={() => setInspectingStat("initiative")}
            title="Click to view Initiative Bonus math breakdown (add to Perception or Stealth)"
            className={`group flex items-center gap-4 rounded-xl border px-4 py-2.5 text-left transition ${
              hasInitBuff
                ? "border-cyan-400/60 bg-cyan-500/10 hover:border-cyan-300"
                : "border-slate-800 bg-slate-900/70 hover:border-amber-400/70"
            }`}
          >
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold uppercase text-slate-400 group-hover:text-slate-200">
                  Initiative
                </span>
                <span className="text-[9px] font-bold uppercase text-amber-400/80 opacity-0 transition group-hover:opacity-100">
                  Math
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                Bonus to Perception / Stealth
              </div>
              {hasInitBuff && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {initiativeStats.activeBadges.map((b, i) => (
                    <BuffBadge key={i} label={b.label} type={b.type} />
                  ))}
                </div>
              )}
            </div>
            <div
              className={`font-mono text-2xl font-extrabold ${
                hasInitBuff ? "text-cyan-300" : "text-amber-300"
              }`}
            >
              {formatSigned(initiativeStats.total)}
            </div>
          </button>

          {/* Clickable Stealth Box (for Stealth-based Initiative & Avoiding Notice) */}
          {stealthStatsProp && (
            <button
              type="button"
              onClick={() => setInspectingStat("stealth")}
              title="Click to view Stealth math breakdown (useful for Avoiding Notice / Stealth Initiative)"
              className={`group flex items-center gap-4 rounded-xl border px-4 py-2.5 text-left transition ${
                stealthStatsProp.activeBadges?.length > 0
                  ? "border-emerald-500/50 bg-emerald-500/5 hover:border-emerald-400"
                  : "border-slate-800 bg-slate-900/70 hover:border-amber-400/70"
              }`}
            >
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold uppercase text-slate-400 group-hover:text-slate-200">
                    Stealth
                  </span>
                  <span className="text-[9px] font-bold uppercase text-amber-400/80 opacity-0 transition group-hover:opacity-100">
                    Math
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-1">
                  {RANK_CIRCLES.map((circle) => {
                    const active = (stealthStatsProp.rankNum ?? 0) >= circle.rank;
                    return (
                      <span
                        key={circle.code}
                        className={`flex h-4 w-4 items-center justify-center rounded-full font-mono text-[9px] font-extrabold ${
                          active
                            ? "bg-orange-500 text-white"
                            : "border border-slate-700 bg-slate-950 text-slate-500"
                        }`}
                      >
                        {circle.code}
                      </span>
                    );
                  })}
                  <span className="ml-1 text-[10px] text-slate-400">
                    {stealthStatsProp.rankLabel}
                  </span>
                </div>
                {stealthStatsProp.activeBadges?.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {stealthStatsProp.activeBadges.map((b, i) => (
                      <BuffBadge key={i} label={b.label} type={b.type} />
                    ))}
                  </div>
                )}
              </div>
              <div
                className={`font-mono text-2xl font-extrabold ${
                  stealthStatsProp.activeBadges?.length > 0
                    ? "text-emerald-300"
                    : "text-amber-300"
                }`}
              >
                {formatSigned(stealthStatsProp.total)}
              </div>
            </button>
          )}
        </div>
      </div>

      {/* Weapon Category Proficiencies (T / E / M / L Bubbles) */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/90 p-3.5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Weapon Proficiencies
          </span>
          {weaponProfs.specificWeapons.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {weaponProfs.specificWeapons.map((sw) => (
                <BuffBadge
                  key={sw.id}
                  label={`${sw.name}: ${sw.rankLabel} (Weapon Prof.)`}
                  type="feat"
                />
              ))}
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {["unarmed", "simple", "martial", "advanced"].map((key) => {
            const prof = weaponProfs.categories[key];
            return (
              <div
                key={key}
                className={`rounded-lg border px-3 py-2.5 transition ${
                  prof.upgradedByFeat
                    ? "border-emerald-500/50 bg-emerald-500/5"
                    : "border-slate-800 bg-slate-900/50"
                }`}
              >
                <div className="text-xs font-bold text-slate-100">
                  {prof.label}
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

        {/* Class-Specific Extra Weapon Proficiency Categories (e.g., Gunner Firearms/Bows/Gun Arms/Crossbows, Fighter Weapon Group, Power Weapons) */}
        {Array.isArray(weaponProfs.extraCategories) &&
          weaponProfs.extraCategories.length > 0 && (
            <div className="mt-2.5 grid grid-cols-1 gap-2.5 border-t border-slate-800/80 pt-2.5 sm:grid-cols-2">
              {weaponProfs.extraCategories.map((ec, ecIdx) => (
                <div
                  key={ec.key || ec.id || `${ec.label}-${ecIdx}`}
                  className={`rounded-lg border px-3 py-2.5 transition ${
                    ec.pendingChoice
                      ? "border-amber-500/40 bg-amber-500/5"
                      : "border-rose-500/35 bg-rose-500/5"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-bold text-slate-100">
                      {ec.label}
                    </div>
                    <span className="shrink-0 rounded border border-slate-700/80 bg-slate-900/90 px-1.5 py-0.5 text-[9px] font-semibold text-slate-300">
                      {ec.source}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-1">
                    {RANK_CIRCLES.map((circle) => {
                      const active = !ec.pendingChoice && ec.rankNum >= circle.rank;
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
                    <span className="ml-1.5 text-[10px] text-slate-400">
                      {ec.pendingChoice ? "Select group in Build" : ec.rankLabel}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
      </div>

      <button
        type="button"
        onClick={() => setShowAddModal(true)}
        className="w-full rounded-xl border border-amber-500/40 bg-amber-500/15 py-2.5 text-sm font-bold text-amber-200 hover:bg-amber-500/25"
      >
        + Add Weapon (Gil: {gil})
      </button>

      {/* Enshrouded Form — Avatar Unarmed Strikes (+1 Die Size) & Avatar Abilities (Reaper Lv 11+) */}
      {enshroudedBenefits && (
        <div className="space-y-3 rounded-xl border border-rose-500/50 bg-gradient-to-r from-rose-950/35 via-slate-950 to-slate-950 p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-500/25 pb-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-extrabold text-rose-100">
                Enshrouded Form — {enshroudedBenefits.avatarName}
              </h3>
              <span className="rounded border border-rose-400/50 bg-rose-500/20 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-rose-100">
                Quickened (Extra Action: Strike Only)
              </span>
              <span className="rounded border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                Immunity: {enshroudedBenefits.element}
              </span>
              <span className="rounded border border-violet-400/40 bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold text-violet-200">
                Greater Darkvision
              </span>
            </div>
            <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
              {enshroudedBenefits.sizeLabel} • Shroud Active • No Act Together
            </span>
          </div>

          {/* Enshrouded Avatar Unarmed Strikes (+1 Die Size) */}
          {enshroudedStrikes.length > 0 && (
            <div className="space-y-2">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-rose-300">
                Avatar Unarmed Strikes (+1 Die Size
                {enshroudedBenefits.hasIdealHost ? " • +2 with Ideal Host" : ""})
              </div>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {enshroudedStrikes.map((st) => {
                  const mapStep = st.isAgile ? 4 : 5;
                  const flatStr =
                    st.flatDamage > 0
                      ? `+${st.flatDamage}`
                      : st.flatDamage < 0
                      ? `${st.flatDamage}`
                      : "";
                  return (
                    <div
                      key={st.id}
                      className="space-y-2 rounded-lg border border-rose-500/30 bg-slate-950/90 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <ActionGlyph cost="1" size="xs" />
                          <span className="text-sm font-bold text-white">
                            {st.name}
                          </span>
                          <span className="rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-200">
                            {st.baseAvatarDie} → {st.damageDice}
                          </span>
                        </div>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                          {RANK_NUM_TO_LABEL[st.profRankNum]?.[0] || "T"} ({st.attackAttrKey})
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        {st.traits.map((trait) => (
                          <button
                            key={trait}
                            type="button"
                            onClick={() =>
                              setActiveTraitModal({
                                name: trait,
                                description: getTraitDescription(trait)
                              })
                            }
                            className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300 underline decoration-sky-500/40 underline-offset-2 transition hover:bg-sky-500/20 hover:text-sky-200"
                          >
                            {trait}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-sm">
                        <button
                          type="button"
                          onClick={() => {
                            const steps = [
                              {
                                source: `${st.attackAttrKey} Modifier`,
                                note: st.isAgile && st.attackAttrKey === "DEX"
                                  ? "Finesse unarmed Strike using DEX"
                                  : "Melee unarmed Strike using STR",
                                bonusType: "Attribute",
                                delta: st.attackAttrMod,
                                displayChange: formatSigned(st.attackAttrMod),
                                runningTotal: formatSigned(st.attackAttrMod)
                              },
                              {
                                source: `Unarmed Proficiency (${RANK_NUM_TO_LABEL[st.profRankNum] || "Trained"})`,
                                note: `Level ${level} + ${st.profRankNum * 2}`,
                                bonusType: "Proficiency",
                                delta: st.profBonus,
                                displayChange: `+${st.profBonus}`,
                                runningTotal: formatSigned(st.attackAttrMod + st.profBonus)
                              }
                            ];
                            if (st.potencyBonus > 0) {
                              steps.push({
                                source: "Weapon / Handwraps Potency",
                                note: "Item bonus shared with Avatar unarmed strikes",
                                bonusType: "Item",
                                delta: st.potencyBonus,
                                displayChange: `+${st.potencyBonus}`,
                                runningTotal: formatSigned(st.attackBonus)
                              });
                            }
                            setInspectingWeaponAttack({
                              name: `${st.name} (Enshrouded)`,
                              total: st.attackBonus,
                              breakdown: steps
                            });
                          }}
                          title="Click to view Enshrouded Strike attack math"
                          className="group flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-left transition hover:bg-slate-900"
                        >
                          <span className="text-xs text-slate-400">Attack:</span>
                          <span className="font-mono text-base font-extrabold text-amber-300">
                            {formatSigned(st.attackBonus)}
                          </span>
                          <span className="font-mono text-xs text-slate-400">
                            ({formatSigned(st.attackBonus - mapStep)} /{" "}
                            {formatSigned(st.attackBonus - mapStep * 2)})
                          </span>
                          <span className="text-[9px] font-bold uppercase text-amber-400/80 opacity-0 transition group-hover:opacity-100">
                            Math
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const steps = [
                              {
                                source: "Enshrouded Avatar Damage Dice",
                                note: st.hasIdealHost
                                  ? `Avatar base ${st.baseAvatarDie} stepped up +1 by Enshrouded and +1 by Ideal Host${st.extraStrikingDice > 0 ? ` (+${st.extraStrikingDice} Striking dice)` : ""}`
                                  : `Avatar base ${st.baseAvatarDie} stepped up +1 die size while Enshrouded${st.extraStrikingDice > 0 ? ` (+${st.extraStrikingDice} Striking dice)` : ""}`,
                                bonusType: "Base",
                                delta: 0,
                                displayChange: st.damageDice,
                                runningTotal: st.damageDice
                              }
                            ];
                            let runningFlat = 0;
                            if (st.strMod !== 0) {
                              runningFlat += st.strMod;
                              steps.push({
                                source: "STR Modifier",
                                note: "Melee unarmed Strike damage modifier",
                                bonusType: "Attribute",
                                delta: st.strMod,
                                displayChange: formatSigned(st.strMod),
                                runningTotal: `${st.damageDice}${runningFlat >= 0 ? `+${runningFlat}` : runningFlat}`
                              });
                            }
                            if (st.wepSpecBonus > 0) {
                              runningFlat += st.wepSpecBonus;
                              steps.push({
                                source: level >= 15 ? "Greater Tandem Weapon Specialization" : "Tandem Weapon Specialization",
                                note: "Reaper weapon specialization bonus",
                                bonusType: "Class",
                                delta: st.wepSpecBonus,
                                displayChange: `+${st.wepSpecBonus}`,
                                runningTotal: `${st.damageDice}${runningFlat >= 0 ? `+${runningFlat}` : runningFlat}`
                              });
                            }
                            const extraNotes = [];
                            if (st.extraElementalBonus) {
                              extraNotes.push(
                                `${st.extraElementalBonus} bonus damage from Avatar passive (${enshroudedBenefits.avatarName})`
                              );
                            }
                            (st.riderNotes || []).forEach((rn) => extraNotes.push(rn));
                            setInspectingWeaponDamage({
                              name: `${st.name} (Enshrouded)`,
                              finalValue: `${st.damageDice}${flatStr} ${st.damageType}${st.extraElementalBonus ? ` ${st.extraElementalBonus}` : ""}`,
                              breakdown: steps,
                              extraNotes
                            });
                          }}
                          title="Click to view Enshrouded Strike damage math"
                          className="group flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-left transition hover:bg-slate-900"
                        >
                          <span className="text-xs text-slate-400">Damage:</span>
                          <span className="font-mono text-base font-extrabold text-emerald-300">
                            {st.damageDice}
                            {flatStr}
                          </span>
                          <span className="text-xs font-semibold text-rose-200">
                            {st.damageType}
                            {st.extraElementalBonus ? ` ${st.extraElementalBonus}` : ""}
                          </span>
                          <span className="text-[9px] font-bold uppercase text-amber-400/80 opacity-0 transition group-hover:opacity-100">
                            Math
                          </span>
                        </button>
                      </div>

                      {st.riderNotes && st.riderNotes.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {st.riderNotes.map((rn, rIdx) => (
                            <span
                              key={rIdx}
                              className="rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200"
                            >
                              {rn}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Enshrouded Avatar Abilities (Voidsent / Sin Eater / Wyvern including live Breath Weapon) */}
          {(enshroudedBenefits.breathWeapon ||
            (enshroudedBenefits.avatarAbilities || []).length > 0) && (
            <div className="space-y-1.5 border-t border-rose-500/20 pt-2.5">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-rose-300">
                Active Avatar Abilities (Gained While Enshrouded)
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {enshroudedBenefits.breathWeapon && (
                  <div className="rounded-lg border border-amber-500/35 bg-amber-950/20 px-3 py-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5 font-bold text-amber-200">
                      <ActionGlyph cost="2" size="xs" />
                      <span>Breath Weapon</span>
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-100">
                        {enshroudedBenefits.breathWeapon.dice}{" "}
                        {enshroudedBenefits.breathWeapon.element} • DC{" "}
                        {enshroudedBenefits.breathWeapon.dc}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-300">
                      {enshroudedBenefits.breathWeapon.area} • Basic Reflex save vs Reaper Class DC (1d4 rounds recharge).
                    </p>
                  </div>
                )}
                {(enshroudedBenefits.avatarAbilities || []).map((ab, abIdx) => (
                  <div
                    key={ab.name || abIdx}
                    className="rounded-lg border border-slate-800 bg-slate-900/75 px-3 py-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-1.5 font-bold text-rose-100">
                      {ab.actions && <ActionGlyph cost={ab.actions} size="xs" />}
                      <span>{ab.name}</span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-semibold text-slate-400">
                        Lv {ab.level || 1}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-300">{ab.text}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Harpe Ranged Unarmed Strike Card (Reaper Lv 1 Harpe Feat) */}
      {harpeProfile && (
        <div className="space-y-2.5 rounded-xl border border-violet-500/45 bg-gradient-to-r from-violet-950/35 via-slate-950 to-slate-950 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-violet-100">
                {harpeProfile.name}
              </h3>
              <span className="rounded bg-violet-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-violet-200">
                Reaper Unarmed • {harpeProfile.range}
              </span>
              <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                {harpeProfile.profCode} ({harpeProfile.attackAttrKey})
              </span>
            </div>
            <span className="text-[11px] font-medium text-violet-300">
              {harpeProfile.shroudNote}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {harpeProfile.traits.map((trait) => (
              <button
                key={trait}
                type="button"
                onClick={() =>
                  setActiveTraitModal({
                    name: trait,
                    description: getTraitDescription(trait)
                  })
                }
                className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-sky-300 underline decoration-sky-500/40 underline-offset-2 transition hover:bg-sky-500/20 hover:text-sky-200"
              >
                {trait}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-6 text-sm">
            <div>
              <span className="text-xs text-slate-400">Attack: </span>
              <span className="font-mono text-lg font-extrabold text-amber-300">
                {formatSigned(harpeProfile.attackBonus)}
              </span>
              <span className="ml-2 font-mono text-xs text-slate-400">
                ({formatSigned(harpeProfile.attackBonus - 5)} /{" "}
                {formatSigned(harpeProfile.attackBonus - 10)})
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                const steps = [
                  {
                    source: "Harpe Base Dice",
                    note:
                      reaperState === "enshrouded"
                        ? "Enshrouded upgrades Harpe from 1d4 to 1d8 (+1 step if Ideal Host)"
                        : "Base Harpe ranged unarmed damage die (20 ft, Sling group)",
                    bonusType: "Base",
                    delta: 0,
                    displayChange: harpeProfile.damageDice,
                    runningTotal: harpeProfile.damageDice
                  }
                ];
                if (harpeProfile.damageMod !== 0) {
                  steps.push({
                    source: harpeProfile.isMystic
                      ? "WIS & Weapon Specialization"
                      : "STR (Hunter's Shroud) & Weapon Specialization",
                    note: harpeProfile.shroudNote,
                    bonusType: "Attribute",
                    delta: harpeProfile.damageMod,
                    displayChange: formatSigned(harpeProfile.damageMod),
                    runningTotal: `${harpeProfile.damageDice}${formatSigned(harpeProfile.damageMod)}`
                  });
                }
                setInspectingWeaponDamage({
                  name: harpeProfile.name,
                  finalValue: `${harpeProfile.damageDice}${harpeProfile.damageMod > 0 ? `+${harpeProfile.damageMod}` : harpeProfile.damageMod < 0 ? `${harpeProfile.damageMod}` : ""} ${harpeProfile.damageType}`,
                  breakdown: steps,
                  extraNotes: harpeProfile.critNote ? [harpeProfile.critNote] : []
                });
              }}
              title="Click to view Harpe damage math breakdown"
              className="group flex items-center gap-1.5 rounded-lg px-2 py-1 text-left transition hover:bg-slate-900"
            >
              <span className="text-xs text-slate-400">Damage: </span>
              <span className="font-mono text-lg font-extrabold text-emerald-300">
                {harpeProfile.damageDice}
                {harpeProfile.damageMod > 0
                  ? `+${harpeProfile.damageMod}`
                  : harpeProfile.damageMod < 0
                  ? `${harpeProfile.damageMod}`
                  : ""}
              </span>{" "}
              <span className="text-xs font-semibold text-violet-200">
                {harpeProfile.damageType}
              </span>
              <span className="text-[9px] font-bold uppercase text-amber-400/80 opacity-0 transition group-hover:opacity-100">
                Math
              </span>
            </button>
            {harpeProfile.critNote && (
              <span className="rounded border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
                {harpeProfile.critNote}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Weapon Cards */}
      <div className="space-y-3">
        {activeWeapons.map((wep, idx) => {
          // Resolve full PF2E Runes & Spellhearts vs FF2E Materia config (with legacy fallback)
          const rawUp = wep.upgrades || {};
          const upgradeMode = rawUp.upgradeMode || "pf2e";
          const resolvedPotencyId =
            rawUp.potencyId ||
            (wep.runeId === "potency-1" || wep.runeId === "potency-1-striking"
              ? "weapon-potency-1"
              : "none");
          const resolvedStrikingId =
            rawUp.strikingId ||
            (wep.runeId === "striking-1" || wep.runeId === "potency-1-striking"
              ? "striking"
              : "none");
          const potencyList =
            upgradeMode === "materia"
              ? runesData.weaponMateriaPotency || runesData.weaponPotency
              : runesData.weaponPotency;
          const strikingList =
            upgradeMode === "materia"
              ? runesData.weaponMateriaStriking || runesData.weaponStriking
              : runesData.weaponStriking;
          const potencyObj =
            potencyList.find((r) => r.id === resolvedPotencyId) ||
            potencyList[0];
          const strikingObj =
            strikingList.find((r) => r.id === resolvedStrikingId) ||
            strikingList[0];
          const propRuneObjs = (rawUp.propertyRuneIds || [])
            .map((rid) => runesData.weaponPropertyRunes.find((r) => r.id === rid))
            .filter(Boolean);
          const spellheartObj = rawUp.spellheartId
            ? runesData.spellhearts.find((s) => s.id === rawUp.spellheartId) || null
            : null;
          const materiaObjs = (rawUp.materiaIds || [])
            .map((mid) => runesData.materia.find((m) => m.id === mid))
            .filter(Boolean);
          const legacyMateria =
            WEAPON_MATERIA.find((m) => m.id === wep.materiaId) || WEAPON_MATERIA[0];

          const wepTraitsLower = (wep.traits || []).map((t) =>
            String(t || "").trim().toLowerCase()
          );
          const isRangedWeapon =
            String(wep.range || "").toLowerCase().includes("ft") ||
            String(wep.type || "").toLowerCase() === "ranged" ||
            wepTraitsLower.some((t) => t.startsWith("range"));
          const isFinesse = wepTraitsLower.some((t) => t.includes("finesse"));
          const isPropulsive = wepTraitsLower.some((t) => t.includes("propulsive"));
          const isThrown = wepTraitsLower.some((t) => t.startsWith("thrown"));
          const hasReachTrait = wepTraitsLower.some((t) => t.includes("reach"));

          const baseDamageDie = wep.damageDie || wep.damage || "1d6";
          const twoHandDie = extractTwoHandDie(wep);
          const canUseTwoHands = Boolean(twoHandDie);
          const usingTwoHands = Boolean(canUseTwoHands && wep.twoHands);

          let dieAdjusted = usingTwoHands
            ? applyDieSizeToDamage(baseDamageDie, twoHandDie)
            : baseDamageDie;

          // Reaper Tools of the Trade (Lv 1): farmer/botanist weapons are treated as 1 category simpler
          // (Advanced -> Martial, Martial -> Simple); any Simple melee farmer/botanist weapon (including Martial ones
          // lowered to Simple, like Scythe 1d10 -> 1d12 or Hatchet 1d6 -> 1d8!) steps up 1 die size.
          const wepCat = String(wep.category || "simple").toLowerCase();
          const isFarmerTool = isFarmerBotanistWeapon(wep);
          const toolsDowngradedFromMartial =
            hasToolsOfTheTrade && isFarmerTool && wepCat === "martial";
          const toolsDowngradedFromAdvanced =
            hasToolsOfTheTrade && isFarmerTool && wepCat === "advanced";
          const effectiveWepCat = toolsDowngradedFromAdvanced
            ? "martial"
            : toolsDowngradedFromMartial
            ? "simple"
            : wepCat;
          const toolsDieBoost =
            hasToolsOfTheTrade &&
            !isRangedWeapon &&
            effectiveWepCat === "simple" &&
            isFarmerTool;
          if (toolsDieBoost) {
            dieAdjusted = stepUpDie(dieAdjusted);
          }

          // Reaper Ideal Host (Lv 20): while Enshrouded, weapons gain Fusion + Avatar Element + Reach + 1 die size step-up
          const idealHostActive =
            isReaperClass && hasIdealHost && reaperState === "enshrouded";
          if (idealHostActive) {
            dieAdjusted = stepUpDie(dieAdjusted);
          }
          const lemuresSliceActive =
            isReaperClass &&
            !isRangedWeapon &&
            level >= 5 &&
            (reaperState === "shrouded" || reaperState === "enshrouded");

          // Apply Striking extra dice directly to damage dice expression (e.g., 1d8 -> 2d8 / 3d8 / 4d8)
          const extraDiceCount = Number(strikingObj?.extraDice) || 0;
          const effectiveDamageDice =
            extraDiceCount > 0 && /^(\d*)d(\d+)$/i.test(dieAdjusted.trim())
              ? dieAdjusted
                  .trim()
                  .replace(
                    /^(\d*)d(\d+)$/i,
                    (_, cnt, size) => `${(Number(cnt) || 1) + extraDiceCount}d${size}`
                  )
              : dieAdjusted;

          const wepMaterial = getMaterialById(rawUp.materialId);
          const wepMaterialGrade = rawUp.materialGrade || wepMaterial?.grades?.[0]?.grade || "standard";
          const wepMaterialChoice = rawUp.materialChoice || null;

          const extraPropDamageLabels = [
            ...(upgradeMode === "pf2e"
              ? propRuneObjs.map((r) => r.extraDamage).filter(Boolean)
              : []),
            ...(wepMaterial?.id === "siccatite"
              ? [
                  `+1 ${(wepMaterialChoice || "Fire").toLowerCase()}`
                ]
              : [])
          ];

          const isFinesseOrRanged = isFinesse || isRangedWeapon;
          const useDex =
            isRangedWeapon || (isFinesse && (mods.DEX ?? 0) > (mods.STR ?? 0));
          const abilityKey = useDex ? "DEX" : "STR";
          const abilityMod = mods[abilityKey] ?? 0;

          // Resolve true weapon proficiency across base categories, class specialties (Gunner ranged, Fighter weapon group, Power weapons, etc.), and Weapon Proficiency feat
          const resolvedWepProf = getWeaponProficiencyForWeapon(wep, weaponProfs);
          const profRankNum = resolvedWepProf.rankNum;
          const profSource = resolvedWepProf.source;
          const upgradedByFeat = Boolean(resolvedWepProf.upgradedByFeat);

          const profBonus = profRankNum > 0 ? profRankNum * 2 + level : 0;
          const itemAttackBonus =
            (potencyObj?.attackBonus || 0) + (legacyMateria.attackBonus || 0);
          const totalAttack =
            abilityMod +
            profBonus +
            itemAttackBonus -
            condPenalties.attackPenalty;

          // Damage attribute contribution:
          // - Melee & Thrown weapons add full STR
          // - Propulsive ranged weapons add floor(STR / 2) if STR >= 0, or full negative STR if STR < 0
          // - Standard non-propulsive ranged weapons add 0 STR
          const strMod = Number(mods.STR) || 0;
          let dmgAttrMod = 0;
          let dmgAttrNote = "";
          if (!isRangedWeapon || isThrown) {
            dmgAttrMod = strMod;
            dmgAttrNote = `STR ${formatSigned(strMod)}`;
          } else if (isPropulsive) {
            dmgAttrMod = strMod >= 0 ? Math.floor(strMod / 2) : strMod;
            dmgAttrNote = `Propulsive ${formatSigned(dmgAttrMod)}`;
          }

          // Weapon Specialization (+2/+3/+4) & Greater Weapon / Tandem Specialization (+4/+6/+8) from active class features
          const activeClassFeatures = (activeClass?.grantedFeatures || []).filter(
            (gf) => (Number(gf?.level) || 1) <= level
          );
          const hasGreaterWepSpec = activeClassFeatures.some((gf) =>
            /greater\s+(?:weapon|tandem)\s+specialization/i.test(String(gf?.name || ""))
          );
          const hasWepSpec =
            hasGreaterWepSpec ||
            activeClassFeatures.some((gf) =>
              /\b(?:weapon|tandem\s+weapon)\s+specialization\b/i.test(String(gf?.name || ""))
            );
          let wepSpecBonus = 0;
          if (profRankNum >= 2 && hasWepSpec) {
            const baseSpec = profRankNum >= 4 ? 4 : profRankNum === 3 ? 3 : 2;
            wepSpecBonus = hasGreaterWepSpec ? baseSpec * 2 : baseSpec;
          }

          const flatDamage =
            dmgAttrMod +
            wepSpecBonus +
            (legacyMateria.damageBonus || 0) -
            condPenalties.damagePenalty;

          const openAttackBreakdown = () => {
            const steps = [
              {
                source: `${abilityKey} Modifier`,
                note: isFinesseOrRanged
                  ? "Finesse / Ranged weapon uses higher of STR or DEX"
                  : "Melee weapon attack attribute",
                bonusType: "Attribute",
                delta: abilityMod,
                displayChange: formatSigned(abilityMod)
              },
              {
                source: `Proficiency (${RANK_NUM_TO_LABEL[profRankNum] || "Untrained"})`,
                note:
                  profRankNum > 0
                    ? `${profSource} • Level ${level} + ${profRankNum * 2}`
                    : `Untrained in ${wepCat} weapons (+0)`,
                bonusType: upgradedByFeat ? "Feat" : "Proficiency",
                delta: profBonus,
                displayChange: `+${profBonus}`
              }
            ];
            if (itemAttackBonus !== 0) {
              steps.push({
                source: "Weapon Potency / Enhancement",
                note: [
                  potencyObj?.attackBonus ? potencyObj.name : null,
                  legacyMateria.attackBonus ? legacyMateria.name : null
                ]
                  .filter(Boolean)
                  .join(" • "),
                bonusType: "Item",
                delta: itemAttackBonus,
                displayChange: formatSigned(itemAttackBonus)
              });
            }
            if (condPenalties.attackPenalty > 0) {
              steps.push({
                source: "Condition Penalty",
                note: "Active condition penalty to attacks",
                bonusType: "Penalty",
                delta: -condPenalties.attackPenalty,
                displayChange: `-${condPenalties.attackPenalty}`
              });
            }
            let running = 0;
            const breakdown = steps.map((s) => {
              running += s.delta;
              return { ...s, runningTotal: formatSigned(running) };
            });
            setInspectingWeaponAttack({
              name: wep.name,
              total: totalAttack,
              breakdown
            });
          };

          const hasBowCritSpec =
            String(wep.group || "").toLowerCase() === "bow" &&
            profRankNum >= 2 &&
            hasConjurerArcherOfBaron(character, subclass);

          const openDamageBreakdown = () => {
            const steps = [];
            let runningFlat = 0;

            // 1. Base Weapon Die (+ Two-Hand / Tools of the Trade / Ideal Host / Striking)
            const dieNotes = [];
            if (usingTwoHands) dieNotes.push(`Two-Hand trait (${baseDamageDie} → ${applyDieSizeToDamage(baseDamageDie, twoHandDie)})`);
            if (toolsDieBoost) {
              dieNotes.push(
                toolsDowngradedFromMartial
                  ? "Tools of the Trade (Martial → Simple, +1 die size)"
                  : "Tools of the Trade (Simple melee, +1 die size)"
              );
            }
            if (idealHostActive) dieNotes.push("Ideal Host Enshrouded (+1 die size)");
            if (extraDiceCount > 0) {
              dieNotes.push(
                `${strikingObj?.name || "Striking"} (+${extraDiceCount} weapon ${extraDiceCount === 1 ? "die" : "dice"})`
              );
            }
            steps.push({
              source: extraDiceCount > 0 ? "Weapon Damage Dice (w/ Striking)" : "Base Weapon Damage Die",
              note:
                dieNotes.length > 0
                  ? dieNotes.join(" • ")
                  : `Base weapon die for ${wep.name}`,
              bonusType: extraDiceCount > 0 ? "Item" : "Base",
              delta: 0,
              displayChange: effectiveDamageDice,
              runningTotal: effectiveDamageDice
            });

            // 2. Attribute Damage (STR / Propulsive / Ranged +0)
            if (dmgAttrMod !== 0) {
              runningFlat += dmgAttrMod;
              steps.push({
                source: isPropulsive ? "STR Modifier (Propulsive)" : "STR Modifier",
                note: isPropulsive
                  ? "Propulsive adds half your STR modifier (or full negative STR) to ranged damage"
                  : isThrown
                  ? "Thrown weapons add full STR modifier to damage"
                  : "Melee weapons add full STR modifier to damage",
                bonusType: "Attribute",
                delta: dmgAttrMod,
                displayChange: formatSigned(dmgAttrMod),
                runningTotal: `${effectiveDamageDice}${formatSigned(runningFlat)}`
              });
            } else if (isRangedWeapon && !isThrown && !isPropulsive) {
              steps.push({
                source: "Attribute Modifier (Ranged)",
                note: "Standard ranged weapons without Propulsive or Thrown do not add STR to damage",
                bonusType: "Attribute",
                delta: 0,
                displayChange: "+0",
                runningTotal: effectiveDamageDice
              });
            }

            // 3. Weapon Specialization / Greater Weapon Specialization
            if (wepSpecBonus > 0) {
              runningFlat += wepSpecBonus;
              steps.push({
                source: hasGreaterWepSpec
                  ? `Greater Weapon Specialization (${RANK_NUM_TO_LABEL[profRankNum]})`
                  : `Weapon Specialization (${RANK_NUM_TO_LABEL[profRankNum]})`,
                note: `Class feature bonus for ${RANK_NUM_TO_LABEL[profRankNum]} proficiency`,
                bonusType: "Proficiency",
                delta: wepSpecBonus,
                displayChange: formatSigned(wepSpecBonus),
                runningTotal: `${effectiveDamageDice}${formatSigned(runningFlat)}`
              });
            }

            // 4. Legacy Materia flat damage bonus
            if (legacyMateria.damageBonus) {
              runningFlat += legacyMateria.damageBonus;
              steps.push({
                source: legacyMateria.name || "Weapon Materia",
                note: "Slotted weapon materia flat damage bonus",
                bonusType: "Item",
                delta: legacyMateria.damageBonus,
                displayChange: formatSigned(legacyMateria.damageBonus),
                runningTotal: `${effectiveDamageDice}${formatSigned(runningFlat)}`
              });
            }

            // 5. Condition Penalty
            if (condPenalties.damagePenalty > 0) {
              runningFlat -= condPenalties.damagePenalty;
              steps.push({
                source: "Condition Penalty",
                note: "Active condition penalty to weapon damage",
                bonusType: "Penalty",
                delta: -condPenalties.damagePenalty,
                displayChange: `-${condPenalties.damagePenalty}`,
                runningTotal:
                  runningFlat !== 0
                    ? `${effectiveDamageDice}${formatSigned(runningFlat)}`
                    : effectiveDamageDice
              });
            }

            const extraNotes = [];
            if (upgradeMode === "pf2e") {
              for (const pr of propRuneObjs) {
                if (pr.extraDamage) {
                  extraNotes.push(`Property Rune (${pr.name}): ${pr.extraDamage}`);
                }
              }
            }
            if (wepMaterial?.id === "siccatite") {
              extraNotes.push(
                `Precious Material (Siccatite): +1 ${(wepMaterialChoice || "Fire").toLowerCase()} damage`
              );
            }
            if (hasBowCritSpec) {
              extraNotes.push(
                "Archer of Baron (Critical Specialization): On a critical hit, target is pinned to a surface (Immobilized, Escape DC 10)."
              );
            }

            const finalDamageStr = `${effectiveDamageDice}${
              flatDamage !== 0
                ? flatDamage > 0
                  ? `+${flatDamage}`
                  : `${flatDamage}`
                : ""
            } ${wep.damageType || "P"}${
              extraPropDamageLabels.length > 0
                ? ` ${extraPropDamageLabels.join(" ")}`
                : ""
            }`;

            setInspectingWeaponDamage({
              name: wep.name,
              finalValue: finalDamageStr,
              breakdown: steps,
              extraNotes
            });
          };

          return (
            <div
              key={wep.uid || wep.id || `wep-${idx}`}
              className={`space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4 ${
                wep.stowed ? "opacity-60" : ""
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="text-base font-bold text-white">{wep.name}</h3>
                  <div className="flex items-center gap-1" aria-label="Proficiency Rank">
                    {RANK_CIRCLES.map((circle) => {
                      const active = profRankNum >= circle.rank;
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
                  {upgradedByFeat && (
                    <BuffBadge
                      label={`Weapon Prof. (${RANK_NUM_TO_LABEL[profRankNum]})`}
                      type="feat"
                    />
                  )}
                  {toolsDieBoost && (
                    <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-200">
                      {toolsDowngradedFromMartial
                        ? "Tools of the Trade (Martial → Simple, +1 Die)"
                        : "Tools of the Trade (+1 Die)"}
                    </span>
                  )}
                  {toolsDowngradedFromAdvanced && (
                    <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-200">
                      Tools of the Trade (Advanced → Martial)
                    </span>
                  )}
                  {lemuresSliceActive && (
                    <span className="rounded border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 text-[11px] font-bold text-violet-200">
                      Lemure&apos;s Slice: {hasReachTrait ? "+5 ft Reach" : "Gains Reach"}
                    </span>
                  )}
                  {idealHostActive && (
                    <span className="rounded border border-rose-500/45 bg-rose-500/20 px-2 py-0.5 text-[11px] font-bold text-rose-100">
                      Ideal Host: Fusion ({reaperAvatarInfo?.element || "Avatar"}) •{" "}
                      {hasReachTrait ? "+5 ft Reach" : "Reach"} • +1 Die
                    </span>
                  )}
                  {usingTwoHands && (
                    <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-200">
                      Two Hands ({twoHandDie})
                    </span>
                  )}
                  {wep.stowed && (
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-400">
                      Stowed
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(() => {
                    const wepKey = wep.uid || wep.id;
                    const isPinned =
                      character?.pinnedWeaponUid === wepKey ||
                      (!character?.pinnedWeaponUid && idx === 0 && false);
                    return (
                      <label
                        title="Show this weapon in the Quick Combat HUD bar"
                        className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                          isPinned
                            ? "border-rose-400/70 bg-rose-500/20 text-rose-200"
                            : "border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-600 hover:text-slate-200"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isPinned}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            onUpdateCharacter((prev) => ({
                              ...prev,
                              pinnedWeaponUid: checked ? wepKey : null
                            }));
                          }}
                          className="h-3.5 w-3.5 accent-rose-500"
                        />
                        <span>Combat HUD</span>
                      </label>
                    );
                  })()}
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() =>
                      updateWeaponsList((list) => {
                        const copy = [...list];
                        [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                        return copy;
                      })
                    }
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-xs text-slate-300 disabled:opacity-30"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={idx === activeWeapons.length - 1}
                    onClick={() =>
                      updateWeaponsList((list) => {
                        const copy = [...list];
                        [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                        return copy;
                      })
                    }
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-xs text-slate-300 disabled:opacity-30"
                  >
                    ↓
                  </button>
                </div>
              </div>

              {/* Clickable Traits & Active Runes / Spellheart / Materia Badges */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(wep.traits || []).map((trait) => (
                  <button
                    key={trait}
                    type="button"
                    onClick={() =>
                      setActiveTraitModal({
                        name: trait,
                        description: getTraitDescription(trait)
                      })
                    }
                    className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-sky-300 transition hover:bg-sky-500/20 hover:text-sky-200 underline decoration-sky-500/40 underline-offset-2"
                    title={`Read trait description: ${trait}`}
                  >
                    {trait}
                  </button>
                ))}
                {wepMaterial && (
                  <span className="rounded border border-cyan-500/45 bg-cyan-500/15 px-2 py-0.5 text-[11px] font-bold text-cyan-200">
                    {wepMaterial.name}
                    {wepMaterialGrade
                      ? ` (${wepMaterialGrade[0].toUpperCase()}${wepMaterialGrade.slice(1)})`
                      : ""}
                    {wepMaterialChoice ? ` • ${wepMaterialChoice}` : ""}
                  </span>
                )}
                {potencyObj?.id !== "none" && (
                  <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-200">
                    {potencyObj.name}
                  </span>
                )}
                {strikingObj?.id !== "none" && (
                  <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-200">
                    {strikingObj.name}
                  </span>
                )}
                {upgradeMode === "pf2e" &&
                  propRuneObjs.map((pr) => (
                    <span
                      key={pr.id}
                      className="rounded border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-200"
                    >
                      Rune: {pr.name}
                    </span>
                  ))}
                {upgradeMode === "pf2e" && spellheartObj && (
                  <span className="rounded border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 text-[11px] font-semibold text-violet-200">
                    Spellheart: {spellheartObj.name}
                  </span>
                )}
                {upgradeMode === "materia" &&
                  materiaObjs.map((m, mi) => (
                    <span
                      key={`${m.id}-${mi}`}
                      className="rounded border border-fuchsia-500/40 bg-fuchsia-500/15 px-2 py-0.5 text-[11px] font-semibold text-fuchsia-200"
                    >
                      Materia: {m.name}
                    </span>
                  ))}
              </div>

              {/* Two-Hand Checkbox for weapons with a Two-Hand die */}
              {canUseTwoHands && (
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-xs font-semibold text-amber-200">
                  <input
                    type="checkbox"
                    checked={usingTwoHands}
                    onChange={(e) =>
                      updateWeaponsList((list) =>
                        list.map((item) =>
                          item.uid === wep.uid
                            ? { ...item, twoHands: e.target.checked }
                            : item
                        )
                      )
                    }
                    className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-950 text-amber-500 focus:ring-amber-400"
                  />
                  <span>Wield in Two Hands (Damage die: {twoHandDie})</span>
                </label>
              )}

              {/* Attack & Damage Math */}
              <div className="flex flex-wrap items-center gap-6 text-sm">
                <button
                  type="button"
                  onClick={openAttackBreakdown}
                  title="Click to view Attack math breakdown"
                  className="group flex items-center gap-1.5 rounded-lg px-2 py-1 text-left transition hover:bg-slate-900"
                >
                  <span className="text-xs text-slate-400">Attack: </span>
                  <span
                    className={`font-mono text-lg font-extrabold ${
                      upgradedByFeat ? "text-emerald-300" : "text-amber-300"
                    }`}
                  >
                    {formatSigned(totalAttack)}
                  </span>
                  <span className="text-[9px] font-bold uppercase text-amber-400/80 opacity-0 transition group-hover:opacity-100">
                    Math
                  </span>
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={openDamageBreakdown}
                    title="Click to view Damage math breakdown"
                    className="group flex items-center gap-1.5 rounded-lg px-2 py-1 text-left transition hover:bg-slate-900"
                  >
                    <span className="text-xs text-slate-400">Damage: </span>
                    <span className="font-mono text-base font-bold text-white group-hover:text-amber-200">
                      {effectiveDamageDice}
                      {flatDamage !== 0
                        ? flatDamage > 0
                          ? `+${flatDamage}`
                          : flatDamage
                        : ""}{" "}
                      {wep.damageType || "P"}
                      {extraPropDamageLabels.length > 0
                        ? ` ${extraPropDamageLabels.join(" ")}`
                        : ""}
                    </span>
                    <span className="text-[9px] font-bold uppercase text-amber-400/80 opacity-0 transition group-hover:opacity-100">
                      Math
                    </span>
                  </button>
                  {wepSpecBonus > 0 && (
                    <span
                      title={`${hasGreaterWepSpec ? "Greater " : ""}Weapon Specialization (${RANK_NUM_TO_LABEL[profRankNum]}): +${wepSpecBonus} damage`}
                      className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-200"
                    >
                      +{wepSpecBonus} {hasGreaterWepSpec ? "Greater Wep. Spec" : "Wep. Spec"}
                    </span>
                  )}
                  {hasBowCritSpec && (
                    <span
                      title="Archer of Baron grants Bow Critical Specialization effect at Expert+ proficiency (pins target on critical hit)"
                      className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-200"
                    >
                      Bow Crit. Spec. (Archer of Baron)
                    </span>
                  )}
                  {isPropulsive && dmgAttrMod !== 0 && (
                    <span
                      title="Propulsive trait adds half your STR modifier (or full negative STR) to ranged Strike damage"
                      className="rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-200"
                    >
                      {dmgAttrNote}
                    </span>
                  )}
                </div>
                {wep.range && (
                  <div className="text-xs text-slate-400">Range: {wep.range}</div>
                )}
              </div>

              {/* Card Actions */}
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingWeaponUid(wep.uid)}
                  className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
                >
                  Materials / Runes / Materia
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateWeaponsList((list) =>
                      list.map((item) =>
                        item.uid === wep.uid
                          ? { ...item, stowed: !item.stowed }
                          : item
                      )
                    )
                  }
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-semibold text-slate-200 hover:border-slate-500"
                >
                  {wep.stowed ? "Draw" : "Stow"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateWeaponsList((list) =>
                      list.filter((item) => item.uid !== wep.uid)
                    )
                  }
                  className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                >
                  Remove
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Full Weapon Materials, Runes, Spellhearts, & Materia Modal */}
      {(() => {
        const editingWeapon = activeWeapons.find((w) => w.uid === editingWeaponUid);
        if (!editingWeapon) return null;
        const rawUp = editingWeapon.upgrades || {};
        const mergedConfig = {
          upgradeMode: rawUp.upgradeMode || "pf2e",
          potencyId:
            rawUp.potencyId ||
            (editingWeapon.runeId === "potency-1" ||
            editingWeapon.runeId === "potency-1-striking"
              ? "weapon-potency-1"
              : "none"),
          strikingId:
            rawUp.strikingId ||
            (editingWeapon.runeId === "striking-1" ||
            editingWeapon.runeId === "potency-1-striking"
              ? "striking"
              : "none"),
          propertyRuneIds: rawUp.propertyRuneIds || [],
          propertyRuneChoices: rawUp.propertyRuneChoices || {},
          spellheartId: rawUp.spellheartId || null,
          spellheartChoice: rawUp.spellheartChoice || null,
          materiaIds: rawUp.materiaIds || [],
          materialId: rawUp.materialId || "none",
          materialGrade: rawUp.materialGrade || "standard",
          materialChoice: rawUp.materialChoice || null
        };
        return (
          <EquipmentUpgradeModal
            isOpen={true}
            onClose={() => setEditingWeaponUid(null)}
            itemType="weapon"
            itemName={editingWeapon.name}
            itemData={editingWeapon}
            config={mergedConfig}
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
            onChange={(nextCfg) =>
              updateWeaponsList((list) =>
                list.map((item) =>
                  item.uid === editingWeapon.uid
                    ? { ...item, upgrades: nextCfg, runeId: "none", materiaId: "none" }
                    : item
                )
              )
            }
          />
        );
      })()}

      {/* Trait Description Modal */}
      {activeTraitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-base font-bold text-sky-300">
                {activeTraitModal.name}
              </h3>
              <button
                type="button"
                onClick={() => setActiveTraitModal(null)}
                className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
              >
                Close
              </button>
            </div>
            <p className="text-xs leading-relaxed text-slate-200">
              {activeTraitModal.description}
            </p>
          </div>
        </div>
      )}

      {/* Add Weapon Modal (Cohesive Amber/Slate Theme • Categories & Collapsible Filters) */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 sm:p-6">
          <div className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl">
            {/* Header */}
            <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-800 bg-slate-950 px-6 py-4">
              <div>
                <h3 className="text-lg font-extrabold text-white">
                  Add Weapon • Wallet:{" "}
                  <span className="font-mono text-amber-300">
                    {formatGilAmount(gil)} Gil
                  </span>
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  {catalogWeapons.length.toLocaleString()} FF2E &amp; PF2E weapons available
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-200 transition hover:border-amber-400 hover:text-white"
              >
                Close
              </button>
            </div>

            {/* Row 1: Primary Weapon Categories */}
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-950/80 px-6 py-3">
              {WEAPON_PRIMARY_CATEGORIES.map((cat) => {
                const active = weaponCategoryTab === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setWeaponCategoryTab(cat);
                      setWeaponVisibleLimit(80);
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
              {WEAPON_SUBCATEGORIES.map((sub) => {
                const active = weaponSubTab === sub;
                return (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => {
                      setWeaponSubTab(sub);
                      setWeaponVisibleLimit(80);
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
                  placeholder="Search weapons by name, group, category, or trait..."
                  value={weaponSearch}
                  onChange={(e) => {
                    setWeaponSearch(e.target.value);
                    setWeaponVisibleLimit(80);
                  }}
                  className="min-w-[220px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                />

                <div className="flex items-center gap-2">
                  <label
                    htmlFor="weapon-system-select"
                    className="text-xs font-bold uppercase tracking-wider text-slate-400"
                  >
                    System
                  </label>
                  <select
                    id="weapon-system-select"
                    value={weaponSysFilter}
                    onChange={(e) => {
                      setWeaponSysFilter(e.target.value);
                      setWeaponVisibleLimit(80);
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
                  onClick={() => setShowWeaponFilters((prev) => !prev)}
                  className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-bold transition ${
                    showWeaponFilters || activeWeaponFilterCount > 0
                      ? "border-amber-400/70 bg-amber-500/20 text-amber-200"
                      : "border-slate-700 bg-slate-950 text-slate-200 hover:border-amber-400"
                  }`}
                >
                  <span>Filters</span>
                  {activeWeaponFilterCount > 0 && (
                    <span className="rounded-full bg-amber-400 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-slate-950">
                      {activeWeaponFilterCount}
                    </span>
                  )}
                  <span className="text-[10px]">{showWeaponFilters ? "▲" : "▼"}</span>
                </button>

                {activeWeaponFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={resetWeaponFilters}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-rose-400 hover:text-rose-200"
                  >
                    Reset
                  </button>
                )}
              </div>

              {/* Collapsible Filters Drawer */}
              {showWeaponFilters && (
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-slate-950/90 p-3.5 sm:grid-cols-3 lg:grid-cols-6">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Rarity
                    </label>
                    <select
                      value={weaponRarityFilter}
                      onChange={(e) => {
                        setWeaponRarityFilter(e.target.value);
                        setWeaponVisibleLimit(80);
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
                      Type
                    </label>
                    <select
                      value={weaponTypeFilter}
                      onChange={(e) => {
                        setWeaponTypeFilter(e.target.value);
                        setWeaponVisibleLimit(80);
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                    >
                      <option value="ALL">All Types</option>
                      <option value="Melee">Melee</option>
                      <option value="Ranged">Ranged</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Group
                    </label>
                    <select
                      value={weaponGroupFilter}
                      onChange={(e) => {
                        setWeaponGroupFilter(e.target.value);
                        setWeaponVisibleLimit(80);
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                    >
                      <option value="ALL">All Groups</option>
                      {weaponFilterOptions.groups.map((grp) => (
                        <option key={grp} value={grp}>
                          {grp}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Hands
                    </label>
                    <select
                      value={weaponHandsFilter}
                      onChange={(e) => {
                        setWeaponHandsFilter(e.target.value);
                        setWeaponVisibleLimit(80);
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                    >
                      <option value="ALL">Any Hands</option>
                      <option value="1">1 Hand</option>
                      <option value="2">2 Hands</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Traits
                    </label>
                    <select
                      value={weaponTraitFilter}
                      onChange={(e) => {
                        setWeaponTraitFilter(e.target.value);
                        setWeaponVisibleLimit(80);
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                    >
                      <option value="ALL">All Traits</option>
                      {weaponFilterOptions.traits.map((tr) => (
                        <option key={tr} value={tr}>
                          {tr}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Dice
                    </label>
                    <select
                      value={weaponDiceFilter}
                      onChange={(e) => {
                        setWeaponDiceFilter(e.target.value);
                        setWeaponVisibleLimit(80);
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                    >
                      <option value="ALL">All Dice</option>
                      {weaponFilterOptions.dice.map((die) => (
                        <option key={die} value={die}>
                          {die}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="text-xs text-slate-400">
                Showing{" "}
                <strong className="text-slate-100">
                  {Math.min(weaponVisibleLimit, filteredCatalogWeapons.length)}
                </strong>{" "}
                of{" "}
                <strong className="text-slate-100">
                  {filteredCatalogWeapons.length.toLocaleString()}
                </strong>{" "}
                matching weapons
              </div>
            </div>

            {/* Weapon Results List */}
            <div className="flex-1 space-y-3 overflow-y-auto px-6 py-4">
              {filteredCatalogWeapons.slice(0, weaponVisibleLimit).map((wep) => {
                const price = Math.round((Number(wep.priceGil) || 0) * 10) / 10;
                const isFF2E = String(wep.system || "FF2E").toUpperCase() === "FF2E";
                const proficient = isWeaponProficient(wep);
                const wepType = getWeaponType(wep);
                const wepDie = getWeaponDice(wep);
                return (
                  <div
                    key={wep.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/90 p-4 transition hover:border-slate-700 sm:flex-row sm:items-start"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                          Lv {wep.level ?? 0}
                        </span>
                        <span className="text-sm font-bold text-white">{wep.name}</span>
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
                        <span className="uppercase">{wep.category || "martial"}</span> •{" "}
                        {wepType}
                        {wep.group ? ` • ${wep.group}` : ""} •{" "}
                        <span className="font-mono font-semibold text-slate-200">
                          {wepDie} {wep.damageType || "P"}
                        </span>{" "}
                        • {wep.hands || 1}H • Bulk {wep.bulk ?? "—"} • Cost:{" "}
                        <span className="font-mono font-semibold text-amber-300">
                          {formatGilAmount(price)} Gil
                        </span>
                      </div>
                      {Array.isArray(wep.traits) && wep.traits.length > 0 && (
                        <TraitList traits={wep.traits} size="xs" />
                      )}
                      {wep.description && (
                        <p className="line-clamp-2 whitespace-pre-line text-xs leading-relaxed text-slate-400">
                          {wep.description}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 gap-2 self-end sm:self-start">
                      <button
                        type="button"
                        onClick={() => handleAddWeapon(wep, "give")}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-amber-400 hover:text-white"
                      >
                        Give
                      </button>
                      <button
                        type="button"
                        disabled={gil + 1e-6 < price}
                        onClick={() => handleAddWeapon(wep, "buy")}
                        className="rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/30 disabled:opacity-40"
                      >
                        Buy ({formatGilAmount(price)} Gil)
                      </button>
                    </div>
                  </div>
                );
              })}

              {filteredCatalogWeapons.length > weaponVisibleLimit && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setWeaponVisibleLimit((n) => n + 80)}
                    className="rounded-lg border border-amber-500/50 bg-amber-500/15 px-5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
                  >
                    Load More ({filteredCatalogWeapons.length - weaponVisibleLimit} remaining)
                  </button>
                </div>
              )}

              {filteredCatalogWeapons.length === 0 && (
                <div className="py-10 text-center text-sm text-slate-500">
                  No weapons match these filters. Try adjusting or resetting your filters.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      <StatBreakdownModal
        isOpen={inspectingStat === "perception"}
        onClose={() => setInspectingStat(null)}
        title="Perception"
        subtitle={`Active Level ${level} Perception Breakdown`}
        breakdown={perceptionStats.breakdown}
        finalLabel="Final Perception"
        finalValue={formatSigned(perceptionStats.total)}
      />

      <StatBreakdownModal
        isOpen={inspectingStat === "initiative"}
        onClose={() => setInspectingStat(null)}
        title="Initiative"
        subtitle={`Active Level ${level} Initiative Breakdown`}
        breakdown={initiativeStats.breakdown}
        finalLabel="Final Initiative"
        finalValue={formatSigned(initiativeStats.total)}
        extraNotes={initiativeStats.extraNotes}
      />

      {stealthStatsProp && (
        <StatBreakdownModal
          isOpen={inspectingStat === "stealth"}
          onClose={() => setInspectingStat(null)}
          title="Stealth"
          subtitle={`Active Level ${level} Stealth Breakdown (Avoid Notice / Stealth Initiative)`}
          breakdown={stealthStatsProp.breakdown}
          finalLabel="Final Stealth"
          finalValue={formatSigned(stealthStatsProp.total)}
        />
      )}
      <StatBreakdownModal
        isOpen={Boolean(inspectingWeaponAttack)}
        onClose={() => setInspectingWeaponAttack(null)}
        title={inspectingWeaponAttack ? `${inspectingWeaponAttack.name} Attack` : "Attack"}
        subtitle={`Active Level ${level} Attack Roll Breakdown`}
        breakdown={inspectingWeaponAttack?.breakdown || []}
        finalLabel="Final Attack Modifier"
        finalValue={
          inspectingWeaponAttack ? formatSigned(inspectingWeaponAttack.total) : ""
        }
      />
      <StatBreakdownModal
        isOpen={Boolean(inspectingWeaponDamage)}
        onClose={() => setInspectingWeaponDamage(null)}
        title={inspectingWeaponDamage ? `${inspectingWeaponDamage.name} Damage` : "Damage"}
        subtitle={`Active Level ${level} Weapon Damage Breakdown`}
        breakdown={inspectingWeaponDamage?.breakdown || []}
        finalLabel="Final Damage"
        finalValue={inspectingWeaponDamage ? inspectingWeaponDamage.finalValue : ""}
        extraNotes={inspectingWeaponDamage?.extraNotes || []}
      />
    </section>
  );
}