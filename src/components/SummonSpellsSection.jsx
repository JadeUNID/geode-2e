import React, { useEffect, useMemo, useState } from "react";
import CreatureStatblockCard from "./CreatureStatblockCard";
import TraitList from "./TraitBadge";
import ActionGlyph from "./ActionGlyph";
import {
  getFF2EBestiary,
  loadAllBestiaryCreatures,
  getSummonSpellRules,
  getSummonMaxCreatureLevel,
  filterCreaturesForSummon
} from "../utils/bestiaryLoader";

function normalizeSpellKey(name = "") {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/\s+i$/i, "")
    .replace(/[^a-z0-9]+/g, "-");
}

function getBaseRank(spell) {
  const raw = spell?.rank ?? spell?.level;
  const num = Number(raw);
  return Number.isNaN(num) || num < 1 ? 1 : num;
}

/**
 * Computes all creature-summon spells currently owned/prepared by the character
 * along with every spell rank at which each summon spell can be cast.
 */
export function collectCharacterSummonSpells({
  character = {},
  activeClass = null,
  subclass = null,
  primarySpellSlots = [],
  itemGrantedSpells = [],
  innateSpells = { fixedSpells: [], choiceSlots: [] },
  spellsCatalog = []
}) {
  const preparedSpells = character?.preparedSpells || {};
  const expendedSlots = character?.expendedSpellSlots || {};
  const expendedPoolSlots = character?.expendedPoolSlots || {};
  const signatureSpells = character?.signatureSpells || {};
  const bonusSpellsByRank = character?.bonusSpellsByRank || {};
  const level = Number(character?.level) || 1;
  const isSpontaneous =
    String(activeClass?.spellcasting?.castingType || "").toLowerCase() ===
    "spontaneous";
  const hasSignatureSpells = isSpontaneous && level >= 3;

  // Build total slots per rank (base + bonus)
  const totalSlotsByRank = {};
  const baseSlotsByRank = {};
  for (const g of primarySpellSlots || []) {
    const isCantrip =
      g.rank === 0 || String(g.label || "").toLowerCase().includes("cantrip");
    if (isCantrip) continue;
    const rk = Number(g.rank) || 1;
    baseSlotsByRank[rk] = (baseSlotsByRank[rk] || 0) + (Number(g.totalSlots) || 0);
  }
  for (let rk = 1; rk <= 10; rk += 1) {
    const tot = (baseSlotsByRank[rk] || 0) + (Number(bonusSpellsByRank[rk]) || 0);
    if (tot > 0) totalSlotsByRank[rk] = tot;
  }

  const bySpellKey = new Map();
  const ensureGroup = (spell, rules) => {
    const key = normalizeSpellKey(spell.name);
    if (!bySpellKey.has(key)) {
      bySpellKey.set(key, {
        key,
        name: spell.name,
        spell,
        rules,
        castOptions: [] // { id, rank, sourceKind, slotKey?, remaining, total, label }
      });
    }
    return bySpellKey.get(key);
  };

  // 1. Ranked Spell Slots (preparedSpells: rank-X-Y)
  for (const [slotKey, sp] of Object.entries(preparedSpells)) {
    if (!sp || !slotKey.startsWith("rank-")) continue;
    const m = slotKey.match(/^rank-(\d+)-/);
    if (!m) continue;
    const rk = Number(m[1]);
    const totalAtRank = totalSlotsByRank[rk] || 0;
    if (totalAtRank <= 0) continue;
    const rules = getSummonSpellRules(sp);
    if (!rules) continue;

    const grp = ensureGroup(sp, rules);
    if (isSpontaneous) {
      const spent = Math.min(
        totalAtRank,
        Math.max(0, Number(expendedPoolSlots[rk]) || 0)
      );
      const rem = Math.max(0, totalAtRank - spent);
      if (!grp.castOptions.some((o) => o.sourceKind === "pool" && o.rank === rk)) {
        grp.castOptions.push({
          id: `pool-${rk}`,
          rank: rk,
          sourceKind: "pool",
          remaining: rem,
          total: totalAtRank,
          label: `Rank ${rk}`
        });
      }
    } else {
      // Prepared caster: group multiple prepared copies of same summon spell at same rank
      const existing = grp.castOptions.find(
        (o) => o.sourceKind === "prepared" && o.rank === rk
      );
      const isAvail = !expendedSlots[slotKey];
      if (existing) {
        existing.slotKeys.push(slotKey);
        existing.total += 1;
        if (isAvail) existing.remaining += 1;
      } else {
        grp.castOptions.push({
          id: `prep-${rk}`,
          rank: rk,
          sourceKind: "prepared",
          slotKeys: [slotKey],
          remaining: isAvail ? 1 : 0,
          total: 1,
          label: `Rank ${rk}`
        });
      }
    }
  }

  // 2. Spontaneous Signature Spells -> project to every unlocked rank >= baseRank
  if (hasSignatureSpells) {
    for (const [learnedRankRaw, sigSlotKey] of Object.entries(signatureSpells)) {
      const learnedRank = Number(learnedRankRaw);
      const sp = preparedSpells[sigSlotKey];
      if (!sp || !learnedRank) continue;
      const rules = getSummonSpellRules(sp);
      if (!rules) continue;
      const minRk = getBaseRank(sp);
      const grp = ensureGroup(sp, rules);
      for (const rkStr of Object.keys(totalSlotsByRank)) {
        const rk = Number(rkStr);
        if (rk < minRk) continue;
        const totalAtRank = totalSlotsByRank[rk] || 0;
        const spent = Math.min(
          totalAtRank,
          Math.max(0, Number(expendedPoolSlots[rk]) || 0)
        );
        const rem = Math.max(0, totalAtRank - spent);
        if (!grp.castOptions.some((o) => o.sourceKind === "pool" && o.rank === rk)) {
          grp.castOptions.push({
            id: `pool-${rk}`,
            rank: rk,
            sourceKind: "pool",
            isSignature: rk !== learnedRank,
            remaining: rem,
            total: totalAtRank,
            label: rk !== learnedRank ? `Rank ${rk} ★` : `Rank ${rk}`
          });
        }
      }
    }
  }

  // 3. Thaumaturge Field of Study granted summon spells (e.g., Necromancer Rank 1 Animate Dead)
  if (
    String(activeClass?.id || "").toLowerCase() === "thaumaturge" &&
    Array.isArray(subclass?.spellsGranted)
  ) {
    for (const entry of subclass.spellsGranted) {
      const rk = Number(entry.rank);
      if (!rk || !(baseSlotsByRank[rk] > 0)) continue;
      const matched =
        (spellsCatalog || []).find(
          (s) =>
            String(s.name || "").trim().toLowerCase() ===
            String(entry.name || "").trim().toLowerCase()
        ) || { name: entry.name, rank: rk, traits: ["Summon"] };
      const rules = getSummonSpellRules(matched);
      if (!rules) continue;
      const fosKey = `fos-rank-${rk}`;
      const isAvail = !expendedSlots[fosKey];
      const grp = ensureGroup(matched, rules);
      grp.castOptions.push({
        id: fosKey,
        rank: rk,
        sourceKind: "fos",
        slotKey: fosKey,
        remaining: isAvail ? 1 : 0,
        total: 1,
        label: `Rank ${rk} (Field of Study)`
      });
    }
  }

  // 3b. Conjurer Elemental Summons (Lv 4): spend 10 minutes to swap a known spell for Summon Elemental of same rank (Rank 2+)
  const hasElementalSummons = Object.values(character?.selectedFeats || {}).some(
    (f) => f && /elemental\s+summons/i.test(String(f.name || ""))
  );
  if (hasElementalSummons) {
    const elemSpell =
      (spellsCatalog || []).find((s) =>
        /^summon\s+elemental(?:\s+i)?$/i.test(String(s.name || "").trim())
      ) || {
        id: "summon-elemental-i",
        name: "Summon Elemental I",
        rank: 2,
        traits: ["Concentrate", "Manipulate", "Summoning"]
      };
    const rules = getSummonSpellRules(elemSpell);
    if (rules) {
      const grp = ensureGroup(elemSpell, rules);
      for (const rkStr of Object.keys(totalSlotsByRank)) {
        const rk = Number(rkStr);
        if (rk < 2) continue;
        const totalAtRank = totalSlotsByRank[rk] || 0;
        if (totalAtRank <= 0) continue;
        if (!grp.castOptions.some((o) => o.rank === rk)) {
          const spent = Math.min(
            totalAtRank,
            Math.max(0, Number(expendedPoolSlots[rk]) || 0)
          );
          const rem = Math.max(0, totalAtRank - spent);
          grp.castOptions.push({
            id: `pool-${rk}`,
            rank: rk,
            sourceKind: isSpontaneous ? "pool" : "daily",
            slotKey: `elem-summons-${rk}`,
            remaining: isSpontaneous ? rem : 1,
            total: isSpontaneous ? totalAtRank : 1,
            label: `Rank ${rk} (Elemental Summons)`
          });
        }
      }
    }
  }

  // 4. Innate & Item-Granted Summon Spells
  for (const isp of [
    ...(innateSpells?.fixedSpells || []),
    ...(itemGrantedSpells || [])
  ]) {
    const rules = getSummonSpellRules(isp);
    if (!rules) continue;
    const rk = getBaseRank(isp);
    const castKey = isp.sourceFeatName
      ? `item-spell-cast-innate-${isp.id}`
      : `item-spell-cast-${isp.id}`;
    const isAvail = isp.unlimited ? true : !expendedSlots[castKey];
    const grp = ensureGroup(isp, rules);
    grp.castOptions.push({
      id: castKey,
      rank: rk,
      sourceKind: "daily",
      slotKey: castKey,
      unlimited: Boolean(isp.unlimited),
      remaining: isAvail ? 1 : 0,
      total: 1,
      label: `Rank ${rk} (${isp.sourceFeatName || isp.sourceItemName || "Innate"})`
    });
  }

  return Array.from(bySpellKey.values())
    .map((g) => ({
      ...g,
      castOptions: g.castOptions.sort((a, b) => a.rank - b.rank)
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export default function SummonSpellsSection({
  character,
  onUpdateCharacter,
  summonSpells = []
}) {
  const [allCreatures, setAllCreatures] = useState(() => getFF2EBestiary());
  const [loadingBestiary, setLoadingBestiary] = useState(false);
  const [pickerForKey, setPickerForKey] = useState(null); // summon spell key currently picking a creature
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickerSystem, setPickerSystem] = useState("BOTH"); // "BOTH" | "FF2E" | "PF2E"
  const [includeUncommon, setIncludeUncommon] = useState(false);
  const [pickerLimit, setPickerLimit] = useState(50);
  const [expandedPreviewId, setExpandedPreviewId] = useState(null);

  const activeSummons = character?.activeSummons || {};
  const hasAnyCast = Object.keys(activeSummons).length > 0;

  // Lazy-load PF2E bestiary as soon as user casts a summon or opens the picker
  useEffect(() => {
    if (!pickerForKey && !hasAnyCast) return;
    if (allCreatures.length > 200) return;
    let active = true;
    setLoadingBestiary(true);
    loadAllBestiaryCreatures().then((list) => {
      if (active) {
        setAllCreatures(list);
        setLoadingBestiary(false);
      }
    });
    return () => {
      active = false;
    };
  }, [pickerForKey, hasAnyCast, allCreatures.length]);

  const handleCastSummon = (summonGroup, opt) => {
    if (!opt || (!opt.unlimited && opt.remaining <= 0)) return;
    onUpdateCharacter?.((prev) => {
      let nextExpendedSlots = { ...(prev.expendedSpellSlots || {}) };
      let nextExpendedPool = { ...(prev.expendedPoolSlots || {}) };

      if (opt.sourceKind === "pool") {
        const curSpent = Math.max(0, Number(nextExpendedPool[opt.rank]) || 0);
        nextExpendedPool[opt.rank] = Math.min(opt.total, curSpent + 1);
      } else if (opt.sourceKind === "prepared") {
        const freeSlot = (opt.slotKeys || []).find((k) => !nextExpendedSlots[k]);
        if (freeSlot) nextExpendedSlots[freeSlot] = true;
      } else if ((opt.sourceKind === "fos" || opt.sourceKind === "daily") && !opt.unlimited && opt.slotKey) {
        nextExpendedSlots[opt.slotKey] = true;
      }

      return {
        ...prev,
        expendedSpellSlots: nextExpendedSlots,
        expendedPoolSlots: nextExpendedPool,
        activeSummons: {
          ...(prev.activeSummons || {}),
          [summonGroup.key]: {
            spellKey: summonGroup.key,
            spellName: summonGroup.name,
            castRank: opt.rank,
            maxCreatureLevel: getSummonMaxCreatureLevel(opt.rank),
            creature: null,
            currentHp: null,
            tempHp: 0
          }
        }
      };
    });

    // Open the searchable creature picker immediately for this newly cast summon!
    setPickerForKey(summonGroup.key);
    setPickerSearch("");
    setPickerLimit(50);
  };

  const handleSelectSummonedCreature = (summonKey, creature) => {
    onUpdateCharacter?.((prev) => {
      const cur = prev.activeSummons?.[summonKey];
      if (!cur) return prev;
      return {
        ...prev,
        activeSummons: {
          ...(prev.activeSummons || {}),
          [summonKey]: {
            ...cur,
            creature,
            currentHp: Number(creature.hp) || 10,
            tempHp: 0
          }
        }
      };
    });
    setPickerForKey(null);
  };

  const handleAdjustSummonHp = (summonKey, mode, amount) => {
    const val = Math.max(1, Number(amount) || 1);
    onUpdateCharacter?.((prev) => {
      const cur = prev.activeSummons?.[summonKey];
      if (!cur || !cur.creature) return prev;
      const maxHp = Math.max(1, Number(cur.creature.hp) || 1);
      const curHp = cur.currentHp !== null && cur.currentHp !== undefined ? Number(cur.currentHp) : maxHp;
      const curTemp = Math.max(0, Number(cur.tempHp) || 0);
      let nextHp = curHp;
      let nextTemp = curTemp;
      if (mode === "damage") {
        const absorbed = Math.min(curTemp, val);
        nextTemp = curTemp - absorbed;
        nextHp = Math.max(0, curHp - (val - absorbed));
      } else if (mode === "heal") {
        nextHp = Math.min(maxHp, curHp + val);
      } else if (mode === "temp") {
        nextTemp = Math.max(curTemp, val);
      }
      return {
        ...prev,
        activeSummons: {
          ...(prev.activeSummons || {}),
          [summonKey]: {
            ...cur,
            currentHp: nextHp,
            tempHp: nextTemp
          }
        }
      };
    });
  };

  const handleDismissSummon = (summonKey) => {
    onUpdateCharacter?.((prev) => {
      const next = { ...(prev.activeSummons || {}) };
      delete next[summonKey];
      return {
        ...prev,
        activeSummons: next
      };
    });
    if (pickerForKey === summonKey) setPickerForKey(null);
  };

  const activePickerGroup = useMemo(
    () => summonSpells.find((g) => g.key === pickerForKey) || null,
    [summonSpells, pickerForKey]
  );
  const activePickerState = pickerForKey ? activeSummons[pickerForKey] || null : null;

  const pickerResults = useMemo(() => {
    if (!activePickerGroup || !activePickerState) return [];
    return filterCreaturesForSummon(
      allCreatures,
      activePickerGroup.rules,
      activePickerState.castRank,
      {
        systemFilter: pickerSystem,
        includeUncommon,
        search: pickerSearch
      }
    );
  }, [
    allCreatures,
    activePickerGroup,
    activePickerState,
    pickerSystem,
    includeUncommon,
    pickerSearch
  ]);

  if (summonSpells.length === 0) return null;

  return (
    <div className="space-y-4 rounded-xl border border-amber-500/40 bg-slate-950 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
              Summon Spells ({summonSpells.length})
            </span>
            <TraitList traits={["Summoned", "Minion"]} size="xs" />
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Cast a Summon spell below (spending an available spell slot) to unlock and choose an eligible summoned creature for that spell rank.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 px-2.5 py-1.5 text-[11px] font-bold text-sky-200">
          <span>Sustain</span>
          <ActionGlyph cost="1" />
          <span className="text-slate-300 font-normal">→ Minion gets 2 Actions</span>
        </div>
      </div>

      <div className="space-y-4">
        {summonSpells.map((grp) => {
          const activeState = activeSummons[grp.key] || null;
          return (
            <div
              key={grp.key}
              className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4"
            >
              {/* Spell Header + Cast Buttons by Available Rank */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-extrabold text-white">
                      {grp.name}
                    </h3>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                      {grp.rules.label}
                    </span>
                    {activeState && (
                      <span className="rounded border border-emerald-500/45 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-200">
                        Active • Rank {activeState.castRank} (Max Lv {activeState.maxCreatureLevel})
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {activeState
                      ? activeState.creature
                        ? `Currently summoning ${activeState.creature.name} (Creature ${activeState.creature.level}).`
                        : "Spell cast! Pick a creature below to show its statblock."
                      : "Cast this spell using one of your available spell ranks to summon a creature."}
                  </p>
                </div>

                {/* Available Spell Ranks to Cast */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {grp.castOptions.map((opt) => {
                    const maxLv = getSummonMaxCreatureLevel(opt.rank);
                    const disabled = !opt.unlimited && opt.remaining <= 0;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => handleCastSummon(grp, opt)}
                        title={
                          disabled
                            ? `No Rank ${opt.rank} slots remaining (rest on Spells tab)`
                            : `Cast ${grp.name} at Rank ${opt.rank} (summons up to Creature Level ${maxLv})`
                        }
                        className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                          disabled
                            ? "cursor-not-allowed border-slate-700 bg-slate-800/80 text-slate-500"
                            : "border-amber-500/50 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30"
                        }`}
                      >
                        Cast {opt.label}{" "}
                        <span className="font-mono text-[10px] opacity-85">
                          (Max Lv {maxLv}
                          {!opt.unlimited ? ` • ${opt.remaining}/${opt.total}` : ""})
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Summon Body (ONLY shown AFTER casting!) */}
              {activeState && (
                <>
                  {activeState.creature ? (
                    <CreatureStatblockCard
                      creature={activeState.creature}
                      isSummonedMinion
                      castRank={activeState.castRank}
                      liveHp={activeState.currentHp}
                      liveTempHp={activeState.tempHp}
                      onAdjustHp={(mode, amt) =>
                        handleAdjustSummonHp(grp.key, mode, amt)
                      }
                      onChangeCreature={() => {
                        setPickerForKey(grp.key);
                        setPickerSearch("");
                        setPickerLimit(50);
                      }}
                      onDismiss={() => handleDismissSummon(grp.key)}
                    />
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-amber-500/45 bg-amber-500/5 px-4 py-3">
                      <div className="text-xs text-amber-100">
                        <strong>{grp.name}</strong> cast at{" "}
                        <strong>Rank {activeState.castRank}</strong> — pick any eligible{" "}
                        <strong>{grp.rules.label}</strong> creature up to{" "}
                        <strong>Level {activeState.maxCreatureLevel}</strong>.
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPickerForKey(grp.key);
                            setPickerSearch("");
                            setPickerLimit(50);
                          }}
                          className="rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
                        >
                          Choose Summoned Creature
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDismissSummon(grp.key)}
                          className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/25"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Searchable Summon Creature Picker Modal */}
      {pickerForKey && activePickerGroup && activePickerState && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4"
          onClick={() => {
            setPickerForKey(null);
            setExpandedPreviewId(null);
          }}
        >
          <div
            className="flex h-[84vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-amber-500/45 bg-slate-900 text-slate-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950 px-5 py-4">
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-400">
                  {activePickerGroup.name} • Cast at Rank {activePickerState.castRank}
                </div>
                <h3 className="text-base font-extrabold text-white">
                  Choose Summoned Creature (Max Level {activePickerState.maxCreatureLevel})
                </h3>
                <p className="text-[11px] text-slate-400">
                  Filtered to {activePickerGroup.rules.label} (Creature Level ≤{" "}
                  {activePickerState.maxCreatureLevel}) • Click any row to preview its full statblock
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={pickerSystem}
                  onChange={(e) => {
                    setPickerSystem(e.target.value);
                    setPickerLimit(50);
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white"
                >
                  <option value="BOTH">Both</option>
                  <option value="FF2E">FF2E</option>
                  <option value="PF2E">PF2E</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setPickerForKey(null);
                    setExpandedPreviewId(null);
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-amber-400"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="shrink-0 space-y-2 border-b border-slate-800 bg-slate-950/50 px-5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  placeholder="Search eligible creatures by name, trait, or family..."
                  value={pickerSearch}
                  onChange={(e) => {
                    setPickerSearch(e.target.value);
                    setPickerLimit(50);
                  }}
                  className="min-w-[200px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
                <span className="font-mono text-[11px] text-slate-400">
                  {loadingBestiary
                    ? "Loading bestiary..."
                    : `${pickerResults.length} eligible`}
                </span>
              </div>
              <label className="flex items-center gap-2 text-[11px] text-slate-300">
                <input
                  type="checkbox"
                  checked={includeUncommon}
                  onChange={(e) => setIncludeUncommon(e.target.checked)}
                />
                Include Uncommon / Rare creatures (by default Summon spells require Common creatures)
              </label>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-5">
              {pickerResults.slice(0, pickerLimit).map((c) => {
                const isPreviewOpen = expandedPreviewId === c.id;
                return (
                  <div
                    key={c.id}
                    className={`rounded-xl border transition ${
                      isPreviewOpen
                        ? "border-amber-400/80 bg-slate-950 shadow-lg"
                        : "border-slate-800 bg-slate-950 hover:border-amber-400/60"
                    }`}
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        setExpandedPreviewId((cur) => (cur === c.id ? null : c.id))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setExpandedPreviewId((cur) => (cur === c.id ? null : c.id));
                        }
                      }}
                      className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">{c.name}</span>
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                            Creature {c.level}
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
                          {c.rarity && c.rarity !== "Common" && (
                            <span className="rounded bg-orange-500/20 px-1.5 py-0.5 text-[9px] font-bold text-orange-200">
                              {c.rarity}
                            </span>
                          )}
                          <span className="text-[10px] font-semibold text-amber-300/80">
                            {isPreviewOpen ? "Hide Statblock ▴" : "View Statblock ▾"}
                          </span>
                        </div>
                        <div className="truncate text-[11px] text-slate-400">
                          AC {c.ac} • HP {c.hp} • {c.size} • Speed {c.speed || "25 ft"}
                          {c.traits?.length > 0 ? ` • ${c.traits.join(", ")}` : ""}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedPreviewId(null);
                          handleSelectSummonedCreature(pickerForKey, c);
                        }}
                        className="shrink-0 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                      >
                        Summon
                      </button>
                    </div>
                    {isPreviewOpen && (
                      <div className="border-t border-slate-800/80 p-3">
                        <CreatureStatblockCard creature={c} isSummonedMinion={true} />
                      </div>
                    )}
                  </div>
                );
              })}

              {pickerResults.length > pickerLimit && (
                <button
                  type="button"
                  onClick={() => setPickerLimit((n) => n + 50)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 text-xs font-bold text-amber-300 hover:border-amber-400"
                >
                  Load More ({pickerResults.length - pickerLimit} remaining)
                </button>
              )}

              {!loadingBestiary && pickerResults.length === 0 && (
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-6 text-center text-xs text-slate-400">
                  No matching {includeUncommon ? "" : "Common "}creatures found at Level ≤{" "}
                  {activePickerState.maxCreatureLevel}. Try checking &ldquo;Include Uncommon / Rare&rdquo; or switching the system filter to Both.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
