import type { Order, Stall, OrderLine } from "./types";

/**
 * Sales analytics — pure functions over the order list so the exact same
 * logic runs in demo (SQLite) and production (Supabase) mode.
 */

export interface DayPoint { date: string; label: string; revenue: number; orders: number; items: number }
export interface StallShare { stall: string; emoji: string; revenue: number; orders: number; share: number }
export interface ItemStat { name: string; stall: string; qty: number; revenue: number; category: string }
export interface HourPoint { hour: number; revenue: number; orders: number }
export interface WeekdayPoint { label: string; revenue: number; orders: number }
export interface CategoryShare { category: string; revenue: number; share: number }
export interface Advice { tone: "good" | "warn" | "info"; text: string }

export interface ReportResult {
  range: { from: string; to: string; label: string; days: number };
  kpis: { revenue: number; orders: number; itemsSold: number; avgOrderValue: number };
  daily: DayPoint[];
  byStall: StallShare[];
  byCategory: CategoryShare[];
  hourly: HourPoint[];
  weekday: WeekdayPoint[];
  typeMix: { label: string; value: number }[];
  topItems: ItemStat[];
  slowItems: ItemStat[];
  zeroSold: { name: string; stall: string; price: number; category: string }[];
  advice: Advice[];
}

const IST_TZ = "Asia/Kolkata";

function istKey(d: Date): string {
  return d.toLocaleDateString("en-CA", { timeZone: IST_TZ }); // YYYY-MM-DD
}
function istHour(d: Date): number {
  return parseInt(d.toLocaleString("en-GB", { timeZone: IST_TZ, hour: "2-digit", hour12: false }), 10);
}
const WD_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function istWeekday(d: Date): number {
  const s = d.toLocaleString("en-US", { timeZone: IST_TZ, weekday: "short" });
  const jsIdx = WD_SHORT.indexOf(s); // 0=Sun … 6=Sat
  return (jsIdx + 6) % 7; // 0=Mon … 6=Sun
}

