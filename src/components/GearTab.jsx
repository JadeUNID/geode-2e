import React, { useMemo, useState } from "react";
import StatBreakdownModal, { BuffBadge } from "./StatBreakdownModal";
import TraitList from "./TraitBadge";
import FormattedRulesText from "./FormattedRulesText";
import { computeInvestitureStats } from "../engine/featEffectsEngine";
import {
  itemRequiresInvestiture,
  isApexItem,
  parseApexItemInfo
} from "../engine/gearEffectsEngine";
import { parseDamageTypeChoiceInfo } from "../engine/defensesEngine";
import { fuzzyFilterAndSort } from "../utils/fuzzySearch";

const PB_PRIMARY_TABS = ["Gear", "Consumables", "Magic Items", "All", "Custom"];

const PB_SUBTABS = {
  Gear: [
    "Adventuring",
    "Ammunition",
    "Misc",
    "Weapon Attachments",
    "Weapons",
    "Armor",
    "Shields"
  ],
  Consumables: [
    "Magic Potions",
    "Alchemical",
    "Snares",
    "Talismans",
    "Stellazio",
    "All Consumables"
  ],
  "Magic Items": [
    "Held Items",
    "Worn Items",
    "Staves",
    "Wands",
    "Scrolls",
    "Artifacts",
    "Ikons",
    "Materia"
  ]
};

