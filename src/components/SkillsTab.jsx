import React, { useMemo } from "react";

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

const ATTR_SHORT = {
  STR: "Str",
  DEX: "Dex",
  CON: "Con",
  INT: "Int",
  WIS: "Wis",
  CHA: "Cha"
};

const RANK_LABELS = {
  0: "Untrained",
  1: "Trained",
  2: "Expert",
  3: "Master",
  4: "Legendary"
};

const RANK_BADGES = [
  { label: "T", rank: 1 },
  { label: "E", rank: 2 },
  { label: "M", rank: 3 },
  { label: "L", rank: 4 }
];

function getProfBonus(rank, level) {
  if (!rank || rank <= 0) return 0;
  return rank * 2 + level;
}

export default function SkillsTab({
  character,
  mods = {},
  activeClass = null,
  ancestry = null,
  heritage = null,
  background = null
}) {
  const level = Number(character?.level) || 1;

  const automaticTrainedSet = useMemo(() => {
    const set = new Set();
    const classAuto = Array.isArray(activeClass?.automaticTrainedSkills)
      ? activeClass.automaticTrainedSkills
      : String(activeClass?.id || activeClass?.name || "")
          .toLowerCase()
          .includes("samurai")
      ? ["Society"]
      : [];

    classAuto.forEach((s) => set.add(s));
    (background?.trainedSkills || []).forEach((s) => set.add(s));
    (heritage?.trainedSkills || []).forEach((s) => set.add(s));
    (ancestry?.trainedSkills || []).forEach((s) => set.add(s));
    return set;
  }, [activeClass, background, heritage, ancestry]);

  const classTrainedSet = useMemo(
    () =>
      new Set(
        Array.isArray(character?.classTrainedSkills)
          ? character.classTrainedSkills
          : []
      ),
    [character?.classTrainedSkills]
  );

  const skillRows = useMemo(() => {
    const lores = Array.isArray(character?.customLores)
      ? character.customLores.map((lore) => ({
          name: lore.name.startsWith("Lore:") ? lore.name : `Lore: ${lore.name}`,
          attr: lore.attr || "INT",
          isLore: true
        }))
      : [];
    return [...CORE_SKILLS, ...lores];
  }, [character?.customLores]);

  const resolveRank = (skillName) => {
    const isBaseTrained =
      automaticTrainedSet.has(skillName) || classTrainedSet.has(skillName);
    const increases = Number(character?.skillIncreasesBySkill?.[skillName]) || 0;
    const explicitRank = Number(character?.skillRanks?.[skillName]) || 0;

    if (increases > 0) {
      const baseRank = isBaseTrained ? 1 : 0;
      return Math.min(4, Math.max(baseRank + increases, explicitRank));
    }

    if (isBaseTrained) {
      return Math.min(4, Math.max(1, explicitRank));
    }

    return Math.min(4, Math.max(0, explicitRank));
  };

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/90 p-5 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-base font-bold text-white">
            Skills & Proficiency Ranks
          </h2>
          <p className="text-xs text-slate-400">
            Active Level {level} • Total = Attribute Mod + Proficiency Bonus
            (Rank × 2 + Level)
          </p>
        </div>
        <span className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-xs text-amber-300">
          Lv {level}
        </span>
      </div>

      {/* Full Single-Column List with T / E / M / L Bubbles */}
      <div className="divide-y divide-slate-800/90 overflow-hidden rounded-xl border border-slate-800 bg-slate-950/75">
        {skillRows.map((row) => {
          const rank = resolveRank(row.name);
          const attrMod = Number(mods?.[row.attr]) || 0;
          const profBonus = getProfBonus(rank, level);
          const itemBonus = 0;
          const totalMod = attrMod + profBonus + itemBonus;

          return (
            <div
              key={row.name}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 transition hover:bg-slate-900/70"
            >
              {/* Skill Name + Total Modifier */}
              <div className="min-w-[165px]">
                <span className="text-sm font-bold text-white">
                  {row.name}{" "}
                  <span className="font-mono text-amber-300">
                    {totalMod >= 0 ? `+${totalMod}` : totalMod}
                  </span>
                </span>
                <div className="text-[11px] text-slate-400">
                  {RANK_LABELS[rank]}
                </div>
              </div>

              {/* T / E / M / L Rank Bubbles */}
              <div className="flex items-center gap-1.5">
                {RANK_BADGES.map((badge) => {
                  const active = rank >= badge.rank;
                  return (
                    <span
                      key={badge.label}
                      title={`${badge.label} (${RANK_LABELS[badge.rank]})`}
                      className={`flex h-6 w-6 items-center justify-center rounded-full font-mono text-[11px] font-extrabold transition ${
                        active
                          ? "bg-orange-500 text-white shadow-sm"
                          : "border border-slate-700 bg-slate-900 text-slate-500"
                      }`}
                    >
                      {badge.label}
                    </span>
                  );
                })}
              </div>

              {/* Stat / Prof / Item Breakdown */}
              <div className="flex items-center gap-4 text-center font-mono text-[11px]">
                <div>
                  <div className="text-[10px] text-slate-400">
                    {ATTR_SHORT[row.attr] || row.attr}
                  </div>
                  <div className="font-bold text-slate-200">
                    {attrMod >= 0 ? `+${attrMod}` : attrMod}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Prof</div>
                  <div className="font-bold text-slate-200">+{profBonus}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Item</div>
                  <div className="font-bold text-slate-200">+{itemBonus}</div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}