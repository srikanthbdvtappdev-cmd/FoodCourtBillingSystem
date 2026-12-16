/**
 * Set the owner-only MASTER password on a database.
 *
 * The master password signs into the admin account no matter what the shared
 * admin password is (staff can change that one in Settings; the master is
 * unaffected). Its bcrypt hash lives in settings under master_password_hash —
 * it is never returned by any API and cannot be changed from the UI, only
 * by running this script (deploy pipeline or the owner).
 *
 * Usage:
 *   node scripts/set-master-password.mjs <db-file> <password>       local SQLite
 *   node scripts/set-master-password.mjs <db-file> --clear          remove (SQLite)
 *   node scripts/set-master-password.mjs --supabase <password>      Supabase cloud
 *   node scripts/set-master-password.mjs --supabase --clear         remove (cloud)
 *
 * The --supabase mode reads SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from
 * the environment (or a .env file next to package.json) and writes the hash
 * through the Supabase REST API — no local database needed:
 *
 *   SUPABASE_URL=https://xxxx.supabase.co \
 *   SUPABASE_SERVICE_ROLE_KEY=eyJ... \
 *   node scripts/set-master-password.mjs --supabase "my-master-password"
 *
 * Prints a short confirmation; never prints the password.
 */
import { DatabaseSync } from "node:sqlite";
import { existsSync, readFileSync } from "node:fs";
import bcrypt from "bcryptjs";

// pick up SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY from .env if not in the env
function loadDotEnv() {
  if (!existsSync(".env")) return;
  for (const line of readFileSync(".env", "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

async function setSupabase(password) {
  loadDotEnv();
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (env or .env)");
    process.exit(1);
  }
  const headers = {
    "apikey": key,
    "Authorization": `Bearer ${key}`,
    "Content-Type": "application/json",
    "Prefer": "resolution=merge-duplicates",
  };
  if (password === "--clear") {
    const res = await fetch(`${url}/rest/v1/settings?key=eq.master_password_hash`, {
      method: "DELETE",
      headers: { "apikey": key, "Authorization": `Bearer ${key}` },
    });
    if (!res.ok) {
      console.error(`Supabase delete failed: ${res.status} ${await res.text()}`);
      process.exit(1);
    }
    console.log("master password cleared (cloud)");
    return;
  }
  if (password.length < 8) {
    console.error("master password must be at least 8 characters");
    process.exit(1);
  }
  const hash = bcrypt.hashSync(password, 10);
  const res = await fetch(`${url}/rest/v1/settings`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      key: "master_password_hash",
      value: hash,
      updated_at: new Date().toISOString(),
    }),
  });
  if (!res.ok) {
    console.error(`Supabase upsert failed: ${res.status} ${await res.text()}`);
    process.exit(1);
  }
  console.log("master password set in Supabase (settings.master_password_hash)");
}

const a2 = process.argv[2];
const a3 = process.argv[3];

if (a2 === "--supabase") {
  if (!a3) {
    console.error("usage: node scripts/set-master-password.mjs --supabase <password | --clear>");
    process.exit(1);
  }
  setSupabase(a3).catch((e) => {
    console.error(e?.message ?? e);
    process.exit(1);
  });
} else {
  const file = a2;
  const password = a3;
  if (!file || !password) {
    console.error(
      "usage: node scripts/set-master-password.mjs <db-file> <password | --clear>\n" +
        "       node scripts/set-master-password.mjs --supabase <password | --clear>"
    );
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
}
