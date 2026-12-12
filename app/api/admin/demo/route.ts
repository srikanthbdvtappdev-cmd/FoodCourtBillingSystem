import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { readSession } from "@/lib/auth";
import { generateDemoOrders } from "@/lib/demo";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/demo — generate ~60 days of realistic demo sales so the owner
 * can preview reports/insights instantly. All demo orders are flagged is_demo=1.
 */
export async function POST() {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Admin login required" }, { status: 401 });

  const db = getDb();
  // need items joined with stall names for the snapshot
  const stalls = await db.listStalls();
  const items = await db.listItems(false);
  const stallById = new Map(stalls.map((s) => [s.id, s]));
  const itemsView = items.map((i) => ({
    ...i, stall_name: stallById.get(i.stall_id)?.name ?? "—", stall_emoji: null,
  })) as any[];

  const inputs = generateDemoOrders(itemsView, 60);
  let created = 0;
  const batchSize = 40;
  for (let i = 0; i < inputs.length; i += batchSize) {
    const batch = inputs.slice(i, i + batchSize);
    for (const input of batch) {
      await db.createOrder(input);
      created++;
    }
  }
  return NextResponse.json({ ok: true, created });
}

/** DELETE /api/admin/demo — purge all demo orders. */
export async function DELETE() {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Admin login required" }, { status: 401 });
  const db = getDb();
  const removed = await db.deleteDemoOrders();
  return NextResponse.json({ ok: true, removed });
}
