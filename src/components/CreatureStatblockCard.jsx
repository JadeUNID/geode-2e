import React, { useState } from "react";
import TraitList from "./TraitBadge";
import ActionGlyph from "./ActionGlyph";
import FormattedRulesText from "./FormattedRulesText";

function formatSigned(val) {
  const n = Number(val) || 0;
  return n >= 0 ? `+${n}` : `${n}`;
}

/**
 * CreatureStatblockCard.jsx
 * ---------------------------------------------------------------------------
 * Reusable PF2E / FF2E monster statblock display.
 * Supports:
 *  - Standard Bestiary / DM Mode viewing
 *  - Active Summoned Minion mode (`isSummonedMinion`):
 *      * Prominent clickable PF2E "Summoned" & "Minion" traits at the top
 *      * Clear 1-Action "Sustain ◆" action economy banner (1 Action -> 2 Minion Actions)
 *      * Optional live HP tracker (Current HP / Max HP, Damage, Heal, Temp HP)
 * ---------------------------------------------------------------------------
 */
export default function CreatureStatblockCard({
  creature,
  isSummonedMinion = false,
  castRank = null,
  liveHp = null,
  liveTempHp = 0,
  onAdjustHp = null,
  onChangeCreature = null,
  onDismiss = null,
  compact = false
}) {
  const [hpInput, setHpInput] = useState("5");

  if (!creature) return null;

  const maxHp = Math.max(1, Number(creature.hp) || 1);
  const currentHp =
    liveHp !== null && liveHp !== undefined
      ? Math.max(0, Math.min(maxHp, Number(liveHp)))
      : maxHp;
  const tempHp = Math.max(0, Number(liveTempHp) || 0);
  const hpPct = Math.max(0, Math.min(100, (currentHp / maxHp) * 100));
  const tempPct = Math.max(0, Math.min(100, (tempHp / maxHp) * 100));

  const displayTraits = [
    ...(creature.rarity && creature.rarity !== "Common" ? [creature.rarity] : []),
    ...(creature.size ? [creature.size] : []),
    ...(creature.traits || [])
  ];

  const ab = creature.abilities || { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };
  const saves = creature.saves || { fort: 0, ref: 0, will: 0 };

  return (
    <div className="space-y-3 rounded-xl border border-slate-700/80 bg-slate-950 p-4 text-slate-100">
      {/* Summoned + Minion Rule Banner & 1-Action Sustain Explanation */}
      {isSummonedMinion && (
        <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                Active Summon{castRank ? ` • Cast at Rank ${castRank}` : ""}
              </span>
              <TraitList traits={["Summoned", "Minion"]} size="xs" />
            </div>
            <div className="flex items-center gap-1.5">
              {onChangeCreature && (
                <button
                  type="button"
                  onClick={onChangeCreature}
                  className="rounded-md border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25"
                >
                  Change Creature
                </button>
              )}
              {onDismiss && (
                <button
                  type="button"
                  onClick={onDismiss}
                  className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/25"
                >
                  Dismiss
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-500/30 bg-slate-950/75 px-3 py-2 text-xs text-slate-200">
            <span className="inline-flex items-center gap-1.5 font-extrabold text-sky-300">
              <span>Sustain</span>
              <ActionGlyph cost="1" />
            </span>
            <span className="text-slate-300">
              Spend <strong>1 Action</strong> on your turn to Sustain the spell and grant this{" "}
              <strong>Minion 2 Actions</strong> (<ActionGlyph cost="2" />). A summoned creature
              can&apos;t use reactions, summon other creatures, or cast spells of equal or higher rank
              than the spell that summoned it.
            </span>
          </div>
        </div>
      )}

      {/* Creature Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-extrabold text-white">{creature.name}</h3>
            <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-extrabold text-amber-200">
              Creature {creature.level}
            </span>
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                creature.system === "FF2E"
                  ? "bg-fuchsia-500/20 text-fuchsia-200"
                  : "bg-sky-500/20 text-sky-300"
              }`}
            >
              {creature.system}
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            {creature.source}
            {creature.family ? ` • Family: ${creature.family}` : ""}
          </div>
        </div>
      </div>

      {/* Creature Traits */}
      {displayTraits.length > 0 && <TraitList traits={displayTraits} size="xs" />}

      {/* Interactive HP Bar (when active summon) */}
      {isSummonedMinion && onAdjustHp && (
        <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-900/75 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono font-extrabold text-white">
              HP {currentHp} / {maxHp}
              {tempHp > 0 && (
                <span className="ml-2 rounded border border-cyan-400/50 bg-cyan-500/20 px-1.5 py-0.5 text-[11px] text-cyan-200">
                  +{tempHp} Temp
                </span>
              )}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="number"
                min={1}
                value={hpInput}
                onChange={(e) => setHpInput(e.target.value)}
                className="w-16 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-white"
              />
              <button
                type="button"
                onClick={() => onAdjustHp("damage", Math.max(1, Number(hpInput) || 1))}
                className="rounded border border-rose-500/40 bg-rose-500/20 px-2 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/30"
              >
                - Dmg
              </button>
              <button
                type="button"
                onClick={() => onAdjustHp("heal", Math.max(1, Number(hpInput) || 1))}
                className="rounded border border-emerald-500/40 bg-emerald-500/20 px-2 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/30"
              >
                + Heal
              </button>
              <button
                type="button"
                onClick={() => onAdjustHp("temp", Math.max(1, Number(hpInput) || 1))}
                className="rounded border border-cyan-500/40 bg-cyan-500/20 px-2 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-500/30"
              >
                + Temp
              </button>
            </div>
          </div>
          <div className="relative h-3.5 w-full overflow-hidden rounded-full border border-slate-700 bg-slate-950">
            <div
              className="h-full bg-rose-600 transition-all"
              style={{ width: `${hpPct}%` }}
            />
            {tempHp > 0 && (
              <div
                className="absolute inset-y-0 left-0 bg-blue-500/85 transition-all"
                style={{ width: `${tempPct}%` }}
              />
            )}
          </div>
        </div>
      )}

      {/* Core Defenses & Combat Bar */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-2 text-center">
          <div className="text-[10px] font-bold uppercase text-slate-400">AC</div>
          <div className="font-mono text-base font-extrabold text-sky-300">
            {creature.ac}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-2 text-center">
          <div className="text-[10px] font-bold uppercase text-slate-400">HP</div>
          <div className="font-mono text-base font-extrabold text-rose-300">
            {creature.hp}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-2 text-center">
          <div className="text-[10px] font-bold uppercase text-slate-400">Fort</div>
          <div className="font-mono text-base font-extrabold text-amber-300">
            {formatSigned(saves.fort)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-2 text-center">
          <div className="text-[10px] font-bold uppercase text-slate-400">Ref</div>
          <div className="font-mono text-base font-extrabold text-amber-300">
            {formatSigned(saves.ref)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-2 text-center">
          <div className="text-[10px] font-bold uppercase text-slate-400">Will</div>
          <div className="font-mono text-base font-extrabold text-amber-300">
            {formatSigned(saves.will)}
          </div>
        </div>
      </div>

      {/* Ability Modifiers */}
      <div className="grid grid-cols-6 gap-1.5 text-center">
        {[
          ["STR", ab.str],
          ["DEX", ab.dex],
          ["CON", ab.con],
          ["INT", ab.int],
          ["WIS", ab.wis],
          ["CHA", ab.cha]
        ].map(([lbl, val]) => (
          <div
            key={lbl}
            className="rounded border border-slate-800 bg-slate-900/50 py-1"
          >
            <div className="text-[9px] font-bold text-slate-400">{lbl}</div>
            <div className="font-mono text-xs font-extrabold text-white">
              {formatSigned(val)}
            </div>
          </div>
        ))}
      </div>

      {/* Senses, Speed, Skills, Languages, Immunities/Weaknesses/Resistances */}
      <div className="space-y-1 text-xs leading-relaxed text-slate-200">
        {creature.perception && (
          <div>
            <strong className="text-white">Perception:</strong> {creature.perception}
          </div>
        )}
        {creature.speed && (
          <div>
            <strong className="text-white">Speed:</strong> {creature.speed}
          </div>
        )}
        {creature.skills && (
          <div>
            <strong className="text-white">Skills:</strong> {creature.skills}
          </div>
        )}
        {creature.languages && (
          <div>
            <strong className="text-white">Languages:</strong> {creature.languages}
          </div>
        )}
        {creature.items && (
          <div>
            <strong className="text-white">Items:</strong> {creature.items}
          </div>
        )}
        {(creature.immunities || creature.weaknesses || creature.resistances) && (
          <div className="flex flex-wrap gap-2 pt-1">
            {creature.immunities && (
              <span className="rounded border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-[11px] text-sky-200">
                <strong>Immunities:</strong> {creature.immunities}
              </span>
            )}
            {creature.resistances && (
              <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-200">
                <strong>Resistances:</strong> {creature.resistances}
              </span>
            )}
            {creature.weaknesses && (
              <span className="rounded border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-[11px] text-rose-200">
                <strong>Weaknesses:</strong> {creature.weaknesses}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Strikes / Attacks */}
      {Array.isArray(creature.attacks) && creature.attacks.length > 0 && (
        <div className="space-y-1.5 border-t border-slate-800 pt-2.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-rose-300">
            Strikes &amp; Attacks
          </div>
          {creature.attacks.map((atk, idx) => (
            <div
              key={idx}
              className="rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-1.5 text-xs text-slate-100"
            >
              <FormattedRulesText text={atk} compact />
            </div>
          ))}
        </div>
      )}

      {/* Special Abilities */}
      {Array.isArray(creature.specialAbilities) &&
        creature.specialAbilities.length > 0 && (
          <div className="space-y-1.5 border-t border-slate-800 pt-2.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              Abilities &amp; Actions
            </div>
            <div className="space-y-1.5">
              {creature.specialAbilities.map((abLine, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-800/80 bg-slate-900/45 px-3 py-2 text-xs text-slate-200"
                >
                  <FormattedRulesText text={abLine} compact />
                </div>
              ))}
            </div>
          </div>
        )}

      {/* Lore & Recall Knowledge (optional, hidden in ultra-compact mode if empty) */}
      {!compact && (creature.description || creature.recallKnowledge) && (
        <div className="space-y-2 border-t border-slate-800 pt-2.5 text-xs text-slate-300">
          {creature.recallKnowledge && (
            <div className="rounded-lg border border-slate-800 bg-slate-900/50 px-3 py-2 text-[11px] text-slate-300 whitespace-pre-line">
              {creature.recallKnowledge}
            </div>
          )}
          {creature.description && (
            <p className="leading-relaxed text-slate-400">{creature.description}</p>
          )}
        </div>
      )}
    </div>
  );
}
