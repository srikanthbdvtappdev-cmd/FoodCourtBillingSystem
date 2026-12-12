#!/usr/bin/env bash
# Local E2E for the deploy-password-preservation feature + offline/local mode.
# Runs against the dev server on :3000 (admin/admin123 dev credentials).
set -uo pipefail
BASE=http://localhost:3000
PASS=0; FAIL=0
ok()   { echo "PASS  $1"; PASS=$((PASS+1)); }
bad()  { echo "FAIL  $1"; FAIL=$((FAIL+1)); }
check() { # check <desc> <expected> <actual>
  [ "$2" = "$3" ] && ok "$1" || bad "$1 (want=$2 got=$3)"
}

echo "=== 1. menu loads (local db, no internet needed) ==="
ITEMS=$(curl -s --max-time 30 $BASE/api/items | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const j=JSON.parse(d);console.log(j.items.length+' '+new Set(j.items.map(i=>i.stall_name)).size)})")
check "113 items / 4 stalls from local db" "113 4" "$ITEMS"

echo "=== 2. place an order (local write path) ==="
ORDER=$(curl -s --max-time 30 -X POST $BASE/api/orders -H "Content-Type: application/json" -d '{"items":[{"item_id":1,"qty":2}],"payment_method":"cash","customer":"E2E"}')
OID=$(echo "$ORDER" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const j=JSON.parse(d);console.log(j.order?.id ?? 'ERR')})")
[ "$OID" != "ERR" ] && ok "order created (id=$OID)" || bad "order creation failed: $ORDER"

echo "=== 3. admin login + password-hash endpoint ==="
check "password-hash without session is 401" "401" "$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 $BASE/api/admin/password-hash)"
curl -s -c /tmp/e2e-cookies.txt -X POST $BASE/api/auth/login -H "Content-Type: application/json" -d '{"username":"admin","password":"admin123"}' > /dev/null
check "login admin123" "200" "$(curl -s -o /dev/null -w '%{http_code}' -b /tmp/e2e-cookies.txt --max-time 30 $BASE/api/auth/me)"
H1=$(curl -s -b /tmp/e2e-cookies.txt --max-time 30 $BASE/api/admin/password-hash)
echo "    hash before change: $(echo "$H1" | head -c 40)..."

echo "=== 4. sync status = local mode (offline-first) ==="
MODE=$(curl -s -b /tmp/e2e-cookies.txt --max-time 30 $BASE/api/admin/sync | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const j=JSON.parse(d);console.log(j.mode)})")
check "sync mode is local (cloud optional)" "local" "$MODE"

echo "=== 5. change the password in Settings (what the owner does) ==="
check "change admin123 -> e2e-pass-456" "200" "$(curl -s -o /dev/null -w '%{http_code}' -b /tmp/e2e-cookies.txt --max-time 30 -X PUT $BASE/api/admin/settings -H "Content-Type: application/json" -d '{"current_password":"admin123","new_password":"e2e-pass-456"}')"
check "old password now rejected" "401" "$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 -X POST $BASE/api/auth/login -H "Content-Type: application/json" -d '{"username":"admin","password":"admin123"}')"
curl -s -c /tmp/e2e-cookies2.txt -X POST $BASE/api/auth/login -H "Content-Type: application/json" -d '{"username":"admin","password":"e2e-pass-456"}' > /dev/null
check "new password logs in" "200" "$(curl -s -o /dev/null -w '%{http_code}' -b /tmp/e2e-cookies2.txt --max-time 30 $BASE/api/auth/me)"
LIVE_HASH=$(curl -s -b /tmp/e2e-cookies2.txt --max-time 30 $BASE/api/admin/password-hash | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{console.log(JSON.parse(d).password_hash)})")
echo "    live hash after change: ${LIVE_HASH:0:20}..."

