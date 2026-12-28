import React, { useMemo, useState } from "react";
import ActionGlyph from "./ActionGlyph";
import FormattedRulesText from "./FormattedRulesText";
import equipmentData from "../data/equipment.json";
import {
  getAncestralParagonFeats,
  computeFeatEquipmentConflicts
} from "../engine/featEffectsEngine";

export default function FeatsTab({
  character,
  ancestry,
  heritage,
  background,
  classObj,
  subclass,
  grantedAbilities = []
}) {
  const [expandedId, setExpandedId] = useState(null);

  const featConflicts = useMemo(() => {
    const arm =
      (equipmentData?.armor || []).find((a) => a.id === character?.equippedArmorId) ||
      null;
    const sh =
      (equipmentData?.shields || []).find((s) => s.id === character?.equippedShieldId) ||
      null;
    return computeFeatEquipmentConflicts(character, arm, sh);
  }, [character]);

  const groupedFeats = useMemo(() => {
    const entries = Object.entries(character.selectedFeats || {}).filter(
      ([, v]) => v && typeof v === "object" && v.pickerMode !== "skill-increase"
    );

    const groups = {
      "GENERAL FEAT": [],
      "CLASS FEAT": [],
      "ANCESTRY FEAT": [],
      "SKILL FEAT": [],
      "LIMIT BREAK FEAT": []
    };

    for (const [slotKey, feat] of entries) {
      const subObj = character?.featSubChoices?.[slotKey];
      const subLabels = subObj
        ? Object.values(subObj)
            .map((v) => (typeof v === "object" ? v?.name : String(v || "")))
            .filter(Boolean)
        : [];
      const displayFeat = {
        ...feat,
        _slotKey: slotKey,
        _subLabel: subLabels.length > 0 ? subLabels.join(", ") : null
      };

      const k = slotKey.toLowerCase();
      if (k.includes("general")) groups["GENERAL FEAT"].push(displayFeat);
      else if (k.includes("ancestry")) groups["ANCESTRY FEAT"].push(displayFeat);
      else if (k.includes("skill")) groups["SKILL FEAT"].push(displayFeat);
      else if (k.includes("limit")) groups["LIMIT BREAK FEAT"].push(displayFeat);
      else groups["CLASS FEAT"].push(displayFeat);
    }

    // Also include bonus 1st-level Ancestry Feats granted by Ancestral Paragon
    for (const pFeat of getAncestralParagonFeats(character)) {
      groups["ANCESTRY FEAT"].push({
        ...pFeat,
        _slotKey: `${pFeat.parentSlotKey}-paragon`,
        _subLabel: "via Ancestral Paragon"
      });
    }

    // Also include free/automatic feats granted by Background, Class, Ancestry, or Heritage
    for (const g of grantedAbilities || []) {
      if (g?.kind !== "feat") continue;
      const targetGroup =
        g.featCategory && groups[g.featCategory]
          ? g.featCategory
          : g.source === "Background"
          ? "SKILL FEAT"
          : "GENERAL FEAT";
      const alreadyPresent = groups[targetGroup].some(
        (existing) =>
          String(existing.name || "").toLowerCase() ===
          String(g.name || "").toLowerCase()
      );
      if (!alreadyPresent) {
        groups[targetGroup].push({
          ...g,
          _slotKey: `granted-${g.id}`,
          _subLabel: `Granted by ${g.sourceName || g.source}`
        });
      }
    }

    return groups;
  }, [character, grantedAbilities]);

  const specials = useMemo(() => {
    const list = [];
    if (ancestry?.name) {
      list.push({
        id: "spec-ancestry",
        title: `Ancestry: ${ancestry.name}`,
        detail: ancestry.summary || "Base ancestry traits and features."
      });
    }
    if (heritage?.name) {
      list.push({
        id: "spec-heritage",
        title: `Heritage: ${heritage.name}`,
        detail: heritage.description || "Selected heritage trait."
      });
    }
    if (background?.name) {
      list.push({
        id: "spec-background",
        title: `Background: ${background.name}`,
        detail: background.description || "Background feature."
      });
    }
    if (classObj?.name) {
      list.push({
        id: "spec-class",
        title: `Class: ${classObj.name}${subclass?.name ? ` (${subclass.name})` : ""}`,
        detail:
          subclass?.description ||
          classObj.description ||
          "Class specialization and core features."
      });
    }
    if (character.limitStyle) {
      list.push({
        id: "spec-limit-1",
        title: `Limit Break Style (Lv 1): ${character.limitStyle}`,
        detail: "Primary Limit Break style selected at Level 1."
      });
    }
    if (character.secondLimitStyle) {
      list.push({
        id: "spec-limit-2",
        title: `Limit Break Style (Lv 10): ${character.secondLimitStyle}`,
        detail: "Second Limit Break style unlocked at Level 10."
      });
    }
    return list;
  }, [
    ancestry,
    heritage,
    background,
    classObj,
    subclass,
    character.limitStyle,
    character.secondLimitStyle
  ]);

  return (
    <section className="space-y-5 rounded-xl border border-slate-800 bg-slate-900/90 p-5">
      <div className="rounded-lg bg-slate-800/80 px-4 py-2 text-center text-sm font-bold text-white">
        Feats
      </div>

      {featConflicts.length > 0 && (
        <div className="space-y-2 rounded-xl border border-amber-500/45 bg-amber-950/20 p-3.5">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-300">
            <span>
              ⚠ Equipment Conflict{featConflicts.length > 1 ? "s" : ""} Affecting Your Feats
            </span>
          </div>
          <div className="space-y-1.5">
            {featConflicts.map((cf, idx) => (
              <div
                key={`${cf.featName}-${idx}`}
                className="rounded-lg border border-amber-500/30 bg-slate-950/75 px-3 py-2 text-xs text-slate-200"
              >
                <span className="font-extrabold text-amber-200">{cf.featName}:</span>{" "}
                <span>{cf.reason}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {Object.entries(groupedFeats).map(([groupTitle, list]) => {
        if (list.length === 0) return null;
        return (
          <div key={groupTitle} className="space-y-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
              {groupTitle}
            </div>
            {list.map((feat, idx) => {
              const uid = feat._slotKey || feat.id || `${groupTitle}-${idx}`;
              const isOpen = expandedId === uid;
              return (
                <div
                  key={uid}
                  className="rounded-xl border border-slate-800 bg-slate-950 p-3"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : uid)}
                    className="flex w-full items-center justify-between gap-2 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-white">
                        {feat.name}
                      </span>
                      {feat._subLabel && (
                        <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
                          {feat._subLabel}
                        </span>
                      )}
                      {feat.actionCost && feat.actionCost !== "passive" && (
                        <ActionGlyph cost={feat.actionCost} />
                      )}
                    </div>
                    <span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                      {feat.level ?? 1}
                    </span>
                  </button>

                  {isOpen && (
                    <div className="mt-3 space-y-2 border-t border-slate-800 pt-2.5 text-xs text-slate-300">
                      {(feat.traits || []).length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {feat.traits.map((t) => (
                            <span
                              key={t}
                              className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-sky-300"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                      <FormattedRulesText
                        text={feat.description || "No detailed description recorded yet."}
                        compact
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}

      <div className="rounded-lg bg-slate-800/80 px-4 py-2 text-center text-sm font-bold text-white">
        Specials
      </div>
      <div className="space-y-2">
        {specials.map((sp) => {
          const isOpen = expandedId === sp.id;
          return (
            <div
              key={sp.id}
              className="rounded-xl border border-slate-800 bg-slate-950 p-3"
            >
              <button
                type="button"
                onClick={() => setExpandedId(isOpen ? null : sp.id)}
                className="flex w-full items-center justify-between text-left text-sm font-bold text-white"
              >
                <span>{sp.title}</span>
                <span className="text-xs text-slate-400">{isOpen ? "−" : "+"}</span>
              </button>
              {isOpen && (
                <div className="mt-2 border-t border-slate-800 pt-2">
                  <FormattedRulesText text={sp.detail} compact />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}