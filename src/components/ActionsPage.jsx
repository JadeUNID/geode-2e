/**
 * ActionsPage.jsx
 * ---------------------------------------------------------------------------
 * Displays character actions grouped into the 6 core categories:
 *   Class | Skill | Gear | Basic | Exploration | Activities
 *
 * Compact, uncluttered list: each row shows only the Action Name, Source,
 * and Action Glyph — clicking opens the full description & clickable traits.
 * ---------------------------------------------------------------------------
 */

import React, { useMemo, useState } from "react";
import ActionGlyph from "./ActionGlyph";
import TraitList from "./TraitBadge";
import FormattedRulesText from "./FormattedRulesText";
import { fuzzyFilterAndSort } from "../utils/fuzzySearch";
import { getSynergiesForAbilityName } from "../engine/reaperSynergies";
import { getAllOwnedFeatNamesLower } from "../engine/conjurerMechanics";

export const ACTION_CATEGORIES = [
  "All",
  "Class",
  "Skill",
  "Gear",
  "Basic",
  "Exploration",
  "Activities"
];

const DEFAULT_ACTIONS = [
  {
    id: "basic-strike",
    name: "Strike",
    sourceLabel: "Basic Action",
    category: "Basic",
    actionCost: "1",
    traits: ["Attack"],
    description:
      "Make an attack roll with a weapon or unarmed attack against a target within reach or range."
  },
  {
    id: "basic-stride",
    name: "Stride",
    sourceLabel: "Basic Action",
    category: "Basic",
    actionCost: "1",
    traits: ["Move"],
    description: "Move up to your Speed along the ground."
  },
  {
    id: "basic-step",
    name: "Step",
    sourceLabel: "Basic Action",
    category: "Basic",
    actionCost: "1",
    traits: ["Move"],
    description:
      "Carefully move 5 feet without triggering reactions that respond to movement."
  },
  {
    id: "basic-seek",
    name: "Seek",
    sourceLabel: "Basic Action",
    category: "Basic",
    actionCost: "1",
    traits: ["Concentrate", "Secret"],
    description:
      "Scan an area or look for hidden or undetected creatures or hazards."
  },
  {
    id: "skill-demoralize",
    name: "Demoralize",
    sourceLabel: "Intimidation",
    category: "Skill",
    actionCost: "1",
    traits: ["Auditory", "Concentrate", "Emotion", "Fear", "Mental"],
    description:
      "Roll Intimidation against a target's Will DC to inflict the frightened condition."
  },
  {
    id: "skill-treat-wounds",
    name: "Treat Wounds",
    sourceLabel: "Medicine",
    category: "Skill",
    actionCost: "exploration",
    traits: ["Exploration", "Healing", "Manipulate"],
    description:
      "Spend 10 minutes using Medicine to restore Hit Points to a wounded creature."
  },
  {
    id: "exp-avoid-notice",
    name: "Avoid Notice",
    sourceLabel: "Stealth • Exploration",
    category: "Exploration",
    actionCost: "exploration",
    traits: ["Exploration", "Stealth"],
    description:
      "Move stealthily during exploration to roll Stealth instead of Perception for initiative."
  },
  {
    id: "exp-scout",
    name: "Scout",
    sourceLabel: "Exploration",
    category: "Exploration",
    actionCost: "exploration",
    traits: ["Exploration", "Investigate"],
    description:
      "Watch ahead and around the party to grant allies a +1 circumstance bonus to initiative."
  },
  {
    id: "act-craft",
    name: "Craft",
    sourceLabel: "Crafting • Downtime",
    category: "Activities",
    actionCost: "exploration",
    traits: ["Downtime", "Exploration", "Manipulate"],
    description:
      "Use Crafting to create items, gadgets, consumables, or repairs over time."
  },
  {
    id: "act-refocus",
    name: "Refocus",
    sourceLabel: "Focus Activity",
    category: "Activities",
    actionCost: "exploration",
    traits: ["Concentrate", "Downtime", "Exploration"],
    description:
      "Spend 10 minutes focusing your mind or spirit to recover Focus Points."
  }
];

