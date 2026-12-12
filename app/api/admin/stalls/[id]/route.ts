import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { readSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** PUT /api/admin/stalls/[id] — rename/edit a stall. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Admin login required" }, { status: 401 });
  const { id } = await params;

  let body: { name?: string; tagline?: string; emoji?: string; active?: boolean; sort?: number };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }

  const name = (body.name ?? "").trim();
  if (name.length < 2 || name.length > 60) return NextResponse.json({ error: "Stall name must be 2-60 characters" }, { status: 400 });

  const db = getDb();
  const stall = await db.updateStall(Number(id), {
    name,
    tagline: (body.tagline ?? "").trim().slice(0, 80) || null,
    emoji: (body.emoji ?? "🍽️").slice(0, 8) || "🍽️",
    active: body.active !== false,
    sort: Number(body.sort) || 0,
  });
  if (!stall) return NextResponse.json({ error: "Stall not found" }, { status: 404 });
  return NextResponse.json({ stall });
}

/** DELETE /api/admin/stalls/[id] — removes the stall AND its items (cascade). */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Admin login required" }, { status: 401 });
  const { id } = await params;

  const db = getDb();
  const ok = await db.deleteStall(Number(id));
  if (!ok) return NextResponse.json({ error: "Stall not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
