/**
 * Indian English voice test suite — run: npx tsx scripts/test-indian.mts
 *
 * The counter staff and customers speak Indian English; the en-IN recognizer
 * transcribes what they HEAR, not what the board spells. This suite covers:
 *   1. every one of the 113 items spoken plainly (the "include them all" sweep)
 *   2. the reported counter utterance ("2 egg schezwan fried rice, choco dip
 *      strawberry, one veg schezwan fried rice") across ASR spellings
 *   3. per-category Indian pronunciations (anda, aloo, veggie, piri piri,
 *      schezwan with the v/w swap and the trailing -t, kitchen=chicken…)
 *   4. adversarial phrases that must NOT match (no veg schezwan on the board,
 *      off-menu dishes, counter words)
 */
import { parseOrderText, searchableName } from "../lib/parser";
import { SEED_ITEMS } from "../lib/menu-data";
import type { MenuItemView } from "../lib/types";

const items: MenuItemView[] = SEED_ITEMS.map((it, i) => ({
  ...it, id: i + 1, available: true, sort: i * 10, stall_name: "X", stall_emoji: null,
} as unknown as MenuItemView));

let pass = 0, fail = 0, failLines: string[] = [];

function matchesOf(heard: string) {
  return parseOrderText(heard, items).matches
    .map((m) => `${m.item.name} x${m.qty}${m.fuzzyHeard ? ` [fuzzy:"${m.fuzzyHeard}"]` : ""}`)
    .join(" + ") || "(none)";
}

function t(heard: string, expect: string) {
  const got = matchesOf(heard);
  const ok = got === expect;
  if (ok) pass++; else { fail++; failLines.push(`"${heard}"\n      got:      ${got}\n      expected: ${expect}`); }
  if (!ok) console.log(`FAIL  "${heard}"\n      got:      ${got}\n      expected: ${expect}`);
}

// ---------- 1. the full sweep: every item, spoken plainly with a quantity ----------
console.log("=== every item spoken plainly ×2 (all 113) ===");
{
  const byBase = new Set(SEED_ITEMS.map((i) => searchableName(i.name)));
  let sweepFail = 0;
  for (const name of byBase) {
    const heard = `2 ${name}`;
    const { matches } = parseOrderText(heard, items);
    const ok = matches.length === 1 && matches[0].qty === 2 && searchableName(matches[0].item.name) === name;
    if (!ok) {
      sweepFail++; fail++;
      const got = matches.map((m) => `${m.item.name} x${m.qty}`).join(" + ") || "(none)";
      console.log(`FAIL  "${heard}"\n      got: ${got}\n      expected exactly one ${name} x2`);
      failLines.push(`"${heard}" → ${got}`);
    }
  }
  if (sweepFail === 0) console.log(`  all ${byBase.size} distinct dish names match themselves`);
  pass += sweepFail === 0 ? 1 : 0;
}

// ---------- 2. the reported counter utterance ----------
console.log("\n=== the reported utterance (2 egg schezwan fried rice, choco dip strawberry, one veg schezwan fried rice) ===");
t("2 egg schezwan fried rice, choco dip strawberry, one veg schezwan fried rice",
  "Egg Schezwan Fried Rice x2 + Choco Dip Strawberry x1");
for (const s of ["schezuan", "shezwan", "schezvan", "suchvan", "sezwan", "seswan", "shazwan",
  "sashwan", "seshwant", "schezwant", "suchwan", "setchwan", "szechuan", "chezwan",
  "sesuvan", "sheswan", "schezwuan", "sheshwant", "sashwant", "suchuan", "saswan"]) {
  t(`2 egg ${s} fried rice choco dip strawberry one veg ${s} fried rice`,
    "Egg Schezwan Fried Rice x2 + Choco Dip Strawberry x1"); // veg schezwan is NOT on the board — stays a tappable suggestion
}
for (const s of ["says one", "says wan", "sauce one", "sauce wan", "chess one", "chess wan",
  "such wan", "schez one", "ches one", "chase one", "schez wan", "such one", "check one", "chews one"]) {
  t(`2 egg ${s} fried rice`, "Egg Schezwan Fried Rice x2");
}
t("do egg suchvan fried rice aur ek choco dip strawberry",
  "Egg Schezwan Fried Rice x2 + Choco Dip Strawberry x1");
