import React from "react";
import { ATTRIBUTE_KEYS } from "../engine/statsEngine";
import { formatSigned } from "../engine/featEffectsEngine";

/**
 * BuildSummaryPanel.jsx
 * ---------------------------------------------------------------------------
 * Live At-a-Glance Character Summary & Level-Up Checklist displayed in the
 * right column of the Build tab.
 * ---------------------------------------------------------------------------
 */
export default function BuildSummaryPanel({
  character,
  selectedLevel = 1,
  onSelectLevel,
  onNavigateTab,
  ancestry,
  heritage,
  background,
  activeClass,
  subclass,
  mods = {},
  partialBoosts = {},
  maxHP = 0,
  acTotal = 10,
  speedTotal = 25,
  perceptionTotal = 0,
  initiativeTotal = 0,
  saves = { fort: 0, ref: 0, will: 0 },
  incompleteByLevel = {},
  gearEffects = null
}) {
  const activeLevel = Number(character?.level) || 1;
  const incompleteLevels = Object.entries(incompleteByLevel)
    .filter(([lvl, items]) => Number(lvl) <= activeLevel && Array.isArray(items) && items.length > 0)
    .sort((a, b) => Number(a[0]) - Number(b[0]));

  const activeItemBonusCount =
    Object.keys(gearEffects?.skillItemBonuses || {}).length +
    (gearEffects?.perceptionItemBonus ? 1 : 0) +
    (gearEffects?.speedItemBonus ? 1 : 0) +
    (gearEffects?.acItemBonus ? 1 : 0) +
    Object.values(gearEffects?.saveItemBonuses || {}).filter(Boolean).length;

  return (
    <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/90 p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-base font-extrabold text-white">
            Character Overview • Viewing Level {selectedLevel}
          </h2>
          <p className="text-xs text-slate-400">
            {ancestry?.name || "No Ancestry"}
            {heritage?.name ? ` (${heritage.name})` : ""} •{" "}
            {background?.name || "No Background"} •{" "}
            {activeClass?.name || "No Class"}
            {subclass?.name ? ` (${subclass.name})` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigateTab?.("about")}
          className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1 font-mono text-xs font-bold text-amber-300 transition hover:bg-amber-500/25"
        >
          Active Level: {activeLevel}
        </button>
      </div>

      {/* Live Core Stat Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        <button
          type="button"
          onClick={() => onNavigateTab?.("defense")}
          className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-left transition hover:border-amber-400/60"
        >
          <div className="text-[10px] font-bold uppercase text-slate-400">Max HP</div>
          <div className="mt-0.5 font-mono text-xl font-extrabold text-rose-300">
            {maxHP}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab?.("defense")}
          className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-left transition hover:border-amber-400/60"
        >
          <div className="text-[10px] font-bold uppercase text-slate-400">AC</div>
          <div className="mt-0.5 font-mono text-xl font-extrabold text-sky-300">
            {acTotal}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab?.("about")}
          className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-left transition hover:border-amber-400/60"
        >
          <div className="text-[10px] font-bold uppercase text-slate-400">Speed</div>
          <div className="mt-0.5 font-mono text-xl font-extrabold text-emerald-300">
            {speedTotal} ft
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab?.("offense")}
          className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-left transition hover:border-amber-400/60"
        >
          <div className="text-[10px] font-bold uppercase text-slate-400">Perception</div>
          <div className="mt-0.5 font-mono text-xl font-extrabold text-amber-300">
            {formatSigned(perceptionTotal)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab?.("offense")}
          className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-left transition hover:border-amber-400/60"
        >
          <div className="text-[10px] font-bold uppercase text-slate-400">Initiative</div>
          <div className="mt-0.5 font-mono text-xl font-extrabold text-cyan-300">
            {formatSigned(initiativeTotal)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab?.("defense")}
          className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-left transition hover:border-amber-400/60"
        >
          <div className="text-[10px] font-bold uppercase text-slate-400">Saves</div>
          <div className="mt-1 font-mono text-xs font-extrabold text-slate-100">
            F {formatSigned(saves.fort)} / R {formatSigned(saves.ref)} / W{" "}
            {formatSigned(saves.will)}
          </div>
        </button>
      </div>

      {/* 6 Attributes Strip (with ↑ Half-Boost Indicator) */}
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {ATTRIBUTE_KEYS.map((attr) => {
          const val = mods[attr] ?? 0;
          const isPartial = Boolean(partialBoosts[attr]);
          return (
            <div
              key={attr}
              className={`rounded-xl border p-2.5 text-center ${
                isPartial
                  ? "border-emerald-500/45 bg-emerald-500/5"
                  : "border-slate-800 bg-slate-950"
              }`}
              title={
                isPartial
                  ? `${attr} has a partial boost (1 of 2 boosts toward +${val + 1})`
                  : `${attr} modifier`
              }
            >
              <div className="text-[10px] font-bold text-slate-400">{attr}</div>
              <div className="mt-0.5 flex items-center justify-center gap-0.5 font-mono text-lg font-extrabold text-amber-300">
                <span>{formatSigned(val)}</span>
                {isPartial && (
                  <span className="text-sm font-black text-emerald-400">↑</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Incomplete Choices Checklist (Levels 1..Active Level) */}
      <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
              Pending Choices (Levels 1–{activeLevel})
            </h3>
          </div>
          <span className="font-mono text-[11px] text-slate-400">
            {incompleteLevels.reduce((sum, [, list]) => sum + list.length, 0)} remaining
          </span>
        </div>

        {incompleteLevels.length === 0 ? (
          <p className="text-xs text-emerald-300/90">
            All build choices up to Level {activeLevel} are filled in! You can still plan
            ahead for Levels {Math.min(20, activeLevel + 1)}–20 on the left.
          </p>
        ) : (
          <div className="space-y-2">
            {incompleteLevels.map(([lvl, missingLabels]) => (
              <button
                key={lvl}
                type="button"
                onClick={() => onSelectLevel?.(Number(lvl))}
                className={`flex w-full items-start justify-between gap-3 rounded-lg border px-3 py-2 text-left transition ${
                  Number(lvl) === selectedLevel
                    ? "border-amber-400/70 bg-amber-500/10"
                    : "border-slate-800 bg-slate-900/70 hover:border-amber-400/50"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white">Level {lvl}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {missingLabels.join(" • ")}
                  </div>
                </div>
                <span className="shrink-0 rounded bg-amber-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                  {missingLabels.length} open
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Active Gear Effects Summary (only when gear grants bonuses/spells/actions) */}
      {(activeItemBonusCount > 0 ||
        (gearEffects?.itemSpells?.length || 0) > 0 ||
        (gearEffects?.itemActions?.length || 0) > 0) && (
        <div className="rounded-xl border border-sky-500/30 bg-slate-950 p-4 space-y-2">
          <div className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
            Active Gear Effects
          </div>
          <div className="flex flex-wrap gap-2 text-[11px]">
            {activeItemBonusCount > 0 && (
              <span className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 font-semibold text-emerald-200">
                {activeItemBonusCount} Item Stat Bonus
                {activeItemBonusCount === 1 ? "" : "es"} Active
              </span>
            )}
            {(gearEffects?.itemSpells?.length || 0) > 0 && (
              <button
                type="button"
                onClick={() => onNavigateTab?.("spells")}
                className="rounded-md border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 font-semibold text-violet-200 hover:bg-violet-500/25"
              >
                {gearEffects.itemSpells.length} Item-Granted Spell
                {gearEffects.itemSpells.length === 1 ? "" : "s"} →
              </button>
            )}
            {(gearEffects?.itemActions?.length || 0) > 0 && (
              <button
                type="button"
                onClick={() => onNavigateTab?.("actions")}
                className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 font-semibold text-amber-200 hover:bg-amber-500/25"
              >
                {gearEffects.itemActions.length} Gear Action
                {gearEffects.itemActions.length === 1 ? "" : "s"} →
              </button>
            )}
          </div>
        </div>
      )}

      {/* Helpful Note */}
      <p className="text-[11px] leading-relaxed text-slate-400">
        Planned choices above Level {activeLevel} stay saved automatically and take effect
        as soon as you raise your active level on the{" "}
        <button
          type="button"
          onClick={() => onNavigateTab?.("about")}
          className="font-semibold text-amber-300 underline hover:text-amber-200"
        >
          About
        </button>{" "}
        tab. Press <kbd className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">Ctrl+K</kbd> anytime for Quick Search.
      </p>
    </div>
  );
}
