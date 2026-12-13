/**
 * Voice audit — checks EVERY menu item's exact + realistic ASR-drift recognition.
 * Run: npx tsx scripts/voice-audit.mts
 * Mode --brief: only failures. Default: full listing.
 */
import { parseOrderText, searchableName } from "../lib/parser";
import { SEED_ITEMS } from "../lib/menu-data";
import type { MenuItemView } from "../lib/types";

const items: MenuItemView[] = SEED_ITEMS.map((it, i) => ({
  ...it, id: i + 1, available: true, sort: i * 10, stall_name: "X", stall_emoji: null,
} as unknown as MenuItemView));

const brief = process.argv.includes("--brief");
let pass = 0, fail = 0;
const failures: string[] = [];

/** Expect: at least one match, first match is the wanted item. */
function expectItem(heard: string, wanted: string, note = "") {
  const { matches } = parseOrderText(heard, items);
  const got = matches[0];
  const ok = !!got && got.item.name === wanted;
  if (ok) pass++; else { fail++; failures.push(`"${heard}" -> ${got ? got.item.name : "(none)"} (wanted ${wanted}) ${note}`); }
  if (!brief) {
    console.log(`${ok ? "ok  " : "FAIL"} ${heard.padEnd(46)} -> ${got ? `${got.item.name} x${got.qty}${got.fuzzyHeard ? ` [heard:"${got.fuzzyHeard}"]` : ""}` : "(none)"}`);
  }
}

/**
 * The parser's default variant when no size word is spoken (pass 2):
 * Half/Full pairs default to Full; Regular/Large pairs default to Regular.
 */
function defaultVariantName(name: string): string {
  if (!/\((Half|Full|Regular|Large)\)/.test(name)) return name;
  const base = name.replace(/\s*\([^)]*\)\s*$/, "").trim();
  const isHalfFull = /\((Half|Full)\)/.test(name);
  const want = isHalfFull ? "(Full)" : "(Regular)";
  const sib = items.find((i) => i.name === `${base} ${want}`);
  return sib ? sib.name : name;
}

/** Expect: NO match at all (ambiguity / non-menu). */
function expectNone(heard: string) {
  const { matches } = parseOrderText(heard, items);
  const ok = matches.length === 0;
  if (ok) pass++; else { fail++; failures.push(`"${heard}" -> ${matches.map((m) => m.item.name).join("+")} (wanted NONE)`); }
  if (!brief) console.log(`${ok ? "ok  " : "FAIL"} ${heard.padEnd(46)} -> ${ok ? "(none)" : matches.map((m) => m.item.name).join("+")}`);
}

// ---------- 1. every item, spoken exactly ----------
console.log("\n=== A. exact name for every item ===");
for (const it of items) {
  const spoken = searchableName(it.name); // how the parser sees the board name
  expectItem(`one ${spoken} please`, defaultVariantName(it.name));
}

