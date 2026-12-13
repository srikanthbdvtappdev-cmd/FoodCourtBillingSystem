#!/usr/bin/env bash
# Rebuild .zcode-site/stage from scratch and redeploy the C3L site.
#
# Credentials on the live site after a deploy:
#   - admin password  the SHARED one from admin-password.txt — unless it was
#                     changed in Settings, in which case the LIVE hash is
#                     fetched before the deploy and stamped into the fresh
#                     seed, so the change survives (always attempted; falls
#                     back through signing-secret session → master password
#                     → known shared password).
#   - master password the OWNER-ONLY one. If master-password.txt (plaintext)
#                     exists it is (re)set from it; otherwise the hash is
#                     carried over from the local data/c3l.db (or the previous
#                     stage seed) so the owner's master password keeps working
#                     even when the sandbox holding the plaintext was recycled.
#
# Secrets live in .zcode-site/ and are backed up to data/deploy-secrets/
# (survives .zcode-site clears; never packaged into the source zip).
# Usage:  bash scripts/redeploy-site.sh
#         C3L_FORCE_DEPLOY=1 bash scripts/redeploy-site.sh   (skip preserve step)
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

SITE_URL="https://c3l-food-court-9bck.zai-ai.site"
SECRETS_DIR=.zcode-site
SECRET_BACKUP=data/deploy-secrets

# ---- recover secrets if .zcode-site was cleared ----
recover() { # recover <filename> <generator-cmd...>
  local name=$1; shift
  if [ ! -f "$SECRETS_DIR/$name" ]; then
    mkdir -p "$SECRETS_DIR"
    if [ -f "$SECRET_BACKUP/$name" ]; then
      cp "$SECRET_BACKUP/$name" "$SECRETS_DIR/$name"
      echo "==> recovered $name from $SECRET_BACKUP"
    else
      "$@"
    fi
  fi
}

if [ ! -f "$SECRETS_DIR/admin-password.txt" ] && [ ! -f "$SECRET_BACKUP/admin-password.txt" ]; then
  echo "missing $SECRETS_DIR/admin-password.txt (and no backup)"; exit 1
fi
recover admin-password.txt true
recover master-password.txt true
PW=$(cat "$SECRETS_DIR/admin-password.txt")
if [ -s "$SECRETS_DIR/master-password.txt" ]; then
  MASTER_PW=$(cat "$SECRETS_DIR/master-password.txt")
else
  # plaintext lost (sandbox recycled) — the hash in the local shop database
  # (or the previous stage seed) keeps the same owner master password alive
  MASTER_SRC=""
  [ -f data/c3l.db ] && MASTER_SRC=data/c3l.db
  [ -z "$MASTER_SRC" ] && [ -f "$SECRETS_DIR/stage/seed/c3l.db" ] && MASTER_SRC="$SECRETS_DIR/stage/seed/c3l.db"
  if [ -z "$MASTER_SRC" ]; then
    echo "missing master-password.txt and no local db to carry the hash from"; exit 1
  fi
  MASTER_PW=""
  echo "==> master password plaintext unavailable — will carry the HASH from $MASTER_SRC"
fi

if [ ! -f "$SECRETS_DIR/auth-secret.txt" ]; then
  mkdir -p "$SECRETS_DIR"
  if [ -f "$SECRET_BACKUP/auth-secret.txt" ]; then
    cp "$SECRET_BACKUP/auth-secret.txt" "$SECRETS_DIR/auth-secret.txt"
    echo "==> recovered auth-secret.txt from $SECRET_BACKUP"
  elif [ -f "$SECRETS_DIR/stage/seed/c3l.db" ]; then
    # the previous stage seed still carries the stable secret
    node -e "
      const { DatabaseSync } = require('node:sqlite');
      const d = new DatabaseSync('$SECRETS_DIR/stage/seed/c3l.db');
      const s = d.prepare(\"SELECT value FROM settings WHERE key='auth_secret'\").get();
      if (!s) process.exit(1);
      require('fs').writeFileSync('$SECRETS_DIR/auth-secret.txt', s.value);
      d.close();" && echo "==> recovered auth-secret.txt from the previous stage seed" || true
  fi
fi
if [ ! -s "$SECRETS_DIR/auth-secret.txt" ]; then
  # fresh secret: any admin logged in on the live site is signed out once
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))" > "$SECRETS_DIR/auth-secret.txt"
  echo "==> generated a NEW signing secret (live admin sessions are signed out once)"
fi
AUTH_SECRET=$(cat "$SECRETS_DIR/auth-secret.txt")

