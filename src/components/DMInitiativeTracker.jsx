import React, { useEffect, useMemo, useState } from "react";
import { quickRollD20 } from "../engine/diceEngine";
import { getFF2EBestiary, loadAllBestiaryCreatures } from "../utils/bestiaryLoader";
import { computeAdjustedCreatureStats } from "../utils/creatureAdjustments";
import { fuzzyFilterAndSort } from "../utils/fuzzySearch";
import CreatureStatblockCard from "./CreatureStatblockCard";

function parsePerceptionMod(perceptionRaw, adjustment = "normal") {
  const m = String(perceptionRaw ?? "").match(/([+-]?\d+)/);
  const base = m ? Number(m[1]) : 0;
  const delta = adjustment === "elite" ? 2 : adjustment === "weak" ? -2 : 0;
  return base + delta;
}

function storageKeyForCampaign(code) {
  return `ff2e_dm_initiative_${String(code || "default").toUpperCase()}`;
}

function loadInitiativeState(code) {
  try {
    const raw = localStorage.getItem(storageKeyForCampaign(code));
    if (!raw) return { round: 1, activeIndex: 0, entries: [] };
    const parsed = JSON.parse(raw);
    return {
      round: Math.max(1, Number(parsed?.round) || 1),
      activeIndex: Math.max(0, Number(parsed?.activeIndex) || 0),
      entries: Array.isArray(parsed?.entries) ? parsed.entries : []
    };
  } catch {
    return { round: 1, activeIndex: 0, entries: [] };
  }
}

function sortCombatants(list) {
  return [...list].sort((a, b) => {
    const diff = (Number(b.initiative) || 0) - (Number(a.initiative) || 0);
    if (diff !== 0) return diff;
    const modDiff = (Number(b.initMod) || 0) - (Number(a.initMod) || 0);
    if (modDiff !== 0) return modDiff;
    return String(a.name || "").localeCompare(String(b.name || ""));
  });
}

function formatSigned(n) {
  const num = Number(n) || 0;
  return num >= 0 ? `+${num}` : `${num}`;
}

/**
 * DMInitiativeTracker.jsx
 * ---------------------------------------------------------------------------
 * Live Encounter Initiative & Round Tracker for DM Mode.
 * - Imports connected party members (with live HP/AC/Perception sync)
 * - Lets DM add custom monsters/NPCs OR import directly from the FF2E/PF2E
 *   Bestiary with Elite / Normal / Weak adjustments and clickable statblocks
 * - Auto-sorts turn order and increments the Round counter cleanly whenever
 *   a full round completes.
 * ---------------------------------------------------------------------------
 */
