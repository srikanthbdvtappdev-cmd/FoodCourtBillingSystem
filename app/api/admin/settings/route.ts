import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { readSession, hashPassword, comparePassword, isMasterPassword } from "@/lib/auth";
import { DEFAULT_SETTINGS } from "@/lib/menu-data";

export const dynamic = "force-dynamic";

const PUBLIC_KEYS = ["hotel_name", "upi_id", "upi_payee_name", "currency"];

/** GET /api/admin/settings — full settings for the admin panel. */
export async function GET() {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Admin login required" }, { status: 401 });
  const db = getDb();
  const all = await db.getSettings();
  return NextResponse.json({
    settings: {
      hotel_name: all.hotel_name ?? DEFAULT_SETTINGS.hotel_name,
      upi_id: all.upi_id ?? DEFAULT_SETTINGS.upi_id,
      upi_payee_name: all.upi_payee_name ?? DEFAULT_SETTINGS.upi_payee_name,
      currency: all.currency ?? "INR",
    },
    auth_secret_configured: !!all.auth_secret,
  });
}

/** PUT /api/admin/settings — update public settings and/or change admin password. */
export async function PUT(req: Request) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Admin login required" }, { status: 401 });

  let body: {
    hotel_name?: string; upi_id?: string; upi_payee_name?: string;
    current_password?: string; new_password?: string;
  };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }

  const db = getDb();

  if (body.hotel_name !== undefined || body.upi_id !== undefined || body.upi_payee_name !== undefined) {
    if (body.hotel_name !== undefined) {
      const v = body.hotel_name.trim().slice(0, 60);
      if (v.length < 2) return NextResponse.json({ error: "Hotel name too short" }, { status: 400 });
      await db.setSetting("hotel_name", v);
    }
    if (body.upi_id !== undefined) {
      const v = body.upi_id.trim().slice(0, 60);
      if (!/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(v)) {
        return NextResponse.json({ error: "UPI ID must look like name@bank (e.g. c3lfoodcourt@okicici)" }, { status: 400 });
      }
      await db.setSetting("upi_id", v);
    }
    if (body.upi_payee_name !== undefined) {
      await db.setSetting("upi_payee_name", body.upi_payee_name.trim().slice(0, 30) || "C3L Food Court");
    }
  }

  if (body.new_password) {
    const newPw = body.new_password;
    if (newPw.length < 6) return NextResponse.json({ error: "New password must be at least 6 characters" }, { status: 400 });
    if (!body.current_password) {
      return NextResponse.json({ error: "Enter your current password to set a new one" }, { status: 400 });
    }
    const admin = await db.getAdminByUsername(session.username);
    if (!admin) return NextResponse.json({ error: "Admin account missing" }, { status: 500 });
    // the shared admin password OR the owner-only master password both
    // authorize setting a new shared password (master = lockout recovery)
    const okStaff = await comparePassword(body.current_password, admin.password_hash);
    const okMaster = await isMasterPassword(body.current_password);
    if (!okStaff && !okMaster) {
      return NextResponse.json({ error: "Current password is incorrect" }, { status: 403 });
    }
    if (body.current_password === newPw && !okMaster) {
      return NextResponse.json({ error: "New password must be different from the current one" }, { status: 400 });
    }
    await db.updateAdminPassword(admin.id, await hashPassword(newPw));
  }

  const all = await db.getSettings();
  return NextResponse.json({
    ok: true,
    settings: Object.fromEntries(PUBLIC_KEYS.map((k) => [k, all[k] ?? DEFAULT_SETTINGS[k] ?? ""])),
  });
}
