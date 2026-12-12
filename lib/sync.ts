import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getDb } from "./db";
import type { SqliteAdapter, SyncOrderRow } from "./sqlite-adapter";
import type { AdminUser, MenuItem, Stall } from "./types";

/**
 * Cloud backup engine (hybrid "shop server" mode).
 *
 * The local SQLite database is the PRIMARY store: orders are taken instantly,
 * with or without internet. This engine mirrors data to a free Supabase
 * project in the background:
 *   - every hour: push new/changed real orders (demo rows never leave the shop)
 *   - nightly (02:30 IST): full catalog backup (stalls, menu, settings, admin)
 *     + order push + local cleanup + verification
 *   - cleanup: fully-synced orders older than the retention window are deleted
 *     locally to keep the shop machine lean — the cloud keeps everything forever
 *
 * Everything is failure-tolerant: if the internet is down, pushes log the
 * failure and retry on the next cycle. Orders are never blocked by syncing.
 */

export type SyncMode = "hybrid" | "cloud" | "local";

export function syncMode(): SyncMode {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (process.env.C3L_SYNC === "1") {
    if (!url || !key) return "local"; // sync requested but no cloud configured
    return getDb().mode === "sqlite" ? "hybrid" : "cloud";
  }
  return url && key ? "cloud" : "local";
}

/** The cloud side of the sync (injectable for tests). */
export interface CloudStore {
  upsertOrders(rows: SyncOrderRow[]): Promise<void>;
  upsertStalls(rows: Stall[]): Promise<void>;
  upsertItems(rows: MenuItem[]): Promise<void>;
  upsertSettings(rows: { key: string; value: string }[]): Promise<void>;
  upsertAdmins(rows: { id: number; username: string; password_hash: string }[]): Promise<void>;
  countOrders(): Promise<number>;
  orderIdsIn(ids: number[]): Promise<number[]>;
  ping(): Promise<void>;
}

export function createSupabaseStore(url: string, key: string): CloudStore {
  // hard 15s timeout per request — with dead internet the UI must fail fast,
  // never hang the shop's admin screen for minutes
  const fetchWithTimeout = (input: any, init: any) =>
    fetch(input, { ...init, signal: AbortSignal.timeout(15_000) });
  const sb: SupabaseClient = createClient(url, key, {
    auth: { persistSession: false },
    global: { fetch: fetchWithTimeout as any },
  });

  const must = async (p: PromiseLike<{ error: any }>, what: string) => {
    const { error } = await p;
    if (error) throw new Error(`${what}: ${error.message}`);
  };

  return {
    async upsertOrders(rows) {
      for (let i = 0; i < rows.length; i += 200) {
        await must(sb.from("orders").upsert(rows.slice(i, i + 200), { onConflict: "id" }), "orders upsert");
      }
    },
    async upsertStalls(rows) {
      await must(sb.from("stalls").upsert(rows, { onConflict: "id" }), "stalls upsert");
    },
    async upsertItems(rows) {
      for (let i = 0; i < rows.length; i += 200) {
        await must(sb.from("menu_items").upsert(rows.slice(i, i + 200), { onConflict: "id" }), "menu upsert");
      }
    },
    async upsertSettings(rows) {
      await must(sb.from("settings").upsert(rows, { onConflict: "key" }), "settings upsert");
    },
    async upsertAdmins(rows) {
      await must(sb.from("admin_users").upsert(rows, { onConflict: "id" }), "admin upsert");
    },
    async countOrders() {
      const { count, error } = await sb.from("orders").select("id", { count: "exact", head: true });
      if (error) throw new Error(`cloud count: ${error.message}`);
      return count ?? 0;
    },
    async orderIdsIn(ids) {
      if (!ids.length) return [];
      const out = new Set<number>();
      for (let i = 0; i < ids.length; i += 100) {
        const { data, error } = await sb.from("orders").select("id").in("id", ids.slice(i, i + 100));
        if (error) throw new Error(`cloud lookup: ${error.message}`);
        for (const r of (data ?? []) as any[]) out.add(Number(r.id));
      }
      return [...out];
    },
    async ping() {
      const { error } = await sb.from("settings").select("key").limit(1);
      if (error) throw new Error(error.message);
    },
  };
}