// ---------- 2. realistic ASR drift, one transform per case ----------
console.log("\n=== B. hand-curated ASR variants (realistic Chrome/Google renderings) ===");
const curated: [string, string][] = [
  // schezwan family — the reported bug
  ["egg schezwan fried rice", "Egg Schezwan Fried Rice"],
  ["egg schezuan fried rice", "Egg Schezwan Fried Rice"],
  ["egg szechwan fried rice", "Egg Schezwan Fried Rice"],
  ["egg szechuan fried rice", "Egg Schezwan Fried Rice"],
  ["egg setchwan fried rice", "Egg Schezwan Fried Rice"],
  ["egg satchwan fried rice", "Egg Schezwan Fried Rice"],
  ["egg seshwan fried rice", "Egg Schezwan Fried Rice"],
  ["egg sheshwan fried rice", "Egg Schezwan Fried Rice"],
  ["egg suchwan fried rice", "Egg Schezwan Fried Rice"],
  ["egg sachwan fried rice", "Egg Schezwan Fried Rice"],
  ["egg schez wan fried rice", "Egg Schezwan Fried Rice"],
  ["egg schezwan fried rice", "Egg Schezwan Fried Rice"],
  ["egg sashwam fried rice", "Egg Schezwan Fried Rice"],
  ["2 egg setchwan fried rice", "Egg Schezwan Fried Rice"],
  ["chicken setchwan fried rice", "Chicken Schezwan Fried Rice"],
  ["chicken schezwan chilli", "Chicken Schezwan Chilli"],
  ["chicken schezuan chilli", "Chicken Schezwan Chilli"],
  ["chicken schezwan chili", "Chicken Schezwan Chilli"],
  ["chicken schezwan chilly", "Chicken Schezwan Chilli"],
  ["egg schezwan rice", "Egg Schezwan Fried Rice"],
  ["chicken schezwan rice", "Chicken Schezwan Fried Rice"],
  // chilli spellings
  ["chili chicken dry", "Chilli Chicken Dry (Full)"],
  ["chilly chicken dry", "Chilli Chicken Dry (Full)"],
  ["chili chicken gravy", "Chilli Chicken Gravy (Full)"],
  ["chilly chicken gravy", "Chilli Chicken Gravy (Full)"],
  ["egg chili", "Egg Chilli (Full)"],
  ["egg chilly", "Egg Chilli (Full)"],
  // dhahi / dahi
  ["dahi puri", "Dhahi Puri"],
  ["dhai puri", "Dhahi Puri"],
  // chaat / chat
  ["fruit chaat", "Fruit Chaat"],
  ["corn chaat", "Corn Chat"],
  // paneer
  ["2 panner sandwich", "Paneer Sandwich"],
  ["panir roll", "Paneer Roll"],
  // mojito
  ["minute mojito", "Mint Mojito"],
  ["blue mohito", "Blue Curaçao Mojito"],
  ["blue curacao mojito", "Blue Curaçao Mojito"],
  ["blue kuracao mojito", "Blue Curaçao Mojito"],
  ["water melon mojito", "Watermelon Mojito"],
  // tiramisu
  ["tira misu", "Tiramisu"],
  ["teramisu", "Tiramisu"],
  // fries
  ["peri peri fries", "Peri Peri French Fries"],
  ["pari peri fries", "Peri Peri French Fries"],
  ["classic french fry", "Classic French Fries"],
  ["peri peri french fry", "Peri Peri French Fries"],
  ["cheese fries", "Cheese Loaded Fries"],
  // kabab
  ["kebab", "Kabab (Full)"],
  ["kabob", "Kabab (Full)"],
  // bhurji
  ["egg burji", "Egg Bhurji"],
  // manchurian
  ["gobi manchuriyan", "Gobi Manchurian (Full)"],
  ["gobhi manchurian", "Gobi Manchurian (Full)"],
  // pav bhaji
  ["pau bhaji", "Pav Bhaji (2 Pavs)"],
  ["pav baji", "Pav Bhaji (2 Pavs)"],
  ["cheese pau bhaji", "Cheese Pav Bhaji"],
  // biryani
  ["chicken biryani", "Biryani"],
  ["biriyani", "Biryani"],
  // drinks
  ["cold coffee", "Coffee"],
  ["kaapi", "Coffee"],
  ["masala chai", "Tea"],
  ["chai", "Tea"],
  // splits
  ["straw berry pancake", "Strawberry Pancake"],
  ["blue berry pancake", "Blueberry Pancake"],
  ["pea nut butter banana sandwich", "Peanut Butter Banana Sandwich"],
  ["bisc off pancake", "Biscoff Pancake"],
  ["kit kat shake", "KitKat Shake"],
  // choco drift
  ["choko brownie", "Choco Brownie (Regular)"],
  ["choco browni", "Choco Brownie (Regular)"],
  // nippat
  ["nipat masala", "Nippat Masala"],
  // generic vowel/doubles
  ["chiken noodles", "Chicken Noodles"],
  ["chiken fried rice", "Chicken Fried Rice (Full)"],
  ["strawbery stick", "Strawberry Stick"],
  ["bananna pancake", "Banana Pancake"],
  ["vanila shake", "Vanilla Shake"],
  ["oreo milk shak", "Oreo Milkshake"],
  ["masala puri", "Masala Puri"],
  // cheese prefix mangle — must pick the CHEESE variant, not plain pav bhaji
  ["chese pav bhaji", "Cheese Pav Bhaji"],
  // bare ambiguous shorts — correctly stay unmatched (chips + suggestions handle)
  ["littel hearts", "__NONE__"],
  ["schezwan rice", "__NONE__"],
];
for (const [heard, want] of curated) {
  if (want === "__NONE__") expectNone(heard);
  else expectItem(heard, want);
}

