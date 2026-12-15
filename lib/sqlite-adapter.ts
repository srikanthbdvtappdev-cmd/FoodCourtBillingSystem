import { DatabaseSync } from "node:sqlite";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { istDay } from "./ist";
import type {
  AdminUser, CreateOrderInput, ItemInput, MenuItem, Order, OrderLine,
  OrderSource, OrderStatus, Stall, StallInput,
} from "./types";

/** Order row shaped for the cloud backup push (ids and timestamps preserved). */
export interface SyncOrderRow {
  id: number; status: string; total: number; items: unknown[];
  customer: string | null; note: string | null; payment_method: string | null;
  upi_ref: string | null; is_demo: boolean; created_at: string; updated_at: string;
}

/**
 * Local demo adapter over node:sqlite. Mirrors the Supabase schema 1:1 so the
 * app runs identically in demo mode (no external DB) and production (Supabase).
 */
export class SqliteAdapter {
  public mode = "sqlite" as const;
  private db: DatabaseSync;
  private file: string;

  constructor(file: string) {
    this.file = file;
    this.db = new DatabaseSync(file);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    const schema = readFileSync(path.join(process.cwd(), "db", "sqlite-schema.sql"), "utf8");
    this.db.exec(schema);
    this.migrate();
  }

  /** Runtime migrations for databases created by older versions. */
  private migrate() {
    const cols = this.db.prepare("PRAGMA table_info(orders)").all() as any[];
    if (!cols.some((c) => c.name === "synced_at")) {
      this.db.exec("ALTER TABLE orders ADD COLUMN synced_at TEXT");
    }
    if (!cols.some((c) => c.name === "token")) {
      this.db.exec("ALTER TABLE orders ADD COLUMN token INTEGER");
    }
    if (!cols.some((c) => c.name === "source")) {
      this.db.exec("ALTER TABLE orders ADD COLUMN source TEXT NOT NULL DEFAULT 'counter'");
    }
    if (!cols.some((c) => c.name === "access_code")) {
      this.db.exec("ALTER TABLE orders ADD COLUMN access_code TEXT");
    }
    if (!cols.some((c) => c.name === "claimed_paid_at")) {
      this.db.exec("ALTER TABLE orders ADD COLUMN claimed_paid_at TEXT");
    }
    this.db.exec("CREATE INDEX IF NOT EXISTS idx_orders_synced ON orders(synced_at)");
  }

  close() { this.db.close(); }

  // ---------- stalls ----------
  async listStalls(includeInactive = true): Promise<Stall[]> {
    const rows = includeInactive
      ? this.db.prepare("SELECT * FROM stalls ORDER BY sort, id").all()
      : this.db.prepare("SELECT * FROM stalls WHERE active = 1 ORDER BY sort, id").all();
    return rows.map((r: any) => this.mapStall(r));
  }

  async createStall(input: StallInput): Promise<Stall> {
    const info = this.db.prepare(
      "INSERT INTO stalls (name, tagline, emoji, active, sort) VALUES (?,?,?,COALESCE(?,1),COALESCE(?,0))"
    ).run(input.name, input.tagline ?? null, input.emoji ?? null, input.active === false ? 0 : 1, input.sort ?? 0);
    return this.mapStall(this.db.prepare("SELECT * FROM stalls WHERE id = ?").get(Number(info.lastInsertRowid)) as any);
  }

  async updateStall(id: number, input: StallInput): Promise<Stall | undefined> {
    const cur = this.db.prepare("SELECT * FROM stalls WHERE id = ?").get(id) as any;
    if (!cur) return undefined;
    this.db.prepare(
      "UPDATE stalls SET name=?, tagline=?, emoji=?, active=?, sort=? WHERE id=?"
    ).run(
      input.name ?? cur.name, input.tagline ?? cur.tagline, input.emoji ?? cur.emoji,
      input.active === undefined ? cur.active : (input.active ? 1 : 0), input.sort ?? cur.sort, id
    );
    return this.mapStall(this.db.prepare("SELECT * FROM stalls WHERE id = ?").get(id) as any);
  }

  async deleteStall(id: number): Promise<boolean> {
    const info = this.db.prepare("DELETE FROM stalls WHERE id = ?").run(id);
    return Number(info.changes) > 0;
  }

