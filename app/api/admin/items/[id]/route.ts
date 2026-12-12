import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { readSession } from "@/lib/auth";
import type { FoodType } from "@/lib/menu-data";

export const dynamic = "force-dynamic";

type Patch = {
  stall_id?: number; name?: string; price?: number;
  category?: string; type?: FoodType; available?: boolean; sort?: number;
};

/** PUT /api/admin/items/[id] — full edit of an item. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Admin login required" }, { status: 401 });
  const { id } = await params;

  let body: Patch;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }

  const name = (body.name ?? "").trim();
  const price = Number(body.price);
  if (name.length < 2 || name.length > 80) return NextResponse.json({ error: "Item name must be 2-80 characters" }, { status: 400 });
  if (!Number.isFinite(price) || price < 0 || price > 100000) return NextResponse.json({ error: "Invalid price" }, { status: 400 });
  if (!Number.isInteger(Number(body.stall_id))) return NextResponse.json({ error: "Choose a stall" }, { status: 400 });
  const type = (["veg", "egg", "nonveg"].includes(body.type as string) ? body.type : "veg") as FoodType;

  const db = getDb();
  const item = await db.updateItem(Number(id), {
    stall_id: Number(body.stall_id), name, price: Math.round(price),
    category: (body.category ?? "General").trim().slice(0, 40) || "General",
    type, available: body.available !== false, sort: Number(body.sort) || 0,
  });
  if (!item) return NextResponse.json({ error: "Item not found" }, { status: 404 });
  return NextResponse.json({ item });
}

/** PATCH /api/admin/items/[id] — quick toggle (availability) or partial edit. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Admin login required" }, { status: 401 });
  const { id } = await params;

  let body: { available?: boolean; price?: number };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }

  const db = getDb();
  const patch: Patch = {};
  if (typeof body.available === "boolean") patch.available = body.available;
  if (body.price !== undefined && Number.isFinite(Number(body.price)) && Number(body.price) >= 0) {
    patch.price = Math.round(Number(body.price));
  }
  const item = await db.updateItem(Number(id), patch);
  if (!item) return NextResponse.json({ error: "Item not found" }, { status: 404 });
  return NextResponse.json({ item });
}

/** DELETE /api/admin/items/[id] */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Admin login required" }, { status: 401 });
  const { id } = await params;

  const db = getDb();
  const ok = await db.deleteItem(Number(id));
  if (!ok) return NextResponse.json({ error: "Item not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