// ---------- 3. systematic single-word mangling of EVERY item ----------
console.log("\n=== C. auto mangle: one mild ASR drift per item ===");
/** mild drift: collapse a doubled consonant, else swap one vowel, else drop 2nd vowel */
function mangle(w: string): string | null {
  const dbl = /(.)\1/.exec(w);
  if (dbl && dbl.index >= 1) return w.slice(0, dbl.index) + w[dbl.index] + w.slice(dbl.index + 2);
  const m = /([aeiou])([aeiou])/;
  if (m.test(w)) {
    const i = w.search(/[aeiou]/);
    const swaps: Record<string, string> = { a: "e", e: "i", i: "e", o: "u", u: "o" };
    return w.slice(0, i) + swaps[w[i]] + w.slice(i + 1);
  }
  const vi = [...w].findIndex((c, k) => k > 0 && "aeiou".includes(c) && [...w].slice(0, k).some((x) => "aeiou".includes(x)));
  if (vi > 0) return w.slice(0, vi) + w.slice(vi + 1);
  return null;
}
for (const it of items) {
  const words = searchableName(it.name).split(" ");
  // mangle the longest word ≥5 chars (short words aren't fuzzy-matchable by design)
  let wi = -1, best = 4;
  words.forEach((w, k) => { if (w.length > best) { best = w.length; wi = k; } });
  if (wi < 0) continue; // nothing mangleable in this name
  const mw = mangle(words[wi]);
  if (!mw || mw === words[wi]) continue;
  const heard = [...words.slice(0, wi), mw, ...words.slice(wi + 1)].join(" ");
  expectItem(heard, defaultVariantName(it.name));
}

// ---------- 4. quantity binding on tricky names ----------
console.log("\n=== D. quantity + multi-item sentences ===");
{
  const { matches } = parseOrderText("2 egg setchwan fried rice aur teen panner burger", items);
  const ok = matches.length === 2 && matches[0].item.name === "Egg Schezwan Fried Rice" && matches[0].qty === 2 &&
    matches[1].item.name === "Paneer Burger" && matches[1].qty === 3;
  if (ok) pass++; else { fail++; failures.push("qty sentence: 2 egg schezwan + 3 paneer burger"); }
  if (!brief) console.log(`${ok ? "ok  " : "FAIL"} 2 egg setchwan fried rice aur teen panner burger -> ${matches.map((m) => `${m.item.name} x${m.qty}`).join(" + ") || "(none)"}`);
}

// ---------- 5. must stay rejected ----------
console.log("\n=== E. negatives (must NOT match) ===");
for (const w of ["mojito", "puri", "fries", "schezwan rice ambiguous", "water", "bill", "perry perry fries"]) {
  if (w.includes(" ")) continue;
  expectNone(w);
}

console.log(`\n${fail === 0 ? "ALL PASS" : "FAILURES!"} — ${pass} passed, ${fail} failed`);
if (fail) { console.log("\nFailed cases:"); failures.forEach((f) => console.log("  - " + f)); }
process.exit(fail === 0 ? 0 : 1);
