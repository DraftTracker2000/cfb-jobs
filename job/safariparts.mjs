/* What Safari's engine is holding, part by part (the Speed Audit, Dec 22). Published by tools/sync-jobs.mjs; run by Speed Safari with test = parts.
   job/memprofile.mjs says how much; this says what: the live site, read-only (?ro=1), signed in as the site's own probe, every page in the menu once with nothing
   cleaned up in between (as a person's phone would), and at each stop the tab's memory split by the browser's own books (scripts, pictures, layers, compiled
   code), by the system's map of it, and by what a clean-up frees. Each variant is its own fresh browser and changes one thing in this test browser only.
   Nothing is saved to the site. The jobs repo is public: totals and file kinds only, no site content.
   Env: JOB_TOKEN · SITE · VARIANTS list split by ; (all) · PW ms a page (1500) · local test: SESSION_TOKEN, FOOTBALL_URL, BROWSER chromium */
import { chromium, webkit, devices } from "playwright"; import { readFileSync, readdirSync, appendFileSync } from "node:fs";
const E = process.env, SITE = E.SITE || "football", BR = E.BROWSER || "webkit", PW = +E.PW || 1500, sleep = ms => new Promise(r => setTimeout(r, ms));
const F = (E.FOOTBALL_URL || "https://mycfbbigboard.com").replace(/\/+$/, ""), H = SITE === "basketball" ? F + "/cbb" : F, OUT = [], log = l => { OUT.push(l); console.log(l) }, MB = b => (b / 1048576).toFixed(0);
let tok = E.SESSION_TOKEN; if (!tok) { tok = (await (await fetch(F + "/api/job/session", { method: "POST", headers: { Authorization: "Bearer " + E.JOB_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ who: "probe" }) })).json()).token; if (!tok) { console.error("no session"); process.exit(1) } }
/* the page process(es): total, and by kind of mapping */
const pages = () => readdirSync("/proc").filter(d => /^\d+$/.test(d)).filter(d => { try { const c = readFileSync(`/proc/${d}/cmdline`, "utf8"); return BR === "webkit" ? /WebProcess/.test(c) : /--type=renderer/.test(c) && !/--extension-process/.test(c) } catch { return false } });
const total = () => pages().reduce((t, d) => { try { return t + +(readFileSync(`/proc/${d}/smaps_rollup`, "utf8").match(/^Pss:\s+(\d+)/m) || [0, 0])[1] * 1024 } catch { return t } }, 0);
const maps = () => { const G = {}; for (const d of pages()) try { let k = ""; for (const l of readFileSync(`/proc/${d}/smaps`, "utf8").split("\n")) { const m = l.match(/^[0-9a-f]+-[0-9a-f]+ (\S+) \S+ \S+ \S+\s*(.*)$/); if (m) { const n = m[2]; k = !n ? (/x/.test(m[1]) ? "no name, runs code" : "no name (the browser's own allocator)") : /^\[anon:(.*)\]/.test(n) ? n : /^\[/.test(n) ? n : /memfd|\/dev\/shm|SYSV|dmabuf/i.test(n) ? "shared (pictures of the page, files passed over)" : /\.so|\/MiniBrowser|WebKit/.test(n) ? "the browser's program" : "other files" } else { const p = l.match(/^Pss:\s+(\d+)/); if (p) G[k] = (G[k] || 0) + +p[1] * 1024 } } } catch { } return G };
const V = {
  "as-is": {},
  "downloads not kept by the browser": { init: `{const f=window.fetch;window.fetch=function(u,o){try{const m=(o&&o.method)||(u&&u.method)||"GET";if(m==="GET"&&typeof u!=="object")return f.call(this,u,{...(o||{}),cache:"no-store"})}catch(e){}return f.apply(this,arguments)}}` },
  "cleaned up after every page": { gc: true },
  /* the test tool (Playwright) listens to the network through the page's inspector, and the inspector keeps a copy of every download INSIDE the page's memory. A person's
     phone has no inspector, so this is the closest to a real visit: the listening is switched off once the board is open */
  "without the test's own copies": { quiet: true },
  "phone size, without the test's own copies": { phone: true, quiet: true },
  "phone size, without the test's own copies, cleaned up": { phone: true, quiet: true, gc: true } };
/* one page opened and left again and again (REOPEN = how many times): does each visit leave a copy behind? Named in VARIANTS, never in the default list.
   "emptied first": the map's frame is sent to an empty page just before it is left, so its own page is closed properly and not only cut out of ours */
const MAP = SITE === "basketball" ? ["NMAP"] : ["col", "PLAYERS", "map"], OTHER = SITE === "basketball" ? ["NTEAMS"] : ["col", "TEAMS", "stand"];
const AGAIN = { "map, again and again": { page: MAP }, "map, again and again, emptied first": { page: MAP, blank: true }, "standings, again and again": { page: OTHER } };
for (const k in AGAIN) V[k] = { phone: true, quiet: true, again: AGAIN[k] };
const want = (E.VARIANTS || Object.keys(V).filter(k => !V[k].again).join(";")).split(";").map(s => s.trim()).filter(Boolean); for (const w of want) if (!V[w]) { console.error("no variant " + w); process.exit(1) }
const SUM = [];
for (const name of want) { const v = V[name], browser = await (BR === "webkit" ? webkit : chromium).launch(), row = { name }; log(`\n## ${name}`);
  try { const ctx = await browser.newContext({ ...(v.phone ? (({ defaultBrowserType, ...d }) => d)(devices["iPhone 14"]) : { viewport: { width: 1440, height: 900 } }), extraHTTPHeaders: { "x-site-check": "1" } });
    await ctx.addCookies([{ name: "cfbs", value: tok, url: F }]); await ctx.addInitScript(t => { try { localStorage.setItem("cfbTok", t) } catch (e) { } }, tok); if (v.init) await ctx.addInitScript(v.init);
    const p = await ctx.newPage(); let text = 0; const sized = async () => { text = await p.evaluate(() => { performance.setResourceTimingBufferSize(4000); return performance.getEntriesByType("resource").reduce((t, x) => t + (x.decodedBodySize || 0), 0) }).catch(() => text) };
    /* the browser's own books, through Playwright's inside line to the inspector; if this build doesn't offer one, that column is left out */
    let S = null, cat = null; try { const im = p._connection.toImpl(p), d = im.delegate || im._delegate; S = d && (d._session || d._mainFrameSession && d._mainFrameSession._client) } catch (e) { log("   (no inside line: " + String(e.message).slice(0, 80) + ")") }
    const say = async (m, a) => { try { return await Promise.race([S.send(m, a || {}), sleep(20000).then(() => { throw Error("no answer") })]) } catch (e) { return { err: String(e.message || e).split("\n")[0].slice(0, 110) } } };
    if (S && BR === "webkit") { S.on("Memory.trackingUpdate", e => { cat = e.event && e.event.categories }); const a = await say("Memory.enable"), b = await say("Memory.startTracking"); if (a.err || b.err) log(`   (memory books: ${a.err || b.err})`) }
    const heap = async () => { if (!S || BR !== "webkit") return null; const e = await say("Heap.enable"); if (e.err) return null; const s = await say("Heap.snapshot"); if (s.err || !s.snapshotData) return { err: s.err || "empty" }; const j = JSON.parse(s.snapshotData), f = j.type === "GCDebugging" ? 7 : 4, T = {}; let all = 0; for (let i = 0; i < j.nodes.length; i += f) { const c = j.nodeClassNames[j.nodes[i + 2]] || "?"; T[c] = (T[c] || 0) + j.nodes[i + 1]; all += j.nodes[i + 1] } return { all, top: Object.entries(T).sort((a, b) => b[1] - a[1]).slice(0, 9) } };
    const stop = async (what, deep) => { await sized(); const t = total(), C = cat && cat.map(c => `${c.type} ${MB(c.size)}`).join(", "); row[what] = t; log(`${what.padEnd(34)} ${MB(t).padStart(5)} MB${C ? " · its own books: " + C : ""} · text downloaded so far ${MB(text)} MB`);
      if (deep) log("   the system's map: " + Object.entries(maps()).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, x]) => `${k} ${MB(x)}`).join(" · ")); return t };
    const clean = async () => { for (let i = 0; i < 3; i++) { await p.requestGC().catch(() => { }); await sleep(700) } };
    const ready = async () => { for (let i = 0; i < 160; i++) { if (await p.evaluate(SITE === "basketball" ? () => !document.querySelector("#panel .load") && document.querySelectorAll("#panel *").length > 30 : () => { const L = document.getElementById("load"); return !(L && L.offsetParent) && (typeof D !== "undefined" && D.pool && Object.keys(D.pool).length > 100 || typeof COL_LATER !== "undefined" && COL_LATER && !!window.__drawn) }).catch(() => false)) return; await sleep(500) } log("   NOT READY") };
    await p.goto(H + "/?ro=1", { waitUntil: "domcontentloaded", timeout: 90000 }); await ready(); await sleep(12000); await stop("opened", true); if (v.gc) { await clean(); await stop("opened, cleaned up", true) }
    const hush = async () => { if (!S) return; const x = await say("Network.disable"); if (x.err) log("   (couldn't switch the listening off: " + x.err + ")"); await sleep(1500); await clean() };
    if (v.quiet) { await hush(); await stop("opened, the test's copies gone", true) }
    if (v.again) { const nav = g => p.evaluate(g => { try { g.length > 1 ? navGo(...g) : go(g[0]) } catch (e) { return String(e) } }, g), home = SITE === "basketball" ? ["HOMEP"] : ["col", "HOME"], L = []; await nav(OTHER); await sleep(4000); await nav(home); await sleep(3000); await clean(); L.push(total());
      for (let i = 0; i < (+E.REOPEN || 6); i++) { const e = await nav(v.again.page); if (e) log("   (" + e.slice(0, 100) + ")"); await sleep(7000); const on = total(), fr = p.frames().length;
        if (v.again.blank) { await p.evaluate(() => { const f = document.querySelector("iframe.pmap"); if (f) f.contentWindow.location.replace("about:blank") }); await sleep(600) }
        await nav(home); await sleep(2500); await clean(); L.push(total()); log(`   visit ${i + 1}: open ${MB(on)} MB (${fr} page${fr === 1 ? "" : "s"} inside), left and cleaned up ${MB(L[i + 1])} MB`) }
      row.opened = L[0]; row["after every page"] = L[L.length - 1]; await sleep(60000); await clean(); await stop("then a minute still", true); const h = await heap(); if (h && h.all) log(`   script heap: ${MB(h.all)} MB · ` + h.top.map(([k, x]) => `${k} ${MB(x)}`).join(", ")); SUM.push(row); continue }
    const list = await p.evaluate(SITE === "basketball" ? () => Object.keys(TAB_OF).map(k => [k]) : () => { const o = []; for (const lg in NAV) for (const s in NAV[lg]) for (const c of NAV[lg][s] || []) o.push([lg, s, c[0]]); return o }); let most = 0, at = "", half = 0; const W = [];
    for (const g of list) { await p.evaluate(g => { try { g.length > 1 ? navGo(...g) : go(g[0]) } catch (e) { } }, g).catch(() => { }); await sleep(PW); if (v.gc) await clean(); const t = total(); W.push(g.join(" ") + " " + MB(t)); if (t > most) { most = t; at = g.join(" ") } if (++half === list.length >> 1) await stop("half the pages", true) }
    row.most = most; log(`most ${MB(most)} MB, on ${at}`); log("   page by page: " + W.join(" · ")); await stop("after every page", true); await clean(); await stop("then cleaned up", true);
    if (!v.quiet) { await hush(); await stop("then the test's own copies gone", true) }
    const h = await heap(); if (h) { log(h.err ? "   (script heap: " + h.err + ")" : `   script heap after the clean-up: ${MB(h.all)} MB of things · ` + h.top.map(([k, x]) => `${k} ${MB(x)}`).join(", ")); if (h.all) row.heap = h.all; await clean() }
    await p.evaluate(() => { const e = document.getElementById("panel"); if (e) e.innerHTML = "" }).catch(() => { }); await sleep(1500); await clean(); await stop("then the page's rows taken off", false);
    await sleep(60000); await clean(); await stop("then a minute still", true);
    /* leave the site for an empty page in the same tab: what stays is the browser's, not the site's */
    await say("Network.enable"); await p.goto("about:blank", { timeout: 20000 }).catch(e => log("   (empty page: " + String(e.message).split("\n")[0].slice(0, 80) + ")")); await sleep(6000); await clean(); await stop("then an empty page", true);
  } catch (e) { log("   FAILED " + String(e.message).slice(0, 200)) } finally { await browser.close().catch(() => { }); await sleep(2000) } SUM.push(row) }
const K = ["opened", "most", "after every page", "then cleaned up", "then the test's own copies gone", "then the page's rows taken off", "then a minute still", "then an empty page"], T = [`### ${SITE} · ${BR} · one pass each, MB`, "", `| | ${K.join(" | ")} |`, `|---|${K.map(() => "---|").join("")}`, ...SUM.map(r => `| ${r.name} | ${K.map(k => r[k] ? MB(r[k]) : "–").join(" | ")} |`)];
log(""); T.forEach(log); if (E.GITHUB_STEP_SUMMARY) appendFileSync(E.GITHUB_STEP_SUMMARY, T.join("\n") + "\n");
