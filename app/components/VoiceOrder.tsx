"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import type { MenuItemView } from "@/lib/types";
import { inr, orderCode } from "@/lib/types";
import { parseOrderText, splitQtyAndQuery, standaloneQty, suggest, type VoiceMatch } from "@/lib/parser";
import { foodImageFor } from "@/lib/food-images";
import { useCounterBillPrint, BILL_BARS, type BillLine } from "./counter-bills";
import { Spinner, Toast, TypeBadge, FoodPhoto } from "./ui";

const CART_KEY = "c3l_cart_v1";

interface DraftLine { item: MenuItemView; qty: number; defaultedVariant: boolean; fuzzyHeard?: string | null }

type Step = "listen" | "pay" | "qr" | "receipt";

interface PlacedOrder {
  id: number;
  total: number;
  status: string;
  payment_method: string | null;
  customer: string | null;
  note: string | null;
  created_at: string;
  items: BillLine[];
  token: number | null;
}

/**
 * Counter voice order — THE fast lane, staff-operated by design.
 * At the counter customers talk over each other, so the mic is not for them:
 * the owner / incharge listens to the customer, then repeats the final order
 * into the tablet. Charge (UPI QR / cash) and print — all on this one screen.
 * The receipt splits into one bill per counter (stall) plus a customer copy,
 * so every counter gets its own slip. The mic keeps listening across steps,
 * so extra items can be added any time.
 */