t("2 egg schezwan fried rice choco dipped strawberry one veg schezwan fried rice",
  "Egg Schezwan Fried Rice x2 + Choco Dip Strawberry x1");
t("2 egg schezwan fried rice chocolate dip strawberry one veg schezwan fried rice",
  "Egg Schezwan Fried Rice x2 + Choco Dip Strawberry x1 [fuzzy:\"chocolate dip strawberry\"]");
t("2 egg schezwan fried rice choco deep strawberry one veg schezwan fried rice",
  "Egg Schezwan Fried Rice x2 + Choco Dip Strawberry x1");
t("2 egg schezwan fried rice choco tip strawberry one veg schezwan fried rice",
  "Egg Schezwan Fried Rice x2 + Choco Dip Strawberry x1");

// ---------- 3. Indian pronunciations, category by category ----------
console.log("\n=== chaats ===");
t("pani poori", "Pani Puri (6 pcs) x1");
t("2 pani puri", "Pani Puri (6 pcs) x2");
t("masala poori", "Masala Puri x1");
t("bel puri", "Bhel Puri x1");
t("bail puri", "Bhel Puri x1");
t("sev poori", "Sev Puri x1");
t("dahi puri", "Dhahi Puri x1");
t("dhahi poori", "Dhahi Puri x1");
t("fruit chaat", "Fruit Chaat x1 [fuzzy:\"fruit chat\"]");
t("corn chaat", "Corn Chat x1");
t("nippattu masala", "Nippat Masala x1 [fuzzy:\"nippattu masala\"]");
t("teen masala puri aur do corn chat", "Masala Puri x3 + Corn Chat x2");

console.log("\n=== pav bhaji ===");
t("pau bhaji", "Pav Bhaji (2 Pavs) x1");
t("pow bhaji", "Pav Bhaji (2 Pavs) x1");
t("pav baji", "Pav Bhaji (2 Pavs) x1");
t("cheese pau bhaji", "Cheese Pav Bhaji x1");
t("cheese pow bhaji", "Cheese Pav Bhaji x1");
t("extra pau", "Extra Pav x1");
t("extra pow", "Extra Pav x1");
t("chese pav bhaji", "Cheese Pav Bhaji x1");

console.log("\n=== fried rice + noodles ===");
t("adha veg fried rice", "Veg Fried Rice (Half) x1");
t("full egg fried rice", "Egg Fried Rice (Full) x1");
t("bada gobi fried rice", "Gobi Fried Rice (Large) x1".replace(" (Large)", " (Full)"));
t("gobhi fried rice", "Gobi Fried Rice (Full) x1");
t("anda fried rice", "Egg Fried Rice (Full) x1");
t("anda schezwan fried rice", "Egg Schezwan Fried Rice x1");
t("veg rice", "Veg Fried Rice (Full) x1");
t("egg rice", "Egg Fried Rice (Full) x1");
t("chicken schezwan rice", "Chicken Schezwan Fried Rice x1");
t("egg schezwan rice", "Egg Schezwan Fried Rice x1");
t("egg nudles", "Egg Noodles x1");
t("chikan noodles", "Chicken Noodles x1");

console.log("\n=== starters ===");
t("gobhi manchuriyan", "Gobi Manchurian (Full) x1");
t("cauliflower manchurian", "Gobi Manchurian (Full) x1");
t("anda bhurji", "Egg Bhurji x1");
t("egg burji", "Egg Bhurji x1");
t("chicken chilli dry", "Chilli Chicken Dry (Full) x1");
t("chicken chilli gravy", "Chilli Chicken Gravy (Full) x1");
t("chili chicken dry", "Chilli Chicken Dry (Full) x1");
t("chilly chicken gravy", "Chilli Chicken Gravy (Full) x1");
t("chicken schezwan chilly", "Chicken Schezwan Chilli x1");
t("chicken schezwant chilli", "Chicken Schezwan Chilli x1");
t("kitchen fried rice", "Chicken Fried Rice (Full) x1"); // real ASR garble of "chicken"

