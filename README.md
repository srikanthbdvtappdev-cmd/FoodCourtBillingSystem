# C3L Food Court — Voice Order & Admin System

A tablet-first ordering system built around ONE goal: **take orders as fast as possible.**
The owner/incharge repeats the customer's order → charge → UPI QR → print. Or tap items → one-tap pay.

Built with your actual menu — 4 carts, 113 items extracted from the menu board photos
(C3L Desserts, C3L Chaats, C3L Fast Food and Biryani, C3L Crumb Rasoi).

---

## Quick start

```bash
npm install
npm run dev          # -> http://localhost:3000
```

- Ships ready to run: full menu, 60 days of demo reports and the admin account are in `data/c3l.db`
- Admin panel: **/admin** — default login **admin / admin123** (change it in Settings)
- Production: `npm run build && npm start`  ·  Fresh demo database: `npm run seed:demo`
- Requires Node 22.5+ (built-in `node:sqlite`) — no database service or API keys needed

## The fast order-taking flows

### 1. Counter voice order (fastest — ~15 seconds per customer)
**Staff-operated by design.** At the counter customers speak over each other, so the mic is
not for them — the **owner / incharge** listens to the customer, then taps the mic and
repeats the final order clearly. One clear voice = clean recognition, every time.
1. Tablet home screen → **🎙️ Counter voice**
2. Tap the mic → repeat the customer's order naturally, in English:
   - "two masala puri and three corn chat"
   - "2 egg schezwan fried rice, choco dip strawberry, one gobi manchurian"
   - "half veg fried rice, full chicken noodles" (sizes work)
   - Built for Indian English: "schezwan" said as seshwan/sezwan/suchvan, "paneer" as
     panner, "chicken" as chiken/kichen, "veggie" for veg — all still matched.
   - Speech recognition writing "two" as "to"/"too"? Still counted as 2 — quantities survive.
     A lone "2" said before the item (with a pause between) is remembered and applied to the item.
3. Items appear instantly while you speak — **the order list is pinned to the screen the
   whole time** (newest row flashes green-to-amber and scrolls into view), so you always
   see exactly what was added, no scrolling needed. The mic stays ON across steps —
   repeat extra items any time.
4. Tap **Charge · ₹X** → **📱 Show UPI QR** (or 💵 Cash)
5. Customer scans, pays → **✓ Payment received** → print → **🎙️ New order**

**Near-sound matching.** Recognition writes items the way they SOUND, not the way
the board spells them — "mint mojito" often comes back as "minute mojito". The
parser re-checks every unmatched phrase against the full menu using
sound-alike matching (consonant skeleton + edit distance), so "minute mojito",
"panner burger" and "blue mohito" all land on the right items automatically.
Each such item gets a small amber `heard "…"` hint so the operator can verify
at a glance. Genuinely ambiguous words (bare "mojito", "puri", "fries") are
still left as tappable suggestion chips instead of guessing.

**Separate bill per counter.** The order splits automatically into one bill per
counter (C3L Chaats, C3L Desserts, …) plus a combined customer copy:
- Each counter's slip shows only its items, its **Counter total**, and its share
  of the full order — hand each counter its own slip for prep + day-end settling
- Print one counter's bill, just the customer copy, or **🖨️ Print all bills**
  in one go (each slip on its own page, 72mm thermal format)
- Customer / table name and kitchen note (if entered) appear on every slip

Anything not recognised shows as a tappable "❓ did you mean…" chip — no retyping.
There is also a type box with live autocomplete — start typing "2 mas" and pick
Masala Puri ×2 from the list (↑↓ + Enter); full sentences still work.

### 2. Touch order (backup — staff taps it for the customer, or self-service)
- Home screen shows every item with search + cart filters (stall / veg / egg / non-veg)
- Tap a card = +1 (big +/− steppers, no keyboard needed)
- A sticky **📱 Pay ₹X** bar appears at the bottom → ONE tap straight to the UPI QR

---

## Admin panel (⚙️ icon, or /admin)
- Default login: **admin / admin123** — change it in Settings on first use
- **Master password (owner-only).** A separate password, set at deployment
  (`node scripts/set-master-password.mjs data/c3l.db <password>`), also opens
  the admin panel. It keeps working even if the shared password is changed,
  forgotten or lost, and can be entered as "Current password" in Settings to
  reset the shared one. Keep it to yourself — it is the recovery key.
- **Dashboard** — revenue, orders, average order value, items sold; revenue/orders
  per day (bar+line), revenue share by stall and by category (donut charts);
  Today / 7-day / 30-day / 90-day / All-time filters
- **Demo reports** — the dashboard and orders list include 60 days of realistic
  demo sales by default (amber "Include demo data" chip, ~₹20k last 7 days) so the
  reports look alive when showing the system. Tap the chip to switch to real
  sales only; demo rows are flagged `is_demo` and can be purged in Insights
- **Orders** — full history, filter by status, mark paid / start preparing / cancel, **Export CSV**
- **Menu** — add / edit / delete items and prices, mark sold out, manage stalls (carts)
- **Insights** — most popular items (bar chart), slowest movers, zero-sold items,
  busiest hours, veg/non-veg mix + plain-English advice for restructuring the menu
- **Settings** — food court name, **your UPI ID** (shown in every QR), payee name, admin password
- **☁️ Backup** — shop-server sync status: hourly cloud push, nightly 2:30 am backup,
  local storage + retention cleanup, cloud verification and a manual-run control panel

## Data & storage
- Runs out of the box on a local database (zero setup — current mode)
- **To move to Supabase (free tier):** run `download/supabase-setup.sql` in the
  Supabase SQL editor, put the project URL + service_role key into `.env`
  (see `.env.example`), restart — the app switches automatically. Same features.

### Shop-server mode (local + cloud backup) — recommended for production
Runs the app on a mini PC in the shop; tablets open it over shop WiFi:
1. Free Supabase project → SQL editor → paste `download/supabase-setup.sql` → Run
2. Copy `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` into the environment
   and add `C3L_SYNC=1`, restart the app
3. That's it — watch everything in **Admin → ☁️ Backup**:
   - **Orders save locally, instantly, with or without internet.** New orders
     push to the cloud every hour; a night-time outage just delays the push
   - **Nightly backup at 2:30 am** — menu, prices, settings, admin password and
     all orders are mirrored to the cloud (catches up after a power cut)
   - **Local cleanup** — orders older than the retention window (default 90
     days) are deleted from the mini PC only after they are confirmed in the
     cloud; unsynced orders are never deleted
   - **Verify button** — compares cloud vs local counts and checks recent
     orders exist in the cloud, one by one
   - Demo/test orders never leave the shop machine
- Offline limits: voice recognition needs internet on the tablet (the type box
  is the fallback), and UPI needs the customer's phone to be online

## Notes from your menu photos
- Items that were covered with black tape on the boards were NOT invented —
  add them in Admin → Menu when you have their names (prices are in the SQL comments).
- Where the board prints two prices (e.g. Choco Fruits, fried rice), the item was
  created as two variants — Regular/Large or Half/Full — and voice ordering
  understands the size words. Rename or merge them in Admin if you prefer.
- Set your real UPI ID in Admin → Settings before going live (default is a placeholder).

## Tech stack (all free)
Next.js + React + Tailwind (UI) · Web Speech API (voice, built into Chrome/Edge —
no API key, no cost) · Supabase Postgres or local SQLite (data) · qrcode (UPI QR) ·
Recharts (reports) · bcryptjs (admin login). No paid service anywhere.
