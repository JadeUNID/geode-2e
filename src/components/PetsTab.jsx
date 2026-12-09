import React, { useMemo, useState } from "react";
import StatBreakdownModal, { BuffBadge } from "./StatBreakdownModal";
import { hasPetFeat, formatSigned } from "../engine/featEffectsEngine";

const PET_ABILITIES = [
  {
    id: "amphibious",
    name: "Amphibious",
    summary: "Breathes air and water; gains both Land and Swim Speeds equal to its highest speed."
  },
  {
    id: "burrower",
    name: "Burrower",
    summary: "Gains a Burrow Speed of 5 feet to dig Tiny holes."
  },
  {
    id: "climber",
    name: "Climber",
    summary: "Gains a Climb Speed of 25 feet."
  },
  {
    id: "darkvision",
    name: "Darkvision",
    summary: "Gains Darkvision."
  },
  {
    id: "echolocation",
    name: "Echolocation",
    summary: "Uses hearing as a precise sense within 20 feet."
  },
  {
    id: "fast-movement",
    name: "Fast Movement",
    summary: "Increases one of the pet's Speeds from 25 feet to 40 feet."
  },
  {
    id: "flier",
    name: "Flier",
    summary: "Gains a Fly Speed of 25 feet."
  },
  {
    id: "manual-dexterity",
    name: "Manual Dexterity",
    summary: "Can use up to two limbs as hands for manipulate actions."
  },
  {
    id: "scent",
    name: "Scent",
    summary: "Uses scent as an imprecise sense within 30 feet."
  },
  {
    id: "tough",
    name: "Tough",
    summary: "Pet's Max HP increases by +2 per level (7 × level total)."
  }
];

