import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { getDb } from "@/lib/db";
import { DEFAULT_SETTINGS } from "@/lib/menu-data";

export const dynamic = "force-dynamic";

/**
 * GET /api/upi-qr?amount=149&note=ORDER 0042
 * Returns a UPI intent QR (upi://pay?...) as a data-URL PNG, rendered server-side.
 * The customer scans it with any UPI app (GPay / PhonePe / Paytm / BHIM).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const amount = Number(url.searchParams.get("amount"));
  const note = (url.searchParams.get("note") ?? "C3L Food Court").slice(0, 40);

  if (!Number.isFinite(amount) || amount < 1 || amount > 500000) {
    return NextResponse.json({ error: "Invalid amount" }, { status: 400 });
  }

  const db = getDb();
  const settings = await db.getSettings();
  const upiId = settings.upi_id ?? DEFAULT_SETTINGS.upi_id;
  const payee = (settings.upi_payee_name ?? DEFAULT_SETTINGS.upi_payee_name).slice(0, 30);

  const upiUrl =
    `upi://pay?pa=${encodeURIComponent(upiId)}` +
    `&pn=${encodeURIComponent(payee)}` +
    `&am=${amount}` +
    `&cu=INR` +
    `&tn=${encodeURIComponent(note)}`;

  const dataUrl = await QRCode.toDataURL(upiUrl, {
    width: 560,
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#111111", light: "#ffffff" },
  });

  return NextResponse.json({ upiUrl, dataUrl, upiId, payee, amount, note });
}
