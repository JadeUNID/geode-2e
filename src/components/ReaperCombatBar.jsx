/**
 * ReaperCombatBar.jsx
 * ---------------------------------------------------------------------------
 * 3-way Reaper Combat State Toggle:
 *   - Hunter's Shroud (default — Avatar merged passively)
 *   - Avatar Called (Avatar Manifested on battlefield)
 *   - Enshrouded (UNLOCKS AT LEVEL 11 — disabled/locked below Level 11!)
 *
 * Rendered in Quick Combat HUD, Offense Tab, and Pets / Avatar Tab for Reaper.
 * ---------------------------------------------------------------------------
 */

import React from "react";
import {
  getEffectiveReaperState,
  getReaperAvatarInfo
} from "../engine/featEffectsEngine";
import {
  getHuntersPathCombatSummary,
  getOwnedFeatNamesLower
} from "../engine/reaperSynergies";

const STATES = [
  {
    id: "shrouded",
    label: "Hunter's Shroud",
    shortLabel: "Shrouded",
    activeClass:
      "border-violet-400/70 bg-violet-500/25 text-violet-100 shadow-sm shadow-violet-500/20",
    dotClass: "bg-violet-400"
  },
  {
    id: "called",
    label: "Avatar Called",
    shortLabel: "Called",
    activeClass:
      "border-cyan-400/70 bg-cyan-500/25 text-cyan-100 shadow-sm shadow-cyan-500/20",
    dotClass: "bg-cyan-400"
  },
  {
    id: "enshrouded",
    label: "Enshrouded",
    shortLabel: "Enshrouded",
    activeClass:
      "border-rose-400/80 bg-rose-500/25 text-rose-100 shadow-sm shadow-rose-500/20",
    dotClass: "bg-rose-400"
  }
];

