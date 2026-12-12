import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { readSession } from "@/lib/auth";
import type { FoodType } from "@/lib/menu-data";

export const dynamic = "force-dynamic";

/** GET /api/admin/items — ALL items (incl. unavailable) joined with stall names, plus stalls list. */
export async function GET() {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Admin login required" }, { status: 401 });
  const db = getDb();
  const stalls = await db.listStalls();
  const items = await db.listItems();
  const stallById = new Map(stalls.map((s) => [s.id, s]));
  return NextResponse.json({
    stalls,
    items: items.map((i) => ({
      ...i,
      stall_name: stallById.get(i.stall_id)?.name ?? "—",
    })),
  });
}

interface Body {
  stall_id?: number; name?: string; price?: number;
  category?: string; type?: FoodType; available?: boolean; sort?: number;
}

/** POST /api/admin/items — create a menu item. */
export async function POST(req: Request) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Admin login required" }, { status: 401 });

  let body: Body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }

  const stall_id = Number(body.stall_id);
  const name = (body.name ?? "").trim();
  const price = Number(body.price);
  if (!Number.isInteger(stall_id) || stall_id <= 0) return NextResponse.json({ error: "Choose a stall" }, { status: 400 });
  if (name.length < 2 || name.length > 80) return NextResponse.json({ error: "Item name must be 2-80 characters" }, { status: 400 });
  if (!Number.isFinite(price) || price < 0 || price > 100000) return NextResponse.json({ error: "Invalid price" }, { status: 400 });
  const type = (["veg", "egg", "nonveg"].includes(body.type as string) ? body.type : "veg") as FoodType;

  const db = getDb();
  const item = await db.createItem({
    stall_id, name, price: Math.round(price),
    category: (body.category ?? "General").trim().slice(0, 40) || "General",
    type, available: body.available !== false, sort: Number(body.sort) || 0,
  });
  return NextResponse.json({ item }, { status: 201 });
}