export default function ActionsPage({
  selectedFeats = [],
  equippedItems = [],
  customActions = [],
  grantedAbilities = [],
  itemActions = [],
  character = null,
  onUpdateCharacter = null
}) {
  const [activeCategory, setActiveCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedId, setExpandedId] = useState(null);

  const toggleSynergy = (synId) => {
    if (typeof onUpdateCharacter !== "function") return;
    onUpdateCharacter((prev) => ({
      ...prev,
      activeSynergies: {
        ...(prev.activeSynergies || {}),
        [synId]: !(prev.activeSynergies || {})[synId]
      }
    }));
  };

  const allActions = useMemo(() => {
    const featActions = selectedFeats
      .filter((f) => f && f.actionCost && f.actionCost !== "passive")
      .map((f) => ({
        id: `feat-${f.id}`,
        name: f.name,
        sourceLabel: f.pickerMode
          ? `${String(f.pickerMode).replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())} (Lv ${f.level ?? 1})`
          : `Feat (Lv ${f.level ?? 1})`,
        category: f.actionCategory || "Class",
        actionCost: f.actionCost,
        traits: f.traits || [],
        description: f.description || ""
      }));

    const grantedActions = (grantedAbilities || [])
      .filter((g) => g && g.actionCost && g.actionCost !== "passive")
      .map((g) => ({
        id: `granted-${g.id}`,
        name: g.name,
        sourceLabel: `${g.sourceName || g.source || "Granted"} (Lv ${g.level ?? 1})`,
        category:
          g.source === "Class" || g.source === "Subclass"
            ? "Class"
            : g.source === "Background"
            ? "Skill"
            : "Basic",
        actionCost: g.actionCost,
        traits: g.traits || [g.sourceName || g.source].filter(Boolean),
        description: g.description || ""
      }));

    const gearActions = equippedItems.flatMap((item) =>
      (item?.grantedActions || []).map((act, idx) =>
        typeof act === "string"
          ? {
              id: `gear-${item.id}-${idx}`,
              name: act,
              sourceLabel: item.name || "Gear",
              category: "Gear",
              actionCost: "1",
              traits: item.traits || [],
              description: `Granted by ${item.name}.`
            }
          : {
              id: `gear-${item.id}-${act.id || idx}`,
              name: act.name,
              sourceLabel: item.name || "Gear",
              category: "Gear",
              actionCost: act.actionCost || "1",
              traits: act.traits || item.traits || [],
              description: act.description || `Granted by ${item.name}.`
            }
      )
    );

    const normalizedItemActions = (Array.isArray(itemActions) ? itemActions : []).map(
      (a) => ({
        ...a,
        sourceLabel: a.sourceLabel || "Inventory Gear"
      })
    );

    const merged = [
      ...DEFAULT_ACTIONS,
      ...featActions,
      ...grantedActions,
      ...gearActions,
      ...normalizedItemActions,
      ...customActions
    ];

    const seen = new Set();
    return merged.filter((a) => {
      const k = `${String(a.category || "").toLowerCase()}::${String(a.name || "").toLowerCase()}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [selectedFeats, grantedAbilities, equippedItems, itemActions, customActions]);

  const visibleActions = useMemo(() => {
    const catMatches = allActions.filter(
      (action) =>
        activeCategory === "All" ||
        (action.category || "Basic").toLowerCase() === activeCategory.toLowerCase()
    );
    const q = searchQuery.trim();
    if (!q) return catMatches;
    return fuzzyFilterAndSort(
      catMatches,
      q,
      (action) => action.name || "",
      (action) =>
        [
          action.sourceLabel,
          action.category,
          ...(action.traits || []),
          action.description
        ]
          .filter(Boolean)
          .join(" ")
    );
  }, [allActions, activeCategory, searchQuery]);

  return (
    <div className="space-y-4 text-slate-100">
      {/* Category Tabs (All + 6 Core Categories) */}
      <div className="flex flex-wrap gap-2 rounded-xl border border-slate-800 bg-slate-900/90 p-3">
        {ACTION_CATEGORIES.map((category) => {
          const isActive = activeCategory === category;
          const catCount =
            category === "All"
              ? allActions.length
              : allActions.filter(
                  (a) => (a.category || "Basic").toLowerCase() === category.toLowerCase()
                ).length;
          return (
            <button
              key={category}
              type="button"
              onClick={() => {
                setActiveCategory(category);
                setExpandedId(null);
              }}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition ${
                isActive
                  ? "bg-amber-500 text-slate-950"
                  : "bg-slate-800/80 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {category}{" "}
              <span
                className={`ml-1 font-mono text-[11px] ${
                  isActive ? "text-slate-900" : "text-slate-400"
                }`}
              >
                ({catCount})
              </span>
            </button>
          );
        })}
      </div>

      {/* Search Bar */}
      <div>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={
            activeCategory === "All"
              ? "Search all actions..."
              : `Search ${activeCategory} actions...`
          }
          className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3.5 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
        />
      </div>

      {/* Collapsible Compact Action Cards */}
      {visibleActions.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 text-center text-sm text-slate-400">
          No {activeCategory === "All" ? "" : `${activeCategory} `}actions match your current filter.
        </div>
      ) : (
        <div className="space-y-2">
          {visibleActions.map((action) => {
            const isOpen = expandedId === action.id;
            const actionSynergies = character
              ? getSynergiesForAbilityName(action.name, character)
              : [];
            return (
              <div
                key={action.id}
                className={`rounded-xl border transition ${
                  isOpen
                    ? "border-amber-500/50 bg-slate-900"
                    : "border-slate-800 bg-slate-900/85 hover:border-slate-700"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : action.id)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                >
                  <div className="min-w-0 flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-white">
                      {action.name}
                    </span>
                    {activeCategory === "All" && action.category && (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                        {action.category}
                      </span>
                    )}
                    {action.sourceLabel && (
                      <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-[11px] font-medium text-slate-400">
                        {action.sourceLabel}
                      </span>
                    )}
                    {actionSynergies.length > 0 && (
                      <span className="rounded border border-violet-500/40 bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-bold text-violet-200">
                        ✦ Synergy Ready
                      </span>
                    )}
                    {String(action.name || "").toLowerCase() === "treat wounds" &&
                      character &&
                      getAllOwnedFeatNamesLower(character).has("magic hands") && (
                        <span
                          title="Magic Hands: Roll d10s instead of d8s for Treat Wounds and add a status bonus equal to your level"
                          className="rounded border border-emerald-500/45 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200"
                        >
                          ✦ Magic Hands: d10s + +{Number(character.level) || 1} HP
                        </span>
                      )}
                    {character && (() => {
                      const aLow = String(action.name || "").trim().toLowerCase();
                      const chLvl = Math.max(1, Number(character.level) || 1);
                      const cRk = Math.max(1, Math.ceil(chLvl / 2));
                      if (aLow === "scathing stare") {
                        return (
                          <span className="rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-200">
                            {cRk}d4 unaspected • Basic Ref
                          </span>
                        );
                      }
                      if (aLow === "calamity") {
                        return (
                          <span className="rounded border border-fuchsia-500/45 bg-fuchsia-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-fuchsia-200">
                            {chLvl}d6 shadow • 20-ft • Ends Enochian
                          </span>
                        );
                      }
                      if (aLow === "foul") {
                        return (
                          <span className="rounded border border-purple-500/45 bg-purple-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-purple-200">
                            10d6 shadow • 15-ft chain burst
                          </span>
                        );
                      }
                      if (aLow === "manafont") {
                        return (
                          <span className="rounded border border-amber-500/45 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                            0 FP → Pay {cRk * 4} HP (Rank {cRk})
                          </span>
                        );
                      }
                      return null;
                    })()}
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <ActionGlyph cost={action.actionCost} />
                    <span className="font-mono text-xs text-slate-400">
                      {isOpen ? "▾" : "▸"}
                    </span>
                  </div>
                </button>

                {isOpen && (
                  <div className="space-y-3 border-t border-slate-800 px-4 py-3.5">
                    {(action.traits || []).length > 0 && (
                      <TraitList traits={action.traits} size="xs" />
                    )}
                    {actionSynergies.length > 0 && (
                      <div className="space-y-1.5 rounded-lg border border-violet-500/35 bg-violet-950/25 p-2.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-violet-300">
                          Special Synergy Options (Prerequisite Met)
                        </div>
                        {actionSynergies.map((syn) => {
                          const enabled = Boolean(character?.activeSynergies?.[syn.id]);
                          return (
                            <label
                              key={syn.id}
                              className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                                enabled
                                  ? "border-violet-400/70 bg-violet-500/20 text-violet-100"
                                  : "border-slate-800 bg-slate-950/70 text-slate-300 hover:border-violet-500/40"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={enabled}
                                onChange={() => toggleSynergy(syn.id)}
                                className="mt-0.5 h-3.5 w-3.5 accent-violet-500"
                              />
                              <div>
                                <div className="font-bold">
                                  {syn.label}{" "}
                                  <span className="font-normal text-violet-300">
                                    (from {syn.sourceFeat})
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-300">
                                  {syn.shortEffect}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}
                    <FormattedRulesText text={action.description} compact />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}