console.log("\n=== biryani, kabab, burgers, rolls ===");
t("biriyani", "Biryani x1");
t("chicken biryani", "Biryani x1");
t("kebab", "Kabab (Full) x1");
t("kabaab half", "Kabab (Half) x1");
t("kabob", "Kabab (Full) x1");
t("veg burger", "Veg Classic Burger x1");
t("veggie burger", "Veg Classic Burger x1");
t("panner burger", "Paneer Burger x1 [fuzzy:\"panner burger\"]");
t("panir burger", "Paneer Burger x1");
t("mashroom roll", "Mushroom Roll x1 [fuzzy:\"mashroom roll\"]");
t("panner roll", "Paneer Roll x1 [fuzzy:\"panner roll\"]");

console.log("\n=== fries and snacks ===");
t("french fries", "(none)"); // classic vs peri peri — genuinely ambiguous, suggestions cover it
t("classic french fries", "Classic French Fries x1");
t("peri peri fries", "Peri Peri French Fries x1");
t("pari pari fries", "(none)"); // too far from "peri peri" AND ambiguous — stays a suggestion
t("piri piri fries", "Peri Peri French Fries x1");
t("perry perry fries", "Peri Peri French Fries x1");
t("cheese fries", "Cheese Loaded Fries x1");
t("cheesy fries", "Cheese Loaded Fries x1 [fuzzy:\"cheesy frie\"]");
t("cheese loaded fries", "Cheese Loaded Fries x1");
t("aloo garlic shots", "Potato Garlic Shots x1");
t("piza pocket", "Pizza Pocket x1");
t("spring rolls", "Spring Rolls x1");
t("nuggets", "Veg Nuggets x1 [fuzzy:\"nugget\"]");
t("corn cheese ball", "Corn Cheese Balls x1");

console.log("\n=== mojitos ===");
t("minute mojito", "Mint Mojito x1 [fuzzy:\"minute mojito\"]");
t("blue mohito", "Blue Curaçao Mojito x1 [fuzzy:\"blue mohito\"]");
t("blue mojito", "Blue Curaçao Mojito x1 [fuzzy:\"blue mojito\"]");
t("blue kuracao mojito", "Blue Curaçao Mojito x1");
t("water melon mojito", "Watermelon Mojito x1");
t("watermalon mojito", "Watermelon Mojito x1");

console.log("\n=== sandwiches ===");
t("veg sandwitch", "Veg Sandwich x1");
t("panner sandwich", "Paneer Sandwich x1 [fuzzy:\"panner sandwich\"]");
t("nutela sandwich", "Nutella Sandwich x1");
t("pea nut butter banana sandwich", "Peanut Butter Banana Sandwich x1");

console.log("\n=== pancakes ===");
t("double chocolate pancake", "Double Chocolate Pancake x1");
t("double choco pancake", "Double Chocolate Pancake x1 [fuzzy:\"double choco pancake\"]");
t("nutella pan cake", "Nutella Pancake x1");
t("keywi pancake", "Kiwi Pancake x1");
t("strawbery pancake", "Strawberry Pancake x1");
t("straw berry pancake", "Strawberry Pancake x1");
t("blue berry pancake", "Blueberry Pancake x1");
t("biskof pancake", "Biscoff Pancake x1");
t("bisc off pancake", "Biscoff Pancake x1");

console.log("\n=== milkshakes ===");
t("oreo shake", "Oreo Milkshake x1");
t("oreo milk shake", "Oreo Milkshake x1");
t("oreo milk shakes", "Oreo Milkshake x1");
t("kitkat milkshake", "KitKat Shake x1");
t("kit kat shake", "KitKat Shake x1");
t("chocolate shake", "Chocolate Milkshake x1");
t("vanila shake", "Vanilla Shake x1");

