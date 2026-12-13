#!/usr/bin/env bash
# E2E: the reported counter utterance on /voice —
#   "2 egg schezwan fried rice, choco dip strawberry, one veg schezwan fried rice"
# plus the Indian-English drift families and the false-positive guards.
# The type box Enter path runs the SAME parseOrderText pipeline as ASR results.
# Run: bash scripts/e2e-voice-indian.sh   (dev server must be up on :3000)
set -u
BASE="http://localhost:3000"
A="agent-browser"
pass=0; fail=0

ok() { if [ "$2" -eq 0 ]; then pass=$((pass+1)); echo "PASS  $1"; else fail=$((fail+1)); echo "FAIL  $1"; fi; }

page() { $A snapshot 2>/dev/null; }

ref_of() { $A snapshot -i 2>/dev/null | grep -m1 -i "$1" | sed -E 's/.*\[ref=([a-z0-9]+)\].*/\1/'; }

type_add() {
  local sent="$1"
  local tb; tb=$(ref_of "masala puri and 1 cheese")
  [ -z "$tb" ] && { echo "  (type box not found)"; return 1; }
  $A fill "@$tb" "$sent" >/dev/null 2>&1
  $A press Escape >/dev/null 2>&1
  $A press Enter >/dev/null 2>&1
  sleep 1
}

echo "== open /voice =="
$A open "$BASE/voice" >/dev/null 2>&1
$A wait --load networkidle >/dev/null 2>&1
sleep 1

# ---------- 1. the exact reported utterance ----------
echo "== 1. exact utterance: '2 egg schezwan fried rice choco dip strawberry one veg schezwan fried rice' =="
type_add "2 egg schezwan fried rice choco dip strawberry one veg schezwan fried rice"
T=$(page)
echo "$T" | grep -q "Egg Schezwan Fried Rice"; ok "Egg Schezwan Fried Rice row appears" $?
echo "$T" | grep -q "Choco Dip Strawberry"; ok "Choco Dip Strawberry row appears" $?
echo "$T" | grep -q "₹218"; ok "qty 2 bound (2 × ₹109 = ₹218)" $?
echo "$T" | grep -q "₹243"; ok "list total ₹243 (218 + 25)" $?
echo "$T" | grep -q "Chicken Fried Rice" && { echo "FAIL  false Chicken Fried Rice row"; fail=$((fail+1)); } || { echo "PASS  no false Chicken Fried Rice row"; pass=$((pass+1)); }
echo "$T" | grep -qi "Not recognised"; ok "'Not recognised' chips for 'veg schezwan fried rice' (not on the board)" $?

# ---------- 2. chips -> Did you mean -> the schezwan fried rice suggestions ----------
echo "== 2. chip suggestions cover veg schezwan =="
CHIP=$(ref_of "❓ schezwan")
if [ -n "$CHIP" ]; then
  # the type box sits at the bottom: typing scrolled the page down and the
  # sticky charge bar overlays the chips — bring the chip back into view
  $A scrollintoview "@$CHIP" >/dev/null 2>&1; sleep 0.5
  $A click "@$CHIP" >/dev/null 2>&1; sleep 1
  T=$(page)
  echo "$T" | grep -qi "Did you mean"; ok "'Did you mean…' panel opens" $?
  echo "$T" | grep -q "Chicken Schezwan Fried Rice"; ok "Chicken Schezwan suggested (Egg already in the list, so it's excluded)" $?
  # tap the suggestion — adds the item the customer most likely wanted
  SUG=$(ref_of "Chicken Schezwan Fried Rice ₹129")
  if [ -n "$SUG" ]; then
    $A scrollintoview "@$SUG" >/dev/null 2>&1
    $A click "@$SUG" >/dev/null 2>&1; sleep 1
    page | grep -q "CURRENT LIST (4 ITEMS)"; ok "suggestion tap adds Chicken Schezwan (4 items now)" $?
  else
    echo "FAIL  Chicken Schezwan suggestion not found"; fail=$((fail+1))
  fi
