/**
 * grantedAbilitiesEngine.js
 * ---------------------------------------------------------------------------
 * Collects automatic / free abilities granted by Ancestry, Heritage,
 * Background, Class, and Subclass per level, classifies them into:
 *   - "feat"    -> Feats tab (and Actions if it has an action cost)
 *   - "action"  -> Actions tab
 *   - "passive" -> Notes tab (Granted Passives & Features section)
 * Also computes whether a character has a Focus Point pool.
 * ---------------------------------------------------------------------------
 */

function normalizeKey(str) {
  return String(str || "")
    .trim()
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, "-");
}

function detectActionCostFromText(text = "") {
  const t = String(text || "");
  if (t.includes("◆◆◆") || /\[3-actions?\]/i.test(t)) return "3";
  if (t.includes("◆◆") || /\[2-actions?\]/i.test(t)) return "2";
  if (t.includes("◆") || /\[1-action\]/i.test(t)) return "1";
  if (t.includes("⟳") || /\[reaction\]/i.test(t)) return "reaction";
  if (t.includes("◇") || /\[free-action\]/i.test(t)) return "free";
  return "passive";
}

function lookupFeatByName(featName, skillFeats = [], generalFeats = []) {
  const target = normalizeKey(featName);
  if (!target) return null;
  const all = [...(skillFeats || []), ...(generalFeats || [])];
  return (
    all.find(
      (f) => normalizeKey(f.name) === target || normalizeKey(f.id) === target
    ) || null
  );
}

/**
 * Returns ALL granted/automatic abilities across Levels 1–20 for the current
 * character's selected Ancestry, Heritage, Background, Class, and Subclass.
 */
