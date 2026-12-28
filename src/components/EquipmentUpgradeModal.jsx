import React, { useMemo, useState } from "react";
import runesData from "../data/runes.json";
import TraitList from "./TraitBadge";
import { formatGilAmount } from "../utils/equipmentFilters";
import { fuzzyFilterAndSort } from "../utils/fuzzySearch";
import { parseDamageTypeChoiceInfo } from "../engine/defensesEngine";
import {
  PRECIOUS_MATERIALS,
  computeMaterialPriceGil,
  checkMaterialCompatibility,
  getMaterialById,
  parseItemBulkNumber
} from "../data/materials";

/**
 * EquipmentUpgradeModal.jsx
 * ---------------------------------------------------------------------------
 * Full Precious Materials, Runes, Spellhearts, & FF2E Materia upgrade manager
 * for both Weapons and Armor.
 *
 * Lets the player toggle an item between:
 *   1. "pf2e"    -> PF2E Fundamental Runes + Property Runes + Spellheart
 *   2. "materia" -> FF2E Materia Slots (plus optional fundamental potency/striking/resilient)
 * And craft/upgrade the base item with PF2E Precious Materials (Adamantine,
 * Cold Iron, Silver, Dawnsilver/Mithral, Duskwood, Orichalcum, Dragonhide, etc.).
 * ---------------------------------------------------------------------------
 */
