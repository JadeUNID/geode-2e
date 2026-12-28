const MAGIC_TRAIT_SET = new Set([
  "magical",
  "arcane",
  "divine",
  "occult",
  "primal",
  "invested",
  "artifact",
  "apex",
  "staff",
  "wand",
  "scroll",
  "intelligent",
  "cursed",
  "relic",
  "arcanima",
  "conjury",
  "thaumaturgy",
  "materia"
]);

const RANGED_WEAPON_GROUPS = new Set([
  "bow",
  "crossbow",
  "crossbow or dart",
  "dart",
  "firearm",
  "sling",
  "bomb"
]);

export const RARITY_OPTIONS = ["Common", "Uncommon", "Rare", "Unique"];

export function getItemRarity(item) {
  const traits = Array.isArray(item?.traits) ? item.traits : [];
  for (const t of traits) {
    const low = String(t).trim().toLowerCase();
    if (low === "unique") return "Unique";
    if (low === "rare") return "Rare";
    if (low === "uncommon") return "Uncommon";
  }
  return "Common";
}

export function isMagicItem(item) {
  const traits = Array.isArray(item?.traits) ? item.traits : [];
  return traits.some((t) => MAGIC_TRAIT_SET.has(String(t).trim().toLowerCase()));
}

export function getWeaponType(wep) {
  const explicit = String(wep?.type || "").trim().toLowerCase();
  if (explicit === "ranged") return "Ranged";
  if (explicit === "melee") return "Melee";
  if (wep?.isRanged || wep?.range) return "Ranged";
  const grp = String(wep?.group || "").trim().toLowerCase();
  if (RANGED_WEAPON_GROUPS.has(grp)) return "Ranged";
  return "Melee";
}

export function getWeaponDice(wep) {
  const raw = String(wep?.damageDie || wep?.damage || "").trim();
  const match = raw.match(/(\d*d\d+)/i);
  if (!match) return raw || "1d6";
  const token = match[1].toLowerCase();
  return token.startsWith("d") ? `1${token}` : token;
}

export function sortDiceList(diceIterable) {
  const parse = (d) => {
    const m = String(d).match(/^(\d+)d(\d+)$/i);
    if (!m) return [999, 999];
    return [Number(m[1]), Number(m[2])];
  };
  return Array.from(new Set(diceIterable))
    .filter(Boolean)
    .sort((a, b) => {
      const [ac, as] = parse(a);
      const [bc, bs] = parse(b);
      if (ac !== bc) return ac - bc;
      if (as !== bs) return as - bs;
      return String(a).localeCompare(String(b));
    });
}

export function formatGilAmount(val) {
  const n = Math.round((Number(val) || 0) * 10) / 10;
  if (Math.abs(n - Math.round(n)) < 1e-6) {
    return Math.round(n).toLocaleString();
  }
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  });
}

/**
 * Formats ALL combat & item statistics for Weapons, Armor, Shields, and Gear
 * so WikiTab and GlobalQuickSearch (Ctrl+K) show complete statblocks.
 */
export function formatEquipmentStatLines(eq = {}) {
  if (!eq || typeof eq !== "object") return "";
  const lines = [];
  const priceStr = eq.price || `${formatGilAmount(eq.priceGil ?? 0)} Gil`;
  lines.push(`Price: ${priceStr} • Bulk: ${eq.bulk ?? "—"} • Level: ${eq.level ?? 0}`);

  const isWeapon = Boolean(eq.damage || eq.damageDie || eq.hands !== undefined && !eq.acBonus);
  const isArmor = Boolean(eq.dexCap !== undefined || eq.checkPenalty !== undefined || eq.acBonus !== undefined && eq.hardness === undefined);
  const isShield = Boolean(eq.hardness !== undefined || eq.bt !== undefined || /shield/i.test(eq._cat || eq.pbSubcategory || ""));

  if (isWeapon) {
    const wepParts = [];
    if (eq.category) wepParts.push(`Category: ${eq.category}`);
    if (eq.group) wepParts.push(`Group: ${eq.group}`);
    const dmg = eq.damage || (eq.damageDie ? `${eq.damageDie}${eq.damageType ? ` ${eq.damageType}` : ""}` : "");
    if (dmg) wepParts.push(`Damage: ${dmg}`);
    if (eq.hands !== undefined && eq.hands !== null && eq.hands !== "") wepParts.push(`Hands: ${eq.hands}`);
    if (eq.range) wepParts.push(`Range: ${eq.range}`);
    if (eq.reload !== undefined && eq.reload !== null && eq.reload !== "") wepParts.push(`Reload: ${eq.reload}`);
    if (wepParts.length > 0) lines.push(wepParts.join(" • "));
  } else if (isShield) {
    const shParts = [];
    if (eq.acBonus !== undefined && eq.acBonus !== null) shParts.push(`AC Bonus: +${eq.acBonus}`);
    if (eq.hardness !== undefined && eq.hardness !== null) shParts.push(`Hardness: ${eq.hardness}`);
    if (eq.hp !== undefined && eq.hp !== null) shParts.push(`HP: ${eq.hp}`);
    if (eq.bt !== undefined && eq.bt !== null) shParts.push(`BT: ${eq.bt}`);
    if (eq.speedPenalty) shParts.push(`Speed Penalty: ${eq.speedPenalty}`);
    if (shParts.length > 0) lines.push(shParts.join(" • "));
  } else if (isArmor) {
    const armParts = [];
    if (eq.category) armParts.push(`Category: ${eq.category}`);
    if (eq.group) armParts.push(`Group: ${eq.group}`);
    if (eq.acBonus !== undefined && eq.acBonus !== null) armParts.push(`AC Bonus: +${eq.acBonus}`);
    if (eq.dexCap !== undefined && eq.dexCap !== null) armParts.push(`Dex Cap: +${eq.dexCap}`);
    if (eq.checkPenalty !== undefined && eq.checkPenalty !== null) armParts.push(`Check Penalty: ${eq.checkPenalty}`);
    if (eq.speedPenalty !== undefined && eq.speedPenalty !== null && eq.speedPenalty !== 0) armParts.push(`Speed Penalty: ${eq.speedPenalty} ft`);
    if (eq.strength !== undefined && eq.strength !== null) armParts.push(`Strength: +${eq.strength}`);
    if (armParts.length > 0) lines.push(armParts.join(" • "));
  }

  return lines.join("\n");
}

