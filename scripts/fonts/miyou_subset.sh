#!/usr/bin/env bash
# Subset Noto Sans SC / Noto Serif SC (OFL) to the characters MiyouZero uses: script text + on-screen labels.
# Usage: scripts/fonts/miyou_subset.sh <dir with NotoSansSC-{500,700,900}.ttf and NotoSerifSC-900.ttf>
set -euo pipefail
SRC="$1"
cd "$(dirname "$0")/../.."
python3 -I - <<'PY' > /tmp/miyou_chars.txt
import json, re
s = open('src/stories/MiyouZero.tsx', encoding='utf-8').read()
t = json.load(open('src/stories/data/miyou-timing.json', encoding='utf-8'))
d = json.load(open('src/stories/data/miyou-data.json', encoding='utf-8'))
txt = s + ''.join(x['text'] for x in t['segs']) + json.dumps(d, ensure_ascii=False)
chars = set(c for c in txt if ord(c) > 0x2000) | set(chr(c) for c in range(0x20, 0x7f))
print(''.join(sorted(chars)))
PY
for w in 500 700 900; do
  pyftsubset "$SRC/NotoSansSC-$w.ttf" --text-file=/tmp/miyou_chars.txt --flavor=woff2 --output-file="public/fonts/miyou-sans-$w.woff2" --layout-features='*'
done
pyftsubset "$SRC/NotoSerifSC-900.ttf" --text-file=/tmp/miyou_chars.txt --flavor=woff2 --output-file=public/fonts/miyou-serif-900.woff2 --layout-features='*'
ls -la public/fonts/miyou-*
