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
 *
 * NEAR-SOUND MATCHING: recognition writes items the way they SOUND, not the
 * way the board spells them — "mint mojito" comes back as "minute mojito",
 * "paneer" as "panner", "peri peri" as "pari pari". After the exact pass, a
 * fuzzy pass re-checks the leftover words against every item name using a
 * consonant skeleton + edit distance (see fuzzyFind). Matches it finds are
 * flagged with `fuzzyHeard` so the UI can show what was actually heard.
 */

export interface VoiceMatch {
  item: MenuItemView;
  qty: number;
  matchedText: string;
  defaultedVariant: boolean; // true when no size word was spoken
  qtyExplicit: boolean;      // true when a number was actually spoken for this item
  fuzzyHeard?: string;       // set when matched by SOUND, not exact text: what was heard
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
  "please", "pls", "and", "aur", "hai", "hain", "bhi", "toh", "to", "then",
  "dena", "de", "ka", "ki", "ke", "ko", "se", "mera", "meri", "for",
  "order", "add", "want", "i", "need", "give", "get", "me", "my", "can",
  "plate", "plates", "pcs", "pc", "piece", "pieces", "portion", "portions",
  "bowl", "bowls", "cup", "cups", "glass", "glasses", "serving", "servings",
  "size", "make", "it", "them", "ya", "or", "also", "some",
  "plus", "mean", "matlab", "yaar", "bhaiya", "bhai",
  // recognizers insert these constantly between the words that matter
  "the", "with", "without", "na", "kuch",
];

const SIZE_WORDS: Record<string, string> = {
  half: "Half", adha: "Half", adhe: "Half", aadha: "Half", aadhe: "Half",
  full: "Full", poora: "Full", pura: "Full",
  regular: "Regular", normal: "Regular",
  large: "Large", bada: "Large", bade: "Large",
};

/**
 * How people (and speech recognizers) SAY items vs how the board SPELLS them.
 * Word-level swaps — applied before the exact pass, so a heard spelling that is
 * listed here matches the board name directly (no fuzzy guessing involved).
 */
