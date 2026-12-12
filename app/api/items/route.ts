import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

/** GET /api/items?q=&stall_id=&type= — public menu search (server-side). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
  const stallId = url.searchParams.get("stall_id");
  const type = url.searchParams.get("type");

  const db = getDb();
  const stalls = await db.listStalls();
  const items = await db.listItems(false);
  const stallById = new Map(stalls.map((s) => [s.id, s]));

  const view = items
    .map((i) => ({ ...i, stall_name: stallById.get(i.stall_id)?.name ?? "—", stall_emoji: stallById.get(i.stall_id)?.emoji ?? null }))
    .filter((i) => {
      if (stallId && i.stall_id !== Number(stallId)) return false;
      if (type && ["veg", "egg", "nonveg"].includes(type) && i.type !== type) return false;
      if (q) {
        const hay = `${i.name} ${i.category} ${stallById.get(i.stall_id)?.name ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

  return NextResponse.json({ items: view, count: view.length });
}
