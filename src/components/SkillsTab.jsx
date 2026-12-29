import React, { useMemo, useState } from "react";
import StatBreakdownModal, { BuffBadge } from "./StatBreakdownModal";
import equipmentData from "../data/equipment.json";
import { getArmorMaterialAdjustments } from "../data/materials";
import {
  computePerceptionStats,
  computeSkillRankMap,
  computeUntrainedImprovisationStats,
  getClassInitialTrainedSkills,
  formatSigned
} from "../engine/featEffectsEngine";
import { getEnshroudedSkillBonus } from "../engine/reaperSynergies";

const CORE_SKILLS = [
  { name: "Acrobatics", attr: "DEX" },
  { name: "Arcana", attr: "INT" },
  { name: "Athletics", attr: "STR" },
  { name: "Computers", attr: "INT", system: "FF2E" },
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
  { name: "Thievery", attr: "DEX" },
  { name: "Vehicles", attr: "DEX", system: "FF2E" }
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
  character = {},
  mods = {},
  activeClass = null,
  ancestry = null,
  heritage = null,
  background = null,
  perceptionStats: perceptionStatsProp = null,
  gearEffects = null
}) {
  const [showPerceptionMath, setShowPerceptionMath] = useState(false);
  const [inspectingSkill, setInspectingSkill] = useState(null);
  const level = Number(character?.level) || 1;

  const perceptionStats = useMemo(
    () =>
      perceptionStatsProp ||
      computePerceptionStats(character, mods, activeClass, {}, gearEffects),
    [perceptionStatsProp, character, mods, activeClass, gearEffects]
  );

  const untrainedImprov = useMemo(
    () => computeUntrainedImprovisationStats(character),
    [character]
  );

  const hasPercBuff = (perceptionStats?.activeBadges || []).length > 0;

  // Armor Check Penalty when equipped armor's STR requirement isn't met (applies to STR & DEX skills)
  // Adjusted for Precious Materials such as Dawnsilver (Mithral) and Duskwood (Darkwood)
  const armorCheckInfo = useMemo(() => {
    const eqId = character?.equippedArmorId;
    if (!eqId || eqId === "unarmored") return { penalty: 0, armorName: "", reqStr: 0 };
    const arm = (equipmentData?.armor || []).find((a) => a.id === eqId);
    if (!arm) return { penalty: 0, armorName: "", reqStr: 0 };
    const matAdj = getArmorMaterialAdjustments(character?.armorUpgrades);
    const rawCheckPen = Math.abs(Number(arm.checkPenalty) || 0);
    const checkPen = Math.max(0, rawCheckPen + (matAdj.checkPenaltyDelta || 0));
    const reqStr = Math.max(0, (Number(arm.strength) || 0) + (matAdj.strengthReqDelta || 0));
    const strMod = Number(mods?.STR) || 0;
    if (checkPen > 0 && strMod < reqStr) {
      return { penalty: checkPen, armorName: arm.name || "Equipped Armor", reqStr };
    }
    return { penalty: 0, armorName: arm.name || "", reqStr };
  }, [character?.equippedArmorId, character?.armorUpgrades, mods?.STR]);

  // Active Condition status penalties per attribute (non-stacking highest status penalty per PF2E rules)
  const skillConditionPenalties = useMemo(() => {
    let globalStatus = 0;
    let globalSource = "";
    let strStatus = 0;
    let strSource = "";
    let dexStatus = 0;
    let dexSource = "";
    let mentalStatus = 0;
    let mentalSource = "";

    for (const c of Array.isArray(character?.conditions) ? character.conditions : []) {
      const id = String(c?.id || "").toLowerCase();
      const val = Math.max(1, Number(c?.value) || 1);
      const label = `${c.name || id} ${val}`;
      if (id === "frightened" || id === "sickened") {
        if (val > globalStatus) {
          globalStatus = val;
          globalSource = label;
        }
      } else if (id === "enfeebled") {
        if (val > strStatus) {
          strStatus = val;
          strSource = label;
        }
      } else if (id === "clumsy") {
        if (val > dexStatus) {
          dexStatus = val;
          dexSource = label;
        }
      } else if (id === "encumbered") {
        if (1 > dexStatus) {
          dexStatus = 1;
          dexSource = "Encumbered (Clumsy 1)";
        }
      } else if (id === "stupefied") {
        if (val > mentalStatus) {
          mentalStatus = val;
          mentalSource = label;
        }
      }
    }

    const forAttr = (attr) => {
      let pen = globalStatus;
      let src = globalSource;
      if (attr === "STR" && strStatus > pen) {
        pen = strStatus;
        src = strSource;
      } else if (attr === "DEX" && dexStatus > pen) {
        pen = dexStatus;
        src = dexSource;
      } else if (["INT", "WIS", "CHA"].includes(attr) && mentalStatus > pen) {
        pen = mentalStatus;
        src = mentalSource;
      }
      return { penalty: pen, source: src };
    };
    return { forAttr };
  }, [character?.conditions]);

  // Skills covered by the Assurance skill feat (shows "Assurance: 10 + prof" reminder next to skill without replacing modifier)
  const assuranceSkillsSet = useMemo(() => {
    const set = new Set();
    const selFeats = character?.selectedFeats || {};
    const subChoices = character?.featSubChoices || {};
    for (const [slotKey, feat] of Object.entries(selFeats)) {
      if (!feat || typeof feat !== "object") continue;
      const m = String(slotKey).match(/lvl-(\d+)/i) || String(slotKey).match(/(\d+)$/);
      const slotLvl = m ? Number(m[1]) : Number(feat.level) || 1;
      if (slotLvl > level) continue;
      const nm = String(feat.name || "").trim().toLowerCase();
      if (nm === "assurance" || String(feat.id || "").toLowerCase() === "assurance") {
        const sub = subChoices?.[slotKey];
        const chosen =
          (typeof sub?.chosenSkill === "string" ? sub.chosenSkill : sub?.chosenSkill?.name) ||
          sub?.skill;
        if (chosen) set.add(String(chosen).trim().toLowerCase());
      }
    }
    return set;
  }, [character?.selectedFeats, character?.featSubChoices, level]);

  const automaticTrainedSet = useMemo(() => {
    const set = new Set();
    getClassInitialTrainedSkills(activeClass).forEach((s) => set.add(s));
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

  const computedRankMap = useMemo(
    () =>
      computeSkillRankMap(
        character,
        activeClass,
        ancestry,
        heritage,
        background
      ),
    [character, activeClass, ancestry, heritage, background]
  );

  const skillRows = useMemo(() => {
    const lores = [];
    const seenLore = new Set();
    for (const lore of Array.isArray(character?.customLores)
      ? character.customLores
      : []) {
      const nm = lore.name.startsWith("Lore:") ? lore.name : `Lore: ${lore.name}`;
      if (!seenLore.has(nm.toLowerCase())) {
        seenLore.add(nm.toLowerCase());
        lores.push({ name: nm, attr: lore.attr || "INT", isLore: true });
      }
    }
    if (background?.loreSkill) {
      const bgLore = background.loreSkill.startsWith("Lore:")
        ? background.loreSkill
        : `Lore: ${background.loreSkill}`;
      if (!seenLore.has(bgLore.toLowerCase())) {
        seenLore.add(bgLore.toLowerCase());
        lores.push({ name: bgLore, attr: "INT", isLore: true, autoTrained: true });
      }
    }
    if (character?.backgroundCustomLore) {
      const rawCustom = String(character.backgroundCustomLore).trim();
      if (rawCustom) {
        const bgCustomLore = rawCustom.startsWith("Lore:")
          ? rawCustom
          : `Lore: ${rawCustom}`;
        if (!seenLore.has(bgCustomLore.toLowerCase())) {
          seenLore.add(bgCustomLore.toLowerCase());
          lores.push({ name: bgCustomLore, attr: "INT", isLore: true, autoTrained: true });
        }
      }
    }
    for (const [, subMap] of Object.entries(character?.featSubChoices || {})) {
      const loreChoice = subMap?.chosenLore?.name;
      if (loreChoice) {
        const nm = loreChoice.startsWith("Lore:") ? loreChoice : `Lore: ${loreChoice}`;
        if (!seenLore.has(nm.toLowerCase())) {
          seenLore.add(nm.toLowerCase());
          lores.push({ name: nm, attr: "INT", isLore: true, autoTrained: true });
        }
      }
    }
    return [...CORE_SKILLS, ...lores];
  }, [character?.customLores, character?.featSubChoices, character?.backgroundCustomLore, background]);

  const resolveRank = (skillName) => {
    const lower = String(skillName || "").toLowerCase();
    if (computedRankMap[lower] !== undefined) {
      return computedRankMap[lower];
    }
    const isBaseTrained =
      automaticTrainedSet.has(skillName) ||
      classTrainedSet.has(skillName) ||
      skillRows.some((r) => r.name === skillName && r.autoTrained);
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
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-white">
              Perception & Skills
            </h2>
            {untrainedImprov.active && (
              <BuffBadge
                label={`Untrained Improvisation: ${untrainedImprov.formulaLabel}`}
                type="feat"
              />
            )}
          </div>
          <p className="text-xs text-slate-400">
            Active Level {level} • Click Perception or any skill to inspect math
          </p>
        </div>
        <span className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-xs text-amber-300">
          Lv {level}
        </span>
      </div>

      {/* Perception Row (Clickable Math Breakdown — separate from trainable skills) */}
      <button
        type="button"
        onClick={() => setShowPerceptionMath(true)}
        title="Click to view Perception math breakdown"
        className={`group flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition ${
          hasPercBuff
            ? "border-emerald-500/50 bg-emerald-500/5 hover:border-emerald-400"
            : "border-slate-700/90 bg-slate-950/90 hover:border-amber-400/70"
        }`}
      >
        <div className="min-w-[165px]">
          <div className="flex items-center gap-2">
            <span className="text-sm font-extrabold text-white">
              Perception{" "}
              <span
                className={`font-mono ${
                  hasPercBuff ? "text-emerald-300" : "text-amber-300"
                }`}
              >
                {formatSigned(perceptionStats.total)}
              </span>
            </span>
            <span className="text-[9px] font-bold uppercase text-amber-400/80 opacity-0 transition group-hover:opacity-100">
              Math
            </span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
            <span>{perceptionStats.rankLabel}</span>
            {hasPercBuff &&
              perceptionStats.activeBadges.map((b, i) => (
                <BuffBadge key={i} label={b.label} type={b.type} />
              ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {RANK_BADGES.map((badge) => {
            const active = perceptionStats.rankNum >= badge.rank;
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

        <div className="flex items-center gap-4 text-center font-mono text-[11px]">
          <div>
            <div className="text-[10px] text-slate-400">Wis</div>
            <div className="font-bold text-slate-200">
              {formatSigned(perceptionStats.wisMod)}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400">Prof</div>
            <div className="font-bold text-slate-200">
              +{perceptionStats.profBonus}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400">Item</div>
            <div
              className={`font-bold ${
                (perceptionStats.itemBonus || 0) > 0
                  ? "text-amber-300"
                  : "text-slate-200"
              }`}
            >
              +{perceptionStats.itemBonus || 0}
            </div>
          </div>
        </div>
      </button>

      {/* Full Single-Column List with T / E / M / L Bubbles (Clickable Math) */}
      <div className="divide-y divide-slate-800/90 overflow-hidden rounded-xl border border-slate-800 bg-slate-950/75">
        {skillRows.map((row) => {
          const rank = resolveRank(row.name);
          const attrMod = Number(mods?.[row.attr]) || 0;
          const usingUntrainedImprov =
            rank === 0 && untrainedImprov.active && untrainedImprov.bonus > 0;
          const profBonus = usingUntrainedImprov
            ? untrainedImprov.bonus
            : getProfBonus(rank, level);
          const gearBonusObj = gearEffects?.skillItemBonuses?.[row.name] || null;
          const itemBonus = Number(gearBonusObj?.bonus) || 0;

          const skillCond = skillConditionPenalties.forAttr(row.attr);
          const appliesArmorCheck =
            armorCheckInfo.penalty > 0 &&
            (row.attr === "STR" || row.attr === "DEX");
          const armorCheckPen = appliesArmorCheck ? armorCheckInfo.penalty : 0;

          const baseTotalMod =
            attrMod + profBonus + itemBonus - skillCond.penalty - armorCheckPen;
          const enshroudedBonus = getEnshroudedSkillBonus(
            row.name,
            baseTotalMod,
            rank,
            character,
            activeClass
          );
          const totalMod = enshroudedBonus
            ? enshroudedBonus.finalTotal
            : baseTotalMod;

          const hasAssurance = assuranceSkillsSet.has(row.name.toLowerCase());
          const assuranceValue = 10 + getProfBonus(rank, level);
          const hasPenalty = skillCond.penalty > 0 || armorCheckPen > 0;

          const openSkillBreakdown = () => {
            const steps = [
              {
                source: `${row.attr} Modifier`,
                note: `Key attribute for ${row.name}`,
                bonusType: "Attribute",
                delta: attrMod,
                displayChange: formatSigned(attrMod)
              },
              usingUntrainedImprov
                ? {
                    source: "Untrained Improvisation",
                    note: `General Feat (Lv 3): ${untrainedImprov.formulaLabel} on untrained checks (does not grant trained actions)`,
                    bonusType: "Feat",
                    delta: profBonus,
                    displayChange: `+${profBonus}`
                  }
                : {
                    source: `Proficiency (${RANK_LABELS[rank]})`,
                    note:
                      rank > 0
                        ? `Level ${level} + ${rank * 2}`
                        : "Untrained (+0)",
                    bonusType: "Proficiency",
                    delta: profBonus,
                    displayChange: `+${profBonus}`
                  }
            ];

            if (itemBonus > 0) {
              steps.push({
                source: gearBonusObj.source || "Magic Item",
                note: `Item bonus to ${row.name} from ${gearBonusObj.source}`,
                bonusType: "Item",
                delta: itemBonus,
                displayChange: `+${itemBonus}`
              });
            }

            if (armorCheckPen > 0) {
              steps.push({
                source: `Armor Check Penalty (${armorCheckInfo.armorName})`,
                note: `STR ${formatSigned(Number(mods?.STR) || 0)} is below armor requirement (+${armorCheckInfo.reqStr}); applies to STR/DEX skill checks`,
                bonusType: "Penalty",
                delta: -armorCheckPen,
                displayChange: `-${armorCheckPen}`
              });
            }

            if (skillCond.penalty > 0) {
              steps.push({
                source: `Condition (${skillCond.source})`,
                note: `Active status penalty to ${row.attr} skill checks`,
                bonusType: "Penalty",
                delta: -skillCond.penalty,
                displayChange: `-${skillCond.penalty}`
              });
            }

            if (enshroudedBonus) {
              steps.push({
                source: enshroudedBonus.source,
                note: enshroudedBonus.note,
                bonusType: enshroudedBonus.mode === "override" ? "Enshrouded" : "Status",
                delta: enshroudedBonus.delta,
                displayChange: formatSigned(enshroudedBonus.delta)
              });
            }

            if (hasAssurance) {
              steps.push({
                source: "Assurance Feat (Optional Auto-Result)",
                note: `You may forgo rolling and take ${assuranceValue} (10 + ${getProfBonus(rank, level)} proficiency; ignores ability mod, bonuses, and penalties)`,
                bonusType: "Feat",
                delta: 0,
                displayChange: `Take ${assuranceValue}`
              });
            }

            let running = 0;
            const breakdown = steps.map((s) => {
              running += s.delta;
              return { ...s, runningTotal: formatSigned(running) };
            });

            setInspectingSkill({
              name: row.name,
              rankLabel: RANK_LABELS[rank],
              total: totalMod,
              breakdown
            });
          };

          return (
            <button
              key={row.name}
              type="button"
              onClick={openSkillBreakdown}
              title={`Click to view ${row.name} math breakdown`}
              className={`group flex w-full flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-left transition ${
                hasPenalty
                  ? "bg-rose-500/5 hover:bg-rose-500/10"
                  : enshroudedBonus
                  ? "bg-rose-500/10 hover:bg-rose-500/15"
                  : usingUntrainedImprov || itemBonus > 0
                  ? "bg-emerald-500/5 hover:bg-emerald-500/10"
                  : "hover:bg-slate-900/70"
              }`}
            >
              {/* Skill Name + Total Modifier */}
              <div className="min-w-[180px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-bold text-white">
                    {row.name}{" "}
                    <span
                      className={`font-mono ${
                        hasPenalty
                          ? "text-rose-300"
                          : enshroudedBonus
                          ? "text-rose-200"
                          : usingUntrainedImprov || itemBonus > 0
                          ? "text-emerald-300"
                          : "text-amber-300"
                      }`}
                    >
                      {formatSigned(totalMod)}
                    </span>
                  </span>
                  {hasAssurance && (
                    <span
                      title={`Assurance (${row.name}): You can forgo rolling and automatically get ${assuranceValue} (10 + proficiency bonus only).`}
                      className="rounded border border-cyan-500/45 bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-cyan-200"
                    >
                      Assurance: {assuranceValue}
                    </span>
                  )}
                  {row.system === "FF2E" && (
                    <span className="rounded border border-fuchsia-500/50 bg-fuchsia-500/20 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-fuchsia-200">
                      FF2E
                    </span>
                  )}
                  <span className="text-[9px] font-bold uppercase text-amber-400/80 opacity-0 transition group-hover:opacity-100">
                    Math
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                  <span>{RANK_LABELS[rank]}</span>
                  {enshroudedBonus && (
                    <span
                      title={enshroudedBonus.note}
                      className="rounded border border-rose-400/50 bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-100"
                    >
                      {enshroudedBonus.badgeLabel}
                    </span>
                  )}
                  {usingUntrainedImprov && (
                    <BuffBadge
                      label={`+${untrainedImprov.bonus} (Untrained Improv.)`}
                      type="feat"
                    />
                  )}
                  {itemBonus > 0 && (
                    <BuffBadge
                      label={`+${itemBonus} Item (${gearBonusObj.source})`}
                      type="item"
                    />
                  )}
                  {armorCheckPen > 0 && (
                    <span className="rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-200">
                      -{armorCheckPen} Armor Check
                    </span>
                  )}
                  {skillCond.penalty > 0 && (
                    <span className="rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-200">
                      -{skillCond.penalty} ({skillCond.source})
                    </span>
                  )}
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
                    {formatSigned(attrMod)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Prof</div>
                  <div
                    className={`font-bold ${
                      usingUntrainedImprov
                        ? "text-emerald-300"
                        : "text-slate-200"
                    }`}
                  >
                    +{profBonus}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Item</div>
                  <div
                    className={`font-bold ${
                      itemBonus > 0 ? "text-amber-300" : "text-slate-200"
                    }`}
                  >
                    +{itemBonus}
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <StatBreakdownModal
        isOpen={showPerceptionMath}
        onClose={() => setShowPerceptionMath(false)}
        title="Perception"
        subtitle={`Active Level ${level} Perception Breakdown`}
        breakdown={perceptionStats.breakdown}
        finalLabel="Final Perception"
        finalValue={formatSigned(perceptionStats.total)}
      />

      <StatBreakdownModal
        isOpen={Boolean(inspectingSkill)}
        onClose={() => setInspectingSkill(null)}
        title={inspectingSkill?.name || "Skill"}
        subtitle={
          inspectingSkill
            ? `${inspectingSkill.rankLabel} • Active Level ${level} Skill Breakdown`
            : ""
        }
        breakdown={inspectingSkill?.breakdown || []}
        finalLabel={`Final ${inspectingSkill?.name || "Skill"} Modifier`}
        finalValue={inspectingSkill ? formatSigned(inspectingSkill.total) : ""}
      />
    </section>
  );
}