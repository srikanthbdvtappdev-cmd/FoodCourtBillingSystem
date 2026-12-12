import { getDb } from "@/lib/db";
import { readSession } from "@/lib/auth";
import { orderCode } from "@/lib/types";

export const dynamic = "force-dynamic";

function csvCell(v: unknown): string {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** GET /api/admin/export.csv?from=YYYY-MM-DD&to=YYYY-MM-DD&includeDemo=true — order history CSV. */
export async function GET(req: Request) {
  const session = await readSession();
  if (!session) return new Response("Admin login required", { status: 401 });

  const url = new URL(req.url);
  const from = url.searchParams.get("from") ?? undefined;
  const to = url.searchParams.get("to") ?? undefined;
  const includeDemo = url.searchParams.get("includeDemo") === "true";

  const db = getDb();
  const orders = await db.listOrders({
    from: from ? new Date(from + "T00:00:00+05:30").toISOString() : undefined,
    to: to ? new Date(to + "T23:59:59+05:30").toISOString() : undefined,
    is_demo: includeDemo ? undefined : false,
  });

  const header = ["Code", "Date (IST)", "Status", "Total (INR)", "Payment", "Demo", "Items"];
  const rows = orders.map((o) => [
    orderCode(o.id),
    new Date(o.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }),
    o.status,
    o.total,
    o.payment_method ?? "upi",
    o.is_demo ? "yes" : "no",
    o.items.map((l) => `${l.qty}x ${l.name} (${l.stall_name})`).join("; "),
  ]);

  const csv = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
  return new Response("\uFEFF" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="c3l-orders-${from ?? "all"}_${to ?? "now"}.csv"`,
    },
  });
}
