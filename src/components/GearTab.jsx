import React, { useMemo, useState } from "react";
import StatBreakdownModal, { BuffBadge } from "./StatBreakdownModal";
import { computeInvestitureStats } from "../engine/featEffectsEngine";

const SAMPLE_FORMULAS = [
  {
    id: "form-healing-potion-minor",
    name: "Formula: Minor Healing Potion",
    level: 1,
    gilCost: 20,
    traits: ["Consumable", "Healing"],
    description: "Crafting recipe for a Minor Healing Potion. Takes 0 bulk/weight to keep in your Formula list."
  },
  {
    id: "form-magitek-shell",
    name: "Formula: Magitek Cartridges (10)",
    level: 1,
    gilCost: 15,
    traits: ["Consumable", "FF2E"],
    description: "Crafting recipe for magitek ammunition rounds. Takes 0 bulk/weight."
  },
  {
    id: "form-fire-materia-shard",
    name: "Formula: Raw Fire Materia Shard",
    level: 2,
    gilCost: 80,
    traits: ["Materia", "FF2E"],
    description: "Recipe for synthesizing a Raw Fire Materia shard. Takes 0 bulk/weight."
  }
];

function parseBulkValue(bulk) {
  if (bulk === undefined || bulk === null || bulk === "—" || bulk === "-") return 0;
  const str = String(bulk).trim().toUpperCase();
  if (str === "L") return 0.1; // 10 Light Bulk = 1 Bulk
  const num = Number(str);
  return Number.isNaN(num) ? 0 : num;
}

function formatBulk(totalBulk) {
  const whole = Math.floor(totalBulk + 1e-6);
  const light = Math.round((totalBulk - whole) * 10);
  if (whole === 0 && light === 0) return "0";
  if (light === 0) return `${whole}`;
  if (whole === 0) return `${light} L`;
  return `${whole} (${light} L)`;
}

