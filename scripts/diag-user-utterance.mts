/**
 * Diagnostic: the user's exact utterance and plausible en-IN ASR spellings.
 * Run: npx tsx scripts/diag-user-utterance.mts
 */
import { parseOrderText } from "../lib/parser";
import { SEED_ITEMS } from "../lib/menu-data";
import type { MenuItemView } from "../lib/types";

const items: MenuItemView[] = SEED_ITEMS.map((it, i) => ({
  ...it, id: i + 1, available: true, sort: i * 10, stall_name: "X", stall_emoji: null,
} as unknown as MenuItemView));

function run(heard: string) {
  const { matches, leftovers } = parseOrderText(heard, items);
  const m = matches.map((x) => `${x.item.name} x${x.qty}`).join(" + ") || "(none)";
  console.log(`"${heard}"\n  → ${m}\n  → leftovers: ${leftovers.join(" ") || "-"}\n`);
}

console.log("=== user's exact words, clean spelling ===");
run("2 egg schezwan fried rice, Choco dip Strawberry, one veg schezwan fried rice");

console.log("=== plausible en-IN ASR spellings of the same utterance ===");
const schezwanSpellings = [
  "schezwan", "schezuan", "shezwan", "schezvan", "suchvan", "sezwan", "seswan",
  "shazwan", "sashwan", "seshwant", "sashwant", "schezwant", "sheshwant",
  "suchwan", "satchwan", "setchwan", "szechuan", "szechwan", "chezwan",
  "sheswan", "schezwuan", "sesuvan", "shezwann",
];
for (const s of schezwanSpellings) {
  run(`2 egg ${s} fried rice choco dip strawberry one veg ${s} fried rice`);
}

console.log("=== schezwan split into two words by ASR ===");
for (const s of ["schez wan", "such one", "check one", "chews one", "says one", "sauce one", "sash one", "chess one", "such wan", "says wan", "such 1", "says 2"]) {
  run(`2 egg ${s} fried rice`);
}

console.log("=== choco dip strawberry variants ===");
for (const s of ["choco dip strawberry", "chocolate dip strawberry", "choco dipped strawberry", "choco dip straw berry", "choco deep strawberry", "chocolate dipped strawberry", "choco dip strawberri", "choco dips strawberry"]) {
  run(s);
}

console.log("=== veg schezwan fried rice (not on the board!) ===");
run("one veg schezwan fried rice");
run("1 veg schezwan fried rice");
run("veg schezwan fried rice");
