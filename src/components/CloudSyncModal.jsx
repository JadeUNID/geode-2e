import React, { useEffect, useState } from "react";
import {
  normalizeCampaignCode,
  signUpEmailAccount,
  signInEmailAccount,
  signOutCloudAccount
} from "../services/firebaseSync";

/**
 * CloudSyncModal.jsx
 * ---------------------------------------------------------------------------
 * Two-tab online modal:
 *   1. Share with DM (Campaign Sync) — connect current character to a DM's
 *      live Campaign Code so HP, Conditions, Gear, and Stats sync live!
 *   2. Cloud Character Sync (Optional Account) — sign in with Email & Password
 *      to sync your full character roster between PC and Android for free.
 * ---------------------------------------------------------------------------
 */
export default function CloudSyncModal({
  isOpen,
  initialTab = "dm", // "dm" | "account"
  onClose,
  character,
  authUser,
  onJoinCampaign,
  onPushSnapshotNow,
  onLeaveCampaign,
  onSyncRosterNow,
  onOpenDMMode
}) {
  const [tab, setTab] = useState(initialTab);
  const [campaignCode, setCampaignCode] = useState("");
  const [playerName, setPlayerName] = useState(
    character?.campaignSync?.playerName || ""
  );

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
    }
  }, [isOpen, initialTab]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  // Account auth fields
  const [authMode, setAuthMode] = useState("signin"); // "signin" | "signup"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  if (!isOpen) return null;

  const activeSync = character?.campaignSync || null;
  const isAccountSignedIn = Boolean(authUser && !authUser.isAnonymous && authUser.email);

  const handleJoin = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setStatusMsg("");
    const code = normalizeCampaignCode(campaignCode);
    if (!code) {
      setErrorMsg("Enter the Campaign Code your DM shared with you.");
      return;
    }
    setBusy(true);
    try {
      await onJoinCampaign?.({ code, playerName: playerName.trim() || "Player" });
      setStatusMsg(`Connected to campaign ${code}! Your sheet now syncs live.`);
      setCampaignCode("");
    } catch (err) {
      setErrorMsg(err?.message || "Could not connect to campaign.");
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    setErrorMsg("");
    setStatusMsg("");
    setBusy(true);
    try {
      await onLeaveCampaign?.();
      setStatusMsg("Disconnected from DM campaign.");
    } catch (err) {
      setErrorMsg(err?.message || "Could not disconnect.");
    } finally {
      setBusy(false);
    }
  };

  const handleEmailAuth = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setStatusMsg("");
    if (!email.trim() || password.length < 6) {
      setErrorMsg("Enter a valid email and a password of at least 6 characters.");
      return;
    }
    setBusy(true);
    try {
      if (authMode === "signup") {
        await signUpEmailAccount(email.trim(), password);
        setStatusMsg("Account created! Syncing your characters...");
      } else {
        await signInEmailAccount(email.trim(), password);
        setStatusMsg("Signed in! Syncing your characters...");
      }
      setPassword("");
      await onSyncRosterNow?.();
      setStatusMsg("Signed in and synced all characters!");
    } catch (err) {
      const msg = String(err?.message || "Authentication failed.");
      if (msg.includes("email-already-in-use")) {
        setErrorMsg("That email already has an account — switch to Sign In.");
      } else if (msg.includes("invalid-credential") || msg.includes("wrong-password")) {
        setErrorMsg("Incorrect email or password.");
      } else {
        setErrorMsg(msg.replace(/^Firebase:\s*/i, ""));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setErrorMsg("");
    setStatusMsg("");
    setBusy(true);
    try {
      await signOutCloudAccount();
      setStatusMsg("Signed out. Your local characters stay safe on this device.");
    } catch (err) {
      setErrorMsg(err?.message || "Sign out failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleManualSync = async () => {
    setErrorMsg("");
    setStatusMsg("");
    setBusy(true);
    try {
      const res = await onSyncRosterNow?.();
      setStatusMsg(
        `Cloud sync complete! (${res?.roster?.length ?? 0} total character${
          (res?.roster?.length ?? 0) === 1 ? "" : "s"
        } synced)`
      );
    } catch (err) {
      setErrorMsg(err?.message || "Cloud sync failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950 px-5 py-4">
          <div>
            <h3 className="text-base font-extrabold text-white">
              Online Sync &amp; DM Sharing
            </h3>
            <p className="text-xs text-slate-400">
              Share your live sheet with a DM or back up characters across devices
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-bold text-slate-300 hover:border-amber-400"
          >
            Close
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 border-b border-slate-800 bg-slate-950/60 p-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setTab("dm");
              setErrorMsg("");
              setStatusMsg("");
            }}
            className={`rounded-xl px-3 py-2 text-xs font-extrabold transition ${
              tab === "dm"
                ? "bg-emerald-500 text-slate-950"
                : "border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600"
            }`}
          >
            Share with DM
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("account");
              setErrorMsg("");
              setStatusMsg("");
            }}
            className={`rounded-xl px-3 py-2 text-xs font-extrabold transition ${
              tab === "account"
                ? "bg-amber-500 text-slate-950"
                : "border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600"
            }`}
          >
            Cloud Account Sync
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {errorMsg && (
            <div className="rounded-xl border border-rose-500/50 bg-rose-950/40 px-3.5 py-2.5 text-xs font-semibold text-rose-200">
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div className="rounded-xl border border-emerald-500/50 bg-emerald-950/40 px-3.5 py-2.5 text-xs font-semibold text-emerald-200">
              {statusMsg}
            </div>
          )}

          {tab === "dm" ? (
            <div className="space-y-4">
              {activeSync?.code ? (
                <div className="space-y-3 rounded-xl border border-emerald-500/45 bg-emerald-950/20 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                      <span className="text-sm font-extrabold text-emerald-200">
                        Live Synced with DM
                      </span>
                    </div>
                    <span className="rounded-md border border-emerald-500/40 bg-slate-950 px-2 py-0.5 font-mono text-xs font-bold text-emerald-300">
                      {activeSync.code}
                    </span>
                  </div>
                  <div className="text-xs text-slate-300 space-y-1">
                    <div>
                      <strong className="text-white">Campaign:</strong>{" "}
                      {activeSync.campaignName || activeSync.code}
                    </div>
                    <div>
                      <strong className="text-white">Shared Character:</strong>{" "}
                      {character?.name || "Unnamed Adventurer"} (as{" "}
                      {activeSync.playerName || "Player"})
                    </div>
                    <p className="pt-1 text-[11px] text-slate-400">
                      Your stats, HP, conditions, and gear sync automatically. Any damage, healing, conditions, or loot sent by your DM will appear live on your sheet!
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onPushSnapshotNow?.();
                          setStatusMsg("Pushed latest sheet snapshot to DM!");
                        } catch (err) {
                          setErrorMsg(err?.message || "Sync failed.");
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                    >
                      Sync Now
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleLeave}
                      className="rounded-lg border border-rose-500/50 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      Disconnect Sheet
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleJoin} className="space-y-3">
                  <p className="text-xs leading-relaxed text-slate-300">
                    Share{" "}
                    <strong className="text-white">
                      {character?.name || "your active character"}
                    </strong>{" "}
                    live with your DM so they can see your stats for secret rolls and send live HP, Condition, Gear, or Gil updates.
                  </p>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      DM Campaign Code
                    </label>
                    <input
                      type="text"
                      value={campaignCode}
                      onChange={(e) => setCampaignCode(e.target.value.toUpperCase())}
                      placeholder="e.g. EORZEA-4821"
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-sm font-bold uppercase text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Your Player Name (shown to DM)
                    </label>
                    <input
                      type="text"
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      placeholder="e.g. Alex"
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {busy ? "Connecting..." : "Share This Character Live with DM"}
                  </button>
                </form>
              )}

              {onOpenDMMode && (
                <div className="border-t border-slate-800 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      onClose?.();
                      onOpenDMMode();
                    }}
                    className="flex w-full items-center justify-between rounded-xl border border-purple-500/40 bg-purple-500/10 px-4 py-2.5 text-xs font-bold text-purple-200 transition hover:bg-purple-500/20"
                  >
                    <span>Are you the DM? Open DM Mode Dashboard</span>
                    <span>→</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {isAccountSignedIn ? (
                <div className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-950/20 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-amber-200">
                      Cloud Sync Active
                    </span>
                    <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      Signed In
                    </span>
                  </div>
                  <div className="text-xs text-slate-300">
                    Signed in as <strong className="text-white">{authUser.email}</strong>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Saving a character automatically backs it up to your private cloud locker. Sign into this same account on your PC or Android phone to pull all your characters.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleManualSync}
                      className="rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                    >
                      {busy ? "Syncing..." : "Sync All Characters Now"}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleSignOut}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-slate-300 hover:border-rose-400 hover:text-rose-200"
                    >
                      Sign Out
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleEmailAuth} className="space-y-3">
                  <p className="text-xs leading-relaxed text-slate-300">
                    Create a free optional Cloud Sync account (Email &amp; Password) to back up and sync your characters across Windows, macOS, Linux, and Android.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setAuthMode("signin")}
                      className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition ${
                        authMode === "signin"
                          ? "border border-amber-400 bg-amber-500/20 text-amber-200"
                          : "border border-slate-800 bg-slate-950 text-slate-400"
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuthMode("signup")}
                      className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition ${
                        authMode === "signup"
                          ? "border border-amber-400 bg-amber-500/20 text-amber-200"
                          : "border border-slate-800 bg-slate-950 text-slate-400"
                      }`}
                    >
                      Create Account
                    </button>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Email
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Password (min 6 characters)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
                  >
                    {busy
                      ? "Please wait..."
                      : authMode === "signup"
                      ? "Create Free Sync Account"
                      : "Sign In & Sync Roster"}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
