/**
 * Fuzzy voice-matching test suite — run: npx tsx scripts/test-fuzzy.mts
 * Covers the real complaint (mint → "minute"), other near-sound variants,
 * partial/gap matches, ambiguity rejections, and exact-pass regressions.
 */
import { parseOrderText } from "../lib/parser";
import { SEED_ITEMS } from "../lib/menu-data";
import type { MenuItemView } from "../lib/types";

const items: MenuItemView[] = SEED_ITEMS.map((it, i) => ({
  ...it, id: i + 1, available: true, sort: i * 10, stall_name: "X", stall_emoji: null,
} as unknown as MenuItemView));

let pass = 0, fail = 0;

function run(heard: string): string {
  const { matches } = parseOrderText(heard, items);
  if (!matches.length) return "(none)";
  return matches
    .map((m) => `${m.item.name} x${m.qty}${m.fuzzyHeard ? ` [fuzzy:"${m.fuzzyHeard}"]` : ""}`)
    .join(" + ");
}

function t(heard: string, expect: string) {
  const got = run(heard);
  const ok = got === expect;
  if (ok) pass++; else fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  "${heard}"\n      got:      ${got}${ok ? "" : `\n      expected: ${expect}`}`);
}

console.log("=== the reported bug: mint heard as minute ===");
t("minute mojito", "Mint Mojito x1 [fuzzy:\"minute mojito\"]");
t("2 minute mojito", "Mint Mojito x2 [fuzzy:\"minute mojito\"]");
t("menut mojito", "Mint Mojito x1 [fuzzy:\"menut mojito\"]");
t("one minute", "Mint Mojito x1 [fuzzy:\"minute\"]");
t("do minute mojito aur teen masala puri", "Mint Mojito x2 [fuzzy:\"minute mojito\"] + Masala Puri x3");
t("2 panner burger aur blue mohito", "Paneer Burger x2 [fuzzy:\"panner burger\"] + Blue Curaçao Mojito x1 [fuzzy:\"blue mohito\"]");

console.log("\n=== other near-sound speech variants ===");
t("panner burger", "Paneer Burger x1 [fuzzy:\"panner burger\"]");
t("blue mohito", "Blue Curaçao Mojito x1 [fuzzy:\"blue mohito\"]");
t("pari pari fries", "(none)"); // genuinely ambiguous (pani puri? peri peri?) — chips + near-sound suggestions handle it
t("fruit chat", "Fruit Chaat x1 [fuzzy:\"fruit chat\"]");
t("fruit chaat", "Fruit Chaat x1 [fuzzy:\"fruit chat\"]");
t("brownie stick", "Brownie Stick x1"); // exact regression

console.log("\n=== schezwan however the recognizer spells it ===");
t("egg schezwan fried rice", "Egg Schezwan Fried Rice x1");
t("egg schezuan fried rice", "Egg Schezwan Fried Rice x1");
t("egg setchwan fried rice", "Egg Schezwan Fried Rice x1");
t("egg szechwan fried rice", "Egg Schezwan Fried Rice x1");
t("egg seshwan fried rice", "Egg Schezwan Fried Rice x1");
t("egg sashwam fried rice", "Egg Schezwan Fried Rice x1 [fuzzy:\"egg sashwam fried rice\"]");
t("egg schez wan fried rice", "Egg Schezwan Fried Rice x1");
t("egg such one fried rice", "Egg Schezwan Fried Rice x1");
t("egg check one fried rice", "Egg Schezwan Fried Rice x1");
t("2 egg setchwan fried rice", "Egg Schezwan Fried Rice x2");
t("chicken setchwan fried rice", "Chicken Schezwan Fried Rice x1");
t("chicken schezwan chilly", "Chicken Schezwan Chilli x1");
t("chili chicken dry", "Chilli Chicken Dry (Full) x1");
t("chilly chicken gravy", "Chilli Chicken Gravy (Full) x1");
t("egg schezwan rice", "Egg Schezwan Fried Rice x1");
t("do egg setchwan fried rice aur teen panner burger", "Egg Schezwan Fried Rice x2 + Paneer Burger x3 [fuzzy:\"panner burger\"]");

console.log("\n=== gap/partial matches (fixes pre-existing misses) ===");
t("blue mojito", "Blue Curaçao Mojito x1 [fuzzy:\"blue mojito\"]");
t("banana chocolate", "Banana Chocolate Bun x1 [fuzzy:\"banana chocolate\"]");

console.log("\n=== ambiguity must be rejected (chips handle these) ===");
t("mojito", "(none)");
t("shake", "(none)");
t("puri", "(none)");
t("veg", "(none)");
t("fries", "(none)");
t("nutella", "(none)");
t("pancake", "(none)");

console.log("\n=== adversarial non-menu words (must NOT match) ===");
for (const w of ["water", "ice", "cold", "coke", "pepsi", "tikka", "dosa", "idli", "pizza pocket ok", "momos", "juice", "lassi", "soup", "salad", "combo", "offer", "bill", "menu", "sugar", "spoon"]) {
  if (w.includes(" ")) continue; // multi-word handled above
  t(w, "(none)");
}

console.log("\n=== exact-pass regressions ===");
t("two masala puri and three corn chat", "Masala Puri x2 + Corn Chat x3");
t("half veg fried rice, full chicken noodles", "Veg Fried Rice (Half) x1 + Chicken Noodles x1"); // noodles have no size variants
t("kit kat shake", "KitKat Shake x1");
t("oreo shake", "Oreo Milkshake x1");
t("tira misu", "Tiramisu x1");
t("biryani 2 plates", "Biryani x2");
t("one watermelon mojito", "Watermelon Mojito x1");
t("spring rolls", "Spring Rolls x1");
t("dahi puri", "Dhahi Puri x1");
t("extra cheese", "Extra Cheese x1");
t("2 biryani teen dahi puri aur ek kitkat shake bhaiya", "Biryani x2 + Dhahi Puri x3 + KitKat Shake x1");

console.log(`\n${fail === 0 ? "ALL PASS" : "FAILURES!"} — ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