export default function ReaperCombatBar({
  character,
  activeClass,
  subclass = null,
  onUpdateCharacter,
  compact = false
}) {
  const isReaper =
    String(activeClass?.id || character?.classId || "").toLowerCase() === "reaper";
  if (!isReaper) return null;

  const level = Number(character?.level) || 1;
  const canEnshroud = level >= 11;
  const effectiveState = getEffectiveReaperState(character);
  const avInfo = getReaperAvatarInfo(character);
  const ownedFeats = getOwnedFeatNamesLower(character);
  const hasIdealHost = ownedFeats.has("ideal host");
  const hasLemuresSlice = level >= 5;
  const pathSummary = getHuntersPathCombatSummary(
    subclass,
    level,
    effectiveState,
    avInfo
  );

  const handleSelectState = (nextId) => {
    if (nextId === "enshrouded" && !canEnshroud) return;
    if (typeof onUpdateCharacter === "function") {
      onUpdateCharacter({ reaperState: nextId });
    }
  };

  // Build concise state effect pills
  const effectPills = [];
  const isShroudActive =
    effectiveState === "shrouded" || effectiveState === "enshrouded";

  if (effectiveState === "enshrouded") {
    effectPills.push({
      text: "Quickened (Strike Only)",
      tone: "bg-rose-500/20 text-rose-100 border-rose-400/50"
    });
    effectPills.push({
      text: `Immunity: ${avInfo.element || "Avatar Element"}`,
      tone: "bg-emerald-500/20 text-emerald-100 border-emerald-400/40"
    });
    effectPills.push({
      text: "Greater Darkvision",
      tone: "bg-violet-500/20 text-violet-100 border-violet-400/40"
    });
    effectPills.push({
      text: hasIdealHost
        ? "Ideal Host: Permanent • Avatar Strikes (+2 Die) & Abilities"
        : "Avatar Strikes (+1 Die Size) & Abilities",
      tone: "bg-rose-500/15 text-rose-200 border-rose-500/35"
    });
    effectPills.push({
      text: "Athletics / Acrobatics / Intimidation (+2 or Avatar)",
      tone: "bg-amber-500/15 text-amber-200 border-amber-500/35"
    });
    effectPills.push({
      text: "Shroud Active • No Act Together",
      tone: "bg-slate-800/90 text-slate-200 border-slate-600/60"
    });
    if (ownedFeats.has("spirit surge (reaper)") || ownedFeats.has("spirit surge")) {
      const surgeBonus = level >= 16 ? "+2 AC/Saves & +2d6" : "+1 AC/Saves & +1d6";
      effectPills.push({
        text: `Spirit Surge: ${surgeBonus} (Spear/Polearm)`,
        tone: "bg-fuchsia-500/15 text-fuchsia-200 border-fuchsia-500/35"
      });
    }
  }

  if (isShroudActive) {
    if (hasLemuresSlice) {
      effectPills.push({
        text: "Lemure's Slice: +Reach / +5 ft Reach",
        tone: "bg-violet-500/15 text-violet-200 border-violet-500/30"
      });
    }
    if (ownedFeats.has("harpe")) {
      effectPills.push({
        text:
          effectiveState === "enshrouded"
            ? "Harpe: 1d8 + Full Stat Dmg"
            : "Harpe: +Full Stat Dmg",
        tone: "bg-violet-500/15 text-violet-200 border-violet-500/30"
      });
    }
    if (
      ownedFeats.has("primordial heart") ||
      ownedFeats.has("primordial shell") ||
      ownedFeats.has("primordial resilience")
    ) {
      effectPills.push({
        text: "Shroud Defenses Active",
        tone: "bg-emerald-500/15 text-emerald-200 border-emerald-500/30"
      });
    }
    if (ownedFeats.has("fly high")) {
      effectPills.push({
        text:
          effectiveState === "enshrouded"
            ? "Fly High: +30 ft Fly"
            : "Fly High: +15 ft Fly",
        tone: "bg-sky-500/15 text-sky-200 border-sky-500/30"
      });
    } else if (ownedFeats.has("airborne hunter")) {
      effectPills.push({
        text: "Airborne Hunter: Fly Speed Active",
        tone: "bg-sky-500/15 text-sky-200 border-sky-500/30"
      });
    }
  } else if (effectiveState === "called") {
    effectPills.push({
      text: `${avInfo.typeName || "Avatar"} on Battlefield (Tandem / Act Together)`,
      tone: "bg-cyan-500/15 text-cyan-200 border-cyan-500/30"
    });
    if (ownedFeats.has("fly high")) {
      effectPills.push({
        text: "Fly High: Base Fly Speed",
        tone: "bg-sky-500/15 text-sky-200 border-sky-500/30"
      });
    }
  }

  if (compact) {
    return (
      <div className="rounded-lg border border-violet-500/25 bg-slate-950/70 px-2.5 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-violet-300">
            Reaper State
            {avInfo.typeId ? (
              <span className="ml-1.5 font-normal text-slate-400">
                ({avInfo.typeName})
              </span>
            ) : null}
          </span>
          <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900/90 p-0.5">
            {STATES.map((st) => {
              const isSelected = effectiveState === st.id;
              const isLocked = st.id === "enshrouded" && !canEnshroud;
              return (
                <button
                  key={st.id}
                  type="button"
                  disabled={isLocked}
                  onClick={() => handleSelectState(st.id)}
                  title={
                    isLocked
                      ? "Enshrouded unlocks at Reaper Level 11"
                      : `Switch Reaper combat state to ${st.label}`
                  }
                  className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition ${
                    isLocked
                      ? "cursor-not-allowed border-transparent text-slate-600 opacity-60"
                      : isSelected
                      ? st.activeClass
                      : "border-transparent text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isLocked
                        ? "bg-slate-600"
                        : isSelected
                        ? st.dotClass
                        : "bg-slate-600"
                    }`}
                  />
                  {st.shortLabel}
                  {isLocked && (
                    <span className="text-[9px] font-normal text-slate-500">
                      (Lv 11)
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
        {pathSummary && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
            <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-semibold text-amber-200">
              {pathSummary.pathName}: {pathSummary.shortBadge}
            </span>
            {effectPills.slice(0, 2).map((p, idx) => (
              <span
                key={idx}
                className={`rounded border px-1.5 py-0.5 font-medium ${p.tone}`}
              >
                {p.text}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-violet-500/30 bg-gradient-to-r from-violet-950/35 via-slate-900/90 to-slate-900/90 p-3.5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-violet-300">
              Reaper Combat State
            </span>
            {avInfo.typeId ? (
              <span className="rounded-full border border-violet-500/30 bg-violet-500/15 px-2 py-0.5 text-[10px] font-semibold text-violet-200">
                {avInfo.typeName} • {avInfo.element}
              </span>
            ) : (
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                Choose Avatar Type at Lv 1
              </span>
            )}
            {hasIdealHost && (
              <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-200">
                Ideal Host (Permanent Enshroud)
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Dynamically updates your defenses, speeds, Harpe damage, weapon reach, and Hunter&apos;s Path reminders.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-700/80 bg-slate-950/80 p-1">
          {STATES.map((st) => {
            const isSelected = effectiveState === st.id;
            const isLocked = st.id === "enshrouded" && !canEnshroud;
            return (
              <button
                key={st.id}
                type="button"
                disabled={isLocked}
                onClick={() => handleSelectState(st.id)}
                title={
                  isLocked
                    ? "Enshrouded unlocks at Reaper Level 11 (Enshroud feature)"
                    : `Activate ${st.label}`
                }
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  isLocked
                    ? "cursor-not-allowed border-transparent text-slate-600 opacity-60"
                    : isSelected
                    ? st.activeClass
                    : "border-transparent text-slate-400 hover:bg-slate-800/80 hover:text-slate-200"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    isLocked
                      ? "bg-slate-600"
                      : isSelected
                      ? st.dotClass
                      : "bg-slate-600"
                  }`}
                />
                <span>{st.label}</span>
                {isLocked && (
                  <span className="rounded bg-slate-800 px-1 py-0.5 text-[9px] font-bold uppercase text-slate-500">
                    Lv 11
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {(pathSummary || effectPills.length > 0) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-2">
          {pathSummary && (
            <span className="rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
              Hunter&apos;s Path ({pathSummary.pathName}): {pathSummary.detail}
            </span>
          )}
          {effectPills.map((p, idx) => (
            <span
              key={idx}
              className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${p.tone}`}
            >
              {p.text}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