  // ---------- items ----------
  async listItems(includeUnavailable = true): Promise<MenuItem[]> {
    const rows = includeUnavailable
      ? this.db.prepare("SELECT * FROM menu_items ORDER BY stall_id, sort, id").all()
      : this.db.prepare("SELECT * FROM menu_items WHERE available = 1 ORDER BY stall_id, sort, id").all();
    return rows.map((r: any) => this.mapItem(r));
  }

  async createItem(input: ItemInput): Promise<MenuItem> {
    const info = this.db.prepare(
      "INSERT INTO menu_items (stall_id, name, price, category, type, available, sort) VALUES (?,?,?,?,?,COALESCE(?,1),COALESCE(?,0))"
    ).run(input.stall_id, input.name, input.price, input.category ?? "General", input.type ?? "veg",
          input.available === false ? 0 : 1, input.sort ?? 0);
    return this.mapItem(this.db.prepare("SELECT * FROM menu_items WHERE id = ?").get(Number(info.lastInsertRowid)) as any);
  }

  async updateItem(id: number, input: Partial<ItemInput>): Promise<MenuItem | undefined> {
    const cur = this.db.prepare("SELECT * FROM menu_items WHERE id = ?").get(id) as any;
    if (!cur) return undefined;
    this.db.prepare(
      "UPDATE menu_items SET stall_id=?, name=?, price=?, category=?, type=?, available=?, sort=? WHERE id=?"
    ).run(
      input.stall_id ?? cur.stall_id, input.name ?? cur.name, input.price ?? cur.price,
      input.category ?? cur.category, input.type ?? cur.type,
      input.available === undefined ? cur.available : (input.available ? 1 : 0),
      input.sort ?? cur.sort, id
    );
    return this.mapItem(this.db.prepare("SELECT * FROM menu_items WHERE id = ?").get(id) as any);
  }

  async deleteItem(id: number): Promise<boolean> {
    const info = this.db.prepare("DELETE FROM menu_items WHERE id = ?").run(id);
    return Number(info.changes) > 0;
  }

  // ---------- orders ----------
  async createOrder(input: CreateOrderInput): Promise<Order> {
    const created = input.created_at ?? new Date().toISOString();
    // calling token: one sequence per IST day, REAL orders only (demo history
    // never consumes numbers, so the first customer of the day is token 1)
    const token = input.is_demo ? null : this.bumpToken(istDay(created));
    const info = this.db.prepare(
      "INSERT INTO orders (status, total, items, customer, note, payment_method, upi_ref, is_demo, created_at, updated_at, token, source, access_code, claimed_paid_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)"
    ).run(
      input.status ?? "awaiting_payment", input.total, JSON.stringify(input.items),
      input.customer ?? null, input.note ?? null, input.payment_method ?? null, input.upi_ref ?? null,
      input.is_demo ? 1 : 0, created, created,
      token, input.source ?? "counter", input.access_code ?? null, input.claimed_paid_at ?? null
    );
    return this.mapOrder(this.db.prepare("SELECT * FROM orders WHERE id = ?").get(Number(info.lastInsertRowid)) as any);
  }

  /** Atomically take the next calling token for an IST day (single statement upsert). */
  private bumpToken(day: string): number {
    const row = this.db.prepare(
      "INSERT INTO token_counter (day, last) VALUES (?, 1) " +
        "ON CONFLICT(day) DO UPDATE SET last = last + 1 RETURNING last"
    ).get(day) as any;
    return Number(row.last);
  }

  async listOrders(filter: { from?: string; to?: string; status?: OrderStatus; is_demo?: boolean; source?: OrderSource } = {}): Promise<Order[]> {
    let sql = "SELECT * FROM orders WHERE 1=1";
    const args: any[] = [];
    if (filter.from) { sql += " AND created_at >= ?"; args.push(filter.from); }
    if (filter.to) { sql += " AND created_at < ?"; args.push(filter.to); }
    if (filter.status) { sql += " AND status = ?"; args.push(filter.status); }
    if (filter.is_demo !== undefined) { sql += " AND is_demo = ?"; args.push(filter.is_demo ? 1 : 0); }
    if (filter.source) { sql += " AND source = ?"; args.push(filter.source); }
    sql += " ORDER BY created_at DESC, id DESC";
    return (this.db.prepare(sql).all(...args) as any[]).map((r) => this.mapOrder(r));
  }

