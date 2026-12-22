/* Does a page leave a copy behind each time it's opened? In Safari's engine with NO test tool attached (the Speed Audit, Dec 22). Published by tools/sync-jobs.mjs;
   run by Speed Safari with test = leak.
   Playwright drives a browser through its inspector, and an inspector can hold on to things a person's phone wouldn't. So here the browser is started on its own, as
   a plain window, and the page drives itself: this machine passes the live site through (signed in as the site's own probe, read-only; anything the page would SEND
   is answered here and goes nowhere), adds a few lines that open the map and go back Home again and again, and reads the page's memory from outside after each.
   One case is repeated with Playwright attached, to see what the tool adds. The jobs repo is public: totals only, no site content.
   Env: JOB_TOKEN · SITE · VARIANTS split by ; · VISITS (8) · local test: SESSION_TOKEN, FOOTBALL_URL */
import { webkit } from "playwright"; import http from "node:http"; import { spawn, execSync } from "node:child_process"; import { readFileSync, readdirSync, appendFileSync } from "node:fs";
const E = process.env, SITE = E.SITE || "football", N = +E.VISITS || 8, F = (E.FOOTBALL_URL || "https://mycfbbigboard.com").replace(/\/+$/, ""), PATH = SITE === "basketball" ? "/cbb/" : "/", sleep = ms => new Promise(r => setTimeout(r, ms)), MB = b => Math.round(b / 1048576);
let tok = E.SESSION_TOKEN; if (!tok) { tok = (await (await fetch(F + "/api/job/session", { method: "POST", headers: { Authorization: "Bearer " + E.JOB_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ who: "probe" }) })).json()).token; if (!tok) { console.error("no session"); process.exit(1) } }
const RO = "new ResizeObserver(tell).observe(document.body)", TICK = 'setInterval(() => { document.querySelectorAll("g.pstop.multi';
const cut = (s, a, b) => { if (!s.includes(a)) throw Error("MISSED: " + a.slice(0, 50)); return s.split(a).join(b) };
const V = {
  "the map": {}, "the map, with the tool attached": { tool: true }, "standings instead": { other: true },
  "a bare frame": { from: () => "<!doctype html><p>hello</p>" },
  "a frame with 20 MB in it": { from: () => "<!doctype html><p>hello</p><script>window.A=Array.from({length:200000},(_,i)=>({a:i,b:'x'+i,c:[i]}))</script>" },
  "the map, no size watcher": { from: s => cut(s, RO, "0") },
  "the map, no timer": { from: s => cut(s, TICK, '(()=>0)(() => { document.querySelectorAll("g.pstop.multi') },
  "the map, no scripts of its own": { from: s => s.slice(0, s.indexOf("<script>", s.indexOf("topojson-client"))) + "</body></html>" } };
const want = (E.VARIANTS || Object.keys(V).join(";")).split(";").map(s => s.trim()).filter(Boolean); for (const w of want) if (!V[w]) { console.error("no variant " + w); process.exit(1) }
const pids = () => readdirSync("/proc").filter(d => /^\d+$/.test(d)).filter(d => { try { return /WebProcess/.test(readFileSync(`/proc/${d}/cmdline`, "utf8")) } catch { return false } });
const total = () => pids().reduce((t, d) => { try { return t + +(readFileSync(`/proc/${d}/smaps_rollup`, "utf8").match(/^Pss:\s+(\d+)/m) || [0, 0])[1] * 1024 } catch { return t } }, 0);
let cur = null, said = [], done = null; const KEEP = new Map(), H = { cookie: "cfbs=" + tok, "user-agent": "Mozilla/5.0 (site check)" };
const DRIVE = v => { const map = SITE === "basketball" ? ["NMAP"] : ["col", "PLAYERS", "map"], oth = SITE === "basketball" ? ["NTEAMS"] : ["col", "TEAMS", "stand"], home = SITE === "basketball" ? ["HOMEP"] : ["col", "HOME"];
  return `(async()=>{if(window.top!==window)return;const Z=m=>new Promise(r=>setTimeout(r,m)),say=q=>fetch("/__say?"+q).then(r=>r.text()).catch(()=>0),nav=g=>{try{g.length>1?navGo(...g):go(g[0])}catch(e){say("e="+encodeURIComponent(String(e).slice(0,80)))}};
  const ready=()=>${SITE === "basketball" ? `!document.querySelector("#panel .load")&&document.querySelectorAll("#panel *").length>30` : `(()=>{const L=document.getElementById("load");return !(L&&L.offsetParent)&&(typeof D!=="undefined"&&D.pool&&Object.keys(D.pool).length>100||typeof COL_LATER!=="undefined"&&COL_LATER&&!!window.__drawn)})()`};
  for(let i=0;i<180;i++){try{if(ready())break}catch(e){}await Z(500)}await Z(12000);await say("n=opened");nav(${JSON.stringify(oth)});await Z(5000);nav(${JSON.stringify(home)});await Z(4000);await say("n=0");
  for(let i=1;i<=${N};i++){nav(${JSON.stringify(v.other ? oth : map)});await Z(6500);await say("n=in"+i+"&f="+frames.length+"&h="+(document.querySelector("iframe.pmap")?document.querySelector("iframe.pmap").contentDocument.getElementsByTagName("*").length:0));nav(${JSON.stringify(home)});await Z(3500);await say("n="+i)}
  await Z(60000);await say("n=still");await say("done=1")})()` };
