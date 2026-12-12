import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { getDb } from "./db";

/**
 * Admin authentication: bcrypt password + HMAC-signed session cookie.
 * Works identically on SQLite demo mode and Supabase (admin_users table).
 *
 * Default seeded credentials: admin / admin123  (change in Admin → Settings).
 */

export const ADMIN_COOKIE = "c3l_admin";
const SESSION_HOURS = 12;

function hmac(payload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

async function authSecret(): Promise<string> {
  const db = getDb();
  const settings = db.mode === "sqlite"
    ? await Promise.resolve(db.getSettings())
    : await db.getSettings();
  if (settings.auth_secret) return settings.auth_secret;
  const fresh = crypto.randomBytes(32).toString("hex");
  await (db.mode === "sqlite"
    ? Promise.resolve((db as any).setSetting("auth_secret", fresh))
    : db.setSetting("auth_secret", fresh));
  return fresh;
}

export interface AdminSession { id: number; username: string }

export async function verifyLogin(username: string, password: string): Promise<AdminSession | null> {
  const db = getDb();
  const admin = db.mode === "sqlite"
    ? await Promise.resolve(db.getAdminByUsername(username))
    : await db.getAdminByUsername(username);
  if (!admin) return null;
  const ok = await bcrypt.compare(password, admin.password_hash);
  if (!ok) return null;
  return { id: admin.id, username: admin.username };
}

export async function issueSession(session: AdminSession): Promise<string> {
  const payload = JSON.stringify({
    id: session.id, u: session.username,
    exp: Date.now() + SESSION_HOURS * 3600 * 1000,
  });
  const body = Buffer.from(payload).toString("base64url");
  const sig = hmac(body, await authSecret());
  return `${body}.${sig}`;
}

/** Returns the session if the cookie is valid and unexpired. */
export async function readSession(): Promise<AdminSession | null> {
  const jar = await cookies();
  const raw = jar.get(ADMIN_COOKIE)?.value;
  if (!raw) return null;
  const [body, sig] = raw.split(".");
  if (!body || !sig) return null;
  if (hmac(body, await authSecret()) !== sig) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString());
    if (!data.exp || data.exp < Date.now()) return null;
    return { id: data.id, username: data.u };
  } catch {
    return null;
  }
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function comparePassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

/** Guard helper for admin API routes. Returns null when authorized, else a Response. */
export async function requireAdmin(): Promise<AdminSession | null> {
  return readSession();
}
