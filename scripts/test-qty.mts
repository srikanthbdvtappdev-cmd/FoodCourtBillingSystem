/**
 * Debug the quantity bug: run parseOrderText with the REAL menu items
 * against the phrases the owner spoke + likely speech-transcript variants.
 */
import { DatabaseSync } from "node:sqlite";
import { parseOrderText } from "../lib/parser";
import type { MenuItemView } from "../lib/types";

const db = new DatabaseSync("data/c3l.db", { readOnly: true });
const stalls = new Map<number, string>(
  (db.prepare("SELECT id, name FROM stalls").all() as any[]).map((s) => [s.id, s.name])
);
const items: MenuItemView[] = (db.prepare(
  "SELECT id, name, price, type, available, stall_id FROM menu_items"
).all() as any[]).map((r) => ({
  id: r.id, name: r.name, price: r.price, type: r.type, available: !!r.available,
  stall_id: r.stall_id, stall_name: stalls.get(r.stall_id) ?? "", stall_emoji: "🍽️",
  sort: r.id,
}));

const phrases = [
  // the owner's exact tests
  "2 egg schezwan fried rice",
  "egg schezwan fried rice 2",
  "two egg schezwan fried rice",
  "egg schezwan fried rice two",
  // likely speech-recognition transcripts ("two" misheard)
  "to egg schezwan fried rice",
  "egg schezwan fried rice to",
  "too egg schezwan fried rice",
  "egg schezwan fried rice too",
  "2 egg schezwan fried rice please",
  // sanity: other items keep working
  "two masala puri and three corn chat",
  "do biryani teen dahi puri",
  "half veg fried rice, full chicken noodles",
  "4 chicken schezwan fried rice",
  "chicken schezwan fried rice 3",
];

for (const p of phrases) {
  const { matches, leftovers } = parseOrderText(p, items);
  const m = matches
    .map((x) => `${x.item.name} ×${x.qty}`)
    .join(" | ") || "(no match)";
  const l = leftovers.length ? `  leftovers=[${leftovers.join(", ")}]` : "";
  console.log(`"${p}"  →  ${m}${l}`);
}
