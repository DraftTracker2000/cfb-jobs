/* Which style rules freeze Safari (Dec 23)? Published by tools/sync-jobs.mjs; run by Speed Safari with test = rules.
   Rules that look at a neighbor or a child (:has) can make Safari's engine re-check the whole page each time a table is drawn. On the live site, read-only, inside
   this test browser only: every :has rule is switched off, then groups of them are switched back on and halved, down to the single rules that bring the wait back.
   Turning groups ON (not off) is what finds them when several rules each cost the same wait. The jobs repo is public: rule names and milliseconds only.
   TRY (test = rules-try): no hunt; with every :has rule off, each rule in this list is added alone and timed: does it bring a wait?
   Env: JOB_TOKEN · SITE · BROWSER · FB_PAGES / BB_PAGES the pages to time, split by ; · MINUTES (75) · local test: SESSION_TOKEN, FOOTBALL_URL, HOOPS_URL, PATHNAME */
import { chromium, webkit } from "playwright"; import { appendFileSync } from "node:fs";
const E = process.env, SITE = E.SITE || "football", BB = SITE === "basketball", BR = E.BROWSER || "webkit", sleep = ms => new Promise(r => setTimeout(r, ms)), END = Date.now() + (+E.MINUTES || 75) * 6e4;
const F = (E.FOOTBALL_URL || "https://mycfbbigboard.com").replace(/\/+$/, ""), H = BB ? (E.HOOPS_URL || "https://mycbbbigboard.com").replace(/\/+$/, "") : F;
const PAGES = ((BB ? E.BB_PAGES : E.FB_PAGES) || (BB ? "TEAMS;CREF" : "col PLAYERS moves;pro LEADERS week")).split(";").map(s => s.trim()).filter(Boolean), AWAY = BB ? "BOARD" : "pro TEAMS stand";
const tok = E.SESSION_TOKEN || (await (await fetch(F + "/api/job/session", { method: "POST", headers: { Authorization: "Bearer " + E.JOB_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ who: "probe" }) })).json()).token; if (!tok) { console.error("no session"); process.exit(1) }
const b = await (BR === "webkit" ? webkit : chromium).launch(), cx = await b.newContext({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { "x-site-check": "1" } }); for (const u of new Set([H, F])) await cx.addCookies([{ name: "cfbs", value: tok, url: u }]); await cx.addInitScript(t => { try { localStorage.setItem("cfbTok", t) } catch (e) { } }, tok);
const p = await cx.newPage(); await p.goto(H + (E.PATHNAME || "/") + "?ro=1", { waitUntil: "domcontentloaded", timeout: 90000 }); await p.waitForFunction(BB ? () => typeof TAB_OF !== "undefined" && !document.querySelector("#panel .load") && document.querySelectorAll("#panel *").length > 30 : () => typeof navGo === "function" && typeof NAV !== "undefined" && document.querySelectorAll("*").length > 400, null, { timeout: 90000 }); await sleep(20000);
/* a page: ms the page was frozen while it opened (gaps between 20 ms ticks), until nothing changed for 0.5 s */
const visit = pg => p.evaluate(async pg => { const g = pg.split(" "), t0 = performance.now(); let last = t0, lt = t0, busy = 0; const o = new MutationObserver(() => last = performance.now()); o.observe(document.body, { childList: true, subtree: true }); g.length > 1 ? navGo(...g) : go(g[0]);
  while (performance.now() - t0 < 25000) { await new Promise(r => setTimeout(r, 20)); const n = performance.now(), d = n - lt - 20; lt = n; if (d > 30) busy += d; const L = document.querySelector("#load,#panel .load"); if (n - last > 500 && d < 30 && !(L && L.offsetParent)) break } o.disconnect(); return busy }, pg);
