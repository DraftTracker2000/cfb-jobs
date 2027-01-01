/* Site capabilities pictures (Nov 24 — the owner, Nov 23 5:47 pm: a "site capabilities" area "that has like a screen shot of the tour or a quick
   video of the tour showing a specific thing the site could do with like a tidbit like 'Follow players from your favorite college and track
   them into the pros' with a video of how to do that"; 1:47 am Nov 24: "build the site function area and some sample posts").
   Phone-size pictures of the real site (signed in as the probe, ?ro=1: nothing is saved), a few per capability, each with the tap or the spot
   it's about ringed and a one-line caption. Stars and board order are set in the page's memory only, for the picture. Each capability is saved
   as a pack p2000_cap-<id> ({ id, title, line, frames: [{ cap, img (JPEG data URL), mv? }] }) and the list as p2000_caps, which the Lab's
   /lab/capabilities.html and the post studio's "What the site can do" posts read. Run: bc-shots workflow, script=capshots.
   Jan 1, 2027 (the owner, ~6:50 pm Dec 31: "Stills and short clips"; picture 8 of control-room-studio-2026-12-31): 26 features in eight sections, not 8.
   · mv: the same screen moving, { ms, f: [JPEG data URLs] }, for the ones that move (a game drawn, a truck on the road). The studio's clip plays it.
   · Everything is what a member sees (?asmember=1). The watch list, the card and the fantasy league are made up, in this browser only: no real
     member, no real league. Nothing is saved on the site but the pictures.
   · tag=dry: a trial. Every picture goes to the run's files (bcshots/) and nothing is saved on the site. Run this first and look.
   · pages=field,court: only those. The rest keep the pictures they have.
   · One that comes back short (a screen that didn't open, fewer pictures than it should have) keeps its old pictures, and the log says so. */
import { chromium } from "playwright"; import fs from "node:fs";
import { guardWrites } from "./impossible.mjs"; guardWrites();   /* BB-4 (Dec 22): no pack with an impossible number goes out (job/impossible.mjs) */
const F = (process.env.FOOTBALL_URL || "https://mycfbbigboard.com").replace(/\/+$/, ""), JOB = process.env.JOB_TOKEN;
const DRY = /dry/i.test(process.env.TAG || ""), ONLY = (process.env.PAGES || "").split(/[\s,]+/).filter(Boolean), DIR = process.env.CAP_DIR || "bcshots", HR = { Authorization: "Bearer " + JOB, "Content-Type": "application/json" };
if (DRY) fs.mkdirSync(DIR, { recursive: true });
const ss = process.env.CAP_TOK ? { token: process.env.CAP_TOK } : await (await fetch(F + "/api/job/session", { method: "POST", headers: { Authorization: "Bearer " + JOB, "Content-Type": "application/json" }, body: JSON.stringify({ who: "probe" }) })).json();
const browser = await chromium.launch({ args: ["--window-size=390,844"] });   /* the screencast takes the window, so the window is the phone */
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, extraHTTPHeaders: { "x-site-check": "1" } });
await ctx.addCookies([{ name: "cfbs", value: ss.token, url: F }]);
await ctx.addInitScript(t => { try { localStorage.setItem("cfbTok", t) } catch (e) { } const g = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return /^cfbTour|^cfbPT_|^cfbH2hHint/.test(k) ? "1" : g.call(this, k) };
  document.addEventListener("DOMContentLoaded", () => { const st = document.createElement("style"); st.textContent = "#wn{display:none!important}"; document.head.appendChild(st) }) }, ss.token);
/* (Data Checker, Jan 1) the promise kept in one place, on every page, with ?ro=1 or without: the browser can't save anything (only /api/dyn, which just works numbers out), and the boards with members' names on them
   (the daily chain's and the pick'ems') never answer, so no member can be in a picture. What the job saves goes out from here, not from the browser */
const STOPPED = []; await ctx.route(/\/api\//, r => { const q = r.request(), u = new URL(q.url()), m = q.method(); if (!/^(GET|HEAD|OPTIONS)$/.test(m) && u.pathname !== "/api/dyn") { STOPPED.push(`${m} ${u.pathname}`); return r.abort() }
  if (/^\/api\/(clock|pickem)\b/.test(u.pathname)) return r.fulfill({ status: 503, contentType: "application/json", body: '{"message":"Not in the pictures"}' }); return r.fallback() });
const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
const ready = async (fn) => { for (let i = 0; i < 90; i++) { await p.waitForTimeout(500); if (await p.evaluate(fn).catch(() => false)) return true } return false };
/* the ring and the caption, drawn over the page for the picture */
const RING = `(sel, cap) => { document.querySelectorAll(".__cap").forEach(x => x.remove()); let el = null;
  try { el = typeof sel === "string" ? [...document.querySelectorAll(sel)].find(e => { const r = e.getBoundingClientRect(); return r.width && r.height && r.bottom > 60 && r.top < innerHeight - 40 }) : null } catch (e) { }
  if (el && el.getBoundingClientRect().height < innerHeight * .7) { const r = el.getBoundingClientRect(), d = document.createElement("div"); d.className = "__cap"; Object.assign(d.style, { position: "fixed", left: (r.left - 6) + "px", top: (r.top - 6) + "px", width: (r.width + 12) + "px", height: (r.height + 12) + "px", border: "3px solid #ffcc33", borderRadius: "12px", boxShadow: "0 0 0 4000px rgba(0,0,0,.28), 0 0 18px #ffcc33", zIndex: 99999, pointerEvents: "none" }); document.body.appendChild(d) }
  if (cap) { const c = document.createElement("div"); c.className = "__cap"; c.textContent = cap; Object.assign(c.style, { position: "fixed", left: "14px", right: "14px", bottom: ((m => m ? m.offsetHeight + 12 : 22)([...document.querySelectorAll("nav,div")].find(e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.position === "fixed" && r.width > innerWidth * .9 && r.height > 36 && r.height < 110 && Math.abs(r.bottom - innerHeight) < 4 && /Home[\\s\\S]*Scores/.test(e.textContent) }))) + "px", padding: "12px 14px", borderRadius: "14px", background: "rgba(10,14,20,.92)", color: "#fff", font: "700 16px/1.35 system-ui,sans-serif", textAlign: "center", zIndex: 100000, boxShadow: "0 6px 24px rgba(0,0,0,.4)" }); document.body.appendChild(c) }
  return !!el }`;
