/**
 * fuzzySearch.js
 * ---------------------------------------------------------------------------
 * Fast, performance-friendly near-match search & relevance ranking utility.
 *
 * Examples:
 *  - "crown of companion"  -> matches "Crown of the Companion" (high score!)
 *  - "companion crown"     -> matches "Crown of the Companion"
 *  - "blazng bolt"         -> matches "Blazing Bolt" (1-char typo tolerance)
 *  - Exact & prefix matches always rank first, followed by closest near-matches.
 * ---------------------------------------------------------------------------
 */

function normalizeSearchStr(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/['’‘`]/g, "")
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Checks whether `token` is a subsequence of `target` (e.g. "blzng" in "blazing")
 * or within a 1-character typo of a word in `targetWords`.
 * Returns a score bonus (> 0) if matched, else 0.
 */
function fuzzyTokenMatch(token, targetNorm, targetWords) {
  if (!token) return 0;

  // 1. Exact word match
  for (let i = 0; i < targetWords.length; i += 1) {
    if (targetWords[i] === token) return 100;
  }

  // 2. Word prefix match (e.g. "comp" -> "companion")
  for (let i = 0; i < targetWords.length; i += 1) {
    if (targetWords[i].startsWith(token)) return 85;
  }

  // 3. Direct substring anywhere in target
  if (targetNorm.includes(token)) return 70;

  // 4. For tokens length >= 4: allow 1-edit typo (deletion, substitution, or transposition) against target words
  if (token.length >= 4) {
    for (let i = 0; i < targetWords.length; i += 1) {
      const w = targetWords[i];
      if (Math.abs(w.length - token.length) > 1) continue;
      if (isWithinOneEdit(token, w)) return 55;
    }

    // 5. Tight ordered subsequence match inside a single word (e.g. "companon" -> "companion")
    for (let i = 0; i < targetWords.length; i += 1) {
      const w = targetWords[i];
      if (w.length > token.length + 3) continue;
      if (isSubsequence(token, w)) return 45;
    }
  }

  return 0;
}

function isWithinOneEdit(a, b) {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;

  if (la === lb) {
    let diffs = 0;
    for (let i = 0; i < la; i += 1) {
      if (a[i] !== b[i]) {
        // Adjacent transposition counts as 1 edit
        if (i + 1 < la && a[i] === b[i + 1] && a[i + 1] === b[i]) {
          diffs += 1;
          i += 1;
        } else {
          diffs += 1;
        }
        if (diffs > 1) return false;
      }
    }
    return diffs <= 1;
  }

  const shorter = la < lb ? a : b;
  const longer = la < lb ? b : a;
  let i = 0;
  let j = 0;
  let skipped = false;
  while (i < shorter.length && j < longer.length) {
    if (shorter[i] === longer[j]) {
      i += 1;
      j += 1;
    } else if (!skipped) {
      skipped = true;
      j += 1;
    } else {
      return false;
    }
  }
  return true;
}

function isSubsequence(needle, haystack) {
  let i = 0;
  for (let j = 0; j < haystack.length && i < needle.length; j += 1) {
    if (needle[i] === haystack[j]) i += 1;
  }
  return i === needle.length;
}

/**
 * Computes a relevance score (0 = no match, higher = closer match) for `query`
 * against `primaryText` (e.g., item/spell/feat name) and optional `secondaryText`
 * (e.g., traits, category, description).
 */
export function fuzzyScoreText(query, primaryText, secondaryText = "") {
  const qNorm = normalizeSearchStr(query);
  if (!qNorm) return 1;

  const pNorm = normalizeSearchStr(primaryText);
  if (pNorm) {
    // 1. Exact primary name match
    if (pNorm === qNorm) return 1000;

    // 2. Primary name starts with query
    if (pNorm.startsWith(qNorm)) {
      return 880 - Math.min(80, pNorm.length - qNorm.length);
    }

    // 3. Exact substring inside primary name
    const idx = pNorm.indexOf(qNorm);
    if (idx >= 0) {
      const boundaryBonus = idx === 0 || pNorm[idx - 1] === " " ? 40 : 0;
      return 740 + boundaryBonus - Math.min(60, idx);
    }

    // 4. Token-based near match on primary name ("crown of companion" -> "Crown of the Companion")
    const qTokens = qNorm.split(" ").filter(Boolean);
    const pWords = pNorm.split(" ").filter(Boolean);
    if (qTokens.length > 0 && pWords.length > 0) {
      let matchedTokens = 0;
      let tokenScoreSum = 0;
      let inOrderHits = 0;
      let lastPos = -1;

      for (let t = 0; t < qTokens.length; t += 1) {
        const tok = qTokens[t];
        const ts = fuzzyTokenMatch(tok, pNorm, pWords);
        if (ts > 0) {
          matchedTokens += 1;
          tokenScoreSum += ts;
          const pos = pNorm.indexOf(tok.slice(0, Math.min(3, tok.length)), Math.max(0, lastPos));
          if (pos >= lastPos && pos !== -1) {
            inOrderHits += 1;
            lastPos = pos;
          }
        }
      }

      // All tokens matched in primary name (e.g., "crown of companion" vs "crown of the companion")
      if (matchedTokens === qTokens.length) {
        const avgToken = tokenScoreSum / qTokens.length;
        const orderBonus = inOrderHits === qTokens.length ? 55 : 0;
        const lengthPenalty = Math.min(50, Math.abs(pNorm.length - qNorm.length));
        return Math.round(520 + avgToken * 1.4 + orderBonus - lengthPenalty);
      }

      // If multi-word query matched >= 75% of meaningful words (ignoring tiny filler words like "of", "the", "a")
      const meaningful = qTokens.filter((tok) => tok.length >= 3);
      if (meaningful.length >= 2) {
        let mHits = 0;
        let mScore = 0;
        for (const tok of meaningful) {
          const ts = fuzzyTokenMatch(tok, pNorm, pWords);
          if (ts > 0) {
            mHits += 1;
            mScore += ts;
          }
        }
        if (mHits === meaningful.length) {
          return Math.round(480 + (mScore / meaningful.length) * 1.1);
        }
      }
    }

    // 5. Compact ordered subsequence on primary name for queries >= 5 chars (e.g. "crwncomp")
    const qCompact = qNorm.replace(/\s+/g, "");
    const pCompact = pNorm.replace(/\s+/g, "");
    if (qCompact.length >= 5 && pCompact.length <= qCompact.length * 2.5 && isSubsequence(qCompact, pCompact)) {
      return 360 - Math.min(60, pCompact.length - qCompact.length);
    }
  }

  // 6. Fallback to secondary text (traits, category, description)
  if (secondaryText) {
    const sNorm = normalizeSearchStr(secondaryText);
    if (sNorm.includes(qNorm)) {
      return 240;
    }
    const qTokens = qNorm.split(" ").filter((t) => t.length >= 2);
    if (qTokens.length > 1 && qTokens.every((t) => sNorm.includes(t))) {
      return 180;
    }
  }

  return 0;
}

/**
 * Filters `items` by fuzzy near-match relevance against `query` and sorts
 * results from closest match to farthest match (preserving original order
 * when `query` is empty).
 */
export function fuzzyFilterAndSort(
  items = [],
  query = "",
  getPrimary = (it) => it?.name || "",
  getSecondary = () => ""
) {
  const q = String(query || "").trim();
  if (!q) return items;

  const scored = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const score = fuzzyScoreText(q, getPrimary(item), getSecondary(item));
    if (score > 0) {
      scored.push({ item, score, name: String(getPrimary(item) || "") });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.name.localeCompare(b.name);
  });

  return scored.map((entry) => entry.item);
}
