import React, { useMemo } from "react";
import { ATTRIBUTE_KEYS } from "../engine/statsEngine";

const ATTR_LABELS = {
  STR: "Strength",
  DEX: "Dexterity",
  CON: "Constitution",
  INT: "Intelligence",
  WIS: "Wisdom",
  CHA: "Charisma"
};

function parseBoostsAndFreeCount(rawList = []) {
  const fixedBoosts = [];
  let freeCount = 0;

  for (const item of Array.isArray(rawList) ? rawList : []) {
    const token = String(item || "").trim().toUpperCase();
    if (token === "FREE") {
      freeCount += 1;
    } else if (ATTRIBUTE_KEYS.includes(token)) {
      fixedBoosts.push(token);
    }
  }

  return { fixedBoosts, freeCount };
}

function parseFlawsList(rawList = []) {
  return (Array.isArray(rawList) ? rawList : [])
    .map((x) => String(x || "").trim().toUpperCase())
    .filter((a) => ATTRIBUTE_KEYS.includes(a));
}

export default function SetAbilitiesModal({
  isOpen,
  onClose,
  character,
  onUpdateCharacter,
  ancestry,
  heritage,
  background,
  activeClass,
  computedMods,
  partialBoosts = {}
}) {
  const ancestryRules = useMemo(() => {
    const useHeritageStats =
      Boolean(ancestry?.boostsFromHeritage) ||
      (Array.isArray(heritage?.boosts) && heritage.boosts.length > 0);

    const rawBoosts = useHeritageStats
      ? heritage?.boosts || []
      : ancestry?.boosts || [];
    const rawFlaws = useHeritageStats
      ? heritage?.flaws || []
      : ancestry?.flaws || [];

    const { fixedBoosts, freeCount } = parseBoostsAndFreeCount(rawBoosts);
    const fixedFlaws = parseFlawsList(rawFlaws);

    return {
      fixedBoosts,
      fixedFlaws,
      freeCount,
      sourceLabel: useHeritageStats
        ? `Heritage: ${heritage?.name || "Heritage"}`
        : `Ancestry: ${ancestry?.name || "Ancestry"}`
    };
  }, [ancestry, heritage]);

  const backgroundRules = useMemo(() => {
    const pool = parseFlawsList(
      background?.boostOptions || background?.abilityBoosts || background?.boosts
    );
    const choices =
      pool.length >= 2
        ? pool
        : pool.length === 1
        ? [pool[0], "STR"]
        : ["STR", "CON"];

    const hasFreeBoost =
      background?.hasFreeBoost !== false &&
      (background?.freeBoosts ?? background?.freeBoostCount ?? 1) > 0;

    return { twoChoices: choices, hasFreeBoost };
  }, [background]);

  const classRules = useMemo(() => {
    const options = parseFlawsList(
      activeClass?.keyAttributeOptions ||
        activeClass?.abilityBoosts ||
        (activeClass?.keyAttribute ? [activeClass.keyAttribute] : [])
    );
    return {
      options: options.length > 0 ? options : ["STR"],
      allowsChoiceBetweenTwo: options.length >= 2
    };
  }, [activeClass]);

  if (!isOpen) return null;

  const selectedAncFree = Array.isArray(character.ancestryFreeBoosts)
    ? character.ancestryFreeBoosts
    : [];
  const selectedBgPredetermined = Array.isArray(character.backgroundBoosts)
    ? character.backgroundBoosts
    : [];
  const selectedBgFree = Array.isArray(character.backgroundFreeBoosts)
    ? character.backgroundFreeBoosts
    : [];
  const selectedClassBoosts = Array.isArray(character.classBoosts)
    ? character.classBoosts
    : [];
  const selectedGeneralFree = parseFlawsList(character.freeBoosts);
  const overrideEnabled = Boolean(character.overrideAbilityMods);
  const manualOverrides = character.abilityModOverrides || {};

  const setAncFreeSlot = (slotIndex, attrValue) => {
    onUpdateCharacter((prev) => {
      const next = Array.from({ length: ancestryRules.freeCount }, (_, i) =>
        Array.isArray(prev.ancestryFreeBoosts) ? prev.ancestryFreeBoosts[i] || "" : ""
      );
      // Prevent choosing a fixed ancestry boost or duplicating another free slot
      if (attrValue) {
        if (ancestryRules.fixedBoosts.includes(attrValue)) return prev;
        for (let i = 0; i < next.length; i += 1) {
          if (i !== slotIndex && next[i] === attrValue) {
            next[i] = "";
          }
        }
      }
      next[slotIndex] = attrValue;
      return {
        ...prev,
        ancestryFreeBoosts: next
      };
    });
  };

  const setBgPredeterminedSlot = (_slotIndex, attrValue) => {
    onUpdateCharacter((prev) => {
      const prevFree = Array.isArray(prev.backgroundFreeBoosts)
        ? prev.backgroundFreeBoosts[0] || ""
        : "";
      // If user switches predetermined boost to match what was in free boost, clear the free boost!
      const clearedFree = attrValue && prevFree === attrValue ? [] : prev.backgroundFreeBoosts || [];
      return {
        ...prev,
        backgroundBoosts: attrValue ? [attrValue] : [],
        backgroundFreeBoosts: clearedFree
      };
    });
  };

  const setBgFreeAttr = (attrValue) => {
    onUpdateCharacter((prev) => {
      const pred = Array.isArray(prev.backgroundBoosts)
        ? prev.backgroundBoosts[0] || ""
        : "";
      if (attrValue && attrValue === pred) return prev;
      return {
        ...prev,
        backgroundFreeBoosts: attrValue ? [attrValue] : []
      };
    });
  };

  const setClassBoostAttr = (attrValue) => {
    onUpdateCharacter((prev) => ({
      ...prev,
      classBoosts: attrValue ? [attrValue] : []
    }));
  };

  const toggleGeneralFreeBoost = (attr) => {
    onUpdateCharacter((prev) => {
      const current = parseFlawsList(prev.freeBoosts);
      if (current.includes(attr)) {
        return { ...prev, freeBoosts: current.filter((a) => a !== attr) };
      }
      if (current.length >= 4) {
        return { ...prev, freeBoosts: [...current.slice(1), attr] };
      }
      return { ...prev, freeBoosts: [...current, attr] };
    });
  };

  const setManualOverride = (attr, valStr) => {
    const parsed = Number(valStr);
    onUpdateCharacter((prev) => ({
      ...prev,
      abilityModOverrides: {
        ...(prev.abilityModOverrides || {}),
        [attr]: Number.isNaN(parsed) ? 0 : parsed
      }
    }));
  };

  const bgCurrentValue = backgroundRules.twoChoices.includes(
    selectedBgPredetermined[0]
  )
    ? selectedBgPredetermined[0]
    : "";

  const bgFreeCurrentValue =
    ATTRIBUTE_KEYS.includes(selectedBgFree[0]) && selectedBgFree[0] !== bgCurrentValue
      ? selectedBgFree[0]
      : "";

  const classOptionsList = classRules.allowsChoiceBetweenTwo
    ? classRules.options
    : ATTRIBUTE_KEYS;
  const classCurrentValue = classOptionsList.includes(selectedClassBoosts[0])
    ? selectedClassBoosts[0]
    : "";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-4 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-lg font-extrabold text-white">
              Set Starting Ability Boosts
            </h2>
            <p className="text-xs text-slate-400">
              {ancestry?.name || "Ancestry"}
              {heritage?.name ? ` • ${heritage.name}` : ""} •{" "}
              {background?.name || "Background"} • {activeClass?.name || "Class"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-amber-400"
          >
            Finished
          </button>
        </div>

        {/* 1. Ancestry & Heritage Boosts / Flaws */}
        <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
              Ancestry &amp; Heritage
            </span>
            <span className="text-[11px] text-slate-400">
              {ancestryRules.sourceLabel}
            </span>
          </div>

          {ancestryRules.fixedBoosts.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-400">Fixed Boosts:</span>
              {ancestryRules.fixedBoosts.map((attr) => (
                <span
                  key={attr}
                  className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 font-mono font-bold text-emerald-200"
                >
                  + {ATTR_LABELS[attr]} ({attr})
                </span>
              ))}
            </div>
          )}

          {ancestryRules.fixedFlaws.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-400">Flaw:</span>
              {ancestryRules.fixedFlaws.map((attr) => (
                <span
                  key={attr}
                  className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 font-mono font-bold text-rose-200"
                >
                  -1 {ATTR_LABELS[attr]} ({attr})
                </span>
              ))}
            </div>
          )}

          {ancestryRules.freeCount > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs text-slate-300">
                Free {ancestryRules.freeCount === 1 ? "Boost" : "Boosts"} (
                {ancestryRules.freeCount}, must be distinct):
              </span>
              {Array.from({ length: ancestryRules.freeCount }).map((_, idx) => {
                const slotVal = ATTRIBUTE_KEYS.includes(selectedAncFree[idx])
                  ? selectedAncFree[idx]
                  : "";
                const usedElsewhere = new Set([
                  ...ancestryRules.fixedBoosts,
                  ...selectedAncFree.filter((a, i) => i !== idx && a)
                ]);
                return (
                  <div key={idx} className="flex items-center gap-1.5">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full border border-amber-500/50 bg-amber-500/15 font-mono text-xs font-bold text-amber-300">
                      +
                    </span>
                    <select
                      aria-label={`Ancestry Free Boost ${idx + 1}`}
                      value={slotVal}
                      onChange={(e) => setAncFreeSlot(idx, e.target.value)}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white focus:border-amber-400 focus:outline-none"
                    >
                      <option value="">Select Attribute</option>
                      {ATTRIBUTE_KEYS.map((attr) => {
                        const blocked = usedElsewhere.has(attr);
                        return (
                          <option key={attr} value={attr} disabled={blocked}>
                            {ATTR_LABELS[attr]} ({attr})
                            {blocked ? " — already boosted" : ""}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 2. Background Boosts (1 Predetermined Choice + 1 Distinct Free Pick) */}
        <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
              Background Boosts ({background?.name || "Background"})
            </span>
            <span className="text-[11px] text-slate-400">
              Pick {backgroundRules.twoChoices.join(" or ")} + 1 Distinct Free Pick
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-300">Background Boost:</span>
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-amber-500/50 bg-amber-500/15 font-mono text-xs font-bold text-amber-300">
              +
            </span>
            <select
              aria-label="Background Predetermined Boost"
              value={bgCurrentValue}
              onChange={(e) => setBgPredeterminedSlot(0, e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white focus:border-amber-400 focus:outline-none"
            >
              <option value="">Select Attribute</option>
              {backgroundRules.twoChoices.map((attr) => (
                <option key={attr} value={attr}>
                  {ATTR_LABELS[attr]} ({attr})
                </option>
              ))}
            </select>
          </div>

          {backgroundRules.hasFreeBoost && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs text-slate-300">
                Background Free Pick (Any Other Attribute):
              </span>
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-sky-500/50 bg-sky-500/15 font-mono text-xs font-bold text-sky-300">
                ✦
              </span>
              <select
                aria-label="Background Free Boost"
                value={bgFreeCurrentValue}
                onChange={(e) => setBgFreeAttr(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white focus:border-sky-400 focus:outline-none"
              >
                <option value="">Select Attribute</option>
                {ATTRIBUTE_KEYS.map((attr) => {
                  const blocked = Boolean(bgCurrentValue && attr === bgCurrentValue);
                  return (
                    <option key={attr} value={attr} disabled={blocked}>
                      {ATTR_LABELS[attr]} ({attr})
                      {blocked ? " — already picked above" : ""}
                    </option>
                  );
                })}
              </select>
            </div>
          )}
        </div>

        {/* 3. Class Boost (Single or Choice Between Two) */}
        <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
              Class Boost ({activeClass?.name || "Class"})
            </span>
            <span className="text-[11px] text-slate-400">
              {classRules.allowsChoiceBetweenTwo
                ? `Choose between ${classRules.options.join(" or ")}`
                : `Key Ability: ${classRules.options[0]}`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-amber-500/50 bg-amber-500/15 font-mono text-xs font-bold text-amber-300">
              +
            </span>
            <select
              aria-label="Class Key Ability Boost"
              value={classCurrentValue}
              onChange={(e) => setClassBoostAttr(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white focus:border-amber-400 focus:outline-none"
            >
              <option value="">Select Attribute</option>
              {classOptionsList.map((attr) => (
                <option key={attr} value={attr}>
                  {ATTR_LABELS[attr]} ({attr})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 4. Free Boosts (4 starting free boosts, Pathbuilder style) */}
        <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
              Free Boosts ({selectedGeneralFree.length}/4)
            </span>
            <span className="text-[11px] text-slate-400">
              Check up to 4 abilities
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {ATTRIBUTE_KEYS.map((attr) => {
              const checked = selectedGeneralFree.includes(attr);
              const modVal = computedMods?.[attr] ?? 0;
              const isPartial = Boolean(partialBoosts?.[attr]);
              return (
                <label
                  key={attr}
                  className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-xs transition ${
                    checked
                      ? "border-amber-400 bg-amber-500/15 text-white"
                      : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  <span className="flex items-center gap-2 font-bold">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleGeneralFreeBoost(attr)}
                      className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-950 text-amber-500"
                    />
                    <span>{attr}</span>
                  </span>
                  <span className="flex items-center gap-0.5 font-mono font-extrabold text-amber-300">
                    <span>{modVal >= 0 ? `+${modVal}` : modVal}</span>
                    {isPartial && (
                      <span
                        title="Partial boost (1 of 2 boosts toward next modifier)"
                        className="text-xs font-black text-emerald-400"
                      >
                        ↑
                      </span>
                    )}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        {/* 5. Override Character Creation Ability Modifiers */}
        <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
          <label className="flex cursor-pointer items-center gap-2.5 text-xs font-bold text-slate-200">
            <input
              type="checkbox"
              checked={overrideEnabled}
              onChange={(e) =>
                onUpdateCharacter((prev) => ({
                  ...prev,
                  overrideAbilityMods: e.target.checked
                }))
              }
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-amber-500"
            />
            <span>Override character creation ability modifiers</span>
          </label>

          {overrideEnabled && (
            <div className="grid grid-cols-3 gap-2 border-t border-slate-800 pt-3 sm:grid-cols-6">
              {ATTRIBUTE_KEYS.map((attr) => (
                <label key={attr} className="text-center text-xs">
                  <div className="font-bold text-slate-400">{attr}</div>
                  <input
                    type="number"
                    value={manualOverrides[attr] ?? computedMods?.[attr] ?? 0}
                    onChange={(e) => setManualOverride(attr, e.target.value)}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-center font-mono text-white"
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-600 bg-slate-800 px-5 py-2 text-xs font-extrabold uppercase tracking-wider text-white hover:border-amber-400"
          >
            Finished
          </button>
        </div>
      </div>
    </div>
  );
}