/**
 * SheetOffenseTab.jsx
 * ---------------------------------------------------------------------------
 * Displays live offense (weapons & 1H/2H grip switching) and defense/AC
 * status (including Raised Shield circumstance bonus and AC math breakdown).
 *
 * Key learning concepts demonstrated here:
 * 1. Derived calculations from props/state: `computeArmorClass` and
 *    `computeWeaponProfile` run from current `character`, `mods`, and grip
 *    selections so displayed numbers never drift out of sync.
 * 2. Itemized breakdowns: rendering `acResult.breakdown` lets players see
 *    every modifier contributing to AC (including when a shield is raised).
 * ---------------------------------------------------------------------------
 */

import React, { useMemo, useState } from "react";
import { computeArmorClass } from "../engine/statsEngine";
import { computeWeaponProfile } from "../engine/weaponEngine";

export default function SheetOffenseTab({
  character,
  mods = {},
  weapons = [],
  equippedArmor = null,
  equippedShield = null,
  onToggleShieldRaised,
  onSelectWeaponGrip
}) {
  const level = character?.level ?? 1;

  // Track active grip ("1H" or "2H") per weapon id in local UI state
  // (or fall back to character.weaponGrips if passed from parent state).
  const [localGrips, setLocalGrips] = useState({});

  const getGripForWeapon = (weapon) => {
    return (
      character?.weaponGrips?.[weapon.id] ||
      localGrips[weapon.id] ||
      weapon.defaultGrip ||
      "1H"
    );
  };

  const handleGripChange = (weapon, nextGrip) => {
    setLocalGrips((prev) => ({ ...prev, [weapon.id]: nextGrip }));
    onSelectWeaponGrip?.(weapon.id, nextGrip);
  };

  // Compute AC and full itemized breakdown (updates live when shield is raised)
  const acResult = useMemo(
    () => computeArmorClass(character || {}, mods, equippedArmor, equippedShield),
    [character, mods, equippedArmor, equippedShield]
  );

  // Compute live attack & damage profiles for each carried/equipped weapon
  const weaponProfiles = useMemo(() => {
    return weapons.map((weapon) => {
      const grip = getGripForWeapon(weapon);
      const profRank = character?.weaponProficiencies?.[weapon.category || "martial"] || "T";
      return {
        weapon,
        grip,
        profile: computeWeaponProfile(weapon, grip, mods, level, profRank)
      };
    });
  }, [weapons, character, mods, level, localGrips]);

  const isShieldRaised = Boolean(character?.shieldRaised);

  return (
    <div className="space-y-6 text-slate-100">
      {/* Armor Class & Shield Raise Panel */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-bold text-white">Armor Class & Shield</h2>
            <p className="text-xs text-slate-400">
              Toggle Raise Shield to apply circumstance AC bonus and inspect the math.
            </p>
          </div>

          <div className="flex items-center gap-4">
            {equippedShield && (
              <button
                type="button"
                onClick={() => onToggleShieldRaised?.(!isShieldRaised)}
                className={`rounded-lg border px-3.5 py-2 text-xs font-bold transition ${
                  isShieldRaised
                    ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                    : "border-slate-700 bg-slate-800 text-slate-200 hover:border-amber-400"
                }`}
              >
                {isShieldRaised
                  ? `Shield Raised (+${equippedShield.acBonus ?? 2} AC)`
                  : `Raise Shield (+${equippedShield.acBonus ?? 2} AC)`}
              </button>
            )}

            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-center">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                AC
              </div>
              <div className="font-mono text-2xl font-extrabold text-white">
                {acResult.totalAC}
              </div>
            </div>
          </div>
        </div>

        {/* Itemized AC Breakdown */}
        <div className="mt-3 flex flex-wrap gap-2">
          {acResult.breakdown.map((part, idx) => (
            <span
              key={`${part.label}-${idx}`}
              className="rounded-md border border-slate-800 bg-slate-950/80 px-2.5 py-1 text-xs text-slate-300"
            >
              {part.label}:{" "}
              <strong className="font-mono text-amber-300">
                {part.value >= 0 ? `+${part.value}` : part.value}
              </strong>
            </span>
          ))}
        </div>

        {/* Equipped Shield Stats */}
        {equippedShield && (
          <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-300 flex flex-wrap gap-4">
            <span>
              <strong>Shield:</strong> {equippedShield.name}
            </span>
            <span>
              <strong>Hardness:</strong> {equippedShield.hardness ?? 5}
            </span>
            <span>
              <strong>HP:</strong> {equippedShield.hp ?? 20} (BT {equippedShield.breakThreshold ?? 10})
            </span>
          </div>
        )}
      </section>

      {/* Weapons & 1H / 2H Grip Switching */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-white">Weapons & Grip</h2>
          <span className="text-xs text-slate-400">
            Switch 1H / 2H to update damage dice & traits
          </span>
        </div>

        {weaponProfiles.length === 0 ? (
          <p className="text-sm text-slate-400">No weapons equipped yet.</p>
        ) : (
          <div className="space-y-3">
            {weaponProfiles.map(({ weapon, grip, profile }) => {
              const supportsTwoHand =
                Boolean(weapon.twoHandDie) ||
                (weapon.traits || []).some((t) => /^two-hand-d\d+$/i.test(t)) ||
                weapon.hands === 2;

              return (
                <div
                  key={weapon.id}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-white">{weapon.name}</h3>
                      <p className="text-xs text-slate-400">
                        Uses {profile.abilityUsed} • {profile.handsUsed} Hand(s)
                      </p>
                    </div>

                    {/* 1H / 2H Grip Toggle */}
                    <div className="flex items-center gap-1.5">
                      {["1H", "2H"].map((mode) => {
                        const disabled = mode === "2H" && !supportsTwoHand;
                        const active = grip === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            disabled={disabled}
                            onClick={() => handleGripChange(weapon, mode)}
                            className={`rounded-md border px-2.5 py-1 font-mono text-xs font-semibold transition ${
                              active
                                ? "border-amber-400 bg-amber-500 text-slate-950"
                                : disabled
                                ? "border-slate-800 bg-slate-900 text-slate-600 cursor-not-allowed"
                                : "border-slate-700 bg-slate-800 text-slate-200 hover:border-slate-500"
                            }`}
                          >
                            {mode}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Attack & Damage Summary */}
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 text-xs">
                    <div className="rounded border border-slate-800 bg-slate-900 px-2.5 py-1.5">
                      <span className="text-slate-400">Attack: </span>
                      <strong className="font-mono text-emerald-300">
                        {profile.attackBonus >= 0
                          ? `+${profile.attackBonus}`
                          : profile.attackBonus}
                      </strong>
                    </div>
                    <div className="rounded border border-slate-800 bg-slate-900 px-2.5 py-1.5">
                      <span className="text-slate-400">Damage: </span>
                      <strong className="font-mono text-amber-300">
                        {profile.damageNotation}
                        {profile.flatDamageBonus >= 0
                          ? ` + ${profile.flatDamageBonus}`
                          : ` - ${Math.abs(profile.flatDamageBonus)}`}{" "}
                        {profile.damageType}
                      </strong>
                    </div>
                    <div className="col-span-2 sm:col-span-1 rounded border border-slate-800 bg-slate-900 px-2.5 py-1.5 truncate">
                      <span className="text-slate-400">Traits: </span>
                      <span className="text-sky-300">
                        {(profile.traits || []).join(", ") || "None"}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}