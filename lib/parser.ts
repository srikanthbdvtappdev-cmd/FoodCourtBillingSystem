import type { MenuItemView } from "./types";

/**
 * Voice order parser — turns a spoken sentence into item+quantity matches.
 * Pure function, no browser/node dependencies; runs on the client.
 *
 * Tips that work best when speaking (also shown in the UI):
 *   "two masala puri and three corn chat"          → Masala Puri ×2, Corn Chat ×3
 *   "do paneer burger dena"                        → Paneer Burger ×2   (Hindi numerals ok)
 *   "half veg fried rice, full chicken noodles"    → size variants resolved
 *   "biryani 2 plates"                             → number after the name also works
 *
 * Speech recognition often writes "two" as "to"/"too" — both map to 2 below so
 * the quantity survives. A lone quantity split into its own utterance
 * ("two" [pause] "egg schezwan fried rice") is handled via standaloneQty().
 */

export interface VoiceMatch {
  item: MenuItemView;
  qty: number;
  matchedText: string;
  defaultedVariant: boolean; // true when no size word was spoken
  qtyExplicit: boolean;      // true when a number was actually spoken for this item
}

export interface VoiceParseResult {
  matches: VoiceMatch[];
  leftovers: string[];
}

/** Lowercase base name without parenthetical parts: "Pani Puri (6 pcs)" → "pani puri". */
export function searchableName(name: string): string {
  return stem(
    name.toLowerCase().replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim()
  );
}

/** Drop a trailing 's' so speech plurals match ("coffees" → "coffe" ~ "coffee"). */
function stem(s: string): string {
  return s
    .split(" ")
    .map((t) => (t.length > 3 && t.endsWith("s") && !t.endsWith("ss") && !t.endsWith("us") ? t.slice(0, -1) : t))
    .join(" ");
}

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, ek: 1,
  // "two" is very often transcribed as "to" / "too" by speech recognition —
  // map them to 2 so the spoken quantity survives normalization.
  two: 2, to: 2, too: 2, do: 2, teen: 3, three: 3, char: 4, chaar: 4, chhar: 4, four: 4,
  panch: 5, paanch: 5, five: 5, chhe: 6, che: 6, six: 6,
  saat: 7, seven: 7, aath: 8, eight: 8, nau: 9, nine: 9,
  das: 10, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fifty: 50,
  bees: 20, bis: 20, tis: 30, chalis: 40, pachas: 50, sau: 100,
};

const PHRASE_FILLERS = [
  "kar do", "kar de", "kardo", "karde", "kar dijiye", "kar dina", "karna", "kariye",
  "de do", "dedo", "de dena", "dijiye", "chahiye", "mujhe",
  "lagana", "laga do", "bana do", "banao", "ready karo",
];
const WORD_FILLERS = [
  "please", "pls", "and", "aur", "hai", "bhi", "toh", "to", "then",
  "dena", "de", "ka", "ki", "ke", "ko", "se", "mera", "meri", "for",
  "order", "add", "want", "i", "need", "give", "get", "me", "my", "can",
  "plate", "plates", "pcs", "pc", "piece", "pieces", "portion", "portions",
  "bowl", "bowls", "cup", "cups", "glass", "glasses", "serving", "servings",
  "size", "make", "it", "them", "ya", "or", "also", "some",
  "plus", "mean", "matlab", "yaar", "bhaiya", "bhai",
];

const SIZE_WORDS: Record<string, string> = {
  half: "Half", adha: "Half", adhe: "Half", aadha: "Half", aadhe: "Half",
  full: "Full", poora: "Full", pura: "Full",
  regular: "Regular", normal: "Regular",
  large: "Large", bada: "Large", bade: "Large",
};

/** How people SAY items vs how the board SPELLS them (word-level swaps). */
const WORD_ALIASES: Record<string, string> = {
  poori: "puri", chaat: "chat", chai: "tea",
  kebab: "kabab", kabaab: "kabab", shezwan: "schezwan",
  curacao: "curaçao", dahi: "dhahi",
  teramisu: "tiramisu", tiramasu: "tiramisu",
};