/* a screen that didn't load is never kept: the feature's old pictures stay instead */
const BAD = /came back short|didn.t load|couldn.t load|isn.t available right now|try again in a minute|no projections yet|nobody fits right now|loading (the|your)|hit ↻|building your questions|the schedules didn.t load|coming soon/i;
async function frame(cap, sel) { await p.waitForTimeout(500); { const see = () => p.evaluate(() => { const v = e => { const r = e.getBoundingClientRect(); return r.width && r.bottom > 0 && r.top < innerHeight }; return [...document.querySelectorAll("p,div,span,td,section,b")].filter(e => e.children.length < 3 && e.offsetParent && v(e)).map(e => e.textContent.trim()).filter(t => t.length < 200).join("\n") }).catch(() => ""); let m = null; for (let i = 0; i < 20 && (m = BAD.exec(await see())); i++) await p.waitForTimeout(1000); if (m) throw new Error(`"${m[0]}" was on the screen for "${cap}"`) } const ok = await p.evaluate(`(${RING})(${JSON.stringify(sel || null)}, ${JSON.stringify(cap)})`).catch(() => false);
  const b = await p.screenshot({ type: "jpeg", quality: 62 }); await p.evaluate(() => document.querySelectorAll(".__cap").forEach(x => x.remove())).catch(() => { });
  return { cap, img: "data:image/jpeg;base64," + b.toString("base64"), ring: ok } }
/* the screen moving for ms: Chrome's own screencast, evened out to ten pictures a second. Taken before the ring and the caption go on */
async function moving(ms) { const c = await ctx.newCDPSession(p), got = []; c.on("Page.screencastFrame", e => { got.push([e.metadata.timestamp * 1000, e.data]); c.send("Page.screencastFrameAck", { sessionId: e.sessionId }).catch(() => { }) });
  await c.send("Page.startScreencast", { format: "jpeg", quality: 55, maxWidth: 585, maxHeight: 1266, everyNthFrame: 1 }); await p.waitForTimeout(ms); await c.send("Page.stopScreencast").catch(() => { }); await c.detach().catch(() => { });
  if (got.length < 8) return null; const t0 = got[0][0], t1 = got[got.length - 1][0], f = []; for (let t = t0, k = 0; t <= t1 && f.length < 45; t += 100) { while (k + 1 < got.length && got[k + 1][0] <= t) k++; f.push("data:image/jpeg;base64," + got[k][1]) }
  if (new Set(f).size < 6) return null; const q = await ctx.newPage(); try { const o = await q.evaluate(async F => { const C = document.createElement("canvas"), X = C.getContext("2d"), out = []; for (const u of F) { const i = new Image(); i.src = u; await i.decode(); const w = Math.min(i.naturalWidth, Math.round(i.naturalHeight * 390 / 844)); C.width = w; C.height = i.naturalHeight; X.drawImage(i, 0, 0); out.push(C.toDataURL("image/jpeg", .55)) } return out }, f);   /* the phone only: the screencast can come with the empty window beside it */
    return { ms: Math.round(t1 - t0), f: o } } finally { await q.close() } }
const move = async (cap, sel, ms = 3500) => { const mv = await moving(ms).catch(e => (errs.push("moving: " + String(e.message).slice(0, 80)), null)), f = await frame(cap, sel); return mv ? { ...f, mv } : f };
const click = (sel, ms = 3000, n = 0) => run(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(sel)})].filter(x=>x.offsetParent)[${n}];if(b){b.scrollIntoView({block:"center"});b.click()}})()`, ms);
const fill = (sel, v) => run(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return;e.focus();e.value=${JSON.stringify(v)};for(const k of ["input","change"])e.dispatchEvent(new Event(k,{bubbles:true}))})()`, 1200);
/* a finished game from the last ten days, the closest high-scoring one: [espn id] */
const lastGame = async lg => { const d = t => new Date(t).toISOString().slice(0, 10).replace(/-/g, ""), j = await (await fetch(`https://site.api.espn.com/apis/site/v2/sports/${lg}/scoreboard?limit=100&dates=${d(Date.now() - 10 * 864e5)}-${d(Date.now())}`)).json();
  const G = (j.events || []).filter(e => e.status && e.status.type && e.status.type.completed).map(e => { const s = e.competitions[0].competitors.map(c => +c.score || 0); return { id: e.id, v: s[0] + s[1] - 2 * Math.abs(s[0] - s[1]) } }).sort((a, b) => b.v - a.v); return G[0] && G[0].id };
