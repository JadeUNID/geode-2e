import React, { useMemo, useState } from "react";
import ActionGlyph from "./ActionGlyph";

const TRADITIONS = ["All", "Arcanima", "Conjury", "Thaumaturgy", "Blue", "Bard Song"];
const RARITIES = ["All", "Common", "Uncommon", "Rare"];
const ACTION_FILTERS = ["All", "1", "2", "3", "reaction", "free"];

function getSpellRank(spell) {
  const rawRank = spell?.rank ?? spell?.level;
  const hasCantripFlag =
    spell?.isCantrip === true ||
    String(rawRank ?? "").toLowerCase() === "cantrip" ||
    String(spell?.type ?? "").toLowerCase() === "cantrip" ||
    (spell?.traits || []).some((t) => String(t).toLowerCase() === "cantrip");

  if (hasCantripFlag) return 0;

  const num = Number(rawRank ?? 1);
  return Number.isNaN(num) ? 1 : num;
}

function getSpellAction(spell) {
  return spell?.actionCost ?? spell?.actions ?? "2";
}

function getSpellTraditions(spell) {
  if (Array.isArray(spell?.traditions) && spell.traditions.length > 0) {
    return spell.traditions;
  }
  if (typeof spell?.tradition === "string" && spell.tradition) {
    return [spell.tradition];
  }
  return ["Arcanima"];
}

