/**
 * Seed the local demo SQLite database from the extracted menu.
 * Usage:
 *   npx tsx scripts/seed-sqlite.ts            # seed stalls/items/settings/admin
 *   npx tsx scripts/seed-sqlite.ts --demo     # also add ~60 days of demo sales
 *   npx tsx scripts/seed-sqlite.ts --reset    # wipe the db file first
 */
import { SqliteAdapter } from "../lib/sqlite-adapter";
import { SEED_STALLS, SEED_ITEMS, DEFAULT_SETTINGS } from "../lib/menu-data";
import { generateDemoOrders } from "../lib/demo";
import bcrypt from "bcryptjs";
import { rmSync } from "node:fs";

async function main() {
  const args = process.argv.slice(2);
  const doDemo = args.includes("--demo");
  const doReset = args.includes("--reset");

  const file = process.env.C3L_SQLITE_PATH || "./data/c3l.db";
  if (doReset) {
    for (const suffix of ["", "-wal", "-shm"]) {
      try { rmSync(file + suffix); console.log("removed old db" + suffix); } catch {}
    }
  }

  const db = new SqliteAdapter(file);

  const existing = await db.listStalls();
  if (existing.length > 0) {
    console.log(`db already seeded (${existing.length} stalls). Use --reset to re-seed.`);
  } else {
    for (const s of SEED_STALLS) {
      await db.createStall({ name: s.name, tagline: s.tagline, emoji: s.emoji, active: true, sort: s.sort });
    }
    console.log(`seeded ${SEED_STALLS.length} stalls`);

    const stallRows = await db.listStalls();
    const stallIdByCart = new Map<number, number>();
    SEED_STALLS.forEach((s, i) => stallIdByCart.set(s.id, stallRows[i].id));

    const perStallCount = new Map<number, number>();
    for (const it of SEED_ITEMS) {
      const realStallId = stallIdByCart.get(it.stall_id)!;
      const n = (perStallCount.get(realStallId) ?? 0) + 1;
      perStallCount.set(realStallId, n);
      await db.createItem({
        stall_id: realStallId, name: it.name, price: it.price,
        category: it.category, type: it.type, available: true, sort: n * 10,
      });
    }
    console.log(`seeded ${SEED_ITEMS.length} menu items`);

    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) await db.setSetting(k, v);
    console.log("seeded settings");

    await db.createAdmin("admin", await bcrypt.hash("admin123", 10));
    console.log("seeded admin user: admin / admin123 (change it in Admin → Settings!)");
  }

  if (doDemo) {
    const stalls = await db.listStalls();
    const items = await db.listItems(false);
    const stallById = new Map(stalls.map((s) => [s.id, s]));
    const itemsView = items.map((i) => ({
      ...i, stall_name: stallById.get(i.stall_id)?.name ?? "—", stall_emoji: null,
    })) as any[];
    const inputs = generateDemoOrders(itemsView, 60);
    for (const input of inputs) await db.createOrder(input);
    console.log(`added ${inputs.length} demo orders`);
  }

  db.close();
  console.log("done.");
}

main().catch((e) => { console.error(e); process.exit(1); });
