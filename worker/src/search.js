import { MATCHING_COUNT, MATCHING_THRESHOLD } from "./consts.js";
import { normalize, searchKey, words } from "./utils.js";

// A search key with its code points, so scoring never re-splits strings.
function makeEntry(text, id) {
  const key = searchKey(text);
  return { id, key, codes: Array.from(key, (char) => char.codePointAt(0)) };
}

// Names and their words are shared between people ("محمد" is one entry), so each is scored once per query.
const entries = new Map();
function entry(text) {
  if (!entries.has(text)) entries.set(text, makeEntry(text, entries.size));
  return entries.get(text);
}

function isSubsequence(short, long) {
  let j = 0;
  for (let i = 0; i < short.length; i++) {
    while (j < long.length && long[j] !== short[i]) j++;
    if (j === long.length) return false;
    j++;
  }
  return true;
}

// difflib.SequenceMatcher(None, a, b).ratio() without junk heuristics (names are far below 200 chars)
let rows = [new Uint16Array(64), new Uint16Array(64)];
function matchedLength(a, alo, ahi, b, blo, bhi) {
  const width = bhi - blo + 1;
  if (rows[0].length < width) rows = [new Uint16Array(width * 2), new Uint16Array(width * 2)];
  let previous = rows[0], current = rows[1];
  previous.fill(0, 0, width);
  let best = 0, bestI = alo, bestJ = blo;
  for (let i = alo; i < ahi; i++) {
    const char = a[i];
    current[0] = 0;
    for (let j = blo; j < bhi; j++) {
      const k = b[j] === char ? previous[j - blo] + 1 : 0;
      current[j - blo + 1] = k;
      if (k > best) { best = k; bestI = i - k + 1; bestJ = j - k + 1; }
    }
    const swap = previous; previous = current; current = swap;
  }
  if (!best) return 0;
  return best + matchedLength(a, alo, bestI, b, blo, bestJ) + matchedLength(a, bestI + best, ahi, b, bestJ + best, bhi);
}

// upper bound of ratio(), like SequenceMatcher.quick_ratio()
const available = new Uint8Array(0x10000);
function quickRatio(a, b) {
  for (let i = 0; i < b.length; i++) available[b[i] & 0xffff]++;
  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    if (available[a[i] & 0xffff]) { available[a[i] & 0xffff]--; matches++; }
  }
  for (let i = 0; i < b.length; i++) available[b[i] & 0xffff] = 0;
  return 2 * matches / (a.length + b.length);
}

function score(query, target) {
  if (query.key === target.key) return 1;
  if (target.key.startsWith(query.key)) return 0.95;
  if (target.key.includes(query.key)) return 0.85;
  const q = query.codes, t = target.codes;
  if (q.length >= 3 && isSubsequence(q, t)) return 0.6 + 0.2 * q.length / t.length;
  if (2 * Math.min(q.length, t.length) / (q.length + t.length) < MATCHING_THRESHOLD) return 0;
  if (quickRatio(q, t) < MATCHING_THRESHOLD) return 0;
  const ratio = 2 * matchedLength(q, 0, q.length, t, 0, t.length) / (q.length + t.length);
  return ratio >= MATCHING_THRESHOLD ? ratio : 0;
}

export class PersonSearch {
  constructor(names) {
    this.names = [...names];
    this.index = new Map();
    this.people = this.names.map((name) => {
      const person = { name, full: entry(name), tokens: words(normalize(name)).map(entry) };
      if (!this.index.has(person.full.key)) this.index.set(person.full.key, []);
      this.index.get(person.full.key).push(name);
      return person;
    });
  }

  getExact(name) {
    name = normalize(name);
    const same = this.index.get(searchKey(name)) || [];
    return same.includes(name) ? [name] : same;
  }

  hasPerson(name) {
    return this.getExact(name).length === 1;
  }

  getMatching(name) {
    const query = makeEntry(name), queryTokens = words(normalize(name)).map((word) => makeEntry(word));
    if (!query.key || !queryTokens.length) return [];
    const memo = queryTokens.map(() => new Float64Array(entries.size).fill(-1));
    const ranked = [];
    for (const person of this.people) {
      const full = score(query, person.full);
      let sum = 0, all = true;
      for (let i = 0; i < queryTokens.length; i++) {
        let best = 0;
        for (const target of person.tokens) {
          let value = memo[i][target.id];
          if (value < 0) value = memo[i][target.id] = score(queryTokens[i], target);
          if (value > best) best = value;
        }
        if (!best) all = false;
        sum += best;
      }
      const best = Math.max(full, all ? sum / queryTokens.length : 0);
      if (best >= MATCHING_THRESHOLD) ranked.push([best - 0.001 * person.full.codes.length, person.name]);
    }
    ranked.sort((x, y) => y[0] - x[0] || (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0));
    return ranked.slice(0, MATCHING_COUNT).map((item) => item[1]);
  }
}
