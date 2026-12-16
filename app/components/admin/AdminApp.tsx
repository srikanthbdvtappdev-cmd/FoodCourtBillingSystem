"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Spinner, Toast } from "../ui";
import { onAuthExpired } from "./api";
import Overview from "./Overview";
import Insights from "./Insights";
import OrdersTab from "./OrdersTab";
import MenuTab from "./MenuTab";
import SettingsTab from "./SettingsTab";
import BackupTab from "./BackupTab";

type Tab = "overview" | "orders" | "menu" | "insights" | "backup" | "settings";

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "overview", label: "Dashboard", icon: "📊" },
  { id: "orders", label: "Orders", icon: "🧾" },
  { id: "menu", label: "Menu", icon: "🍽️" },
  { id: "insights", label: "Insights", icon: "💡" },
  { id: "backup", label: "Backup", icon: "☁️" },
  { id: "settings", label: "Settings", icon: "⚙️" },
];

export default function AdminApp() {
  const [checking, setChecking] = useState(true);
  const [username, setUsername] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [toast, setToast] = useState<{ msg: string; tone: "ok" | "err" | "info" } | null>(null);
  const [expired, setExpired] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Memoized: an unmemoized flash made every toast dismissal re-render
  // AdminApp, which re-created `load` in the tabs and re-fetched reports.
  const flash = useCallback((msg: string, tone: "ok" | "err" | "info" = "ok") => {
    setToast({ msg, tone });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  // Any admin API 401 (session expired after 12h, or the server restarted
  // with a fresh DB) drops the stale "signed in" state and returns to the
  // sign-in screen instead of showing confusing load errors.
  useEffect(() => onAuthExpired(() => {
    setUsername(null);
    setExpired(true);
  }), []);

  useEffect(() => {
    fetch("/api/auth/me").then((r) => {
      if (r.ok) return r.json().then((me) => setUsername(me.username));
      setUsername(null);
    }).finally(() => setChecking(false));
  }, []);

  if (checking) return <div className="min-h-dvh"><Spinner label="Checking session…" /></div>;

  if (!username) return <LoginCard notice={expired ? "Your session expired — please sign in again." : null} onDone={(u) => { setUsername(u); setExpired(false); flash("Welcome back, " + u); }} />;

  return (
    <div className="min-h-dvh bg-stone-100">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3 max-[480px]:gap-2 max-[480px]:px-3 max-[480px]:py-2">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-stone-900 text-lg text-white">🔐</span>
          <div className="flex-1 min-w-0">
            <div className="truncate text-lg font-extrabold leading-tight">Admin · C3L Food Court</div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">Signed in as {username}</div>
          </div>
          <a href="/counter" className="btn-ghost shrink-0 !min-h-[44px] !px-3 !text-sm" title="Live phone orders — keep open at the counter">🧾 Counter</a>
          <a href="/qr" target="_blank" className="btn-ghost shrink-0 !min-h-[44px] !px-3 !text-sm" title="Print the customer ordering QR poster">📱 QR poster</a>
          <a href="/" className="btn-ghost shrink-0 !min-h-[44px] !px-4 !text-sm">🍽️ Ordering screen</a>
          <button
            onClick={async () => {
              await fetch("/api/auth/logout", { method: "POST" });
              setUsername(null);
            }}
            className="btn-ghost shrink-0 !min-h-[44px] !px-4 !text-sm"
          >
            Log out
          </button>
        </div>
        <div className="mx-auto flex max-w-7xl gap-1.5 overflow-x-auto no-scrollbar px-4 pb-2.5 max-[480px]:px-3">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`chip shrink-0 ${tab === t.id ? "chip-on" : "chip-off"}`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-4 max-[480px]:px-3">
        {tab === "overview" ? <Overview flash={flash} /> : null}
        {tab === "insights" ? <Insights flash={flash} /> : null}
        {tab === "orders" ? <OrdersTab flash={flash} /> : null}
        {tab === "menu" ? <MenuTab flash={flash} /> : null}
        {tab === "backup" ? <BackupTab flash={flash} /> : null}
        {tab === "settings" ? <SettingsTab flash={flash} onLogout={() => setUsername(null)} /> : null}
      </main>

      {toast ? <Toast msg={toast.msg} tone={toast.tone} /> : null}
    </div>
  );
}

function LoginCard({ notice, onDone }: { notice?: string | null; onDone: (username: string) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Login failed");
      onDone(data.username);
    } catch (e: any) {
      setErr(e.message ?? "Login failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-dvh place-items-center bg-stone-100 p-4">
      <form onSubmit={submit} className="card w-full max-w-sm p-7">
        <div className="mb-1 text-center text-4xl">🔐</div>
        <h1 className="mb-1 text-center text-2xl font-extrabold">Admin sign in</h1>
        <p className="mb-2 text-center text-sm text-stone-500">C3L Food Court management</p>
        {notice ? (
          <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-sm font-semibold text-amber-800">⏳ {notice}</div>
        ) : null}
        <label className="mb-3 block">
          <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-stone-400">Username</span>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoCapitalize="none"
            className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3.5 text-lg outline-none focus:border-rose-400 focus:bg-white"
            placeholder="admin"
          />
        </label>
        <label className="mb-4 block">
          <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-stone-400">Password</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3.5 text-lg outline-none focus:border-rose-400 focus:bg-white"
            placeholder="••••••"
          />
        </label>
        {err ? <div className="mb-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{err}</div> : null}
        <button disabled={busy} className="btn-primary w-full !text-lg">{busy ? "Signing in…" : "Sign in"}</button>
        <div className="mt-4 text-center text-xs text-stone-400">
          Owner / incharge access only. The password can be changed anytime in Settings after signing in.
        </div>
        <div className="mt-2 text-center">
          <a href="/" className="text-xs font-bold text-stone-500 underline">← back to ordering screen</a>
        </div>
      </form>
    </div>
  );
}
