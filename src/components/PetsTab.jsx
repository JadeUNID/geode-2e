import React, { useMemo } from "react";

export default function PetsTab({ character }) {
  const activeCompanions = useMemo(() => {
    const feats = Object.values(character.selectedFeats || {}).filter(
      (f) => f && typeof f === "object"
    );
    const matches = feats.filter((f) => {
      const text = `${f.name || ""} ${(f.traits || []).join(" ")} ${
        f.description || ""
      }`.toLowerCase();
      return (
        text.includes("familiar") ||
        text.includes("companion") ||
        text.includes("eidolon") ||
        text.includes("construct") ||
        text.includes("pet")
      );
    });

    if (Array.isArray(character.companions) && character.companions.length > 0) {
      return character.companions;
    }

    return matches.map((m, idx) => ({
      id: m.id || `comp-${idx}`,
      name: m.name,
      kind: "Companion / Familiar",
      hp: 10 + (Number(character.level) || 1) * 4,
      ac: 14 + (Number(character.level) || 1),
      summary: m.description || "Granted by active feat or class feature."
    }));
  }, [character.selectedFeats, character.companions, character.level]);

  if (activeCompanions.length === 0) {
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-5">
        <h2 className="text-base font-bold text-white">Pets & Companions</h2>
        <p className="mt-3 rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs leading-relaxed text-slate-300">
          Animal Companions, Eidolons, Constructs and Familiars are gained from
          feats and class features. You do not have an Animal Companion, Eidolon,
          Construct or Familiar at this level.
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/90 p-5">
      <h2 className="text-base font-bold text-white">
        Active Pets & Companions ({activeCompanions.length})
      </h2>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {activeCompanions.map((pet) => (
          <div
            key={pet.id}
            className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-base font-bold text-amber-300">
                {pet.name}
              </span>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
                {pet.kind}
              </span>
            </div>
            <div className="flex gap-4 font-mono text-xs text-slate-300">
              <span>AC: {pet.ac}</span>
              <span>HP: {pet.hp}</span>
            </div>
            <p className="text-xs text-slate-400">{pet.summary}</p>
          </div>
        ))}
      </div>
    </section>
  );
}