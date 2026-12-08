/**
 * SheetStatsTab.jsx
 * ---------------------------------------------------------------------------
 * Displays core character defenses, saving throws, skills, senses, and
 * ancestry/class build summary info on the character sheet.
 *
 * Key learning concepts:
 * 1. Reusable calculation helpers: `getProficiencyBonus` turns a rank
 *    ("U", "T", "E", "M", "L") plus character level into a numeric bonus.
 * 2. Derived arrays (`useMemo`): building lists of saves and skills from
 *    `character` and `mods` keeps rendering clean and predictable.
 * ---------------------------------------------------------------------------
 */

import React, { useMemo } from "react";
import { ATTRIBUTE_KEYS, getProficiencyBonus } from "../engine/statsEngine";

const CORE_SKILLS = [
  { name: "Acrobatics", attr: "DEX" },
  { name: "Arcana", attr: "INT" },
  { name: "Athletics", attr: "STR" },
  { name: "Crafting", attr: "INT" },
  { name: "Deception", attr: "CHA" },
  { name: "Diplomacy", attr: "CHA" },
  { name: "Intimidation", attr: "CHA" },
  { name: "Medicine", attr: "WIS" },
  { name: "Nature", attr: "WIS" },
  { name: "Occultism", attr: "INT" },
  { name: "Performance", attr: "CHA" },
  { name: "Religion", attr: "WIS" },
  { name: "Society", attr: "INT" },
  { name: "Stealth", attr: "DEX" },
  { name: "Survival", attr: "WIS" },
  { name: "Thievery", attr: "DEX" }
];

function formatBonus(value) {
  return value >= 0 ? `+${value}` : `${value}`;
}

export default function SheetStatsTab({
  character,
  mods = {},
  ancestry,
  heritage,
  classObj,
  subclass
}) {
  const level = character?.level ?? 1;

  // Compute Fortitude, Reflex, Will, and Perception modifiers
  const savesAndPerception = useMemo(() => {
    const profs = character?.proficiencies || {};
    const entries = [
      { key: "perception", label: "Perception", attr: "WIS" },
      { key: "fortitude", label: "Fortitude", attr: "CON" },
      { key: "reflex", label: "Reflex", attr: "DEX" },
      { key: "will", label: "Will", attr: "WIS" }
    ];

    return entries.map((item) => {
      const rank = profs[item.key] || classObj?.initialProficiencies?.[item.key] || "T";
      const attrMod = mods[item.attr] ?? 0;
      const profBonus = getProficiencyBonus(rank, level);
      return {
        ...item,
        rank,
        total: attrMod + profBonus
      };
    });
  }, [character, mods, classObj, level]);

  // Compute modifiers for standard skills
  const skillRows = useMemo(() => {
    const skillRanks = character?.skillProficiencies || {};
    const classTrained = new Set(classObj?.initialProficiencies?.trainedSkills || []);
    const heritageTrained = new Set(heritage?.trainedSkills || []);

    return CORE_SKILLS.map((skill) => {
      const explicitRank = skillRanks[skill.name];
      const isTrainedByOrigin =
        classTrained.has(skill.name) || heritageTrained.has(skill.name);
      const rank = explicitRank || (isTrainedByOrigin ? "T" : "U");
      const attrMod = mods[skill.attr] ?? 0;
      const profBonus = getProficiencyBonus(rank, level);

      return {
        ...skill,
        rank,
        total: attrMod + profBonus
      };
    });
  }, [character, classObj, heritage, mods, level]);

  const sensesList = useMemo(() => {
    const combined = [
      ...(ancestry?.senses || []),
      ...(heritage?.senses || [])
    ];
    return combined.length > 0 ? combined.join(", ") : "Standard Vision";
  }, [ancestry, heritage]);

  const languagesList = useMemo(() => {
    const combined = [
      ...(ancestry?.languages || []),
      ...(heritage?.languages || [])
    ];
    return combined.length > 0 ? Array.from(new Set(combined)).join(", ") : "Common";
  }, [ancestry, heritage]);

  return (
    <div className="space-y-6 text-slate-100">
      {/* Perception & Saving Throws */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-4">
        <h2 className="mb-3 text-base font-bold text-white">
          Perception & Saving Throws
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {savesAndPerception.map((row) => (
            <div
              key={row.key}
              className="rounded-lg border border-slate-800 bg-slate-950/80 p-3"
            >
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>{row.label}</span>
                <span className="font-mono text-sky-300">{row.rank}</span>
              </div>
              <div className="mt-1 font-mono text-xl font-extrabold text-amber-300">
                {formatBonus(row.total)}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">{row.attr}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Ancestry, Heritage & Class Summary */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-4">
        <h2 className="mb-3 text-base font-bold text-white">
          Ancestry & Class Details
        </h2>
        <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <dt className="font-semibold text-slate-400">Ancestry & Heritage</dt>
            <dd className="mt-1 text-sm text-white">
              {ancestry?.name || "—"} • {heritage?.name || "—"}
            </dd>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <dt className="font-semibold text-slate-400">Class & Subclass</dt>
            <dd className="mt-1 text-sm text-white">
              {classObj?.name || "—"} • {subclass?.name || "—"}
            </dd>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <dt className="font-semibold text-slate-400">Speed & Size</dt>
            <dd className="mt-1 text-sm text-white">
              {heritage?.swimSpeed
                ? `${ancestry?.speed ?? 25} ft (Swim ${heritage.swimSpeed} ft)`
                : `${ancestry?.speed ?? 25} ft`}{" "}
              • {ancestry?.size || "Medium"}
            </dd>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <dt className="font-semibold text-slate-400">Senses & Languages</dt>
            <dd className="mt-1 text-sm text-white">
              {sensesList} — {languagesList}
            </dd>
          </div>
        </dl>
      </section>

      {/* Skills Grid */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-white">Skills</h2>
          <span className="text-xs text-slate-400">
            Attributes tracked: {ATTRIBUTE_KEYS.join(", ")}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-4">
          {skillRows.map((skill) => (
            <div
              key={skill.name}
              className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
            >
              <div>
                <span className="font-medium text-slate-200">{skill.name}</span>
                <span className="ml-1.5 text-[10px] text-slate-500">
                  ({skill.attr})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-sky-300">
                  {skill.rank}
                </span>
                <span className="font-mono font-bold text-amber-300">
                  {formatBonus(skill.total)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}