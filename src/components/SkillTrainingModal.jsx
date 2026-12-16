import React, { useMemo, useState } from "react";
import { ATTRIBUTE_KEYS } from "../engine/statsEngine";
import { getSkillTrainingSourceMap } from "../engine/featEffectsEngine";

const CORE_SKILLS = [
  { name: "Acrobatics", attr: "DEX" },
  { name: "Arcana", attr: "INT" },
  { name: "Athletics", attr: "STR" },
  { name: "Computers", attr: "INT", system: "FF2E" },
  { name: "Crafting", attr: "INT" },
  { name: "Deception", attr: "CHA" },
  { name: "Diplomacy", attr: "CHA" },
  { name: "Intimidation", attr: "CHA" },
  { name: "Medicine", attr: "WIS" },
  { name: "Nature", attr: "WIS" },
  { name: "Occultism", attr: "INT" },
  { name: "Performance", attr: "CHA" },
  { name: "Religion", attr: "WIS" },
  { name: "Society", attr: "INT" },
  { name: "Stealth", attr: "DEX" },
  { name: "Survival", attr: "WIS" },
  { name: "Thievery", attr: "DEX" },
  { name: "Vehicles", attr: "DEX", system: "FF2E" }
];

const ATTR_SHORT = {
  STR: "Str",
  DEX: "Dex",
  CON: "Con",
  INT: "Int",
  WIS: "Wis",
  CHA: "Cha"
};

function getProfBonus(rank, level) {
  if (!rank || rank <= 0) return 0;
  return rank * 2 + level;
}

export function getClassSkillBudget(activeClass, mods) {
  const intMod = mods?.INT ?? 0;
  const baseCount =
    typeof activeClass?.skillTrainings === "number"
      ? activeClass.skillTrainings
      : typeof activeClass?.skillCount === "number"
      ? activeClass.skillCount
      : String(activeClass?.id || activeClass?.name || "")
          .toLowerCase()
          .includes("samurai")
      ? 5
      : 3;

  const automaticSkills = Array.isArray(activeClass?.automaticTrainedSkills)
    ? activeClass.automaticTrainedSkills
    : String(activeClass?.id || activeClass?.name || "")
        .toLowerCase()
        .includes("samurai")
    ? ["Society"]
    : [];

  return {
    totalSelectable: Math.max(1, baseCount + intMod),
    baseCount,
    intMod,
    automaticSkills
  };
}

export function countUsedSkillIncreases(character) {
  const selectedFeats = character?.selectedFeats || {};
  return Object.entries(selectedFeats).filter(([key, val]) => {
    const combined = [key, val?.pickerMode, val?.id, val?.name]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return (
      combined.includes("skill-increase") ||
      combined.includes("skill_increase") ||
      combined.includes("skill increase")
    );
  }).length;
}

export function getMaxAllowedRankForSkill(
  skillName,
  character,
  currentTrainedRank = 0,
  isInitialTrainingContext = true,
  remainingIncreases = 0
) {
  const activeLvl = Number(character?.level) || 1;
  const increaseCount = countUsedSkillIncreases(character);
  const skillIncreasesApplied =
    Number(character?.skillIncreasesBySkill?.[skillName]) || 0;
  const totalIncreasesUsed = Math.max(increaseCount, skillIncreasesApplied);

  if (isInitialTrainingContext) {
    return 1;
  }

  const canSpendMore = remainingIncreases > 0;
  let maxRank = currentTrainedRank >= 1 ? 1 : 0;

  if ((totalIncreasesUsed >= 1 || currentTrainedRank >= 1) && canSpendMore) {
    maxRank = Math.max(maxRank, totalIncreasesUsed >= 1 ? 2 : 1);
  }
  if (
    currentTrainedRank >= 1 &&
    totalIncreasesUsed >= 2 &&
    activeLvl >= 7 &&
    canSpendMore
  ) {
    maxRank = 3;
  }
  if (
    currentTrainedRank >= 1 &&
    totalIncreasesUsed >= 3 &&
    activeLvl >= 15 &&
    canSpendMore
  ) {
    maxRank = 4;
  }
  return maxRank;
}

