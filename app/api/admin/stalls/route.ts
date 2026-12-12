import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { readSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** POST /api/admin/stalls — add a stall/cart. */
export async function POST(req: Request) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Admin login required" }, { status: 401 });

  let body: { name?: string; tagline?: string; emoji?: string; active?: boolean; sort?: number };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }

  const name = (body.name ?? "").trim();
  if (name.length < 2 || name.length > 60) return NextResponse.json({ error: "Stall name must be 2-60 characters" }, { status: 400 });

  const db = getDb();
  const stall = await db.createStall({
    name,
    tagline: (body.tagline ?? "").trim().slice(0, 80) || null,
    emoji: (body.emoji ?? "🍽️").slice(0, 8) || "🍽️",
    active: body.active !== false,
    sort: Number(body.sort) || 99,
  });
  return NextResponse.json({ stall }, { status: 201 });
}
