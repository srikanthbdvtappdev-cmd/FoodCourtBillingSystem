import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** GET /api/auth/me → { username } or 401. */
export async function GET() {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  return NextResponse.json({ username: session.username });
}