const WORD_ALIASES: Record<string, string> = {
  poori: "puri", chaat: "chat", chai: "tea",
  kebab: "kabab", kabaab: "kabab", kabob: "kabab",
  // "schezwan" — however the recognizer spells it, it is this stall's word
  shezwan: "schezwan", szechwan: "schezwan", szechuan: "schezwan",
  schezuan: "schezwan", schezwuan: "schezwan", setchwan: "schezwan",
  satchwan: "schezwan", seshwan: "schezwan", sheshwan: "schezwan",
  suchwan: "schezwan", sachwan: "schezwan", shetwan: "schezwan",
  schezvan: "schezwan",
  // …and how Indian English actually says it: the v/w swap, the dropped c,
  // the trailing "-t" (Kannada-influenced "seshwant") — every one of these
  // was heard at the counter or produced by the en-IN recognizer
  sezwan: "schezwan", seswan: "schezwan", suchvan: "schezwan",
  chezwan: "schezwan", seshvan: "schezwan", shesvan: "schezwan",
  sesuvan: "schezwan", shazwan: "schezwan", sashwan: "schezwan",
  seshwant: "schezwan", sashwant: "schezwan", schezwant: "schezwan",
  sheshwant: "schezwan", suchwant: "schezwan",
  sezvan: "schezwan", shezvan: "schezwan", suchuan: "schezwan",
  sezchuan: "schezwan", saswan: "schezwan",
  sesvan: "schezwan", shazvan: "schezwan", chesvan: "schezwan",
  sheswan: "schezwan",
  schezwin: "schezwan", schezween: "schezwan", schezwam: "schezwan",
  sashwam: "schezwan", schezwann: "schezwan",
  // "chilli" — the one-l / double-l-y spellings recognizers love
  chili: "chilli", chilly: "chilli", chily: "chilli",
  // "peri peri" — the Portuguese-Indian spellings recognizers produce
  piri: "peri", perry: "peri",
  curacao: "curaçao", kuracao: "curaçao", kurakao: "curaçao", curaso: "curaçao",
  dahi: "dhahi", dhai: "dhahi",
  teramisu: "tiramisu", tiramasu: "tiramisu",
  pau: "pav", pow: "pav", pov: "pav", baji: "bhaji", bhajee: "bhaji",
  bel: "bhel", bail: "bhel",
  manchuriyan: "manchurian", manchurain: "manchurian",
  gobhi: "gobi", cauliflower: "gobi", burji: "bhurji", biriyani: "biryani",
  fry: "fries", choko: "choco", chese: "cheese", shak: "shake",
  kaapi: "coffee", coffi: "coffee",
  // how Indians SAY the dishes: Hindi/Kannada kitchen words the board
  // spells in English — "anda bhurji", "aloo garlic shots", "veggie burger"
  anda: "egg", aanda: "egg", aloo: "potato", batata: "potato",
  veggie: "veg", wedge: "veg",
  // dessert-bar spellings off the en-IN recognizer
  deep: "dip", dipped: "dip", tip: "dip",
  phil: "fill", feal: "fill",
  biskof: "biscoff", biscof: "biscoff", biscough: "biscoff",
  keywi: "kiwi", keewi: "kiwi", kiwie: "kiwi",
  oro: "oreo",
  browny: "brownie", brownee: "brownie",
  marshmellow: "marshmallow", marshmello: "marshmallow", mashmallow: "marshmallow",
  strawbery: "strawberry", strawberi: "strawberry", strawbary: "strawberry",
  vanila: "vanilla", vannila: "vanilla", vanella: "vanilla",
  nutela: "nutella", nuttela: "nutella",
  watermalon: "watermelon", watermellon: "watermelon",
  sandwitch: "sandwich", sandwidch: "sandwich", sanwich: "sandwich",
  piza: "pizza", panir: "paneer", pannir: "paneer",
  chikan: "chicken", kichen: "chicken", kitchn: "chicken", kitchen: "chicken",
  nudles: "noodles", nuduls: "noodles", noodels: "noodles",
  frie: "fries", frenc: "french",
  delite: "delight", plater: "platter",
  fushion: "fusion", role: "roll", kela: "banana",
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
  ["egg schezwan rice", "egg schezwan fried rice"],
  ["chicken schezwan rice", "chicken schezwan fried rice"],
  ["bun maska", "classic bun maska"],
  ["oreo shake", "oreo milkshake"],
  ["chocolate shake", "chocolate milkshake"],
  ["vanilla milkshake", "vanilla shake"],
  // "tiramisu" as Chrome often transcribes it (split or misspelled)
  ["tirami su", "tiramisu"],
  ["tira misu", "tiramisu"],
  ["tirami soup", "tiramisu"],
  ["tear a misu", "tiramisu"],
  // "schezwan" as recognizers split it (runs before number words, so no stray "one"→1)
  ["schez wan", "schezwan"],
  ["such one", "schezwan"],
  ["check one", "schezwan"],
  ["chews one", "schezwan"],
  ["says one", "schezwan"],
  ["says wan", "schezwan"],
  ["sauce one", "schezwan"],
  ["sauce wan", "schezwan"],
  ["chess one", "schezwan"],
  ["chess wan", "schezwan"],
  ["such wan", "schezwan"],
  ["schez one", "schezwan"],
  ["ches one", "schezwan"],
  ["chase one", "schezwan"],
  // compound words recognizers like to split (plurals too)
  ["water melon", "watermelon"],
  ["straw berry", "strawberry"],
  ["blue berry", "blueberry"],
  ["pea nut", "peanut"],
  ["bisc off", "biscoff"],
  ["milk shake", "milkshake"],
  ["milk shakes", "milkshake"],
  ["pan cake", "pancake"],
  ["pan cakes", "pancake"],
  ["marsh mellow", "marshmallow"],
  ["mash mellow", "marshmallow"],
  ["nut tella", "nutella"],
  ["new tella", "nutella"],
  // Indian word order: the dish is "chilli chicken", not "chicken chilli" —
  // longer forms first so the bare swap doesn't eat "…dry/gravy"
  ["chicken chilli dry", "chilli chicken dry"],
  ["chicken chilli gravy", "chilli chicken gravy"],
  ["chicken chilli", "chilli chicken"],
  // "ek" is Hindi "one", but the recognizer ALSO writes "egg" as "Ek" — and
  // "one schezwan fried rice" names no real dish (only egg/chicken exist),
  // so the egg reading wins: "to Ek seshwan fried rice" = 2 egg schezwan
  ["ek schezwan", "egg schezwan"],
  // habitual long forms → the actual (single) menu item
  ["kitkat milkshake", "kitkat shake"],
  ["veggie burger", "veg classic burger"],
  ["bail puri", "bhel puri"],
  ["chicken biryani", "biryani"],
  ["cold coffee", "coffee"],
  ["black coffee", "coffee"],
  ["masala chai", "tea"],
  ["masala tea", "tea"],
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
  // word-level aliases, TOKEN-wise and repeated: a single string-replace pass
  // misses the second of two adjacent twins — "piri piri" must become
  // "peri peri", but the space between the twins is eaten by match #1
  for (let round = 0; round < 3; round++) {
    const parts = t.split(" ");
    if (parts.every((w) => WORD_ALIASES[w] === undefined)) break;
    t = " " + parts.map((w) => WORD_ALIASES[w] ?? w).join(" ") + " ";
  }
  // phrase swaps, twice so back-to-back twins resolve too
  for (let round = 0; round < 2; round++) {
    let changed = false;
    for (const [from, to] of PHRASE_ALIASES) {
      const next = t.replaceAll(" " + from + " ", " " + to + " ");
      if (next !== t) { t = next; changed = true; }
    }
    if (!changed) break;
  }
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
  fuzzyHeard?: string;
}

