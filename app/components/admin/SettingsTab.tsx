"use client";

import { useEffect, useState } from "react";
import { adminFetch } from "./api";
import { Spinner } from "../ui";

interface Props {
  flash: (m: string, t?: "ok" | "err" | "info") => void;
  onLogout: () => void;
}

export default function SettingsTab({ flash, onLogout }: Props) {
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<"sqlite" | "supabase">("sqlite");
  const [hotelName, setHotelName] = useState("");
  const [upiId, setUpiId] = useState("");
  const [payee, setPayee] = useState("");
  const [curPassword, setCurPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ text: string; tone: "ok" | "err" } | null>(null);

  useEffect(() => {
    Promise.all([
      adminFetch("/api/admin/settings").then((r) => r.json()),
      fetch("/api/bootstrap").then((r) => r.json()),
    ])
      .then(([s, b]) => {
        setHotelName(s.settings?.hotel_name ?? "");
        setUpiId(s.settings?.upi_id ?? "");
        setPayee(s.settings?.upi_payee_name ?? "");
        setMode(b.mode);
      })
      .catch(() => flash("Could not load settings", "err"))
      .finally(() => setLoading(false));
  }, [flash]);

  const save = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    try {
      const body: Record<string, unknown> = {
        hotel_name: hotelName,
        upi_id: upiId,
        upi_payee_name: payee,
      };
      const res = await adminFetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Save failed");
      flash("Settings saved", "ok");
    } catch (e: any) {
      flash(e.message ?? "Save failed", "err");
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setPwMsg(null);
    if (!curPassword || !newPassword || !confirmPassword) {
      setPwMsg({ text: "Fill in all three fields.", tone: "err" }); return;
    }
    if (newPassword.length < 6) {
      setPwMsg({ text: "New password must be at least 6 characters.", tone: "err" }); return;
    }
    if (newPassword !== confirmPassword) {
      setPwMsg({ text: "New password and confirmation don’t match.", tone: "err" }); return;
    }
    if (newPassword === curPassword) {
      setPwMsg({ text: "New password must be different from the current one.", tone: "err" }); return;
    }
    setPwBusy(true);
    try {
      const res = await adminFetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_password: curPassword, new_password: newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Password change failed");
      setPwMsg({ text: "✓ Password updated — use it next time you sign in.", tone: "ok" });
      flash("Password updated", "ok");
      setCurPassword(""); setNewPassword(""); setConfirmPassword("");
    } catch (e: any) {
      setPwMsg({ text: e.message ?? "Password change failed", tone: "err" });
    } finally {
      setPwBusy(false);
    }
  };

  if (loading) return <div className="card"><Spinner label="Loading settings…" /></div>;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <form onSubmit={save} className="card p-5">
        <div className="mb-1 text-xl font-extrabold">🏷️ Branding &amp; payments</div>
        <p className="mb-4 text-sm text-stone-500">These show up on the ordering screen and inside every UPI QR code.</p>

        <label className="mb-4 block">
          <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-stone-400">Hotel / food court name</span>
          <input value={hotelName} onChange={(e) => setHotelName(e.target.value)} className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-lg outline-none focus:border-rose-400 focus:bg-white" />
        </label>

        <label className="mb-3 block">
          <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-stone-400">UPI ID (VPA) — your QR is generated from this</span>
          <input value={upiId} onChange={(e) => setUpiId(e.target.value)} autoCapitalize="none" className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-lg outline-none focus:border-rose-400 focus:bg-white" placeholder="e.g. c3lfoodcourt@okicici" />
          <span className="mt-1 block text-xs text-stone-400">Format: name@bank — this is the ID customers pay to. Get it from GPay/PhonePe → Profile.</span>
        </label>

        <label className="mb-4 block">
          <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-stone-400">Name shown on the payment screen</span>
          <input value={payee} onChange={(e) => setPayee(e.target.value)} className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-lg outline-none focus:border-rose-400 focus:bg-white" />
        </label>

        <button disabled={busy} className="btn-primary w-full !text-lg">{busy ? "Saving…" : "Save settings"}</button>
      </form>

      <div className="space-y-4">
        <form onSubmit={changePassword} className="card p-5">
          <div className="mb-1 text-xl font-extrabold">🔐 Change password</div>
          <p className="mb-4 text-sm text-stone-500">Sign-in password for this admin dashboard. Takes effect immediately.</p>

          <label className="mb-3 block">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-stone-400">Current password</span>
            <input type="password" value={curPassword} onChange={(e) => setCurPassword(e.target.value)} autoComplete="current-password" className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-lg outline-none focus:border-rose-400 focus:bg-white" />
          </label>
          <label className="mb-3 block">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-stone-400">New password (min 6 characters)</span>
            <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-lg outline-none focus:border-rose-400 focus:bg-white" />
          </label>
          <label className="mb-3 block">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-stone-400">Confirm new password</span>
            <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-lg outline-none focus:border-rose-400 focus:bg-white" />
          </label>

          {pwMsg ? (
            <div className={`mb-3 rounded-2xl px-4 py-2.5 text-sm font-semibold ${pwMsg.tone === "ok" ? "bg-green-50 text-green-800" : "bg-rose-50 text-rose-700"}`}>
              {pwMsg.text}
            </div>
          ) : null}

          <button disabled={pwBusy} className="btn-dark w-full !text-lg">{pwBusy ? "Updating…" : "Update password"}</button>
          <p className="mt-3 text-xs leading-relaxed text-stone-400">
            This is the shared sign-in password. Changes are kept across maintenance updates.
            A separate owner-only <b>master password</b> also opens this dashboard — it is set at
            deployment, works even if this password is changed or forgotten, and can be typed into
            “Current password” above to reset it. Never share the master password.
          </p>
        </form>

        <div className="card p-5">
          <div className="mb-2 text-xl font-extrabold">💾 Database</div>
          {mode === "supabase" ? (
            <div className="rounded-2xl bg-green-50 p-4 text-sm font-semibold text-green-900">
              Connected to <b>Supabase Postgres</b> — your live production database. ☁️
            </div>
          ) : (
            <div className="rounded-2xl bg-amber-50 p-4 text-sm leading-relaxed text-amber-900">
              Running on the <b>local demo database</b> (SQLite, same schema).<br /><br />
              <b>To go live on Supabase (free):</b>
              <ol className="ml-4 mt-1 list-decimal space-y-1">
                <li>Create a project at supabase.com</li>
                <li>Run <b>download/supabase-setup.sql</b> in its SQL Editor</li>
                <li>Copy the project URL + service_role key into <b>.env</b></li>
                <li>Restart the app — it switches automatically</li>
              </ol>
            </div>
          )}
        </div>

        <div className="card p-5">
          <div className="mb-2 text-xl font-extrabold">🔐 Security notes</div>
          <ul className="space-y-2 text-sm text-stone-600">
            <li>• Change the admin password regularly — never share it with counter staff.</li>
            <li>• The service_role key stays on the server; the browser never sees it.</li>
            <li>• Admin API routes reject any request without a valid session cookie.</li>
          </ul>
          <button onClick={onLogout} className="btn-ghost mt-4 w-full !text-rose-700 !border-rose-200">Log out of admin</button>
        </div>
      </div>
    </div>
  );
}