  async getOrder(id: number): Promise<Order | undefined> {
    const row = this.db.prepare("SELECT * FROM orders WHERE id = ?").get(id) as any;
    return row ? this.mapOrder(row) : undefined;
  }

  async updateOrder(id: number, patch: { status?: OrderStatus; payment_method?: string | null; upi_ref?: string | null; customer?: string | null; note?: string | null; claimed_paid_at?: string | null }): Promise<Order | undefined> {
    const cur = this.db.prepare("SELECT * FROM orders WHERE id = ?").get(id) as any;
    if (!cur) return undefined;
    this.db.prepare(
      "UPDATE orders SET status=?, payment_method=?, upi_ref=?, customer=?, note=?, claimed_paid_at=?, updated_at=? WHERE id=?"
    ).run(
      patch.status ?? cur.status, patch.payment_method ?? cur.payment_method, patch.upi_ref ?? cur.upi_ref,
      patch.customer ?? cur.customer, patch.note ?? cur.note,
      patch.claimed_paid_at !== undefined ? patch.claimed_paid_at : cur.claimed_paid_at ?? null,
      new Date().toISOString(), id
    );
    return this.mapOrder(this.db.prepare("SELECT * FROM orders WHERE id = ?").get(id) as any);
  }

  async deleteDemoOrders(): Promise<number> {
    const info = this.db.prepare("DELETE FROM orders WHERE is_demo = 1").run();
    return Number(info.changes);
  }

  // ---------- cloud sync support (hybrid mode) ----------

  /** Raw order rows (unsynced or changed since the last sync), newest last.
   *  Real orders only — demo rows never leave the shop. */
  listUnsyncedOrders(limit = 250): SyncOrderRow[] {
    return (this.db.prepare(
      `SELECT * FROM orders WHERE is_demo = 0
         AND (synced_at IS NULL OR synced_at <= updated_at)
       ORDER BY id LIMIT ?`
    ).all(limit) as any[]).map((r) => this.mapSyncRow(r));
  }

  /** Mark rows as safely stored in the cloud backup. */
  markSynced(ids: number[], at: string): void {
    if (!ids.length) return;
    const stmt = this.db.prepare("UPDATE orders SET synced_at = ? WHERE id = ?");
    for (const id of ids) stmt.run(at, id);
  }

  /** Delete fully-synced real orders older than the cutoff (cloud keeps them forever).
   *  "Fully synced" is strict (synced_at > updated_at): a row updated in the
   *  same millisecond it was pushed is re-pushed first, then becomes cleanable. */
  deleteSyncedOrdersBefore(cutoffIso: string): number {
    const info = this.db.prepare(
      `DELETE FROM orders
       WHERE is_demo = 0 AND created_at < ?
         AND synced_at IS NOT NULL AND synced_at > updated_at`
    ).run(cutoffIso);
    return Number(info.changes);
  }

  orderSyncStats(): { total: number; real: number; unsynced: number; oldestReal: string | null } {
    const total = (this.db.prepare("SELECT COUNT(*) n FROM orders").get() as any).n;
    const real = (this.db.prepare("SELECT COUNT(*) n FROM orders WHERE is_demo = 0").get() as any).n;
    const unsynced = (this.db.prepare(
      "SELECT COUNT(*) n FROM orders WHERE is_demo = 0 AND (synced_at IS NULL OR synced_at <= updated_at)"
    ).get() as any).n;
    const oldest = this.db.prepare("SELECT MIN(created_at) m FROM orders WHERE is_demo = 0").get() as any;
    return { total, real, unsynced, oldestReal: oldest?.m ?? null };
  }

  latestRealOrderIds(limit = 50): number[] {
    return (this.db.prepare(
      "SELECT id FROM orders WHERE is_demo = 0 ORDER BY id DESC LIMIT ?"
    ).all(limit) as any[]).map((r) => r.id as number);
  }

