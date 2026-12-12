"use client";

import { useCallback, useEffect, useState } from "react";
import { adminFetch } from "./api";
import {
  ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, Legend,
  CartesianGrid, PieChart, Pie, Cell, BarChart,
} from "recharts";
import type { ReportResult } from "@/lib/reports";
import { inr } from "@/lib/types";
import { Spinner, StatCard, EmptyState } from "../ui";

const PALETTE = ["#e11d48", "#f59e0b", "#10b981", "#6366f1", "#0ea5e9", "#8b5cf6", "#f43f5e", "#84cc16"];

const RANGES = [
  { id: "today", label: "Today" },
  { id: "week", label: "Daily (7d)" },
  { id: "month", label: "Weekly (30d)" },
  { id: "90d", label: "Monthly (90d)" },
  { id: "all", label: "All time" },
] as const;

type RangeId = (typeof RANGES)[number]["id"];

export default function Overview({ flash }: { flash: (m: string, t?: "ok" | "err" | "info") => void }) {
  const [range, setRange] = useState<RangeId>("week");
  const [includeDemo, setIncludeDemo] = useState(true);
  const [rep, setRep] = useState<ReportResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const res = await adminFetch(`/api/admin/reports?range=${range}&includeDemo=${includeDemo}`);
      if (!res.ok) throw new Error("Could not load reports");
      setRep(await res.json());
    } catch (e: any) {
      setFailed(true);
      flash(e.message ?? "Could not load reports", "err");
    } finally {
      setLoading(false);
    }
  }, [range, includeDemo, flash]);

  useEffect(() => { load(); }, [load]);

  const dailyChart = (rep?.daily ?? []).map((d) => ({ ...d, label: d.label }));
  const hourlyChart = (rep?.hourly ?? []).filter((h) => h.hour >= 8 && h.hour <= 23);
  const pieStall = (rep?.byStall ?? []).map((s, i) => ({ name: `${s.emoji} ${s.stall}`, value: s.revenue, share: s.share, fill: PALETTE[i % PALETTE.length] }));
  const pieCat = (rep?.byCategory ?? []).slice(0, 8).map((c, i) => ({ name: c.category, value: c.revenue, share: c.share, fill: PALETTE[(i + 2) % PALETTE.length] }));

  return (
    <div className="space-y-4">
      {/* controls */}
      <div className="card flex flex-wrap items-center gap-2 p-3">
        {RANGES.map((r) => (
          <button key={r.id} onClick={() => setRange(r.id)} className={`chip ${range === r.id ? "chip-on" : "chip-off"}`}>{r.label}</button>
        ))}
        <span className="mx-1 hidden h-6 w-px bg-stone-200 sm:block" />
        <button
          onClick={() => setIncludeDemo((v) => !v)}
          className={`chip ${includeDemo ? "!bg-amber-100 !border-amber-300 !text-amber-800" : "chip-off"}`}
          title="Demo sales are generated sample data you can delete in the Insights tab"
        >
          {includeDemo ? "✓" : "○"} Include demo data
        </button>
        <span className="ml-auto text-xs font-semibold text-stone-400">
          {rep ? `${rep.range.label} · ${rep.kpis.orders} orders` : ""}
        </span>
      </div>

      {loading && !rep ? <div className="card"><Spinner label="Crunching numbers…" /></div> : null}

      {failed && !loading ? (
        <div className="card flex flex-col items-center gap-3 p-8 text-center">
          <div className="text-3xl">📉</div>
          <div className="text-base font-extrabold text-stone-900">Reports didn’t load</div>
          <div className="max-w-md text-sm text-stone-500">
            The server may have been restarting (updates deploy in seconds). If your session expired,
            the sign-in screen will appear — otherwise just retry.
          </div>
          <button onClick={load} className="btn-primary !min-h-[44px] !px-5">↻ Retry</button>
        </div>
      ) : null}

      {rep ? (
        rep.kpis.orders === 0 ? (
          <div className="card">
            <EmptyState
              emoji="📈"
              title="No sales in this period"
              hint={includeDemo
                ? "Load demo sales from the Insights tab to preview the reports, or start taking real orders."
                : "Real sales only — uncheck nothing here. Try including demo data, or take some orders."}
            />
          </div>
        ) : (
          <>
            {/* KPIs */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard label="Revenue" value={inr(rep.kpis.revenue)} sub={rep.range.label} tone="rose" />
              <StatCard label="Orders" value={String(rep.kpis.orders)} sub={`${rep.range.days} day window`} />
              <StatCard label="Avg order value" value={inr(rep.kpis.avgOrderValue)} sub="per bill" />
              <StatCard label="Items sold" value={String(rep.kpis.itemsSold)} sub="total units" />
            </div>

            {/* daily trend */}
            <div className="card p-4">
              <div className="mb-1 text-sm font-extrabold uppercase tracking-wider text-stone-400">Revenue &amp; orders per day</div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={dailyChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#78716c" }} />
                    <YAxis yAxisId="rev" tickFormatter={(v) => `₹${v >= 1000 ? (v / 1000).toFixed(1) + "k" : v}`} tick={{ fontSize: 12, fill: "#78716c" }} />
                    <YAxis yAxisId="cnt" orientation="right" tick={{ fontSize: 12, fill: "#78716c" }} />
                    <Tooltip
                      formatter={(value: any, name: any) => (name === "Revenue" ? [inr(Number(value)), name] : [value, name])}
                      contentStyle={{ borderRadius: 16, border: "1px solid #e7e5e4", fontSize: 13 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 13 }} />
                    <Bar yAxisId="rev" dataKey="revenue" name="Revenue" fill="#e11d48" radius={[6, 6, 0, 0]} maxBarSize={42} />
                    <Line yAxisId="cnt" dataKey="orders" name="Orders" stroke="#0f172a" strokeWidth={2.5} dot={{ r: 3 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              {/* stall share pie */}
              <div className="card p-4">
                <div className="mb-1 text-sm font-extrabold uppercase tracking-wider text-stone-400">Revenue share by stall</div>
                {pieStall.length ? (
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={pieStall} dataKey="value" nameKey="name" innerRadius="52%" outerRadius="80%" paddingAngle={2}>
                          {pieStall.map((s) => <Cell key={s.name} fill={s.fill} />)}
                        </Pie>
                        <Tooltip formatter={(v: any, n: any) => [inr(Number(v)), n]} contentStyle={{ borderRadius: 16, border: "1px solid #e7e5e4", fontSize: 13 }} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                ) : <EmptyState emoji="🥗" title="No stall data" />}
              </div>

              {/* category share pie */}
              <div className="card p-4">
                <div className="mb-1 text-sm font-extrabold uppercase tracking-wider text-stone-400">Revenue share by category</div>
                {pieCat.length ? (
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={pieCat} dataKey="value" nameKey="name" innerRadius="52%" outerRadius="80%" paddingAngle={2}>
                          {pieCat.map((s) => <Cell key={s.name} fill={s.fill} />)}
                        </Pie>
                        <Tooltip formatter={(v: any, n: any) => [inr(Number(v)), n]} contentStyle={{ borderRadius: 16, border: "1px solid #e7e5e4", fontSize: 13 }} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                ) : <EmptyState emoji="🧾" title="No category data" />}
              </div>

              {/* hourly */}
              <div className="card p-4">
                <div className="mb-1 text-sm font-extrabold uppercase tracking-wider text-stone-400">Busiest hours (revenue)</div>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={hourlyChart}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                      <XAxis dataKey="hour" tickFormatter={(h) => `${h}:00`} tick={{ fontSize: 12, fill: "#78716c" }} />
                      <YAxis tickFormatter={(v) => `₹${v >= 1000 ? (v / 1000).toFixed(1) + "k" : v}`} tick={{ fontSize: 12, fill: "#78716c" }} />
                      <Tooltip formatter={(v: any) => [inr(Number(v)), "Revenue"]} contentStyle={{ borderRadius: 16, border: "1px solid #e7e5e4", fontSize: 13 }} />
                      <Bar dataKey="revenue" fill="#6366f1" radius={[6, 6, 0, 0]} maxBarSize={26} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* weekday */}
              <div className="card p-4">
                <div className="mb-1 text-sm font-extrabold uppercase tracking-wider text-stone-400">Revenue by weekday</div>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={rep.weekday}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                      <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#78716c" }} />
                      <YAxis tickFormatter={(v) => `₹${v >= 1000 ? (v / 1000).toFixed(1) + "k" : v}`} tick={{ fontSize: 12, fill: "#78716c" }} />
                      <Tooltip formatter={(v: any) => [inr(Number(v)), "Revenue"]} contentStyle={{ borderRadius: 16, border: "1px solid #e7e5e4", fontSize: 13 }} />
                      <Bar dataKey="revenue" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={42} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </>
        )
      ) : null}
    </div>
  );
}
