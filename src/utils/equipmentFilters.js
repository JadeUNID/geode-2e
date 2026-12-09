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
