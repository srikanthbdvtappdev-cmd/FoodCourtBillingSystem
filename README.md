# C3L Food Court — Voice Order & Admin System

A food-court ordering system built around ONE goal: **take orders as fast as possible.**

Four stalls (C3L Desserts, C3L Chaats, C3L Fast Food and Biryani, C3L Crumb Rasoi — 113 items,
extracted from the menu board photos). Three ways to order:

1. **Counter voice order** (`/voice`) — the owner/incharge repeats the customer's order to the
   mic, Indian-English tolerant ("seshwan", "panner", "two" heard as "to"). Items appear live;
   one tap to UPI QR or cash; prints one slip per counter plus the customer copy.
2. **Touch order** (`/`) — tap cards, big +/− steppers, sticky pay bar.
3. **Customer phone order** (`/order`) — scan the QR poster (Admin → QR poster), order and pay
   on their own phone (UPI intent or pay at counter), get a **token number**. The order lands
   on the **counter screen** (`/counter`) with a chime; the owner one-tap-verifies the payment
   and prints. Tokens are sequential per day across ALL order sources.

Admin panel (`/admin`): dashboard with charts, order history + CSV export, menu editor,
insights, settings (hotel name, UPI ID, passwords), cloud-backup control panel.

---

## Quick start (local, zero setup)

```bash
npm install
npm run dev        # → http://localhost:3000
```

Runs on a local SQLite database out of the box (Node 22+ required — `node:sqlite`).
Default admin login: **admin / admin123** — change it in Settings on first use.
`npm run seed:demo` resets the local DB and adds 60 days of demo sales for the reports.

## Production deploy (Vercel + Supabase, ~free)

A click-by-click guide for non-technical users ships with this repo:
**`C3L-production-setup-guide.pdf`**. Technical summary:

1. **Database** — create a free project at https://supabase.com (region: Mumbai),
   open SQL Editor, paste the entire **`supabase-setup.sql`** from this repo, Run.
   That creates the schema, all 4 stalls, 113 items and the default admin login.
2. **Keys** — Supabase → Project Settings → API → copy the **Project URL** and
   **service_role** key.
3. **Host** — push this repo to GitHub (private), import it on https://vercel.com,
   add the two environment variables below, Deploy. HTTPS URL is ready in ~2 minutes.
4. **First run** — sign in (`admin` / `admin123`), change the shared password in Settings,
   set the master password (below), verify the UPI ID, place a test order.

### Environment variables

| Variable | Required | Meaning |
|---|---|---|
| `SUPABASE_URL` | for cloud mode | Supabase project URL (`https://xxxx.supabase.co`) |
| `SUPABASE_SERVICE_ROLE_KEY` | for cloud mode | Supabase service_role key (server-side only — never commit it) |
| `C3L_SYNC=1` | hybrid mode only | Local SQLite stays primary; Supabase becomes the backup (see below) |
| `C3L_SQLITE_PATH` | optional | Local SQLite file location (default `./data/c3l.db`) |

No variables set → local SQLite mode. Only the two Supabase values → cloud Postgres mode.

### The master password (owner-only recovery key)

A separate password whose bcrypt hash lives in `settings.master_password_hash`. It opens the
admin panel even if the shared password is lost or changed, and can be entered as "Current
password" in Settings to reset the shared one. It is never exposed through any API.

```bash
# cloud (reads SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from env or .env)
node scripts/set-master-password.mjs --supabase "your-master-password"

# local sqlite
node scripts/set-master-password.mjs data/c3l.db "your-master-password"
```

Browser-only alternative (no Node.js): generate a bcrypt hash of your chosen password at a
bcrypt generator site (cost 10), then run this once in the Supabase SQL editor:

```sql
insert into public.settings (key, value) values ('master_password_hash', 'PASTE-THE-BCRYPT-HASH-HERE')
on conflict (key) do update set value = excluded.value;
```

## Shop-server mode (offline-capable, recommended if internet is unreliable)

Run the app on a mini PC in the shop (Node 22+, `npm install && npm run build && npm start`);
tablets and customer phones open it over shop WiFi. Set `SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY` **and** `C3L_SYNC=1`:

- Orders save locally instantly, with or without internet
- Hourly cloud push + nightly 2:30 am backup (menu, settings, passwords, all orders)
- Local cleanup of orders older than the retention window, only after they are confirmed
  in the cloud — unsynced orders are never deleted
- Watch and control everything in **Admin → ☁️ Backup**

Offline limits: speech recognition needs internet on the tablet (the type box is the
fallback); UPI needs the customer's phone online.

## Notes

- Payment is customer-claimed but **owner-verified** — nothing prints until the counter taps
  "Paid", so prank orders can just be cancelled. This is deliberate: a personal UPI ID has no
  payment-notification API. Auto-verify/auto-print would need a UPI gateway (Razorpay /
  Cashfree) — the code is structured to allow that later.
- The QR poster page (`/qr`) always generates QR codes for the domain the site is currently
  served from — after attaching a custom domain, regenerate and reprint the posters.
- Free-tier Supabase projects pause after ~1 week with zero traffic; a food court taking
  orders daily never hits this. If it ever pauses, Supabase emails you — click Restore.

## Tech stack (no paid service required)

Next.js 16 + React 19 + Tailwind v4 · Web Speech API (voice — built into Chrome/Edge, no key)
· Supabase Postgres or local SQLite (`node:sqlite`) · qrcode (UPI intent + QR) · Recharts
(reports) · bcryptjs (admin login). Node **22.x** required.
