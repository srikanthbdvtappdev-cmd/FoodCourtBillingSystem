"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MenuItemView, Stall } from "@/lib/types";
import { inr, orderCode, type FoodType } from "@/lib/types";
import { Spinner, Modal, EmptyState, Toast, FoodPhoto, VegMark } from "./ui";
import { foodImageFor } from "@/lib/food-images";
import { useCounterBillPrint, BILL_BARS } from "./counter-bills";

interface Bootstrap {
  mode: "sqlite" | "supabase";
  stalls: Stall[];
  items: MenuItemView[];
  settings: { hotel_name: string; upi_id: string; upi_payee_name: string };
}

const CART_KEY = "c3l_cart_v1";
type CartMap = Record<number, number>;

/** starred items — kept on this device (survives redeploys, which reset the DB) */
const FAV_KEY = "c3l_favs_v1";

function loadFavs(): Record<number, true> {
  try {
    const raw = JSON.parse(localStorage.getItem(FAV_KEY) ?? "[]");
    if (Array.isArray(raw)) {
      return Object.fromEntries(raw.filter((n): n is number => typeof n === "number").map((n) => [n, true as const]));
    }
  } catch {}
  return {};
}

/** pastel tile per stall so item cards are scannable at a glance */
const STALL_TONES = [
  "from-rose-100 to-orange-50 text-rose-600",
  "from-amber-100 to-yellow-50 text-amber-600",
  "from-sky-100 to-indigo-50 text-sky-600",
  "from-emerald-100 to-teal-50 text-emerald-600",
  "from-fuchsia-100 to-purple-50 text-fuchsia-600",
];
const stallTone = (id: number) => STALL_TONES[((id % STALL_TONES.length) + STALL_TONES.length) % STALL_TONES.length];

function loadCart(): CartMap {
  try { return JSON.parse(localStorage.getItem(CART_KEY) ?? "{}") as CartMap; } catch { return {}; }
}

