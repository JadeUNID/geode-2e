import React, { useEffect, useMemo, useState } from "react";
import conditionsData from "../data/conditions.json";
import equipmentData from "../data/equipment.json";
import DMInitiativeTracker from "./DMInitiativeTracker";
import { fuzzyFilterAndSort } from "../utils/fuzzySearch";
import {
  createCampaign,
  openOrReclaimCampaign,
  subscribeToCampaignMembers,
  subscribeToDMNotes,
  saveDMNote,
  sendDMCommand,
  removeMemberFromCampaign,
  loadSavedDMCampaigns,
  forgetDMCampaign,
  normalizeCampaignCode
} from "../services/firebaseSync";

function formatSigned(n) {
  const num = Number(n) || 0;
  return num >= 0 ? `+${num}` : `${num}`;
}

export default function DMModeScreen({
  onBack,
  onGoBuilder,
  onOpenQuickSearch,
  onOpenTools,
  onOpenBestiary,
  showToast
}) {
  const [activeCampaign, setActiveCampaign] = useState(null); // { code, name }
  const [recentCampaigns, setRecentCampaigns] = useState(() =>
    loadSavedDMCampaigns()
  );

  // Lobby form state
  const [newName, setNewName] = useState("");
  const [newPasscode, setNewPasscode] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [joinPasscode, setJoinPasscode] = useState("");
  const [lobbyBusy, setLobbyBusy] = useState(false);
  const [lobbyError, setLobbyError] = useState("");

  // Live campaign data
  const [members, setMembers] = useState([]);
  const [dmNotesMap, setDmNotesMap] = useState({});
  const [draftNotes, setDraftNotes] = useState({});
  const [savingNoteId, setSavingNoteId] = useState(null);
  const [savedNoteFlash, setSavedNoteFlash] = useState(null);
  const [openNotesId, setOpenNotesId] = useState(null);
  const [showSecretTable, setShowSecretTable] = useState(true);
  const [showInitiativeTracker, setShowInitiativeTracker] = useState(true);

  // Quick HP / Temp HP input per member
  const [hpEditState, setHpEditState] = useState(null); // { memberId, mode: "damage"|"heal"|"tempHP", value: "" }

  // Condition picker modal for a member
  const [condModalMember, setCondModalMember] = useState(null);
  const [condSearch, setCondSearch] = useState("");
  const [condValue, setCondValue] = useState(1);

  // Loot / Gear / Gil giver modal for a member
  const [gearModalMember, setGearModalMember] = useState(null);
  const [gearSearch, setGearSearch] = useState("");
  const [gilDeltaInput, setGilDeltaInput] = useState("");
  const [customItemName, setCustomItemName] = useState("");
  const [customItemDesc, setCustomItemDesc] = useState("");

  // Full sheet inspector modal
  const [inspectMemberId, setInspectMemberId] = useState(null);
  const [inspectTab, setInspectTab] = useState("skills"); // "skills" | "gear" | "spells" | "feats" | "dmnotes"

  // Live Player Roll History browser modal
  const [showPlayerRollsModal, setShowPlayerRollsModal] = useState(false);
  const [rollFilterMemberId, setRollFilterMemberId] = useState("ALL");
  const [rollSearchQuery, setRollSearchQuery] = useState("");

  // Flat equipment catalog for DM Loot Giver
  const flatCatalog = useMemo(() => {
    const out = [];
    for (const [secKey, list] of Object.entries(equipmentData || {})) {
      if (!Array.isArray(list)) continue;
      for (const it of list) {
        if (!it?.name) continue;
        out.push({
          ...it,
          _section: secKey
        });
      }
    }
    return out;
  }, []);

  const filteredGearCatalog = useMemo(() => {
    const q = gearSearch.trim();
    if (!q) return flatCatalog.slice(0, 40);
    return fuzzyFilterAndSort(
      flatCatalog,
      q,
      (it) => it.name || "",
      (it) => `${it.pbSubcategory || ""} ${(it.traits || []).join(" ")}`
    ).slice(0, 50);
  }, [flatCatalog, gearSearch]);

  const filteredConditions = useMemo(() => {
    const q = condSearch.trim();
    if (!q) return conditionsData;
    return fuzzyFilterAndSort(
      conditionsData,
      q,
      (c) => c.name || "",
      (c) => `${c.summary || ""} ${c.description || ""}`
    );
  }, [condSearch]);

  // Subscribe live to members & private DM notes when a campaign is open
  useEffect(() => {
    if (!activeCampaign?.code) return undefined;
    const unsubMembers = subscribeToCampaignMembers(
      activeCampaign.code,
      (list) => setMembers(list),
      (err) => {
        showToast?.(`Campaign sync error: ${err?.message || "Permission denied"}`);
      }
    );
    const unsubNotes = subscribeToDMNotes(
      activeCampaign.code,
      (map) => {
        setDmNotesMap(map);
        setDraftNotes((prev) => {
          const next = { ...prev };
          for (const [k, v] of Object.entries(map)) {
            if (next[k] === undefined) next[k] = v;
          }
          return next;
        });
      },
      () => {}
    );
    return () => {
      unsubMembers();
      unsubNotes();
    };
  }, [activeCampaign?.code]);

  const inspectMember = useMemo(
    () => members.find((m) => m.memberId === inspectMemberId) || null,
    [members, inspectMemberId]
  );

  // Unified live roll log across all connected players in this campaign
  const allPlayerRolls = useMemo(() => {
    const out = [];
    for (const m of members) {
      const rolls = Array.isArray(m.recentRolls) ? m.recentRolls : [];
      for (const r of rolls) {
        if (!r) continue;
        out.push({
          ...r,
          memberId: m.memberId,
          characterName: m.characterName || "Unnamed Adventurer",
          playerName: m.playerName || "Player"
        });
      }
    }
    out.sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));
    return out;
  }, [members]);

  const filteredPlayerRolls = useMemo(() => {
    const q = rollSearchQuery.trim().toLowerCase();
    return allPlayerRolls.filter((r) => {
      if (rollFilterMemberId !== "ALL" && r.memberId !== rollFilterMemberId) {
        return false;
      }
      if (!q) return true;
      const hay = `${r.characterName} ${r.playerName} ${r.label || ""} ${r.expression || ""} ${r.isNat20 ? "nat 20 critical" : ""} ${r.isNat1 ? "nat 1 fumble" : ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [allPlayerRolls, rollFilterMemberId, rollSearchQuery]);

  const handleCreateCampaign = async (e) => {
    e.preventDefault();
    setLobbyError("");
    setLobbyBusy(true);
    try {
      const created = await createCampaign({
        name: newName.trim() || "Eorzea Campaign",
        passcode: newPasscode.trim()
      });
      setActiveCampaign(created);
      setRecentCampaigns(loadSavedDMCampaigns());
      setNewName("");
      setNewPasscode("");
      showToast?.(`Campaign "${created.name}" created! Invite code: ${created.code}`);
    } catch (err) {
      setLobbyError(err?.message || "Could not create campaign.");
    } finally {
      setLobbyBusy(false);
    }
  };

  const handleOpenCampaign = async (codeToOpen, passcodeToUse = "") => {
    setLobbyError("");
    setLobbyBusy(true);
    try {
      const opened = await openOrReclaimCampaign({
        code: codeToOpen,
        passcode: passcodeToUse
      });
      setActiveCampaign(opened);
      setRecentCampaigns(loadSavedDMCampaigns());
      setJoinCode("");
      setJoinPasscode("");
    } catch (err) {
      setLobbyError(err?.message || "Could not open campaign.");
    } finally {
      setLobbyBusy(false);
    }
  };

  const dispatchCommand = async (member, type, payload, toastMsg) => {
    if (!activeCampaign?.code || !member) return;
    try {
      await sendDMCommand(activeCampaign.code, {
        targetMemberId: member.memberId,
        targetOwnerUid: member.ownerUid,
        type,
        payload
      });
      if (toastMsg) showToast?.(toastMsg);
    } catch (err) {
      showToast?.(`Failed to send update: ${err?.message || "Error"}`);
    }
  };

  const handleSubmitHpEdit = async (e, member) => {
    e.preventDefault();
    if (!hpEditState) return;
    const amt = Math.max(0, Math.floor(Number(hpEditState.value) || 0));
    if (amt <= 0 && hpEditState.mode !== "tempHP") {
      setHpEditState(null);
      return;
    }
    const label =
      hpEditState.mode === "damage"
        ? `Sent ${amt} damage to ${member.characterName}`
        : hpEditState.mode === "heal"
        ? `Healed ${member.characterName} for ${amt} HP`
        : `Set ${member.characterName}'s Temp HP to ${amt}`;
    await dispatchCommand(member, hpEditState.mode, { amount: amt }, label);
    setHpEditState(null);
  };

  const handleSavePrivateNote = async (memberId) => {
    if (!activeCampaign?.code) return;
    setSavingNoteId(memberId);
    try {
      const txt = draftNotes[memberId] ?? dmNotesMap[memberId] ?? "";
      await saveDMNote(activeCampaign.code, memberId, txt);
      setSavedNoteFlash(memberId);
      setTimeout(() => {
        setSavedNoteFlash((cur) => (cur === memberId ? null : cur));
      }, 1500);
    } catch (err) {
      showToast?.(`Could not save DM note: ${err?.message || "Error"}`);
    } finally {
      setSavingNoteId(null);
    }
  };

  // =========================================================================
  // VIEW 1: DM CAMPAIGN LOBBY (Create or Open Campaign)
  // =========================================================================
  if (!activeCampaign) {
    return (
      <div className="mobile-safe-top mobile-safe-bottom min-h-screen bg-slate-950 px-4 py-6 text-slate-100">
        <div className="mx-auto max-w-3xl space-y-6">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-widest text-purple-300">
                Geode 2E • Live Tabletop Sync
              </div>
              <h1 className="text-2xl font-black text-white">DM Mode</h1>
              <p className="text-xs text-slate-400">
                View your party&apos;s sheets live, check secret-roll stats, manage HP/Conditions/Gear, and keep private DM notes.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onOpenQuickSearch && (
                <button
                  type="button"
                  onClick={onOpenQuickSearch}
                  title="Quick Wiki Search (Ctrl+K)"
                  className="flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
                >
                  <span>🔍 Wiki</span>
                  <kbd className="hidden rounded bg-slate-950/70 px-1.5 py-0.5 font-mono text-[10px] text-sky-300 sm:inline">
                    Ctrl+K
                  </kbd>
                </button>
              )}
              {onOpenBestiary && (
                <button
                  type="button"
                  onClick={onOpenBestiary}
                  className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
                >
                  📖 Bestiary
                </button>
              )}
              {onOpenTools && (
                <button
                  type="button"
                  onClick={onOpenTools}
                  className="rounded-xl border border-teal-500/40 bg-teal-500/15 px-3 py-2 text-xs font-bold text-teal-200 hover:bg-teal-500/25"
                >
                  🎲 Tools
                </button>
              )}
              <button
                type="button"
                onClick={onBack}
                className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-200 hover:border-amber-400"
              >
                ← Back
              </button>
            </div>
          </header>

          {lobbyError && (
            <div className="rounded-xl border border-rose-500/50 bg-rose-950/40 px-4 py-3 text-xs font-semibold text-rose-200">
              {lobbyError}
            </div>
          )}

          {/* Recent Campaigns */}
          {recentCampaigns.length > 0 && (
            <section className="space-y-2.5 rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
              <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                Your Recent Campaigns
              </div>
              <div className="space-y-2">
                {recentCampaigns.map((c) => (
                  <div
                    key={c.code}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 px-4 py-3"
                  >
                    <div>
                      <div className="text-sm font-bold text-white">{c.name}</div>
                      <div className="font-mono text-xs text-purple-300">
                        Code: {c.code}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={lobbyBusy}
                        onClick={() => handleOpenCampaign(c.code)}
                        className="rounded-lg bg-purple-500 px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-purple-400 disabled:opacity-50"
                      >
                        Open Dashboard →
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          forgetDMCampaign(c.code);
                          setRecentCampaigns(loadSavedDMCampaigns());
                        }}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-400 hover:border-rose-400 hover:text-rose-200"
                        title="Remove from recent list"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* Create New Campaign */}
            <form
              onSubmit={handleCreateCampaign}
              className="space-y-3.5 rounded-2xl border border-purple-500/40 bg-slate-900/90 p-5"
            >
              <div>
                <h2 className="text-base font-extrabold text-white">
                  Create New Campaign
                </h2>
                <p className="text-xs text-slate-400">
                  Generates a unique invite code for your players to share their sheets live.
                </p>
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Campaign Name
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Shadows of Eorzea"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-purple-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  DM Passcode (Recommended)
                </label>
                <input
                  type="password"
                  value={newPasscode}
                  onChange={(e) => setNewPasscode(e.target.value)}
                  placeholder="Lets you open this campaign on other devices"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-purple-400 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={lobbyBusy}
                className="w-full rounded-xl bg-purple-500 px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-purple-400 disabled:opacity-50"
              >
                {lobbyBusy ? "Creating..." : "+ Host New Campaign"}
              </button>
            </form>

            {/* Open / Reclaim Existing Campaign */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleOpenCampaign(joinCode, joinPasscode);
              }}
              className="space-y-3.5 rounded-2xl border border-slate-800 bg-slate-900/90 p-5"
            >
              <div>
                <h2 className="text-base font-extrabold text-white">
                  Open Existing Campaign
                </h2>
                <p className="text-xs text-slate-400">
                  Enter your Campaign Code (and DM Passcode if switching devices).
                </p>
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Campaign Code
                </label>
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) =>
                    setJoinCode(normalizeCampaignCode(e.target.value))
                  }
                  placeholder="e.g. EORZEA-4821"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 font-mono text-sm font-bold uppercase text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  DM Passcode (if opening on a new device)
                </label>
                <input
                  type="password"
                  value={joinPasscode}
                  onChange={(e) => setJoinPasscode(e.target.value)}
                  placeholder="Optional on original device"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={lobbyBusy}
                className="w-full rounded-xl border border-amber-400/60 bg-amber-500/20 px-4 py-2.5 text-xs font-extrabold text-amber-200 transition hover:bg-amber-500 hover:text-slate-950 disabled:opacity-50"
              >
                {lobbyBusy ? "Opening..." : "Open Campaign Dashboard"}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: LIVE DM CAMPAIGN DASHBOARD
  // =========================================================================
  return (
    <div className="mobile-safe-top mobile-safe-bottom min-h-screen bg-slate-950 px-3 py-5 text-slate-100 sm:px-6">
      <div className="mx-auto max-w-7xl space-y-5">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-purple-500/40 bg-slate-900/95 px-5 py-4 shadow-xl">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-purple-300">
                DM Mode • Live Campaign
              </span>
              <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                {members.length} Player{members.length === 1 ? "" : "s"} Connected
              </span>
            </div>
            <h1 className="mt-0.5 truncate text-xl font-black text-white">
              {activeCampaign.name}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(activeCampaign.code);
                showToast?.(`Copied Campaign Code "${activeCampaign.code}"!`);
              }}
              className="flex items-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-3.5 py-2 font-mono text-xs font-extrabold text-emerald-200 transition hover:bg-emerald-500/25"
              title="Click to copy invite code for your players"
            >
              <span>Invite Code: {activeCampaign.code}</span>
              <span className="rounded bg-slate-950/70 px-1.5 py-0.5 text-[10px]">
                Copy
              </span>
            </button>

            {onOpenQuickSearch && (
              <button
                type="button"
                onClick={onOpenQuickSearch}
                title="Quick Wiki Search (Ctrl+K)"
                className="flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
              >
                <span>🔍 Wiki</span>
                <kbd className="hidden rounded bg-slate-950/70 px-1.5 py-0.5 font-mono text-[10px] text-sky-300 sm:inline">
                  Ctrl+K
                </kbd>
              </button>
            )}

            {onOpenBestiary && (
              <button
                type="button"
                onClick={onOpenBestiary}
                className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
              >
                📖 Bestiary
              </button>
            )}

            {onOpenTools && (
              <button
                type="button"
                onClick={onOpenTools}
                className="rounded-xl border border-teal-500/40 bg-teal-500/15 px-3 py-2 text-xs font-bold text-teal-200 hover:bg-teal-500/25"
              >
                🧰 Tools
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowPlayerRollsModal(true)}
              className="flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
            >
              <span>🎲 Player Rolls</span>
              <span className="rounded bg-slate-950/75 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                {allPlayerRolls.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowInitiativeTracker((v) => !v)}
              className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                showInitiativeTracker
                  ? "border-amber-400 bg-amber-500/20 text-amber-200"
                  : "border-slate-700 bg-slate-950 text-slate-200 hover:border-amber-400"
              }`}
            >
              ⚔ {showInitiativeTracker ? "Hide Initiative" : "Initiative"}
            </button>

            <button
              type="button"
              onClick={() => setShowSecretTable((v) => !v)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-slate-200 hover:border-amber-400"
            >
              {showSecretTable ? "Hide Secret Roll Table" : "Show Secret Roll Table"}
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveCampaign(null);
                setMembers([]);
              }}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-slate-300 hover:border-purple-400"
            >
              Switch Campaign
            </button>

            <button
              type="button"
              onClick={onGoBuilder || onBack}
              className="rounded-xl border border-amber-500/50 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500 hover:text-slate-950"
            >
              ← Builder
            </button>
          </div>
        </header>

        {/* Live Encounter Initiative & Round Tracker */}
        {showInitiativeTracker && (
          <DMInitiativeTracker
            campaignCode={activeCampaign.code}
            members={members}
            showToast={showToast}
          />
        )}

        {/* Empty Party Instructions */}
        {members.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/60 p-8 text-center space-y-3">
            <div className="text-lg font-extrabold text-white">
              Waiting for Players to Share Their Sheets
            </div>
            <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-400">
              Give your players the invite code{" "}
              <strong className="rounded bg-slate-950 px-2 py-0.5 font-mono text-emerald-300">
                {activeCampaign.code}
              </strong>
              . In their app, they open{" "}
              <strong className="text-slate-200">
                Menu → Online Sync &amp; DM Sharing
              </strong>{" "}
              and enter the code — their character will pop in here live!
            </p>
          </div>
        ) : (
          <>
            {/* Party Secret-Roll Cheat Sheet Table */}
            {showSecretTable && (
              <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/90 shadow-lg">
                <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/70 px-4 py-2.5">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                    Party Secret-Roll &amp; Passive Cheat Sheet
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Live values for hidden checks (Perception, Saves, Stealth, AC, Senses)
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[780px] text-left text-xs">
                    <thead className="border-b border-slate-800 bg-slate-950/40 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      <tr>
                        <th className="px-4 py-2.5">Character</th>
                        <th className="px-3 py-2.5">HP / Temp</th>
                        <th className="px-3 py-2.5">AC</th>
                        <th className="px-3 py-2.5">Fort</th>
                        <th className="px-3 py-2.5">Ref</th>
                        <th className="px-3 py-2.5">Will</th>
                        <th className="px-3 py-2.5">Perc</th>
                        <th className="px-3 py-2.5">Stealth</th>
                        <th className="px-3 py-2.5">Speed</th>
                        <th className="px-3 py-2.5">Senses &amp; Languages</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {members.map((m) => {
                        const s = m.summary || {};
                        const perc = s.perception ?? 0;
                        const stealth = s.stealth ?? 0;
                        return (
                          <tr
                            key={m.memberId}
                            className="hover:bg-slate-800/40 transition"
                          >
                            <td className="px-4 py-2.5">
                              <div className="font-bold text-white">
                                {m.characterName || "Unnamed"}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {m.playerName || "Player"} • Lv {s.level ?? 1}{" "}
                                {s.className || ""}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 font-mono font-bold">
                              <span className="text-emerald-300">
                                {s.currentHP ?? 0}/{s.maxHP ?? 0}
                              </span>
                              {(s.tempHP ?? 0) > 0 && (
                                <span className="ml-1 text-sky-300">
                                  (+{s.tempHP})
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 font-mono font-extrabold text-amber-300">
                              {s.ac ?? 10}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-slate-200">
                              {formatSigned(s.fort)}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-slate-200">
                              {formatSigned(s.ref)}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-slate-200">
                              {formatSigned(s.will)}
                            </td>
                            <td className="px-3 py-2.5 font-mono font-bold text-cyan-300">
                              {formatSigned(perc)} (DC {10 + Number(perc)})
                            </td>
                            <td className="px-3 py-2.5 font-mono text-slate-200">
                              {formatSigned(stealth)}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-slate-300">
                              {s.speed ?? 25} ft
                            </td>
                            <td className="px-3 py-2.5 text-[11px] text-slate-300">
                              <div>
                                {(s.senses || []).join(", ") || "Normal Vision"}
                              </div>
                              {Array.isArray(s.languages) &&
                                s.languages.length > 0 && (
                                  <div className="text-[10px] text-slate-400">
                                    Lang: {s.languages.join(", ")}
                                  </div>
                                )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Live Party Member Cards */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {members.map((m) => {
                const s = m.summary || {};
                const curHP = Number(s.currentHP) || 0;
                const maxHP = Math.max(1, Number(s.maxHP) || 1);
                const tempHP = Number(s.tempHP) || 0;
                const hpPct = Math.max(0, Math.min(100, (curHP / maxHP) * 100));
                const tempPct =
                  tempHP > 0 ? Math.max(0, Math.min(100, (tempHP / maxHP) * 100)) : 0;
                const activeConds = Array.isArray(s.conditions) ? s.conditions : [];
                const isEditingThisHp = hpEditState?.memberId === m.memberId;
                const noteText =
                  draftNotes[m.memberId] ?? dmNotesMap[m.memberId] ?? "";
                const noteDirty =
                  draftNotes[m.memberId] !== undefined &&
                  draftNotes[m.memberId] !== (dmNotesMap[m.memberId] ?? "");
                const notesExpanded = openNotesId === m.memberId;

                return (
                  <div
                    key={m.memberId}
                    className="flex flex-col justify-between space-y-3.5 rounded-2xl border border-slate-800 bg-slate-900/95 p-4 shadow-xl"
                  >
                    {/* Card Header */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate text-lg font-extrabold text-white">
                            {m.characterName || "Unnamed Adventurer"}
                          </h2>
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[11px] font-extrabold text-amber-300">
                            Lv {s.level ?? 1}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400">
                          {m.playerName || "Player"} • {s.ancestryName || "Ancestry"}{" "}
                          • {s.className || "Class"}
                          {s.subclassName ? ` (${s.subclassName})` : ""}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setInspectMemberId(m.memberId);
                            setInspectTab("skills");
                          }}
                          className="rounded-lg border border-sky-500/50 bg-sky-500/15 px-2.5 py-1 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
                        >
                          Full Sheet
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (
                              window.confirm(
                                `Remove ${m.characterName || "this character"} from the campaign?`
                              )
                            ) {
                              await removeMemberFromCampaign(
                                activeCampaign.code,
                                m.memberId
                              );
                              showToast?.(`Removed ${m.characterName} from campaign.`);
                            }
                          }}
                          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-400 hover:border-rose-500 hover:text-rose-300"
                          title="Remove from campaign"
                        >
                          ×
                        </button>
                      </div>
                    </div>

                    {/* HP Bar + Core Stats Strip */}
                    <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-extrabold uppercase text-rose-300">
                            HP
                          </span>
                          <span className="font-mono text-base font-black text-white">
                            {curHP} / {maxHP}
                          </span>
                          {tempHP > 0 && (
                            <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[11px] font-bold text-sky-200">
                              +{tempHP} Temp
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                          <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-bold text-amber-200">
                            AC {s.ac ?? 10}
                          </span>
                          <span className="text-slate-300">
                            F {formatSigned(s.fort)}
                          </span>
                          <span className="text-slate-300">
                            R {formatSigned(s.ref)}
                          </span>
                          <span className="text-slate-300">
                            W {formatSigned(s.will)}
                          </span>
                          <span className="text-cyan-300">
                            Perc {formatSigned(s.perception)}
                          </span>
                        </div>
                      </div>

                      {/* Left-to-Right HP & Temp HP Bar */}
                      <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`absolute inset-y-0 left-0 transition-all ${
                            hpPct <= 25
                              ? "bg-rose-500"
                              : hpPct <= 50
                              ? "bg-amber-400"
                              : "bg-emerald-400"
                          }`}
                          style={{ width: `${hpPct}%` }}
                        />
                        {tempPct > 0 && (
                          <div
                            className="absolute inset-y-0 left-0 bg-sky-400/90 transition-all"
                            style={{ width: `${Math.min(100, tempPct)}%` }}
                          />
                        )}
                      </div>

                      {/* Quick Live HP / Temp HP Controls */}
                      {isEditingThisHp ? (
                        <form
                          onSubmit={(e) => handleSubmitHpEdit(e, m)}
                          className="flex flex-wrap items-center gap-2 pt-1"
                        >
                          <input
                            type="number"
                            min="0"
                            autoFocus
                            value={hpEditState.value}
                            onChange={(e) =>
                              setHpEditState((prev) => ({
                                ...prev,
                                value: e.target.value
                              }))
                            }
                            placeholder={
                              hpEditState.mode === "damage"
                                ? "Damage amount..."
                                : hpEditState.mode === "heal"
                                ? "Heal amount..."
                                : "Temp HP value..."
                            }
                            className="w-36 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-xs text-white focus:border-amber-400 focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
                          >
                            Apply Live
                          </button>
                          <button
                            type="button"
                            onClick={() => setHpEditState(null)}
                            className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300"
                          >
                            Cancel
                          </button>
                        </form>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              setHpEditState({
                                memberId: m.memberId,
                                mode: "damage",
                                value: ""
                              })
                            }
                            className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/25"
                          >
                            Damage
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setHpEditState({
                                memberId: m.memberId,
                                mode: "heal",
                                value: ""
                              })
                            }
                            className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                          >
                            Heal
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setHpEditState({
                                memberId: m.memberId,
                                mode: "tempHP",
                                value: tempHP > 0 ? String(tempHP) : ""
                              })
                            }
                            className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25"
                          >
                            Temp HP
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCondModalMember(m);
                              setCondSearch("");
                              setCondValue(1);
                            }}
                            className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25"
                          >
                            + Condition
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setGearModalMember(m);
                              setGearSearch("");
                              setGilDeltaInput("");
                              setCustomItemName("");
                              setCustomItemDesc("");
                            }}
                            className="rounded-lg border border-purple-500/40 bg-purple-500/15 px-2.5 py-1 text-[11px] font-bold text-purple-200 hover:bg-purple-500/25"
                          >
                            + Gear / Gil
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Active Conditions Row */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Conditions:
                      </span>
                      {activeConds.length === 0 ? (
                        <span className="text-[11px] text-slate-500">None</span>
                      ) : (
                        activeConds.map((cond) => (
                          <span
                            key={cond.id || cond.name}
                            className="inline-flex items-center gap-1 rounded-md border border-rose-500/45 bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-200"
                          >
                            <span>
                              {cond.name}
                              {cond.value ? ` ${cond.value}` : ""}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                dispatchCommand(
                                  m,
                                  "removeCondition",
                                  { id: cond.id, name: cond.name },
                                  `Removed ${cond.name} from ${m.characterName}`
                                )
                              }
                              className="ml-0.5 text-rose-300 hover:text-white"
                              title={`Remove ${cond.name}`}
                            >
                              ×
                            </button>
                          </span>
                        ))
                      )}
                    </div>

                    {/* Synced Resistances / Immunities / Weaknesses */}
                    {(() => {
                      const def = s.defenses || {};
                      const res = Array.isArray(def.resistances) ? def.resistances : [];
                      const imm = Array.isArray(def.immunities) ? def.immunities : [];
                      const weak = Array.isArray(def.weaknesses) ? def.weaknesses : [];
                      if (res.length === 0 && imm.length === 0 && weak.length === 0) return null;
                      return (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Defenses:
                          </span>
                          {res.map((r) => (
                            <span
                              key={`res-${r.type}`}
                              title={r.sources?.length ? `From: ${r.sources.join(", ")}` : undefined}
                              className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-200"
                            >
                              Resist {r.type} {r.value}
                            </span>
                          ))}
                          {imm.map((im) => (
                            <span
                              key={`imm-${im.type}`}
                              title={im.sources?.length ? `From: ${im.sources.join(", ")}` : undefined}
                              className="rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[11px] font-bold text-cyan-200"
                            >
                              Immune {im.type}
                            </span>
                          ))}
                          {weak.map((w) => (
                            <span
                              key={`weak-${w.type}`}
                              title={w.sources?.length ? `From: ${w.sources.join(", ")}` : undefined}
                              className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-200"
                            >
                              Weak {w.type} {w.value}
                            </span>
                          ))}
                        </div>
                      );
                    })()}

                    {/* Synced Active Summons */}
                    {Array.isArray(s.activeSummons) && s.activeSummons.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                          Summons:
                        </span>
                        {s.activeSummons.map((sum, sIdx) => (
                          <span
                            key={`${sum.creatureName}-${sIdx}`}
                            className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-200"
                          >
                            {sum.creatureName} (R{sum.castRank} • AC {sum.ac} • HP {sum.currentHp}/{sum.maxHp}
                            {sum.tempHp > 0 ? ` +${sum.tempHp}` : ""})
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Private DM Notes per Player (Strictly DM-Only!) */}
                    <div className="rounded-xl border border-purple-500/30 bg-slate-950/60 p-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenNotesId(notesExpanded ? null : m.memberId)
                        }
                        className="flex w-full items-center justify-between text-left"
                      >
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-purple-300">
                          Private DM Notes (Hidden from Player)
                          {noteText.trim() ? " • Has Notes" : ""}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {notesExpanded ? "Hide ▴" : "Edit ▾"}
                        </span>
                      </button>

                      {notesExpanded && (
                        <div className="mt-2 space-y-2">
                          <textarea
                            rows={3}
                            value={noteText}
                            onChange={(e) =>
                              setDraftNotes((prev) => ({
                                ...prev,
                                [m.memberId]: e.target.value
                              }))
                            }
                            placeholder={`Secret DM notes for ${m.characterName || "this player"} (plot hooks, hidden curses, secret roll results)...`}
                            className="w-full rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-xs text-slate-100 placeholder-slate-500 focus:border-purple-400 focus:outline-none"
                          />
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] text-slate-400">
                              {savedNoteFlash === m.memberId
                                ? "✓ Saved privately to DM vault"
                                : noteDirty
                                ? "Unsaved changes"
                                : "Only visible to you (DM)"}
                            </span>
                            <button
                              type="button"
                              disabled={savingNoteId === m.memberId}
                              onClick={() => handleSavePrivateNote(m.memberId)}
                              className="rounded-lg bg-purple-500 px-3 py-1 text-[11px] font-extrabold text-white hover:bg-purple-400 disabled:opacity-50"
                            >
                              {savingNoteId === m.memberId
                                ? "Saving..."
                                : "Save DM Note"}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* ================================================================= */}
      {/* DM MODAL: ADD CONDITION TO PLAYER                                 */}
      {/* ================================================================= */}
      {condModalMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setCondModalMember(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[84vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  Apply Condition to {condModalMember.characterName}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Pushes immediately to the player&apos;s live sheet
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCondModalMember(null)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-bold text-slate-300"
              >
                Close
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 p-3">
              <input
                type="text"
                autoFocus
                value={condSearch}
                onChange={(e) => setCondSearch(e.target.value)}
                placeholder="Search conditions (Frightened, Off-Guard, Sickened...)"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
              />
              <label className="flex items-center gap-1.5 text-xs text-slate-300">
                <span>Value:</span>
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={condValue}
                  onChange={(e) =>
                    setCondValue(Math.max(1, Number(e.target.value) || 1))
                  }
                  className="w-14 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-center font-mono text-xs text-amber-300"
                />
              </label>
            </div>
            <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
              {filteredConditions.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={async () => {
                    const hasVal = Boolean(c.valued || c.hasValue);
                    await dispatchCommand(
                      condModalMember,
                      "addCondition",
                      {
                        id: c.id,
                        name: c.name,
                        hasValue: hasVal,
                        value: hasVal ? condValue : null
                      },
                      `Applied ${c.name}${hasVal ? ` ${condValue}` : ""} to ${
                        condModalMember.characterName
                      }`
                    );
                    setCondModalMember(null);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-left hover:border-rose-400"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white">
                      {c.name}
                      {(c.valued || c.hasValue) && (
                        <span className="ml-1.5 rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                          {condValue}
                        </span>
                      )}
                    </div>
                    <div className="truncate text-[11px] text-slate-400">
                      {c.summary || c.description}
                    </div>
                  </div>
                  <span className="shrink-0 rounded bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-200">
                    Apply
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* DM MODAL: GIVE GEAR / LOOT / GIL TO PLAYER                        */}
      {/* ================================================================= */}
      {gearModalMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setGearModalMember(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  Send Loot, Gear or Gil to {gearModalMember.characterName}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Current Gil: {gearModalMember.summary?.gil ?? 0} Gil
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGearModalMember(null)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-bold text-slate-300"
              >
                Done
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              {/* Quick Gil Adjust */}
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/35 bg-slate-950 p-3">
                <span className="text-xs font-bold text-amber-300">
                  Adjust Gil:
                </span>
                <input
                  type="number"
                  value={gilDeltaInput}
                  onChange={(e) => setGilDeltaInput(e.target.value)}
                  placeholder="Amount (e.g. 50)"
                  className="w-36 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-white"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const amt = Math.abs(Number(gilDeltaInput) || 0);
                    if (!amt) return;
                    await dispatchCommand(
                      gearModalMember,
                      "adjustGil",
                      { delta: amt },
                      `Gave +${amt} Gil to ${gearModalMember.characterName}`
                    );
                    setGilDeltaInput("");
                  }}
                  className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                >
                  + Give Gil
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const amt = Math.abs(Number(gilDeltaInput) || 0);
                    if (!amt) return;
                    await dispatchCommand(
                      gearModalMember,
                      "adjustGil",
                      { delta: -amt },
                      `Deducted ${amt} Gil from ${gearModalMember.characterName}`
                    );
                    setGilDeltaInput("");
                  }}
                  className="rounded-lg border border-rose-500/50 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/25"
                >
                  − Deduct Gil
                </button>
              </div>

              {/* Quick Custom Loot Item */}
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-purple-300">
                  Send Custom / Homebrew Item
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={customItemName}
                    onChange={(e) => setCustomItemName(e.target.value)}
                    placeholder="Item Name (e.g. Mysterious Crystal Key)"
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const nm = customItemName.trim();
                      if (!nm) return;
                      await dispatchCommand(
                        gearModalMember,
                        "giveItem",
                        {
                          item: {
                            id: `dm-custom-${Date.now()}`,
                            name: nm,
                            priceGil: 0,
                            bulk: "L",
                            level: 0,
                            traits: ["Custom"],
                            pbCategory: "Adventuring Gear",
                            pbSubcategory: "DM Loot",
                            description:
                              customItemDesc.trim() || "Granted by the DM."
                          }
                        },
                        `Sent "${nm}" to ${gearModalMember.characterName}`
                      );
                      setCustomItemName("");
                      setCustomItemDesc("");
                    }}
                    className="rounded-lg bg-purple-500 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-purple-400"
                  >
                    + Send Item
                  </button>
                </div>
                <input
                  type="text"
                  value={customItemDesc}
                  onChange={(e) => setCustomItemDesc(e.target.value)}
                  placeholder="Optional description / notes..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
                />
              </div>

              {/* Search Full FF2E + PF2E Equipment Catalog */}
              <div className="space-y-2">
                <input
                  type="text"
                  value={gearSearch}
                  onChange={(e) => setGearSearch(e.target.value)}
                  placeholder="Search all 6,600+ FF2E & PF2E items (e.g. Crown of the Companion, Elixir, Potion...)"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
                <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                  {filteredGearCatalog.map((it) => (
                    <div
                      key={`${it._section}-${it.id}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-bold text-white">
                          {it.name}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {it.pbSubcategory || it._section} • Lv {it.level ?? 0} •{" "}
                          {it.priceGil ?? 0} Gil
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          dispatchCommand(
                            gearModalMember,
                            "giveItem",
                            { item: it },
                            `Sent ${it.name} to ${gearModalMember.characterName}`
                          )
                        }
                        className="shrink-0 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500 hover:text-slate-950"
                      >
                        + Give
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* DM MODAL: INSPECT FULL PLAYER SHEET                               */}
      {/* ================================================================= */}
      {inspectMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setInspectMemberId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950 px-5 py-4">
              <div>
                <h3 className="text-base font-extrabold text-white">
                  {inspectMember.characterName} — Full DM Sheet View
                </h3>
                <p className="text-xs text-slate-400">
                  {inspectMember.playerName} • Lv{" "}
                  {inspectMember.summary?.level ?? 1}{" "}
                  {inspectMember.summary?.ancestryName}{" "}
                  {inspectMember.summary?.className}
                  {inspectMember.summary?.subclassName
                    ? ` (${inspectMember.summary.subclassName})`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectMemberId(null)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-bold text-slate-300"
              >
                Close
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 border-b border-slate-800 bg-slate-950/60 px-4 py-2">
              {[
                { id: "skills", label: "Skills & Secret Checks" },
                { id: "gear", label: "Inventory & Gear" },
                { id: "spells", label: "Spells & Focus" },
                { id: "feats", label: "Feats & Notes" },
                { id: "dmnotes", label: "Private DM Notes" }
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setInspectTab(t.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    inspectTab === t.id
                      ? "bg-amber-500 text-slate-950"
                      : "border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {inspectTab === "skills" && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-center">
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        Perception
                      </div>
                      <div className="font-mono text-lg font-black text-cyan-300">
                        {formatSigned(inspectMember.summary?.perception)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        DC {10 + (Number(inspectMember.summary?.perception) || 0)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-center">
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        Fortitude
                      </div>
                      <div className="font-mono text-lg font-black text-white">
                        {formatSigned(inspectMember.summary?.fort)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        DC {10 + (Number(inspectMember.summary?.fort) || 0)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-center">
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        Reflex
                      </div>
                      <div className="font-mono text-lg font-black text-white">
                        {formatSigned(inspectMember.summary?.ref)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        DC {10 + (Number(inspectMember.summary?.ref) || 0)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-center">
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        Will
                      </div>
                      <div className="font-mono text-lg font-black text-white">
                        {formatSigned(inspectMember.summary?.will)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        DC {10 + (Number(inspectMember.summary?.will) || 0)}
                      </div>
                    </div>
                  </div>

                  {(() => {
                    const def = inspectMember.summary?.defenses || {};
                    const res = Array.isArray(def.resistances) ? def.resistances : [];
                    const imm = Array.isArray(def.immunities) ? def.immunities : [];
                    const weak = Array.isArray(def.weaknesses) ? def.weaknesses : [];
                    const summons = Array.isArray(inspectMember.summary?.activeSummons)
                      ? inspectMember.summary.activeSummons
                      : [];
                    if (
                      res.length === 0 &&
                      imm.length === 0 &&
                      weak.length === 0 &&
                      summons.length === 0
                    ) {
                      return null;
                    }
                    return (
                      <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-3">
                        {(res.length > 0 || imm.length > 0 || weak.length > 0) && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                              Defenses:
                            </span>
                            {res.map((r) => (
                              <span
                                key={`ins-res-${r.type}`}
                                title={r.sources?.length ? `From: ${r.sources.join(", ")}` : undefined}
                                className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-200"
                              >
                                Resist {r.type} {r.value}
                              </span>
                            ))}
                            {imm.map((im) => (
                              <span
                                key={`ins-imm-${im.type}`}
                                title={im.sources?.length ? `From: ${im.sources.join(", ")}` : undefined}
                                className="rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[11px] font-bold text-cyan-200"
                              >
                                Immune {im.type}
                              </span>
                            ))}
                            {weak.map((w) => (
                              <span
                                key={`ins-weak-${w.type}`}
                                title={w.sources?.length ? `From: ${w.sources.join(", ")}` : undefined}
                                className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-200"
                              >
                                Weak {w.type} {w.value}
                              </span>
                            ))}
                          </div>
                        )}
                        {summons.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                              Active Summons:
                            </span>
                            {summons.map((sum, sIdx) => (
                              <span
                                key={`ins-sum-${sum.creatureName}-${sIdx}`}
                                className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-200"
                              >
                                {sum.creatureName} ({sum.spellName} R{sum.castRank} • AC {sum.ac} • HP {sum.currentHp}/{sum.maxHp}
                                {sum.tempHp > 0 ? ` +${sum.tempHp}` : ""})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {Object.entries(inspectMember.summary?.skillMods || {}).map(
                      ([skName, skInfo]) => (
                        <div
                          key={skName}
                          className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs"
                        >
                          <span className="truncate font-semibold text-slate-200">
                            {skName}
                          </span>
                          <span className="font-mono font-bold text-amber-300">
                            {formatSigned(
                              typeof skInfo === "object" ? skInfo.total : skInfo
                            )}
                          </span>
                        </div>
                      )
                    )}
                  </div>
                </div>
              )}

              {inspectTab === "gear" && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs">
                    <span className="font-bold text-amber-300">
                      Gil: {inspectMember.summary?.gil ?? 0}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setGearModalMember(inspectMember);
                        setGearSearch("");
                      }}
                      className="rounded-lg bg-purple-500 px-3 py-1 text-[11px] font-extrabold text-white hover:bg-purple-400"
                    >
                      + Give Gear / Gil
                    </button>
                  </div>
                  {(inspectMember.characterData?.inventory || []).length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500">
                      Inventory is empty.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {(inspectMember.characterData?.inventory || []).map((it) => (
                        <div
                          key={it.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 font-bold text-white">
                              <span>{it.name}</span>
                              {(it.qty ?? 1) > 1 && (
                                <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                                  ×{it.qty}
                                </span>
                              )}
                              {it.invested && (
                                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                                  Invested
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {it.pbSubcategory || "Item"} • Bulk {it.bulk ?? "—"}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              dispatchCommand(
                                inspectMember,
                                "removeItem",
                                { itemId: it.id, itemName: it.name },
                                `Removed 1× ${it.name} from ${inspectMember.characterName}`
                              )
                            }
                            className="shrink-0 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/20"
                          >
                            Remove 1
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {inspectTab === "spells" && (
                <div className="space-y-3 text-xs">
                  <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                    <span className="font-bold text-cyan-300">
                      Focus Points:{" "}
                    </span>
                    <span className="font-mono text-white">
                      {inspectMember.summary?.focusPoints ?? 0} /{" "}
                      {inspectMember.summary?.maxFocusPoints ?? 0}
                    </span>
                  </div>
                  {(inspectMember.characterData?.spellbook || []).length === 0 ? (
                    <div className="py-6 text-center text-slate-500">
                      No spells recorded in spellbook.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {(inspectMember.characterData?.spellbook || []).map(
                        (sp, i) => (
                          <div
                            key={sp.id || i}
                            className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2"
                          >
                            <div className="font-bold text-white">
                              {sp.name || sp}
                            </div>
                            {sp.rank !== undefined && (
                              <div className="text-[10px] text-slate-400">
                                {sp.rank === 0 ? "Cantrip" : `Rank ${sp.rank}`}
                              </div>
                            )}
                          </div>
                        )
                      )}
                    </div>
                  )}
                </div>
              )}

              {inspectTab === "feats" && (
                <div className="space-y-3 text-xs">
                  <div className="font-bold uppercase tracking-wider text-amber-300">
                    Selected Feats
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {Object.entries(
                      inspectMember.characterData?.selectedFeats || {}
                    )
                      .filter(([, v]) => v && typeof v === "object" && v.name)
                      .map(([k, f]) => (
                        <div
                          key={k}
                          className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2"
                        >
                          <div className="font-bold text-white">{f.name}</div>
                          <div className="text-[10px] text-slate-400">
                            Slot: {k}
                          </div>
                        </div>
                      ))}
                  </div>
                  {Array.isArray(inspectMember.characterData?.customNotes) &&
                    inspectMember.characterData.customNotes.length > 0 && (
                      <div className="space-y-2 border-t border-slate-800 pt-3">
                        <div className="font-bold uppercase tracking-wider text-slate-400">
                          Player&apos;s Notes
                        </div>
                        {inspectMember.characterData.customNotes.map((n) => (
                          <div
                            key={n.id}
                            className="rounded-xl border border-slate-800 bg-slate-950 p-3"
                          >
                            <div className="font-bold text-white">{n.title}</div>
                            <p className="mt-1 whitespace-pre-line text-slate-300">
                              {n.body}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                </div>
              )}

              {inspectTab === "dmnotes" && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-400">
                    These notes are stored in your private DM vault —{" "}
                    <strong className="text-purple-200">
                      {inspectMember.characterName}
                    </strong>{" "}
                    cannot see them.
                  </p>
                  <textarea
                    rows={8}
                    value={
                      draftNotes[inspectMember.memberId] ??
                      dmNotesMap[inspectMember.memberId] ??
                      ""
                    }
                    onChange={(e) =>
                      setDraftNotes((prev) => ({
                        ...prev,
                        [inspectMember.memberId]: e.target.value
                      }))
                    }
                    placeholder="Track secret plot hooks, hidden afflictions, NPC reputations, or secret roll outcomes..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3.5 text-sm text-slate-100 placeholder-slate-500 focus:border-purple-400 focus:outline-none"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={savingNoteId === inspectMember.memberId}
                      onClick={() => handleSavePrivateNote(inspectMember.memberId)}
                      className="rounded-xl bg-purple-500 px-4 py-2 text-xs font-extrabold text-white hover:bg-purple-400 disabled:opacity-50"
                    >
                      {savingNoteId === inspectMember.memberId
                        ? "Saving..."
                        : savedNoteFlash === inspectMember.memberId
                        ? "✓ Saved!"
                        : "Save Private DM Note"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Live Player Roll History Browser Modal */}
      {showPlayerRollsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5 backdrop-blur-[2px]"
          onClick={() => setShowPlayerRollsModal(false)}
        >
          <div
            className="mobile-safe-top mobile-safe-bottom flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-emerald-500/40 bg-slate-900 text-slate-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950 px-5 py-3.5">
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-widest text-emerald-300">
                  Live Campaign Roll Feed
                </div>
                <h2 className="text-base font-black text-white">
                  Player Roll History ({filteredPlayerRolls.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowPlayerRollsModal(false)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-amber-400"
              >
                Close ✕
              </button>
            </div>

            {/* Filter by Player + Search */}
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-950/60 px-5 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRollFilterMemberId("ALL")}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                    rollFilterMemberId === "ALL"
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                      : "border-slate-700 bg-slate-900 text-slate-400 hover:text-white"
                  }`}
                >
                  All Players ({allPlayerRolls.length})
                </button>
                {members.map((m) => {
                  const count = Array.isArray(m.recentRolls) ? m.recentRolls.length : 0;
                  const active = rollFilterMemberId === m.memberId;
                  return (
                    <button
                      key={m.memberId}
                      type="button"
                      onClick={() => setRollFilterMemberId(m.memberId)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                        active
                          ? "border-purple-400 bg-purple-500/20 text-purple-200"
                          : "border-slate-700 bg-slate-900 text-slate-400 hover:text-white"
                      }`}
                    >
                      {m.characterName || "Adventurer"} ({count})
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                value={rollSearchQuery}
                onChange={(e) => setRollSearchQuery(e.target.value)}
                placeholder="Filter rolls (e.g. d20, Nat 20, Counteract)..."
                className="ml-auto min-w-[190px] flex-1 max-w-xs rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
              />
            </div>

            {/* Roll Feed List */}
            <div className="flex-1 space-y-2 overflow-y-auto p-5">
              {filteredPlayerRolls.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/60 p-8 text-center text-xs text-slate-400">
                  No player rolls recorded yet. Whenever a connected player rolls in{" "}
                  <strong className="text-slate-200">Tools → Dice Calculator</strong> or{" "}
                  <strong className="text-slate-200">Counteract Calculator</strong>, their roll appears here live!
                </div>
              ) : (
                filteredPlayerRolls.map((r, idx) => {
                  const timeStr = r.timestamp
                    ? new Date(r.timestamp).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit"
                      })
                    : "";
                  return (
                    <div
                      key={r.id || `${r.memberId}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/90 px-4 py-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-purple-500/20 px-2 py-0.5 text-[10px] font-extrabold text-purple-200">
                            {r.characterName}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            ({r.playerName})
                          </span>
                          {r.isNat20 && (
                            <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 text-[10px] font-black text-emerald-300">
                              NAT 20!
                            </span>
                          )}
                          {r.isNat1 && (
                            <span className="rounded bg-rose-500/25 px-1.5 py-0.5 text-[10px] font-black text-rose-300">
                              NAT 1!
                            </span>
                          )}
                          {timeStr && (
                            <span className="ml-auto font-mono text-[10px] text-slate-500">
                              {timeStr}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-bold text-white">
                            {r.label ? `${r.label} — ` : ""}
                            {r.expression}
                          </span>
                          {Array.isArray(r.rolls) && r.rolls.length > 0 && (
                            <span className="font-mono text-[11px] text-slate-400">
                              {r.rolls
                                .map(
                                  (die) =>
                                    `${die.notation}: [${(die.kept || die.values || []).join(", ")}]`
                                )
                                .join(" • ")}
                            </span>
                          )}
                        </div>
                      </div>

                      <div
                        className={`shrink-0 font-mono text-2xl font-black ${
                          r.isNat20
                            ? "text-emerald-300"
                            : r.isNat1
                            ? "text-rose-400"
                            : "text-amber-300"
                        }`}
                      >
                        {r.total}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
