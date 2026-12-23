/* Is it the site or the test machine (Dec 23)? Published by tools/sync-jobs.mjs; run by Speed Safari with test = pace, on several machines at once.
   Memory profile's page times for one site moved by up to 1.6 times between runs. Here each machine first times one fixed piece of work that has nothing to do
   with the site (a sum, and a plain table drawn and measured on a blank page), then every page in the menu once, timed exactly as job/memprofile.mjs does,
   then the fixed work again. Same hour, same site: if the pages' seconds follow the fixed work's, the difference is the machine.
   The live site, signed in as the site's own probe, read-only. Page names and seconds only.
   Env: JOB_TOKEN · SITE · BROWSER · RUNS fresh opens on this machine (2) · local test: SESSION_TOKEN, FOOTBALL_URL, HOOPS_URL */
import { chromium, webkit } from "playwright"; import { readFileSync, appendFileSync } from "node:fs"; import os from "node:os";
const E = process.env, SITE = E.SITE || "basketball", BR = E.BROWSER || "webkit", RUNS = +E.RUNS || 2, sleep = ms => new Promise(r => setTimeout(r, ms)), med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
const F = (E.FOOTBALL_URL || "https://mycfbbigboard.com").replace(/\/+$/, ""), H = SITE === "basketball" ? (E.HOOPS_URL || "https://mycbbbigboard.com").replace(/\/+$/, "") : F;
const tok = E.SESSION_TOKEN || (await (await fetch(F + "/api/job/session", { method: "POST", headers: { Authorization: "Bearer " + E.JOB_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ who: "probe" }) })).json()).token; if (!tok) { console.error("no session"); process.exit(1) }
const B = BR === "webkit" ? webkit : chromium;
/* the fixed work, in the same engine: ms for a sum, and for a plain table of 24,000 cells built, laid out and read back; the middle of 7 */
const fixed = async () => { const b = await B.launch(), p = await b.newPage(); try { await p.setContent("<body></body>"); const r = await p.evaluate(async () => { const S = [], T = []; for (let k = 0; k < 7; k++) {
      let t = performance.now(), x = 1; for (let i = 0; i < 6e7; i++) x = (x * 1103515245 + 12345) % 2147483648; S.push(performance.now() - t); window.__x = x;
      t = performance.now(); let h = "<table>"; for (let i = 0; i < 2000; i++) { h += "<tr>"; for (let j = 0; j < 12; j++) h += "<td style='padding:3px'>" + (i * j) % 97 + " ab</td>"; h += "</tr>" } document.body.innerHTML = h + "</table>"; window.__h = document.body.offsetHeight; T.push(performance.now() - t); document.body.innerHTML = ""; await new Promise(z => setTimeout(z, 50)) } return [S, T] }); return { sum: med(r[0]), table: med(r[1]) } } finally { await b.close().catch(() => { }) } };
const READY = SITE === "basketball" ? () => !document.querySelector("#panel .load") && document.querySelectorAll("#panel *").length > 30
  : () => { const L = document.getElementById("load"); return !(L && L.offsetParent) && (typeof D !== "undefined" && D.pool && Object.keys(D.pool).length > 100 || typeof COL_LATER !== "undefined" && COL_LATER && !!window.__drawn) };
const walk = async () => { const b = await B.launch(), P = {}; try { const cx = await b.newContext({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { "x-site-check": "1" } }); for (const u of new Set([H, F])) await cx.addCookies([{ name: "cfbs", value: tok, url: u }]); await cx.addInitScript(t => { try { localStorage.setItem("cfbTok", t) } catch (e) { } }, tok);
    const p = await cx.newPage(); await p.goto(H + (E.PATHNAME || "/") + "?ro=1", { waitUntil: "domcontentloaded", timeout: 90000 }); await p.waitForFunction(READY, null, { timeout: 90000 }); await sleep(20000);
    const list = await p.evaluate(SITE === "basketball" ? () => Object.keys(TAB_OF).map(v => ({ v })) : () => { const o = [{ lg: "col", sec: "HOME" }]; for (const lg of Object.keys(NAV)) for (const [sec, chips] of Object.entries(NAV[lg])) for (const c of (Array.isArray(chips) ? chips : [])) o.push({ lg, sec, chip: c[0] }); return o });
    for (const g of list) { const n = g.v || [g.lg, g.sec, g.chip].filter(Boolean).join(" "), t0 = Date.now(); let last = -1, steady = 0; try { await p.evaluate(SITE === "basketball" ? x => go(x.v) : x => navGo(x.lg, x.sec, x.chip), g);
        while (Date.now() - t0 < 24000) { await sleep(100); const k = await p.evaluate(() => { const L = document.querySelector("#load,#panel .load"); return (L && L.offsetParent ? -1 : 1) * document.getElementsByTagName("*").length }).catch(() => -1); if (k > 0 && k === last) { if (++steady >= 6) { P[n] = (Date.now() - t0 - 600) / 1000; break } } else steady = 0; last = k } } catch (e) { } await sleep(Math.max(0, 4000 - (Date.now() - t0))) } return P } finally { await b.close().catch(() => { }) } };
const cpu = os.cpus()[0].model.trim(); console.log(`${SITE} · ${BR} · machine: ${cpu} · ${os.cpus().length} cores`);
const f1 = await fixed(), W = []; for (let r = 0; r < RUNS; r++) { try { W.push(await walk()) } catch (e) { console.log("open " + (r + 1) + " failed: " + String(e.message).split("\n")[0].slice(0, 120)) } } const f2 = await fixed();
if (!W.length) process.exit(1);
const tot = W.map(P => Object.values(P).reduce((a, x) => a + x, 0));
console.log(`fixed sum ${f1.sum.toFixed(0)} ms, after ${f2.sum.toFixed(0)} · fixed table ${f1.table.toFixed(0)} ms, after ${f2.table.toFixed(0)}`);
W.forEach((P, i) => console.log(`open ${i + 1}: ${Object.keys(P).length} pages, ${tot[i].toFixed(1)} s added up · slowest: ${Object.entries(P).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => k + " " + v.toFixed(1)).join(" · ")}`));
console.log("ROW " + JSON.stringify({ at: new Date().toISOString(), site: SITE, br: BR, cpu, sum: [f1.sum, f2.sum], table: [f1.table, f2.table], tot, pages: W }));
if (E.GITHUB_STEP_SUMMARY) appendFileSync(E.GITHUB_STEP_SUMMARY, `| ${cpu} | sum ${f1.sum.toFixed(0)} ms | table ${f1.table.toFixed(0)} ms | pages ${tot.map(x => x.toFixed(1)).join(" and ")} s |\n`);
