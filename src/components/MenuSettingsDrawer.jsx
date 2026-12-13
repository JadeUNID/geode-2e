import React, { useState } from "react";
import packageJson from "../../package.json";
import {
  RELEASES_PAGE_URL,
  isElectronDesktop
} from "../services/appUpdater";

export const APP_THEMES = [
  {
    id: "dark",
    name: "Obsidian Dark",
    desc: "Sleek pure charcoal & black",
    swatches: ["#09090b", "#131316", "#f59e0b"]
  },
  {
    id: "neutral",
    name: "Neutral Grey",
    desc: "Balanced studio greyscale",
    swatches: ["#18181b", "#222226", "#d4d4d8"]
  },
  {
    id: "light",
    name: "Clean Light",
    desc: "Bright white & dark ink",
    swatches: ["#f3f4f6", "#ffffff", "#d97706"]
  },
  {
    id: "parchment",
    name: "Warm Parchment",
    desc: "Cozy tabletop ivory & sepia",
    swatches: ["#efe8d8", "#faf6ec", "#b45309"]
  },
  {
    id: "classic",
    name: "Classic Blue",
    desc: "Original navy slate theme",
    swatches: ["#020617", "#0f172a", "#f59e0b"]
  }
];

/**
 * MenuSettingsDrawer.jsx
 * ---------------------------------------------------------------------------
 * Clean top-left Menu & Settings drawer housing Main Menu, Save, Characters,
 * Tools (Dice Calculator), Copy Build JSON, Color Theme switcher, App Updater,
 * Reset Build, and live Build Version.
 * ---------------------------------------------------------------------------
 */
