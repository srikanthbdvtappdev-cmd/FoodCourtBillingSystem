import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { readSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/password-hash — the CURRENT bcrypt hash of the signed-in
 * admin's password.
 *
 * Not used by the UI: it exists so `scripts/redeploy-site.sh` can preserve a
 * password the owner changed in Admin → Settings. Deploying reseeds the
 * database from the packaged copy, which would silently revert that change —
 * so right before a deploy this endpoint is queried (with a session minted
 * from the stable signing secret, or a login with the last known password)
 * and the returned hash is stamped back into the fresh seed. bcrypt hash
 * only, never the plaintext; admin session required.
 */
export async function GET() {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Admin login required" }, { status: 401 });

  const db = getDb();
  const admin = await db.getAdminByUsername(session.username);
  if (!admin) return NextResponse.json({ error: "Admin account missing" }, { status: 404 });

  return NextResponse.json({ username: admin.username, password_hash: admin.password_hash });
}
