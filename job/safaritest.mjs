/* What one part costs in Safari's engine (the Speed Audit, Dec 18). The owner, Dec 17, 10:19 pm: "gotta measure safari. thats the culprit".
   For the jobs repo: publish as job/safaritest.mjs with .github/workflows/speed-safari.yml (both in tools/speed/safari/ here).
   The jobs repo is public, so this holds no copy of the site: it opens the LIVE site, signed in as the site's own probe, read-only (?ro=1),
   exactly as job/memprofile.mjs does. A "variant" turns one part off inside this test browser only, by changing what the site sends before the
   page reads it (a line of the script, a file answered empty, a style added). Nothing is saved to the site and nobody else sees any of it.
   Every sample is a fresh browser: open the site, wait until the board shows, sit still SETTLE s, then read the page's memory three times
   5 s apart, each after asking the page to clean up (page.requestGC), and keep the lowest. Then the same tab opens the site again
   ("came back") and is read the same way. With PAGES, the pages are visited after the first reading and read again ("after pages").
   Variants take turns (run 1: a b c, run 2: b c a, …), so a slow minute on the site lands on all of them.
   A variant whose change didn't find its line in today's code is marked MISSED and its numbers mean nothing.
   Env: JOB_TOKEN · SITE football|basketball · BROWSER webkit|chromium · VARIANTS comma list (default: all for the site) · RUNS (4) ·
        SETTLE seconds (20) · PAGES "col PLAYERS board;col TEAMS stand" (football) or "BOARD;CROT" (basketball) ·
        local test only: SESSION_TOKEN (skip the probe sign-in), FOOTBALL_URL / HOOPS_URL, AUDIT_DIR (the recorded copy's CDN files) */
import { chromium, webkit } from "playwright";
import { readFileSync, readdirSync, existsSync, appendFileSync } from "node:fs";

const E = process.env, SITE = E.SITE || "football", BR = E.BROWSER || "webkit", RUNS = +E.RUNS || 4, SETTLE = (+E.SETTLE || 20) * 1000;
const F = (E.FOOTBALL_URL || "https://mycfbbigboard.com").replace(/\/+$/, ""), H = SITE === "basketball" ? (E.HOOPS_URL || "https://mycbbbigboard.com").replace(/\/+$/, "") : F;
const MB = b => (b / 1048576).toFixed(0), med = a => { const s = a.filter(x => x != null).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null }, sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = []; const log = (...a) => { const l = a.join(" "); OUT.push(l); console.log(l) };

const CSS_NOFX = "*,*::before,*::after{box-shadow:none!important;text-shadow:none!important;filter:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}";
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
    "no teams pack (B's part)": { edit: [["/api/app\\.js", "classification=fbs`),teamLoad().catch(()=>null)]).then(([G])", "classification=fbs`),null]).then(([G])"], ["/assets/nav2\\.js", 'if (typeof teamLoad === "function") teamLoad()', "void 0"]] },
    "no stat of the day (C's part)": { edit: [["/assets/nav2\\.js", "async function sotdCol() {", "async function sotdCol() { return null;"]] },
    "no look sheet": { empty: ["/assets/nlook\\.css"] },
    "no data at all": { nodata: true },
  },
  basketball: {
    "as-is": {},
    "no offline helper": { nosw: true },
    "no shadows or blurs": { init: style(CSS_NOFX) },
    "no animations": { init: style(CSS_NOANIM) },
    "no new menu": { empty: ["/assets/nav2\\.js", "/cbb/nav2-bb\\.js"] },
    "no look sheet": { empty: ["/cbb/nlook\\.css"] },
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

async function sample(name) {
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
    const p = await ctx.newPage(); let errs = 0; p.on("pageerror", () => errs++);
    const url = H + "/?ro=1", ready = async () => { for (let i = 0; i < 120; i++) { const ok = await p.evaluate(SITE === "basketball"
        ? () => !document.querySelector("#panel .load") && document.querySelectorAll("#panel tbody tr").length > 10
        : () => { const L = document.getElementById("load"); return !(L && L.offsetParent) && (typeof D !== "undefined" && D.pool && Object.keys(D.pool).length > 100 || typeof COL_LATER !== "undefined" && COL_LATER && !!window.__drawn) }).catch(() => false); if (ok) return true; await sleep(500) } return false };
    await p.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 }); const ok = await ready(); await sleep(SETTLE); const opened = await low3(p);
    let pages = null; if (E.PAGES) { for (const pg of E.PAGES.split(";").map(s => s.trim()).filter(Boolean)) { await p.evaluate(SITE === "basketball" ? x => go(x) : x => navGo(...x.split(" ")), pg).catch(() => errs++); await sleep(4000) } await sleep(SETTLE); pages = await low3(p) }
    await p.goto(url + "&b=2", { waitUntil: "domcontentloaded", timeout: 90000 }); const ok2 = await ready(); await sleep(SETTLE); const back = await low3(p);
    const missed = [...miss, ...[...(v.empty || []), ...(v.fn || []).map(x => x[0])].filter(x => !hit.has(x))];
    return { opened, pages, back, ok: ok && ok2, errs, missed } } finally { await browser.close().catch(() => { }); await sleep(1500) } }

