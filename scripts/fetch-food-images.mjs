/**
 * Fetch real food photos for every C3L menu dish via `z-ai image-search`.
 *
 * - One search per unique base dish (variants like (Regular)/(Large)/(Half)/(Full) share a photo).
 * - Saves the full JSON response per key (so retries can use alternate results
 *   without re-searching) and downloads the best image to raw/<key>.<ext>.
 * - A later Python step center-crops / resizes these into public/food/<key>.jpg.
 *
 * Usage:  node scripts/fetch-food-images.mjs [--only key1,key2] [--workers 4]
 * Progress: /tmp/foodimg/progress.log  (tail it)
 */
import { execFile } from "node:child_process";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const OUT = "/tmp/foodimg";
const RAW = path.join(OUT, "raw");
const JSON_DIR = path.join(OUT, "json");
await mkdir(RAW, { recursive: true });
await mkdir(JSON_DIR, { recursive: true });

/** key -> natural-language search query (one concept per call) */
const QUERIES = {
  // ---- Cart 1 · C3L Desserts ----
  "choco-dip-little-hearts": "little hearts biscuits with chocolate dip dessert",
  "choco-dip-marshmallow": "chocolate covered marshmallows on sticks close up",
  "choco-strawberry": "chocolate covered strawberries arranged on a plate",
  "choco-dip-strawberry": "chocolate dipped fresh strawberries",
  "choco-apple": "chocolate covered apple slices",
  "choco-banana": "chocolate covered banana slices",
  "bun-maska": "bun maska mumbai irani cafe butter bun",
  "chocolate-bun": "chocolate filled bun pastry",
  "banana-chocolate-bun": "banana chocolate filled bun pastry",
  "brownie": "chocolate fudge brownie square",
  "red-velvet": "red velvet brownie dessert",
  "plain-choco-cake": "chocolate truffle cake slice",
  "oreo-stick": "oreo chocolate coated stick dessert",
  "apple-stick": "chocolate dipped apple wedges on stick",
  "banana-stick": "chocolate covered banana pop on stick",
  "brownie-stick": "chocolate brownie on a stick dessert",
  "marshmallow-stick": "chocolate covered marshmallows on a stick",
  "strawberry-stick": "chocolate covered strawberries on a stick",
  "fusion-stick": "chocolate dessert skewer with fruits and brownie",
  "choco-fill-marshmallow": "chocolate filled marshmallow dessert",
  "choco-fill-oreo": "chocolate filled oreo cookies dessert",
  "choco-fill-wafers": "chocolate cream filled wafer sticks",
  "fruit-choco-delight": "chocolate covered fruit platter dessert",
  "crunchy-brownie": "crunchy chocolate brownie with nuts",
  "triple-cake": "triple layer chocolate cake slice",
  "tiramisu": "classic tiramisu dessert slice",
  "berry-brownie": "berry brownie dessert with strawberries",
  "choco-platter": "chocolate dessert platter assortment",
  "tea": "masala chai in glass cup",
  "coffee": "hot coffee in white cup",
  // ---- Cart 2 · C3L Chaats ----
  "pani-puri": "pani puri golgappa indian street food",
  "bhel-puri": "bhel puri indian chaat",
  "masala-puri": "masala puri chaat indian street food",
  "corn-chaat": "corn chaat spicy indian snack bowl",
  "nippat-masala": "nippat masala karnataka crispy snack",
  "sev-puri": "sev puri mumbai chaat",
  "dahi-puri": "dahi puri chaat indian street food",
  "fruit-chaat": "fruit chaat indian spicy fruit salad",
  "pav-bhaji": "pav bhaji mumbai street food",
  "cheese-pav-bhaji": "cheese pav bhaji with grated cheese",
  "extra-pav": "pav buns butter toasted for pav bhaji",
  "cheese": "grated mozzarella cheese bowl",
  // ---- Cart 3 · C3L Fast Food and Biryani ----
  "veg-fried-rice": "vegetable fried rice indo chinese",
  "gobi-fried-rice": "cauliflower fried rice indo chinese",
  "chicken-fried-rice": "chicken fried rice indo chinese",
  "egg-fried-rice": "egg fried rice indo chinese",
  "chicken-schezwan-rice": "schezwan chicken fried rice spicy red",
  "egg-schezwan-rice": "schezwan egg fried rice spicy",
  "gobi-manchurian": "gobi manchurian crispy cauliflower indo chinese",
  "egg-chilli": "egg chilli indo chinese dish",
  "egg-bhurji": "egg bhurji indian style scrambled eggs",
  "chilli-chicken-dry": "dry chilli chicken indo chinese",
  "chilli-chicken-gravy": "chilli chicken gravy indo chinese",
  "chicken-schezwan-chilli": "schezwan chilli chicken spicy indo chinese",
  "veg-noodles": "veg hakka noodles",
  "gobi-noodles": "veg noodles with cauliflower indo chinese",
  "chicken-noodles": "chicken hakka noodles",
  "egg-noodles": "egg hakka noodles in bowl with chopsticks",
  "biryani": "chicken biryani served on plate with raita indian",
  "kabab": "grilled chicken kabab skewers",
  // ---- Cart 4 · C3L Crumb Rasoi ----
  "veg-burger": "veg burger with vegetable patty",
  "paneer-burger": "paneer burger indian style",
  "veg-roll": "veg kathi roll wrap",
  "mushroom-roll": "mushroom roll wrap",
  "paneer-roll": "paneer kathi roll",
  "corn-roll": "corn cheese roll wrap",
  "french-fries": "classic french fries",
  "peri-peri-fries": "peri peri french fries with seasoning",
  "cheese-fries": "cheese loaded fries with sauce",
  "potato-shots": "crispy fried potato wedges shots",
  "pizza-pocket": "pizza pocket calzone snack",
  "spring-rolls": "veg spring rolls crispy",
  "veg-nuggets": "vegetable nuggets fried",
  "corn-cheese-balls": "corn cheese balls fried snack",
  "mint-mojito": "virgin mint mojito mocktail glass",
  "blue-mojito": "blue curacao mojito mocktail",
  "watermelon-mojito": "watermelon mojito mocktail",
  "veg-sandwich": "veg grilled sandwich indian",
  "paneer-sandwich": "paneer sandwich grilled indian",
  "corn-sandwich": "corn cheese sandwich",
  "nutella-sandwich": "nutella sandwich",
  "pb-banana-sandwich": "peanut butter banana sandwich",
  "choco-pancake": "chocolate pancake stack with chocolate sauce",
  "nutella-pancake": "nutella pancake with hazelnut spread",
  "kiwi-pancake": "kiwi pancake with fruit slices",
  "banana-pancake": "banana pancake with honey",
  "strawberry-pancake": "strawberry pancake with cream",
  "blueberry-pancake": "blueberry pancake stack",
  "biscoff-pancake": "biscoff cookie butter pancake",
  "oreo-shake": "oreo milkshake with whipped cream",
  "chocolate-shake": "chocolate milkshake in glass",
  "vanilla-shake": "vanilla milkshake in glass",
  "kitkat-shake": "kitkat chocolate milkshake glass with whipped cream",
};