/* a made-up watch list, in the page's memory only */
const WATCHED = `(async()=>{const PL=await nflPlayers(),f=n=>Object.entries(PL).find(([,x])=>x&&x.name===n);for(const n of ["Josh Allen","Bijan Robinson","Ja'Marr Chase","Puka Nacua","Brock Bowers","Saquon Barkley"]){const x=f(n);if(x)WATCH.p[x[0]]={n,pos:x[1].pos,tm:x[1].team,side:"off",at:Date.now()-864e6}}for(const t of ["PHI","BUF"])WATCH.t[t]={n:nflTm(t),at:Date.now()-864e6};for(const t of ["Michigan","Texas","Notre Dame"])WATCH.c[t]={n:t,at:Date.now()-864e6}})()`;
/* a made-up fantasy league of twelve, dealt from this season's real players by what they've scored. Sleeper is never asked: every answer is made here */
async function madeLeague() { const get = async u => (await fetch(F + u, { headers: { Authorization: "Bearer " + ss.token, "x-site-check": "1" } })).json(), P = (await get("/api/slp-players")).p, Y = await p.evaluate("String(typeof CURYEAR!=='undefined'?CURYEAR:new Date().getFullYear())"), WK = 13;   /* before the playoffs, so there is something to plan */
  const LGS = await get(`/api/pack/p${Y}_nfl-logs-${Y}`), ci = k => LGS.cols.indexOf(k), fp = {}; for (const g in LGS.p) fp[g] = LGS.p[g].reduce((a, r) => a + (r[ci("type")] === "R" ? r[ci("fp")] || 0 : 0), 0);
  const N = 12, T = Array.from({ length: N }, () => []), nz = x => String(x).toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, "").replace(/[^a-z]/g, ""), PL = await get(`/api/pack/p${Y}_nfl-players`), pi = k => PL.cols.indexOf(k), byN = Object.fromEntries(Object.entries(PL.p).map(([g, r]) => [nz(r[pi("name")]) + r[pi("team")], g])), FP = k => fp[P[k][5] || byN[nz(P[k][0]) + P[k][2]]] || 0, all = Object.keys(P).filter(k => P[k][2] && /^(QB|RB|WR|TE)$/.test(P[k][1])).sort((a, b) => FP(b) - FP(a)), KS = Object.keys(P).filter(k => P[k][2] && P[k][1] === "K").slice(0, N), DF = Object.keys(P).filter(k => P[k][2] && P[k][1] === "DEF").slice(0, N);
  all.slice(0, N * 14).forEach((k, i) => { const r = Math.floor(i / N), j = i % N; T[r % 2 ? N - 1 - j : j].push(k) }); T.forEach((t, i) => t.push(KS[i], DF[i])); const SL = ["QB", "RB", "RB", "WR", "WR", "TE", "FLEX", "K", "DEF"], OK = { FLEX: ["RB", "WR", "TE"] };
  const line = t => { const u = new Set(); return SL.map(s => { const k = t.find(z => !u.has(z) && P[z] && (OK[s] || [s]).includes(P[z][1])); if (k) u.add(k); return k || "0" }) }, NM = ["Your team", "Gridiron Gang", "Fourth and Long", "Hail Marys", "The Audibles", "Pylon Divers", "Goal Line Stand", "Two-Minute Drill", "Play Action", "Zero Blitz", "Chain Movers", "End Around"];
  const S = { pass_yd: .04, pass_td: 4, pass_int: -2, rush_yd: .1, rush_td: 6, rec: 1, rec_yd: .1, rec_td: 6, fum_lost: -2 };
  const ans = u => { const m = u.replace(/^https:\/\/api\.sleeper\.app\/v1/, "").split("?")[0], w = +(m.match(/\/(?:matchups|transactions)\/(\d+)/) || [])[1];
    if (m === "/state/nfl") return { week: WK, leg: WK, season: Y, league_season: Y, season_type: "regular" };
    if (/^\/league\/777$/.test(m)) return { league_id: "777", name: "Sunday Crew", season: Y, status: "in_season", total_rosters: N, draft_id: "888", roster_positions: [...SL, ...Array(7).fill("BN")], scoring_settings: S, settings: { type: 0, draft_rounds: 15, playoff_week_start: 15, playoff_teams: 6, waiver_type: 2, waiver_budget: 100, trade_deadline: 12 } };
    if (/rosters$/.test(m)) return T.map((t, i) => ({ roster_id: i + 1, owner_id: "u" + (i + 1), players: t, starters: line(t), taxi: [], reserve: [], settings: { wins: 12 - i, losses: 2 + i, ties: 0, fpts: 1900 - i * 30, fpts_against: 1700 + i * 10, waiver_budget_used: 20 } }));
    if (/users$/.test(m)) return T.map((t, i) => ({ user_id: "u" + (i + 1), display_name: "owner" + (i + 1), metadata: { team_name: NM[i] } })); if (/traded_picks$|losers_bracket|winners_bracket|transactions/.test(m)) return [];
    if (/matchups/.test(m)) return T.map((t, i) => ({ roster_id: i + 1, matchup_id: ((i + w) % N >> 1) + 1, players: t, starters: line(t), points: w < WK ? 90 + ((i * 37 + w * 13) % 50) + .4 : 0, players_points: {} }));
    if (/draft\/888\/picks/.test(m)) return all.slice(0, N * 14).map((k, i) => ({ player_id: k, round: Math.floor(i / N) + 1, pick_no: i + 1, roster_id: i % N + 1 })); if (/draft\/888/.test(m)) return { draft_id: "888", status: "complete", season: Y }; return null };
  await p.route(/api\.sleeper\.app/, r => { const a = ans(r.request().url()); r.fulfill({ status: a == null ? 404 : 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(a) }) });
  await run(`(()=>{const L=[{site:"sleeper",league:"777",uid:"u1",name:"Sunday Crew",team:"Your team",user:"owner1"}];const g=Storage.prototype.getItem;Storage.prototype.getItem=function(k){return k==="cfbLeagues"?JSON.stringify(L):g.call(this,k)}})()`, 300) }
