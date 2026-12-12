"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { adminFetch } from "./api";
import type { MenuItem, Stall } from "@/lib/types";
import { inr } from "@/lib/types";
import type { FoodType } from "@/lib/menu-data";
import { Spinner, Modal, EmptyState, TypeBadge, VegMark } from "../ui";

interface AdminItem extends MenuItem { stall_name: string }

export default function MenuTab({ flash }: { flash: (m: string, t?: "ok" | "err" | "info") => void }) {
  const [stalls, setStalls] = useState<Stall[]>([]);
  const [items, setItems] = useState<AdminItem[] | null>(null);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<AdminItem | "new" | null>(null);
  const [stallMgr, setStallMgr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<AdminItem | Stall | null>(null);

  // --- search autocomplete ---
  const [sugOpen, setSugOpen] = useState(false);
  const [sugActive, setSugActive] = useState(-1);
  const searchRef = useRef<HTMLDivElement>(null);

  const suggestions = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle || !items) return [];
    const scored = items
      .map((i) => {
        const name = i.name.toLowerCase();
        const at = name.indexOf(needle);
        if (at < 0) return null;
        return { item: i, rank: name.startsWith(needle) ? 0 : 1 };
      })
      .filter((x): x is { item: AdminItem; rank: number } => x !== null)
      .sort((a, b) => a.rank - b.rank || a.item.name.localeCompare(b.item.name));
    return scored.slice(0, 8).map((s) => s.item);
  }, [items, q]);

  // Close the dropdown when clicking/tapping outside the search box.
  useEffect(() => {
    if (!sugOpen) return;
    const onPointer = (e: PointerEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSugOpen(false);
        setSugActive(-1);
      }
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [sugOpen]);

  const pickSuggestion = (i: AdminItem) => {
    setQ(i.name);
    setSugOpen(false);
    setSugActive(-1);
  };

  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!sugOpen || suggestions.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSugActive((a) => (a + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSugActive((a) => (a <= 0 ? suggestions.length - 1 : a - 1));
    } else if (e.key === "Enter") {
      if (sugActive >= 0 && suggestions[sugActive]) {
        e.preventDefault();
        pickSuggestion(suggestions[sugActive]);
      }
    } else if (e.key === "Escape") {
      setSugOpen(false);
      setSugActive(-1);
    }
  };

  const load = useCallback(async () => {
    try {
      const res = await adminFetch("/api/admin/items");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Load failed");
      setStalls(data.stalls);
      setItems(data.items);
    } catch (e: any) {
      flash(e.message ?? "Could not load the menu", "err");
      setItems([]);
    }
  }, [flash]);

  useEffect(() => { load(); }, [load]);

  const grouped = useMemo(() => {
    if (!items) return [];
    const needle = q.trim().toLowerCase();
    const byStall = new Map<number, AdminItem[]>();
    for (const i of items) {
      if (needle && !i.name.toLowerCase().includes(needle)) continue;
      const arr = byStall.get(i.stall_id) ?? [];
      arr.push(i);
      byStall.set(i.stall_id, arr);
    }
    return stalls
      .map((s) => ({ stall: s, items: byStall.get(s.id) ?? [] }))
      .filter((g) => g.items.length > 0 || !q);
  }, [items, stalls, q]);

  const saveItem = async (form: {
    id?: number; stall_id: number; name: string; price: number; category: string; type: FoodType; available: boolean;
  }) => {
    setBusy(true);
    try {
      const res = await adminFetch(form.id ? `/api/admin/items/${form.id}` : "/api/admin/items", {
        method: form.id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Save failed");
      flash(form.id ? `Updated “${form.name}”` : `Added “${form.name}”`, "ok");
      setEditing(null);
      load();
    } catch (e: any) {
      flash(e.message ?? "Save failed", "err");
    } finally {
      setBusy(false);
    }
  };

  const toggleAvailable = async (it: AdminItem) => {
    setBusy(true);
    try {
      const res = await adminFetch(`/api/admin/items/${it.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ available: !it.available }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      setItems((prev) => (prev ?? []).map((x) => (x.id === it.id ? { ...x, available: !it.available } : x)));
    } catch (e: any) {
      flash(e.message ?? "Failed", "err");
    } finally {
      setBusy(false);
    }
  };

  const doDelete = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      const isItem = "stall_id" in confirmDelete;
      const id = (confirmDelete as any).id;
      const res = await adminFetch(isItem ? `/api/admin/items/${id}` : `/api/admin/stalls/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Delete failed");
      flash(isItem ? "Item deleted" : "Stall and its items deleted", "ok");
      setConfirmDelete(null);
      load();
    } catch (e: any) {
      flash(e.message ?? "Delete failed", "err");
    } finally {
      setBusy(false);
    }
  };

  if (items === null) return <div className="card"><Spinner label="Loading menu…" /></div>;

  return (
    <div className="space-y-3">
      {/* toolbar */}
      <div className="card flex flex-wrap items-center gap-2 p-3">
        <div className="relative min-w-52 flex-1" ref={searchRef}>
          <input
            value={q}
            onChange={(e) => { setQ(e.target.value); setSugOpen(true); setSugActive(-1); }}
            onFocus={() => setSugOpen(true)}
            onKeyDown={onSearchKey}
            placeholder="Search by dish name…"
            autoComplete="off"
            className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 pr-9 text-base outline-none focus:border-rose-400 focus:bg-white"
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-stone-400">🔍</span>
          {sugOpen && suggestions.length > 0 ? (
            <div className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl shadow-stone-900/10">
              {suggestions.map((s, si) => {
                const needle = q.trim().toLowerCase();
                const at = s.name.toLowerCase().indexOf(needle);
                return (
                  <div
                    key={s.id}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pickSuggestion(s)}
                    className={`flex cursor-pointer items-center gap-2.5 px-3 py-2.5 ${si === sugActive ? "bg-rose-50" : "hover:bg-stone-50"}`}
                  >
                    <VegMark type={s.type} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-stone-900">
                        {at >= 0 ? (
                          <>
                            {s.name.slice(0, at)}
                            <mark className="rounded bg-amber-100 px-0.5 text-stone-900">{s.name.slice(at, at + needle.length)}</mark>
                            {s.name.slice(at + needle.length)}
                          </>
                        ) : s.name}
                      </div>
                      <div className="truncate text-xs text-stone-500">{s.stall_name} · {s.category}{s.available ? "" : " · unavailable"}</div>
                    </div>
                    <div className="shrink-0 text-sm font-extrabold tabular-nums text-stone-700">{inr(s.price)}</div>
                    <button
                      type="button"
                      title="Edit this item"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => { e.stopPropagation(); setEditing(s); setSugOpen(false); }}
                      className="shrink-0 rounded-lg border border-stone-200 bg-white px-2 py-1 text-xs text-stone-500 hover:border-amber-300 hover:text-amber-600"
                    >
                      ✏️
                    </button>
                  </div>
                );
              })}
              <div className="border-t border-stone-100 bg-stone-50 px-3 py-1.5 text-[11px] font-semibold text-stone-500">↑↓ to navigate · Enter to fill · Esc to close</div>
            </div>
          ) : null}
        </div>
        <button onClick={() => setEditing("new")} className="btn-primary !min-h-[48px] !px-5 !text-base">＋ Add item</button>
        <button onClick={() => setStallMgr(true)} className="btn-ghost !min-h-[48px] !px-5 !text-base">🏪 Manage stalls</button>
      </div>

      {grouped.length === 0 ? (
        <div className="card"><EmptyState emoji="🍽️" title="No items match" hint="Try a different search." /></div>
      ) : grouped.map(({ stall, items: list }) => (
        <div key={stall.id} className="card p-4">
          <div className="mb-2 flex items-center gap-2">
            <span className="text-2xl">{stall.emoji ?? "🍽️"}</span>
            <div className="flex-1">
              <div className="text-lg font-extrabold text-stone-900">{stall.name}</div>
              <div className="text-xs font-semibold text-stone-400">{stall.tagline}</div>
            </div>
            <span className="chip !rounded-md !px-2 !py-0.5 !text-[11px] !bg-stone-100 !border-stone-200 !text-stone-600">{list.length} items</span>
          </div>
          <div className="divide-y divide-stone-100">
            {list.map((i) => (
              <div key={i.id} className={`flex items-center gap-3 py-2.5 ${i.available ? "" : "opacity-55"}`}>
                <div className="w-10 shrink-0">
                  <button
                    onClick={() => toggleAvailable(i)}
                    title={i.available ? "Available — tap to mark sold out" : "Sold out — tap to make available"}
                    className={`chip !rounded-md !px-2 !py-0.5 !text-[11px] ${i.available ? "!bg-green-100 !border-green-300 !text-green-800" : "!bg-stone-200 !border-stone-300 !text-stone-500"}`}
                  >
                    {i.available ? "● on" : "○ off"}
                  </button>
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-stone-900">{i.name}</span>
                    <TypeBadge type={i.type} />
                  </div>
                  <div className="text-xs text-stone-500">{i.category}</div>
                </div>
                <div className="w-20 text-right text-lg font-extrabold tabular-nums text-stone-900">{inr(i.price)}</div>
                <div className="flex gap-1.5">
                  <button onClick={() => setEditing(i)} className="rounded-xl border border-stone-200 px-3 py-2 text-xs font-bold text-stone-700 active:scale-95">✏️ Edit</button>
                  <button onClick={() => setConfirmDelete(i)} className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 active:scale-95">🗑</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}

      {/* item form */}
      <ItemForm
        open={editing !== null}
        item={editing === "new" || editing === null ? null : editing}
        stalls={stalls}
        busy={busy}
        onClose={() => setEditing(null)}
        onSave={saveItem}
      />

      {/* stall manager */}
      <StallManager
        open={stallMgr}
        stalls={stalls}
        busy={busy}
        onClose={() => setStallMgr(false)}
        onChanged={() => { load(); }}
        flash={flash}
        onDeleteStall={(s) => { setStallMgr(false); setConfirmDelete(s); }}
      />

      {/* delete confirm */}
      <Modal open={!!confirmDelete} onClose={() => setConfirmDelete(null)}>
        {confirmDelete ? (
          <div className="p-6">
            <div className="text-2xl font-extrabold text-stone-900">Delete “{confirmDelete.name}”?</div>
            <p className="mt-2 text-sm text-stone-600">
              {"stall_id" in confirmDelete
                ? "The item is removed from the menu immediately. Past orders keep their snapshot, so reports are not affected."
                : "This deletes the stall AND all of its menu items. Past orders keep their snapshots. This cannot be undone."}
            </p>
            <div className="mt-5 flex gap-2">
              <button onClick={() => setConfirmDelete(null)} className="btn-ghost flex-1">Keep it</button>
              <button onClick={doDelete} disabled={busy} className="btn-primary flex-1 !bg-rose-600">Delete</button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

/* ---------------- item form modal ---------------- */
function ItemForm({
  open, item, stalls, busy, onClose, onSave,
}: {
  open: boolean;
  item: AdminItem | null;
  stalls: Stall[];
  busy: boolean;
  onClose: () => void;
  onSave: (f: { id?: number; stall_id: number; name: string; price: number; category: string; type: FoodType; available: boolean }) => void;
}) {
  const [stall_id, setStallId] = useState(0);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [category, setCategory] = useState("");
  const [type, setType] = useState<FoodType>("veg");
  const [available, setAvailable] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (item) {
      setStallId(item.stall_id); setName(item.name); setPrice(String(item.price));
      setCategory(item.category); setType(item.type); setAvailable(item.available);
    } else {
      setStallId(stalls[0]?.id ?? 0); setName(""); setPrice(""); setCategory(""); setType("veg"); setAvailable(true);
    }
    setErr(null);
  }, [open, item, stalls]);

  const submit = () => {
    const p = Number(price);
    if (!stall_id) return setErr("Choose a stall");
    if (name.trim().length < 2) return setErr("Name is too short");
    if (!Number.isFinite(p) || p < 0) return setErr("Enter a valid price");
    onSave({
      id: item?.id, stall_id, name: name.trim(), price: Math.round(p),
      category: category.trim() || "General", type, available,
    });
  };

  return (
    <Modal open={open} onClose={onClose}>
      <div className="p-6">
        <div className="mb-4 text-2xl font-extrabold">{item ? "✏️ Edit item" : "＋ New menu item"}</div>
        <label className="mb-3 block">
          <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-stone-400">Stall</span>
          <select value={stall_id} onChange={(e) => setStallId(Number(e.target.value))} className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-lg outline-none focus:border-rose-400">
            {stalls.map((s) => <option key={s.id} value={s.id}>{s.emoji} {s.name}</option>)}
          </select>
        </label>
        <label className="mb-3 block">
          <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-stone-400">Item name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-lg outline-none focus:border-rose-400 focus:bg-white" placeholder="e.g. Masala Puri" />
        </label>
        <div className="mb-3 grid grid-cols-2 gap-3">
          <label>
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-stone-400">Price (₹)</span>
            <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="numeric" className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-lg tabular-nums outline-none focus:border-rose-400 focus:bg-white" placeholder="49" />
          </label>
          <label>
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-stone-400">Category</span>
            <input value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-lg outline-none focus:border-rose-400 focus:bg-white" placeholder="Chaats" />
          </label>
        </div>
        <div className="mb-3">
          <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-stone-400">Food type</span>
          <div className="flex gap-2">
            {(["veg", "egg", "nonveg"] as const).map((t) => (
              <button key={t} onClick={() => setType(t)} className={`chip ${type === t ? "chip-on" : "chip-off"}`}>
                {t === "veg" ? "●" : t === "egg" ? "◗" : "▲"} {t === "nonveg" ? "Non-veg" : t === "egg" ? "Egg" : "Veg"}
              </button>
            ))}
          </div>
        </div>
        <button onClick={() => setAvailable((v) => !v)} className={`chip mb-4 ${available ? "!bg-green-100 !border-green-300 !text-green-800" : "!bg-stone-200 !border-stone-300 !text-stone-600"}`}>
          {available ? "● Available now" : "○ Sold out"}
        </button>
        {err ? <div className="mb-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{err}</div> : null}
        <div className="flex gap-2">
          <button onClick={onClose} className="btn-ghost flex-1">Cancel</button>
          <button onClick={submit} disabled={busy} className="btn-primary flex-[2]">{item ? "Save changes" : "Add item"}</button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------- stall manager modal ---------------- */
function StallManager({
  open, stalls, busy, onClose, onChanged, flash, onDeleteStall,
}: {
  open: boolean;
  stalls: Stall[];
  busy: boolean;
  onClose: () => void;
  onChanged: () => void;
  flash: (m: string, t?: "ok" | "err" | "info") => void;
  onDeleteStall: (s: Stall) => void;
}) {
  const [editing, setEditing] = useState<Stall | "new" | null>(null);
  const [name, setName] = useState("");
  const [tagline, setTagline] = useState("");
  const [emoji, setEmoji] = useState("🍽️");
  const [active, setActive] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (editing === "new") { setName(""); setTagline(""); setEmoji("🍽️"); setActive(true); setErr(null); }
    else if (editing) { setName(editing.name); setTagline(editing.tagline ?? ""); setEmoji(editing.emoji ?? "🍽️"); setActive(editing.active); setErr(null); }
  }, [editing]);

  const save = async () => {
    if (name.trim().length < 2) return setErr("Name is too short");
    setSaving(true);
    try {
      const res = await fetch(editing !== "new" && editing ? `/api/admin/stalls/${editing.id}` : "/api/admin/stalls", {
        method: editing !== "new" && editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), tagline: tagline.trim(), emoji: emoji.trim() || "🍽️", active }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Save failed");
      flash(editing !== "new" && editing ? "Stall updated" : "Stall added", "ok");
      setEditing(null);
      onChanged();
    } catch (e: any) {
      setErr(e.message ?? "Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal open={open && editing === null} onClose={onClose} wide>
        <div className="p-6">
          <div className="mb-1 text-2xl font-extrabold">🏪 Stalls / carts</div>
          <p className="mb-4 text-sm text-stone-500">Deleting a stall removes all of its items too.</p>
          <div className="divide-y divide-stone-100">
            {stalls.map((s) => (
              <div key={s.id} className="flex items-center gap-3 py-3">
                <span className="text-2xl">{s.emoji ?? "🍽️"}</span>
                <div className="flex-1">
                  <div className="font-extrabold text-stone-900">{s.name} {!s.active ? <span className="chip !rounded-md !px-2 !py-0 !text-[10px] !bg-stone-200 !text-stone-500">hidden</span> : null}</div>
                  <div className="text-xs text-stone-500">{s.tagline}</div>
                </div>
                <button onClick={() => setEditing(s)} className="rounded-xl border border-stone-200 px-3 py-2 text-xs font-bold text-stone-700">✏️ Edit</button>
                <button onClick={() => onDeleteStall(s)} className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700">🗑</button>
              </div>
            ))}
          </div>
          <button onClick={() => setEditing("new")} className="btn-primary mt-4 w-full">＋ Add a stall</button>
        </div>
      </Modal>

      <Modal open={editing !== null} onClose={() => setEditing(null)}>
        <div className="p-6">
          <div className="mb-4 text-2xl font-extrabold">{editing !== "new" && editing ? "✏️ Edit stall" : "＋ New stall"}</div>
          <label className="mb-3 block">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-stone-400">Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-lg outline-none focus:border-rose-400 focus:bg-white" placeholder="e.g. C3L Juices" />
          </label>
          <div className="mb-3 grid grid-cols-[100px_1fr] gap-3">
            <label>
              <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-stone-400">Emoji</span>
              <input value={emoji} onChange={(e) => setEmoji(e.target.value)} className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-center text-2xl outline-none focus:border-rose-400" />
            </label>
            <label>
              <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-stone-400">Tagline (optional)</span>
              <input value={tagline} onChange={(e) => setTagline(e.target.value)} className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-lg outline-none focus:border-rose-400 focus:bg-white" placeholder="Fresh • Tasty" />
            </label>
          </div>
          <button onClick={() => setActive((v) => !v)} className={`chip mb-4 ${active ? "!bg-green-100 !border-green-300 !text-green-800" : "!bg-stone-200 !border-stone-300 !text-stone-600"}`}>
            {active ? "● Shown on the menu" : "○ Hidden from the menu"}
          </button>
          {err ? <div className="mb-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{err}</div> : null}
          <div className="flex gap-2">
            <button onClick={() => setEditing(null)} className="btn-ghost flex-1">Cancel</button>
            <button onClick={save} disabled={saving} className="btn-primary flex-[2]">Save</button>
          </div>
        </div>
      </Modal>
    </>
  );
}
