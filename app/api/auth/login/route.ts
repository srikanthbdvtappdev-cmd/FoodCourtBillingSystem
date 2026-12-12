import { NextResponse } from "next/server";
import { verifyLogin, issueSession, ADMIN_COOKIE } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** POST /api/auth/login {username, password} → sets signed session cookie. */
export async function POST(req: Request) {
  let body: { username?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const username = (body.username ?? "").trim();
  const password = body.password ?? "";
  if (!username || !password) {
    return NextResponse.json({ error: "Username and password are required" }, { status: 400 });
  }

  // simple brute-force delay
  await new Promise((r) => setTimeout(r, 350));
  const session = await verifyLogin(username, password);
  if (!session) return NextResponse.json({ error: "Invalid username or password" }, { status: 401 });

  const token = await issueSession(session);
  const res = NextResponse.json({ ok: true, username: session.username });
  res.cookies.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 12 * 3600,
  });
  return res;
}
