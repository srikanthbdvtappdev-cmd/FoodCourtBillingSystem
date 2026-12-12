import { nightlyDue, pushPendingOrders, runNightlyBackup, syncMode } from "./sync";

/**
 * Background scheduler for hybrid "shop server" mode.
 * Started once per server process from instrumentation.ts.
 *
 *   - 30s after boot: push pending orders (catch-up after downtime)
 *   - every 60 min:   push pending orders (the "hourly push")
 *   - every 15 min:   check whether tonight's 02:30 IST nightly backup still
 *                     needs to run (catches machines that were off overnight)
 *
 * In non-hybrid mode this is a no-op. Every job swallows its own errors —
 * the server must never crash because the internet is down.
 */

const BOOT_DELAY_MS = 30_000;
const PUSH_INTERVAL_MS = 60 * 60 * 1000;
const NIGHTLY_CHECK_MS = 15 * 60 * 1000;

export function startSyncScheduler(): void {
  const g = globalThis as any;
  if (g.__c3lSyncScheduler) return; // already running in this process
  if (syncMode() !== "hybrid") return;
  g.__c3lSyncScheduler = true;

  const safe = (name: string, fn: () => Promise<unknown>) => {
    fn().catch((e) => console.error(`[sync:${name}]`, e?.message ?? e));
  };

  // catch-up push shortly after boot
  setTimeout(() => safe("boot-push", pushPendingOrders), BOOT_DELAY_MS);

  // hourly push
  setInterval(() => safe("hourly-push", pushPendingOrders), PUSH_INTERVAL_MS);

  // nightly backup (02:30 IST) with catch-up
  setInterval(async () => {
    try {
      const { getDb } = await import("./db");
      const db = getDb();
      if (db.mode !== "sqlite") return;
      const l = db as any;
      const settings = await l.getSettings();
      if (nightlyDue(settings.sync_last_nightly_at ?? null)) {
        safe("nightly", runNightlyBackup);
      }
    } catch (e: any) {
      console.error("[sync:nightly-check]", e?.message ?? e);
    }
  }, NIGHTLY_CHECK_MS);

  console.log("[sync] hybrid mode active — hourly push + nightly backup to cloud enabled");
}