export default function GearTab({
  character,
  onUpdateCharacter,
  mods,
  catalogItems = []
}) {
  const [gilAmountInput, setGilAmountInput] = useState("100");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [showAddGearModal, setShowAddGearModal] = useState(false);
  const [showContainerModal, setShowContainerModal] = useState(false);
  const [showFormulaModal, setShowFormulaModal] = useState(false);
  const [showInvestMath, setShowInvestMath] = useState(false);

  const [newContainerName, setNewContainerName] = useState("");
  const [sortContainersAlpha, setSortContainersAlpha] = useState(true);

  const gil = Number(character.gil) || 0;
  const inventory = Array.isArray(character.inventory) ? character.inventory : [];
  const containers = Array.isArray(character.containers) ? character.containers : [];
  const formulas = Array.isArray(character.formulas) ? character.formulas : [];

  const investitureStats = useMemo(
    () => computeInvestitureStats(character),
    [character]
  );

  const investedCount = useMemo(
    () => inventory.filter((it) => Boolean(it.invested)).length,
    [inventory]
  );

  const isOverInvested = investedCount > investitureStats.maxInvested;

  const toggleItemInvested = (uid) => {
    onUpdateCharacter((prev) => ({
      ...prev,
      inventory: (Array.isArray(prev.inventory) ? prev.inventory : []).map(
        (it) => (it.uid === uid ? { ...it, invested: !it.invested } : it)
      )
    }));
  };

  const strMod = mods.STR ?? 0;
  const encumberedThreshold = Math.max(1, 5 + strMod);
  const maxBulkThreshold = Math.max(2, 10 + strMod);

  // Formulas NEVER add weight/bulk
  const currentBulkTotal = useMemo(() => {
    const sum = inventory.reduce(
      (acc, item) => acc + parseBulkValue(item.bulk) * (Number(item.qty) || 1),
      0
    );
    return Math.floor(sum + 1e-6) + Math.round((sum - Math.floor(sum + 1e-6)) * 10) / 10;
  }, [inventory]);

  const isEncumbered = currentBulkTotal >= encumberedThreshold;
  const isOverMax = currentBulkTotal > maxBulkThreshold;

  const categories = useMemo(() => {
    const set = new Set(["All"]);
    for (const item of catalogItems) {
      if (item.category) set.add(item.category);
    }
    return Array.from(set);
  }, [catalogItems]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalogItems.filter((item) => {
      const catOk = categoryFilter === "All" || item.category === categoryFilter;
      if (!catOk) return false;
      if (!q) return true;
      const inName = String(item.name || "").toLowerCase().includes(q);
      const inDesc = String(item.description || "").toLowerCase().includes(q);
      const inTraits = (item.traits || []).some((t) =>
        String(t).toLowerCase().includes(q)
      );
      return inName || inDesc || inTraits;
    });
  }, [catalogItems, categoryFilter, searchQuery]);

  const handleAdjustGil = (multiplier) => {
    const parsed = Math.max(0, Math.floor(Number(gilAmountInput) || 0));
    if (parsed === 0) return;
    onUpdateCharacter((prev) => ({
      ...prev,
      gil: Math.max(0, (Number(prev.gil) || 0) + parsed * multiplier)
    }));
  };

  const handleAddItem = (item, mode) => {
    const price = Number(item.priceGil) || 0;
    if (mode === "buy" && gil < price) return;

    onUpdateCharacter((prev) => {
      const list = Array.isArray(prev.inventory) ? prev.inventory : [];
      const existingIdx = list.findIndex(
        (entry) => entry.id === item.id && (entry.containerId || "main") === "main"
      );
      let nextList;
      if (existingIdx >= 0) {
        nextList = list.map((entry, idx) =>
          idx === existingIdx ? { ...entry, qty: (Number(entry.qty) || 1) + 1 } : entry
        );
      } else {
        nextList = [
          ...list,
          {
            ...item,
            uid: `${item.id}-${Date.now()}`,
            qty: 1,
            containerId: "main"
          }
        ];
      }
      return {
        ...prev,
        gil: mode === "buy" ? (Number(prev.gil) || 0) - price : Number(prev.gil) || 0,
        inventory: nextList
      };
    });
  };

  const adjustQty = (uid, delta) => {
    onUpdateCharacter((prev) => {
      const list = Array.isArray(prev.inventory) ? prev.inventory : [];
      const next = list
        .map((entry) =>
          entry.uid === uid
            ? { ...entry, qty: (Number(entry.qty) || 1) + delta }
            : entry
        )
        .filter((entry) => (Number(entry.qty) || 0) > 0);
      return { ...prev, inventory: next };
    });
  };

  const moveItemContainer = (uid, containerId) => {
    onUpdateCharacter((prev) => ({
      ...prev,
      inventory: (prev.inventory || []).map((entry) =>
        entry.uid === uid ? { ...entry, containerId } : entry
      )
    }));
  };

  const handleCreateContainer = (e) => {
    e.preventDefault();
    const trimmed = newContainerName.trim();
    if (!trimmed) return;
    onUpdateCharacter((prev) => ({
      ...prev,
      containers: [
        ...(Array.isArray(prev.containers) ? prev.containers : []),
        { id: `cont-${Date.now()}`, name: trimmed }
      ]
    }));
    setNewContainerName("");
    setShowContainerModal(false);
  };

  const handleAddFormula = (formula) => {
    onUpdateCharacter((prev) => {
      const existing = Array.isArray(prev.formulas) ? prev.formulas : [];
      if (existing.some((f) => f.id === formula.id)) return prev;
      return {
        ...prev,
        formulas: [...existing, { ...formula, bulk: 0 }]
      };
    });
  };

  const orderedContainers = useMemo(() => {
    const list = [...containers];
    if (sortContainersAlpha) {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }
    return list;
  }, [containers, sortContainersAlpha]);

  const sections = useMemo(() => {
    const base = [{ id: "main", name: "Main Inventory" }, ...orderedContainers];
    return base.map((sec) => ({
      ...sec,
      items: inventory.filter((it) => (it.containerId || "main") === sec.id)
    }));
  }, [inventory, orderedContainers]);

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/90 p-5">
      {/* Gil Wallet */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-500/40 bg-slate-950 p-4">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
            Gil
          </div>
          <div className="mt-1 font-mono text-3xl font-extrabold text-white">
            {gil} Gil
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="number"
            min="0"
            step="1"
            aria-label="Gil amount"
            value={gilAmountInput}
            onChange={(e) => setGilAmountInput(e.target.value)}
            placeholder="Amount"
            className="w-28 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-sm font-bold text-white focus:border-amber-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => handleAdjustGil(1)}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 font-bold text-emerald-200 hover:bg-emerald-500/25"
          >
            + Add Gil
          </button>
          <button
            type="button"
            onClick={() => handleAdjustGil(-1)}
            className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 font-bold text-rose-200 hover:bg-rose-500/25"
          >
            - Remove Gil
          </button>
        </div>
      </div>

      {/* Action Buttons: Add Gear, Container, Formula */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => setShowAddGearModal(true)}
          className="rounded-xl border border-amber-500/40 bg-amber-500/15 py-2.5 text-xs font-bold uppercase tracking-wider text-amber-200 hover:bg-amber-500/25"
        >
          + Add Gear
        </button>
        <button
          type="button"
          onClick={() => setShowContainerModal(true)}
          className="rounded-xl border border-slate-700 bg-slate-950 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-200 hover:border-amber-400"
        >
          + Container
        </button>
        <button
          type="button"
          onClick={() => setShowFormulaModal(true)}
          className="rounded-xl border border-sky-500/40 bg-sky-500/15 py-2.5 text-xs font-bold uppercase tracking-wider text-sky-200 hover:bg-sky-500/25"
        >
          + Formula
        </button>
      </div>

      {/* PF2E Bulk Bar + Invested Items Tracker */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
            isOverMax
              ? "border-rose-500/50 bg-rose-950/30 text-rose-200"
              : isEncumbered
              ? "border-amber-500/50 bg-amber-950/20 text-amber-200"
              : "border-slate-800 bg-slate-950 text-slate-300"
          }`}
        >
          <span>
            Current Bulk:{" "}
            <strong className="font-mono text-white">
              {formatBulk(currentBulkTotal)}
            </strong>
          </span>
          <span>
            Encumbered:{" "}
            <strong className="font-mono text-white">{encumberedThreshold}</strong>
          </span>
          <span>
            Maximum:{" "}
            <strong className="font-mono text-white">{maxBulkThreshold}</strong>
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowInvestMath(true)}
          title="Click to view Investiture Limit math breakdown"
          className={`group flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-left text-xs font-semibold transition ${
            isOverInvested
              ? "border-rose-500/50 bg-rose-950/30 text-rose-200"
              : investitureStats.bonus > 0
              ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-100 hover:border-emerald-400"
              : "border-slate-800 bg-slate-950 text-slate-300 hover:border-amber-400/70"
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span>
              Invested Items:{" "}
              <strong
                className={`font-mono text-sm ${
                  isOverInvested
                    ? "text-rose-300"
                    : investitureStats.bonus > 0
                    ? "text-emerald-300"
                    : "text-white"
                }`}
              >
                {investedCount} / {investitureStats.maxInvested}
              </strong>
            </span>
            <span className="text-[9px] font-bold uppercase text-amber-400/80 opacity-0 transition group-hover:opacity-100">
              Math
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {investitureStats.activeBadges.map((b, i) => (
              <BuffBadge key={i} label={b.label} type={b.type} />
            ))}
            {isOverInvested && (
              <BuffBadge label="Over Invested Cap" type="penalty" />
            )}
          </div>
        </button>
      </div>

      {/* Inventory & Containers */}
      <div className="space-y-4">
        {sections.map((sec) => (
          <div
            key={sec.id}
            className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-sm font-bold text-white">{sec.name}</h3>
              <span className="text-xs text-slate-400">
                {sec.items.length} item(s)
              </span>
            </div>

            {sec.items.length === 0 ? (
              <p className="text-xs text-slate-500">No items in this section.</p>
            ) : (
              <div className="space-y-2">
                {sec.items.map((item) => (
                  <div
                    key={item.uid}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/90 bg-slate-900/70 px-3 py-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-white">{item.name}</span>
                      {item.invested && (
                        <BuffBadge label="Invested" type="item" />
                      )}
                      <span className="text-slate-400">
                        Bulk: {item.bulk ?? "—"} • {Number(item.priceGil) || 0} Gil
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleItemInvested(item.uid)}
                        className={`rounded border px-2 py-0.5 text-[11px] font-semibold transition ${
                          item.invested
                            ? "border-amber-400/60 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
                            : "border-slate-700 bg-slate-950 text-slate-400 hover:border-amber-400/60 hover:text-slate-200"
                        }`}
                        title="Toggle magic item investiture"
                      >
                        {item.invested ? "Invested" : "Invest"}
                      </button>

                      <select
                        aria-label={`Move ${item.name}`}
                        value={item.containerId || "main"}
                        onChange={(e) => moveItemContainer(item.uid, e.target.value)}
                        className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
                      >
                        <option value="main">Main Inventory</option>
                        {orderedContainers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => adjustQty(item.uid, -1)}
                        className="rounded bg-slate-800 px-2 py-0.5 font-mono text-white"
                      >
                        -
                      </button>
                      <span className="font-mono font-bold text-amber-300">
                        {item.qty || 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => adjustQty(item.uid, 1)}
                        className="rounded bg-slate-800 px-2 py-0.5 font-mono text-white"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Weightless Formulas / Recipes Section */}
      <div className="space-y-2 rounded-xl border border-sky-500/30 bg-slate-950 p-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
          <h3 className="text-sm font-bold text-sky-300">
            Formulas & Recipes ({formulas.length})
          </h3>
          <span className="rounded bg-sky-500/15 px-2 py-0.5 font-mono text-[11px] text-sky-200">
            0 Bulk (Weightless)
          </span>
        </div>

        {formulas.length === 0 ? (
          <p className="text-xs text-slate-500">
            No formulas added yet. Click <strong>+ Formula</strong> to add recipes
            without increasing bulk.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {formulas.map((f) => (
              <div
                key={f.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs"
              >
                <div>
                  <div className="font-bold text-white">{f.name}</div>
                  <div className="mt-0.5 text-slate-400">{f.description}</div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCharacter((prev) => ({
                      ...prev,
                      formulas: (prev.formulas || []).filter((x) => x.id !== f.id)
                    }))
                  }
                  className="text-rose-400 hover:text-rose-200"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Gear Modal */}
      {showAddGearModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-base font-bold text-white">
                Add Gear • Gil: {gil}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddGearModal(false)}
                className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300"
              >
                Finished
              </button>
            </div>

            <input
              type="text"
              placeholder="Search by name, trait, or description..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />

            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                    categoryFilter === cat
                      ? "bg-amber-500 text-slate-950"
                      : "bg-slate-800 text-slate-300"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              {filteredCatalog.map((item) => {
                const price = Number(item.priceGil) || 0;
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 p-3"
                  >
                    <div>
                      <div className="text-sm font-bold text-white">{item.name}</div>
                      <div className="text-xs text-slate-400">
                        {item.category || "Gear"} • Bulk: {item.bulk ?? "—"} • Cost:{" "}
                        {price} Gil
                      </div>
                      {item.description && (
                        <p className="mt-1 text-xs text-slate-300">
                          {item.description}
                        </p>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleAddItem(item, "give")}
                        className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200"
                      >
                        Give
                      </button>
                      <button
                        type="button"
                        disabled={gil < price}
                        onClick={() => handleAddItem(item, "buy")}
                        className="rounded border border-emerald-500/40 bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-200 disabled:opacity-40"
                      >
                        Buy ({price} Gil)
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Container Modal */}
      {showContainerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleCreateContainer}
            className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-5 space-y-4"
          >
            <h3 className="text-base font-bold text-white">Container Options</h3>
            <input
              type="text"
              placeholder="Container Name (e.g., Backpack, Spacious Pouch)"
              value={newContainerName}
              onChange={(e) => setNewContainerName(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={sortContainersAlpha}
                onChange={(e) => setSortContainersAlpha(e.target.checked)}
              />
              Display Containers Alphabetically
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowContainerModal(false)}
                className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950"
              >
                Add Container
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Formula Modal */}
      {showFormulaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-base font-bold text-white">
                Add Formulas (0 Bulk / Weightless)
              </h3>
              <button
                type="button"
                onClick={() => setShowFormulaModal(false)}
                className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300"
              >
                Done
              </button>
            </div>
            <div className="space-y-2">
              {SAMPLE_FORMULAS.map((form) => {
                const alreadyAdded = formulas.some((f) => f.id === form.id);
                return (
                  <div
                    key={form.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 p-3"
                  >
                    <div>
                      <div className="text-sm font-bold text-white">{form.name}</div>
                      <div className="text-xs text-slate-400">{form.description}</div>
                    </div>
                    <button
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => handleAddFormula(form)}
                      className="rounded border border-sky-500/40 bg-sky-500/20 px-3 py-1 text-xs font-semibold text-sky-200 disabled:opacity-40"
                    >
                      {alreadyAdded ? "Added" : "Add"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      <StatBreakdownModal
        isOpen={showInvestMath}
        onClose={() => setShowInvestMath(false)}
        title="Invested Magic Item Limit"
        subtitle={`Currently Invested: ${investedCount} / ${investitureStats.maxInvested}`}
        breakdown={investitureStats.breakdown}
        finalLabel="Maximum Invested Items"
        finalValue={`${investitureStats.maxInvested} items`}
      />
    </section>
  );
}