const time = async (n = 2) => { const r = []; for (let i = 0; i < n; i++) { let t = 0; for (const x of PAGES) { await visit(AWAY); t += await visit(x) } r.push(t) } return Math.round(Math.min(...r)) };
const N = await p.evaluate(() => { const R = window.__R = []; const go = (L, w) => { for (const r of L) { if (r.selectorText && r.selectorText.includes(":has(")) R.push({ r, s: r.selectorText, w }); if (r.cssRules && r.cssRules.length) try { go(r.cssRules, w) } catch (e) { } } }; for (const s of document.styleSheets) try { go(s.cssRules, (s.href || "").replace(/^https?:\/\/[^/]+/, "") || "#" + (s.ownerNode.id || "page")) } catch (e) { } return R.length });
/* only the rules in this list are on; "all" = every one, as the site is */
const on = L => p.evaluate(L => { const S = L === "all" ? null : new Set(L); __R.forEach((x, i) => { const w = !S || S.has(i) ? x.s : ".zzoff" + i; if (x.now !== w) { x.r.selectorText = w; x.now = w } }) }, L), txt = i => p.evaluate(i => __R[i].w + "  " + __R[i].s.slice(0, 420), i);
for (const x of PAGES) { await visit(AWAY); await visit(x) } const all = await time(3); await on([]); const none = await time(3); console.log(`${SITE} · ${BR} · ${PAGES.join(" + ")} · frozen for ${all} ms as it is, ${none} ms with all ${N} :has rules off`);
if (E.TRY) { const TRY = [...new Set((E.TRY === "1" ? `a control: nothing ||| .zz-none
the old one, to show it is caught ||| html.nlook #md>.mdtop[data-k="x"]:is(:has(+.phero),:has(+[hidden]+.phero)) .mdx
the close button, rewritten ||| html.nlook #md>.mdtop[data-k="x"]:is(:has(+.phero),:has(+[data-pwk]+.phero)) .mdx
the close button's bar, rewritten ||| html.nlook #md>.mdtop[data-k="x"]:is(:has(+.phero),:has(+[data-pwk]+.phero))
more than six, rewritten ||| html.nlook body #md#md .phero:not(.mphero) .phero-tiles.phero-tiles:not(.szt):not([data-t7][data-t7][data-t7])>.ptile>*
section button ||| html.nlook.iosbar body #ov#ov:has(>.n2secb:not([hidden]))
account menu ||| #acctm .mg:not(:has(>button:not([hidden]):not([style*="display:none"]):not([style*="display: none"])))
court view 1 ||| .cv .cvtl:has(.cvwtw[hidden]):has(.cvhold[hidden])
court view 2 ||| .cv .cvtl:has(.cvhold[hidden])
court view 3 ||| .cv:has(>.cvoptp:not([hidden]))>.cvphd
field view ||| body:has(.fvphs:not([hidden])) #ipop` : E.TRY).split("\n"))];
  for (const l of TRY) { const [nm, sel] = l.split(" ||| "); await p.evaluate(t => { const s = window.__try || (window.__try = document.head.appendChild(document.createElement("style"))); s.textContent = t + "{outline-color:red}"; if (!s.sheet.cssRules.length) throw Error("not a rule: " + t) }, sel); console.log(`${nm}: ${await time(3)} ms`) } await b.close(); process.exit(0) }
const cut = Math.max(40, (all - none) * .08), hit = []; let odd = 0;
const look = async L => { if (Date.now() > END) { odd++; return } await on(L); const g = await time() - none; if (g < cut) return; if (L.length === 1) { const again = await time(3) - none; if (again >= cut) { hit.push([again, L[0]]); console.log(`+${again} ms  ${await txt(L[0])}`) } return } const m = L.length >> 1; await look(L.slice(0, m)); await look(L.slice(m)) };
const ALL = [...Array(N).keys()]; for (let i = 0; i < N; i += 20) await look(ALL.slice(i, i + 20));
hit.sort((a, b) => b[0] - a[0]); await on(ALL.filter(i => !hit.some(h => h[1] === i))); const rest = await time(3); await on("all"); const again = await time(3);
console.log(`every rule on but those ${hit.length}: ${rest} ms · as it is, again: ${again} ms${odd ? ` · out of time, ${odd} groups not looked at` : ""}`);
/* what is left with every :has rule off: one style sheet at a time */
await on([]); const S = await p.evaluate(() => [...document.styleSheets].map((s, i) => { let n = 0; try { n = s.cssRules.length } catch (e) { } return { i, n, w: (s.href || "").replace(/^https?:\/\/[^/]+/, "") || "#" + (s.ownerNode.id || "page") } }).filter(x => x.n > 15));
const T = []; for (const s of S) { if (Date.now() > END + 6e5) break; await p.evaluate(i => { document.styleSheets[i].disabled = true }, s.i); T.push([await time(), s]); await p.evaluate(i => { document.styleSheets[i].disabled = false }, s.i) } T.sort((a, b) => a[0] - b[0]); console.log(`with no :has rules (${none} ms), one sheet off at a time: ` + T.slice(0, 6).map(([t, s]) => `${s.w} ${t}`).join(" · "));
if (E.GITHUB_STEP_SUMMARY) appendFileSync(E.GITHUB_STEP_SUMMARY, `${SITE}: ${all} ms as it is, ${none} with no :has rules, ${rest} without the ${hit.length} found\n`); await b.close();
