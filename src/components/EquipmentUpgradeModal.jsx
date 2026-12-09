import React, { useMemo, useState } from "react";
import runesData from "../data/runes.json";
import TraitList from "./TraitBadge";
import { formatGilAmount } from "../utils/equipmentFilters";

/**
 * EquipmentUpgradeModal.jsx
 * ---------------------------------------------------------------------------
 * Full Runes, Spellhearts, & FF2E Materia upgrade manager for both Weapons
 * and Armor.
 *
 * Lets the player toggle an item between:
 *   1. "pf2e"    -> PF2E Fundamental Runes + Property Runes + Spellheart
 *   2. "materia" -> FF2E Materia Slots (plus optional fundamental potency/striking/resilient)
 * ---------------------------------------------------------------------------
 */
export default function EquipmentUpgradeModal({
  isOpen,
  onClose,
  itemType = "weapon", // "weapon" | "armor"
  itemName = "Equipment",
  config = {},
  onChange
}) {
  const [subPicker, setSubPicker] = useState(null); // null | "property" | "spellheart" | "materia"
  const [pickerSearch, setPickerSearch] = useState("");
  const [expandedPickerId, setExpandedPickerId] = useState(null);
  const [expandedActiveId, setExpandedActiveId] = useState(null);
  const [visibleLimit, setVisibleLimit] = useState(60);

  const isWeapon = itemType === "weapon";
  const upgradeMode = config.upgradeMode || "pf2e"; // "pf2e" | "materia"
  const isMateriaMode = upgradeMode === "materia";
  const potencyId = config.potencyId || "none";
  const secondaryFundId = isWeapon
    ? config.strikingId || "none"
    : config.resilientId || "none";
  const propertyRuneIds = Array.isArray(config.propertyRuneIds)
    ? config.propertyRuneIds
    : [];
  const spellheartId = config.spellheartId || null;
  const materiaIds = Array.isArray(config.materiaIds) ? config.materiaIds : [];

  const potencyList = isWeapon
    ? isMateriaMode
      ? runesData.weaponMateriaPotency || runesData.weaponPotency
      : runesData.weaponPotency
    : isMateriaMode
    ? runesData.armorMateriaPotency || runesData.armorPotency
    : runesData.armorPotency;
  const secondaryList = isWeapon
    ? isMateriaMode
      ? runesData.weaponMateriaStriking || runesData.weaponStriking
      : runesData.weaponStriking
    : isMateriaMode
    ? runesData.armorMateriaResilient || runesData.armorResilient
    : runesData.armorResilient;
  const propertyCatalog = isWeapon
    ? runesData.weaponPropertyRunes
    : runesData.armorPropertyRunes;
  const spellheartCatalog = useMemo(
    () =>
      (runesData.spellhearts || []).filter(
        (sh) =>
          !Array.isArray(sh.targets) || sh.targets.includes(itemType)
      ),
    [itemType]
  );
  const materiaCatalog = runesData.materia || [];

  const activePotency =
    potencyList.find((r) => r.id === potencyId) || potencyList[0];
  const activeSecondary =
    secondaryList.find((r) => r.id === secondaryFundId) || secondaryList[0];
  const activePropertyRunes = propertyRuneIds
    .map((id) => propertyCatalog.find((r) => r.id === id))
    .filter(Boolean);
  const activeSpellheart = spellheartId
    ? spellheartCatalog.find((s) => s.id === spellheartId) || null
    : null;
  const activeMateria = materiaIds
    .map((id) => materiaCatalog.find((m) => m.id === id))
    .filter(Boolean);

  const maxPropertySlots = activePotency?.propertySlots ?? 0;

  const updateConfig = (patch) => {
    onChange?.({
      ...config,
      upgradeMode,
      potencyId,
      ...(isWeapon
        ? { strikingId: secondaryFundId }
        : { resilientId: secondaryFundId }),
      propertyRuneIds,
      spellheartId,
      materiaIds,
      ...patch
    });
  };

  const pickerPool = useMemo(() => {
    let base = [];
    if (subPicker === "property") base = propertyCatalog;
    else if (subPicker === "spellheart") base = spellheartCatalog;
    else if (subPicker === "materia") base = materiaCatalog;

    const q = pickerSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (entry) =>
        String(entry.name || "").toLowerCase().includes(q) ||
        String(entry.description || "").toLowerCase().includes(q) ||
        (entry.traits || []).some((t) => String(t).toLowerCase().includes(q))
    );
  }, [subPicker, pickerSearch, propertyCatalog, spellheartCatalog, materiaCatalog]);

  if (!isOpen) return null;

  const openSubPicker = (kind) => {
    setSubPicker(kind);
    setPickerSearch("");
    setExpandedPickerId(null);
    setVisibleLimit(60);
  };

  const handleSelectPickerItem = (entry) => {
    if (subPicker === "property") {
      if (!propertyRuneIds.includes(entry.id) && propertyRuneIds.length < 3) {
        updateConfig({ propertyRuneIds: [...propertyRuneIds, entry.id] });
      }
      setSubPicker(null);
    } else if (subPicker === "spellheart") {
      updateConfig({ spellheartId: entry.id });
      setSubPicker(null);
    } else if (subPicker === "materia") {
      if (materiaIds.length < 6) {
        updateConfig({ materiaIds: [...materiaIds, entry.id] });
      }
      setSubPicker(null);
    }
  };

  const removePropertyRune = (id) => {
    updateConfig({
      propertyRuneIds: propertyRuneIds.filter((x) => x !== id)
    });
  };

  const removeMateriaAt = (idx) => {
    updateConfig({
      materiaIds: materiaIds.filter((_, i) => i !== idx)
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 sm:p-6">
      <div className="flex h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-800 bg-slate-950 px-6 py-4">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
              {isWeapon ? "Weapon Enhancements" : "Armor Enhancements"}
            </div>
            <h3 className="text-lg font-extrabold text-white">{itemName}</h3>
          </div>
          <button
            type="button"
            onClick={() => {
              setSubPicker(null);
              onClose?.();
            }}
            className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-200 transition hover:border-amber-400 hover:text-white"
          >
            Done
          </button>
        </div>

        {/* System Mode Toggle (PF2E Runes & Spellhearts vs FF2E Materia) */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/70 px-6 py-3">
          <div className="text-xs font-semibold text-slate-300">
            Enhancement System:
          </div>
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => {
                updateConfig({ upgradeMode: "pf2e" });
                setSubPicker(null);
              }}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                upgradeMode === "pf2e"
                  ? "bg-amber-500 text-slate-950 shadow-sm"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              PF2E Runes &amp; Spellhearts
            </button>
            <button
              type="button"
              onClick={() => {
                updateConfig({ upgradeMode: "materia" });
                setSubPicker(null);
              }}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                upgradeMode === "materia"
                  ? "bg-fuchsia-500 text-white shadow-sm"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              FF2E Materia
            </button>
          </div>
        </div>

        {/* Body: Either Sub-Picker or Main Upgrade Workspace */}
        {subPicker ? (
          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/40 px-6 py-3">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setSubPicker(null)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-amber-400"
                >
                  ← Back
                </button>
                <span className="text-sm font-extrabold text-amber-300">
                  {subPicker === "property"
                    ? `Select ${isWeapon ? "Weapon" : "Armor"} Property Rune (${propertyCatalog.length})`
                    : subPicker === "spellheart"
                    ? `Select Spellheart (${spellheartCatalog.length})`
                    : `Select FF2E Materia (${materiaCatalog.length})`}
                </span>
              </div>
              <input
                type="text"
                placeholder="Search by name, trait, or effect..."
                value={pickerSearch}
                onChange={(e) => {
                  setPickerSearch(e.target.value);
                  setVisibleLimit(60);
                }}
                className="min-w-[220px] flex-1 max-w-sm rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto px-6 py-4">
              {pickerPool.slice(0, visibleLimit).map((entry) => {
                const isOpen = expandedPickerId === entry.id;
                const alreadySlotted =
                  (subPicker === "property" && propertyRuneIds.includes(entry.id)) ||
                  (subPicker === "spellheart" && spellheartId === entry.id);

                return (
                  <div
                    key={entry.id}
                    className="rounded-xl border border-slate-800 bg-slate-950/90 p-3.5 transition hover:border-slate-700"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPickerId(isOpen ? null : entry.id)
                        }
                        className="min-w-0 flex-1 text-left space-y-1"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                            Lv {entry.level ?? 0}
                          </span>
                          <span className="text-sm font-bold text-white">
                            {entry.name}
                          </span>
                          {entry.extraDamage && (
                            <span className="rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-200">
                              {entry.extraDamage}
                            </span>
                          )}
                          <span className="font-mono text-xs text-amber-300/90">
                            {formatGilAmount(entry.priceGil)} Gil
                          </span>
                        </div>
                        {Array.isArray(entry.traits) && entry.traits.length > 0 && (
                          <TraitList traits={entry.traits} size="xs" />
                        )}
                      </button>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedPickerId(isOpen ? null : entry.id)
                          }
                          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-slate-500"
                        >
                          {isOpen ? "Hide" : "Details"}
                        </button>
                        <button
                          type="button"
                          disabled={alreadySlotted}
                          onClick={() => handleSelectPickerItem(entry)}
                          className="rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-40"
                        >
                          {alreadySlotted ? "Equipped" : "Equip"}
                        </button>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="mt-3 border-t border-slate-800 pt-2.5 text-xs leading-relaxed text-slate-300 whitespace-pre-line">
                        {entry.usage && (
                          <div className="mb-1.5 text-[11px] font-semibold text-sky-300">
                            Usage: {entry.usage}
                          </div>
                        )}
                        {entry.description || "No additional rules text."}
                      </div>
                    )}
                  </div>
                );
              })}

              {pickerPool.length > visibleLimit && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((n) => n + 60)}
                    className="rounded-lg border border-amber-500/50 bg-amber-500/15 px-5 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
                  >
                    Load More ({pickerPool.length - visibleLimit} remaining)
                  </button>
                </div>
              )}

              {pickerPool.length === 0 && (
                <div className="py-10 text-center text-sm text-slate-500">
                  No options match your search.
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {/* Fundamental Runes (PF2E Mode) OR Foundation Materia (FF2E Mode) */}
            <div
              className={`rounded-xl border p-4 space-y-3 ${
                isMateriaMode
                  ? "border-fuchsia-500/35 bg-slate-950/90"
                  : "border-slate-800 bg-slate-950/90"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4
                    className={`text-sm font-extrabold ${
                      isMateriaMode ? "text-fuchsia-300" : "text-amber-300"
                    }`}
                  >
                    {isMateriaMode
                      ? `FF2E Foundation ${isWeapon ? "Weapon" : "Armor"} Materia`
                      : `Fundamental ${isWeapon ? "Weapon" : "Armor"} Runes`}
                  </h4>
                  <p className="text-xs text-slate-400">
                    {isMateriaMode
                      ? isWeapon
                        ? "Heaven’s Eye applies item bonuses to Attack rolls; Savage Aim increases weapon Damage dice."
                        : "Battledance applies item bonuses to AC; Savage Might applies item bonuses to Saving Throws."
                      : isWeapon
                      ? "Automatically applies Potency item bonus to Attack rolls and Striking extra dice to Damage."
                      : "Automatically applies Potency item bonus to AC and Resilient item bonus to Saving Throws."}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {isMateriaMode
                      ? isWeapon
                        ? "Heaven’s Eye (Attack)"
                        : "Battledance (AC)"
                      : isWeapon
                      ? "Weapon Potency"
                      : "Armor Potency"}
                  </label>
                  <select
                    value={potencyId}
                    onChange={(e) => updateConfig({ potencyId: e.target.value })}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-semibold text-white focus:border-amber-400 focus:outline-none"
                  >
                    {potencyList.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                        {r.level > 0
                          ? ` (Lv ${r.level} • ${formatGilAmount(r.priceGil)} Gil)`
                          : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {isMateriaMode
                      ? isWeapon
                        ? "Savage Aim (Damage Dice)"
                        : "Savage Might (Saves)"
                      : isWeapon
                      ? "Striking Rune"
                      : "Resilient Rune"}
                  </label>
                  <select
                    value={secondaryFundId}
                    onChange={(e) =>
                      updateConfig(
                        isWeapon
                          ? { strikingId: e.target.value }
                          : { resilientId: e.target.value }
                      )
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-semibold text-white focus:border-amber-400 focus:outline-none"
                  >
                    {secondaryList.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                        {r.level > 0
                          ? ` (Lv ${r.level} • ${formatGilAmount(r.priceGil)} Gil)`
                          : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {upgradeMode === "pf2e" ? (
              <>
                {/* PF2E Property Runes Section */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/90 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-extrabold text-sky-300">
                        Property Runes ({activePropertyRunes.length} /{" "}
                        {Math.max(maxPropertySlots, activePropertyRunes.length)}{" "}
                        slots)
                      </h4>
                      <p className="text-xs text-slate-400">
                        {maxPropertySlots === 0
                          ? "Etch a +1, +2, or +3 Potency rune above to unlock standard property rune slots (you can still preview & attach up to 3)."
                          : `Your ${activePotency.name} supports up to ${maxPropertySlots} property rune${maxPropertySlots === 1 ? "" : "s"}.`}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={activePropertyRunes.length >= 3}
                      onClick={() => openSubPicker("property")}
                      className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3.5 py-1.5 text-xs font-bold text-sky-200 transition hover:bg-sky-500/25 disabled:opacity-40"
                    >
                      + Add Property Rune
                    </button>
                  </div>

                  {activePropertyRunes.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-800 bg-slate-900/50 p-3 text-center text-xs text-slate-500">
                      No property runes etched yet.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {activePropertyRunes.map((rune) => {
                        const open = expandedActiveId === `prop-${rune.id}`;
                        return (
                          <div
                            key={rune.id}
                            className="rounded-lg border border-slate-800 bg-slate-900/80 p-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedActiveId(
                                    open ? null : `prop-${rune.id}`
                                  )
                                }
                                className="flex flex-wrap items-center gap-2 text-left"
                              >
                                <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                                  Lv {rune.level}
                                </span>
                                <span className="text-sm font-bold text-white">
                                  {rune.name}
                                </span>
                                {rune.extraDamage && (
                                  <span className="rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-200">
                                    {rune.extraDamage}
                                  </span>
                                )}
                              </button>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedActiveId(
                                      open ? null : `prop-${rune.id}`
                                    )
                                  }
                                  className="text-xs text-slate-400 hover:text-white"
                                >
                                  {open ? "Hide" : "Rules"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removePropertyRune(rune.id)}
                                  className="rounded border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                            {open && (
                              <div className="mt-2.5 space-y-2 border-t border-slate-800 pt-2 text-xs text-slate-300 whitespace-pre-line">
                                {rune.traits?.length > 0 && (
                                  <TraitList traits={rune.traits} size="xs" />
                                )}
                                <p>{rune.description}</p>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* PF2E Spellheart Section */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/90 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-extrabold text-violet-300">
                        Spellheart Attachment
                      </h4>
                      <p className="text-xs text-slate-400">
                        Affix a PF2E Spellheart ({spellheartCatalog.length} compatible options) for bonus cantrips, spells, and passive effects.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openSubPicker("spellheart")}
                      className="rounded-lg border border-violet-500/40 bg-violet-500/15 px-3.5 py-1.5 text-xs font-bold text-violet-200 transition hover:bg-violet-500/25"
                    >
                      {activeSpellheart ? "Change Spellheart" : "+ Attach Spellheart"}
                    </button>
                  </div>

                  {!activeSpellheart ? (
                    <div className="rounded-lg border border-dashed border-slate-800 bg-slate-900/50 p-3 text-center text-xs text-slate-500">
                      No Spellheart affixed.
                    </div>
                  ) : (
                    <div className="rounded-lg border border-violet-500/30 bg-violet-950/20 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                            Lv {activeSpellheart.level}
                          </span>
                          <span className="text-sm font-bold text-white">
                            {activeSpellheart.name}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => updateConfig({ spellheartId: null })}
                          className="rounded border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                        >
                          Remove
                        </button>
                      </div>
                      {activeSpellheart.traits?.length > 0 && (
                        <TraitList traits={activeSpellheart.traits} size="xs" />
                      )}
                      <p className="whitespace-pre-line text-xs leading-relaxed text-slate-300">
                        {activeSpellheart.description}
                      </p>
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* FF2E Materia Mode */
              <div className="rounded-xl border border-fuchsia-500/30 bg-slate-950/90 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-extrabold text-fuchsia-300">
                      FF2E Materia Slots ({activeMateria.length} / 6)
                    </h4>
                    <p className="text-xs text-slate-400">
                      Slot official FF2E Materia ({materiaCatalog.length} available) into this {itemType}.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={activeMateria.length >= 6}
                    onClick={() => openSubPicker("materia")}
                    className="rounded-lg border border-fuchsia-500/40 bg-fuchsia-500/20 px-3.5 py-1.5 text-xs font-bold text-fuchsia-200 transition hover:bg-fuchsia-500/30 disabled:opacity-40"
                  >
                    + Slot Materia
                  </button>
                </div>

                {activeMateria.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-800 bg-slate-900/50 p-4 text-center text-xs text-slate-500">
                    No FF2E Materia slotted yet. Click <strong>+ Slot Materia</strong> to browse all {materiaCatalog.length} Materia orbs.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {activeMateria.map((mat, idx) => {
                      const key = `mat-${mat.id}-${idx}`;
                      const open = expandedActiveId === key;
                      return (
                        <div
                          key={key}
                          className="rounded-lg border border-fuchsia-500/30 bg-fuchsia-950/15 p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedActiveId(open ? null : key)
                              }
                              className="flex flex-wrap items-center gap-2 text-left"
                            >
                              <span className="flex h-5 w-5 items-center justify-center rounded-full border border-fuchsia-400/60 bg-fuchsia-500/25 font-mono text-[10px] font-bold text-fuchsia-200">
                                {idx + 1}
                              </span>
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                                Lv {mat.level}
                              </span>
                              <span className="text-sm font-bold text-white">
                                {mat.name}
                              </span>
                            </button>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedActiveId(open ? null : key)
                                }
                                className="text-xs text-slate-400 hover:text-white"
                              >
                                {open ? "Hide" : "Rules"}
                              </button>
                              <button
                                type="button"
                                onClick={() => removeMateriaAt(idx)}
                                className="rounded border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                          {open && (
                            <div className="mt-2.5 space-y-2 border-t border-slate-800 pt-2 text-xs text-slate-300 whitespace-pre-line">
                              {mat.traits?.length > 0 && (
                                <TraitList traits={mat.traits} size="xs" />
                              )}
                              <p>{mat.description}</p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
