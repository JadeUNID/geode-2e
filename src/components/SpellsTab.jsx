import React, { useMemo, useRef, useState } from "react";
import ActionGlyph from "./ActionGlyph";
import TraitList from "./TraitBadge";
import FormattedRulesText from "./FormattedRulesText";
import StatBreakdownModal from "./StatBreakdownModal";
import ThaumaturgeEnochianBar from "./ThaumaturgeEnochianBar";
import { computeFocusPoolStats } from "../engine/grantedAbilitiesEngine";
import {
  computeSpellcastingProficiencies,
  formatSigned
} from "../engine/featEffectsEngine";
import { computeSpellHeightenedEffect } from "../engine/spellHeighteningEngine";
import { fuzzyFilterAndSort } from "../utils/fuzzySearch";
import {
  getOwnedFeatNamesLower,
  getSynergiesForAbilityName,
  getReaperFeatSubChoice
} from "../engine/reaperSynergies";
import {
  getAllOwnedFeatNamesLower,
  getActiveCureModifiers,
  computeAfflatusMiseryDamage
} from "../engine/conjurerMechanics";
import {
  getThaumaturgeEnochianState,
  getThaumaturgeSpellDamageBonus,
  computeManifestationPreview,
  getThaumaturgeActionPreviews
} from "../engine/thaumaturgeMechanics";

const FF2E_TRADITIONS = ["All", "Arcanima", "Conjury", "Thaumaturgy", "Blue", "Bard Song"];
const PF2E_TRADITIONS = ["All", "Arcane", "Divine", "Occult", "Primal"];
const BOTH_TRADITIONS = [
  "All",
  "Arcanima",
  "Conjury",
  "Thaumaturgy",
  "Blue",
  "Bard Song",
  "Arcane",
  "Divine",
  "Occult",
  "Primal"
];
const RARITIES = ["All", "Common", "Uncommon", "Rare"];
const ACTION_FILTERS = ["All", "1", "2", "3", "1 to 3", "reaction", "free"];
const ALL_BONUS_RANKS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

function getSpellRank(spell) {
  const rawRank = spell?.rank ?? spell?.level;
  const hasCantripFlag =
    spell?.isCantrip === true ||
    String(rawRank ?? "").toLowerCase() === "cantrip" ||
    String(spell?.type ?? "").toLowerCase() === "cantrip" ||
    (spell?.traits || []).some((t) => String(t).toLowerCase() === "cantrip");

  if (hasCantripFlag) return 0;

  const num = Number(rawRank ?? 1);
  return Number.isNaN(num) ? 1 : num;
}

function getSpellAction(spell) {
  return spell?.actionCost ?? spell?.actions ?? "2";
}

function getSpellTraditions(spell) {
  if (Array.isArray(spell?.traditions) && spell.traditions.length > 0) {
    return spell.traditions;
  }
  if (typeof spell?.tradition === "string" && spell.tradition) {
    return [spell.tradition];
  }
  return [spell?.system === "PF2E" ? "Arcane" : "Arcanima"];
}

