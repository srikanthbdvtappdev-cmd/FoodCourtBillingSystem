"use client";

import { useCallback, useEffect, useState } from "react";
import { adminFetch } from "./api";

/**
 * Admin → Backup tab. Shows the local + cloud-backup state for the shop
 * server (hybrid mode): what is synced, what is pending, when the nightly
 * job ran, local storage usage, and manual controls.
 */

interface SyncStatus {
  mode: "hybrid" | "cloud" | "local";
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

function when(iso: string | null): string {
  if (!iso) return "never yet";
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function mb(bytes: number): string {
  return (bytes / 1024 / 1024).toFixed(1) + " MB";
}

export default function BackupTab({ flash }: { flash: (msg: string, tone?: "ok" | "err" | "info") => void }) {
  const [st, setSt] = useState<SyncStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [retention, setRetention] = useState("90");

  const load = useCallback(async () => {
    try {
      const r = await adminFetch("/api/admin/sync");
      if (!r.ok) throw new Error("Could not load backup status");
      const data: SyncStatus = await r.json();
      setSt(data);
      setRetention(String(data.retentionDays));
    } catch (e: any) {
      flash(e.message ?? "Could not load backup status", "err");
    }
  }, [flash]);

  useEffect(() => { load(); }, [load]);

  const run = async (action: string, okMsg: (d: any) => string) => {
    setBusy(action);
    try {
      const r = await adminFetch("/api/admin/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Action failed");
      flash(okMsg(d), d.ok === false ? "err" : "ok");
      await load();
    } catch (e: any) {
      flash(e.message ?? "Action failed", "err");
    } finally {
      setBusy(null);
    }
  };

  if (!st) return <div className="card p-6 text-stone-500">Loading backup status…</div>;

  const card = "card p-5";
  const label = "text-[11px] font-bold uppercase tracking-wider text-stone-400";
  const btn = "rounded-2xl border border-stone-200 px-4 py-2.5 text-sm font-bold text-stone-700 active:scale-95 disabled:opacity-50 hover:bg-stone-50";
  const big = "text-2xl font-extrabold tabular-nums";

  return (
    <div className="grid gap-3">
      {/* mode banner */}
      {st.hybrid ? (
        <div className="card border-green-200 bg-green-50 p-5">
          <div className="text-lg font-extrabold text-green-900">☁️ Local database + cloud backup active</div>
          <div className="mt-1 text-sm leading-relaxed text-green-800">
            Orders save to this machine instantly — <b>with or without internet</b>. New orders push to the free
            cloud database <b>every hour</b>, and a full backup runs <b>nightly at 2:30 am</b>. Old orders are
            cleaned from this device automatically once they are safe in the cloud.
          </div>
        </div>
      ) : (
        <div className="card border-amber-200 bg-amber-50 p-5">
          <div className="text-lg font-extrabold text-amber-900">💾 Local database only — no cloud backup yet</div>
          <div className="mt-1 text-sm leading-relaxed text-amber-800">
            {st.mode === "cloud"
              ? "This deployment runs directly on the cloud database (orders already live there — no separate backup needed)."
              : st.setupHint}
          </div>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {/* push status */}
        <div className={card}>
          <div className={label}>Hourly order push</div>
          <div className={big}>{st.pending === 0 && st.hybrid ? "All synced" : st.hybrid ? `${st.pending} waiting` : "—"}</div>
          <div className="mt-1 text-sm text-stone-500">Last push: {when(st.lastPushAt)}</div>
          <div className="mt-3 flex gap-2">
            <button disabled={!st.hybrid || busy !== null} onClick={() => run("test", (d) => d.ok ? "Cloud is reachable" : `Cloud unreachable: ${d.error}`)} className={btn}>
              {busy === "test" ? "Testing…" : "Test cloud"}
            </button>
            <button disabled={!st.hybrid || busy !== null} onClick={() => run("push", (d) => d.ok ? `Pushed ${d.pushed} order(s)` : `Push failed: ${d.error}`)} className={btn}>
              {busy === "push" ? "Pushing…" : "Sync now"}
            </button>
          </div>
        </div>

        {/* nightly backup */}
        <div className={card}>
          <div className={label}>Nightly backup (2:30 am)</div>
          <div className={big}>{when(st.lastNightlyAt)}</div>
          <div className="mt-1 text-sm text-stone-500">Menu, prices, settings, admin + all orders → cloud</div>
          <div className="mt-3 flex gap-2">
            <button disabled={!st.hybrid || busy !== null} onClick={() => run("nightly", (d) => d.push.ok ? `Backup done — pushed ${d.push.pushed}, cleaned ${d.cleanup.deleted}` : `Backup finished with errors`)} className={btn}>
              {busy === "nightly" ? "Backing up…" : "Run backup now"}
            </button>
          </div>
        </div>

        {/* local storage */}
        <div className={card}>
          <div className={label}>This device (local storage)</div>
          <div className={big}>{st.hybrid || st.mode === "local" ? `${st.localReal} orders` : "—"}</div>
          <div className="mt-1 text-sm text-stone-500">
            {st.dbSizeBytes ? `${mb(st.dbSizeBytes)} · ` : ""}
            {st.oldestReal ? `oldest ${new Date(st.oldestReal).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : "no orders yet"}
          </div>
          {st.hybrid ? (
            <>
              <div className="mt-3 flex items-center gap-2">
                <span className="text-sm font-semibold text-stone-600">Keep locally:</span>
                <input
                  value={retention}
                  onChange={(e) => setRetention(e.target.value.replace(/[^0-9]/g, ""))}
                  className="w-20 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-center text-sm font-bold outline-none focus:border-rose-400 focus:bg-white"
                  inputMode="numeric"
                />
                <span className="text-sm text-stone-500">days</span>
                <button
                  disabled={busy !== null}
                  onClick={async () => {
                    const days = Math.max(7, Number(retention) || 90);
                    setBusy("cleanup");
                    try {
                      const r = await adminFetch("/api/admin/sync", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ action: "cleanup", days }),
                      });
                      const d = await r.json();
                      if (!r.ok) throw new Error(d.error ?? "Cleanup failed");
                      flash(d.deleted ? `Removed ${d.deleted} old order(s) from this device — safe in the cloud` : `Nothing older than ${days} days to remove`, "ok");
                      await load();
                    } catch (e: any) {
                      flash(e.message ?? "Cleanup failed", "err");
                    } finally {
                      setBusy(null);
                    }
                  }}
                  className={btn}
                >
                  {busy === "cleanup" ? "Cleaning…" : "Clean up now"}
                </button>
              </div>
              <div className="mt-1.5 text-xs leading-relaxed text-stone-400">
                Only orders already pushed to the cloud are removed; unsynced orders always stay. Last cleanup: {when(st.lastCleanupAt)} · {st.cleanedUp} cleaned so far.
              </div>
            </>
          ) : null}
        </div>

        {/* cloud archive */}
        <div className={card}>
          <div className={label}>Cloud archive (Supabase)</div>
          <div className={big}>{st.hybrid ? "Verify to check" : "Not set up"}</div>
          <div className="mt-1 text-sm text-stone-500">
            {st.hybrid
              ? `${st.cleanedUp} old orders already moved here — the cloud keeps every order forever.`
              : "Free at supabase.com — see the setup hint above."}
          </div>
          <div className="mt-3">
            <button disabled={!st.hybrid || busy !== null} onClick={() => run("verify", (d) => d.ok ? `Verified — ${d.cloudCount} orders safe in the cloud` : `Check failed: ${d.missing} recent orders missing`)} className={btn}>
              {busy === "verify" ? "Verifying…" : "Verify cloud data"}
            </button>
          </div>
        </div>
      </div>

      {/* activity log */}
      <div className="card p-5">
        <div className="mb-2 text-xl font-extrabold">🕘 Backup activity</div>
        {st.log.length === 0 ? (
          <div className="text-sm text-stone-400">No backup activity yet{st.hybrid ? " — the first push runs within a minute of the server starting, then hourly." : "."}</div>
        ) : (
          <div className="divide-y divide-stone-100">
            {st.log.map((l, i) => (
              <div key={i} className="flex items-start gap-3 py-2.5 text-sm">
                <span className="shrink-0">{l.ok ? "✅" : "⚠️"}</span>
                <span className="flex-1 leading-relaxed">
                  <b className="capitalize">{l.kind}</b> — {l.message}
                </span>
                <span className="shrink-0 text-xs text-stone-400">
                  {new Date(l.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* offline facts */}
      <div className="card p-5 text-sm leading-relaxed text-stone-500">
        <b className="text-stone-700">How offline works:</b> the ordering screens, bills and cash mode all keep
        working without internet — orders queue on this machine and push automatically once the connection is back.
        Two things still need internet somewhere: <b>voice recognition</b> (uses the browser's speech service — the
        type box is the offline fallback) and <b>UPI payments</b> (the customer's phone must be online to pay).
      </div>
    </div>
  );
}
