/* What one part costs in Safari's engine (the Speed Audit, Dec 18). The owner, Dec 17, 10:19 pm: "gotta measure safari. thats the culprit".
   For the jobs repo: published by tools/sync-jobs.mjs (this file, and its workflow in tools/jobs-repo/speed-safari.yml).
   The jobs repo is public, so this holds no copy of the site: it opens the LIVE site, signed in as the site's own probe, read-only (?ro=1),
   exactly as job/memprofile.mjs does. A "variant" turns one part off inside this test browser only, by changing what the site sends before the
   page reads it (a line of the script, a file answered empty, a style added). Nothing is saved to the site and nobody else sees any of it.
   Every sample is a fresh browser: open the site, wait until the board shows, sit still SETTLE s, then read the page's memory three times
   5 s apart, each after asking the page to clean up (page.requestGC), and keep the lowest. Then the same tab opens the site again
   ("came back") and is read the same way. With PAGES, the pages are visited after the first reading and read again ("after pages").
   Variants take turns (run 1: a b c, run 2: b c a, …), so a slow minute on the site lands on all of them.
   A variant whose change didn't find its line in today's code is marked MISSED and its numbers mean nothing.
   WALK=1 (Dec 18): one more as-is sample, not counted, that visits every page in the menu once, read after a clean-up each, then 2 minutes still; the pages that leave the most behind are listed.
   Env: JOB_TOKEN · SITE football|basketball · BROWSER webkit|chromium · VARIANTS comma list (default: all for the site) · RUNS (4) ·
        SETTLE seconds (20) · PAGES (or FB_PAGES / BB_PAGES, one per site, from the job) "col PLAYERS board;col TEAMS stand" (football) or "BOARD;CROT" (basketball) ·
        local test only: SESSION_TOKEN (skip the probe sign-in), FOOTBALL_URL / HOOPS_URL, AUDIT_DIR (the recorded copy's CDN files) */
import { chromium, webkit } from "playwright";
import { readFileSync, readdirSync, existsSync, appendFileSync } from "node:fs";

const E = process.env, PAGES = E.PAGES || (( E.SITE || "football") === "basketball" ? E.BB_PAGES : E.FB_PAGES) || "", SITE = E.SITE || "football", BR = E.BROWSER || "webkit", RUNS = +E.RUNS || 4, SETTLE = (+E.SETTLE || 20) * 1000;
const F = (E.FOOTBALL_URL || "https://mycfbbigboard.com").replace(/\/+$/, ""), H = SITE === "basketball" ? (E.HOOPS_URL || "https://mycbbbigboard.com").replace(/\/+$/, "") : F;
const MB = b => (b / 1048576).toFixed(0), med = a => { const s = a.filter(x => x != null).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null }, sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = []; const log = (...a) => { const l = a.join(" "); OUT.push(l); console.log(l) };

const CSS_NOFX = "*,*::before,*::after{box-shadow:none!important;text-shadow:none!important;filter:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}";
/* (Dec 18) the boards pin their header cells and first columns (position: sticky): 103 pinned cells on the college Players board, 42 on Leaders.
   Safari's engine keeps a pinned part on a layer of its own, so this turns pinning off (the table scrolls as one) */
const CSS_NOSTICKY = "th,td{position:static!important}";
/* (Dec 18) the walk had college Players → map adding 165 MB in Safari's engine (42 in Chrome) and the NBA map 162. Every map page is /from.html in a frame:
   its base map is held on a layer of its own (will-change:transform), the zoom buttons and tip card blur what's behind them, and the heat dots and chalk
   use blur filters. The styles reach inside the frame (Playwright's init scripts run in every frame). Use with PAGES that include the map. */
const CSS_MAP_NOLAYER = ".stage svg.base{will-change:auto!important}";
const CSS_MAP_NOFX = ".stage,.stage *,.zbtn,.tip{filter:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;mix-blend-mode:normal!important}";
/* (Dec 18, run 50384270591) the map costs 208 MB (football, after the Players board) and 180 (NBA) in Safari's engine; its own layer and blurs explain at most 42.
   Next split: drawing (the map's SVGs hidden, its script and data still load), size (the frame held to 600 px), and the work after its files arrive (the town list answered empty: the map then says "The map didn't load" and stops, so this one is the
   frame, d3 and the files alone; checked in Chrome: as-is 379, stops 306, no map 300), and the detailed world map (countries-50m, 756 KB, loads at
   open although it is meant for zooming in; answered empty, the map keeps the coarse one). */
