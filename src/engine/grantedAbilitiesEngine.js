/**
 * grantedAbilitiesEngine.js
 * ---------------------------------------------------------------------------
 * Collects automatic / free abilities granted by Ancestry, Heritage,
 * Background, Class, and Subclass per level, classifies them into:
 *   - "feat"    -> Feats tab (and Actions if it has an action cost!)
 *   - "action"  -> Actions tab
 *   - "passive" -> Notes tab (Granted Passives & Features section)
 * Also detects subclass-granted bonus feats (e.g., Summoner Thesis -> Egi Geometry),
 * free class features that offer a player choice (e.g., Arcanima Breakthrough),
 * and computes whether a character has a Focus Point pool.
 * ---------------------------------------------------------------------------
 */

import { CLASS_FEAT_AUTO_GRANTS } from "./featEffectsEngine";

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

function lookupFeatByName(
  featName,
  skillFeats = [],
  generalFeats = [],
  classFeats = []
) {
  const target = normalizeKey(featName);
  if (!target) return null;
  const all = [
    ...(classFeats || []),
    ...(skillFeats || []),
    ...(generalFeats || [])
  ];
  return (
    all.find(
      (f) => normalizeKey(f.name) === target || normalizeKey(f.id) === target
    ) || null
  );
}

/**
 * Returns free class features that actually grant a player CHOICE on the Build
 * page (styled in red like Class / Subclass / Class Feat).
 */
