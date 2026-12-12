/**
 * Set the owner-only MASTER password on a database.
 *
 * The master password signs into the admin account no matter what the shared
 * admin password is (staff can change that one in Settings; the master is
 * unaffected). Its bcrypt hash lives in settings under master_password_hash —
 * it is never returned by any API and cannot be changed from the UI, only
 * by running this script (deploy pipeline or the owner on the shop machine).
 *
 * Usage:
 *   node scripts/set-master-password.mjs <db-file> <password>   set
 *   node scripts/set-master-password.mjs <db-file> --clear      remove
 *
 * Prints a short confirmation; never prints the password.
 */
import { DatabaseSync } from "node:sqlite";
import bcrypt from "bcryptjs";

const file = process.argv[2];
const password = process.argv[3];
if (!file || !password) {
  console.error("usage: node scripts/set-master-password.mjs <db-file> <password | --clear>");
  process.exit(1);
}

const db = new DatabaseSync(file);
if (password === "--clear") {
  db.prepare("DELETE FROM settings WHERE key = 'master_password_hash'").run();
  console.log("master password cleared");
} else {
  if (password.length < 8) {
    console.error("master password must be at least 8 characters");
    db.close();
    process.exit(1);
  }
  const hash = bcrypt.hashSync(password, 10);
  db.prepare(
    "INSERT INTO settings (key, value, updated_at) VALUES ('master_password_hash', ?, datetime('now')) " +
    "ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
  ).run(hash);
  console.log("master password set (hash stored in settings.master_password_hash)");
}
db.close();