echo "=== 6. preservation script: stamp the changed hash into a staged seed db ==="
rm -rf /tmp/e2e-stage && mkdir -p /tmp/e2e-stage
C3L_SQLITE_PATH=/tmp/e2e-stage/c3l.db npx tsx scripts/seed-sqlite.ts --reset --demo > /tmp/e2e-seed.log 2>&1
STAGED_PW_HASH_BEFORE=$(node -e "
  const {DatabaseSync}=require('node:sqlite');
  const d=new DatabaseSync('/tmp/e2e-stage/c3l.db');
  console.log(d.prepare(\"SELECT password_hash FROM admin_users WHERE username='admin'\").get().password_hash);
  d.close();")
echo "    staged seed (admin123):  ${STAGED_PW_HASH_BEFORE:0:20}..."

echo "    -- via login with the NEW password (deploy-time path A):"
OUT_A=$(node scripts/preserve-live-password.mjs /tmp/e2e-stage/c3l.db $BASE --password e2e-pass-456)
echo "    $OUT_A"
STAMPED_A=$(node -e "
  const {DatabaseSync}=require('node:sqlite');
  const d=new DatabaseSync('/tmp/e2e-stage/c3l.db');
  console.log(d.prepare(\"SELECT password_hash FROM admin_users WHERE username='admin'\").get().password_hash);
  d.close();")
[ "$STAMPED_A" = "$LIVE_HASH" ] && ok "staged hash == live changed hash" || bad "staged hash mismatch"
node -e "
  const bcrypt=require('bcryptjs');
  process.exit(bcrypt.compareSync('e2e-pass-456', '$STAMPED_A') ? 0 : 1);" \
  && ok "staged hash verifies the CHANGED password" || bad "staged hash does not verify changed password"

echo "    -- wrong password is reported cleanly (exit 2, no stamping):"
node scripts/preserve-live-password.mjs /tmp/e2e-stage/c3l.db $BASE --password admin123 2>/tmp/e2e-err.json
check "wrong-password exit code" "2" "$?"
rg -o '"reason":"[a-z-]+"' /tmp/e2e-err.json | head -1

echo "    -- via a session minted with the signing secret (deploy-time path B):"
DEV_SECRET=$(node -e "
  const {DatabaseSync}=require('node:sqlite');
  const d=new DatabaseSync('data/c3l.db');
  console.log(d.prepare(\"SELECT value FROM settings WHERE key='auth_secret'\").get().value);
  d.close();")
# re-seed, then preserve with the minted session (no password knowledge needed)
C3L_SQLITE_PATH=/tmp/e2e-stage/c3l.db npx tsx scripts/seed-sqlite.ts --reset --demo > /dev/null 2>&1
OUT_B=$(node scripts/preserve-live-password.mjs /tmp/e2e-stage/c3l.db $BASE --secret "$DEV_SECRET")
echo "    $OUT_B"
STAMPED_B=$(node -e "
  const {DatabaseSync}=require('node:sqlite');
  const d=new DatabaseSync('/tmp/e2e-stage/c3l.db');
  console.log(d.prepare(\"SELECT password_hash FROM admin_users WHERE username='admin'\").get().password_hash);
  d.close();")
[ "$STAMPED_B" = "$LIVE_HASH" ] && ok "minted-session path stamped the changed hash too" || bad "minted path hash mismatch"

echo "    -- verify-only mode:"
node scripts/preserve-live-password.mjs $BASE --secret "$DEV_SECRET" --verify-only
check "verify-only exit code" "0" "$?"

echo "=== 7. restore the dev password ==="
check "restore e2e-pass-456 -> admin123" "200" "$(curl -s -o /dev/null -w '%{http_code}' -b /tmp/e2e-cookies2.txt --max-time 30 -X PUT $BASE/api/admin/settings -H "Content-Type: application/json" -d '{"current_password":"e2e-pass-456","new_password":"admin123"}')"
check "admin123 works again" "200" "$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 -X POST $BASE/api/auth/login -H "Content-Type: application/json" -d '{"username":"admin","password":"admin123"}')"

echo "=== 8. master password (owner-only) ==="
MASTER_PW=$(cat data/deploy-secrets/master-password.txt)
check "master password logs in" "200" "$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 -X POST $BASE/api/auth/login -H "Content-Type: application/json" -d "{\"username\":\"admin\",\"password\":\"$MASTER_PW\"}")"
check "wrong master rejected" "401" "$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 -X POST $BASE/api/auth/login -H "Content-Type: application/json" -d '{"username":"admin","password":"c3l-Master-wrong"}')"
curl -s -c /tmp/e2e-cookies.txt -X POST $BASE/api/auth/login -H "Content-Type: application/json" -d "{\"username\":\"admin\",\"password\":\"$MASTER_PW\"}" > /dev/null
check "master session works (me endpoint)" "200" "$(curl -s -o /dev/null -w '%{http_code}' -b /tmp/e2e-cookies.txt --max-time 30 $BASE/api/auth/me)"
check "master session works (reports)" "200" "$(curl -s -o /dev/null -w '%{http_code}' -b /tmp/e2e-cookies.txt --max-time 30 "$BASE/api/admin/reports?range=7d")"

echo "=== 9. master hash never leaks in any API ==="
LEAK_BOOT=$(curl -s --max-time 30 $BASE/api/bootstrap | rg -c "master" || echo 0)
LEAK_SET=$(curl -s -b /tmp/e2e-cookies.txt --max-time 30 $BASE/api/admin/settings | rg -c "master" || echo 0)
check "no 'master' string in public bootstrap API" "0" "${LEAK_BOOT:-0}"
check "no 'master' string in admin settings API" "0" "${LEAK_SET:-0}"

echo "=== 10. master survives a shared-password change ==="
check "change shared pw admin123 -> staff-pw-789" "200" "$(curl -s -o /dev/null -w '%{http_code}' -b /tmp/e2e-cookies.txt --max-time 30 -X PUT $BASE/api/admin/settings -H "Content-Type: application/json" -d '{"current_password":"admin123","new_password":"staff-pw-789"}')"
check "master STILL logs in after shared change" "200" "$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 -X POST $BASE/api/auth/login -H "Content-Type: application/json" -d "{\"username\":\"admin\",\"password\":\"$MASTER_PW\"}")"

echo "=== 11. master authorizes resetting the shared password ==="
curl -s -c /tmp/e2e-cookies.txt -X POST $BASE/api/auth/login -H "Content-Type: application/json" -d "{\"username\":\"admin\",\"password\":\"$MASTER_PW\"}" > /dev/null
check "reset shared pw using MASTER as current" "200" "$(curl -s -o /dev/null -w '%{http_code}' -b /tmp/e2e-cookies.txt --max-time 30 -X PUT $BASE/api/admin/settings -H "Content-Type: application/json" -d "{\"current_password\":\"$MASTER_PW\",\"new_password\":\"admin123\"}")"
check "shared pw admin123 works again" "200" "$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 -X POST $BASE/api/auth/login -H "Content-Type: application/json" -d '{"username":"admin","password":"admin123"}')"
check "staff cannot reset with a wrong current" "403" "$(curl -s -o /dev/null -w '%{http_code}' -b /tmp/e2e-cookies.txt --max-time 30 -X PUT $BASE/api/admin/settings -H "Content-Type: application/json" -d '{"current_password":"not-the-password","new_password":"hacked123"}')"

echo
echo "RESULT: $PASS passed, $FAIL failed"
[ "$FAIL" = "0" ]
