import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { readSession } from "@/lib/auth";
import { computeReport, istToday, istShiftDays } from "@/lib/reports";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/reports?range=today|week|month|90d|all&from=YYYY-MM-DD&to=YYYY-MM-DD&includeDemo=true
 * Returns KPIs + chart series + popularity insights + restructuring advice.
 */
export async function GET(req: Request) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Admin login required" }, { status: 401 });

  const url = new URL(req.url);
  const range = url.searchParams.get("range") ?? "week";
  const includeDemo = url.searchParams.get("includeDemo") === "true";
  let from = url.searchParams.get("from") ?? undefined;
  let to = url.searchParams.get("to") ?? undefined;
  let label = "";

  const today = istToday();
  switch (range) {
    case "today": from = today; to = today; label = "Today"; break;
    case "week": from = istShiftDays(today, -6); to = today; label = "Last 7 days"; break;
    case "month": from = istShiftDays(today, -29); to = today; label = "Last 30 days"; break;
    case "90d": from = istShiftDays(today, -89); to = today; label = "Last 90 days"; break;
    case "all": from = "2000-01-01"; to = "2099-12-31"; label = "All time"; break;
    default:
      from = from ?? istShiftDays(today, -6);
      to = to ?? today;
      label = `${from} → ${to}`;
  }

  const db = getDb();
  const orders = await db.listOrders({ is_demo: includeDemo ? undefined : false });
  const stalls = await db.listStalls();
  const items = await db.listItems();

  const report = computeReport({
    orders, stalls,
    items: items.map((i) => ({ id: i.id, name: i.name, price: i.price, category: i.category, stall_id: i.stall_id, available: i.available, type: i.type })),
    from: from!, to: to!, label: label || `${from} → ${to}`,
  });

  return NextResponse.json(report);
}