const CSS_MAP_NODRAW = ".stage svg{display:none!important}";
const CSS_MAP_SHORT = "iframe.pmap{height:600px!important}";
/* (Dec 18, 10:5x pm) the fix built on overnight for the detailed world map: fine borders only for the countries in view (public/from.html, sharpen).
   Swapped into the live page as text, so Safari's engine measures it before it ships. Chrome: same picture to the pixel, the map up 0.2 s sooner. */
const MAPFIX_OLD = "let fine = false; const sharpen = k => { if (fine || k < 6) return; fine = true; (W50 || (W50 = fetch(\"https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json\").then(r => r.json()).catch(() => null))).then(w => { if (!w || svg.node() !== stageSvg) return; const f = topojson.feature(w, w.objects.countries).features.filter(x => x.properties.name !== \"United States of America\" && x.properties.name !== \"Antarctica\"); g.selectAll(\"path.country\").data(f).join(\"path\").attr(\"class\", \"country\").attr(\"d\", path); clf.attr(\"d\", path({ type: \"FeatureCollection\", features: cLines(w).filter(x => x.properties.name !== \"Antarctica\") })); g.selectAll(\"path.country\").lower(); rings.lower(); g.select(\"path.grat\").lower(); g.select(\"rect.sea\").lower() }) };";
const MAPFIX_NEW = "let fine = false, shT = 0, C50 = null; const FINE = new Set();\n      /* (Dec 18, the Speed Audit; the owner, 9:22 pm: \"we\u2019re bordering the auto crash on safari on phones\") zoomed in, only the countries on\n         screen (and half a screen around) get the fine borders; the rest keep the coarse ones until you move to them. Drawing every country's fine border at open\n         cost ~42 MB in Safari's engine (Speed Safari 50429477614, \"map: coarse world only\"); the picture on screen is the same. */\n      const sharpen = k => { if (k < 6) return; if (!fine) { fine = true; W50 = W50 || fetch(\"https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json\").then(r => r.json()).catch(() => null) } clearTimeout(shT); shT = setTimeout(sharpenView, FINE.size ? 150 : 0) };\n      const sharpenView = () => W50.then(w => { if (!w || svg.node() !== stageSvg) return;\n        if (!C50) { const o = w.objects.countries, gs = o.geometries, BB = new Map(countries.map(f => [f.properties.name, path.bounds(f)]));\n          C50 = gs.filter(x => x.properties.name !== \"United States of America\" && x.properties.name !== \"Antarctica\").map(x => { const nm = x.properties.name; let b = BB.get(nm), f = null; if (!b) { f = topojson.feature(w, x); b = path.bounds(f) } return { nm, x, b, f } }) }\n        const vx0 = -T.x / T.k, vx1 = (W - T.x) / T.k, vy0 = -T.y / T.k, vy1 = (H - T.y) / T.k, mx = (vx1 - vx0) / 2, my = (vy1 - vy0) / 2;\n        const up = C50.filter(c => !FINE.has(c.nm) && c.b[1][0] >= vx0 - mx && c.b[0][0] <= vx1 + mx && c.b[1][1] >= vy0 - my && c.b[0][1] <= vy1 + my); if (!up.length) return;\n        const have = new Map(); g.selectAll(\"path.country\").each(function (d) { if (d && d.properties) have.set(d.properties.name, this) });\n        for (const c of up) { FINE.add(c.nm); const f = c.f || topojson.feature(w, c.x); c.f = null; const el = have.get(c.nm); if (el) d3.select(el).datum(f).attr(\"d\", path); else g.append(\"path\").datum(f).attr(\"class\", \"country\").attr(\"d\", path) }\n        const ix = new Map(w.objects.countries.geometries.map((x, i) => [x, i])), o = w.objects.countries, isFine = x => FINE.has(x.properties.name);\n        const L50 = o.geometries.filter(c => isFine(c)).map(c => ({ type: \"Feature\", properties: { name: c.properties.name }, geometry: topojson.mesh(w, o, (a, b) => a === b ? a === c : (a === c || b === c) && !isUSA(a) && !isUSA(b) && ix.get(a === c ? b : a) > ix.get(c)) })).filter(f => f.geometry.coordinates.length);\n        clf.attr(\"d\", path({ type: \"FeatureCollection\", features: CL110.filter(f => f.properties.name !== \"Antarctica\" && !FINE.has(f.properties.name)).concat(L50) }));\n        g.selectAll(\"path.country\").lower(); rings.lower(); g.select(\"path.grat\").lower(); g.select(\"rect.sea\").lower() });";
const CSS_NOANIM = "*,*::before,*::after{animation:none!important;transition:none!important}";
const style = css => `document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent=${JSON.stringify(css)};document.head.appendChild(s)});`;
/* edit: [file pattern, find, replace] (find must be in the file, or the variant is MISSED) · empty: file patterns answered with nothing · init: code before the page's own
   · fn: [file pattern, function of the text] · nosw: the offline helper (sw.js) kept out · nodata: data files answered 404 */