function local(): SqliteAdapter {
  const db = getDb();
  if (db.mode !== "sqlite") throw new Error("Sync engine only runs on the local database");
  return db as SqliteAdapter;
}

function cloud(): CloudStore {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Cloud backup is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing)");
  return createSupabaseStore(url, key);
}

const IST_OFFSET_MS = 5.5 * 3600 * 1000;
/** ISO instant of `hour:minute` IST on the IST date that contains `nowIso`. */
export function istInstantAt(hour: number, minute: number, nowIso: string): string {
  const nowIst = new Date(new Date(nowIso).getTime() + IST_OFFSET_MS);
  const utc = Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate(), hour, minute);
  return new Date(utc - IST_OFFSET_MS).toISOString();
}

// ---------- actions ----------

export interface PushResult { ok: boolean; pushed: number; error?: string }

/** Push all pending (new or changed) real orders to the cloud. Runs hourly. */
export async function pushPendingOrders(store?: CloudStore, db?: SqliteAdapter): Promise<PushResult> {
  const l = db ?? local();
  try {
    const c = store ?? cloud();
    let pushed = 0;
    for (let round = 0; round < 8; round++) {
      const rows = l.listUnsyncedOrders(250);
      if (!rows.length) break;
      await c.upsertOrders(rows);
      l.markSynced(rows.map((r) => r.id), new Date().toISOString());
      pushed += rows.length;
      if (rows.length < 250) break;
    }
    if (db === undefined) {
      l.addSyncLog("push", true, pushed ? `Pushed ${pushed} order${pushed === 1 ? "" : "s"} to cloud` : "Nothing new to push", { pushed });
      l.setSetting("sync_last_push_at", new Date().toISOString());
    }
    return { ok: true, pushed };
  } catch (e: any) {
    if (db === undefined) {
      l.addSyncLog("push", false, `Cloud unreachable — ${pushedSoFar(e)}. Orders stay local, will retry next cycle.`, { error: String(e?.message ?? e) });
    }
    return { ok: false, pushed: 0, error: String(e?.message ?? e) };
  }
}
function pushedSoFar(_e: unknown) { return "check internet / Supabase key"; }

export interface CatalogResult { ok: boolean; stalls: number; items: number; settings: number; admins: number; error?: string }

/** Backup the rarely-changing catalog (menu, stalls, settings, admin) to the cloud. */
export async function backupCatalog(store?: CloudStore, db?: SqliteAdapter): Promise<CatalogResult> {
  const l = db ?? local();
  try {
    const c = store ?? cloud();
    const stalls = await l.listStalls();
    const items = await l.listItems();
    const settings = await l.getSettings();
    let admins: AdminUser[] = [];
    try { admins = [await l.getAdminByUsername("admin")] as AdminUser[]; } catch { /* no admin yet */ }
    const adminRows = admins.filter(Boolean).map((a) => ({ id: a.id, username: a.username, password_hash: a.password_hash }));

    await c.upsertStalls(stalls);
    await c.upsertItems(items);
    // settings carry their own updated_at column default; upsert by key
    await c.upsertSettings(Object.entries(settings).map(([key, value]) => ({ key, value })));
    await c.upsertAdmins(adminRows);

    const res = { ok: true, stalls: stalls.length, items: items.length, settings: Object.keys(settings).length, admins: adminRows.length };
    if (db === undefined) l.addSyncLog("catalog", true, `Catalog backed up — ${res.stalls} stalls, ${res.items} items, ${res.settings} settings`, res);
    return res;
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (db === undefined) l.addSyncLog("catalog", false, `Catalog backup failed — ${msg}`, { error: msg });
    return { ok: false, stalls: 0, items: 0, settings: 0, admins: 0, error: msg };
  }
}

export interface CleanupResult { ok: boolean; deleted: number; retentionDays: number; error?: string }

/** Delete fully-synced real orders older than the retention window from the
 *  local disk. The cloud archive keeps every order forever — this only keeps
 *  the shop machine lean. Unsynced orders are NEVER deleted. */