const args = process.argv.slice(2);
const onlyFlag = args.indexOf("--only");
const only = onlyFlag >= 0 ? args[onlyFlag + 1]?.split(",").filter(Boolean) : null;
const workersFlag = args.indexOf("--workers");
const WORKERS = workersFlag >= 0 ? Number(args[workersFlag + 1]) || 4 : 4;

const keys = only ?? Object.keys(QUERIES);
const log = (m) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function searchOnce(key, query) {
  return new Promise((resolve) => {
    const jsonPath = path.join(JSON_DIR, `${key}.json`);
    execFile(
      "z-ai",
      ["image-search", "-q", query, "--count", "6", "--gl", "us", "--no-rank"],
      { timeout: 170_000, maxBuffer: 20 * 1024 * 1024 },
      (err, stdout, stderr) => {
        // the CLI prints banner lines then a pretty JSON object on stdout
        const out = String(stdout ?? "");
        const start = out.indexOf("{");
        if (start >= 0) {
          try {
            const parsed = JSON.parse(out.slice(start));
            if (parsed?.success && Array.isArray(parsed.results) && parsed.results.length) {
              writeFile(jsonPath, JSON.stringify(parsed)).catch(() => {});
              resolve({ ok: true });
              return;
            }
            // success:false or empty results — treat as soft failure, retry later
            resolve({ ok: false, rate: /429|too many/i.test(JSON.stringify(parsed)) });
            return;
          } catch {
            /* fall through */
          }
        }
        const combined = String(err?.message ?? "") + String(stderr ?? "") + out;
        resolve({ ok: false, rate: /429|too many/i.test(combined) });
      }
    );
  });
}

