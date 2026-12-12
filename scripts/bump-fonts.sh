#!/usr/bin/env bash
# Bump every font size in the tablet ordering UI by +2 units (user: "if it's 10 then make it 12").
# Scope: OrderScreen.tsx (customer /), VoiceOrder.tsx (staff /voice), ui.tsx (shared widgets).
# NOT touched: counter-bills.tsx (72mm thermal print CSS must stay full size),
#              admin/* (owner back-office, not the tablet UI),
#              html root font-size 17px (rem-based spacing/padding would inflate the layout).
# Named Tailwind classes converted to px equivalents (+2) with root=17px:
#   xs 12.75->15, sm 14.875->17, lg 19.125->21, 2xl 25.5->27.5, 3xl 31.875->34, 4xl 38.25->40
set -euo pipefail
cd "$(dirname "$0")/.."

FILES=(app/components/OrderScreen.tsx app/components/VoiceOrder.tsx app/components/ui.tsx)

# Named classes first (mutually exclusive, no collision with px patterns).
perl -pi -e '
  s|\btext-xs\b|text-[15px]|g;
  s|\btext-sm\b|text-[17px]|g;
  s|\btext-lg\b|text-[21px]|g;
  s|\btext-2xl\b|text-[27.5px]|g;
  s|\btext-3xl\b|text-[34px]|g;
  s|\btext-4xl\b|text-[40px]|g;
' "${FILES[@]}"

# Explicit px values, DESCENDING order so earlier replacements are never re-hit
# (8.5 -> 10.5 runs last, after the 10.5 -> 12.5 rule has already consumed originals).
perl -pi -e '
  s|text-\[11\.5px\]|text-[13.5px]|g;
  s|text-\[10\.5px\]|text-[12.5px]|g;
  s|text-\[10px\]|text-[12px]|g;
  s|text-\[9px\]|text-[11px]|g;
  s|text-\[8\.5px\]|text-[10.5px]|g;
' "${FILES[@]}"

# globals.css: veg/non-veg dot label 9px -> 11px (screen UI only; .pb print rules untouched).
perl -pi -e 's|(\.veg-mark > span \{ font-size: )9px|$1 11px|' app/globals.css

echo "--- remaining old values (must all be 0) ---"
for f in "${FILES[@]}"; do
  echo "$f: old-px=$(rg -c 'text-\[(8\.5|9|10|10\.5|11\.5)px\]' "$f" || echo 0) named=$(rg -c '\btext-(xs|sm|lg|2xl|3xl|4xl)\b' "$f" || echo 0)"
done
echo "--- new values ---"
for f in "${FILES[@]}"; do rg -o 'text-\[[0-9.]+px\]' "$f" | sort | uniq -c; done
rg -n 'veg-mark > span' app/globals.css
