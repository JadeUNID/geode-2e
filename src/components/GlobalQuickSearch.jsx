import React, { useEffect, useMemo, useRef, useState } from "react";
import ActionGlyph from "./ActionGlyph";
import TraitList from "./TraitBadge";
import FormattedRulesText from "./FormattedRulesText";
import CreatureStatblockCard from "./CreatureStatblockCard";
import conditionsData from "../data/conditions.json";
import traitsData from "../data/traits.json";
import archetypesData from "../data/archetypes.json";
import { fuzzyScoreText } from "../utils/fuzzySearch";
import { loadAllBestiaryCreatures } from "../utils/bestiaryLoader";
import { formatEquipmentStatLines } from "../utils/equipmentFilters";

const BASE_CATEGORIES = [
  "All",
  "Spells",
  "Feats",
  "Archetypes",
  "Equipment",
  "Conditions",
  "Traits",
  "Classes",
  "Ancestries",
  "Backgrounds"
];

/**
 * GlobalQuickSearch.jsx
 * ---------------------------------------------------------------------------
 * Instant Ctrl+K / ⌘+K search modal across the entire FF2E + PF2E rules
 * compendium (Spells, Feats, Archetypes & Dedications, Equipment, Conditions,
 * Traits, Classes & Subclasses, Ancestries & Heritages, Backgrounds — plus
 * the full FF2E & PF2E Bestiary ONLY when in DM Mode).
 * ---------------------------------------------------------------------------
 */
