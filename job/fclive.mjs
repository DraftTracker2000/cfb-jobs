/* The live-game check (FC-5, Dec 22; yes'd 10:57 am that day): once a week for each sport, one live game's card on the site beside ESPN's own
   numbers for the same game. Two browser pages (a computer and a phone) hold Field view or Court view open; every second or so the card's state is
   written down, every 15 seconds ESPN's. At the end: where the two disagreed and for how long (score, period, and in football the down, the spot,
   who has the ball and the timeouts), plays ESPN has and the card doesn't (and the other way), and how long after a play happened the card had it.
   It only reads. Football's plays come through the site's own shared copies: at most two CollegeFootballData calls a minute in a college game.
   env: SITE_URL, JOB_TOKEN; LG = col | nfl | nba | cbb; GAME = an ESPN game id or a team's letters (none: the pick below); MINS (default 25). */
import { mkdirSync, writeFileSync } from "node:fs";
const E = process.env, SITE = (E.SITE_URL || "https://mycfbbigboard.com").replace(/\/+$/, ""), JOB = E.JOB_TOKEN || "", LG = E.LG || "nba", WANT = String(E.GAME || "").toLowerCase(), MINS = Math.min(50, +E.MINS || 25), OUT = E.OUT_DIR || "fclive";
const FB = LG === "col" || LG === "nfl", PATH = { col: "football/college-football", nfl: "football/nfl", nba: "basketball/nba", cbb: "basketball/mens-college-basketball" }[LG];
const API = E.ESPN || "https://site.api.espn.com/apis/site/v2/sports/", W = ms => new Promise(r => setTimeout(r, ms)), now = () => Date.now();
const get = async (u, o) => { for (let i = 0; i < 3; i++) { try { const r = await fetch(u, o); if (r.ok) return await r.json() } catch (e) { } await W(1500) } return null };
const clock = ms => new Date(ms).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", second: "2-digit" });

/* ── ESPN's side ── */
export function espnRow(ev) { const c = (ev.competitions || [])[0] || {}, side = k => (c.competitors || []).find(t => t.homeAway === k) || {}, A = side("away"), H = side("home"), s = c.situation || {}, st = ev.status || c.status || {}, n = v => v == null || v === "" ? null : +v;
  const spot = /(\d+)\s*$/.exec(s.possessionText || ""), id = t => String((t.team && t.team.id) || t.id || "");
  return { id: String(ev.id), away: (A.team || {}).abbreviation || "", home: (H.team || {}).abbreviation || "", names: [A, H].map(t => (t.team || {}).displayName || "").join(" at "), rank: Math.min(...[A, H].map(t => (t.curatedRank && t.curatedRank.current) || 99)), st: (st.type || {}).state || "", half: /half/i.test((st.type || {}).name || ""), q: +st.period || 0, clk: st.displayClock || "", as: n(A.score), hs: n(H.score),
    ball: s.possession ? (String(s.possession) === id(A) ? "away" : String(s.possession) === id(H) ? "home" : "") : "", dn: +s.down > 0 ? +s.down : 0, ds: +s.distance || 0, yd: spot ? +spot[1] : null, to: s.awayTimeouts == null ? null : [+s.awayTimeouts, +s.homeTimeouts], last: String((s.lastPlay || {}).id || "") } }
/* the game: one named, else one that is on and not in its last minutes, a ranked team first, then the least played; else one about to start */
export function pickGame(rows, want) { if (want) return rows.find(r => r.id === want || r.away.toLowerCase() === want || r.home.toLowerCase() === want || r.names.toLowerCase().includes(want)) || null;
  const by = (a, b) => a.rank - b.rank || a.q - b.q, all = rows.filter(r => r.st === "in"), on = all.filter(r => r.q <= (LG === "cbb" ? 1 : 3)).sort(by); return on[0] || all.sort((a, b) => a.q - b.q || a.rank - b.rank)[0] || null }
export const planOf = (s, fb) => { const o = []; for (const d of (fb ? [...((s.drives || {}).previous || []), (s.drives || {}).current].filter(Boolean) : [s])) for (const p of d.plays || []) o.push({ id: String(p.id), t: Date.parse(p.wallclock || "") || 0, tx: String(p.text || "").slice(0, 110), q: (p.period || {}).number || 0, c: (p.clock || {}).displayValue || "" }); const m = new Map(); for (const p of o) m.set(p.id, p); return [...m.values()] };

/* ── the comparison: a thing the card says that ESPN never said within two minutes before or half a minute after, held for 30 seconds or more ── */
export function compare(card, espn, val, eq, hold = 30e3) { const out = []; let run = null; const end = () => { if (run && run.to - run.from >= hold) out.push(run); run = null };
  for (const [t, c] of card) { const v = val(c); if (v == null) { end(); continue } const near = espn.filter(e => e[0] >= t - 120e3 && e[0] <= t + 30e3).map(e => val(e[1])).filter(x => x != null); if (!near.length || near.some(x => eq(x, v))) { end(); continue }
    const s = JSON.stringify(v), e = JSON.stringify(near[near.length - 1]); if (run && run.card === s) { run.to = t; run.espn = e } else { end(); run = { from: t, to: t, card: s, espn: e } } } end(); return out }
