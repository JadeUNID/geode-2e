/**
 * diceEngine.js
 * ---------------------------------------------------------------------------
 * Reusable tabletop dice expression parser, evaluator, preset storage, and
 * roll history engine designed for both the Tools Dice Calculator and future
 * one-click dice rolls across attacks, saves, skills, and spells.
 *
 * Supported syntax:
 *   - Standard & arbitrary dice: d4, d6, d8, d10, d12, d20, d100, d%, dX (e.g. 2d7, 3d6)
 *   - Keep highest / lowest: 2d20kh1, 2d20kl1, 4d6kh3
 *   - Arithmetic & parentheses: +, -, *, ×, /, ÷, ( )
 *   - Examples: "1d20+9", "2d6+4", "(2d8+5)*2", "3d6+1d4-1", "d%"
 * ---------------------------------------------------------------------------
 */

const PRESETS_STORAGE_KEY = "ff2e_dice_presets_v1";
const HISTORY_STORAGE_KEY = "ff2e_dice_history_v1";
const MAX_HISTORY_ENTRIES = 60;

/**
 * Cryptographically strong (when available) uniform integer in [1, sides].
 */
export function rollSingleDie(sides) {
  const n = Math.max(1, Math.floor(Number(sides) || 1));
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const arr = new Uint32Array(1);
    const maxUnbiased = Math.floor(0xffffffff / n) * n;
    let val = 0;
    do {
      crypto.getRandomValues(arr);
      val = arr[0];
    } while (val >= maxUnbiased);
    return (val % n) + 1;
  }
  return Math.floor(Math.random() * n) + 1;
}

/**
 * Normalizes display symbols (×, ÷, −, d%) into standard parseable tokens.
 */
export function normalizeDiceExpression(rawExpr) {
  return String(rawExpr || "")
    .trim()
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/[−–—]/g, "-")
    .replace(/d%/gi, "d100")
    .replace(/\s+/g, "");
}

/**
 * Evaluates a dice term like "2d6", "d20", "4d6kh3", "2d20kl1".
 */
function rollDiceTerm(token) {
  const m = String(token).match(/^(\d*)d(\d+)(?:(kh|kl)(\d+))?$/i);
  if (!m) {
    throw new Error(`Invalid dice notation: "${token}"`);
  }
  const count = m[1] === "" ? 1 : Number(m[1]);
  const sides = Number(m[2]);
  const keepMode = m[3] ? m[3].toLowerCase() : null;
  const keepCount = m[4] ? Number(m[4]) : null;

  if (!Number.isFinite(count) || count < 1 || count > 200) {
    throw new Error(`Dice count must be between 1 and 200 (got ${count})`);
  }
  if (!Number.isFinite(sides) || sides < 1 || sides > 10000) {
    throw new Error(`Die sides must be between 1 and 10000 (got d${sides})`);
  }

  const values = [];
  for (let i = 0; i < count; i += 1) {
    values.push(rollSingleDie(sides));
  }

  let kept = [...values];
  let dropped = [];

  if (keepMode && keepCount !== null) {
    const k = Math.max(0, Math.min(count, keepCount));
    const indexed = values.map((v, idx) => ({ v, idx }));
    indexed.sort((a, b) => (keepMode === "kh" ? b.v - a.v : a.v - b.v));
    const keptIdx = new Set(indexed.slice(0, k).map((x) => x.idx));
    kept = [];
    dropped = [];
    values.forEach((v, idx) => {
      if (keptIdx.has(idx)) kept.push(v);
      else dropped.push(v);
    });
  }

  const subtotal = kept.reduce((sum, v) => sum + v, 0);
  return {
    notation: `${count}d${sides}${keepMode ? `${keepMode}${keepCount}` : ""}`,
    count,
    sides,
    values,
    kept,
    dropped,
    subtotal
  };
}

/**
 * Tokenizes normalized expression into numbers, dice terms, operators, and parens.
 */
function tokenize(expr) {
  const tokens = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if ("+-*/()".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i += 1;
      continue;
    }

    // Match dice term or number starting at i
    const rest = expr.slice(i);
    const diceMatch = rest.match(/^(\d*d\d+(?:(?:kh|kl)\d+)?)/i);
    if (diceMatch) {
      tokens.push({ type: "dice", value: diceMatch[1].toLowerCase() });
      i += diceMatch[1].length;
      continue;
    }

    const numMatch = rest.match(/^(\d+(?:\.\d+)?)/);
    if (numMatch) {
      tokens.push({ type: "num", value: Number(numMatch[1]) });
      i += numMatch[1].length;
      continue;
    }

    throw new Error(`Unexpected character "${ch}" in expression`);
  }

  // Insert implicit multiplication between e.g. ")(" or "2(" or ")d6"
  const out = [];
  for (let k = 0; k < tokens.length; k += 1) {
    const cur = tokens[k];
    const prev = out[out.length - 1];
    if (prev) {
      const prevIsVal =
        prev.type === "num" || prev.type === "dice" || prev.value === ")";
      const curStartsVal =
        cur.type === "num" || cur.type === "dice" || cur.value === "(";
      if (prevIsVal && curStartsVal) {
        out.push({ type: "op", value: "*" });
      }
    }
    out.push(cur);
  }
  return out;
}