console.log("\n=== dessert cart (choco dips / fruits / cakes / sticks / fills / specials) ===");
t("choco dip strawberry", "Choco Dip Strawberry x1");
t("chocolate dip strawberry", "Choco Dip Strawberry x1 [fuzzy:\"chocolate dip strawberry\"]");
t("choco dipped strawberry", "Choco Dip Strawberry x1");
t("choco dips marshmallow", "Choco Dip Marshmallow x1");
t("choco dip marsh mellow", "Choco Dip Marshmallow x1");
t("choco dip little hearts", "Choco Dip Little Hearts x1");
t("large choco strawberry", "Choco Strawberry (Large) x1");
t("choco browny", "Choco Brownie (Regular) x1");
t("red velvet", "Choco Red Velvet (Regular) x1 [fuzzy:\"red velvet\"]");
t("plain cake", "Choco Plain Cake (Regular) x1 [fuzzy:\"plain cake\"]");
t("oro stick", "Oreo Stick x1");
t("fushion stick", "Fusion Stick x1");
t("choco phil marshmallow", "Choco Fill Marshmallow (Regular) x1");
t("choco filled oreo", "Choco Fill Oreo (Regular) x1 [fuzzy:\"choco filled oreo\"]");
t("choco feel wafers", "Choco Fill Wafers (Regular) x1 [fuzzy:\"choco feel wafer\"]");
t("teramisu", "Tiramisu x1");
t("tear a misu", "Tiramisu x1");
t("fruit chocolate delight", "Fruit Choco Delight x1 [fuzzy:\"fruit chocolate delight\"]");
t("choco fushion platter", "Choco Fusion Platter x1");

console.log("\n=== buns & beverages ===");
t("bun maska", "Classic Bun Maska x1");
t("chocolate maska bun", "Chocolate Maska Bun x1");
t("kela choco bun", "Banana Chocolate Bun x1 [fuzzy:\"banana choco bun\"]");
t("chai", "Tea x1");
t("masala chai", "Tea x1");
t("do chai aur ek kaapi", "Tea x2 + Coffee x1");
t("cold coffee", "Coffee x1");
t("coffi", "Coffee x1");

console.log("\n=== the three utterances from the shop screenshot (verbatim ASR output) ===");
t("to choco deep strawberry", "Choco Dip Strawberry x2"); // 'dip' heard as 'deep', 'two' as 'to'
t("one veg schezwan fried rice", "(none)"); // not on the board — chips + suggestions
t("to Ek seshwan fried rice", "Egg Schezwan Fried Rice x2"); // 'egg' heard as Hindi 'Ek'!
t("do Ek seshwan fried rice", "Egg Schezwan Fried Rice x2");
t("ek schezwan fried rice", "Egg Schezwan Fried Rice x1");
t("ek biryani", "Biryani x1"); // real Hindi 'ek' = one still works
t("ek kabab", "Kabab (Full) x1");

console.log("\n=== adversarial: must NOT match (suggestions cover these) ===");
t("veg schezwan fried rice", "(none)"); // not on the board — tap a suggestion instead
t("chicken roll", "(none)");            // no chicken roll on the board
t("chicken schezwan noodles", "(none)");
t("momos", "(none)");
t("dosa", "(none)");
t("idli", "(none)");
t("tikka", "(none)");
t("lassi", "(none)");
t("juice", "(none)");
t("soup", "(none)");
t("gobi roll", "(none)"); // gobi yes, roll yes — but no gobi roll on the board
t("egg schezwan noodles", "(none)");

console.log(`\n${fail === 0 ? "ALL PASS" : "FAILURES!"} — ${pass} passed, ${fail} failed`);
if (failLines.length) console.log(failLines.join("\n"));
process.exit(fail === 0 ? 0 : 1);