export function getClassChoiceSlotsForLevel(activeClass, level = 1, character = null) {
  if (!activeClass) return [];
  const lvl = Number(level) || 1;
  const slots = [];
  const clsId = String(activeClass.id || "").toLowerCase();

  // 1. Arcanist Level 1: Arcanima Breakthrough
  if (
    lvl === 1 &&
    Array.isArray(activeClass.arcanimaBreakthroughs) &&
    activeClass.arcanimaBreakthroughs.length > 0
  ) {
    slots.push({
      key: "class-choice-arcanima-breakthrough",
      featureMatchName: "arcanima breakthrough",
      label: "Arcanima Breakthrough",
      level: 1,
      pickerMode: "class-feature-choice",
      options: activeClass.arcanimaBreakthroughs.map((b) => ({
        id: b.id || normalizeKey(b.name),
        name: b.name,
        level: 1,
        actionCost: detectActionCostFromText(b.description),
        traits: [activeClass.name, "Arcanima Breakthrough"],
        description: b.description || ""
      }))
    });
  }

  // 2. Samurai Level 1: Bushido Code
  if (
    lvl === 1 &&
    Array.isArray(activeClass.bushidoCodes) &&
    activeClass.bushidoCodes.length > 0
  ) {
    slots.push({
      key: "class-choice-bushido-code",
      featureMatchName: "bushido code",
      label: "Bushido Code",
      level: 1,
      pickerMode: "class-feature-choice",
      options: activeClass.bushidoCodes.map((b) => ({
        id: b.id || normalizeKey(b.name),
        name: b.name,
        level: 1,
        actionCost: detectActionCostFromText(b.description),
        traits: [activeClass.name, "Bushido Code"],
        description: b.description || ""
      }))
    });
  }

  // 2b. Illusionist Level 1: Image (Aurora, Companion, Element, Familiar, Shield, Weapon)
  if (
    lvl === 1 &&
    Array.isArray(activeClass.illusionistImages) &&
    activeClass.illusionistImages.length > 0
  ) {
    slots.push({
      key: "class-choice-illusionist-image",
      featureMatchName: "image",
      label: "Image",
      level: 1,
      pickerMode: "class-feature-choice",
      options: activeClass.illusionistImages.map((img) => ({
        id: img.id || normalizeKey(img.name),
        name: img.name,
        level: 1,
        actionCost: "passive",
        traits: [activeClass.name, "Image"],
        summary: img.summary || "",
        description: img.description || "",
        abilities: img.abilities || [],
        initialFeat: img.initialFeat || "",
        initialMirageSpell: img.initialMirageSpell || ""
      }))
    });
  }

  // 2c. Reaper Level 1: Avatar Type (Voidsent, Sin Eater, Wyvern) — synced with Pets tab
  if (lvl === 1 && clsId === "reaper") {
    slots.push({
      key: "class-choice-reaper-avatar",
      featureMatchName: "avatar",
      label: "Avatar Type",
      level: 1,
      pickerMode: "class-feature-choice",
      options: [
        {
          id: "voidsent",
          name: "Voidsent Avatar",
          level: 1,
          actionCost: "passive",
          traits: ["Reaper", "Avatar", "Fiend", "Shadow"],
          description:
            "Associated with the element of Shadow and the Thaumaturgy tradition. Voidsent are the most common Avatars for reapers, granting Darkvision, Shadow Strike (+1 shadow damage & versatile unarmed trait), Call of the Void (Lv 7), and Pactbound Strength (Lv 17).\n\nUnlocks Voidsent Avatar feats (Tools of the Trade, Swift as Shadow, Gibbet, Grim Swathe, Shadow Stalk, Bump In The Night, Gallows, Gluttony, Reaper In The Night, Plentiful Harvest, Tenebrae Lemurum, Guillotine, Draw and Quarter, Communio)."
        },
        {
          id: "sin-eater",
          name: "Sin Eater Avatar",
          level: 1,
          actionCost: "passive",
          traits: ["Reaper", "Avatar", "Celestial", "Holy"],
          description:
            "Associated with the element of Holy and the Conjury tradition. Wardens bond with Sin Eaters, granting Darkvision, Hallowed Strikes (+1 holy damage), Aethersup (Lv 7), and Path of Light (Lv 17).\n\nUnlocks Sin Eater Avatar feats (Fast as Light, Conviction, Luminous Trail, Wooden Horse, Brazen Bull, Pillory, Strappado, Taphephobia, Breaking Wheel, Heliophobia, Thumbscrew, Catechism)."
        },
        {
          id: "wyvern",
          name: "Wyvern Avatar",
          level: 1,
          actionCost: "passive",
          traits: ["Reaper", "Avatar", "Dragon"],
          description:
            "Associated with a chosen Dragon Element (Fire, Ice, Lightning, Earth, Water, or Wind) and the Blue tradition. Dragon Knights bond with intelligent Wyverns, granting Darkvision, Breath Weapon (1d6 scaling every 2 levels), Draconic Frenzy (Lv 7), and Wyrm's Breath (Lv 17).\n\nUnlocks Wyvern Avatar feats (Dragon Knight, Dragon Jump, Rejuvenating Breath, Spirit Link, Super Jumps, Wyvern Venom, Smiting Breath, Fang and Claw, Tandem Breath, Deep Breathing, Spirit Surge, Spirit Jump, Spirit Breath, Fly High)."
        }
      ]
    });
  }

  // 3. Monk: Path to Perfection (Lv 7, 11, 15) — upgrades Fortitude, Reflex, or Will
  if (clsId === "monk" && (lvl === 7 || lvl === 11 || lvl === 15)) {
    const saveField =
      lvl === 7
        ? "perfectionSave"
        : lvl === 11
        ? "secondPerfectionSave"
        : "thirdPerfectionSave";
    slots.push({
      key: `class-choice-perfection-${lvl}`,
      featureMatchName: "path to perfection",
      saveCharacterField: saveField,
      label:
        lvl === 7
          ? "Path to Perfection"
          : lvl === 11
          ? "Second Path to Perfection"
          : "Third Path to Perfection",
      level: lvl,
      pickerMode: "class-feature-choice",
      options: ["Fortitude", "Reflex", "Will"].map((save) => ({
        id: save.toLowerCase(),
        name: save,
        level: lvl,
        actionCost: "passive",
        traits: ["Monk", "Path to Perfection"],
        description: `Increase your proficiency rank in ${save} saving throws to Master (or Legendary at 15th level if already Master).`
      }))
    });
  }

  // 4. Fighter: Fighter Weapon Mastery (Lv 5) & Weapon Legend (Lv 13) — pick a Weapon Group
  if (clsId === "fighter" && (lvl === 5 || lvl === 13)) {
    const WEAPON_GROUPS = [
      "Axe",
      "Bomb",
      "Bow",
      "Brawling",
      "Club",
      "Crossbow",
      "Dart",
      "Firearm",
      "Flail",
      "Gun Arm",
      "Hammer",
      "Knife",
      "Pick",
      "Polearm",
      "Power Weapon",
      "Shield",
      "Sling",
      "Spear",
      "Sword"
    ];
    const isLv5 = lvl === 5;
    slots.push({
      key: isLv5
        ? "class-choice-fighter-weapon-mastery-5"
        : "class-choice-fighter-weapon-legend-13",
      featureMatchName: isLv5 ? "fighter weapon mastery" : "weapon legend",
      saveCharacterField: isLv5 ? "fighterWeaponGroup5" : "fighterWeaponGroup13",
      label: isLv5
        ? "Fighter Weapon Mastery (Weapon Group)"
        : "Weapon Legend (Weapon Group)",
      level: lvl,
      pickerMode: "class-feature-choice",
      options: WEAPON_GROUPS.map((group) => ({
        id: group.toLowerCase().replace(/\s+/g, "-"),
        name: group,
        weaponGroup: group,
        level: lvl,
        actionCost: "passive",
        traits: ["Fighter", isLv5 ? "Fighter Weapon Mastery" : "Weapon Legend"],
        description: isLv5
          ? `Choose the ${group} weapon group. Your proficiency rank increases to Master with simple weapons, martial weapons, and unarmed attacks in the ${group} group, and to Expert with advanced weapons in the ${group} group. You also gain access to the critical specialization effects of all weapons and unarmed attacks for which you have Master proficiency.`
          : `Choose the ${group} weapon group. Your proficiency rank increases to Legendary with simple weapons, martial weapons, and unarmed attacks in the ${group} group, and to Master with advanced weapons in the ${group} group (in addition to Master with all simple/martial/unarmed and Expert with all advanced weapons).`
      }))
    });
  }

  // 4b. Celebrant Level 1: Celebrant's Truth (Cleric's Truth vs Knight's Truth)
  if (clsId === "celebrant" && lvl === 1) {
    slots.push({
      key: "class-choice-celebrant-truth",
      featureMatchName: "celebrant's truth",
      saveCharacterField: "celebrantTruth",
      label: "Celebrant's Truth",
      level: 1,
      pickerMode: "class-feature-choice",
      options: [
        {
          id: "clerics-truth",
          name: "Cleric's Truth",
          level: 1,
          actionCost: "passive",
          traits: ["Celebrant"],
          description:
            "Full spellcasting progression (Legendary Spell Attack/DC at Lv 19, 10th-rank slot). Proficiencies: Lv 5 Fortitude Expert, Lv 7 Spell Expert, Lv 9 Reflex Expert, Lv 11 Simple Weapons Expert, Lv 13 Unarmored Expert, Lv 15 Spell Master, Lv 17 Will Master (Success → Critical Success), Lv 19 Spell Legendary."
        },
        {
          id: "knights-truth",
          name: "Knight's Truth",
          level: 1,
          actionCost: "passive",
          traits: ["Celebrant"],
          description:
            "Bounded martial-caster progression. Proficiencies: Lv 1 Light & Medium Armor Trained, Fortitude Expert, Shield Block feat; Lv 3 Martial Weapons Trained; Lv 5 Reflex Expert; Lv 7 Unarmed/Simple/Martial Weapons Expert; Lv 9 Heavy Armor Trained; Lv 11 Spell Expert; Lv 13 Unarmored & All Armor Expert; Lv 15 Fortitude Master (Success → Critical Success); Lv 17 Weapons Master; Lv 19 Spell Master."
        }
      ]
    });
  }

  // 4c. Sword Saint Level 5: Singular Focus (Weapon Group Mastery -> Legendary at Lv 15)
  if (clsId === "sword-saint" && lvl === 5) {
    const SS_GROUPS = [
      "Axe",
      "Bow",
      "Brawling",
      "Club",
      "Crossbow",
      "Dart",
      "Firearm",
      "Flail",
      "Hammer",
      "Knife",
      "Pick",
      "Polearm",
      "Shield",
      "Sling",
      "Spear",
      "Sword"
    ];
    slots.push({
      key: "class-choice-sword-saint-group",
      featureMatchName: "singular focus",
      saveCharacterField: "swordSaintWeaponGroup",
      label: "Singular Focus (Weapon Group)",
      level: 5,
      pickerMode: "class-feature-choice",
      options: SS_GROUPS.map((group) => ({
        id: group.toLowerCase().replace(/\s+/g, "-"),
        name: group,
        weaponGroup: group,
        level: 5,
        actionCost: "passive",
        traits: ["Sword Saint", "Singular Focus"],
        description: `Choose the ${group} weapon group. At 5th level, your proficiency increases to Master with simple & martial ${group} weapons (Expert with advanced ${group} weapons) plus critical specialization and +1 circumstance bonus to damage. At 15th level (Legendary Saint), upgrades to Legendary (Simple/Martial) and Master (Advanced).`
      }))
    });
  }

  // 4d. Disciple: Gifted Defenses (Lv 7 Primary Save -> Master/Lv 15 Legendary) & Improved Gifted Defenses (Lv 11 Secondary Save -> Master)
  if (clsId === "disciple" && (lvl === 7 || lvl === 11)) {
    const isLv7 = lvl === 7;
    slots.push({
      key: isLv7 ? "class-choice-disciple-save-7" : "class-choice-disciple-save-11",
      featureMatchName: isLv7 ? "gifted defenses" : "improved gifted defenses",
      saveCharacterField: isLv7 ? "disciplePrimarySave" : "discipleSecondarySave",
      label: isLv7
        ? "Gifted Defenses (Primary Save)"
        : "Improved Gifted Defenses (Secondary Save)",
      level: lvl,
      pickerMode: "class-feature-choice",
      options: ["Fortitude", "Reflex", "Will"].map((save) => ({
        id: save.toLowerCase(),
        name: save,
        level: lvl,
        actionCost: "passive",
        traits: ["Disciple"],
        description: isLv7
          ? `Set ${save} as your daily Gift's first preferred saving throw (Master at 7th level, Legendary at 15th level via Greater Gifted Defenses).`
          : `Set ${save} as your daily Gift's second preferred saving throw (Master at 11th level via Improved Gifted Defenses).`
      }))
    });
  }

  // 5. General class choice detector: any class grantedFeature explicitly asking
  // the player to choose between named options that isn't already covered above
  // (e.g., Arcane Thesis is already Subclass; companion choices live on Pets tab!)
  return slots;
}