else
  echo "FAIL  schezwan chip not found"; fail=$((fail+1))
fi

# ---------- 3. the same utterance with heavy ASR drift ----------
echo "== 3. drifted utterance: 'to egg suchvan fried rice choco dipped strawberry one veg sezwan fried rice' =="
type_add "to egg suchvan fried rice choco dipped strawberry one veg sezwan fried rice"
T=$(page)
echo "$T" | grep -q "Egg Schezwan Fried Rice"; ok "suchvan + sezwan still match Egg Schezwan" $?
echo "$T" | grep -q "Choco Dip Strawberry"; ok "'choco dipped strawberry' matches Choco Dip Strawberry" $?
echo "$T" | grep -q "Chicken Fried Rice" && { echo "FAIL  false Chicken Fried Rice row"; fail=$((fail+1)); } || { echo "PASS  no false Chicken Fried Rice row"; pass=$((pass+1)); }

# ---------- 4. split-word schezwan + kitchen ----------
echo "== 4. split schezwan + kitchen garble =="
type_add "2 egg says one fried rice"
page | grep -q "Egg Schezwan Fried Rice"; ok "'says one' -> Egg Schezwan Fried Rice" $?
type_add "kitchen fried rice"
page | grep -q "Chicken Fried Rice"; ok "'kitchen fried rice' -> Chicken Fried Rice (ASR garble of chicken)" $?

# ---------- 5. Indian kitchen words + drift families ----------
echo "== 5. Indian pronunciations =="
for pair in "piri piri fries|Peri Peri French Fries" \
            "bada gobi fried rice|Gobi Fried Rice" \
            "anda bhurji|Egg Bhurji" \
            "veggie burger|Veg Classic Burger" \
            "chicken chilli dry|Chilli Chicken Dry" \
            "panner sandwich|Paneer Sandwich" \
            "aloo garlic shots|Potato Garlic Shots" \
            "kela choco bun|Banana Chocolate Bun" \
            "blue kuracao mojito|Blue Curaçao Mojito"; do
  HEARD="${pair%%|*}"; WANT="${pair##*|}"
  type_add "$HEARD"
  page | grep -q "$WANT"; ok "'$HEARD' -> $WANT" $?
done

# ---------- 6. size fallback: bada over a Half/Full dish must pick Full ----------
echo "== 6. size fallback =="
T=$(page)
echo "$T" | grep -q "Gobi Fried Rice (Full)"; ok "'bada gobi fried rice' picked the FULL (was Half before the fix)" $?

# ---------- 7. nothing false-added for off-menu dishes ----------
echo "== 7. off-menu guard =="
ROWS_BEFORE=$(page | grep -c "Noodles")
type_add "egg schezwan noodles"
ROWS_AFTER=$(page | grep -c "Noodles")
[ "$ROWS_AFTER" -le "$ROWS_BEFORE" ]; ok "'egg schezwan noodles' adds nothing (not on the board)" $?

# ---------- 8. checkout (cash) ----------
echo "== 8. checkout =="
PAY=$(ref_of "counter")
$A click "@$PAY" >/dev/null 2>&1; sleep 1
page | grep -qi "Charge the customer"; ok "pay step reached" $?
CUST=$(ref_of "Ramesh / Table 4")
$A fill "@$CUST" "E2E Indian Voice" >/dev/null 2>&1
CASH=$(ref_of "Cash — mark paid")
$A click "@$CASH" >/dev/null 2>&1
sleep 2
T=$(page)
echo "$T" | grep -qi "Order placed — collect the cash"; ok "cash order placed" $?

echo
if [ "$fail" -eq 0 ]; then echo "ALL PASS — $pass passed"; else echo "FAILURES! — $pass passed, $fail failed"; fi
$A close >/dev/null 2>&1
[ "$fail" -eq 0 ] && exit 0 || exit 1
