import { parseOrderText } from "../lib/parser";
import { SqliteAdapter } from "../lib/sqlite-adapter";
const db = new SqliteAdapter("./data/c3l.db");
const stalls = await db.listStalls();
const items = await db.listItems(false);
const sb = new Map(stalls.map((s) => [s.id, s]));
const view: any[] = items.map((i) => ({ ...i, stall_name: sb.get(i.stall_id)?.name ?? "—", stall_emoji: null }));
for (const c of ["half veg fried rice aur full chicken noodles", "large choco strawberry", "full chicken noodles"]) {
  const r = parseOrderText(c, view);
  console.log(JSON.stringify(c), "→", r.matches.map((m) => [m.item.name, m.qty, m.defaultedVariant]), "left:", r.leftovers);
}
db.close();
