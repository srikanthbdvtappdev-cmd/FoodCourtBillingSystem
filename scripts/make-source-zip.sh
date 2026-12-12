#!/usr/bin/env bash
# Package the complete C3L Food Court source into download/c3l-food-court-source.zip
# - mirrors the repo (all paths like download/supabase-setup.sql stay valid)
# - ships a fresh demo database (menu + stalls + settings + admin/admin123 + 60d demo sales)
# - excludes secrets (.env, .zcode-site), build artifacts (.next, tsbuildinfo),
#   node_modules and one-off QA json snapshots in scripts/
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

STAGE=/tmp/c3l-src/c3l-food-court
ZIP=download/c3l-food-court-source.zip
rm -rf /tmp/c3l-src
mkdir -p "$STAGE/data" "$STAGE/download"

echo "==> source directories (app, lib, db, public)"
cp -r app lib db public "$STAGE/"

echo "==> scripts (code only — skip QA json snapshots)"
mkdir -p "$STAGE/scripts"
cp scripts/*.sh scripts/*.mjs scripts/*.ts scripts/*.mts scripts/*.py "$STAGE/scripts/"

echo "==> root configs + docs"
cp package.json package-lock.json bun.lock tsconfig.json next.config.ts \
   next-env.d.ts postcss.config.mjs instrumentation.ts \
   .gitignore .env.example AGENTS.md "$STAGE/"
cp download/supabase-setup.sql "$STAGE/download/"

echo "==> root README (project guide + Quick start)"
awk '
  /^## The fast order-taking flows$/ && !done {
    print "## Quick start";
    print "";
    print "```bash";
    print "npm install";
    print "npm run dev          # -> http://localhost:3000";
    print "```";
    print "";
    print "- Ships ready to run: full menu, 60 days of demo reports and the admin account are in `data/c3l.db`";
    print "- Admin panel: **/admin** — default login **admin / admin123** (change it in Settings)";
    print "- Production: `npm run build && npm start`  ·  Fresh demo database: `npm run seed:demo`";
    print "- Requires Node 22.5+ (built-in `node:sqlite`) — no database service or API keys needed";
    print "";
    done = 1;
  }
  { print }
' download/README.md > "$STAGE/README.md"

echo "==> fresh demo database (menu + stalls + settings + admin/admin123 + 60d demo sales)"
C3L_SQLITE_PATH="$STAGE/data/c3l.db" npx tsx scripts/seed-sqlite.ts --reset --demo > /tmp/c3l-zip-seed.log 2>&1 \
  || { tail -5 /tmp/c3l-zip-seed.log; exit 1; }
tail -3 /tmp/c3l-zip-seed.log

# make the .db self-contained (fold the WAL back in, drop transient files)
node -e "
const { DatabaseSync } = require('node:sqlite');
const d = new DatabaseSync('$STAGE/data/c3l.db');
d.exec('PRAGMA wal_checkpoint(TRUNCATE)');
console.log('   stalls=%d items=%d orders=%d admins=%d',
  d.prepare('SELECT COUNT(*) c FROM stalls').get().c,
  d.prepare('SELECT COUNT(*) c FROM menu_items').get().c,
  d.prepare('SELECT COUNT(*) c FROM orders').get().c,
  d.prepare('SELECT COUNT(*) c FROM admin_users').get().c);
d.close();
"
rm -f "$STAGE/data/c3l.db-wal" "$STAGE/data/c3l.db-shm"

echo "==> sanity: no secrets / build artifacts in stage"
! ls "$STAGE/.env" 2>/dev/null && ! ls -d "$STAGE/.zcode-site" "$STAGE/node_modules" "$STAGE/.next" 2>/dev/null && echo "    clean"

echo "==> zip"
rm -f "$ZIP"
cd /tmp/c3l-src
zip -qr "/home/z/my-project/$ZIP" c3l-food-court
cd /home/z/my-project
echo "    $(du -h "$ZIP" | cut -f1)  $ZIP"