/** Common spoken shorthands → full menu names (phrase-level swaps). */
const PHRASE_ALIASES: [string, string][] = [
  ["kit kat", "kitkat"],
  ["veg burger", "veg classic burger"],
  ["classic burger", "veg classic burger"],
  ["cheese fries", "cheese loaded fries"],
  ["peri peri fries", "peri peri french fries"],
  ["veg rice", "veg fried rice"],
  ["gobi rice", "gobi fried rice"],
  ["egg rice", "egg fried rice"],
  ["chicken rice", "chicken fried rice"],
  ["bun maska", "classic bun maska"],
  ["oreo shake", "oreo milkshake"],
  ["chocolate shake", "chocolate milkshake"],
  ["vanilla milkshake", "vanilla shake"],
  // "tiramisu" as Chrome often transcribes it (split or misspelled)
  ["tirami su", "tiramisu"],
  ["tira misu", "tiramisu"],
  ["tirami soup", "tiramisu"],
  ["tear a misu", "tiramisu"],
];

interface Found {
  word: string;
  start: number;
  end: number;
}

/** Find the LAST occurrence of any word from `dict` inside [from,to). */
function findWordLast(text: string, dict: Record<string, string>, from: number, to: number): Found | null {
  let best: Found | null = null;
  for (const w of Object.keys(dict)) {
    let idx = from;
    for (;;) {
      const hit = text.indexOf(w, idx);
      if (hit === -1 || hit >= to) break;
      const beforeOk = hit === 0 || /[\s\d]/.test(text[hit - 1]);
      const afterOk = hit + w.length >= text.length || /[\s\d]/.test(text[hit + w.length]);
      if (beforeOk && afterOk) best = { word: w, start: hit, end: hit + w.length };
      idx = hit + 1;
    }
  }
  return best;
}

/** Find the FIRST occurrence of any word from `dict` inside [from,to). */
function findWordFirst(text: string, dict: Record<string, string>, from: number, to: number): Found | null {
  for (const w of Object.keys(dict)) {
    const hit = text.indexOf(w, from);
    if (hit === -1 || hit >= to) continue;
    const beforeOk = hit === 0 || /[\s\d]/.test(text[hit - 1]);
    const afterOk = hit + w.length >= text.length || /[\s\d]/.test(text[hit + w.length]);
    if (beforeOk && afterOk) return { word: w, start: hit, end: hit + w.length };
  }
  return null;
}

