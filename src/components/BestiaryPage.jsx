import React, { useEffect, useMemo, useState } from "react";
import CreatureStatblockCard from "./CreatureStatblockCard";
import TraitList from "./TraitBadge";
import { getFF2EBestiary, loadAllBestiaryCreatures } from "../utils/bestiaryLoader";
import { fuzzyFilterAndSort } from "../utils/fuzzySearch";

const CREATURE_TRAIT_FILTERS = [
  "All",
  "Aberration",
  "Animal",
  "Beast",
  "Celestial",
  "Construct",
  "Dragon",
  "Elemental",
  "Fey",
  "Fiend",
  "Fungus",
  "Giant",
  "Humanoid",
  "Machina",
  "Monitor",
  "Ooze",
  "Plant",
  "Undead",
  "Voidsent"
];

const RARITY_FILTERS = ["All", "Common", "Uncommon", "Rare", "Unique"];
const SIZE_FILTERS = ["All", "Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"];

export default function BestiaryPage({ onBack }) {
  const [allCreatures, setAllCreatures] = useState(() => getFF2EBestiary());
  const [loadingPf2e, setLoadingPf2e] = useState(true);
  const [systemFilter, setSystemFilter] = useState("BOTH"); // "BOTH" | "FF2E" | "PF2E"
  const [search, setSearch] = useState("");
  const [traitFilter, setTraitFilter] = useState("All");
  const [rarityFilter, setRarityFilter] = useState("All");
  const [sizeFilter, setSizeFilter] = useState("All");
  const [minLevel, setMinLevel] = useState("-1");
  const [maxLevel, setMaxLevel] = useState("25");
  const [showFilters, setShowFilters] = useState(true);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [selectedCreature, setSelectedCreature] = useState(null);

  useEffect(() => {
    let active = true;
    loadAllBestiaryCreatures().then((list) => {
      if (active) {
        setAllCreatures(list);
        setLoadingPf2e(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const minL = minLevel === "" ? -5 : Number(minLevel);
    const maxL = maxLevel === "" ? 30 : Number(maxLevel);

    const base = allCreatures.filter((c) => {
      if (systemFilter !== "BOTH" && c.system !== systemFilter) return false;
      if (Number(c.level) < minL || Number(c.level) > maxL) return false;
      if (
        rarityFilter !== "All" &&
        String(c.rarity || "Common").toLowerCase() !== rarityFilter.toLowerCase()
      ) {
        return false;
      }
      if (
        sizeFilter !== "All" &&
        String(c.size || "Medium").toLowerCase() !== sizeFilter.toLowerCase()
      ) {
        return false;
      }
      if (traitFilter !== "All") {
        const needle = traitFilter.toLowerCase();
        const hay = [...(c.traits || []), c.family || ""].map((t) =>
          String(t).toLowerCase()
        );
        if (!hay.some((t) => t === needle || t.includes(needle))) return false;
      }
      return true;
    });

    if (!search.trim()) {
      return base.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
    }

    return fuzzyFilterAndSort(
      base,
      search,
      (c) => c.name || "",
      (c) => `${c.family || ""} ${(c.traits || []).join(" ")} ${c.source || ""}`
    );
  }, [
    allCreatures,
    systemFilter,
    search,
    traitFilter,
    rarityFilter,
    sizeFilter,
    minLevel,
    maxLevel
  ]);

  const ff2eCount = useMemo(
    () => allCreatures.filter((c) => c.system === "FF2E").length,
    [allCreatures]
  );
  const pf2eCount = useMemo(
    () => allCreatures.filter((c) => c.system === "PF2E").length,
    [allCreatures]
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-7xl space-y-4 px-4 py-5 sm:px-6">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/90 px-5 py-4">
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:border-amber-400 hover:text-white"
              >
                ← Main Menu
              </button>
            )}
            <div>
              <h1 className="text-xl font-extrabold text-white">
                Geode 2E Bestiary
              </h1>
              <p className="text-xs text-slate-400">
                {loadingPf2e
                  ? `Loaded ${ff2eCount} FF2E creatures • Loading PF2E Bestiary...`
                  : `${allCreatures.length.toLocaleString()} total creatures (${ff2eCount} FF2E • ${pf2eCount.toLocaleString()} PF2E)`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={systemFilter}
              onChange={(e) => {
                setSystemFilter(e.target.value);
                setVisibleLimit(60);
              }}
              aria-label="Filter Bestiary by System"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white focus:border-amber-400 focus:outline-none"
            >
              <option value="BOTH">Both (FF2E &amp; PF2E)</option>
              <option value="FF2E">FF2E Only ({ff2eCount})</option>
              <option value="PF2E">PF2E Only ({pf2eCount.toLocaleString()})</option>
            </select>

            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-slate-200 hover:border-amber-400"
            >
              {showFilters ? "Hide Filters" : "Show Filters"}
            </button>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/90 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="Search creatures by name, family, trait, or source..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleLimit(60);
              }}
              className="min-w-[240px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
            />
            <span className="font-mono text-xs text-slate-400">
              {filtered.length.toLocaleString()} matches
            </span>
          </div>

          {showFilters && (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-400">
                  Creature Trait
                </label>
                <select
                  value={traitFilter}
                  onChange={(e) => {
                    setTraitFilter(e.target.value);
                    setVisibleLimit(60);
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                >
                  {CREATURE_TRAIT_FILTERS.map((t) => (
                    <option key={t} value={t}>
                      {t === "All" ? "All Traits" : t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-400">
                  Rarity
                </label>
                <select
                  value={rarityFilter}
                  onChange={(e) => {
                    setRarityFilter(e.target.value);
                    setVisibleLimit(60);
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                >
                  {RARITY_FILTERS.map((r) => (
                    <option key={r} value={r}>
                      {r === "All" ? "All Rarities" : r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-400">
                  Size
                </label>
                <select
                  value={sizeFilter}
                  onChange={(e) => {
                    setSizeFilter(e.target.value);
                    setVisibleLimit(60);
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                >
                  {SIZE_FILTERS.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz === "All" ? "All Sizes" : sz}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-400">
                  Min Level
                </label>
                <input
                  type="number"
                  min={-1}
                  max={25}
                  value={minLevel}
                  onChange={(e) => {
                    setMinLevel(e.target.value);
                    setVisibleLimit(60);
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-400">
                  Max Level
                </label>
                <input
                  type="number"
                  min={-1}
                  max={25}
                  value={maxLevel}
                  onChange={(e) => {
                    setMaxLevel(e.target.value);
                    setVisibleLimit(60);
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white"
                />
              </div>
            </div>
          )}
        </div>

        {/* Two-Pane Browser: List + Active Statblock */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-5">
            {filtered.slice(0, visibleLimit).map((c) => {
              const isSelected = selectedCreature?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCreature(c)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition ${
                    isSelected
                      ? "border-amber-400 bg-amber-500/10"
                      : "border-slate-800 bg-slate-900/80 hover:border-slate-700"
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-white text-sm">
                        {c.name}
                      </span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                        Lv {c.level}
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
                    </div>
                    <div className="truncate text-[10px] text-slate-400">
                      AC {c.ac} • HP {c.hp} • {c.size}
                      {c.traits?.length > 0 ? ` • ${c.traits.slice(0, 3).join(", ")}` : ""}
                    </div>
                  </div>
                  <span className="shrink-0 text-[11px] font-bold text-amber-300">
                    View
                  </span>
                </button>
              );
            })}

            {filtered.length > visibleLimit && (
              <button
                type="button"
                onClick={() => setVisibleLimit((n) => n + 60)}
                className="w-full rounded-xl border border-sky-500/40 bg-sky-500/15 py-2.5 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
              >
                Load More ({(filtered.length - visibleLimit).toLocaleString()} remaining)
              </button>
            )}

            {filtered.length === 0 && (
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 text-center text-xs text-slate-400">
                No creatures match your current filters.
              </div>
            )}
          </div>

          <div className="lg:col-span-7">
            {selectedCreature ? (
              <div className="lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto lg:pr-1">
                <CreatureStatblockCard creature={selectedCreature} />
              </div>
            ) : (
              <div className="flex min-h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center">
                <div className="text-sm font-bold text-slate-300">
                  Select a creature to inspect its full statblock
                </div>
                <p className="mt-1 max-w-sm text-xs text-slate-500">
                  Browse both the FF2E Core Bestiary and PF2E Monster Core / Bestiary creatures with full AC, saves, HP, strikes, resistances, weaknesses, and special abilities.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
