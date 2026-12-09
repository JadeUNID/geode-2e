import React, { useRef, useState } from "react";

/**
 * CharactersManagerModal.jsx
 * ---------------------------------------------------------------------------
 * Multi-character roster + Export JSON / Import JSON + Print / PDF Sheet.
 * ---------------------------------------------------------------------------
 */
export default function CharactersManagerModal({
  isOpen,
  onClose,
  roster = [],
  activeCharacterId,
  onSelectCharacter,
  onCreateCharacter,
  onDuplicateCharacter,
  onDeleteCharacter,
  onImportCharacter,
  ancestries = [],
  classes = []
}) {
  const fileInputRef = useRef(null);
  const [importError, setImportError] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  if (!isOpen) return null;

  const handleExportJson = (charObj) => {
    const blob = new Blob([JSON.stringify(charObj, null, 2)], {
      type: "application/json"
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeName = String(charObj.name || "ff2e-character")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-");
    a.href = url;
    a.download = `${safeName || "ff2e-character"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError("");
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "{}"));
        if (!parsed || typeof parsed !== "object" || !parsed.name) {
          setImportError("That file doesn't look like a valid FF2E character JSON.");
          return;
        }
        onImportCharacter?.(parsed);
      } catch {
        setImportError("Could not parse JSON file. Make sure you selected a character export.");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 sm:p-6">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950 px-6 py-4">
          <div>
            <h3 className="text-lg font-extrabold text-white">
              Characters &amp; Export ({roster.length})
            </h3>
            <p className="text-xs text-slate-400">
              Manage multiple builds, export/import JSON files, or print a PDF character sheet
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-1.5 text-xs font-bold text-slate-200 hover:border-amber-400"
          >
            Done
          </button>
        </div>

        {/* Action Toolbar */}
        <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b border-slate-800 bg-slate-950/50 px-6 py-3">
          <button
            type="button"
            onClick={() => onCreateCharacter?.()}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3.5 py-2 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/30"
          >
            + New Character
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3.5 py-2 text-xs font-bold text-sky-200 transition hover:bg-sky-500/25"
          >
            ↑ Import JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => {
              onClose?.();
              setTimeout(() => window.print(), 200);
            }}
            className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
          >
            🖨 Print / Save PDF Sheet
          </button>
        </div>

        {importError && (
          <div className="mx-6 mt-3 rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
            {importError}
          </div>
        )}

        {/* Roster List */}
        <div className="flex-1 space-y-2.5 overflow-y-auto px-6 py-4">
          {roster.map((charObj) => {
            const isActive = charObj.id === activeCharacterId;
            const ancName =
              ancestries.find((a) => a.id === charObj.ancestryId)?.name ||
              "No Ancestry";
            const clsName =
              classes.find((c) => c.id === charObj.classId)?.name || "No Class";

            return (
              <div
                key={charObj.id}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 transition ${
                  isActive
                    ? "border-amber-400/70 bg-amber-500/10"
                    : "border-slate-800 bg-slate-950 hover:border-slate-700"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-white">
                      {charObj.name || "Unnamed Adventurer"}
                    </span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                      Lv {charObj.level || 1}
                    </span>
                    {isActive && (
                      <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-400">
                    {ancName} • {clsName}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!isActive && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCharacter?.(charObj.id);
                        onClose?.();
                      }}
                      className="rounded-lg border border-amber-500/50 bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
                    >
                      Load
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDuplicateCharacter?.(charObj.id)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-400"
                  >
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportJson(charObj)}
                    className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
                  >
                    Export JSON
                  </button>
                  {roster.length > 1 && (
                    confirmDeleteId === charObj.id ? (
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteCharacter?.(charObj.id);
                          setConfirmDeleteId(null);
                        }}
                        className="rounded-lg border border-rose-500 bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white"
                      >
                        Confirm Delete
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(charObj.id)}
                        className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
                      >
                        Delete
                      </button>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