export const med = a => { a = a.filter(x => isFinite(x)).sort((x, y) => x - y); return a.length ? { n: a.length, middle: Math.round(a[a.length >> 1] / 1000), low: Math.round(a[Math.floor(a.length * .1)] / 1000), high: Math.round(a[Math.floor(a.length * .9)] / 1000) } : null };
export function verdict(card, espn, plays, seen, from, to, fb) { const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), R = {};
  R.score = compare(card, espn, x => x.as == null ? null : [x.as, x.hs], same); R.period = compare(card, espn, x => x.st === "in" && x.q ? x.q : null, same, 60e3);
  const on = x => x.st === "in" && !x.half && !/^0?0?:?00?(:00)?$/.test(x.clk || "");   /* not at a break between halves or quarters */
  if (fb) { R.ball = compare(card, espn, x => on(x) && x.ball ? x.ball : null, same); R.down = compare(card, espn, x => on(x) && x.dn && x.yd != null ? [x.dn, x.ds, x.yd] : null, (a, b) => a[0] === b[0] && (Math.abs(a[1] - b[1]) <= 1 || b[1] === 0 && Math.abs(a[1] - a[2]) <= 1) && Math.abs(a[2] - b[2]) <= 1)   /* (Dec 25) the card's "& goal" is a 0; ESPN writes the yards left to the goal line */; R.timeouts = compare(card, espn, x => on(x) && x.to ? x.to : null, same, 60e3) }
  const last = new Set(card.length ? card[card.length - 1][1].ids : []), E1 = new Set(plays.map(p => p.id)), old = plays.filter(p => p.t && p.t < to - 180e3); R.missing = old.filter(p => !last.has(p.id)).map(p => [p.q, p.c, p.tx]); R.extra = [...last].filter(i => i && !E1.has(i)).length;
  R.delay = med(plays.filter(p => p.t > from && seen[p.id]).map(p => seen[p.id] - p.t)); return R }

/* ── the site's side ── */
const STATE = ([lg, id]) => { const n = v => v == null ? null : +v;
  if (lg === "col" || lg === "nfl") { const g = window.FV && FV.gc && FV.gc.gm[(lg === "col" ? "c" : "") + id]; if (!g || !g.sb) return null; const b = g.sb, m = /^(\d)\w\w & (\d+|Goal) at (?:[A-Z&]+ )?(\d+)/i.exec(b[10] || "");
    return { as: n(b[3]), hs: n(b[4]), st: b[5], half: /half/i.test(b[8] || ""), q: +b[6] || 0, clk: b[7], ball: b[9] ? (b[9] === b[1] ? "away" : b[9] === b[2] ? "home" : "") : "", dn: m ? +m[1] : 0, ds: m ? +m[2] || 0 : 0, yd: m ? +m[3] : null, to: b[17] == null ? null : [n(b[18]), n(b[17])], ids: (g.P || []).map(p => String(p.id)) } }
  const g = window.CV && CV._ && CV._.GM[lg + "-" + id]; if (!g) return null; return { as: n(g.as), hs: n(g.hs), st: g.st, q: +g.q || 0, clk: "", ids: g.pl.map(p => String(p.id)) } };

