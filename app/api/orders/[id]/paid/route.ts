import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { orderCode } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * POST /api/orders/[id]/paid — counter flow: the owner taps “Payment received”
 * after checking the money arrived. Only allowed from awaiting_payment, so a
 * random visitor can’t mutate preparing/completed orders. Everything else
 * (cancel, prepare, complete) still requires the admin session.
 *
 * Optional body { method?: "upi" | "cash" } so phone orders paid with cash at
 * the counter print “Paid by CASH” (default stays UPI — the counter screens
 * don’t send a body).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let method = "upi";
  try {
    const body = await req.json();
    if (body?.method === "cash") method = "cash";
  } catch {
    /* no body — that's fine, the counter screens POST empty */
  }
  const db = getDb();
  const order = await db.getOrder(Number(id));
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  if (order.status !== "awaiting_payment") {
    return NextResponse.json({ error: `Order is already ${order.status}` }, { status: 409 });
  }
  const updated = await db.updateOrder(Number(id), {
    status: "paid",
    payment_method: method,
    upi_ref: "confirmed at counter",
  });
  if (!updated) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  const { access_code, ...safe } = updated;
  return NextResponse.json({ order: safe, code: orderCode(Number(id)) });
}