export default function PetsTab({ character, onUpdateCharacter }) {
  const [showPetHpMath, setShowPetHpMath] = useState(false);

  const level = Number(character?.level) || 1;
  const hasPet = useMemo(() => hasPetFeat(character), [character]);

  const petProfile = character?.petProfile || {
    name: "Loyal Pet",
    species: "Chocobo Chick",
    aquatic: false,
    abilities: [],
    currentHP: null,
    notes: ""
  };

  const selectedAbilities = Array.isArray(petProfile.abilities)
    ? petProfile.abilities
    : [];

  const updatePetProfile = (patch) => {
    onUpdateCharacter?.((prev) => ({
      ...prev,
      petProfile: {
        name: "Loyal Pet",
        species: "Chocobo Chick",
        aquatic: false,
        abilities: [],
        currentHP: null,
        notes: "",
        ...(prev.petProfile || {}),
        ...patch
      }
    }));
  };

  const togglePetAbility = (abilityId) => {
    const exists = selectedAbilities.includes(abilityId);
    if (exists) {
      updatePetProfile({
        abilities: selectedAbilities.filter((a) => a !== abilityId)
      });
    } else if (selectedAbilities.length < 2) {
      updatePetProfile({
        abilities: [...selectedAbilities, abilityId]
      });
    }
  };

  const hasTough = selectedAbilities.includes("tough");
  const hasFast = selectedAbilities.includes("fast-movement");
  const hasAmphibious = selectedAbilities.includes("amphibious");
  const hasClimber = selectedAbilities.includes("climber");
  const hasFlier = selectedAbilities.includes("flier");
  const hasBurrower = selectedAbilities.includes("burrower");

  const petMaxHP = (hasTough ? 7 : 5) * level;
  const petHpBreakdown = useMemo(() => {
    const steps = [
      {
        source: "Base Pet HP",
        note: `5 HP × Level ${level}`,
        bonusType: "Base",
        delta: 5 * level,
        displayChange: `+${5 * level}`,
        runningTotal: `${5 * level} HP`
      }
    ];
    if (hasTough) {
      steps.push({
        source: "Tough (Pet Ability)",
        note: `+2 HP × Level ${level}`,
        bonusType: "Feat",
        delta: 2 * level,
        displayChange: `+${2 * level}`,
        runningTotal: `${7 * level} HP`
      });
    }
    return steps;
  }, [level, hasTough]);

  const petSpeeds = useMemo(() => {
    const base = hasFast ? 40 : 25;
    const list = [];
    if (hasAmphibious) {
      list.push(`Land ${base} ft`);
      list.push(`Swim ${base} ft`);
    } else if (petProfile.aquatic) {
      list.push(`Swim ${base} ft (Aquatic)`);
    } else {
      list.push(`Land ${base} ft`);
    }
    if (hasClimber) list.push("Climb 25 ft");
    if (hasFlier) list.push("Fly 25 ft");
    if (hasBurrower) list.push("Burrow 5 ft");
    return list;
  }, [hasFast, hasAmphibious, petProfile.aquatic, hasClimber, hasFlier, hasBurrower]);

  const petSenses = useMemo(() => {
    const senses = ["Low-Light Vision"];
    if (selectedAbilities.includes("darkvision")) senses.push("Darkvision");
    if (selectedAbilities.includes("echolocation")) {
      senses.push("Echolocation (precise 20 ft)");
    }
    if (selectedAbilities.includes("scent")) {
      senses.push("Scent (imprecise 30 ft)");
    }
    return senses;
  }, [selectedAbilities]);

  // Other non-Pet-feat companions (Familiars, Animal Companions, Eidolons, Constructs)
  const otherCompanions = useMemo(() => {
    if (Array.isArray(character?.companions) && character.companions.length > 0) {
      return character.companions;
    }
    const feats = Object.values(character?.selectedFeats || {}).filter(
      (f) => f && typeof f === "object" && String(f.id || "").toLowerCase() !== "pet"
    );
    return feats
      .filter((f) => {
        const text = `${f.name || ""} ${(f.traits || []).join(" ")}`.toLowerCase();
        return (
          text.includes("familiar") ||
          text.includes("companion") ||
          text.includes("eidolon") ||
          text.includes("construct")
        );
      })
      .map((m, idx) => ({
        id: m.id || `comp-${idx}`,
        name: m.name,
        kind: "Companion / Familiar",
        hp: 10 + level * 4,
        ac: 14 + level,
        summary: m.description || "Granted by active feat or class feature."
      }));
  }, [character?.selectedFeats, character?.companions, level]);

  if (!hasPet && otherCompanions.length === 0) {
    return (
      <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/90 p-5">
        <h2 className="text-base font-bold text-white">Pets & Companions</h2>
        <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs leading-relaxed text-slate-300">
          <p>
            Animal Companions, Eidolons, Constructs, Familiars, and Pets are
            gained from feats and class features.
          </p>
          <p className="mt-2 text-amber-300/90">
            Tip: Select the <strong>Pet</strong> General Feat (Level 1) in a
            General Feat slot to unlock and customize your Loyal Pet here!
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-5 rounded-xl border border-slate-800 bg-slate-900/90 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-base font-bold text-white">Pets & Companions</h2>
          <p className="text-xs text-slate-400">
            Active Level {level} • Minions gain 2 actions when you Command an Animal
          </p>
        </div>
        {hasPet && <BuffBadge label="General Feat: Pet" type="feat" />}
      </div>

      {/* Loyal Pet Sheet (from Pet General Feat) */}
      {hasPet && (
        <div className="space-y-4 rounded-xl border border-emerald-500/40 bg-slate-950 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400">
                  Pet Name
                </label>
                <input
                  type="text"
                  value={petProfile.name || ""}
                  onChange={(e) => updatePetProfile({ name: e.target.value })}
                  className="mt-0.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm font-bold text-amber-300 focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400">
                  Animal Type
                </label>
                <input
                  type="text"
                  value={petProfile.species || ""}
                  onChange={(e) => updatePetProfile({ species: e.target.value })}
                  placeholder="Cat, Owl, Chocobo Chick..."
                  className="mt-0.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-bold text-sky-300">
                Tiny • Minion • Lv {level}
              </span>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200">
                <input
                  type="checkbox"
                  checked={Boolean(petProfile.aquatic)}
                  onChange={(e) =>
                    updatePetProfile({ aquatic: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-950 text-sky-400"
                />
                <span>Aquatic</span>
              </label>
            </div>
          </div>

          {/* Core Pet Stat Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => setShowPetHpMath(true)}
              title="Click to view Pet Max HP breakdown"
              className={`group rounded-lg border p-3 text-left transition ${
                hasTough
                  ? "border-emerald-500/50 bg-emerald-500/10 hover:border-emerald-400"
                  : "border-slate-800 bg-slate-900/70 hover:border-amber-400/70"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase text-slate-400">
                  Max HP
                </span>
                <span className="text-[9px] font-bold uppercase text-amber-400/80 opacity-0 transition group-hover:opacity-100">
                  Math
                </span>
              </div>
              <div
                className={`mt-1 font-mono text-xl font-extrabold ${
                  hasTough ? "text-emerald-300" : "text-white"
                }`}
              >
                {petMaxHP}
              </div>
              {hasTough && (
                <div className="mt-1">
                  <BuffBadge label="Tough (+2/Lv)" type="feat" />
                </div>
              )}
            </button>

            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                AC & Saves
              </div>
              <div className="mt-1 text-xs font-bold text-sky-300">
                Uses Master&apos;s AC & Saves
              </div>
              <div className="mt-0.5 text-[10px] text-slate-400">
                Before circumstance/status mods
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Perc / Acrob / Stealth
              </div>
              <div className="mt-1 font-mono text-xl font-extrabold text-amber-300">
                {formatSigned(3 + level)}
              </div>
              <div className="text-[10px] text-slate-400">3 + Level ({level})</div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Other Skills
              </div>
              <div className="mt-1 font-mono text-xl font-extrabold text-slate-100">
                {formatSigned(level)}
              </div>
              <div className="text-[10px] text-slate-400">Equal to Level</div>
            </div>
          </div>

          {/* Speeds & Senses */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-xs">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Speeds
              </div>
              <div className="mt-1 font-semibold text-white">
                {petSpeeds.join(" • ")}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-xs">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                Senses
              </div>
              <div className="mt-1 font-semibold text-white">
                {petSenses.join(" • ")}
              </div>
            </div>
          </div>

          {/* Pet Abilities Picker (Choose 2) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                Pet Abilities ({selectedAbilities.length} / 2 Selected)
              </span>
              <span className="text-[11px] text-slate-400">
                Select up to 2 abilities for your pet
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {PET_ABILITIES.map((ab) => {
                const picked = selectedAbilities.includes(ab.id);
                const disabled = !picked && selectedAbilities.length >= 2;
                return (
                  <button
                    key={ab.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => togglePetAbility(ab.id)}
                    className={`rounded-lg border p-2.5 text-left transition ${
                      picked
                        ? "border-emerald-400 bg-emerald-500/15"
                        : disabled
                        ? "cursor-not-allowed border-slate-800 bg-slate-900/40 opacity-45"
                        : "border-slate-800 bg-slate-900/70 hover:border-slate-600"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">
                        {ab.name}
                      </span>
                      {picked && (
                        <span className="rounded bg-emerald-500/30 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                      {ab.summary}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Other Companions / Familiars */}
      {otherCompanions.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {otherCompanions.map((pet) => (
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
      )}

      <StatBreakdownModal
        isOpen={showPetHpMath}
        onClose={() => setShowPetHpMath(false)}
        title={`${petProfile.name || "Pet"} Max HP`}
        subtitle={`Active Level ${level} Pet HP Breakdown`}
        breakdown={petHpBreakdown}
        finalLabel="Final Pet Max HP"
        finalValue={`${petMaxHP} HP`}
      />
    </section>
  );
}