export default function EquipmentUpgradeModal({
  isOpen,
  onClose,
  itemType = "weapon", // "weapon" | "armor"
  itemName = "Equipment",
  itemData = null,
  config = {},
  onChange,
  gil = 0,
  onSpendGil
}) {
  const [subPicker, setSubPicker] = useState(null); // null | "property" | "spellheart" | "materia" | "material"
  const [pickerSearch, setPickerSearch] = useState("");
  const [expandedPickerId, setExpandedPickerId] = useState(null);
  const [expandedActiveId, setExpandedActiveId] = useState(null);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [pendingPotencyId, setPendingPotencyId] = useState(null);
  const [pendingSecondaryId, setPendingSecondaryId] = useState(null);
  const [pendingDamageChoice, setPendingDamageChoice] = useState(null); // { entry, mode, choiceInfo, picked }
  const [materialGradeByMat, setMaterialGradeByMat] = useState({}); // { [matId]: grade }
  const [materialChoiceByMat, setMaterialChoiceByMat] = useState({}); // { [matId]: energyChoice }
  const [upgradeFlash, setUpgradeFlash] = useState({}); // { [id]: "given" | "bought" }

  const triggerFlash = (key, mode) => {
    setUpgradeFlash((prev) => ({ ...prev, [key]: mode }));
    window.setTimeout(() => {
      setUpgradeFlash((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }, 1100);
  };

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
  const materialId = config.materialId || "none";
  const materialGrade = config.materialGrade || "standard";
  const materialChoice = config.materialChoice || null;

  const activeMaterial = getMaterialById(materialId);
  const activeMaterialGradeObj = activeMaterial
    ? (activeMaterial.grades || []).find((g) => g.grade === materialGrade) ||
      activeMaterial.grades?.[0] ||
      null
    : null;
  const activeMaterialCompat = activeMaterial
    ? checkMaterialCompatibility(activeMaterial, itemType, itemData)
    : { compatible: true, warning: "" };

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

  const extraOrichalcumSlot = materialId === "orichalcum" ? 1 : 0;
  const maxAllowedPropertyRunes = 3 + extraOrichalcumSlot;
  const maxPropertySlots =
    (activePotency?.propertySlots ?? 0) +
    ((activePotency?.propertySlots ?? 0) > 0 ? extraOrichalcumSlot : 0);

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
      materialId,
      materialGrade,
      materialChoice,
      ...patch
    });
  };

  const materialPickerList = useMemo(() => {
    const mapped = PRECIOUS_MATERIALS.map((mat) => ({
      ...mat,
      _compat: checkMaterialCompatibility(mat, itemType, itemData)
    }));
    const q = pickerSearch.trim();
    const filtered = q
      ? fuzzyFilterAndSort(
          mapped,
          q,
          (m) => m.name || "",
          (m) =>
            `${m.category || ""} ${m.armorDescription || ""} ${m.weaponDescription || ""}`
        )
      : mapped;
    // Sort compatible materials first, then incompatible (grayed out, still selectable)
    return [...filtered].sort((a, b) => {
      if (a._compat.compatible !== b._compat.compatible) {
        return a._compat.compatible ? -1 : 1;
      }
      return 0;
    });
  }, [itemType, itemData, pickerSearch]);

  const pickerPool = useMemo(() => {
    let base = [];
    if (subPicker === "property") base = propertyCatalog;
    else if (subPicker === "spellheart") base = spellheartCatalog;
    else if (subPicker === "materia") base = materiaCatalog;

    const q = pickerSearch.trim();
    if (!q) return base;
    return fuzzyFilterAndSort(
      base,
      q,
      (entry) => entry.name || "",
      (entry) => `${(entry.traits || []).join(" ")} ${entry.description || ""}`
    );
  }, [subPicker, pickerSearch, propertyCatalog, spellheartCatalog, materiaCatalog]);

  if (!isOpen) return null;

  const openSubPicker = (kind) => {
    setSubPicker(kind);
    setPickerSearch("");
    setExpandedPickerId(null);
    setVisibleLimit(60);
  };

  const handleApplyMaterial = (mat, gradeId, energyChoice, mode = "give") => {
    if (!mat) return;
    const price = computeMaterialPriceGil(mat, gradeId, itemType, itemData?.bulk);
    if (mode === "buy" && gil + 1e-6 < price) return;
    updateConfig({
      materialId: mat.id,
      materialGrade: gradeId,
      materialChoice: mat.needsEnergyChoice ? energyChoice || mat.energyOptions?.[0] || null : null
    });
    if (mode === "buy" && price > 0) {
      onSpendGil?.(price);
    }
    triggerFlash(`mat-${mat.id}`, mode === "buy" ? "bought" : "given");
    window.setTimeout(() => setSubPicker(null), 450);
  };

  const handleSelectPickerItem = (entry, mode = "give", chosenDamageType = null) => {
    const price = Number(entry?.priceGil) || 0;
    if (mode === "buy" && gil + 1e-6 < price) return;

    // If this rune/spellheart requires picking a damage/energy type (e.g., Energy-Resistant), prompt first!
    if (!chosenDamageType && (subPicker === "property" || subPicker === "spellheart")) {
      const choiceInfo = parseDamageTypeChoiceInfo(entry);
      if (choiceInfo) {
        setPendingDamageChoice({
          entry,
          mode,
          choiceInfo,
          picked: choiceInfo.options[0] || ""
        });
        return;
      }
    }

    let applied = false;
    if (subPicker === "property") {
      if (
        !propertyRuneIds.includes(entry.id) &&
        propertyRuneIds.length < maxAllowedPropertyRunes
      ) {
        const nextChoices = { ...(config.propertyRuneChoices || {}) };
        if (chosenDamageType) nextChoices[entry.id] = chosenDamageType;
        updateConfig({
          propertyRuneIds: [...propertyRuneIds, entry.id],
          propertyRuneChoices: nextChoices
        });
        applied = true;
      }
    } else if (subPicker === "spellheart") {
      updateConfig({
        spellheartId: entry.id,
        ...(chosenDamageType ? { spellheartChoice: chosenDamageType } : { spellheartChoice: null })
      });
      applied = true;
    } else if (subPicker === "materia") {
      if (materiaIds.length < 6) {
        updateConfig({ materiaIds: [...materiaIds, entry.id] });
        applied = true;
      }
    }

    if (applied) {
      if (mode === "buy" && price > 0) {
        onSpendGil?.(price);
      }
      triggerFlash(`picker-${entry.id}`, mode === "buy" ? "bought" : "given");
      window.setTimeout(() => setSubPicker(null), 450);
    }
  };

  const selectedPotencyId =
    pendingPotencyId !== null && potencyList.some((r) => r.id === pendingPotencyId)
      ? pendingPotencyId
      : potencyId;
  const selectedSecondaryId =
    pendingSecondaryId !== null && secondaryList.some((r) => r.id === pendingSecondaryId)
      ? pendingSecondaryId
      : secondaryFundId;

  const selectedPotencyEntry =
    potencyList.find((r) => r.id === selectedPotencyId) || potencyList[0];
  const selectedSecondaryEntry =
    secondaryList.find((r) => r.id === selectedSecondaryId) || secondaryList[0];

  const applyFundamental = (slotKind, entry, mode = "give") => {
    if (!entry) return;
    const price = Number(entry.priceGil) || 0;
    if (mode === "buy" && gil + 1e-6 < price) return;

    if (slotKind === "potency") {
      updateConfig({ potencyId: entry.id });
      setPendingPotencyId(null);
    } else {
      updateConfig(
        isWeapon ? { strikingId: entry.id } : { resilientId: entry.id }
      );
      setPendingSecondaryId(null);
    }

    if (mode === "buy" && price > 0) {
      onSpendGil?.(price);
    }
    triggerFlash(
      `fund-${slotKind}`,
      entry.id === "none" ? "removed" : mode === "buy" ? "bought" : "given"
    );
  };

  const removePropertyRune = (id) => {
    const nextChoices = { ...(config.propertyRuneChoices || {}) };
    delete nextChoices[id];
    updateConfig({
      propertyRuneIds: propertyRuneIds.filter((x) => x !== id),
      propertyRuneChoices: nextChoices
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
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950 px-6 py-4">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
              {isWeapon ? "Weapon Enhancements" : "Armor Enhancements"}
            </div>
            <h3 className="text-lg font-extrabold text-white">{itemName}</h3>
          </div>
          <div className="flex items-center gap-3">
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 font-mono text-xs font-extrabold text-amber-300">
              {formatGilAmount(gil)} Gil
            </div>
            <button
              type="button"
              onClick={() => {
                setSubPicker(null);
                setPendingPotencyId(null);
                setPendingSecondaryId(null);
                onClose?.();
              }}
              className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-slate-200 transition hover:border-amber-400 hover:text-white"
            >
              Done
            </button>
          </div>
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
                setPendingPotencyId(null);
                setPendingSecondaryId(null);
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
                setPendingPotencyId(null);
                setPendingSecondaryId(null);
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
                  {subPicker === "material"
                    ? `Select Precious Material (${PRECIOUS_MATERIALS.length})`
                    : subPicker === "property"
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

            {subPicker === "material" ? (
              <div className="flex-1 space-y-2.5 overflow-y-auto px-6 py-4">
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-2 text-[11px] text-slate-400">
                  Precious Material prices follow PF2E Bulk rules (Base + Per-Bulk ×{" "}
                  <strong className="text-slate-200">
                    {Math.floor(parseItemBulkNumber(itemData?.bulk)) || 0} whole Bulk
                  </strong>{" "}
                  for <strong className="text-white">{itemName}</strong>). Materials outside this
                  item&apos;s normal material group are dimmed with a notice, but can still be
                  selected if your GM allows it.
                </div>

                {materialPickerList.map((mat) => {
                  const isOpen = expandedPickerId === `mat-${mat.id}`;
                  const compat = mat._compat;
                  const grades = mat.grades || [];
                  const defaultGrade =
                    (materialId === mat.id ? materialGrade : null) ||
                    grades[0]?.grade ||
                    "standard";
                  const chosenGradeId = materialGradeByMat[mat.id] || defaultGrade;
                  const chosenGradeObj =
                    grades.find((g) => g.grade === chosenGradeId) || grades[0];
                  const chosenEnergy =
                    materialChoiceByMat[mat.id] ||
                    (materialId === mat.id ? materialChoice : null) ||
                    mat.energyOptions?.[0] ||
                    "";
                  const price = computeMaterialPriceGil(
                    mat,
                    chosenGradeObj?.grade,
                    itemType,
                    itemData?.bulk
                  );
                  const canAfford = gil + 1e-6 >= price;
                  const itemLvl = isWeapon
                    ? chosenGradeObj?.weaponLevel ?? chosenGradeObj?.armorLevel ?? 1
                    : chosenGradeObj?.armorLevel ?? 1;
                  const isCurrentSelection =
                    materialId === mat.id &&
                    materialGrade === chosenGradeObj?.grade &&
                    (!mat.needsEnergyChoice || materialChoice === chosenEnergy);
                  const flashState = upgradeFlash[`mat-${mat.id}`];

                  return (
                    <div
                      key={mat.id}
                      className={`rounded-xl border p-3.5 transition ${
                        !compat.compatible
                          ? "border-slate-800/70 bg-slate-950/50 opacity-70 hover:opacity-95"
                          : isCurrentSelection
                          ? "border-emerald-500/55 bg-emerald-950/15"
                          : "border-slate-800 bg-slate-950/90 hover:border-slate-700"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedPickerId(isOpen ? null : `mat-${mat.id}`)
                          }
                          className="min-w-0 flex-1 text-left space-y-1"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                              Lv {itemLvl}
                            </span>
                            <span
                              className={`text-sm font-bold ${
                                compat.compatible ? "text-white" : "text-slate-300"
                              }`}
                            >
                              {mat.name}
                            </span>
                            <span className="rounded border border-cyan-500/35 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-cyan-200">
                              {mat.category}
                            </span>
                            <span className="font-mono text-xs text-amber-300/90">
                              {formatGilAmount(price)} Gil
                            </span>
                            <span className="text-[10px] text-slate-500">
                              {isOpen ? "▲" : "▼"}
                            </span>
                          </div>

                          {!compat.compatible && compat.warning && (
                            <div className="rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-200">
                              ⚠ {compat.warning}
                            </div>
                          )}
                        </button>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          {grades.length > 1 && (
                            <select
                              value={chosenGradeObj?.grade || ""}
                              onChange={(e) =>
                                setMaterialGradeByMat((prev) => ({
                                  ...prev,
                                  [mat.id]: e.target.value
                                }))
                              }
                              aria-label={`${mat.name} grade`}
                              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs font-semibold text-white focus:border-amber-400 focus:outline-none"
                            >
                              {grades.map((g) => (
                                <option key={g.grade} value={g.grade}>
                                  {g.label}
                                </option>
                              ))}
                            </select>
                          )}
                          {mat.needsEnergyChoice && Array.isArray(mat.energyOptions) && (
                            <select
                              value={chosenEnergy}
                              onChange={(e) =>
                                setMaterialChoiceByMat((prev) => ({
                                  ...prev,
                                  [mat.id]: e.target.value
                                }))
                              }
                              aria-label={`${mat.name} energy type`}
                              className="rounded-lg border border-emerald-500/45 bg-slate-900 px-2 py-1.5 text-xs font-semibold text-emerald-200 focus:border-emerald-400 focus:outline-none"
                            >
                              {mat.energyOptions.map((opt) => (
                                <option key={opt} value={opt}>
                                  {mat.id === "siccatite"
                                    ? opt === "Fire"
                                      ? "Hot (Fire)"
                                      : "Cold"
                                    : opt}
                                </option>
                              ))}
                            </select>
                          )}

                          {isCurrentSelection && !flashState ? (
                            <span className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-200">
                              Equipped
                            </span>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleApplyMaterial(
                                    mat,
                                    chosenGradeObj?.grade,
                                    chosenEnergy,
                                    "give"
                                  )
                                }
                                className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                                  flashState === "given"
                                    ? "border-emerald-400 bg-emerald-500 text-slate-950"
                                    : "border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                                }`}
                              >
                                {flashState === "given" ? "✓ Applied!" : "Give"}
                              </button>
                              <button
                                type="button"
                                disabled={!canAfford}
                                title={
                                  !canAfford
                                    ? `Need ${formatGilAmount(price)} Gil (have ${formatGilAmount(gil)} Gil)`
                                    : `Buy and apply for ${formatGilAmount(price)} Gil`
                                }
                                onClick={() =>
                                  handleApplyMaterial(
                                    mat,
                                    chosenGradeObj?.grade,
                                    chosenEnergy,
                                    "buy"
                                  )
                                }
                                className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 ${
                                  flashState === "bought"
                                    ? "border-amber-300 bg-amber-400 text-slate-950"
                                    : "border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                                }`}
                              >
                                {flashState === "bought"
                                  ? "✓ Bought!"
                                  : `Buy (${formatGilAmount(price)} Gil)`}
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {isOpen && (
                        <div className="mt-3 border-t border-slate-800 pt-2.5 text-xs leading-relaxed text-slate-300 whitespace-pre-line">
                          {isWeapon ? mat.weaponDescription : mat.armorDescription}
                        </div>
                      )}
                    </div>
                  );
                })}

                {materialPickerList.length === 0 && (
                  <div className="py-10 text-center text-sm text-slate-500">
                    No precious materials match your search.
                  </div>
                )}
              </div>
            ) : (
            <div className="flex-1 space-y-2.5 overflow-y-auto px-6 py-4">
              {pickerPool.slice(0, visibleLimit).map((entry) => {
                const isOpen = expandedPickerId === entry.id;
                const alreadySlotted =
                  (subPicker === "property" && propertyRuneIds.includes(entry.id)) ||
                  (subPicker === "spellheart" && spellheartId === entry.id);
                const price = Number(entry.priceGil) || 0;
                const canAfford = gil + 1e-6 >= price;
                const flashState = upgradeFlash[`picker-${entry.id}`];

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
                            {formatGilAmount(price)} Gil
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {isOpen ? "▲" : "▼"}
                          </span>
                        </div>
                        {Array.isArray(entry.traits) && entry.traits.length > 0 && (
                          <TraitList traits={entry.traits} size="xs" />
                        )}
                      </button>

                      <div className="flex shrink-0 items-center gap-2">
                        {alreadySlotted && !flashState ? (
                          <span className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-400">
                            Equipped
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={alreadySlotted}
                              onClick={() => handleSelectPickerItem(entry, "give")}
                              className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 ${
                                flashState === "given"
                                  ? "border-emerald-400 bg-emerald-500 text-slate-950"
                                  : "border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                              }`}
                            >
                              {flashState === "given" ? "✓ Given!" : "Give"}
                            </button>
                            <button
                              type="button"
                              disabled={alreadySlotted || !canAfford}
                              title={
                                !canAfford
                                  ? `Need ${formatGilAmount(price)} Gil (have ${formatGilAmount(gil)} Gil)`
                                  : `Buy and equip for ${formatGilAmount(price)} Gil`
                              }
                              onClick={() => handleSelectPickerItem(entry, "buy")}
                              className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 ${
                                flashState === "bought"
                                  ? "border-amber-300 bg-amber-400 text-slate-950"
                                  : "border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                              }`}
                            >
                              {flashState === "bought"
                                ? "✓ Bought!"
                                : `Buy (${formatGilAmount(price)} Gil)`}
                            </button>
                          </>
                        )}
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
            )}
          </div>
        ) : (
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {/* Precious Material Section */}
            <div className="rounded-xl border border-cyan-500/30 bg-slate-950/90 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-extrabold text-cyan-300">
                    Precious Material
                  </h4>
                  <p className="text-xs text-slate-400">
                    Craft this {itemType} from PF2E precious materials (Cold Iron, Silver,
                    Dawnsilver, Adamantine, Duskwood, Orichalcum, Dragonhide, etc.).
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {activeMaterial && (
                    <button
                      type="button"
                      onClick={() =>
                        updateConfig({
                          materialId: "none",
                          materialGrade: "standard",
                          materialChoice: null
                        })
                      }
                      className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/20"
                    >
                      Remove
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openSubPicker("material")}
                    className="rounded-lg border border-cyan-500/45 bg-cyan-500/15 px-3.5 py-1.5 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/25"
                  >
                    {activeMaterial ? "Change Material" : "+ Choose Material"}
                  </button>
                </div>
              </div>

              {!activeMaterial ? (
                <div className="rounded-lg border border-dashed border-slate-800 bg-slate-900/50 p-3 text-center text-xs text-slate-500">
                  Standard Material (no special material bonuses).
                </div>
              ) : (
                <div className="rounded-lg border border-cyan-500/35 bg-cyan-950/15 p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-white">
                      {activeMaterial.name}
                    </span>
                    {activeMaterialGradeObj && (
                      <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold text-cyan-200">
                        {activeMaterialGradeObj.label}
                      </span>
                    )}
                    {materialChoice && (
                      <span className="rounded border border-emerald-500/45 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-200">
                        {activeMaterial.id === "siccatite"
                          ? materialChoice === "Fire"
                            ? "Hot (Fire)"
                            : "Cold"
                          : materialChoice}
                      </span>
                    )}
                  </div>
                  {!activeMaterialCompat.compatible && activeMaterialCompat.warning && (
                    <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200">
                      ⚠ {activeMaterialCompat.warning}
                    </div>
                  )}
                  <p className="text-xs leading-relaxed text-slate-300">
                    {isWeapon
                      ? activeMaterial.weaponDescription
                      : activeMaterial.armorDescription}
                  </p>
                </div>
              )}
            </div>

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

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Potency / Heaven's Eye / Battledance */}
                <div className="space-y-2 rounded-lg border border-slate-800/80 bg-slate-900/50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      {isMateriaMode
                        ? isWeapon
                          ? "Heaven’s Eye (Attack)"
                          : "Battledance (AC)"
                        : isWeapon
                        ? "Weapon Potency"
                        : "Armor Potency"}
                    </label>
                    <span className="text-[10px] font-semibold text-emerald-300">
                      Equipped: {activePotency?.name || "None"}
                    </span>
                  </div>
                  <select
                    value={selectedPotencyId}
                    onChange={(e) => setPendingPotencyId(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-semibold text-white focus:border-amber-400 focus:outline-none"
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
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    {upgradeFlash["fund-potency"] ? (
                      <span className="text-xs font-bold text-emerald-300">
                        {upgradeFlash["fund-potency"] === "bought"
                          ? "✓ Purchased & Equipped!"
                          : upgradeFlash["fund-potency"] === "removed"
                          ? "✓ Removed!"
                          : "✓ Given & Equipped!"}
                      </span>
                    ) : selectedPotencyId === potencyId ? (
                      <span className="text-[11px] text-slate-500">
                        Select another tier above to Give or Buy.
                      </span>
                    ) : selectedPotencyId === "none" ? (
                      <button
                        type="button"
                        onClick={() =>
                          applyFundamental("potency", selectedPotencyEntry, "give")
                        }
                        className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/25"
                      >
                        Remove Equipped
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            applyFundamental("potency", selectedPotencyEntry, "give")
                          }
                          className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
                        >
                          Give (Free)
                        </button>
                        <button
                          type="button"
                          disabled={
                            gil + 1e-6 < (Number(selectedPotencyEntry?.priceGil) || 0)
                          }
                          title={
                            gil + 1e-6 < (Number(selectedPotencyEntry?.priceGil) || 0)
                              ? `Need ${formatGilAmount(selectedPotencyEntry?.priceGil)} Gil`
                              : `Buy for ${formatGilAmount(selectedPotencyEntry?.priceGil)} Gil`
                          }
                          onClick={() =>
                            applyFundamental("potency", selectedPotencyEntry, "buy")
                          }
                          className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                        >
                          Buy ({formatGilAmount(selectedPotencyEntry?.priceGil)} Gil)
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Striking / Resilient / Savage Aim / Savage Might */}
                <div className="space-y-2 rounded-lg border border-slate-800/80 bg-slate-900/50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      {isMateriaMode
                        ? isWeapon
                          ? "Savage Aim (Damage Dice)"
                          : "Savage Might (Saves)"
                        : isWeapon
                        ? "Striking Rune"
                        : "Resilient Rune"}
                    </label>
                    <span className="text-[10px] font-semibold text-emerald-300">
                      Equipped: {activeSecondary?.name || "None"}
                    </span>
                  </div>
                  <select
                    value={selectedSecondaryId}
                    onChange={(e) => setPendingSecondaryId(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-semibold text-white focus:border-amber-400 focus:outline-none"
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
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    {upgradeFlash["fund-secondary"] ? (
                      <span className="text-xs font-bold text-emerald-300">
                        {upgradeFlash["fund-secondary"] === "bought"
                          ? "✓ Purchased & Equipped!"
                          : upgradeFlash["fund-secondary"] === "removed"
                          ? "✓ Removed!"
                          : "✓ Given & Equipped!"}
                      </span>
                    ) : selectedSecondaryId === secondaryFundId ? (
                      <span className="text-[11px] text-slate-500">
                        Select another tier above to Give or Buy.
                      </span>
                    ) : selectedSecondaryId === "none" ? (
                      <button
                        type="button"
                        onClick={() =>
                          applyFundamental("secondary", selectedSecondaryEntry, "give")
                        }
                        className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/25"
                      >
                        Remove Equipped
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            applyFundamental("secondary", selectedSecondaryEntry, "give")
                          }
                          className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
                        >
                          Give (Free)
                        </button>
                        <button
                          type="button"
                          disabled={
                            gil + 1e-6 < (Number(selectedSecondaryEntry?.priceGil) || 0)
                          }
                          title={
                            gil + 1e-6 < (Number(selectedSecondaryEntry?.priceGil) || 0)
                              ? `Need ${formatGilAmount(selectedSecondaryEntry?.priceGil)} Gil`
                              : `Buy for ${formatGilAmount(selectedSecondaryEntry?.priceGil)} Gil`
                          }
                          onClick={() =>
                            applyFundamental("secondary", selectedSecondaryEntry, "buy")
                          }
                          className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-40"
                        >
                          Buy ({formatGilAmount(selectedSecondaryEntry?.priceGil)} Gil)
                        </button>
                      </div>
                    )}
                  </div>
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
                          ? `Etch a +1, +2, or +3 Potency rune above to unlock standard property rune slots (you can still preview & attach up to ${maxAllowedPropertyRunes}).`
                          : `Your ${activePotency.name}${
                              extraOrichalcumSlot ? " + Orichalcum (+1 slot)" : ""
                            } supports up to ${maxPropertySlots} property rune${
                              maxPropertySlots === 1 ? "" : "s"
                            }.`}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={activePropertyRunes.length >= maxAllowedPropertyRunes}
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
                                {config?.propertyRuneChoices?.[rune.id] && (
                                  <span className="rounded border border-emerald-500/45 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-200">
                                    {config.propertyRuneChoices[rune.id]}
                                  </span>
                                )}
                                {rune.extraDamage && (
                                  <span className="rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-200">
                                    {rune.extraDamage}
                                  </span>
                                )}
                              </button>
                              <div className="flex items-center gap-2">
                                {!isWeapon && parseDamageTypeChoiceInfo(rune) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const cInfo = parseDamageTypeChoiceInfo(rune);
                                      if (!cInfo) return;
                                      setPendingDamageChoice({
                                        entry: rune,
                                        mode: "reassign",
                                        choiceInfo: cInfo,
                                        picked:
                                          config?.propertyRuneChoices?.[rune.id] ||
                                          cInfo.options[0] ||
                                          ""
                                      });
                                    }}
                                    className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
                                  >
                                    Change Type
                                  </button>
                                )}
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

      {/* Damage / Energy Type Picker Modal (e.g., Energy-Resistant Rune) */}
      {pendingDamageChoice && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4"
          onClick={() => setPendingDamageChoice(null)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-2xl border border-amber-500/50 bg-slate-900 p-5 text-slate-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-400">
                {pendingDamageChoice.choiceInfo.label}
              </div>
              <h4 className="mt-0.5 text-lg font-extrabold text-white">
                {pendingDamageChoice.entry.name}
              </h4>
              <p className="mt-1 text-xs text-slate-300">
                Select the damage type this rune protects against
                {pendingDamageChoice.choiceInfo.amount
                  ? ` (Resistance ${pendingDamageChoice.choiceInfo.amount})`
                  : ""}
                . It will link directly to your Resistances on the Defense tab.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {pendingDamageChoice.choiceInfo.options.map((opt) => {
                const selected = pendingDamageChoice.picked === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() =>
                      setPendingDamageChoice((prev) =>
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
                onClick={() => setPendingDamageChoice(null)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!pendingDamageChoice.picked}
                onClick={() => {
                  const { entry, mode, picked } = pendingDamageChoice;
                  setPendingDamageChoice(null);
                  if (mode === "reassign") {
                    const nextChoices = { ...(config.propertyRuneChoices || {}), [entry.id]: picked };
                    updateConfig({ propertyRuneChoices: nextChoices });
                    return;
                  }
                  handleSelectPickerItem(entry, mode, picked);
                }}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
              >
                Confirm ({pendingDamageChoice.picked})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