export default function DMInitiativeTracker({
  campaignCode,
  members = [],
  showToast
}) {
  const [state, setState] = useState(() => loadInitiativeState(campaignCode));
  const [monsterName, setMonsterName] = useState("");
  const [monsterInit, setMonsterInit] = useState("");
  const [monsterMod, setMonsterMod] = useState("0");
  const [monsterHp, setMonsterHp] = useState("");
  const [monsterAc, setMonsterAc] = useState("");
  const [monsterQty, setMonsterQty] = useState("1");

  // Bestiary Picker & Statblock Inspector state
  const [showBestiaryPicker, setShowBestiaryPicker] = useState(false);
  const [bestiaryCreatures, setBestiaryCreatures] = useState(() => getFF2EBestiary());
  const [loadingBestiary, setLoadingBestiary] = useState(false);
  const [bestiarySearch, setBestiarySearch] = useState("");
  const [bestiarySystem, setBestiarySystem] = useState("BOTH"); // "BOTH" | "FF2E" | "PF2E"
  const [bestiaryAdj, setBestiaryAdj] = useState("normal"); // "elite" | "normal" | "weak"
  const [bestiaryQty, setBestiaryQty] = useState("1");
  const [bestiaryLimit, setBestiaryLimit] = useState(50);
  const [expandedBestiaryId, setExpandedBestiaryId] = useState(null);
  const [inspectStatblock, setInspectStatblock] = useState(null); // { creature, adjustment }

  // Lazy-load full PF2E + FF2E Bestiary whenever picker opens or statblock needs lookup
  const hasBestiaryCombatant = state.entries.some((e) => e.creatureId && !e.creatureData);
  useEffect(() => {
    if (!showBestiaryPicker && !hasBestiaryCombatant) return;
    if (bestiaryCreatures.length > 200) return;
    let active = true;
    setLoadingBestiary(true);
    loadAllBestiaryCreatures().then((list) => {
      if (active) {
        setBestiaryCreatures(list);
        setLoadingBestiary(false);
      }
    });
    return () => {
      active = false;
    };
  }, [showBestiaryPicker, hasBestiaryCombatant, bestiaryCreatures.length]);

  const bestiaryMap = useMemo(
    () => new Map(bestiaryCreatures.map((c) => [c.id, c])),
    [bestiaryCreatures]
  );

  const filteredBestiary = useMemo(() => {
    const bySys =
      bestiarySystem === "BOTH"
        ? bestiaryCreatures
        : bestiaryCreatures.filter((c) => c.system === bestiarySystem);
    const q = bestiarySearch.trim();
    if (!q) {
      return [...bySys].sort(
        (a, b) =>
          (Number(a.level) || 0) - (Number(b.level) || 0) ||
          String(a.name || "").localeCompare(String(b.name || ""))
      );
    }
    return fuzzyFilterAndSort(bySys, q, {
      getPrimary: (c) => c.name || "",
      getSecondary: (c) =>
        `${(c.traits || []).join(" ")} ${c.family || ""} creature ${c.level}`
    });
  }, [bestiaryCreatures, bestiarySystem, bestiarySearch]);

  const handleAddBestiaryCreature = (creature, rollInit = true) => {
    const qty = Math.max(1, Math.min(12, Math.floor(Number(bestiaryQty) || 1)));
    const adj = computeAdjustedCreatureStats(creature, bestiaryAdj);
    const initMod = parsePerceptionMod(creature.perception, bestiaryAdj);
    const prefix =
      bestiaryAdj === "elite" ? "Elite " : bestiaryAdj === "weak" ? "Weak " : "";
    const baseName = `${prefix}${creature.name}`;

    const batch = [];
    for (let i = 0; i < qty; i += 1) {
      const rolled = rollInit ? quickRollD20(initMod, baseName).total : 0;
      batch.push({
        id: `bestiary-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        isPlayer: false,
        name: qty > 1 ? `${baseName} ${i + 1}` : baseName,
        initMod,
        initiative: rolled,
        currentHp: adj.hp.adjusted,
        maxHp: adj.hp.adjusted,
        ac: adj.ac.adjusted,
        creatureId: creature.id,
        creatureSystem: creature.system,
        creatureLevel: adj.level.adjusted,
        adjustment: bestiaryAdj
      });
    }

    updateEntries((prev) => sortCombatants([...prev, ...batch]));
    showToast?.(
      `Added ${qty > 1 ? `${qty}× ` : ""}${baseName} (AC ${adj.ac.adjusted}, HP ${adj.hp.adjusted}) to Initiative!`
    );
  };

  // Reload if DM switches campaigns
  useEffect(() => {
    setState(loadInitiativeState(campaignCode));
  }, [campaignCode]);

  // Persist per-campaign to localStorage
  useEffect(() => {
    if (!campaignCode) return;
    try {
      localStorage.setItem(storageKeyForCampaign(campaignCode), JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [campaignCode, state]);

  const { round, activeIndex, entries } = state;

  const updateEntries = (updater, keepActiveId = true) => {
    setState((prev) => {
      const currentActiveId = prev.entries[prev.activeIndex]?.id || null;
      const nextEntries = updater(prev.entries);
      let nextIdx = prev.activeIndex;
      if (nextEntries.length === 0) {
        nextIdx = 0;
      } else if (keepActiveId && currentActiveId) {
        const found = nextEntries.findIndex((e) => e.id === currentActiveId);
        nextIdx = found >= 0 ? found : Math.min(prev.activeIndex, nextEntries.length - 1);
      } else {
        nextIdx = Math.min(prev.activeIndex, nextEntries.length - 1);
      }
      return { ...prev, entries: nextEntries, activeIndex: Math.max(0, nextIdx) };
    });
  };

  const handleLoadParty = (autoRoll = false) => {
    if (!members || members.length === 0) {
      showToast?.("No party members connected yet.");
      return;
    }
    updateEntries((prev) => {
      const existingByMember = new Map(
        prev.filter((e) => e.memberId).map((e) => [e.memberId, e])
      );
      const added = [];
      for (const m of members) {
        const initMod = Number(m.initiative ?? m.perception ?? 0);
        if (existingByMember.has(m.memberId)) continue;
        const rolled = autoRoll ? quickRollD20(initMod, m.characterName).total : 0;
        added.push({
          id: `party-${m.memberId}`,
          memberId: m.memberId,
          isPlayer: true,
          name: m.characterName || "Unnamed Hero",
          subtitle: `${m.className || "Adventurer"} Lv ${m.level || 1}`,
          initMod,
          initiative: rolled
        });
      }
      return sortCombatants([...prev, ...added]);
    });
    showToast?.(
      autoRoll
        ? `Loaded & rolled initiative for ${members.length} party member(s)!`
        : `Loaded ${members.length} party member(s) into Initiative Tracker.`
    );
  };

  const handleAddMonster = (e, rollInstead = false) => {
    e?.preventDefault?.();
    const baseName = monsterName.trim() || "Enemy";
    const qty = Math.max(1, Math.min(12, Math.floor(Number(monsterQty) || 1)));
    const mod = Number(monsterMod) || 0;
    const manualInit = monsterInit.trim() !== "" ? Number(monsterInit) : null;
    const hpNum = monsterHp.trim() !== "" ? Math.max(1, Number(monsterHp) || 1) : null;
    const acNum = monsterAc.trim() !== "" ? Math.max(1, Number(monsterAc) || 10) : null;

    const batch = [];
    for (let i = 0; i < qty; i += 1) {
      const initVal =
        !rollInstead && manualInit !== null && Number.isFinite(manualInit)
          ? manualInit
          : quickRollD20(mod, baseName).total;
      batch.push({
        id: `npc-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        isPlayer: false,
        name: qty > 1 ? `${baseName} ${i + 1}` : baseName,
        initMod: mod,
        initiative: initVal,
        currentHp: hpNum,
        maxHp: hpNum,
        ac: acNum
      });
    }

    updateEntries((prev) => sortCombatants([...prev, ...batch]));
    setMonsterName("");
    setMonsterInit("");
    setMonsterQty("1");
  };

  const handleNextTurn = () => {
    if (entries.length === 0) return;
    setState((prev) => {
      if (prev.entries.length === 0) return prev;
      const nextIdx = prev.activeIndex + 1;
      if (nextIdx >= prev.entries.length) {
        return {
          ...prev,
          activeIndex: 0,
          round: prev.round + 1
        };
      }
      return { ...prev, activeIndex: nextIdx };
    });
  };

  const handlePrevTurn = () => {
    if (entries.length === 0) return;
    setState((prev) => {
      if (prev.entries.length === 0) return prev;
      const nextIdx = prev.activeIndex - 1;
      if (nextIdx < 0) {
        return {
          ...prev,
          activeIndex: prev.entries.length - 1,
          round: Math.max(1, prev.round - 1)
        };
      }
      return { ...prev, activeIndex: nextIdx };
    });
  };

  const handleSortNow = () => {
    updateEntries((prev) => sortCombatants(prev), true);
  };

  const handleRollAllNPCs = () => {
    updateEntries((prev) =>
      sortCombatants(
        prev.map((entry) =>
          entry.isPlayer
            ? entry
            : {
                ...entry,
                initiative: quickRollD20(entry.initMod || 0, entry.name).total
              }
        )
      )
    );
    showToast?.("Rolled fresh initiative for all monsters/NPCs!");
  };

  const handleRollSingle = (id) => {
    updateEntries((prev) =>
      sortCombatants(
        prev.map((entry) =>
          entry.id === id
            ? {
                ...entry,
                initiative: quickRollD20(entry.initMod || 0, entry.name).total
              }
            : entry
        )
      )
    );
  };

  const handleUpdateField = (id, patch) => {
    updateEntries((prev) =>
      prev.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry))
    );
  };

  const handleMoveEntry = (idx, dir) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= entries.length) return;
    setState((prev) => {
      const next = [...prev.entries];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return { ...prev, entries: next };
    });
  };

  const handleRemoveEntry = (id) => {
    updateEntries((prev) => prev.filter((e) => e.id !== id));
  };

  const handleResetCombat = () => {
    setState((prev) => ({
      ...prev,
      round: 1,
      activeIndex: 0
    }));
    showToast?.("Reset encounter back to Round 1.");
  };

  const handleClearTracker = () => {
    setState({ round: 1, activeIndex: 0, entries: [] });
  };

  const liveMemberMap = new Map(members.map((m) => [m.memberId, m]));

  return (
    <section className="space-y-4 rounded-2xl border border-amber-500/35 bg-slate-900/95 p-4 shadow-lg">
      {/* Header & Turn Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-widest text-amber-300">
              DM Encounter Controls
            </div>
            <h2 className="text-base font-black text-white">
              Initiative Tracker
            </h2>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-200">
              Round
            </span>
            <span className="font-mono text-lg font-black text-white">
              {round}
            </span>
          </div>

          {entries.length > 0 && entries[activeIndex] && (
            <div className="hidden sm:flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs">
              <span className="text-emerald-300 font-bold">Up Now:</span>
              <span className="font-extrabold text-white">
                {entries[activeIndex].name}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            disabled={entries.length === 0}
            onClick={handlePrevTurn}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-bold text-slate-200 hover:border-amber-400 disabled:opacity-40"
          >
            ← Prev
          </button>
          <button
            type="button"
            disabled={entries.length === 0}
            onClick={handleNextTurn}
            className="rounded-lg bg-emerald-500 px-3.5 py-1.5 font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
          >
            Next Turn →
          </button>
          <button
            type="button"
            disabled={entries.length < 2}
            onClick={handleSortNow}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-bold text-slate-300 hover:border-sky-400 disabled:opacity-40"
          >
            Sort ↓
          </button>
          <button
            type="button"
            onClick={handleResetCombat}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-bold text-amber-300 hover:border-amber-400"
          >
            Round 1
          </button>
          {entries.length > 0 && (
            <button
              type="button"
              onClick={handleClearTracker}
              className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 font-bold text-rose-300 hover:bg-rose-500/20"
            >
              Clear All
            </button>
          )}
        </div>
      </div>

      {/* Party Import + Add Monster Row */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Party Quick Actions */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3 lg:col-span-4">
          <div className="w-full text-[10px] font-bold uppercase tracking-wider text-purple-300">
            Party ({members.length} Connected)
          </div>
          <button
            type="button"
            onClick={() => handleLoadParty(false)}
            className="flex-1 rounded-lg border border-purple-500/40 bg-purple-500/15 px-3 py-1.5 text-xs font-bold text-purple-200 hover:bg-purple-500/25"
          >
            + Load Party
          </button>
          <button
            type="button"
            onClick={() => handleLoadParty(true)}
            className="flex-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
          >
            🎲 Roll Party
          </button>
          <button
            type="button"
            onClick={handleRollAllNPCs}
            disabled={!entries.some((e) => !e.isPlayer)}
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-slate-300 hover:border-amber-400 disabled:opacity-40"
          >
            🎲 Reroll All Monsters / NPCs
          </button>
        </div>

        {/* Add Monster / NPC Form */}
        <form
          onSubmit={(e) => handleAddMonster(e, false)}
          className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 lg:col-span-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-rose-300">
              Add Monster / NPC
            </div>
            <button
              type="button"
              onClick={() => {
                setShowBestiaryPicker(true);
                setExpandedBestiaryId(null);
                setBestiaryLimit(50);
              }}
              className="rounded-lg border border-amber-500/50 bg-amber-500/15 px-3 py-1 text-[11px] font-extrabold text-amber-200 transition hover:bg-amber-500 hover:text-slate-950"
            >
              📖 + Add from Bestiary
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-12">
            <div className="col-span-2 sm:col-span-4">
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Monster / NPC Name
              </label>
              <input
                type="text"
                value={monsterName}
                onChange={(e) => setMonsterName(e.target.value)}
                placeholder="e.g. Goblin Warrior"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Initiative
              </label>
              <input
                type="number"
                value={monsterInit}
                onChange={(e) => setMonsterInit(e.target.value)}
                placeholder="Auto"
                title="Rolled initiative total (leave blank to auto-roll 1d20 + Init Mod)"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Init Mod
              </label>
              <input
                type="number"
                value={monsterMod}
                onChange={(e) => setMonsterMod(e.target.value)}
                placeholder="0"
                title="Initiative modifier added when rolling 1d20"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Max HP
              </label>
              <input
                type="number"
                min="1"
                value={monsterHp}
                onChange={(e) => setMonsterHp(e.target.value)}
                placeholder="—"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-1">
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                AC
              </label>
              <input
                type="number"
                min="1"
                value={monsterAc}
                onChange={(e) => setMonsterAc(e.target.value)}
                placeholder="—"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-1">
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Qty
              </label>
              <input
                type="number"
                min="1"
                max="12"
                value={monsterQty}
                onChange={(e) => setMonsterQty(e.target.value)}
                placeholder="1"
                title="Number of copies to add (e.g. 3 -> Monster 1, 2, 3)"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={(e) => handleAddMonster(e, true)}
              className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
            >
              🎲 Roll 1d20{formatSigned(monsterMod)} &amp; Add
            </button>
            <button
              type="submit"
              className="rounded-lg bg-rose-500 px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-rose-400"
            >
              + Add Monster
            </button>
          </div>
        </form>
      </div>

      {/* Turn Order List */}
      {entries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/50 p-5 text-center text-xs text-slate-400">
          Initiative order is empty. Click <strong>+ Load Party</strong>, <strong>+ Add from Bestiary</strong>, or add a custom monster above to start tracking rounds!
        </div>
      ) : (
        <div className="space-y-2">
          {entries.map((entry, idx) => {
            const isActive = idx === activeIndex;
            const liveMember = entry.memberId ? liveMemberMap.get(entry.memberId) : null;
            const displayName = liveMember?.characterName || entry.name;
            const displayHp = liveMember
              ? `${liveMember.currentHP ?? liveMember.maxHP ?? 0} / ${liveMember.maxHP ?? 0}`
              : entry.maxHp !== null && entry.maxHp !== undefined
              ? `${entry.currentHp ?? entry.maxHp} / ${entry.maxHp}`
              : null;
            const displayAc = liveMember?.ac ?? entry.ac ?? null;
            const linkedCreature = entry.creatureId ? bestiaryMap.get(entry.creatureId) : null;

            return (
              <div
                key={entry.id}
                className={`flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 transition ${
                  isActive
                    ? "border-emerald-400 bg-emerald-500/15 shadow-md ring-1 ring-emerald-400/40"
                    : entry.isPlayer
                    ? "border-purple-500/30 bg-slate-950/90"
                    : "border-rose-500/25 bg-slate-950/90"
                }`}
              >
                {/* Left: Initiative input + Roll button + Name */}
                <div className="flex min-w-[200px] flex-1 items-center gap-2.5">
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      value={entry.initiative}
                      onChange={(e) =>
                        handleUpdateField(entry.id, {
                          initiative: Number(e.target.value) || 0
                        })
                      }
                      aria-label={`${displayName} initiative`}
                      className="w-14 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-center font-mono text-sm font-black text-amber-300 focus:border-amber-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleRollSingle(entry.id)}
                      title={`Roll 1d20${formatSigned(entry.initMod || 0)}`}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs hover:border-emerald-400"
                    >
                      🎲
                    </button>
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isActive && (
                        <span className="rounded bg-emerald-400 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-slate-950">
                          Turn
                        </span>
                      )}
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                          entry.isPlayer
                            ? "bg-purple-500/20 text-purple-200"
                            : "bg-rose-500/20 text-rose-200"
                        }`}
                      >
                        {entry.isPlayer ? "PC" : "NPC"}
                      </span>
                      {entry.adjustment === "elite" && (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-emerald-300">
                          Elite
                        </span>
                      )}
                      {entry.adjustment === "weak" && (
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-rose-300">
                          Weak
                        </span>
                      )}
                      <span className="truncate text-sm font-extrabold text-white">
                        {displayName}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        (Mod {formatSigned(entry.initMod || 0)})
                      </span>
                      {entry.creatureId && (
                        <button
                          type="button"
                          onClick={() => {
                            if (linkedCreature) {
                              setInspectStatblock({
                                creature: linkedCreature,
                                adjustment: entry.adjustment || "normal"
                              });
                            } else {
                              loadAllBestiaryCreatures().then((list) => {
                                setBestiaryCreatures(list);
                                const found = list.find((c) => c.id === entry.creatureId);
                                if (found) {
                                  setInspectStatblock({
                                    creature: found,
                                    adjustment: entry.adjustment || "normal"
                                  });
                                } else {
                                  showToast?.("Could not locate creature statblock.");
                                }
                              });
                            }
                          }}
                          className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-500/30"
                        >
                          📖 Statblock
                        </button>
                      )}
                    </div>
                    {liveMember && (
                      <div className="text-[10px] text-slate-400">
                        {liveMember.className || "Adventurer"} Lv {liveMember.level || 1}
                        {liveMember.conditions?.length > 0 && (
                          <span className="ml-1.5 text-amber-300">
                            •{" "}
                            {liveMember.conditions
                              .map((c) => (c.value > 1 ? `${c.name} ${c.value}` : c.name))
                              .join(", ")}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right: AC + HP Controls + Order Arrows + Remove */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {displayAc !== null && (
                    <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] font-bold text-sky-300">
                      AC {displayAc}
                    </span>
                  )}

                  {displayHp !== null && (
                    <div className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px]">
                      <span className="text-slate-400">HP</span>
                      <span className="font-bold text-white">{displayHp}</span>
                      {!entry.isPlayer && (
                        <div className="ml-1 flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateField(entry.id, {
                                currentHp: Math.max(0, (entry.currentHp ?? entry.maxHp) - 5)
                              })
                            }
                            className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-200 hover:bg-rose-500/35"
                          >
                            -5
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateField(entry.id, {
                                currentHp: Math.max(0, (entry.currentHp ?? entry.maxHp) - 1)
                              })
                            }
                            className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-200 hover:bg-rose-500/35"
                          >
                            -1
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateField(entry.id, {
                                currentHp: Math.min(
                                  entry.maxHp,
                                  (entry.currentHp ?? entry.maxHp) + 5
                                )
                              })
                            }
                            className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/35"
                          >
                            +5
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveEntry(idx, -1)}
                      title="Move up"
                      className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[10px] font-bold text-slate-300 hover:border-amber-400 disabled:opacity-30"
                    >
                      ▲
                    </button>
                    <button
                      type="button"
                      disabled={idx === entries.length - 1}
                      onClick={() => handleMoveEntry(idx, 1)}
                      title="Move down"
                      className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[10px] font-bold text-slate-300 hover:border-amber-400 disabled:opacity-30"
                    >
                      ▼
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveEntry(entry.id)}
                      title="Remove from initiative"
                      className="ml-1 rounded border border-rose-500/35 bg-rose-500/10 px-2 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500/25"
                    >
                      ×
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Searchable Bestiary Picker Modal for Initiative Tracker */}
      {showBestiaryPicker && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4"
          onClick={() => setShowBestiaryPicker(false)}
        >
          <div
            className="flex h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-amber-500/50 bg-slate-900 text-slate-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950 px-5 py-4">
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-400">
                  DM Encounter Builder • Bestiary Import
                </div>
                <h3 className="text-base font-black text-white">
                  Add Creature from Bestiary
                </h3>
                <p className="text-[11px] text-slate-400">
                  Pick Elite, Normal, or Weak — AC, HP, and Perception Initiative auto-scale. Click any row to preview its full statblock.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBestiaryPicker(false)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-amber-400"
              >
                Close
              </button>
            </div>

            <div className="shrink-0 space-y-2.5 border-b border-slate-800 bg-slate-950/60 px-5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  autoFocus
                  placeholder="Search FF2E & PF2E Bestiary by name, trait, family, or level..."
                  value={bestiarySearch}
                  onChange={(e) => {
                    setBestiarySearch(e.target.value);
                    setBestiaryLimit(50);
                  }}
                  className="min-w-[200px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
                <select
                  value={bestiarySystem}
                  onChange={(e) => {
                    setBestiarySystem(e.target.value);
                    setBestiaryLimit(50);
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white"
                >
                  <option value="BOTH">Both Systems</option>
                  <option value="FF2E">FF2E Only</option>
                  <option value="PF2E">PF2E Only</option>
                </select>
                <div className="inline-flex overflow-hidden rounded-lg border border-slate-700 bg-slate-900 text-[11px] font-bold">
                  {[
                    { id: "weak", label: "Weak", active: "bg-rose-500 text-white" },
                    { id: "normal", label: "Normal", active: "bg-slate-600 text-white" },
                    { id: "elite", label: "Elite", active: "bg-emerald-500 text-slate-950" }
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setBestiaryAdj(opt.id)}
                      className={`px-2.5 py-1.5 transition ${
                        bestiaryAdj === opt.id
                          ? opt.active
                          : "text-slate-300 hover:bg-slate-800"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase text-slate-400">Qty</span>
                  <input
                    type="number"
                    min="1"
                    max="12"
                    value={bestiaryQty}
                    onChange={(e) => setBestiaryQty(e.target.value)}
                    className="w-14 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-center font-mono text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>
              <div className="text-[11px] text-slate-400">
                {loadingBestiary
                  ? "Loading full PF2E & FF2E Bestiary..."
                  : `${filteredBestiary.length.toLocaleString()} creatures found`}
              </div>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-5">
              {filteredBestiary.slice(0, bestiaryLimit).map((c) => {
                const adj = computeAdjustedCreatureStats(c, bestiaryAdj);
                const initMod = parsePerceptionMod(c.perception, bestiaryAdj);
                const isOpen = expandedBestiaryId === c.id;
                return (
                  <div
                    key={c.id}
                    className={`rounded-xl border transition ${
                      isOpen
                        ? "border-amber-400/80 bg-slate-950 shadow-lg"
                        : "border-slate-800 bg-slate-950 hover:border-amber-400/60"
                    }`}
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        setExpandedBestiaryId((cur) => (cur === c.id ? null : c.id))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setExpandedBestiaryId((cur) => (cur === c.id ? null : c.id));
                        }
                      }}
                      className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">
                            {bestiaryAdj === "elite"
                              ? `Elite ${c.name}`
                              : bestiaryAdj === "weak"
                              ? `Weak ${c.name}`
                              : c.name}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                              bestiaryAdj === "elite"
                                ? "bg-emerald-500/20 text-emerald-300"
                                : bestiaryAdj === "weak"
                                ? "bg-rose-500/20 text-rose-300"
                                : "bg-amber-500/20 text-amber-200"
                            }`}
                          >
                            Creature {adj.level.adjusted}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                              c.system === "FF2E"
                                ? "bg-fuchsia-500/20 text-fuchsia-200"
                                : "bg-sky-500/20 text-sky-300"
                            }`}
                          >
                            {c.system}
                          </span>
                          <span className="text-[10px] font-semibold text-amber-300/80">
                            {isOpen ? "Hide Statblock ▴" : "Preview ▾"}
                          </span>
                        </div>
                        <div className="truncate text-[11px] text-slate-400">
                          AC {adj.ac.adjusted} • HP {adj.hp.adjusted} • Init {formatSigned(initMod)} • {c.size}
                          {c.traits?.length > 0 ? ` • ${c.traits.slice(0, 5).join(", ")}` : ""}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleAddBestiaryCreature(c, true);
                          }}
                          className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                        >
                          🎲 Roll &amp; Add
                        </button>
                      </div>
                    </div>
                    {isOpen && (
                      <div className="border-t border-slate-800/80 p-3">
                        <CreatureStatblockCard
                          creature={c}
                          initialAdjustment={bestiaryAdj}
                        />
                      </div>
                    )}
                  </div>
                );
              })}

              {filteredBestiary.length > bestiaryLimit && (
                <button
                  type="button"
                  onClick={() => setBestiaryLimit((n) => n + 50)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 text-xs font-bold text-amber-300 hover:border-amber-400"
                >
                  Load More ({(filteredBestiary.length - bestiaryLimit).toLocaleString()} remaining)
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Full Creature Statblock Modal for an Active Initiative Combatant */}
      {inspectStatblock?.creature && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/85 p-4"
          onClick={() => setInspectStatblock(null)}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-amber-500/50 bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-800 bg-slate-950 px-5 py-3">
              <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                Active Combatant Statblock
              </div>
              <button
                type="button"
                onClick={() => setInspectStatblock(null)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-bold text-slate-200 hover:border-amber-400"
              >
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <CreatureStatblockCard
                creature={inspectStatblock.creature}
                initialAdjustment={inspectStatblock.adjustment || "normal"}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
