import React, { useMemo, useState } from "react";
import ActionGlyph from "./ActionGlyph";
import FormattedRulesText from "./FormattedRulesText";
import { getSituationalFeatNotes } from "../engine/featEffectsEngine";

export default function NotesTab({
  character,
  onUpdateCharacter,
  grantedAbilities = []
}) {
  const [expandedFeatId, setExpandedFeatId] = useState(null);
  const [expandedPassiveId, setExpandedPassiveId] = useState(null);
  const [featSearch, setFeatSearch] = useState("");
  const [passiveSearch, setPassiveSearch] = useState("");
  const [newNoteTitle, setNewNoteTitle] = useState("");
  const [newNoteBody, setNewNoteBody] = useState("");
  const [showAddCard, setShowAddCard] = useState(false);

  const featNotes = useMemo(
    () => getSituationalFeatNotes(character),
    [character]
  );

  const passiveAbilities = useMemo(
    () => (grantedAbilities || []).filter((g) => g && g.kind === "passive"),
    [grantedAbilities]
  );

  const filteredPassives = useMemo(() => {
    const q = passiveSearch.trim().toLowerCase();
    if (!q) return passiveAbilities;
    return passiveAbilities.filter(
      (p) =>
        String(p.name || "").toLowerCase().includes(q) ||
        String(p.source || "").toLowerCase().includes(q) ||
        String(p.sourceName || "").toLowerCase().includes(q) ||
        String(p.description || "").toLowerCase().includes(q)
    );
  }, [passiveAbilities, passiveSearch]);

  const filteredFeatNotes = useMemo(() => {
    const q = featSearch.trim().toLowerCase();
    if (!q) return featNotes;
    return featNotes.filter(
      (n) =>
        n.name.toLowerCase().includes(q) ||
        n.quickSummary.toLowerCase().includes(q) ||
        n.description.toLowerCase().includes(q) ||
        (n.traits || []).some((t) => String(t).toLowerCase().includes(q))
    );
  }, [featNotes, featSearch]);

  const customNotes = Array.isArray(character?.customNotes)
    ? character.customNotes
    : [];

  const handleAddCustomNote = (e) => {
    e.preventDefault();
    const title = newNoteTitle.trim() || "Untitled Note";
    const body = newNoteBody.trim();
    if (!body && !newNoteTitle.trim()) return;

    onUpdateCharacter?.((prev) => ({
      ...prev,
      customNotes: [
        {
          id: `note-${Date.now()}`,
          title,
          body
        },
        ...(Array.isArray(prev.customNotes) ? prev.customNotes : [])
      ]
    }));
    setNewNoteTitle("");
    setNewNoteBody("");
    setShowAddCard(false);
  };

  const handleUpdateCustomNote = (id, patch) => {
    onUpdateCharacter?.((prev) => ({
      ...prev,
      customNotes: (Array.isArray(prev.customNotes) ? prev.customNotes : []).map(
        (n) => (n.id === id ? { ...n, ...patch } : n)
      )
    }));
  };

  const handleDeleteCustomNote = (id) => {
    onUpdateCharacter?.((prev) => ({
      ...prev,
      customNotes: (Array.isArray(prev.customNotes) ? prev.customNotes : []).filter(
        (n) => n.id !== id
      )
    }));
  };

  return (
    <section className="space-y-6 rounded-xl border border-slate-800 bg-slate-900/90 p-5 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-base font-bold text-white">
            Character &amp; Passive Notes
          </h2>
          <p className="text-xs text-slate-400">
            Automatic passive abilities, situational feat rules, and your own campaign notes
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-xs text-emerald-300">
            {passiveAbilities.length} Passive{passiveAbilities.length === 1 ? "" : "s"}
          </span>
          <span className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-xs text-amber-300">
            {featNotes.length} Feat Note{featNotes.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      {/* Section 1: Automatic Passive Abilities (Class, Ancestry, Heritage, Subclass) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-emerald-300">
              Granted Passive Abilities
            </h3>
            <p className="text-xs text-slate-400">
              Passive features automatically granted by your Ancestry, Heritage, Class, and Subclass up to Level {character?.level ?? 1}.
            </p>
          </div>
          {passiveAbilities.length > 0 && (
            <input
              type="text"
              value={passiveSearch}
              onChange={(e) => setPassiveSearch(e.target.value)}
              placeholder="Filter passives..."
              className="w-full max-w-xs rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
            />
          )}
        </div>

        {filteredPassives.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 text-xs text-slate-400">
            {passiveAbilities.length === 0
              ? "No passive class, ancestry, or heritage features active yet."
              : "No passive abilities match your search filter."}
          </div>
        ) : (
          <div className="space-y-2">
            {filteredPassives.map((item) => {
              const isOpen = expandedPassiveId === item.id;
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-800 bg-slate-950 p-3.5"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedPassiveId(isOpen ? null : item.id)}
                    className="flex w-full items-center justify-between gap-3 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-white">
                        {item.name}
                      </span>
                      <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
                        {item.source}: {item.sourceName}
                      </span>
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                        Lv {item.level}
                      </span>
                    </div>
                    <span className="shrink-0 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300">
                      {isOpen ? "Hide" : "Full Rules"}
                    </span>
                  </button>

                  {isOpen && (
                    <div className="mt-3 border-t border-slate-800 pt-2.5">
                      <FormattedRulesText
                        text={item.description}
                        ignoreConditions={item.ignoreConditions}
                        compact
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 2: Situational Feat Notes */}
      <div className="space-y-3 border-t border-slate-800 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-amber-300">
              Situational &amp; Passive Feat Notes
            </h3>
            <p className="text-xs text-slate-400">
              Automatically tracks situational bonuses and special rules from your active feats.
            </p>
          </div>
          {featNotes.length > 0 && (
            <input
              type="text"
              value={featSearch}
              onChange={(e) => setFeatSearch(e.target.value)}
              placeholder="Filter feat notes..."
              className="w-full max-w-xs rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
            />
          )}
        </div>

        {filteredFeatNotes.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 text-xs text-slate-400">
            {featNotes.length === 0
              ? "No situational General or Skill feats active yet. Feats like Breath Control, Fast Recovery, Feather Step, Robust Health, Thorough Search, and Toughness (recovery check DC) will automatically appear here as quick reminders."
              : "No feat notes match your search filter."}
          </div>
        ) : (
          <div className="space-y-2">
            {filteredFeatNotes.map((note) => {
              const isOpen = expandedFeatId === note.id;
              return (
                <div
                  key={note.id}
                  className="rounded-xl border border-slate-800 bg-slate-950 p-3.5"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedFeatId(isOpen ? null : note.id)}
                    className="flex w-full items-start justify-between gap-3 text-left"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-white">
                          {note.name}
                        </span>
                        {note.actionCost && note.actionCost !== "passive" && (
                          <ActionGlyph cost={note.actionCost} />
                        )}
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                          Lv {note.level}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-emerald-200/90">
                        {note.quickSummary}
                      </p>
                    </div>
                    <span className="shrink-0 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300">
                      {isOpen ? "Hide" : "Full Rules"}
                    </span>
                  </button>

                  {isOpen && (
                    <div className="mt-3 space-y-2 border-t border-slate-800 pt-2.5 text-xs text-slate-300">
                      {(note.traits || []).length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {note.traits.map((t) => (
                            <span
                              key={t}
                              className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-sky-300"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                      <FormattedRulesText text={note.description} compact />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 3: Player Personal Notes */}
      <div className="space-y-3 border-t border-slate-800 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-sky-300">
              Personal Notes
            </h3>
            <p className="text-xs text-slate-400">
              Write backstory, session notes, quest leads, or reminders.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddCard((prev) => !prev)}
            className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
          >
            {showAddCard ? "Cancel" : "+ Add Note Card"}
          </button>
        </div>

        {/* Main Freeform Notes Box */}
        <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
            General Character &amp; Campaign Notes
          </label>
          <textarea
            rows={5}
            placeholder="Write campaign notes, character backstory, party plans, or reminders..."
            value={character?.notes || ""}
            onChange={(e) =>
              onUpdateCharacter?.((prev) => ({ ...prev, notes: e.target.value }))
            }
            className="mt-2 w-full rounded-lg border border-slate-800 bg-slate-900 p-3 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
          />
        </div>

        {/* Add Custom Note Card Form */}
        {showAddCard && (
          <form
            onSubmit={handleAddCustomNote}
            className="space-y-3 rounded-xl border border-sky-500/40 bg-slate-950 p-4"
          >
            <input
              type="text"
              value={newNoteTitle}
              onChange={(e) => setNewNoteTitle(e.target.value)}
              placeholder="Note Title (e.g., Quest Log, NPCs, Tactics)..."
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-bold text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
            />
            <textarea
              rows={3}
              value={newNoteBody}
              onChange={(e) => setNewNoteBody(e.target.value)}
              placeholder="Write your note..."
              className="w-full rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddCard(false)}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3.5 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30"
              >
                Save Note Card
              </button>
            </div>
          </form>
        )}

        {/* Custom Note Cards Grid */}
        {customNotes.length > 0 && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {customNotes.map((card) => (
              <div
                key={card.id}
                className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={card.title}
                    onChange={(e) =>
                      handleUpdateCustomNote(card.id, { title: e.target.value })
                    }
                    className="min-w-0 flex-1 rounded bg-transparent text-sm font-bold text-amber-300 focus:bg-slate-900 focus:px-2 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleDeleteCustomNote(card.id)}
                    className="rounded border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/20"
                  >
                    Delete
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={card.body}
                  onChange={(e) =>
                    handleUpdateCustomNote(card.id, { body: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 text-xs text-slate-200 focus:border-amber-400 focus:outline-none"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