export function getGrantedAbilitiesForCharacter({
  character = {},
  ancestry = null,
  heritage = null,
  background = null,
  activeClass = null,
  subclass = null,
  skillFeats = [],
  generalFeats = []
}) {
  const list = [];
  const seenIds = new Set();

  const pushUnique = (item) => {
    if (!item || !item.name) return;
    const key = item.id || `${item.source}-${item.level}-${normalizeKey(item.name)}`;
    if (seenIds.has(key)) return;
    seenIds.add(key);
    list.push({ ...item, id: key });
  };

  // 1. Ancestry Features (Level 1)
  if (ancestry) {
    const ancFeatures = Array.isArray(ancestry.ancestryFeatures)
      ? ancestry.ancestryFeatures
      : [];
    for (const af of ancFeatures) {
      if (!af?.name) continue;
      const act = af.actionCost || detectActionCostFromText(af.description);
      pushUnique({
        id: `anc-${ancestry.id}-${normalizeKey(af.name)}`,
        name: af.name,
        level: Number(af.level) || 1,
        source: "Ancestry",
        sourceName: ancestry.name,
        kind: act !== "passive" ? "action" : "passive",
        actionCost: act,
        traits: [ancestry.name],
        description: af.description || `Automatic feature of the ${ancestry.name} ancestry.`
      });
    }

    // Add senses if not already represented in ancestryFeatures
    for (const sense of ancestry.senses || []) {
      const sNorm = normalizeKey(sense);
      const already = ancFeatures.some((f) => normalizeKey(f.name) === sNorm);
      if (!already && sense) {
        pushUnique({
          id: `anc-sense-${ancestry.id}-${sNorm}`,
          name: sense,
          level: 1,
          source: "Ancestry",
          sourceName: ancestry.name,
          kind: "passive",
          actionCost: "passive",
          traits: [ancestry.name, "Sense"],
          description: `${ancestry.name} characters naturally have ${sense}.`
        });
      }
    }
  }

  // 2. Heritage Feature (Level 1)
  if (heritage && heritage.name) {
    const hDesc = heritage.description || "";
    const act = heritage.actionCost || detectActionCostFromText(hDesc);
    pushUnique({
      id: `her-${heritage.id || normalizeKey(heritage.name)}`,
      name: heritage.name,
      level: 1,
      source: "Heritage",
      sourceName: heritage.name,
      kind: act !== "passive" ? "action" : "passive",
      actionCost: act,
      traits: ["Heritage", ancestry?.name].filter(Boolean),
      description: hDesc || `Special ability granted by the ${heritage.name} heritage.`
    });
  }

  // 3. Background Granted Feat (Level 1)
  if (background && background.grantedFeat) {
    const matched = lookupFeatByName(
      background.grantedFeat,
      skillFeats,
      generalFeats
    );
    const act =
      matched?.actionCost ||
      detectActionCostFromText(matched?.description || background.description);
    pushUnique({
      id: `bg-feat-${background.id}-${normalizeKey(background.grantedFeat)}`,
      name: matched?.name || background.grantedFeat,
      level: 1,
      source: "Background",
      sourceName: background.name,
      kind: "feat",
      featCategory: "SKILL FEAT",
      actionCost: act || "passive",
      traits: matched?.traits || ["Skill", "General", "Background"],
      description:
        matched?.description ||
        `Granted automatically by the ${background.name} background.\n\n${background.description || ""}`.trim()
    });
  }

  // 4. Class Automatic / Granted Features (Levels 1–20)
  if (activeClass && Array.isArray(activeClass.grantedFeatures)) {
    for (const cf of activeClass.grantedFeatures) {
      let desc = cf.description || "";
      let act = cf.actionCost || "passive";
      let kind = cf.kind || "passive";
      let traits = Array.isArray(cf.traits) ? [...cf.traits] : [activeClass.name];
      let featCategory = "CLASS FEATURE";

      // If this class feature grants a known general/skill feat (e.g., Shield Block, Virtuosic Performer), enrich it!
      if (kind === "feat") {
        const directMatch = lookupFeatByName(cf.name, skillFeats, generalFeats);
        const featNameInDesc = desc.match(
          /you gain the ([A-Z][A-Za-z'’ -]{2,35}) (?:general |skill |ancestry )?feat/i
        );
        const matched =
          directMatch ||
          (featNameInDesc
            ? lookupFeatByName(featNameInDesc[1], skillFeats, generalFeats)
            : null);
        if (matched) {
          if (matched.actionCost && matched.actionCost !== "passive") {
            act = matched.actionCost;
          }
          if (matched.traits?.length) {
            traits = Array.from(new Set([...traits, ...matched.traits]));
          }
          featCategory = (matched.traits || []).some(
            (t) => String(t).toLowerCase() === "skill"
          )
            ? "SKILL FEAT"
            : "GENERAL FEAT";
        }
      }

      pushUnique({
        id: cf.id || `cf-${activeClass.id}-l${cf.level}-${normalizeKey(cf.name)}`,
        name: cf.name,
        level: Number(cf.level) || 1,
        source: "Class",
        sourceName: activeClass.name,
        kind,
        featCategory,
        actionCost: act,
        traits,
        description: desc
      });
    }
  }

  // 5. Subclass Feature (Level 1)
  if (subclass && subclass.name) {
    const sDesc = subclass.description || "";
    const act = subclass.actionCost || detectActionCostFromText(sDesc);
    pushUnique({
      id: `sub-${activeClass?.id || "cls"}-${subclass.id || normalizeKey(subclass.name)}`,
      name: subclass.name,
      level: 1,
      source: "Subclass",
      sourceName: activeClass?.subclassLabel || "Subclass",
      kind: act !== "passive" ? "action" : "passive",
      actionCost: act,
      traits: [activeClass?.name, activeClass?.subclassLabel || "Subclass"].filter(Boolean),
      description:
        sDesc ||
        `Specialization features for ${subclass.name} (${activeClass?.name || "Class"}).`
    });
  }

  return list.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
}

export function getGrantedAbilitiesAtLevel(allGranted = [], level = 1) {
  return (allGranted || []).filter((item) => Number(item.level) === Number(level));
}

export function getActiveGrantedAbilities(allGranted = [], activeLevel = 1) {
  return (allGranted || []).filter((item) => Number(item.level) <= Number(activeLevel));
}

/**
 * Determines whether the character has a Focus Point system, how many max
 * Focus Points they have (1..3), and which class Focus Spells they can access.
 */
export function computeFocusPoolStats(character = {}, activeClass = null, spellsCatalog = []) {
  const activeLevel = Number(character?.level) || 1;
  const classHasBaseFocus = Boolean(activeClass?.hasFocusPool);

  // Check if any active selected feat grants a focus spell or focus pool
  const selectedFeats = Object.entries(character?.selectedFeats || {})
    .filter(([slotKey, val]) => {
      if (!val || typeof val !== "object") return false;
      const m = String(slotKey).match(/(\d+)$/);
      const slotLvl = m ? Number(m[1]) : Number(val.level) || 1;
      return slotLvl <= activeLevel;
    })
    .map(([, val]) => val);

  const focusGrantingFeats = selectedFeats.filter((feat) => {
    const txt = `${feat.name || ""} ${feat.description || ""}`.toLowerCase();
    return (
      txt.includes("focus pool") ||
      txt.includes("focus point") ||
      txt.includes("focus spell") ||
      txt.includes("ki spell") ||
      txt.includes("composition spell")
    );
  });

  const knownFocusIds = Array.isArray(character?.knownFocusSpells)
    ? character.knownFocusSpells
    : [];

  const hasFocusSystem =
    classHasBaseFocus ||
    focusGrantingFeats.length > 0 ||
    knownFocusIds.length > 0;

  if (!hasFocusSystem) {
    return {
      hasFocusSystem: false,
      maxFocusPoints: 0,
      classFocusSpells: [],
      allFocusSpells: []
    };
  }

  const allFocusSpells = (spellsCatalog || []).filter((s) => Boolean(s.isFocus));
  const classId = activeClass?.id;
  const classFocusSpells = classId
    ? allFocusSpells.filter((s) => s.classId === classId)
    : [];

  // PF2E/FF2E Remaster rule: max Focus Points = number of focus spells/sources, capped at 3
  const baseCount =
    (classHasBaseFocus ? 1 : 0) + focusGrantingFeats.length;
  const maxFocusPoints = Math.max(
    1,
    Math.min(3, Math.max(baseCount, knownFocusIds.length))
  );

  return {
    hasFocusSystem: true,
    maxFocusPoints,
    classFocusSpells,
    allFocusSpells
  };
}
