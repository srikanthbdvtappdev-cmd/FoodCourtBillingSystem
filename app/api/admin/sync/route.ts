import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import {
  cleanupLocalData, getSyncStatus, pushPendingOrders, runNightlyBackup,
  testCloudConnection, verifyCloudArchive,
} from "@/lib/sync";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/sync — cloud-backup status for Admin → Backup.
 * POST /api/admin/sync { action } — manual run:
 *   push | nightly | cleanup | verify | test
 */
export async function GET() {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Admin login required" }, { status: 401 });
  return NextResponse.json(await getSyncStatus());
}

export async function POST(req: Request) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Admin login required" }, { status: 401 });

  let body: { action?: string; days?: number } = {};
  try { body = await req.json(); } catch {}

  switch (body.action) {
    case "push":
      return NextResponse.json(await pushPendingOrders());
    case "nightly":
      return NextResponse.json(await runNightlyBackup());
    case "cleanup":
      return NextResponse.json(await cleanupLocalData(body.days));
    case "verify":
      return NextResponse.json(await verifyCloudArchive());
    case "test":
      return NextResponse.json(await testCloudConnection());
    default:
      return NextResponse.json({ error: "Unknown action — use push | nightly | cleanup | verify | test" }, { status: 400 });
  }
}