const go = async (url) => { await p.goto(F + url, { waitUntil: "domcontentloaded", timeout: 90000 }) };
const fbReady = () => ready(() => typeof NAV !== "undefined" && typeof navGo === "function" && !!document.getElementById("n2nav"));
const run = async (js, ms = 3500) => { try { await p.evaluate(js) } catch (e) { errs.push(String(e.message).slice(0, 120)) } await p.waitForTimeout(ms) };
const STARS = `(()=>{const ids=Object.keys(D.pool).filter(k=>D.pool[k].elig).slice(0,8);for(const id of ids){STAR.add(id);if(!ORDER.includes(id))ORDER.push(id)}})()`;
const CAPS = [
  { id: "college-pros", sec: "YOUR BOARD", name: "Star a player, follow him to the pros", title: "Follow your school's players all the way to the pros", line: "Star a college player once — he stays on your board through the draft and into his NFL career.", async shots() {
    await go("/?asmember=1&ro=1"); await fbReady(); const F0 = [];
    await run(`navGo("col","PLAYERS","board")`, 3000); await ready(() => typeof D !== "undefined" && !!D.pool && !!document.querySelector("#tb tr[data-id]")); F0.push(await frame("Tap ☆ beside any college player", "#tb tr[data-id] td.st"));
    await run(`(()=>{const k=Object.keys(D.pool).find(k=>D.pool[k].pos==="WR"&&D.pool[k].elig)||Object.keys(D.pool)[0];profile(k)})()`, 6000); F0.push(await frame("His grade, his comps and his whole college career", "#md .phero, #md h2"));
    await run(`(async()=>{try{closeP()}catch(e){}const P=await nflPlayers();const k=Object.keys(P).find(k=>P[k].name==="Jaxon Smith-Njigba")||Object.keys(P).find(k=>P[k].pos==="WR"&&P[k].team);nflProfile(k)})()`, 7000); F0.push(await frame("…then the same player in the NFL, college line and all", "#md .phero, #md h2"));
    return F0 } },
  { id: "bigboard", sec: "YOUR BOARD", name: "Your own draft board", title: "Build your own draft-day big board", line: "Drag your players into your order, draw tier lines, and play This or That to settle the close ones.", async shots() {
    await go("/?asmember=1&ro=1"); await fbReady(); const F0 = [];
    /* the board's players load with the board: open it first, then star a few in memory */
    await run(`navGo("col","PLAYERS","board")`, 3000); await ready(() => typeof D !== "undefined" && !!D.pool && Object.keys(D.pool).length > 100); await run(STARS, 500);
    await run(`navGo("col","REPORT","my")`); F0.push(await frame("★ My Board: your players, your order", "#tb tr[data-id]"));
    F0.push(await frame("Press and drag to move a player", "#tb tr[data-id] td.hd, #tb tr[data-id] [data-drag]"));
    F0.push(await frame("Tier lines and This or That for the tough calls", "#addTier, #totBtn"));
    return F0 } },
  { id: "dynasty", sec: "FANTASY", name: "Dynasty targets", title: "Track your dynasty targets for draft day", line: "Rookies and college stars side by side with what they're worth in dynasty leagues.", async shots() {
    await go("/?asmember=1&ro=1"); await fbReady(); const F0 = [];
    await run(`navGo("pro","FANTASY","rook")`, 5000); F0.push(await frame("Rookies: who's earning a role right now", "#empty table, #tbl"));
    await run(`navGo("pro","FANTASY","lists")`, 5000); F0.push(await frame("Fantasy lists for every position", "#empty, #tbl"));
    return F0 } },
  { id: "startsit", sec: "FANTASY", name: "Who to start", title: "Know who to start every Sunday", line: "Every player ranked for the week — injuries, matchups and the betting line already counted.", async shots() {
    await go("/?asmember=1&ro=1"); await fbReady(); const F0 = [];
    await run(`navGo("pro","FANTASY","ss")`, 6000); F0.push(await frame("Start / sit: the week's ranks at every spot", ".ssg, .ssbar"));
    F0.push(await frame("Q, out and bye are flagged for you", ".ssr .injs, .ssr"));
    return F0 } },
  { id: "scout", sec: "GAME DAY", name: "Scout any game in one tap", title: "Scout any game in one tap", line: "Keys to the game, how each side scores, and the matchups that decide it.", async shots() {
    await go("/?asmember=1&ro=1"); await fbReady(); const F0 = [];
    await run(`navGo("col","H2H","games")`, 6000); F0.push(await frame("Every game this week", ".srcta, #empty"));
    await run(`(()=>{const b=[...document.querySelectorAll(".srcta")].find(b=>b.offsetParent);if(b)b.click()})()`, 8000); F0.push(await frame("The scout report: keys, matchups and the pick", "#md .sect, #md h2"));
    return F0 } },
  { id: "map", sec: "PLAYERS AND TEAMS", name: "Hometown maps", title: "See where every player comes from", line: "Hometowns on a map for the NFL, the NBA and every college roster — hotbeds and all.", async shots() {
    await go("/from.html"); await p.waitForTimeout(7000); const F0 = [];
    F0.push(await frame("Every active NFL player by hometown", "canvas, svg"));
    await p.evaluate(() => { const c = document.getElementById("hot"); if (c) c.scrollIntoView({ block: "center" }) }).catch(() => { }); F0.push(await frame("Hotbeds: the towns that turn out the most", "#hot li"));
    return F0 } },
  { id: "busters", sec: "MORE", name: "Data Busters", title: "The studies behind the numbers", line: "Hundreds of experiments on what really wins — what held up and what got busted.", async shots() {
    await go("/studies/"); await p.waitForTimeout(6000); const F0 = [];
    F0.push(await frame("Data Busters: every study, held up or busted", "h1, h2"));
    return F0 } },
  { id: "hoops", site: "mycbbbigboard.com", sec: "MORE", name: "Basketball too", title: "Basketball too — NBA and college", line: "Scout reports, rotations and the March picture, the same way as football.", async shots() {
    await go("/cbb/?asmember=1&ro=1"); await p.waitForTimeout(9000); const F0 = [];
    F0.push(await frame("BBall: tonight's games and what to watch", ".srcta, #panel"));
    await p.evaluate(() => { const b = [...document.querySelectorAll(".srcta")].find(b => b.offsetParent); if (b) b.click() }).catch(() => { }); await p.waitForTimeout(8000);
    F0.push(await frame("A basketball scout report", "#md .sect, #md h2, .sect"));
    return F0 } },
  /* ---------- Jan 1, 2027: the eighteen new ones ---------- */
  { id: "watching", sec: "YOUR BOARD", name: "Watching: your players, one page", title: "Every player you follow, on one page", line: "Their last game, their next one, who's hurt and who's playing right now.", async shots() {
    await go("/?asmember=1&ro=1"); await fbReady(); const F0 = []; await run(WATCHED, 800);
    await run(`navGo("pro","REPORT","watch")`, 7000); F0.push(await frame("Who's hurt, who's next and who's playing now"));
    await run(`window.scrollBy(0,620)`, 900); F0.push(await frame("Everybody you follow, pro and college"));
    await run(`(()=>{const b=[...document.querySelectorAll("button")].find(b=>/New alert/.test(b.textContent)&&b.offsetParent);if(b){b.scrollIntoView({block:"center"});b.setAttribute("data-cap","1")}})()`, 800); F0.push(await frame("Set an alert and we'll tell you", "[data-cap='1']"));
    return F0 } },
  { id: "digest", sec: "YOUR BOARD", name: "The Daily Digest", title: "Wake up to your players' news", line: "One line a player: who practiced, who moved up, who's out.", async shots() {
    await go("/?asmember=1&ro=1"); await fbReady(); const F0 = []; await run(WATCHED, 800);
    await run(`watchDigest();0`, 8000); F0.push(await frame("Your morning, on one page")); await run(`(()=>{for(const e of [document.getElementById("md"),document.getElementById("ov"),document.scrollingElement])if(e){const t=e.scrollTop;e.scrollTop=t+620;if(e.scrollTop>t)break}})()`, 800); F0.push(await frame("The rest of your list, a line each"));
    return F0 } },
  { id: "field", sec: "GAME DAY", name: "Field view: the game drawn live", title: "Watch the game drawn live", line: "Every play on the field as it happens, with the drive, the down and the chance to score.", async shots() {
    const id = await lastGame("football/nfl"); if (!id) throw new Error("no finished NFL game in ten days"); await go("/?asmember=1&ro=1"); await fbReady(); const F0 = [];
    await run(`fvReplayGo(${JSON.stringify(id)})`, 9000); await ready(() => !!document.querySelector(".fv .fvwrap svg, .fv .fvwrap canvas")); F0.push(await move("Each play drawn where it happened", ".fv .fvwrap", 4200));
    await p.waitForTimeout(5000); F0.push(await move("The drive builds, play by play", null, 4200)); await p.waitForTimeout(5000); F0.push(await frame("Missed it? Play the whole game back", ".fv .fvrp:not([hidden])"));
    return F0 } },
  { id: "court", site: "mycbbbigboard.com", sec: "GAME DAY", name: "Court view: every shot, live", title: "See every shot go up", line: "NBA and college games drawn live: who shot it, from where, and whether it went in.", async shots() {
    const id = await lastGame("basketball/nba"); if (!id) throw new Error("no finished NBA game in ten days"); await go("/cbb/?asmember=1&ro=1"); await p.waitForTimeout(8000); const F0 = [];
    await run(`(async()=>{go("NCOURT");for(let i=0;i<80&&!(window.CV&&CV.replayGame&&document.querySelector(".cv"));i++)await new Promise(r=>setTimeout(r,100));if(window.CV&&CV.replayGame)CV.replayGame("nba-${id}")})()`, 9000);
    F0.push(await move("Every shot, from the spot he took it", ".cv .cvt svg, .cv svg, .cv canvas", 4200)); await p.waitForTimeout(5000); F0.push(await move("The chart fills in as they play", null, 4200)); await p.waitForTimeout(4000); F0.push(await frame("Play any finished game back", ".cv [data-rpat], .cv .cvrl"));
    return F0 } },
  { id: "rooting", sec: "GAME DAY", name: "Rooting guide", title: "Who to root for this week", line: "Pick your team and see which other games help them, and how much.", async shots() {
    await go("/?asmember=1&ro=1"); await fbReady(); const F0 = []; await run(`navGo("pro","REPORT","root")`, 5000); 
    await run(`(async()=>{const s0=document.getElementById("rootSel");if(!s0)return;const V=["Bills","Chiefs","Cowboys","Packers","Lions","Ravens","Texans","Steelers"].map(n=>[...s0.options].find(o=>o.textContent.includes(n))).filter(Boolean).map(o=>o.value);let best=["",-1];const pick=async v=>{const s=document.getElementById("rootSel");s.value=v;s.dispatchEvent(new Event("change",{bubbles:true}));let t="";for(let i=0;i<24;i++){await new Promise(r=>setTimeout(r,500));const x=document.getElementById("rootOut").innerText;if(x&&x===t&&!/Loading|Working/.test(x))break;t=x}return document.getElementById("rootOut").innerText.length};
      for(const v of V){const n=await pick(v);if(n>best[1])best=[v,n]}const g=Storage.prototype.getItem;Storage.prototype.getItem=function(k){return k==="cfbFav"?JSON.stringify({p:best[0]}):g.call(this,k)};renderRepRoot()})()`, 9000); F0.push(await frame("Pick your team and see its chances", ".wp-hero")); await run(`window.scrollBy(0,150)`, 600); F0.push(await frame("Who you need to win, game by game"));
    return F0 } },
  { id: "card", sec: "LINES", name: "Your card, graded", title: "Keep your picks. We'll keep score.", line: "Tap a line to save it. It's graded when the game ends, and your record adds up.", async shots() {
    await go("/?asmember=1&ro=1"); await fbReady(); const F0 = []; await run(`navGo("pro","LINES","week")`, 8000); let lg = "pro"; if (!(await p.evaluate(() => [...document.querySelectorAll("[data-ln]")].some(b => b.offsetParent)).catch(() => false))) { lg = "col"; await run(`navGo("col","LINES","week")`, 8000) }
    if (!(await p.evaluate(() => [...document.querySelectorAll("[data-ln]")].some(b => b.offsetParent)).catch(() => false))) throw new Error("no lines up right now"); F0.push(await frame("Tap any line to add it to your card", "[data-ln]")); await run(`(async()=>{for(let i=0;i<4;i++){const G=[...document.querySelectorAll(".lng")].filter(g=>g.offsetParent&&!g.dataset.capd&&g.querySelector("[data-ln]"));if(!G.length)break;const g=G[0];g.dataset.capd=1;const B=[...g.querySelectorAll("[data-ln]")].filter(b=>b.offsetParent);const b=B[i%B.length];if(b)b.click();await new Promise(r=>setTimeout(r,500))}})()`, 3000);
    await run(`navGo("${lg}","LINES","card")`, 6000); F0.push(await frame("Your picks, and your record as they finish", ".lncard, .lng, #empty"));
    return F0 } },
  { id: "angles", sec: "LINES", name: "Angles and trends", title: "The spots worth a second look", line: "Each week's games that fit a pattern with a record behind it, and every trend you can sort.", async shots() {
    await go("/?asmember=1&ro=1"); await fbReady(); const F0 = []; await run(`navGo("pro","LINES","angles")`, 7000); F0.push(await frame("This week's angles, with their record", "#empty .card, #empty"));
    await run(`navGo("pro","LINES","trends")`, 7000); F0.push(await frame("Trends: who beats the number")); return F0 } },
  { id: "planner", sec: "FANTASY", name: "Playoff planner", title: "Plan your fantasy playoffs early", line: "Your roster against every defense it'll see in the weeks that count.", async shots() {
    await go("/?asmember=1&ro=1"); await fbReady(); const F0 = []; await madeLeague(); await run(`navGo("pro","FANTASY","plan")`, 14000); if (!(await p.evaluate(() => !!document.querySelector("#fpOut table")).catch(() => false))) throw new Error("the planner's table didn't draw");
    F0.push(await frame("Your league's playoff odds")); await run(`(()=>{const e=[...document.querySelectorAll("#fpOut *")].find(x=>x.children.length<2&&/^Your players/.test(x.textContent.trim()));if(e)window.scrollBy(0,e.getBoundingClientRect().top-70)})()`, 1000); F0.push(await frame("Your men, week by week: green is easier")); await p.unroute(/api\.sleeper\.app/); return F0 } },
  { id: "legacy", sec: "PLAYERS AND TEAMS", name: "LegacyScore", title: "Where does he rank all time?", line: "One score for a whole career: numbers, awards, rings and his years on top.", async shots() {
    await go("/?asmember=1&ro=1"); await fbReady(); const F0 = []; await run(`navGo("pro","PLAYERS","legacy")`, 7000); F0.push(await frame("Every career since 1999, one score", "#tb tr, #tbl tbody tr"));
    await run(`legProfile(document.querySelector("#tb .lgnm").closest("tr").dataset.id)`, 9000); F0.push(await frame("Tap a man for his whole career")); return F0 } },
  { id: "office", sec: "PLAYERS AND TEAMS", name: "Front office", title: "Every coach and GM, graded", line: "Who's winning more than he should, who's drafting well, and who's on the clock.", async shots() {
    await go("/?asmember=1&ro=1"); await fbReady(); const F0 = []; await run(`navGo("pro","TEAMS","fo")`, 7000); F0.push(await frame("All 32 head coaches, ranked", "#tb tr, #tbl tbody tr"));
    await run(`(()=>{const b=[...document.querySelectorAll("button,a,[role=tab]")].find(b=>b.textContent.trim()==="GMs"&&b.offsetParent);if(b)b.click()})()`, 6000); F0.push(await frame("And the men who built the rosters", "#tb tr, #tbl tbody tr")); return F0 } },
  { id: "coaches", sec: "PLAYERS AND TEAMS", name: "Coaches", title: "Know the coach before the game", line: "Every college head coach: his record, his recruiting and who he sends to the pros.", async shots() {
    await go("/?asmember=1&ro=1"); await fbReady(); const F0 = []; await run(`navGo("col","TEAMS","coaches")`, 3000); if (!(await ready(() => document.querySelectorAll("#tb tr").length > 20 && /Coach/i.test(document.querySelector("#tbl thead,#tbl").textContent)))) throw new Error("the coaches didn't load"); await p.waitForTimeout(2500); F0.push(await frame("Every head coach, ranked", "#tb tr, #tbl tbody tr"));
    await click("#tb tr .nm, #tbl tbody tr .nm, #tbl tbody tr a", 7000); F0.push(await frame("His whole story, on one page")); return F0 } },
  { id: "boardsays", sec: "GAMES TO PLAY", name: "The Board Says…", title: "Name what's on the board", line: "Three rounds against the clock. Three misses and you're done.", async shots() {
    await go("/?asmember=1&ro=1"); await fbReady(); const F0 = []; await run(`scoutTools("bsays",1);0`, 5000); F0.push(await frame("Pick college or NFL")); await run(`(()=>{const b=[...document.querySelectorAll("button")].find(b=>/^NFL/.test(b.textContent.trim())&&/boards/.test(b.textContent)&&b.offsetParent);if(b)b.click()})()`, 4500); F0.push(await frame("Name them before the clock runs out")); return F0 } },
  { id: "lockin", sec: "GAMES TO PLAY", name: "Lock It In", title: "Twelve questions to the top", line: "Each one is harder than the last. Three lifelines, and you can walk away.", async shots() {
    await go("/?asmember=1&ro=1"); await fbReady(); const F0 = []; await run(`scoutTools("trivia",1);0`, 5000); F0.push(await frame("Twelve questions, three lifelines")); await run(`(()=>{const b=[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="Play"&&b.offsetParent);if(b)b.click()})()`, 4000); await ready(() => !/Building your questions/.test(document.body.innerText)); await p.waitForTimeout(2500); F0.push(await move("Lock in your answer", null, 3000)); return F0 } },
  { id: "defense", sec: "GAMES TO PLAY", name: "Call the defense", title: "You call the coverage", line: "You're the coordinator: pick the coverage and the pressure, then get the stop.", async shots() {
    await go("/?asmember=1&ro=1"); await fbReady(); const F0 = []; await run(`scoutTools("def",1);0`, 5000); F0.push(await frame("You're the defensive coordinator")); await run(`(()=>{const b=[...document.querySelectorAll("button")].find(b=>/Play$/.test(b.textContent.trim())&&b.offsetParent);if(b)b.click()})()`, 7000); F0.push(await frame("Read the offense, then pick your call")); const cd = await p.evaluate(() => { const e = [...document.querySelectorAll("*")].filter(x => x.offsetParent && x.children.length < 9 && /^(Cover|Fire zone|Man|Quarters|Tampa)/.test(x.textContent.trim()) && getComputedStyle(x).cursor === "pointer").sort((a, b) => b.textContent.length - a.textContent.length)[0]; if (e) { e.click(); return e.textContent.slice(0, 40) } return "" }).catch(() => "");
    await p.waitForTimeout(1500); await run(`(()=>{const b=[...document.querySelectorAll("button")].find(b=>/We.re set/.test(b.textContent)&&b.offsetParent);if(b)b.click()})()`, 300); for (let i = 0; i < 24; i++) { if (await p.evaluate(() => { const b = [...document.querySelectorAll("button")].find(b => /^Stay in it/.test(b.textContent.trim()) && b.offsetParent); if (b) b.click(); return !!b }).catch(() => false)) break; await p.waitForTimeout(250) } await p.waitForTimeout(2300); F0.push(await move("Then watch it play out", null, 5200)); return F0 } },
  { id: "mock", sec: "GAMES TO PLAY", name: "Mock draft", title: "You're on the clock", line: "Draft for one team or all 32, against teams picking by their needs.", async shots() {
    await go("/?asmember=1&ro=1"); await fbReady(); const F0 = []; await run(`scoutTools("mock",1);0`, 3000); await ready(() => [...document.querySelectorAll("#md button")].some(b => /Raiders|Giants/.test(b.textContent))); F0.push(await frame("Pick your team"));
    await run(`(()=>{const B=[...document.querySelectorAll("#md button")];const t=B.find(b=>/Giants/.test(b.textContent))||B.find(b=>/Raiders/.test(b.textContent));if(t)t.click()})()`, 1200); await run(`(()=>{const b=[...document.querySelectorAll("#md button")].find(b=>/^(▶ )?(Start|Draft|Begin|Go)/i.test(b.textContent.trim())&&b.offsetParent);if(b)b.click()})()`, 9000); F0.push(await frame("Every team drafts for its needs")); return F0 } },
  { id: "playbook", sec: "MORE", name: "The playbook", title: "Every play, drawn step by step", line: "Football and basketball: what it is, when to call it and what beats it.", async shots() {
    await go("/playbook/?asmember=1"); await p.waitForTimeout(5000); const F0 = [await frame("Open the book")]; await run(`location.hash="#/f"`, 5000); F0.push(await frame("Football and basketball, every play"));
    await run(`location.hash="#/f/mesh"`, 6000); F0.push((await click("[data-du]", 1500), await move("Watch it drawn up, a line at a time", null, 4300))); return F0 } },
  { id: "atlas", sec: "MORE", name: "Tailgate Atlas", title: "Plan the road trip around the games", line: "Tell it where you start and it finds the games, the food and the stops on the way.", async shots() {
    await go("/atlas/?asmember=1"); await p.waitForTimeout(6000); const F0 = [await frame("Where you start, and when", "#ends")]; for (const [b, t] of [["#a", "Nashville, TN"], ["#b", "Chicago, IL"]]) { await p.fill(b, t); await p.waitForTimeout(1800); await p.press(b, "Enter"); await p.waitForTimeout(900) }
    await click("#go", 18000); if (await p.evaluate(() => !document.querySelector("#out .tp, #out .tl")).catch(() => true)) throw new Error("the trip didn't draw"); F0.push(await frame("Your trip, game by game")); await run(`window.scrollBy(0,700)`, 1200); F0.push(await frame("Food and sights along the way")); return F0 } },
  { id: "baseball", site: "bsballinone.com", sec: "MORE", name: "Baseball too", title: "Baseball, all in one", line: "Every player and club since the start, today's games and the ballparks drawn.", async shots() {
    await go("/baseball/?ro=1"); await p.waitForTimeout(9000); const F0 = []; if (await p.evaluate(() => /aren't on the site yet|Coming soon/.test(document.body.innerText)).catch(() => true)) throw new Error("baseball's files didn't load"); F0.push(await frame("Home: today's games and who's hot"));
    await run(`location.hash="#/pk"`, 6000); F0.push(await frame("The ballparks, drawn to scale")); return F0 } },
];
/* the list in the order the page and the studio show it */
const SECS = ["YOUR BOARD", "GAME DAY", "LINES", "FANTASY", "PLAYERS AND TEAMS", "GAMES TO PLAY", "MORE"]; CAPS.sort((a, b) => SECS.indexOf(a.sec) - SECS.indexOf(b.sec));
let was = null; for (let i = 0; i < 3 && !DRY && !(was && Array.isArray(was.caps) && was.caps.length); i++) { if (i) await new Promise(r => setTimeout(r, 5000)); was = await fetch(F + "/api/pack/p2000_caps", { headers: { Authorization: "Bearer " + ss.token, "x-site-check": "1" } }).then(r => r.ok ? r.json() : null).catch(() => null) }
/* without the list that's there now, a feature that comes back short would fall off it: stop before anything is saved */
if (!DRY && !(was && Array.isArray(was.caps) && was.caps.length)) { console.log("couldn't read the list that's on the site now: nothing saved"); await browser.close(); process.exit(1) }
const old = Object.fromEntries(((was && was.caps) || []).map(c => [c.id, c]));
const out = [], put = (name, body) => DRY ? (fs.writeFileSync(`${DIR}/${name}.json`, body), { status: "trial, not saved" }) : fetch(F + `/api/pack/${name}`, { method: "PUT", headers: HR, body });
for (const C of CAPS) { const row = (n, mv) => ({ id: C.id, sec: C.sec, name: C.name, title: C.title, line: C.line, ...(C.site ? { site: C.site } : {}), n, ...(mv ? { mv: 1 } : {}) }), keep = why => { console.log(`cap ${C.id}: ${why}${old[C.id] ? ", its old pictures stay" : ", left off the list"}`); if (old[C.id]) out.push(row(old[C.id].n, old[C.id].mv)) };
  if (ONLY.length && !ONLY.includes(C.id)) { if (old[C.id]) out.push(row(old[C.id].n, old[C.id].mv)); continue }
  let fr = [], bad = ""; try { fr = await C.shots() } catch (e) { bad = String(e.message).slice(0, 120); errs.push(C.id + ": " + bad) }
  fr = fr.filter(Boolean); if (DRY) fr.forEach((f, i) => fs.writeFileSync(`${DIR}/cap-${C.id}-${i + 1}.jpg`, Buffer.from(f.img.split(",")[1], "base64")));
  /* the same picture twice means a tap did nothing: the second is dropped */
  fr = fr.filter((f, i) => !i || f.mv || f.img !== fr[i - 1].img); if (bad || !fr.length) { keep(bad || "no pictures"); continue }
  const body = JSON.stringify({ id: C.id, title: C.title, line: C.line, frames: fr.map(f => ({ cap: f.cap, img: f.img, ...(f.mv ? { mv: f.mv } : {}) })), at: Date.now() }), r = await put(`p2000_cap-${C.id}`, body);
  console.log(`cap ${C.id}: ${fr.length} pictures, ${fr.filter(f => f.ring).length} ringed, ${fr.filter(f => f.mv).length} moving, ${(body.length / 1024).toFixed(0)} KB, ${r.status}`);
  if (!DRY && !r.ok) { keep("the save failed"); continue } out.push(row(fr.length, fr.some(f => f.mv))) }
const r = await put("p2000_caps", JSON.stringify({ at: Date.now(), caps: out })); console.log(`the list: ${out.length} of ${CAPS.length}, ${r.status}`);
/* sample posts: the post studio's "What the site can do" post for each one (wide for X, square for Instagram), drawn by the studio itself in the
   Lab (the probe can open /lab/), saved as p2000_cap-samples for the capabilities page */
if (!DRY && !ONLY.length) try { const SP = { "college-pros": "cfb", bigboard: "cfb", dynasty: "nfl", startsit: "nfl", scout: "cfb", map: "nfl", busters: "cfb", hoops: "nba" }, samples = [];
  await go("/lab/?studio&cap=" + (out[0] && out[0].id || "")); await ready(() => window.STUDIO && window.STUDIO.state && window.STUDIO.state.type === "caps" && window.STUDIO.state.L.length > 0);
  for (const c of out.filter(x => SP[x.id])) { for (const size of ["w", "s"]) { const img = await p.evaluate(async ([id, sp, size]) => { const S = window.STUDIO, ST = S.state, T = S.TYPES.find(t => t.id === "caps"), M = ST.L.find(x => x.id === id); if (!M) return null;
      ST.sport = sp; ST.capM = ""; ST.F = T.fill(M); ST.capI = id === "college-pros" ? 0 : 1; await T.ready(ST.F); const cv = document.createElement("canvas"); S.render(cv, size); await new Promise(r => setTimeout(r, 300)); S.render(cv, size); return cv.toDataURL("image/jpeg", .82) }, [c.id, SP[c.id] || "nfl", size]).catch(e => { errs.push("sample " + c.id + ": " + String(e.message).slice(0, 100)); return null });
      if (img) samples.push({ id: c.id, size, img }) } }
  const body = JSON.stringify({ at: Date.now(), samples }); const r = await fetch(F + "/api/pack/p2000_cap-samples", { method: "PUT", headers: { Authorization: "Bearer " + JOB, "Content-Type": "application/json" }, body }); console.log(`samples PUT ${r.status}: ${samples.length} posts, ${(body.length / 1024).toFixed(0)} KB`) } catch (e) { errs.push("samples: " + String(e.message).slice(0, 120)) }
console.log("saves the browser tried, all stopped: " + (STOPPED.length ? JSON.stringify([...new Set(STOPPED)]) : "none")); console.log("errors: " + JSON.stringify(errs.slice(0, 20)));
await browser.close();