mkdir -p "$SECRET_BACKUP"
cp "$SECRETS_DIR/admin-password.txt" "$SECRET_BACKUP/admin-password.txt"
cp "$SECRETS_DIR/auth-secret.txt" "$SECRET_BACKUP/auth-secret.txt"
if [ -s "$SECRETS_DIR/master-password.txt" ]; then
  cp "$SECRETS_DIR/master-password.txt" "$SECRET_BACKUP/master-password.txt"
fi

echo "==> production build"
npm run build >/tmp/c3l-build.log 2>&1 || { tail -20 /tmp/c3l-build.log; exit 1; }
echo "    build ok"

echo "==> fresh stage"
rm -rf .zcode-site/stage
mkdir -p .zcode-site/stage/seed

echo "==> seed db (menu + stalls + settings + 60 days of demo sales, is_demo-flagged)"
C3L_SQLITE_PATH=.zcode-site/stage/seed/c3l.db npx tsx scripts/seed-sqlite.ts --reset --demo >/tmp/c3l-seed.log 2>&1 || { tail /tmp/c3l-seed.log; exit 1; }

echo "==> set admin password + stable session secret + owner-only master password"
node scripts/set-stage-admin-pw.mjs .zcode-site/stage/seed/c3l.db "$PW" "$AUTH_SECRET" >/dev/null
if [ -n "$MASTER_PW" ]; then
  node scripts/set-master-password.mjs .zcode-site/stage/seed/c3l.db "$MASTER_PW" >/dev/null
else
  node scripts/copy-master-hash.mjs "$MASTER_SRC" .zcode-site/stage/seed/c3l.db
fi

# ---- ALWAYS preserve the live shared-admin password (it may have been changed
# ---- in Settings). Try signing-secret session, then master, then known pw.
if [ "${C3L_FORCE_DEPLOY:-0}" != "1" ]; then
  echo "==> preserve the live admin password (fetch current hash, stamp into the seed)"
  PRESERVED=""
  for attempt in "secret" "master" "password"; do
    case "$attempt" in
      secret)  ARGS=(--secret "$AUTH_SECRET"); WHAT="signing-secret session" ;;
      master)  [ -z "$MASTER_PW" ] && continue
               ARGS=(--password "$MASTER_PW"); WHAT="master password" ;;
      password) ARGS=(--password "$PW");        WHAT="known shared password" ;;
    esac
    if node scripts/preserve-live-password.mjs .zcode-site/stage/seed/c3l.db "$SITE_URL" "${ARGS[@]}" >/tmp/c3l-preserve.json 2>/tmp/c3l-preserve-err.json; then
      PRESERVED="$WHAT"
      echo "    preserved via $WHAT: $(cat /tmp/c3l-preserve.json)"
      break
    else
      echo "    $WHAT failed: $(node -e "try{const j=JSON.parse(require('fs').readFileSync('/tmp/c3l-preserve-err.json','utf8'));console.log(j.reason)}catch{console.log('unknown')}")"
    fi
  done
  if [ -z "$PRESERVED" ]; then
    echo "    !! could not read the live password hash — continuing anyway:"
    echo "    !! the shared password resets to admin-password.txt after this deploy,"
    echo "    !! and the master password keeps working (owner is never locked out)."
  fi
fi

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

# ---- post-deploy verification ----
echo "==> verify live site"
sleep 5
if [ -n "$MASTER_PW" ]; then
  MASTER_LOGIN=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 -X POST "$SITE_URL/api/auth/login" \
    -H "Content-Type: application/json" -d "{\"username\":\"admin\",\"password\":\"$MASTER_PW\"}" || echo "NET")
  if [ "$MASTER_LOGIN" = "200" ]; then
    echo "    master password login OK (owner credential verified)"
  else
    echo "    !! WARNING: master login returned HTTP $MASTER_LOGIN — check $SITE_URL/admin"
  fi
else
  echo "    master password: hash carried over (plaintext not held here) — verify with the owner's own master login"
fi
if [ "${PRESERVED:-}" != "" ]; then
  echo "    shared admin password was preserved from the live site"
else
  SHARED_LOGIN=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 -X POST "$SITE_URL/api/auth/login" \
    -H "Content-Type: application/json" -d "{\"username\":\"admin\",\"password\":\"$PW\"}" || echo "NET")
  [ "$SHARED_LOGIN" = "200" ] && echo "    shared admin password OK (admin-password.txt)" \
    || echo "    !! shared admin password check returned HTTP $SHARED_LOGIN (master still works)"
fi
echo "==> done: $SITE_URL"
