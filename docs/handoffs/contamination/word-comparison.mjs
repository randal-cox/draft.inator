/**
 * Conservative, bounded comparison of visible prose. This is a writing aid,
 * not evidence of authorship, provenance, or whether a passage was generated.
 * No input text is returned. Ranges are half-open UTF-16 offsets in `current`.
 */
export const WORD_COMPARISON_LIMITS = Object.freeze({
  maxCharacters: 500_000,
  maxWords: 100_000,
  maxWork: 2_000_000,
});

// Keep Unicode words, internal apostrophes/hyphens, and scientific numbers
// together. In particular, changing 12.5 to 13.5 must not retain its final 5.
const WORD = /[+\-−]?\p{N}+(?:[.,]\p{N}+)*(?:[eE][+\-−]?\p{N}+)?(?![\p{L}\p{M}\p{N}])|[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’‐‑-][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu;
const PARAGRAPH_BREAK = /\n[\t \r]*\n/u;
const gapKey = text => text.normalize('NFC').replace(/\s/gu, '');

function tokenize(text, maximum) {
  const tokens = [];
  const paragraphs = [];
  let paragraphStart = 0;
  let previousEnd = 0;
  for (const match of text.matchAll(WORD)) {
    if (tokens.length === maximum) return null;
    if (tokens.length && PARAGRAPH_BREAK.test(text.slice(previousEnd, match.index))) {
      paragraphs.push({ start: paragraphStart, end: tokens.length });
      paragraphStart = tokens.length;
    }
    tokens.push({ start: match.index, end: match.index + match[0].length, key: match[0].normalize('NFC') });
    previousEnd = match.index + match[0].length;
  }
  if (tokens.length) paragraphs.push({ start: paragraphStart, end: tokens.length });
  for (const paragraph of paragraphs) {
    // Token keys cannot contain NUL, so this is an exact, unambiguous key.
    paragraph.key = tokens.slice(paragraph.start, paragraph.end).map(token => token.key).join('\0');
  }
  return { tokens, paragraphs };
}

function backtrack(trace, before, current, pairs) {
  let x = before.length;
  let y = current.length;
  for (let d = trace.length - 1; d > 0; d--) {
    const previous = trace[d - 1];
    const k = x - y;
    const previousK = k === -d || (k !== d && previous[k - 1 + d - 1] < previous[k + 1 + d - 1]) ? k + 1 : k - 1;
    const previousX = previous[previousK + d - 1];
    const previousY = previousX - previousK;
    while (x > previousX && y > previousY) {
      pairs.push([before[--x], current[--y]]);
    }
    x = previousX;
    y = previousY;
  }
  while (x > 0 && y > 0) pairs.push([before[--x], current[--y]]);
}

// Myers' word sequence alignment, with compact frontier snapshots. A failed
// bounded alignment contributes no speculative interior matches.
function align(before, current, beforeTokens, currentTokens, pairs, budget) {
  let first = 0;
  let beforeEnd = before.length;
  let currentEnd = current.length;
  while (first < beforeEnd && first < currentEnd) {
    if (!budget.take()) return;
    if (beforeTokens[before[first]].key !== currentTokens[current[first]].key) break;
    pairs.push([before[first], current[first]]);
    first++;
  }
  while (beforeEnd > first && currentEnd > first) {
    if (!budget.take()) return;
    if (beforeTokens[before[beforeEnd - 1]].key !== currentTokens[current[currentEnd - 1]].key) break;
    pairs.push([before[--beforeEnd], current[--currentEnd]]);
  }
  const a = before.slice(first, beforeEnd);
  const b = current.slice(first, currentEnd);
  if (!a.length || !b.length) return;
  const trace = [];
  let previous = null;
  for (let d = 0; d <= a.length + b.length; d++) {
    const frontier = new Int32Array(2 * d + 1);
    for (let k = -d; k <= d; k += 2) {
      if (!budget.take()) return;
      let x;
      if (!d) x = 0;
      else if (k === -d || (k !== d && previous[k - 1 + d - 1] < previous[k + 1 + d - 1])) x = previous[k + 1 + d - 1];
      else x = previous[k - 1 + d - 1] + 1;
      let y = x - k;
      while (x < a.length && y < b.length) {
        if (!budget.take()) return;
        if (beforeTokens[a[x]].key !== currentTokens[b[y]].key) break;
        x++;
        y++;
      }
      frontier[k + d] = x;
      if (x >= a.length && y >= b.length) {
        trace.push(frontier);
        backtrack(trace, a, b, pairs);
        return;
      }
    }
    trace.push(frontier);
    previous = frontier;
  }
}

function makeRanges(pairs, beforeTokens, currentTokens, beforeText, currentText, minimumWords) {
  pairs.sort((a, b) => a[1] - b[1]);
  const ranges = [];
  let matchedWords = 0;
  let matchedRuns = 0;
  let first = 0;
  for (let end = 1; end <= pairs.length; end++) {
    if (end < pairs.length && pairs[end][0] === pairs[end - 1][0] + 1 && pairs[end][1] === pairs[end - 1][1] + 1) continue;
    if (end - first >= minimumWords) {
      matchedRuns++;
      matchedWords += end - first;
      let range = null;
      for (let i = first; i < end; i++) {
        const [a, b] = pairs[i];
        const token = currentTokens[b];
        const preceding = i > first ? pairs[i - 1] : null;
        // Whitespace changes do not change wording; changed punctuation,
        // symbols, and emoji must never be painted as unchanged.
        const sameGap = preceding && gapKey(beforeText.slice(beforeTokens[preceding[0]].end, beforeTokens[a].start)) === gapKey(currentText.slice(currentTokens[preceding[1]].end, token.start));
        if (range && sameGap) range.end = token.end;
        else {
          range = { start: token.start, end: token.end };
          ranges.push(range);
        }
      }
    }
    first = end;
  }
  return { ranges, matchedWords, matchedRuns };
}

/**
 * Compare case-sensitive, NFC-normalized Unicode words. Whitespace changes
 * are ignored. Only contiguous sequences of at least `minimumWords` words
 * qualify (default 3, minimum 3); punctuation changes split their ranges.
 *
 * Whole unchanged paragraphs can move; duplicate paragraphs match one-to-one.
 * Other matches use ordered word sequence alignment. Matching words alone do
 * not establish a common source. A limited result is conservative and partial.
 * `work` counts alignment/frontier steps; tokenization is separately bounded
 * by maxCharacters/maxWords. Lower maxWork values can be used by callers.
 */
export function compareUnchangedWords(before, current, options = {}) {
  if (typeof before !== 'string' || typeof current !== 'string') throw new TypeError('Comparison requires two strings.');
  const minimumWords = options.minimumWords ?? 3;
  const maxWork = options.maxWork ?? WORD_COMPARISON_LIMITS.maxWork;
  if (!Number.isSafeInteger(minimumWords) || minimumWords < 3) throw new RangeError('minimumWords must be an integer of at least 3.');
  if (!Number.isSafeInteger(maxWork) || maxWork < 1 || maxWork > WORD_COMPARISON_LIMITS.maxWork) throw new RangeError('maxWork exceeds comparison limits.');
  const limits = { ...WORD_COMPARISON_LIMITS, maxWork };
  const result = {
    ranges: [], matchedWords: 0, matchedRuns: 0, limited: false, reason: null,
    scope: 'exact-word-runs', minimumWords,
    compared: { beforeWords: null, currentWords: null }, limits, work: 0,
  };
  if (before.length > limits.maxCharacters || current.length > limits.maxCharacters) {
    return { ...result, limited: true, reason: 'character-limit' };
  }
  const a = tokenize(before, limits.maxWords);
  const b = tokenize(current, limits.maxWords);
  result.compared = { beforeWords: a?.tokens.length ?? null, currentWords: b?.tokens.length ?? null };
  if (!a || !b) return { ...result, limited: true, reason: 'word-limit' };
  const budget = {
    take() {
      if (result.work >= maxWork) {
        result.limited = true;
        result.reason = 'work-limit';
        return false;
      }
      result.work++;
      return true;
    },
  };
  const pairs = [];
  const usedBefore = new Uint8Array(a.tokens.length);
  const usedCurrent = new Uint8Array(b.tokens.length);
  const paragraphs = new Map();
  for (const paragraph of a.paragraphs) {
    if (paragraph.end - paragraph.start < minimumWords) continue;
    let entry = paragraphs.get(paragraph.key);
    if (!entry) paragraphs.set(paragraph.key, entry = { paragraphs: [], next: 0 });
    entry.paragraphs.push(paragraph);
  }
  for (const paragraph of b.paragraphs) {
    const entry = paragraphs.get(paragraph.key);
    const original = entry?.paragraphs[entry.next];
    if (!original) continue;
    entry.next++;
    for (let i = 0; i < paragraph.end - paragraph.start; i++) {
      if (!budget.take()) break;
      const oldIndex = original.start + i;
      const newIndex = paragraph.start + i;
      pairs.push([oldIndex, newIndex]);
      usedBefore[oldIndex] = 1;
      usedCurrent[newIndex] = 1;
    }
    if (result.limited) break;
  }
  if (!result.limited) {
    const unmatchedBefore = [];
    const unmatchedCurrent = [];
    for (let i = 0; i < a.tokens.length; i++) if (!usedBefore[i]) unmatchedBefore.push(i);
    for (let i = 0; i < b.tokens.length; i++) if (!usedCurrent[i]) unmatchedCurrent.push(i);
    align(unmatchedBefore, unmatchedCurrent, a.tokens, b.tokens, pairs, budget);
  }
  return { ...result, ...makeRanges(pairs, a.tokens, b.tokens, before, current, minimumWords) };
}
