import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { readSession } from "@/lib/auth";
import type { OrderLine, OrderSource, OrderStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

interface Body {
  items: { item_id: number; qty: number }[];
  customer?: string | null;
  note?: string | null;
  payment_method?: string | null;
  status?: "awaiting_payment" | "paid";
  source?: OrderSource;
}

/**
 * POST /api/orders — create an order (public: this is the counter/kiosk terminal).
 * Prices are ALWAYS recomputed server-side from the database, never trusted from the client.
 */
export async function POST(req: Request) {
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const lines = body.items ?? [];
  if (!Array.isArray(lines) || lines.length === 0) {
    return NextResponse.json({ error: "Order must contain at least one item" }, { status: 400 });
  }
  if (lines.length > 60) {
    return NextResponse.json({ error: "Too many lines in one order" }, { status: 400 });
  }

  const db = getDb();
  const stalls = await db.listStalls();
  const items = await db.listItems();
  const stallById = new Map(stalls.map((s) => [s.id, s]));
  const itemById = new Map(items.map((i) => [i.id, i]));

  const orderLines: OrderLine[] = [];
  for (const l of lines) {
    const item = itemById.get(Number(l.item_id));
    const qty = Math.max(1, Math.min(50, Number(l.qty) || 1));
    if (!item) return NextResponse.json({ error: `Unknown item ${l.item_id}` }, { status: 400 });
    if (!item.available) return NextResponse.json({ error: `${item.name} is currently unavailable` }, { status: 409 });
    const stall = stallById.get(item.stall_id);
    orderLines.push({
      item_id: item.id, name: item.name, price: item.price, qty,
      stall_id: item.stall_id, stall_name: stall?.name ?? "—", category: item.category,
    });
  }

  const total = orderLines.reduce((s, l) => s + l.price * l.qty, 0);
  const status: OrderStatus = body.status === "paid" ? "paid" : "awaiting_payment";
  const source: OrderSource =
    body.source === "voice" ? "voice" : body.source === "customer" ? "customer" : "counter";

  const order = await db.createOrder({
    items: orderLines, total, status,
    customer: body.customer ?? null, note: body.note ?? null,
    payment_method: body.payment_method ?? "upi",
    source,
  });

  return NextResponse.json({ order }, { status: 201 });
}

/** GET /api/orders?from&to&status&includeDemo — admin only (order history). */
export async function GET(req: Request) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Admin login required" }, { status: 401 });

  const url = new URL(req.url);
  const from = url.searchParams.get("from") ?? undefined;
  const to = url.searchParams.get("to") ?? undefined;
  const status = (url.searchParams.get("status") ?? undefined) as OrderStatus | undefined;
  const includeDemo = url.searchParams.get("includeDemo") === "true";
  const limit = Math.min(2000, Number(url.searchParams.get("limit") ?? 500));

  const db = getDb();
  const orders = await db.listOrders({
    from: from ? new Date(from).toISOString() : undefined,
    to: to ? new Date(new Date(to).getTime() + 86400000).toISOString() : undefined,
    status: ["awaiting_payment", "paid", "preparing", "completed", "cancelled"].includes(status as string) ? status : undefined,
    is_demo: includeDemo ? undefined : false,
  });
  return NextResponse.json({ orders: orders.slice(0, limit) });
}
