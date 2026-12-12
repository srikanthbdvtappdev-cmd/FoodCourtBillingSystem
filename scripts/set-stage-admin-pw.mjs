/**
 * One-off deploy helper: set the admin password on the STAGED seed db
 * (never touches the local data/c3l.db). Prints the plaintext password once.
 * Usage: node scripts/set-stage-admin-pw.mjs <path-to-staged-db> [password] [authSecret]
 *   with password arg   → sets exactly that password (used on redeploys so
 *                         the credentials the owner has keep working)
 *   without             → generates a fresh strong one and prints it
 *   with authSecret arg → stamps a STABLE session-signing secret so admin
 *                         sessions survive redeploys/instance restarts;
 *                         without it any existing secret is wiped
 */
import { DatabaseSync } from "node:sqlite";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";

const file = process.argv[2];
const given = process.argv[3];
const authSecret = process.argv[4];
if (!file) {
  console.error("usage: node scripts/set-stage-admin-pw.mjs <db-file> [password]");
  process.exit(1);
}

let password = given;
if (!password) {
  // readable-but-strong: c3l- + 8 unambiguous chars
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  password = `c3l-${Array.from(crypto.randomBytes(8))
    .map((b) => alphabet[b % alphabet.length])
    .join("")}`;
}

const hash = bcrypt.hashSync(password, 10);
const db = new DatabaseSync(file);
const info = db
  .prepare("UPDATE admin_users SET password_hash = ? WHERE username = 'admin'")
  .run(hash);
if (authSecret) {
  // Stable secret: sessions issued before the redeploy stay valid.
  db.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('auth_secret', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(authSecret);
} else {
  // wipe any session secret so no local session carries over
  db.prepare("DELETE FROM settings WHERE key = 'auth_secret'").run();
}
db.close();

if (info.changes === 0) {
  console.error("no admin user found — password NOT set");
  process.exit(1);
}
console.log(password);
