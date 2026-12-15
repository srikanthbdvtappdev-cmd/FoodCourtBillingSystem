"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { inr, orderCode } from "@/lib/types";

/**
 * Separate bill per counter — shared by BOTH ordering screens:
 *   - /voice  (staff counter voice ordering, VoiceOrder.tsx)
 *   - /       (customer self-ordering screen, OrderScreen.tsx)
 * The order splits into one bill per stall (so each counter gets its own
 * slip) plus a customer copy with the grand total.
 */

/** One line of a placed order as returned by the API. */
export interface BillLine {
  item_id: number;
  name: string;
  qty: number;
  price: number;
  stall_name: string;
}

/** One group of a placed order — everything one counter (stall) makes. */
export interface CounterBill {
  stall: string;
  lines: BillLine[];
  subtotal: number;
}

/** colour cycling for counter-bill cards, so counters tell slips apart at a glance */
export const BILL_BARS = [
  "from-rose-500 to-orange-400",
  "from-amber-500 to-yellow-400",
  "from-sky-500 to-indigo-400",
  "from-emerald-500 to-teal-400",
  "from-fuchsia-500 to-purple-400",
];

/** The minimum an order needs to be printable as counter bills. */
export interface BillableOrder {
  id: number;
  total: number;
  items: BillLine[];
  created_at: string;
  payment_method: string | null;
  customer?: string | null;
  note?: string | null;
  /** Stall-shared calling number — printed BIG on every slip. */
  token?: number | null;
}

/** Group order lines by stall, keeping the order items were said in. */
export function groupCounterBills(items: BillLine[] | null | undefined): CounterBill[] {
  if (!items) return [];
  const map = new Map<string, BillLine[]>();
  for (const l of items) {
    const arr = map.get(l.stall_name);
    if (arr) arr.push(l);
    else map.set(l.stall_name, [l]);
  }
  return [...map.entries()].map(([stall, lines]) => ({
    stall,
    lines,
    subtotal: lines.reduce((s, l) => s + l.price * l.qty, 0),
  }));
}

/**
 * One printable slip: a counter bill (stall set) or the customer copy
 * (stall = null). Rendered inside the hidden #print-bills strip, which the
 * printer sees as a 72mm thermal roll — see globals.css.
 */
export function BillSlip(props: {
  hotel: string;
  code: string;
  title: string;
  stall: string | null;
  dateStr: string;
  lines: BillLine[];
  subtotal: number;
  orderTotal: number;
  method: string | null;
  customer?: string | null;
  note?: string | null;
  token?: number | null;
}) {
  return (
    <div className="pb">
      <div className="pb-c pb-b">{props.hotel}</div>
      <div className="pb-c">{props.code} · {props.title}</div>
      {props.token != null ? (
        <div className="pb-token">TOKEN&nbsp;{props.token}</div>
      ) : null}
      <div className="pb-c pb-b">{props.stall ? `COUNTER: ${props.stall}` : "CUSTOMER COPY"}</div>
      <div className="pb-c">{props.dateStr}</div>
      {props.customer || props.note ? <div className="pb-hr" /> : null}
      {props.customer ? <div className="pb-note">For: {props.customer}</div> : null}
      {props.note ? <div className="pb-note">Note: {props.note}</div> : null}
      <div className="pb-hr" />
      {props.lines.map((l, i) => (
        <div key={i} className="pb-row">
          <span>{l.qty} × {l.name}</span>
          <span>{inr(l.qty * l.price)}</span>
        </div>
      ))}
      <div className="pb-hr" />
      <div className="pb-row pb-b">
        <span>{props.stall ? "COUNTER TOTAL" : "TOTAL"}</span>
        <span>{inr(props.subtotal)}</span>
      </div>
      {props.stall ? <div className="pb-note">Share of {inr(props.orderTotal)} · full order {props.code}</div> : null}
      <div className="pb-note">Paid by {props.method === "cash" ? "CASH" : "UPI"}</div>
      <div className="pb-hr" />
      <div className="pb-c pb-note">Thank you! Visit again</div>
    </div>
  );
}

