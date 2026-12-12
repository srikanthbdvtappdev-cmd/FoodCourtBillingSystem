import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { orderCode } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * POST /api/orders/[id]/paid — counter flow: the owner taps “Payment received”
 * after checking the money arrived. Only allowed from awaiting_payment, so a
 * random visitor can’t mutate preparing/completed orders. Everything else
 * (cancel, prepare, complete) still requires the admin session.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const order = await db.getOrder(Number(id));
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  if (order.status !== "awaiting_payment") {
    return NextResponse.json({ error: `Order is already ${order.status}` }, { status: 409 });
  }
  const updated = await db.updateOrder(Number(id), {
    status: "paid",
    payment_method: "upi",
    upi_ref: "confirmed at counter",
  });
  return NextResponse.json({ order: updated, code: orderCode(Number(id)) });
}
