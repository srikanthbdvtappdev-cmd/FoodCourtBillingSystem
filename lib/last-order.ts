/**
 * "Repeat last order" — remembers the most recent completed order in
 * localStorage so the counter can re-take it in ONE tap (speed feature).
 */

export interface LastOrderLine {
  item_id: number;
  name: string;
  qty: number;
  price: number;
}

export interface LastOrder {
  code: string; // "#0042"
  total: number;
  at: string; // ISO
  lines: LastOrderLine[];
}

const KEY = "c3l_last_order_v1";

export function saveLastOrder(o: LastOrder): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(o));
    window.dispatchEvent(new Event("c3l-last-order"));
  } catch {
    /* private mode / quota — ignore */
  }
}

export function loadLastOrder(): LastOrder | null {
  try {
    const v = localStorage.getItem(KEY);
    if (!v) return null;
    const o = JSON.parse(v) as LastOrder;
    return o && Array.isArray(o.lines) && o.lines.length ? o : null;
  } catch {
    return null;
  }
}
