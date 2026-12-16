-- C3L Food Court — local demo database schema (SQLite, mirrors the Supabase Postgres schema)
CREATE TABLE IF NOT EXISTS stalls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  tagline TEXT,
  emoji TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS menu_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stall_id INTEGER NOT NULL REFERENCES stalls(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price >= 0),
  category TEXT NOT NULL DEFAULT 'General',
  type TEXT NOT NULL DEFAULT 'veg' CHECK (type IN ('veg','egg','nonveg')),
  available INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_items_stall ON menu_items(stall_id);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  status TEXT NOT NULL DEFAULT 'awaiting_payment'
    CHECK (status IN ('awaiting_payment','paid','preparing','completed','cancelled')),
  total INTEGER NOT NULL CHECK (total >= 0),
  items TEXT NOT NULL,            -- JSON array snapshot of OrderLine[]
  customer TEXT,
  note TEXT,
  payment_method TEXT,
  upi_ref TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  synced_at TEXT,                 -- set when the row is safely in the cloud backup
  token INTEGER,                  -- stall-shared calling number, per IST day (real orders only)
  source TEXT NOT NULL DEFAULT 'counter' CHECK (source IN ('counter','voice','customer')),
  access_code TEXT,               -- phone-order secret so the customer can reopen it
  claimed_paid_at TEXT            -- customer tapped "I've paid" (unverified)
);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_orders_demo ON orders(is_demo);
-- (idx_orders_synced is created by the runtime migration in lib/sqlite-adapter.ts,
--  after the synced_at column is guaranteed to exist on old databases)

-- calling-token sequence: one row per IST day, bumped atomically on every
-- REAL order (demo rows never consume numbers)
CREATE TABLE IF NOT EXISTS token_counter (
  day TEXT PRIMARY KEY,
  last INTEGER NOT NULL
);

-- history of sync/backup/cleanup runs (shown in Admin → Backup)
CREATE TABLE IF NOT EXISTS sync_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,             -- push | nightly | cleanup | verify | test
  ok INTEGER NOT NULL,
  message TEXT,
  detail TEXT,                    -- JSON: { pushed, deleted, cloudCount, ... }
  at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS admin_users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
