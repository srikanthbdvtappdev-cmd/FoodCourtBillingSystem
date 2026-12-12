"use client";

import { useCallback, useEffect, useState } from "react";
import { adminFetch } from "./api";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell,
} from "recharts";
import type { ReportResult } from "@/lib/reports";
import { inr } from "@/lib/types";
import { Spinner, EmptyState } from "../ui";

export default function Insights({ flash }: { flash: (m: string, t?: "ok" | "err" | "info") => void }) {
  const [rep, setRep] = useState<ReportResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminFetch(`/api/admin/reports?range=month&includeDemo=true`);
      if (!res.ok) throw new Error("Could not load insights");
      setRep(await res.json());
    } catch (e: any) {
      flash(e.message ?? "Could not load insights", "err");
    } finally {
      setLoading(false);
    }
  }, [flash]);

  useEffect(() => { load(); }, [load]);

  const runDemo = async (action: "generate" | "purge") => {
    if (action === "generate" && !confirm("Add ~60 days of sample sales (flagged as demo data)?\nYou can delete them anytime from this tab. Real orders are never touched.")) return;
    if (action === "purge" && !confirm("Delete ALL demo orders permanently? Real orders are not affected.")) return;
    setBusy(true);
    try {
      const res = await adminFetch("/api/admin/demo", { method: action === "generate" ? "POST" : "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      flash(action === "generate" ? `Added ${data.created} demo orders` : `Removed ${data.removed} demo orders`, "ok");
      load();
    } catch (e: any) {
      flash(e.message ?? "Failed", "err");
    } finally {
      setBusy(false);
    }
  };

  if (loading && !rep) return <div className="card"><Spinner label="Loading insights…" /></div>;
  if (!rep) return null;

  const topChart = rep.topItems.slice(0, 10).map((t) => ({ name: t.name.length > 26 ? t.name.slice(0, 25) + "…" : t.name, qty: t.qty, revenue: t.revenue }));
  const toneCls = (t: string) =>
    t === "good" ? "bg-green-50 border-green-200 text-green-900"
    : t === "warn" ? "bg-rose-50 border-rose-200 text-rose-900"
    : "bg-amber-50 border-amber-200 text-amber-900";
  const toneIcon = (t: string) => (t === "good" ? "✅" : t === "warn" ? "⚠️" : "💡");

  return (
    <div className="space-y-4">
      {/* advice */}
      <div className="grid gap-3 lg:grid-cols-2">
        {rep.advice.map((a, i) => (
          <div key={i} className={`card border p-4 text-[15px] leading-relaxed ${toneCls(a.tone)}`}>
            <span className="mr-1.5">{toneIcon(a.tone)}</span>{a.text}
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* top items */}
        <div className="card p-4">
          <div className="mb-1 text-sm font-extrabold uppercase tracking-wider text-stone-400">⭐ Most popular (last 30 days)</div>
          {topChart.length ? (
            <div className="h-96">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topChart} layout="vertical" margin={{ left: 8, right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 12, fill: "#78716c" }} allowDecimals={false} />
                  <YAxis type="category" dataKey="name" width={190} tick={{ fontSize: 11, fill: "#44403c" }} />
                  <Tooltip
                    formatter={(v: any, n: any, p: any) => [`${v} sold · ${inr(p?.payload?.revenue ?? 0)}`, "Units"]}
                    contentStyle={{ borderRadius: 16, border: "1px solid #e7e5e4", fontSize: 13 }}
                  />
                  <Bar dataKey="qty" radius={[0, 6, 6, 0]} maxBarSize={20}>
                    {topChart.map((_, i) => (
                      <Cell key={i} fill={i < 3 ? "#e11d48" : i < 6 ? "#f59e0b" : "#a8a29e"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState emoji="⭐" title="No sales data yet" />}
        </div>

        <div className="space-y-4">
          {/* slow items */}
          <div className="card p-4">
            <div className="mb-2 text-sm font-extrabold uppercase tracking-wider text-stone-400">🐢 Slowest movers (available & sold)</div>
            {rep.slowItems.length ? (
              <div className="divide-y divide-stone-100">
                {rep.slowItems.map((s) => (
                  <div key={s.name} className="flex items-center justify-between py-2.5">
                    <div>
                      <div className="text-sm font-bold text-stone-800">{s.name}</div>
                      <div className="text-xs text-stone-500">{s.stall} · {s.category}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-lg font-extrabold tabular-nums text-amber-700">{s.qty} sold</div>
                      <div className="text-xs text-stone-400">{inr(s.revenue)}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : <EmptyState emoji="🐢" title="Nothing sold slowly — or no data" />}
          </div>

          {/* zero sellers */}
          <div className="card border-rose-200 p-4">
            <div className="mb-2 text-sm font-extrabold uppercase tracking-wider text-rose-500">🚫 Zero sales (still on the menu)</div>
            {rep.zeroSold.length ? (
              <div className="flex flex-wrap gap-2">
                {rep.zeroSold.map((z) => (
                  <span key={z.name} className="chip !bg-rose-50 !border-rose-200 !text-rose-800" title={`${z.stall} · ${z.category} · ${inr(z.price)}`}>
                    {z.name} · {inr(z.price)}
                  </span>
                ))}
              </div>
            ) : <div className="py-4 text-sm text-stone-500">Every available item sold at least once. 👍</div>}
          </div>
        </div>
      </div>

      {/* demo data controls */}
      <div className="card flex flex-wrap items-center gap-3 p-4">
        <div className="flex-1">
          <div className="text-sm font-extrabold text-stone-800">Demo sales data</div>
          <div className="text-xs text-stone-500">
            Sample orders are marked <b>demo</b> and excluded from real analytics unless you include them.
            Generate them to preview reports; purge before going live.
          </div>
        </div>
        <button disabled={busy} onClick={() => runDemo("generate")} className="btn-dark !min-h-[48px] !px-5 !text-base">
          {busy ? "Working…" : "＋ Generate 60 days of demo sales"}
        </button>
        <button disabled={busy} onClick={() => runDemo("purge")} className="btn-ghost !min-h-[48px] !px-5 !text-base !text-rose-700 !border-rose-200">
          🗑 Delete demo orders
        </button>
      </div>
    </div>
  );
}