// ==================== near-sound (fuzzy) matching ====================

/** Levenshtein edit distance — words are short, plain O(n·m) is fine. */
function lev(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/**
 * Consonant skeleton: speech recognition keeps consonants fairly stable while
 * vowels wander ("minute" and "mint" both collapse to "mnt").
 */
function skeleton(w: string): string {
  return w
    .replace(/ph/g, "f")
    .replace(/ck/g, "k")
    .replace(/q/g, "k")
    .replace(/sh/g, "s")
    .replace(/ch/g, "c")
    .replace(/th/g, "t")
    .replace(/[aeiouy]/g, "");
}

/** How much two words SOUND alike, 0..1. Short words: exact or nothing. */
function pairScore(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 4 || b.length < 4) return 0;
  const raw = 1 - lev(a, b) / Math.max(a.length, b.length);
  const sa = skeleton(a), sb = skeleton(b);
  // a 2-consonant skeleton ("pari"/"puri" → "pr"/"pr") is too weak evidence —
  // only trust the skeleton when it carries real consonant information
  if (sa.length < 3 || sb.length < 3) return raw;
  return Math.max(raw, (1 - lev(sa, sb) / Math.max(sa.length, sb.length)) * 0.95);
}

interface FuzzyHit { base: string; start: number; end: number; heard: string }

/**
 * Full-name match: every word of the base must be covered (avg >= 0.78).
 * Partial match: the heard words align IN ORDER to some of the base's words
 * ("blue mojito" → Blue Curaçao Mojito, skipping "curaçao") — allowed only
 * when near-exact (avg >= 0.9) AND unambiguous (no other base scores as well),
 * so generic words like "puri" or "fries" alone stay rejected.
 */
const FUZZY_FULL_AVG = 0.78;
const FUZZY_FULL_MIN = 0.65;
const FUZZY_FULL_WEAK_MIN = 0.35; // (len >= 4) one word may sink to this if the rest of a 4+ word name is near-exact
const FUZZY_FULL_WEAK3_MIN = 0.5;  // (len == 3) two exact words are weaker evidence — raise the bar,
                                   // or "suchvan fried rice" sneak-matches "chicken fried rice"
const FUZZY_PART_AVG = 0.9;
const FUZZY_PART_MIN = 0.8;

/**
 * Counter vocabulary — never interpreted as items. "bill" sounds exactly like
 * "ball(s)" (same consonant skeleton) but at the counter it means the BILL,
 * so these words are excluded from fuzzy matching entirely.
 */
