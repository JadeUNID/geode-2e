/**
 * ActionsPage.jsx
 * ---------------------------------------------------------------------------
 * Displays character actions grouped into the 6 core categories:
 *   Class | Skill | Gear | Basic | Exploration | Activities
 *
 * Key learning concepts demonstrated here:
 * 1. Normalizing multiple data sources (built-in actions, selected feats, and
 *    equipped items) into a single common shape so the UI renders them with
 *    one consistent card layout and `<ActionGlyph />`.
 * 2. Category + text filtering with `useMemo` for responsive filtering.
 * ---------------------------------------------------------------------------
 */

import React, { useMemo, useState } from "react";
import ActionGlyph from "./ActionGlyph";
import FormattedRulesText from "./FormattedRulesText";

export const ACTION_CATEGORIES = [
  "Class",
  "Skill",
  "Gear",
  "Basic",
  "Exploration",
  "Activities"
];

// Core baseline actions available to characters by default
const DEFAULT_ACTIONS = [
  {
    id: "basic-strike",
    name: "Strike",
    category: "Basic",
    actionCost: "1",
    traits: ["Attack"],
    description: "Make an attack roll with a weapon or unarmed attack against a target within reach or range."
  },
  {
    id: "basic-stride",
    name: "Stride",
    category: "Basic",
    actionCost: "1",
    traits: ["Move"],
    description: "Move up to your Speed along the ground."
  },
  {
    id: "basic-step",
    name: "Step",
    category: "Basic",
    actionCost: "1",
    traits: ["Move"],
    description: "Carefully move 5 feet without triggering reactions that respond to movement."
  },
  {
    id: "basic-seek",
    name: "Seek",
    category: "Basic",
    actionCost: "1",
    traits: ["Concentrate", "Secret"],
    description: "Scan an area or look for hidden or undetected creatures or hazards."
  },
  {
    id: "skill-demoralize",
    name: "Demoralize",
    category: "Skill",
    actionCost: "1",
    traits: ["Auditory", "Concentrate", "Emotion", "Fear", "Mental"],
    description: "Roll Intimidation against a target's Will DC to inflict the frightened condition."
  },
  {
    id: "skill-treat-wounds",
    name: "Treat Wounds",
    category: "Skill",
    actionCost: "exploration",
    traits: ["Exploration", "Healing", "Manipulate"],
    description: "Spend 10 minutes using Medicine to restore Hit Points to a wounded creature."
  },
  {
    id: "exp-avoid-notice",
    name: "Avoid Notice",
    category: "Exploration",
    actionCost: "exploration",
    traits: ["Exploration", "Stealth"],
    description: "Move stealthily during exploration to roll Stealth instead of Perception for initiative."
  },
  {
    id: "exp-scout",
    name: "Scout",
    category: "Exploration",
    actionCost: "exploration",
    traits: ["Exploration", "Investigate"],
    description: "Watch ahead and around the party to grant allies a +1 circumstance bonus to initiative."
  },
  {
    id: "act-craft",
    name: "Craft",
    category: "Activities",
    actionCost: "exploration",
    traits: ["Downtime", "Exploration", "Manipulate"],
    description: "Use Crafting to create items, gadgets, consumables, or repairs over time."
  },
  {
    id: "act-refocus",
    name: "Refocus",
    category: "Activities",
    actionCost: "exploration",
    traits: ["Concentrate", "Downtime", "Exploration"],
    description: "Spend 10 minutes focusing your mind or spirit to recover Focus Points."
  }
];

export default function ActionsPage({
  selectedFeats = [],
  equippedItems = [],
  customActions = [],
  grantedAbilities = [],
  itemActions = []
}) {
  const [activeCategory, setActiveCategory] = useState("Class");
  const [searchQuery, setSearchQuery] = useState("");

  // Combine built-in actions, actions/feats granted by build & gear, and custom actions
  const allActions = useMemo(() => {
    const featActions = selectedFeats
      .filter((f) => f && f.actionCost && f.actionCost !== "passive")
      .map((f) => ({
        id: `feat-${f.id}`,
        name: f.name,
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
              category: "Gear",
              actionCost: "1",
              traits: item.traits || [],
              description: `Granted by ${item.name}.`
            }
          : {
              id: `gear-${item.id}-${act.id || idx}`,
              name: act.name,
              category: "Gear",
              actionCost: act.actionCost || "1",
              traits: act.traits || item.traits || [],
              description: act.description || `Granted by ${item.name}.`
            }
      )
    );

    // Deduplicate by lowercase name so e.g. Shield Block doesn't duplicate if also picked
    const merged = [
      ...DEFAULT_ACTIONS,
      ...featActions,
      ...grantedActions,
      ...gearActions,
      ...(Array.isArray(itemActions) ? itemActions : []),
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

  // Filter by active category tab and search query
  const visibleActions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allActions.filter((action) => {
      const matchesCat =
        (action.category || "Basic").toLowerCase() === activeCategory.toLowerCase();
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        (action.name || "").toLowerCase().includes(q) ||
        (action.description || "").toLowerCase().includes(q) ||
        (action.traits || []).join(" ").toLowerCase().includes(q)
      );
    });
  }, [allActions, activeCategory, searchQuery]);

  return (
    <div className="space-y-4 text-slate-100">
      {/* 6-Category Tabs */}
      <div className="flex flex-wrap gap-2 rounded-xl border border-slate-800 bg-slate-900/90 p-3">
        {ACTION_CATEGORIES.map((category) => {
          const isActive = activeCategory === category;
          const catCount = allActions.filter(
            (a) => (a.category || "Basic").toLowerCase() === category.toLowerCase()
          ).length;
          return (
            <button
              key={category}
              type="button"
              onClick={() => setActiveCategory(category)}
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
          placeholder={`Search ${activeCategory} actions...`}
          className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3.5 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
        />
      </div>

      {/* Action Cards */}
      {visibleActions.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 text-center text-sm text-slate-400">
          No {activeCategory} actions match your current filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {visibleActions.map((action) => (
            <div
              key={action.id}
              className="rounded-xl border border-slate-800 bg-slate-900/90 p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-bold text-white">{action.name}</h3>
                <ActionGlyph cost={action.actionCost} />
              </div>

              {(action.traits || []).length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {action.traits.map((trait) => (
                    <span
                      key={trait}
                      className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-sky-300 border border-slate-700"
                    >
                      {trait}
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-2.5">
                <FormattedRulesText text={action.description} compact />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}