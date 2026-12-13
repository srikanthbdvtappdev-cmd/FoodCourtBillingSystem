#!/usr/bin/env bash
# E2E against the LIVE site: the reported utterance through the real deployed
# parser. Run: bash scripts/e2e-live-indian.sh
set -u
BASE="https://c3l-food-court-9bck.zai-ai.site"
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
  sleep 1.5
}

echo "== open live /voice =="
$A open "$BASE/voice" >/dev/null 2>&1
$A wait --load networkidle >/dev/null 2>&1
sleep 2

echo "== exact reported utterance =="
type_add "2 egg schezwan fried rice choco dip strawberry one veg schezwan fried rice"
T=$(page)
echo "$T" | grep -q "Egg Schezwan Fried Rice"; ok "Egg Schezwan Fried Rice row (x2)" $?
echo "$T" | grep -q "Choco Dip Strawberry"; ok "Choco Dip Strawberry row" $?
echo "$T" | grep -q "₹218"; ok "qty 2 bound (₹218)" $?
echo "$T" | grep -q "₹243"; ok "total ₹243" $?
echo "$T" | grep -q "Chicken Fried Rice" && { echo "FAIL  false Chicken Fried Rice"; fail=$((fail+1)); } || { echo "PASS  no false row"; pass=$((pass+1)); }
echo "$T" | grep -qi "Not recognised"; ok "chips for 'veg schezwan fried rice'" $?

echo "== drifted utterance =="
type_add "to egg suchvan fried rice choco dipped strawberry one veg sezwan fried rice"
T=$(page)
echo "$T" | grep -q "Egg Schezwan Fried Rice"; ok "suchvan/sezwan -> Egg Schezwan" $?
echo "$T" | grep -q "Choco Dip Strawberry"; ok "choco dipped -> Choco Dip Strawberry" $?


echo "== the three utterances from the shop screenshot (verbatim) =="
type_add "to choco deep strawberry"
T=$(page); echo "$T" | grep -q "Choco Dip Strawberry"; ok "'to choco deep strawberry' -> Choco Dip Strawberry" $?
type_add "to Ek seshwan fried rice"
T=$(page); echo "$T" | grep -q "Egg Schezwan Fried Rice"; ok "'to Ek seshwan fried rice' -> Egg Schezwan Fried Rice" $?

echo
if [ "$fail" -eq 0 ]; then echo "LIVE ALL PASS — $pass passed"; else echo "LIVE FAILURES! — $pass passed, $fail failed"; fi
$A close >/dev/null 2>&1
[ "$fail" -eq 0 ] && exit 0 || exit 1
