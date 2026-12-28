import React, { useEffect, useMemo, useState } from "react";
import ActionGlyph from "./ActionGlyph";
import TraitList from "./TraitBadge";
import FormattedRulesText from "./FormattedRulesText";
import CreatureStatblockCard from "./CreatureStatblockCard";
import traitsData from "../data/traits.json";
import conditionsData from "../data/conditions.json";
import { fuzzyFilterAndSort } from "../utils/fuzzySearch";
import { loadAllBestiaryCreatures } from "../utils/bestiaryLoader";
import { formatEquipmentStatLines } from "../utils/equipmentFilters";

export default function WikiTab({
  ancestries = [],
  classes = [],
  backgrounds = [],
  archetypes = [],
  limitBreaks = {},
  equipment = {},
  spells = [],
  generalFeats = [],
  skillFeats = []
}) {
  const [systemFilter, setSystemFilter] = useState("ALL"); // "ALL" | "FF2E" | "PF2E" | "SF2E"
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [classFeatClassFilter, setClassFeatClassFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const [visibleLimit, setVisibleLimit] = useState(80);
  const [bestiaryCreatures, setBestiaryCreatures] = useState([]);
  const [bestiaryLoading, setBestiaryLoading] = useState(false);

  useEffect(() => {
    if (categoryFilter !== "Bestiary" || bestiaryCreatures.length > 0) return;
    let active = true;
    setBestiaryLoading(true);
    loadAllBestiaryCreatures().then((list) => {
      if (active) {
        setBestiaryCreatures(list);
        setBestiaryLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [categoryFilter, bestiaryCreatures.length]);

  const classNamesList = useMemo(
    () =>
      classes
        .filter((c) => Array.isArray(c.feats) && c.feats.length > 0)
        .map((c) => c.name)
        .sort((a, b) => a.localeCompare(b)),
    [classes]
  );

  const entries = useMemo(() => {
    const items = [];

    for (const a of ancestries) {
      const tierLabel =
        a.contentTier === "additional" ? "Additional Content" : "Core Ancestry";
      const heritageNames = (a.heritages || []).map((h) => h.name).join(", ");
      const featureText = (a.ancestryFeatures || [])
        .map((f) => `${f.name}: ${f.description}`)
        .join("\n");
      items.push({
        id: `anc-${a.id}`,
        title: a.name,
        category: "Ancestries",
        system: a.system || "FF2E",
        traits: [tierLabel, ...(a.traits || ["Ancestry"])],
        body: [
          a.summary,
          `HP: ${a.hp ?? 8} • Size: ${a.size || "Medium"} • Speed: ${a.speed ?? 25} ft${a.swimSpeed ? ` (Swim ${a.swimSpeed} ft)` : ""} • ${a.heritages?.length || 0} Heritages • ${a.feats?.length || 0} Ancestry Feats`,
          heritageNames ? `Heritages: ${heritageNames}` : null,
          featureText ? `Features:\n${featureText}` : null
        ]
          .filter(Boolean)
          .join("\n\n")
      });

      for (const af of a.feats || []) {
        items.push({
          id: `ancfeat-${a.id}-${af.id || af.name}`,
          title: af.name,
          rankLabel: `Lv ${af.level ?? 1} • ${a.name}`,
          actionCost: af.actionCost,
          category: "Ancestry Feats",
          system: af.system || a.system || "FF2E",
          traits: Array.isArray(af.traits) && af.traits.length > 0 ? af.traits : [a.name],
          body: [
            af.prerequisites ? `Prerequisites: ${af.prerequisites}` : null,
            af.description || "Ancestry feat."
          ]
            .filter(Boolean)
            .join("\n\n")
        });
      }
    }

    for (const c of classes) {
      items.push({
        id: `cls-${c.id}`,
        title: c.name,
        category: "Classes",
        system: c.system || "FF2E",
        traits: ["Class", c.code].filter(Boolean),
        body:
          c.description ||
          `HP per Level: ${c.hpPerLevel ?? 8} • Key Abilities: ${(
            c.keyAttributeOptions || []
          ).join(", ")}`
      });

      for (const cf of c.feats || []) {
        items.push({
          id: `clsfeat-${c.id}-${cf.id || cf.name}`,
          title: cf.name,
          rankLabel: `Lv ${cf.level ?? 1} • ${c.name}`,
          className: c.name,
          actionCost: cf.actionCost,
          category: "Class Feats",
          system: cf.system || c.system || "FF2E",
          traits:
            Array.isArray(cf.traits) && cf.traits.length > 0 ? cf.traits : [c.name],
          body: [
            cf.prerequisites ? `Prerequisites: ${cf.prerequisites}` : null,
            cf.description || "Class feat."
          ]
            .filter(Boolean)
            .join("\n\n")
        });
      }
    }

    for (const b of backgrounds) {
      items.push({
        id: `bg-${b.id}`,
        title: b.name,
        category: "Backgrounds",
        system: b.system || "FF2E",
        traits: ["Background"],
        body: b.description || "Character background."
      });
    }

    for (const arch of archetypes) {
      items.push({
        id: `arch-${arch.id}`,
        title: arch.name,
        category: "Archetypes",
        system: arch.system || "FF2E",
        traits: ["Archetype", arch.type].filter(Boolean),
        body: [
          arch.description || "Archetype dedication and feats.",
          arch.dedicationFeat
            ? `Dedication (Lv ${arch.dedicationFeat.level ?? 2}): ${arch.dedicationFeat.name} — ${arch.feats?.length || 0} follow-up feats`
            : null
        ]
          .filter(Boolean)
          .join("\n\n")
      });

      const allArchFeats = [
        ...(arch.dedicationFeat ? [arch.dedicationFeat] : []),
        ...(arch.feats || [])
      ];
      for (const arf of allArchFeats) {
        items.push({
          id: `archfeat-${arch.id}-${arf.id || arf.name}`,
          title: arf.name,
          rankLabel: `Lv ${arf.level ?? 2} • ${arch.name}`,
          actionCost: arf.actionCost,
          category: "Archetype Feats",
          system: arf.system || arch.system || "FF2E",
          traits:
            Array.isArray(arf.traits) && arf.traits.length > 0
              ? arf.traits
              : ["Archetype", arch.name],
          body: [
            arf.prerequisites ? `Prerequisites: ${arf.prerequisites}` : null,
            arf.description || "Archetype feat."
          ]
            .filter(Boolean)
            .join("\n\n")
        });
      }
    }

    for (const st of limitBreaks.styles || []) {
      items.push({
        id: `lb-style-${st.name}`,
        title: `Limit Break Style: ${st.name}`,
        category: "Limit Breaks",
        system: "FF2E",
        traits: ["Limit Break", "Style"],
        body: st.description || "Limit Break style."
      });
    }

    for (const f of limitBreaks.feats || []) {
      items.push({
        id: `lb-feat-${f.id || f.name}`,
        title: f.name,
        category: "Limit Breaks",
        system: "FF2E",
        traits: ["Limit Break", f.style].filter(Boolean),
        body: f.description || "Limit Break feat."
      });
    }

    for (const gf of generalFeats) {
      items.push({
        id: `gfeat-${gf.id}`,
        title: `${gf.name} (Lv ${gf.level ?? 1})`,
        actionCost: gf.actionCost,
        category: "General Feats",
        system: gf.system || "PF2E",
        traits: gf.traits || ["General"],
        body: [
          gf.prerequisites ? `Prerequisites: ${gf.prerequisites}` : null,
          gf.description,
          gf.source ? `Source: ${gf.source}` : null
        ]
          .filter(Boolean)
          .join("\n\n")
      });
    }

    for (const sf of skillFeats) {
      items.push({
        id: `sfeat-${sf.id}`,
        title: `${sf.name} (Lv ${sf.level ?? 1})`,
        actionCost: sf.actionCost,
        category: "Skill Feats",
        system: sf.system || "PF2E",
        traits: sf.traits || ["General", "Skill"],
        body: [
          sf.prerequisites ? `Prerequisites: ${sf.prerequisites}` : null,
          sf.description,
          sf.source ? `Source: ${sf.source}` : null
        ]
          .filter(Boolean)
          .join("\n\n")
      });
    }

    const eqGroups = [
      ...(equipment.weapons || []).map((w) => ({ ...w, _cat: "Weapon" })),
      ...(equipment.armor || []).map((a) => ({ ...a, _cat: "Armor" })),
      ...(equipment.shields || []).map((s) => ({ ...s, _cat: "Shield" })),
      ...(equipment.consumables || []).map((c) => ({ ...c, _cat: "Consumable" })),
      ...(equipment.magicItems || []).map((mi) => ({
        ...mi,
        _cat: mi.pbSubcategory || "Magic Item"
      })),
      ...(equipment.materia || []).map((m) => ({ ...m, _cat: "Materia" })),
      ...(equipment.stellazio || []).map((st) => ({ ...st, _cat: "Stellazio" })),
      ...(equipment.ammunition || []).map((am) => ({ ...am, _cat: "Ammunition" })),
      ...(equipment.gear || []).map((g) => ({ ...g, _cat: "Gear" }))
    ];
    for (const eq of eqGroups) {
      items.push({
        id: `eq-${eq._cat}-${eq.id || eq.name}`,
        title: eq.name,
        category: "Equipment",
        system: eq.system || "FF2E",
        traits: [eq._cat, ...(eq.traits || [])],
        body: [formatEquipmentStatLines(eq), eq.description]
          .filter(Boolean)
          .join("\n\n")
      });
    }

    for (const sp of spells) {
      const rankLabel = sp.isFocus
        ? `Focus ${sp.rank ?? 1}`
        : sp.rank === 0 || String(sp.rank || "").toLowerCase() === "cantrip"
        ? "Cantrip"
        : `Rank ${sp.rank ?? 1}`;
      const mergedTraits = [];
      const seenTr = new Set();
      for (const t of [...(sp.traditions || []), ...(sp.traits || [])]) {
        const clean = String(t || "").trim();
        if (clean && !seenTr.has(clean.toLowerCase())) {
          seenTr.add(clean.toLowerCase());
          mergedTraits.push(clean);
        }
      }
      items.push({
        id: `sp-${sp.system || "FF2E"}-${sp.id || sp.name}`,
        title: sp.name,
        rankLabel,
        category: "Spells",
        system: sp.system || "FF2E",
        traits: mergedTraits,
        body: sp.description || `Rank ${sp.rank ?? 1} spell.`
      });
    }

    for (const tr of traitsData || []) {
      items.push({
        id: `trait-${tr.id}`,
        title: tr.name,
        category: "Traits",
        system: tr.system || "PF2E",
        traits: ["Trait", tr.system || "PF2E"],
        body: tr.description
      });
    }

    for (const cond of conditionsData || []) {
      items.push({
        id: `cond-${cond.id}`,
        title: cond.name,
        category: "Conditions",
        system: cond.system || "PF2E",
        traits: ["Condition", cond.valued ? "Valued" : "Toggle"],
        body: cond.description || cond.summary
      });
    }

    if (bestiaryCreatures.length > 0) {
      for (const c of bestiaryCreatures) {
        items.push({
          id: `best-${c.id}`,
          title: c.name,
          rankLabel: `Creature ${c.level}`,
          category: "Bestiary",
          system: c.system || "PF2E",
          traits: [c.size, ...(c.traits || [])].filter(Boolean),
          body: `${c.source || ""} ${c.family || ""} ${c.description || ""}`,
          creature: c
        });
      }
    }

    return items;
  }, [
    ancestries,
    classes,
    backgrounds,
    archetypes,
    limitBreaks,
    equipment,
    spells,
    generalFeats,
    skillFeats,
    bestiaryCreatures
  ]);

  const categories = useMemo(() => {
    const set = new Set(["All"]);
    for (const it of entries) set.add(it.category);
    set.add("Bestiary");
    return Array.from(set);
  }, [entries]);

  const filtered = useMemo(() => {
    const base = entries.filter((it) => {
      if (systemFilter !== "ALL" && it.system !== systemFilter) return false;
      // Keep Bestiary creatures out of "All" unless Bestiary tab is explicitly selected so players don't stumble into spoilers
      if (categoryFilter === "All" && it.category === "Bestiary") return false;
      if (categoryFilter !== "All" && it.category !== categoryFilter) return false;
      if (
        categoryFilter === "Class Feats" &&
        classFeatClassFilter !== "ALL" &&
        it.className !== classFeatClassFilter
      ) {
        return false;
      }
      return true;
    });
    const q = searchQuery.trim();
    if (!q) return base;
    return fuzzyFilterAndSort(
      base,
      q,
      (it) => it.title || "",
      (it) => `${it.rankLabel || ""} ${(it.traits || []).join(" ")} ${it.body || ""}`
    );
  }, [entries, systemFilter, categoryFilter, classFeatClassFilter, searchQuery]);

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/90 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-base font-bold text-white">
            Compendium Wiki ({filtered.length.toLocaleString()} entries)
          </h2>
          <p className="text-xs text-slate-400">
            Searchable full reference across FF2E &amp; PF2E ancestries, classes, class feats, archetypes, spells, equipment, traits, conditions, and bestiary.
          </p>
        </div>

        {/* System Filter: ALL / FF2E / PF2E / SF2E */}
        <div className="flex gap-1.5 rounded-lg border border-slate-800 bg-slate-950 p-1">
          {[
            { id: "ALL", label: "All Systems" },
            { id: "FF2E", label: "FF2E" },
            { id: "PF2E", label: "PF2E" },
            { id: "SF2E", label: "SF2E" }
          ].map((sys) => (
            <button
              key={sys.id}
              type="button"
              onClick={() => {
                setSystemFilter(sys.id);
                setVisibleLimit(80);
              }}
              className={`rounded-md px-3 py-1 text-xs font-bold ${
                systemFilter === sys.id
                  ? "bg-amber-500 text-slate-950"
                  : "text-slate-300 hover:bg-slate-800"
              }`}
            >
              {sys.label}
            </button>
          ))}
        </div>
      </div>

      {/* Search & Category Pills */}
      <input
        type="text"
        placeholder="Search by name, class, trait, condition, or full rule description..."
        value={searchQuery}
        onChange={(e) => {
          setSearchQuery(e.target.value);
          setVisibleLimit(80);
        }}
        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
      />

      <div className="flex flex-wrap gap-1.5">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => {
              setCategoryFilter(cat);
              if (cat !== "Class Feats") setClassFeatClassFilter("ALL");
              setVisibleLimit(80);
            }}
            className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
              categoryFilter === cat
                ? "bg-sky-500 text-slate-950"
                : cat === "Bestiary"
                ? "border border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                : "bg-slate-800 text-slate-300"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {categoryFilter === "Class Feats" && classNamesList.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs">
          <span className="font-bold uppercase tracking-wider text-slate-400">
            Filter by Class:
          </span>
          <select
            value={classFeatClassFilter}
            onChange={(e) => {
              setClassFeatClassFilter(e.target.value);
              setVisibleLimit(80);
            }}
            className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white focus:border-sky-400 focus:outline-none"
          >
            <option value="ALL">All Classes ({classNamesList.length})</option>
            {classNamesList.map((cn) => (
              <option key={cn} value={cn}>
                {cn}
              </option>
            ))}
          </select>
        </div>
      )}

      {categoryFilter === "Bestiary" && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">
          <strong>Player Spoiler Notice:</strong> The Bestiary includes full monster stats, weaknesses, and special abilities from FF2E and PF2E.
          {bestiaryLoading ? " Loading PF2E & FF2E creatures..." : ""}
        </div>
      )}

      {/* Entries */}
      <div className="space-y-2">
        {filtered.slice(0, visibleLimit).map((item) => {
          const isOpen = expandedId === item.id;
          return (
            <div
              key={item.id}
              className="rounded-xl border border-slate-800 bg-slate-950 p-3.5"
            >
              <button
                type="button"
                onClick={() => setExpandedId(isOpen ? null : item.id)}
                className="flex w-full items-center justify-between gap-2 text-left"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-white">
                    {item.title}
                  </span>
                  {item.actionCost && item.actionCost !== "passive" && (
                    <ActionGlyph cost={item.actionCost} />
                  )}
                  {item.rankLabel && (
                    <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                      {item.rankLabel}
                    </span>
                  )}
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                    {item.category}
                  </span>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                      item.system === "FF2E"
                        ? "bg-sky-500/20 text-sky-200"
                        : item.system === "SF2E"
                        ? "bg-purple-500/20 text-purple-200"
                        : "bg-red-500/20 text-red-200"
                    }`}
                  >
                    {item.system}
                  </span>
                </div>
                <span className="text-xs text-slate-400">
                  {isOpen ? "Hide" : "Read"}
                </span>
              </button>

              {isOpen && (
                <div className="mt-3 space-y-2 border-t border-slate-800 pt-2.5 text-xs text-slate-300">
                  {item.creature ? (
                    <CreatureStatblockCard creature={item.creature} />
                  ) : (
                    <>
                      {(item.traits || []).length > 0 && (
                        <TraitList traits={item.traits} size="xs" />
                      )}
                      <FormattedRulesText text={item.body} compact />
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {filtered.length > visibleLimit && (
          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={() => setVisibleLimit((n) => n + 80)}
              className="rounded-lg border border-sky-500/50 bg-sky-500/15 px-4 py-2 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
            >
              Load More ({(filtered.length - visibleLimit).toLocaleString()} remaining)
            </button>
          </div>
        )}
      </div>
    </section>
  );
}