const V = {
  football: {
    "as-is": {},
    "no offline helper": { nosw: true },
    "no shadows or blurs": { init: style(CSS_NOFX) },
    "no animations": { init: style(CSS_NOANIM) },
    "no pinned columns": { init: style(CSS_NOSTICKY) },
    "no teams pack (B's part)": { edit: [["/api/app\\.js", "classification=fbs`),teamLoad().catch(()=>null)]).then(([G])", "classification=fbs`),null]).then(([G])"], ["/assets/nav2\\.js", 'if (typeof teamLoad === "function") teamLoad()', "void 0"]] },
    "no stat of the day (C's part)": { edit: [["/assets/nav2\\.js", "async function sotdCol() {", "async function sotdCol() { return null;"]] },
    "no look sheet": { empty: ["/assets/nlook\\.css"] },
    "map: no own layer": { init: style(CSS_MAP_NOLAYER) },
    "map: no glows or blurs": { init: style(CSS_MAP_NOFX) },
    "no map": { empty: ["^/(lab/)?from\\.html$"] },
    "map: not drawn": { init: style(CSS_MAP_NODRAW) },
    "map: short frame": { init: style(CSS_MAP_SHORT) },
    "map: stops after its files": { empty: ["^/data/us-towns\\.json$", "^/api/birth$"] },
    "map: coarse world only": { empty: ["/world-atlas@[^/]+/countries-50m\\.json$"] },
    "map: fine borders in view (the fix)": { edit: [["^/(lab/)?from\\.html$", MAPFIX_OLD, MAPFIX_NEW]] },
    "no data at all": { nodata: true },
  },
  basketball: {
    "as-is": {},
    "no offline helper": { nosw: true },
    "no shadows or blurs": { init: style(CSS_NOFX) },
    "no animations": { init: style(CSS_NOANIM) },
    "no pinned columns": { init: style(CSS_NOSTICKY) },
    "no new menu": { empty: ["/assets/nav2\\.js", "/cbb/nav2-bb\\.js"] },
    "no look sheet": { empty: ["/cbb/nlook\\.css"] },
    "map: no own layer": { init: style(CSS_MAP_NOLAYER) },
    "map: no glows or blurs": { init: style(CSS_MAP_NOFX) },
    "no map": { empty: ["^/(lab/)?from\\.html$"] },
    "map: not drawn": { init: style(CSS_MAP_NODRAW) },
    "map: short frame": { init: style(CSS_MAP_SHORT) },
    "map: stops after its files": { empty: ["^/data/us-towns\\.json$", "^/api/birth$"] },
    "map: coarse world only": { empty: ["/world-atlas@[^/]+/countries-50m\\.json$"] },
    "map: fine borders in view (the fix)": { edit: [["^/(lab/)?from\\.html$", MAPFIX_OLD, MAPFIX_NEW]] },
    "no data at all": { nodata: true },
  } }[SITE];
