"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { adminFetch } from "./api";
import type { Order, OrderStatus } from "@/lib/types";
import { inr, orderCode } from "@/lib/types";
import { Spinner, EmptyState } from "../ui";

const STATUS_META: Record<OrderStatus, { label: string; cls: string }> = {
  awaiting_payment: { label: "Awaiting payment", cls: "!bg-amber-50 !border-amber-300 !text-amber-800" },
  paid: { label: "Paid", cls: "!bg-blue-50 !border-blue-300 !text-blue-800" },
  preparing: { label: "Preparing", cls: "!bg-indigo-50 !border-indigo-300 !text-indigo-800" },
  completed: { label: "Completed", cls: "!bg-green-50 !border-green-300 !text-green-800" },
  cancelled: { label: "Cancelled", cls: "!bg-stone-100 !border-stone-300 !text-stone-500" },
};

const NEXT: Partial<Record<OrderStatus, { next: OrderStatus; label: string }>> = {
  awaiting_payment: { next: "paid", label: "✓ Mark paid" },
  paid: { next: "preparing", label: "👨‍🍳 Start preparing" },
  preparing: { next: "completed", label: "✓ Complete" },
};

export default function OrdersTab({ flash }: { flash: (m: string, t?: "ok" | "err" | "info") => void }) {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | OrderStatus>("all");
  const [includeDemo, setIncludeDemo] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await adminFetch(`/api/orders?limit=300&includeDemo=${includeDemo}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not load orders");
      setOrders(data.orders);
    } catch (e: any) {
      flash(e.message ?? "Could not load orders", "err");
      setOrders([]);
    }
  }, [includeDemo, flash]);

  useEffect(() => { setOrders(null); load(); }, [load]);

  const filtered = useMemo(
    () => (orders ?? []).filter((o) => statusFilter === "all" || o.status === statusFilter),
    [orders, statusFilter]
  );

  const advance = async (o: Order, next: OrderStatus) => {
    setBusyId(o.id);
    try {
      const res = await adminFetch(`/api/orders/${o.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      setOrders((prev) => (prev ?? []).map((x) => (x.id === o.id ? data.order : x)));
    } catch (e: any) {
      flash(e.message ?? "Failed", "err");
    } finally {
      setBusyId(null);
    }
  };

  const csvUrl = `/api/admin/export.csv?includeDemo=${includeDemo}`;

  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-center gap-2 p-3">
        {(["all", "awaiting_payment", "paid", "preparing", "completed", "cancelled"] as const).map((s) => (
          <button key={s} onClick={() => setStatusFilter(s)} className={`chip ${statusFilter === s ? "chip-on" : "chip-off"}`}>
            {s === "all" ? "All" : STATUS_META[s].label}
          </button>
        ))}
        <span className="mx-1 hidden h-6 w-px bg-stone-200 sm:block" />
        <button
          onClick={() => setIncludeDemo((v) => !v)}
          className={`chip ${includeDemo ? "!bg-amber-100 !border-amber-300 !text-amber-800" : "chip-off"}`}
        >
          {includeDemo ? "✓" : "○"} Include demo
        </button>
        <a href={csvUrl} className="btn-ghost ml-auto !min-h-[44px] !px-4 !text-sm">⬇ Export CSV</a>
        <button onClick={load} className="btn-ghost !min-h-[44px] !px-4 !text-sm">↻ Refresh</button>
      </div>

      {orders === null ? <div className="card"><Spinner label="Loading orders…" /></div> : filtered.length === 0 ? (
        <div className="card"><EmptyState emoji="🧾" title="No orders here" hint="Take an order on the main screen, or generate demo data from Insights." /></div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-left text-xs font-bold uppercase tracking-wider text-stone-400">
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Date (IST)</th>
                <th className="px-4 py-3">Items</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((o) => {
                const meta = STATUS_META[o.status];
                const nx = NEXT[o.status];
                return (
                  <tr key={o.id} className="border-b border-stone-100 last:border-0 hover:bg-stone-50/60">
                    <td className="px-4 py-3 font-extrabold tabular-nums text-stone-900">
                      {orderCode(o.id)}
                      {o.is_demo ? <span className="ml-2 chip !bg-amber-50 !border-amber-200 !text-amber-700 !px-2 !py-0 !text-[10px]">demo</span> : null}
                    </td>
                    <td className="px-4 py-3 text-stone-600">
                      {new Date(o.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                    </td>
                    <td className="max-w-[260px] px-4 py-3 text-stone-600">
                      {o.items.map((l) => `${l.qty}× ${l.name}`).join(", ")}
                    </td>
                    <td className="px-4 py-3 font-extrabold tabular-nums text-stone-900">{inr(o.total)}</td>
                    <td className="px-4 py-3">
                      <span className={`chip !rounded-md !px-2 !py-0.5 !text-[11px] ${meta.cls}`}>{meta.label}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1.5">
                        {nx ? (
                          <button
                            disabled={busyId === o.id}
                            onClick={() => advance(o, nx.next)}
                            className="rounded-xl bg-stone-900 px-3 py-2 text-xs font-bold text-white active:scale-95 disabled:opacity-40"
                          >
                            {nx.label}
                          </button>
                        ) : null}
                        {o.status !== "cancelled" && o.status !== "completed" ? (
                          <button
                            disabled={busyId === o.id}
                            onClick={() => advance(o, "cancelled")}
                            className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 active:scale-95 disabled:opacity-40"
                          >
                            Cancel
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