export async function main() {
  if (!JOB) throw new Error("JOB_TOKEN missing"); mkdirSync(OUT, { recursive: true });
  /* (Dec 23) every Division I or FBS game: without a group ESPN's college lists leave most out, and on Dec 22 the check said "no game on" with BYU, Saint Mary's, Utah and Valparaiso playing */
  const BOARD = API + PATH + "/scoreboard" + ({ cbb: "?groups=50&limit=400", col: "?groups=80&limit=200" }[LG] || ""), read = async () => ((await get(BOARD)) || {}).events || [];
  let g = null, had = []; for (let i = 0; i < (WANT ? 1 : 4) && !g; i++) { if (i) await W(+E.WAIT || 300e3); had = (await read()).map(espnRow); g = pickGame(had, WANT) }
  if (!g) { const n = k => had.filter(r => r.st === k).length; console.log(`live check ${LG}: no game on to watch (ESPN's list: ${had.length} games, ${n("in")} on, ${n("pre")} to come, ${n("post")} over)`); return }
  const s = await get(SITE + "/api/job/session", { method: "POST", headers: { Authorization: "Bearer " + JOB, "Content-Type": "application/json" }, body: JSON.stringify({ who: "probe" }) }); if (!s || !s.token) throw new Error("no sign-in");
  console.log(`live check ${LG}: ${g.names} (${g.id}), ${MINS} minutes from ${clock(now())} ET`);
  const { chromium } = await import("playwright"), b = await chromium.launch(), errs = [], P = {}, card = { computer: [], phone: [] }, espn = [], seen = {}, from = now();
  const key = { col: "cfbFieldViewCol", nfl: "cfbFieldView" }[LG] || "cbbCourtView", pick = LG === "col" ? "c" + g.id : LG === "nfl" ? g.id : LG + "-" + g.id, day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(now() - 5 * 36e5));
  try {
    for (const k of ["computer", "phone"]) { const cx = await b.newContext(k === "phone" ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } }), p = P[k] = await cx.newPage(); p.on("pageerror", e => errs.push(`${k}: ${String(e.message).slice(0, 140)}`));
      await p.goto(SITE + "/404"); await p.evaluate(([t, fb, key, L]) => { localStorage.setItem("cfbTok", t); localStorage.setItem((fb ? "" : "bb~") + key, JSON.stringify(L)) }, [s.token, FB, key, { picks: [pick], v2: 1, plw: "fit", flash: 0, smart: 0, wait: {}, fin: {}, day }]);
      await p.goto(SITE + (FB ? `/#/${LG === "col" ? "col" : "pro"}/h2h/field` : "/cbb/#CCOURT"), { waitUntil: "domcontentloaded", timeout: 120000 }); await p.waitForFunction(fb => typeof (fb ? window.navGo : window.go) === "function", FB, { timeout: 120000 });
      await p.evaluate(([fb, lg]) => { fb ? navGo(lg === "col" ? "col" : "pro", "H2H", "field") : go("CCOURT") }, [FB, LG]); await W(5000);
      if (k === "phone") await p.evaluate(() => { const t = [...document.querySelectorAll(".fvt,.cvt")].find(t => t.offsetWidth > 40); if (t) (t.querySelector(".fvh,.cvsc,.cvbug") || t).click() }) }
    const end = now() + MINS * 60e3; let next = 0, was = {}, miss = 0;
    while (now() < end) { if (now() >= next) { next = now() + 15e3; const at = now(), ev = (await read()).find(e => String(e.id) === g.id); if (ev) { const r = espnRow(ev); espn.push([at, r]); if (r.st === "post") break } }
      for (const k in P) { const v = await P[k].evaluate(STATE, [LG, g.id]).catch(() => null), t = now(); if (!v) { miss++; continue } if (k === "computer") for (const i of v.ids) if (!seen[i]) seen[i] = t; const j = JSON.stringify(v); if (j !== was[k] || t - (card[k].slice(-1)[0] || [0])[0] > 10e3) { was[k] = j; card[k].push([t, v]) } } await W(800) }
    for (const k in P) { await P[k].evaluate(() => { const b = [...document.querySelectorAll("button")].find(b => /^(Got it|Not now|Close)$/.test(b.textContent.trim()) && b.getClientRects().length); if (b) b.click() }).catch(() => { }); await W(500); await P[k].screenshot({ path: `${OUT}/${LG}-${k}.jpg`, type: "jpeg", quality: 70 }).catch(() => { }) }
    const to = now(), sum = await get(`${API}${PATH}/summary?event=${g.id}`), plays = sum ? planOf(sum, FB) : [], lines = [], R = {}; let bad = 0;
    for (const k of ["computer", "phone"]) { const r = R[k] = verdict(card[k], espn, plays, seen, from + 30e3, to, FB); if (!card[k].length) { bad++; lines.push(`${k}: the card never showed the game`); continue }
      for (const w of ["score", "period", "ball", "down", "timeouts"]) for (const x of r[w] || []) { bad++; lines.push(`${k} · ${w}: ${clock(x.from)} to ${clock(x.to)} (${Math.round((x.to - x.from) / 1000)} s) card ${x.card}, ESPN ${x.espn}`) }
      if (r.missing.length) { bad++; lines.push(`${k} · ${r.missing.length} plays ESPN has and the card doesn't: ${r.missing.slice(0, 6).map(p => `Q${p[0]} ${p[1]} ${p[2]}`).join(" | ")}`) } if (r.extra) lines.push(`${k} · ${r.extra} rows on the card ESPN doesn't have`) }
    for (const e of [...new Set(errs)].slice(0, 5)) { bad++; lines.push("page error · " + e) }
    const d = R.computer.delay, msg = `${LG} · ${g.names} · ${espn.length} ESPN reads, ${plays.length} plays · ${bad ? bad + " to look at" : "nothing disagreed"}${d ? ` · a play is on the card ${d.middle} s after it happens (middle of ${d.n}; ${d.low} to ${d.high})` : ""}`;
    lines.forEach(l => console.log("  " + l)); console.log("live check " + msg);
    writeFileSync(`${OUT}/${LG}.json`, JSON.stringify({ game: g, from, to, msg, lines, result: R, espn, plays, card: Object.fromEntries(Object.entries(card).map(([k, L]) => [k, L.map(([t, v]) => [t, { ...v, ids: v.ids.length }])])), seen }));
    await fetch(SITE + "/api/job/report", { method: "POST", headers: { Authorization: "Bearer " + JOB, "Content-Type": "application/json" }, body: JSON.stringify({ kind: "fc-live-" + LG, ok: true, message: msg.slice(0, 1000), started: from }) }).catch(() => { });
  } finally { await b.close() } }
if (process.argv[1] && /fclive\.mjs$/.test(process.argv[1])) main().catch(e => { console.log("::error::live check: " + e.message); process.exitCode = 1 });