function dayLabel(iso: string): string {
  const d = new Date(iso + "T12:00:00Z");
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export interface ReportInput {
  orders: Order[];
  stalls: Stall[];
  items: { id: number; name: string; price: number; category: string; stall_id: number; available: boolean; type?: string }[];
  from: string; // YYYY-MM-DD (IST)
  to: string; // YYYY-MM-DD inclusive (IST)
  label: string;
}

export function computeReport(input: ReportInput): ReportResult {
  const { orders, stalls, items } = input;
  const fromTs = new Date(input.from + "T00:00:00+05:30").getTime();
  const toTs = new Date(input.to + "T23:59:59+05:30").getTime();
  const days = Math.max(1, Math.round((toTs - fromTs) / 86400000) + 1);

  const inRange = orders.filter((o) => {
    if (o.status === "cancelled") return false;
    const t = new Date(o.created_at).getTime();
    return t >= fromTs && t <= toTs;
  });

  // ---- KPIs ----
  const revenue = inRange.reduce((s, o) => s + o.total, 0);
  const itemsSold = inRange.reduce((s, o) => s + o.items.reduce((x, l) => x + l.qty, 0), 0);
  const avgOrderValue = inRange.length ? Math.round(revenue / inRange.length) : 0;

  // ---- daily series (fill gaps) ----
  const dailyMap = new Map<string, DayPoint>();
  const daily: DayPoint[] = [];
  for (let i = 0; i < days && i < 120; i++) {
    const d = new Date(fromTs + i * 86400000);
    const key = istKey(d);
    const p: DayPoint = { date: key, label: dayLabel(key), revenue: 0, orders: 0, items: 0 };
    dailyMap.set(key, p);
    daily.push(p);
  }
  for (const o of inRange) {
    const p = dailyMap.get(istKey(new Date(o.created_at)));
    if (p) { p.revenue += o.total; p.orders += 1; p.items += o.items.reduce((x, l) => x + l.qty, 0); }
  }

  // ---- per stall ----
  const stallById = new Map(stalls.map((s) => [s.id, s]));
  const perStall = new Map<number, { revenue: number; orders: number }>();
  for (const o of inRange) {
    for (const l of o.items) {
      const cur = perStall.get(l.stall_id) ?? { revenue: 0, orders: 0 };
      cur.revenue += l.price * l.qty;
      perStall.set(l.stall_id, cur);
    }
    const cur = perStall.get(o.items[0]?.stall_id ?? -1) ?? { revenue: 0, orders: 0 };
    cur.orders += 1;
    perStall.set(o.items[0]?.stall_id ?? -1, cur);
  }
  const byStall: StallShare[] = [...perStall.entries()]
    .filter(([id]) => stallById.has(id))
    .map(([id, v]) => ({
      stall: stallById.get(id)!.name,
      emoji: stallById.get(id)!.emoji ?? "🍽️",
      revenue: v.revenue,
      orders: v.orders,
      share: revenue ? Math.round((v.revenue / revenue) * 100) : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);

  // ---- per item ----
  const perItem = new Map<number, { qty: number; revenue: number }>();
  const itemById = new Map(items.map((i) => [i.id, i]));
  const stallNameById = new Map(stalls.map((s) => [s.id, s.name]));
  for (const o of inRange) {
    for (const l of o.items) {
      const cur = perItem.get(l.item_id) ?? { qty: 0, revenue: 0 };
      cur.qty += l.qty;
      cur.revenue += l.price * l.qty;
      perItem.set(l.item_id, cur);
    }
  }
  const allItemStats: ItemStat[] = [...perItem.entries()]
    .map(([id, v]) => ({
      name: itemById.get(id)?.name ?? "«removed»",
      stall: stallNameById.get(itemById.get(id)?.stall_id ?? -1) ?? "—",
      category: itemById.get(id)?.category ?? "—",
      qty: v.qty,
      revenue: v.revenue,
    }))
    .sort((a, b) => b.qty - a.qty);
  const topItems = allItemStats.slice(0, 10);
  const soldIds = new Set(perItem.keys());
  const availableStats = items.filter((i) => i.available);
  const slowItems: ItemStat[] = availableStats
    .filter((i) => soldIds.has(i.id))
    .map((i) => ({ name: i.name, stall: stallNameById.get(i.stall_id) ?? "—", category: i.category, qty: perItem.get(i.id)!.qty, revenue: perItem.get(i.id)!.revenue }))
    .sort((a, b) => a.qty - b.qty)
    .slice(0, 10);
  const zeroSold = availableStats
    .filter((i) => !soldIds.has(i.id))
    .map((i) => ({ name: i.name, stall: stallNameById.get(i.stall_id) ?? "—", price: i.price, category: i.category }))
    .slice(0, 15);

  // ---- per category ----
  const catMap = new Map<string, number>();
  for (const o of inRange) {
    for (const l of o.items) {
      catMap.set(l.category, (catMap.get(l.category) ?? 0) + l.price * l.qty);
    }
  }
  const byCategory: CategoryShare[] = [...catMap.entries()]
    .map(([category, r]) => ({ category, revenue: r, share: revenue ? Math.round((r / revenue) * 100) : 0 }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 10);

  // ---- hourly & weekday ----
  const hourly: HourPoint[] = Array.from({ length: 24 }, (_, hour) => ({ hour, revenue: 0, orders: 0 }));
  const wdLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const weekday: WeekdayPoint[] = wdLabels.map((label) => ({ label, revenue: 0, orders: 0 }));
  for (const o of inRange) {
    const d = new Date(o.created_at);
    const h = hourly[istHour(d)];
    if (h) { h.revenue += o.total; h.orders += 1; }
    const w = weekday[istWeekday(d)];
    if (w) { w.revenue += o.total; w.orders += 1; }
  }

  // ---- veg/egg/non-veg mix ----
  const typeRev = { veg: 0, egg: 0, nonveg: 0 };
  const typeById = new Map(items.map((i) => [i.id, (i as any).type ?? "veg"]));
  for (const o of inRange) {
    for (const l of o.items) {
      const t = (typeById.get(l.item_id) ?? "veg") as keyof typeof typeRev;
      if (t in typeRev) typeRev[t] += l.price * l.qty;
    }
  }
  const typeMix = [
    { label: "Veg", value: typeRev.veg },
    { label: "Egg", value: typeRev.egg },
    { label: "Non-Veg", value: typeRev.nonveg },
  ].filter((x) => x.value > 0);

  // ---- advice ----
  const advice: Advice[] = [];
  if (inRange.length === 0) {
    advice.push({ tone: "info", text: "No sales in this period yet — take a few orders and the insights will appear here." });
    return {
      range: { from: input.from, to: input.to, label: input.label, days },
      kpis: { revenue, orders: inRange.length, itemsSold, avgOrderValue },
      daily, byStall, byCategory, hourly, weekday, typeMix,
      topItems, slowItems, zeroSold, advice,
    };
  }

  if (topItems.length) {
    const names = topItems.slice(0, 3).map((t) => t.name).join(", ");
    advice.push({ tone: "good", text: `Best sellers: ${names}. Keep these at the very top of the menu board — and consider a small price test (+₹10) on the top two.` });
  }
  if (zeroSold.length) {
    advice.push({ tone: "warn", text: `${zeroSold.length} available item(s) sold zero in this period (e.g. ${zeroSold.slice(0, 4).map((z) => z.name).join(", ")}). Consider removing them, renaming, or bundling them with a best seller.` });
  } else if (slowItems.length) {
    advice.push({ tone: "info", text: `Slowest movers: ${slowItems.slice(0, 4).map((s) => s.name).join(", ")}. Try a combo offer (e.g. with a drink) before cutting them.` });
  }
  for (const s of byStall) {
    if (s.share > 0 && s.share < 10 && byStall.length > 2) {
      advice.push({ tone: "info", text: `${s.stall} makes only ${s.share}% of revenue. Review its menu mix — its best sellers should decide what stays.` });
      break;
    }
  }
  if (avgOrderValue && avgOrderValue < 130) {
    advice.push({ tone: "info", text: `Average order value is ₹${avgOrderValue}. Introduce combos (snack + drink, or chaat + pav) to push it past ₹150.` });
  } else if (avgOrderValue >= 130) {
    advice.push({ tone: "good", text: `Healthy average order value of ₹${avgOrderValue}. Keep offering combos — they are working.` });
  }
  const peak = hourly.reduce((m, h) => (h.orders > m.orders ? h : m), hourly[0]);
  if (peak && peak.orders > 0) {
    advice.push({ tone: "info", text: `Busiest hour: ${String(peak.hour).padStart(2, "0")}:00–${String((peak.hour + 1) % 24).padStart(2, "0")}:00. Schedule your strongest cook and one extra hand then.` });
  }
  const vegShare = typeMix.length ? Math.round((typeRev.veg / Math.max(1, revenue)) * 100) : 0;
  if (typeMix.length >= 2) {
    advice.push({ tone: "info", text: `Veg items drive ${vegShare}% of revenue. If non-veg is low, consider one more chicken/biryani option at Cart 3; if it is high, add veg specials to balance the mix.` });
  }

  return {
    range: { from: input.from, to: input.to, label: input.label, days },
    kpis: { revenue, orders: inRange.length, itemsSold, avgOrderValue },
    daily, byStall, byCategory, hourly, weekday, typeMix,
    topItems, slowItems, zeroSold, advice,
  };
}

/** IST 'today' as YYYY-MM-DD. */
export function istToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: IST_TZ });
}

export function istShiftDays(iso: string, delta: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}
