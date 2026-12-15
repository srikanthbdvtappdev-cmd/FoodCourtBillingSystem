import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { readSession } from "@/lib/auth";
import type { OrderStatus } from "@/lib/types";
import { orderCode } from "@/lib/types";

export const dynamic = "force-dynamic";

/** GET /api/orders/[id] — public (customer receipt lookup by order id). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const order = await db.getOrder(Number(id));
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  const { access_code, ...safe } = order;
  return NextResponse.json({ order: safe, code: orderCode(order.id) });
}

/** PATCH /api/orders/[id] — admin: advance status / record payment. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Admin login required" }, { status: 401 });

  const { id } = await params;
  let body: { status?: OrderStatus; upi_ref?: string | null };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const valid: OrderStatus[] = ["awaiting_payment", "paid", "preparing", "completed", "cancelled"];
  if (body.status && !valid.includes(body.status)) {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }
  const db = getDb();
  const order = await db.updateOrder(Number(id), {
    status: body.status,
    upi_ref: body.upi_ref,
    payment_method: body.status === "paid" ? "upi" : undefined,
  });
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  const { access_code, ...safe } = order;
  return NextResponse.json({ order: safe, code: orderCode(order.id) });
}