export default function SpellsTab({
  character,
  onUpdateCharacter,
  mods,
  activeClass,
  eligibleTraditions = [],
  primarySpellSlots = [],
  spellsCatalog = []
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [targetSlotKey, setTargetSlotKey] = useState(null);
  const [targetSlotRank, setTargetSlotRank] = useState(null);
  const [detailSpell, setDetailSpell] = useState(null);
  const [traditionFilter, setTraditionFilter] = useState("All");
  const [rarityFilter, setRarityFilter] = useState("All");
  const [actionFilter, setActionFilter] = useState("All");
  const [searchText, setSearchText] = useState("");
  const [spellbookOnly, setSpellbookOnly] = useState(false);
  const [unknownSpellPrompt, setUnknownSpellPrompt] = useState(null);
  const [bonusModalOpen, setBonusModalOpen] = useState(false);

  const level = Number(character.level) || 1;
  const spellbookIds = Array.isArray(character.spellbook)
    ? character.spellbook
    : [];
  const preparedSpells = character.preparedSpells || {};
  const expendedSlots = character.expendedSpellSlots || {};
  const bonusSpellsByRank = character.bonusSpellsByRank || {};
  const focusPoints = character.focusPoints ?? 1;

  const castingMod = mods.INT ?? mods.WIS ?? mods.CHA ?? 0;
  const spellProf = 2 + level;
  const spellDC = 10 + castingMod + spellProf;
  const spellAttack = castingMod + spellProf;

  const openPickerForSlot = (slotKey, slotRank) => {
    setTargetSlotKey(slotKey);
    setTargetSlotRank(slotRank);
    setDetailSpell(null);
    setPickerOpen(true);
  };

  const handleSlotClick = (slotKey, slotRank, existingSpell) => {
    if (existingSpell) {
      setTargetSlotKey(slotKey);
      setTargetSlotRank(slotRank);
      setDetailSpell({
        spell: existingSpell,
        canAssignToSlot: true,
        fromFilledSlot: true
      });
      return;
    }
    openPickerForSlot(slotKey, slotRank);
  };

  const toggleSpellbook = (spellId) => {
    onUpdateCharacter((prev) => {
      const book = Array.isArray(prev.spellbook) ? prev.spellbook : [];
      const exists = book.includes(spellId);
      return {
        ...prev,
        spellbook: exists ? book.filter((id) => id !== spellId) : [...book, spellId]
      };
    });
  };

  const commitSpellToSlot = (spell, slotKey) => {
    if (!slotKey) return;
    onUpdateCharacter((prev) => ({
      ...prev,
      preparedSpells: {
        ...(prev.preparedSpells || {}),
        [slotKey]: {
          ...spell,
          rank: getSpellRank(spell),
          actionCost: getSpellAction(spell)
        }
      }
    }));
    setUnknownSpellPrompt(null);
    setDetailSpell(null);
    setPickerOpen(false);
    setTargetSlotKey(null);
    setTargetSlotRank(null);
  };

  const clearSlot = (slotKey) => {
    if (!slotKey) return;
    onUpdateCharacter((prev) => {
      const nextPrepared = { ...(prev.preparedSpells || {}) };
      delete nextPrepared[slotKey];
      const nextExpended = { ...(prev.expendedSpellSlots || {}) };
      delete nextExpended[slotKey];
      return {
        ...prev,
        preparedSpells: nextPrepared,
        expendedSpellSlots: nextExpended
      };
    });
    setDetailSpell(null);
    setTargetSlotKey(null);
    setTargetSlotRank(null);
  };

  const handleConfirmSpellSelection = (spell) => {
    const inBook = spellbookIds.includes(spell.id);
    if (!inBook && activeClass?.id !== "sorcerer") {
      setUnknownSpellPrompt({ spell, slotKey: targetSlotKey });
      return;
    }
    commitSpellToSlot(spell, targetSlotKey);
  };

  const toggleCastSlot = (slotInstanceKey) => {
    onUpdateCharacter((prev) => {
      const exp = prev.expendedSpellSlots || {};
      return {
        ...prev,
        expendedSpellSlots: {
          ...exp,
          [slotInstanceKey]: !exp[slotInstanceKey]
        }
      };
    });
  };

  const restoreAllSlots = () => {
    onUpdateCharacter((prev) => ({
      ...prev,
      expendedSpellSlots: {}
    }));
  };

  const filteredSpells = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return (spellsCatalog || []).filter((sp) => {
      const spRank = getSpellRank(sp);
      const spAction = String(getSpellAction(sp)).toLowerCase();
      const spTrads = getSpellTraditions(sp).map((t) => String(t).toLowerCase());

      if (targetSlotRank === 0 && spRank !== 0) return false;
      if (
        typeof targetSlotRank === "number" &&
        targetSlotRank > 0 &&
        spRank > targetSlotRank
      ) {
        return false;
      }

      if (
        traditionFilter !== "All" &&
        !spTrads.includes(traditionFilter.toLowerCase())
      ) {
        return false;
      }

      if (
        rarityFilter !== "All" &&
        String(sp.rarity || "Common").toLowerCase() !== rarityFilter.toLowerCase()
      ) {
        return false;
      }

      if (actionFilter !== "All" && spAction !== actionFilter.toLowerCase()) {
        return false;
      }

      if (spellbookOnly && !spellbookIds.includes(sp.id)) return false;

      if (!q) return true;
      const inName = String(sp.name || "").toLowerCase().includes(q);
      const inDesc = String(sp.description || "").toLowerCase().includes(q);
      const inTraits = (sp.traits || []).some((t) =>
        String(t).toLowerCase().includes(q)
      );
      return inName || inDesc || inTraits;
    });
  }, [
    spellsCatalog,
    targetSlotRank,
    traditionFilter,
    rarityFilter,
    actionFilter,
    spellbookOnly,
    spellbookIds,
    searchText
  ]);

  const cantripGroup = Array.isArray(primarySpellSlots)
    ? primarySpellSlots.find(
        (g) =>
          g.rank === 0 ||
          String(g.label || "").toLowerCase().includes("cantrip")
      )
    : null;

  const hasCantrips =
    Boolean(cantripGroup) && (Number(cantripGroup.totalSlots) || 0) > 0;

  const rankedSpellGroups = Array.isArray(primarySpellSlots)
    ? primarySpellSlots.filter(
        (g) =>
          g.rank !== 0 &&
          !String(g.label || "").toLowerCase().includes("cantrip")
      )
    : [];

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/90 p-5">
      {/* Restore All Spell Slots */}
      <button
        type="button"
        onClick={restoreAllSlots}
        className="w-full rounded-xl border border-sky-500/40 bg-sky-500/15 py-2.5 text-xs font-bold uppercase tracking-wider text-sky-200 hover:bg-sky-500/25"
      >
        Restore All Spell Slots
      </button>

      {/* Caster Header & DC / Attack */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
        <div>
          <div className="text-xs font-bold uppercase text-amber-300">
            {activeClass?.name || "Spellcaster"}
          </div>
          <div className="mt-0.5 font-mono text-lg font-extrabold text-white">
            DC {spellDC} (Attack {spellAttack >= 0 ? `+${spellAttack}` : spellAttack})
          </div>
          <div className="text-[11px] text-slate-400">
            Traditions:{" "}
            {eligibleTraditions.length > 0
              ? eligibleTraditions.join(", ")
              : "Arcanima / Conjury / Thaumaturgy / Blue"}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-mono text-xs font-bold text-amber-300">
            Focus Points: {focusPoints}
          </span>
          <button
            type="button"
            onClick={() => setBonusModalOpen(true)}
            className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-amber-400"
          >
            Bonus Spells
          </button>
        </div>
      </div>

      {/* Cantrips & Ranked Spell Slots */}
      {!hasCantrips && rankedSpellGroups.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs text-slate-400">
          <strong>{activeClass?.name || "This class"}</strong> has no cantrips or
          spell slots at Level {level}.
        </div>
      ) : (
        <>
          {hasCantrips && (
            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Cantrips (Heightened Rank {Math.max(1, Math.ceil(level / 2))})
              </div>
              {Array.from({ length: Number(cantripGroup.totalSlots) || 5 }).map(
                (_, idx) => {
                  const slotKey = `cantrip-${idx}`;
                  const chosen = preparedSpells[slotKey];
                  return (
                    <button
                      key={slotKey}
                      type="button"
                      onClick={() => handleSlotClick(slotKey, 0, chosen)}
                      className="flex w-full items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-left text-xs hover:border-amber-400"
                    >
                      <span
                        className={
                          chosen
                            ? "font-bold text-white"
                            : "font-semibold text-rose-400"
                        }
                      >
                        {chosen ? chosen.name : "Not Selected"}
                      </span>
                      {chosen?.actionCost && <ActionGlyph cost={chosen.actionCost} />}
                    </button>
                  );
                }
              )}
            </div>
          )}

          {rankedSpellGroups.map((group) => {
            const groupRank = Number(group.rank) || 1;
            const bonusCount = Number(bonusSpellsByRank[groupRank]) || 0;
            const totalSlots = (Number(group.totalSlots) || 0) + bonusCount;
            return (
              <div
                key={groupRank}
                className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4"
              >
                <div className="text-xs font-bold uppercase tracking-wider text-sky-300">
                  {group.label} ({totalSlots} Slots)
                </div>
                {Array.from({ length: totalSlots }).map((_, idx) => {
                  const slotKey = `rank-${groupRank}-${idx}`;
                  const chosen = preparedSpells[slotKey];
                  const isExpended = !!expendedSlots[slotKey];
                  return (
                    <div
                      key={slotKey}
                      className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/70 p-1.5 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => toggleCastSlot(slotKey)}
                        className={`rounded border px-2.5 py-1.5 font-semibold transition ${
                          isExpended
                            ? "border-slate-700 bg-slate-800 text-slate-500 line-through"
                            : "border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                        }`}
                      >
                        {isExpended ? "Cast ✓" : "Cast"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleSlotClick(slotKey, groupRank, chosen)
                        }
                        className="flex flex-1 items-center justify-between px-2 py-1 text-left"
                      >
                        <span
                          className={
                            chosen
                              ? "font-bold text-white"
                              : "font-semibold text-rose-400"
                          }
                        >
                          {chosen ? chosen.name : "Not Selected"}
                        </span>
                        {chosen?.actionCost && (
                          <ActionGlyph cost={chosen.actionCost} />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </>
      )}

      {/* Spell Picker Modal (Shows Name, Spell Level, Action Cost only) */}
      {pickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-base font-bold text-white">
                {targetSlotRank === 0
                  ? "Select Cantrip"
                  : `Select Spell (Up to Rank ${targetSlotRank ?? 1})`}
              </h3>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300"
              >
                Cancel
              </button>
            </div>

            {/* Tradition Tabs */}
            <div className="flex flex-wrap gap-1.5">
              {TRADITIONS.map((tr) => (
                <button
                  key={tr}
                  type="button"
                  onClick={() => setTraditionFilter(tr)}
                  className={`rounded-md px-3 py-1 text-xs font-bold ${
                    traditionFilter === tr
                      ? "bg-amber-500 text-slate-950"
                      : "bg-slate-800 text-slate-300"
                  }`}
                >
                  {tr}
                </button>
              ))}
            </div>

            {/* Rarity, Action & Search */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <select
                value={rarityFilter}
                onChange={(e) => setRarityFilter(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              >
                {RARITIES.map((r) => (
                  <option key={r} value={r}>
                    {r === "All" ? "All Rarities" : r}
                  </option>
                ))}
              </select>

              <select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              >
                {ACTION_FILTERS.map((a) => (
                  <option key={a} value={a}>
                    {a === "All" ? "All Actions" : `Action: ${a}`}
                  </option>
                ))}
              </select>

              <input
                type="text"
                placeholder="Search spells..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-300">
              <input
                type="checkbox"
                checked={spellbookOnly}
                onChange={(e) => setSpellbookOnly(e.target.checked)}
              />
              Spellbook Only ({spellbookIds.length} in spellbook)
            </label>

            <div className="space-y-1.5">
              {filteredSpells.length === 0 ? (
                <div className="rounded-lg border border-slate-800 bg-slate-950 p-4 text-center text-xs text-slate-400">
                  <p>No spells match your current filters.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setTraditionFilter("All");
                      setRarityFilter("All");
                      setActionFilter("All");
                      setSearchText("");
                      setSpellbookOnly(false);
                    }}
                    className="mt-2 rounded border border-amber-500/40 bg-amber-500/15 px-3 py-1 font-semibold text-amber-300"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                filteredSpells.map((sp) => {
                  const inBook = spellbookIds.includes(sp.id);
                  const spRank = getSpellRank(sp);
                  const spAction = getSpellAction(sp);
                  return (
                    <div
                      key={sp.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2.5"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setDetailSpell({
                            spell: sp,
                            canAssignToSlot: true,
                            fromFilledSlot: false
                          })
                        }
                        className="flex flex-1 items-center justify-between gap-3 text-left"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="text-sm font-bold text-white">
                            {sp.name}
                          </span>
                          <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-sky-300">
                            {spRank === 0 ? "Cantrip" : `Rank ${spRank}`}
                          </span>
                        </div>
                        <ActionGlyph cost={spAction} />
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleSpellbook(sp.id)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-bold ${
                          inBook
                            ? "border-sky-400 bg-sky-500/20 text-sky-200"
                            : "border-slate-700 bg-slate-900 text-slate-400 hover:text-white"
                        }`}
                        title={inBook ? "In Spellbook" : "Add to Spellbook"}
                      >
                        {inBook ? "📖" : "+ Book"}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Full Spell Description Modal (Opened from Picker or Filled Spell Slot) */}
      {detailSpell && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-extrabold text-white">
                    {detailSpell.spell.name}
                  </h3>
                  <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-xs text-sky-300">
                    {getSpellRank(detailSpell.spell) === 0
                      ? "Cantrip"
                      : `Rank ${getSpellRank(detailSpell.spell)}`}
                  </span>
                  <ActionGlyph cost={getSpellAction(detailSpell.spell)} />
                </div>
                <div className="mt-1 text-xs text-amber-300">
                  Traditions:{" "}
                  {getSpellTraditions(detailSpell.spell).join(", ")}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setDetailSpell(null)}
                className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
              >
                Close
              </button>
            </div>

            {(detailSpell.spell.traits || []).length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {detailSpell.spell.traits.map((tr) => (
                  <span
                    key={tr}
                    className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-sky-200"
                  >
                    {tr}
                  </span>
                ))}
              </div>
            )}

            <p className="whitespace-pre-line text-sm leading-relaxed text-slate-200">
              {detailSpell.spell.description ||
                "No full description available for this spell."}
            </p>

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-800 pt-3">
              {detailSpell.fromFilledSlot && targetSlotKey && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const slotToChange = targetSlotKey;
                      const rankToChange = targetSlotRank;
                      setDetailSpell(null);
                      openPickerForSlot(slotToChange, rankToChange);
                    }}
                    className="rounded border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                  >
                    Change Spell
                  </button>
                  <button
                    type="button"
                    onClick={() => clearSlot(targetSlotKey)}
                    className="rounded border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
                  >
                    Clear Slot
                  </button>
                </>
              )}

              {!detailSpell.fromFilledSlot &&
                detailSpell.canAssignToSlot &&
                targetSlotKey && (
                  <button
                    type="button"
                    onClick={() => handleConfirmSpellSelection(detailSpell.spell)}
                    className="rounded bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                  >
                    Select Spell
                  </button>
                )}
            </div>
          </div>
        </div>
      )}

      {/* Unknown Spell Warning Modal */}
      {unknownSpellPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-xl border border-amber-500/50 bg-slate-900 p-5 space-y-4">
            <h3 className="text-base font-bold text-amber-300">Unknown Spell</h3>
            <p className="text-xs leading-relaxed text-slate-300">
              <strong>{unknownSpellPrompt.spell.name}</strong> isn&apos;t in your
              spellbook. Use the book button to add it to your spellbook, or select
              this spell anyway?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnknownSpellPrompt(null)}
                className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  toggleSpellbook(unknownSpellPrompt.spell.id);
                  commitSpellToSlot(
                    unknownSpellPrompt.spell,
                    unknownSpellPrompt.slotKey
                  );
                }}
                className="rounded border border-sky-500/40 bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-200"
              >
                Add to Book & Select
              </button>
              <button
                type="button"
                onClick={() =>
                  commitSpellToSlot(
                    unknownSpellPrompt.spell,
                    unknownSpellPrompt.slotKey
                  )
                }
                className="rounded bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950"
              >
                Accept Anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bonus Spells Modal */}
      {bonusModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h3 className="text-base font-bold text-white">Bonus Spells</h3>
              <button
                type="button"
                onClick={() => setBonusModalOpen(false)}
                className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300"
              >
                Done
              </button>
            </div>
            {[1, 2, 3, 4, 5].map((rk) => (
              <div
                key={rk}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs"
              >
                <span className="font-semibold text-white">Spell Rank {rk}</span>
                <select
                  value={bonusSpellsByRank[rk] || 0}
                  onChange={(e) =>
                    onUpdateCharacter((prev) => ({
                      ...prev,
                      bonusSpellsByRank: {
                        ...(prev.bonusSpellsByRank || {}),
                        [rk]: Number(e.target.value)
                      }
                    }))
                  }
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-amber-300"
                >
                  {[0, 1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>
                      {n === 0 ? "No bonus spells" : `Bonus Spells +${n}`}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}