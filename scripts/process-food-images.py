#!/usr/bin/env python3
"""
Process raw downloaded dish photos into tile-ready JPEGs.

- center-crop to 4:3 (the menu tile aspect), resize to 480x360 (2x retina
  for ~240px-wide tiles), re-encode JPEG q74 progressive.
- validates each image decodes and is not blank/near-blank.
- writes to public/food/<key>.jpg and prints a report.
"""
import sys
from pathlib import Path

from PIL import Image, ImageStat

RAW = Path("/tmp/foodimg/raw")
OUT = Path("/home/z/my-project/public/food")
TARGET_W, TARGET_H = 480, 360  # 4:3
MIN_STD = 12  # near-blank detector

def process(key: str) -> str:
    src = None
    for ext in (".jpg", ".jpeg", ".png", ".webp"):
        p = RAW / f"{key}{ext}"
        if p.exists():
            src = p
            break
    if src is None:
        return "missing"
    try:
        im = Image.open(src)
        im.load()
        im = im.convert("RGB")
    except Exception as e:
        return f"decode-error: {e}"

    w, h = im.size
    # center-crop to 4:3
    target_ratio = TARGET_W / TARGET_H
    if w / h > target_ratio:  # too wide -> crop sides
        new_w = int(h * target_ratio)
        x0 = (w - new_w) // 2
        im = im.crop((x0, 0, x0 + new_w, h))
    else:  # too tall -> crop top/bottom (favor slightly above center for food)
        new_h = int(w / target_ratio)
        y0 = max(0, int((h - new_h) * 0.42))
        im = im.crop((0, y0, w, y0 + new_h))

    im = im.resize((TARGET_W, TARGET_H), Image.LANCZOS)

    # blank check
    stat = ImageStat.Stat(im.convert("L"))
    std = stat.stddev[0] if isinstance(stat.stddev, list) else stat.stddev
    if std < MIN_STD:
        return "blank"

    OUT.mkdir(parents=True, exist_ok=True)
    dest = OUT / f"{key}.jpg"
    im.save(dest, "JPEG", quality=74, optimize=True, progressive=True)
    kb = dest.stat().st_size / 1024
    return f"ok {kb:.0f}KB"

if __name__ == "__main__":
    keys = sys.argv[1:]
    if not keys:
        # process every raw file found
        keys = sorted({p.stem for p in RAW.glob("*") if p.is_file()})
    fails = []
    for k in keys:
        r = process(k)
        print(f"{k}: {r}")
        if not r.startswith("ok"):
            fails.append(k)
    print(f"\nprocessed={len(keys) - len(fails)} failed={len(fails)}")
    if fails:
        print("FAILED_KEYS:", ",".join(fails))
