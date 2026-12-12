/**
 * Sync engine test — runs the real engine (lib/sync.ts) against a temporary
 * local SQLite database and an in-memory FAKE cloud store, verifying:
 *   1. orders push and get marked synced
 *   2. changed orders (status update) re-push
 *   3. demo orders never leave the shop
 *   4. offline failure keeps orders local and unsynced
 *   5. retry after "internet returns" pushes everything
 *   6. cleanup deletes only old + synced + unchanged rows
 *   7. verification detects cloud vs local mismatches
 *   8. nightlyDue scheduling logic
 * Usage: npx tsx scripts/test-sync.mts
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { SqliteAdapter, type SyncOrderRow } from "../lib/sqlite-adapter";
import {
  cleanupLocalData, nightlyDue, pushPendingOrders, verifyCloudArchive,
  type CloudStore,
} from "../lib/sync";

let passed = 0, failed = 0;
const ok = (name: string, cond: boolean, extra = "") => {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failed++; console.log(`FAIL  ${name} ${extra}`); }
};

// ---------- fake cloud ----------
class FakeCloud implements CloudStore {
  orders = new Map<number, SyncOrderRow>();
  stalls: any[] = []; items: any[] = []; settings: any[] = []; admins: any[] = [];
  offline = false;
  private guard() { if (this.offline) throw new Error("fetch failed: no internet"); }
  async upsertOrders(rows: SyncOrderRow[]) { this.guard(); for (const r of rows) this.orders.set(r.id, { ...r }); }
  async upsertStalls(rows: any[]) { this.guard(); this.stalls = rows; }
  async upsertItems(rows: any[]) { this.guard(); this.items = rows; }
  async upsertSettings(rows: any[]) { this.guard(); this.settings = rows; }
  async upsertAdmins(rows: any[]) { this.guard(); this.admins = rows; }
  async countOrders() { this.guard(); return this.orders.size; }
  async orderIdsIn(ids: number[]) { this.guard(); return ids.filter((id) => this.orders.has(id)); }
  async ping() { this.guard(); }
}

// ---------- setup ----------
const dir = mkdtempSync(path.join(tmpdir(), "c3l-sync-test-"));
const db = new SqliteAdapter(path.join(dir, "test.db"));
const cloud = new FakeCloud();

const line = (id: number, qty = 1) => ({
  item_id: id, name: `Item ${id}`, price: 50, qty, stall_id: 1, stall_name: "Test Stall", category: "T",
});

try {
  // 1. three real orders + one demo order
  await db.createOrder({ items: [line(1, 2)], total: 100, status: "paid", payment_method: "cash" });
  await db.createOrder({ items: [line(2, 1)], total: 50, status: "paid", payment_method: "upi" });
  await db.createOrder({ items: [line(3, 3)], total: 150, status: "awaiting_payment", payment_method: "upi" });
  await db.createOrder({ items: [line(4, 1)], total: 50, status: "completed", payment_method: "cash", is_demo: true });
  ok("setup: 4 orders created", db.orderSyncStats().total === 4);

  // 2. OFFLINE push fails — everything stays local and unsynced
  cloud.offline = true;
  let r = await pushPendingOrders(cloud, db);
  ok("offline push fails gracefully", r.ok === false && r.pushed === 0, JSON.stringify(r));
  ok("offline: all 3 real orders still pending", db.orderSyncStats().unsynced === 3);

  // 3. internet returns — push succeeds
  cloud.offline = false;
  r = await pushPendingOrders(cloud, db);
  ok("retry push sends all 3 real orders", r.ok === true && r.pushed === 3, JSON.stringify(r));
  ok("cloud holds exactly 3 orders", cloud.orders.size === 3);
  ok("demo order never pushed", ![...cloud.orders.values()].some((o) => o.id === 4));
  ok("nothing pending after push", db.orderSyncStats().unsynced === 0);

  // 4. second push is a no-op
  r = await pushPendingOrders(cloud, db);
  ok("second push finds nothing new", r.ok === true && r.pushed === 0);

  // 5. a status change marks the order dirty again and re-pushes
  await db.updateOrder(3, { status: "paid" });
  ok("updated order counts as pending", db.orderSyncStats().unsynced === 1);
  r = await pushPendingOrders(cloud, db);
  ok("changed order re-pushed", r.pushed === 1 && cloud.orders.get(3)?.status === "paid");

  // 6. verification passes when cloud matches
  let v = await verifyCloudArchive(cloud, db);
  ok("verify: ok when everything is in the cloud", v.ok === true && v.cloudCount === 3, JSON.stringify(v));

  // 7. verification fails when the cloud loses a row
  cloud.orders.delete(2);
  v = await verifyCloudArchive(cloud, db);
  ok("verify: catches a missing order in the cloud", v.ok === false && v.missing === 1);
  await pushPendingOrders(cloud, db); // order 2 is synced locally → not re-pushed automatically
  // (deletion on the cloud side needs a manual "Run backup now" — the nightly verify reports it)

  // 8. cleanup: only old + synced + unchanged rows are removed
  const old = await db.createOrder({ items: [line(9, 1)], total: 50, status: "paid", payment_method: "cash", created_at: "2025-01-01T10:00:00.000Z" });
  await pushPendingOrders(cloud, db); // sync the old order
  const fresh = await db.createOrder({ items: [line(10, 1)], total: 50, status: "paid", payment_method: "cash" });
  // fresh order unsynced, old synced → cleanup should remove only the old one (and keep the 3 recent)
  const before = db.orderSyncStats().real;
  const c = await cleanupLocalData(90, db);
  ok("cleanup removes only the old synced order", c.ok === true && c.deleted === 1 && db.orderSyncStats().real === before - 1, JSON.stringify(c));
  ok("cleanup kept the unsynced fresh order", !!db.getOrder(fresh.id));
  ok("cloud still holds the cleaned order", cloud.orders.has(old.id));

  // 9. unsynced old orders are NEVER deleted
  const oldUnsynced = await db.createOrder({ items: [line(11, 1)], total: 50, status: "paid", payment_method: "cash", created_at: "2025-01-02T10:00:00.000Z" });
  await cleanupLocalData(90, db);
  ok("cleanup never deletes unsynced orders", !!db.getOrder(oldUnsynced.id));

  // 10. nightlyDue scheduling
  const IST_OFFSET = 5.5 * 3600 * 1000;
  const nowIst = new Date(Date.now() + IST_OFFSET);
  const today0230Ist = Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate(), 2, 30) - IST_OFFSET;
  const t = new Date(today0230Ist + 8 * 3600000).toISOString(); // 10:30 IST today (after the window)
  ok("nightlyDue: true when never run", nightlyDue(null, t));
  ok("nightlyDue: false right after running", !nightlyDue(t, t));
  ok("nightlyDue: true the next day", nightlyDue(t, new Date(today0230Ist + 32 * 3600000).toISOString())); // next day 10:30 IST
  ok("nightlyDue: false before 2:30 am window", !nightlyDue(null, new Date(today0230Ist - 90 * 60000).toISOString())); // 01:00 IST today

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
} finally {
  db.close();
  rmSync(dir, { recursive: true, force: true });
}
