import React, { useMemo, useState } from "react";
import conditionsData from "../data/conditions.json";
import runesData from "../data/runes.json";
import { computeConditionPenalties } from "./DefenseTab";
import ReaperCombatBar from "./ReaperCombatBar";
import ThaumaturgeEnochianBar from "./ThaumaturgeEnochianBar";
import { getAllOwnedFeatNamesLower } from "../engine/conjurerMechanics";
import {
  computeWeaponProficiencies,
  getWeaponProficiencyForWeapon,
  formatSigned
} from "../engine/featEffectsEngine";

/**
 * CombatModeBar.jsx
 * ---------------------------------------------------------------------------
 * Toggleable sticky Combat HUD bar displayed across all tabs when Combat Mode
 * is active, giving instant access to HP (custom Damage / Heal / Temp HP),
 * Pinned Weapon (Attack / MAP / Damage), AC + Raise Shield, Hero Points,
 * Focus Points, Saves/Perception, and Active Conditions.
 * ---------------------------------------------------------------------------
 */
export default function CombatModeBar({
  character,
  onUpdateCharacter,
  mods = {},
  activeClass = null,
  subclass = null,
  catalogWeapons = [],
  maxHP = 10,
  acTotal = 10,
  saves = { fort: 0, ref: 0, will: 0 },
  perceptionTotal = 0,
  initiativeTotal = 0,
  focusPoolStats = { hasFocusSystem: false, maxFocusPoints: 0 },
  onOpenOffense,
  onClose
}) {
  const [quickCondId, setQuickCondId] = useState("");
  const [hpInputMode, setHpInputMode] = useState(null); // "damage" | "heal" | "temp" | null
  const [hpInputValue, setHpInputValue] = useState("");

  const level = Number(character?.level) || 1;
  const currentHP = character?.currentHP ?? maxHP;
  const tempHP = Number(character?.tempHP) || 0;
  const heroPoints = character?.heroPoints ?? 1;
  const conditions = Array.isArray(character?.conditions) ? character.conditions : [];
  const shieldRaised = Boolean(character?.shieldRaised);

  const maxFP = focusPoolStats?.maxFocusPoints || 0;
  const currentFP = Math.min(
    maxFP,
    Math.max(
      0,
      character?.focusPoints !== undefined && character?.focusPoints !== null
        ? Number(character.focusPoints)
        : maxFP
    )
  );

  // Resolve pinned weapon stats cleanly (matching OffenseTab math)
  const pinnedWeaponStats = useMemo(() => {
    const pinnedUid = character?.pinnedWeaponUid;
    if (!pinnedUid) return null;
    const list =
      Array.isArray(character?.weapons) && character.weapons.length > 0
        ? character.weapons
        : catalogWeapons.slice(0, 2).map((w, idx) => ({
            ...w,
            uid: w.uid || `${w.id}-${idx}`
          }));
    const wep = list.find((w) => (w.uid || w.id) === pinnedUid);
    if (!wep) return null;

    const weaponProfs = computeWeaponProficiencies(character, activeClass);
    const condPenalties = computeConditionPenalties(conditions);
    const rawUp = wep.upgrades || {};
    const upgradeMode = rawUp.upgradeMode || "pf2e";
    const resolvedPotencyId =
      rawUp.potencyId ||
      (wep.runeId === "potency-1" || wep.runeId === "potency-1-striking"
        ? "weapon-potency-1"
        : "none");
    const resolvedStrikingId =
      rawUp.strikingId ||
      (wep.runeId === "striking-1" || wep.runeId === "potency-1-striking"
        ? "striking"
        : "none");

    const potencyList =
      upgradeMode === "materia"
        ? runesData.weaponMateriaPotency || runesData.weaponPotency
        : runesData.weaponPotency;
    const strikingList =
      upgradeMode === "materia"
        ? runesData.weaponMateriaStriking || runesData.weaponStriking
        : runesData.weaponStriking;
    const potencyObj =
      potencyList.find((r) => r.id === resolvedPotencyId) || potencyList[0];
    const strikingObj =
      strikingList.find((r) => r.id === resolvedStrikingId) || strikingList[0];
    const propRuneObjs =
      upgradeMode === "pf2e"
        ? (rawUp.propertyRuneIds || [])
            .map((rid) => runesData.weaponPropertyRunes.find((r) => r.id === rid))
            .filter(Boolean)
        : [];

    const traits = Array.isArray(wep.traits) ? wep.traits : [];
    const traitsLower = traits.map((t) => String(t).toLowerCase());
    const isAgile = traitsLower.some((t) => t.includes("agile"));
    const isFinesseOrRanged =
      traitsLower.some((t) => t.includes("finesse")) ||
      String(wep.range || "").toLowerCase().includes("ft");
    const abilityMod =
      isFinesseOrRanged && (mods.DEX ?? 0) > (mods.STR ?? 0)
        ? mods.DEX ?? 0
        : mods.STR ?? 0;

    const resolvedWepProf = getWeaponProficiencyForWeapon(wep, weaponProfs);
    const profRankNum = resolvedWepProf.rankNum;
    const profBonus = profRankNum > 0 ? profRankNum * 2 + level : 0;
    const totalAttack =
      abilityMod + profBonus + (potencyObj?.attackBonus || 0) - condPenalties.attackPenalty;

    let baseDie = String(wep.damageDie || wep.damage || "1d6").trim();
    if (wep.twoHands) {
      const thTrait = traits.find((t) => /two[-\s]?hand/i.test(String(t)));
      const thMatch = String(wep.twoHandDie || thTrait || "").match(/\b(d\d+)\b/i);
      if (thMatch && /(\d*)d\d+/i.test(baseDie)) {
        baseDie = baseDie.replace(/(\d*)d\d+/i, (_, cnt) => `${cnt || "1"}${thMatch[1].toLowerCase()}`);
      }
    }
    const extraDice = Number(strikingObj?.extraDice) || 0;
    const dmgDice =
      extraDice > 0 && /^(\d*)d(\d+)$/i.test(baseDie)
        ? baseDie.replace(/^(\d*)d(\d+)$/i, (_, cnt, sz) => `${(Number(cnt) || 1) + extraDice}d${sz}`)
        : baseDie;
    const flatDmg = Math.max(0, abilityMod) - condPenalties.damagePenalty;
    const dmgStr = `${dmgDice}${flatDmg > 0 ? `+${flatDmg}` : flatDmg < 0 ? `${flatDmg}` : ""}`;
    const propExtras = propRuneObjs.map((r) => r.extraDamage).filter(Boolean);

    return {
      name: wep.name,
      attack: totalAttack,
      map2: totalAttack - (isAgile ? 4 : 5),
      map3: totalAttack - (isAgile ? 8 : 10),
      isAgile,
      damage: dmgStr,
      damageType: wep.damageType || "",
      propExtras,
      usingTwoHands: Boolean(wep.twoHands)
    };
  }, [character, activeClass, catalogWeapons, conditions, level, mods]);

  const applyHpInput = (e) => {
    if (e) e.preventDefault();
    const raw = Number(hpInputValue);
    if (Number.isNaN(raw) || raw < 0) {
      setHpInputMode(null);
      setHpInputValue("");
      return;
    }
    const amt = Math.floor(raw);
    onUpdateCharacter?.((prev) => {
      const cur = prev.currentHP ?? maxHP;
      const curTemp = Number(prev.tempHP) || 0;
      if (hpInputMode === "damage") {
        if (amt <= 0) return prev;
        const absorbed = Math.min(curTemp, amt);
        const rem = amt - absorbed;
        return {
          ...prev,
          tempHP: curTemp - absorbed,
          currentHP: Math.max(0, cur - rem)
        };
      }
      if (hpInputMode === "heal") {
        if (amt <= 0) return prev;
        return {
          ...prev,
          currentHP: Math.min(maxHP, cur + amt)
        };
      }
      if (hpInputMode === "temp") {
        return {
          ...prev,
          tempHP: amt
        };
      }
      return prev;
    });
    setHpInputMode(null);
    setHpInputValue("");
  };

  const addQuickCondition = (condId) => {
    if (!condId) return;
    const def = conditionsData.find((c) => c.id === condId);
    if (!def) return;
    onUpdateCharacter?.((prev) => {
      const list = Array.isArray(prev.conditions) ? prev.conditions : [];
      if (list.some((c) => c.id === def.id)) return prev;
      return {
        ...prev,
        conditions: [
          ...list,
          { id: def.id, name: def.name, value: def.valued ? 1 : null }
        ]
      };
    });
    setQuickCondId("");
  };

  const stepCondition = (condId, delta) => {
    onUpdateCharacter?.((prev) => ({
      ...prev,
      conditions: (prev.conditions || [])
        .map((c) =>
          c.id === condId ? { ...c, value: Math.max(0, (Number(c.value) || 1) + delta) } : c
        )
        .filter((c) => c.value === null || c.value > 0)
    }));
  };

  const removeCondition = (condId) => {
    onUpdateCharacter?.((prev) => ({
      ...prev,
      conditions: (prev.conditions || []).filter((c) => c.id !== condId)
    }));
  };

  const hpPct = maxHP > 0 ? Math.max(0, Math.min(100, (currentHP / maxHP) * 100)) : 0;
  const tempPct = maxHP > 0 && tempHP > 0 ? Math.max(0, Math.min(100, (tempHP / maxHP) * 100)) : 0;

  return (
    <div className="sticky top-2 z-30 rounded-2xl border border-rose-500/45 bg-slate-950/95 p-3.5 shadow-2xl backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* HP Block with Custom Damage / Heal / Temp HP Entry */}
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2">
          <div>
            <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-rose-300">
              <span>HP</span>
              {tempHP > 0 && (
                <span className="rounded bg-sky-500/20 px-1.5 py-0.2 font-mono text-sky-200">
                  +{tempHP} Temp
                </span>
              )}
            </div>
            <div className="font-mono text-base font-extrabold text-white">
              {currentHP} <span className="text-xs text-slate-400">/ {maxHP}</span>
            </div>
            <div
              className="relative mt-1 h-2 w-28 overflow-hidden rounded-full bg-slate-800"
              title={
                tempHP > 0
                  ? `HP: ${currentHP}/${maxHP} • Temp HP: +${tempHP}`
                  : `HP: ${currentHP}/${maxHP}`
              }
            >
              <div
                className={`absolute inset-y-0 left-0 transition-all ${
                  hpPct <= 25
                    ? "bg-rose-500"
                    : hpPct <= 50
                    ? "bg-amber-400"
                    : "bg-emerald-400"
                }`}
                style={{ width: `${hpPct}%` }}
              />
              {tempPct > 0 && (
                <div
                  className="absolute inset-y-0 left-0 bg-sky-400/90 transition-all"
                  style={{
                    width: `${Math.min(100, tempPct)}%`
                  }}
                />
              )}
            </div>
          </div>

          {hpInputMode ? (
            <form onSubmit={applyHpInput} className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                autoFocus
                value={hpInputValue}
                onChange={(e) => setHpInputValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setHpInputMode(null);
                    setHpInputValue("");
                  }
                }}
                placeholder={
                  hpInputMode === "damage"
                    ? "Dmg..."
                    : hpInputMode === "heal"
                    ? "Heal..."
                    : "Temp..."
                }
                aria-label={`Enter ${hpInputMode} amount`}
                className="w-20 rounded-lg border border-amber-400 bg-slate-950 px-2 py-1 font-mono text-xs font-bold text-white focus:outline-none"
              />
              <button
                type="submit"
                className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold text-slate-950 ${
                  hpInputMode === "damage"
                    ? "bg-rose-400 hover:bg-rose-300"
                    : hpInputMode === "heal"
                    ? "bg-emerald-400 hover:bg-emerald-300"
                    : "bg-sky-400 hover:bg-sky-300"
                }`}
              >
                Apply
              </button>
              <button
                type="button"
                onClick={() => {
                  setHpInputMode(null);
                  setHpInputValue("");
                }}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] font-bold text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </form>
          ) : (
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setHpInputMode("damage");
                  setHpInputValue("");
                }}
                className="rounded-lg border border-rose-500/45 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-200 transition hover:bg-rose-500/25"
              >
                Damage
              </button>
              <button
                type="button"
                onClick={() => {
                  setHpInputMode("heal");
                  setHpInputValue("");
                }}
                className="rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200 transition hover:bg-emerald-500/25"
              >
                Heal
              </button>
              <button
                type="button"
                onClick={() => {
                  setHpInputMode("temp");
                  setHpInputValue(tempHP > 0 ? String(tempHP) : "");
                }}
                className="rounded-lg border border-sky-500/45 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-200 transition hover:bg-sky-500/25"
              >
                Temp HP
              </button>
            </div>
          )}
        </div>

        {/* Pinned Weapon Panel (fills HUD space with primary attack roll & damage) */}
        {pinnedWeaponStats ? (
          <button
            type="button"
            onClick={onOpenOffense}
            title="Click to manage weapons on Offense tab"
            className="flex flex-1 min-w-[200px] max-w-sm items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-slate-900/90 px-3 py-2 text-left transition hover:border-amber-400"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                <span>⚔ Pinned Weapon</span>
                {pinnedWeaponStats.usingTwoHands && (
                  <span className="rounded bg-amber-500/20 px-1 text-[9px] text-amber-200">
                    2H
                  </span>
                )}
              </div>
              <div className="truncate text-xs font-bold text-white">
                {pinnedWeaponStats.name}
              </div>
              <div className="truncate font-mono text-[11px] text-emerald-300">
                {pinnedWeaponStats.damage} {pinnedWeaponStats.damageType}
                {pinnedWeaponStats.propExtras.length > 0
                  ? ` + ${pinnedWeaponStats.propExtras.join(" + ")}`
                  : ""}
              </div>
            </div>
            <div className="shrink-0 text-right font-mono">
              <div className="text-sm font-extrabold text-amber-300">
                {formatSigned(pinnedWeaponStats.attack)}
              </div>
              <div className="text-[10px] text-slate-400">
                {formatSigned(pinnedWeaponStats.map2)} / {formatSigned(pinnedWeaponStats.map3)}
              </div>
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenOffense}
            className="flex items-center gap-2 rounded-xl border border-dashed border-slate-700 bg-slate-900/60 px-3 py-2 text-left text-[11px] text-slate-400 transition hover:border-amber-400/60 hover:text-amber-200"
          >
            <span>⚔</span>
            <span>Pin a weapon in Offense tab</span>
          </button>
        )}

        {/* AC + Raise Shield Toggle */}
        <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2">
          <div>
            <div className="text-[10px] font-bold uppercase text-slate-400">AC</div>
            <div className="font-mono text-lg font-extrabold text-sky-300">
              {acTotal}
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateCharacter?.((prev) => ({
                ...prev,
                shieldRaised: !prev.shieldRaised
              }))
            }
            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
              shieldRaised
                ? "border-sky-400 bg-sky-500/25 text-sky-100"
                : "border-slate-700 bg-slate-950 text-slate-300 hover:border-sky-400"
            }`}
          >
            {shieldRaised ? "Shield Raised ✓" : "Raise Shield"}
          </button>
        </div>

        {/* Saves & Perception/Init */}
        <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2 font-mono text-xs">
          <div className="text-center">
            <div className="text-[9px] font-bold uppercase text-slate-400">Fort</div>
            <div className="font-extrabold text-white">{formatSigned(saves.fort)}</div>
          </div>
          <div className="text-center">
            <div className="text-[9px] font-bold uppercase text-slate-400">Ref</div>
            <div className="font-extrabold text-white">{formatSigned(saves.ref)}</div>
          </div>
          <div className="text-center">
            <div className="text-[9px] font-bold uppercase text-slate-400">Will</div>
            <div className="font-extrabold text-white">{formatSigned(saves.will)}</div>
          </div>
          <div className="h-6 w-px bg-slate-800" />
          <div className="text-center">
            <div className="text-[9px] font-bold uppercase text-slate-400">Perc</div>
            <div className="font-extrabold text-amber-300">
              {formatSigned(perceptionTotal)}
            </div>
          </div>
          <div className="text-center">
            <div className="text-[9px] font-bold uppercase text-slate-400">Init</div>
            <div className="font-extrabold text-cyan-300">
              {formatSigned(initiativeTotal)}
            </div>
          </div>
        </div>

        {/* Hero Points & Focus Points */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2">
            <span className="text-[10px] font-bold uppercase text-slate-400">Hero</span>
            {[1, 2, 3].map((pip) => (
              <button
                key={pip}
                type="button"
                onClick={() =>
                  onUpdateCharacter?.((prev) => ({
                    ...prev,
                    heroPoints: prev.heroPoints === pip ? pip - 1 : pip
                  }))
                }
                className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold ${
                  pip <= heroPoints
                    ? "border-amber-400 bg-amber-500 text-slate-950"
                    : "border-slate-700 bg-slate-950 text-slate-600"
                }`}
              >
                ✦
              </button>
            ))}
          </div>

          {focusPoolStats?.hasFocusSystem && maxFP > 0 && (
            <div className="flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2">
              <span className="text-[10px] font-bold uppercase text-amber-300">FP</span>
              {Array.from({ length: maxFP }).map((_, idx) => {
                const filled = idx < currentFP;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      onUpdateCharacter?.((prev) => ({
                        ...prev,
                        focusPoints:
                          filled && idx + 1 === currentFP ? idx : idx + 1
                      }))
                    }
                    className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold ${
                      filled
                        ? "border-amber-400 bg-amber-500 text-slate-950"
                        : "border-slate-700 bg-slate-950 text-slate-600"
                    }`}
                  >
                    ✦
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-slate-300 hover:border-rose-400 hover:text-white"
            title="Exit Combat Mode"
          >
            ✕ Exit Combat
          </button>
        </div>
      </div>

      {/* Reaper Combat State Strip (Hunter's Shroud | Avatar Called | Enshrouded Lv 11+) */}
      {String(activeClass?.id || character?.classId || "").toLowerCase() === "reaper" && (
        <div className="mt-2.5 border-t border-slate-800/80 pt-2.5">
          <ReaperCombatBar
            character={character}
            activeClass={activeClass}
            subclass={subclass}
            onUpdateCharacter={(patch) =>
              onUpdateCharacter?.((prev) =>
                typeof patch === "function" ? patch(prev) : { ...prev, ...patch }
              )
            }
            compact
          />
        </div>
      )}

      {/* Thaumaturge Enochian State Strip (Ready | Active 3/6 rds | Recovery Stupefied 1) */}
      {String(activeClass?.id || character?.classId || "").toLowerCase() === "thaumaturge" && (
        <div className="mt-2.5 border-t border-slate-800/80 pt-2.5">
          <ThaumaturgeEnochianBar
            character={character}
            activeClass={activeClass}
            mods={mods}
            onUpdateCharacter={onUpdateCharacter}
            compact
          />
        </div>
      )}

      {/* Conjurer Quick Strip (Blood Lily 0-3 & Eternal Blessing Aura) */}
      {(() => {
        const owned = getAllOwnedFeatNamesLower(character, activeClass, subclass);
        const hasBloodLily =
          owned.has("afflatus solace") ||
          owned.has("afflatus misery") ||
          owned.has("afflatus rapture");
        const hasEternalBlessing = owned.has("eternal blessing");
        if (!hasBloodLily && !hasEternalBlessing) return null;
        const lilies = Math.max(0, Math.min(3, Number(character?.lilyPoints) || 0));
        const dismissed = Boolean(character?.eternalBlessingDismissed);
        return (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-2.5 text-[11px]">
            {hasBloodLily && (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/30 px-2.5 py-1">
                <span className="font-extrabold uppercase tracking-wider text-rose-300">
                  Blood Lily
                </span>
                {[1, 2, 3].map((idx) => {
                  const filled = idx <= lilies;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        onUpdateCharacter?.((prev) => ({
                          ...prev,
                          lilyPoints: filled && idx === lilies ? idx - 1 : idx
                        }))
                      }
                      className={`flex h-4 w-4 items-center justify-center rounded-full border text-[10px] font-bold transition ${
                        filled
                          ? "border-rose-300 bg-rose-500 text-white"
                          : "border-slate-600 bg-slate-900 text-slate-500 hover:border-rose-400"
                      }`}
                    >
                      ❀
                    </button>
                  );
                })}
                <span className="font-mono font-bold text-rose-200">{lilies}/3</span>
              </div>
            )}
            {hasEternalBlessing && (
              <button
                type="button"
                onClick={() =>
                  onUpdateCharacter?.((prev) => ({
                    ...prev,
                    eternalBlessingDismissed: !prev.eternalBlessingDismissed
                  }))
                }
                title="Click to toggle Eternal Blessing 15-ft Bless aura"
                className={`rounded-lg border px-2.5 py-1 font-bold transition ${
                  dismissed
                    ? "border-slate-700 bg-slate-900 text-slate-400"
                    : "border-amber-500/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                }`}
              >
                ✦ Eternal Blessing (15 ft): {dismissed ? "Dismissed" : "+1 Attack Active"}
              </button>
            )}
          </div>
        );
      })()}

      {/* Quick Conditions Strip */}
      <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-2.5">
        <select
          value={quickCondId}
          onChange={(e) => addQuickCondition(e.target.value)}
          aria-label="Quick add condition"
          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-200 focus:border-amber-400 focus:outline-none"
        >
          <option value="">+ Add Condition...</option>
          {conditionsData.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        {conditions.length === 0 ? (
          <span className="text-[11px] text-slate-500">No active conditions</span>
        ) : (
          conditions.map((cond) => {
            const def = conditionsData.find((d) => d.id === cond.id);
            return (
              <div
                key={cond.id}
                className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/30 px-2 py-0.5 text-[11px]"
              >
                <span className="font-bold text-rose-200">
                  {cond.name}
                  {def?.valued ? ` ${cond.value ?? 1}` : ""}
                </span>
                {def?.valued && (
                  <>
                    <button
                      type="button"
                      onClick={() => stepCondition(cond.id, -1)}
                      className="rounded bg-slate-800 px-1 font-mono text-slate-200"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      onClick={() => stepCondition(cond.id, 1)}
                      className="rounded bg-slate-800 px-1 font-mono text-slate-200"
                    >
                      +
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => removeCondition(cond.id)}
                  className="font-bold text-rose-400 hover:text-rose-200"
                >
                  ×
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