export default function SpellsTab({
  character,
  onUpdateCharacter,
  mods,
  activeClass,
  activeSubclass = null,
  eligibleTraditions = [],
  primarySpellSlots = [],
  spellsCatalog = [],
  pf2eSpellsCatalog = [],
  itemGrantedSpells = [],
  innateSpells = { fixedSpells: [], choiceSlots: [] }
}) {
  const [restNotice, setRestNotice] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSysFilter, setPickerSysFilter] = useState("BOTH"); // "FF2E" | "PF2E" | "BOTH"
  const [pickerLimit, setPickerLimit] = useState(80);
  const [targetSlotKey, setTargetSlotKey] = useState(null);
  const [targetSlotRank, setTargetSlotRank] = useState(null);
  const [pickerRankFilter, setPickerRankFilter] = useState("all"); // number (exact rank) | "all"
  const pickerListRef = useRef(null);
  const [detailSpell, setDetailSpell] = useState(null);
  const [traditionFilter, setTraditionFilter] = useState("All");
  const [rarityFilter, setRarityFilter] = useState("All");
  const [actionFilter, setActionFilter] = useState("All");
  const [searchText, setSearchText] = useState("");
  const [spellbookOnly, setSpellbookOnly] = useState(false);
  const [unknownSpellPrompt, setUnknownSpellPrompt] = useState(null);
  const [bonusModalOpen, setBonusModalOpen] = useState(false);
  const [focusPickerOpen, setFocusPickerOpen] = useState(false);
  const [focusSysFilter, setFocusSysFilter] = useState("FF2E"); // "FF2E" | "PF2E" | "BOTH"
  const [focusSearch, setFocusSearch] = useState("");
  const [focusShowAllClasses, setFocusShowAllClasses] = useState(false);
  const [markAsSignatureOnPick, setMarkAsSignatureOnPick] = useState(false);
  const [showSignatureRulesInfo, setShowSignatureRulesInfo] = useState(false);
  const [inspectingSpellDamage, setInspectingSpellDamage] = useState(null);

  const combinedSpellsCatalog = useMemo(() => {
    const ff2e = (spellsCatalog || []).map((s) => ({ ...s, system: s.system || "FF2E" }));
    const pf2e = (pf2eSpellsCatalog || []).map((s) => ({ ...s, system: s.system || "PF2E" }));
    return [...ff2e, ...pf2e];
  }, [spellsCatalog, pf2eSpellsCatalog]);

  const level = Number(character.level) || 1;
  const heightenedRank = Math.max(1, Math.ceil(level / 2));
  const spellbookIds = Array.isArray(character.spellbook)
    ? character.spellbook
    : [];
  const preparedSpells = character.preparedSpells || {};
  const expendedSlots = character.expendedSpellSlots || {};
  const expendedPoolSlots = character.expendedPoolSlots || {};
  const signatureSpells = character.signatureSpells || {};
  const expansionSignatureSpells = Array.isArray(character.expansionSignatureSpells)
    ? character.expansionSignatureSpells
    : [];
  const bonusSpellsByRank = character.bonusSpellsByRank || {};

  const rawCastingType = String(activeClass?.spellcasting?.castingType || "").toLowerCase();
  const isSpontaneous = rawCastingType === "spontaneous";
  const isPrepared = rawCastingType === "prepared";
  const isThaumaturge = String(activeClass?.id || "").toLowerCase() === "thaumaturge";
  const isConjurer = String(activeClass?.id || "").toLowerCase() === "conjurer";
  const hasSignatureSpells = isSpontaneous && level >= 3;

  const thaumaturgeState = useMemo(
    () => getThaumaturgeEnochianState(character, activeClass),
    [character, activeClass]
  );
  const thaumaturgePreviews = useMemo(
    () => getThaumaturgeActionPreviews(character, activeClass, mods),
    [character, activeClass, mods]
  );
  const hasSignatureExpansion =
    hasSignatureSpells &&
    (thaumaturgeState.hasSignatureExpansion ||
      getAllOwnedFeatNamesLower(character, activeClass, activeSubclass).has(
        "signature spell expansion"
      ));

  const openSpellDamageBreakdown = (spell, castRank, effectObj, bonusObj) => {
    if (!spell || !effectObj?.effectLabel) return;
    const baseRank = Math.max(1, Number(effectObj.baseRank ?? getSpellRank(spell)) || 1);
    const steps = [
      {
        source: effectObj.isHeightened
          ? `${spell.name} (Heightened Rank ${baseRank} → ${castRank})`
          : `${spell.name} (Rank ${castRank})`,
        note: effectObj.activeTierName
          ? `Active Tier: ${effectObj.activeTierName}`
          : `Calculated at Spell Rank ${castRank}`,
        bonusType: "Base",
        delta: 0,
        displayChange: effectObj.effectLabel,
        runningTotal: effectObj.effectLabel
      }
    ];
    let finalLabel = effectObj.effectLabel;
    if (bonusObj && bonusObj.bonus > 0) {
      finalLabel = `${effectObj.effectLabel} + ${bonusObj.bonus}`;
      steps.push({
        source: bonusObj.source,
        note: bonusObj.note,
        bonusType: "Status",
        delta: bonusObj.bonus,
        displayChange: `+${bonusObj.bonus}`,
        runningTotal: finalLabel
      });
    }
    setInspectingSpellDamage({
      name: `${spell.name} (Rank ${castRank})`,
      finalValue: finalLabel,
      breakdown: steps,
      extraNotes:
        bonusObj?.source === "Enochian"
          ? ["Enochian applies to non-duration damaging Thaumaturge spells while active."]
          : bonusObj?.source === "Dangerous Magicks"
          ? ["Dangerous Magicks applies to non-duration damaging spells cast from spell slots (replaced by Enochian +2×Rank while Enochian is active)."]
          : []
    });
  };

  const spellByNormName = useMemo(() => {
    const norm = (s) =>
      String(s || "")
        .trim()
        .toLowerCase()
        .replace(/[’‘`]/g, "'");
    const map = new Map();
    for (const sp of combinedSpellsCatalog) {
      const key = norm(sp.name);
      if (!map.has(key)) map.set(key, sp);
      const strippedI = key.replace(/\s+i$/, "").trim();
      if (strippedI && strippedI !== key && !map.has(strippedI)) {
        map.set(strippedI, sp);
      }
    }
    return map;
  }, [combinedSpellsCatalog]);

  const hasHealingFont = useMemo(() => {
    if (isConjurer) return true;
    const feats = [
      ...(Array.isArray(activeClass?.grantedFeatures) ? activeClass.grantedFeatures : []),
      ...(Array.isArray(activeClass?.classFeatures) ? activeClass.classFeatures : [])
    ];
    return feats.some(
      (f) =>
        (Number(f?.level) || 1) <= level &&
        /healing\s+font/i.test(String(f?.name || ""))
    );
  }, [isConjurer, activeClass, level]);

  const hasChanneledEsuna = useMemo(() => {
    return Object.values(character?.selectedFeats || {}).some(
      (f) => f && /channeled\s+esuna/i.test(String(f.name || ""))
    );
  }, [character?.selectedFeats]);

  const [miseryLiliesToSpend, setMiseryLiliesToSpend] = useState(0);

  const allOwnedFeatNames = useMemo(
    () => getAllOwnedFeatNamesLower(character, activeClass, activeSubclass),
    [character, activeClass, activeSubclass]
  );
  const hasHealingHands = allOwnedFeatNames.has("healing hands");
  const hasWhiteMagicFocus = allOwnedFeatNames.has("white magic focus");
  const hasSurgingFocus = allOwnedFeatNames.has("surging focus");
  const hasBloodLily =
    allOwnedFeatNames.has("afflatus solace") ||
    allOwnedFeatNames.has("afflatus misery") ||
    allOwnedFeatNames.has("afflatus rapture");
  const hasEternalBlessing = allOwnedFeatNames.has("eternal blessing");
  const hasMiraculousPossibility = allOwnedFeatNames.has("miraculous possibility");
  const hasElementalSummons = allOwnedFeatNames.has("elemental summons");
  const cureModifierPills = useMemo(
    () => getActiveCureModifiers(character, activeClass, activeSubclass),
    [character, activeClass, activeSubclass]
  );
  const lilyPoints = Math.max(0, Math.min(3, Number(character?.lilyPoints) || 0));

  const healingFontCureSpell = useMemo(() => {
    return (
      combinedSpellsCatalog.find((s) => s.id === "cure-i") ||
      spellByNormName.get("cure i") ||
      spellByNormName.get("cure") ||
      spellByNormName.get("heal") ||
      null
    );
  }, [combinedSpellsCatalog, spellByNormName]);

  const channeledEsunaSpells = useMemo(() => {
    if (!hasChanneledEsuna) return [];
    return ["Cursna", "Cleanse", "Esuna", "Basuna"].map((nm) => ({
      name: nm,
      spell: spellByNormName.get(nm.toLowerCase()) || null
    }));
  }, [hasChanneledEsuna, spellByNormName]);

  const summonElementalSpell = useMemo(() => {
    return (
      spellByNormName.get("summon elemental i") ||
      spellByNormName.get("summon elemental") ||
      null
    );
  }, [spellByNormName]);

  const fieldOfStudyCantrips = useMemo(() => {
    if (!isThaumaturge || !Array.isArray(activeSubclass?.empoweredCantrips)) {
      return [];
    }
    const norm = (s) =>
      String(s || "")
        .trim()
        .toLowerCase()
        .replace(/[’‘`]/g, "'");
    return activeSubclass.empoweredCantrips.map((name) => ({
      name,
      spell: spellByNormName.get(norm(name)) || null
    }));
  }, [isThaumaturge, activeSubclass, spellByNormName]);

  const fieldOfStudySpellByRank = useMemo(() => {
    const map = {};
    if (!isThaumaturge || !Array.isArray(activeSubclass?.spellsGranted)) {
      return map;
    }
    const norm = (s) =>
      String(s || "")
        .trim()
        .toLowerCase()
        .replace(/[’‘`]/g, "'");
    for (const entry of activeSubclass.spellsGranted) {
      const rk = Number(entry.rank);
      if (!rk) continue;
      map[rk] = {
        rank: rk,
        name: entry.name,
        spell: spellByNormName.get(norm(entry.name)) || null
      };
    }
    return map;
  }, [isThaumaturge, activeSubclass, spellByNormName]);

  const focusPoolStats = useMemo(
    () =>
      computeFocusPoolStats(
        character,
        activeClass,
        combinedSpellsCatalog,
        activeSubclass
      ),
    [character, activeClass, combinedSpellsCatalog, activeSubclass]
  );

  const maxFocusPoints = focusPoolStats.maxFocusPoints;
  const currentFocusPoints = Math.min(
    maxFocusPoints,
    Math.max(
      0,
      character.focusPoints !== undefined && character.focusPoints !== null
        ? Number(character.focusPoints)
        : maxFocusPoints
    )
  );

  const knownFocusSpellIds = Array.isArray(character.knownFocusSpells)
    ? character.knownFocusSpells
    : [];

  // Merge automatically granted Focus Spells (from class/subclass/feats) with manually added ones
  const knownFocusSpells = useMemo(() => {
    const byId = new Map(
      (focusPoolStats.allFocusSpells || []).map((s) => [s.id, s])
    );
    const merged = [];
    const seen = new Set();
    for (const autoSp of focusPoolStats.autoFocusSpells || []) {
      if (!seen.has(autoSp.id)) {
        seen.add(autoSp.id);
        merged.push({ ...autoSp, _autoGranted: true });
      }
    }
    for (const id of knownFocusSpellIds) {
      const sp = byId.get(id);
      if (sp && !seen.has(sp.id)) {
        seen.add(sp.id);
        merged.push({ ...sp, _autoGranted: false });
      }
    }
    return merged;
  }, [focusPoolStats.allFocusSpells, focusPoolStats.autoFocusSpells, knownFocusSpellIds]);

  // Use best mental/casting modifier (or class key casting ability) for Spell DC / Attack
  const castingMod = useMemo(() => {
    const keyOpts = activeClass?.keyAttributeOptions || [];
    const preferredKey = keyOpts.find((k) => ["INT", "WIS", "CHA"].includes(k));
    if (preferredKey && mods[preferredKey] !== undefined) {
      return mods[preferredKey];
    }
    return Math.max(mods.INT ?? 0, mods.WIS ?? 0, mods.CHA ?? 0);
  }, [activeClass, mods]);
  // Live Spell Attack, Spell DC, Class DC & Per-Tradition (School of Magic) proficiencies
  const spellProfs = useMemo(
    () => computeSpellcastingProficiencies(character, activeClass),
    [character, activeClass]
  );
  const effectiveTraditions = useMemo(() => {
    const merged = new Set(Array.isArray(eligibleTraditions) ? eligibleTraditions : []);
    for (const tName of spellProfs.trainedTraditionNames || []) {
      merged.add(tName);
    }
    return Array.from(merged);
  }, [eligibleTraditions, spellProfs.trainedTraditionNames]);

  // Active condition status penalties to Spell Attack & Spell DC (Stupefied, Frightened, Sickened; non-stacking highest status penalty per PF2E rules)
  const spellCondInfo = useMemo(() => {
    let maxPenalty = 0;
    const sources = [];
    for (const c of Array.isArray(character?.conditions) ? character.conditions : []) {
      const id = String(c?.id || "").toLowerCase();
      const val = Math.max(1, Number(c?.value) || 1);
      if (id === "stupefied" || id === "frightened" || id === "sickened") {
        if (val > maxPenalty) maxPenalty = val;
        sources.push(`${c.name || id} ${val}`);
      }
    }
    return { penalty: maxPenalty, sources };
  }, [character?.conditions]);

  const spellAttackProf = spellProfs.spellAttack.profBonus;
  const spellDcProf = spellProfs.spellDC.profBonus;
  // Innate spells always grant at least Trained proficiency (or use your highest spellcasting proficiency if higher)
  const spellProf = Math.max(2 + level, spellDcProf);
  const spellDC = 10 + castingMod + spellDcProf - spellCondInfo.penalty;
  const spellAttack = castingMod + spellAttackProf - spellCondInfo.penalty;

  const openPickerForSlot = (slotKey, slotRank, preferredTradition = null) => {
    setTargetSlotKey(slotKey);
    setTargetSlotRank(slotRank);
    setPickerRankFilter(
      typeof slotRank === "number" && slotRank >= 1 ? slotRank : "all"
    );
    setSearchText("");
    setDetailSpell(null);
    setPickerLimit(80);
    setMarkAsSignatureOnPick(
      Boolean(
        hasSignatureSpells &&
          typeof slotRank === "number" &&
          slotRank >= 1 &&
          signatureSpells[slotRank] === slotKey
      )
    );
    setShowSignatureRulesInfo(false);

    // Default the spell picker to the main class's system (FF2E or PF2E) and primary school of magic
    const mainClassSys = String(activeClass?.system || "FF2E").toUpperCase();
    const defaultSys = mainClassSys === "PF2E" ? "PF2E" : "FF2E";
    const mainClassTrads = Array.isArray(activeClass?.spellcasting?.traditions)
      ? activeClass.spellcasting.traditions
      : [];
    const mainClassPrimaryTrad =
      preferredTradition ||
      (String(activeClass?.id || "").toLowerCase() === "bard"
        ? "Bard Song"
        : mainClassTrads[0]) ||
      spellProfs.trainedTraditionNames?.[0] ||
      "All";

    const validForSys =
      defaultSys === "PF2E" ? PF2E_TRADITIONS : FF2E_TRADITIONS;
    if (validForSys.includes(mainClassPrimaryTrad)) {
      setPickerSysFilter(defaultSys);
      setTraditionFilter(mainClassPrimaryTrad);
    } else if (PF2E_TRADITIONS.includes(mainClassPrimaryTrad)) {
      setPickerSysFilter("PF2E");
      setTraditionFilter(mainClassPrimaryTrad);
    } else if (FF2E_TRADITIONS.includes(mainClassPrimaryTrad)) {
      setPickerSysFilter("FF2E");
      setTraditionFilter(mainClassPrimaryTrad);
    } else {
      setPickerSysFilter(defaultSys);
      setTraditionFilter("All");
    }

    setPickerOpen(true);
  };

  const handleSlotClick = (slotKey, slotRank, existingSpell) => {
    if (existingSpell) {
      setTargetSlotKey(slotKey);
      setTargetSlotRank(slotRank);
      setShowSignatureRulesInfo(false);
      setDetailSpell({
        spell: existingSpell,
        castRank: slotRank === 0 ? heightenedRank : slotRank,
        canAssignToSlot: true,
        fromFilledSlot: true
      });
      return;
    }
    openPickerForSlot(slotKey, slotRank);
  };

  const toggleSpellbook = (spellId) => {
    onUpdateCharacter((prev) => {
      const book = Array.isArray(prev.spellbook) ? prev.spellbook : [];
      const exists = book.includes(spellId);
      return {
        ...prev,
        spellbook: exists ? book.filter((id) => id !== spellId) : [...book, spellId]
      };
    });
  };

  const toggleSignatureSpell = (rank, slotKey, spell = null) => {
    const rk = Number(rank);
    if (!rk || !slotKey) return;
    const baseRk = spell ? Math.max(1, getSpellRank(spell)) : rk;
    onUpdateCharacter((prev) => {
      const prevSig = { ...(prev.signatureSpells || {}) };
      const prevExp = Array.isArray(prev.expansionSignatureSpells)
        ? [...prev.expansionSignatureSpells]
        : [];

      // If already primary signature for this rank -> unmark it
      if (prevSig[rk] === slotKey) {
        delete prevSig[rk];
        return { ...prev, signatureSpells: prevSig };
      }

      // If already an Expansion Signature -> unmark it
      const expIdx = prevExp.indexOf(slotKey);
      if (expIdx !== -1) {
        prevExp.splice(expIdx, 1);
        return { ...prev, expansionSignatureSpells: prevExp };
      }

      // If this rank has NO primary signature yet -> assign as primary signature
      if (!prevSig[rk]) {
        prevSig[rk] = slotKey;
        return { ...prev, signatureSpells: prevSig };
      }

      // If Signature Spell Expansion is owned, base rank <= 3, and < 2 expansion slots used -> add as Expansion Signature!
      if (hasSignatureExpansion && baseRk <= 3 && prevExp.length < 2) {
        prevExp.push(slotKey);
        return { ...prev, expansionSignatureSpells: prevExp };
      }

      // Otherwise swap primary signature for this rank
      prevSig[rk] = slotKey;
      return {
        ...prev,
        signatureSpells: prevSig
      };
    });
  };

  const commitSpellToSlot = (spell, slotKey, forceSignature = null) => {
    if (!slotKey) return;
    const shouldMarkSig =
      forceSignature !== null ? forceSignature : markAsSignatureOnPick;
    const rankMatch = String(slotKey).match(/^rank-(\d+)-/);
    const parsedRank = rankMatch ? Number(rankMatch[1]) : null;
    onUpdateCharacter((prev) => {
      const nextSig = { ...(prev.signatureSpells || {}) };
      const prevExp = Array.isArray(prev.expansionSignatureSpells)
        ? prev.expansionSignatureSpells.filter((sk) => sk !== slotKey)
        : [];
      if (hasSignatureSpells && parsedRank && parsedRank >= 1) {
        if (shouldMarkSig) {
          if (
            nextSig[parsedRank] &&
            nextSig[parsedRank] !== slotKey &&
            hasSignatureExpansion &&
            Math.max(1, getSpellRank(spell)) <= 3 &&
            prevExp.length < 2
          ) {
            prevExp.push(slotKey);
          } else {
            nextSig[parsedRank] = slotKey;
          }
        } else if (nextSig[parsedRank] === slotKey) {
          delete nextSig[parsedRank];
        }
      }
      return {
        ...prev,
        preparedSpells: {
          ...(prev.preparedSpells || {}),
          [slotKey]: {
            ...spell,
            rank: getSpellRank(spell),
            actionCost: getSpellAction(spell)
          }
        },
        signatureSpells: nextSig,
        expansionSignatureSpells: prevExp
      };
    });
    setUnknownSpellPrompt(null);
    setDetailSpell(null);
    setPickerOpen(false);
    setTargetSlotKey(null);
    setTargetSlotRank(null);
    setMarkAsSignatureOnPick(false);
  };

  const clearSlot = (slotKey) => {
    if (!slotKey) return;
    onUpdateCharacter((prev) => {
      const nextPrepared = { ...(prev.preparedSpells || {}) };
      delete nextPrepared[slotKey];
      const nextExpended = { ...(prev.expendedSpellSlots || {}) };
      delete nextExpended[slotKey];
      const nextSig = { ...(prev.signatureSpells || {}) };
      for (const [rk, sk] of Object.entries(nextSig)) {
        if (sk === slotKey) delete nextSig[rk];
      }
      const nextExpSig = Array.isArray(prev.expansionSignatureSpells)
        ? prev.expansionSignatureSpells.filter((sk) => sk !== slotKey)
        : [];
      return {
        ...prev,
        preparedSpells: nextPrepared,
        expendedSpellSlots: nextExpended,
        signatureSpells: nextSig,
        expansionSignatureSpells: nextExpSig
      };
    });
    setDetailSpell(null);
    setTargetSlotKey(null);
    setTargetSlotRank(null);
  };

  const handleConfirmSpellSelection = (spell, forceSignature = null) => {
    const inBook = spellbookIds.includes(spell.id);
    const isInnateChoice = String(targetSlotKey || "").startsWith("innate-choice-");
    if (!inBook && activeClass?.id !== "sorcerer" && !isInnateChoice) {
      setUnknownSpellPrompt({
        spell,
        slotKey: targetSlotKey,
        forceSignature
      });
      return;
    }
    commitSpellToSlot(spell, targetSlotKey, forceSignature);
  };

  const toggleCastSlot = (slotInstanceKey) => {
    onUpdateCharacter((prev) => {
      const exp = prev.expendedSpellSlots || {};
      return {
        ...prev,
        expendedSpellSlots: {
          ...exp,
          [slotInstanceKey]: !exp[slotInstanceKey]
        }
      };
    });
  };

  const setRankPoolExpended = (rank, nextSpent, maxSlots) => {
    const clamped = Math.max(0, Math.min(maxSlots, Number(nextSpent) || 0));
    onUpdateCharacter((prev) => ({
      ...prev,
      expendedPoolSlots: {
        ...(prev.expendedPoolSlots || {}),
        [rank]: clamped
      }
    }));
  };

  const castFromRankPool = (rank, maxSlots) => {
    onUpdateCharacter((prev) => {
      const prevMap = prev.expendedPoolSlots || {};
      const curSpent = Math.max(0, Number(prevMap[rank]) || 0);
      if (curSpent >= maxSlots) return prev;
      return {
        ...prev,
        expendedPoolSlots: {
          ...prevMap,
          [rank]: curSpent + 1
        }
      };
    });
  };

  const flashRestNotice = (msg) => {
    setRestNotice(msg);
    window.clearTimeout(window.__ff2eSpellRestTimer);
    window.__ff2eSpellRestTimer = window.setTimeout(() => setRestNotice(""), 2400);
  };

  // Long Rest: restores regular spell slots, spontaneous pools, Field of Study slots, Focus Points & daily Conjurer/Thaumaturge features
  const handleLongRest = () => {
    onUpdateCharacter((prev) => {
      const exp = prev.expendedSpellSlots || {};
      const keptDaily = Object.fromEntries(
        Object.entries(exp).filter(([k]) => k.startsWith("item-spell-cast-"))
      );
      return {
        ...prev,
        expendedSpellSlots: keptDaily,
        expendedPoolSlots: {},
        lilyPoints: 0,
        dailyFeatureUses: {
          ...(prev.dailyFeatureUses || {}),
          surgingFocus: false,
          miraculousPossibilityUsed: false
        },
        ...(focusPoolStats.hasFocusSystem ? { focusPoints: maxFocusPoints } : {})
      };
    });
    setMiseryLiliesToSpend(0);
    flashRestNotice(
      focusPoolStats.hasFocusSystem
        ? "Long Rest: Spell slots, Focus Points & daily features restored!"
        : "Long Rest: All spell slots restored!"
    );
  };

  // Daily Reset: restores daily magic item & innate spell uses
  const handleDailyReset = () => {
    onUpdateCharacter((prev) => {
      const exp = prev.expendedSpellSlots || {};
      const keptSlots = Object.fromEntries(
        Object.entries(exp).filter(([k]) => !k.startsWith("item-spell-cast-"))
      );
      return {
        ...prev,
        expendedSpellSlots: keptSlots,
        thaumaturgeDaily: {
          ...(prev.thaumaturgeDaily || {}),
          osmoseUsed: false
        },
        dailyFeatureUses: {
          ...(prev.dailyFeatureUses || {}),
          surgingFocus: false,
          miraculousPossibilityUsed: false
        }
      };
    });
    flashRestNotice("Daily Reset: Item & daily spell uses restored!");
  };

  const setFocusPointsValue = (nextVal) => {
    const clamped = Math.max(0, Math.min(maxFocusPoints, Number(nextVal) || 0));
    onUpdateCharacter((prev) => ({
      ...prev,
      focusPoints: clamped
    }));
  };

  const setLilyPointsValue = (nextVal) => {
    const clamped = Math.max(0, Math.min(3, Number(nextVal) || 0));
    onUpdateCharacter((prev) => ({
      ...prev,
      lilyPoints: clamped
    }));
  };

  const handleCastFocusSpell = (spell, extraOpts = {}) => {
    const isCantripFocus = (spell?.traits || []).some(
      (t) => String(t).toLowerCase() === "cantrip"
    );
    if (isCantripFocus) return;
    if (currentFocusPoints <= 0) return;

    const spNameLow = String(spell?.name || "").trim().toLowerCase();
    const generatesLily =
      spNameLow.includes("afflatus solace") || spNameLow.includes("afflatus rapture");
    const isMisery = spNameLow.includes("afflatus misery");

    onUpdateCharacter((prev) => {
      const curFP =
        prev.focusPoints !== undefined && prev.focusPoints !== null
          ? Number(prev.focusPoints)
          : maxFocusPoints;
      const nextFP = Math.max(0, Math.min(maxFocusPoints, curFP - 1));
      const curLilies = Math.max(0, Math.min(3, Number(prev.lilyPoints) || 0));
      let nextLilies = curLilies;
      if (generatesLily) {
        nextLilies = Math.min(3, curLilies + 1);
      } else if (isMisery) {
        const spend = Math.max(0, Math.min(curLilies, Number(extraOpts?.liliesToSpend) || 0));
        nextLilies = Math.max(0, curLilies - spend);
      }
      return {
        ...prev,
        focusPoints: nextFP,
        ...(generatesLily || isMisery ? { lilyPoints: nextLilies } : {})
      };
    });
    if (isMisery) setMiseryLiliesToSpend(0);
  };

  const toggleKnownFocusSpell = (spellId) => {
    onUpdateCharacter((prev) => {
      const existing = Array.isArray(prev.knownFocusSpells)
        ? prev.knownFocusSpells
        : [];
      const hasIt = existing.includes(spellId);
      const nextList = hasIt
        ? existing.filter((id) => id !== spellId)
        : [...existing, spellId];
      return {
        ...prev,
        knownFocusSpells: nextList
      };
    });
  };

  const adjustBonusRank = (rank, delta) => {
    onUpdateCharacter((prev) => {
      const prevMap = prev.bonusSpellsByRank || {};
      const nextVal = Math.max(0, Math.min(10, (Number(prevMap[rank]) || 0) + delta));
      return {
        ...prev,
        bonusSpellsByRank: {
          ...prevMap,
          [rank]: nextVal
        }
      };
    });
  };

  const resetAllBonusSpells = () => {
    onUpdateCharacter((prev) => ({
      ...prev,
      bonusSpellsByRank: {}
    }));
  };

  const activePickerTraditions =
    pickerSysFilter === "FF2E"
      ? FF2E_TRADITIONS
      : pickerSysFilter === "PF2E"
      ? PF2E_TRADITIONS
      : BOTH_TRADITIONS;

  const filteredSpells = useMemo(() => {
    const preFiltered = combinedSpellsCatalog.filter((sp) => {
      // Focus spells belong in the Focus Spells panel, not normal spell slots
      if (sp.isFocus) return false;
      if (sp.isRitual) return false;

      if (pickerSysFilter !== "BOTH" && (sp.system || "FF2E") !== pickerSysFilter) {
        return false;
      }

      const spRank = getSpellRank(sp);
      const spAction = String(getSpellAction(sp)).toLowerCase();
      const spTrads = getSpellTraditions(sp).map((t) => String(t).toLowerCase());

      // Cantrips (rank 0) ONLY appear in cantrip slots, NEVER in ranked level slots!
      if (targetSlotRank === 0) {
        if (spRank !== 0) return false;
      } else if (typeof targetSlotRank === "number" && targetSlotRank > 0) {
        if (spRank < 1 || spRank > targetSlotRank) return false;
        // When not actively searching by name, scope list to the active Rank / Heighten tab
        if (
          !String(searchText || "").trim() &&
          pickerRankFilter !== "all" &&
          typeof pickerRankFilter === "number"
        ) {
          if (spRank !== pickerRankFilter) return false;
        }
      }

      if (
        traditionFilter !== "All" &&
        !spTrads.includes(traditionFilter.toLowerCase())
      ) {
        return false;
      }

      if (
        rarityFilter !== "All" &&
        String(sp.rarity || "Common").toLowerCase() !== rarityFilter.toLowerCase()
      ) {
        return false;
      }

      if (actionFilter !== "All" && spAction !== actionFilter.toLowerCase()) {
        return false;
      }

      if (spellbookOnly && !spellbookIds.includes(sp.id)) return false;

      return true;
    });

    if (!String(searchText || "").trim()) {
      return [...preFiltered].sort((a, b) => {
        const ra = getSpellRank(a);
        const rb = getSpellRank(b);
        if (ra !== rb) return rb - ra; // Higher ranks first when viewing All
        return String(a.name || "").localeCompare(String(b.name || ""), undefined, {
          sensitivity: "base"
        });
      });
    }

    return fuzzyFilterAndSort(
      preFiltered,
      searchText,
      (sp) => sp.name || "",
      (sp) => `${(sp.traits || []).join(" ")} ${sp.description || ""}`
    );
  }, [
    combinedSpellsCatalog,
    pickerSysFilter,
    targetSlotRank,
    pickerRankFilter,
    traditionFilter,
    rarityFilter,
    actionFilter,
    spellbookOnly,
    spellbookIds,
    searchText
  ]);

  const filteredFocusPickerSpells = useMemo(() => {
    const basePool =
      focusShowAllClasses || focusPoolStats.classFocusSpells.length === 0
        ? focusPoolStats.allFocusSpells
        : focusPoolStats.classFocusSpells;
    const sysFiltered = basePool.filter((sp) => {
      if (focusSysFilter === "BOTH") return true;
      return (sp.system || "FF2E") === focusSysFilter;
    });
    if (!String(focusSearch || "").trim()) {
      return [...sysFiltered].sort((a, b) => {
        const ra = getSpellRank(a);
        const rb = getSpellRank(b);
        if (ra !== rb) return ra - rb;
        return String(a.name || "").localeCompare(String(b.name || ""), undefined, {
          sensitivity: "base"
        });
      });
    }
    return fuzzyFilterAndSort(
      sysFiltered,
      focusSearch,
      (sp) => sp.name || "",
      (sp) => `${sp.className || ""} ${(sp.traits || []).join(" ")} ${sp.description || ""}`
    );
  }, [focusPoolStats, focusShowAllClasses, focusSysFilter, focusSearch]);

  // Base slots map by rank (0 = cantrips, 1..10 = ranked)
  const baseSlotsByRank = useMemo(() => {
    const map = {};
    for (const g of primarySpellSlots || []) {
      const isCantrip =
        g.rank === 0 || String(g.label || "").toLowerCase().includes("cantrip");
      const rk = isCantrip ? 0 : Number(g.rank) || 1;
      map[rk] = (map[rk] || 0) + (Number(g.totalSlots) || 0);
    }
    return map;
  }, [primarySpellSlots]);

  const hasCantripExpansion = useMemo(() => {
    const checkList = [];
    for (const [slotKey, val] of Object.entries(character?.selectedFeats || {})) {
      if (!val || typeof val !== "object") continue;
      const m = String(slotKey).match(/(\d+)$/);
      const slotLvl = m ? Number(m[1]) : Number(val.level) || 1;
      if (slotLvl <= level) checkList.push(val);
    }
    for (const [subKey, val] of Object.entries(character?.featSubChoices || {})) {
      if (!val || typeof val !== "object") continue;
      const m = String(subKey).match(/^(\d+)_/);
      const slotLvl = m ? Number(m[1]) : 1;
      if (slotLvl <= level) checkList.push(val);
    }
    return checkList.some((f) =>
      /cantrip\s+expansion/i.test(String(f?.name || ""))
    );
  }, [character?.selectedFeats, character?.featSubChoices, level]);

  const cantripExpansionBonus = hasCantripExpansion ? 2 : 0;
  const totalCantripSlots =
    (baseSlotsByRank[0] || 0) +
    cantripExpansionBonus +
    (Number(bonusSpellsByRank[0]) || 0);
  const hasCantrips = totalCantripSlots > 0;

  // Include any rank 1..10 that has base slots OR bonus slots
  const rankedSpellGroups = useMemo(() => {
    const groups = [];
    for (let rk = 1; rk <= 10; rk += 1) {
      const base = baseSlotsByRank[rk] || 0;
      const bonus = Number(bonusSpellsByRank[rk]) || 0;
      const total = base + bonus;
      if (total > 0) {
        groups.push({
          rank: rk,
          label: `Rank ${rk}`,
          baseSlots: base,
          bonusSlots: bonus,
          totalSlots: total
        });
      }
    }
    return groups;
  }, [baseSlotsByRank, bonusSpellsByRank]);

  // Highest class spell rank (used for Conjurer Healing Font: 4 highest-rank Cure slots)
  const highestClassSpellRank = useMemo(() => {
    let highest = 0;
    for (let rk = 1; rk <= 10; rk += 1) {
      if ((baseSlotsByRank[rk] || 0) > 0) highest = rk;
    }
    return highest;
  }, [baseSlotsByRank]);

  // Projected Signature Spells by target rank:
  // Each Signature Spell (primary or Signature Spell Expansion bonus) learned at rank L can also be cast
  // at every OTHER unlocked rank R >= its base rank without counting against rank R's known spells.
  const projectedSignatureSpellsByRank = useMemo(() => {
    const map = {};
    if (!hasSignatureSpells) return map;
    const unlockedRanks = rankedSpellGroups.map((g) => g.rank);
    const seenPerRank = {};
    const projectEntry = (learnedRank, sigSlotKey, isExpansion = false) => {
      if (!learnedRank || !sigSlotKey) return;
      const sigSpell = preparedSpells[sigSlotKey];
      if (!sigSpell) return;
      const minRank = Math.max(1, getSpellRank(sigSpell));
      for (const targetRk of unlockedRanks) {
        if (targetRk === learnedRank) continue;
        if (targetRk < minRank) continue;
        if (!map[targetRk]) {
          map[targetRk] = [];
          seenPerRank[targetRk] = new Set();
        }
        const dedupKey = String(sigSpell.id || sigSpell.name || sigSlotKey);
        if (seenPerRank[targetRk].has(dedupKey)) continue;
        seenPerRank[targetRk].add(dedupKey);
        map[targetRk].push({
          learnedRank,
          sigSlotKey,
          isExpansion,
          spell: sigSpell
        });
      }
    };
    for (const [learnedRankRaw, sigSlotKey] of Object.entries(signatureSpells || {})) {
      projectEntry(Number(learnedRankRaw), sigSlotKey, false);
    }
    if (hasSignatureExpansion) {
      for (const expSlotKey of expansionSignatureSpells) {
        const m = String(expSlotKey || "").match(/^rank-(\d+)-/);
        const learnedRank = m ? Number(m[1]) : 1;
        projectEntry(learnedRank, expSlotKey, true);
      }
    }
    return map;
  }, [
    hasSignatureSpells,
    hasSignatureExpansion,
    rankedSpellGroups,
    signatureSpells,
    expansionSignatureSpells,
    preparedSpells
  ]);

  const totalBonusCount = ALL_BONUS_RANKS.reduce(
    (sum, rk) => sum + (Number(bonusSpellsByRank[rk]) || 0),
    0
  );

  const expendedDailyCount = useMemo(
    () =>
      Object.entries(expendedSlots).filter(
        ([k, v]) => v && k.startsWith("item-spell-cast-")
      ).length,
    [expendedSlots]
  );

  return (
    <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/90 p-5">
      {/* Long Rest (Spell Slots & Focus Points) + Daily Reset (Magic Items / Innate Daily Uses) */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={handleLongRest}
          className="rounded-xl border border-sky-500/40 bg-sky-500/15 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-sky-200 transition hover:bg-sky-500/25"
        >
          🌙 Long Rest{" "}
          <span className="font-normal normal-case text-sky-300/80">
            ({focusPoolStats.hasFocusSystem ? "Slots & Focus" : "Restore Slots"})
          </span>
        </button>
        <button
          type="button"
          onClick={handleDailyReset}
          className="rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/15 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-fuchsia-200 transition hover:bg-fuchsia-500/25"
        >
          ☀️ Daily Reset{" "}
          <span className="font-normal normal-case text-fuchsia-300/80">
            (Items &amp; Daily Uses{expendedDailyCount > 0 ? ` • ${expendedDailyCount} used` : ""})
          </span>
        </button>
      </div>

      {restNotice && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-center text-xs font-semibold text-emerald-200">
          ✓ {restNotice}
        </div>
      )}

      {/* Caster Header & DC / Attack */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase text-amber-300">
            <span>
              {activeClass?.name || "Spellcaster"}
              {focusPoolStats.hasFocusSystem && !hasCantrips && rankedSpellGroups.length === 0
                ? " • Focus Spellcasting"
                : ""}
            </span>
            {isSpontaneous && (
              <span
                className="rounded border border-amber-500/45 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-extrabold normal-case tracking-normal text-amber-200"
                title="Spontaneous Caster: Casting any known spell spends 1 slot from that rank's shared Spell Slot Pool."
              >
                Spontaneous
              </span>
            )}
            {isPrepared && (
              <span
                className="rounded border border-sky-500/45 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-extrabold normal-case tracking-normal text-sky-200"
                title="Prepared Caster: Each spell slot is prepared and expended individually."
              >
                Prepared
              </span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-lg font-extrabold text-white">
              DC {spellDC} (Attack {spellAttack >= 0 ? `+${spellAttack}` : spellAttack})
            </span>
            {spellCondInfo.penalty > 0 && (
              <span
                title={`Active condition penalty: -${spellCondInfo.penalty} to Spell Attack & DC (${spellCondInfo.sources.join(", ")})`}
                className="rounded border border-rose-500/45 bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] font-extrabold text-rose-200"
              >
                -{spellCondInfo.penalty} Cond ({spellCondInfo.sources[0]})
              </span>
            )}
            <span
              className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/80 px-2 py-0.5"
              title={`Primary Spellcasting Proficiency: ${spellProfs.spellDC.rankLabel} (${spellProfs.spellDC.source})`}
            >
              {[
                { code: "T", rank: 1 },
                { code: "E", rank: 2 },
                { code: "M", rank: 3 },
                { code: "L", rank: 4 }
              ].map((circle) => {
                const active = spellProfs.spellDC.rankNum >= circle.rank;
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
              <span className="ml-1 text-[10px] font-bold text-amber-300">
                {spellProfs.spellDC.rankLabel}
              </span>
            </span>
            {activeClass && (
              <span
                className="rounded-md border border-slate-700/80 bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-300"
                title={`Class DC Proficiency: ${spellProfs.classDC.effectiveRankLabel} (${spellProfs.classDC.source})`}
              >
                Class DC {10 + castingMod + spellProfs.classDC.effectiveProfBonus} ({spellProfs.classDC.effectiveRankCode})
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-400">
            Trained Schools:{" "}
            {effectiveTraditions.length > 0
              ? effectiveTraditions.join(", ")
              : focusPoolStats.hasFocusSystem
              ? `${activeClass?.name || "Class"} Focus Spells`
              : "None (Untrained — add a Spellcasting Dedication or Bonus Spells)"}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {focusPoolStats.hasFocusSystem && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                Focus
              </span>
              <div className="flex items-center gap-1">
                {Array.from({ length: maxFocusPoints }).map((_, idx) => {
                  const filled = idx < currentFocusPoints;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        setFocusPointsValue(
                          filled && idx + 1 === currentFocusPoints
                            ? idx
                            : idx + 1
                        )
                      }
                      title={
                        filled
                          ? `Focus Point ${idx + 1} (available)`
                          : `Focus Point ${idx + 1} (spent — click to restore)`
                      }
                      className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-extrabold transition ${
                        filled
                          ? "border-amber-400 bg-amber-500 text-slate-950"
                          : "border-slate-600 bg-slate-900 text-slate-500 hover:border-amber-400"
                      }`}
                    >
                      ✦
                    </button>
                  );
                })}
              </div>
              <span className="font-mono text-xs font-bold text-amber-200">
                {currentFocusPoints}/{maxFocusPoints}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setBonusModalOpen(true)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:border-amber-400 hover:text-white"
          >
            <span>+ Bonus Spells</span>
            {totalBonusCount > 0 && (
              <span className="rounded-full bg-amber-500 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-slate-950">
                +{totalBonusCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Spellcasting Proficiencies by School of Magic (T / E / M / L Bubbles) */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/90 p-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Spellcasting Proficiencies (By School of Magic)
          </span>
          <span className="text-[10px] text-slate-500">
            Schools without class or dedication training remain Untrained
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {(spellProfs.traditionList || []).map((trad) => {
            const isTrained = trad.rankNum > 0;
            const tradDC = 10 + castingMod + trad.profBonus;
            const tradAtk = castingMod + trad.profBonus;
            return (
              <div
                key={trad.key}
                title={`${trad.label}: ${trad.rankLabel} (${trad.source})`}
                className={`rounded-lg border px-2.5 py-2 transition ${
                  trad.upgradedByFeat
                    ? "border-emerald-500/45 bg-emerald-500/5"
                    : isTrained
                    ? "border-amber-500/40 bg-amber-500/5"
                    : "border-slate-800/80 bg-slate-900/40 opacity-75"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`text-xs font-bold ${
                      isTrained ? "text-slate-100" : "text-slate-400"
                    }`}
                  >
                    {trad.label}
                  </span>
                  {isTrained && (
                    <span className="font-mono text-[10px] font-bold text-amber-300">
                      DC {tradDC}
                    </span>
                  )}
                </div>
                <div className="mt-1.5 flex items-center gap-1">
                  {[
                    { code: "T", rank: 1 },
                    { code: "E", rank: 2 },
                    { code: "M", rank: 3 },
                    { code: "L", rank: 4 }
                  ].map((circle) => {
                    const active = trad.rankNum >= circle.rank;
                    return (
                      <span
                        key={circle.code}
                        className={`flex h-4 w-4 items-center justify-center rounded-full font-mono text-[9px] font-extrabold ${
                          active
                            ? "bg-orange-500 text-white"
                            : "border border-slate-700 bg-slate-950 text-slate-600"
                        }`}
                      >
                        {circle.code}
                      </span>
                    );
                  })}
                  <span className="ml-1 text-[10px] text-slate-400">
                    {trad.rankLabel}
                  </span>
                </div>
                <div className="mt-1 truncate text-[9px] text-slate-500">
                  {isTrained
                    ? `Atk ${tradAtk >= 0 ? `+${tradAtk}` : tradAtk} • ${trad.source}`
                    : "Untrained"}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Thaumaturge Enochian Void State & Round Tracker */}
      {isThaumaturge && (
        <ThaumaturgeEnochianBar
          character={character}
          activeClass={activeClass}
          mods={mods}
          onUpdateCharacter={onUpdateCharacter}
        />
      )}

      {/* Focus Spells / Thaumaturge Manifestations Section (Only shown if class/character has a Focus Point system) */}
      {focusPoolStats.hasFocusSystem && (
        <div className="space-y-3 rounded-xl border border-amber-500/30 bg-slate-950 p-4">
          {focusPoolStats.isManifestationCaster ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                      Astral Cantrips &amp; Manifestations (Focus Pool: {currentFocusPoints}/{maxFocusPoints})
                    </div>
                    {level >= 5 && (
                      <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                        Clear Mind (+1 FP)
                      </span>
                    )}
                    {thaumaturgeState.hasDeepestWellspring && (
                      <span className="rounded border border-violet-400/50 bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-bold text-violet-200">
                        Deepest Wellspring (Full Refocus)
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-300">
                    You start with a focus pool of 2 Focus Points. However, unlike other spellcasters, you don&apos;t gain focus spells that cost Focus Points to cast. Instead, you use your Focus Points to boost or modify your astral cantrips by applying manifestations—specialized modifications that draw on the Void to augment a spell&apos;s power. Whenever you cast an astral cantrip, you can add a manifestation to it by spending 1 Focus Point to add the manifestation effect. You can also gain additional manifestations through feats, allowing you to substitute an astral cantrip&apos;s normal manifestation effect for another one. Unless otherwise noted, you can apply only one manifestation to a given astral cantrip.
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {thaumaturgeState.hasOsmose && (
                    <button
                      type="button"
                      disabled={thaumaturgeState.osmoseUsed || currentFocusPoints >= maxFocusPoints}
                      onClick={() => {
                        onUpdateCharacter((prev) => ({
                          ...prev,
                          focusPoints: Math.min(maxFocusPoints, currentFocusPoints + 1),
                          thaumaturgeDaily: {
                            ...(prev.thaumaturgeDaily || {}),
                            osmoseUsed: true
                          }
                        }));
                        flashRestNotice("Osmose: +1 Focus Point restored (1/day)!");
                      }}
                      title="Osmose (Lv 8, Enochian, 1/day): On failed Will save, target is Stupefied 1 (1 min) and you regain 1 Focus Point"
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition disabled:opacity-40 ${
                        thaumaturgeState.osmoseUsed
                          ? "border-slate-700 bg-slate-800 text-slate-500 line-through"
                          : "border-fuchsia-400/55 bg-fuchsia-500/20 text-fuchsia-100 hover:bg-fuchsia-500/30"
                      }`}
                    >
                      {thaumaturgeState.osmoseUsed
                        ? "Osmose (Used)"
                        : "Osmose (+1 FP • 1/day)"}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={currentFocusPoints >= maxFocusPoints}
                    onClick={() =>
                      setFocusPointsValue(
                        thaumaturgeState.hasDeepestWellspring
                          ? maxFocusPoints
                          : currentFocusPoints + 1
                      )
                    }
                    className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 ${
                      thaumaturgeState.hasDeepestWellspring
                        ? "border-violet-400/60 bg-violet-500/20 text-violet-100 hover:bg-violet-500/30"
                        : "border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
                    }`}
                  >
                    {thaumaturgeState.hasDeepestWellspring
                      ? "Refocus (Full Refill — Deepest Wellspring)"
                      : "Refocus (+1 FP)"}
                  </button>
                </div>
              </div>

              {thaumaturgeState.hasManafont && currentFocusPoints === 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/45 bg-amber-950/30 px-3 py-2 text-xs text-amber-100">
                  <span>
                    <strong>Manafont Ready (0 FP • 1/hr):</strong> Spend{" "}
                    <strong className="font-mono text-rose-300">
                      {heightenedRank * 4} HP
                    </strong>{" "}
                    (4 × Cantrip Rank {heightenedRank}) instead of 1 Focus Point to Manifest any Astral Cantrip below!
                  </span>
                </div>
              )}

              {(focusPoolStats.manifestations || []).length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-800 bg-slate-900/50 p-3 text-center text-xs text-slate-400">
                  Select a <strong>Field of Study</strong> on the Build tab to unlock your Empowered Astral Cantrips and Manifestations.
                </div>
              ) : (
                <div className="space-y-2">
                  {(focusPoolStats.manifestations || []).map((man) => {
                    const matchedBaseSpell = man.cantripName
                      ? combinedSpellsCatalog.find(
                          (sp) =>
                            String(sp.name || "").trim().toLowerCase() ===
                            String(man.cantripName || "").trim().toLowerCase()
                        )
                      : null;
                    const manPreview = computeManifestationPreview(
                      man,
                      level,
                      Number(mods?.INT ?? castingMod ?? 0)
                    );
                    const canManafont =
                      currentFocusPoints === 0 && thaumaturgeState.hasManafont;
                    const manafontCost = heightenedRank * 4;
                    return (
                      <div
                        key={man.id}
                        className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/75 p-2.5 text-xs"
                      >
                        <button
                          type="button"
                          disabled={currentFocusPoints <= 0 && !canManafont}
                          onClick={() => {
                            if (currentFocusPoints > 0) {
                              setFocusPointsValue(currentFocusPoints - 1);
                            } else if (canManafont) {
                              onUpdateCharacter((prev) => ({
                                ...prev,
                                currentHP: Math.max(
                                  0,
                                  (Number(prev.currentHP) || 0) - manafontCost
                                )
                              }));
                              flashRestNotice(
                                `Manafont: Triggered ${man.name} (-${manafontCost} HP)!`
                              );
                            }
                          }}
                          title={
                            currentFocusPoints > 0
                              ? `Spend 1 Focus Point to Manifest ${man.name}`
                              : canManafont
                              ? `Manafont (1/hr): Lose ${manafontCost} HP to Manifest ${man.name} at 0 FP`
                              : "No Focus Points remaining"
                          }
                          className={`rounded-md border px-2.5 py-1.5 font-bold transition ${
                            currentFocusPoints > 0
                              ? "border-amber-500/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
                              : canManafont
                              ? "border-rose-400/60 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30"
                              : "cursor-not-allowed border-slate-700 bg-slate-800 text-slate-500"
                          }`}
                        >
                          {currentFocusPoints > 0
                            ? "Manifest (1 FP)"
                            : canManafont
                            ? `Manafont (-${manafontCost} HP)`
                            : "Manifest (1 FP)"}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setDetailSpell({
                              spell: {
                                id: man.id,
                                name: `${man.name} — Manifestation`,
                                rank: 0,
                                traits: man.traits || ["Thaumaturge", "Manifestation"],
                                traditions: ["Thaumaturgy"],
                                description: man.description || ""
                              },
                              canAssignToSlot: false,
                              fromFilledSlot: false
                            })
                          }
                          className="flex min-w-0 flex-1 flex-col gap-1 px-2 py-1 text-left"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-white">{man.name}</span>
                              <span className="rounded bg-fuchsia-500/20 px-1.5 py-0.5 text-[10px] font-bold text-fuchsia-200">
                                {man.source}
                              </span>
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                                Cantrip Rank {heightenedRank}
                              </span>
                            </div>
                            <span className="shrink-0 text-[11px] font-bold text-amber-300">
                              Read Manifestation
                            </span>
                          </div>
                          {manPreview && (
                            <div
                              title={manPreview.detail}
                              className={`inline-flex w-fit max-w-full items-center rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${
                                manPreview.tone === "rose"
                                  ? "border-rose-500/40 bg-rose-500/15 text-rose-200"
                                  : manPreview.tone === "sky"
                                  ? "border-sky-500/40 bg-sky-500/15 text-sky-200"
                                  : manPreview.tone === "emerald"
                                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                                  : manPreview.tone === "amber"
                                  ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                                  : "border-violet-500/40 bg-violet-500/15 text-violet-200"
                              }`}
                            >
                              ✦ {manPreview.badge}
                            </div>
                          )}
                        </button>

                        {matchedBaseSpell && (
                          <button
                            type="button"
                            onClick={() =>
                              setDetailSpell({
                                spell: matchedBaseSpell,
                                canAssignToSlot: false,
                                fromFilledSlot: false
                              })
                            }
                            className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-semibold text-sky-300 hover:border-sky-400"
                          >
                            Base Cantrip
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            (() => {
              const ownedFeatNames = getOwnedFeatNamesLower(character);
              const FULL_REFILL_REFOCUS_FEATS = [
                ["twinned focus", "Twinned Focus"],
                ["white magic focus", "White Magic Focus"],
                ["heaven's focus", "Heaven's Focus"],
                ["inspirational focus", "Inspirational Focus"],
                ["uncanny focus", "Uncanny Focus"],
                ["contract focus", "Contract Focus"],
                ["phantasmal focus", "Phantasmal Focus"],
                ["fate's fulfillment", "Fate's Fulfillment"],
                ["devoted focus", "Devoted Focus"],
                ["meditation", "Meditation"],
                ["vessel focus", "Vessel Focus"],
                ["seed focus", "SeeD Focus"],
                ["deepest wellspring", "Deepest Wellspring"]
              ];
              const matchedFullRefill = FULL_REFILL_REFOCUS_FEATS.find(
                ([key]) => ownedFeatNames.has(key) || allOwnedFeatNames.has(key)
              );
              const fullRefillFeatName = matchedFullRefill
                ? matchedFullRefill[1]
                : hasWhiteMagicFocus
                ? "White Magic Focus"
                : null;
              const isReaperClass =
                String(activeClass?.id || character?.classId || "").toLowerCase() === "reaper";
              const smitingSub = getReaperFeatSubChoice(character, "smiting breath");
              const smitingAreaName = smitingSub?.breathArea?.name || null;
              const surgingFocusUsed = Boolean(character?.dailyFeatureUses?.surgingFocus);
              const toggleSynergy = (synId) => {
                onUpdateCharacter?.((prev) => ({
                  ...prev,
                  activeSynergies: {
                    ...(prev.activeSynergies || {}),
                    [synId]: !(prev.activeSynergies || {})[synId]
                  }
                }));
              };
              const handleRefocusClick = () => {
                const targetFP = fullRefillFeatName
                  ? maxFocusPoints
                  : Math.min(maxFocusPoints, currentFocusPoints + 1);
                onUpdateCharacter((prev) => ({
                  ...prev,
                  focusPoints: targetFP,
                  ...(hasBloodLily ? { lilyPoints: 0 } : {})
                }));
                if (hasBloodLily) setMiseryLiliesToSpend(0);
              };
              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                        {isReaperClass
                          ? `Avatar Spells / Focus Spells (Auto-Heightened to Rank ${heightenedRank})`
                          : `Focus Spells (Auto-Heightened to Rank ${heightenedRank})`}
                      </div>
                      <p className="text-[11px] text-slate-400">
                        {fullRefillFeatName
                          ? `Casting a Focus Spell spends 1 Focus Point. ${fullRefillFeatName}: Refocusing completely refills your Focus Pool${hasBloodLily ? " and converts Lily Points back into Focus Points" : ""}!`
                          : `Casting a Focus Spell spends 1 Focus Point. Refocus for 10 minutes to regain 1 Focus Point${hasBloodLily ? " (converting Lily Points back to Focus Points)" : ""}.`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {hasSurgingFocus && (
                        <button
                          type="button"
                          disabled={surgingFocusUsed || currentFocusPoints >= maxFocusPoints}
                          onClick={() => {
                            onUpdateCharacter((prev) => ({
                              ...prev,
                              focusPoints: Math.min(maxFocusPoints, currentFocusPoints + 1),
                              dailyFeatureUses: {
                                ...(prev.dailyFeatureUses || {}),
                                surgingFocus: true
                              }
                            }));
                            flashRestNotice("Surging Focus: Regained 1 Focus Point (1/day used).");
                          }}
                          title="Free Action (1/day): When an ally falls to 0 HP, instantly regain 1 Focus Point."
                          className="rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-40"
                        >
                          {surgingFocusUsed
                            ? "Surging Focus (Used)"
                            : "Surging Focus (+1 FP • 1/day)"}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={currentFocusPoints >= maxFocusPoints && (!hasBloodLily || lilyPoints === 0)}
                        onClick={handleRefocusClick}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 ${
                          fullRefillFeatName
                            ? "border-violet-400/60 bg-violet-500/20 text-violet-100 hover:bg-violet-500/30"
                            : "border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
                        }`}
                      >
                        {fullRefillFeatName
                          ? `Refocus (Full Refill — ${fullRefillFeatName})`
                          : "Refocus (+1 FP)"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFocusSearch("");
                          setFocusPickerOpen(true);
                        }}
                        className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
                      >
                        + Add Focus Spell
                      </button>
                    </div>
                  </div>

                  {/* Conjurer Blood Lily Tracker (Afflatus Solace / Misery / Rapture) */}
                  {hasBloodLily && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-950/25 px-3 py-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold uppercase tracking-wider text-rose-300">
                          Blood Lily
                        </span>
                        <div className="flex items-center gap-1.5">
                          {[1, 2, 3].map((idx) => {
                            const filled = idx <= lilyPoints;
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() =>
                                  setLilyPointsValue(
                                    filled && idx === lilyPoints ? idx - 1 : idx
                                  )
                                }
                                title={
                                  filled
                                    ? `Lily Point ${idx} active (click to toggle)`
                                    : `Add Lily Point ${idx}`
                                }
                                className={`flex h-5 w-5 items-center justify-center rounded-full border text-[11px] font-bold transition ${
                                  filled
                                    ? "border-rose-300 bg-rose-500 text-white shadow-[0_0_8px_rgba(244,63,94,0.65)]"
                                    : "border-slate-600 bg-slate-900 text-slate-500 hover:border-rose-400"
                                }`}
                              >
                                ❀
                              </button>
                            );
                          })}
                        </div>
                        <span className="font-mono text-[11px] font-bold text-rose-200">
                          {lilyPoints}/3 Lilies
                        </span>
                      </div>
                      <span className="text-[11px] text-rose-200/80">
                        Casting <strong>Afflatus Solace</strong> or <strong>Rapture</strong> adds +1 Lily • Spend on <strong>Afflatus Misery</strong> or Refocus to reset
                      </span>
                    </div>
                  )}

                  {isReaperClass && (
                    <div className="rounded-lg border border-violet-500/35 bg-violet-950/25 px-3 py-2 text-[11px] text-violet-100">
                      <span className="font-bold text-violet-300">Avatar Spells Rule:</span>{" "}
                      Saves use your <strong>Reaper Class DC</strong>{" "}
                      {spellDC ? `(DC ${spellDC})` : ""}, and spell attack rolls use your{" "}
                      <strong>Equipped Weapon / Unarmed Attack Roll</strong>
                      {ownedFeatNames.has("harpe") ? " (or Mystic Harpe if chosen)" : ""}.
                    </div>
                  )}

                  {knownFocusSpells.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-800 bg-slate-900/50 p-3 text-center text-xs text-slate-400">
                      No Focus Spells added yet. Click <strong>+ Add Focus Spell</strong> to add your {activeClass?.name || "class"} focus spells.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {knownFocusSpells.map((fsp) => {
                        const isFocusCantrip = (fsp.traits || []).some(
                          (t) => String(t).toLowerCase() === "cantrip"
                        );
                        const fspNameLow = String(fsp.name || "").toLowerCase();
                        const isAfflatusMisery = fspNameLow.includes("afflatus misery");
                        const isLilyGenerator =
                          fspNameLow.includes("afflatus solace") ||
                          fspNameLow.includes("afflatus rapture");
                        const clampedMiseryLilies = Math.min(miseryLiliesToSpend, lilyPoints);
                        const miseryDmg = isAfflatusMisery
                          ? computeAfflatusMiseryDamage(heightenedRank, clampedMiseryLilies)
                          : null;
                        const fspEffect = computeSpellHeightenedEffect(
                          fsp,
                          heightenedRank,
                          { castingMod, healingHands: hasHealingHands }
                        );
                        const fspSynergies = getSynergiesForAbilityName(fsp.name, character);
                        const isSmiting = fspNameLow.includes("smiting breath");
                        return (
                          <div
                            key={fsp.id}
                            className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-900/70 p-2 text-xs"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={!isFocusCantrip && currentFocusPoints <= 0}
                                onClick={() =>
                                  handleCastFocusSpell(
                                    fsp,
                                    isAfflatusMisery
                                      ? { liliesToSpend: clampedMiseryLilies }
                                      : {}
                                  )
                                }
                                className={`rounded-md border px-2.5 py-1.5 font-bold transition ${
                                  isFocusCantrip
                                    ? "border-sky-500/40 bg-sky-500/15 text-sky-200"
                                    : currentFocusPoints > 0
                                    ? "border-amber-500/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
                                    : "border-slate-700 bg-slate-800 text-slate-500 cursor-not-allowed"
                                }`}
                              >
                                {isFocusCantrip
                                  ? "Cantrip"
                                  : isLilyGenerator
                                  ? "Cast (1 FP → +1 ❀)"
                                  : isAfflatusMisery && clampedMiseryLilies > 0
                                  ? `Cast (1 FP + ${clampedMiseryLilies} ❀)`
                                  : "Cast (1 FP)"}
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  setDetailSpell({
                                    spell: fsp,
                                    castRank: heightenedRank,
                                    canAssignToSlot: false,
                                    fromFilledSlot: false
                                  })
                                }
                                className="flex flex-1 items-center justify-between gap-2 px-2 py-1 text-left"
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold text-white">{fsp.name}</span>
                                  <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                                    Focus {heightenedRank}
                                  </span>
                                  {isSmiting && smitingAreaName && (
                                    <span className="rounded border border-cyan-500/40 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-bold text-cyan-200">
                                      Area: {smitingAreaName}
                                    </span>
                                  )}
                                  {isAfflatusMisery && miseryDmg ? (
                                    <span
                                      className="rounded border border-rose-500/45 bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-100"
                                      title={`Afflatus Misery at Focus Rank ${heightenedRank} with ${clampedMiseryLilies} Lily Point(s)`}
                                    >
                                      {miseryDmg.label}
                                    </span>
                                  ) : (
                                    fspEffect?.effectLabel && (
                                      <span
                                        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                          fspEffect.effectKind === "healing"
                                            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                                            : fspEffect.effectKind === "temp-hp"
                                            ? "border-sky-500/40 bg-sky-500/15 text-sky-200"
                                            : "border-rose-500/40 bg-rose-500/15 text-rose-200"
                                        }`}
                                        title={`Calculated at Rank ${heightenedRank}`}
                                      >
                                        {fspEffect.effectLabel}
                                      </span>
                                    )
                                  )}
                                  {fsp._autoGranted && (
                                    <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                      Auto-Granted
                                    </span>
                                  )}
                                </div>
                                {fsp.actionCost && <ActionGlyph cost={fsp.actionCost} />}
                              </button>

                              {!fsp._autoGranted && (
                                <button
                                  type="button"
                                  onClick={() => toggleKnownFocusSpell(fsp.id)}
                                  title="Remove Focus Spell"
                                  className="rounded border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500/20"
                                >
                                  ×
                                </button>
                              )}
                            </div>

                            {/* Afflatus Misery Interactive Blood Lily Spender */}
                            {isAfflatusMisery && (
                              <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-1.5 text-[11px]">
                                <span className="font-bold text-rose-300">
                                  Spend Lily Points (+{miseryDmg?.perPacketDice || 4}d8 each):
                                </span>
                                {[0, 1, 2, 3].map((cnt) => {
                                  const disabled = cnt > lilyPoints;
                                  const active = clampedMiseryLilies === cnt;
                                  return (
                                    <button
                                      key={cnt}
                                      type="button"
                                      disabled={disabled}
                                      onClick={() => setMiseryLiliesToSpend(cnt)}
                                      className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold transition ${
                                        disabled
                                          ? "cursor-not-allowed border-slate-800 bg-slate-950 text-slate-600"
                                          : active
                                          ? "border-rose-400 bg-rose-500/30 text-white"
                                          : "border-slate-700 bg-slate-950 text-slate-300 hover:border-rose-400/60"
                                      }`}
                                    >
                                      {cnt} ❀
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            {fspSynergies.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 border-t border-slate-800/80 pt-1.5">
                                {fspSynergies.map((syn) => {
                                  const enabled = Boolean(character?.activeSynergies?.[syn.id]);
                                  return (
                                    <label
                                      key={syn.id}
                                      title={syn.shortEffect}
                                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                                        enabled
                                          ? "border-violet-400/70 bg-violet-500/25 text-violet-100"
                                          : "border-slate-700 bg-slate-950/80 text-slate-300 hover:border-violet-500/50"
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={enabled}
                                        onChange={() => toggleSynergy(syn.id)}
                                        className="h-3 w-3 accent-violet-500"
                                      />
                                      <span>✦ {syn.label}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()
          )}
        </div>
      )}

      {/* Cantrips & Ranked Spell Slots */}
      {!hasCantrips && rankedSpellGroups.length === 0 ? (
        !focusPoolStats.hasFocusSystem &&
        !(innateSpells?.fixedSpells?.length > 0) &&
        !(innateSpells?.choiceSlots?.length > 0) &&
        !(itemGrantedSpells?.length > 0) && (
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs text-slate-400">
            <strong>{activeClass?.name || "This class"}</strong> has no cantrips or
            spell slots at Level {level}. Use <strong>+ Bonus Spells</strong> above to add
            bonus slots from feats, ancestries, or dedications.
          </div>
        )
      ) : (
        <>
          {hasCantrips && (
            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                <div className="flex flex-wrap items-center gap-2">
                  <span>
                    Cantrips (Heightened Rank {heightenedRank} • {totalCantripSlots} Slots)
                  </span>
                  {hasCantripExpansion && (
                    <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold normal-case tracking-normal text-amber-200">
                      +2 Cantrip Expansion
                    </span>
                  )}
                </div>
                <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  At-Will (Unlimited)
                </span>
              </div>
              {Array.from({ length: totalCantripSlots }).map((_, idx) => {
                const slotKey = `cantrip-${idx}`;
                const chosen = preparedSpells[slotKey];
                const cantripEffect = chosen
                  ? computeSpellHeightenedEffect(chosen, heightenedRank, {
                      castingMod
                    })
                  : null;
                const thmCantripBonus = chosen
                  ? getThaumaturgeSpellDamageBonus(
                      character,
                      activeClass,
                      chosen,
                      heightenedRank,
                      cantripEffect,
                      { isCantrip: true }
                    )
                  : null;
                return (
                  <button
                    key={slotKey}
                    type="button"
                    onClick={() => handleSlotClick(slotKey, 0, chosen)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-left text-xs transition hover:border-amber-400"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={
                          chosen
                            ? "font-bold text-white"
                            : "font-semibold text-rose-400"
                        }
                      >
                        {chosen ? chosen.name : "Not Selected"}
                      </span>
                      {cantripEffect?.activeTierName && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                          {cantripEffect.activeTierName}
                        </span>
                      )}
                      {cantripEffect?.effectLabel && (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            openSpellDamageBreakdown(
                              chosen,
                              heightenedRank,
                              cantripEffect,
                              thmCantripBonus
                            );
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              e.stopPropagation();
                              openSpellDamageBreakdown(
                                chosen,
                                heightenedRank,
                                cantripEffect,
                                thmCantripBonus
                              );
                            }
                          }}
                          className={`cursor-pointer rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold transition hover:brightness-125 ${
                            cantripEffect.effectKind === "healing"
                              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                              : cantripEffect.effectKind === "temp-hp"
                              ? "border-sky-500/40 bg-sky-500/15 text-sky-200"
                              : thmCantripBonus
                              ? "border-rose-400/60 bg-rose-500/20 text-rose-100"
                              : "border-rose-500/40 bg-rose-500/15 text-rose-200"
                          }`}
                          title={
                            thmCantripBonus
                              ? `Click for Spell Damage Math — includes ${thmCantripBonus.shortLabel}`
                              : `Click for Cantrip Rank ${heightenedRank} Spell Math`
                          }
                        >
                          {cantripEffect.effectLabel}
                          {thmCantripBonus ? ` (+${thmCantripBonus.bonus})` : ""}
                        </span>
                      )}
                      {thmCantripBonus && (
                        <span
                          className="rounded border border-fuchsia-500/40 bg-fuchsia-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-fuchsia-200"
                          title={thmCantripBonus.note}
                        >
                          {thmCantripBonus.shortLabel}
                        </span>
                      )}
                    </div>
                    {chosen?.actionCost && <ActionGlyph cost={chosen.actionCost} />}
                  </button>
                );
              })}

              {/* Thaumaturge Field of Study Empowered Cantrips */}
              {isThaumaturge && fieldOfStudyCantrips.length > 0 && (
                <div className="mt-3 space-y-2 border-t border-fuchsia-500/25 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-fuchsia-300">
                      Field of Study — Empowered Cantrips
                      {activeSubclass?.name ? ` • ${activeSubclass.name}` : ""}
                    </span>
                    <span className="rounded border border-fuchsia-500/35 bg-fuchsia-500/10 px-2 py-0.5 text-[10px] font-bold text-fuchsia-200">
                      Bonus Cantrips
                    </span>
                  </div>
                  {fieldOfStudyCantrips.map((entry) => {
                    const cEffect = entry.spell
                      ? computeSpellHeightenedEffect(entry.spell, heightenedRank, {
                          castingMod
                        })
                      : null;
                    const thmEmpBonus = entry.spell
                      ? getThaumaturgeSpellDamageBonus(
                          character,
                          activeClass,
                          entry.spell,
                          heightenedRank,
                          cEffect,
                          { isCantrip: true }
                        )
                      : null;
                    return (
                      <button
                        key={entry.name}
                        type="button"
                        onClick={() => {
                          if (entry.spell) {
                            setDetailSpell({
                              spell: entry.spell,
                              castRank: heightenedRank,
                              canAssignToSlot: false,
                              fromFilledSlot: false
                            });
                          }
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-lg border border-fuchsia-500/30 bg-fuchsia-500/5 px-3 py-2 text-left text-xs transition hover:border-fuchsia-400"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                            At-Will
                          </span>
                          <span className="font-bold text-white">{entry.name}</span>
                          {cEffect?.activeTierName && (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                              {cEffect.activeTierName}
                            </span>
                          )}
                          {cEffect?.effectLabel && (
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                openSpellDamageBreakdown(
                                  entry.spell,
                                  heightenedRank,
                                  cEffect,
                                  thmEmpBonus
                                );
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  openSpellDamageBreakdown(
                                    entry.spell,
                                    heightenedRank,
                                    cEffect,
                                    thmEmpBonus
                                  );
                                }
                              }}
                              className={`cursor-pointer rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold transition hover:brightness-125 ${
                                cEffect.effectKind === "healing"
                                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                                  : cEffect.effectKind === "temp-hp"
                                  ? "border-sky-500/40 bg-sky-500/15 text-sky-200"
                                  : thmEmpBonus
                                  ? "border-rose-400/60 bg-rose-500/20 text-rose-100"
                                  : "border-rose-500/40 bg-rose-500/15 text-rose-200"
                              }`}
                              title={
                                thmEmpBonus
                                  ? `Click for Spell Damage Math — includes ${thmEmpBonus.shortLabel}`
                                  : `Click for Cantrip Rank ${heightenedRank} Spell Math`
                              }
                            >
                              {cEffect.effectLabel}
                              {thmEmpBonus ? ` (+${thmEmpBonus.bonus})` : ""}
                            </span>
                          )}
                          {thmEmpBonus && (
                            <span
                              className="rounded border border-fuchsia-500/40 bg-fuchsia-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-fuchsia-200"
                              title={thmEmpBonus.note}
                            >
                              {thmEmpBonus.shortLabel}
                            </span>
                          )}
                        </div>
                        {entry.spell?.actionCost && (
                          <ActionGlyph cost={entry.spell.actionCost} />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Conjurer Healing Font (+4 Highest-Rank Cure Spell Slots) */}
          {hasHealingFont && highestClassSpellRank > 0 && (() => {
            const fontTotal = 4;
            const fontSpent = Math.min(
              fontTotal,
              Math.max(0, Number(expendedPoolSlots.healingFont) || 0)
            );
            const fontRemaining = Math.max(0, fontTotal - fontSpent);
            const fontEffect = healingFontCureSpell
              ? computeSpellHeightenedEffect(
                  healingFontCureSpell,
                  highestClassSpellRank,
                  { castingMod, healingHands: hasHealingHands }
                )
              : null;
            return (
              <div className="space-y-2.5 rounded-xl border border-emerald-500/40 bg-slate-950 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>
                      Healing Font (Rank {highestClassSpellRank} • {fontTotal} Cure Slots)
                    </span>
                    <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold normal-case tracking-normal text-emerald-200">
                      Highest Rank
                    </span>
                    {hasHealingHands && (
                      <span className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold normal-case tracking-normal text-amber-200">
                        Healing Hands (d10s)
                      </span>
                    )}
                  </div>

                  <div
                    className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 normal-case tracking-normal"
                    title="Healing Font Pool — 4 additional Cure slots at your highest Conjurer spell rank. Restores on Long Rest."
                  >
                    <div className="flex items-center gap-1.5">
                      {Array.from({ length: fontTotal }).map((_, orbIdx) => {
                        const isAvailable = orbIdx < fontRemaining;
                        return (
                          <button
                            key={orbIdx}
                            type="button"
                            aria-label={`Healing Font Slot ${orbIdx + 1}`}
                            onClick={() => {
                              const nextRemaining =
                                isAvailable && orbIdx + 1 === fontRemaining
                                  ? orbIdx
                                  : orbIdx + 1;
                              setRankPoolExpended(
                                "healingFont",
                                fontTotal - nextRemaining,
                                fontTotal
                              );
                            }}
                            title={
                              isAvailable
                                ? `Healing Font Slot ${orbIdx + 1} available (click to spend)`
                                : `Healing Font Slot ${orbIdx + 1} spent (click to restore)`
                            }
                            className={`h-4 w-4 rounded-full border transition ${
                              isAvailable
                                ? "border-emerald-300 bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.5)]"
                                : "border-slate-600 bg-slate-900 hover:border-emerald-400"
                            }`}
                          />
                        );
                      })}
                    </div>
                    <span
                      className={`font-mono text-[11px] font-bold ${
                        fontRemaining > 0 ? "text-emerald-200" : "text-slate-400"
                      }`}
                    >
                      {fontRemaining}/{fontTotal} Remaining
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-1.5 text-xs">
                  <button
                    type="button"
                    disabled={fontRemaining <= 0}
                    onClick={() => castFromRankPool("healingFont", fontTotal)}
                    title={
                      fontRemaining <= 0
                        ? "No Healing Font slots remaining"
                        : `Cast Rank ${highestClassSpellRank} Cure (${fontRemaining} left)`
                    }
                    className={`rounded border px-2.5 py-1.5 font-semibold transition ${
                      fontRemaining > 0
                        ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30"
                        : "cursor-not-allowed border-slate-700 bg-slate-800 text-slate-500"
                    }`}
                  >
                    {fontRemaining <= 0 ? "0 Left" : "Cast"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (healingFontCureSpell) {
                        setDetailSpell({
                          spell: healingFontCureSpell,
                          castRank: highestClassSpellRank,
                          canAssignToSlot: false,
                          fromFilledSlot: false
                        });
                      }
                    }}
                    className="flex flex-1 items-center justify-between gap-2 px-2 py-1 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-white">
                        {healingFontCureSpell?.name || "Cure I"}
                      </span>
                      {fontEffect?.activeTierName && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                          {fontEffect.activeTierName}
                        </span>
                      )}
                      {fontEffect?.effectLabel && (
                        <span
                          className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-200"
                          title={`Calculated at Rank ${highestClassSpellRank}${hasHealingHands ? " (Healing Hands d10s)" : ""}`}
                        >
                          {fontEffect.effectLabel}
                        </span>
                      )}
                    </div>
                    {healingFontCureSpell?.actionCost && (
                      <ActionGlyph cost={healingFontCureSpell.actionCost} />
                    )}
                  </button>
                </div>

                {/* Active Cure / Healing Font Modifier Pills */}
                {cureModifierPills.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {cureModifierPills.map((pill) => (
                      <span
                        key={pill.id}
                        title={pill.detail}
                        className="rounded-md border border-emerald-500/30 bg-emerald-950/35 px-2 py-0.5 text-[10px] font-semibold text-emerald-200"
                      >
                        ✦ {pill.label}
                      </span>
                    ))}
                  </div>
                )}

                {/* Channeled Esuna (Lv 8): Interactive Quick-Cast / Inspect Chips */}
                {hasChanneledEsuna && (
                  <div className="space-y-1.5 rounded-lg border border-sky-500/30 bg-sky-950/20 p-2.5">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                      Channeled Esuna — Sacrifice 1 Healing Font Slot (Heightened to Rank {highestClassSpellRank})
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {channeledEsunaSpells.map((entry) => (
                        <div
                          key={entry.name}
                          className="flex items-center justify-between gap-2 rounded-md border border-slate-800 bg-slate-900/80 px-2 py-1.5 text-xs"
                        >
                          <button
                            type="button"
                            disabled={!entry.spell}
                            onClick={() => {
                              if (entry.spell) {
                                setDetailSpell({
                                  spell: entry.spell,
                                  castRank: highestClassSpellRank,
                                  canAssignToSlot: false,
                                  fromFilledSlot: false
                                });
                              }
                            }}
                            className="flex flex-1 items-center gap-1.5 text-left font-bold text-sky-200 hover:text-white disabled:opacity-60"
                          >
                            <span>{entry.name}</span>
                            {entry.spell?.actionCost && (
                              <ActionGlyph cost={entry.spell.actionCost} />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={fontRemaining <= 0}
                            onClick={() => castFromRankPool("healingFont", fontTotal)}
                            className={`rounded border px-2 py-0.5 text-[11px] font-bold transition ${
                              fontRemaining > 0
                                ? "border-sky-500/45 bg-sky-500/20 text-sky-100 hover:bg-sky-500/30"
                                : "cursor-not-allowed border-slate-700 bg-slate-800 text-slate-500"
                            }`}
                          >
                            Cast (1 Font)
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Conjurer Utility Banners: Eternal Blessing, Miraculous Possibility, Elemental Summons */}
          {(hasEternalBlessing || hasMiraculousPossibility || hasElementalSummons) && (
            <div className="space-y-2">
              {hasEternalBlessing && (() => {
                const blessRank = Math.ceil(level / 2);
                const dismissed = Boolean(character?.eternalBlessingDismissed);
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-950/20 px-3.5 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold uppercase tracking-wider text-amber-300">
                        Eternal Blessing (Rank {blessRank} Bless • 15 ft)
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                          dismissed
                            ? "bg-slate-800 text-slate-400"
                            : "bg-emerald-500/20 text-emerald-200"
                        }`}
                      >
                        {dismissed
                          ? "Dismissed (returns after 1 min)"
                          : "Active: +1 Status Bonus to Attack Rolls"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateCharacter((prev) => ({
                          ...prev,
                          eternalBlessingDismissed: !prev.eternalBlessingDismissed
                        }))
                      }
                      className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25"
                    >
                      {dismissed ? "Resume Aura" : "Dismiss Aura"}
                    </button>
                  </div>
                );
              })()}

              {hasMiraculousPossibility && (() => {
                const designatedRank = Number(character?.miraculousPossibilityRank) || Math.min(9, highestClassSpellRank);
                const maxWildRank = Math.max(1, designatedRank - 2);
                const usedToday = Boolean(character?.dailyFeatureUses?.miraculousPossibilityUsed);
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-500/35 bg-violet-950/20 px-3.5 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold uppercase tracking-wider text-violet-300">
                        Miraculous Possibility (1/day)
                      </span>
                      <span className="text-[11px] text-slate-300">
                        Set aside a{" "}
                        <select
                          value={designatedRank}
                          onChange={(e) =>
                            onUpdateCharacter((prev) => ({
                              ...prev,
                              miraculousPossibilityRank: Number(e.target.value)
                            }))
                          }
                          aria-label="Miraculous Possibility Designated Slot Rank"
                          className="mx-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] font-bold text-violet-200"
                        >
                          {Array.from({ length: Math.max(1, highestClassSpellRank - 2) }, (_, i) => i + 3).map((rk) => (
                            <option key={rk} value={rk}>
                              Rank {rk}
                            </option>
                          ))}
                        </select>{" "}
                        slot → cast any Conjury spell up to <strong>Rank {maxWildRank}</strong>!
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateCharacter((prev) => ({
                          ...prev,
                          dailyFeatureUses: {
                            ...(prev.dailyFeatureUses || {}),
                            miraculousPossibilityUsed: !usedToday
                          }
                        }))
                      }
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                        usedToday
                          ? "border-slate-700 bg-slate-900 text-slate-400"
                          : "border-violet-400/50 bg-violet-500/20 text-violet-100 hover:bg-violet-500/30"
                      }`}
                    >
                      {usedToday ? "Used Today (Click to Undo)" : "Mark Used (1/day)"}
                    </button>
                  </div>
                );
              })()}

              {hasElementalSummons && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/35 bg-cyan-950/20 px-3.5 py-2.5 text-xs">
                  <div className="text-[11px] text-cyan-100">
                    <span className="font-extrabold uppercase tracking-wider text-cyan-300">
                      Elemental Summons:
                    </span>{" "}
                    Spend 10 minutes to swap any known spell (Rank 2+) for{" "}
                    <strong>Summon Elemental</strong> for 1 hour (also unlocked on the{" "}
                    <strong>Pets</strong> tab!).
                  </div>
                  {summonElementalSpell && (
                    <button
                      type="button"
                      onClick={() =>
                        setDetailSpell({
                          spell: summonElementalSpell,
                          castRank: Math.max(2, highestClassSpellRank),
                          canAssignToSlot: false,
                          fromFilledSlot: false
                        })
                      }
                      className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-500/25"
                    >
                      Read Summon Elemental
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {rankedSpellGroups.map((group) => {
            const spentInPool = Math.min(
              group.totalSlots,
              Math.max(0, Number(expendedPoolSlots[group.rank]) || 0)
            );
            const remainingInPool = Math.max(0, group.totalSlots - spentInPool);
            const projectedSigSpells =
              projectedSignatureSpellsByRank[group.rank] || [];
            const showFieldOfStudySlot =
              isThaumaturge && group.baseSlots > 0 && group.rank >= 1 && group.rank <= 9;
            const fosEntry = showFieldOfStudySlot
              ? fieldOfStudySpellByRank[group.rank] || null
              : null;
            const fosSlotKey = `fos-rank-${group.rank}`;
            const fosExpended = !!expendedSlots[fosSlotKey];
            const fosEffect = fosEntry?.spell
              ? computeSpellHeightenedEffect(fosEntry.spell, group.rank, {
                  castingMod
                })
              : null;

            return (
              <div
                key={group.rank}
                className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>
                      {group.label} ({group.totalSlots}{" "}
                      {isSpontaneous
                        ? `Spell${group.totalSlots === 1 ? "" : "s"} Known`
                        : `Slot${group.totalSlots === 1 ? "" : "s"}`}
                      )
                    </span>
                    {group.bonusSlots > 0 && (
                      <span className="rounded bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] text-amber-300">
                        +{group.bonusSlots} Bonus
                      </span>
                    )}
                    {hasSignatureExpansion && group.rank <= 3 && (
                      <span
                        title="Signature Spell Expansion (Lv 10): You may mark up to 2 additional Signature Spells with base Rank 3 or lower"
                        className="rounded border border-fuchsia-500/40 bg-fuchsia-500/15 px-2 py-0.5 font-mono text-[10px] font-bold normal-case text-fuchsia-200"
                      >
                        ★ Expansion Signatures: {expansionSignatureSpells.length}/2
                      </span>
                    )}
                  </div>

                  {isSpontaneous && (
                    <div
                      className="flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 normal-case tracking-normal"
                      title="Spontaneous Spell Slot Pool — click Cast on any known spell of this rank or click an orb to spend/restore slots."
                    >
                      <div className="flex items-center gap-1.5">
                        {Array.from({ length: group.totalSlots }).map((_, orbIdx) => {
                          const isAvailable = orbIdx < remainingInPool;
                          return (
                            <button
                              key={orbIdx}
                              type="button"
                              aria-label={`Rank ${group.rank} Slot ${orbIdx + 1}`}
                              onClick={() => {
                                const nextRemaining =
                                  isAvailable && orbIdx + 1 === remainingInPool
                                    ? orbIdx
                                    : orbIdx + 1;
                                setRankPoolExpended(
                                  group.rank,
                                  group.totalSlots - nextRemaining,
                                  group.totalSlots
                                );
                              }}
                              title={
                                isAvailable
                                  ? `Slot ${orbIdx + 1} available (click to spend)`
                                  : `Slot ${orbIdx + 1} spent (click to restore)`
                              }
                              className={`h-4 w-4 rounded-full border transition ${
                                isAvailable
                                  ? "border-amber-300 bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.5)]"
                                  : "border-slate-600 bg-slate-900 hover:border-amber-400"
                              }`}
                            />
                          );
                        })}
                      </div>
                      <span
                        className={`font-mono text-[11px] font-bold ${
                          remainingInPool > 0 ? "text-amber-200" : "text-slate-400"
                        }`}
                      >
                        {remainingInPool}/{group.totalSlots} Remaining
                      </span>
                    </div>
                  )}
                </div>

                {Array.from({ length: group.totalSlots }).map((_, idx) => {
                  const slotKey = `rank-${group.rank}-${idx}`;
                  const chosen = preparedSpells[slotKey];
                  const isExpended = !!expendedSlots[slotKey];
                  const isPrimarySig =
                    hasSignatureSpells && signatureSpells[group.rank] === slotKey;
                  const isExpansionSig =
                    hasSignatureExpansion &&
                    expansionSignatureSpells.includes(slotKey);
                  const isSigSlot = isPrimarySig || isExpansionSig;
                  const heightenDelta =
                    chosen && group.rank > Math.max(1, getSpellRank(chosen))
                      ? group.rank - Math.max(1, getSpellRank(chosen))
                      : 0;
                  const slotEffect = chosen
                    ? computeSpellHeightenedEffect(chosen, group.rank, {
                        castingMod,
                        healingHands: hasHealingHands
                      })
                    : null;
                  const thmSlotBonus = chosen
                    ? getThaumaturgeSpellDamageBonus(
                        character,
                        activeClass,
                        chosen,
                        group.rank,
                        slotEffect
                      )
                    : null;
                  return (
                    <div
                      key={slotKey}
                      className={`flex items-center gap-2 rounded-lg border p-1.5 text-xs ${
                        isExpansionSig
                          ? "border-fuchsia-500/45 bg-fuchsia-500/5"
                          : isSigSlot
                          ? "border-amber-500/45 bg-amber-500/5"
                          : "border-slate-800 bg-slate-900/70"
                      }`}
                    >
                      {isSpontaneous ? (
                        <button
                          type="button"
                          disabled={!chosen || remainingInPool <= 0}
                          onClick={() => castFromRankPool(group.rank, group.totalSlots)}
                          title={
                            !chosen
                              ? "Select a spell first"
                              : remainingInPool <= 0
                              ? `No Rank ${group.rank} spell slots remaining`
                              : `Spend 1 Rank ${group.rank} slot from pool (${remainingInPool} left)`
                          }
                          className={`rounded border px-2.5 py-1.5 font-semibold transition ${
                            !chosen
                              ? "cursor-not-allowed border-slate-800 bg-slate-900 text-slate-600"
                              : remainingInPool > 0
                              ? "border-amber-500/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                              : "cursor-not-allowed border-slate-700 bg-slate-800 text-slate-500"
                          }`}
                        >
                          {remainingInPool <= 0 && chosen ? "0 Left" : "Cast"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => toggleCastSlot(slotKey)}
                          className={`rounded border px-2.5 py-1.5 font-semibold transition ${
                            isExpended
                              ? "border-slate-700 bg-slate-800 text-slate-500 line-through"
                              : "border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                          }`}
                        >
                          {isExpended ? "Cast ✓" : "Cast"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          handleSlotClick(slotKey, group.rank, chosen)
                        }
                        className="flex flex-1 items-center justify-between gap-2 px-2 py-1 text-left"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={
                              chosen
                                ? "font-bold text-white"
                                : "font-semibold text-rose-400"
                            }
                          >
                            {chosen ? chosen.name : "Not Selected"}
                            {heightenDelta > 0 ? ` (H+${heightenDelta})` : ""}
                          </span>
                          {isSigSlot && (
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-extrabold ${
                                isExpansionSig
                                  ? "border-fuchsia-400/50 bg-fuchsia-500/20 text-fuchsia-200"
                                  : "border-amber-400/50 bg-amber-500/20 text-amber-200"
                              }`}
                              title={
                                isExpansionSig
                                  ? `Signature Spell Expansion bonus (base Rank ≤ 3) — freely castable at any unlocked rank ≥ Rank ${Math.max(1, getSpellRank(chosen))}`
                                  : `Rank ${group.rank} Signature Spell — freely castable at any unlocked spell rank ≥ Rank ${Math.max(1, getSpellRank(chosen))}`
                              }
                            >
                              {isExpansionSig ? "★ Expansion" : "★ Signature"}
                            </span>
                          )}
                          {slotEffect?.activeTierName && (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                              {slotEffect.activeTierName}
                            </span>
                          )}
                          {slotEffect?.effectLabel && (
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                openSpellDamageBreakdown(
                                  chosen,
                                  group.rank,
                                  slotEffect,
                                  thmSlotBonus
                                );
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  openSpellDamageBreakdown(
                                    chosen,
                                    group.rank,
                                    slotEffect,
                                    thmSlotBonus
                                  );
                                }
                              }}
                              className={`cursor-pointer rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold transition hover:brightness-125 ${
                                slotEffect.effectKind === "healing"
                                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                                  : slotEffect.effectKind === "temp-hp"
                                  ? "border-sky-500/40 bg-sky-500/15 text-sky-200"
                                  : thmSlotBonus
                                  ? "border-rose-400/60 bg-rose-500/20 text-rose-100"
                                  : "border-rose-500/40 bg-rose-500/15 text-rose-200"
                              }`}
                              title={
                                thmSlotBonus
                                  ? `Click for Spell Damage Math — includes ${thmSlotBonus.shortLabel}`
                                  : `Click for Rank ${group.rank} Spell Math`
                              }
                            >
                              {slotEffect.effectLabel}
                              {thmSlotBonus ? ` (+${thmSlotBonus.bonus} ${thmSlotBonus.source === "Enochian" ? "Enochian" : "DM"})` : ""}
                            </span>
                          )}
                        </div>
                        {chosen?.actionCost && (
                          <ActionGlyph cost={chosen.actionCost} />
                        )}
                      </button>

                      {hasSignatureSpells && chosen && (
                        <button
                          type="button"
                          onClick={() =>
                            toggleSignatureSpell(group.rank, slotKey, chosen)
                          }
                          title={
                            isExpansionSig
                              ? `Remove ${chosen.name} from Signature Spell Expansion (${expansionSignatureSpells.length}/2)`
                              : isPrimarySig
                              ? `Remove ${chosen.name} as Rank ${group.rank} Signature Spell`
                              : hasSignatureExpansion &&
                                signatureSpells[group.rank] &&
                                Math.max(1, getSpellRank(chosen)) <= 3 &&
                                expansionSignatureSpells.length < 2
                              ? `Add ${chosen.name} as a Signature Spell Expansion bonus (${expansionSignatureSpells.length}/2 used)`
                              : `Set ${chosen.name} as your Rank ${group.rank} Signature Spell (1 per rank)`
                          }
                          className={`shrink-0 rounded border px-2 py-1 text-xs font-bold transition ${
                            isExpansionSig
                              ? "border-fuchsia-400/70 bg-fuchsia-500/25 text-fuchsia-200 hover:bg-fuchsia-500/35"
                              : isPrimarySig
                              ? "border-amber-400/70 bg-amber-500/25 text-amber-200 hover:bg-amber-500/35"
                              : "border-slate-700 bg-slate-900 text-slate-400 hover:border-amber-400/60 hover:text-amber-200"
                          }`}
                        >
                          {isSigSlot ? "★" : "☆"}
                        </button>
                      )}
                    </div>
                  );
                })}

                {/* Projected Signature Spells from Other Ranks (does not count against this rank's spells known) */}
                {projectedSigSpells.length > 0 && (
                  <div className="mt-3 space-y-1.5 border-t border-amber-500/25 pt-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                        Signature Spells ★
                      </span>
                      <span className="text-[10px] text-slate-400">
                        Cast using Rank {group.rank} pool (doesn&apos;t use a spell known)
                      </span>
                    </div>
                    {projectedSigSpells.map(
                      ({ learnedRank, sigSlotKey, isExpansion, spell: sigSp }) => {
                        const sigEffect = computeSpellHeightenedEffect(
                          sigSp,
                          group.rank,
                          { castingMod, healingHands: hasHealingHands }
                        );
                        const thmSigBonus = getThaumaturgeSpellDamageBonus(
                          character,
                          activeClass,
                          sigSp,
                          group.rank,
                          sigEffect
                        );
                        return (
                          <div
                            key={`sig-${group.rank}-${sigSlotKey}`}
                            className={`flex items-center gap-2 rounded-lg border p-1.5 text-xs ${
                              isExpansion
                                ? "border-fuchsia-500/35 bg-fuchsia-500/5"
                                : "border-amber-500/30 bg-amber-500/5"
                            }`}
                          >
                            <button
                              type="button"
                              disabled={remainingInPool <= 0}
                              onClick={() =>
                                castFromRankPool(group.rank, group.totalSlots)
                              }
                              title={
                                remainingInPool <= 0
                                  ? `No Rank ${group.rank} spell slots remaining`
                                  : `Cast Signature Spell ${sigSp.name} using 1 Rank ${group.rank} slot (${remainingInPool} left)`
                              }
                              className={`rounded border px-2.5 py-1.5 font-semibold transition ${
                                remainingInPool > 0
                                  ? "border-amber-500/50 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30"
                                  : "cursor-not-allowed border-slate-700 bg-slate-800 text-slate-500"
                              }`}
                            >
                              {remainingInPool <= 0 ? "0 Left" : "Cast"}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDetailSpell({
                                  spell: sigSp,
                                  castRank: group.rank,
                                  canAssignToSlot: false,
                                  fromFilledSlot: false
                                })
                              }
                              className="flex flex-1 items-center justify-between gap-2 px-2 py-1 text-left"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-white">
                                  {sigSp.name}
                                </span>
                                <span
                                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                    isExpansion
                                      ? "bg-fuchsia-500/20 text-fuchsia-200"
                                      : "bg-amber-500/15 text-amber-200"
                                  }`}
                                >
                                  {isExpansion
                                    ? `★ Expansion (R${learnedRank})`
                                    : `★ From Rank ${learnedRank}`}
                                </span>
                                {sigEffect?.activeTierName && (
                                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                                    {sigEffect.activeTierName}
                                  </span>
                                )}
                                {sigEffect?.effectLabel && (
                                  <span
                                    role="button"
                                    tabIndex={0}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openSpellDamageBreakdown(
                                        sigSp,
                                        group.rank,
                                        sigEffect,
                                        thmSigBonus
                                      );
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        openSpellDamageBreakdown(
                                          sigSp,
                                          group.rank,
                                          sigEffect,
                                          thmSigBonus
                                        );
                                      }
                                    }}
                                    className={`cursor-pointer rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold transition hover:brightness-125 ${
                                      sigEffect.effectKind === "healing"
                                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                                        : sigEffect.effectKind === "temp-hp"
                                        ? "border-sky-500/40 bg-sky-500/15 text-sky-200"
                                        : thmSigBonus
                                        ? "border-rose-400/60 bg-rose-500/20 text-rose-100"
                                        : "border-rose-500/40 bg-rose-500/15 text-rose-200"
                                    }`}
                                    title={
                                      thmSigBonus
                                        ? `Click for Spell Damage Math — includes ${thmSigBonus.shortLabel}`
                                        : `Click for Signature Spell Rank ${group.rank} Math`
                                    }
                                  >
                                    {sigEffect.effectLabel}
                                    {thmSigBonus
                                      ? ` (+${thmSigBonus.bonus} ${thmSigBonus.source === "Enochian" ? "Enochian" : "DM"})`
                                      : ""}
                                  </span>
                                )}
                              </div>
                              {sigSp.actionCost && (
                                <ActionGlyph cost={sigSp.actionCost} />
                              )}
                            </button>
                          </div>
                        );
                      }
                    )}
                  </div>
                )}

                {/* Thaumaturge Field of Study Dedicated Bonus Spell Slot */}
                {showFieldOfStudySlot && (() => {
                  const thmFosBonus = fosEntry?.spell
                    ? getThaumaturgeSpellDamageBonus(
                        character,
                        activeClass,
                        fosEntry.spell,
                        group.rank,
                        fosEffect
                      )
                    : null;
                  return (
                    <div className="mt-3 space-y-1.5 border-t border-fuchsia-500/25 pt-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-fuchsia-300">
                          Field of Study Spell
                          {activeSubclass?.name ? ` • ${activeSubclass.name}` : ""}
                        </span>
                        <span className="rounded border border-fuchsia-500/35 bg-fuchsia-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-fuchsia-200">
                          {fosExpended ? "0/1 Bonus Left" : "1 Bonus Slot"}
                        </span>
                      </div>

                      {fosEntry ? (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-fuchsia-500/35 bg-fuchsia-500/5 p-1.5 text-xs">
                          <button
                            type="button"
                            onClick={() => toggleCastSlot(fosSlotKey)}
                            className={`rounded border px-2.5 py-1.5 font-semibold transition ${
                              fosExpended
                                ? "border-slate-700 bg-slate-800 text-slate-500 line-through"
                                : "border-fuchsia-500/50 bg-fuchsia-500/20 text-fuchsia-100 hover:bg-fuchsia-500/30"
                            }`}
                          >
                            {fosExpended ? "Bonus ✓" : "Cast"}
                          </button>
                          {isSpontaneous && fosExpended && remainingInPool > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                castFromRankPool(group.rank, group.totalSlots)
                              }
                              title={`Your Field of Study spell is in your spellbook — spend 1 Rank ${group.rank} pool slot (${remainingInPool} left)`}
                              className="rounded border border-amber-500/50 bg-amber-500/15 px-2 py-1.5 text-[11px] font-bold text-amber-200 transition hover:bg-amber-500/25"
                            >
                              Cast via Pool ({remainingInPool})
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (fosEntry.spell) {
                                setDetailSpell({
                                  spell: fosEntry.spell,
                                  castRank: group.rank,
                                  canAssignToSlot: false,
                                  fromFilledSlot: false
                                });
                              }
                            }}
                            className="flex flex-1 items-center justify-between gap-2 px-2 py-1 text-left"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-white">
                                {fosEntry.name}
                              </span>
                              {fosEffect?.activeTierName && (
                                <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                                  {fosEffect.activeTierName}
                                </span>
                              )}
                              {fosEffect?.effectLabel && (
                                <span
                                  role="button"
                                  tabIndex={0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openSpellDamageBreakdown(
                                      fosEntry.spell,
                                      group.rank,
                                      fosEffect,
                                      thmFosBonus
                                    );
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      openSpellDamageBreakdown(
                                        fosEntry.spell,
                                        group.rank,
                                        fosEffect,
                                        thmFosBonus
                                      );
                                    }
                                  }}
                                  className={`cursor-pointer rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold transition hover:brightness-125 ${
                                    fosEffect.effectKind === "healing"
                                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                                      : fosEffect.effectKind === "temp-hp"
                                      ? "border-sky-500/40 bg-sky-500/15 text-sky-200"
                                      : thmFosBonus
                                      ? "border-rose-400/60 bg-rose-500/20 text-rose-100"
                                      : "border-rose-500/40 bg-rose-500/15 text-rose-200"
                                  }`}
                                  title={
                                    thmFosBonus
                                      ? `Click for Spell Damage Math — includes ${thmFosBonus.shortLabel}`
                                      : `Click for Field of Study Rank ${group.rank} Spell Math`
                                  }
                                >
                                  {fosEffect.effectLabel}
                                  {thmFosBonus
                                    ? ` (+${thmFosBonus.bonus} ${thmFosBonus.source === "Enochian" ? "Enochian" : "DM"})`
                                    : ""}
                                </span>
                              )}
                            </div>
                            {fosEntry.spell?.actionCost && (
                              <ActionGlyph cost={fosEntry.spell.actionCost} />
                            )}
                          </button>
                        </div>
                      ) : (
                        <div className="rounded-lg border border-dashed border-fuchsia-500/25 bg-slate-900/50 px-3 py-2 text-[11px] text-slate-400">
                          Select a <strong>Field of Study</strong> on the Build tab to unlock your bonus Rank {group.rank} order spell.
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </>
      )}

      {/* Innate Spells from Ancestry, Heritage & Feats */}
      {((innateSpells?.fixedSpells?.length || 0) > 0 ||
        (innateSpells?.choiceSlots?.length || 0) > 0) && (
        <div className="space-y-2.5 rounded-xl border border-teal-500/35 bg-slate-950 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-teal-300">
                Innate Spells — Ancestry &amp; Feats (
                {(innateSpells?.fixedSpells?.length || 0) +
                  (innateSpells?.choiceSlots?.length || 0)}
                )
              </h3>
              <p className="text-[11px] text-slate-400">
                Innate spells &amp; cantrips granted by your ancestry, heritage, and feats. Cantrips can be cast at will unless a frequency is specified.
              </p>
            </div>
            <div className="flex items-center gap-2 font-mono text-[11px]">
              <span className="rounded border border-teal-500/35 bg-teal-500/10 px-2 py-0.5 font-bold text-teal-200">
                Innate DC {10 + (mods.CHA ?? 0) + spellProf}
              </span>
              <span className="rounded border border-teal-500/35 bg-teal-500/10 px-2 py-0.5 font-bold text-teal-200">
                Atk {formatSigned((mods.CHA ?? 0) + spellProf)}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            {(innateSpells.fixedSpells || []).map((isp) => {
              const castKey = `item-spell-cast-innate-${isp.id}`;
              const isExpended = !!expendedSlots[castKey];
              const innateCastRank = isp.isCantrip
                ? heightenedRank
                : Number(isp.rank) || 1;
              const innateEffect = computeSpellHeightenedEffect(
                isp,
                innateCastRank,
                { castingMod: mods.CHA ?? 0 }
              );
              return (
                <div
                  key={isp.id}
                  className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/75 p-1.5 text-xs"
                >
                  {isp.unlimited ? (
                    <span className="shrink-0 rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-300">
                      At-Will
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleCastSlot(castKey)}
                      className={`shrink-0 rounded border px-2.5 py-1.5 font-semibold transition ${
                        isExpended
                          ? "border-slate-700 bg-slate-800 text-slate-500 line-through"
                          : "border-teal-500/40 bg-teal-500/15 text-teal-200 hover:bg-teal-500/25"
                      }`}
                    >
                      {isExpended ? "Used ✓" : "Cast"}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setDetailSpell({
                        spell: {
                          ...isp,
                          traditions:
                            isp.traditions?.length > 0
                              ? isp.traditions
                              : [isp.tradition || "Innate"]
                        },
                        castRank: innateCastRank,
                        canAssignToSlot: false,
                        fromFilledSlot: false
                      })
                    }
                    className="flex min-w-0 flex-1 items-center justify-between gap-2 px-2 py-1 text-left"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-white">{isp.name}</span>
                        <span className="rounded bg-teal-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-300">
                          {isp.isCantrip
                            ? `Cantrip (Rank ${heightenedRank})`
                            : `Rank ${isp.rank}`}
                        </span>
                        {innateEffect?.effectLabel && (
                          <span
                            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                              innateEffect.effectKind === "healing"
                                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                                : innateEffect.effectKind === "temp-hp"
                                ? "border-sky-500/40 bg-sky-500/15 text-sky-200"
                                : "border-rose-500/40 bg-rose-500/15 text-rose-200"
                            }`}
                          >
                            {innateEffect.effectLabel}
                          </span>
                        )}
                        {isp.tradition && (
                          <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                            Innate {isp.tradition}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        From: <span className="text-slate-200">{isp.sourceFeatName}</span>
                        {!isp.unlimited && isp.frequency ? ` • ${isp.frequency}` : ""}
                      </div>
                    </div>
                    {isp.actionCost && <ActionGlyph cost={isp.actionCost} />}
                  </button>
                </div>
              );
            })}

            {(innateSpells.choiceSlots || []).map((slot) => {
              const chosen = preparedSpells[slot.slotKey];
              const castKey = `item-spell-cast-${slot.slotKey}`;
              const isExpended = !!expendedSlots[castKey];
              return (
                <div
                  key={slot.slotKey}
                  className="flex items-center gap-2 rounded-lg border border-teal-500/30 bg-slate-900/75 p-1.5 text-xs"
                >
                  {slot.unlimited ? (
                    <span className="shrink-0 rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-300">
                      At-Will
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={!chosen}
                      onClick={() => toggleCastSlot(castKey)}
                      className={`shrink-0 rounded border px-2.5 py-1.5 font-semibold transition disabled:opacity-40 ${
                        isExpended
                          ? "border-slate-700 bg-slate-800 text-slate-500 line-through"
                          : "border-teal-500/40 bg-teal-500/15 text-teal-200 hover:bg-teal-500/25"
                      }`}
                    >
                      {isExpended ? "Used ✓" : "Cast"}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (slot.tradition && activePickerTraditions.includes(slot.tradition)) {
                        setTraditionFilter(slot.tradition);
                      }
                      handleSlotClick(slot.slotKey, slot.maxRank, chosen);
                    }}
                    className="flex min-w-0 flex-1 items-center justify-between gap-2 px-2 py-1 text-left"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={
                            chosen
                              ? "font-bold text-white"
                              : "font-semibold text-amber-300"
                          }
                        >
                          {chosen
                            ? chosen.name
                            : `Choose Innate ${slot.tradition || ""} ${
                                slot.isCantrip ? "Cantrip" : `Rank ${slot.maxRank} Spell`
                              }`}
                        </span>
                        <span className="rounded bg-teal-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-300">
                          {slot.isCantrip ? "Cantrip" : `Max Rank ${slot.maxRank}`}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        From: <span className="text-slate-200">{slot.featName}</span>
                        {!slot.unlimited && slot.frequency ? ` • ${slot.frequency}` : ""}
                      </div>
                    </div>
                    {chosen?.actionCost && <ActionGlyph cost={chosen.actionCost} />}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Item-Granted Spells (Separate from Spell Slots) */}
      {Array.isArray(itemGrantedSpells) && itemGrantedSpells.length > 0 && (
        <div className="space-y-2.5 rounded-xl border border-fuchsia-500/35 bg-slate-950 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-fuchsia-300">
                Item-Granted Spells ({itemGrantedSpells.length})
              </h3>
              <p className="text-[11px] text-slate-400">
                Spells from active scrolls, wands, staves, tattoos, spellhearts, materia, and magic items. Click any spell to read full rules and item DC / Attack / Counteract overrides.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            {itemGrantedSpells.map((isp) => {
              const castKey = `item-spell-cast-${isp.id}`;
              const isExpended = !!expendedSlots[castKey];
              const isUnlimitedItemCantrip =
                Number(isp.rank ?? 1) === 0 &&
                !/\bonce per\b|\btimes per\b|\bper day\b|\bper hour\b|\bcharges?\b/i.test(
                  `${isp.frequency || ""} ${isp.description || ""}`
                );
              return (
                <div
                  key={isp.id}
                  className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/75 p-1.5 text-xs"
                >
                  {isUnlimitedItemCantrip ? (
                    <span className="shrink-0 rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-300">
                      At-Will
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleCastSlot(castKey)}
                      className={`shrink-0 rounded border px-2.5 py-1.5 font-semibold transition ${
                        isExpended
                          ? "border-slate-700 bg-slate-800 text-slate-500 line-through"
                          : "border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-200 hover:bg-fuchsia-500/25"
                      }`}
                    >
                      {isExpended ? "Used ✓" : "Cast"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setDetailSpell({
                        spell: {
                          ...isp,
                          traditions:
                            isp.traditions?.length > 0
                              ? isp.traditions
                              : [isp.sourceItemName || "Item"]
                        },
                        canAssignToSlot: false,
                        fromFilledSlot: false
                      })
                    }
                    className="flex min-w-0 flex-1 items-center justify-between gap-2 px-2 py-1 text-left"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate font-bold text-white">
                          {isp.name}
                        </span>
                        {isp.system && (
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                              isp.system === "FF2E"
                                ? "bg-amber-500/20 text-amber-300"
                                : "bg-sky-500/20 text-sky-300"
                            }`}
                          >
                            {isp.system}
                          </span>
                        )}
                      </div>
                      <div className="truncate text-[10px] text-fuchsia-300/80">
                        From: {isp.sourceItemName}
                        {isp.level ? ` • Item Lv ${isp.level}` : ""}
                      </div>
                      {Array.isArray(isp.overrides) && isp.overrides.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {isp.overrides.map((ov, oIdx) => (
                            <span
                              key={oIdx}
                              className="rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-amber-200"
                            >
                              {ov}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    {isp.actionCost && <ActionGlyph cost={isp.actionCost} />}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Spell Picker Modal */}
      {pickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950 px-5 py-3.5">
              <h3 className="text-base font-extrabold text-white">
                {targetSlotRank === 0
                  ? "Select Cantrip"
                  : typeof pickerRankFilter === "number" && !searchText.trim()
                  ? pickerRankFilter === targetSlotRank
                    ? `Select Rank ${targetSlotRank} Spell`
                    : `Select Rank ${pickerRankFilter} Spell (Heightened +${
                        targetSlotRank - pickerRankFilter
                      } → Rank ${targetSlotRank})`
                  : `Select Ranked Spell (Rank 1–${targetSlotRank ?? 1})`}
              </h3>
              <div className="flex items-center gap-2">
                <select
                  value={pickerSysFilter}
                  onChange={(e) => {
                    setPickerSysFilter(e.target.value);
                    setTraditionFilter("All");
                    setPickerLimit(80);
                  }}
                  aria-label="Filter spells by system"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white focus:border-amber-400 focus:outline-none"
                >
                  <option value="FF2E">FF2E</option>
                  <option value="PF2E">PF2E</option>
                  <option value="BOTH">Both</option>
                </select>
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-300 hover:border-amber-400"
                >
                  Cancel
                </button>
              </div>
            </div>

            <div className="shrink-0 space-y-3 border-b border-slate-800 bg-slate-950/50 px-5 py-3">
              {/* Tradition Tabs */}
              <div className="flex flex-wrap gap-1.5">
                {activePickerTraditions.map((tr) => (
                  <button
                    key={tr}
                    type="button"
                    onClick={() => {
                      setTraditionFilter(tr);
                      setPickerLimit(80);
                    }}
                    className={`rounded-md px-3 py-1 text-xs font-bold transition ${
                      traditionFilter === tr
                        ? "bg-amber-500 text-slate-950"
                        : "bg-slate-800 text-slate-300 hover:text-white"
                    }`}
                  >
                    {tr}
                  </button>
                ))}
              </div>

              {/* Spell Rank / Heighten Tabs (for Rank 2+ slots) */}
              {typeof targetSlotRank === "number" && targetSlotRank >= 2 && (
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {Array.from(
                      { length: targetSlotRank },
                      (_, i) => targetSlotRank - i
                    ).map((rk) => {
                      const delta = targetSlotRank - rk;
                      const isActive =
                        !searchText.trim() && pickerRankFilter === rk;
                      return (
                        <button
                          key={rk}
                          type="button"
                          onClick={() => {
                            setPickerRankFilter(rk);
                            setSearchText("");
                            setPickerLimit(80);
                            if (pickerListRef.current) {
                              pickerListRef.current.scrollTop = 0;
                            }
                          }}
                          title={
                            delta === 0
                              ? `Show base Rank ${rk} spells`
                              : `Show base Rank ${rk} spells heightened +${delta} into this Rank ${targetSlotRank} slot`
                          }
                          className={`rounded-md border px-2.5 py-1 text-[11px] font-bold transition ${
                            isActive
                              ? delta === 0
                                ? "border-sky-400 bg-sky-500/25 text-sky-100"
                                : "border-amber-400 bg-amber-500/25 text-amber-100"
                              : "border-slate-700/90 bg-slate-900/90 text-slate-300 hover:border-slate-500 hover:text-white"
                          }`}
                        >
                          {delta === 0
                            ? `Rank ${rk}`
                            : `Heighten +${delta} (R${rk})`}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => {
                        setPickerRankFilter("all");
                        setPickerLimit(80);
                        if (pickerListRef.current) {
                          pickerListRef.current.scrollTop = 0;
                        }
                      }}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-bold transition ${
                        !searchText.trim() && pickerRankFilter === "all"
                          ? "border-emerald-400 bg-emerald-500/20 text-emerald-100"
                          : "border-slate-700/90 bg-slate-900/90 text-slate-400 hover:border-slate-500 hover:text-white"
                      }`}
                    >
                      All (1–{targetSlotRank})
                    </button>
                  </div>
                  {searchText.trim() && (
                    <div className="text-[10px] font-semibold text-amber-300/90">
                      Searching across all eligible ranks (Rank 1–{targetSlotRank})
                    </div>
                  )}
                </div>
              )}

              {/* Rarity, Action & Search */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <select
                  value={rarityFilter}
                  onChange={(e) => {
                    setRarityFilter(e.target.value);
                    setPickerLimit(80);
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                >
                  {RARITIES.map((r) => (
                    <option key={r} value={r}>
                      {r === "All" ? "All Rarities" : r}
                    </option>
                  ))}
                </select>

                <select
                  value={actionFilter}
                  onChange={(e) => {
                    setActionFilter(e.target.value);
                    setPickerLimit(80);
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                >
                  {ACTION_FILTERS.map((a) => (
                    <option key={a} value={a}>
                      {a === "All" ? "All Actions" : `Action: ${a}`}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  placeholder="Search spells..."
                  value={searchText}
                  onChange={(e) => {
                    setSearchText(e.target.value);
                    setPickerLimit(80);
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                  <input
                    type="checkbox"
                    checked={spellbookOnly}
                    onChange={(e) => setSpellbookOnly(e.target.checked)}
                  />
                  Spellbook Only ({spellbookIds.length} in spellbook)
                </label>
                <span className="text-[11px] text-slate-400">
                  Showing {Math.min(pickerLimit, filteredSpells.length)} of {filteredSpells.length}
                </span>
              </div>

              {hasSignatureSpells &&
                typeof targetSlotRank === "number" &&
                targetSlotRank >= 1 &&
                String(targetSlotKey || "").startsWith("rank-") && (
                  <div className="space-y-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-amber-200">
                        <input
                          type="checkbox"
                          checked={markAsSignatureOnPick}
                          onChange={(e) =>
                            setMarkAsSignatureOnPick(e.target.checked)
                          }
                        />
                        <span>
                          ★ Make picked spell my Rank {targetSlotRank} Signature Spell
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowSignatureRulesInfo((v) => !v)}
                        className="rounded border border-amber-500/40 bg-slate-950/60 px-2 py-0.5 text-[10px] font-bold text-amber-300 hover:bg-amber-500/20"
                      >
                        {showSignatureRulesInfo ? "Hide Rules" : "How do Signature Spells Work?"}
                      </button>
                    </div>
                    {showSignatureRulesInfo && (
                      <p className="border-t border-amber-500/20 pt-2 text-[11px] leading-relaxed text-amber-100/90">
                        <strong>Signature Spells (Lv 3+):</strong> For each spell rank you have access to, choose one spell of that rank to be a signature spell. You don&apos;t need to learn heightened versions of signature spells separately; instead, you can heighten these spells freely. If you&apos;ve learned a signature spell at a higher rank than its minimum, you can also cast all its lower-rank versions without learning those separately. Swapping out a signature spell lets you pick a replacement of the same rank, or you can retrain to switch which spell of that rank is your signature spell.
                      </p>
                    )}
                  </div>
                )}
            </div>

            <div
              ref={pickerListRef}
              className="flex-1 space-y-2 overflow-y-auto p-5"
            >
              {filteredSpells.length === 0 ? (
                <div className="rounded-lg border border-slate-800 bg-slate-950 p-4 text-center text-xs text-slate-400">
                  <p>No spells match your current filters.</p>
                  <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                    {typeof pickerRankFilter === "number" &&
                      pickerRankFilter > 1 &&
                      !searchText.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            setPickerRankFilter(pickerRankFilter - 1);
                            setPickerLimit(80);
                          }}
                          className="rounded border border-sky-500/40 bg-sky-500/15 px-3 py-1 font-semibold text-sky-200 hover:bg-sky-500/25"
                        >
                          Show Heighten +{targetSlotRank - (pickerRankFilter - 1)} (Rank{" "}
                          {pickerRankFilter - 1})
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={() => {
                        setPickerSysFilter("BOTH");
                        setTraditionFilter("All");
                        setRarityFilter("All");
                        setActionFilter("All");
                        setPickerRankFilter("all");
                        setSearchText("");
                        setSpellbookOnly(false);
                      }}
                      className="rounded border border-amber-500/40 bg-amber-500/15 px-3 py-1 font-semibold text-amber-300"
                    >
                      Reset Filters
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {filteredSpells.slice(0, pickerLimit).map((sp) => {
                    const inBook = spellbookIds.includes(sp.id);
                    const spRank = getSpellRank(sp);
                    const spAction = getSpellAction(sp);
                    const spSys = sp.system || "FF2E";
                    return (
                      <div
                        key={sp.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5 transition hover:border-slate-700"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setDetailSpell({
                              spell: sp,
                              castRank:
                                targetSlotRank === 0
                                  ? heightenedRank
                                  : targetSlotRank || spRank || 1,
                              canAssignToSlot: true,
                              fromFilledSlot: false
                            })
                          }
                          className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-white">
                              {sp.name}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                spSys === "FF2E"
                                  ? "bg-amber-500/20 text-amber-300"
                                  : "bg-sky-500/20 text-sky-300"
                              }`}
                            >
                              {spSys}
                            </span>
                            <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-sky-300">
                              {spRank === 0 ? "Cantrip" : `Rank ${spRank}`}
                            </span>
                            {typeof targetSlotRank === "number" &&
                              spRank > 0 &&
                              targetSlotRank > spRank && (
                                <span className="rounded border border-amber-500/35 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                                  H+{targetSlotRank - spRank}
                                </span>
                              )}
                          </div>
                          <ActionGlyph cost={spAction} />
                        </button>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleSpellbook(sp.id)}
                            className={`rounded-md border px-2.5 py-1 text-xs font-bold ${
                              inBook
                                ? "border-sky-400 bg-sky-500/20 text-sky-200"
                                : "border-slate-700 bg-slate-900 text-slate-400 hover:text-white"
                            }`}
                            title={inBook ? "In Spellbook" : "Add to Spellbook"}
                          >
                            {inBook ? "📖" : "+ Book"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleConfirmSpellSelection(sp)}
                            className="rounded-md bg-emerald-500 px-3 py-1 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400"
                            title={`Select ${sp.name} for this slot`}
                          >
                            Select
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {filteredSpells.length > pickerLimit && (
                    <button
                      type="button"
                      onClick={() => setPickerLimit((prev) => prev + 80)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 text-xs font-bold text-amber-300 hover:border-amber-400"
                    >
                      Load More ({filteredSpells.length - pickerLimit} remaining)
                    </button>
                  )}

                  {/* Bottom "Show Next Rank (Heighten +X)" Button */}
                  {typeof targetSlotRank === "number" &&
                    targetSlotRank >= 2 &&
                    typeof pickerRankFilter === "number" &&
                    pickerRankFilter > 1 &&
                    !searchText.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          setPickerRankFilter(pickerRankFilter - 1);
                          setPickerLimit(80);
                          if (pickerListRef.current) {
                            pickerListRef.current.scrollTop = 0;
                          }
                        }}
                        className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-amber-500/45 bg-amber-500/10 py-2.5 text-xs font-extrabold text-amber-200 transition hover:border-amber-400 hover:bg-amber-500/20"
                      >
                        <span>
                          Show Next Rank → Heighten +
                          {targetSlotRank - (pickerRankFilter - 1)} (Rank{" "}
                          {pickerRankFilter - 1} Spells)
                        </span>
                      </button>
                    )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Focus Spell Picker Modal */}
      {focusPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 sm:p-6">
          <div className="flex h-[84vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950 px-6 py-4">
              <div>
                <h3 className="text-base font-extrabold text-white">
                  Add Focus Spells
                </h3>
                <p className="text-xs text-slate-400">
                  Select Focus Spells known by your character ({knownFocusSpells.length} selected)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={focusSysFilter}
                  onChange={(e) => {
                    setFocusSysFilter(e.target.value);
                    if (e.target.value !== "FF2E") setFocusShowAllClasses(true);
                  }}
                  aria-label="Filter focus spells by system"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white focus:border-amber-400 focus:outline-none"
                >
                  <option value="FF2E">FF2E</option>
                  <option value="PF2E">PF2E</option>
                  <option value="BOTH">Both</option>
                </select>
                <button
                  type="button"
                  onClick={() => setFocusPickerOpen(false)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-1.5 text-xs font-bold text-slate-200 hover:border-amber-400"
                >
                  Done
                </button>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-800 bg-slate-950/50 px-6 py-3">
              <input
                type="text"
                placeholder="Search focus spells by name, class, or trait..."
                value={focusSearch}
                onChange={(e) => setFocusSearch(e.target.value)}
                className="min-w-[200px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
              />
              {focusPoolStats.classFocusSpells.length > 0 && (
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                  <input
                    type="checkbox"
                    checked={focusShowAllClasses}
                    onChange={(e) => setFocusShowAllClasses(e.target.checked)}
                  />
                  Show All Classes ({focusPoolStats.allFocusSpells.length})
                </label>
              )}
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto px-6 py-4">
              {filteredFocusPickerSpells.slice(0, 120).map((fsp) => {
                const isKnown = knownFocusSpellIds.includes(fsp.id);
                return (
                  <div
                    key={fsp.id}
                    className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 transition ${
                      isKnown
                        ? "border-amber-400/60 bg-amber-500/10"
                        : "border-slate-800 bg-slate-950 hover:border-slate-700"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setDetailSpell({
                          spell: fsp,
                          canAssignToSlot: false,
                          fromFilledSlot: false
                        })
                      }
                      className="min-w-0 flex-1 text-left space-y-1"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-white">
                          {fsp.name}
                        </span>
                        <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                          Focus {fsp.rank}
                        </span>
                        {fsp.className && (
                          <span className="rounded bg-slate-800/80 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                            {fsp.className}
                          </span>
                        )}
                        {fsp.actionCost && <ActionGlyph cost={fsp.actionCost} />}
                      </div>
                      {fsp.traits?.length > 0 && (
                        <TraitList traits={fsp.traits} size="xs" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleKnownFocusSpell(fsp.id)}
                      className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                        isKnown
                          ? "border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                          : "border-emerald-500/40 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                      }`}
                    >
                      {isKnown ? "Remove" : "+ Add"}
                    </button>
                  </div>
                );
              })}

              {filteredFocusPickerSpells.length === 0 && (
                <div className="py-10 text-center text-xs text-slate-500">
                  No focus spells match your search.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Full Spell Description Modal */}
      {detailSpell && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-extrabold text-white">
                    {detailSpell.spell.name}
                  </h3>
                  <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-xs text-sky-300">
                    {detailSpell.spell.isFocus
                      ? `Focus ${detailSpell.spell.rank ?? 1}`
                      : getSpellRank(detailSpell.spell) === 0
                      ? "Cantrip"
                      : `Rank ${getSpellRank(detailSpell.spell)}`}
                  </span>
                  <ActionGlyph cost={getSpellAction(detailSpell.spell)} />
                </div>
                <div className="mt-1 text-xs text-amber-300">
                  {detailSpell.spell.isFocus && detailSpell.spell.className
                    ? `${detailSpell.spell.className} Focus Spell`
                    : `Traditions: ${getSpellTraditions(detailSpell.spell).join(", ")}`}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setDetailSpell(null)}
                className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
              >
                Close
              </button>
            </div>

            {(detailSpell.spell.traits || []).length > 0 && (
              <TraitList traits={detailSpell.spell.traits} />
            )}

            {(() => {
              const effCastRank =
                detailSpell.castRank ||
                (detailSpell.spell.isFocus || getSpellRank(detailSpell.spell) === 0
                  ? heightenedRank
                  : getSpellRank(detailSpell.spell));
              const calc = computeSpellHeightenedEffect(
                detailSpell.spell,
                effCastRank,
                { castingMod, healingHands: hasHealingHands }
              );
              if (!calc || (!calc.effectLabel && !calc.isHeightened)) return null;
              const ord =
                effCastRank === 1
                  ? "1st"
                  : effCastRank === 2
                  ? "2nd"
                  : effCastRank === 3
                  ? "3rd"
                  : `${effCastRank}th`;
              return (
                <div className="space-y-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                        Cast as {ord} Level Spell
                      </span>
                      {calc.activeTierName && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                          {calc.activeTierName}
                        </span>
                      )}
                    </div>
                    {calc.effectLabel && (
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-xs font-extrabold ${
                          calc.effectKind === "healing"
                            ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-200"
                            : calc.effectKind === "temp-hp"
                            ? "border-sky-500/50 bg-sky-500/20 text-sky-200"
                            : "border-rose-500/50 bg-rose-500/20 text-rose-200"
                        }`}
                      >
                        🎲 {calc.effectLabel}
                      </span>
                    )}
                  </div>
                  {calc.isHeightened && calc.activeHeightenedNotes?.length > 0 && (
                    <div className="space-y-1 border-t border-amber-500/20 pt-1.5 text-[11px] text-amber-100/90">
                      {calc.activeHeightenedNotes.map((note, ni) => (
                        <div key={ni}>
                          <strong className="text-amber-300">{note.header}:</strong>{" "}
                          <span>{note.text}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            <FormattedRulesText
              text={
                detailSpell.spell.description ||
                "No full description available for this spell."
              }
            />

            {hasSignatureSpells &&
              targetSlotKey &&
              typeof targetSlotRank === "number" &&
              targetSlotRank >= 1 &&
              String(targetSlotKey).startsWith("rank-") &&
              detailSpell.canAssignToSlot && (() => {
                const isCurrentlyPrimarySig =
                  detailSpell.fromFilledSlot &&
                  signatureSpells[targetSlotRank] === targetSlotKey;
                const isCurrentlyExpSig =
                  detailSpell.fromFilledSlot &&
                  hasSignatureExpansion &&
                  expansionSignatureSpells.includes(targetSlotKey);
                const isCurrentlySig = detailSpell.fromFilledSlot
                  ? isCurrentlyPrimarySig || isCurrentlyExpSig
                  : markAsSignatureOnPick;
                return (
                  <div className="space-y-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (detailSpell.fromFilledSlot) {
                            toggleSignatureSpell(
                              targetSlotRank,
                              targetSlotKey,
                              detailSpell.spell
                            );
                          } else {
                            setMarkAsSignatureOnPick((v) => !v);
                          }
                        }}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-extrabold transition ${
                          isCurrentlyExpSig
                            ? "border-fuchsia-400 bg-fuchsia-500/25 text-fuchsia-100 hover:bg-fuchsia-500/35"
                            : isCurrentlySig
                            ? "border-amber-400 bg-amber-500/25 text-amber-100 hover:bg-amber-500/35"
                            : "border-amber-500/40 bg-slate-950/70 text-amber-200 hover:bg-amber-500/20"
                        }`}
                      >
                        {isCurrentlyExpSig
                          ? `★ Expansion Signature Spell (Active — ${expansionSignatureSpells.length}/2)`
                          : isCurrentlySig
                          ? `★ Rank ${targetSlotRank} Signature Spell (Active)`
                          : `☆ Make Rank ${targetSlotRank} Signature Spell`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowSignatureRulesInfo((v) => !v)}
                        className="rounded border border-amber-500/40 bg-slate-950/60 px-2 py-1 text-[10px] font-bold text-amber-300 hover:bg-amber-500/20"
                      >
                        {showSignatureRulesInfo ? "Hide Rules" : "How do Signature Spells Work?"}
                      </button>
                    </div>
                    {showSignatureRulesInfo && (
                      <p className="border-t border-amber-500/20 pt-2 text-[11px] leading-relaxed text-amber-100/90">
                        <strong>Signature Spells (Lv 3+):</strong> For each spell rank you have access to, choose one spell of that rank to be a signature spell. You don&apos;t need to learn heightened versions of signature spells separately; instead, you can heighten these spells freely. If you&apos;ve learned a signature spell at a higher rank than its minimum, you can also cast all its lower-rank versions without learning those separately. Swapping out a signature spell lets you pick a replacement of the same rank, or you can retrain to switch which spell of that rank is your signature spell.
                      </p>
                    )}
                  </div>
                );
              })()}

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-800 pt-3">
              {detailSpell.fromFilledSlot && targetSlotKey && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const slotToChange = targetSlotKey;
                      const rankToChange = targetSlotRank;
                      setDetailSpell(null);
                      openPickerForSlot(slotToChange, rankToChange);
                    }}
                    className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                  >
                    Change Spell
                  </button>
                  <button
                    type="button"
                    onClick={() => clearSlot(targetSlotKey)}
                    className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
                  >
                    Clear Slot
                  </button>
                </>
              )}

              {!detailSpell.fromFilledSlot &&
                detailSpell.canAssignToSlot &&
                targetSlotKey && (
                  <button
                    type="button"
                    onClick={() => handleConfirmSpellSelection(detailSpell.spell)}
                    className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                  >
                    Select Spell
                  </button>
                )}
            </div>
          </div>
        </div>
      )}

      {/* Unknown Spell Warning Modal */}
      {unknownSpellPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-xl border border-amber-500/50 bg-slate-900 p-5 space-y-4">
            <h3 className="text-base font-bold text-amber-300">Unknown Spell</h3>
            <p className="text-xs leading-relaxed text-slate-300">
              <strong>{unknownSpellPrompt.spell.name}</strong> isn&apos;t in your
              spellbook. Use the book button to add it to your spellbook, or select
              this spell anyway?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnknownSpellPrompt(null)}
                className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  toggleSpellbook(unknownSpellPrompt.spell.id);
                  commitSpellToSlot(
                    unknownSpellPrompt.spell,
                    unknownSpellPrompt.slotKey,
                    unknownSpellPrompt.forceSignature ?? null
                  );
                }}
                className="rounded border border-sky-500/40 bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-200"
              >
                Add to Book &amp; Select
              </button>
              <button
                type="button"
                onClick={() =>
                  commitSpellToSlot(
                    unknownSpellPrompt.spell,
                    unknownSpellPrompt.slotKey,
                    unknownSpellPrompt.forceSignature ?? null
                  )
                }
                className="rounded bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950"
              >
                Accept Anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upgraded Bonus Spells Modal (Cantrips + Ranks 1–10) */}
      {bonusModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 sm:p-6">
          <div className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl">
            <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-800 bg-slate-950 px-6 py-4">
              <div>
                <h3 className="text-base font-extrabold text-white">
                  Bonus Spell Slots
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Add extra Cantrips or Rank 1–10 spell slots from items, feats, or class features.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {totalBonusCount > 0 && (
                  <button
                    type="button"
                    onClick={resetAllBonusSpells}
                    className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Reset All
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setBonusModalOpen(false)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-1.5 text-xs font-bold text-slate-200 hover:border-amber-400"
                >
                  Done
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {ALL_BONUS_RANKS.map((rk) => {
                  const base = baseSlotsByRank[rk] || 0;
                  const bonus = Number(bonusSpellsByRank[rk]) || 0;
                  const total = base + bonus;
                  const label = rk === 0 ? "Cantrips" : `Spell Rank ${rk}`;
                  return (
                    <div
                      key={rk}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 transition ${
                        bonus > 0
                          ? "border-amber-500/50 bg-amber-500/10"
                          : "border-slate-800 bg-slate-950"
                      }`}
                    >
                      <div>
                        <div className="text-sm font-bold text-white">
                          {label}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Base: <span className="font-mono text-slate-200">{base}</span>{" "}
                          • Total:{" "}
                          <span className="font-mono font-bold text-amber-300">
                            {total}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={bonus <= 0}
                          onClick={() => adjustBonusRank(rk, -1)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 font-mono text-sm font-bold text-slate-200 transition hover:border-amber-400 disabled:opacity-35"
                        >
                          −
                        </button>
                        <span className="w-8 text-center font-mono text-sm font-extrabold text-amber-300">
                          +{bonus}
                        </span>
                        <button
                          type="button"
                          disabled={bonus >= 10}
                          onClick={() => adjustBonusRank(rk, 1)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/20 font-mono text-sm font-bold text-emerald-200 transition hover:bg-emerald-500/30 disabled:opacity-35"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
      <StatBreakdownModal
        isOpen={Boolean(inspectingSpellDamage)}
        onClose={() => setInspectingSpellDamage(null)}
        title={
          inspectingSpellDamage
            ? `${inspectingSpellDamage.name} Effect Math`
            : "Spell Effect Math"
        }
        subtitle="Click any spell effect badge to inspect heightening & status damage bonuses"
        breakdown={inspectingSpellDamage?.breakdown || []}
        finalLabel="Final Spell Effect"
        finalValue={inspectingSpellDamage?.finalValue || ""}
        extraNotes={inspectingSpellDamage?.extraNotes || []}
      />
    </section>
  );
}