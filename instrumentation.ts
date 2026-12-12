/**
 * Next.js instrumentation hook — runs once when the server process starts.
 * Boots the cloud-backup scheduler for hybrid "shop server" mode
 * (local SQLite primary + Supabase backup; see lib/sync.ts).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { startSyncScheduler } = await import("./lib/sync-scheduler");
    startSyncScheduler();
  } catch (e) {
    console.error("[instrumentation] sync scheduler failed to start:", e);
  }
}