export async function cleanupLocalData(retentionDaysOverride?: number, db?: SqliteAdapter): Promise<CleanupResult> {
  const l = db ?? local();
  try {
    const settings = await l.getSettings();
    const retentionDays = Math.max(7, Number(retentionDaysOverride ?? settings.sync_retention_days ?? 90));
    const cutoff = new Date(Date.now() - retentionDays * 86400000).toISOString();
    const deleted = l.deleteSyncedOrdersBefore(cutoff);
    if (db === undefined) {
      l.setSetting("sync_retention_days", String(retentionDays));
      l.setSetting("sync_last_cleanup_at", new Date().toISOString());
      l.setSetting("sync_cleaned_count", String(Number(settings.sync_cleaned_count ?? 0) + deleted));
      l.addSyncLog("cleanup", true,
        deleted ? `Removed ${deleted} old order${deleted === 1 ? "" : "s"} from this device — they stay safe in the cloud archive` : "Nothing old enough to clean up",
        { deleted, retentionDays });
    }
    return { ok: true, deleted, retentionDays };
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (db === undefined) l.addSyncLog("cleanup", false, `Cleanup failed — ${msg}`, { error: msg });
    return { ok: false, deleted: 0, retentionDays: 0, error: msg };
  }
}

export interface VerifyResult {
  ok: boolean;
  cloudCount: number;
  localReal: number;
  cleanedUp: number;
  sampled: number;
  missing: number;
  error?: string;
}

/** Confirm the cloud archive actually holds the local data: compares counts
 *  and checks the latest local order ids exist in the cloud, one by one. */
export async function verifyCloudArchive(store?: CloudStore, db?: SqliteAdapter): Promise<VerifyResult> {
  const l = db ?? local();
  const settings = await l.getSettings();
  const stats = l.orderSyncStats();
  try {
    const c = store ?? cloud();
    const cloudCount = await c.countOrders();
    const sampleIds = l.latestRealOrderIds(50);
    const found = sampleIds.length ? await c.orderIdsIn(sampleIds) : [];
    const missing = sampleIds.filter((id) => !found.includes(id));
    const cleanedUp = Number(settings.sync_cleaned_count ?? 0);
    const res: VerifyResult = {
      ok: missing.length === 0 && cloudCount >= stats.real,
      cloudCount, localReal: stats.real, cleanedUp, sampled: sampleIds.length, missing: missing.length,
    };
    if (db === undefined) {
      l.addSyncLog("verify", res.ok,
        res.ok ? `Cloud archive verified — ${cloudCount} orders safe (${stats.real} on this device, ${cleanedUp} cleaned up earlier)` : `Verification found ${missing.length} of ${sampleIds.length} recent orders missing in the cloud`,
        res);
    }
    return res;
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (db === undefined) l.addSyncLog("verify", false, `Could not verify the cloud archive — ${msg}`, { error: msg });
    return { ok: false, cloudCount: 0, localReal: stats.real, cleanedUp: 0, sampled: 0, missing: 0, error: msg };
  }
}

export interface NightlyResult { push: PushResult; catalog: CatalogResult; cleanup: CleanupResult; verify: VerifyResult }

/** The nightly job (~02:30 IST): catalog backup → order push → cleanup → verify. */
export async function runNightlyBackup(store?: CloudStore, db?: SqliteAdapter): Promise<NightlyResult> {
  const l = db ?? local();
  const catalog = await backupCatalog(store, db);
  const push = await pushPendingOrders(store, db);
  const cleanup = await cleanupLocalData(undefined, db);
  const verify = await verifyCloudArchive(store, db);
  if (db === undefined) {
    l.setSetting("sync_last_nightly_at", new Date().toISOString());
    const okAll = catalog.ok && push.ok && cleanup.ok;
    l.addSyncLog("nightly", okAll,
      okAll
        ? `Nightly backup done — pushed ${push.pushed}, cleaned ${cleanup.deleted}, cloud holds ${verify.cloudCount} orders`
        : "Nightly backup finished with errors — see the log entries above",
      { pushed: push.pushed, deleted: cleanup.deleted, cloudCount: verify.cloudCount });
  }
  return { push, catalog, cleanup, verify };
}

// ---------- status ----------