/**
 * Counter-bill printing state + the hidden print strip.
 *
 * Usage:  const { counterBills, printBills, portal } = useCounterBillPrint(order, hotelName);
 *         ... render {portal} anywhere in the tree (it portals to <body>).
 *
 * printBills(target) with target = a counter index, "customer", or "all".
 * The slips stay mounted until the browser CONFIRMS the print dialog closed
 * (afterprint) — tearing them down on a short timer blanks the print sheet
 * on iPad Safari, where window.print() returns before the sheet snapshots
 * the page.
 */
export function useCounterBillPrint(order: BillableOrder | null, hotelName: string) {
  const [mounted, setMounted] = useState(false);
  const [printSel, setPrintSel] = useState<"all" | "customer" | number | null>(null);

  const counterBills = useMemo(() => groupCounterBills(order?.items), [order]);

  useEffect(() => { setMounted(true); }, []);

  const printBills = (target: "all" | "customer" | number) => {
    document.body.classList.add("printing-bills");
    setPrintSel(target);
  };

  useEffect(() => {
    if (printSel === null) return;
    let done = false;
    let fallback: ReturnType<typeof setTimeout> | 0 = 0;
    const cleanup = () => {
      if (done) return;
      done = true;
      document.body.classList.remove("printing-bills");
      window.removeEventListener("afterprint", cleanup);
      clearTimeout(fallback);
      setPrintSel(null);
    };
    // two frames so the strip is laid out before the print dialog opens
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        const t0 = performance.now();
        window.print();
        if (performance.now() - t0 > 300) {
          // print() blocked until the dialog was closed (desktop Chrome /
          // Edge / Firefox) — safe to take the strip down right away
          cleanup();
        } else {
          // non-blocking print (iPad / iOS Safari): the sheet snapshots the
          // page a moment after print() returns, so keep the class + slips
          // in place until afterprint fires. Long fallback for browsers
          // that never fire it.
          fallback = setTimeout(cleanup, 60_000);
        }
      });
    });
    window.addEventListener("afterprint", cleanup);
    return () => {
      done = true;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      clearTimeout(fallback);
      window.removeEventListener("afterprint", cleanup);
    };
  }, [printSel]);

  // which slips go into the print strip for the current selection:
  // one counter bill (index), the customer copy, or all of them
  const printSlips: { key: string; title: string; stall: string | null; lines: BillLine[]; subtotal: number }[] = [];
  if (order && printSel !== null) {
    if (printSel === "all" || printSel === "customer") {
      if (printSel === "all") {
        counterBills.forEach((b, i) =>
          printSlips.push({ key: `b-${b.stall}`, title: `Bill ${i + 1} of ${counterBills.length}`, stall: b.stall, lines: b.lines, subtotal: b.subtotal }));
      }
      printSlips.push({ key: "customer", title: "Customer copy", stall: null, lines: order.items, subtotal: order.total });
    } else if (counterBills[printSel]) {
      const b = counterBills[printSel];
      printSlips.push({ key: `b-${b.stall}`, title: `Bill ${printSel + 1} of ${counterBills.length}`, stall: b.stall, lines: b.lines, subtotal: b.subtotal });
    }
  }

  // hidden print strip — thermal-style slips the printer sees. Rendered via
  // a portal so it is a direct child of <body> and the printing-bills CSS
  // can hide the whole app around it.
  const portal = mounted && order
    ? createPortal(
        <div id="print-bills">
          {printSlips.map((s) => (
            <BillSlip
              key={s.key}
              hotel={hotelName}
              code={orderCode(order.id)}
              title={s.title}
              stall={s.stall}
              dateStr={new Date(order.created_at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}
              lines={s.lines}
              subtotal={s.subtotal}
              orderTotal={order.total}
              method={order.payment_method}
              customer={order.customer ?? null}
              note={order.note ?? null}
              token={order.token ?? null}
            />
          ))}
        </div>,
        document.body
      )
    : null;

  return { counterBills, printBills, portal };
}