const want = (E.VARIANTS || Object.keys(V).join(",")).split(",").map(s => s.trim()).filter(Boolean);
for (const w of want) if (!V[w]) { console.error(`no variant "${w}"; have: ${Object.keys(V).join(" · ")}`); process.exit(1) }
if (!want.includes("as-is")) want.unshift("as-is");
/* every file any chosen variant changes goes through the same handler for every variant, so the handling itself costs all of them alike */
const touched = new RegExp([...new Set(want.flatMap(w => [...(V[w].edit || []).map(x => x[0]), ...(V[w].fn || []).map(x => x[0]), ...(V[w].empty || [])]))].join("|") || "^$");
const DATA = /\/api\/(pack|snap|data)\b|\/data\//;

let tok = E.SESSION_TOKEN;
if (!tok) { const ss = await (await fetch(F + "/api/job/session", { method: "POST", headers: { Authorization: "Bearer " + E.JOB_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ who: "probe" }) })).json(); tok = ss.token; if (!tok) { console.error("no session", JSON.stringify(ss).slice(0, 200)); process.exit(1) } }

/* the page's memory: every process that draws pages (one browser runs at a time), PSS from /proc as Activity Monitor would count it */
function procMem() { let tot = 0; for (const pid of readdirSync("/proc").filter(d => /^\d+$/.test(d))) { let c = ""; try { c = readFileSync(`/proc/${pid}/cmdline`, "utf8") } catch { continue }
    if (!(BR === "webkit" ? /WebProcess/.test(c) : /--type=renderer/.test(c) && !/--extension-process/.test(c))) continue;
    try { const m = readFileSync(`/proc/${pid}/smaps_rollup`, "utf8").match(/^Pss:\s+(\d+) kB/m); if (m) tot += +m[1] * 1024 } catch { } } return tot }
/* before each reading the page is asked to clean up (page.requestGC: Chrome's collectGarbage, WebKit's Heap.gc), twice */
const low3 = async p => { const r = []; for (let i = 0; i < 3; i++) { if (i) await sleep(5000); for (let j = 0; j < 2; j++) { await p.requestGC().catch(() => { }); await sleep(400) } r.push(procMem()) } return Math.min(...r) };

