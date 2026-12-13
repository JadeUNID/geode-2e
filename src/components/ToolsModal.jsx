import React, { useEffect, useMemo, useRef, useState } from "react";
import CounteractCalculator from "./CounteractCalculator";
import { APP_THEMES } from "./MenuSettingsDrawer";
import {
  rollDiceExpression,
  loadSavedRollPresets,
  saveRollPreset,
  deleteRollPreset,
  loadRollHistory,
  appendRollHistory,
  clearRollHistory
} from "../engine/diceEngine";

/**
 * Clean geometric D20 SVG icon matching the Dice Calculator Roll button.
 */
function D20Icon({ className = "h-7 w-7" }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <polygon points="32,4 58,19 58,45 32,60 6,45 6,19" />
      <polygon points="32,16 49,42 15,42" />
      <line x1="32" y1="4" x2="32" y2="16" />
      <line x1="58" y1="19" x2="32" y2="16" />
      <line x1="6" y1="19" x2="32" y2="16" />
      <line x1="58" y1="19" x2="49" y2="42" />
      <line x1="6" y1="19" x2="15" y2="42" />
      <line x1="58" y1="45" x2="49" y2="42" />
      <line x1="6" y1="45" x2="15" y2="42" />
      <line x1="32" y1="60" x2="49" y2="42" />
      <line x1="32" y1="60" x2="15" y2="42" />
    </svg>
  );
}

/**
 * Smart insertion for die buttons (d4..d20, d%, dx):
 * - Tapping d20 when expression ends with "1d20" increments it to "2d20", "3d20", etc.
 * - Tapping d6 right after a number ("3") produces "3d6".
 * - Tapping d8 right after another die ("1d20") inserts "+1d8".
 */
