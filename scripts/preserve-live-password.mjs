/**
 * Deploy helper: PRESERVE an admin password that was changed in Settings.
 *
 * A deploy reseeds the database from the packaged copy, which would revert
 * the owner's changed password. This script runs right before the deploy:
 * it asks the LIVE site for the current bcrypt hash (via a login with the
 * last known password, or a session minted from the stable signing secret)
 * and stamps that hash into the staged seed database — so after the deploy
 * the owner's password keeps working.
 *
 * Usage:
 *   node scripts/preserve-live-password.mjs <stage-db> <site-url> --password <pw>
 *   node scripts/preserve-live-password.mjs <stage-db> <site-url> --secret <hex>
 *   node scripts/preserve-live-password.mjs <site-url> --secret <hex> --verify-only
 *         (no db touched; just checks the hash can be read — used after
 *          the deploy to confirm the preserved hash went live)
 *
 * Token format mirrors lib/auth.ts:
 *   body = base64url(JSON {id, u, exp})   sig = HMAC-SHA256(body, secret) as base64url
 *   cookie c3l_admin = body + "." + sig
 *
 * Exit codes: 0 ok · 1 usage/db error · 2 could not obtain the live hash
 * (unreachable, login rejected, or the signing secret no longer matches —
 * the caller decides whether to abort the deploy).
 */
import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const verifyOnly = args.includes("--verify-only");
const password = flag("--password");
const secret = flag("--secret");

// positional args, skipping flag values: [stage-db] <site-url>
const positional = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--password" || args[i] === "--secret") { i++; continue; }
  if (args[i] === "--verify-only") continue;
  positional.push(args[i]);
}
const url = positional.find((a) => /^https?:\/\//.test(a))?.replace(/\/+$/, "");
const dbFile = positional.find((a) => !/^https?:\/\//.test(a));

if (!url || (!dbFile && !verifyOnly) || (!password && !secret)) {
  console.error("usage: preserve-live-password.mjs <stage-db> <site-url> --password <pw> | --secret <hex> [--verify-only]");
  process.exit(1);
}

const TIMEOUT = { signal: AbortSignal.timeout(15_000) };

function mintCookie(authSecret) {
  const body = Buffer.from(
    JSON.stringify({ id: 1, u: "admin", exp: Date.now() + 10 * 60 * 1000 })
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", authSecret).update(body).digest("base64url");
  return `c3l_admin=${body}.${sig}`;
}

async function obtainCookie() {
  if (secret) return { cookie: mintCookie(secret), via: "minted-session" };
  const r = await fetch(`${url}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password }),
    ...TIMEOUT,
  });
  if (r.status === 401) {
    throw Object.assign(new Error("login rejected — the live password differs from the one given"), { code: "LOGIN_REJECTED" });
  }
  if (!r.ok) throw new Error(`login failed: HTTP ${r.status}`);
  const setCookie = r.headers.getSetCookie?.() ?? [];
  const token = setCookie.map((c) => c.split(";")[0]).find((c) => c.startsWith("c3l_admin="));
  if (!token) throw new Error("login succeeded but no session cookie was set");
  return { cookie: token, via: "login" };
}

try {
  const { cookie, via } = await obtainCookie();
  const r = await fetch(`${url}/api/admin/password-hash`, { headers: { Cookie: cookie }, ...TIMEOUT });
  if (r.status === 401) {
    throw Object.assign(new Error("session rejected — the signing secret no longer matches the live site"), { code: "SECRET_MISMATCH" });
  }
  if (!r.ok) throw new Error(`password-hash endpoint failed: HTTP ${r.status}`);
  const data = await r.json();
  const hash = data?.password_hash ?? "";
  if (!/^\$2[aby]\$/.test(hash)) throw new Error(`live site returned something that is not a bcrypt hash: ${String(hash).slice(0, 20)}`);

  if (verifyOnly) {
    console.log(JSON.stringify({ ok: true, via, hashPrefix: hash.slice(0, 10) + "…" }));
    process.exit(0);
  }

  const db = new DatabaseSync(dbFile);
  const info = db
    .prepare("UPDATE admin_users SET password_hash = ? WHERE username = 'admin'")
    .run(hash);
  db.close();
  if (info.changes === 0) throw new Error("no admin user found in the staged db — hash NOT applied");
  console.log(JSON.stringify({ ok: true, via, hashPrefix: hash.slice(0, 10) + "…", stamped: info.changes }));
} catch (e) {
  const reason = e?.name === "TimeoutError" || e?.code === "ENOTFOUND" || /fetch failed/i.test(e?.message ?? "")
    ? "unreachable"
    : e?.code === "LOGIN_REJECTED" ? "login-rejected" : e?.code === "SECRET_MISMATCH" ? "secret-mismatch" : "error";
  console.error(JSON.stringify({ ok: false, reason, error: String(e?.message ?? e) }));
  process.exit(2);
}
