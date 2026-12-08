import React, { useState } from "react";

export default function StartScreen({
  savedCharacters = [],
  onNewCharacter,
  onLoadCharacter,
  onDeleteCharacter
}) {
  const [showLoadList, setShowLoadList] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-4 py-10 text-slate-100">
      <div className="w-full max-w-md space-y-4">
        {/* Top System Pill Badge */}
        <div className="flex justify-center pb-2">
          <div className="inline-flex items-center gap-3 rounded-full border border-sky-500/40 bg-slate-900 px-6 py-2.5 shadow-lg">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-500/20 font-mono text-xs font-extrabold text-amber-300 border border-amber-400/50">
              FF2E
            </span>
            <div className="text-center">
              <div className="text-sm font-extrabold tracking-wider text-white">
                FINAL FANTASY 2E
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-widest text-sky-300">
                Character Builder
              </div>
            </div>
          </div>
        </div>

        {/* Banner Card 1: NEW CHARACTER */}
        <button
          type="button"
          onClick={onNewCharacter}
          className="group relative flex h-40 w-full flex-col justify-end overflow-hidden rounded-2xl border border-slate-700 bg-gradient-to-br from-slate-800 via-sky-950 to-slate-950 p-6 text-right shadow-xl transition hover:border-amber-400 hover:shadow-amber-500/10"
        >
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_25%_30%,rgba(56,189,248,0.22),transparent_60%)] transition group-hover:opacity-90" />
          <div className="relative z-10">
            <div className="text-2xl font-extrabold tracking-wide text-white drop-shadow">
              NEW
            </div>
            <div className="text-2xl font-extrabold tracking-wide text-amber-300 drop-shadow">
              CHARACTER
            </div>
          </div>
        </button>

        {/* Banner Card 2: LOAD CHARACTER */}
        <button
          type="button"
          onClick={() => setShowLoadList((prev) => !prev)}
          className="group relative flex h-40 w-full flex-col justify-end overflow-hidden rounded-2xl border border-slate-700 bg-gradient-to-br from-slate-800 via-indigo-950 to-slate-950 p-6 text-right shadow-xl transition hover:border-amber-400 hover:shadow-amber-500/10"
        >
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_25%_30%,rgba(129,140,248,0.22),transparent_60%)] transition group-hover:opacity-90" />
          <div className="relative z-10">
            <div className="text-xs font-semibold text-sky-300">
              {savedCharacters.length} saved
            </div>
            <div className="text-2xl font-extrabold tracking-wide text-white drop-shadow">
              LOAD
            </div>
            <div className="text-2xl font-extrabold tracking-wide text-amber-300 drop-shadow">
              CHARACTER
            </div>
          </div>
        </button>

        {/* Expandable Saved Characters Drawer */}
        {showLoadList && (
          <div className="rounded-xl border border-slate-800 bg-slate-900/95 p-3 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Saved Characters
            </div>
            {savedCharacters.length === 0 ? (
              <p className="py-2 text-xs text-slate-400">
                No saved characters yet. Start a new character and click{" "}
                <strong className="text-slate-200">Save Character</strong> inside the builder!
              </p>
            ) : (
              savedCharacters.map((entry) => (
                <div
                  key={entry.saveId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2"
                >
                  <button
                    type="button"
                    onClick={() => onLoadCharacter(entry)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate text-sm font-bold text-amber-200">
                      {entry.name || "Unnamed Adventurer"}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Level {entry.level ?? 1} • {entry.ancestryId} • {entry.classId}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(entry)}
                    className="rounded border border-rose-500/40 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/15"
                  >
                    Delete
                  </button>
                </div>
              ))
            )}
            {pendingDelete && (
              <div className="rounded-lg border border-rose-500/50 bg-rose-950/40 p-3 space-y-2.5">
                <p className="text-xs text-rose-100">
                  Are you sure you want to delete{" "}
                  <strong className="font-bold text-white">
                    {pendingDelete.name || "Unnamed Adventurer"}
                  </strong>
                  ? This cannot be undone.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingDelete(null)}
                    className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-slate-500"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteCharacter(pendingDelete.saveId);
                      setPendingDelete(null);
                    }}
                    className="rounded border border-rose-500 bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-500"
                  >
                    Yes, Delete
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Utility Bars matching Pathbuilder 2e */}
        <div className="space-y-2 pt-1">
          <div className="w-full rounded-lg border border-slate-800 bg-slate-900 py-2 text-center text-xs font-medium text-slate-300">
            FF2E Ruleset • v1.0 Prototype
          </div>
        </div>
      </div>
    </div>
  );
}