export default function MenuSettingsDrawer({
  isOpen,
  onClose,
  theme = "dark",
  onChangeTheme,
  enableLimitBreaks = false,
  onToggleLimitBreaks,
  rosterCount = 1,
  campaignCode = null,
  cloudEmail = null,
  onGoMainMenu,
  onSaveCharacter,
  onOpenCharacters,
  onOpenTools,
  onOpenCloudSync,
  onOpenDMMode,
  onCopyJson,
  onOpenResetBuild,
  updateState = null,
  onCheckForUpdates,
  onInstallUpdate
}) {
  const [checking, setChecking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(null);

  if (!isOpen) return null;

  const handleCheckUpdates = async () => {
    if (!onCheckForUpdates) return;
    setChecking(true);
    try {
      await onCheckForUpdates();
    } finally {
      setChecking(false);
    }
  };

  const handleInstallClick = async () => {
    if (!onInstallUpdate || !updateState) return;
    setDownloading(true);
    setDownloadProgress(null);
    try {
      await onInstallUpdate(updateState, (prog) => setDownloadProgress(prog));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex bg-black/75 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        className="mobile-safe-top mobile-safe-bottom flex h-full w-full max-w-xs flex-col justify-between overflow-y-auto border-r border-slate-800 bg-slate-900 p-5 text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-5">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-widest text-amber-300">
                FF2E Character Builder
              </div>
              <h2 className="text-base font-extrabold text-white">
                Menu &amp; Settings
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-bold text-slate-300 hover:border-amber-400"
            >
              ✕
            </button>
          </div>

          {/* Character & Navigation Actions */}
          <div className="space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Character &amp; Navigation
            </div>

            <button
              type="button"
              onClick={() => {
                onClose?.();
                onGoMainMenu?.();
              }}
              className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-left text-xs font-bold text-slate-200 transition hover:border-amber-400/70"
            >
              <span>← Main Menu</span>
              <span className="text-slate-500">Home</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onSaveCharacter?.();
                onClose?.();
              }}
              className="flex w-full items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2.5 text-left text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/25"
            >
              <span>Save Character</span>
              <span className="text-[10px] uppercase text-emerald-300/80">
                {cloudEmail ? "Local + Cloud" : "Local"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose?.();
                onOpenCharacters?.();
              }}
              className="flex w-full items-center justify-between rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-left text-xs font-bold text-amber-200 transition hover:bg-amber-500/20"
            >
              <span>Characters Roster</span>
              <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] text-amber-300">
                {rosterCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose?.();
                onOpenTools?.();
              }}
              className="flex w-full items-center justify-between rounded-xl border border-teal-500/40 bg-teal-500/10 px-3.5 py-2.5 text-left text-xs font-bold text-teal-200 transition hover:bg-teal-500/20"
            >
              <span>🎲 Tools (Dice Calculator)</span>
              <span className="text-[10px] text-teal-300/90">Utilities</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onCopyJson?.();
                onClose?.();
              }}
              className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-left text-xs font-bold text-slate-200 transition hover:border-amber-400/70"
            >
              <span>Copy Build JSON</span>
              <span className="text-[10px] text-slate-500">Clipboard</span>
            </button>
          </div>

          {/* Online: Share with DM, DM Mode & Cloud Sync */}
          <div className="space-y-2 border-t border-slate-800 pt-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-purple-300">
              Online • DM Mode &amp; Cloud Sync
            </div>

            <button
              type="button"
              onClick={() => {
                onClose?.();
                onOpenCloudSync?.("dm");
              }}
              className="flex w-full items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-left text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/20"
            >
              <span>Share Sheet with DM</span>
              <span className="rounded bg-slate-950 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                {campaignCode ? campaignCode : "Join"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose?.();
                onOpenDMMode?.();
              }}
              className="flex w-full items-center justify-between rounded-xl border border-purple-500/40 bg-purple-500/10 px-3.5 py-2.5 text-left text-xs font-bold text-purple-200 transition hover:bg-purple-500/20"
            >
              <span>Open DM Mode Dashboard</span>
              <span className="text-[10px] text-purple-300">Host</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose?.();
                onOpenCloudSync?.("account");
              }}
              className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-left text-xs font-bold text-slate-200 transition hover:border-amber-400/70"
            >
              <span>Cloud Character Sync</span>
              <span className="max-w-[110px] truncate text-[10px] text-amber-300">
                {cloudEmail ? cloudEmail : "Sign In"}
              </span>
            </button>
          </div>

          {/* Settings: Variant Rules (Limit Break System Toggle) */}
          <div className="space-y-2.5 border-t border-slate-800 pt-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Settings • Variant Rules
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="text-xs font-bold text-white">
                  Limit Break System
                </div>
                <div className="text-[10px] leading-snug text-slate-400">
                  Enables Limit Break Style (Lv 1 &amp; 10) and Limit Break Feats on your build.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(enableLimitBreaks)}
                aria-label="Toggle Limit Break System"
                onClick={() => onToggleLimitBreaks?.(!enableLimitBreaks)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                  enableLimitBreaks
                    ? "border-cyan-400/70 bg-cyan-500"
                    : "border-slate-700 bg-slate-800"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    enableLimitBreaks ? "translate-x-5" : "translate-x-1"
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Settings: Color Theme */}
          <div className="space-y-2.5 border-t border-slate-800 pt-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Settings • Color Theme
            </div>
            <div className="space-y-1.5">
              {APP_THEMES.map((t) => {
                const active = theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChangeTheme?.(t.id)}
                    className={`flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-left transition ${
                      active
                        ? "border-amber-400 bg-amber-500/15"
                        : "border-slate-800 bg-slate-950 hover:border-slate-600"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">
                        {t.name}
                      </div>
                      <div className="text-[10px] text-slate-400">{t.desc}</div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {t.swatches.map((hex, i) => (
                        <span
                          key={i}
                          style={{ backgroundColor: hex }}
                          className="h-4 w-4 rounded-full border border-slate-600/80 shadow-sm"
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* App Updates (Built-In Updater) */}
          <div className="space-y-2 border-t border-slate-800 pt-4">
            <div className="flex items-center justify-between">
              <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                App Updates
              </div>
              <span className="font-mono text-[10px] text-slate-400">
                v{packageJson.version}
              </span>
            </div>

            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={checking || downloading}
                  onClick={handleCheckUpdates}
                  className="flex-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-sky-200 transition hover:bg-sky-500/25 disabled:opacity-50"
                >
                  {checking ? "Checking..." : "Check for Updates"}
                </button>
                <a
                  href={updateState?.releaseUrl || RELEASES_PAGE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-slate-300 hover:border-amber-400 hover:text-white"
                >
                  Releases ↗
                </a>
              </div>

              {updateState && (
                <div
                  className={`rounded-lg border px-2.5 py-2 text-[11px] leading-snug ${
                    updateState.status === "update-available"
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                      : updateState.status === "up-to-date"
                      ? "border-slate-800 bg-slate-900/70 text-slate-300"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                  }`}
                >
                  <div className="font-semibold">{updateState.message}</div>

                  {updateState.status === "update-available" && (
                    <div className="mt-2 space-y-1.5">
                      <button
                        type="button"
                        disabled={downloading}
                        onClick={handleInstallClick}
                        className="w-full rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                      >
                        {downloading
                          ? downloadProgress?.percent != null
                            ? `Downloading... ${downloadProgress.percent}%`
                            : "Downloading Update..."
                          : isElectronDesktop() && updateState.matchedAsset
                          ? `Download & Install v${updateState.latestVersion}`
                          : `Download v${updateState.latestVersion}`}
                      </button>
                      {downloading && downloadProgress?.percent != null && (
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full bg-emerald-400 transition-all"
                            style={{ width: `${downloadProgress.percent}%` }}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Danger Zone: Reset Build */}
          <div className="space-y-2 border-t border-slate-800 pt-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-rose-400">
              Danger Zone
            </div>
            <button
              type="button"
              onClick={() => {
                onClose?.();
                onOpenResetBuild?.();
              }}
              className="flex w-full items-center justify-between rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-left text-xs font-bold text-rose-200 transition hover:bg-rose-500/20"
            >
              <span>Reset Current Build</span>
              <span className="text-[10px] text-rose-300/80">Confirm</span>
            </button>
          </div>
        </div>

        {/* Footer Version */}
        <div className="mt-6 border-t border-slate-800 pt-3 text-center text-[11px] font-semibold text-slate-400">
          FF2E Character Builder • v{packageJson.version}
        </div>
      </aside>
    </div>
  );
}