/**
 * Extracts bonus feats explicitly granted by a Subclass description
 * (e.g., Summoner Thesis -> Egi Geometry, Knight Squire's Oath -> Shield Block,
 * Ranger Mystical Expertise -> Prepared Cantrips / Assault Spellcasting / etc.).
 */
function extractSubclassGrantedFeats(
  subclass,
  activeClass,
  skillFeats = [],
  generalFeats = []
) {
  if (!subclass || !subclass.description) return [];
  const desc = String(subclass.description);
  const classFeats = Array.isArray(activeClass?.feats) ? activeClass.feats : [];
  const found = [];
  const seen = new Set();

  // Pattern 1: "gain the <Feat Name> [class|arcanist|general|skill|ranger] feat"
  const pat =
    /(?:you\s+)?(?:gain|receive|get|are\s+granted)\s+(?:the\s+)?([A-Z][A-Za-z0-9'’ -]{2,42}?)\s+(?:[a-z]+\s+)?feat\b/g;
  let m;
  while ((m = pat.exec(desc)) !== null) {
    let rawName = m[1].trim();
    // Strip trailing class/type qualifier words if captured inside group 1
    rawName = rawName
      .replace(
        /\s+(?:arcanist|ranger|class|general|skill|ancestry|bonus|as a bonus)$/i,
        ""
      )
      .replace(/^(?:the|a|an)\s+/i, "")
      .trim();
    if (!rawName || rawName.length < 3) continue;
    // Strip possessive class prefix like "Thief's Sneak Attack" -> try exact then stripped
    const strippedPoss = rawName.replace(/^[A-Za-z]+'s\s+/i, "").replace(/^[A-Za-z]+’s\s+/i, "");

    const matched =
      lookupFeatByName(rawName, skillFeats, generalFeats, classFeats) ||
      lookupFeatByName(strippedPoss, skillFeats, generalFeats, classFeats);

    const featKey = normalizeKey(matched?.name || rawName);
    if (seen.has(featKey)) continue;
    seen.add(featKey);

    // Determine level: check if preceded by "at Nth level" in nearby sentence, else matched feat level, else 1
    const before = desc.slice(Math.max(0, m.index - 45), m.index);
    const lvlMatch = before.match(/at\s+(\d+)(?:st|nd|rd|th)\s+level/i);
    const grantLevel = lvlMatch
      ? Number(lvlMatch[1])
      : matched?.level
      ? Number(matched.level)
      : 1;

    const isClassFeat = classFeats.some(
      (cf) => normalizeKey(cf.name) === featKey
    );
    const isSkillFeat =
      !isClassFeat &&
      skillFeats.some((sf) => normalizeKey(sf.name) === featKey);

    let act =
      matched?.actionCost ||
      detectActionCostFromText(matched?.description || "");
    if (featKey === "shield-block") {
      act = "reaction";
    }

    found.push({
      id: `sub-feat-${subclass.id || normalizeKey(subclass.name)}-${featKey}`,
      name: matched?.name || rawName,
      level: grantLevel,
      source: "Subclass",
      sourceName: subclass.name,
      kind: "feat",
      featCategory: isClassFeat
        ? "CLASS FEAT"
        : isSkillFeat
        ? "SKILL FEAT"
        : "GENERAL FEAT",
      actionCost: act || "passive",
      traits: matched?.traits || [activeClass?.name, subclass.name].filter(Boolean),
      description:
        matched?.description ||
        `Granted automatically at Level ${grantLevel} by ${subclass.name}.`
    });
  }

  return found;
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
  const seenNameLevel = new Set();

  // Gather class feature names that have dedicated interactive choice slots so we don't duplicate them in the read-only granted list
  const choiceSlotNames = new Set();
  for (let l = 1; l <= 20; l += 1) {
    for (const cs of getClassChoiceSlotsForLevel(activeClass, l, character)) {
      if (cs.featureMatchName) choiceSlotNames.add(cs.featureMatchName.toLowerCase());
    }
  }
  // Subclass slot already handles Arcane Thesis / Hunter's Path / etc.
  if (activeClass?.subclassLabel) {
    choiceSlotNames.add(String(activeClass.subclassLabel).trim().toLowerCase());
  }

  const pushUnique = (item) => {
    if (!item || !item.name) return;
    const key = item.id || `${item.source}-${item.level}-${normalizeKey(item.name)}`;
    const nlKey = `${item.level}::${normalizeKey(item.name)}`;
    if (seenIds.has(key) || seenNameLevel.has(nlKey)) return;
    seenIds.add(key);
    seenNameLevel.add(nlKey);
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
  // If a heritage embeds an explicit "Granted Action — <Name> [<cost>]" block
  // (e.g., Hyur Garlean -> passive "Garlean" + reaction "Garlean Fervor"),
  // emit BOTH the passive heritage rules AND the named granted action separately!
  if (heritage && heritage.name) {
    const hDesc = String(heritage.description || "");
    const grantedActionRe =
      /\n?\s*Granted Action\s*[—–-]\s*([^\n\[]+?)(?:\s*\[([^\]]+)\])?\s*(?:\n|$)/i;
    const gaMatch = hDesc.match(grantedActionRe);

    if (gaMatch) {
      const passivePart = hDesc.slice(0, gaMatch.index).trim();
      const actionName = String(gaMatch[1] || "").trim();
      const actionBracket = String(gaMatch[2] || "").trim();
      const actionBody = hDesc.slice(gaMatch.index + gaMatch[0].length).trim();
      const resolvedCost =
        detectActionCostFromText(`[${actionBracket}] ${actionBody}`) !== "passive"
          ? detectActionCostFromText(`[${actionBracket}] ${actionBody}`)
          : detectActionCostFromText(hDesc);

      // 2a. Passive Heritage entry (e.g. "Garlean") -> Build page + Notes page
      pushUnique({
        id: `her-${heritage.id || normalizeKey(heritage.name)}`,
        name: heritage.name,
        level: 1,
        source: "Heritage",
        sourceName: heritage.name,
        kind: "passive",
        actionCost: "passive",
        traits: ["Heritage", ancestry?.name].filter(Boolean),
        ignoreConditions: Array.isArray(heritage.ignoreConditions)
          ? heritage.ignoreConditions
          : undefined,
        description:
          passivePart || `Special passive ability granted by the ${heritage.name} heritage.`
      });

      // 2b. Named Granted Action entry (e.g. "Garlean Fervor") -> Build page + Actions page
      if (actionName) {
        pushUnique({
          id: `her-act-${heritage.id || normalizeKey(heritage.name)}-${normalizeKey(actionName)}`,
          name: actionName,
          level: 1,
          source: "Heritage",
          sourceName: heritage.name,
          kind: "action",
          actionCost: resolvedCost !== "passive" ? resolvedCost : "1",
          traits: ["Heritage", ancestry?.name].filter(Boolean),
          description:
            actionBody ||
            `Action granted by the ${heritage.name} heritage.`
        });
      }
    } else {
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
        ignoreConditions: Array.isArray(heritage.ignoreConditions)
          ? heritage.ignoreConditions
          : undefined,
        description:
          hDesc || `Special ability granted by the ${heritage.name} heritage.`
      });
    }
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
  const limitBreaksEnabled = Boolean(character?.enableLimitBreaks);
  const selectedFeatVals = Object.entries(character?.selectedFeats || {})
    .filter(([, f]) => f && typeof f === "object" && f.name)
    .map(([slotKey, f]) => {
      const m = String(slotKey).match(/(\d+)$/);
      return {
        slotKey,
        slotLevel: Number(f.slotLevel ?? (m ? m[1] : f.level)) || 1,
        feat: f
      };
    });

  const hasPrimalFistDedication = selectedFeatVals.some(
    ({ feat }) =>
      String(feat.id || "").toLowerCase() === "primal-fist-dedication" ||
      String(feat.name || "").trim().toLowerCase() === "primal fist dedication"
  );

  if (activeClass && Array.isArray(activeClass.grantedFeatures)) {
    for (const cf of activeClass.grantedFeatures) {
      const cfNameLower = String(cf.name || "").trim().toLowerCase();
      // Hide Limit Break action when Limit Breaks variant rule is toggled OFF
      if ((cf.requiresLimitBreak || cfNameLower === "limit break") && !limitBreaksEnabled) {
        continue;
      }
      // Primal Fist Class Archetype removes Monk's Incredible Movement class feature
      if (hasPrimalFistDedication && activeClass.id === "monk" && cfNameLower === "incredible movement") {
        continue;
      }
      // Skip features that have their own interactive choice card on Build page
      if (choiceSlotNames.has(cfNameLower)) continue;

      let desc = cf.description || "";
      let act = cf.actionCost || "passive";
      let kind = cf.kind || "passive";
      let traits = Array.isArray(cf.traits) ? [...cf.traits] : [activeClass.name];
      let featCategory = "GENERAL FEAT";

      if (cfNameLower === "shield block") {
        kind = "feat";
        act = "reaction";
        featCategory = "GENERAL FEAT";
      }

      if (kind === "feat") {
        const directMatch = lookupFeatByName(
          cf.name,
          skillFeats,
          generalFeats,
          activeClass.feats
        );
        const featNameInDesc = desc.match(
          /you gain the ([A-Z][A-Za-z'’ -]{2,35}) (?:general |skill |ancestry )?feat/i
        );
        const matched =
          directMatch ||
          (featNameInDesc
            ? lookupFeatByName(
                featNameInDesc[1],
                skillFeats,
                generalFeats,
                activeClass.feats
              )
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
        affectsPet: Boolean(cf.affectsPet),
        traits,
        description: desc
      });
    }
  }

  // 4b. Actions & Bonus Feats explicitly granted by selected feats / dedications
  //     (e.g. Berserker Dedication -> Rage, Safe Elements -> Pacifying Conduit,
  //      Knight's Refrain -> Shield Block, Red Sword -> Cat Fall, Treatment -> Battle Medicine)
  for (const { slotLevel, feat } of selectedFeatVals) {
    if (Array.isArray(feat.grantedActions)) {
      for (const ga of feat.grantedActions) {
        if (!ga?.name) continue;
        pushUnique({
          id: ga.id || `feat-act-${normalizeKey(feat.name)}-${normalizeKey(ga.name)}`,
          name: ga.name,
          level: slotLevel,
          source: "Feat",
          sourceName: feat.name,
          kind: "action",
          actionCost: ga.actionCost || "1",
          traits: Array.isArray(ga.traits) && ga.traits.length > 0 ? ga.traits : feat.traits || [],
          description: ga.description || `Granted by ${feat.name}.`
        });
      }
    } else if ((feat.actionCost || "passive") === "passive" && feat.description) {
      // Auto-detect "You gain the <ActionName> action/reaction/free action/activity" inside passive feats (2.7)
      const actGrantMatch = String(feat.description).match(
        /(?:you gain|you can use) the ([A-Z][A-Za-z0-9' -]{2,40}) (action|reaction|free action|activity)\b/i
      );
      if (actGrantMatch) {
        const gActName = actGrantMatch[1].trim();
        const kindWord = actGrantMatch[2].toLowerCase();
        const inferredCost =
          kindWord === "reaction"
            ? "reaction"
            : kindWord === "free action"
            ? "free"
            : detectActionCostFromText(feat.description) !== "passive"
            ? detectActionCostFromText(feat.description)
            : "1";
        pushUnique({
          id: `feat-named-act-${normalizeKey(feat.name)}-${normalizeKey(gActName)}`,
          name: gActName,
          level: slotLevel,
          source: "Feat",
          sourceName: feat.name,
          kind: "action",
          actionCost: inferredCost,
          traits: Array.isArray(feat.traits) ? feat.traits : [activeClass?.name].filter(Boolean),
          description: feat.description
        });
      }
    }

    // 4c. Auto-granted specific feats from class feats (2.1: Shield Block, Incredible Investiture, Battle Medicine, etc.)
    const fNameLower = String(feat.name || "").trim().toLowerCase();
    for (const rule of CLASS_FEAT_AUTO_GRANTS) {
      if (fNameLower === rule.sourceFeat) {
        const matched = lookupFeatByName(
          rule.grantsName,
          skillFeats,
          generalFeats,
          activeClass?.feats || []
        );
        const gAct =
          rule.grantsId === "shield-block"
            ? "reaction"
            : matched?.actionCost && matched.actionCost !== "passive"
            ? matched.actionCost
            : "passive";
        pushUnique({
          id: `auto-feat-${normalizeKey(feat.name)}-${rule.grantsId}`,
          name: matched?.name || rule.grantsName,
          level: slotLevel,
          source: "Feat",
          sourceName: feat.name,
          kind: "feat",
          featCategory: rule.category.toUpperCase(),
          actionCost: gAct,
          traits: matched?.traits || [rule.category],
          conditionNote: rule.conditionNote || null,
          description:
            (rule.conditionNote ? `Condition: ${rule.conditionNote}\n\n` : "") +
            (matched?.description || `Automatically granted by ${feat.name}.`)
        });
      }
    }

    if (feat.classAdjustments?.summary) {
      pushUnique({
        id: `cls-adj-${normalizeKey(feat.name)}`,
        name: `${feat.name.replace(/\s+Dedication$/i, "")} Class Adjustments`,
        level: 1,
        source: "Class",
        sourceName: feat.name,
        kind: "passive",
        actionCost: "passive",
        traits: Array.isArray(feat.traits) ? feat.traits : [activeClass?.name].filter(Boolean),
        description: feat.classAdjustments.summary
      });
    }
  }

  // 5. Subclass Feature + Structured Subclass Abilities (Lv 1..20) + Bonus Granted Feats
  if (subclass && subclass.name) {
    const structuredAbilities = Array.isArray(subclass.abilities)
      ? subclass.abilities
      : [];
    const hasStructured = structuredAbilities.length > 0;
    const sOverview = hasStructured
      ? subclass.summary || subclass.description || ""
      : subclass.description || "";
    const sFullDesc = subclass.description || sOverview;

    // Emit the clean Level 1 Subclass overview passive (only if it has meaningful overview text beyond just listing structured abilities)
    const overviewAct = hasStructured
      ? "passive"
      : subclass.actionCost || detectActionCostFromText(sOverview);
    pushUnique({
      id: `sub-${activeClass?.id || "cls"}-${subclass.id || normalizeKey(subclass.name)}`,
      name: subclass.name,
      level: 1,
      source: "Subclass",
      sourceName: activeClass?.subclassLabel || "Subclass",
      kind: overviewAct !== "passive" ? "action" : "passive",
      actionCost: overviewAct,
      traits: [activeClass?.name, activeClass?.subclassLabel || "Subclass"].filter(Boolean),
      description:
        sOverview ||
        `Specialization features for ${subclass.name} (${activeClass?.name || "Class"}).`
    });

    // Emit every structured Subclass Ability at its exact granted level (Lv 1, Lv 5, Lv 7, Lv 9, Lv 11, Lv 13, Lv 15, Lv 17, etc.)
    for (const ab of structuredAbilities) {
      if (!ab || !ab.name) continue;
      const abLvl = Number(ab.level) || 1;
      const abAct = ab.actionCost || "passive";
      const abKind =
        ab.kind === "spell"
          ? "spell"
          : ab.kind === "feat"
          ? "feat"
          : abAct !== "passive"
          ? "action"
          : "passive";
      pushUnique({
        id: ab.id || `sub-ab-${subclass.id || normalizeKey(subclass.name)}-${normalizeKey(ab.name)}-l${abLvl}`,
        name: ab.name,
        level: abLvl,
        source: "Subclass",
        sourceName: subclass.name,
        slotLabel: ab.slotLabel || null,
        kind: abKind,
        actionCost: abAct,
        affectsPet: Boolean(ab.affectsPet),
        traits: Array.isArray(ab.traits) && ab.traits.length > 0
          ? ab.traits
          : [activeClass?.name, subclass.name].filter(Boolean),
        description: ab.description || ""
      });
    }

    const subGrantedFeats = extractSubclassGrantedFeats(
      subclass,
      activeClass,
      skillFeats,
      generalFeats
    );
    for (const sgf of subGrantedFeats) {
      pushUnique(sgf);
    }

    // Fallback for any non-structured subclass with embedded named higher-level upgrades
    if (!hasStructured) {
      const upgRegex =
        /(?:^|\n)([A-Z][A-Za-z0-9'’ -]{3,50}?(?:Upgrade|Mastery|Specialization|Advantage))\n+(\d+)(?:st|nd|rd|th)\n+([\s\S]+?)(?=\n[A-Z][A-Za-z0-9'’ -]{3,50}\n+\d+(?:st|nd|rd|th)\b|$)/g;
      let um;
      while ((um = upgRegex.exec(sFullDesc)) !== null) {
        const upgTitle = um[1].trim();
        const upgLevel = Number(um[2]) || 1;
        const upgBody = um[3].trim();
        if (upgLevel > 1 && upgLevel <= 20 && upgBody) {
          const upgAct = detectActionCostFromText(upgBody);
          pushUnique({
            id: `sub-upg-${subclass.id || normalizeKey(subclass.name)}-${normalizeKey(upgTitle)}-l${upgLevel}`,
            name: `${upgTitle} (${subclass.name})`,
            level: upgLevel,
            source: "Subclass",
            sourceName: subclass.name,
            kind: upgAct !== "passive" ? "action" : "passive",
            actionCost: upgAct,
            traits: [activeClass?.name, subclass.name].filter(Boolean),
            description: upgBody
          });
        }
      }
    }
  }

  // 5b. Illusionist Image Auto-Grants (Initial Benefit, Initial Feat, Initial Mirage Spell)
  const chosenIllImage = character?.selectedFeats?.["class-choice-illusionist-image"];
  if (activeClass?.id === "illusionist" && chosenIllImage && typeof chosenIllImage === "object") {
    const imgDef =
      (activeClass.illusionistImages || []).find(
        (im) => im.id === chosenIllImage.id || normalizeKey(im.name) === normalizeKey(chosenIllImage.name)
      ) || chosenIllImage;

    const benefitAb = (imgDef.abilities || []).find((a) => /initial benefit/i.test(a.name || ""));
    if (benefitAb) {
      pushUnique({
        id: `illusionist-image-benefit-${imgDef.id || normalizeKey(imgDef.name)}`,
        name: `${imgDef.name} Image Benefit`,
        level: 1,
        source: "Class",
        sourceName: `Illusionist (${imgDef.name} Image)`,
        kind: "passive",
        actionCost: "passive",
        traits: ["Illusionist", "Image"],
        description: benefitAb.description || imgDef.description || ""
      });
    }

    if (imgDef.initialFeat) {
      const matchedFeat = lookupFeatByName(
        imgDef.initialFeat,
        skillFeats,
        generalFeats,
        activeClass.feats || []
      );
      const actCost =
        matchedFeat?.actionCost || detectActionCostFromText(matchedFeat?.description || "");
      pushUnique({
        id: `illusionist-image-feat-${normalizeKey(imgDef.initialFeat)}`,
        name: matchedFeat?.name || imgDef.initialFeat,
        level: 1,
        source: "Class",
        sourceName: `Illusionist (${imgDef.name} Image)`,
        kind: "feat",
        featCategory: "CLASS FEAT",
        actionCost: actCost || "passive",
        traits: matchedFeat?.traits || ["Illusionist", "Phantasmal"],
        description:
          matchedFeat?.description ||
          `Granted automatically at Level 1 by your ${imgDef.name} Image.`
      });
    }

    if (imgDef.initialMirageSpell) {
      pushUnique({
        id: `illusionist-image-mirage-${normalizeKey(imgDef.initialMirageSpell)}`,
        name: imgDef.initialMirageSpell,
        level: 1,
        source: "Class",
        sourceName: `Illusionist (${imgDef.name} Image)`,
        kind: "spell",
        actionCost: "1",
        traits: ["Illusionist", "Focus", "Phantasmal"],
        description: `Initial Mirage Focus Spell granted at Level 1 by your ${imgDef.name} Image. Added to your Focus Spells on the Spells tab.`
      });
    }
  }

  // 6. Re-appear multi-level scaling abilities & selected feats at their higher milestone levels
  // (e.g., "At 7th level, ...", "At 11th level, ...", "and at 19th level, ...")
  const selectedFeatEntries = Object.entries(character?.selectedFeats || {})
    .filter(([, f]) => f && typeof f === "object" && f.name && f.description)
    .map(([slotKey, f]) => ({
      id: `sel-${slotKey}-${f.id || normalizeKey(f.name)}`,
      name: f.name,
      level: Number(f.slotLevel ?? f.level) || 1,
      source: "Feat",
      sourceName: f.name,
      kind: "feat",
      featCategory: "GENERAL FEAT",
      actionCost: f.actionCost || "passive",
      traits: Array.isArray(f.traits) ? f.traits : [],
      description: f.description
    }));

  const snapshot = [...list, ...selectedFeatEntries];
  for (const item of snapshot) {
    const desc = String(item.description || "");
    if (!desc) continue;
    const matches = [
      ...desc.matchAll(
        /(?:^|[.\n]\s*|\band\s+)at\s+(\d+)(?:st|nd|rd|th)\s+level[,]?\s+((?:(?!(?:\.\s*|,\s*and\s+)at\s+\d+(?:st|nd|rd|th)\s+level)[^\n]){10,320})/gi
      )
    ];
    for (const m of matches) {
      const mLvl = Number(m[1]);
      if (!mLvl || mLvl <= item.level || mLvl > 20) continue;
      // Avoid duplicating structured upgrades that already exist for this item/level (e.g. Field Vials (7th Level Upgrade))
      const alreadyStructuredAtLevel = list.some(
        (existing) =>
          Number(existing.level) === mLvl &&
          existing.name.toLowerCase().includes(item.name.toLowerCase())
      );
      if (alreadyStructuredAtLevel) continue;
      const upgradeName = `${item.name} (Lv ${mLvl} Upgrade)`;
      pushUnique({
        id: `${item.id}-upgrade-l${mLvl}`,
        name: upgradeName,
        level: mLvl,
        source: item.source,
        sourceName: item.sourceName,
        kind: item.kind,
        featCategory: item.featCategory,
        actionCost: item.actionCost,
        traits: item.traits,
        isUpgradeMilestone: true,
        description: `At ${mLvl}${mLvl === 2 ? "nd" : mLvl === 3 ? "rd" : "th"} level, ${m[2].trim()}\n\nFull Base Ability (${item.name}):\n${desc}`
      });
    }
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
 * Returns a clean destination label for a granted ability on the Build page.
 * If a granted feat ALSO has an action cost (e.g. Shield Block), it routes to
 * both Feats & Actions! Companion/pet actions also route to Pets!
 */
export function getGrantedRouteLabel(ability) {
  if (!ability) return "Notes";
  const hasAction = Boolean(
    ability.actionCost && ability.actionCost !== "passive"
  );
  const isPet = Boolean(ability.affectsPet);
  if (ability.kind === "spell") return isPet ? "Spells, Actions & Pets" : "Spells & Actions";
  if (ability.kind === "feat" && hasAction) return "Feats & Actions";
  if (ability.kind === "feat") return "Feats";
  if (ability.kind === "action" || hasAction) return isPet ? "Actions & Pets" : "Actions";
  return isPet ? "Notes & Pets" : "Notes";
}

/**
 * Determines whether the character has a Focus Point system, how many max
 * Focus Points they have (1..3), which class Focus Spells they can access,
 * and which Focus Spells are automatically granted by their class, subclass,
 * or selected feats (including martial classes like Samurai, Knight, Monk,
 * Thief [Ninja], SeeD, Warmage, Rune Fencer, Reaper, Fighter, and Engineer).
 */
export function computeFocusPoolStats(
  character = {},
  activeClass = null,
  spellsCatalog = [],
  activeSubclass = null
) {
  const activeLevel = Number(character?.level) || 1;
  const classId = String(activeClass?.id || "").toLowerCase();
  const isManifestationCaster = Boolean(
    activeClass?.usesManifestations || classId === "thaumaturge"
  );
  const classHasBaseFocus = Boolean(activeClass?.hasFocusPool || isManifestationCaster);

  // Check if active subclass grants a focus pool / focus spell (e.g., Thief -> Ninja, Knight -> Paladin's Oath / Crystalsworn Oath)
  const subDescLower = `${activeSubclass?.name || ""} ${activeSubclass?.description || ""}`.toLowerCase();
  const subclassGrantsFocus =
    Boolean(activeSubclass) &&
    /(?:focus pool|focus point|focus spell|devotion spell|ki spell|darkness spell|warp spell|revelation spell|epiphany spell|vessel spell|contract spell)/i.test(
      subDescLower
    );

  // Check active class granted features up to current level
  const activeGrantedFeatures = (activeClass?.grantedFeatures || []).filter(
    (gf) => (Number(gf.level) || 1) <= activeLevel
  );
  const featureGrantsFocus = activeGrantedFeatures.some((gf) => {
    const txt = `${gf.name || ""} ${gf.description || ""}`.toLowerCase();
    return /(?:gain a focus pool|focus pool of|devotion spell|focus spell depending on your style|you gain the [^\n]{2,40} (?:focus|devotion|ki|avatar|runic|dragoon|mirage|order) spell)/i.test(
      txt
    );
  });

  // Count level-advancement Focus Point pool increases (e.g. Thaumaturge Lv 5 Clear Mind, Red Mage Lv 7 Third Spark & Lv 15 Fourth Spark)
  let featureBonusFP = 0;
  let maxPoolCap = 3;
  for (const gf of activeGrantedFeatures) {
    const nmLower = String(gf.name || "").trim().toLowerCase();
    const descLower = String(gf.description || "").toLowerCase();
    const increasesPool =
      /(?:increase\s+the\s+number\s+of\s+focus\s+points\s+in\s+your\s+focus\s+pool\s+by\s+(\d+)|the\s+number\s+of\s+focus\s+points\s+in\s+your\s+focus\s+pool\s+increases?\s+by\s+(\d+)|gain\s+(\d+|an?)\s+additional\s+focus\s+points?)/i.exec(
        descLower
      );
    if (increasesPool) {
      const rawAmt = increasesPool[1] || increasesPool[2] || increasesPool[3] || "1";
      const amt = /^\d+$/.test(rawAmt) ? Number(rawAmt) : 1;
      featureBonusFP += amt;
    } else if (nmLower === "clear mind" || nmLower === "third spark" || nmLower === "fourth spark") {
      featureBonusFP += 1;
    }

    const capMatch = descLower.match(/maximum\s+(?:number\s+of\s+)?focus\s+points?\s+(?:increases?\s+to|becomes?)\s+(\d+)/i);
    if (capMatch) {
      maxPoolCap = Math.max(maxPoolCap, Number(capMatch[1]) || 3);
    }
  }

  // Collect all selected feats AND nested sub-choice feats up to activeLevel
  const selectedFeats = [];
  for (const [slotKey, val] of Object.entries(character?.selectedFeats || {})) {
    if (!val || typeof val !== "object") continue;
    const m = String(slotKey).match(/(\d+)$/);
    const slotLvl = m ? Number(m[1]) : Number(val.level) || 1;
    if (slotLvl <= activeLevel) {
      selectedFeats.push(val);
    }
  }
  for (const [subKey, subVal] of Object.entries(character?.featSubChoices || {})) {
    if (!subVal || typeof subVal !== "object" || !subVal.name) continue;
    const m = String(subKey).match(/^(\d+)_/);
    const slotLvl = m ? Number(m[1]) : 1;
    if (slotLvl <= activeLevel) {
      selectedFeats.push(subVal);
    }
  }

  // Strictly match feats that GRANT or INCREASE a Focus Pool / Focus Point (not feats that merely mention spending Focus Points!)
  const featGrantsOrExpandsPool = (feat) => {
    const txt = `${feat.name || ""} ${feat.description || ""}`.toLowerCase();
    if (feat?.classAdjustments?.grantsFocusPool) return true;
    return (
      /(?:gain\s+(?:a\s+)?focus\s+pool|increase\s+the\s+number\s+of\s+focus\s+points|gain\s+(?:an\s+)?additional\s+focus\s+point|granting\s+you\s+a\s+focus\s+pool|expanding\s+that\s+pool|add\s+1\s+focus\s+point\s+to\s+your\s+focus\s+pool)/i.test(
        txt
      ) ||
      /(?:you\s+(?:gain|learn)\s+the\s+[^\n.]{2,45}\s+(?:focus|ki|devotion|runic|avatar|dragoon|composition|order|domain|bloodline|hex|blitz)\s+spell)/i.test(
        txt
      )
    );
  };

  const focusGrantingFeats = selectedFeats.filter(featGrantsOrExpandsPool);

  for (const feat of selectedFeats) {
    const descLower = String(feat.description || "").toLowerCase();
    const capMatch = descLower.match(/maximum\s+(?:number\s+of\s+)?focus\s+points?\s+(?:increases?\s+to|becomes?)\s+(\d+)/i);
    if (capMatch) {
      maxPoolCap = Math.max(maxPoolCap, Number(capMatch[1]) || 3);
    }
  }

  const knownFocusIds = Array.isArray(character?.knownFocusSpells)
    ? character.knownFocusSpells
    : [];

  const chosenIllImageForFocus =
    classId === "illusionist"
      ? character?.selectedFeats?.["class-choice-illusionist-image"] || null
      : null;
  const illusionistImageDef = chosenIllImageForFocus
    ? (activeClass?.illusionistImages || []).find(
        (im) =>
          im.id === chosenIllImageForFocus.id ||
          normalizeKey(im.name) === normalizeKey(chosenIllImageForFocus.name)
      ) || chosenIllImageForFocus
    : null;

  const hasFocusSystem =
    classHasBaseFocus ||
    subclassGrantsFocus ||
    featureGrantsFocus ||
    Boolean(illusionistImageDef?.initialMirageSpell) ||
    focusGrantingFeats.length > 0 ||
    knownFocusIds.length > 0;

  if (!hasFocusSystem) {
    return {
      hasFocusSystem: false,
      isManifestationCaster: false,
      maxFocusPoints: 0,
      classFocusSpells: [],
      allFocusSpells: [],
      autoFocusSpells: [],
      manifestations: []
    };
  }

  const allFocusSpells = (spellsCatalog || []).filter((s) => Boolean(s.isFocus));
  const classFocusSpells = classId
    ? allFocusSpells.filter((s) => s.classId === classId)
    : [];

  // Auto-detect focus spells explicitly granted by active subclass, Illusionist Image, granted features, or selected feats
  // IMPORTANT: Skip Illusionist's generic Lv 1 "Image" overview text so Phantasmal Cheer/Coating/Suture
  // ONLY appear when the player actually picks that Image in the Build UI!
  const filteredGrantedFeaturesForFocus = activeGrantedFeatures.filter(
    (gf) => !(classId === "illusionist" && /^image$/i.test(String(gf.name || "").trim()))
  );

  // Also collect extra Order spells if Order Magic was taken (with explicit Order sub-choice or legacy fallback)
  const extraOrderSubTexts = [];
  const hasOrderMagic = selectedFeats.some((f) => /order magic/i.test(f.name || ""));
  if (hasOrderMagic) {
    let foundExplicitOrderMagic = false;
    for (const [, subMap] of Object.entries(character?.featSubChoices || {})) {
      if (!subMap || typeof subMap !== "object") continue;
      const omOrder = subMap.orderMagicOrder;
      if (omOrder) {
        foundExplicitOrderMagic = true;
        if (omOrder.description) extraOrderSubTexts.push(omOrder.description);
        if (omOrder.focusSpellName) {
          extraOrderSubTexts.push(`you gain the ${omOrder.focusSpellName} order spell`);
        }
      }
    }
    if (!foundExplicitOrderMagic) {
      for (const [, subMap] of Object.entries(character?.featSubChoices || {})) {
        if (!subMap || typeof subMap !== "object") continue;
        const chosenSub = subMap.exploredSubclass || subMap.chosenSubclass;
        if (chosenSub && chosenSub.description) {
          extraOrderSubTexts.push(chosenSub.description);
        }
      }
    }
  }

  // Strip conditional/synergy clauses ("If you have the X Avatar spell...", "Requires X...") so mentioning
  // another spell as a prerequisite or Special synergy never false-grants that spell!
  const stripConditionalSpellMentions = (raw) =>
    String(raw || "").replace(
      /(?:^|[.\n])\s*(?:special\b[^\n.]*)?\bif\s+you\s+(?:have|know|already\s+have|cast)\b[^\n.]*/gi,
      ""
    );

  const grantCorpus = [
    activeSubclass?.description || "",
    ...extraOrderSubTexts,
    illusionistImageDef?.initialMirageSpell
      ? `gain the ${illusionistImageDef.initialMirageSpell} focus spell`
      : "",
    ...filteredGrantedFeaturesForFocus.map((gf) =>
      stripConditionalSpellMentions(`${gf.name || ""} ${gf.description || ""}`)
    ),
    ...focusGrantingFeats.map((f) =>
      stripConditionalSpellMentions(`${f.name || ""} ${f.description || ""}`)
    ),
    ...selectedFeats.map((f) =>
      stripConditionalSpellMentions(`${f.name || ""} ${f.description || ""}`)
    )
  ]
    .join("\n")
    .toLowerCase();

  const autoFocusSpells = [];
  const autoSeen = new Set();
  if (!isManifestationCaster) {
    const candidatePool = classFocusSpells.length > 0 ? classFocusSpells : allFocusSpells;
    for (const fsp of candidatePool) {
      const fullNm = String(fsp.name || "").trim().toLowerCase();
      // Strip disambiguation suffix like " - conjurer" or " - samurai" when matching against rules text
      const nm = fullNm.replace(/\s+-\s+[a-z\s]+$/i, "").trim() || fullNm;
      if (!nm || nm.length < 4 || autoSeen.has(fsp.id)) continue;
      const escaped = nm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/['’]/g, "['’]");
      const grantPattern = new RegExp(
        `(?:gain|learn|cast|and|order\\s+spell|initial\\s+mirage\\s+spell|mirage\\s+spell)\\s+(?:the\\s+)?${escaped}\\b|${escaped}\\s+(?:[a-z]+\\s+)?(?:focus|devotion|ki|darkness|dragoon|runic|avatar|warp|revelation|epiphany|vessel|contract|symphonic|mirage|order)\\s+spell`,
        "i"
      );
      const isSeeDSummonGF = classId === "seed" && nm === "summon gf";
      const isSelectedExactFeatMatch = selectedFeats.some(
        (sf) => String(sf.name || "").trim().toLowerCase() === nm && /focus|order|devotion|symphonic|ki|mirage/i.test(sf.description || "")
      );
      if (isSeeDSummonGF || isSelectedExactFeatMatch || grantPattern.test(grantCorpus)) {
        autoSeen.add(fsp.id);
        autoFocusSpells.push(fsp);
      }
    }
  }

  // Collect Thaumaturge Field of Study Astral Cantrips & Manifestations (+ any selected manifestation feats)
  const manifestations = [];
  if (isManifestationCaster) {
    for (const ab of activeSubclass?.abilities || []) {
      if (ab && (ab.isManifestation || /manifestation/i.test(ab.description || ""))) {
        manifestations.push({
          id: ab.id || `man-${normalizeKey(ab.name)}`,
          name: ab.name,
          cantripName: ab.cantripName || ab.name,
          source: activeSubclass?.name || "Field of Study",
          traits: ab.traits || ["Thaumaturge", "Manifestation"],
          description: ab.description || ""
        });
      }
    }
    for (const feat of selectedFeats) {
      const traitsLower = (feat.traits || []).map((t) => String(t).toLowerCase());
      const descLower = String(feat.description || "").toLowerCase();
      if (
        traitsLower.includes("manifestation") ||
        /\bsubstitute\b[^.]{0,60}\bmanifestation\b|\bgain\s+(?:the\s+)?following\s+manifestation\b/i.test(
          descLower
        )
      ) {
        manifestations.push({
          id: `feat-man-${feat.id || normalizeKey(feat.name)}`,
          name: feat.name,
          cantripName: null,
          source: `Feat (Lv ${feat.level ?? 1})`,
          traits: feat.traits || ["Thaumaturge", "Manifestation"],
          description: feat.description || ""
        });
      }
    }
  }

  // Compute max Focus Points (1..maxPoolCap)
  let baseCount =
    (classHasBaseFocus
      ? Number(activeClass?.initialFocusPoints) || (isManifestationCaster ? 2 : 1)
      : 0) +
    (!classHasBaseFocus && (subclassGrantsFocus || featureGrantsFocus) ? 1 : 0) +
    featureBonusFP +
    focusGrantingFeats.length;

  // SeeD specifically gains +1 FP at 8th and 15th levels
  if (classId === "seed") {
    if (activeLevel >= 8) baseCount += 1;
    if (activeLevel >= 15) baseCount += 1;
  }

  const totalUniqueKnown = isManifestationCaster
    ? 0
    : new Set([
        ...knownFocusIds,
        ...autoFocusSpells.map((s) => s.id)
      ]).size;

  const maxFocusPoints = Math.max(
    1,
    Math.min(maxPoolCap, Math.max(baseCount, totalUniqueKnown))
  );

  return {
    hasFocusSystem: true,
    isManifestationCaster,
    maxFocusPoints,
    classFocusSpells,
    allFocusSpells,
    autoFocusSpells,
    manifestations
  };
}
