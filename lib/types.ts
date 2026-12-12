import type { FoodType } from "./menu-data";

export type { FoodType };

export type OrderStatus = "awaiting_payment" | "paid" | "preparing" | "completed" | "cancelled";

export interface Stall {
  id: number;
  name: string;
  tagline: string | null;
  emoji: string | null;
  active: boolean;
  sort: number;
}

export interface MenuItem {
  id: number;
  stall_id: number;
  name: string;
  price: number;
  category: string;
  type: FoodType;
  available: boolean;
  sort: number;
}

/** Read-only view of an item joined with its stall (used by the UI). */
export interface MenuItemView extends MenuItem {
  stall_name: string;
  stall_emoji: string | null;
}

export interface OrderLine {
  item_id: number;
  name: string;
  price: number;
  qty: number;
  stall_id: number;
  stall_name: string;
  category: string;
}

export interface Order {
  id: number;
  status: OrderStatus;
  total: number;
  items: OrderLine[];
  customer: string | null;
  note: string | null;
  payment_method: string | null;
  upi_ref: string | null;
  is_demo: boolean;
  created_at: string; // ISO
}

export interface AdminUser {
  id: number;
  username: string;
  password_hash: string;
}

export interface CreateOrderInput {
  items: OrderLine[];
  total: number;
  status?: OrderStatus;
  customer?: string | null;
  note?: string | null;
  payment_method?: string | null;
  upi_ref?: string | null;
  is_demo?: boolean;
  created_at?: string; // ISO — allows backdated demo history
}

export interface ItemInput {
  stall_id: number;
  name: string;
  price: number;
  category?: string;
  type?: FoodType;
  available?: boolean;
  sort?: number;
}

export interface StallInput {
  name: string;
  tagline?: string | null;
  emoji?: string | null;
  active?: boolean;
  sort?: number;
}

/** Short display code for kitchen/receipt, derived from the numeric id. */
export function orderCode(id: number): string {
  return "#" + String(id).padStart(4, "0");
}

export function inr(n: number): string {
  return "₹" + n.toLocaleString("en-IN");
}
