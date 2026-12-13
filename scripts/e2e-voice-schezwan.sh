#!/usr/bin/env bash
# E2E: voice parser on the /voice page — schezwan fix + drift families.
# The type box Enter path runs the SAME parseOrderText pipeline as ASR results.
# Keyboard (Escape+Enter) is used instead of the Add button: the sticky charge
# bar overlays the bottom of the page and intercepts clicks on it.
# Run: bash scripts/e2e-voice-schezwan.sh   (dev server must be up on :3000)
set -u
BASE="http://localhost:3000"
A="agent-browser"
pass=0; fail=0

ok() { if [ "$2" -eq 0 ]; then pass=$((pass+1)); echo "PASS  $1"; else fail=$((fail+1)); echo "FAIL  $1"; fi; }

page() { $A snapshot 2>/dev/null; }

# ref lookup among interactive elements: first match for pattern $1
ref_of() { $A snapshot -i 2>/dev/null | grep -m1 -i "$1" | sed -E 's/.*\[ref=([a-z0-9]+)\].*/\1/'; }

# type a sentence into the type box and apply it through the full parser:
# fresh ref each call (refs go stale across re-renders), Escape closes the
# autocomplete, Enter runs applyTyped -> parseOrderText.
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

# ---------- 1. the reported bug: schezwan drift + fuzzy mint, one sentence ----------
echo "== 1. 'do egg setchwan fried rice aur minute mojito' =="
type_add "do egg setchwan fried rice aur minute mojito"
T=$(page)
echo "$T" | grep -q "Egg Schezwan Fried Rice"; ok "Egg Schezwan Fried Rice row appears" $?
echo "$T" | grep -q "Mint Mojito"; ok "Mint Mojito row appears" $?
echo "$T" | grep -q "minute mojito"; ok "amber 'heard: minute mojito' annotation" $?
echo "$T" | grep -q "₹218"; ok "qty 2 bound from 'do' (2 × ₹109 = ₹218)" $?
echo "$T" | grep -q "₹327"; ok "list total ₹327 (218 + 109)" $?
echo "$T" | grep -qiE "Current list \(3 items\)"; ok "list header '3 items' (2+1)" $?

# ---------- 2. bare ambiguous short stays unmatched -> chips ----------
echo "== 2. 'schezwan rice' (egg vs chicken — must NOT auto-add) =="
ROWS_BEFORE=$(page | grep -c "Schezwan Fried Rice")
type_add "schezwan rice"
T=$(page)
ROWS_AFTER=$(echo "$T" | grep -c "Schezwan Fried Rice")
[ "$ROWS_AFTER" -le "$ROWS_BEFORE" ]; ok "no new row auto-added for the ambiguous short" $?
echo "$T" | grep -qi "Not recognised"; ok "'Not recognised' chips card shown" $?

# ---------- 3. chip -> Did you mean -> tap to add ----------
echo "== 3. tap chip and suggestion =="
CHIP=$(ref_of "schezwan")
if [ -n "$CHIP" ]; then
  $A click "@$CHIP" >/dev/null 2>&1; sleep 1
  page | grep -qi "Did you mean"; ok "'Did you mean…' panel opens" $?
  SUG=$(ref_of "Egg Schezwan Fried Rice")
  $A click "@$SUG" >/dev/null 2>&1; sleep 1
  page | grep -q "Egg Schezwan Fried Rice"; ok "suggestion tap adds the item" $?
else
  echo "FAIL  chip not found"; fail=$((fail+1))
fi

# ---------- 4. more drift families through the same box ----------
echo "== 4. more drift families =="
for pair in "chiken schezwan chilli|Chicken Schezwan Chilli" \
            "chili chicken dry|Chilli Chicken Dry" \
            "water melon mojito|Watermelon Mojito" \
            "pau bhaji|Pav Bhaji" \
            "chese pav bhaji|Cheese Pav Bhaji"; do
  HEARD="${pair%%|*}"; WANT="${pair##*|}"
  type_add "$HEARD"
  page | grep -q "$WANT"; ok "'$HEARD' -> $WANT" $?
done

# ---------- 5. place the order (cash) ----------
echo "== 5. checkout =="
PAY=$(ref_of "counter")
$A click "@$PAY" >/dev/null 2>&1; sleep 1
page | grep -qi "Charge the customer"; ok "pay step reached" $?
CUST=$(ref_of "Ramesh / Table 4")
$A fill "@$CUST" "E2E Voice" >/dev/null 2>&1
CASH=$(ref_of "Cash — mark paid")
$A click "@$CASH" >/dev/null 2>&1
sleep 2
T=$(page)
echo "$T" | grep -qi "Order placed — collect the cash"; ok "cash order placed flash" $?
echo "$T" | grep -qiE "Paid|New order|receipt"; ok "receipt step visible" $?

echo
if [ "$fail" -eq 0 ]; then echo "ALL PASS — $pass passed"; else echo "FAILURES! — $pass passed, $fail failed"; fi
$A close >/dev/null 2>&1
[ "$fail" -eq 0 ] && exit 0 || exit 1