const srv = http.createServer(async (q, r) => { try { const u = new URL(q.url, "http://x"); if (q.method !== "GET") { q.resume(); r.writeHead(200, { "content-type": "application/json" }); return r.end("{}") }
  if (u.pathname === "/__say") { if (u.searchParams.get("done")) { r.end("ok"); return done && done() } const e = u.searchParams.get("e"); if (e) { console.log("   (page: " + e + ")"); return r.end("ok") } said.push({ n: u.searchParams.get("n"), m: total(), f: u.searchParams.get("f"), h: u.searchParams.get("h") }); return r.end("ok") }
  if (u.pathname === "/sw.js") { r.writeHead(404); return r.end() }
  let k = KEEP.get(q.url); if (!k) { const a = await fetch(F + q.url, { headers: { ...H, ...(q.headers.authorization ? { authorization: q.headers.authorization } : {}) } }); k = { s: a.status, t: a.headers.get("content-type") || "application/octet-stream", b: Buffer.from(await a.arrayBuffer()) }; if (a.ok) KEEP.set(q.url, k) }
  let b = k.b; if (u.pathname === PATH) b = Buffer.from(k.b.toString("utf8").replace(/<head[^>]*>/, m => m + `<script>try{localStorage.setItem("cfbTok",${JSON.stringify(tok)})}catch(e){}</script>`).replace(/<\/body>\s*<\/html>\s*$/, `<script>${DRIVE(cur)}</script></body></html>`)); if (/^\/(lab\/)?from\.html$/.test(u.pathname) && cur.from) b = Buffer.from(cur.from(k.b.toString("utf8")));
  r.writeHead(k.s, { "content-type": k.t, "cache-control": /html/.test(k.t) ? "no-store" : "max-age=600" }); r.end(b) } catch (e) { console.log("   (server: " + String(e.message).slice(0, 90) + ")"); try { r.writeHead(502); r.end() } catch { } } });
await new Promise(z => srv.listen(0, z)); const URL0 = "http://localhost:" + srv.address().port + PATH + "?ro=1", exe = webkit.executablePath(), OUT = [`### ${SITE} · Safari's engine · the page opened and left ${N} times · MB after each time it was left`, "", `| | opened | before | ${Array.from({ length: N }, (_, i) => i + 1).join(" | ")} | a minute still | a visit leaves |`, `|---|${"---|".repeat(N + 4)}`];
for (const name of want) { cur = V[name]; said = []; let kid = null, br = null; console.log("\n## " + name);
  try { const end = new Promise((z, no) => { done = z; setTimeout(() => no(Error("no answer in 7 minutes")), 42e4).unref() });
    if (cur.tool) { br = await webkit.launch(); const p = await br.newPage({ viewport: { width: 390, height: 844 } }); await p.goto(URL0, { waitUntil: "domcontentloaded" }) }
    else { kid = spawn("xvfb-run", ["-a", "-s", "-screen 0 1440x900x24", exe, URL0], { detached: true, stdio: ["ignore", "pipe", "pipe"] }); let er = ""; kid.stderr.on("data", d => { er = (er + d).slice(-600) }); kid.stdout.on("data", () => { }); kid.on("exit", c => { if (!said.length) console.log("   (browser left: " + c + " " + er.replace(/\n/g, " ").slice(0, 400) + ")") }) }
    await end } catch (e) { console.log("   " + e.message) }
  if (br) await br.close().catch(() => { }); if (kid) { try { process.kill(-kid.pid, "SIGKILL") } catch { } try { execSync("pkill -9 -f WebKit; pkill -9 -f MiniBrowser; true") } catch { } } await sleep(4000);
  const g = n => (said.find(x => x.n === String(n)) || {}).m, L = Array.from({ length: N }, (_, i) => g(i + 1)), ins = said.filter(x => /^in/.test(x.n)); console.log("   while open: " + ins.map(x => `${MB(x.m)} (${x.f} frame${x.f === "1" ? "" : "s"}, ${x.h} parts)`).join(" · "));
  const per = L[1] && L[N - 1] ? Math.round((L[N - 1] - L[1]) / 1048576 / (N - 2)) : "–"; const row = `| ${name} | ${[g("opened"), g(0), ...L, g("still")].map(x => x ? MB(x) : "–").join(" | ")} | ${per > 0 ? "+" : ""}${per} |`; console.log(row); OUT.push(row) }
console.log("\n" + OUT.join("\n")); if (E.GITHUB_STEP_SUMMARY) appendFileSync(E.GITHUB_STEP_SUMMARY, OUT.join("\n") + "\n"); process.exit(0);