async function sample(name, doWalk) {
  const v = V[name], B = BR === "webkit" ? webkit : chromium, browser = await B.launch(BR === "chromium" ? { args: ["--enable-precise-memory-info"] } : {}), miss = new Set(), hit = new Set();
  try { const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { "x-site-check": "1" }, serviceWorkers: v.nosw ? "block" : "allow" });
    await ctx.addCookies([{ name: "cfbs", value: tok, url: H }]); if (H !== F) await ctx.addCookies([{ name: "cfbs", value: tok, url: F }]);
    await ctx.addInitScript(t => { try { localStorage.setItem("cfbTok", t) } catch (e) { } }, tok); if (v.init) await ctx.addInitScript(v.init);
    if (E.AUDIT_DIR) { await ctx.route(/cdn\.jsdelivr\.net\/npm\//, q => { const m = /npm\/([^@/]+)@[^/]+\/(.+)$/.exec(q.request().url()), f = E.AUDIT_DIR + "/cdn/node_modules/" + (m ? m[1] + "/" + m[2] : "x"); return m && existsSync(f) ? q.fulfill({ path: f, headers: { "access-control-allow-origin": "*" } }) : q.abort() }); try { await (await import(E.AUDIT_DIR + "/gfont.js")).default.route(ctx) } catch { } }
    if (v.nodata) await ctx.route(DATA, q => q.fulfill({ status: 404, contentType: "application/json", body: "{}" }));
    await ctx.route(u => touched.test(u.pathname), async q => { const path = new URL(q.request().url()).pathname;
      for (const re of v.empty || []) if (new RegExp(re).test(path)) { hit.add(re); return q.fulfill({ status: 200, contentType: /css$/.test(path) ? "text/css" : "text/javascript", body: "" }) }
      let r; try { r = await q.fetch() } catch { return q.abort() } let t = await r.text();
      for (const [re, find, rep] of v.edit || []) if (new RegExp(re).test(path)) { if (t.includes(find)) { t = t.split(find).join(rep); hit.add(find) } else miss.add(find.slice(0, 50)) }
      for (const [re, f] of v.fn || []) if (new RegExp(re).test(path)) { t = f(t); hit.add(re) }
      const h = { ...r.headers() }; for (const k of ["content-length", "content-encoding", "transfer-encoding"]) delete h[k]; return q.fulfill({ status: r.status(), headers: h, body: t }) });
    const p = await ctx.newPage(); let errs = 0; p.on("pageerror", e => { errs++; const m = String(e && e.message || e).slice(0, 160); ERRS[m] = (ERRS[m] || 0) + 1 });
    const url = H + "/?ro=1", ready = async () => { for (let i = 0; i < 120; i++) { const ok = await p.evaluate(SITE === "basketball"
        ? () => !document.querySelector("#panel .load") && document.querySelectorAll("#panel *").length > 30   /* (Dec 18) basketball's Home has no table rows: run 50295308869 waited the full minute every time */
        : () => { const L = document.getElementById("load"); return !(L && L.offsetParent) && (typeof D !== "undefined" && D.pool && Object.keys(D.pool).length > 100 || typeof COL_LATER !== "undefined" && COL_LATER && !!window.__drawn) }).catch(() => false); if (ok) return true; await sleep(500) } return false };
    await p.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 }); const ok = await ready(); await sleep(SETTLE); const opened = await low3(p);
    /* (Dec 18; the owner, 9:23 am: "safari remains a problem") WALK=1: on as-is only, every page in the menu once, each read after a clean-up, so what a page
       leaves behind in Safari's engine shows on its own line; then 2 minutes still and one more reading. Its own sample after the counted ones, not counted */
    let walk = null; if (doWalk) { walk = []; let last = opened;
      const list = await p.evaluate(SITE === "basketball" ? () => Object.keys(TAB_OF).map(v => ({ v }))
        : () => { const o = [{ lg: "col", sec: "HOME" }]; for (const lg of Object.keys(NAV)) for (const [sec, chips] of Object.entries(NAV[lg])) for (const c of (Array.isArray(chips) ? chips : [])) o.push({ lg, sec, chip: c[0] }); return o }).catch(() => []);
      for (const g of list) { await p.evaluate(SITE === "basketball" ? x => go(x.v) : x => navGo(x.lg, x.sec, x.chip), g).catch(() => errs++); await sleep(+E.PW || 3000);
        for (let j = 0; j < 2; j++) { await p.requestGC().catch(() => { }); await sleep(400) } const m = procMem(), el = await p.evaluate(() => document.getElementsByTagName("*").length).catch(() => 0);
        walk.push({ pg: g.v || [g.lg, g.sec, g.chip].filter(Boolean).join(" "), m, d: m - last, el }); last = m }
      await sleep(120000); walk.idle = await low3(p) }
    let pages = null; if (PAGES) { for (const pg of PAGES.split(";").map(s => s.trim()).filter(Boolean)) { await p.evaluate(SITE === "basketball" ? x => go(x) : x => navGo(...x.split(" ")), pg).catch(() => errs++); await sleep(4000) } await sleep(SETTLE); pages = await low3(p) }
    await p.goto(url + "&b=2", { waitUntil: "domcontentloaded", timeout: 90000 }); const ok2 = await ready(); await sleep(SETTLE); const back = await low3(p);
    const missed = [...miss, ...[...(v.empty || []), ...(v.fn || []).map(x => x[0])].filter(x => !hit.has(x))];
    return { opened, pages, back, ok: ok && ok2, errs, missed, walk } } finally { await browser.close().catch(() => { }); await sleep(1500) } }

