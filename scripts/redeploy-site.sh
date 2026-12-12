#!/usr/bin/env bash
# Rebuild .zcode-site/stage from scratch and redeploy the C3L site.
# Keeps the SAME admin password (from .zcode-site/admin-password.txt).
# Usage: bash scripts/redeploy-site.sh
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

PW_FILE=.zcode-site/admin-password.txt
if [ ! -f "$PW_FILE" ]; then echo "missing $PW_FILE"; exit 1; fi
PW=$(cat "$PW_FILE")

# Stable session-signing secret: generated once, reused on every deploy so the
# owner's admin login survives redeploys and instance restarts (the live DB is
# re-seeded from this stage on every fresh instance, so the secret must ship
# with it). Without this, every deploy logged the dashboard out with a
# confusing "Could not load reports" error.
SECRET_FILE=.zcode-site/auth-secret.txt
if [ ! -f "$SECRET_FILE" ]; then
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))" > "$SECRET_FILE"
fi
AUTH_SECRET=$(cat "$SECRET_FILE")

# Guard: the owner can change the admin password in Settings. Deploying seeds
# the DB with $PW, which would silently revert their change. Abort instead —
# ask the owner for the new password and save it to $PW_FILE first.
# Override with C3L_FORCE_DEPLOY=1 (e.g. owner forgot the password and wants a reset).
SITE_URL="https://c3l-food-court-9bck.zai-ai.site"
if [ "${C3L_FORCE_DEPLOY:-0}" != "1" ]; then
  echo "==> check live admin password (protects a password changed in Settings)"
  LOGIN_CODE=$(curl -s -o /tmp/c3l-live-login.json -w '%{http_code}' --max-time 15 \
    -X POST "$SITE_URL/api/auth/login" \
    -H "Content-Type: application/json" \
    -d "{\"username\":\"admin\",\"password\":\"$PW\"}" || echo "NET")
  if [ "$LOGIN_CODE" = "401" ]; then
    echo "!! ABORT — the live site's admin password was CHANGED in Settings and no longer"
    echo "!! matches $PW_FILE. Deploying now would silently reset it to the launch password."
    echo "!! Get the new password from the owner, save it to $PW_FILE, then deploy again."
    echo "!! (Forgot-password reset: put the desired new password in $PW_FILE and run"
    echo "!!   C3L_FORCE_DEPLOY=1 bash scripts/redeploy-site.sh)"
    exit 1
  elif [ "$LOGIN_CODE" != "200" ]; then
    echo "    (could not verify: HTTP $LOGIN_CODE — continuing; if the password was"
    echo "     changed recently, deploying will reset it to the launch password)"
  fi
fi

echo "==> production build"
npm run build >/tmp/c3l-build.log 2>&1 || { tail -20 /tmp/c3l-build.log; exit 1; }
echo "    build ok"

echo "==> fresh stage"
rm -rf .zcode-site/stage
mkdir -p .zcode-site/stage/seed

echo "==> seed db (menu + stalls + settings + 60 days of demo sales, is_demo-flagged)"
C3L_SQLITE_PATH=.zcode-site/stage/seed/c3l.db npx tsx scripts/seed-sqlite.ts --reset --demo >/tmp/c3l-seed.log 2>&1 || { tail /tmp/c3l-seed.log; exit 1; }

echo "==> set admin password (same as before: $PW) + stable session secret"
node scripts/set-stage-admin-pw.mjs .zcode-site/stage/seed/c3l.db "$PW" "$AUTH_SECRET" >/dev/null

echo "==> copy standalone server + static assets"
cp -r .next/standalone/. .zcode-site/stage/
mkdir -p .zcode-site/stage/.next/static
cp -r .next/static/. .zcode-site/stage/.next/static/

# Next.js standalone does NOT bundle public/ — copy it explicitly
# (food photos for the menu tiles, favicon, etc.)
echo "==> copy public assets ($(du -sh public 2>/dev/null | cut -f1))"
mkdir -p .zcode-site/stage/public
cp -r public/. .zcode-site/stage/public/

echo "==> start.sh"
cat > .zcode-site/stage/start.sh <<'EOF'
#!/usr/bin/env bash
# ZCode Sites start.sh — C3L Food Court (Next.js standalone server).
# Runs in the foreground on 0.0.0.0:3000. Dependencies ship in ./node_modules.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

export NODE_ENV=production
export PORT="${PORT:-3000}"
# Different frameworks read different variables for the bind address; set all of them.
export HOST=0.0.0.0 HOSTNAME=0.0.0.0
# The instance has 1 GB; leave headroom for non-heap memory.
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=768}"

# Writable but temporary storage (lost when the instance is recycled).
# The SQLite database lives there so orders can be placed; it is re-seeded
# from the packaged read-only copy on every fresh instance.
export DATA_DIR="${DATA_DIR:-$PWD/data}"
mkdir -p "$DATA_DIR"
export C3L_SQLITE_PATH="$DATA_DIR/c3l.db"
if [ ! -f "$C3L_SQLITE_PATH" ]; then
  cp ./seed/c3l.db "$C3L_SQLITE_PATH"
fi

# Next.js standalone server
exec node server.js
EOF
chmod +x .zcode-site/stage/start.sh

# the standalone trace copies the local .env — never package it
rm -f .zcode-site/stage/.env

echo "==> local check"
node skills/site-deploy/scripts/zcode-site.mjs check .zcode-site/stage

echo "==> deploy (existing site)"
node skills/site-deploy/scripts/zcode-site.mjs deploy .zcode-site/stage
