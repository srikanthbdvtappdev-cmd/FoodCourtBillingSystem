/**
 * Parser unit tests — run: npx tsx scripts/test-parser.mts
 */
import { parseOrderText } from "../lib/parser";
import type { MenuItemView } from "../lib/types";

// minimal fake menu mirroring real names
const mk = (id: number, name: string, price: number): MenuItemView =>
  ({ id, stall_id: 1, name, price, category: "T", type: "veg", available: true, sort: 0, stall_name: "S", stall_emoji: "x" });

const items: MenuItemView[] = [
  mk(1, "Masala Puri", 49), mk(2, "Pani Puri (6 pcs)", 30), mk(3, "Sev Puri", 69), mk(4, "Dhahi Puri", 69),
  mk(5, "Biryani", 149), mk(6, "Veg Fried Rice (Half)", 49), mk(7, "Veg Fried Rice (Full)", 79),
  mk(8, "Chicken Fried Rice (Full)", 119), mk(9, "Pav Bhaji (2 Pavs)", 99), mk(10, "Cheese Pav Bhaji", 119),
  mk(11, "KitKat Shake", 109), mk(12, "Choco Strawberry (Regular)", 89), mk(13, "Choco Strawberry (Large)", 109),
  mk(14, "Gobi Manchurian (Half)", 79), mk(15, "Gobi Manchurian (Full)", 99), mk(16, "Tea", 20), mk(17, "Coffee", 25),
  mk(18, "Veg Classic Burger", 109), mk(19, "Cheese Loaded Fries", 129), mk(20, "Kabab (Half)", 89), mk(21, "Kabab (Full)", 129),
];

const cases: [string, [string, number][]][] = [
  ["two masala puri and three corn chat", [["Masala Puri", 2]]], // corn chat → leftover (not in fake menu)
  ["do masala puri teen kitkat shake", [["Masala Puri", 2], ["KitKat Shake", 3]]],
  ["2 biryani 3 masala puri", [["Biryani", 2], ["Masala Puri", 3]]],
  ["two veg biryani i mean two biryani and three masala puri plus one kitkat shake", [["Biryani", 4], ["Masala Puri", 3], ["KitKat Shake", 1]]],
  ["half veg fried rice and full chicken fried rice", [["Veg Fried Rice (Half)", 1], ["Chicken Fried Rice (Full)", 1]]],
  ["biryani 2", [["Biryani", 2]]],
  ["bhaiya do pav bhaji dena", [["Pav Bhaji (2 Pavs)", 2]]],
  ["one large choco strawberry", [["Choco Strawberry (Large)", 1]]],
  ["choco strawberry", [["Choco Strawberry (Regular)", 1]]], // no size spoken → cheaper variant, flagged
  ["aadha gobi manchurian", [["Gobi Manchurian (Half)", 1]]],
  ["5 chai aur 2 coffee", [["Tea", 5], ["Coffee", 2]]], // chai → Tea alias
  ["pani puri", [["Pani Puri (6 pcs)", 1]]],
  ["pani poori aur dahi puri", [["Pani Puri (6 pcs)", 1], ["Dhahi Puri", 1]]], // poori→puri, dahi→dhahi board spelling
  ["bees pani puri", [["Pani Puri (6 pcs)", 20]]], // Hindi “bees” = 20
  ["teen sev puri ek dhahi puri", [["Sev Puri", 3], ["Dhahi Puri", 1]]],
  ["ek veg burger aur cheese fries", [["Veg Classic Burger", 1], ["Cheese Loaded Fries", 1]]],
  ["do kit kat shake", [["KitKat Shake", 2]]],
  ["do kebab", [["Kabab (Full)", 2]]],
];

let pass = 0, fail = 0;
for (const [text, expected] of cases) {
  const { matches } = parseOrderText(text, items);
  // merge duplicates exactly like the voice screen does (qty adds up)
  const merged = new Map<number, { name: string; qty: number }>();
  for (const m of matches) {
    const e = merged.get(m.item.id);
    if (e) e.qty += m.qty;
    else merged.set(m.item.id, { name: m.item.name, qty: m.qty });
  }
  const got = [...merged.values()].map((v) => [v.name, v.qty] as [string, number]);
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (ok) { pass++; console.log(`  ok  "${text}"`); }
  else { fail++; console.log(`FAIL  "${text}"\n        expected ${JSON.stringify(expected)}\n        got      ${JSON.stringify(got)}`); }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