const FUZZY_STOPWORDS = new Set([
  "bill", "total", "pay", "cash", "upi", "change", "receipt", "print",
  "menu", "price", "cost", "water", "tissue", "spoon", "fork", "sugar",
  "salt", "ketchup", "parcel", "pack", "table", "cup", "plate",
]);

function fuzzyFind(text: string, byBase: Map<string, MenuItemView[]>, consumed: [number, number][]): FuzzyHit[] {
  const bases = [...byBase.keys()].map((b) => ({ base: b, words: b.split(" ") }));

  // word tokens that survived the exact pass; digits and already-matched
  // words act as segment breaks (a number is a quantity, not an item name).
  // Size words break too — "large" qualifies the NEXT name, it is not part
  // of one ("red velvet large" must fuzzy-match "red velvet" cleanly).
  const BREAK = "\u0002";
  const tokens: { w: string; s: number; e: number }[] = [];
  for (const m of text.matchAll(/\S+/g)) {
    const s = m.index!, e = s + m[0].length;
    const isBreak = /^\d+$/.test(m[0]) || FUZZY_STOPWORDS.has(m[0]) || SIZE_WORDS[m[0]] !== undefined || consumed.some(([cs, ce]) => s < ce && e > cs);
    tokens.push({ w: isBreak ? BREAK : m[0], s, e });
  }
  const segments: { w: string; s: number; e: number }[][] = [];
  let cur: { w: string; s: number; e: number }[] = [];
  for (const t of tokens) {
    if (t.w === BREAK) { if (cur.length) segments.push(cur); cur = []; }
    else cur.push(t);
  }
  if (cur.length) segments.push(cur);

  const hits: FuzzyHit[] = [];
  for (const seg of segments) {
    const used = new Array(seg.length).fill(false);
    // a few greedy rounds per segment — each takes the best unambiguous match,
    // preferring the LONGEST window that explains the heard words ("blue
    // mojito" must win over the bare "blue" or the ambiguous bare "mojito")
    for (let round = 0; round < 4; round++) {
      const cands: { score: number; base: string; li: number; ri: number }[] = [];
      for (let li = 0; li < seg.length; li++) {
        if (used[li]) continue;
        for (let len = 1; len <= Math.min(4, seg.length - li); len++) {
          if (used[li + len - 1]) break;
          for (const { base, words } of bases) {
            if (len > words.length) continue;
            if (len === words.length) {
              // full-name match — every word aligned 1:1
              let sum = 0, min = 1, weak = 0;
              for (let k = 0; k < len; k++) {
                const p = pairScore(seg[li + k].w, words[k]);
                sum += p; if (p < min) min = p; if (p < FUZZY_FULL_MIN) weak++;
              }
              const avg = sum / len;
              // "egg setchwan fried rice": 3 of 4 words exact, "schezwan" mangled
              // beyond 0.65 — one such word is still convincing evidence when the
              // name is long enough. In a 3-word name two of the words are often
              // generic ("fried rice"), so the mangled word must carry more weight.
              const okMin =
                min >= FUZZY_FULL_MIN ||
                (len >= 4 && weak === 1 && min >= FUZZY_FULL_WEAK_MIN) ||
                (len === 3 && weak === 1 && min >= FUZZY_FULL_WEAK3_MIN);
              if (avg >= FUZZY_FULL_AVG && okMin) cands.push({ score: avg + 0.2, base, li, ri: li + len - 1 });
            } else {
              // partial: align to an IN-ORDER subsequence of the base's words
              // (choose `len` positions out of words.length)
              const n = words.length;
              // tail-skip guard: when the window does NOT cover the base's last
              // word ("egg schezwan" ← "egg schezwan fried rice"), it only counts
              // at the very END of the segment — otherwise the customer clearly
              // said something else after it ("egg schezwan NOODLES" is not a
              // dish) and must not silently become the fried rice.
              const tailSkip = () => {
                const lastPos = Math.max(...pick);
                return lastPos < n - 1 && li + len < seg.length;
              };
              const pick: number[] = [];
              const rec = (from: number, need: number) => {
                if (need === 0) {
                  if (tailSkip()) return;
                  let sum = 0, min = 1;
                  for (let k = 0; k < len; k++) {
                    const p = pairScore(seg[li + k].w, words[pick[k]]);
                    sum += p; if (p < min) min = p;
                  }
                  const avg = sum / len;
                  if (avg >= FUZZY_PART_AVG && min >= FUZZY_PART_MIN) cands.push({ score: avg, base, li, ri: li + len - 1 });
                  return;
                }
                for (let i = from; i <= n - need; i++) { pick.push(i); rec(i + 1, need - 1); pick.pop(); }
              };
              rec(0, len);
            }
          }
        }
      }
      if (!cands.length) break;
      // longest window first; an ambiguous length is skipped (a shorter,
      // unambiguous window may still explain part of what was heard)
      let picked: { score: number; base: string; li: number; ri: number } | null = null;
      for (let len = 4; len >= 1; len--) {
        const atLen = cands.filter((c) => c.ri - c.li + 1 === len).sort((a, b) => b.score - a.score);
        if (!atLen.length) continue;
        const top = atLen[0];
        const near = atLen.filter((c) => c.score >= top.score - 0.04);
        if (new Set(near.map((c) => c.base)).size > 1) continue; // ambiguous — try a shorter window
        picked = top;
        break;
      }
      if (!picked) break;
      hits.push({ base: picked.base, start: seg[picked.li].s, end: seg[picked.ri].e, heard: seg.slice(picked.li, picked.ri + 1).map((t) => t.w).join(" ") });
      for (let i = picked.li; i <= picked.ri; i++) used[i] = true;
    }
  }
  return hits;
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

  // ---- pass 1.5: near-sound matching on the leftovers ----
  // "minute mojito" → Mint Mojito, "blue mohito" → Blue Curaçao Mojito.
  // Runs on words the exact pass did NOT consume; hits join the same
  // pass-2 pipeline so quantity/size binding works identically.
  for (const f of fuzzyFind(text, byBase, consumed)) {
    raws.push({ item: byBase.get(f.base)![0], base: f.base, start: f.start, end: f.end, fuzzyHeard: f.heard });
    consumed.push([f.start, f.end]);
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
    // The look-back is clipped at the previous item's span so an earlier
    // item's number ("2 panner burger … blue mohito") doesn't leak into
    // this one — each number belongs to the item it was spoken for.
    let barrier = 0;
    for (const [cs, ce] of consumed) if (ce <= m.start && ce > barrier) barrier = ce;
    const pre = text.slice(Math.max(barrier, m.start - 18), m.start);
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
      else if (siblings.length > 1) {
        // the spoken size doesn't exist for this dish — fall back to the
        // closest one: "bada/large" over a Half/Full dish → Full, "half" over
        // a Regular/Large dessert → Regular. Never silently take the first
        // sibling ("bada gobi fried rice" used to become the Half!).
        const prefers =
          want === "Half" ? ["(Regular)", "(Half)", "(Full)", "(Large)"]
                          : ["(Full)", "(Large)", "(Regular)", "(Half)"];
        for (const p of prefers) {
          const fallback = siblings.find((s) => s.name.includes(p));
          if (fallback) { chosen = fallback; break; }
        }
        defaultedVariant = true;
      } else defaultedVariant = false; // no variants to check
    } else if (siblings.length > 1) {
      const full = siblings.find((s) => s.name.includes("(Full)"));
      const reg = siblings.find((s) => s.name.includes("(Regular)"));
      chosen = full ?? reg ?? m.item;
      defaultedVariant = true;
    } else {
      defaultedVariant = false;
    }

    matches.push({ item: chosen, qty, matchedText: m.base, defaultedVariant, qtyExplicit: !!(preNum || postBound), fuzzyHeard: m.fuzzyHeard });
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
        // near-sound: "pari" should still suggest Pani Puri / Peri Peri Fries;
        // "setchwan"-grade drift (≈0.55) must still surface Egg Schezwan Fried Rice
        if (qtoks.some((x) => x.length >= 4 && pairScore(x, t) >= 0.55)) score += 3;
      }
      return { i, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, 3).map((s) => s.i);
}