log(`${SITE} · ${BR} · ${RUNS} runs · settle ${SETTLE / 1000} s${PAGES ? " · pages: " + PAGES : ""} · ${H}`);
const R = Object.fromEntries(want.map(w => [w, []])), ERRS = {};
/* (Dec 18) the job's first browser reads high (run 50295308869: 555 MB against 503 to 507 after it), so one as-is sample is taken first and thrown away */
{ const w = await sample("as-is").catch(e => ({ err: e.message })); log(`warm-up (not counted)        ${w.err ? "FAILED " + w.err : `opened ${MB(w.opened).padStart(5)} MB · came back ${MB(w.back).padStart(5)}`}`); for (const k in ERRS) delete ERRS[k] }
for (let r = 0; r < RUNS; r++) for (let i = 0; i < want.length; i++) { const w = want[(i + r) % want.length]; let s; try { s = await sample(w) } catch (e) { s = { err: String(e.message).slice(0, 120) } }
  R[w].push(s); log(`run ${r + 1} ${w.padEnd(30)} ${s.err ? "FAILED " + s.err : `opened ${MB(s.opened).padStart(5)} MB${s.pages != null ? ` · after pages ${MB(s.pages).padStart(5)}` : ""} · came back ${MB(s.back).padStart(5)}${s.ok ? "" : " · NOT READY"}${s.errs ? ` · ${s.errs} page errors` : ""}${s.missed.length ? " · MISSED " + s.missed.join(" | ") : ""}`}`) }

const col = (w, k) => R[w].filter(s => !s.err).map(s => s[k]), base = k => med(col("as-is", k)), spread = k => { const a = col("as-is", k); return a.length ? Math.max(...a) - Math.min(...a) : 0 };
const cell = (w, k) => { const m = med(col(w, k)); if (m == null) return "–"; if (w === "as-is") return `${MB(m)} (${col(w, k).map(MB).join(" · ")})`; const d = m - base(k); return `${MB(m)} · ${d > 0 ? "+" : ""}${MB(d)}${Math.abs(d) <= spread(k) ? " (within as-is's own spread)" : ""}` };
const ks = ["opened", ...(PAGES ? ["pages"] : []), "back"], NAME = { opened: "Opened", pages: "After pages", back: "Came back" };
const T = [`### ${SITE} · ${BR} · median of ${RUNS} runs, MB · as-is's own spread: ${ks.map(k => NAME[k].toLowerCase() + " " + MB(spread(k))).join(", ")}`, "", `| Variant | ${ks.map(k => NAME[k]).join(" | ")} | Note |`, `|---|${ks.map(() => "---|").join("")}---|`];
for (const w of want) { const bad = R[w].some(s => s.missed && s.missed.length), nr = R[w].some(s => s.err || !s.ok), pe = Math.max(0, ...R[w].map(s => s.errs || 0));
  T.push(`| ${w} | ${ks.map(k => cell(w, k)).join(" | ")} | ${bad ? "MISSED: numbers mean nothing" : ""}${nr ? " some runs failed or not ready" : ""}${pe ? ` up to ${pe} page errors` : ""} |`) }
T.push("", "Script errors on the page (all samples): " + (Object.keys(ERRS).length ? "" : "none")); for (const [m, n] of Object.entries(ERRS).sort((a, b) => b[1] - a[1])) T.push(`- ${n}× ${m}`);
let WALKS = []; if (E.WALK) { const w = await sample("as-is", true).catch(e => ({ err: e.message })); if (w.err) log("walk FAILED " + w.err); else WALKS.push(w) }
for (const [i, s] of WALKS.entries()) if (s.walk && s.walk.length) { const W = s.walk, top = W.slice().sort((a, b) => b.d - a.d).slice(0, 15), most = W.reduce((a, b) => b.m > a.m ? b : a);
  T.push("", `#### as-is, its own sample (not counted above): every page once, each read after a clean-up · opened ${MB(s.opened)} MB → the most ${MB(most.m)} (${most.pg}) → after the last page ${MB(W[W.length - 1].m)} → 2 minutes still ${MB(W.idle)}`, "", "| Page | Added (MB) | Tab after (MB) | Elements |", "|---|---|---|---|");
  for (const w of top) T.push(`| ${w.pg} | ${w.d > 0 ? "+" : ""}${MB(w.d)} | ${MB(w.m)} | ${w.el} |`);
  log(`walk: ` + W.map(w => `${w.pg} ${MB(w.m)}`).join(" · ")) }
log(""); for (const l of T) log(l);
if (E.GITHUB_STEP_SUMMARY) appendFileSync(E.GITHUB_STEP_SUMMARY, T.join("\n") + "\n\n```\n" + OUT.slice(0, -T.length - 1).join("\n") + "\n```\n");