function appendDieToken(prevExpr, dieStr) {
  const expr = String(prevExpr || "");
  if (dieStr === "dx") {
    if (!expr || /[+\-×÷*/(]$/.test(expr)) return `${expr}1d`;
    if (/\d$/.test(expr)) return `${expr}d`;
    return `${expr}+1d`;
  }

  const sidesToken = dieStr === "d%" ? "%" : dieStr.slice(1);
  // Increment repeated taps of the same die (e.g. 1d6 -> 2d6 -> 3d6)
  const sameDieRe = new RegExp(`(\\d*)d${sidesToken === "%" ? "%" : sidesToken}$`, "i");
  const sameMatch = expr.match(sameDieRe);
  if (sameMatch) {
    const curCount = sameMatch[1] === "" ? 1 : Number(sameMatch[1]);
    return expr.slice(0, sameMatch.index) + `${curCount + 1}d${sidesToken}`;
  }

  if (!expr || /[+\-×÷*/(]$/.test(expr)) {
    return `${expr}1d${sidesToken}`;
  }
  if (/\d$/.test(expr)) {
    return `${expr}d${sidesToken}`;
  }
  return `${expr}+1d${sidesToken}`;
}

export default function ToolsModal({
  isOpen,
  onClose,
  initialTool = "dice",
  theme = "dark",
  onChangeTheme,
  onRollCompleted
}) {
  const [activeTool, setActiveTool] = useState(initialTool);
  const [expression, setExpression] = useState("");
  const [lastRoll, setLastRoll] = useState(null);
  const [rollError, setRollError] = useState("");
  const [showSavedDrawer, setShowSavedDrawer] = useState(false); // Mobile toggle via ⇅ button
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState("");
  const [presets, setPresets] = useState(() => loadSavedRollPresets());
  const [history, setHistory] = useState(() => loadRollHistory());
  const inputRef = useRef(null);

  useEffect(() => {
    if (isOpen && initialTool) {
      setActiveTool(initialTool);
    }
  }, [isOpen, initialTool]);

  const recentRolls = useMemo(() => history.slice(0, 25), [history]);

  if (!isOpen) return null;

  const recordRollEntry = (result) => {
    const updatedHistory = appendRollHistory(result);
    setHistory(updatedHistory);
    onRollCompleted?.(result, updatedHistory);
  };

  const executeRoll = (exprToRoll, label = "") => {
    const target = String(exprToRoll ?? expression).trim();
    if (!target) {
      setRollError("Enter or tap a dice roll first (e.g. 1d20+5).");
      return;
    }
    try {
      const result = rollDiceExpression(target, { label });
      setLastRoll(result);
      setRollError("");
      recordRollEntry(result);
    } catch (err) {
      setRollError(err?.message || "Invalid dice expression.");
    }
  };

  const handleKeypadInsert = (token) => {
    setRollError("");
    if (token === "AC") {
      setExpression("");
      setLastRoll(null);
      return;
    }
    if (token === "del") {
      setExpression((prev) => prev.slice(0, -1));
      return;
    }
    if (token === "ROLL") {
      executeRoll(expression);
      return;
    }
    if (token.startsWith("d")) {
      setExpression((prev) => appendDieToken(prev, token));
      if (token === "dx") {
        setTimeout(() => inputRef.current?.focus(), 0);
      }
      return;
    }
    setExpression((prev) => `${prev}${token}`);
  };

  const handleSavePreset = (e) => {
    e.preventDefault();
    const expr = expression.trim();
    if (!expr) return;
    const next = saveRollPreset({
      name: presetNameInput.trim() || expr,
      expression: expr
    });
    setPresets(next);
    setPresetNameInput("");
    setSavingPreset(false);
  };

  const handleDeletePreset = (id) => {
    setPresets(deleteRollPreset(id));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="mobile-safe-top mobile-safe-bottom flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header + Modular Tools Tab Strip */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-widest text-emerald-300">
                Geode 2E • Tabletop Utilities
              </div>
              <h2 className="text-base font-black text-white">Tools</h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 p-1">
              <button
                type="button"
                onClick={() => setActiveTool("dice")}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  activeTool === "dice"
                    ? "bg-emerald-500 text-slate-950 shadow-sm"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                🎲 Dice Calculator
              </button>
              <button
                type="button"
                onClick={() => setActiveTool("counteract")}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  activeTool === "counteract"
                    ? "bg-sky-500 text-slate-950 shadow-sm"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                ✨ Counteract Calculator
              </button>
              <button
                type="button"
                onClick={() => setActiveTool("themes")}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  activeTool === "themes"
                    ? "bg-amber-500 text-slate-950 shadow-sm"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                🎨 Color Theme
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-amber-400"
          >
            Close ✕
          </button>
        </div>

        {/* Active Tool: Counteract Calculator */}
        {activeTool === "counteract" && (
          <CounteractCalculator onRollCompleted={recordRollEntry} />
        )}

        {/* Active Tool: Color Themes (10 Curated Themes) */}
        {activeTool === "themes" && (
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                Appearance • Geode 2E Color Schemes ({APP_THEMES.length})
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Choose any color scheme below — your preference saves automatically and applies across the Builder, DM Mode, and Tools.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {APP_THEMES.map((t) => {
                const active = theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChangeTheme?.(t.id)}
                    className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition ${
                      active
                        ? "border-amber-400 bg-amber-500/15 ring-1 ring-amber-400/40"
                        : "border-slate-800 bg-slate-950 hover:border-slate-600"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-white">
                          {t.name}
                        </span>
                        {active && (
                          <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-black uppercase text-slate-950">
                            Active
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {t.desc}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {t.swatches.map((hex, i) => (
                        <span
                          key={i}
                          style={{ backgroundColor: hex }}
                          className="h-5 w-5 rounded-full border border-slate-600/80 shadow-sm"
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Active Tool: Dice Calculator */}
        {activeTool === "dice" && (
          <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12">
            {/* Left / Main Column: Tactile Calculator Layout (matching mockup) */}
            <div className="flex flex-col border-b border-slate-800 bg-slate-950 lg:col-span-7 lg:border-b-0 lg:border-r">
              {/* Top Utility Strip (Save 💾 + Swap Presets/History ⇅) */}
              <div className="flex items-center justify-between border-b border-slate-800/80 bg-slate-900/70 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!expression.trim()) {
                        setRollError("Build a roll expression first to save it.");
                        return;
                      }
                      setSavingPreset((v) => !v);
                    }}
                    title="Save current roll as a reusable preset"
                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                      savingPreset
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                        : "border-slate-700 bg-slate-950 text-slate-200 hover:border-emerald-400"
                    }`}
                  >
                    <span aria-hidden="true">💾</span>
                    <span className="hidden sm:inline">Save</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowSavedDrawer((v) => !v)}
                    title="Toggle Presets & Roll History"
                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition lg:hidden ${
                      showSavedDrawer
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-slate-700 bg-slate-950 text-slate-200 hover:border-amber-400"
                    }`}
                  >
                    <span aria-hidden="true">⇅</span>
                    <span>{showSavedDrawer ? "Keypad" : `History (${recentRolls.length})`}</span>
                  </button>
                </div>

                {/* Quick RPG Modifiers */}
                <div className="flex items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setExpression("2d20kh1")}
                    title="Advantage / Fortune (roll 2d20, keep highest)"
                    className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-semibold text-emerald-300 hover:border-emerald-400"
                  >
                    2d20kh1
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpression("2d20kl1")}
                    title="Disadvantage / Misfortune (roll 2d20, keep lowest)"
                    className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-semibold text-rose-300 hover:border-rose-400"
                  >
                    2d20kl1
                  </button>
                </div>
              </div>

              {/* Inline Save Preset Form */}
              {savingPreset && (
                <form
                  onSubmit={handleSavePreset}
                  className="flex flex-wrap items-center gap-2 border-b border-slate-800 bg-emerald-950/25 px-4 py-2.5 text-xs"
                >
                  <input
                    type="text"
                    autoFocus
                    value={presetNameInput}
                    onChange={(e) => setPresetNameInput(e.target.value)}
                    placeholder={`Preset name for "${expression}"...`}
                    className="min-w-[160px] flex-1 rounded-lg border border-emerald-500/40 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-emerald-500 px-3 py-1.5 font-extrabold text-slate-950 hover:bg-emerald-400"
                  >
                    Save Roll
                  </button>
                  <button
                    type="button"
                    onClick={() => setSavingPreset(false)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-semibold text-slate-300"
                  >
                    Cancel
                  </button>
                </form>
              )}

              {/* Typable Expression + Live Result Readout */}
              <div className="space-y-2 border-b border-slate-800 bg-slate-900/40 px-4 py-3.5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    executeRoll(expression);
                  }}
                >
                  <input
                    ref={inputRef}
                    type="text"
                    value={expression}
                    onChange={(e) => {
                      setExpression(e.target.value);
                      setRollError("");
                    }}
                    placeholder="Type or tap dice (e.g. 1d20+9, 2d6+4, d%)..."
                    aria-label="Dice expression"
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 font-mono text-lg font-extrabold tracking-wide text-white placeholder-slate-600 focus:border-emerald-400 focus:outline-none"
                  />
                </form>

                {rollError ? (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-1.5 text-xs font-semibold text-rose-300">
                    {rollError}
                  </div>
                ) : lastRoll ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/90 px-3.5 py-2.5">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                        <span className="font-mono font-bold text-slate-300">
                          {lastRoll.label ? `${lastRoll.label}: ` : ""}
                          {lastRoll.expression}
                        </span>
                        {lastRoll.isNat20 && (
                          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-extrabold text-emerald-300">
                            NAT 20!
                          </span>
                        )}
                        {lastRoll.isNat1 && (
                          <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-extrabold text-rose-300">
                            NAT 1!
                          </span>
                        )}
                      </div>
                      {lastRoll.rolls.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {lastRoll.rolls.map((r, idx) => (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-300"
                            >
                              <span className="text-emerald-300">{r.notation}:</span>
                              <span>
                                [{r.kept.join(", ")}
                                {r.dropped.length > 0 ? (
                                  <span className="text-slate-500 line-through">
                                    {" "}
                                    {r.dropped.join(", ")}
                                  </span>
                                ) : null}
                                ]
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div
                      className={`font-mono text-3xl font-black ${
                        lastRoll.isNat20
                          ? "text-emerald-300"
                          : lastRoll.isNat1
                          ? "text-rose-400"
                          : "text-amber-300"
                      }`}
                    >
                      {lastRoll.total}
                    </div>
                  </div>
                ) : (
                  <div className="px-1 text-[11px] text-slate-500">
                    Tap dice below or type any formula (supports <code>d%</code>, custom{" "}
                    <code>dX</code>, <code>kh</code>/<code>kl</code>, parentheses, and{" "}
                    <code>Enter</code> to roll).
                  </div>
                )}
              </div>

              {/* 4-Column Tactile Calculator Keypad (hidden on small screens only when History drawer is swapped in) */}
              <div
                className={`grid grid-cols-4 gap-px bg-slate-800/80 select-none ${
                  showSavedDrawer ? "hidden lg:grid" : "grid"
                }`}
              >
                {/* Row 1: d% | dx | del | AC */}
                <button
                  type="button"
                  onClick={() => handleKeypadInsert("d%")}
                  className="bg-emerald-950/70 py-4 font-mono text-base font-bold text-emerald-200 transition hover:bg-emerald-900/80 active:scale-95"
                >
                  d%
                </button>
                <button
                  type="button"
                  onClick={() => handleKeypadInsert("dx")}
                  title="Custom die size (inserts d so you can type any number)"
                  className="bg-emerald-950/70 py-4 font-mono text-base font-bold text-emerald-200 transition hover:bg-emerald-900/80 active:scale-95"
                >
                  dx
                </button>
                <button
                  type="button"
                  onClick={() => handleKeypadInsert("del")}
                  className="bg-slate-900 py-4 font-mono text-base font-bold text-slate-200 transition hover:bg-slate-800 active:scale-95"
                >
                  del
                </button>
                <button
                  type="button"
                  onClick={() => handleKeypadInsert("AC")}
                  className="bg-slate-900 py-4 font-mono text-base font-bold text-rose-300 transition hover:bg-slate-800 active:scale-95"
                >
                  AC
                </button>

                {/* Row 2: d4 | d6 | d8 | ÷ */}
                {["d4", "d6", "d8"].map((die) => (
                  <button
                    key={die}
                    type="button"
                    onClick={() => handleKeypadInsert(die)}
                    className="bg-emerald-950/55 py-4 font-mono text-base font-bold text-emerald-100 transition hover:bg-emerald-900/75 active:scale-95"
                  >
                    {die}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleKeypadInsert("÷")}
                  className="bg-emerald-900/45 py-4 font-mono text-xl font-bold text-emerald-200 transition hover:bg-emerald-800/60 active:scale-95"
                >
                  ÷
                </button>

                {/* Row 3: d10 | d12 | d20 | × */}
                {["d10", "d12", "d20"].map((die) => (
                  <button
                    key={die}
                    type="button"
                    onClick={() => handleKeypadInsert(die)}
                    className={`py-4 font-mono text-base font-bold transition active:scale-95 ${
                      die === "d20"
                        ? "bg-emerald-900/60 text-amber-200 hover:bg-emerald-800/75"
                        : "bg-emerald-950/55 text-emerald-100 hover:bg-emerald-900/75"
                    }`}
                  >
                    {die}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleKeypadInsert("×")}
                  className="bg-emerald-900/45 py-4 font-mono text-xl font-bold text-emerald-200 transition hover:bg-emerald-800/60 active:scale-95"
                >
                  ×
                </button>

                {/* Row 4: 7 | 8 | 9 | − */}
                {["7", "8", "9"].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => handleKeypadInsert(n)}
                    className="bg-slate-900/95 py-4 font-mono text-lg font-bold text-white transition hover:bg-slate-800 active:scale-95"
                  >
                    {n}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleKeypadInsert("-")}
                  className="bg-emerald-900/45 py-4 font-mono text-xl font-bold text-emerald-200 transition hover:bg-emerald-800/60 active:scale-95"
                >
                  −
                </button>

                {/* Row 5: 4 | 5 | 6 | + */}
                {["4", "5", "6"].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => handleKeypadInsert(n)}
                    className="bg-slate-900/95 py-4 font-mono text-lg font-bold text-white transition hover:bg-slate-800 active:scale-95"
                  >
                    {n}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleKeypadInsert("+")}
                  className="bg-emerald-900/45 py-4 font-mono text-xl font-bold text-emerald-200 transition hover:bg-emerald-800/60 active:scale-95"
                >
                  +
                </button>

                {/* Row 6: 1 | 2 | 3 | Tall D20 Roll Button (row-span-2) */}
                {["1", "2", "3"].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => handleKeypadInsert(n)}
                    className="bg-slate-900/95 py-4 font-mono text-lg font-bold text-white transition hover:bg-slate-800 active:scale-95"
                  >
                    {n}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleKeypadInsert("ROLL")}
                  title="Roll Dice (Enter)"
                  aria-label="Roll Dice"
                  className="row-span-2 flex flex-col items-center justify-center gap-1 bg-emerald-600/85 text-white transition hover:bg-emerald-500 active:scale-95"
                >
                  <D20Icon className="h-9 w-9" />
                  <span className="text-[10px] font-extrabold uppercase tracking-wider">
                    Roll
                  </span>
                </button>

                {/* Row 7: 0 | ( | ) */}
                <button
                  type="button"
                  onClick={() => handleKeypadInsert("0")}
                  className="bg-slate-900/95 py-4 font-mono text-lg font-bold text-white transition hover:bg-slate-800 active:scale-95"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => handleKeypadInsert("(")}
                  className="bg-emerald-950/45 py-4 font-mono text-lg font-bold text-emerald-200 transition hover:bg-emerald-900/60 active:scale-95"
                >
                  (
                </button>
                <button
                  type="button"
                  onClick={() => handleKeypadInsert(")")}
                  className="bg-emerald-950/45 py-4 font-mono text-lg font-bold text-emerald-200 transition hover:bg-emerald-900/60 active:scale-95"
                >
                  )
                </button>
              </div>
            </div>

            {/* Right Column (or swapped mobile drawer): Saved Roll Presets + Roll History */}
            <div
              className={`flex-col justify-between bg-slate-900/80 p-4 lg:col-span-5 ${
                showSavedDrawer ? "flex" : "hidden lg:flex"
              }`}
            >
              <div className="space-y-4">
                {/* Saved Presets */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                      Saved Rolls ({presets.length})
                    </h3>
                    <span className="text-[10px] text-slate-500">
                      Tap to roll immediately
                    </span>
                  </div>
                  {presets.length === 0 ? (
                    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-500">
                      No saved rolls yet. Enter a roll like <code>2d6+4</code> and click{" "}
                      <strong>💾 Save</strong> to pin it here.
                    </div>
                  ) : (
                    <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                      {presets.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setExpression(p.expression);
                              executeRoll(p.expression, p.name);
                              setShowSavedDrawer(false);
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="truncate font-bold text-white hover:text-emerald-300">
                              {p.name}
                            </div>
                            <div className="font-mono text-[10px] text-emerald-300/90">
                              {p.expression}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePreset(p.id)}
                            title="Delete saved roll"
                            className="rounded px-1.5 py-0.5 text-xs font-bold text-slate-500 hover:bg-rose-500/20 hover:text-rose-300"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Roll History */}
                <div className="space-y-2 border-t border-slate-800 pt-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                      Roll History ({recentRolls.length})
                    </h3>
                    {recentRolls.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setHistory(clearRollHistory())}
                        className="text-[10px] font-bold text-slate-400 hover:text-rose-300"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {recentRolls.length === 0 ? (
                    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-500">
                      Your rolled results will appear here with individual die breakdowns.
                    </div>
                  ) : (
                    <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                      {recentRolls.map((entry) => (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => {
                            setExpression(entry.expression);
                            setLastRoll(entry);
                            setShowSavedDrawer(false);
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-800/90 bg-slate-950/90 px-3 py-2 text-left text-xs transition hover:border-slate-600"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate font-mono font-bold text-slate-200">
                                {entry.label ? `${entry.label} (${entry.expression})` : entry.expression}
                              </span>
                              {entry.isNat20 && (
                                <span className="rounded bg-emerald-500/20 px-1 text-[9px] font-extrabold text-emerald-300">
                                  NAT 20
                                </span>
                              )}
                              {entry.isNat1 && (
                                <span className="rounded bg-rose-500/20 px-1 text-[9px] font-extrabold text-rose-300">
                                  NAT 1
                                </span>
                              )}
                            </div>
                            {entry.rolls?.length > 0 && (
                              <div className="mt-0.5 truncate font-mono text-[10px] text-slate-400">
                                {entry.rolls
                                  .map((r) => `${r.notation}[${r.kept.join(",")}]`)
                                  .join(" • ")}
                              </div>
                            )}
                          </div>
                          <span
                            className={`shrink-0 font-mono text-lg font-black ${
                              entry.isNat20
                                ? "text-emerald-300"
                                : entry.isNat1
                                ? "text-rose-400"
                                : "text-amber-300"
                            }`}
                          >
                            {entry.total}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