export default function GlobalQuickSearch({
  isOpen,
  onClose,
  spells = [],
  generalFeats = [],
  skillFeats = [],
  classes = [],
  ancestries = [],
  backgrounds = [],
  archetypes = null,
  equipment = {},
  includeBestiary = false
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [selectedItem, setSelectedItem] = useState(null);
  const [bestiaryCreatures, setBestiaryCreatures] = useState([]);
  const inputRef = useRef(null);

  const visibleCategories = useMemo(
    () => (includeBestiary ? [...BASE_CATEGORIES, "Bestiary"] : BASE_CATEGORIES),
    [includeBestiary]
  );

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!includeBestiary || !isOpen || bestiaryCreatures.length > 0) return;
    let active = true;
    loadAllBestiaryCreatures().then((list) => {
      if (active) setBestiaryCreatures(list);
    });
    return () => {
      active = false;
    };
  }, [includeBestiary, isOpen, bestiaryCreatures.length]);

  const effectiveArchetypes = Array.isArray(archetypes) ? archetypes : archetypesData;

  // Build flat searchable index once (mirrors the entire Wiki compendium!)
  const index = useMemo(() => {
    const rows = [];
    const seenSpellIds = new Set();
    for (const s of spells || []) {
      const spKey = `${s.system || "FF2E"}::${s.id || s.name}`;
      if (seenSpellIds.has(spKey)) continue;
      seenSpellIds.add(spKey);
      const combinedTraits = [];
      const seenT = new Set();
      for (const t of [...(s.traditions || []), ...(s.traits || [])]) {
        const clean = String(t || "").trim();
        if (clean && !seenT.has(clean.toLowerCase())) {
          seenT.add(clean.toLowerCase());
          combinedTraits.push(clean);
        }
      }
      const rankLabel = s.isFocus
        ? `Focus ${s.rank ?? 1}${s.className ? ` • ${s.className}` : ""}`
        : s.rank === 0 || String(s.rank || "").toLowerCase() === "cantrip"
        ? "Cantrip"
        : `Rank ${s.rank ?? 1}`;
      rows.push({
        id: `sp-${spKey}`,
        category: "Spells",
        name: s.name,
        subtitle: `${rankLabel} • ${s.system || "FF2E"}`,
        actionCost: s.actionCost,
        traits: combinedTraits,
        description: s.description || ""
      });
    }
    for (const f of generalFeats || []) {
      rows.push({
        id: `gf-${f.id}`,
        category: "Feats",
        name: f.name,
        subtitle: `General Feat • Lv ${f.level ?? 1}`,
        actionCost: f.actionCost,
        traits: f.traits || [],
        description: f.description || ""
      });
    }
    for (const f of skillFeats || []) {
      rows.push({
        id: `sf-${f.id}`,
        category: "Feats",
        name: f.name,
        subtitle: `Skill Feat (${f.system || "PF2E"}) • Lv ${f.level ?? 1}`,
        actionCost: f.actionCost,
        traits: f.traits || [],
        description: f.description || ""
      });
    }
    for (const arch of effectiveArchetypes || []) {
      rows.push({
        id: `arch-${arch.id}`,
        category: "Archetypes",
        name: arch.name,
        subtitle: `${arch.type || "Archetype"} • ${(arch.feats || []).length + (arch.dedicationFeat ? 1 : 0)} Feats`,
        traits: [arch.type || "Archetype", "FF2E"],
        description:
          arch.description ||
          arch.dedicationFeat?.description ||
          `${arch.name} (${arch.type || "Archetype"})`
      });
      if (arch.dedicationFeat) {
        const d = arch.dedicationFeat;
        rows.push({
          id: `arch-ded-${arch.id}-${d.id || d.name}`,
          category: "Archetypes",
          name: d.name,
          subtitle: `${arch.name} Dedication • Lv ${d.level ?? 2}${d.prerequisites ? ` • Prereq: ${d.prerequisites}` : ""}`,
          actionCost: d.actionCost,
          traits: Array.from(new Set([...(d.traits || []), "Dedication", arch.name])),
          description: d.description || ""
        });
      }
      for (const af of arch.feats || []) {
        rows.push({
          id: `arch-ft-${arch.id}-${af.id || af.name}`,
          category: "Feats",
          name: af.name,
          subtitle: `${arch.name} Archetype Feat • Lv ${af.level ?? 2}`,
          actionCost: af.actionCost,
          traits: Array.from(new Set([...(af.traits || []), "Archetype", arch.name])),
          description: af.description || ""
        });
      }
    }
    for (const c of classes || []) {
      rows.push({
        id: `cls-${c.id}`,
        category: "Classes",
        name: c.name,
        subtitle: `Class • ${c.hpPerLevel ?? 8} HP/Lv`,
        traits: [c.rarity || "Common"],
        description: c.fullFlavor || c.summary || ""
      });
      for (const sc of c.subclasses || []) {
        rows.push({
          id: `sub-${c.id}-${sc.id}`,
          category: "Classes",
          name: sc.name,
          subtitle: `${c.name} ${c.subclassLabel || "Subclass"}`,
          traits: Array.from(new Set([...(sc.traits || []), c.name])),
          description: sc.description || sc.summary || ""
        });
      }
      for (const gf of c.grantedFeatures || []) {
        rows.push({
          id: `cf-feat-${c.id}-l${gf.level ?? 1}-${gf.name}`,
          category: "Classes",
          name: gf.name,
          subtitle: `${c.name} Feature • Lv ${gf.level ?? 1}`,
          actionCost: gf.actionCost,
          traits: gf.traits || [c.name],
          description: gf.description || ""
        });
      }
      for (const cf of c.feats || []) {
        rows.push({
          id: `cf-${c.id}-${cf.id}`,
          category: "Feats",
          name: cf.name,
          subtitle: `${c.name} Feat • Lv ${cf.level ?? 1}`,
          actionCost: cf.actionCost,
          traits: cf.traits || [c.name],
          description: cf.description || ""
        });
      }
    }
    for (const a of ancestries || []) {
      rows.push({
        id: `anc-${a.id}`,
        category: "Ancestries",
        name: a.name,
        subtitle: `Ancestry • HP ${a.hp ?? 8} • Speed ${a.speed ?? 25} ft`,
        traits: a.traits || [],
        description: a.summary || ""
      });
      for (const h of a.heritages || []) {
        rows.push({
          id: `her-${a.id}-${h.id}`,
          category: "Ancestries",
          name: h.name,
          subtitle: `${a.name} Heritage`,
          traits: [a.name, "Heritage"],
          description: h.description || ""
        });
      }
      for (const af of a.feats || []) {
        rows.push({
          id: `af-${a.id}-${af.id}`,
          category: "Feats",
          name: af.name,
          subtitle: `${a.name} Ancestry Feat • Lv ${af.level ?? 1}`,
          actionCost: af.actionCost,
          traits: af.traits || [a.name],
          description: af.description || ""
        });
      }
    }
    for (const b of backgrounds || []) {
      rows.push({
        id: `bg-${b.id}`,
        category: "Backgrounds",
        name: b.name,
        subtitle: `Background • ${(b.boostOptions || []).join("/")} + Free${b.grantedFeat ? ` • ${b.grantedFeat}` : ""}`,
        traits: [b.rarity || "Common", b.system || "PF2E"],
        description: b.description || ""
      });
    }
    for (const cond of conditionsData || []) {
      rows.push({
        id: `cond-${cond.id}`,
        category: "Conditions",
        name: cond.name,
        subtitle: cond.valued ? "Status Condition (Valued)" : "Status Condition",
        traits: ["Condition"],
        description: cond.description || cond.summary || ""
      });
    }
    for (const tr of traitsData || []) {
      rows.push({
        id: `tr-${tr.id}`,
        category: "Traits",
        name: tr.name,
        subtitle: `Trait (${tr.system || "PF2E"})`,
        traits: [tr.name],
        description: tr.description || ""
      });
    }
    for (const sec of Object.values(equipment || {})) {
      if (!Array.isArray(sec)) continue;
      for (const it of sec) {
        const statBlock = formatEquipmentStatLines(it);
        rows.push({
          id: `eq-${it.pbSubcategory || "item"}-${it.id}`,
          category: "Equipment",
          name: it.name,
          subtitle: `${it.pbSubcategory || it.category || "Equipment"} • Lv ${it.level ?? 0} • ${it.priceGil ?? 0} Gil`,
          traits: it.traits || [],
          description: [statBlock, it.description].filter(Boolean).join("\n\n")
        });
      }
    }
    if (includeBestiary && Array.isArray(bestiaryCreatures)) {
      for (const c of bestiaryCreatures) {
        rows.push({
          id: `best-${c.id}`,
          category: "Bestiary",
          name: c.name,
          subtitle: `Creature ${c.level} • ${c.system} • AC ${c.ac} • HP ${c.hp}`,
          traits: [c.size, ...(c.traits || [])].filter(Boolean),
          description: c.description || "",
          creature: c
        });
      }
    }
    return rows;
  }, [
    spells,
    generalFeats,
    skillFeats,
    effectiveArchetypes,
    classes,
    ancestries,
    backgrounds,
    equipment,
    includeBestiary,
    bestiaryCreatures
  ]);

  const results = useMemo(() => {
    const q = query.trim();
    if (!q) {
      const out = [];
      for (const item of index) {
        if (category !== "All" && item.category !== category) continue;
        out.push(item);
        if (out.length >= 40) break;
      }
      return out;
    }

    const scored = [];
    for (let i = 0; i < index.length; i += 1) {
      const item = index[i];
      if (category !== "All" && item.category !== category) continue;
      const secondary = `${item.subtitle || ""} ${(item.traits || []).join(" ")}`;
      const score = fuzzyScoreText(q, item.name, secondary);
      if (score > 0) {
        scored.push({ item, score });
      }
    }
    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return String(a.item.name || "").localeCompare(String(b.item.name || ""));
    });
    return scored.slice(0, 60).map((s) => s.item);
  }, [index, query, category]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[84vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
      >
        {/* Search Input Header */}
        <div className="flex shrink-0 items-center gap-3 border-b border-slate-800 bg-slate-950 px-5 py-3.5">
          <span className="text-amber-400 font-bold text-sm">⌕</span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedItem(null);
            }}
            placeholder="Quick Search everything (spells, feats, items, conditions, traits, backgrounds)..."
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
          />
          <kbd className="hidden rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-400 sm:inline">
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-bold text-slate-300 hover:border-amber-400"
          >
            Close
          </button>
        </div>

        {/* Category Filter Pills */}
        <div className="flex shrink-0 flex-wrap gap-1.5 border-b border-slate-800 bg-slate-950/60 px-5 py-2.5">
          {visibleCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setCategory(cat);
                setSelectedItem(null);
              }}
              className={`rounded-md border px-2.5 py-1 text-[11px] font-bold transition ${
                category === cat
                  ? "border-amber-400/70 bg-amber-500/20 text-amber-200"
                  : "border-slate-800 bg-slate-900 text-slate-400 hover:text-white"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Two-Pane Results + Preview */}
        <div className="grid flex-1 grid-cols-1 overflow-hidden md:grid-cols-12">
          <div className="overflow-y-auto border-b border-slate-800 p-3 space-y-1.5 md:col-span-5 md:border-b-0 md:border-r">
            {results.map((item) => {
              const active = selectedItem?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedItem(item)}
                  className={`flex w-full items-start justify-between gap-2 rounded-lg border px-3 py-2 text-left transition ${
                    active
                      ? "border-amber-400 bg-amber-500/15"
                      : "border-slate-800 bg-slate-950/70 hover:border-slate-600"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-white">
                        {item.name}
                      </span>
                      {item.actionCost && item.actionCost !== "passive" && (
                        <ActionGlyph cost={item.actionCost} />
                      )}
                    </div>
                    <div className="truncate text-[10px] text-slate-400">
                      {item.subtitle}
                    </div>
                  </div>
                  <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-300">
                    {item.category}
                  </span>
                </button>
              );
            })}
            {results.length === 0 && (
              <div className="py-10 text-center text-xs text-slate-500">
                No matches found for &ldquo;{query}&rdquo;.
              </div>
            )}
          </div>

          <div className="overflow-y-auto p-5 md:col-span-7">
            {selectedItem ? (
              selectedItem.creature ? (
                <CreatureStatblockCard creature={selectedItem.creature} />
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
                    <h4 className="text-lg font-extrabold text-white">
                      {selectedItem.name}
                    </h4>
                    {selectedItem.actionCost &&
                      selectedItem.actionCost !== "passive" && (
                        <ActionGlyph cost={selectedItem.actionCost} />
                      )}
                    <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                      {selectedItem.subtitle}
                    </span>
                  </div>
                  {selectedItem.traits?.length > 0 && (
                    <TraitList traits={selectedItem.traits} size="xs" />
                  )}
                  <FormattedRulesText
                    text={selectedItem.description || "No detailed rules text available."}
                  />
                </div>
              )
            ) : (
              <div className="flex h-full items-center justify-center text-center text-xs text-slate-500">
                Select any result on the left to read its full rules and traits.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