function normalize(raw: string): string {
  let t = " " + raw.toLowerCase().replace(/[.,!?;:"']/g, " ").replace(/\s+/g, " ") + " ";
  for (const p of PHRASE_FILLERS) t = t.replaceAll(" " + p + " ", " ");
  for (const [w, a] of Object.entries(WORD_ALIASES)) t = t.replaceAll(" " + w + " ", " " + a + " ");
  for (const [from, to] of PHRASE_ALIASES) t = t.replaceAll(" " + from + " ", " " + to + " ");
  for (const [w, n] of Object.entries(NUMBER_WORDS)) {
    t = t.replace(new RegExp(`\\s${w}\\s`, "g"), ` ${n} `);
  }
  for (const w of WORD_FILLERS) t = t.replaceAll(" " + w + " ", " ");
  t = t.replace(/\s+/g, " ").trim();
  return stem(t);
}

interface RawMatch {
  item: MenuItemView;
  base: string;
  start: number;
  end: number;
}

export function parseOrderText(raw: string, items: MenuItemView[]): VoiceParseResult {
  const text = normalize(raw);
  if (!text) return { matches: [], leftovers: [] };

  // ---- group by base name for variant resolution ----
  const byBase = new Map<string, MenuItemView[]>();
  for (const it of items) {
    const b = searchableName(it.name);
    if (!b) continue;
    const arr = byBase.get(b) ?? [];
    arr.push(it);
    byBase.set(b, arr);
  }

  // ---- pass 1: find all base-name occurrences (longest first, no overlaps) ----
  const sortedBases = [...byBase.keys()].sort((a, b) => b.length - a.length);
  const consumed: [number, number][] = [];
  const raws: RawMatch[] = [];

  for (const base of sortedBases) {
    let from = 0;
    for (;;) {
      const idx = text.indexOf(base, from);
      if (idx === -1) break;
      from = idx + 1;
      const end = idx + base.length;
      const beforeOk = idx === 0 || /[\s\d]/.test(text[idx - 1]);
      const afterOk = end >= text.length || /[\s\d]/.test(text[end]);
      if (!beforeOk || !afterOk) continue;
      if (consumed.some(([s, e]) => idx < e && end > s)) continue;
      // any sibling works as placeholder; exact variant chosen in pass 2
      raws.push({ item: byBase.get(base)![0], base, start: idx, end });
      consumed.push([idx, end]);
      from = end;
    }
  }
  raws.sort((a, b) => a.start - b.start);

  // ---- pass 2: bind quantity + size word to each match ----
  const matches: VoiceMatch[] = [];
  for (let i = 0; i < raws.length; i++) {
    const m = raws[i];
    const next = raws[i + 1];

    // quantity: nearest standalone number just BEFORE the name.
    // Take the LAST matching number in the window (closest to the name),
    // e.g. "2 biryani 3 masala puri" → Masala Puri gets 3, not 2.
    const pre = text.slice(Math.max(0, m.start - 18), m.start);
    const preNums = [...pre.matchAll(/(?:^|\s)(\d{1,3})(?=\s*(?:\S+\s+){0,2}$)/g)];
    const preNum = preNums.length ? preNums[preNums.length - 1] : null;
    let qty = preNum ? Math.max(1, Math.min(50, parseInt(preNum[1], 10))) : 1;
    let qtyStart = m.start;
    if (preNum) {
      qtyStart = Math.max(0, m.start - pre.length + preNum.index);
    }

    // trailing number ("biryani 2") only when no other item follows closely
    let postEnd = m.end;
    let postBound = false;
    if (!preNum) {
      const post = text.slice(m.end, m.end + 15);
      const postNum = post.match(/^\s(\d{1,3})(\s|$)/);
      if (postNum && (!next || next.start - m.end > 12)) {
        qty = Math.max(1, Math.min(50, parseInt(postNum[1], 10)));
        postEnd = m.end + postNum[0].length;
        postBound = true;
      }
    }

    // size word: immediately before the name (closest), else right after it
    const preQual = findWordLast(text, SIZE_WORDS, Math.max(0, m.start - 14), m.start);
    let qual = preQual;
    let qualRange: [number, number] | null = preQual ? [preQual.start, preQual.end] : null;
    if (!qual) {
      const postQual = findWordFirst(text, SIZE_WORDS, m.end, m.end + 14);
      if (postQual) {
        qual = postQual;
        qualRange = [postQual.start, postQual.end];
        postEnd = Math.max(postEnd, postQual.end);
      }
    }

    // resolve the exact variant
    let chosen = m.item;
    let defaultedVariant = true;
    const siblings = byBase.get(m.base)!;
    if (qual) {
      const want = SIZE_WORDS[qual.word];
      const sib = siblings.find((s) => s.name.includes(`(${want})`));
      if (sib) { chosen = sib; defaultedVariant = false; }
    } else if (siblings.length > 1) {
      const full = siblings.find((s) => s.name.includes("(Full)"));
      const reg = siblings.find((s) => s.name.includes("(Regular)"));
      chosen = full ?? reg ?? m.item;
      defaultedVariant = true;
    } else {
      defaultedVariant = false;
    }

    matches.push({ item: chosen, qty, matchedText: m.base, defaultedVariant, qtyExplicit: !!(preNum || postBound) });
    consumed.push([Math.min(m.start, qtyStart, qualRange?.[0] ?? m.start), Math.max(postEnd, qualRange?.[1] ?? m.end)]);
  }

  // ---- leftovers = text minus consumed ranges ----
  let rest = text;
  for (const [s, e] of consumed) rest = rest.slice(0, s) + "\u0001".repeat(e - s) + rest.slice(e);
  const leftovers = rest
    .split(/\s+/)
    .filter((w) => w && !/^\d+$/.test(w))
    .map((w) => w.replace(/\u0001/g, ""))
    .filter((w) => w.length > 1 && !/^\u0001+$/.test(w));

  return { matches, leftovers };
}

/**
 * A lone quantity spoken as its own utterance ("two" [pause] "egg schezwan
 * fried rice"). Speech recognition emits two separate results; the caller
 * remembers this number and applies it to the next item without one.
 * Returns null when the text is anything other than a bare 1–50 quantity.
 */
export function standaloneQty(raw: string): number | null {
  const t = raw
    .toLowerCase()
    .replace(/[.,!?;:"']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!t) return null;
  // drop filler words, but never drop a number word ("to" = 2)
  const tokens = t
    .split(" ")
    .filter((w) => w && (NUMBER_WORDS[w] !== undefined || !WORD_FILLERS.includes(w)));
  if (tokens.length !== 1) return null;
  const w = tokens[0];
  const n = /^\d{1,3}$/.test(w) ? parseInt(w, 10) : NUMBER_WORDS[w] ?? NaN;
  return n >= 1 && n <= 50 ? n : null;
}

/**
 * Split a typed query into quantity + search text, for the autocomplete box.
 *   "2 mas"        → { qty: 2, q: "mas" }
 *   "tiramisu two"  → { qty: 2, q: "tiramisu" }   (trailing number also works)
 *   "do tiramisu"   → { qty: 2, q: "tiramisu" }   (number words incl. to/too)
 * Leading number wins over trailing; qty clamped to 1–50; null = none typed.
 */
export function splitQtyAndQuery(raw: string): { qty: number | null; q: string } {
  let t = raw.toLowerCase().replace(/[.,!?;:"']/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return { qty: null, q: "" };
  let qty: number | null = null;

  // leading number: digits or a number word ("two", "do", "to"…)
  let m = t.match(/^(\d{1,3})(\s|$)/);
  if (m) { qty = parseInt(m[1], 10); t = t.slice(m[0].length).trim(); }
  else {
    const w0 = t.split(" ")[0];
    if (w0 && NUMBER_WORDS[w0] !== undefined) { qty = NUMBER_WORDS[w0]; t = t.slice(w0.length).trim(); }
  }

  // trailing number, only when nothing led
  if (qty === null) {
    m = t.match(/\s(\d{1,3})$/);
    if (m) { qty = parseInt(m[1], 10); t = t.slice(0, t.length - m[0].length).trim(); }
    else {
      const ws = t.split(" ");
      const wl = ws[ws.length - 1];
      if (ws.length > 1 && wl && NUMBER_WORDS[wl] !== undefined) { qty = NUMBER_WORDS[wl]; t = ws.slice(0, -1).join(" ").trim(); }
    }
  }

  if (qty !== null) qty = Math.max(1, Math.min(50, qty));
  return { qty, q: t };
}

/** "Did you mean…" suggestions for unrecognized chips. */
export function suggest(leftover: string, items: MenuItemView[], exclude: Set<number>): MenuItemView[] {
  const q = stem(leftover.toLowerCase().trim());
  const scored = items
    .filter((i) => !exclude.has(i.id) && i.available)
    .map((i) => {
      const n = searchableName(i.name);
      let score = 0;
      if (n.includes(q) || q.includes(n)) score += 5;
      const qtoks = q.split(" ");
      for (const t of n.split(" ")) {
        if (qtoks.some((x) => x.length > 2 && (t.startsWith(x) || x.startsWith(t)))) score += 2;
      }
      return { i, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, 3).map((s) => s.i);
}