export interface SyncStatus {
  mode: SyncMode;
  hybrid: boolean;
  cloudConfigured: boolean;
  setupHint?: string;
  lastPushAt: string | null;
  lastNightlyAt: string | null;
  lastCleanupAt: string | null;
  retentionDays: number;
  pending: number;
  localReal: number;
  localTotal: number;
  cleanedUp: number;
  oldestReal: string | null;
  dbFile: string | null;
  dbSizeBytes: number;
  log: { kind: string; ok: boolean; message: string; at: string }[];
}

export async function getSyncStatus(): Promise<SyncStatus> {
  const mode = syncMode();
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  // cloud-only mode (app runs directly on Supabase): nothing lives on this device
  if (mode === "cloud") {
    return {
      mode, hybrid: false, cloudConfigured: true,
      lastPushAt: null, lastNightlyAt: null, lastCleanupAt: null, retentionDays: 90, pending: 0,
      localReal: 0, localTotal: 0, cleanedUp: 0, oldestReal: null, dbFile: null, dbSizeBytes: 0, log: [],
    };
  }

  // hybrid + plain-local: the local SQLite file is the primary store, so the
  // Backup tab can always show real device stats (orders, size, oldest order)
  const db = getDb();
  if (db.mode !== "sqlite") {
    return {
      mode, hybrid: false, cloudConfigured: !!(url && key), retentionDays: 90, pending: 0,
      lastPushAt: null, lastNightlyAt: null, lastCleanupAt: null,
      localReal: 0, localTotal: 0, cleanedUp: 0, oldestReal: null, dbFile: null, dbSizeBytes: 0, log: [],
    };
  }
  const l = db as SqliteAdapter;
  const settings = await l.getSettings();
  const stats = l.orderSyncStats();

  if (mode === "local") {
    return {
      mode, hybrid: false, cloudConfigured: !!(url && key),
      setupHint: "Cloud backup is off. To enable it: create a free Supabase project, run download/supabase-setup.sql in its SQL editor, then set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and C3L_SYNC=1 in the environment and restart.",
      lastPushAt: null, lastNightlyAt: null, lastCleanupAt: null,
      retentionDays: Number(settings.sync_retention_days ?? 90),
      pending: stats.unsynced,
      localReal: stats.real, localTotal: stats.total, cleanedUp: 0,
      oldestReal: stats.oldestReal, dbFile: l.filePath, dbSizeBytes: l.dbFileSizeBytes(),
      log: l.listSyncLog(12),
    };
  }

  return {
    mode, hybrid: true, cloudConfigured: true,
    lastPushAt: settings.sync_last_push_at ?? null,
    lastNightlyAt: settings.sync_last_nightly_at ?? null,
    lastCleanupAt: settings.sync_last_cleanup_at ?? null,
    retentionDays: Number(settings.sync_retention_days ?? 90),
    pending: stats.unsynced,
    localReal: stats.real,
    localTotal: stats.total,
    cleanedUp: Number(settings.sync_cleaned_count ?? 0),
    oldestReal: stats.oldestReal,
    dbFile: l.filePath,
    dbSizeBytes: l.dbFileSizeBytes(),
    log: l.listSyncLog(12),
  };
}

/** Connectivity probe for the Backup tab button. */
export async function testCloudConnection(store?: CloudStore): Promise<{ ok: boolean; error?: string }> {
  try {
    await (store ?? cloud()).ping();
    local().addSyncLog("test", true, "Cloud backup reachable");
    return { ok: true };
  } catch (e: any) {
    local().addSyncLog("test", false, `Cloud unreachable — ${String(e?.message ?? e)}`);
    return { ok: false, error: String(e?.message ?? e) };
  }
}

/** Should the nightly job run now? True once per day after 02:30 IST,
 *  including catch-up runs when the machine was off at night. */
export function nightlyDue(lastNightlyAt: string | null, nowIso = new Date().toISOString()): boolean {
  const tonight = istInstantAt(2, 30, nowIso);
  if (new Date(nowIso).getTime() >= new Date(tonight).getTime()) {
    if (!lastNightlyAt) return true;
    return new Date(lastNightlyAt).getTime() < new Date(tonight).getTime();
  }
  return false;
}
