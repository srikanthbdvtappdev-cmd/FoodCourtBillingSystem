import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { istDay } from "./ist";
import type {
  AdminUser, CreateOrderInput, ItemInput, MenuItem, Order, OrderLine,
  OrderSource, OrderStatus, Stall, StallInput,
} from "./types";

/**
 * Production adapter over Supabase Postgres (supabase-js).
 * Requires SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (server-only; never exposed to the browser).
 * The service-role key bypasses RLS; RLS is enabled with no anon policies so the
 * tables are locked to this server.
 */
export class SupabaseAdapter {
  public mode = "supabase" as const;
  private sb: SupabaseClient;

  constructor(url: string, serviceKey: string) {
    this.sb = createClient(url, serviceKey, { auth: { persistSession: false } });
  }

  // ---------- stalls ----------
  async listStalls(includeInactive = true): Promise<Stall[]> {
    let q = this.sb.from("stalls").select("*").order("sort").order("id");
    if (!includeInactive) q = q.eq("active", true);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []).map((r: any) => this.mapStall(r));
  }

  async createStall(input: StallInput): Promise<Stall> {
    const { data, error } = await this.sb.from("stalls").insert({
      name: input.name, tagline: input.tagline ?? null, emoji: input.emoji ?? null,
      active: input.active !== false, sort: input.sort ?? 0,
    }).select().single();
    if (error) throw error;
    return this.mapStall(data);
  }

  async updateStall(id: number, input: StallInput): Promise<Stall | undefined> {
    const patch: Record<string, unknown> = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.tagline !== undefined) patch.tagline = input.tagline;
    if (input.emoji !== undefined) patch.emoji = input.emoji;
    if (input.active !== undefined) patch.active = input.active;
    if (input.sort !== undefined) patch.sort = input.sort;
    const { data, error } = await this.sb.from("stalls").update(patch).eq("id", id).select().maybeSingle();
    if (error) throw error;
    return data ? this.mapStall(data) : undefined;
  }

  async deleteStall(id: number): Promise<boolean> {
    const { error } = await this.sb.from("stalls").delete().eq("id", id);
    if (error) throw error;
    return true;
  }

  // ---------- items ----------
  async listItems(includeUnavailable = true): Promise<MenuItem[]> {
    let q = this.sb.from("menu_items").select("*").order("stall_id").order("sort").order("id");
    if (!includeUnavailable) q = q.eq("available", true);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []).map((r: any) => this.mapItem(r));
  }

  async createItem(input: ItemInput): Promise<MenuItem> {
    const { data, error } = await this.sb.from("menu_items").insert({
      stall_id: input.stall_id, name: input.name, price: input.price,
      category: input.category ?? "General", type: input.type ?? "veg",
      available: input.available !== false, sort: input.sort ?? 0,
    }).select().single();
    if (error) throw error;
    return this.mapItem(data);
  }

  async updateItem(id: number, input: Partial<ItemInput>): Promise<MenuItem | undefined> {
    const patch: Record<string, unknown> = {};
    if (input.stall_id !== undefined) patch.stall_id = input.stall_id;
    if (input.name !== undefined) patch.name = input.name;
    if (input.price !== undefined) patch.price = input.price;
    if (input.category !== undefined) patch.category = input.category;
    if (input.type !== undefined) patch.type = input.type;
    if (input.available !== undefined) patch.available = input.available;
    if (input.sort !== undefined) patch.sort = input.sort;
    const { data, error } = await this.sb.from("menu_items").update(patch).eq("id", id).select().maybeSingle();
    if (error) throw error;
    return data ? this.mapItem(data) : undefined;
  }

  async deleteItem(id: number): Promise<boolean> {
    const { error } = await this.sb.from("menu_items").delete().eq("id", id);
    if (error) throw error;
    return true;
  }

  // ---------- orders ----------
  async createOrder(input: CreateOrderInput): Promise<Order> {
    // calling token: one sequence per IST day, REAL orders only. Bumped
    // server-side by the next_daily_token() Postgres function (atomic).
    let token: number | null = null;
    if (!input.is_demo) {
      const day = istDay(input.created_at ?? new Date().toISOString());
      const { data, error } = await this.sb.rpc("next_daily_token", { p_day: day });
      if (error) throw error;
      token = Number(data);
    }
    const { data, error } = await this.sb.from("orders").insert({
      status: input.status ?? "awaiting_payment",
      total: input.total,
      items: input.items as unknown as OrderLine[],
      customer: input.customer ?? null,
      note: input.note ?? null,
      payment_method: input.payment_method ?? null,
      upi_ref: input.upi_ref ?? null,
      is_demo: !!input.is_demo,
      created_at: input.created_at ?? new Date().toISOString(),
      token,
      source: input.source ?? "counter",
      access_code: input.access_code ?? null,
      claimed_paid_at: input.claimed_paid_at ?? null,
    }).select().single();
    if (error) throw error;
    return this.mapOrder(data);
  }

  async listOrders(filter: { from?: string; to?: string; status?: OrderStatus; is_demo?: boolean; source?: OrderSource } = {}): Promise<Order[]> {
    let q = this.sb.from("orders").select("*").order("created_at", { ascending: false }).order("id", { ascending: false });
    if (filter.from) q = q.gte("created_at", filter.from);
    if (filter.to) q = q.lt("created_at", filter.to);
    if (filter.status) q = q.eq("status", filter.status);
    if (filter.is_demo !== undefined) q = q.eq("is_demo", filter.is_demo);
    if (filter.source) q = q.eq("source", filter.source);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []).map((r: any) => this.mapOrder(r));
  }

  async getOrder(id: number): Promise<Order | undefined> {
    const { data, error } = await this.sb.from("orders").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    return data ? this.mapOrder(data) : undefined;
  }

  async updateOrder(id: number, patch: { status?: OrderStatus; payment_method?: string | null; upi_ref?: string | null; customer?: string | null; note?: string | null; claimed_paid_at?: string | null }): Promise<Order | undefined> {
    const p: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.status !== undefined) p.status = patch.status;
    if (patch.payment_method !== undefined) p.payment_method = patch.payment_method;
    if (patch.upi_ref !== undefined) p.upi_ref = patch.upi_ref;
    if (patch.customer !== undefined) p.customer = patch.customer;
    if (patch.note !== undefined) p.note = patch.note;
    if (patch.claimed_paid_at !== undefined) p.claimed_paid_at = patch.claimed_paid_at;
    const { data, error } = await this.sb.from("orders").update(p).eq("id", id).select().maybeSingle();
    if (error) throw error;
    return data ? this.mapOrder(data) : undefined;
  }

  async deleteDemoOrders(): Promise<number> {
    // count first, then delete
    const { count } = await this.sb.from("orders").select("*", { count: "exact", head: true }).eq("is_demo", true);
    const { error } = await this.sb.from("orders").delete().eq("is_demo", true);
    if (error) throw error;
    return count ?? 0;
  }

  // ---------- admin & settings ----------
  async getAdminByUsername(username: string): Promise<AdminUser | undefined> {
    const { data, error } = await this.sb.from("admin_users").select("*").eq("username", username).maybeSingle();
    if (error) throw error;
    return data ? { id: data.id, username: data.username, password_hash: data.password_hash } : undefined;
  }

  async createAdmin(username: string, hash: string): Promise<AdminUser> {
    const { data, error } = await this.sb.from("admin_users").insert({ username, password_hash: hash }).select().single();
    if (error) throw error;
    return { id: data.id, username: data.username, password_hash: data.password_hash };
  }

  async updateAdminPassword(id: number, hash: string): Promise<boolean> {
    const { error } = await this.sb.from("admin_users").update({ password_hash: hash }).eq("id", id);
    if (error) throw error;
    return true;
  }

  async getSettings(): Promise<Record<string, string>> {
    const { data, error } = await this.sb.from("settings").select("key, value");
    if (error) throw error;
    const out: Record<string, string> = {};
    for (const r of data ?? []) out[r.key] = r.value;
    return out;
  }

  async setSetting(key: string, value: string): Promise<void> {
    const { error } = await this.sb.from("settings").upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (error) throw error;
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
      id: r.id, status: r.status, total: r.total, items: (r.items ?? []) as OrderLine[],
      customer: r.customer ?? null, note: r.note ?? null, payment_method: r.payment_method ?? null,
      upi_ref: r.upi_ref ?? null, is_demo: !!r.is_demo, created_at: r.created_at,
      token: r.token ?? null, source: (r.source ?? "counter") as Order["source"],
      access_code: r.access_code ?? null, claimed_paid_at: r.claimed_paid_at ?? null,
    };
  }
}
