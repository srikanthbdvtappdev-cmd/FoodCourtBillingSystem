import { SqliteAdapter } from "./sqlite-adapter";
import { SupabaseAdapter } from "./supabase-adapter";

/**
 * Database selector.
 * - SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY alone → production Supabase Postgres.
 * - Those PLUS C3L_SYNC=1 → HYBRID (shop server): local SQLite stays the
 *   primary database (works offline, fast), and Supabase is only the backup
 *   target used by the sync engine (lib/sync.ts — hourly push + nightly backup).
 * - Otherwise → local SQLite demo database (identical schema; see
 *   download/supabase-setup.sql and .env.example to switch).
 */
export type Db = SqliteAdapter | SupabaseAdapter;

let cached: Db | null = null;

export function getDb(): Db {
  if (cached) return cached;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  // hybrid mode: the local database is the source of truth; cloud is backup-only
  const hybrid = process.env.C3L_SYNC === "1";
  if (url && key && !hybrid) {
    cached = new SupabaseAdapter(url, key) as Db;
  } else {
    const file = process.env.C3L_SQLITE_PATH || "./data/c3l.db";
    cached = new SqliteAdapter(file) as Db;
  }
  return cached;
}

export function dbMode(): "supabase" | "sqlite" {
  return getDb().mode;
}
