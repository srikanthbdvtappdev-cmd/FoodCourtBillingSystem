import type { CreateOrderInput, MenuItemView, OrderLine } from "./types";

/**
 * Demo sales generator — creates realistic back-dated order history so the
 * owner can preview reports and insights immediately. Orders are flagged
 * is_demo=1 and can be purged from Admin → Insights.
 *
 * All timestamps are built as IST (Asia/Kolkata) wall-clock instants so the
 * hourly/weekday charts bucket correctly regardless of server timezone.
 */

/** Deterministic PRNG so reports look stable across regenerations. */
function mulberry32(seed: number) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Popularity bucket per item (stable by name hash):
 *   ~14% zero-sellers, ~34% slow, ~34% mid, ~18% stars —
 * enough spread for the insights panel to look real.
 */
function popularityWeight(itemName: string): number {
  const h = hash(itemName) % 100;
  const h2 = hash(itemName + "w") % 100;
  if (h < 14) return 0;                       // zero sellers
  if (h < 48) return 0.3 + (h2 % 12) / 10;    // slow: 0.3–1.4
  if (h < 82) return 2.5 + (h2 % 25) / 10;    // mid: 2.5–4.9
  return 8 + (h2 % 40) / 10;                  // stars: 8–11.9
}

// IST hour -> relative order density for a food court (lunch + dinner peaks)
const HOUR_WEIGHTS = [
  0, 0, 0, 0, 0, 0.5, 1, 1.5, 2, 3, 4, 6, 9, 9, 7, 4, 3, 3.5, 5, 7, 8, 6, 3, 1,
];

const IST = "Asia/Kolkata";
const IST_OFFSET_MS = 5.5 * 3600 * 1000;

function istToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: IST });
}
function istDateShift(iso: string, delta: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}
function istNowHour(): number {
  return parseInt(new Date().toLocaleString("en-GB", { timeZone: IST, hour: "2-digit", hour12: false }), 10) % 24;
}
/** UTC instant of an IST wall-clock date+time. */
function istTimestamp(dayIso: string, hour: number, minute: number, sec: number): string {
  const [Y, M, D] = dayIso.split("-").map(Number);
  return new Date(Date.UTC(Y, M - 1, D) + (hour * 3600 + minute * 60 + sec) * 1000 - IST_OFFSET_MS).toISOString();
}

export function generateDemoOrders(items: MenuItemView[], days = 60): CreateOrderInput[] {
  const rng = mulberry32(20261210);
  const out: CreateOrderInput[] = [];
  const usable = items.filter((i) => i.available);
  const weights = usable.map((i) => popularityWeight(i.name));
  const weightSum = weights.reduce((a, b) => a + b, 0) || 1;

  const pickWeighted = (): MenuItemView => {
    let r = rng() * weightSum;
    for (let i = 0; i < usable.length; i++) {
      r -= weights[i];
      if (r <= 0) return usable[i];
    }
    return usable[usable.length - 1];
  };

  // hour CDF
  const hourCdf: number[] = [];
  let acc = 0;
  for (const w of HOUR_WEIGHTS) { acc += w; hourCdf.push(acc); }
  const pickHour = (): number => {
    const r = rng() * acc;
    for (let h = 0; h < 24; h++) if (r <= hourCdf[h]) return h;
    return 19;
  };

  const todayIst = istToday();
  const nowHour = istNowHour();

  for (let d = days - 1; d >= 0; d--) {
    const dayIso = istDateShift(todayIst, -d);
    const isWeekend = [0, 6].includes(new Date(dayIso + "T12:00:00Z").getUTCDay());
    const base = 9 + Math.floor(rng() * 10);
    const orderCount = Math.round(base * (isWeekend ? 1.45 : 1));
    for (let n = 0; n < orderCount; n++) {
      const hour = pickHour();
      // today: don't create demo orders "in the future"
      if (d === 0 && hour > nowHour) continue;

      const lineCount = 1 + (rng() < 0.55 ? 1 : 0) + (rng() < 0.25 ? 1 : 0) + (rng() < 0.08 ? 1 : 0);
      const lines: OrderLine[] = [];
      const usedIds = new Set<number>();
      for (let li = 0; li < lineCount; li++) {
        let it = pickWeighted();
        let guard = 0;
        while (usedIds.has(it.id) && guard++ < 8) it = pickWeighted();
        if (usedIds.has(it.id)) continue;
        usedIds.add(it.id);
        const qty = rng() < 0.78 ? 1 : rng() < 0.9 ? 2 : 3;
        lines.push({
          item_id: it.id, name: it.name, price: it.price, qty,
          stall_id: it.stall_id, stall_name: it.stall_name, category: it.category,
        });
      }
      if (!lines.length) continue;
      const total = lines.reduce((s, l) => s + l.price * l.qty, 0);
      out.push({
        items: lines, total, status: "completed", payment_method: "upi",
        is_demo: true,
        created_at: istTimestamp(dayIso, hour, Math.floor(rng() * 60), Math.floor(rng() * 60)),
      });
    }
  }
  return out;
}
