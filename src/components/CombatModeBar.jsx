import React, { useState } from "react";
import conditionsData from "../data/conditions.json";
import { formatSigned } from "../engine/featEffectsEngine";

/**
 * CombatModeBar.jsx
 * ---------------------------------------------------------------------------
 * Toggleable sticky Combat HUD bar displayed across all tabs when Combat Mode
 * is active, giving instant access to HP, AC + Raise Shield, Hero Points,
 * Focus Points, Saves/Perception, and Active Conditions.
 * ---------------------------------------------------------------------------
 */
export default function CombatModeBar({
  character,
  onUpdateCharacter,
  maxHP = 10,
  acTotal = 10,
  saves = { fort: 0, ref: 0, will: 0 },
  perceptionTotal = 0,
  initiativeTotal = 0,
  focusPoolStats = { hasFocusSystem: false, maxFocusPoints: 0 },
  onClose
}) {
  const [quickCondId, setQuickCondId] = useState("");
  const currentHP = character?.currentHP ?? maxHP;
  const tempHP = Number(character?.tempHP) || 0;
  const heroPoints = character?.heroPoints ?? 1;
  const conditions = Array.isArray(character?.conditions) ? character.conditions : [];
  const shieldRaised = Boolean(character?.shieldRaised);

  const maxFP = focusPoolStats?.maxFocusPoints || 0;
  const currentFP = Math.min(
    maxFP,
    Math.max(
      0,
      character?.focusPoints !== undefined && character?.focusPoints !== null
        ? Number(character.focusPoints)
        : maxFP
    )
  );

  const stepHP = (delta) => {
    onUpdateCharacter?.((prev) => {
      const cur = prev.currentHP ?? maxHP;
      if (delta < 0) {
        const dmg = Math.abs(delta);
        const curTemp = Number(prev.tempHP) || 0;
        const absorbed = Math.min(curTemp, dmg);
        const rem = dmg - absorbed;
        return {
          ...prev,
          tempHP: curTemp - absorbed,
          currentHP: Math.max(0, cur - rem)
        };
      }
      return {
        ...prev,
        currentHP: Math.min(maxHP, cur + delta)
      };
    });
  };

  const addQuickCondition = (condId) => {
    if (!condId) return;
    const def = conditionsData.find((c) => c.id === condId);
    if (!def) return;
    onUpdateCharacter?.((prev) => {
      const list = Array.isArray(prev.conditions) ? prev.conditions : [];
      if (list.some((c) => c.id === def.id)) return prev;
      return {
        ...prev,
        conditions: [
          ...list,
          { id: def.id, name: def.name, value: def.valued ? 1 : null }
        ]
      };
    });
    setQuickCondId("");
  };

  const stepCondition = (condId, delta) => {
    onUpdateCharacter?.((prev) => ({
      ...prev,
      conditions: (prev.conditions || [])
        .map((c) =>
          c.id === condId ? { ...c, value: Math.max(0, (Number(c.value) || 1) + delta) } : c
        )
        .filter((c) => c.value === null || c.value > 0)
    }));
  };

  const removeCondition = (condId) => {
    onUpdateCharacter?.((prev) => ({
      ...prev,
      conditions: (prev.conditions || []).filter((c) => c.id !== condId)
    }));
  };

  const hpPct = maxHP > 0 ? Math.max(0, Math.min(100, (currentHP / maxHP) * 100)) : 0;

  return (
    <div className="sticky top-2 z-30 rounded-2xl border border-rose-500/45 bg-slate-950/95 p-3.5 shadow-2xl backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* HP Block */}
        <div className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2">
          <div>
            <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-rose-300">
              <span>HP</span>
              {tempHP > 0 && (
                <span className="rounded bg-sky-500/20 px-1.5 py-0.2 font-mono text-sky-200">
                  +{tempHP} Temp
                </span>
              )}
            </div>
            <div className="font-mono text-base font-extrabold text-white">
              {currentHP} <span className="text-xs text-slate-400">/ {maxHP}</span>
            </div>
            <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full transition-all ${
                  hpPct <= 25
                    ? "bg-rose-500"
                    : hpPct <= 50
                    ? "bg-amber-400"
                    : "bg-emerald-400"
                }`}
                style={{ width: `${hpPct}%` }}
              />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => stepHP(-5)}
                className="rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-200 hover:bg-rose-500/25"
              >
                -5
              </button>
              <button
                type="button"
                onClick={() => stepHP(-1)}
                className="rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-200 hover:bg-rose-500/25"
              >
                -1
              </button>
            </div>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => stepHP(1)}
                className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/25"
              >
                +1
              </button>
              <button
                type="button"
                onClick={() => stepHP(5)}
                className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/25"
              >
                +5
              </button>
            </div>
          </div>
        </div>

        {/* AC + Raise Shield Toggle */}
        <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2">
          <div>
            <div className="text-[10px] font-bold uppercase text-slate-400">AC</div>
            <div className="font-mono text-lg font-extrabold text-sky-300">
              {acTotal}
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateCharacter?.((prev) => ({
                ...prev,
                shieldRaised: !prev.shieldRaised
              }))
            }
            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
              shieldRaised
                ? "border-sky-400 bg-sky-500/25 text-sky-100"
                : "border-slate-700 bg-slate-950 text-slate-300 hover:border-sky-400"
            }`}
          >
            {shieldRaised ? "Shield Raised ✓" : "Raise Shield"}
          </button>
        </div>

        {/* Saves & Perception/Init */}
        <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2 font-mono text-xs">
          <div className="text-center">
            <div className="text-[9px] font-bold uppercase text-slate-400">Fort</div>
            <div className="font-extrabold text-white">{formatSigned(saves.fort)}</div>
          </div>
          <div className="text-center">
            <div className="text-[9px] font-bold uppercase text-slate-400">Ref</div>
            <div className="font-extrabold text-white">{formatSigned(saves.ref)}</div>
          </div>
          <div className="text-center">
            <div className="text-[9px] font-bold uppercase text-slate-400">Will</div>
            <div className="font-extrabold text-white">{formatSigned(saves.will)}</div>
          </div>
          <div className="h-6 w-px bg-slate-800" />
          <div className="text-center">
            <div className="text-[9px] font-bold uppercase text-slate-400">Perc</div>
            <div className="font-extrabold text-amber-300">
              {formatSigned(perceptionTotal)}
            </div>
          </div>
          <div className="text-center">
            <div className="text-[9px] font-bold uppercase text-slate-400">Init</div>
            <div className="font-extrabold text-cyan-300">
              {formatSigned(initiativeTotal)}
            </div>
          </div>
        </div>

        {/* Hero Points & Focus Points */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2">
            <span className="text-[10px] font-bold uppercase text-slate-400">Hero</span>
            {[1, 2, 3].map((pip) => (
              <button
                key={pip}
                type="button"
                onClick={() =>
                  onUpdateCharacter?.((prev) => ({
                    ...prev,
                    heroPoints: prev.heroPoints === pip ? pip - 1 : pip
                  }))
                }
                className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold ${
                  pip <= heroPoints
                    ? "border-amber-400 bg-amber-500 text-slate-950"
                    : "border-slate-700 bg-slate-950 text-slate-600"
                }`}
              >
                ✦
              </button>
            ))}
          </div>

          {focusPoolStats?.hasFocusSystem && maxFP > 0 && (
            <div className="flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2">
              <span className="text-[10px] font-bold uppercase text-amber-300">FP</span>
              {Array.from({ length: maxFP }).map((_, idx) => {
                const filled = idx < currentFP;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      onUpdateCharacter?.((prev) => ({
                        ...prev,
                        focusPoints:
                          filled && idx + 1 === currentFP ? idx : idx + 1
                      }))
                    }
                    className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold ${
                      filled
                        ? "border-amber-400 bg-amber-500 text-slate-950"
                        : "border-slate-700 bg-slate-950 text-slate-600"
                    }`}
                  >
                    ✦
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-slate-300 hover:border-rose-400 hover:text-white"
            title="Exit Combat Mode"
          >
            ✕ Exit Combat
          </button>
        </div>
      </div>

      {/* Quick Conditions Strip */}
      <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-2.5">
        <select
          value={quickCondId}
          onChange={(e) => addQuickCondition(e.target.value)}
          aria-label="Quick add condition"
          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-200 focus:border-amber-400 focus:outline-none"
        >
          <option value="">+ Add Condition...</option>
          {conditionsData.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        {conditions.length === 0 ? (
          <span className="text-[11px] text-slate-500">No active conditions</span>
        ) : (
          conditions.map((cond) => {
            const def = conditionsData.find((d) => d.id === cond.id);
            return (
              <div
                key={cond.id}
                className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/30 px-2 py-0.5 text-[11px]"
              >
                <span className="font-bold text-rose-200">
                  {cond.name}
                  {def?.valued ? ` ${cond.value ?? 1}` : ""}
                </span>
                {def?.valued && (
                  <>
                    <button
                      type="button"
                      onClick={() => stepCondition(cond.id, -1)}
                      className="rounded bg-slate-800 px-1 font-mono text-slate-200"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      onClick={() => stepCondition(cond.id, 1)}
                      className="rounded bg-slate-800 px-1 font-mono text-slate-200"
                    >
                      +
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => removeCondition(cond.id)}
                  className="font-bold text-rose-400 hover:text-rose-200"
                >
                  ×
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