/**
 * Recursive-descent arithmetic parser (respects standard PEMDAS + unary +/-).
 */
function evaluateTokens(tokens) {
  let pos = 0;
  const rolls = [];

  const peek = () => tokens[pos] || null;
  const consume = () => tokens[pos++];

  function parseExpression() {
    let left = parseTerm();
    while (peek() && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value;
      const right = parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm() {
    let left = parseUnary();
    while (peek() && (peek().value === "*" || peek().value === "/")) {
      const op = consume().value;
      const right = parseUnary();
      if (op === "*") {
        left = left * right;
      } else {
        if (right === 0) throw new Error("Cannot divide by zero");
        left = left / right;
      }
    }
    return left;
  }

  function parseUnary() {
    if (peek() && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value;
      const val = parseUnary();
      return op === "-" ? -val : val;
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new Error("Unexpected end of expression");

    if (tok.type === "num") {
      consume();
      return tok.value;
    }
    if (tok.type === "dice") {
      consume();
      const rolled = rollDiceTerm(tok.value);
      rolls.push(rolled);
      return rolled.subtotal;
    }
    if (tok.value === "(") {
      consume();
      const val = parseExpression();
      if (!peek() || peek().value !== ")") {
        throw new Error("Missing closing parenthesis ')'");
      }
      consume();
      return val;
    }
    throw new Error(`Unexpected token "${tok.value}"`);
  }

  const rawResult = parseExpression();
  if (pos < tokens.length) {
    throw new Error(`Unexpected token "${tokens[pos].value}"`);
  }

  // Round cleanly to 2 decimals only if fractional (keeps integers exact)
  const total = Number.isInteger(rawResult)
    ? rawResult
    : Math.round(rawResult * 100) / 100;

  return { total, rolls };
}

/**
 * Main entry point for rolling any tabletop dice expression.
 * Designed to be invoked from the Tools Dice Calculator OR any future
 * character sheet button (attacks, saves, skills, spells, initiative).
 */
export function rollDiceExpression(rawExpression, options = {}) {
  const raw = String(rawExpression || "").trim();
  if (!raw) {
    throw new Error("Enter a dice roll or math expression (e.g. 1d20+7)");
  }

  const normalized = normalizeDiceExpression(raw);
  const tokens = tokenize(normalized);
  const { total, rolls } = evaluateTokens(tokens);

  // Detect Natural 20 / Natural 1 when a single d20 is rolled (or kept d20 = 20 / 1)
  const d20Rolls = rolls.filter((r) => r.sides === 20);
  const primaryD20 =
    d20Rolls.length === 1 && d20Rolls[0].kept.length === 1
      ? d20Rolls[0].kept[0]
      : null;

  return {
    id: `roll-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    label: options.label || "",
    expression: raw,
    normalized,
    total,
    rolls,
    isNat20: primaryD20 === 20,
    isNat1: primaryD20 === 1,
    timestamp: Date.now()
  };
}

/**
 * Helper for future sheet buttons (e.g. quickRollD20(11, "Stealth")).
 */
export function quickRollD20(modifier = 0, label = "") {
  const mod = Number(modifier) || 0;
  const expr = mod === 0 ? "1d20" : mod > 0 ? `1d20+${mod}` : `1d20${mod}`;
  return rollDiceExpression(expr, { label });
}

/**
 * Persistence helpers for Saved Dice Presets & Roll History.
 */
export function loadSavedRollPresets() {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveRollPreset({ name, expression }) {
  const cleanedExpr = String(expression || "").trim();
  if (!cleanedExpr) return loadSavedRollPresets();
  const label = String(name || "").trim() || cleanedExpr;
  const prev = loadSavedRollPresets();
  const next = [
    {
      id: `preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: label,
      expression: cleanedExpr,
      createdAt: Date.now()
    },
    ...prev.filter(
      (p) =>
        !(
          p.name.toLowerCase() === label.toLowerCase() &&
          p.expression.toLowerCase() === cleanedExpr.toLowerCase()
        )
    )
  ].slice(0, 40);
  try {
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function deleteRollPreset(presetId) {
  const next = loadSavedRollPresets().filter((p) => p.id !== presetId);
  try {
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function loadRollHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendRollHistory(rollEntry) {
  if (!rollEntry) return loadRollHistory();
  const prev = loadRollHistory();
  const next = [rollEntry, ...prev].slice(0, MAX_HISTORY_ENTRIES);
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function clearRollHistory() {
  try {
    localStorage.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // ignore
  }
  return [];
}
