"use client";

import { useState, type ReactNode } from "react";
import type { FoodType } from "@/lib/menu-data";

export function TypeBadge({ type }: { type: FoodType }) {
  const map: Record<FoodType, string> = {
    veg: "badge-veg",
    egg: "badge-egg",
    nonveg: "badge-nonveg",
  };
  const label: Record<FoodType, string> = { veg: "Veg", egg: "Egg", nonveg: "Non-veg" };
  return (
    <span className={`chip !rounded-md !px-2 !py-0.5 !text-[10.5px] border ${map[type]}`}>
      {type === "veg" ? "●" : type === "egg" ? "◗" : "▲"} {label[type]}
    </span>
  );
}

/**
 * Dish photo tile with shimmer while loading and a graceful
 * emoji-gradient fallback if the image is missing / fails to load.
 * (Menu photos live in /public/food — see lib/food-images.ts)
 */
export function FoodPhoto({
  src, alt, emoji, className,
}: { src: string | null; alt: string; emoji?: string | null; className?: string }) {
  const [state, setState] = useState<"loading" | "ok" | "err">("loading");
  if (!src || state === "err") {
    return (
      <span className={`grid place-items-center bg-gradient-to-br from-stone-100 to-stone-200 text-stone-400 ${className ?? ""}`}>
        <span className="text-[21px]">{emoji ?? "🍽️"}</span>
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      draggable={false}
      onLoad={() => setState("ok")}
      onError={() => setState("err")}
      className={`food-photo ${state === "ok" ? "loaded" : ""} ${className ?? ""}`}
    />
  );
}

/** Classic Indian food-app veg / egg / non-veg mark (square outline + symbol). */
export function VegMark({ type, className }: { type: FoodType; className?: string }) {
  const sym = type === "veg" ? "●" : type === "egg" ? "◗" : "▲";
  const title = type === "veg" ? "Vegetarian" : type === "egg" ? "Contains egg" : "Non-vegetarian";
  return (
    <span className={`veg-mark veg-mark-${type} ${className ?? ""}`} title={title}>
      <span>{sym}</span>
    </span>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-stone-500">
      <div className="h-6 w-6 animate-spin rounded-full border-4 border-stone-200 border-t-rose-600" />
      {label ? <div className="text-[11px]">{label}</div> : null}
    </div>
  );
}

export function Modal({
  open, onClose, children, wide,
}: { open: boolean; onClose?: () => void; children: ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-stone-900/45 backdrop-blur-[2px] p-0 sm:p-6" onClick={onClose}>
      <div
        className={`w-full ${wide ? "sm:max-w-3xl" : "sm:max-w-md"} max-h-[94dvh] overflow-y-auto no-scrollbar bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

export function EmptyState({ emoji, title, hint }: { emoji: string; title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-14 text-center">
      <div className="text-[34px]">{emoji}</div>
      <div className="text-[13.5px] font-semibold text-stone-700">{title}</div>
      {hint ? <div className="max-w-sm text-[11px] text-stone-500">{hint}</div> : null}
    </div>
  );
}

export function StatCard({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "rose" | "stone" }) {
  return (
    <div className={`card p-5 ${tone === "rose" ? "!border-rose-200 bg-gradient-to-br from-rose-50 to-white" : ""}`}>
      <div className="text-[10.5px] font-bold uppercase tracking-wider text-stone-400">{label}</div>
      <div className="mt-1 text-[21px] font-extrabold tabular-nums text-stone-900">{value}</div>
      {sub ? <div className="mt-0.5 text-[11px] text-stone-500">{sub}</div> : null}
    </div>
  );
}

export function Toast({ msg, tone }: { msg: string; tone: "ok" | "err" | "info" }) {
  const cfg =
    tone === "ok"
      ? { icon: "✓", cls: "bg-gradient-to-r from-emerald-600 to-green-600 shadow-emerald-600/30" }
      : tone === "err"
      ? { icon: "!", cls: "bg-gradient-to-r from-rose-600 to-red-600 shadow-rose-600/30" }
      : { icon: "ℹ", cls: "bg-gradient-to-r from-stone-800 to-stone-900 shadow-stone-900/30" };
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-28 z-[60] flex justify-center px-4">
      <div className={`${cfg.cls} animate-float-up flex items-center gap-3 rounded-full py-2 pl-2 pr-5 text-[12px] font-bold text-white shadow-2xl max-w-md`}>
        <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white/20 text-[11px] font-black">{cfg.icon}</span>
        {msg}
      </div>
    </div>
  );
}
