#!/usr/bin/env bash
# QA helper: screenshot a URL and run vision QA on it
# usage: ./qa.sh <url> <name> [prompt]
URL="$1"; NAME="$2"; PROMPT="${3:-QA check this web app screen: 1) what screen/section is shown 2) any layout problems, overlapping or cut-off text, broken UI, misaligned elements 3) is it professional-looking? Answer briefly.}"
agent-browser open "$URL" >/dev/null 2>&1
agent-browser wait --load networkidle >/dev/null 2>&1
agent-browser screenshot "/tmp/qa-$NAME.png" >/dev/null 2>&1
z-ai vision -p "$PROMPT" -i "/tmp/qa-$NAME.png" -o "/tmp/qa-$NAME.json" >/dev/null 2>&1
python3 -c "
import json
d = json.load(open('/tmp/qa-$NAME.json'))
print('===== QA: $NAME =====')
print(d['choices'][0]['message']['content'])
"