export default function VoiceOrder() {
  const [items, setItems] = useState<MenuItemView[] | null>(null);
  const [hotelName, setHotelName] = useState("C3L Food Court");
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(true);
  const [interim, setInterim] = useState("");
  const [heard, setHeard] = useState<string[]>([]);
  const [draft, setDraft] = useState<DraftLine[]>([]);
  const [chips, setChips] = useState<{ word: string; open: boolean }[]>([]);
  const [typed, setTyped] = useState("");
  // autocomplete for the type box
  const [sugOpen, setSugOpen] = useState(false);
  const [sugIdx, setSugIdx] = useState(0);
  const [toast, setToast] = useState<{ msg: string; tone: "ok" | "err" | "info" } | null>(null);
  const [micErr, setMicErr] = useState<string | null>(null);
  const [pendingQty, setPendingQty] = useState<number | null>(null);
  const [inIframe, setInIframe] = useState(false);

  // checkout flow
  const [step, setStep] = useState<Step>("listen");
  const [busy, setBusy] = useState(false);
  const [order, setOrder] = useState<PlacedOrder | null>(null);
  const [qr, setQr] = useState<{ dataUrl: string; upiUrl: string; upiId: string; payee: string } | null>(null);
  const [customer, setCustomer] = useState("");
  const [note, setNote] = useState("");

  // per-counter bill printing — shared with the customer ordering screen
  // (see counter-bills.tsx): slips render into a hidden #print-bills strip
  // attached to <body>; only the printer ever sees it (see globals.css)
  const { counterBills, printBills, portal: printPortal } = useCounterBillPrint(order, hotelName);

  const recRef = useRef<any>(null);
  const createRecRef = useRef<(() => any) | null>(null);
  const listeningRef = useRef(false);
  const itemsRef = useRef<MenuItemView[] | null>(null);
  const pendingQtyRef = useRef<number | null>(null);
  const typeInputRef = useRef<HTMLInputElement>(null);
  itemsRef.current = items;

  // pinned-list feedback: flash the rows the mic just changed + a one-line
  // "added" note, so the speaker always SEES what was recognised — no scrolling
  const listRef = useRef<HTMLDivElement>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const addedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [flashIds, setFlashIds] = useState<Set<number>>(new Set());
  const [lastAdded, setLastAdded] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/bootstrap")
      .then((r) => r.json())
      .then((b) => { setItems(b.items); setHotelName(b.settings.hotel_name); })
      .catch(() => setToast({ msg: "Could not load the menu", tone: "err" }));

    // running inside the preview panel or another frame? frames can block the
    // mic — remember it so the error banner can offer "open in a new tab"
    setInIframe(window.self !== window.top);

    // if the browser already has mic permission DENIED for this site, say so
    // right away instead of a silently dead mic
    let micPerm: any = null;
    try { micPerm = (navigator as any).permissions?.query?.({ name: "microphone" }); } catch {}
    if (micPerm?.then) {
      micPerm
        .then((st: any) => {
          if (st?.state === "denied") {
            setMicErr("Mic is blocked for this site. Tap the 🔒 / ⓘ icon near the address bar → Microphone → Allow, then reload this page.");
          }
        })
        .catch(() => {});
    }

    const SR = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    if (!SR) { setSupported(false); return; }

    // ---- self-healing speech engine ----
    // Chrome ends the session on silence / network blips; restarting at the
    // wrong moment throws and can wedge the engine (mic “stops listening”
    // while the UI still shows listening). So: delay every restart, rebuild
    // the instance when start() fails, and watch for a fully silent engine
    // and force-recover it.
    let restartTimer: ReturnType<typeof setTimeout> | null = null;
    let hardFails = 0;
    let lastEvent = Date.now();
    let watchdog: ReturnType<typeof setInterval> | null = null;

    const clearRestart = () => { if (restartTimer) { clearTimeout(restartTimer); restartTimer = null; } };

    const giveUp = () => {
      clearRestart();
      listeningRef.current = false;
      setListening(false);
      setInterim("");
      setMicErr("The mic kept dropping. Check the internet connection, then tap the mic again — or reload the page.");
    };

    const tryStart = (): boolean => {
      const rec = recRef.current;
      if (!rec) return false;
      try {
        rec.start();
        lastEvent = Date.now();
        return true;
      } catch (err: any) {
        if (err?.name === "InvalidStateError") { lastEvent = Date.now(); return true; } // engine already running
        // wedged instance — rebuild it and start fresh
        try { rec.stop(); } catch {}
        try {
          recRef.current = createRec();
          recRef.current.start();
          lastEvent = Date.now();
          return true;
        } catch { return false; }
      }
    };

    const scheduleRestart = (delay: number) => {
      clearRestart();
      restartTimer = setTimeout(() => {
        if (!listeningRef.current) return;
        if (tryStart()) { hardFails = 0; return; }
        hardFails++;
        if (hardFails >= 4) { giveUp(); return; }
        scheduleRestart(700);
      }, delay);
    };

    const createRec = (): any => {
      const rec = new SR();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "en-IN";
      rec.onstart = () => { hardFails = 0; lastEvent = Date.now(); };
      rec.onresult = (e: any) => {
        lastEvent = Date.now();
        let interimText = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const t = e.results[i][0].transcript;
          if (e.results[i].isFinal) handleUtterance(t);
          else interimText += t;
        }
        setInterim(interimText);
      };
      rec.onerror = (e: any) => {
        lastEvent = Date.now();
        if (e.error === "not-allowed" || e.error === "service-not-allowed") {
          setMicErr("Mic is blocked. Tap the 🔒 / ⓘ icon near the address bar → Microphone → Allow (or Site settings → reset), then reload. Note: inside the preview panel the mic can be blocked — open the app in a new tab.");
          stopListening();
        } else if (e.error === "audio-capture") {
          setMicErr("No microphone found on this device. Check that a mic is connected and not used by another app.");
          stopListening();
        } else if (e.error === "network") {
          // transient — the auto-restart retries; only give up if it persists
          setToast({ msg: "Speech hiccup — reconnecting…", tone: "info" });
          setTimeout(() => setToast(null), 2400);
        }
        // "no-speech" / "aborted" are normal cycle endings — onend restarts
      };
      rec.onend = () => {
        lastEvent = Date.now();
        setInterim("");
        if (listeningRef.current) scheduleRestart(300);
      };
      return rec;
    };

    createRecRef.current = createRec;
    recRef.current = createRec();

    // engine alive but fully silent (wedged) → force-rebuild it
    watchdog = setInterval(() => {
      if (!listeningRef.current) return;
      if (Date.now() - lastEvent < 20000) return;
      try { recRef.current?.stop(); } catch {}
      if (tryStart()) { hardFails = 0; }
    }, 5000);

    return () => {
      listeningRef.current = false;
      clearRestart();
      if (watchdog) clearInterval(watchdog);
      try { recRef.current?.stop(); } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flash = (msg: string, tone: "ok" | "err" | "info" = "ok") => {
    setToast({ msg, tone });
    setTimeout(() => setToast(null), 2400);
  };

  /** Highlight the rows the mic / type box just added and scroll them into
   *  view inside the pinned panel — instant confirmation while speaking. */
  const confirmAdded = useCallback((ids: number[], label: string) => {
    setFlashIds(new Set(ids));
    setLastAdded(label);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    if (addedTimer.current) clearTimeout(addedTimer.current);
    flashTimer.current = setTimeout(() => setFlashIds(new Set()), 1600);
    addedTimer.current = setTimeout(() => setLastAdded(null), 3800);
    setTimeout(() => {
      const el = listRef.current;
      if (!el) return;
      // scroll so the NEWEST row is fully visible (not just its top edge)
      const row = el.querySelector<HTMLElement>(`[data-row="${ids[ids.length - 1]}"]`);
      if (row) {
        const need = row.offsetTop + row.offsetHeight - el.clientHeight + 8;
        if (need > el.scrollTop || row.offsetTop - 8 < el.scrollTop) {
          el.scrollTo({ top: Math.max(0, need), behavior: "smooth" });
        }
      } else el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    }, 60);
  }, []);

  useEffect(() => () => {
    if (flashTimer.current) clearTimeout(flashTimer.current);
    if (addedTimer.current) clearTimeout(addedTimer.current);
  }, []);

  const addMatches = useCallback((matches: VoiceMatch[], leftovers: string[]) => {
    if (matches.length) {
      confirmAdded(
        matches.map((m) => m.item.id),
        matches.map((m) => `${m.item.name} ×${m.qty}`).join(" + ")
      );
      setDraft((prev) => {
        // pure updater: never mutate prev's objects (StrictMode double-invokes
        // updaters in dev — in-place mutation doubles the increments)
        let next = prev.map((d) => ({ ...d }));
        for (const m of matches) {
          const idx = next.findIndex((d) => d.item.id === m.item.id);
          if (idx >= 0) next[idx] = { ...next[idx], qty: Math.min(50, next[idx].qty + m.qty), fuzzyHeard: next[idx].fuzzyHeard ?? m.fuzzyHeard ?? null };
          else next.push({ item: m.item, qty: m.qty, defaultedVariant: m.defaultedVariant, fuzzyHeard: m.fuzzyHeard ?? null });
        }
        return next;
      });
    }
    if (leftovers.length) {
      setChips((prev) => [...leftovers.map((w) => ({ word: w, open: false })), ...prev].slice(0, 12));
    }
  }, [confirmAdded]);

  const handleUtterance = useCallback((text: string) => {
    const its = itemsRef.current;
    if (!its) return;
    setHeard((prev) => [text.trim(), ...prev].slice(0, 8));
    const { matches, leftovers } = parseOrderText(text, its);

    // A lone quantity ("two" [pause] then the item): remember it and apply
    // to the next utterance that matches items without its own number.
    if (!matches.length) {
      const q = standaloneQty(text);
      if (q) {
        pendingQtyRef.current = q;
        setPendingQty(q);
        return; // bare number — nothing to add yet, no chips either
      }
    }
    if (pendingQtyRef.current) {
      const q = pendingQtyRef.current;
      let used = false;
      for (const m of matches) {
        if (!m.qtyExplicit) { m.qty = q; used = true; }
      }
      if (used || matches.length) { pendingQtyRef.current = null; setPendingQty(null); }
    }
    addMatches(matches, leftovers);
  }, [addMatches]);

  const startListening = () => {
    setMicErr(null);
    const rec = recRef.current;
    if (!rec) return;
    listeningRef.current = true;
    let ok = false;
    try { rec.start(); ok = true; }
    catch (err: any) {
      if (err?.name === "InvalidStateError") ok = true; // engine already running
      else {
        // engine wedged (e.g. tapped again too quickly) — rebuild it
        try { rec.stop(); } catch {}
        try {
          recRef.current = createRecRef.current?.() ?? rec;
          recRef.current.start();
          ok = true;
        } catch { ok = false; }
      }
    }
    setListening(ok);
    if (!ok) {
      listeningRef.current = false;
      setMicErr("Couldn’t start the mic. Reload the page, or check mic permission in the browser. The search box at the top still works.");
    }
  };
  const stopListening = () => {
    listeningRef.current = false;
    try { recRef.current?.stop(); } catch {}
    setListening(false);
    setInterim("");
  };

  const changeQty = (idx: number, delta: number) => {
    setDraft((prev) => prev
      .map((d, i) => (i === idx ? { ...d, qty: Math.min(50, d.qty + delta) } : d))
      .filter((d) => d.qty > 0));
  };

  const applyTyped = () => {
    if (!typed.trim()) return;
    handleUtterance(typed);
    setTyped("");
    setSugOpen(false);
  };

  // ---------- type-box autocomplete ----------
  // "2 mas" → suggestions with qty 2; pick with tap / Enter (↑↓ to move).
  // Suppressed for multi-item sentences ("… and …" or leftover digits) so
  // Enter still parses the whole sentence through the normal path.
  const { qty: tQty, q: tQ } = useMemo(() => splitQtyAndQuery(typed), [typed]);

  const suggestions = useMemo(() => {
    const q = tQ.toLowerCase().replace(/\s+/g, " ").trim();
    if (!q || !items) return [] as { item: MenuItemView; qty: number }[];
    if (q.includes(" and ") || q.includes(" aur ") || /\d/.test(q)) return [] as { item: MenuItemView; qty: number }[];
    const qToks = q.split(" ").filter(Boolean);
    const scored = items
      .filter((i) => i.available)
      .map((i) => {
        const n = i.name.toLowerCase().replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
        let score = 0;
        if (n === q) score += 100;
        else if (n.startsWith(q)) score += 60;
        else if (n.includes(q)) score += 35;
        for (const t of n.split(" ")) {
          for (const x of qToks) {
            if (x.length >= 2 && t.startsWith(x)) score += 8;
            else if (x.length >= 3 && t.includes(x)) score += 3;
          }
        }
        return { i, score };
      })
      .filter((s) => s.score > 8)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((s) => ({ item: s.i, qty: Math.min(50, tQty ?? 1) }));
    return scored;
  }, [tQ, tQty, items]);

  const pickSuggestion = (s: { item: MenuItemView; qty: number }) => {
    setDraft((prev) => {
      // pure updater — clone before changing (StrictMode double-invoke safe)
      const idx = prev.findIndex((d) => d.item.id === s.item.id);
      if (idx >= 0) {
        const next = prev.map((d) => ({ ...d }));
        next[idx] = { ...next[idx], qty: Math.min(50, next[idx].qty + s.qty) };
        return next;
      }
      return [...prev, { item: s.item, qty: s.qty, defaultedVariant: false }];
    });
    setTyped("");
    setSugOpen(false);
    setSugIdx(0);
    confirmAdded([s.item.id], `${s.item.name} ×${s.qty}`);
    flash(`${s.item.name} ×${s.qty} added`, "ok");
    // keep the box focused so the next item can be typed immediately
    setTimeout(() => typeInputRef.current?.focus(), 30);
  };

  const onTypeKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (sugOpen && suggestions.length) {
      if (e.key === "ArrowDown") { e.preventDefault(); setSugIdx((i) => (i + 1) % suggestions.length); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setSugIdx((i) => (i - 1 + suggestions.length) % suggestions.length); return; }
      if (e.key === "Escape") { setSugOpen(false); return; }
      if (e.key === "Enter") { e.preventDefault(); pickSuggestion(suggestions[sugIdx]); return; }
    }
    if (e.key === "Enter") applyTyped();
  };

  const draftTotal = useMemo(() => draft.reduce((s, d) => s + d.qty * d.item.price, 0), [draft]);
  const draftCount = useMemo(() => draft.reduce((s, d) => s + d.qty, 0), [draft]);

  // draft grouped per counter (stall) — the incharge hands each stall its
  // items, and the subtotal previews that counter's bill
  const draftGroups = useMemo(() => {
    const map = new Map<string, { d: DraftLine; i: number }[]>();
    draft.forEach((d, i) => {
      const arr = map.get(d.item.stall_name);
      if (arr) arr.push({ d, i });
      else map.set(d.item.stall_name, [{ d, i }]);
    });
    return [...map.entries()];
  }, [draft]);

  // ---------- checkout ----------
  const createOrder = async (status: "awaiting_payment" | "paid", method: string): Promise<PlacedOrder | null> => {
    if (!draft.length) return null;
    setBusy(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: draft.map((d) => ({ item_id: d.item.id, qty: d.qty })),
          customer: customer.trim() || null,
          note: note.trim() || null,
          payment_method: method,
          status,
          source: "voice",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        flash(data.error ?? "Could not place the order", "err");
        setStep("listen"); // back to the list so the owner can fix it
        return null;
      }
      return data.order;
    } catch (e: any) {
      flash(e.message ?? "Could not place the order", "err");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const startUpi = async () => {
    const o = await createOrder("awaiting_payment", "upi");
    if (!o) return;
    setOrder(o);
    setBusy(true);
    try {
      const res = await fetch(`/api/upi-qr?amount=${o.total}&note=${encodeURIComponent(`Order ${orderCode(o.id)} ${hotelName}`)}`);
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

  const newOrder = () => {
    setStep("listen");
    setOrder(null);
    setQr(null);
    setCustomer("");
    setNote("");
    setDraft([]);
    setChips([]);
    setHeard([]);
    pendingQtyRef.current = null;
    setPendingQty(null);
  };

  if (!items) {
    return <div className="min-h-dvh"><Spinner label="Loading the menu…" /></div>;
  }

  return (
    <div className={step === "listen" ? "flex h-screen supports-[height:100dvh]:h-dvh flex-col overflow-hidden" : "min-h-dvh"}>
      <header className="sticky top-0 z-30 shrink-0 border-b border-stone-200/70 bg-white/90 backdrop-blur-xl">
        <div className="h-1.5 bg-gradient-to-r from-rose-600 via-orange-500 to-amber-400" />
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3 max-[480px]:gap-2 max-[480px]:px-3 max-[480px]:py-2">
          <Link href="/" className="grid h-8 w-8 place-items-center rounded-2xl bg-gradient-to-br from-stone-800 to-stone-900 text-[15px] text-white shadow-md transition-transform active:scale-95">←</Link>
          <div>
            <div className="text-[13.5px] font-extrabold leading-tight">🎙️ Counter voice order</div>
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-stone-400">{hotelName} · owner / incharge speaks</div>
          </div>
          <div className="ml-auto">
            {draftCount > 0 && step !== "receipt" ? (
              <span key={draftCount} className="chip animate-pop chip-on">
                {draftCount} · {inr(draftTotal)}
              </span>
            ) : null}
          </div>
        </div>
      </header>

      {step === "listen" ? (
        <>
          {/* LEFT: the mic rail — all input controls in minimum space.
              RIGHT: the order list — most of the screen, always visible. */}
          <div className="flex min-h-0 flex-1 flex-row max-[480px]:flex-col">

            {/* ---------- LEFT RAIL — mic + type box, as narrow as usable.
                 Side-by-side in BOTH orientations: portrait tablets are
                 narrower than the md: breakpoint, so the rail is fixed-width
                 at every size (w-48 portrait → w-60 landscape). ---------- */}
            <div className="flex min-h-0 w-48 flex-none flex-col gap-2.5 border-r border-stone-200 bg-stone-50/60 p-2.5 md:w-60 max-[480px]:w-full max-[480px]:border-r-0 max-[480px]:border-b">

              {/* menu search — FIRST thing in the rail, pinned at the top.
                  Live autocomplete; the picker opens to the RIGHT, over the
                  list, so the narrow rail never clips it. */}
              <div className="shrink-0 max-[480px]:flex max-[480px]:items-center max-[480px]:gap-1.5">
                <div className="relative max-[480px]:flex-1">
                  <input
                    ref={typeInputRef}
                    value={typed}
                    onChange={(e) => { setTyped(e.target.value); setSugOpen(true); setSugIdx(0); }}
                    onKeyDown={onTypeKeyDown}
                    onBlur={() => setTimeout(() => setSugOpen(false), 150)}
                    placeholder="Search — 2 masala puri"
                    className="w-full rounded-2xl border border-stone-200 bg-white px-3 py-2.5 text-[12.5px] outline-none focus:border-rose-400 focus:ring-4 focus:ring-rose-100 max-[480px]:flex-1"
                  />
                  {sugOpen && suggestions.length ? (
                    <div className="absolute top-0 left-full z-30 ml-2 w-72 max-w-[calc(100vw-13.5rem)] overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl md:w-80 md:max-w-[calc(100vw-17.5rem)] max-[480px]:left-0 max-[480px]:top-full max-[480px]:ml-0 max-[480px]:w-full max-[480px]:max-w-none">
                      {suggestions.map((s, i) => (
                        <button
                          key={s.item.id}
                          onClick={() => pickSuggestion(s)}
                          onMouseEnter={() => setSugIdx(i)}
                          className={`flex w-full items-center gap-3 px-3 py-2.5 text-left ${i === sugIdx ? "bg-rose-50" : "bg-white"} active:bg-rose-100`}
                        >
                          <span className="h-7 w-7 shrink-0 overflow-hidden rounded-lg bg-stone-100">
                            <FoodPhoto src={foodImageFor(s.item.name)} alt={s.item.name} emoji={s.item.stall_emoji ?? "🍽️"} className="!h-7 !w-7" />
                          </span>
                          <span className="flex-1">
                            <span className="block text-[12.5px] font-bold leading-tight text-stone-900">{s.item.name}</span>
                            <span className="block text-[10.5px] text-stone-500">{s.item.stall_name} · {inr(s.item.price)}</span>
                          </span>
                          <TypeBadge type={s.item.type} />
                          <span className="rounded-xl bg-stone-900 px-2.5 py-1 text-[11px] font-extrabold text-white">+ ×{s.qty}</span>
                        </button>
                      ))}
                      <div className="border-t border-stone-100 px-3 py-1.5 text-[10.5px] font-semibold text-stone-400">
                        ↑↓ move · Enter adds the highlighted item · Esc closes
                      </div>
                    </div>
                  ) : null}
                </div>
                <button onClick={applyTyped} className="btn-dark mt-1.5 w-full !min-h-[38px] !text-[12px] max-[480px]:mt-0 max-[480px]:w-auto whitespace-nowrap">Add ⏎</button>
              </div>

              {/* mic — compact and centered; the button IS the control */}
              <div className="card shrink-0 flex flex-col items-center gap-2 p-3 text-center max-[480px]:flex-row max-[480px]:items-center max-[480px]:gap-3 max-[480px]:text-left">
                <button
                  onClick={() => {
                    if (!supported) {
                      flash("This browser can’t do speech recognition — open the app in Chrome or Edge, or use the search box above.", "info");
                      return;
                    }
                    if (listening) stopListening();
                    else startListening();
                  }}
                  className={`grid h-16 w-16 shrink-0 place-items-center rounded-full text-[26px] transition-all max-[480px]:h-14 max-[480px]:w-14 ${
                    !supported
                      ? "bg-stone-200 text-stone-400"
                      : listening
                      ? "mic-ring bg-gradient-to-br from-rose-600 to-orange-500 text-white shadow-xl shadow-rose-600/40"
                      : "bg-gradient-to-b from-stone-800 to-stone-900 text-white shadow-lg transition-transform active:scale-95"
                  }`}
                >
                  {listening ? "🔊" : "🎙️"}
                </button>
                <div className="w-full max-[480px]:w-auto max-[480px]:flex-1">
                  <div className="text-[12px] font-extrabold leading-tight text-stone-900">
                    {!supported ? "Mic unavailable" : listening ? "Listening…" : "Tap, then repeat the order"}
                  </div>
                  <div className="mt-0.5 text-[10px] leading-snug text-stone-500">
                    {!listening ? (
                      <>
                        Quantity first — <span className="font-semibold text-stone-700">“two egg schezwan fried rice”</span>.
                        Sizes: <b>half / full / regular / large</b>.
                      </>
                    ) : (
                      <span className="text-stone-400">Speak now — items appear in the list</span>
                    )}
                  </div>
                  <div className="mt-1 min-h-4 text-[11px] font-semibold">
                    {listening ? (interim ? <span className="text-stone-600">“{interim}…”</span> : <span className="text-stone-300">…</span>) : null}
                  </div>
                </div>
              </div>

              {/* banners + heard + not-recognised chips — this middle part
                  scrolls only if it overflows; mic and type box stay put */}
              <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain max-[480px]:flex-none max-[480px]:max-h-44">
                {micErr ? (
                  <div className="shrink-0 rounded-2xl bg-rose-50 px-3 py-2.5 text-[10px] leading-snug font-semibold text-rose-700">
                    {micErr}
                    {inIframe ? (
                      <button
                        onClick={() => window.open(window.location.href, "_blank", "noreferrer")}
                        className="mt-1.5 block text-left font-extrabold underline text-rose-800"
                      >
                        ↗ Open in a new tab — the mic works there
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {pendingQty ? (
                  <div className="shrink-0 rounded-2xl bg-green-50 px-3 py-2.5 text-[10px] font-semibold text-green-800">
                    Got ×{pendingQty} — now say the item name
                  </div>
                ) : null}
                {!supported ? (
                  <div className="shrink-0 rounded-2xl bg-amber-50 px-3 py-2.5 text-[10px] font-semibold text-amber-800">
                    This browser doesn’t support speech recognition. Use the search box above, or open this page in Chrome/Edge.
                  </div>
                ) : null}
                {heard.length && (listening || interim) ? (
                  <div className="shrink-0 rounded-2xl border border-stone-200/70 bg-white px-3 py-2">
                    <div className="text-[9.5px] font-bold uppercase tracking-wider text-stone-400">Heard</div>
                    {heard.slice(0, 2).map((h, i) => (
                      <div key={i} className={`mt-0.5 text-[10px] leading-snug ${i === 0 ? "text-stone-500" : "text-stone-400"}`}>“{h}”</div>
                    ))}
                  </div>
                ) : null}

                {/* not understood — stacked vertically; suggestions open INLINE
                    so nothing hangs outside the narrow rail */}
                {chips.length ? (
                  <div className="shrink-0 rounded-2xl border border-stone-200/70 bg-white px-2.5 py-2">
                    <div className="mb-1 text-[9.5px] font-bold uppercase tracking-wider text-stone-400">Not recognised — tap for suggestions</div>
                    <div className="flex flex-col gap-1.5">
                      {chips.map((c, ci) => (
                        <div key={ci} className="rounded-2xl border border-amber-200 bg-amber-50/80 p-1">
                          <button
                            onClick={() => setChips((prev) => prev.map((x, i) => (i === ci ? { ...x, open: !x.open } : x)))}
                            className="flex w-full items-center justify-between gap-1.5 rounded-xl px-2.5 py-2 text-left text-[11px] font-bold text-amber-800 active:bg-amber-100"
                          >
                            <span className="truncate">❓ {c.word}</span>
                            <span className="shrink-0 text-[9px] font-black text-amber-500">{c.open ? "▲" : "▼"}</span>
                          </button>
                          {c.open ? (
                            <div className="mt-1 rounded-xl bg-white p-1 shadow-sm">
                              <div className="px-2 pb-0.5 pt-1 text-[9.5px] font-bold uppercase tracking-wider text-stone-400">Did you mean…</div>
                              {suggest(c.word, items, new Set(draft.map((d) => d.item.id))).map((s) => (
                                <button
                                  key={s.id}
                                  onClick={() => {
                                    setDraft((prev) => {
                                      // pure updater — clone before changing (StrictMode double-invoke safe)
                                      const idx = prev.findIndex((d) => d.item.id === s.id);
                                      if (idx >= 0) {
                                        const next = prev.map((d) => ({ ...d }));
                                        next[idx] = { ...next[idx], qty: Math.min(50, next[idx].qty + 1) };
                                        return next;
                                      }
                                      return [...prev, { item: s, qty: 1, defaultedVariant: false }];
                                    });
                                    setChips((prev) => prev.filter((_, i) => i !== ci));
                                    confirmAdded([s.id], `${s.name} ×1`);
                                  }}
                                  className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-stone-50 active:bg-stone-100"
                                >
                                  <span className="truncate text-[10.5px] font-bold text-stone-800">{s.name}</span>
                                  <span className="shrink-0 text-[10.5px] font-extrabold tabular-nums text-stone-500">{inr(s.price)}</span>
                                </button>
                              ))}
                              <button onClick={() => setChips((prev) => prev.filter((_, i) => i !== ci))} className="mt-0.5 w-full rounded-xl px-2.5 py-1.5 text-[9.5px] font-bold text-stone-400">Dismiss</button>
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>

            {/* ---------- RIGHT PANEL — the order list gets most of the screen ---------- */}
            <section className="flex min-h-0 min-w-0 flex-1 flex-col">
              {draft.length ? (
                <>
                  <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 pt-2.5">
                    <div className="text-[10.5px] font-bold uppercase tracking-wider text-stone-400">
                      {`Current list (${draftCount} item${draftCount > 1 ? "s" : ""}) — always in view`}
                    </div>
                    <div className="flex items-center gap-3">
                      {lastAdded ? (
                        <span key={lastAdded} className="animate-pop text-[11px] font-bold text-emerald-700">{`✓ added: ${lastAdded}`}</span>
                      ) : null}
                      <button onClick={() => setDraft([])} className="text-[10.5px] font-bold text-rose-600">Clear</button>
                    </div>
                  </div>
                  <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pt-1 md:px-3">
                    {draftGroups.map(([stall, rows]) => (
                      <div key={stall} className="mb-2 last:mb-0">
                        <div className="flex items-center justify-between gap-2 rounded-xl bg-stone-100/90 px-3 py-1.5">
                          <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-stone-500">{stall}</span>
                          <span className="text-[10.5px] font-bold tabular-nums text-stone-400">{inr(rows.reduce((s, r) => s + r.d.qty * r.d.item.price, 0))}</span>
                        </div>
                        {rows.map(({ d, i }) => (
                          <div
                            key={d.item.id}
                            data-row={d.item.id}
                            className={`flex items-center gap-2 rounded-xl border-b border-stone-100 px-1.5 py-2 last:border-0 ${flashIds.has(d.item.id) ? "row-flash" : ""}`}
                          >
                            {/* photo only when there is room (landscape);
                                portrait rows prioritise the readable name */}
                            <span className="hidden h-7 w-7 shrink-0 overflow-hidden rounded-xl bg-stone-100 md:block">
                              <FoodPhoto src={foodImageFor(d.item.name)} alt={d.item.name} emoji={d.item.stall_emoji ?? "🍽️"} className="!h-7 !w-7" />
                            </span>
                            <div className="min-w-0 flex-1">
                              {/* name: wraps to 2 lines in the narrow portrait
                                  panel (min-w-0 + flex-1 stops the flex
                                  min-width collapse that crushed names) */}
                              <span className="block text-[14px] font-bold leading-tight text-stone-900">{d.item.name}</span>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-stone-500">
                                <TypeBadge type={d.item.type} />
                                <span className="shrink-0">{inr(d.item.price)} each</span>
                                {d.defaultedVariant ? <span className="text-amber-600">· check size</span> : null}
                                {d.fuzzyHeard ? <span className="text-amber-600" title="Matched by sound — check this is the item you meant">· heard “{d.fuzzyHeard}”</span> : null}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1 rounded-full border border-stone-200 p-1">
                              <button onClick={() => changeQty(i, -1)} className="grid h-6 w-7 place-items-center text-[17px] font-black text-stone-600 active:scale-90">−</button>
                              <span className="w-5 text-center text-[13.5px] font-extrabold tabular-nums">{d.qty}</span>
                              <button onClick={() => changeQty(i, 1)} className="grid h-6 w-7 place-items-center text-[17px] font-black text-stone-600 active:scale-90">+</button>
                            </div>
                            <div className="w-12 shrink-0 text-right text-[13.5px] font-extrabold tabular-nums">{inr(d.qty * d.item.price)}</div>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                  <div className="shrink-0 px-4 pb-[max(0.6rem,env(safe-area-inset-bottom))] pt-2">
                    <button
                      onClick={() => setStep("pay")}
                      className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-[22px] bg-gradient-to-r from-stone-900 to-stone-800 p-2 pl-4 text-left text-white shadow-xl shadow-stone-900/25 transition active:scale-[0.99]"
                    >
                      <span>
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-stone-400">
                          {draftCount} item{draftCount > 1 ? "s" : ""} · {draftGroups.length} counter{draftGroups.length > 1 ? "s" : ""}
                        </span>
                        <span className="block text-[16px] font-extrabold tabular-nums">{inr(draftTotal)}</span>
                      </span>
                      <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-rose-600 to-orange-500 text-[18px] shadow-lg shadow-rose-600/40">→</span>
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex flex-1 items-center justify-center p-6">
                  <div className="text-center">
                    <div className="text-[36px]">🎙️</div>
                    <div className="mt-1 text-[13px] font-extrabold text-stone-700">Speak or type — items appear here</div>
                    <div className="mt-0.5 text-[11px] text-stone-400">This list stays on screen the whole time — no scrolling</div>
                  </div>
                </div>
              )}
            </section>
          </div>
        </>
      ) : (
        <main className="mx-auto max-w-3xl px-4 pt-4 pb-10">

        {/* ---------- STEP: pay ---------- */}
        {step === "pay" ? (
          <div className="card p-5">
            <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-stone-400">Charge the customer</div>
            <div className="mb-4 flex items-baseline justify-between">
              <div className="text-[17px] font-extrabold text-stone-900">{draftCount} items</div>
              <div className="text-[27.5px] font-extrabold tabular-nums text-stone-900">{inr(draftTotal)}</div>
            </div>

            <div className="mb-4 rounded-2xl border border-stone-200 p-4">
              {draft.map((d) => (
                <div key={d.item.id} className="flex items-center justify-between gap-3 py-1 text-stone-700">
                  <span className="flex-1">{d.qty} × {d.item.name} <span className="text-[10.5px] text-stone-400">({d.item.stall_name})</span></span>
                  <span className="tabular-nums font-semibold">{inr(d.qty * d.item.price)}</span>
                </div>
              ))}
              {listening ? <div className="mt-2 rounded-xl bg-green-50 px-3 py-1.5 text-[10.5px] font-bold text-green-700">🎙️ Still listening — repeat any extra items to add them</div> : null}
            </div>

            <div className="mb-4 grid grid-cols-2 gap-2">
              <label>
                <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-stone-400">Customer / table (optional)</span>
                <input value={customer} onChange={(e) => setCustomer(e.target.value)} className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-[13.5px] outline-none focus:border-rose-400 focus:bg-white focus:ring-4 focus:ring-rose-100" placeholder="Ramesh / Table 4" />
              </label>
              <label>
                <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-stone-400">Kitchen note (optional)</span>
                <input value={note} onChange={(e) => setNote(e.target.value)} className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-[13.5px] outline-none focus:border-rose-400 focus:bg-white focus:ring-4 focus:ring-rose-100" placeholder="less spicy" />
              </label>
            </div>

            <div className="grid gap-2">
              <button disabled={busy || !draft.length} onClick={startUpi} className="btn-primary !text-[13.5px]">
                {busy ? "Creating order…" : `📱 Show UPI QR · ${inr(draftTotal)}`}
              </button>
              <button disabled={busy || !draft.length} onClick={startCash} className="btn-ghost !text-[13.5px]">
                💵 Cash — mark paid
              </button>
              <button onClick={() => setStep("listen")} className="btn !min-h-[36px] !text-[12.5px] text-stone-500">← Add more items</button>
            </div>
          </div>
        ) : null}

        {/* ---------- STEP: QR ---------- */}
        {step === "qr" && order && qr ? (
          <div className="card p-6 text-center">
            <div className="text-[11px] font-bold uppercase tracking-wider text-stone-400">Order {orderCode(order.id)}</div>
            {order.token != null ? (
              <div className="mt-1 text-[13px] font-extrabold uppercase tracking-[3px] text-rose-600">Token {order.token}</div>
            ) : null}
            <div className="my-1 text-[27.5px] font-extrabold tabular-nums text-stone-900">{inr(order.total)}</div>
            <div className="mb-4 text-[11px] text-stone-500">Customer scans with any UPI app</div>
            <div className="mx-auto w-fit rounded-3xl border-4 border-stone-900 bg-white p-3 shadow-xl">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr.dataUrl} alt="UPI QR" width={300} height={300} className="rounded-xl" />
            </div>
            <div className="mt-3 text-[11px] font-semibold text-stone-600">
              Paying to: <span className="font-extrabold text-stone-900">{qr.payee}</span> · {qr.upiId}
            </div>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <a href={qr.upiUrl} className="btn-ghost !min-h-[36px] !px-3 !text-[11px]">Open UPI app</a>
              <button onClick={confirmUpiPaid} disabled={busy} className="btn-primary !min-h-[44px] !text-[13.5px]">✓ Payment received</button>
            </div>
            <button onClick={() => setStep("pay")} className="mt-3 text-[11px] font-semibold text-stone-400">← Back</button>
          </div>
        ) : null}

        {/* ---------- STEP: receipt — a separate bill per counter ---------- */}
        {step === "receipt" && order ? (
          <div className="card p-5">
            <div className="no-print mb-4 text-center">
              <div className="text-[34px]">🎉</div>
              <div className="text-[15px] font-extrabold text-stone-900">Order {orderCode(order.id)} placed</div>
              {order.token != null ? (
                <div className="mt-1 text-[15px] font-extrabold uppercase tracking-[3px] text-rose-600">Token {order.token} — call this number</div>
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
            <div id="receipt" className="rounded-2xl border border-dashed border-stone-300 p-4 text-stone-900">
              <div className="text-center font-extrabold">{hotelName}</div>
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
              <button onClick={() => printBills("customer")} className="no-print mt-3 w-full rounded-xl border border-stone-200 px-3 py-2 text-[11px] font-bold text-stone-600 active:scale-95">🖨️ Print customer copy</button>
            </div>

            <div className="no-print mt-4 grid gap-2">
              <button onClick={() => printBills("all")} className="btn-dark !text-[13.5px]">🖨️ Print all bills ({counterBills.length + 1})</button>
              <button onClick={newOrder} className="btn-primary !text-[13.5px]">🎙️ New order</button>
            </div>
          </div>
        ) : null}
        </main>
      )}

      {toast ? <Toast msg={toast.msg} tone={toast.tone} /> : null}

      {/* hidden print strip — thermal-style slips the printer sees.
          Managed by useCounterBillPrint (counter-bills.tsx). */}
      {printPortal}
    </div>
  );
}
