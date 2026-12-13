/**
 * Copy the OWNER-ONLY master password bcrypt hash from one database to another.
 *
 * Used by the deploy pipeline when the master password PLAINTEXT is not
 * available (e.g. the sandbox with .zcode-site/master-password.txt was
 * recycled): the hash is the source of truth, and stamping the SAME hash into
 * the fresh seed keeps the owner's master password working across deploys —
 * exactly like the shared-admin-password preserve flow, but hash-to-hash.
 *
 * Usage: node scripts/copy-master-hash.mjs <from-db> <to-db>
 * Exits 1 (without touching <to-db>) if <from-db> has no master hash.
 */
import { DatabaseSync } from "node:sqlite";

const [, , fromFile, toFile] = process.argv;
if (!fromFile || !toFile) {
  console.error("usage: node scripts/copy-master-hash.mjs <from-db> <to-db>");
  process.exit(1);
}

const from = new DatabaseSync(fromFile, { readOnly: true });
const row = from.prepare("SELECT value FROM settings WHERE key = 'master_password_hash'").get();
from.close();

if (!row || typeof row.value !== "string" || !row.value.startsWith("$2")) {
  console.error(`no master_password_hash in ${fromFile} — refusing to deploy without one`);
  process.exit(1);
}

const to = new DatabaseSync(toFile);
to.prepare(
  "INSERT INTO settings (key, value, updated_at) VALUES ('master_password_hash', ?, datetime('now')) " +
  "ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
).run(row.value);
to.close();

console.log(`master password hash copied (${row.value.slice(0, 7)}…, ${row.value.length} chars)`);
