import React, { useState } from "react";
import packageJson from "../../package.json";
import { APP_THEMES } from "./MenuSettingsDrawer";

function CrystalLogo({ className = "h-12 w-12" }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="ff2e-crystal-g1" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="50%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
        <linearGradient id="ff2e-crystal-g2" x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fef9c3" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.15" />
        </linearGradient>
      </defs>
      <polygon
        points="32,4 54,32 32,60 10,32"
        fill="url(#ff2e-crystal-g1)"
        stroke="#fcd34d"
        strokeWidth="2"
      />
      <polygon points="32,4 54,32 32,32" fill="url(#ff2e-crystal-g2)" />
      <polygon points="32,16 42,32 32,48 22,32" fill="#fef9c3" opacity="0.45" />
    </svg>
  );
}

export default function StartScreen({
  savedCharacters = [],
  ancestries = [],
  classes = [],
  theme = "dark",
  onChangeTheme,
  onNewCharacter,
  onLoadCharacter,
  onDeleteCharacter,
  onOpenQuickSearch,
  onOpenDMMode,
  onOpenBestiary,
  onOpenCloudSync,
  authUser = null,
  updateState = null,
  onCheckForUpdates,
  onInstallUpdate
}) {
  const [showLoadList, setShowLoadList] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [showBestiaryWarning, setShowBestiaryWarning] = useState(false);

  const latestChar = savedCharacters[0] || null;
  const resolveLabel = (list, id, fallback) =>
    list.find((x) => x.id === id)?.name || id || fallback;
  const isCloudSignedIn = Boolean(authUser && !authUser.isAnonymous && authUser.email);

  return (
    <div className="mobile-safe-top mobile-safe-bottom relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-slate-950 px-4 py-8 text-slate-100">
      {/* Subtle Ambient Glow */}
      <div className="pointer-events-none absolute -top-32 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-amber-500/10 blur-3xl" />

      <div className="relative z-10 w-full max-w-lg space-y-5">
        {/* Hero Header */}
        <div className="flex flex-col items-center text-center space-y-3 pb-1">
          <div className="flex h-18 w-18 items-center justify-center rounded-2xl border border-amber-500/40 bg-slate-900 shadow-xl">
            <CrystalLogo className="h-12 w-12" />
          </div>
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-[0.25em] text-amber-300">
              FF2E Toolkit • PF2E &amp; SF2E Coming Soon
            </div>
            <h1 className="mt-1 text-3xl font-black tracking-tight text-white">
              Geode 2E
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              All-in-one tabletop character builder &amp; GM suite • 38 Jobs • 30 Ancestries • Full Compendium
            </p>
          </div>
        </div>

        {/* Quick Continue Card (if saved characters exist) */}
        {latestChar && (
          <button
            type="button"
            onClick={() => onLoadCharacter(latestChar)}
            className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-amber-500/45 bg-slate-900 px-5 py-4 text-left shadow-lg transition hover:border-amber-400"
          >
            <div className="min-w-0">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                Continue Latest Build
              </div>
              <div className="mt-0.5 truncate text-lg font-extrabold text-white">
                {latestChar.name || "Unnamed Adventurer"}
              </div>
              <div className="text-xs text-slate-400">
                Level {latestChar.level ?? 1} •{" "}
                {resolveLabel(ancestries, latestChar.ancestryId, "No Ancestry")} •{" "}
                {resolveLabel(classes, latestChar.classId, "No Class")}
              </div>
            </div>
            <span className="shrink-0 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2 text-xs font-extrabold text-amber-200 transition group-hover:bg-amber-500 group-hover:text-slate-950">
              Resume →
            </span>
          </button>
        )}

        {/* Primary Action Grid */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={onNewCharacter}
            className="group relative flex h-36 flex-col justify-between overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 p-5 text-left shadow-lg transition hover:border-amber-400"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-lg font-extrabold text-emerald-300">
              +
            </span>
            <div>
              <div className="text-lg font-extrabold text-white group-hover:text-amber-300">
                New Character
              </div>
              <div className="text-xs text-slate-400">
                Start a fresh Level 1–20 build
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setShowLoadList((prev) => !prev)}
            className="group relative flex h-36 flex-col justify-between overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 p-5 text-left shadow-lg transition hover:border-amber-400"
          >
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-500/40 bg-sky-500/15 font-mono text-sm font-extrabold text-sky-300">
                {savedCharacters.length}
              </span>
              <span className="text-xs font-bold text-slate-400">
                {showLoadList ? "Hide ▾" : "Browse ▸"}
              </span>
            </div>
            <div>
              <div className="text-lg font-extrabold text-white group-hover:text-amber-300">
                Load Character
              </div>
              <div className="text-xs text-slate-400">
                Open a saved build ({savedCharacters.length})
              </div>
            </div>
          </button>
        </div>

        {/* DM Mode & Cloud Sync Row */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {onOpenDMMode && (
            <button
              type="button"
              onClick={onOpenDMMode}
              className="group flex items-center justify-between gap-3 rounded-2xl border border-purple-500/45 bg-purple-950/20 px-4 py-3.5 text-left shadow-lg transition hover:border-purple-400 hover:bg-purple-950/35"
            >
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-purple-200 group-hover:text-white">
                  DM Mode
                </div>
                <div className="text-[11px] text-slate-400">
                  Live party sheets, Check Hidden Roll DCs, and DM Notes
                </div>
              </div>
              <span className="shrink-0 rounded-lg border border-purple-500/40 bg-purple-500/15 px-2.5 py-1 text-xs font-extrabold text-purple-200">
                Live →
              </span>
            </button>
          )}

          {onOpenCloudSync && (
            <button
              type="button"
              onClick={onOpenCloudSync}
              className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3.5 text-left shadow-lg transition hover:border-amber-400"
            >
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-white group-hover:text-amber-300">
                  Cloud Sync
                </div>
                <div
                  className={`text-[11px] text-slate-400 ${
                    isCloudSignedIn ? "break-all" : "leading-snug"
                  }`}
                >
                  {isCloudSignedIn ? authUser.email : "Sync characters across all platforms"}
                </div>
              </div>
              <span
                className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold ${
                  isCloudSignedIn
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                    : "border-slate-700 bg-slate-950 text-slate-300"
                }`}
              >
                {isCloudSignedIn ? "Synced" : "Sign In"}
              </span>
            </button>
          )}
        </div>

        {/* Bestiary Row (opens Player Spoiler Warning before launching) */}
        {onOpenBestiary && (
          <button
            type="button"
            onClick={() => setShowBestiaryWarning(true)}
            className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-rose-500/40 bg-rose-950/15 px-4 py-3.5 text-left shadow-lg transition hover:border-rose-400 hover:bg-rose-950/30"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-extrabold text-rose-200 group-hover:text-white">
                <span>Bestiary</span>
                <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-300">
                  FF2E + PF2E
                </span>
              </div>
              <div className="text-[11px] text-slate-400">
                Browse 2,500+ creatures &amp; statblocks (FF2E Core Bestiary &amp; PF2E Monster Core)
              </div>
            </div>
            <span className="shrink-0 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-xs font-extrabold text-rose-200">
              Open →
            </span>
          </button>
        )}

        {/* Expandable Saved Characters Drawer */}
        {showLoadList && (
          <div className="space-y-2 rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                Saved Characters
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                {savedCharacters.length} total
              </span>
            </div>
            {savedCharacters.length === 0 ? (
              <p className="py-3 text-center text-xs text-slate-400">
                No saved characters yet. Create a character and use{" "}
                <strong className="text-slate-200">Menu → Save Character</strong>.
              </p>
            ) : (
              <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                {savedCharacters.map((entry) => (
                  <div
                    key={entry.saveId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => onLoadCharacter(entry)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate text-sm font-bold text-amber-200 hover:underline">
                        {entry.name || "Unnamed Adventurer"}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Lv {entry.level ?? 1} •{" "}
                        {resolveLabel(ancestries, entry.ancestryId, "No Ancestry")} •{" "}
                        {resolveLabel(classes, entry.classId, "No Class")}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete(entry)}
                      className="rounded-lg border border-rose-500/40 px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/15"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            )}

            {pendingDelete && (
              <div className="space-y-2.5 rounded-xl border border-rose-500/50 bg-rose-950/30 p-3">
                <p className="text-xs text-rose-200">
                  Delete{" "}
                  <strong className="font-bold text-white">
                    {pendingDelete.name || "Unnamed Adventurer"}
                  </strong>
                  ? This cannot be undone.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingDelete(null)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-semibold text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteCharacter(pendingDelete.saveId);
                      setPendingDelete(null);
                    }}
                    className="rounded-lg border border-rose-500 bg-rose-600 px-3 py-1 text-xs font-bold text-white"
                  >
                    Yes, Delete
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Compendium Quick Search + Theme Strip */}
        <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/90 p-4">
          {onOpenQuickSearch && (
            <button
              type="button"
              onClick={onOpenQuickSearch}
              className="flex w-full items-center justify-between rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-xs font-semibold text-slate-300 transition hover:border-amber-400 hover:text-white"
            >
              <span>Quick Search Rules Compendium</span>
              <kbd className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                Ctrl+K
              </kbd>
            </button>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Theme
            </span>
            <div className="flex flex-wrap gap-1.5">
              {APP_THEMES.map((t) => {
                const active = theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChangeTheme?.(t.id)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                      active
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {t.name.split(" ")[0]}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Live Synced Version Pill + Check for Updates Button */}
        <div className="flex flex-col items-center gap-2 pt-1">
          <div className="flex flex-wrap items-center justify-center gap-2.5 text-xs font-semibold text-slate-500">
            <span>Geode 2E • v{packageJson.version}</span>
            {onCheckForUpdates && (
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={async () => {
                  setCheckingUpdate(true);
                  try {
                    await onCheckForUpdates();
                  } finally {
                    setCheckingUpdate(false);
                  }
                }}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-slate-300 transition hover:border-amber-400 hover:text-amber-200 disabled:opacity-50"
              >
                {checkingUpdate ? "Checking..." : "Check for Updates"}
              </button>
            )}
          </div>

          {(updateState?.status === "update-available" ||
            updateState?.status === "available") && (
            <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-emerald-500/45 bg-emerald-950/30 px-3.5 py-2 text-xs text-emerald-200">
              <span>
                Update available: <strong>v{updateState.latestVersion}</strong>
              </span>
              {onInstallUpdate && (
                <button
                  type="button"
                  onClick={() => onInstallUpdate(updateState)}
                  className="rounded-md bg-emerald-500 px-2.5 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-emerald-400"
                >
                  Download Update
                </button>
              )}
            </div>
          )}
          {updateState?.status === "up-to-date" && (
            <div className="text-[11px] font-semibold text-emerald-400">
              ✓ You&apos;re on the latest version (v{packageJson.version})
            </div>
          )}
          {updateState?.status === "error" && (
            <div className="text-[11px] font-semibold text-rose-300">
              {updateState.error || updateState.message || "Could not check for updates right now."}
            </div>
          )}
        </div>
      </div>

      {/* Player Spoiler Warning Modal before entering Bestiary */}
      {showBestiaryWarning && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          onClick={() => setShowBestiaryWarning(false)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-2xl border border-rose-500/50 bg-slate-900 p-5 text-slate-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-rose-400">
                ⚠ Player Spoiler Warning
              </div>
              <h3 className="text-lg font-extrabold text-white">
                Enter the Bestiary?
              </h3>
            </div>
            <p className="text-xs leading-relaxed text-slate-300">
              The Bestiary contains full creature statblocks—including{" "}
              <strong className="text-white">
                AC, HP, resistances, weaknesses, and special abilities
              </strong>{" "}
              from both FF2E and PF2E. If you are a player in a campaign, browsing
              monsters here may spoil encounters your Game Master has planned.
            </p>
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => setShowBestiaryWarning(false)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                Go Back
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowBestiaryWarning(false);
                  onOpenBestiary?.();
                }}
                className="rounded-lg bg-rose-500 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-400"
              >
                Continue to Bestiary
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}