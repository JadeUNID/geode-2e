import React, { useMemo, useState } from "react";
import { ATTRIBUTE_KEYS } from "../engine/statsEngine";
import StatBreakdownModal, { BuffBadge } from "./StatBreakdownModal";
import {
  computeSpeedStats,
  computeSpellcastingProficiencies
} from "../engine/featEffectsEngine";

export const FF2E_LANGUAGE_CATEGORIES = {
  common: [
    {
      id: "aetherkin",
      label: "Aetherkin",
      description: "Language of Familiars"
    },
    {
      id: "auri",
      label: "Auri",
      description: "Language of the Au Ra"
    },
    {
      id: "common",
      label: "Common",
      variants: ["Common", "Eorzean"],
      description: "Common Tongue (Common and Eorzean are mechanically the same)."
    },
    {
      id: "elezen",
      label: "Elezen",
      description: "Language of the Elezen"
    },
    {
      id: "garlean",
      label: "Garlean",
      description: "Language of the Garlean"
    },
    {
      id: "hingan",
      label: "Hingan",
      description: "Language of Hingashi Nation"
    },
    {
      id: "lalafell",
      label: "Lalafell",
      description: "Language of the Lalafell"
    },
    {
      id: "miqote",
      label: "Miqo'te",
      description: "Language of the Miqo'te"
    },
    {
      id: "roegadyn",
      label: "Roegadyn",
      description: "Language of the Roegadyn"
    },
    {
      id: "ronso",
      label: "Ronso",
      description: "Language of the Hrothgar"
    }
  ].sort((a, b) => a.label.localeCompare(b.label)),
  uncommon: [
    {
      id: "aquan",
      label: "Aquan",
      description: "Language of the Wavekin"
    },
    {
      id: "bangaa",
      label: "Bangaa",
      description: "Language of the Bangaa"
    },
    {
      id: "burmecian",
      label: "Burmecian",
      description: "Language of the Burmecian"
    },
    {
      id: "chocobo",
      label: "Chocobo",
      description: "Language of the Chocobo"
    },
    {
      id: "goblin",
      label: "Goblin",
      description: "Language of the Goblin"
    },
    {
      id: "ixal",
      label: "Ixal",
      description: "Language of the Ixal"
    },
    {
      id: "lupin",
      label: "Lupin",
      description: "Language of the Lupin"
    },
    {
      id: "moogle",
      label: "Moogle",
      description: "Language of the Moogle"
    },
    {
      id: "namazu",
      label: "Namazu",
      description: "Language of the Namazu"
    },
    {
      id: "nimblekin",
      label: "Nimblekin",
      description: "Language of the Nimblekin"
    },
    {
      id: "proudkin",
      label: "Proudkin",
      description: "Language of the Proudkin"
    },
    {
      id: "sahagin",
      label: "Sahagin",
      description: "Language of the Sahagin"
    },
    {
      id: "vanu-vanu",
      label: "Vanu Vanu",
      description: "Language of the Vanu Vanu"
    },
    {
      id: "vieran",
      label: "Vieran",
      description: "Language of the Viera"
    }
  ].sort((a, b) => a.label.localeCompare(b.label)),
  rare: [
    {
      id: "android",
      label: "Android",
      description: "Language of the Android"
    },
    {
      id: "dragonspeak",
      label: "Dragonspeak",
      description: "Language of the Dragons"
    },
    {
      id: "dwarven",
      label: "Dwarven",
      description: "Language of the Dwarves"
    },
    {
      id: "fae",
      label: "Fae",
      description: "Language of the Fae"
    },
    {
      id: "loporrit",
      label: "Loporrit",
      description: "Language of the Lopporit"
    },
    {
      id: "lynian",
      label: "Lynian",
      description: "Language of the Lynian"
    },
    {
      id: "nu-mou",
      label: "Nu Mou",
      description: "Language of the Nu Mou"
    },
    {
      id: "qu",
      label: "Qu",
      description: "Language of the Qu"
    },
    {
      id: "yeti",
      label: "Yeti",
      description: "Language of the Yeti"
    }
  ].sort((a, b) => a.label.localeCompare(b.label))
};

export const FF2E_LANGUAGES = [
  ...FF2E_LANGUAGE_CATEGORIES.common,
  ...FF2E_LANGUAGE_CATEGORIES.uncommon,
  ...FF2E_LANGUAGE_CATEGORIES.rare
];

const COMMON_VARIANTS = new Set(["Common", "Eorzean"]);

function normalizeSelectedLanguages(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return ["Common"];
  return raw.map((entry) => (entry === "Common / Eorzean" ? "Common" : entry));
}