log(`${SITE} · ${BR} · ${RUNS} runs · settle ${SETTLE / 1000} s${E.PAGES ? " · pages: " + E.PAGES : ""} · ${H}`);
const R = Object.fromEntries(want.map(w => [w, []]));
for (let r = 0; r < RUNS; r++) for (let i = 0; i < want.length; i++) { const w = want[(i + r) % want.length]; let s; try { s = await sample(w) } catch (e) { s = { err: String(e.message).slice(0, 120) } }
  R[w].push(s); log(`run ${r + 1} ${w.padEnd(30)} ${s.err ? "FAILED " + s.err : `opened ${MB(s.opened).padStart(5)} MB${s.pages != null ? ` · after pages ${MB(s.pages).padStart(5)}` : ""} · came back ${MB(s.back).padStart(5)}${s.ok ? "" : " · NOT READY"}${s.errs ? ` · ${s.errs} page errors` : ""}${s.missed.length ? " · MISSED " + s.missed.join(" | ") : ""}`}`) }

const col = (w, k) => R[w].filter(s => !s.err).map(s => s[k]), base = k => med(col("as-is", k)), spread = k => { const a = col("as-is", k); return a.length ? Math.max(...a) - Math.min(...a) : 0 };
const cell = (w, k) => { const m = med(col(w, k)); if (m == null) return "–"; if (w === "as-is") return `${MB(m)} (${col(w, k).map(MB).join(" · ")})`; const d = m - base(k); return `${MB(m)} · ${d > 0 ? "+" : ""}${MB(d)}${Math.abs(d) <= spread(k) ? " (within as-is's own spread)" : ""}` };
const ks = ["opened", ...(E.PAGES ? ["pages"] : []), "back"], NAME = { opened: "Opened", pages: "After pages", back: "Came back" };
const T = [`### ${SITE} · ${BR} · median of ${RUNS} runs, MB · as-is's own spread: ${ks.map(k => NAME[k].toLowerCase() + " " + MB(spread(k))).join(", ")}`, "", `| Variant | ${ks.map(k => NAME[k]).join(" | ")} | Note |`, `|---|${ks.map(() => "---|").join("")}---|`];
for (const w of want) { const bad = R[w].some(s => s.missed && s.missed.length), nr = R[w].some(s => s.err || !s.ok), pe = Math.max(0, ...R[w].map(s => s.errs || 0));
  T.push(`| ${w} | ${ks.map(k => cell(w, k)).join(" | ")} | ${bad ? "MISSED: numbers mean nothing" : ""}${nr ? " some runs failed or not ready" : ""}${pe ? ` up to ${pe} page errors` : ""} |`) }
log(""); for (const l of T) log(l);
if (E.GITHUB_STEP_SUMMARY) appendFileSync(E.GITHUB_STEP_SUMMARY, T.join("\n") + "\n\n```\n" + OUT.slice(0, -T.length - 1).join("\n") + "\n```\n");