export default function OrderScreen() {
  const router = useRouter();
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [stallFilter, setStallFilter] = useState(0);
  const [typeFilter, setTypeFilter] = useState<"all" | FoodType>("all");
  const [favOnly, setFavOnly] = useState(false);
  const [favs, setFavs] = useState<Record<number, true>>({});
  const [cart, setCart] = useState<CartMap>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: "ok" | "err" | "info" } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // payment flow state
  const [step, setStep] = useState<"cart" | "confirm" | "qr" | "receipt">("cart");
  const [busy, setBusy] = useState(false);
  const [order, setOrder] = useState<{ id: number; total: number; status: string; items: { item_id: number; name: string; qty: number; price: number; stall_name: string }[]; created_at: string; payment_method: string | null; customer: string | null; note: string | null; token: number | null } | null>(null);
  const [qr, setQr] = useState<{ dataUrl: string; upiUrl: string; upiId: string; payee: string } | null>(null);
  const [customer, setCustomer] = useState("");
  const [note, setNote] = useState("");

  // separate bill per counter — same logic as the staff voice screen
  // (see counter-bills.tsx): one bill per stall + a customer copy
  const { counterBills, printBills, portal: printPortal } =
    useCounterBillPrint(order, boot?.settings.hotel_name ?? "C3L Food Court");

  useEffect(() => {
    fetch("/api/bootstrap")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("load failed"))))
      .then(setBoot)
      .catch(() => setLoadErr("Could not load the menu. Please refresh."));
    setCart(loadCart());
    setFavs(loadFavs());
  }, []);

  // persist stars — but skip the very first run (favs is still empty before
  // loadFavs() lands, and writing then would wipe the saved stars)
  const favsHydrated = useRef(false);
  useEffect(() => {
    if (!favsHydrated.current) { favsHydrated.current = true; return; }
    try { localStorage.setItem(FAV_KEY, JSON.stringify(Object.keys(favs).map(Number))); } catch {}
  }, [favs]);

  const toggleFav = (id: number) => {
    setFavs((f) => {
      const next = { ...f };
      if (next[id]) delete next[id];
      else next[id] = true;
      return next;
    });
  };

  // cart arrived from the voice screen?
  useEffect(() => {
    const h = () => setCart(loadCart());
    window.addEventListener("c3l-cart", h);
    return () => window.removeEventListener("c3l-cart", h);
  }, []);

  const saveCart = useCallback((next: CartMap) => {
    setCart(next);
    localStorage.setItem(CART_KEY, JSON.stringify(next));
  }, []);

  const flash = useCallback((msg: string, tone: "ok" | "err" | "info" = "ok") => {
    setToast({ msg, tone });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const itemById = useMemo(() => new Map((boot?.items ?? []).map((i) => [i.id, i])), [boot]);
  const cartLines = useMemo(
    () =>
      Object.entries(cart)
        .map(([id, qty]) => ({ item: itemById.get(Number(id)), qty }))
        .filter((l): l is { item: MenuItemView; qty: number } => !!l.item && l.qty > 0)
        .sort((a, b) => (a.item.stall_name ?? "").localeCompare(b.item.stall_name ?? "")),
    [cart, itemById]
  );
  const cartCount = cartLines.reduce((s, l) => s + l.qty, 0);
  const cartTotal = cartLines.reduce((s, l) => s + l.qty * l.item.price, 0);

  const filtered = useMemo(() => {
    if (!boot) return [];
    const needle = q.trim().toLowerCase();
    return boot.items.filter((i) => {
      if (favOnly ? !favs[i.id] : stallFilter && i.stall_id !== stallFilter) return false;
      if (typeFilter !== "all" && i.type !== typeFilter) return false;
      if (needle) {
        if (!i.name.toLowerCase().includes(needle)) return false;
      }
      return true;
    });
  }, [boot, q, stallFilter, typeFilter, favOnly, favs]);

  const favCount = Object.keys(favs).length;

  const addItem = (id: number, delta: number) => {
    const next = { ...cart };
    const cur = next[id] ?? 0;
    const v = Math.max(0, Math.min(50, cur + delta));
    if (v === 0) delete next[id];
    else next[id] = v;
    saveCart(next);
  };

  const resetFlow = () => {
    setStep("cart"); setOrder(null); setQr(null); setCustomer(""); setNote("");
    saveCart({});
    setCartOpen(false);
  };

  // ---- checkout actions ----
  const createOrder = async (status: "awaiting_payment" | "paid", method: string) => {
    if (!cartLines.length) return null;
    setBusy(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cartLines.map((l) => ({ item_id: l.item.id, qty: l.qty })),
          customer: customer.trim() || null,
          note: note.trim() || null,
          payment_method: method,
          status,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not place the order");
      return data.order;
    } catch (e: any) {
      flash(e.message ?? "Could not place the order", "err");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const startUpi = async (): Promise<void> => {
    const o = await createOrder("awaiting_payment", "upi");
    if (!o) return;
    setOrder(o);
    setBusy(true);
    try {
      const res = await fetch(`/api/upi-qr?amount=${o.total}&note=${encodeURIComponent(`Order ${orderCode(o.id)} ${boot?.settings.hotel_name ?? ""}`)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "QR failed");
      setQr(data);
      setStep("qr");
    } catch (e: any) {
      flash(e.message ?? "Could not make the QR code", "err");
    } finally {
      setBusy(false);
    }
  };

  /** Speed lane: one tap from the home screen straight to the UPI QR. */
  const quickUpi = async () => {
    if (!cartLines.length || busy) return;
    setCartOpen(true); // drawer opens first so the QR is visible immediately
    await startUpi();
  };

  const startCash = async () => {
    const o = await createOrder("paid", "cash");
    if (!o) return;
    setOrder(o);
    setStep("receipt");
    flash("Order placed — collect the cash", "ok");
  };

  const confirmUpiPaid = async () => {
    if (!order) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/orders/${order.id}/paid`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not update the order");
      setOrder({ ...order, status: "paid" });
      setStep("receipt");
      flash("Payment recorded", "ok");
    } catch (e: any) {
      flash(e.message ?? "Could not update the order", "err");
    } finally {
      setBusy(false);
    }
  };

  if (loadErr) {
    return <div className="flex min-h-dvh items-center justify-center p-8 text-[13.5px] text-stone-600">{loadErr}</div>;
  }
  if (!boot) {
    return <div className="min-h-dvh"><Spinner label="Loading the menu…" /></div>;
  }

  const stalls = [{ id: 0, name: "All stalls", emoji: "🍽️" }, ...boot.stalls];

  return (
    <div className="min-h-dvh pb-40">
      {/* ---------- header ---------- */}
      <header className="sticky top-0 z-30 border-b border-stone-200/70 bg-white/90 backdrop-blur-xl">
        <div className="h-1.5 bg-gradient-to-r from-rose-600 via-orange-500 to-amber-400" />
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3 max-[480px]:gap-2 max-[480px]:px-3 max-[480px]:py-2">
          <Link href="/" className="flex items-center gap-2.5 transition-transform active:scale-95">
            <span className="grid h-8 w-8 place-items-center rounded-2xl bg-gradient-to-br from-rose-600 to-orange-500 text-[17px] text-white shadow-lg shadow-rose-600/30">🍽️</span>
            <span>
              <span className="block text-[13.5px] font-extrabold leading-tight text-stone-900">{boot.settings.hotel_name}</span>
              <span className="block text-[10.5px] font-semibold uppercase tracking-wider text-stone-400 max-[480px]:hidden">Menu · Staff voice · UPI</span>
            </span>
          </Link>

          <div className="order-3 w-full max-[480px]:order-2 sm:order-2 sm:w-auto sm:flex-1">
            <div className="relative">
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search 100+ items — try “puri”, “pancake”, “biryani”…"
                className="w-full rounded-full border border-stone-200 bg-stone-50 py-2.5 pl-9 pr-8 text-[13.5px] outline-none transition focus:border-rose-400 focus:bg-white focus:ring-4 focus:ring-rose-100 max-[480px]:py-2"
              />
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] text-stone-400">🔍</span>
              {q ? (
                <button onClick={() => setQ("")} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-stone-200 px-2.5 text-[11px] font-bold text-stone-600">✕</button>
              ) : null}
            </div>
          </div>

          {/* mic — its own full-width row BELOW the search bar on phones;
              inline to the right of the search bar on tablets and laptops */}
          <Link
            href="/voice"
            title="Owner / incharge repeats the customer's order"
            className="btn-dark order-1 ml-auto !min-h-[40px] !px-4 !text-[12.5px] max-[480px]:order-3 max-[480px]:ml-0 max-[480px]:w-full max-[480px]:!min-h-[46px] sm:order-3"
          >
            <span className="text-[15px]">🎙️</span><span>Counter voice</span>
          </Link>

          <div className="order-2 flex items-center gap-2 max-[480px]:order-1 max-[480px]:ml-auto sm:order-4">
            <button
              onClick={() => { setStep("cart"); setCartOpen(true); }}
              className="btn-primary relative !min-h-[40px] !px-4 !text-[12.5px]"
            >
              <span className="text-[15px]">🛒</span>
              {cartCount > 0 ? (
                <span key={cartCount} className="animate-pop absolute -right-1.5 -top-1.5 grid min-w-5 place-items-center rounded-full bg-stone-900 px-1 text-[10.5px] font-extrabold text-white ring-2 ring-white">
                  {cartCount}
                </span>
              ) : null}
              <span className="tabular-nums">{cartCount ? inr(cartTotal) : "Cart"}</span>
            </button>
            <Link href="/admin" title="Admin" className="grid h-7 w-7 place-items-center rounded-2xl border border-stone-200 bg-white text-[15px] text-stone-500 hover:text-stone-800">⚙️</Link>
          </div>
        </div>

        {/* filters — big thumb-friendly chips with live item counts */}
        <div className="mx-auto flex max-w-7xl items-center gap-2 overflow-x-auto no-scrollbar px-4 pb-3 max-[480px]:px-3 max-[480px]:pb-2">
          <button
            onClick={() => setFavOnly((v) => !v)}
            className={`chip shrink-0 !py-1.5 !text-[12.5px] ${favOnly ? "chip-on" : "chip-off"}`}
          >
            <span className="text-[13.5px]">⭐</span> Favs
            <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-extrabold tabular-nums ${favOnly ? "bg-white/25 text-white" : "bg-stone-100 text-stone-500"}`}>{favCount}</span>
          </button>
          {stalls.map((s) => {
            const on = !favOnly && stallFilter === s.id;
            const count = s.id === 0 ? boot.items.length : boot.items.filter((i) => i.stall_id === s.id).length;
            return (
              <button key={s.id} onClick={() => { setStallFilter(s.id); setFavOnly(false); }} className={`chip shrink-0 !py-1.5 !text-[12.5px] ${on ? "chip-on" : "chip-off"}`}>
                <span className="text-[13.5px]">{s.emoji ?? "🍽️"}</span> {s.name}
                <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-extrabold tabular-nums ${on ? "bg-white/25 text-white" : "bg-stone-100 text-stone-500"}`}>{count}</span>
              </button>
            );
          })}
          <span className="mx-1 h-8 w-px shrink-0 bg-stone-200" />
          {[["all", "All", "🍽"], ["veg", "Veg", "●"], ["egg", "Egg", "◗"], ["nonveg", "Non-veg", "▲"]].map(([t, label, sym]) => (
            <button key={t} onClick={() => setTypeFilter(t as any)} className={`chip shrink-0 !py-1.5 !text-[12.5px] ${typeFilter === t ? "chip-on" : "chip-off"}`}>
              {sym} {label}
            </button>
          ))}
        </div>
      </header>

      {/* ---------- item grid ---------- */}
      <main className="mx-auto max-w-7xl px-4 pt-4 max-[480px]:px-3">
        {filtered.length === 0 ? (
          favOnly && favCount === 0 ? (
            <EmptyState
              emoji="⭐"
              title="No favorites yet"
              hint="Tap the ☆ on any dish to pin it here — your fastest sellers, one tap away."
            />
          ) : (
          <EmptyState
            emoji="🔍"
            title="No matching items"
            hint={`Nothing found for “${q || "…"}”. Check the spelling — or open 🎙 Counter voice and repeat the order there.`}
          />
          )
        ) : (
          <>
            <div className="mb-2 px-1 text-[11px] font-semibold text-stone-500">
              {filtered.length} item{filtered.length > 1 ? "s" : ""}
              {favOnly ? " in favorites" : ""}
              {q ? ` for “${q}”` : ""}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5 max-[480px]:gap-2.5">
              {filtered.map((i, ix) => {
                const qty = cart[i.id] ?? 0;
                const img = foodImageFor(i.name);
                return (
                  <div
                    key={i.id}
                    style={{ animationDelay: `${Math.min(ix, 14) * 25}ms` }}
                    className={`card animate-fade-up press-zoom relative flex flex-col overflow-hidden transition-all duration-200 ${
                      qty ? "!border-rose-400 shadow-lg shadow-rose-600/10 ring-2 ring-rose-200" : "hover:-translate-y-0.5 hover:shadow-lg"
                    }`}
                  >
                    {/* photo — tapping the picture adds the item (biggest target on the card) */}
                    <button onClick={() => addItem(i.id, 1)} className="relative block w-full overflow-hidden bg-stone-100 aspect-[2.2/1] max-[480px]:aspect-[1.8/1]" aria-label={`Add ${i.name}`}>
                      {img ? (
                        <FoodPhoto src={img} alt={i.name} emoji={i.stall_emoji ?? "🍽️"} />
                      ) : (
                        <span className={`grid h-full w-full place-items-center bg-gradient-to-br text-[34px] ${stallTone(i.stall_id)}`}>{i.stall_emoji ?? "🍽️"}</span>
                      )}
                      <span className="absolute left-2 top-2"><VegMark type={i.type} /></span>
                      {qty > 0 ? (
                        <span key={qty} className="animate-pop absolute bottom-2 right-2 grid h-6 min-w-6 place-items-center rounded-full bg-gradient-to-br from-rose-600 to-orange-500 px-2 text-[13.5px] font-extrabold text-white shadow-lg shadow-rose-600/40 ring-2 ring-white">{qty}</span>
                      ) : null}
                      <span className="absolute bottom-2 left-2 rounded-full bg-white/95 px-2 py-0.5 text-[12.5px] font-extrabold tabular-nums text-stone-900 shadow-md backdrop-blur-sm">{inr(i.price)}</span>
                    </button>
                    {/* star — favorite toggle; sits over the photo corner but is a
                        SIBLING of the photo button (buttons can't nest) */}
                    <button
                      onClick={() => toggleFav(i.id)}
                      aria-pressed={!!favs[i.id]}
                      aria-label={favs[i.id] ? `Remove ${i.name} from favorites` : `Add ${i.name} to favorites`}
                      className={`absolute right-2 top-2 z-10 grid h-7 w-7 place-items-center rounded-full text-[15px] shadow-md transition active:scale-90 ${
                        favs[i.id]
                          ? "bg-amber-400 text-white shadow-amber-500/40"
                          : "bg-white/90 text-stone-400 backdrop-blur-sm"
                      }`}
                    >
                      {favs[i.id] ? "★" : "☆"}
                    </button>
                    {/* name + add */}
                    <div className="flex flex-1 flex-col gap-2 p-3 max-[480px]:p-2.5">
                      <button onClick={() => addItem(i.id, 1)} className="flex-1 text-left">
                        <div className="text-[12.5px] font-bold leading-snug text-stone-900">{i.name}</div>
                        <div className="mt-0.5 text-[10.5px] font-medium text-stone-500">{i.stall_name} · {i.category}</div>
                      </button>
                      {qty > 0 ? (
                        <div className="flex w-full items-center justify-between rounded-2xl bg-gradient-to-r from-rose-600 to-orange-500 p-1.5 text-white shadow-md shadow-rose-600/30">
                          <button onClick={() => addItem(i.id, -1)} className="grid h-7 w-8 place-items-center rounded-xl text-[17px] font-black active:scale-90" aria-label={`Remove one ${i.name}`}>−</button>
                          <span key={qty} className="animate-pop text-[17px] font-extrabold tabular-nums">{qty}</span>
                          <button onClick={() => addItem(i.id, 1)} className="grid h-7 w-8 place-items-center rounded-xl text-[17px] font-black active:scale-90" aria-label={`Add one more ${i.name}`}>+</button>
                        </div>
                      ) : (
                        <button onClick={() => addItem(i.id, 1)} className="btn-primary w-full !min-h-[40px] !rounded-2xl !text-[12.5px]">Add +</button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </main>

      {/* ---------- cart drawer ---------- */}
      {cartOpen ? (
        <div className="fixed inset-0 z-40 flex justify-end bg-stone-900/45 backdrop-blur-[2px]" onClick={() => setCartOpen(false)}>
          <div
            className="animate-slide-in flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
              <div className="text-[15px] font-extrabold">
                {step === "cart" ? "Your order" : step === "confirm" ? "Confirm & pay" : step === "qr" ? "Scan to pay" : "Receipt"}
              </div>
              <button onClick={() => setCartOpen(false)} className="grid h-6 w-6 place-items-center rounded-full bg-stone-100 text-[15px]">✕</button>
            </div>

            {/* STEP: cart list */}
            {step === "cart" ? (
              <>
                <div className="flex-1 overflow-y-auto px-5 py-3">
                  {cartLines.length === 0 ? (
                    <EmptyState emoji="🛒" title="Cart is empty" hint="Tap items on the menu, or repeat it on the counter voice screen." />
                  ) : (
                    cartLines.map((l) => (
                      <div key={l.item.id} className="flex items-center gap-3 border-b border-stone-100 py-3">
                        <span className="h-7 w-7 shrink-0 overflow-hidden rounded-xl bg-stone-100">
                          <FoodPhoto src={foodImageFor(l.item.name)} alt={l.item.name} emoji={l.item.stall_emoji ?? "🍽️"} className="!h-7 !w-7" />
                        </span>
                        <div className="flex-1">
                          <div className="font-bold leading-tight text-stone-900">{l.item.name}</div>
                          <div className="text-[10.5px] text-stone-500">{l.item.stall_name} · {inr(l.item.price)} each</div>
                        </div>
                        <div className="flex items-center gap-2 rounded-2xl border border-stone-200 p-1">
                          <button onClick={() => addItem(l.item.id, -1)} className="grid h-6 w-7 place-items-center text-[15px] font-black text-stone-600 active:scale-90">−</button>
                          <span className="w-6 text-center text-[13.5px] font-extrabold tabular-nums">{l.qty}</span>
                          <button onClick={() => addItem(l.item.id, 1)} className="grid h-6 w-7 place-items-center text-[15px] font-black text-stone-600 active:scale-90">+</button>
                        </div>
                        <div className="w-16 text-right text-[13.5px] font-extrabold tabular-nums">{inr(l.qty * l.item.price)}</div>
                      </div>
                    ))
                  )}
                </div>
                {cartLines.length > 0 ? (
                  <div className="border-t border-stone-200 p-5">
                    <div className="mb-3 flex items-center justify-between text-[13.5px]">
                      <span className="font-semibold text-stone-600">Total ({cartCount} items)</span>
                      <span className="text-[21px] font-extrabold tabular-nums text-stone-900">{inr(cartTotal)}</span>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => saveCart({})} className="btn-ghost !min-h-[44px] flex-1 !text-[12.5px]">Clear</button>
                      <button onClick={() => setStep("confirm")} className="btn-primary flex-[2] !text-[13.5px]">Checkout →</button>
                    </div>
                  </div>
                ) : null}
              </>
            ) : null}

            {/* STEP: confirm */}
            {step === "confirm" ? (
              <div className="flex-1 overflow-y-auto px-5 py-4">
                <div className="card mb-4 p-4">
                  {cartLines.map((l) => (
                    <div key={l.item.id} className="flex justify-between py-1 text-stone-700">
                      <span>{l.qty} × {l.item.name}</span>
                      <span className="tabular-nums font-semibold">{inr(l.qty * l.item.price)}</span>
                    </div>
                  ))}
                  <div className="mt-2 flex justify-between border-t border-stone-200 pt-2 text-[15px] font-extrabold">
                    <span>Total</span><span className="tabular-nums">{inr(cartTotal)}</span>
                  </div>
                </div>
                <label className="mb-3 block">
                  <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-stone-400">Customer name / table (optional)</span>
                  <input value={customer} onChange={(e) => setCustomer(e.target.value)} className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-[13.5px] outline-none transition focus:border-rose-400 focus:bg-white focus:ring-4 focus:ring-rose-100" placeholder="e.g. Ramesh / Table 4" />
                </label>
                <label className="mb-4 block">
                  <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-stone-400">Note for the kitchen (optional)</span>
                  <input value={note} onChange={(e) => setNote(e.target.value)} className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-[13.5px] outline-none transition focus:border-rose-400 focus:bg-white focus:ring-4 focus:ring-rose-100" placeholder="e.g. less spicy" />
                </label>
                <div className="grid gap-2">
                  <button disabled={busy} onClick={startUpi} className="btn-primary !text-[13.5px]">
                    {busy ? "Creating order…" : `📱 Pay by UPI · ${inr(cartTotal)}`}
                  </button>
                  <button disabled={busy} onClick={startCash} className="btn-ghost !text-[13.5px]">
                    💵 Cash instead
                  </button>
                  <button onClick={() => setStep("cart")} className="btn !min-h-[36px] !text-[12.5px] text-stone-500">← Back to cart</button>
                </div>
              </div>
            ) : null}

            {/* STEP: QR */}
            {step === "qr" && order && qr ? (
              <div className="flex-1 overflow-y-auto p-5 text-center">
                <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">Order {orderCode(order.id)}</div>
                {order.token != null ? (
                  <div className="mt-1 text-[13px] font-extrabold uppercase tracking-[3px] text-rose-600">Token {order.token}</div>
                ) : null}
                <div className="my-1 text-[27.5px] font-extrabold tabular-nums text-stone-900">{inr(order.total)}</div>
                <div className="mb-4 text-[11px] text-stone-500">Scan with any UPI app</div>
                <div className="mx-auto w-fit rounded-3xl border-4 border-stone-900 bg-white p-3 shadow-xl">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={qr.dataUrl} alt="UPI QR" width={280} height={280} className="rounded-xl" />
                </div>
                <div className="mt-3 text-[11px] font-semibold text-stone-600">
                  Paying to: <span className="font-extrabold text-stone-900">{qr.payee}</span> · {qr.upiId}
                </div>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <a href={qr.upiUrl} className="btn-ghost !min-h-[36px] !px-3 !text-[11px]">Open UPI app</a>
                  <button onClick={confirmUpiPaid} disabled={busy} className="btn-primary !min-h-[44px] !text-[13.5px]">✓ Payment received</button>
                </div>
                <button onClick={() => setCartOpen(false)} className="mt-3 text-[11px] font-semibold text-stone-400">Keep QR open · close</button>
              </div>
            ) : null}

            {/* STEP: receipt — a separate bill per counter */}
            {step === "receipt" && order ? (
              <div className="flex-1 overflow-y-auto p-5">
                <div className="mb-4 text-center">
                  <div className="text-[34px]">🎉</div>
                  <div className="text-[15px] font-extrabold text-stone-900">Order {orderCode(order.id)} placed</div>
                  {order.token != null ? (
                    <div className="mt-1 text-[15px] font-extrabold uppercase tracking-[3px] text-rose-600">Token {order.token} — wait for this number</div>
                  ) : null}
                  <div className="text-[11px] text-stone-500">
                    {new Date(order.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · {order.payment_method === "cash" ? "Cash" : "UPI"} ·{" "}
                    {counterBills.length} counter bill{counterBills.length > 1 ? "s" : ""} + customer copy
                  </div>
                </div>

                {/* one bill per counter — colour-coded so counters tell slips apart */}
                {counterBills.map((b, i) => (
                  <div key={b.stall} data-testid="counter-bill" className="mb-3 overflow-hidden rounded-2xl border-2 border-stone-900 bg-white text-stone-900">
                    <div className={`h-2 bg-gradient-to-r ${BILL_BARS[i % BILL_BARS.length]}`} />
                    <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[10.5px] font-bold uppercase tracking-wider text-stone-400">Counter bill {i + 1} of {counterBills.length}</div>
                        <div className="text-[13.5px] font-extrabold leading-tight">{b.stall}</div>
                      </div>
                      <button onClick={() => printBills(i)} className="no-print shrink-0 rounded-xl border border-stone-200 px-3 py-2 text-[11px] font-bold text-stone-600 active:scale-95">🖨️ Print</button>
                    </div>
                    <div className="my-2 border-t border-dashed border-stone-400" />
                    {b.lines.map((l, idx) => (
                      <div key={idx} className="flex justify-between gap-3 text-[11px]">
                        <span>{l.qty} × {l.name}</span>
                        <span className="tabular-nums">{inr(l.qty * l.price)}</span>
                      </div>
                    ))}
                    <div className="my-2 border-t border-dashed border-stone-400" />
                    <div className="flex justify-between font-extrabold">
                      <span>Counter total</span><span className="tabular-nums">{inr(b.subtotal)}</span>
                    </div>
                    <div className="text-[10.5px] text-stone-500">of {inr(order.total)} full order {orderCode(order.id)}</div>
                    </div>
                  </div>
                ))}

                {/* customer copy — every item with the grand total */}
                <div id="receipt" className="card p-4 text-stone-900">
                  <div className="text-center font-extrabold">{boot.settings.hotel_name}</div>
                  <div className="text-center text-[10.5px]">Customer copy · {orderCode(order.id)} · {new Date(order.created_at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}</div>
                  {order.customer ? <div className="text-center text-[10.5px]">For: {order.customer}</div> : null}
                  <div className="my-2 border-t border-dashed border-stone-400" />
                  {order.items.map((l, idx) => (
                    <div key={idx} className="flex justify-between text-[11px]">
                      <span>{l.qty} × {l.name} <span className="text-stone-400">({l.stall_name})</span></span>
                      <span className="tabular-nums">{inr(l.qty * l.price)}</span>
                    </div>
                  ))}
                  <div className="my-2 border-t border-dashed border-stone-400" />
                  <div className="flex justify-between text-[13.5px] font-extrabold">
                    <span>TOTAL</span><span className="tabular-nums">{inr(order.total)}</span>
                  </div>
                  <div className="mt-1 text-[10.5px]">Paid by {order.payment_method === "cash" ? "CASH" : "UPI"}{order.note ? ` · Note: ${order.note}` : ""}</div>
                  <div className="mt-2 text-center text-[10.5px]">Thank you! Visit again · {boot.settings.hotel_name}</div>
                  <button onClick={() => printBills("customer")} className="no-print mt-3 w-full rounded-xl border border-stone-200 px-3 py-2 text-[11px] font-bold text-stone-600 active:scale-95">🖨️ Print customer copy</button>
                </div>

                <div className="mt-4 grid gap-2">
                  <button onClick={() => printBills("all")} className="btn-dark !text-[13.5px]">🖨️ Print all bills ({counterBills.length + 1})</button>
                  <button onClick={resetFlow} className="btn-primary !text-[13.5px]">New order</button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* ---------- sticky quick-pay bar (speed lane) ---------- */}
      {cartCount > 0 && !cartOpen ? (
        <div className="fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-8 [background:linear-gradient(to_top,rgba(28,25,23,0.12),transparent)] max-[480px]:px-2">
          <div className="mx-auto flex max-w-7xl items-center gap-2 rounded-[26px] bg-gradient-to-r from-stone-900 to-stone-800 p-3 text-white shadow-2xl shadow-stone-900/30 max-[480px]:p-2">
            <button onClick={() => { setStep("cart"); setCartOpen(true); }} className="flex min-h-[48px] flex-1 items-center gap-3 rounded-[20px] px-2 text-left transition active:scale-[0.98]">
              <span className="relative grid h-8 w-8 place-items-center rounded-2xl bg-white/10 text-[15px]">
                🛒
                <span className="absolute -right-1.5 -top-1.5 grid min-w-5 place-items-center rounded-full bg-rose-600 px-1 text-[10.5px] font-extrabold ring-2 ring-stone-900">{cartCount}</span>
              </span>
              <span>
                <span className="block text-[10.5px] font-bold uppercase tracking-wider text-stone-400">{cartCount} item{cartCount > 1 ? "s" : ""} in cart</span>
                <span className="block text-[17px] font-extrabold leading-tight tabular-nums">{inr(cartTotal)}</span>
              </span>
            </button>
            <button onClick={quickUpi} disabled={busy} className="btn-primary !min-h-[44px] flex-[1.2] !text-[13.5px]">
              {busy ? "…" : <>📱 Pay {inr(cartTotal)}</>}
            </button>
          </div>
        </div>
      ) : null}

      {toast ? <Toast msg={toast.msg} tone={toast.tone} /> : null}

      {/* hidden print strip — thermal-style counter-bill slips the printer
          sees; managed by useCounterBillPrint (counter-bills.tsx) */}
      {printPortal}
    </div>
  );
}