function hasFleetFeat(character = {}) {
  const activeLevel = Number(character?.level) || 1;
  return Object.entries(character?.selectedFeats || {}).some(([slotKey, entry]) => {
    if (!entry || typeof entry !== "object") return false;
    const match = String(slotKey).match(/lvl-(\d+)/i);
    const reqLevel = entry.level ?? (match ? Number(match[1]) : 1);
    if (reqLevel > activeLevel) return false;
    const id = String(entry.id || "").trim().toLowerCase();
    const name = String(entry.name || "").trim().toLowerCase();
    return id === "fleet" || name === "fleet";
  });
}

export default function AboutTab({
  character = {},
  onUpdateCharacter = () => {},
  mods = {},
  partialBoosts = {},
  ancestry,
  heritage,
  background,
  classObj,
  subclass,
  speedStats: speedStatsProp = null
}) {
  const [showLangPicker, setShowLangPicker] = useState(false);
  const [showSpeedMath, setShowSpeedMath] = useState(false);
  const [langSearch, setLangSearch] = useState("");
  const [openMenus, setOpenMenus] = useState({
    common: true,
    uncommon: true,
    rare: true
  });

  const selectedLanguages = normalizeSelectedLanguages(character?.languages);
  const heroPoints = character?.heroPoints ?? 1;

  const intMod = mods?.INT ?? 0;
  const maxLanguages = 1 + Math.max(0, intMod);

  const speedStats = useMemo(
    () => speedStatsProp || computeSpeedStats(character, ancestry),
    [speedStatsProp, character, ancestry]
  );
  const computedSpeed = speedStats.totalSpeed;

  // Compute live Class DC (10 + Key Attribute Mod + Class DC Proficiency) for ALL classes (martial & caster)
  const classDcInfo = useMemo(() => {
    const profs = computeSpellcastingProficiencies(character, classObj);
    const keyOpts = Array.isArray(classObj?.keyAttributeOptions)
      ? classObj.keyAttributeOptions
      : [];
    let keyAttr =
      character?.keyAttribute && keyOpts.includes(character.keyAttribute)
        ? character.keyAttribute
        : keyOpts[0] || null;
    if (!keyAttr && keyOpts.length === 0) {
      // Pick highest modifier if no class chosen yet
      keyAttr = ATTRIBUTE_KEYS.reduce(
        (best, k) => ((mods?.[k] ?? 0) > (mods?.[best] ?? -99) ? k : best),
        "STR"
      );
    } else if (keyOpts.length > 1 && !character?.keyAttribute) {
      keyAttr = keyOpts.reduce(
        (best, k) => ((mods?.[k] ?? 0) > (mods?.[best] ?? -99) ? k : best),
        keyOpts[0]
      );
    }
    const keyMod = Number(mods?.[keyAttr]) || 0;
    const profBonus = profs.classDC.effectiveProfBonus;
    return {
      total: 10 + keyMod + profBonus,
      keyAttr,
      keyMod,
      rankNum: profs.classDC.effectiveRankNum,
      rankCode: profs.classDC.effectiveRankCode,
      rankLabel: profs.classDC.effectiveRankLabel,
      source: profs.classDC.source
    };
  }, [character, classObj, mods]);

  const activeCommonEntry = selectedLanguages.find((entry) =>
    COMMON_VARIANTS.has(entry)
  );
  const currentCommonDisplay = activeCommonEntry || "Common";

  const toggleMenu = (key) => {
    setOpenMenus((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleLanguage = (langObj) => {
    onUpdateCharacter((prev) => {
      const current = normalizeSelectedLanguages(prev.languages);

      if (langObj.id === "common") {
        const existingIndex = current.findIndex((item) =>
          COMMON_VARIANTS.has(item)
        );
        if (existingIndex >= 0) {
          const next = current.filter((_, idx) => idx !== existingIndex);
          return { ...prev, languages: next };
        }
        if (current.length >= maxLanguages) return prev;
        return { ...prev, languages: [...current, "Common"] };
      }

      const exists = current.includes(langObj.label);
      if (exists) {
        return { ...prev, languages: current.filter((l) => l !== langObj.label) };
      }
      if (current.length >= maxLanguages) {
        return prev;
      }
      return { ...prev, languages: [...current, langObj.label] };
    });
  };

  const handleSetCommonVariant = (variant) => {
    onUpdateCharacter((prev) => {
      const current = normalizeSelectedLanguages(prev.languages);
      const existingIndex = current.findIndex((item) =>
        COMMON_VARIANTS.has(item)
      );
      if (existingIndex >= 0) {
        const next = [...current];
        next[existingIndex] = variant;
        return { ...prev, languages: next };
      }
      if (current.length >= maxLanguages) return prev;
      return { ...prev, languages: [...current, variant] };
    });
  };

  const filteredCategories = useMemo(() => {
    const q = langSearch.trim().toLowerCase();
    const filterList = (list) => {
      if (!q) return list;
      return list.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          (item.variants || []).some((v) => v.toLowerCase().includes(q))
      );
    };
    return {
      common: filterList(FF2E_LANGUAGE_CATEGORIES.common),
      uncommon: filterList(FF2E_LANGUAGE_CATEGORIES.uncommon),
      rare: filterList(FF2E_LANGUAGE_CATEGORIES.rare)
    };
  }, [langSearch]);

  const handlePortraitChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onUpdateCharacter((prev) => ({ ...prev, portraitUrl: reader.result }));
      }
    };
    reader.readAsDataURL(file);
  };

  const raritySections = [
    { key: "common", title: "Common Languages", items: filteredCategories.common },
    { key: "uncommon", title: "Uncommon", items: filteredCategories.uncommon },
    { key: "rare", title: "Rare", items: filteredCategories.rare }
  ];

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/90 p-5">
      {/* Top Level Banner + Portrait */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
        <div className="space-y-3 md:col-span-9">
          <div className="rounded-xl border border-slate-700 bg-slate-950 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Active Character Level
                </div>
                <div className="mt-1 flex items-center gap-3">
                  <span className="font-mono text-3xl font-extrabold text-white">
                    Level {character.level}
                  </span>
                  <select
                    aria-label="Active Character Level"
                    value={character.level}
                    onChange={(e) => {
                      const nextLevel = Number(e.target.value);
                      onUpdateCharacter((prev) => ({ ...prev, level: nextLevel }));
                    }}
                    className="rounded-lg border border-amber-500/50 bg-slate-900 px-3 py-1.5 font-mono text-sm font-bold text-amber-300 focus:border-amber-400 focus:outline-none"
                  >
                    {Array.from({ length: 20 }, (_, i) => i + 1).map((lvl) => (
                      <option key={lvl} value={lvl}>
                        Level {lvl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <p className="max-w-sm text-xs text-slate-400">
                Planned choices on the <strong>Build</strong> tab stay saved ahead of time,
                but only take effect in sheet math once your active level reaches them here.
              </p>
            </div>
          </div>

          {/* Hero Points & Class DC */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm">
              <span className="font-semibold text-slate-300">Hero Points</span>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3].map((pip) => {
                  const filled = pip <= heroPoints;
                  return (
                    <button
                      key={pip}
                      type="button"
                      onClick={() =>
                        onUpdateCharacter((prev) => ({
                          ...prev,
                          heroPoints: prev.heroPoints === pip ? pip - 1 : pip
                        }))
                      }
                      className={`h-6 w-6 rounded-full border text-xs font-bold transition ${
                        filled
                          ? "border-amber-400 bg-amber-500 text-slate-950"
                          : "border-slate-700 bg-slate-900 text-slate-500 hover:border-slate-500"
                      }`}
                      title={`Set Hero Points to ${pip}`}
                    >
                      ✦
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm"
              title={`Class DC = 10 + ${classDcInfo.keyAttr} (${classDcInfo.keyMod >= 0 ? `+${classDcInfo.keyMod}` : classDcInfo.keyMod}) + ${classDcInfo.rankLabel} (${classDcInfo.source})`}
            >
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  {classObj?.name ? `${classObj.name} Class DC` : "Class DC"}
                </div>
                <div className="mt-1 flex items-center gap-1">
                  {[
                    { code: "T", rank: 1 },
                    { code: "E", rank: 2 },
                    { code: "M", rank: 3 },
                    { code: "L", rank: 4 }
                  ].map((circle) => {
                    const active = classDcInfo.rankNum >= circle.rank;
                    return (
                      <span
                        key={circle.code}
                        className={`flex h-4 w-4 items-center justify-center rounded-full font-mono text-[9px] font-extrabold ${
                          active
                            ? "bg-orange-500 text-white"
                            : "border border-slate-700 bg-slate-950 text-slate-500"
                        }`}
                      >
                        {circle.code}
                      </span>
                    );
                  })}
                  <span className="ml-1 text-[10px] text-slate-400">
                    {classDcInfo.rankLabel} ({classDcInfo.keyAttr}{" "}
                    {classDcInfo.keyMod >= 0 ? `+${classDcInfo.keyMod}` : classDcInfo.keyMod})
                  </span>
                </div>
              </div>
              <span className="font-mono text-2xl font-extrabold text-amber-300">
                {classDcInfo.total}
              </span>
            </div>
          </div>
        </div>

        {/* Portrait Box */}
        <div className="flex flex-col items-center justify-between rounded-xl border border-slate-800 bg-slate-950 p-3 md:col-span-3">
          {character.portraitUrl ? (
            <img
              src={character.portraitUrl}
              alt={`${character.name} portrait`}
              className="h-32 w-full rounded-lg object-cover"
            />
          ) : (
            <div className="flex h-32 w-full items-center justify-center rounded-lg border border-dashed border-slate-700 bg-slate-900/70 text-xs font-semibold text-slate-400">
              No Portrait
            </div>
          )}
          <label className="mt-2 w-full cursor-pointer rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-center text-xs font-semibold text-slate-200 hover:border-amber-400">
            Upload Portrait
            <input
              type="file"
              accept="image/*"
              onChange={handlePortraitChange}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Summary & Modifiers Strip */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-950/90 p-4 sm:grid-cols-3">
        <div>
          <div className="text-[11px] font-bold uppercase text-slate-400">
            Ancestry & Heritage
          </div>
          <div className="mt-0.5 text-sm font-bold text-white">
            {ancestry?.name || "—"} {heritage?.name ? `• ${heritage.name}` : ""}
          </div>
        </div>
        <div>
          <div className="text-[11px] font-bold uppercase text-slate-400">
            Class & Specialization
          </div>
          <div className="mt-0.5 text-sm font-bold text-amber-300">
            {classObj?.name || "—"} {subclass?.name ? `(${subclass.name})` : ""}
          </div>
        </div>
        <div>
          <div className="text-[11px] font-bold uppercase text-slate-400">
            Background, Size, & Speed
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm font-bold text-sky-300">
            <span>
              {background?.name || "—"} • {ancestry?.size || "Medium"} •
            </span>
            <button
              type="button"
              onClick={() => setShowSpeedMath(true)}
              title="Click to view Speed math breakdown"
              className="group inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition hover:bg-slate-800"
            >
              <span
                className={
                  speedStats.activeBadges.length > 0
                    ? "text-emerald-300"
                    : "text-sky-300"
                }
              >
                {computedSpeed} ft.
              </span>
              <span className="text-[9px] font-bold uppercase text-amber-400/80 opacity-0 transition group-hover:opacity-100">
                Math
              </span>
            </button>
            {speedStats.activeBadges.map((b, i) => (
              <BuffBadge key={i} label={b.label} type={b.type} />
            ))}
          </div>
        </div>
      </div>

      {/* Six Ability Modifiers */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-6">
        {ATTRIBUTE_KEYS.map((attr) => {
          const mod = mods[attr] ?? 0;
          const isPartial = Boolean(partialBoosts?.[attr]);
          return (
            <div
              key={attr}
              title={
                isPartial
                  ? `${attr} has a partial boost (1 more boost needed to increase to +${mod + 1})`
                  : undefined
              }
              className={`rounded-lg border p-2.5 text-center ${
                isPartial
                  ? "border-emerald-500/40 bg-emerald-950/20"
                  : "border-slate-800 bg-slate-950"
              }`}
            >
              <div className="text-xs font-bold text-slate-400">{attr}</div>
              <div className="inline-flex items-center justify-center gap-0.5 font-mono text-lg font-extrabold text-amber-300">
                <span>{mod >= 0 ? `+${mod}` : mod}</span>
                {isPartial && (
                  <span className="text-xs font-black text-emerald-400">↑</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bio Fields: Gender, Deity, Age */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="rounded-xl border border-slate-800 bg-slate-950 p-3">
          <div className="text-xs font-semibold text-slate-400">Gender</div>
          <input
            type="text"
            placeholder="Not set"
            value={character.gender || ""}
            onChange={(e) =>
              onUpdateCharacter((prev) => ({ ...prev, gender: e.target.value }))
            }
            className="mt-1 w-full bg-transparent text-sm font-semibold text-white placeholder-slate-500 focus:outline-none"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-950 p-3">
          <div className="text-xs font-semibold text-slate-400">Deity</div>
          <input
            type="text"
            placeholder="Not set"
            value={character.deity || ""}
            onChange={(e) =>
              onUpdateCharacter((prev) => ({ ...prev, deity: e.target.value }))
            }
            className="mt-1 w-full bg-transparent text-sm font-semibold text-white placeholder-slate-500 focus:outline-none"
          />
        </label>

        <label className="rounded-xl border border-slate-800 bg-slate-950 p-3">
          <div className="text-xs font-semibold text-slate-400">Age</div>
          <input
            type="text"
            placeholder="Not set"
            value={character.age || ""}
            onChange={(e) =>
              onUpdateCharacter((prev) => ({ ...prev, age: e.target.value }))
            }
            className="mt-1 w-full bg-transparent text-sm font-semibold text-white placeholder-slate-500 focus:outline-none"
          />
        </label>
      </div>

      {/* FF2E Languages */}
      <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
              FF2E Languages ({selectedLanguages.length}/{maxLanguages} • 1 base +{" "}
              {Math.max(0, intMod)} INT)
            </div>
            <div className="mt-1 text-sm font-semibold text-white">
              {selectedLanguages.length > 0
                ? selectedLanguages.join(", ")
                : "None selected"}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowLangPicker((prev) => !prev)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:border-amber-400"
          >
            {showLangPicker ? "Done" : "Select Languages"}
          </button>
        </div>

        {showLangPicker && (
          <div className="mt-3 space-y-3 border-t border-slate-800 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
              <div>
                <span className="font-bold text-amber-200">Common Tongue:</span>{" "}
                <span className="text-slate-300">
                  Pick Common or Eorzean (mechanically identical, 1 slot).
                </span>
              </div>
              <div className="flex gap-1.5">
                {["Common", "Eorzean"].map((variant) => {
                  const isSelected =
                    Boolean(activeCommonEntry) &&
                    currentCommonDisplay === variant;
                  return (
                    <button
                      key={variant}
                      type="button"
                      onClick={() => handleSetCommonVariant(variant)}
                      className={`rounded border px-2.5 py-1 font-semibold transition ${
                        isSelected
                          ? "border-amber-400 bg-amber-500 text-slate-950"
                          : "border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-400"
                      }`}
                    >
                      {variant}
                    </button>
                  );
                })}
              </div>
            </div>

            <input
              type="text"
              placeholder="Search languages or peoples (e.g., Al Bhed, Ronso, Moogle)..."
              value={langSearch}
              onChange={(e) => setLangSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
            />

            <div className="space-y-2.5">
              {raritySections.map((section) => {
                const isOpen = !!openMenus[section.key];
                return (
                  <div
                    key={section.key}
                    className="rounded-lg border border-slate-800 bg-slate-900/60"
                  >
                    <button
                      type="button"
                      onClick={() => toggleMenu(section.key)}
                      aria-expanded={isOpen}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-extrabold uppercase tracking-wider text-amber-300 hover:bg-slate-800/60"
                    >
                      <span>
                        {section.title} ({section.items.length})
                      </span>
                      <span className="font-mono text-slate-300">
                        {isOpen ? "▾" : "▸"}
                      </span>
                    </button>

                    {isOpen && (
                      <div className="grid grid-cols-1 gap-2 border-t border-slate-800 p-2.5 sm:grid-cols-2">
                        {section.items.length === 0 ? (
                          <div className="col-span-2 py-2 text-center text-xs text-slate-500">
                            No matching languages in {section.title}.
                          </div>
                        ) : (
                          section.items.map((langObj) => {
                            const isCommon = langObj.id === "common";
                            const active = isCommon
                              ? Boolean(activeCommonEntry)
                              : selectedLanguages.includes(langObj.label);
                            const atLimit =
                              !active && selectedLanguages.length >= maxLanguages;
                            const displayName = isCommon
                              ? currentCommonDisplay
                              : langObj.label;

                            return (
                              <button
                                key={langObj.id}
                                type="button"
                                disabled={atLimit}
                                onClick={() => toggleLanguage(langObj)}
                                className={`flex flex-col items-start rounded-lg border p-2.5 text-left transition ${
                                  active
                                    ? "border-amber-400 bg-amber-500/15 text-amber-100"
                                    : atLimit
                                    ? "cursor-not-allowed border-slate-800/80 bg-slate-900/40 text-slate-600"
                                    : "border-slate-800 bg-slate-950 text-slate-200 hover:border-slate-600"
                                }`}
                              >
                                <div className="flex w-full items-center justify-between gap-2 text-xs font-bold">
                                  <span>{displayName}</span>
                                  <span>{active ? "✓" : ""}</span>
                                </div>
                                <span className="mt-0.5 text-[11px] text-slate-400">
                                  {langObj.description}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <StatBreakdownModal
        isOpen={showSpeedMath}
        onClose={() => setShowSpeedMath(false)}
        title="Movement Speed"
        subtitle={`Active Level ${character.level || 1} Speed Breakdown`}
        breakdown={speedStats.breakdown}
        finalLabel="Final Speed"
        finalValue={`${speedStats.totalSpeed} ft`}
      />
    </section>
  );
}