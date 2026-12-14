import React, { useMemo, useState } from "react";
import { quickRollD20 } from "../engine/diceEngine";

// Official PF2E / FF2E DC by Creature / Effect Level (0–20)
export const DC_BY_LEVEL = {
  0: 14,
  1: 15,
  2: 16,
  3: 18,
  4: 19,
  5: 20,
  6: 22,
  7: 23,
  8: 24,
  9: 26,
  10: 27,
  11: 28,
  12: 30,
  13: 31,
  14: 32,
  15: 34,
  16: 35,
  17: 36,
  18: 38,
  19: 39,
  20: 40
};

// Official PF2E / FF2E DC by Spell Rank (1st–10th)
export const DC_BY_SPELL_RANK = {
  1: 15,
  2: 18,
  3: 20,
  4: 23,
  5: 26,
  6: 28,
  7: 31,
  8: 34,
  9: 36,
  10: 39
};

function ordinal(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

/**
 * Evaluates the exact PF2E/FF2E degree of success for a specific natural d20
 * roll + checkModifier against targetDC (accounting for Nat 20 upgrade and Nat 1 downgrade).
 * Returns 3 = Critical Success, 2 = Success, 1 = Failure, 0 = Critical Failure.
 */
export function evaluateDegreeForDie(natDie, modifier, dc) {
  const total = natDie + modifier;
  let deg;
  if (total >= dc + 10) deg = 3;
  else if (total >= dc) deg = 2;
  else if (total <= dc - 10) deg = 0;
  else deg = 1;

  if (natDie === 20) deg = Math.min(3, deg + 1);
  else if (natDie === 1) deg = Math.max(0, deg - 1);
  return deg;
}

/**
 * Official PF2E/FF2E Counteract rank resolution:
 * - Critical Success: counteracts if targetRank <= yourRank + 3
 * - Success:          counteracts if targetRank <= yourRank + 1
 * - Failure:          counteracts if targetRank < yourRank
 * - Critical Failure: never counteracts
 */
export function doesDegreeCounteract(degreeCode, yourRank, targetRank) {
  if (degreeCode === 3) return targetRank <= yourRank + 3;
  if (degreeCode === 2) return targetRank <= yourRank + 1;
  if (degreeCode === 1) return targetRank < yourRank;
  return false;
}

function formatDieRange(dies) {
  if (!dies || dies.length === 0) return "—";
  if (dies.length === 1) {
    if (dies[0] === 20) return "only nat 20";
    if (dies[0] === 1) return "only nat 1";
    return `nat ${dies[0]}`;
  }
  const min = dies[0];
  const max = dies[dies.length - 1];
  if (min === 1 && max === 20) return "1 – 20 (always)";
  if (max === 20) return `${min}+`;
  if (min === 1) return `1 – ${max}`;
  return `${min} – ${max}`;
}

/**
 * CounteractCalculator.jsx
 * ---------------------------------------------------------------------------
 * Modern, theme-aware PF2E / FF2E Counteract Calculator built for both
 * Players and GMs inside the Tools drawer.
 * ---------------------------------------------------------------------------
 */
export default function CounteractCalculator({ onRollCompleted }) {
  const [yourRank, setYourRank] = useState(3);
  const [checkMod, setCheckMod] = useState(11);
  const [targetType, setTargetType] = useState("spell"); // "spell" | "creature"
  const [spellRank, setSpellRank] = useState(4);
  const [creatureLevel, setCreatureLevel] = useState(7);
  const [overrideTargetRank, setOverrideTargetRank] = useState("");
  const [overrideDC, setOverrideDC] = useState("");
  const [showCharts, setShowCharts] = useState(false);
  const [liveRoll, setLiveRoll] = useState(null);

  const calc = useMemo(() => {
    const cleanYourRank = Math.max(0, Math.min(20, Number(yourRank) || 0));
    const cleanMod = Number(checkMod) || 0;

    const derivedTargetRank =
      targetType === "spell"
        ? Math.max(1, Math.min(10, Number(spellRank) || 1))
        : Math.max(1, Math.ceil((Number(creatureLevel) || 0) / 2));

    const derivedDC =
      targetType === "spell"
        ? DC_BY_SPELL_RANK[Math.max(1, Math.min(10, Number(spellRank) || 1))] || 20
        : DC_BY_LEVEL[Math.max(0, Math.min(20, Number(creatureLevel) || 0))] || 14;

    const finalTargetRank =
      String(overrideTargetRank).trim() !== "" &&
      Number.isFinite(Number(overrideTargetRank))
        ? Math.max(0, Number(overrideTargetRank))
        : derivedTargetRank;

    const finalDC =
      String(overrideDC).trim() !== "" && Number.isFinite(Number(overrideDC))
        ? Number(overrideDC)
        : derivedDC;

    // Group every natural d20 outcome (1..20) into its resulting degree of success
    const diesByDegree = { 3: [], 2: [], 1: [], 0: [] };
    for (let d = 1; d <= 20; d += 1) {
      const deg = evaluateDegreeForDie(d, cleanMod, finalDC);
      diesByDegree[deg].push(d);
    }

    const rows = [
      {
        code: 3,
        label: "Critical Success",
        short: "CS",
        totalRule: `≥ ${finalDC + 10}`,
        rankRule: `Target Rank ≤ ${cleanYourRank + 3} (Your Rank + 3)`,
        dies: diesByDegree[3],
        passes: doesDegreeCounteract(3, cleanYourRank, finalTargetRank)
      },
      {
        code: 2,
        label: "Success",
        short: "S",
        totalRule: `${finalDC} – ${finalDC + 9}`,
        rankRule: `Target Rank ≤ ${cleanYourRank + 1} (Your Rank + 1)`,
        dies: diesByDegree[2],
        passes: doesDegreeCounteract(2, cleanYourRank, finalTargetRank)
      },
      {
        code: 1,
        label: "Failure",
        short: "F",
        totalRule: `${finalDC - 9} – ${finalDC - 1}`,
        rankRule: `Target Rank < ${cleanYourRank} (Lower than Yours)`,
        dies: diesByDegree[1],
        passes: doesDegreeCounteract(1, cleanYourRank, finalTargetRank)
      },
      {
        code: 0,
        label: "Critical Failure",
        short: "CF",
        totalRule: `≤ ${finalDC - 10}`,
        rankRule: "Never counteracts",
        dies: diesByDegree[0],
        passes: false
      }
    ];

    const passingDieCount = rows.reduce(
      (sum, r) => sum + (r.passes ? r.dies.length : 0),
      0
    );
    const passChancePct = Math.round((passingDieCount / 20) * 100);

    const derivationText =
      targetType === "spell"
        ? `${ordinal(spellRank)}-rank spell → Target Rank ${derivedTargetRank}, standard DC ${derivedDC}`
        : `Level ${creatureLevel} creature/effect → Target Rank ⌈${creatureLevel}/2⌉ = ${derivedTargetRank}, standard DC ${derivedDC}`;

    return {
      yourRank: cleanYourRank,
      mod: cleanMod,
      targetRank: finalTargetRank,
      dc: finalDC,
      rows,
      passChancePct,
      derivationText
    };
  }, [
    yourRank,
    checkMod,
    targetType,
    spellRank,
    creatureLevel,
    overrideTargetRank,
    overrideDC
  ]);

  const handleRollCheck = () => {
    const rolled = quickRollD20(calc.mod, `Counteract Check (Rank ${calc.yourRank} vs DC ${calc.dc})`);
    const natDie = rolled.rolls?.[0]?.kept?.[0] ?? 10;
    const deg = evaluateDegreeForDie(natDie, calc.mod, calc.dc);
    const passed = doesDegreeCounteract(deg, calc.yourRank, calc.targetRank);
    const degLabel =
      deg === 3
        ? "Critical Success"
        : deg === 2
        ? "Success"
        : deg === 1
        ? "Failure"
        : "Critical Failure";
    setLiveRoll({
      ...rolled,
      natDie,
      degree: deg,
      degreeLabel: degLabel,
      passed
    });
    onRollCompleted?.(rolled);
  };

  return (
    <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
      {/* Top Grid: Inputs + Live Results */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Inputs Panel */}
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-950/90 p-4 lg:col-span-5">
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
              Counteract Parameters
            </div>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Enter your counteract rank &amp; modifier, then pick the target spell rank or creature/effect level.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Your Counteract Rank
              </label>
              <div className="mt-1 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setYourRank((r) => Math.max(1, (Number(r) || 1) - 1))}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs font-bold text-slate-200 hover:border-amber-400"
                >
                  −
                </button>
                <input
                  type="number"
                  min="0"
                  max="20"
                  value={yourRank}
                  onChange={(e) => setYourRank(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-center font-mono text-sm font-black text-amber-300 focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setYourRank((r) => Math.min(20, (Number(r) || 0) + 1))}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs font-bold text-slate-200 hover:border-amber-400"
                >
                  +
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Your Check Modifier
              </label>
              <input
                type="number"
                value={checkMod}
                onChange={(e) => setCheckMod(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-sm font-black text-emerald-300 focus:border-emerald-400 focus:outline-none"
              />
            </div>
          </div>

          {/* Target Type Segmented Control */}
          <div className="space-y-2 border-t border-slate-800 pt-3">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Target Type
            </label>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-slate-900 p-1">
              <button
                type="button"
                onClick={() => setTargetType("spell")}
                className={`rounded-lg py-1.5 text-xs font-bold transition ${
                  targetType === "spell"
                    ? "bg-sky-500 text-slate-950 shadow-sm"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Spell Rank
              </button>
              <button
                type="button"
                onClick={() => setTargetType("creature")}
                className={`rounded-lg py-1.5 text-xs font-bold transition ${
                  targetType === "creature"
                    ? "bg-purple-500 text-white shadow-sm"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Creature / Effect
              </button>
            </div>

            {targetType === "spell" ? (
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Target Spell Rank
                </label>
                <select
                  value={spellRank}
                  onChange={(e) => setSpellRank(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white focus:border-sky-400 focus:outline-none"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((r) => (
                    <option key={r} value={r}>
                      {ordinal(r)} Rank (Standard DC {DC_BY_SPELL_RANK[r]})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Target Creature / Effect Level
                </label>
                <select
                  value={creatureLevel}
                  onChange={(e) => setCreatureLevel(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white focus:border-purple-400 focus:outline-none"
                >
                  {Object.entries(DC_BY_LEVEL).map(([lvl, dc]) => (
                    <option key={lvl} value={Number(lvl)}>
                      Level {lvl} (Rank {Math.max(1, Math.ceil(Number(lvl) / 2))} • DC {dc})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Optional Overrides */}
          <div className="space-y-2 border-t border-slate-800 pt-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Manual Overrides (Leave Blank to Auto-Derive)
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-semibold text-slate-400">
                  Override Target Rank
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="Auto"
                  value={overrideTargetRank}
                  onChange={(e) => setOverrideTargetRank(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-slate-400">
                  Override DC
                </label>
                <input
                  type="number"
                  placeholder="Auto"
                  value={overrideDC}
                  onChange={(e) => setOverrideDC(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* One-Click Live Roll Counteract Check */}
          <button
            type="button"
            onClick={handleRollCheck}
            className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-extrabold text-slate-950 shadow-sm transition hover:bg-emerald-400 active:scale-[0.99]"
          >
            🎲 Roll Counteract Check (1d20{calc.mod >= 0 ? `+${calc.mod}` : calc.mod})
          </button>
        </div>

        {/* Right: Results & Outcome Table */}
        <div className="space-y-4 lg:col-span-7">
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Target Rank
              </div>
              <div className="mt-0.5 font-mono text-2xl font-black text-sky-300">
                {calc.targetRank}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Counteract DC
              </div>
              <div className="mt-0.5 font-mono text-2xl font-black text-amber-300">
                {calc.dc}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Pass Chance
              </div>
              <div
                className={`mt-0.5 font-mono text-2xl font-black ${
                  calc.passChancePct >= 50
                    ? "text-emerald-300"
                    : calc.passChancePct > 0
                    ? "text-amber-300"
                    : "text-rose-400"
                }`}
              >
                {calc.passChancePct}%
              </div>
            </div>
          </div>

          <div className="px-1 text-[11px] text-slate-400">
            {calc.derivationText} • Natural 20 improves degree by 1; Natural 1 worsens by 1.
          </div>

          {/* Live Rolled Check Banner */}
          {liveRoll && (
            <div
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
                liveRoll.passed
                  ? "border-emerald-400/60 bg-emerald-500/15"
                  : "border-rose-500/50 bg-rose-500/15"
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                      liveRoll.passed
                        ? "bg-emerald-400 text-slate-950"
                        : "bg-rose-500 text-white"
                    }`}
                  >
                    {liveRoll.passed ? "COUNTERACTED!" : "FAILED"}
                  </span>
                  <span className="text-sm font-extrabold text-white">
                    {liveRoll.degreeLabel}
                  </span>
                </div>
                <div className="mt-0.5 font-mono text-xs text-slate-300">
                  Rolled d20 [{liveRoll.natDie}] {calc.mod >= 0 ? `+ ${calc.mod}` : `- ${Math.abs(calc.mod)}`} ={" "}
                  <strong className="text-white">{liveRoll.total}</strong> vs DC {calc.dc}
                </div>
              </div>
              <div className="font-mono text-3xl font-black text-white">
                {liveRoll.total}
              </div>
            </div>
          )}

          {/* Unified Degree + Roll Needed + Pass/Fail Table */}
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-900/90 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-3.5 py-2.5">Degree</th>
                    <th className="px-3 py-2.5">Total vs DC</th>
                    <th className="px-3 py-2.5">D20 Roll Result</th>
                    <th className="px-3.5 py-2.5 text-right">Counteracts?</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {calc.rows.map((row) => {
                    const isRolledRow = liveRoll && liveRoll.degree === row.code;
                    return (
                      <tr
                        key={row.code}
                        className={
                          isRolledRow
                            ? "bg-amber-500/15"
                            : "hover:bg-slate-900/50"
                        }
                      >
                        <td className="px-3.5 py-2.5">
                          <div className="font-bold text-white">{row.label}</div>
                          <div className="text-[10px] text-slate-400">
                            {row.rankRule}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-slate-200">
                          {row.totalRule}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-bold text-amber-300">
                          {formatDieRange(row.dies)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <span
                            className={`inline-block rounded-lg border px-2.5 py-1 font-mono text-[11px] font-black uppercase ${
                              row.passes
                                ? "border-emerald-500/40 bg-emerald-500/20 text-emerald-200"
                                : "border-rose-500/35 bg-rose-500/15 text-rose-300"
                            }`}
                          >
                            {row.passes ? "PASS" : "FAIL"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Toggleable Reference Charts */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70">
            <button
              type="button"
              onClick={() => setShowCharts((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-bold text-slate-200 hover:text-amber-300"
            >
              <span>📊 Reference Charts (DC by Level 0–20 &amp; DC by Spell Rank 1st–10th)</span>
              <span className="text-[10px] text-slate-400">
                {showCharts ? "Hide ▲" : "Show ▼"}
              </span>
            </button>

            {showCharts && (
              <div className="grid grid-cols-1 gap-4 border-t border-slate-800 p-4 sm:grid-cols-2">
                <div>
                  <div className="mb-2 text-[10px] font-extrabold uppercase tracking-wider text-purple-300">
                    DC by Creature / Effect Level
                  </div>
                  <div className="grid grid-cols-2 gap-1 font-mono text-[11px]">
                    {Object.entries(DC_BY_LEVEL).map(([lvl, dc]) => (
                      <div
                        key={lvl}
                        className="flex items-center justify-between rounded border border-slate-800/80 bg-slate-900/70 px-2.5 py-1"
                      >
                        <span className="text-slate-400">Lv {lvl}</span>
                        <span className="font-bold text-white">DC {dc}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                    DC by Spell Rank
                  </div>
                  <div className="grid grid-cols-2 gap-1 font-mono text-[11px]">
                    {Object.entries(DC_BY_SPELL_RANK).map(([rk, dc]) => (
                      <div
                        key={rk}
                        className="flex items-center justify-between rounded border border-slate-800/80 bg-slate-900/70 px-2.5 py-1"
                      >
                        <span className="text-slate-400">{ordinal(Number(rk))}</span>
                        <span className="font-bold text-white">DC {dc}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