  addSyncLog(kind: string, ok: boolean, message: string, detail?: unknown): void {
    this.db.prepare("INSERT INTO sync_log (kind, ok, message, detail, at) VALUES (?,?,?,?,?)")
      .run(kind, ok ? 1 : 0, message, detail ? JSON.stringify(detail) : null, new Date().toISOString());
    // keep the log tidy: drop entries older than 30 days
    this.db.prepare("DELETE FROM sync_log WHERE at < datetime('now', '-30 days')").run();
  }

  listSyncLog(limit = 10): { kind: string; ok: boolean; message: string; detail: string | null; at: string }[] {
    return (this.db.prepare("SELECT * FROM sync_log ORDER BY id DESC LIMIT ?").all(limit) as any[])
      .map((r) => ({ kind: r.kind, ok: !!r.ok, message: r.message ?? "", detail: r.detail ?? null, at: this.iso(r.at) }));
  }

  /** Total bytes of the database files (db + WAL + SHM), for the storage card. */
  dbFileSizeBytes(): number {
    let total = 0;
    for (const suffix of ["", "-wal", "-shm"]) {
      try { total += statSync(this.file + suffix).size; } catch {}
    }
    return total;
  }

  /** Path of the database file (shown in Admin → Backup). */
  get filePath(): string { return this.file; }

  // ---------- admin & settings ----------
  async getAdminByUsername(username: string): Promise<AdminUser | undefined> {
    const row = this.db.prepare("SELECT * FROM admin_users WHERE username = ?").get(username) as any;
    return row ? { id: row.id, username: row.username, password_hash: row.password_hash } : undefined;
  }

  async createAdmin(username: string, hash: string): Promise<AdminUser> {
    const info = this.db.prepare("INSERT INTO admin_users (username, password_hash) VALUES (?,?)").run(username, hash);
    return { id: Number(info.lastInsertRowid), username, password_hash: hash };
  }

  async updateAdminPassword(id: number, hash: string): Promise<boolean> {
    return Number(this.db.prepare("UPDATE admin_users SET password_hash = ? WHERE id = ?").run(hash, id).changes) > 0;
  }

  async getSettings(): Promise<Record<string, string>> {
    const rows = this.db.prepare("SELECT key, value FROM settings").all() as any[];
    const out: Record<string, string> = {};
    for (const r of rows) out[r.key] = r.value;
    return out;
  }

  async setSetting(key: string, value: string): Promise<void> {
    this.db.prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at"
    ).run(key, value, new Date().toISOString());
  }

  // ---------- mappers ----------
  private mapStall(r: any): Stall {
    return { id: r.id, name: r.name, tagline: r.tagline ?? null, emoji: r.emoji ?? null, active: !!r.active, sort: r.sort };
  }
  private mapItem(r: any): MenuItem {
    return { id: r.id, stall_id: r.stall_id, name: r.name, price: r.price, category: r.category, type: r.type, available: !!r.available, sort: r.sort };
  }
  private mapOrder(r: any): Order {
    return {
      id: r.id, status: r.status, total: r.total, items: JSON.parse(r.items) as OrderLine[],
      customer: r.customer ?? null, note: r.note ?? null, payment_method: r.payment_method ?? null,
      upi_ref: r.upi_ref ?? null, is_demo: !!r.is_demo, created_at: this.iso(r.created_at),
      token: r.token ?? null, source: (r.source ?? "counter") as Order["source"],
      access_code: r.access_code ?? null, claimed_paid_at: r.claimed_paid_at ?? null,
    };
  }
  private mapSyncRow(r: any): SyncOrderRow {
    return {
      id: r.id, status: r.status, total: r.total, items: JSON.parse(r.items),
      customer: r.customer ?? null, note: r.note ?? null, payment_method: r.payment_method ?? null,
      upi_ref: r.upi_ref ?? null, is_demo: false, // only real rows are ever pushed
      created_at: this.iso(r.created_at), updated_at: this.iso(r.updated_at),
    };
  }
  /** SQLite text may be 'YYYY-MM-DD HH:MM:SS' (UTC from datetime('now')) — normalize to ISO. */
  private iso(v: string): string {
    return v.includes("T") ? v : v.replace(" ", "T") + "Z";
  }
}