/** search with pacing + 429 backoff (the service rate-limits aggressively) */
async function search(key, query) {
  const jsonPath = path.join(JSON_DIR, `${key}.json`);
  if (existsSync(jsonPath)) return { key, ok: true, cached: true };
  for (let attempt = 1; attempt <= 5; attempt++) {
    const r = await searchOnce(key, query);
    if (r.ok) { await sleep(2500); return { key, ok: true }; }
    if (r.rate) {
      const wait = 30_000 * attempt;
      log(`RATE-LIMITED ${key} — cooling down ${wait / 1000}s (attempt ${attempt})`);
      await sleep(wait);
    } else {
      await sleep(4000);
    }
  }
  return { key, ok: false };
}

/** prefer landscape/square results at least 350px wide (tiles are square-ish) */
function pickBest(results) {
  const usable = results.filter((r) => r.original_url);
  if (!usable.length) return null;
  const num = (s) => Number(String(s ?? "").replace(/[^\d]/g, "")) || 0;
  const scored = usable.map((r) => {
    const w = num(r.original_width), h = num(r.original_height);
    const ratio = w && h ? w / h : 1;
    // square-ish (0.75..1.9) scores best; bigger scores better
    const shape = ratio >= 0.75 && ratio <= 1.9 ? 0 : -1;
    return { r, score: shape * 1000 + Math.min(w, 1600) };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].r;
}

async function download(key, pickIndex = 0) {
  const jsonPath = path.join(JSON_DIR, `${key}.json`);
  let data;
  try { data = JSON.parse(await readFile(jsonPath, "utf8")); } catch { return { key, ok: false, why: "json" }; }
  if (!data?.success || !Array.isArray(data.results) || !data.results.length) {
    return { key, ok: false, why: "empty" };
  }
  const ordered = [...data.results].filter((r) => r.original_url);
  // skip the first N picks (used when retrying after a broken/ugly download)
  const picks = ordered.slice(pickIndex, pickIndex + 3);
  for (const r of picks) {
    try {
      const res = await fetch(r.original_url, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 6_000) continue; // suspiciously tiny
      const ct = res.headers.get("content-type") ?? "";
      let ext = ".jpg";
      if (ct.includes("png")) ext = ".png";
      else if (ct.includes("webp")) ext = ".webp";
      else if (r.original_url.match(/\.png(\?|$)/i)) ext = ".png";
      else if (r.original_url.match(/\.webp(\?|$)/i)) ext = ".webp";
      if (ct.includes("gif")) continue; // gifs are usually junk for tiles
      await writeFile(path.join(RAW, `${key}${ext}`), buf);
      return { key, ok: true, url: r.original_url, bytes: buf.length, ext };
    } catch (e) {
      // try next pick
    }
  }
  return { key, ok: false, why: "download" };
}

log(`fetching ${keys.length} dish photos, ${WORKERS} workers`);
const queue = [...keys];
const results = [];
let done = 0;

async function worker() {
  while (queue.length) {
    const key = queue.shift();
    if (!key) break;
    if (existsSync(path.join(RAW, key + ".jpg")) || existsSync(path.join(RAW, key + ".png")) || existsSync(path.join(RAW, key + ".webp"))) {
      done++; results.push({ key, ok: true, cached: true });
      continue;
    }
    const s = await search(key, QUERIES[key]);
    if (!s.ok) { done++; results.push({ key, ok: false, why: "search" }); continue; }
    const d = await download(key);
    done++;
    results.push(d);
    log(`[${done}/${keys.length}] ${d.ok ? "OK " : "ERR"} ${key}${d.ok ? ` (${(d.bytes / 1024).toFixed(0)}KB)` : ` (${d.why})`}`);
  }
}

await Promise.all(Array.from({ length: WORKERS }, worker));
const fails = results.filter((r) => !r.ok);
log(`DONE ok=${results.filter((r) => r.ok).length} fail=${fails.length}`);
if (fails.length) log("FAILED: " + fails.map((f) => f.key).join(","));
