import { NextResponse } from "next/server";
import { getDb, dbMode } from "@/lib/db";
import { DEFAULT_SETTINGS } from "@/lib/menu-data";

export const dynamic = "force-dynamic";

/**
 * GET /api/bootstrap — everything the ordering screens need in one call.
 * Public (kiosk): stalls, items (available only), public settings.
 */
export async function GET() {
  const db = getDb();
  const stalls = await db.listStalls(false);
  const items = await db.listItems(false);
  const stallById = new Map(stalls.map((s) => [s.id, s]));
  const itemsView = items.map((i) => ({
    ...i,
    stall_name: stallById.get(i.stall_id)?.name ?? "—",
    stall_emoji: stallById.get(i.stall_id)?.emoji ?? null,
  }));
  const allSettings = await db.getSettings();
  const publicSettings = {
    hotel_name: allSettings.hotel_name ?? DEFAULT_SETTINGS.hotel_name,
    upi_id: allSettings.upi_id ?? DEFAULT_SETTINGS.upi_id,
    upi_payee_name: allSettings.upi_payee_name ?? DEFAULT_SETTINGS.upi_payee_name,
    currency: allSettings.currency ?? "INR",
  };
  return NextResponse.json({
    mode: dbMode(),
    stalls,
    items: itemsView,
    settings: publicSettings,
  });
}
