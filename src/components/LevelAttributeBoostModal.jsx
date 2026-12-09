import React from "react";
import { ATTRIBUTE_KEYS } from "../engine/statsEngine";

const ATTR_NAMES = {
  STR: "Strength",
  DEX: "Dexterity",
  CON: "Constitution",
  INT: "Intelligence",
  WIS: "Wisdom",
  CHA: "Charisma"
};

/**
 * LevelAttributeBoostModal.jsx
 * ---------------------------------------------------------------------------
 * Styled identically to the Free Boosts UI inside SetAbilitiesModal so
 * picking 4 Attribute Boosts at Levels 5, 10, 15, and 20 is clean, instant,
 * and shows live modifiers + partial-boost (↑) indicators.
 * ---------------------------------------------------------------------------
 */
export default function LevelAttributeBoostModal({
  isOpen,
  onClose,
  level = 5,
  selectedBoosts = [],
  computedMods = {},
  partialBoosts = {},
  onChangeBoosts
}) {
  if (!isOpen) return null;

  const picked = Array.isArray(selectedBoosts)
    ? selectedBoosts.filter((a) => ATTRIBUTE_KEYS.includes(a))
    : [];

  const toggleBoost = (attr) => {
    if (picked.includes(attr)) {
      onChangeBoosts?.(picked.filter((a) => a !== attr));
      return;
    }
    if (picked.length >= 4) {
      onChangeBoosts?.([...picked.slice(1), attr]);
      return;
    }
    onChangeBoosts?.([...picked, attr]);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-xl rounded-2xl border border-emerald-500/40 bg-slate-900 p-5 space-y-4 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              Level {level} Milestone
            </div>
            <h2 className="text-lg font-extrabold text-white">
              Attribute Boosts ({picked.length}/4)
            </h2>
            <p className="text-xs text-slate-400">
              Select up to 4 different attributes to boost. Attributes at +4 or higher
              require two boosts (marked with <span className="font-bold text-emerald-300">↑</span> on the first boost).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-1.5 text-xs font-bold text-slate-200 transition hover:border-emerald-400 hover:text-white"
          >
            Finished
          </button>
        </div>

        {/* 6-Attribute Checkbox Grid (Matches Free Boosts UI in SetAbilitiesModal) */}
        <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
              Free Boosts ({picked.length}/4)
            </span>
            {picked.length > 0 && (
              <button
                type="button"
                onClick={() => onChangeBoosts?.([])}
                className="text-[11px] font-semibold text-rose-300 hover:text-rose-200"
              >
                Clear Level {level} Boosts
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {ATTRIBUTE_KEYS.map((attr) => {
              const checked = picked.includes(attr);
              const modVal = computedMods?.[attr] ?? 0;
              const isPartial = Boolean(partialBoosts?.[attr]);
              return (
                <label
                  key={attr}
                  className={`flex cursor-pointer items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs transition ${
                    checked
                      ? "border-emerald-400 bg-emerald-500/15 text-white shadow-sm"
                      : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  <span className="flex items-center gap-2 font-bold">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleBoost(attr)}
                      className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-emerald-500 focus:ring-emerald-400"
                    />
                    <div>
                      <div className="text-xs font-extrabold">{attr}</div>
                      <div className="text-[10px] font-normal text-slate-400">
                        {ATTR_NAMES[attr]}
                      </div>
                    </div>
                  </span>
                  <span className="flex items-center gap-0.5 font-mono text-sm font-extrabold text-amber-300">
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
      </div>
    </div>
  );
}