export default function SkillTrainingModal({
  isOpen,
  onClose,
  character,
  onUpdateCharacter,
  mods,
  activeClass,
  ancestry,
  heritage,
  background,
  mode = "initial"
}) {
  const [newLoreName, setNewLoreName] = useState("");
  const [newLoreAttr, setNewLoreAttr] = useState("INT");
  const [showLoreForm, setShowLoreForm] = useState(false);

  const level = Number(character?.level) || 1;
  const isInitialMode = mode === "initial";

  const budget = useMemo(
    () => getClassSkillBudget(activeClass, mods),
    [activeClass, mods]
  );

  const skillSourceMap = useMemo(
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

  const automaticTrainedSet = useMemo(() => {
    const set = new Set();
    for (const [skillName, sources] of Object.entries(skillSourceMap)) {
      if (sources.some((s) => s.category !== "class-training")) {
        set.add(skillName);
      }
    }
    return set;
  }, [skillSourceMap]);

  const initialPickedSkills = Array.isArray(character?.classTrainedSkills)
    ? character.classTrainedSkills
    : [];

  const remainingSelections = useMemo(() => {
    if (isInitialMode) {
      return Math.max(0, budget.totalSelectable - initialPickedSkills.length);
    }
    const maxIncreases = countUsedSkillIncreases(character);
    const usedIncreases = Object.values(
      character?.skillIncreasesBySkill || {}
    ).reduce((sum, n) => sum + (Number(n) || 0), 0);
    return Math.max(0, maxIncreases - usedIncreases);
  }, [isInitialMode, budget.totalSelectable, initialPickedSkills.length, character]);

  const customLores = Array.isArray(character?.customLores)
    ? character.customLores
    : [];

  const allRows = useMemo(() => {
    const loreRows = [];
    const seenLore = new Set();
    const pushLore = (rawName, attr = "INT", fromBackground = false) => {
      const clean = String(rawName || "").trim();
      if (!clean) return;
      const nm = clean.startsWith("Lore:") ? clean : `Lore: ${clean}`;
      if (seenLore.has(nm.toLowerCase())) return;
      seenLore.add(nm.toLowerCase());
      loreRows.push({ name: nm, attr, isLore: true, fromBackground });
    };

    if (background?.loreSkill) {
      pushLore(background.loreSkill, "INT", true);
    }
    if (character?.backgroundCustomLore) {
      pushLore(character.backgroundCustomLore, "INT", true);
    }
    for (const lore of customLores) {
      pushLore(lore.name, lore.attr || "INT", false);
    }
    return [...CORE_SKILLS, ...loreRows];
  }, [customLores, background?.loreSkill, character?.backgroundCustomLore]);

  if (!isOpen) return null;

  const getBaseTrainedStatus = (skillName, charObj = character) => {
    const picked = Array.isArray(charObj?.classTrainedSkills)
      ? charObj.classTrainedSkills
      : [];
    return automaticTrainedSet.has(skillName) || picked.includes(skillName);
  };

  const getSkillRank = (skillName, charObj = character) => {
    const isTrainedBase = getBaseTrainedStatus(skillName, charObj);
    const incCount = Number(charObj?.skillIncreasesBySkill?.[skillName]) || 0;
    const overrideRank = Number(charObj?.skillRanks?.[skillName]) || 0;

    if (isInitialMode) {
      return isTrainedBase ? 1 : Math.min(1, overrideRank);
    }

    const startingRank = isTrainedBase ? 1 : 0;
    const rankFromIncreases = startingRank + incCount;
    return Math.min(4, Math.max(rankFromIncreases, isTrainedBase ? 1 : 0));
  };

  const handleSelectRankBadge = (skillName, badgeRank) => {
    onUpdateCharacter((prev) => {
      const currentPicked = Array.isArray(prev.classTrainedSkills)
        ? [...prev.classTrainedSkills]
        : [];
      const currentRanks = { ...(prev.skillRanks || {}) };
      const currentIncreases = { ...(prev.skillIncreasesBySkill || {}) };
      const isAutoSkill = automaticTrainedSet.has(skillName);
      const isTrainedBase = isAutoSkill || currentPicked.includes(skillName);
      const currentRank = getSkillRank(skillName, prev);

      if (isInitialMode) {
        if (badgeRank !== 1) return prev;

        if (currentRank >= 1) {
          if (isAutoSkill) return prev;
          delete currentRanks[skillName];
          return {
            ...prev,
            classTrainedSkills: currentPicked.filter((s) => s !== skillName),
            skillRanks: currentRanks
          };
        }

        if (currentPicked.length >= budget.totalSelectable) {
          return prev;
        }
        currentPicked.push(skillName);
        currentRanks[skillName] = 1;
        return {
          ...prev,
          classTrainedSkills: currentPicked,
          skillRanks: currentRanks
        };
      } else {
        if (currentRank === 0 && badgeRank !== 1) {
          return prev;
        }

        const baseRank = isTrainedBase ? 1 : 0;

        if (currentRank === badgeRank) {
          currentIncreases[skillName] = 0;
          if (isTrainedBase) {
            currentRanks[skillName] = 1;
          } else {
            delete currentRanks[skillName];
          }
          return {
            ...prev,
            skillIncreasesBySkill: currentIncreases,
            skillRanks: currentRanks
          };
        }

        const maxIncreases = countUsedSkillIncreases(prev);
        const totalUsed = Object.values(currentIncreases).reduce(
          (sum, n) => sum + (Number(n) || 0),
          0
        );
        const remInc = Math.max(0, maxIncreases - totalUsed);

        const effectiveTrainedForCap = isTrainedBase || badgeRank >= 1 ? 1 : 0;
        const maxAllowed = getMaxAllowedRankForSkill(
          skillName,
          prev,
          effectiveTrainedForCap,
          false,
          remInc
        );

        if (badgeRank > maxAllowed || badgeRank < 1) {
          return prev;
        }

        const neededIncreases = isTrainedBase
          ? Math.max(0, badgeRank - 1)
          : Math.max(1, badgeRank);

        const prevSkillInc = Number(currentIncreases[skillName]) || 0;
        const delta = neededIncreases - prevSkillInc;

        if (delta > 0 && totalUsed + delta > maxIncreases) {
          return prev;
        }

        currentIncreases[skillName] = neededIncreases;
        currentRanks[skillName] = badgeRank;
        return {
          ...prev,
          skillIncreasesBySkill: currentIncreases,
          skillRanks: currentRanks
        };
      }
    });
  };

  const handleAddLore = (e) => {
    e.preventDefault();
    const cleaned = newLoreName.trim();
    if (!cleaned) return;
    onUpdateCharacter((prev) => ({
      ...prev,
      customLores: [
        ...(Array.isArray(prev.customLores) ? prev.customLores : []),
        { name: cleaned, attr: newLoreAttr }
      ]
    }));
    setNewLoreName("");
    setShowLoreForm(false);
  };

  const handleRemoveLore = (rowName) => {
    const rawWithoutPrefix = String(rowName || "").replace(/^Lore:\s*/i, "").trim().toLowerCase();
    onUpdateCharacter((prev) => {
      const nextLores = (Array.isArray(prev.customLores) ? prev.customLores : []).filter((l) => {
        const lName = String(l.name || "").replace(/^Lore:\s*/i, "").trim().toLowerCase();
        return lName !== rawWithoutPrefix;
      });
      const nextPicked = (Array.isArray(prev.classTrainedSkills) ? prev.classTrainedSkills : []).filter(
        (s) => s !== rowName
      );
      const nextRanks = { ...(prev.skillRanks || {}) };
      delete nextRanks[rowName];
      const nextInc = { ...(prev.skillIncreasesBySkill || {}) };
      delete nextInc[rowName];
      return {
        ...prev,
        customLores: nextLores,
        classTrainedSkills: nextPicked,
        skillRanks: nextRanks,
        skillIncreasesBySkill: nextInc
      };
    });
  };

  const badges = [
    { label: "T", rank: 1 },
    { label: "E", rank: 2 },
    { label: "M", rank: 3 },
    { label: "L", rank: 4 }
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        {/* Top Header */}
        <div className="border-b border-slate-800 bg-slate-950 px-5 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold tracking-wide text-white">
              Remaining Skill Selections: {remainingSelections}
            </h2>
            <span className="rounded bg-amber-500/15 px-2.5 py-0.5 font-mono text-xs font-bold text-amber-300">
              {activeClass?.name || "Class"} ({budget.baseCount}
              {budget.intMod >= 0 ? `+${budget.intMod}` : budget.intMod} INT)
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            {automaticTrainedSet.size > 0 && (
              <>
                Automatic Trained:{" "}
                <strong className="text-slate-200">
                  {Array.from(automaticTrainedSet).join(", ")}
                </strong>{" "}
                •{" "}
              </>
            )}
            {isInitialMode
              ? "Initial trainings cap at T (Expert requires Skill Increase)."
              : "Click T to train an untrained skill • E via Skill Increase • M at Lv 7+ • L at Lv 15+."}
          </p>
        </div>

        {/* Scrollable Skill Rows */}
        <div className="flex-1 space-y-2 overflow-y-auto px-5 py-3">
          {allRows.map((row) => {
            const isAutoSkill = automaticTrainedSet.has(row.name);
            const isTrainedBase = getBaseTrainedStatus(row.name);
            const rank = getSkillRank(row.name);
            const attrMod = mods?.[row.attr] ?? 0;
            const profBonus = getProfBonus(rank, level);
            const itemBonus = 0;
            const totalMod = attrMod + profBonus + itemBonus;
            const maxAllowedRank = getMaxAllowedRankForSkill(
              row.name,
              character,
              rank >= 1 || isTrainedBase ? 1 : 0,
              isInitialMode,
              remainingSelections
            );
            const isLockedAuto = isInitialMode && isAutoSkill;

            const sourcesForSkill = skillSourceMap[row.name] || [];
            const externalSources = sourcesForSkill.filter(
              (s) => s.category !== "class-training"
            );
            const hasClassTrainingPick = sourcesForSkill.some(
              (s) => s.category === "class-training"
            );
            const primarySourceTip =
              externalSources.length > 0
                ? externalSources.map((s) => s.label).join(", ")
                : hasClassTrainingPick
                ? "Skill Training"
                : "";

            return (
              <div
                key={row.name}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800/90 bg-slate-950/75 px-3 py-2"
              >
                {/* Skill Name + Total Modifier + Source Tip */}
                <div className="min-w-[165px] flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold text-white">
                      {row.name}{" "}
                      <span className="font-mono text-amber-300">
                        {totalMod >= 0 ? `+${totalMod}` : totalMod}
                      </span>
                    </span>
                    {row.isLore && (
                      <button
                        type="button"
                        onClick={() => handleRemoveLore(row.name)}
                        title={`Remove custom ${row.name}`}
                        className="rounded border border-rose-500/40 bg-rose-500/10 px-1.5 py-0.2 text-[10px] font-bold text-rose-300 transition hover:bg-rose-500/25 hover:text-rose-100"
                      >
                        ×
                      </button>
                    )}
                  </div>
                  {primarySourceTip && (
                    <div className="mt-0.5 flex flex-wrap items-center gap-1">
                      <span
                        title={
                          externalSources.length > 0
                            ? `Trained from ${primarySourceTip}. Deselect it there if you want to assign it from Skill Training instead.`
                            : "Selected via Skill Training"
                        }
                        className={`rounded px-1.5 py-0.2 text-[10px] font-semibold ${
                          externalSources.length > 0
                            ? "border border-sky-500/35 bg-sky-500/10 text-sky-300"
                            : "border border-amber-500/30 bg-amber-500/10 text-amber-200"
                        }`}
                      >
                        From: {primarySourceTip}
                      </span>
                    </div>
                  )}
                </div>

                {/* T E M L Circles */}
                <div className="flex items-center gap-1">
                  {badges.map((b) => {
                    const isFilled = rank >= b.rank;
                    const isExactCurrentRank = rank === b.rank;
                    let canClick = false;

                    if (isInitialMode) {
                      canClick = b.rank === 1 && !isLockedAuto;
                    } else {
                      if (b.rank === 1) {
                        canClick =
                          !isAutoSkill &&
                          (remainingSelections > 0 || isFilled);
                      } else {
                        canClick =
                          rank >= 1 &&
                          (b.rank <= maxAllowedRank || isExactCurrentRank);
                      }
                    }

                    return (
                      <button
                        key={b.label}
                        type="button"
                        disabled={!canClick}
                        onClick={() => handleSelectRankBadge(row.name, b.rank)}
                        title={
                          b.rank === 1 && isAutoSkill
                            ? `Trained via ${primarySourceTip} — deselect there to change`
                            : !isInitialMode && rank === 0 && b.rank > 1
                            ? "Train with T first before increasing rank"
                            : b.rank === 2 && maxAllowedRank < 2
                            ? "Requires a remaining Skill Increase"
                            : b.rank === 3 && (level < 7 || maxAllowedRank < 3)
                            ? "Requires Level 7+ and a remaining Skill Increase"
                            : b.rank === 4 && (level < 15 || maxAllowedRank < 4)
                            ? "Requires Level 15+ and a remaining Skill Increase"
                            : `${b.label} proficiency`
                        }
                        className={`flex h-6 w-6 items-center justify-center rounded-full font-mono text-[11px] font-extrabold transition ${
                          isFilled
                            ? "bg-orange-500 text-white shadow-sm"
                            : canClick
                            ? "border border-slate-600 bg-slate-800/80 text-slate-300 hover:border-orange-400"
                            : "cursor-not-allowed border border-slate-800 bg-slate-900/40 text-slate-600"
                        }`}
                      >
                        {b.label}
                      </button>
                    );
                  })}
                </div>

                {/* Stat / Prof / Item Columns */}
                <div className="flex items-center gap-3 text-center font-mono text-[11px]">
                  <div>
                    <div className="text-[10px] text-slate-400">
                      {ATTR_SHORT[row.attr] || row.attr}
                    </div>
                    <div className="font-bold text-slate-200">{attrMod}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">Prof</div>
                    <div className="font-bold text-slate-200">{profBonus}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">Item</div>
                    <div className="font-bold text-slate-200">{itemBonus}</div>
                  </div>
                </div>
              </div>
            );
          })}

          {showLoreForm && (
            <form
              onSubmit={handleAddLore}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-slate-950 p-3"
            >
              <input
                type="text"
                placeholder="Lore subject (e.g., Ishgard, Alchemy)..."
                value={newLoreName}
                onChange={(e) => setNewLoreName(e.target.value)}
                className="flex-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-white"
              />
              <select
                value={newLoreAttr}
                onChange={(e) => setNewLoreAttr(e.target.value)}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white"
              >
                {ATTRIBUTE_KEYS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="rounded bg-amber-500 px-3 py-1 text-xs font-bold text-slate-950"
              >
                Add
              </button>
            </form>
          )}
        </div>

        {/* Bottom Bar: Finished & Lores */}
        <div className="flex items-center gap-2.5 border-t border-slate-800 bg-slate-950 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-600 bg-slate-900 px-4 py-1.5 text-xs font-bold text-white hover:border-amber-400"
          >
            Finished
          </button>
          <button
            type="button"
            onClick={() => setShowLoreForm((prev) => !prev)}
            className="rounded-lg border border-slate-600 bg-slate-900 px-4 py-1.5 text-xs font-bold text-white hover:border-amber-400"
          >
            Lores
          </button>
        </div>
      </div>
    </div>
  );
}