function roundGil(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

function formatGil(val) {
  const n = roundGil(val);
  if (Math.abs(n - Math.round(n)) < 1e-6) {
    return Math.round(n).toLocaleString();
  }
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  });
}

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
  const [primaryTab, setPrimaryTab] = useState("Gear");
  const [subTab, setSubTab] = useState("Adventuring");
  const [systemFilter, setSystemFilter] = useState("ALL"); // "ALL" | "FF2E" | "PF2E"
  const [visibleLimit, setVisibleLimit] = useState(80);
  const [expandedCatalogKey, setExpandedCatalogKey] = useState(null);
  const [showAddGearModal, setShowAddGearModal] = useState(false);
  const [showContainerModal, setShowContainerModal] = useState(false);
  const [showFormulaModal, setShowFormulaModal] = useState(false);
  const [showInvestMath, setShowInvestMath] = useState(false);
  const [inspectingItem, setInspectingItem] = useState(null);
  const [apexPrompt, setApexPrompt] = useState(null); // { item, attrs, chosenAttr }
  const [apexNotice, setApexNotice] = useState("");
  const [recentlyAdded, setRecentlyAdded] = useState({}); // { [itemId]: "give" | "buy" }
  const [gilFeedback, setGilFeedback] = useState(null); // null | "added" | "removed"
  const [overBulkPrompt, setOverBulkPrompt] = useState(null); // { item, mode, currentBulk, itemBulk, nextBulk, maxBulk, onConfirmExtra, qtyUid }
  const [damageTypePrompt, setDamageTypePrompt] = useState(null); // { item, mode, options, choiceInfo, picked }

  const [customItem, setCustomItem] = useState({
    name: "",
    level: 0,
    priceGil: "10",
    bulk: "L",
    pbGroup: "Gear",
    pbSubcategory: "Adventuring",
    traitsText: "",
    description: ""
  });

  const [newContainerName, setNewContainerName] = useState("");
  const [sortContainersAlpha, setSortContainersAlpha] = useState(true);

  const gil = roundGil(character.gil);
  const inventory = Array.isArray(character.inventory) ? character.inventory : [];
  const containers = Array.isArray(character.containers) ? character.containers : [];
  const formulas = Array.isArray(character.formulas) ? character.formulas : [];
  const activeApexBoost = character?.apexBoost || null;

  // Map item id -> total quantity across all containers so Add Gear can show how many the player owns
  const inventoryQtyById = useMemo(() => {
    const map = {};
    for (const entry of inventory) {
      if (!entry?.id) continue;
      map[entry.id] = (map[entry.id] || 0) + (Number(entry.qty) || 1);
    }
    return map;
  }, [inventory]);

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
    const targetItem = inventory.find((it) => it.uid === uid);
    if (!targetItem) return;
    const willInvest = !targetItem.invested;

    // Invest/uninvest the item
    onUpdateCharacter((prev) => ({
      ...prev,
      inventory: (Array.isArray(prev.inventory) ? prev.inventory : []).map(
        (it) => (it.uid === uid ? { ...it, invested: willInvest } : it)
      )
    }));

    // If investing in an Apex item: prompt to apply the Apex attribute boost (once per day!)
    if (willInvest && isApexItem(targetItem)) {
      const info = parseApexItemInfo(targetItem);
      if (activeApexBoost?.attr) {
        setApexNotice(
          `Your daily Apex boost (${activeApexBoost.attr} from ${activeApexBoost.itemName}) is already active. Click "Reset All Invested" to switch Apex items.`
        );
      } else if (info && info.attrs.length > 0) {
        setApexNotice("");
        setApexPrompt({
          item: targetItem,
          attrs: info.attrs,
          chosenAttr: info.attrs[0]
        });
      }
    }
  };

  const applyApexChoice = (apply) => {
    if (apply && apexPrompt?.chosenAttr) {
      onUpdateCharacter((prev) => ({
        ...prev,
        apexBoost: {
          attr: apexPrompt.chosenAttr,
          itemUid: apexPrompt.item.uid,
          itemName: apexPrompt.item.name
        }
      }));
    }
    setApexPrompt(null);
  };

  const resetAllInvested = () => {
    setApexNotice("");
    onUpdateCharacter((prev) => ({
      ...prev,
      apexBoost: null,
      inventory: (Array.isArray(prev.inventory) ? prev.inventory : []).map(
        (it) => (it.invested ? { ...it, invested: false } : it)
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

  const isEncumbered = currentBulkTotal > encumberedThreshold;
  const isOverMax = currentBulkTotal > maxBulkThreshold;

  const handleSelectPrimaryTab = (tab) => {
    setPrimaryTab(tab);
    setVisibleLimit(80);
    if (PB_SUBTABS[tab]) {
      setSubTab(PB_SUBTABS[tab][0]);
    } else {
      setSubTab("");
    }
  };

  const filteredCatalog = useMemo(() => {
    if (primaryTab === "Custom") return [];
    const preFiltered = catalogItems.filter((item) => {
      if (systemFilter !== "ALL") {
        const sys = String(item.system || "FF2E").toUpperCase();
        if (sys !== systemFilter) return false;
      }
      if (primaryTab !== "All") {
        const grp = item.pbGroup || "Gear";
        if (grp !== primaryTab) return false;
        if (
          subTab &&
          subTab !== "All Consumables" &&
          (item.pbSubcategory || item.category) !== subTab
        ) {
          return false;
        }
      }
      return true;
    });
    return fuzzyFilterAndSort(
      preFiltered,
      searchQuery,
      (item) => item.name || "",
      (item) => `${(item.traits || []).join(" ")} ${item.description || ""}`
    );
  }, [catalogItems, primaryTab, subTab, systemFilter, searchQuery]);

  const handleAdjustGil = (multiplier) => {
    const parsed = Math.max(0, roundGil(gilAmountInput));
    if (parsed === 0) return;
    onUpdateCharacter((prev) => ({
      ...prev,
      gil: Math.max(0, roundGil((Number(prev.gil) || 0) + parsed * multiplier))
    }));
    setGilFeedback(multiplier > 0 ? "added" : "removed");
    window.clearTimeout(window.__ff2eGilFeedbackTimer);
    window.__ff2eGilFeedbackTimer = window.setTimeout(
      () => setGilFeedback(null),
      1300
    );
  };

  const handleAddItem = (item, mode, options = {}) => {
    const price = roundGil(item.priceGil);
    if (mode === "buy" && gil + 1e-6 < price) return;

    // If this item requires picking a damage/energy type (e.g., Energy-Resistant / Ring of Energy Resistance), prompt before adding!
    if (!options.chosenDamageType && !item.chosenDamageType) {
      const choiceInfo = parseDamageTypeChoiceInfo(item);
      if (choiceInfo) {
        setDamageTypePrompt({
          item,
          mode,
          options,
          choiceInfo,
          picked: choiceInfo.options[0] || ""
        });
        return;
      }
    }

    const effectiveChosenType = options.chosenDamageType || item.chosenDamageType || null;
    const itemBulk = parseBulkValue(item.bulk);
    const projectedBulk = Math.round((currentBulkTotal + itemBulk) * 10) / 10;
    if (!options.bypassMaxBulk && itemBulk > 0 && projectedBulk > maxBulkThreshold) {
      setOverBulkPrompt({
        item: effectiveChosenType ? { ...item, chosenDamageType: effectiveChosenType } : item,
        mode,
        currentBulk: currentBulkTotal,
        itemBulk,
        nextBulk: projectedBulk,
        maxBulk: maxBulkThreshold,
        onConfirmExtra: options.onConfirmExtra || null
      });
      return;
    }

    onUpdateCharacter((prev) => {
      const list = Array.isArray(prev.inventory) ? prev.inventory : [];
      const existingIdx = list.findIndex(
        (entry) =>
          entry.id === item.id &&
          (entry.containerId || "main") === "main" &&
          (entry.chosenDamageType || null) === effectiveChosenType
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
            ...(effectiveChosenType ? { chosenDamageType: effectiveChosenType } : {}),
            uid: `${item.id}-${Date.now()}`,
            qty: 1,
            containerId: "main"
          }
        ];
      }
      return {
        ...prev,
        gil:
          mode === "buy"
            ? Math.max(0, roundGil((Number(prev.gil) || 0) - price))
            : roundGil(prev.gil),
        inventory: nextList
      };
    });

    options.onConfirmExtra?.();

    // Brief visual confirmation on the Give/Buy button so the player knows their tap registered
    if (item?.id) {
      setRecentlyAdded((prev) => ({ ...prev, [item.id]: mode }));
      window.setTimeout(() => {
        setRecentlyAdded((prev) => {
          if (!prev[item.id]) return prev;
          const next = { ...prev };
          delete next[item.id];
          return next;
        });
      }, 1100);
    }
  };

  const handleAddCustomItem = (mode) => {
    const trimmed = customItem.name.trim();
    if (!trimmed) return;
    const priceNum = Math.max(0, roundGil(customItem.priceGil));
    const parsedTraits = customItem.traitsText
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const created = {
      id: `custom-${Date.now()}`,
      name: trimmed,
      level: Number(customItem.level) || 0,
      priceGil: priceNum,
      price: `${formatGil(priceNum)} gil`,
      bulk: customItem.bulk || "—",
      pbGroup: customItem.pbGroup,
      pbSubcategory: customItem.pbSubcategory,
      category: customItem.pbSubcategory,
      traits: parsedTraits.length > 0 ? parsedTraits : ["Custom"],
      system: "Custom",
      description: customItem.description.trim() || "Custom item."
    };
    handleAddItem(created, mode, {
      onConfirmExtra: () =>
        setCustomItem((prev) => ({
          ...prev,
          name: "",
          description: "",
          traitsText: ""
        }))
    });
  };

  const adjustQty = (uid, delta, bypassMaxBulk = false) => {
    if (delta > 0 && !bypassMaxBulk) {
      const target = inventory.find((entry) => entry.uid === uid);
      if (target) {
        const itemBulk = parseBulkValue(target.bulk) * delta;
        const projectedBulk = Math.round((currentBulkTotal + itemBulk) * 10) / 10;
        if (itemBulk > 0 && projectedBulk > maxBulkThreshold) {
          setOverBulkPrompt({
            item: target,
            mode: "qty",
            qtyUid: uid,
            qtyDelta: delta,
            currentBulk: currentBulkTotal,
            itemBulk,
            nextBulk: projectedBulk,
            maxBulk: maxBulkThreshold
          });
          return;
        }
      }
    }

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
            className={`rounded-lg border px-3 py-1.5 font-bold transition ${
              gilFeedback === "added"
                ? "border-emerald-400 bg-emerald-500 text-slate-950"
                : "border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
            }`}
          >
            {gilFeedback === "added" ? "✓ Added!" : "+ Add Gil"}
          </button>
          <button
            type="button"
            onClick={() => handleAdjustGil(-1)}
            className={`rounded-lg border px-3 py-1.5 font-bold transition ${
              gilFeedback === "removed"
                ? "border-rose-400 bg-rose-500 text-white"
                : "border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
            }`}
          >
            {gilFeedback === "removed" ? "✓ Removed!" : "- Remove Gil"}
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
            <strong className="font-mono text-white">&gt;{encumberedThreshold}</strong>
          </span>
          <span>
            Maximum:{" "}
            <strong className="font-mono text-white">{maxBulkThreshold}</strong>
          </span>
          {isOverMax ? (
            <span className="rounded border border-rose-400/50 bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-rose-200">
              Over Max Bulk
            </span>
          ) : isEncumbered ? (
            <span className="rounded border border-amber-400/50 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-amber-200">
              Encumbered (Auto)
            </span>
          ) : null}
        </div>

        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs font-semibold transition ${
            isOverInvested
              ? "border-rose-500/50 bg-rose-950/30 text-rose-200"
              : investitureStats.bonus > 0
              ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-100"
              : "border-slate-800 bg-slate-950 text-slate-300"
          }`}
        >
          <button
            type="button"
            onClick={() => setShowInvestMath(true)}
            title="Click to view Investiture Limit math breakdown"
            className="group flex flex-wrap items-center gap-2 text-left"
          >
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
          </button>
          <div className="flex flex-wrap items-center gap-1.5">
            {investitureStats.activeBadges.map((b, i) => (
              <BuffBadge key={i} label={b.label} type={b.type} />
            ))}
            {activeApexBoost?.attr && (
              <BuffBadge
                label={`Apex: ${activeApexBoost.attr} (+1 / +4)`}
                type="item"
              />
            )}
            {isOverInvested && (
              <BuffBadge label="Over Invested Cap" type="penalty" />
            )}
            <button
              type="button"
              onClick={resetAllInvested}
              disabled={investedCount === 0 && !activeApexBoost}
              title="Clear all invested item slots and daily Apex boost for daily preparations"
              className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-[11px] font-bold text-amber-200 transition hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Reset All Invested
            </button>
          </div>
        </div>
      </div>

      {apexNotice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          <span>{apexNotice}</span>
          <button
            type="button"
            onClick={() => setApexNotice("")}
            className="shrink-0 rounded border border-amber-500/40 px-2 py-0.5 text-[11px] font-bold hover:bg-amber-500/20"
          >
            Dismiss
          </button>
        </div>
      )}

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
                {sec.items.map((item) => {
                  const needsInvest = itemRequiresInvestiture(item);
                  const isApex = isApexItem(item);
                  const isActiveApexItem =
                    activeApexBoost?.itemUid &&
                    activeApexBoost.itemUid === item.uid;
                  return (
                  <div
                    key={item.uid}
                    className="flex flex-col gap-2.5 rounded-lg border border-slate-800/90 bg-slate-900/70 px-3 py-2.5 text-xs transition hover:border-slate-700 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <button
                      type="button"
                      onClick={() => setInspectingItem(item)}
                      title="Click to inspect full item description"
                      className="flex min-w-0 flex-1 flex-col gap-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-white underline-offset-2 hover:text-amber-300 hover:underline">
                          {item.name}
                        </span>
                        {item.invested && needsInvest && (
                          <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                            Active
                          </span>
                        )}
                        {isActiveApexItem && (
                          <BuffBadge
                            label={`Apex ${activeApexBoost.attr}`}
                            type="feat"
                          />
                        )}
                        {needsInvest && !item.invested && (
                          <span className="inline-flex shrink-0 whitespace-nowrap rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300/80">
                            {isApex ? "Invest (Apex)" : "Invest to activate"}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400">
                        Bulk: {item.bulk ?? "—"} • {formatGil(item.priceGil)} Gil
                      </span>
                    </button>

                    <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                      {needsInvest && (
                        <button
                          type="button"
                          onClick={() => toggleItemInvested(item.uid)}
                          className={`shrink-0 whitespace-nowrap rounded border px-2.5 py-1 text-[11px] font-semibold transition ${
                            item.invested
                              ? "border-amber-400/70 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
                              : "border-amber-500/40 bg-slate-950 text-amber-200 hover:bg-amber-500/15"
                          }`}
                          title="Toggle magic item investiture"
                        >
                          {item.invested ? "Invested ✓" : "Invest"}
                        </button>
                      )}

                      <select
                        aria-label={`Move ${item.name}`}
                        value={item.containerId || "main"}
                        onChange={(e) => moveItemContainer(item.uid, e.target.value)}
                        className="min-w-0 max-w-[150px] rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
                      >
                        <option value="main">Main Inventory</option>
                        {orderedContainers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => adjustQty(item.uid, -1)}
                          className="rounded bg-slate-800 px-2 py-0.5 font-mono text-white"
                        >
                          -
                        </button>
                        <span className="min-w-[1.25rem] text-center font-mono font-bold text-amber-300">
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
                  </div>
                  );
                })}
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

      {/* Add Gear Modal (Pathbuilder 2E Categories • Cohesive Amber/Slate Theme) */}
      {showAddGearModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 sm:p-6">
          <div className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl">
            {/* Header */}
            <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-800 bg-slate-950 px-6 py-4">
              <div>
                <h3 className="text-lg font-extrabold text-white">
                  Add Gear • Wallet:{" "}
                  <span className="font-mono text-amber-300">
                    {formatGil(gil)} Gil
                  </span>
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddGearModal(false)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-200 transition hover:border-amber-400 hover:text-white"
              >
                Finished
              </button>
            </div>

            {/* Row 1: Primary Category Tabs */}
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-950/80 px-6 py-3">
              {PB_PRIMARY_TABS.map((tab) => {
                const active = primaryTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => handleSelectPrimaryTab(tab)}
                    className={`rounded-lg border px-3.5 py-1.5 text-xs font-bold transition ${
                      active
                        ? "border-amber-400/70 bg-amber-500/20 text-amber-200 shadow-sm"
                        : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:text-white"
                    }`}
                  >
                    {tab}
                  </button>
                );
              })}
            </div>

            {/* Row 2: Subcategory Pills */}
            {PB_SUBTABS[primaryTab] && (
              <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800/80 bg-slate-900/90 px-6 py-2.5">
                {PB_SUBTABS[primaryTab].map((sub) => {
                  const active = subTab === sub;
                  return (
                    <button
                      key={sub}
                      type="button"
                      onClick={() => {
                        setSubTab(sub);
                        setVisibleLimit(80);
                      }}
                      className={`rounded-md border px-3 py-1 text-xs font-semibold transition ${
                        active
                          ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                          : "border-transparent bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                      }`}
                    >
                      {sub}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Search & System Dropdown Bar (for catalog tabs) */}
            {primaryTab !== "Custom" && (
              <div className="shrink-0 space-y-2 border-b border-slate-800 bg-slate-950/40 px-6 py-3.5">
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    placeholder="Search by item name, trait, or rules text..."
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setVisibleLimit(80);
                    }}
                    className="min-w-[220px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="gear-system-filter"
                      className="text-xs font-bold uppercase tracking-wider text-slate-400"
                    >
                      System
                    </label>
                    <select
                      id="gear-system-filter"
                      value={systemFilter}
                      onChange={(e) => {
                        setSystemFilter(e.target.value);
                        setVisibleLimit(80);
                      }}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-slate-100 focus:border-amber-400 focus:outline-none"
                    >
                      <option value="ALL">Both (FF2E &amp; PF2E)</option>
                      <option value="FF2E">FF2E Only</option>
                      <option value="PF2E">PF2E Only</option>
                    </select>
                  </div>
                </div>
                <div className="text-xs text-slate-400">
                  Showing{" "}
                  <strong className="text-slate-100">
                    {Math.min(visibleLimit, filteredCatalog.length)}
                  </strong>{" "}
                  of{" "}
                  <strong className="text-slate-100">
                    {filteredCatalog.length.toLocaleString()}
                  </strong>{" "}
                  matching items
                </div>
              </div>
            )}

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
              {primaryTab === "Custom" ? (
                <div className="mx-auto max-w-2xl space-y-4 rounded-xl border border-slate-800 bg-slate-950 p-5">
                  <h4 className="text-base font-extrabold text-amber-300">
                    Create Custom Item
                  </h4>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="text-xs font-bold text-slate-400">
                        Item Name
                      </label>
                      <input
                        type="text"
                        placeholder="e.g., Cid's Goggles, Hi-Ether, Custom Materia..."
                        value={customItem.name}
                        onChange={(e) =>
                          setCustomItem((p) => ({ ...p, name: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-400">
                        Category Group
                      </label>
                      <select
                        value={customItem.pbGroup}
                        onChange={(e) => {
                          const grp = e.target.value;
                          setCustomItem((p) => ({
                            ...p,
                            pbGroup: grp,
                            pbSubcategory: PB_SUBTABS[grp]?.[0] || "Misc"
                          }));
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                      >
                        <option value="Gear">Gear</option>
                        <option value="Consumables">Consumables</option>
                        <option value="Magic Items">Magic Items</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-400">
                        Subcategory
                      </label>
                      <select
                        value={customItem.pbSubcategory}
                        onChange={(e) =>
                          setCustomItem((p) => ({
                            ...p,
                            pbSubcategory: e.target.value
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                      >
                        {(PB_SUBTABS[customItem.pbGroup] || ["Misc"]).map((sub) => (
                          <option key={sub} value={sub}>
                            {sub}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-400">
                        Price (Gil — decimals like 0.1 supported)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={customItem.priceGil}
                        onChange={(e) =>
                          setCustomItem((p) => ({
                            ...p,
                            priceGil: e.target.value
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-bold text-slate-400">
                          Level
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="25"
                          value={customItem.level}
                          onChange={(e) =>
                            setCustomItem((p) => ({
                              ...p,
                              level: e.target.value
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-400">
                          Bulk (—, L, 1, 2)
                        </label>
                        <input
                          type="text"
                          value={customItem.bulk}
                          onChange={(e) =>
                            setCustomItem((p) => ({ ...p, bulk: e.target.value }))
                          }
                          className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                        />
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-xs font-bold text-slate-400">
                        Traits (comma-separated)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g., Magical, Invested, FF2E"
                        value={customItem.traitsText}
                        onChange={(e) =>
                          setCustomItem((p) => ({
                            ...p,
                            traitsText: e.target.value
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-xs font-bold text-slate-400">
                        Description
                      </label>
                      <textarea
                        rows={3}
                        placeholder="Item rules, activation, or flavor notes..."
                        value={customItem.description}
                        onChange={(e) =>
                          setCustomItem((p) => ({
                            ...p,
                            description: e.target.value
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      disabled={!customItem.name.trim()}
                      onClick={() => handleAddCustomItem("give")}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-200 hover:border-amber-400 disabled:opacity-40"
                    >
                      Give Free
                    </button>
                    <button
                      type="button"
                      disabled={
                        !customItem.name.trim() ||
                        gil + 1e-6 < roundGil(customItem.priceGil)
                      }
                      onClick={() => handleAddCustomItem("buy")}
                      className="rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-4 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-40"
                    >
                      Buy ({formatGil(customItem.priceGil)} Gil)
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredCatalog.slice(0, visibleLimit).map((item) => {
                    const price = roundGil(item.priceGil);
                    const isFF2E = String(item.system || "").toUpperCase() === "FF2E";
                    const itemKey = `${item.pbSubcategory}-${item.id}`;
                    const isExpanded = expandedCatalogKey === itemKey;
                    return (
                      <div
                        key={itemKey}
                        className={`rounded-xl border transition ${
                          isExpanded
                            ? "border-amber-500/50 bg-slate-950"
                            : "border-slate-800 bg-slate-950/90 hover:border-slate-700"
                        }`}
                      >
                        <div className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() =>
                              setExpandedCatalogKey(isExpanded ? null : itemKey)
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setExpandedCatalogKey(isExpanded ? null : itemKey);
                              }
                            }}
                            className="min-w-0 flex-1 cursor-pointer space-y-1.5 text-left"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                                Lv {item.level ?? 0}
                              </span>
                              <span className="text-sm font-bold text-white">
                                {item.name}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                                  isFF2E
                                    ? "border border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-200"
                                    : "border border-slate-700 bg-slate-800/80 text-slate-300"
                                }`}
                              >
                                {isFF2E ? "FF2E" : "PF2E"}
                              </span>
                              {(inventoryQtyById[item.id] || 0) > 0 && (
                                <span className="rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-extrabold text-emerald-200">
                                  In Bag: {inventoryQtyById[item.id]}
                                </span>
                              )}
                              <span className="text-[11px] font-semibold text-slate-500">
                                {isExpanded ? "▲ Hide details" : "▼ Click for details"}
                              </span>
                            </div>

                            <div className="text-xs text-slate-400">
                              {item.pbSubcategory || item.category || "Gear"} • Bulk:{" "}
                              {item.bulk ?? "—"} • Cost:{" "}
                              <span className="font-mono font-semibold text-amber-300">
                                {formatGil(price)} Gil
                              </span>
                            </div>

                            {Array.isArray(item.traits) && item.traits.length > 0 && (
                              <div onClick={(e) => e.stopPropagation()}>
                                <TraitList traits={item.traits} size="xs" />
                              </div>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                            {(() => {
                              const flashMode = recentlyAdded[item.id];
                              const justGave = flashMode === "give";
                              const justBought = flashMode === "buy";
                              return (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleAddItem(item, "give")}
                                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                                      justGave
                                        ? "border-emerald-400 bg-emerald-500 text-slate-950 font-extrabold shadow-sm"
                                        : "border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-400 hover:text-white"
                                    }`}
                                  >
                                    {justGave ? "✓ Given!" : "Give"}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={gil + 1e-6 < price}
                                    onClick={() => handleAddItem(item, "buy")}
                                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-40 ${
                                      justBought
                                        ? "border-emerald-300 bg-emerald-400 text-slate-950 font-extrabold shadow-sm"
                                        : "border-emerald-500/40 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                                    }`}
                                  >
                                    {justBought
                                      ? "✓ Bought!"
                                      : `Buy (${formatGil(price)} Gil)`}
                                  </button>
                                </>
                              );
                            })()}
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="border-t border-slate-800/90 bg-slate-900/50 px-4 py-3.5">
                            <FormattedRulesText
                              text={
                                item.description ||
                                "No additional rules description recorded for this item."
                              }
                              compact
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {filteredCatalog.length > visibleLimit && (
                    <div className="pt-2 text-center">
                      <button
                        type="button"
                        onClick={() => setVisibleLimit((n) => n + 80)}
                        className="rounded-lg border border-amber-500/50 bg-amber-500/15 px-5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
                      >
                        Load More ({filteredCatalog.length - visibleLimit} remaining)
                      </button>
                    </div>
                  )}

                  {filteredCatalog.length === 0 && (
                    <div className="py-10 text-center text-sm text-slate-500">
                      No items match this filter or search.
                    </div>
                  )}
                </div>
              )}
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
      {/* Inventory Item Full Description Modal */}
      {inspectingItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setInspectingItem(null)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-800 bg-slate-950 px-5 py-4">
              <div>
                <h3 className="text-base font-extrabold text-white">
                  {inspectingItem.name}
                </h3>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono font-bold text-amber-300">
                    Item Lv {inspectingItem.level ?? 0}
                  </span>
                  <span>{formatGil(inspectingItem.priceGil)} Gil</span>
                  <span>•</span>
                  <span>Bulk {inspectingItem.bulk ?? "—"}</span>
                  {inspectingItem.pbSubcategory && (
                    <>
                      <span>•</span>
                      <span>{inspectingItem.pbSubcategory}</span>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectingItem(null)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-amber-400"
              >
                Close
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {(inspectingItem.traits || []).length > 0 && (
                <TraitList traits={inspectingItem.traits} size="xs" />
              )}
              <FormattedRulesText
                text={
                  inspectingItem.description ||
                  "No additional description recorded for this item."
                }
              />
            </div>
          </div>
        </div>
      )}

      {/* Apex Item Attribute Boost Confirmation Modal (PF2E Remaster: +1 or +4, once per day) */}
      {apexPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-amber-400/50 bg-slate-900 p-5 shadow-2xl">
            <div className="border-b border-slate-800 pb-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                Apex Magic Item Invested
              </div>
              <h3 className="mt-0.5 text-lg font-extrabold text-white">
                {apexPrompt.item.name}
              </h3>
            </div>

            <p className="text-xs leading-relaxed text-slate-300">
              Would you like to apply this item&apos;s{" "}
              <strong className="text-amber-300">Apex attribute boost</strong>{" "}
              (increases your attribute modifier by <strong>+1</strong> or raises
              it to <strong>+4</strong>, whichever is higher)? You can only
              benefit from <strong>one</strong> Apex attribute boost per day
              until you click <strong>Reset All Invested</strong>.
            </p>

            {apexPrompt.attrs.length > 1 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Choose Attribute
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {apexPrompt.attrs.map((attr) => {
                    const selected = apexPrompt.chosenAttr === attr;
                    const cur = Number(mods?.[attr]) || 0;
                    const nextVal = Math.max(cur + 1, 4);
                    return (
                      <button
                        key={attr}
                        type="button"
                        onClick={() =>
                          setApexPrompt((prev) => ({ ...prev, chosenAttr: attr }))
                        }
                        className={`rounded-lg border px-2.5 py-2 text-center text-xs font-bold transition ${
                          selected
                            ? "border-amber-400 bg-amber-500/20 text-amber-200"
                            : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500"
                        }`}
                      >
                        <div>{attr}</div>
                        <div className="font-mono text-[11px] text-emerald-300">
                          {cur >= 0 ? `+${cur}` : cur} → +{nextVal}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {apexPrompt.attrs.length === 1 && (
              <div className="flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs">
                <span className="font-bold text-emerald-200">
                  {apexPrompt.chosenAttr} Modifier Preview
                </span>
                <span className="font-mono text-sm font-extrabold text-white">
                  {(() => {
                    const cur = Number(mods?.[apexPrompt.chosenAttr]) || 0;
                    const nextVal = Math.max(cur + 1, 4);
                    return `${cur >= 0 ? `+${cur}` : cur} → +${nextVal}`;
                  })()}
                </span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => applyApexChoice(false)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                No, Skip Boost
              </button>
              <button
                type="button"
                onClick={() => applyApexChoice(true)}
                className="rounded-lg border border-amber-400 bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
              >
                Yes, Apply Apex Boost
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Maximum Bulk Exceeded Warning Popup with Rule Bypass */}
      {overBulkPrompt && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-rose-500/50 bg-slate-900 p-5 shadow-2xl">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-rose-400">
                Carrying Capacity Exceeded
              </div>
              <h3 className="mt-0.5 text-lg font-extrabold text-white">
                Maximum Bulk Limit Reached
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                Adding <strong className="text-white">{overBulkPrompt.item?.name}</strong>{" "}
                ({formatBulk(overBulkPrompt.itemBulk)} Bulk) would push your carried Bulk to{" "}
                <strong className="font-mono text-rose-300">
                  {formatBulk(overBulkPrompt.nextBulk)}
                </strong>
                , which exceeds your Maximum Bulk limit of{" "}
                <strong className="font-mono text-white">{overBulkPrompt.maxBulk}</strong>{" "}
                (10 + STR). By default rules, a character cannot carry more than their Maximum Bulk.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3 text-center text-xs">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  Current
                </div>
                <div className="font-mono text-sm font-extrabold text-slate-200">
                  {formatBulk(overBulkPrompt.currentBulk)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  After Adding
                </div>
                <div className="font-mono text-sm font-extrabold text-rose-300">
                  {formatBulk(overBulkPrompt.nextBulk)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  Max Limit
                </div>
                <div className="font-mono text-sm font-extrabold text-amber-300">
                  {overBulkPrompt.maxBulk}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setOverBulkPrompt(null)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const p = overBulkPrompt;
                  setOverBulkPrompt(null);
                  if (p.mode === "qty" && p.qtyUid) {
                    adjustQty(p.qtyUid, p.qtyDelta || 1, true);
                  } else {
                    handleAddItem(p.item, p.mode, {
                      bypassMaxBulk: true,
                      onConfirmExtra: p.onConfirmExtra
                    });
                  }
                }}
                className="rounded-lg border border-rose-400 bg-rose-500 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-400"
              >
                Add Anyway (Bypass Rule)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Damage / Energy Type Picker Modal for Choice-Based Resistance Gear */}
      {damageTypePrompt && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/85 p-4"
          onClick={() => setDamageTypePrompt(null)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-2xl border border-amber-500/50 bg-slate-900 p-5 text-slate-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-400">
                {damageTypePrompt.choiceInfo.label}
              </div>
              <h3 className="mt-0.5 text-lg font-extrabold text-white">
                {damageTypePrompt.item.name}
              </h3>
              <p className="mt-1 text-xs text-slate-300">
                Choose the damage type this item protects against
                {damageTypePrompt.choiceInfo.amount
                  ? ` (Resistance ${damageTypePrompt.choiceInfo.amount})`
                  : ""}
                . It will link automatically to your Resistances on the Defense tab
                {itemRequiresInvestiture(damageTypePrompt.item) ? " once invested" : ""}.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {damageTypePrompt.choiceInfo.options.map((opt) => {
                const selected = damageTypePrompt.picked === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() =>
                      setDamageTypePrompt((prev) =>
                        prev ? { ...prev, picked: opt } : prev
                      )
                    }
                    className={`rounded-xl border px-3 py-2.5 text-xs font-extrabold transition ${
                      selected
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-100"
                        : "border-slate-700 bg-slate-950 text-slate-300 hover:border-amber-400/60"
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => setDamageTypePrompt(null)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!damageTypePrompt.picked}
                onClick={() => {
                  const p = damageTypePrompt;
                  setDamageTypePrompt(null);
                  handleAddItem(p.item, p.mode, {
                    ...(p.options || {}),
                    chosenDamageType: p.picked
                  });
                }}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
              >
                Add ({damageTypePrompt.picked})
              </button>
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