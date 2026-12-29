/* The college basketball data job (Oct 9 — the owner: "scan everything the api pulls now and start seeing what you can build out from it").
   Pure Node, no browser: it reads CollegeBasketballData (CBBD) through the site's own door (/api/job/cbbd, so the key never leaves the
   Worker), builds the basketball board's files and uploads them as detail packs (the same storage the football side uses).

   Modes (MODE env):
     cbb         the everyday run: this season's players, teams, polls, portal, recruits, draft results, and any new games' shots.
                 Re-uses the history cache (p2000_cbb-hist), so a quiet day costs ~15 CBBD calls.
     cbbhistory  also rebuilds the history cache (every season's player stats, rosters, recruits and team ratings since 2008) and the
                 shot charts for every season with shot locations (2021 on) — the first run, or after a model change. ~600–900 calls.

   What it builds (packs, all gzipped JSON):
     p{S}_cbb-core     the board: every player from season S (and incoming freshmen in the off-season), with stats, the draft grade,
                       closest past profiles, and the comparison bands
     p{S}_cbb-careers  each board player's season-by-season lines (opened from a profile)
     p{S}_cbb-teams    every Division I team: ratings, record, poll rank, roster, recruiting class, portal moves, NBA picks
     p{Y}_cbb-shots    one season's shot chart: every player's and team's shots by zone (made/attempts), shot types, clutch
     p{S}_cbb-draft    the NBA draft since 2001 with each pick's college, and how the draft grade tested on held-out seasons
     p2000_cbb-hist    the history cache (job only)

   The draft grade (see buildModel): three logistic fits on every Division I player-season since 2012 — eventually drafted, first round,
   lottery — from per-40 production, efficiency, role, size, class, recruiting rank and team strength. It's trained on seasons whose
   outcome is known (three drafts later) and tested on later seasons it never saw; the test is published with the board. */
import { gzipSync, gunzipSync } from "node:zlib";
import { buildGames, ranges, etDay } from "./cbbgames.mjs";
import { buildNcaaRuns } from "./cbbncaa.mjs";
import { buildCombine } from "./cbbcombine.mjs";
import { buildNbaStats } from "./cbbnbastats.mjs";
import { buildPast, confTourneyIds, fixConfRecords } from "./cbbpast.mjs";
import { sameMen, homesOf, ASK_HOMES } from "./onemen.mjs";
import { awardPos } from "./cbbawardpos.mjs";
import { runPbp } from "./cbbpbp.mjs";
import { buildCoachX } from "./cbbcoachx.mjs";
import { buildOldDraft } from "./cbbolddraft.mjs";
import { NBA_COLLEGE, collegeOf } from "./nbacollege.mjs";
import { styleRow, wikiSchoolKey } from "./cbbcoach.mjs";
import { leagueGames } from "./cbbfix.mjs";
import { buildNba, buildNbaGames, refreshNbaOnCourt, beforeShot } from "./cbbnba.mjs";
import { buildNbaFront } from "./cbbfront.mjs";
import { fetchRosters, fetchSummary } from "./cbbespn.mjs";
import { guardWrites } from "./impossible.mjs";

let SITE = (process.env.SITE_URL || "").replace(/\/+$/, "");
let JOB = process.env.JOB_TOKEN || "";
let MODE = process.env.MODE || "cbb";
export function configure(o) { SITE = o.site; JOB = o.token; MODE = o.mode || MODE; CALLS = 0; SESS = null; SAVED.clear(); for (const k in INDEX) delete INDEX[k] }
const started = Date.now();
let CALLS = 0, LEFT0 = null, LEFT = null;
const log = (...a) => console.log("[cbb]", ...a);

/* ---------- talking to the site ---------- */
async function site(method, path, { body, raw, token = JOB, headers = {} } = {}) {
  for (let k = 0; ; k++) {
    try {
      const r = await fetch(SITE + path, { method, body: raw ? body : body && JSON.stringify(body), headers: { Authorization: "Bearer " + token, ...(body && !raw ? { "Content-Type": "application/json" } : {}), ...headers } });
      const t = await r.text(); let j = null; try { j = JSON.parse(t) } catch { }
      if (!r.ok) { if (r.status >= 500 && k < 3) throw new Error("retry " + r.status); throw Object.assign(new Error(`${method} ${path} → ${r.status} ${(j && j.message) || t.slice(0, 160)}`), { fatal: true }) }
      return j;
    } catch (e) { if (e.fatal || k >= 3) throw e; await sleep(2000 * (k + 1)) }
  }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
/* one CBBD call (counted). Big answers (a day of plays is up to ~30 MB) come straight through. */
/* finished seasons are fetched once (Oct 12 — the owner: "we should never be refreshing and running stats for things that never change again"):
   a call for a single season that's over (after its title game, Apr 10) — recent seasons only, drafts and recruiting excepted — is kept
   in p2000_cbb-fin after the first run and read from there after. Bump FIN_V to refetch. */
const FIN_V = 1; let FIN = null, FIN_NEW = 0;
const finKey = (path, params) => { const s = +(params.season ?? params.year), yr = new Date().getUTCFullYear();
  if (!s || /^\/(draft|recruiting|plays)/.test(path) || !(Date.now() > Date.UTC(s, 3, 10)) || s < yr - 2) return null;
  return path + "?" + Object.entries(params).filter(([, v]) => v != null).map(([k, v]) => k + "=" + v).sort().join("&") };
export async function finSave() { if (FIN && FIN_NEW) await putPack("p2000_cbb-fin", FIN) }
export async function cb(path, params = {}) {
  const fk = SITE && JOB ? finKey(path, params) : null;
  if (fk) { if (!FIN) { try { FIN = await getPack("p2000_cbb-fin") } catch { FIN = null } if (!FIN || FIN.v !== FIN_V) FIN = { v: FIN_V, c: {} } }
    if (FIN.c[fk]) return FIN.c[fk];
    const j = await cbLive(path, params); if (Array.isArray(j) ? j.length : j) { FIN.c[fk] = j; FIN_NEW++ } return j }
  return cbLive(path, params) }
async function cbLive(path, params = {}) {
  const q = new URLSearchParams({ path, ...Object.fromEntries(Object.entries(params).filter(([, v]) => v != null)) });
  for (let k = 0; ; k++) {
    try {
      CALLS++;
      const r = await fetch(`${SITE}/api/job/cbbd?${q}`, { headers: { Authorization: "Bearer " + JOB } });
      const left = r.headers.get("x-calllimit-remaining"); if (left) { LEFT = +left; if (LEFT0 == null) LEFT0 = LEFT + 1 }
      if (r.status === 404) return [];
      if (!r.ok) throw new Error(`CBBD ${path} → ${r.status} ${(await r.text()).slice(0, 160)}`);
      return await r.json();
    } catch (e) { if (k >= 3) throw e; await sleep(3000 * (k + 1)) }
  }
}
/* this season's pace from the counts, like the past seasons' (Dec 24): the source's own is off by more than 1.5 for 31 teams (South Alabama 56, by the counts 66). Its number only when there are no counts */
export const paceNow = ts => { const v = ts && ts.teamStats ? styleRow(ts)[2] : null, w = ts && ts.pace; return v != null ? v : w >= 50 && w <= 95 ? Math.round(10 * w) / 10 : null };
/* the share of its own misses a team gets back (Dec 24): the source's number is offensive rebounds over the team's own rebounds (Houston 35.5, really 43.0) */
export const orbOf = (u, o) => { const a = u && u.rebounds && u.rebounds.offensive, b = o && o.rebounds && o.rebounds.defensive; return a != null && b > 0 ? Math.round(1000 * a / (a + b)) / 10 : null };
/* CBBD's adjusted net rating isn't on one scale (Oct 11): against its own SRS the slope is 0.29 in 2014/2018/2023, 1.1 in 2020, 1.75–1.9
   from 2022, and in 2014 and 2023 it barely tracks results. adj: { season: { teamId: [net, conf] } }, srs: { season: { teamId: rating } }.
   Each season's net is divided by its slope against SRS and multiplied by 1.8 (the recent scale); a season where they correlate under 0.8
   takes SRS × 1.8 instead. Changes adj in place; returns what it did per season. */
export function fixAdjScale(adj, srs) { const note = {};
  for (const [y, M] of Object.entries(adj)) { const S = srs[y]; if (!S) continue; const P = Object.entries(M).filter(([id, v]) => v[0] != null && S[id] != null).map(([id, v]) => [v[0], S[id]]); if (P.length < 100) continue;
    const n = P.length, mx = P.reduce((a, p) => a + p[0], 0) / n, my = P.reduce((a, p) => a + p[1], 0) / n; let s = 0, sa = 0, sb = 0; for (const [a, b] of P) { s += (a - mx) * (b - my); sa += (a - mx) ** 2; sb += (b - my) ** 2 }
    const r = s / Math.sqrt(sa * sb), k = s / sb;
    if (r < 0.8) { for (const [id, v] of Object.entries(M)) v[0] = S[id] != null ? Math.round(S[id] * 18) / 10 : null; note[y] = `srs (r ${r.toFixed(2)})` }
    else if (Math.abs(k - 1.8) > 0.15) { for (const v of Object.values(M)) if (v[0] != null) v[0] = Math.round(v[0] / k * 18) / 10; note[y] = `rescaled ÷${k.toFixed(2)}` }
    /* a single team far off its own SRS (after rescaling, Old Dominion 2018 came out +67.7) takes SRS × 1.8 */
    let fixed = 0; for (const [id, v] of Object.entries(M)) if (v[0] != null && S[id] != null && Math.abs(v[0] - 1.8 * S[id]) > 15) { v[0] = Math.round(S[id] * 18) / 10; fixed++ }
    if (fixed) note[y] = (note[y] ? note[y] + ", " : "") + `${fixed} team${fixed === 1 ? "" : "s"} off SRS` }
  return note }
let SESS = null;
/* what this run has saved, by name (Dec 24): read back from here. The storage can go on giving the old file for a minute after a save, so a step reading what an earlier step had just saved could
   work from the old one, or save it back over the new one. Not when the server changed the save (a pick record keeps the picks already made) */
const SAVED = new Map();
export async function getPack(name) {
  if (SAVED.has(name)) { PACK_ST[name] = 200; return JSON.parse(gunzipSync(SAVED.get(name))) }
  /* its own service user (Oct 11): the basketball job runs beside the data job, and one sign-in revoked the other's session — a
     defense-chart build died at its first call (401 → signed out) while a basketball run was going */
  if (!SESS) SESS = (await site("POST", "/api/job/session", { body: { who: "cbb" } })).token;
  let r = await fetch(SITE + "/api/pack/" + name, { headers: { Authorization: "Bearer " + SESS } });
  /* a job sign-in lasts 2 hours; the long referee backfill (MODE=refhist) outlives it, so sign in again once (Oct 22) */
  if (r.status === 401) { SESS = (await site("POST", "/api/job/session", { body: { who: "cbb" } })).token; r = await fetch(SITE + "/api/pack/" + name, { headers: { Authorization: "Bearer " + SESS } }) }
  PACK_ST[name] = r.status;
  return r.ok ? r.json() : null;
}
/* today's NBA angles (Nov 28, job/nbaangles.mjs): our own lines read through the site with the job's own sign-in */
async function nbaAngles(curNba) { const { buildNbaAngles } = await import("./nbaangles.mjs");
  const getLines = async () => { if (!SESS) SESS = (await site("POST", "/api/job/session", { body: { who: "cbb" } })).token; const r = await fetch(SITE + "/api/lines?sport=nba", { headers: { Authorization: "Bearer " + SESS } }); return r.ok ? r.json() : null };
  return buildNbaAngles({ getPack, putPack, log, curNba, getLines }) }
/* the answer the last getPack of a pack got (Oct 28 — the owner: "once data is complete, we keep our own copy forever"): the permanent
   archive packs are only ever started fresh when the site said 404 (no such pack yet) — a failed read must never lead to an empty
   archive written over a full one */
const PACK_ST = {};
export const packStatus = name => PACK_ST[name];
const INDEX = {};
export async function putPack(name, obj) {
  const gz = gzipSync(Buffer.from(JSON.stringify(obj))); SAVED.delete(name);
  const r = await site("PUT", "/api/pack/" + name, { raw: true, body: gz, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
  if (/-(mine|now[lqc])-\d\d$/.test(name)) return;   /* the by-player files (Dec 23) are read one man at a time through /api/mine: not on everybody's file list */
  if (!(r.back && r.back.length)) SAVED.set(name, gz);
  INDEX[name] = { sha: r.sha, bytes: r.bytes, at: Date.now() };
  log(`uploaded ${name} (${(gz.length / 1024).toFixed(0)} KB)`);
}
/* run fn over items, n at a time */
async function pool(items, n, fn) { let i = 0; const out = []; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k) } })); return out }

/* ---------- small helpers ---------- */
const r1 = x => x == null || !isFinite(x) ? null : Math.round(x * 10) / 10;
const r3 = x => x == null || !isFinite(x) ? null : Math.round(x * 1000) / 1000;
export const normName = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z]/g, "");
/* Heights the roster feed has wrong (Dec 24), each by his school's own page: Andrew Brown, Furman (6'5", not 5'2"); Raphelle Turner, UL Monroe (6'8", not 5'8"); Akil Mitchell, Virginia (6'8", not 6'3").
   And a height nobody has (0'2", 1'0", 8'0": one small school's shirt numbers) counts as none. */
export const HT_FIX = { 42108: 77, 81564: 80, 66064: 80 };
export function fixHeights(ht) { for (const id in HT_FIX) if (ht[id]) ht[id][0] = HT_FIX[id]; for (const id in ht) if (ht[id] && ht[id][0] != null && (ht[id][0] < 60 || ht[id][0] > 95)) ht[id][0] = null; return ht }
/* A recruiting line found by name (Dec 24). c: the lines with his name and class; me: {id, ht, pos, tm (his first school), y0 (his first season)}; at: id → Set("season|school") of everybody who played.
   The line for his own school is his. One for another school, or with no school, is his only if nothing says it's another man's: that man has his own id and played elsewhere the same season; it's 4 or more inches off;
   a guard's on a center; signed after he was already playing. And a line with another man's id needs his own height within two inches. Held against 7,371 men whose line is tied by id: each is wrong for 1 to 3 in 1,000. docs/research/hoop-recruits-dec24 */
export const REC_HIS = new Set(["66064", "71535", "25758", "35463", "30447", "72174"]);   /* his own line. A height wrong on one side: Akil Mitchell, Desmond Wade, Malachi Wideman, Darrell Brown (Bradley); two ids: Collin Smith (UCF); signed after a season elsewhere: Charles Winborne (UL Monroe) */
export function recruitByName(c, me, at) {
  if (!c) return null; const mine = c.find(x => x[1] === me.tm); if (mine) return mine; if (c.length !== 1) return null; const x = c[0]; if (REC_HIS.has(String(me.id))) return x;
  const G = p => { p = String(p || "").toUpperCase(); return /^(PG|SG|CG|G|GUARD)$/.test(p) ? "G" : /^(C|CENTER)$/.test(p) ? "C" : "" }, a = G(me.pos), b = G(x[7]), d = me.ht && x[5] > 60 ? Math.abs(me.ht - x[5]) : null, other = x[6] != null && String(x[6]) !== String(me.id);
  if (d != null && d >= 4 || a && b && a !== b || x[8] != null && me.y0 <= x[8] || other && (d == null || d > 2)) return null;
  if (other) { const his = at[x[6]], my = at[me.id]; if (his && my) for (const k of his) { const y = k.split("|")[0]; for (const m of my) if (m.split("|")[0] === y && m !== k) return null } }
  return x }
/* PG / SG / SF / PF / C (Oct 9 — the owner: "do we not have pg, sg, sf, pf, c?"). CBBD and ESPN mostly list only G / F / C, so the five come from
   how he plays: assist rate splits guards, three-point share and passing split forwards, size with rebounding or shot-blocking makes a
   centre. Without stats: a recruiting position (PG, SG, SF, PF, C; a combo guard counts as SG), else height within his listed group. */
export function pos5({ pos, ht, d, listed }) {
  /* Oct 23 (the owner: "their positions are for sure available … the position toggles cant be trusted" — Cooper Flagg, 6'9", came out a PG
     because CBBD lists him as a Guard and he passed well): a real five-position listing wins — the recruiting services' position (PG, SG,
     SF, PF, C; CG combo guard and WF wing forward are split by his stats inside that pair). Without one, stats only split a player INSIDE
     his listed group (guard → PG/SG, forward → SF/PF, center → C) and never move him across groups. */
  let L = String(listed || "").toUpperCase().trim(); const h = ht || (d && d.ht) || 0, hasD = d && d.pts40 != null;
  /* Oct 23 check after the first run: the recruiting match is by name, so a few players picked up another player's listing (a 5'10"
     Jayden Williams listed C, a 7'0" center listed PG). A listing his height can't fit is ignored and CBBD's group decides. */
  const BAND = { PG: [0, 78], SG: [0, 80], CG: [0, 80], G: [0, 80], GUARD: [0, 80], SF: [74, 83], WF: [74, 84], W: [74, 84], F: [74, 99], FORWARD: [74, 99], PF: [76, 99], C: [79, 99], CENTER: [79, 99] };
  if (h && BAND[L] && (h < BAND[L][0] || h > BAND[L][1])) L = "";
  /* Oct 23 (the owner: "i thought he won small forward of the year" — Flagg, Erving Award 2025, came out PF off his recruiting listing): a listed
     PF who passes and shoots from outside like a wing is a SF; the listing still keeps him a forward */
  if (L === "PF" && hasD && d.ast40 >= 4.5 && d.tpr >= .22 && d.reb40 < 11 && (!h || h <= 82)) return "SF";
  /* …and the other way (Keegan Murray, Ethan Happ came out SF): a listed SF who rebounds and blocks like a big, or never shoots threes, is a PF (C at 6'10"+) */
  if (L === "SF" && hasD && h >= 80 && ((d.reb40 >= 11.5 && d.tpr < .1) || (d.reb40 >= 10.5 && d.blk40 >= 2))) return h >= 82 && d.tpr < .1 ? "C" : "PF";
  if (/^(PG|SG|SF|PF|C)$/.test(L)) return L;
  if (L === "CG") return hasD && (d.ast40 >= 4.6 || (d.ast40 >= 3.8 && h && h <= 75)) ? "PG" : "SG";
  if (L === "WF" || L === "W") return hasD && h >= 81 && (d.reb40 >= 9 || d.tpr < .25) ? "PF" : "SF";
  /* a two-part listing (G/F, Guard-Forward, F/C) — he can be either half; his stats pick which */
  const two = L.match(/^(G|GUARD|F|FORWARD|C|CENTER)\s*[\/-]\s*(G|GUARD|F|FORWARD|C|CENTER)$/);
  if (two && hasD) { const gs = [posGroup(two[1]), posGroup(two[2])];
    if (gs.includes("G") && gs.includes("F")) return d.ast40 >= 4.6 && h <= 77 ? "PG" : h <= 77 ? "SG" : "SF";
    if (gs.includes("F") && gs.includes("C")) return (h >= 82 && (d.reb40 >= 10.5 || d.blk40 >= 2)) ? "C" : "PF" }
  let g = posGroup(L || pos);
  /* CBBD's own G/F/C is wrong for a few (a 6'10" shot-blocker listed G, a 6'3" guard listed C): a group his height can't fit gives way */
  if (h && g === "G" && h >= 81) g = "F"; else if (h && g === "C" && h <= 77) g = "G";
  if (g === "C") return "C";
  if (g === "G") return hasD ? (d.ast40 >= 4.6 || (d.ast40 >= 3.8 && h && h <= 75) ? "PG" : "SG") : (h && h <= 75 ? "PG" : "SG");
  if (hasD && h >= 82 && (d.reb40 >= 10.5 || d.blk40 >= 2) && d.tpr < .2) return "C";
  return hasD ? ((d.tpr >= .32 && h <= 81) || (d.ast40 >= 3.4 && h <= 80) || (d.ast40 >= 4.5 && d.tpr >= .22 && d.reb40 < 11 && h <= 82) || (h && h <= 78) ? "SF" : "PF") : (h >= 81 ? "PF" : "SF");
}
/* G / F / C from any of CBBD's spellings ("G", "Guard", "PG", "CG" = combo guard, "SF", "Forward", "C", "Center"…) */
/* ESPN's box scores → { ESPN id: G | F | C | a five-position listing }, his latest; then into the rows with no position of their own (Dec 23) */
export const espnPos = rows => { const M = {}, at = {}; for (const r of rows) { const id = String(Number(r.athlete_id)), p = String(r.athlete_position_abbreviation || "").toUpperCase(), d = String(r.game_date instanceof Date ? r.game_date.toISOString() : r.game_date || ""); if (/^(G|F|C|PG|SG|SF|PF)$/.test(p) && d >= (at[id] || "")) { at[id] = d; M[id] = p } } return M };
export const putPos = (rows, M) => { const n = { got: 0, moved: 0 }, NM = { G: "Guard", F: "Forward", C: "Center" }; for (const r of rows) { const p = r.np && r.sid && M[String(r.sid)]; if (!p) continue; const g = posGroup(p); n.got++; if (g !== r.pos) n.moved++; r.pos = g; r.pf0 = NM[p] || p } return n };
/* what ESPN's roster would have said about such a man, from his own school (job/cbb-unlisted.json, Dec 27: a junior from junior college read as a freshman, and nobody had a height). What the list has beats an older record, as ESPN's roster does for a listed man (Dec 29: Morillo read 180 pounds, Boston, from his recruiting page). M: "name|school": [class, inches, pounds, hometown, number] */
export const schoolSays = (e, school, M) => { const k = Object.keys(M || {}).find(k => { const [n, s] = k.split("|"); return normName(n) === normName(e.nm) && normName(s) === normName(school) }), u = k && M[k]; if (!u) return e;
  const o = { ...e }, y = ["FR", "SO", "JR", "SR", "GR"].indexOf(u[0]); if (y >= 0) { o.cls = u[0]; o.yr = y + 1 } if (u[1]) o.ht = u[1]; if (u[2]) o.wt = u[2]; if (u[3]) o.home = u[3]; if (u[4]) o.jersey = u[4]; if (o.d && o.ht && (u[1] || !o.d.ht)) o.d = { ...o.d, ht: o.ht }; return o };
/* the page of a man ESPN's roster leaves out who hasn't the minutes for a grade: this season's stats and no BoardScore, the same shape as a listed man's with few minutes */
export const fewMin = (r, yr, now) => ({ id: r.sid ? "e" + r.sid : r.id, ...(r.sid ? { eid: String(r.sid) } : {}), cid: r.id, nm: r.nm, pos: r.pos, posFull: "", tm: r.tm, from: null, cls: ["FR", "SO", "JR", "SR", "GR"][Math.min(4, yr - 1)], yr, ht: null, wt: null, home: "", jersey: "", nodata: 1, s: null, d: { ht: null }, g: { score: 0, pD: 0, pR1: 0, pL: 0, prof: "Undrafted", none: 1 }, comps: [], ...now });
/* this season's men at Division I schools with 20 minutes that nobody on ESPN's rosters was matched to: not his number on any of them, nor his name (or his last name) on his own school's (Dec 23) */
export const unlisted = (rows, { S, D1, USED, eids, names }) => rows.filter(r => { if (r.s !== S || USED.has(r.id) || !D1.has(r.tm) || !(r.min >= 20) || (r.sid && eids.has(String(r.sid)))) return false; const L = n => String(n).toLowerCase().normalize("NFD").replace(/[^a-z ]/g, "").replace(/ (jr|sr|ii|iii|iv|v)$/, "").trim().split(" ").pop(), T = names[r.tm] || []; return !T.some(n => normName(n) === normName(r.nm) || L(n) === L(r.nm)) });
export const posGroup = p => { p = String(p || "").toUpperCase().trim(); if (/^(PG|SG|CG|G\b|G$|GUARD|COMBO)/.test(p)) return "G"; if (/^(C|CENTER)$/.test(p)) return "C"; return "F" };

/* ---------- shot zones (shared with the page — keep the two in step) ----------
   Court coordinates from CBBD are tenths of a foot on the full 94×50 court. Each shot is folded onto one half court:
   X = feet from the baseline, Y = feet across (0–50), the basket at (5.25, 25). Twelve zones: at the rim (inside 4 ft), the rest of the
   paint, mid-range (baseline / wing / top, each side), and threes (corner / wing / top). */
export const ZONES = ["rim", "paint", "mbL", "mwL", "mt", "mwR", "mbR", "c3L", "w3L", "t3", "w3R", "c3R"];
export function zoneOf(x, y, range) {
  if (x == null || y == null) return null;
  let X = x / 10, Y = y / 10; if (X > 47) { X = 94 - X; Y = 50 - Y }
  const dx = X - 5.25, dy = Y - 25, d = Math.hypot(dx, dy), a = Math.atan2(dy, Math.max(dx, .01)) * 180 / Math.PI;
  const three = range ? range === "three_pointer" : (d >= 22.15 || (X < 10 && Math.abs(dy) >= 21.6));
  if (three) { if (X < 10) return dy > 0 ? "c3L" : "c3R"; return a > 36 ? "w3L" : a < -36 ? "w3R" : "t3" }
  if (d < 4) return "rim";
  if (X < 19 && Math.abs(dy) < 6) return "paint";
  if (X < 10) return dy > 0 ? "mbL" : "mbR";
  return a > 36 ? "mwL" : a < -36 ? "mwR" : "mt";
}
const ZI = Object.fromEntries(ZONES.map((z, i) => [z, i]));
export const blankAggT = () => blankAgg();   /* for the tests */
const blankAgg = () => ({ z: ZONES.map(() => [0, 0]), r: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], t: [[0, 0], [0, 0], [0, 0], [0, 0]], cl: [0, 0], ft: [0, 0], cft: [0, 0], ast: 0 });
const RNG = { rim: 0, jumper: 1, three_pointer: 2 };
const TYP = { DunkShot: 0, LayUpShot: 1, JumpShot: 2, TipShot: 3 };
const shotPts = p => { const r = (p.shotInfo || {}).range; return r === "free_throw" || /FreeThrow/.test(p.playType || "") ? 1 : r === "three_pointer" ? 3 : 2 };
/* add one shooting play to a player's (or team's) tally */
export function addShot(A, p) {
  const s = p.shotInfo || {}; const made = s.made ? 1 : 0;
  const clutch = p.period >= 2 && p.secondsRemaining != null && p.secondsRemaining <= 300 && Math.abs(beforeShot((p.homeScore || 0) - (p.awayScore || 0), p.isHomeTeam, made && p.isHomeTeam != null ? shotPts(p) : 0)) <= 5;   /* the score before the shot: the play's own score already has a made one in it (Dec 15, data audit #49) */
  if (s.range === "free_throw" || /FreeThrow/.test(p.playType || "")) { A.ft[0] += made; A.ft[1]++; if (clutch) { A.cft[0] += made; A.cft[1]++ } return }
  const loc = s.location || {}; const z = zoneOf(loc.x, loc.y, s.range);
  if (z) { A.z[ZI[z]][0] += made; A.z[ZI[z]][1]++ }
  const ri = RNG[s.range]; if (ri != null) { A.r[ri][0] += made; A.r[ri][1]++; if (made && s.assisted) A.r[ri][2]++ }
  const ti = TYP[p.playType]; if (ti != null) { A.t[ti][0] += made; A.t[ti][1]++ }
  if (made && s.assisted) A.ast++;
  if (clutch) { A.cl[0] += made; A.cl[1]++ }
}

/* the portal list put right (Dec 15, data audit #60). rows: [name, pos, stars, fromId, fromName, toId, toName, firstSeen, how].
   · a man with no new school who has played this season for the school he entered from is back there: how = "back" (only once the season after that
     window is on: in the spring everyone still has a line for his old school)
   · a row from a school to itself is the source's second row for a man who has his real one
   · the source's 373 is the University of Chicago, a Division III school; the Division I one it means is UIC (315): Cupps, Scroggins and Crawford
     are in UIC's and Villanova's box scores
   · PORTAL_BY_HAND: [window, name, the source's school id] → the right one (Drew Fuquay is in Coastal Carolina's box scores, not Western Kentucky's) */
export const PORTAL_BY_HAND = { "2026|Drew Fuquay|350": 54 };
const PORTAL_ID = { 373: 315 };
export function fixPortal(rows, { y, S, played = [], nameOf = () => null }) {
  const on = new Set(); if (S === y + 1) for (const r of played) if (r.g > 0) on.add(normName(r.nm) + "|" + r.tm);
  let back = 0, self = 0, fixed = 0; const out = [];
  for (const r0 of rows) { const r = r0.slice();
    for (const i of [3, 5]) { const to = PORTAL_ID[r[i]] || (i === 5 && PORTAL_BY_HAND[y + "|" + r[0] + "|" + r[5]]); if (to) { r[i] = to; r[i + 1] = nameOf(to) || r[i + 1]; fixed++ } }
    if (r[3] != null && r[3] === r[5] && rows.some(q => q !== r0 && q[0] === r0[0] && q[5] === r0[5] && q[3] !== q[5])) { self++; continue }
    if (!r[5] && r[3] != null && on.has(normName(r[0]) + "|" + r[3])) { r[5] = r[3]; r[6] = r[4]; r[8] = "back"; back++ }
    out.push(r) }
  return { rows: out, back, self, fixed } }

/* ---------- the logistic fits ---------- */
export function fitLogistic(X, y, { l2 = 2e-3, epochs = 500, lr = .05, w0 } = {}) {
  const n = X.length, m = X[0].length; let w = w0 ? w0.slice() : new Array(m + 1).fill(0);
  const mw = new Array(m + 1).fill(0), vw = new Array(m + 1).fill(0); const b1 = .9, b2 = .999;
  for (let ep = 1; ep <= epochs; ep++) {
    const g = new Array(m + 1).fill(0);
    for (let i = 0; i < n; i++) { const xi = X[i]; let z = w[m]; for (let j = 0; j < m; j++) z += w[j] * xi[j]; const p = 1 / (1 + Math.exp(-z)), e = p - y[i]; for (let j = 0; j < m; j++) g[j] += e * xi[j]; g[m] += e }
    for (let j = 0; j <= m; j++) { const gj = g[j] / n + (j < m ? l2 * w[j] : 0); mw[j] = b1 * mw[j] + (1 - b1) * gj; vw[j] = b2 * vw[j] + (1 - b2) * gj * gj; w[j] -= lr * (mw[j] / (1 - b1 ** ep)) / (Math.sqrt(vw[j] / (1 - b2 ** ep)) + 1e-8) }
  }
  return w;
}
/* a returning man's grade, early in a season (Dec 26). He used to be graded on last season alone until 150 minutes and from then on this one alone, so the day he crossed his grade moved ten points. Now both count from his first minutes:
   this season by his minutes, last season as if it were 100 of them (half and half at 100, three quarters this one at 300), his three chances mixed on the log-odds scale. 100 did best on the whole board over 2013 to 2018, and by the Data Checker's own test; on 2019 to 2024, 11,599 men at
   150 minutes, it told who was drafted (.908 → .916), who went in the first round (.926 → .936) and in the lottery (.950 → .964) better than either alone, in the big leagues and outside them, and at every point from 40 minutes to 600.
   now, last: { pD, pR1, pL } · min: his minutes this season */
export const LAST_MIN = 100, GRADE_V = 2;
export function mixLast(now, last, min, K = LAST_MIN) { const u = min / (min + K), lo = p => { const q = Math.min(1 - 1e-6, Math.max(1e-6, p)); return Math.log(q / (1 - q)) }, mix = k => 1 / (1 + Math.exp(-(u * lo(now[k]) + (1 - u) * lo(last[k]))));
  const pD = mix("pD"), pR1 = Math.min(pD, mix("pR1")), pL = Math.min(pR1, mix("pL")); return { pD, pR1, pL, m: .25 * pD + .45 * pR1 + .30 * pL, mx: Math.round(100 * u) } }
/* his three chances as shown (Dec 26: 155 men had a first-round chance a hair above their chance of being drafted, three sums worked out apart): first round never above drafted, lottery never above first round. The grade and his label are worked out before this and don't move */
export const inOrder = x => { const pD = x.pD, pR1 = Math.min(pD, x.pR1), pL = Math.min(pR1, x.pL); return { pD: r3(pD), pR1: r3(pR1), pL: r3(pL) } };
export const predict = (w, x) => { let z = w[x.length]; for (let j = 0; j < x.length; j++) z += w[j] * x[j]; return 1 / (1 + Math.exp(-z)) };
export function auc(scores, labels) {
  const ix = scores.map((s, i) => i).sort((a, b) => scores[a] - scores[b]); let pos = 0, neg = 0, rank = 0, sumR = 0;
  ix.forEach((i, k) => { if (labels[i]) { pos++; sumR += k + 1 } else neg++ });
  return pos && neg ? (sumR - pos * (pos + 1) / 2) / (pos * neg) : null;
}

/* one player-season → the numbers the grade and the comparisons use */
/* CBBD gives the turnover rate as a fraction (0.18): kept as a percent so one decimal still tells teams apart */
const pctOf = x => x == null ? x : (x < 1 ? 100 * x : x);
/* games the source is missing (Dec 15, data audit #14): CBBD's 2011–12 and 2012–13 season totals leave out about four games a player (Anthony
   Davis 33 games and 158 blocks for 40 and 186), and a few hundred lines in other seasons are a game or two short. job/cbb-espn-totals.json has
   ESPN's own season line for every player whose games there outnumber ours (8,618, read once). Only a line with more games than ours is taken, so
   it changes nothing the second time, and never a player ESPN has fewer games for. The rates (usage, ratings) stay the source's; win shares grow
   with the minutes. D = { cols, s: { season: { "espnId|teamId": [...] } } }. Returns how many lines it filled. */
export function espnTotals(stats, D) { let n = 0; const C = D.cols, ig = C.indexOf("g"), im = C.indexOf("min"), r10 = v => v == null ? v : Math.round(v * 10) / 10;
  for (const [y, M] of Object.entries(D.s || {})) for (const r of stats[y] || []) { const e = M[r.sid + "|" + r.tm]; if (!e || !(e[ig] > r.g || (e[ig] === r.g && e[im] >= r.min + 10))) continue;   /* the same games and ten more minutes: the source counts a game for him and leaves out what he did in it (Hampton and Jackson State, Dec 18 2025; BK-11) */
    const k = r.min > 0 ? e[im] / r.min : 1; for (const w of ["ws", "wso", "wsd"]) if (r[w] != null) r[w] = r10(r[w] * k);
    C.forEach((c, i) => { r[c] = e[i] }); n++ }
  return n }
export function derive(s) {
  const g = s.g || 0, mn = s.min || 0, p40 = v => mn > 0 ? v * 40 / mn : 0;
  const fga = s.fga || 0, fta = s.fta || 0, tpa = s.tpa || 0;
  return {
    mpg: g ? mn / g : 0, minSh: g ? Math.min(1, mn / (g * 40)) : 0, g,
    pts40: p40(s.pts), reb40: p40(s.reb), orb40: p40(s.orb), ast40: p40(s.ast), stl40: p40(s.stl), blk40: p40(s.blk), tov40: p40(s.tov), pf40: p40(s.pf),
    ts: (fga + .44 * fta) > 0 ? s.pts / (2 * (fga + .44 * fta)) : 0,
    tpr: fga ? tpa / fga : 0, ftr: fga ? fta / fga : 0,
    tpp: (s.tpm + .33 * 15) / (tpa + 15), ftp: (s.ftm + .70 * 15) / (fta + 15), twp: ((s.fgm - s.tpm) + .48 * 20) / ((fga - tpa) + 20),
    usg: s.usg || 0, ortg: Math.max(60, Math.min(150, s.ortg || 100)), drtg: Math.max(80, Math.min(130, s.drtg || 105)),
    porp: s.porp || 0, ws40: s.ws40 || 0, ast2tov: (s.ast + 1) / (s.tov + 1)
  };
}
const FEATS = ["y1", "y2", "y3", "pts40", "reb40", "orb40", "ast40", "stl40", "blk40", "tov40", "ts", "tpr", "ftr", "tpp", "ftp", "usg", "ortg", "drtg", "porp", "ws40", "minSh", "ht", "htMiss", "pPG", "pSG", "pSF", "pPF", "net", "confNet", "rec", "recMiss", "ptsYr", "blkHt", "g"];
function featVec(d) { return FEATS.map(k => d[k] ?? 0) }

/* ---------- main ---------- */
export async function main() {
  guardWrites();   /* BB-4 (Dec 22): no pack with an impossible number goes out, whichever file sends it (job/impossible.mjs) */
  if (!SITE || !JOB) throw new Error("SITE_URL and JOB_TOKEN are required");
  const now = new Date(), M = now.getUTCMonth() + 1, Yr = now.getUTCFullYear();
  const UPCOMING = M >= 9 ? Yr + 1 : Yr;                       // the season that ends next spring (Oct 2026 → 2027); stats may not exist yet
  const full = MODE === "cbbhistory";
  /* nbastats: only the NBA.com tables (play types, hustle, matchups, tracking) from the open sportsdataverse files — no CBBD or ESPN
     calls at all (Oct 12: to fill new NBA profile pieces without spending the day's calls) */
  /* gdate (Nov 6): Eastern game dates for the basketball referee files (job/cbbgdate.mjs) — ESPN scoreboards, one read a day */
  /* nbawo (Nov 6): NBA "When he's out" from the open player box scores (job/cbbnbawo.mjs) — no ESPN or CBBD calls */
  /* the All-Star picks set from Wikipedia's list once (Nov 15), and again every week with the NBA tables (a new All-Star Game each February) */
  if (MODE === "cbb" || MODE === "nbastats") { try { const { fixAllStars } = await import("./cbbnbatrades.mjs"); await fixAllStars({ getPack, putPack, log, force: MODE === "nbastats" }) } catch (e) { log("all-stars: " + e.message) } }
  if (MODE === "cbb" || MODE === "nbastats") { try { const { fixMinorAwards } = await import("./cbbnbatrades.mjs"); await fixMinorAwards({ getPack, putPack, log }) } catch (e) { log("minor-league awards: " + e.message) } }   /* Nov 21: G League honors filed as NBA ones, read again once */
  if (MODE === "nbawo") { const nbaLive = (M >= 10 && now.getUTCDate() >= 20) || M >= 11 || M <= 6, curNba = M >= 10 ? (nbaLive ? Yr + 1 : Yr) : Yr;
    const { buildNbaWo } = await import("./cbbnbawo.mjs"); const R = await buildNbaWo({ putPack, log, curNba });
    await site("PUT", "/api/pack-index", { body: INDEX }); await site("POST", "/api/job/report", { body: { kind: MODE, ok: true, message: R.msg, started } }).catch(e => log("report failed: " + e.message)); log(R.msg); return }
  /* NBA records (Nov 24 — the owner 3:47 pm): season and career top 10s from every NBA box score on file (job/nbarecords.mjs); also weekly with "cbb" on Mondays */
  if (MODE === "nbarec" || (MODE === "cbb" && now.getUTCDay() === 1)) { try { const nbaLive = (M >= 10 && now.getUTCDate() >= 20) || M >= 11 || M <= 6, curNba = M >= 10 ? (nbaLive ? Yr + 1 : Yr) : Yr;
      const { buildNbaRecords } = await import("./nbarecords.mjs"); const R = await buildNbaRecords({ curNba, log }); await putPack("p2000_nba-records", R);
      const msg = `NBA records · ${R.first}–${R.through} · ${Object.keys(R.st).length} stats · ${R.act.length} active in the career top 10s`; log(msg);
      if (MODE === "nbarec") { await site("PUT", "/api/pack-index", { body: INDEX }); await site("POST", "/api/job/report", { body: { kind: MODE, ok: true, message: msg, started } }).catch(e => log("report failed: " + e.message)); return } }
    catch (e) { if (MODE === "nbarec") throw e; log("nba records: " + e.message) } }
  if (MODE === "gdate") { const nbaLive = (M >= 10 && now.getUTCDate() >= 20) || M >= 11 || M <= 6, curNba = M >= 10 ? (nbaLive ? Yr + 1 : Yr) : Yr;
    const { gdate } = await import("./cbbgdate.mjs"); const R = await gdate({ getPack, putPack, log, curNba });
    await site("PUT", "/api/pack-index", { body: INDEX }); await site("POST", "/api/job/report", { body: { kind: MODE, ok: true, message: R.msg, started } }).catch(e => log("report failed: " + e.message)); log(R.msg); return }
  /* l2m (Nov 6): the NBA's Last Two Minute reports by official (job/cbbl2m.mjs) — no CBBD calls */
  if (MODE === "l2m") { const { l2m } = await import("./cbbl2m.mjs"); const R = await l2m({ getPack, putPack, log });
    await site("PUT", "/api/pack-index", { body: INDEX }); await site("POST", "/api/job/report", { body: { kind: MODE, ok: true, message: R.msg, started } }).catch(e => log("report failed: " + e.message)); return }
  /* refhist: the referee history backfill and its totals (job/cbbrefhist.mjs) — ESPN reads only, no CBBD calls */
  if (MODE === "refhist") { const nbaLive = (M >= 10 && now.getUTCDate() >= 20) || M >= 11 || M <= 6, curNba = M >= 10 ? (nbaLive ? Yr + 1 : Yr) : Yr;
    const { refHist } = await import("./cbbrefhist.mjs"); const getOdds = async y => { if (!SESS) SESS = (await site("POST", "/api/job/session", { body: { who: "cbb" } })).token; const r = await fetch(`${SITE}/api/admin/odds?kind=hget&lines=1&sport=nba&season=${y}`, { headers: { Authorization: "Bearer " + SESS } }); return r.ok ? r.json() : null };   /* the NBA lines we saved (Dec 15), read only */
    const R = await refHist({ getPack, putPack, log, NEXT: UPCOMING, curNba, getOdds });
    /* Nov 6: the NBA Last Two Minute reports by official, once a day (new reports from the league's site; the compilation is re-read) */
    try { const { gdate } = await import("./cbbgdate.mjs"); await gdate({ getPack, putPack, log, curNba, history: false }) } catch (e) { log("gdate: " + e.message) }
    /* When he's out, kept current with the referee history run each day (Nov 6) — two GitHub downloads */
    try { const { buildNbaWo } = await import("./cbbnbawo.mjs"); log((await buildNbaWo({ putPack, log, curNba })).msg) } catch (e) { log("nbawo: " + e.message) }
    /* Nov 6 (the owner: "read and account for all the injuries from here on out"): ACC and SEC men's basketball availability reports, every version kept */
    try { const { keepCbbAvail } = await import("./cavail.mjs"); await keepCbbAvail({ api: site, readPack: async n => { const j = await getPack(n); return { status: PACK_ST[n], j } }, season: UPCOMING, log }) } catch (e) { log("basketball availability: " + e.message) }
    try { const L = await getPack("p2000_cbb-l2m").catch(() => null); if (!L || Date.now() - (L.at || 0) > 20 * 36e5) { const { l2m } = await import("./cbbl2m.mjs"); await l2m({ getPack, putPack, log }) } } catch (e) { log("l2m: " + e.message) }
    await site("PUT", "/api/pack-index", { body: INDEX }); const msg = `Referee history · ${R.reads} ESPN reads · ${R.mins.toFixed(0)} min · 0 CBBD calls`; log(msg);
    await site("POST", "/api/job/report", { body: { kind: MODE, ok: true, message: msg, started } }).catch(e => log("report failed: " + e.message)); return }
  /* nbaszn: only the NBA season box scores and lineups (job/cbbnbaszn.mjs), NBA.com reads only (Oct 22) */
  if (MODE === "nbaszn") { const nbaLive = (M >= 10 && now.getUTCDate() >= 20) || M >= 11 || M <= 6, curNba = M >= 10 ? (nbaLive ? Yr + 1 : Yr) : Yr;
    const { buildNbaSzn } = await import("./cbbnbaszn.mjs"); const P = await buildNbaSzn({ getPack, putPack, log, curNba, packStatus });
    await site("PUT", "/api/pack-index", { body: INDEX }); const msg = `NBA season · ${Object.keys(P.done).length} games · ${Object.keys(P.box).length} players · gaps ${P.bad} · off ${P.off || 0} · player minutes off ${P.pOff || 0} of ${P.pChk || 0} ${JSON.stringify(P.offEx || [])}`.slice(0, 900); log(msg);
    await site("POST", "/api/job/report", { body: { kind: MODE, ok: true, message: msg, started } }).catch(e => log("report failed: " + e.message)); return }
  if (MODE === "nbastats") { const nbaLive = (M >= 10 && now.getUTCDate() >= 20) || M >= 11 || M <= 6, curNba = M >= 10 ? (nbaLive ? Yr + 1 : Yr) : Yr;
    await buildNbaStats({ getPack, putPack, packStatus, log, curNba, live: nbaLive, full: false });
    try { const { buildNbaTrades } = await import("./cbbnbatrades.mjs"); await buildNbaTrades({ putPack, log }) } catch (e) { log("nba trades: " + e.message) }
    try { const { buildNbaBrackets } = await import("./cbbnbatrades.mjs"); await buildNbaBrackets({ getPack, putPack, log }) } catch (e) { log("nba brackets: " + e.message) }
    try { const { buildNbaCareers, splitNames, fixAllStars, fixMinorAwards, fixOrigins } = await import("./cbbnbatrades.mjs"); const C = await getPack("p2000_cbb-nbacareers").catch(() => null); /* read once and kept (Oct 24 — the owner: "we just did the searching like that once for it?"): history before 2008–09 doesn't change, and the
       seasons since come from the site's own NBA data every night. Bump the pack version to read it again. */
    if (!C || (C.v || 0) < 11 || C.two !== 1) { if (!C || (C.v || 0) < 11) await buildNbaCareers({ getPack, putPack, log }); else await splitNames({ getPack, putPack, log }); await fixAllStars({ getPack, putPack, log, force: true }); await fixMinorAwards({ getPack, putPack, log });
      /* the coach pages' and the team pages' copies of the honors were written before this read (buildNbaStats, above): put the new ones in tonight, not at the next run */
      const N = await getPack("p2000_cbb-nbacareers"); if (N && N.aw && N.p) for (const [k, L] of [["p2000_cbb-nbaco", ["aw"]], ["p2000_cbb-nbatmst", ["aw", "awp"]]]) { const X = await getPack(k); if (!X) continue; const v = { aw: N.aw, awp: Object.fromEntries(Object.keys(N.aw).filter(n => N.p[n]).map(n => [n, N.p[n]])) }; for (const f of L) X[f] = v[f]; await putPack(k, X) } } 
      await fixOrigins({ getPack, putPack, log }); }   /* (Dec 24) the All-Star list and the G League awards right after a fresh read, not a night later */ catch (e) { log("nba careers: " + e.message) }
    /* the league's official injury reports (Oct 25): past days read once, then the new day each run */
    /* college national awards and consensus All-Americans (Oct 26), re-read once a week */
    try { const { buildAwards } = await import("./cbbawards.mjs"); await buildAwards({ getPack, putPack, log }) } catch (e) { log("college awards: " + e.message) }
    try { const { buildNbaInj } = await import("./cbbnbainj.mjs"); await buildNbaInj({ getPack, putPack, log, curNba }) } catch (e) { log("nba injury reports: " + e.message) }
    try { await refreshNbaOnCourt({ getPack, putPack, log, curNba: M >= 7 ? Yr + 1 : Yr, packNames: [`p${UPCOMING}_cbb-nbagames`, `p${UPCOMING - 1}_cbb-nbagames`] }) } catch (e) { log("nba on-court: " + e.message) }
    await site("PUT", "/api/pack-index", { body: INDEX }); const msg = `Basketball · NBA stats only · ${((Date.now() - started) / 60e3).toFixed(1)} min · 0 CBBD calls`; log(msg);
    await site("POST", "/api/job/report", { body: { kind: MODE, ok: true, message: msg, started } }).catch(e => log("report failed: " + e.message)); return }

  /* nbaang (Nov 28): the NBA angles on their own (no CBBD call) */
  if (MODE === "nbaang") { const A = await nbaAngles(M >= 7 ? Yr + 1 : Yr); await site("PUT", "/api/pack-index", { body: INDEX });
    await site("POST", "/api/job/report", { body: { kind: MODE, ok: true, message: `NBA angles · ${A.day || "no games"} · ${A.team.length} angles`, started } }).catch(e => log("report failed: " + e.message)); return }
  /* cbbang (Nov 19): today's betting angles on their own, from the packs the last everyday run wrote (one CBBD call, for team names) */
  if (MODE === "cbbang") { const { buildCbbAngles } = await import("./cbbangles.mjs"), T0 = await cb("/teams");
    const A = await buildCbbAngles({ getPack, putPack, log, S: UPCOMING, names: Object.fromEntries(T0.map(t => [t.id, t.school])), confs: Object.fromEntries(T0.map(t => [t.id, t.conference])), cb });
    try { await nbaAngles(M >= 7 ? Yr + 1 : Yr) } catch (e) { log("nba angles: " + e.message) }
    await site("PUT", "/api/pack-index", { body: INDEX });
    await site("POST", "/api/job/report", { body: { kind: MODE, ok: true, message: `Basketball angles · ${A.day || "no games"} · ${A.team.length} angles · ${CALLS} CBBD call${CALLS === 1 ? "" : "s"}`, started } }).catch(e => log("report failed: " + e.message)); return }
  /* teams and Division I */
  const teamsRaw = await cb("/teams");
  const TEAM = Object.fromEntries(teamsRaw.map(t => [t.id, t]));
  /* the newest season with real stats */
  let S = UPCOMING, statsNow = await cb("/stats/player/season", { season: S });
  if (statsNow.length < 3000) { S = UPCOMING - 1; statsNow = await cb("/stats/player/season", { season: S }) }
  /* off-season (after the title game, until next season's stats come in): the board looks ahead — players who left for the NBA are
     off it, transfers sit with their new team, and the incoming freshmen are on it */
  const off = Date.now() > Date.UTC(S, 3, 10);
  const inSeason = !off, NEXT = off ? S + 1 : S;
  log(`stats season ${S}; the board is for ${NEXT - 1}–${String(NEXT).slice(2)}${off ? " (off-season)" : ""}`);

  /* the history cache: every season's player rows, rosters (height), team ratings and recruits */
  const trimRow = r => ({ id: r.athleteId, sid: r.athleteSourceId || null, tm: r.teamId, s: r.season, nm: r.name, pos: posGroup(r.position), ...(r.position ? {} : { np: 1 }), g: r.games || 0, gs: r.starts || 0, min: r.minutes || 0, pts: r.points || 0, tov: r.turnovers || 0, pf: r.fouls || 0, ast: r.assists || 0, stl: r.steals || 0, blk: r.blocks || 0,
    usg: r.usage, ortg: r.offensiveRating, drtg: r.defensiveRating, porp: r.PORPAG, fgm: (r.fieldGoals || {}).made || 0, fga: (r.fieldGoals || {}).attempted || 0, tpm: (r.threePointFieldGoals || {}).made || 0, tpa: (r.threePointFieldGoals || {}).attempted || 0,
    ftm: (r.freeThrows || {}).made || 0, fta: (r.freeThrows || {}).attempted || 0, orb: (r.rebounds || {}).offensive || 0, drb: (r.rebounds || {}).defensive || 0, reb: (r.rebounds || {}).total || 0, ws: (r.winShares || {}).total, ws40: (r.winShares || {}).totalPer40, wso: (r.winShares || {}).offensive, wsd: (r.winShares || {}).defensive });
  /* a man the feed gives no position (his first year, mostly: 733 of 5,599 on Dec 15, 2026) read as a forward, a 5'10" guard too; ESPN's box scores name him a guard, forward or center (Dec 23) */
  const posOf = {}, fillPos = async (rows, y) => { const L = rows.filter(r => r.np && r.sid); if (!L.length) return rows; if (!posOf[y]) try { const { REL, readParquet } = await import("./cbbcombine.mjs"); posOf[y] = espnPos(await readParquet(REL(`espn_mens_college_basketball_player_boxscores/player_box_${y}.parquet`), ["athlete_id", "athlete_position_abbreviation", "game_date"]) || []) } catch (e) { log(`positions ${y}: ${e.message}`); return rows }
    const n = putPos(rows, posOf[y]); log(`positions ${y}: ${n.got} of ${L.length} men with none in the feed take ESPN's; ${n.moved} were called forwards and aren't`); return rows };
  let H = full ? null : await getPack("p2000_cbb-hist").catch(() => null);
  const HFROM = 2008;
  if (!H || !H.stats || H.through < S - 1 || H.v !== 2) {
    /* Oct 12 (the owner: never re-fetch what can't change): when the cache is only behind by the newly finished season(s), add just those —
       the full rebuild (every season since 2008) only when there's no cache or its format changed */
    const add = H && H.stats && H.v === 2 && H.through < S - 1 ? H.through + 1 : null;
    log(add ? `history cache: adding ${add}–${S - 1}` : "building the history cache…");
    if (!add) H = { v: 2, stats: {}, ht: {}, start: {}, adj: {}, rec: {}, through: S - 1 }; else H.through = S - 1;
    const seasons = []; for (let y = add || HFROM; y < S; y++) seasons.push(y);
    await pool(seasons, 3, async y => {
      const st = await cb("/stats/player/season", { season: y }); H.stats[y] = await fillPos(st.filter(r => r.minutes > 0).map(trimRow), y);
      const ro = await cb("/teams/roster", { season: y }); homesOf(H.home = H.home || {}, ro); (H.homeYs = H.homeYs || []).push(y); for (const t of ro) for (const p of t.players || []) { if (p.height) H.ht[p.id] = [p.height, p.weight || null]; if (p.startSeason) H.start[p.id] = Math.min(H.start[p.id] || 9999, p.startSeason) }
      let adj = await cb("/ratings/adjusted", { season: y }); if (!adj.length) adj = (await cb("/ratings/srs", { season: y })).map(t => ({ teamId: t.teamId, conference: t.conference, netRating: t.rating * 1.0 }));
      H.adj[y] = Object.fromEntries(adj.map(t => [t.teamId, [r1(t.netRating), t.conference]]));
    });
    for (let y = add ? add - 1 : HFROM - 1; y < S; y++) { const rc = await cb("/recruiting/players", { year: y }); H.rec[y] = rc.map(r => [normName(r.name), (r.committedTo || {}).id || null, r.rating, r.stars, r.ranking, r.heightInches, r.athleteId || null, r.position || null]) }
    H.recPos = 1; await putPack("p2000_cbb-hist", H);
  }
  /* last season's lines once more in the new season (Dec 23, BK-4): the source keeps correcting them after they're put away. A short answer changes nothing */
  if (inSeason && H.late !== S - 1 && (H.stats[S - 1] || []).length) try { const now = await fillPos((await cb("/stats/player/season", { season: S - 1 })).filter(r => r.minutes > 0).map(trimRow), S - 1), was = Object.fromEntries(H.stats[S - 1].map(r => [r.id + "|" + r.tm, r]));
    if (now.length >= .98 * H.stats[S - 1].length) { const mv = now.filter(r => { const o = was[r.id + "|" + r.tm]; return o && ["g", "pts", "reb", "ast", "stl", "blk", "tov"].some(k => o[k] !== r[k]) }).length; H.stats[S - 1] = now; H.late = S - 1; await putPack("p2000_cbb-hist", H); log(`history cache: ${S - 1}'s lines read again: ${mv} of ${now.length} players changed`) } else log(`history cache: ${S - 1} came back short (${now.length}), kept`) } catch (e) { log("last season again: " + e.message) }
  /* hometowns (Dec 24), to tell one man under two ids (job/onemen.mjs): a roster call for each finished season, once; after that one a year. A season that doesn't answer is asked again, three times at most */
  { H.home = H.home || {}; H.homeYs = H.homeYs || []; H.homeNo = H.homeNo || {}; const need = []; if (ASK_HOMES) for (let y = HFROM; y < S; y++) if (!H.homeYs.includes(y) && !(H.homeNo[y] >= 3)) need.push(y);
    if (need.length) { await pool(need, 3, async y => { const ro = await cb("/teams/roster", { season: y }).catch(() => null); if (!ro || !ro.length) { H.homeNo[y] = (H.homeNo[y] || 0) + 1; return } H.homeYs.push(y); homesOf(H.home, ro) });
      await putPack("p2000_cbb-hist", H); log(`history cache: hometowns for ${Object.keys(H.home).length} men (${H.homeYs.length} of ${S - HFROM} seasons)`) } }
  /* Dec 15: the games the source left out, from ESPN's season totals (espnTotals above); the cache is stored filled, so this writes once */
  try { const { readFileSync } = await import("node:fs"); const n = espnTotals(H.stats, JSON.parse(readFileSync(new URL("./cbb-espn-totals.json", import.meta.url), "utf8")));
    if (n) { await putPack("p2000_cbb-hist", H); log(`history cache: ${n} season lines filled from ESPN's totals`) } } catch (e) { log("espn totals: " + e.message) }
  /* Dec 1 (the owner, 5:41 pm: "fix everything. and if we have other areas that are doing the same rewrite mistakes runs then that's dumb"):
     the finished seasons' ratings are stored corrected — the impossible values blanked and every season on one scale (fixAdjScale, SRS from
     p2000_cbb-srs) — instead of kept as the source sent them and corrected again on every read. Once stored, the same steps change nothing. */
  { const before = JSON.stringify(H.adj); let n45 = 0;
    for (const m of Object.values(H.adj)) for (const v of Object.values(m)) if (v[0] != null && Math.abs(v[0]) > 45) { v[0] = null; n45++ }
    const SR0 = await getPack("p2000_cbb-srs").catch(() => null), note = SR0 && SR0.s ? fixAdjScale(H.adj, SR0.s) : {};
    if (JSON.stringify(H.adj) !== before) { H.adjFix = { at: Date.now(), blanked: n45, seasons: note }; await putPack("p2000_cbb-hist", H); log(`history cache: corrected ratings stored (${n45} impossible values blanked; ${JSON.stringify(note)})`) } }
  /* Oct 23: the recruiting position (PG/SG/SF/PF/C/CG/WF) joined the cached recruit rows — backfilled once */
  if (!H.recPos) { log("history cache: adding recruiting positions"); for (const y of Object.keys(H.rec).map(Number)) { const rc = await cb("/recruiting/players", { year: y }); H.rec[y] = rc.map(r => [normName(r.name), (r.committedTo || {}).id || null, r.rating, r.stars, r.ranking, r.heightInches, r.athleteId || null, r.position || null]) } H.recPos = 1; await putPack("p2000_cbb-hist", H) }
  /* this season */
  const rowsS = await fillPos(statsNow.filter(r => r.minutes > 0).map(trimRow), S);
  const rosterS = await cb("/teams/roster", { season: S });
  const RO = {}; for (const t of rosterS) for (const p of t.players || []) RO[p.id] = { ht: p.height, wt: p.weight, start: p.startSeason, jersey: p.jersey, home: p.hometown ? [p.hometown.city, p.hometown.state, p.hometown.country].filter(Boolean).join(", ") : "", posFull: p.position, tm: t.teamId };
  for (const r of rowsS) if (r.np && r.pf0 && RO[r.id] && !RO[r.id].posFull) RO[r.id].posFull = r.pf0;
  for (const [id, r] of Object.entries(RO)) { if (r.ht) H.ht[id] = [r.ht, r.wt || null]; if (r.start) H.start[id] = Math.min(H.start[id] || 9999, r.start) }
  fixHeights(H.ht);
  const HOME = homesOf({ ...H.home }, rosterS);
  let adjS = await cb("/ratings/adjusted", { season: S });
  const ADJ = Object.fromEntries(adjS.map(t => [t.teamId, t]));
  H.adj[S] = Object.fromEntries(adjS.map(t => [t.teamId, [r1(t.netRating), t.conference]]));
  /* the source's 2020 ratings for five CAA teams are broken (William & Mary +556, James Madison −205; Oct 10 audit): a net beyond ±45
     isn't a basketball team, so it's dropped wherever it's read (player model, coach seasons, conference strength) */
  for (const m of Object.values(H.adj)) for (const v of Object.values(m)) if (v[0] != null && Math.abs(v[0]) > 45) v[0] = null;
  /* one scale for every season (Oct 11; fixAdjScale above). Tested on the pick (cbbtest, last-season input, trained 2017–23, blind):
     log loss 2024 0.5454 → 0.5369 (its input is the broken 2023 ratings), 2025 0.5185 → 0.5186, 2026 0.5330 → 0.5326. SRS by season is
     kept in p2000_cbb-srs (finished seasons read once). */
  { let SR = await getPack("p2000_cbb-srs").catch(() => null); SR = SR && SR.s ? SR : { s: {} }; let got = 0;
    for (const y of Object.keys(H.adj).map(Number)) if (!SR.s[y] || (y >= S && !off)) { const R = await cb("/ratings/srs", { season: y }).catch(() => []); if (R.length) { SR.s[y] = Object.fromEntries(R.map(t => [t.teamId, t.rating])); got++ } }
    if (got) await putPack("p2000_cbb-srs", SR);
    log("rating scale: " + JSON.stringify(fixAdjScale(H.adj, SR.s))) }
  /* Division I = the teams with ratings — but on the first days of a season CBBD can carry stats before it rates every team, and a short
     list would have shrunk the whole site to the rated few (Oct 13 opening-night check): then last season's list stands in */
  const D1 = new Set(adjS.length >= 300 || !H.adj[S - 1] ? adjS.map(t => t.teamId) : Object.keys(H.adj[S - 1]).map(Number));
  if (adjS.length < 300) log(`ratings: only ${adjS.length} teams rated for ${S} so far — Division I taken from ${S - 1}`);
  const srsS = await cb("/ratings/srs", { season: S }); const SRS = Object.fromEntries(srsS.map(t => [t.teamId, t.rating]));
  if (!H.rec[S - 1]) { const rc = await cb("/recruiting/players", { year: S - 1 }); H.rec[S - 1] = rc.map(r => [normName(r.name), (r.committedTo || {}).id || null, r.rating, r.stars, r.ranking, r.heightInches, r.athleteId || null, r.position || null]) }
  /* the incoming class (off-season: recruits of year S, who play in S+1) */
  /* in season the class that enrolled this year (recruits of S−1) keeps its recruiting grade until it has played enough (Oct 13 opening-night check) */
  const recFresh = await cb("/recruiting/players", { year: off ? S : S - 1 });
  const ALL = (await import("./cbbrecords.mjs")).splitMen({ ...H.stats, [S]: rowsS });   /* two men under one id, each his own (Dec 24) */
  /* one man under two ids (Dec 24): the ids stay, and what's added up over a career reads all of his */
  const ONE = sameMen(ALL, { home: HOME, ht: H.ht, normName }), idsOf = id => ONE.of[id] || [id], manOf = id => { const l = ONE.of[id]; return l ? l[l.length - 1] : id };
  { const nm = {}; for (const rows of Object.values(ALL)) for (const r of rows) if (ONE.of[r.id]) nm[r.id] = r.nm; log(`one man, two ids: ${ONE.pairs.length} joined (${ONE.pairs.filter(p => p[2] === "home").length} by hometown, ${ONE.pairs.filter(p => p[2] === "school").length} at one school)`); const L = ONE.pairs.filter(p => p[3] >= 5).map(p => `${nm[p[1]]} ${p[0]}→${p[1]}${p[2] === "school" ? " (school)" : ""}`); for (let i = 0; i < L.length; i += 40) log("one man, both halves 5+ games: " + L.slice(i, i + 40).join(", ")) }
  /* college basketball records (Dec 2 — the owner's audit pick): season and career top 10s from these same season totals, no new calls */
  try { const { buildCbbRecords } = await import("./cbbrecords.mjs"); await putPack("p2000_cbb-records", buildCbbRecords({ ALL, TEAM, S, manOf })); log("college records: written") } catch (e) { log("college records: " + e.message) }

  /* the NBA draft, each pick linked to a college player where we can */
  const draft = await cb("/draft/picks");
  const byNameTeam = {}; for (const [y, rows] of Object.entries(ALL)) for (const r of rows) { const k = normName(r.nm) + "|" + r.tm; (byNameTeam[k] = byNameTeam[k] || []).push(r) }
  const byName = {}; for (const [y, rows] of Object.entries(ALL)) for (const r of rows) (byName[normName(r.nm)] = byName[normName(r.nm)] || new Set()).add(r.id);
  const DRAFTED = {};                                            // athleteId → pick
  const ANY = new Set(); for (const rows of Object.values(ALL)) for (const r of rows) ANY.add(r.id);
  for (const d of draft) {
    let id = d.athleteId && ANY.has(d.athleteId) ? d.athleteId : null;
    if (!id && d.sourceTeamCollegeId) { const c = byNameTeam[normName(d.name) + "|" + d.sourceTeamCollegeId]; if (c) id = c.sort((a, b) => b.s - a.s)[0].id }
    if (!id && d.sourceTeamCollegeId) { const set = byName[normName(d.name)]; if (set && set.size === 1) id = [...set][0] }
    d._id = id; if (id && (!DRAFTED[id] || DRAFTED[id].overall > d.overall)) DRAFTED[id] = d;
  }
  log(`draft: ${draft.length} picks, ${Object.keys(DRAFTED).length} linked to college players`);
  for (const id of Object.keys(ONE.of)) if (DRAFTED[id]) for (const x of ONE.of[id]) DRAFTED[x] = DRAFTED[x] || DRAFTED[id];

  /* NBA careers (job/cbbnba.mjs), joined on the ESPN id CBBD keeps for every college player */
  const sidToCbbd = {}; for (const rows of Object.values(ALL)) for (const r of rows) if (r.sid) sidToCbbd[r.sid] = r.id;
  for (const t of rosterS) for (const p of t.players || []) if (p.sourceId && !sidToCbbd[p.sourceId]) sidToCbbd[p.sourceId] = p.id;
  const nbaLive = (M >= 10 && now.getUTCDate() >= 20) || M >= 11 || M <= 6, curNba = M >= 10 ? (nbaLive ? Yr + 1 : Yr) : Yr;
  /* Oct 11 (the owner: "shouldn't CBBD have most of the college data for the players currently in the nba"): ESPN ids only join to CBBD for
     seasons where CBBD carries ESPN's id, so plenty of NBA players who played college since 2008 had no college page. Fallback: the same
     name, with a unique college player whose last season ended 1–4 years before his first NBA season */
  const lastSeasonOf = {}; for (const rows of Object.values(ALL)) for (const r of rows) lastSeasonOf[r.id] = Math.max(lastSeasonOf[r.id] || 0, r.s);
  /* (Dec 23) first by hand and by the school in his own career record (job/nbacollege.mjs): the name alone gave ten men somebody else's college */
  const CAR_O = ((await getPack("p2000_cbb-nbacareers").catch(() => null)) || {}).o || null, NB_ROWS = {}; for (const [y, rows] of Object.entries(ALL)) for (const r of rows) (NB_ROWS[r.id] = NB_ROWS[r.id] || []).push([+y, (TEAM[r.tm] || {}).school || ""]);
  for (const eid of Object.keys(NBA_COLLEGE)) delete sidToCbbd[eid];
  const nbSchool = [];
  const nameMatch = (nm, fy, eid, shared) => { const h = collegeOf({ eid, nm, fy, O: CAR_O, byName, normName, rows: id => NB_ROWS[id] || [], shared }); if (h) nbSchool.push(nm); if (h !== undefined) return h; if (fy < 2010) return null;
    const c = [...(byName[normName(nm)] || [])].filter(id => { const l = lastSeasonOf[id]; return l && l <= fy - 1 && l >= fy - 4 }); return c.length === 1 ? c[0] : null };
  let NBA = {}; try { NBA = await buildNba({ getPack, putPack, log, full, curNba, live: nbaLive, sidToCbbd, draftById: DRAFTED, nameMatch }) } catch (e) { log("nba: " + e.message) }
  log(`nba: ${nbSchool.length} joined by the school in his career record: ${nbSchool.slice(0, 12).join(", ")}`);
  for (const [eid, X] of Object.entries(NBA)) if (X.cid && !sidToCbbd[eid]) sidToCbbd[eid] = X.cid;   /* the name matches reach the rosters' colleges too */
  /* each roster player's last college team, by ESPN id (Oct 12 — the owner: "way too much empty space here on the roster page"): his last
     season's team where he played the most games — rookies who never played an NBA game included (through the ESPN id join) */
  const lastColOf = {}; for (const y of Object.keys(ALL).sort()) for (const r of ALL[y]) { const c = lastColOf[r.id]; if (!c || c[1] < +y || (r.g || 0) > c[2]) lastColOf[r.id] = [r.tm, +y, r.g || 0] }
  const colOfEspn = eid => { const cid = (NBA[eid] && NBA[eid].cid) || sidToCbbd[eid]; const c = cid && lastColOf[cid]; return c ? c[0] : null };
  try { await buildNbaGames({ getPack, putPack, log, S, curNba: M >= 7 ? Yr + 1 : Yr, players: NBA, colOfEspn }) } catch (e) { log("nba games: " + e.message) }
  try { await nbaAngles(M >= 7 ? Yr + 1 : Yr) } catch (e) { log("nba angles: " + e.message) }
  try { await buildNbaFront({ getPack, putPack, log, S, curNba: M >= 7 ? Yr + 1 : Yr }) } catch (e) { log("nba front offices: " + e.message) }   /* GMs and contracts, weekly (Phase 6, Oct 17) */
  /* an old NBA ESPN id can be a different person's college ESPN id (Tony Parker's 1015 matched a 2009 college player): the surnames must agree */
  { const nmOf = {}; for (const rows of Object.values(ALL)) for (const r of rows) if (r.sid) nmOf[r.sid] = r.nm;
    const sur = n => String(n || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/\s+/).map(w => w.replace(/[^a-z]/g, "")).filter(w => w && !/^(jr|sr|ii|iii|iv|v)$/.test(w)).pop() || "";
    let drop = 0; for (const eid of Object.keys(NBA)) { const c = nmOf[eid]; if (c && sur(c) !== sur(NBA[eid].nm)) { delete NBA[eid]; drop++ } } if (drop) log(`nba: ${drop} id matches dropped (names disagree)`) }
  /* the team of his last season — where he played the most games that season (CBBD carries stray one-game rows under another team:
     Cade Cunningham 2021 has 27 games at Oklahoma State and one listed under Texas Tech) */
  const lastTeamOf = {}; for (const y of Object.keys(ALL).sort()) for (const r of ALL[y]) { const c = lastTeamOf[r.id]; if (!c || c[1] < +y || (r.g || 0) > c[2]) lastTeamOf[r.id] = [r.tm, +y, r.g || 0] }
  for (const X of Object.values(NBA)) { const lt = lastTeamOf[X.cid]; if (lt) { X.col = lt[0]; X.colY = lt[1] } }
  const NBA_BY_CID = {}; for (const [eid, X] of Object.entries(NBA)) NBA_BY_CID[X.cid] = { eid, tag: X.tag };

  /* recruits → athletes: the class year before a player's first season, by name and school */
  const REC = {};
  const firstSeason = {}; for (const [y, rows] of Object.entries(ALL)) for (const r of rows) firstSeason[r.id] = Math.min(firstSeason[r.id] || 9999, +y);
  const firstTeam = {}; for (const [y, rows] of Object.entries(ALL)) for (const r of rows) if (+y === firstSeason[r.id]) firstTeam[r.id] = r.tm;
  const startOf = { ...H.start }; for (const L of new Set(Object.values(ONE.of))) { const a = L[0], st = Math.min(...L.map(i => H.start[i] || 9999)); for (const i of L) { firstSeason[i] = firstSeason[a]; firstTeam[i] = firstTeam[a]; if (st < 9999) startOf[i] = st } }
  const recIx = {}; for (const [y, list] of Object.entries(H.rec)) for (const r of list) (recIx[r[0] + "|" + (+y + 1)] = recIx[r[0] + "|" + (+y + 1)] || []).push(Object.assign(r.slice(0, 8), { 8: +y }));
  const playedAt = {}; for (const [y, rows] of Object.entries(ALL)) for (const r of rows) (playedAt[r.id] = playedAt[r.id] || new Set()).add(y + "|" + r.tm);
  /* Oct 11: CBBD's recruit rows carry the athlete id — match on it first; the name-and-school match stays as the fallback */
  const recById = {}; for (const list of Object.values(recIx)) for (const r of list) if (r[6] != null) recById[String(r[6])] = r;
  let byId = 0, changed = 0, notHis = 0;
  for (const [y, rows] of Object.entries(ALL)) for (const r of rows) {
    if (REC[r.id] !== undefined) continue;
    const fs = Math.min(firstSeason[r.id], startOf[r.id] || 9999);
    const idHit = idsOf(r.id).map(i => recById[String(i)]).find(Boolean);
    if (idHit) { const c0 = recIx[normName(r.nm) + "|" + fs] || recIx[normName(r.nm) + "|" + (fs + 1)] || recIx[normName(r.nm) + "|" + (fs - 1)];
      const nameHit = c0 ? (c0.find(x => x[1] === firstTeam[r.id]) || (c0.length === 1 ? c0[0] : null)) : null; if (nameHit !== idHit) changed++; byId++; REC[r.id] = idHit; continue }
    const c = recIx[normName(r.nm) + "|" + fs] || recIx[normName(r.nm) + "|" + (fs + 1)] || recIx[normName(r.nm) + "|" + (fs - 1)];
    REC[r.id] = recruitByName(c, { id: r.id, ht: (H.ht[r.id] || [])[0], pos: r.pos, tm: firstTeam[r.id], y0: firstSeason[r.id] }, playedAt); if (c && !REC[r.id] && c.length === 1) notHis++;
  }
  log(`recruits: ${byId} matched by athlete id (${changed} differ from the old name match), the rest by name and school; ${notHis} by name alone were another man's`);   /* (Refine 2, audit 2 D2-05) the one-time id-vs-name check stays in the log, no longer a notice on every run */

  /* every player-season → features */
  const confNet = {}; for (const [y, m] of Object.entries(H.adj)) { const by = {}; for (const [, [n, c]] of Object.entries(m)) (by[c] = by[c] || []).push(n || 0); confNet[y] = Object.fromEntries(Object.entries(by).map(([c, a]) => [c, a.reduce((x, z) => x + z, 0) / a.length])) }
  const posHt = { G: 75, F: 79, C: 82 };
  function featuresOf(r, yr) {
    const d = derive(r), a = (H.adj[r.s] || {})[r.tm] || [null, null], ht = (H.ht[r.id] || [])[0], rc = REC[r.id];
    Object.assign(d, { yr, y1: yr === 1 ? 1 : 0, y2: yr === 2 ? 1 : 0, y3: yr === 3 ? 1 : 0, ht: ht || posHt[r.pos] || 78, htMiss: ht ? 0 : 1, net: a[0] ?? -10, confNet: (confNet[r.s] || {})[a[1]] ?? -10, rec: rc ? (rc[2] || 0) : 0, recMiss: rc ? 0 : 1, ptsYr: d.pts40 / yr, blkHt: d.blk40 * ((ht || 78) - 70) / 10 });
    /* five positions (Oct 9 — the owner: "narrow down our ratings and draft profiles more granularly than just the 3 positions") */
    d.p5 = awardPos(r.nm, r.s) || pos5({ pos: r.pos, ht: ht || null, d, listed: rc ? rc[7] : null });   /* the Hall of Fame position awards decide when they name him */ d.pPG = d.p5 === "PG" ? 1 : 0; d.pSG = d.p5 === "SG" ? 1 : 0; d.pSF = d.p5 === "SF" ? 1 : 0; d.pPF = d.p5 === "PF" ? 1 : 0;
    return d;
  }
  const yrOf = r => Math.max(1, Math.min(5, r.s - Math.min(firstSeason[r.id] || r.s, startOf[r.id] || 9999) + 1));
  const TRAIN_FROM = 2012, KNOWN_TO = S - 3;                     // a season's outcome is known three drafts later
  const hist = [];
  for (let y = TRAIN_FROM; y <= S; y++) for (const r of (ALL[y] || [])) {
    if (r.min < 100 || !(H.adj[y] || {})[r.tm]) continue;
    const yr = yrOf(r), d = featuresOf(r, yr), pk = DRAFTED[r.id];
    const later = pk && pk.year >= y;                               // drafted at or after this season
    hist.push({ r, yr, d, x: featVec(d), dr: later ? 1 : 0, r1: later && pk.overall <= 30 ? 1 : 0, lot: later && pk.overall <= 14 ? 1 : 0, pk: later ? pk : null });
  }
  /* standardize on the training rows */
  const train = hist.filter(h => h.r.s <= KNOWN_TO && h.r.min >= 150);
  const mu = FEATS.map((_, j) => train.reduce((a, h) => a + h.x[j], 0) / train.length);
  const sd = FEATS.map((_, j) => Math.sqrt(train.reduce((a, h) => a + (h.x[j] - mu[j]) ** 2, 0) / train.length) || 1);
  const Z = x => x.map((v, j) => (v - mu[j]) / sd[j]);
  for (const h of hist) h.z = Z(h.x);

  /* the held-out test: fit on 2012–2018, score 2019–(S−3), never seen */
  const TEST_FROM = Math.min(2019, KNOWN_TO - 2);
  const tr0 = train.filter(h => h.r.s < TEST_FROM), te0 = train.filter(h => h.r.s >= TEST_FROM);
  const fit = (rows, key) => fitLogistic(rows.map(h => h.z), rows.map(h => h[key]), { epochs: 400 });
  const wt = { dr: fit(tr0, "dr"), r1: fit(tr0, "r1"), lot: fit(tr0, "lot") };
  const score = (w, h) => .25 * predict(w.dr, h.z) + .45 * predict(w.r1, h.z) + .30 * predict(w.lot, h.z);
  const tScores = te0.map(h => score(wt, h));
  const test = { seasons: `${TEST_FROM}–${KNOWN_TO}`, trainSeasons: `${TRAIN_FROM}–${TEST_FROM - 1}`, n: te0.length,
    aucDrafted: r3(auc(te0.map(h => predict(wt.dr, h.z)), te0.map(h => h.dr))), aucR1: r3(auc(te0.map(h => predict(wt.r1, h.z)), te0.map(h => h.r1))), aucLottery: r3(auc(te0.map(h => predict(wt.lot, h.z)), te0.map(h => h.lot))) };
  /* top-N hit rate per test season: of each season's top 30 grades, how many were drafted / first-rounders */
  { const per = {}; te0.forEach((h, i) => (per[h.r.s] = per[h.r.s] || []).push([tScores[i], h])); const rows = [];
    for (const [y, a] of Object.entries(per)) { a.sort((p, q) => q[0] - p[0]); const top = a.slice(0, 30).map(p => p[1]); const drafted = a.filter(p => p[1].dr).length;
      rows.push({ season: +y, top30Drafted: top.filter(h => h.dr).length, top30R1: top.filter(h => h.r1).length, draftedInSeason: drafted }) }
    test.bySeason = rows.sort((a, b) => a.season - b.season) }
  log(`held-out test ${test.seasons}: AUC drafted ${test.aucDrafted}, first round ${test.aucR1}, lottery ${test.aucLottery}`);
  /* the board's fit: every season with a known outcome */
  const W = { dr: fit(train, "dr"), r1: fit(train, "r1"), lot: fit(train, "lot") };
  for (const h of hist) { h.pD = predict(W.dr, h.z); h.pR1 = predict(W.r1, h.z); h.pL = predict(W.lot, h.z); h.m = .25 * h.pD + .45 * h.pR1 + .30 * h.pL }
  /* the NBA combine (Oct 25 — the owner OK'd it after the backtest, job/combtest.mjs: draft odds gain, NBA minutes don't): for a player who went
     to that spring's combine, his drafted / first-round / lottery odds are re-weighed with his athletic score (drills) and his length,
     reach, height and weight — each a percentile within guards, wings or bigs, as the lab's athletic profile rates them. Re-fit every run
     and kept only for a target where the newest classes, held out, come out better on BOTH AUC and log loss; otherwise the board's own
     numbers stand. */
  try { const CB = await getPack("p2000_cbb-combine"); if (CB && CB.rows && CB.rows.length) {
    const nk = n => String(n || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, "").replace(/[^a-z]/g, "");
    const GRP = p => { p = String(p || ""); return !p ? null : /^(PG|SG|G|PG-SG|SG-PG)$/.test(p) ? "G" : /C/.test(p) || /^(PF|PF-SF)$/.test(p) ? "B" : "W" };
    const MS = [["vMax", r => r[13], 0], ["vStand", r => r[12], 0], ["lane", r => r[14], 1], ["sprint", r => r[15], 1], ["len", r => r[7] != null && r[5] != null ? r[7] - r[5] : null, 0], ["reach", r => r[8], 0], ["ht", r => r[5], 0], ["wt", r => r[6], 0]], DRL = ["vMax", "vStand", "lane", "sprint"];
    const DS = {}; for (const g of ["G", "W", "B"]) { DS[g] = {}; const G = CB.rows.filter(r => GRP(r[4]) === g); for (const [k, f] of MS) DS[g][k] = G.map(f).filter(v => v != null).sort((a, b) => a - b) }
    const pc = (g, k, v) => { if (v == null || !g) return null; const A = DS[g][k]; if (!A || A.length < 50) return null; let lo = 0, eq = 0; for (const x of A) { if (x < v) lo++; else if (x === v) eq++ } const q = (lo + eq / 2) / A.length; return MS.find(m => m[0] === k)[2] ? 1 - q : q };
    const byKey = {}; for (const r of CB.rows) byKey[r[0] + "|" + nk(r[3])] = r;
    const cfOf = r => { const g = GRP(r[4]), P = {}; for (const [k, f] of MS) P[k] = pc(g, k, f(r)); const d = DRL.filter(k => P[k] != null), ath = d.length >= 3 ? d.reduce((a, k) => a + P[k], 0) / d.length : null, v = k => P[k] == null ? .5 : P[k];
      return [ath == null ? .5 : ath, ath == null ? 1 : 0, v("len"), v("reach"), v("ht"), v("wt")] };
    const lgt = p => { p = Math.min(.999, Math.max(.001, p)); return Math.log(p / (1 - p)) }, sg = z => 1 / (1 + Math.exp(-z)), dot = (x, w) => x.reduce((a, v, j) => a + v * w[j], 0);
    const A2 = hist.filter(h => byKey[h.r.s + "|" + nk(h.r.nm)]); for (const h of A2) { h.cf = cfOf(byKey[h.r.s + "|" + nk(h.r.nm)]); h.b3 = [1, lgt(h.pD), lgt(h.pR1), lgt(h.pL)] }
    const fitL = (X, y, l2 = .02) => { const k = X[0].length; let w = new Array(k).fill(0); for (let t = 0; t < 40; t++) { const g = new Array(k).fill(0), Hm = Array.from({ length: k }, () => new Array(k).fill(0));
        for (let i = 0; i < X.length; i++) { const q = sg(dot(X[i], w)), e = q - y[i], v = q * (1 - q); for (let a = 0; a < k; a++) { g[a] += e * X[i][a]; for (let b = 0; b < k; b++) Hm[a][b] += v * X[i][a] * X[i][b] } }
        for (let a = 1; a < k; a++) { g[a] += l2 * X.length * w[a]; Hm[a][a] += l2 * X.length } const M2 = Hm.map((r, i) => [...r, g[i]]), n = k;
        for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M2[r][c]) > Math.abs(M2[p][c])) p = r; [M2[c], M2[p]] = [M2[p], M2[c]]; if (Math.abs(M2[c][c]) < 1e-12) continue; for (let r = 0; r < n; r++) if (r !== c) { const f = M2[r][c] / M2[c][c]; for (let j = c; j <= n; j++) M2[r][j] -= f * M2[c][j] } }
        const d = M2.map((r, i) => Math.abs(r[i]) < 1e-12 ? 0 : r[n] / r[i]); w = w.map((x, j) => x - d[j]); if (d.reduce((a, x) => a + Math.abs(x), 0) < 1e-8) break } return w };
    const llf = (P, y) => -P.reduce((a, q, i) => { q = Math.min(.999, Math.max(.001, q)); return a + (y[i] ? Math.log(q) : Math.log(1 - q)) }, 0) / P.length;
    const known = A2.filter(h => h.r.s <= KNOWN_TO), ys = [...new Set(known.map(h => h.r.s))].sort((a, b) => a - b), cut = ys[Math.floor(ys.length * .6)];
    const CMB = { n: A2.length, known: known.length, test: `${cut}–${KNOWN_TO}` };
    for (const [key, pf] of [["dr", "pD"], ["r1", "pR1"], ["lot", "pL"]]) { const tr = known.filter(h => h.r.s < cut), te = known.filter(h => h.r.s >= cut); if (tr.length < 150 || te.length < 60) { CMB[key] = { skip: 1 }; continue }
      const yv = te.map(h => h[key]), wb = fitL(tr.map(h => h.b3), tr.map(h => h[key])), wc = fitL(tr.map(h => [...h.b3, ...h.cf]), tr.map(h => h[key]));
      const pb = te.map(h => sg(dot(h.b3, wb))), pcm = te.map(h => sg(dot([...h.b3, ...h.cf], wc))), r3x = v => Math.round(1000 * v) / 1000;
      const R = { base: [r3x(auc(pb, yv)), r3x(llf(pb, yv))], comb: [r3x(auc(pcm, yv)), r3x(llf(pcm, yv))] }; R.adopted = R.comb[0] > R.base[0] && R.comb[1] < R.base[1]; CMB[key] = R;
      if (R.adopted) { const wa = fitL(known.map(h => [...h.b3, ...h.cf]), known.map(h => h[key])); for (const h of A2) { h[pf] = sg(dot([...h.b3, ...h.cf], wa)); h.cmb = 1 } } }
    for (const h of A2) if (h.cmb) { if (h.pR1 > h.pD) h.pR1 = h.pD; if (h.pL > h.pR1) h.pL = h.pR1; h.m = .25 * h.pD + .45 * h.pR1 + .30 * h.pL }
    test.combine = CMB; log(`combine in the draft odds: ${JSON.stringify(CMB)}`); console.log(`::notice title=combine in the draft odds::${JSON.stringify(CMB)}`) } } catch (e) { log("combine in the draft odds: " + e.message) }
  /* the 0–100 grade: percentile of the combined chance among every player-season since 2012 */
  const allM = hist.filter(h => h.r.min >= 150).map(h => h.m).sort((a, b) => a - b);
  const pct0 = m => { let lo = 0, hi = allM.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (allM[mid] < m) lo = mid + 1; else hi = mid } return 100 * lo / allM.length };
  const pct = pct0;
  /* spread the top: 1 − (1 − percentile)^0.35, so the ~2% who get drafted aren't all a 99 (99.99th pct → 96, 99.5th → 85, 97.5th → 73,
     90th → 55, 50th → 22) */
  const grade = m => Math.min(99, Math.round(100 * (1 - Math.pow(1 - pct(m) / 100.0001, .35))));
  const PROF = ["Lottery", "Round 1", "Round 2", "Fringe", "Undrafted"];
  const profileOf = h => h.pL >= .4 ? "Lottery" : h.pR1 >= .45 ? "Round 1" : h.pD >= .45 ? "Round 2" : h.pD >= .15 ? "Fringe" : "Undrafted";

  /* the freshmen fit: recruiting rank alone → drafted / first round / lottery (classes with a known outcome) */
  const recRows = [];
  for (const [y, list] of Object.entries(H.rec)) { if (+y + 1 > KNOWN_TO || +y < 2009) continue;
    for (const r of list) { if (!r[2]) continue; const ids = byName[r[0]]; let id = null; if (ids) for (const c of ids) if (firstTeam[c] === r[1] || ids.size === 1) id = c; const pk = id && DRAFTED[id];
      recRows.push({ x: [r[2] || 0, Math.log(r[4] || 300), r[3] || 0], dr: pk ? 1 : 0, r1: pk && pk.overall <= 30 ? 1 : 0, lot: pk && pk.overall <= 14 ? 1 : 0 }) } }
  const rmu = [0, 1, 2].map(j => recRows.reduce((a, h) => a + h.x[j], 0) / (recRows.length || 1)), rsd = [0, 1, 2].map(j => Math.sqrt(recRows.reduce((a, h) => a + (h.x[j] - rmu[j]) ** 2, 0) / (recRows.length || 1)) || 1);
  const RZ = x => x.map((v, j) => (v - rmu[j]) / rsd[j]); recRows.forEach(h => h.z = RZ(h.x));
  const RW = recRows.length > 200 ? { dr: fit(recRows, "dr"), r1: fit(recRows, "r1"), lot: fit(recRows, "lot") } : null;

  /* comparison bands: what drafted (by range) and undrafted players looked like, by position and class */
  const BAND_STATS = ["pts40", "reb40", "ast40", "stl40", "blk40", "tov40", "ts", "tpp", "tpr", "ftp", "ftr", "usg", "ortg", "ws40", "porp", "ht", "net"];
  const bands = {};
  for (const h of hist) { if (h.r.s > KNOWN_TO || h.r.min < 400) continue;
    const b = h.lot ? "L" : h.r1 ? "R1" : h.dr ? "R2" : "U"; const k = h.d.p5 + Math.min(4, h.yr);
    const B = (bands[k] = bands[k] || { L: { n: 0 }, R1: { n: 0 }, R2: { n: 0 }, U: { n: 0 } })[b]; B.n++; for (const s of BAND_STATS) B[s] = (B[s] || 0) + h.d[s] }
  for (const k in bands) for (const b in bands[k]) { const B = bands[k][b]; for (const s of BAND_STATS) B[s] = B.n ? r3(B[s] / B.n) : null }
  /* percentiles by position (the Grade column): 21 cut points per stat */
  const QS = {};
  for (const pos of ["PG", "SG", "SF", "PF", "C"]) { const rows = hist.filter(h => h.d.p5 === pos && h.r.min >= 400 && h.r.s <= S - 1); QS[pos] = {};
    for (const s of BAND_STATS) { const v = rows.map(h => h.d[s]).sort((a, b) => a - b); QS[pos][s] = Array.from({ length: 21 }, (_, i) => r3(v[Math.min(v.length - 1, Math.floor(i / 20 * (v.length - 1)))])) } }

  /* comps: the six closest past player-seasons, same position, class within one */
  const CF = ["pts40", "reb40", "ast40", "stl40", "blk40", "tov40", "ts", "tpr", "tpp", "ftr", "usg", "ht", "ws40", "net"], CW = [1.3, 1, 1.1, .7, .8, .6, 1, .9, .6, .5, .9, 1, .9, .6];
  const pool0 = hist.filter(h => h.r.s < S && h.r.min >= 400);
  const cmu = CF.map(k => pool0.reduce((a, h) => a + h.d[k], 0) / pool0.length), csd = CF.map((k, j) => Math.sqrt(pool0.reduce((a, h) => a + (h.d[k] - cmu[j]) ** 2, 0) / pool0.length) || 1);
  const cvec = d => CF.map((k, j) => (d[k] - cmu[j]) / csd[j] * CW[j]);
  for (const h of pool0) h.cv = cvec(h.d);
  const byPos = { PG: [], SG: [], SF: [], PF: [], C: [] }; for (const h of pool0) byPos[h.d.p5].push(h);
  const outcome = h => { const pk = DRAFTED[h.r.id], nb = NBA_BY_CID[h.r.id]; if (pk) return { y: pk.year, pk: pk.overall, nba: pk.draftTeam, tag: nb ? nb.tag.t : null };
    if (nb) return { u: 1, tag: nb.tag.t }; return h.r.s <= KNOWN_TO ? { u: 1 } : { tbd: 1 } };
  function comps(h) {
    const v = cvec(h.d), out = [];
    for (const c of byPos[h.d.p5]) { if (c.r.id === h.r.id || Math.abs(c.yr - h.yr) > 1) continue; let d2 = 0; for (let j = 0; j < v.length; j++) d2 += (v[j] - c.cv[j]) ** 2; out.push([d2, c]) }
    out.sort((a, b) => a[0] - b[0]); const seen = new Set(), res = [];
    for (const [d2, c] of out) { if (seen.has(c.r.id)) continue; seen.add(c.r.id); res.push({ id: c.r.id, nm: c.r.nm, s: c.r.s, tm: c.r.tm, yr: c.yr, sim: Math.max(1, Math.round(100 * Math.exp(-d2 / 14))), ...outcome(c) }); if (res.length >= 6) break }
    return res;
  }

  /* ---------- the board ---------- */
  const portal = await cb("/recruiting/portal", { year: S });
  const portalNext = [];
  /* the transfer cycle (Oct 26 — the owner: "the boards should just show the players that transferred to new schools or are still in the portal
     for this season … when the next window opens the ones that transferred should cycle out … and gather new players as they enter"):
     the newest portal year with 50+ entries is the cycle (next spring's window takes over once it has 50); each player keeps the day we
     first saw him, so the list grows as players enter. p2000_cbb-portal { y, at, rows: [[name, pos, stars, fromId, fromName, toId, toName, firstSeen]] } */
  try { const old = await getPack("p2000_cbb-portal").catch(() => null), seen = {};
    if (old && old.rows) for (const r of old.rows) seen[old.y + "|" + r[0] + "|" + r[3]] = r[7];
    let cyc = null; for (const y of [S + 1, S, S - 1]) { const L = y === S ? portal : await cb("/recruiting/portal", { year: y }).catch(() => []); if ((L || []).length >= 50) { cyc = { y, L }; break } }
    if (cyc) { const today = new Date().toISOString().slice(0, 10), rows = cyc.L.map(p => { const nm = (p.firstName + " " + p.lastName).trim(), o = p.origin || {}, d = p.destination || {};
        return [nm, p.position || "", p.stars || null, o.id || null, o.name || "", d.id || null, d.name || "", seen[cyc.y + "|" + nm + "|" + (PORTAL_ID[o.id] || o.id || null)] || seen[cyc.y + "|" + nm + "|" + (o.id || null)] || (p.transferDate ? String(p.transferDate).slice(0, 10) : today)] });
      const fx = fixPortal(rows, { y: cyc.y, S, played: inSeason ? rowsS : [], nameOf: id => (TEAM[id] || {}).school });
      log(`portal: ${fx.back} back at the school they entered from (they've played for it this season), ${fx.self} double rows out, ${fx.fixed} schools put right`);
      await putPack("p2000_cbb-portal", { y: cyc.y, at: Date.now(), rows: fx.rows }); log(`portal: ${cyc.y} window — ${fx.rows.length} entered, ${fx.rows.filter(r => !r[5]).length} still in the portal`) } }
  catch (e) { log("portal cycle: " + e.message) }
  const PORT = {}; for (const p of portal) { const nm = normName(p.firstName + " " + p.lastName), from = (p.origin || {}).id; const c = byNameTeam[nm + "|" + from]; if (c) PORT[c[0].id] = p }
  const lastRow = {}; for (const r of rowsS) if (!lastRow[r.id] || r.min > lastRow[r.id].min) lastRow[r.id] = r;
  const H_S = Object.fromEntries(hist.filter(h => h.r.s === S).map(h => [h.r.id + "|" + h.r.tm, h]));
  const board = [];
  const CLS = ["FR", "SO", "JR", "SR", "GR"];
  /* career totals (every Division I season since 2008) — the tiles show last season and the career side by side */
  const CAR = {}; for (const [y, rows] of Object.entries(ALL)) for (const x of rows) { if (!x.g) continue; for (const id of idsOf(x.id)) { const c = CAR[id] = CAR[id] || { g: 0, gs: 0, n: 0, min: 0, pts: 0 }; c.g += x.g; c.gs += x.gs; c.n++; c.min += x.min; c.pts += x.pts } }
  /* this season's line from a stats row, for rows that carry no graded line of their own (Nov 29 — the owner: "well thats an issue", on
     freshmen and players with no stats on file showing nothing after 7 games; asked "add this season's line … run it once": "Yes, fix and
     run it"). Additive: the grade, the id and the board place are unchanged */
  const sLine = r => ({ g: r.g, gs: r.gs, min: r.min, pts: r.pts, reb: r.reb, orb: r.orb, ast: r.ast, stl: r.stl, blk: r.blk, tov: r.tov, pf: r.pf, fgm: r.fgm, fga: r.fga, tpm: r.tpm, tpa: r.tpa, ftm: r.ftm, fta: r.fta, usg: r1(r.usg), ortg: r1(r.ortg), drtg: r1(r.drtg), porp: r1(r.porp), ws: r1(r.ws), ws40: r3(r.ws40), wso: r1(r.wso), wsd: r1(r.wsd) });
  const nowOf = r => inSeason && r && r.s === S && r.g > 0 && r.min > 0 ? { now: sLine(r) } : {};
  /* his grade with last season in it (mixLast): r, h this season's row and its graded line (none under 100 minutes: worked out here) · ph last season's graded line */
  const chances = (r, h) => { if (h) return h; const z = Z(featVec(featuresOf(r, yrOf(r)))); return { pD: predict(W.dr, z), pR1: predict(W.r1, z), pL: predict(W.lot, z) } };
  const mixG = (r, h, ph) => { if (!inSeason || !ph || !r || r.s !== S || !(r.min >= 20)) return null; const x = mixLast(chances(r, h), ph, r.min); return { score: grade(x.m), pD: r3(x.pD), pR1: r3(x.pR1), pL: r3(x.pL), prof: profileOf(x), mx: x.mx } };
  const lastOf = pid => { const pr = pid && prevRow[pid], ph = pr && pr.min >= 150 ? H_P[pr.id + "|" + pr.tm] : null; return ph || null };
  const statEntry = (r, h, tm, extra = {}, ahead = off) => { const pt = PORT[r.id], ro = RO[r.id] || {}, hw = H.ht[r.id] || [], rc = REC[r.id], yrNext = Math.min(5, ahead ? h.yr + 1 : h.yr);
    return { id: r.id, nm: r.nm, pos: r.pos, posFull: ro.posFull || "", tm, from: tm !== r.tm ? r.tm : null, portal: pt ? { to: pt.destination ? pt.destination.id : null, toName: pt.destination ? pt.destination.name : null, el: pt.eligibility || null } : null,
      cls: CLS[Math.min(4, yrNext - 1)], yr: yrNext, ht: hw[0] || null, wt: hw[1] || null, home: ro.home || "", jersey: ro.jersey || "",
      rec: rc ? { r: r3(rc[2]), st: rc[3], rk: rc[4] } : null,
      s: { g: r.g, gs: r.gs, min: r.min, pts: r.pts, reb: r.reb, orb: r.orb, ast: r.ast, stl: r.stl, blk: r.blk, tov: r.tov, pf: r.pf, fgm: r.fgm, fga: r.fga, tpm: r.tpm, tpa: r.tpa, ftm: r.ftm, fta: r.fta, usg: r1(r.usg), ortg: r1(r.ortg), drtg: r1(r.drtg), porp: r1(r.porp), ws: r1(r.ws), ws40: r3(r.ws40), wso: r1(r.wso), wsd: r1(r.wsd) },
      d: Object.fromEntries(BAND_STATS.map(k => [k, r3(h.d[k])])),
      g: { score: grade(h.m), ...inOrder(h), prof: profileOf(h), ...(h.cmb ? { cmb: 1 } : {}) },
      comps: r.min >= 250 ? comps(h) : [], p5: h.d.p5, car: CAR[r.id] || null, ...extra } };
  const recGrade = rc => { const z = RZ([rc.rating || 0, Math.log(rc.ranking || 300), rc.stars || 0]); const pD = predict(RW.dr, z), pR1 = predict(RW.r1, z), pL = predict(RW.lot, z), m = .25 * pD + .45 * pR1 + .30 * pL;
    return { score: grade(m), ...inOrder({ pD, pR1, pL }), prof: profileOf({ pD, pR1, pL }), recOnly: 1 } };
  /* ESPN's current rosters are the truth for who is where (job/cbbespn.mjs): every listed player, his stats from last season wherever he
     played them, incoming freshmen graded from their recruiting rank, anyone else listed with no grade yet */
  let ESPN = { rosters: {} }; try { ESPN = await fetchRosters({ teams: teamsRaw.filter(t => D1.has(t.id)), log }) } catch (e) { log("ESPN rosters: " + e.message) }
  const useEspn = Object.keys(ESPN.rosters).length >= .8 * D1.size;   /* most of Division I answered */
  /* the first weeks of a season (Oct 13 opening-night check — this path had never run live): a player is graded on last season's numbers
     until he has EARLY minutes this season; a freshman keeps his recruiting grade until then. Without it, one game decided the board and
     nearly everyone under 100 minutes had no grade at all */
  const EARLY = 150, prevRow = {}, H_P = {};
  if (inSeason) { for (const r of (ALL[S - 1] || [])) if (!prevRow[r.id] || r.min > prevRow[r.id].min) prevRow[r.id] = r; for (const h of hist) if (h.r.s === S - 1) H_P[h.r.id + "|" + h.r.tm] = h }
  const rowByName = {}; for (const r of [...rowsS, ...(inSeason ? Object.values(prevRow) : [])]) (rowByName[normName(r.nm)] = rowByName[normName(r.nm)] || []).push(r);
  const recByName = {}; for (const rc of recFresh) recByName[normName(rc.name)] = rc;
  const usedRec = new Set();
  if (useEspn) { const USED = new Set();
    /* Oct 23 (the owner: "michigan state for sure has more guys"): transfers the portal list missed (Kaleb Glenn) came through with no stats. A
       last try: a non-freshman whose name is on exactly one roster in the country and on exactly one stats row, from a team whose roster no
       longer lists him — he moved, and those are his numbers */
    const ESPN_NM = {}, ROST_NM = {}; for (const [t, L] of Object.entries(ESPN.rosters)) { const set = ROST_NM[t] = new Set(); for (const x of L) { const n = normName(x.nm); set.add(n); ESPN_NM[n] = (ESPN_NM[n] || 0) + 1 } }
    let movedHits = 0;
    for (const [tidS, list] of Object.entries(ESPN.rosters)) { const tid = +tidS;
      for (const a of list) {
        let cid = sidToCbbd[a.eid] || null; let r = cid ? lastRow[cid] : null;
        /* no id match: the same name on this team, or a portal move from elsewhere to this team (a bare name match across the country put
           one Trent Perry's stats on another) */
        if (!r) { const c = (rowByName[normName(a.nm)] || []).filter(x => x.tm === tid || (PORT[x.id] && PORT[x.id].destination && PORT[x.id].destination.id === tid)); if (c.length === 1) { r = lastRow[c[0].id] || c[0]; cid = r.id }
          else if (!c.length && a.cls && a.cls !== "FR") { const n = normName(a.nm), all = rowByName[n] || [], ids = [...new Set(all.map(x => x.id))];
            if (ids.length === 1 && ESPN_NM[n] === 1) { const x = lastRow[ids[0]] || all[0]; if (x.tm !== tid && !(ROST_NM[x.tm] && ROST_NM[x.tm].has(n))) { r = x; cid = r.id; movedHits++ } } } }
        if (r && USED.has(r.id)) r = null; if (r) USED.add(r.id);
        const pid = r ? r.id : cid; if (r && r.s !== S) r = lastRow[r.id] || null;   /* a name match on last season's row */
        const h = r ? H_S[r.id + "|" + r.tm] : null;
        const espn = { cls: a.cls || undefined, jersey: a.jersey || undefined, inj: a.inj || undefined, eid: a.eid };
        if (inSeason && !(r && h && r.min >= EARLY)) { const pr = pid ? prevRow[pid] : null, ph = pr ? H_P[pr.id + "|" + pr.tm] : null;
          if (pr && ph && pr.min >= 150) { const e = statEntry(pr, ph, tid, { prev: S - 1, now: r ? statEntry(r, h || ph, tid, {}).s : null }, true);   /* now: this season's full line (Nov 17 — the owner: "we are now in the new season. we should be showing stats like it"); the grade mixes the two, mixLast */ const g = mixG(r, h, ph); if (g) e.g = g;
            if (a.jersey) e.jersey = a.jersey; if (a.inj) e.inj = a.inj; if (a.ht && !e.ht) e.ht = a.ht; if (a.wt && !e.wt) e.wt = a.wt; e.eid = a.eid; board.push(e); continue } }
        if (r && h && r.min >= 20 && !(inSeason && r.min < EARLY && recByName[normName(a.nm)])) { const e = statEntry(r, h, tid, {}), g = mixG(r, h, lastOf(pid)); if (g) e.g = g; /* class: ours (seasons played) — ESPN's preseason lists still carry last season's class */ if (a.jersey) e.jersey = a.jersey; if (a.inj) e.inj = a.inj; if (a.ht && !e.ht) e.ht = a.ht; if (a.wt && !e.wt) e.wt = a.wt; e.eid = a.eid; board.push(e); continue }
        const rc = recByName[normName(a.nm)];
        if (rc && RW && !usedRec.has(rc.id) && ((rc.committedTo || {}).id === tid || !a.cls || a.cls === "FR")) { usedRec.add(rc.id);   /* the recruit must be headed here (two Marcus Johnsons shared one recruit id) */
          board.push({ id: "r" + rc.id, eid: a.eid, cid: pid || undefined /* his stats number, so the page finds his game log (Dec 23) */, nm: a.nm, pos: posGroup(rc.position || a.pos), posFull: rc.position || a.pos || "", tm: tid, from: (rc.committedTo || {}).id && rc.committedTo.id !== tid ? rc.committedTo.id : null, fr: 1, cls: a.cls || "FR", yr: 1,
          ht: a.ht || rc.heightInches || null, wt: a.wt || rc.weightPounds || null, home: a.home || (rc.hometown ? [rc.hometown.city, rc.hometown.state].filter(Boolean).join(", ") : ""), hs: rc.school || "", jersey: a.jersey || "", inj: a.inj || undefined,
          rec: { r: r3(rc.rating), st: rc.stars, rk: rc.ranking }, s: null, d: { ht: a.ht || rc.heightInches || null }, g: recGrade(rc), comps: [], ...nowOf(r) }); continue }
        /* listed, but no Division I stats and not a ranked recruit (walk-ons, internationals, players from other levels) */
        board.push({ id: "e" + a.eid, eid: a.eid, cid: pid || undefined /* Oct 24: his CBBD id when known, so a player back from a missed season finds his last full one (coach extras prev) */, nm: a.nm, pos: posGroup(a.pos), posFull: a.pos || "", tm: tid, from: null, cls: a.cls || "FR", yr: 1, ht: a.ht, wt: a.wt, home: a.home, jersey: a.jersey || "", inj: a.inj || undefined, nodata: 1, s: null, d: { ht: a.ht }, g: { score: 0, pD: 0, pR1: 0, pL: 0, prof: "Undrafted", none: 1 }, comps: [], ...nowOf(r) });
      } }
    /* a man who's playing this season but isn't on ESPN's roster page (Dec 23: Boston College's Zak Smrekar, 33 minutes a game in all 12, had no page; ten men in all) */
    { const X = unlisted(Object.values(lastRow), { S, D1, USED, eids: new Set(Object.values(ESPN.rosters).flat().map(a => String(a.eid))), names: Object.fromEntries(Object.entries(ESPN.rosters).map(([t, L]) => [t, L.map(a => a.nm)])) }), Y = inSeason ? X.filter(r => H_S[r.id + "|" + r.tm]) : [], Z = inSeason ? X.filter(r => !H_S[r.id + "|" + r.tm]) : []; const UN = JSON.parse((await import("node:fs")).readFileSync(new URL("./cbb-unlisted.json", import.meta.url), "utf8")).m, sch = r => (TEAM[r.tm] || {}).school;
      for (const r of Z) { const rc = recByName[normName(r.nm)], fr = rc && RW && !usedRec.has(rc.id) && (rc.committedTo || {}).id === r.tm, e = fewMin(r, yrOf(r), nowOf(r)); if (fr) usedRec.add(rc.id);   /* a ranked recruit keeps his recruiting grade till he has the minutes, like a listed freshman */
        board.push(schoolSays(fr ? { ...e, id: "r" + rc.id, fr: 1, cls: "FR", yr: 1, nodata: undefined, posFull: rc.position || "", ht: rc.heightInches || null, wt: rc.weightPounds || null, home: rc.hometown ? [rc.hometown.city, rc.hometown.state].filter(Boolean).join(", ") : "", hs: rc.school || "", rec: { r: r3(rc.rating), st: rc.stars, rk: rc.ranking }, d: { ht: rc.heightInches || null }, g: recGrade(rc) } : e, sch(r), UN)) }   /* under 100 minutes he has no grade yet, and was left off for it (Dec 27: Illinois's Morillo, UC Davis's Jones, Hawai'i's Leyrolles) */
      for (const r of Y) { const h = H_S[r.id + "|" + r.tm], g = mixG(r, h, lastOf(r.id)); board.push(schoolSays({ ...statEntry(r, h, r.tm, r.sid ? { eid: String(r.sid) } : {}), ...(g ? { g } : {}) }, sch(r), UN)) }
      log(`ESPN rosters: ${Y.length} men playing this season aren't on one, added from their stats: ${Y.slice(0, 15).map(r => r.nm).join(", ")}`); if (Z.length) log(`ESPN rosters: ${Z.length} more under 100 minutes, added with no grade yet: ${Z.slice(0, 30).map(r => `${r.nm} (${r.min})`).join(", ")}`) }
    log(`ESPN rosters: ${movedHits} moved players matched to last season's stats by a unique name`)
  } else for (const r of Object.values(lastRow)) {
    /* no ESPN lists: last season's players, minus NBA draftees and (off-season) anyone out of eligibility (four seasons played, or five since his first) */
    if (r.min < 100 || !D1.has(r.tm)) continue;
    const h = H_S[r.id + "|" + r.tm]; if (!h) continue;
    const pk = DRAFTED[r.id]; if (off && pk && pk.year >= S) continue;
    const played = Object.values(ALL).filter(rows => rows.some(x => x.id === r.id && x.g > 0)).length; if (off && (played >= 4 || h.yr >= 5)) continue;
    const pt = PORT[r.id]; const nowTeam = off && pt && pt.destination && pt.destination.id ? pt.destination.id : r.tm;
    board.push(statEntry(r, h, nowTeam));
  }
  /* incoming freshmen (off-season only): graded on recruiting rank alone until they play */
  if (off && RW && !useEspn) for (const rc of recFresh) {
    const to = (rc.committedTo || {}).id; if (!to || !D1.has(to) || !rc.rating) continue;
    const z = RZ([rc.rating || 0, Math.log(rc.ranking || 300), rc.stars || 0]); const pD = predict(RW.dr, z), pR1 = predict(RW.r1, z), pL = predict(RW.lot, z), m = .25 * pD + .45 * pR1 + .30 * pL;
    board.push({ id: "r" + rc.id, nm: rc.name, pos: posGroup(rc.position), posFull: rc.position || "", tm: to, from: null, fr: 1, cls: "FR", yr: 1, ht: rc.heightInches || null, wt: rc.weightPounds || null,
      home: rc.hometown ? [rc.hometown.city, rc.hometown.state].filter(Boolean).join(", ") : "", hs: rc.school || "", rec: { r: r3(rc.rating), st: rc.stars, rk: rc.ranking },
      s: null, d: { ht: rc.heightInches || null }, g: { score: grade(m), ...inOrder({ pD, pR1, pL }), prof: profileOf({ pD, pR1, pL }), recOnly: 1 }, comps: [] });
  }
  for (const p of board) if (!p.p5) p.p5 = awardPos(p.nm, S) || pos5({ pos: p.pos, ht: p.ht, d: p.s ? p.d : null, listed: (REC[p.id] && REC[p.id][7]) || p.posFull });
  board.sort((a, b) => b.g.score - a.g.score || (b.g.pR1 - a.g.pR1) || (a.nodata ? 1 : 0) - (b.nodata ? 1 : 0));
  /* the tags are capped by rank, so a class can't have far more "lottery" or "first round" players than a draft takes from college
     (about 11 of the 14 lottery picks and 24 of 30 first-rounders have been college players since 2015) */
  const CAP = [18, 36, 72, 140];
  board.forEach((p, i) => { const capIx = CAP.findIndex(c => i < c); const capLab = capIx < 0 ? 4 : capIx; const mine = PROF.indexOf(p.g.prof); p.g.prof = PROF[Math.max(mine, capLab)] });
  log(`board: ${board.length} players (${board.filter(p => p.fr).length} incoming freshmen)`);

  /* careers: every season of every board player */
  const careers = {};
  const ids = new Set(board.map(p => p.id));
  for (const [y, rows] of Object.entries(ALL)) for (const r of rows) if (r.min > 0) for (const id of idsOf(r.id)) if (ids.has(id))
    (careers[id] = careers[id] || []).push([+y, r.tm, r.g, r.gs, r.min, r.pts, r.reb, r.ast, r.stl, r.blk, r.tov, r.fgm, r.fga, r.tpm, r.tpa, r.ftm, r.fta, r1(r.usg), r1(r.ortg), r1(r.ws), r3(r.ws40)]);
  for (const k in careers) careers[k].sort((a, b) => a[0] - b[0]);

  /* ---------- teams ---------- */
  const games = [];
  for (const y of off ? [S, S + 1] : [S]) for (const [a, b] of ranges(y, 31)) games.push(...await cb("/games", { season: y, startDateRange: a, endDateRange: b }));   /* CBBD answers at most 3,000 rows: a month at a time */
  const seen = new Set(), G = games.filter(g => !seen.has(g.id) && seen.add(g.id));
  /* Nov 16: games CBBD left at "scheduled" after their day — ESPN's date or status (job/cbbstale.mjs) */
  try { const { fixStale } = await import("./cbbstale.mjs"); await fixStale(G, { log }) } catch (e) { log("stale games: " + e.message) }
  const isAP = p => /ap/i.test(p.pollType || "");
  const pollsAll = await cb("/rankings", { season: NEXT }).catch(() => []), polls = pollsAll.filter(isAP);
  /* the full AP and Coaches polls for the Polls page (Oct 17 — basketball catching up to football's AP / Coaches page): the latest week of each,
     every ranked team with rank, first-place votes and points, and its rank the week before (movement) */
  /* before the new season's first poll, last season's final polls stand in (marked with their season) */
  const pollSrc = pollsAll.length ? [NEXT, pollsAll] : off ? [S, await cb("/rankings", { season: S }).catch(() => [])] : [NEXT, []];
  const pollPack = (() => { const out = { season: pollSrc[0] }; for (const [k, re] of [["ap", /ap/i], ["coaches", /coach/i]]) { const P = pollSrc[1].filter(p => re.test(p.pollType || ""));
      if (!P.length) continue; const wkOf = p => (p.seasonType === "postseason" ? 100 : 0) + (p.week || 0), wks = [...new Set(P.map(wkOf))].sort((a, b) => a - b), w = wks[wks.length - 1], pw = wks[wks.length - 2];
      const prev = Object.fromEntries(P.filter(p => wkOf(p) === pw).map(p => [p.teamId, p.ranking]));
      const cur = P.filter(p => wkOf(p) === w).sort((a, b) => (a.ranking || 99) - (b.ranking || 99));
      out[k] = { week: w >= 100 ? "final" : w, date: (cur[0] && cur[0].pollDate) || null, name: (cur[0] && cur[0].pollType) || k, rows: cur.map(p => [p.teamId, p.ranking, p.firstPlaceVotes || 0, p.points || 0, prev[p.teamId] ?? null]) } }
    return out })();
  const pollsLast = off ? (await cb("/rankings", { season: S }).catch(() => [])).filter(isAP) : [];
  const latestPoll = arr => { if (!arr.length) return {}; const wk = Math.max(...arr.map(p => (p.seasonType === "postseason" ? 100 : 0) + (p.week || 0))); return Object.fromEntries(arr.filter(p => (p.seasonType === "postseason" ? 100 : 0) + (p.week || 0) === wk).map(p => [p.teamId, p.ranking])) };
  const AP = latestPoll(polls), APlast = latestPoll(pollsLast);
  const tstats = await cb("/stats/team/season", { season: S });
  const TST = Object.fromEntries(tstats.map(t => [t.teamId, t]));
  if (!off) { const lg = leagueGames(G, S, id => (ADJ[id] || {}).conference || (TEAM[id] || {}).conference); if (lg.length) log(`league games our source leaves unmarked: ${lg.length} (${lg.slice(0, 24).join(" ")})`) }   /* (Dec 25) before anything reads the mark */
  /* conference-tournament games, so conference records are the regular season only */
  const TOURN = confTourneyIds(G.filter(g => g.season === S).map(g => [g.id, String(g.startDate).slice(0, 10), g.homeTeamId, g.awayTeamId, g.homePoints, g.awayPoints, g.neutralSite ? 1 : 0, g.conferenceGame ? 1 : 0]), id => (ADJ[id] || {}).conference || (TEAM[id] || {}).conference);   /* the conference he played in that season first: by today's, 73 teams' last-season conference records left out regular games (Dec 24) */
  /* our own ratings (Oct 21, job/cbbrate.mjs): offense, defense, net and tempo per 100 possessions, adjusted for opponent and home court;
     the lab shows them and the lab's pick uses them (live keeps CBBD's until the owner promotes it). Worked out once, after the games step has
     its results cache (a first run fills every finished season; after that only this season is read) */
  let OWN_P = null; const ownOnce = () => OWN_P || (OWN_P = import("./cbbrate.mjs").then(m => m.ownRatings({ cb, getPack, putPack, log, NEXT, G, D1 })).catch(e => { log("own ratings: " + e.message); return null }));
  const teams = {};
  for (const id of D1) {
    const t = TEAM[id] || {}, a = ADJ[id] || {}, ts = TST[id] || {};
    const gs = G.filter(g => g.season === S && (g.homeTeamId === id || g.awayTeamId === id) && g.status === "final");
    let w = 0, l = 0, cw = 0, cl = 0; const res = [];
    for (const g of gs.sort((p, q) => new Date(p.startDate) - new Date(q.startDate))) { const home = g.homeTeamId === id; const won = g.homePoints != null && g.awayPoints != null ? (home ? g.homePoints > g.awayPoints : g.awayPoints > g.homePoints) : home ? g.homeWinner : g.awayWinner; won ? w++ : l++;   /* from the score: a blank winner flag counted as a loss (Baylor, Dec 21) */ if (g.conferenceGame && g.seasonType !== "postseason" && !g.tournament && !TOURN.has(g.id)) won ? cw++ : cl++;   /* conference record: not the conference tournament */
      res.push([etDay(g.startDate), home ? g.awayTeamId : g.homeTeamId, g.neutralSite ? 0 : home ? 1 : -1, home ? g.homePoints : g.awayPoints, home ? g.awayPoints : g.homePoints, g.tournament || (g.seasonType === "postseason" ? "Post" : "")]) }
    const next = G.filter(g => g.season === NEXT && NEXT !== S && (g.homeTeamId === id || g.awayTeamId === id)).sort((p, q) => new Date(p.startDate) - new Date(q.startDate)).map(g => { const home = g.homeTeamId === id; return [g.startDate.slice(0, 16), home ? g.awayTeamId : g.homeTeamId, g.neutralSite ? 0 : home ? 1 : -1, g.status, home ? g.homePoints : g.awayPoints, home ? g.awayPoints : g.homePoints] });
    const u = ts.teamStats || {}, o = ts.opponentStats || {};
    teams[id] = { id, sid: t.sourceId ? String(t.sourceId) : undefined, nm: t.school, mascot: t.mascot, ab: t.abbreviation, c1: t.primaryColor, c2: t.secondaryColor, conf: t.conference || a.conference, venue: t.currentVenue, city: [t.currentCity, t.currentState].filter(Boolean).join(", "),
      /* our ratings for the season this pack shows (S: last season's final in the off-season), and next season's starting point */
      adj: a.offensiveRating ? { o: r1(a.offensiveRating), d: r1(a.defensiveRating), n: r1(a.netRating), ro: (a.rankings || {}).offense, rd: (a.rankings || {}).defense, rn: (a.rankings || {}).net } : null, srs: r1(SRS[id]),
      /* the season's box-score totals, for and against (Oct 25 — the owner: the team lists need free throws, turnovers and the rest) */
      bx: (() => { const N = v => v == null ? null : typeof v === "object" ? (v.total ?? v.made ?? null) : +v, one = X => X && Object.keys(X).length ? { pts: N(X.points), fgm: N(X.fieldGoals && X.fieldGoals.made), fga: N(X.fieldGoals && X.fieldGoals.attempted), tpm: N(X.threePointFieldGoals && X.threePointFieldGoals.made), tpa: N(X.threePointFieldGoals && X.threePointFieldGoals.attempted),
          ftm: N(X.freeThrows && X.freeThrows.made), fta: N(X.freeThrows && X.freeThrows.attempted), reb: N(X.rebounds), oreb: N(X.rebounds && X.rebounds.offensive), dreb: N(X.rebounds && X.rebounds.defensive), ast: N(X.assists), stl: N(X.steals), blk: N(X.blocks), tov: N(X.turnovers), pf: N(X.fouls) } : null;
        const u0 = one(u); return u0 ? { g: ts.games || gs.length || null, ...u0, opp: one(o) } : null })(),
      rec: [w, l, cw, cl], ap: AP[id] || null, apLast: APlast[id] || null, pace: paceNow(ts),
      ff: u.fourFactors ? { efg: r1(u.fourFactors.effectiveFieldGoalPct), tov: r1(pctOf(u.fourFactors.turnoverRatio)), orb: orbOf(u, o), ftr: r1(u.fourFactors.freeThrowRate), oefg: r1((o.fourFactors || {}).effectiveFieldGoalPct), otov: r1(pctOf((o.fourFactors || {}).turnoverRatio)), oorb: orbOf(o, u), oftr: r1((o.fourFactors || {}).freeThrowRate) } : null,
      games: res, next, roster: board.filter(p => p.tm === id).map(p => p.id),
      recruits: recFresh.filter(r => (r.committedTo || {}).id === id).map(r => ({ nm: r.name, pos: r.position, st: r.stars, rk: r.ranking, r: r3(r.rating), ht: r.heightInches })),
      portalIn: [...portal, ...portalNext].filter(p => p.destination && p.destination.id === id).map(p => ({ nm: p.firstName + " " + p.lastName, pos: p.position, from: (p.origin || {}).name, st: p.stars, y: p.year })),
      portalOut: [...portal, ...portalNext].filter(p => p.origin && p.origin.id === id).map(p => ({ nm: p.firstName + " " + p.lastName, pos: p.position, to: p.destination ? p.destination.name : null, st: p.stars, y: p.year })),
      nba: draft.filter(d => d.sourceTeamCollegeId === id).map(d => [d.year, d.overall, d.name, d.draftTeam]).sort((a, b) => b[0] - a[0] || a[1] - b[1]) };
  }
  log(`teams: ${Object.keys(teams).length} Division I`);

  /* ---------- games: lines, TV, our pick, series, splits, game logs (job/cbbgames.mjs) ---------- */
  const GM = await buildGames({ cb, getPack, putPack, log, S, NEXT, off, G, D1, full, teamList: teamsRaw.filter(t => D1.has(t.id)), adj: H.adj, own: ownOnce, stats: H.stats });
  /* today's betting angles (Nov 19, job/cbbangles.mjs): from the logs and games just written (off 6:10–6:20 pm Nov 19, back as a slight angle) */
  if (!off) try { const { buildCbbAngles } = await import("./cbbangles.mjs"); await buildCbbAngles({ getPack, putPack, log, S, names: Object.fromEntries(teamsRaw.map(t => [t.id, t.school])), confs: Object.fromEntries(teamsRaw.map(t => [t.id, t.conference])), cb }) } catch (e) { log("angles: " + e.message) }
  { const OWNR = await ownOnce(), SH = OWNR ? (off ? OWNR.finBy(S) : OWNR.by) : null;   /* [off, def, net, tempo, rank, off rank, def rank, games] */
    if (OWNR) for (const id of Object.keys(teams)) { teams[id].own = (SH || {})[id] || null; if (off) teams[id].ownNext = OWNR.by[id] || null } }
  /* coach extras: recruiting classes, transfers in and out, player development, shot diet (job/cbbcoachx.mjs) */
  try { await buildOldDraft({ getPack, putPack, log, teams: teamsRaw, schoolKey: wikiSchoolKey }) } catch (e) { log("old drafts: " + e.message) }
  /* where games are played (Oct 21; job/cbbgeo.mjs): home cities and game cities, for the rest-and-travel box on game pages */
  try { const { buildGeo } = await import("./cbbgeo.mjs"); const C = new Set(teamsRaw.filter(t => D1.has(t.id)).map(t => [t.currentCity, t.currentState].filter(Boolean).join(", ")));
    for (const g of G) { const c = [g.city, g.state].filter(Boolean).join(", "); if (c) C.add(c) } await buildGeo({ getPack, putPack, log, cities: [...C] }) } catch (e) { log("geo: " + e.message) }
  /* referees, college and NBA (Oct 21; job/cbbrefs.mjs): ESPN's officials for every finished game of last season and this one */
  try { const { buildHomeAst } = await import("./cbbhomeast.mjs"); await buildHomeAst({ getPack, putPack, log, S: NEXT }) } catch (e) { log("home scorekeepers: " + e.message) }   /* read once a season (Dec 26) */
  try { const { buildTrueAst } = await import("./cbbtrueast.mjs"); await buildTrueAst({ getPack, putPack, log, S: NEXT }) } catch (e) { log("true assists: " + e.message) }   /* the season so far, both leagues, three free files (Dec 26) */
  try { const { buildBbRefs } = await import("./cbbrefs.mjs"); await buildBbRefs({ getPack, putPack, log, S: NEXT }) } catch (e) { log("refs: " + e.message) }
  /* NBA calls by official and player (Oct 21; job/cbbnbacalls.mjs) */
  try { const { buildNbaCalls } = await import("./cbbnbacalls.mjs"); await buildNbaCalls({ getPack, putPack, log, curNba }) } catch (e) { log("nba calls: " + e.message) }
  /* NBA season box scores, +/- and lineups with when they play (Oct 22; job/cbbnbaszn.mjs) */
  try { const { buildNbaSzn } = await import("./cbbnbaszn.mjs"); await buildNbaSzn({ getPack, putPack, log, curNba, packStatus }) } catch (e) { log("nba season: " + e.message) }
  try { if (GM && GM.CI) await buildCoachX({ cb, getPack, putPack, log, S, ALL, H, DRAFTED, normName, bySeason: GM.CI.seasons, D1, teams: teamsRaw, schoolKey: wikiSchoolKey }) } catch (e) { log("coach extras: " + e.message) }
  /* NCAA tournament runs since 2008, for the "Name the run" game (job/cbbncaa.mjs) */
  let NCAA = null; try { NCAA = await buildNcaaRuns({ cb, getPack, putPack, log, S, full }) } catch (e) { log("ncaa runs: " + e.message) }
  /* NBA draft combine measurements since 2001 (job/cbbcombine.mjs) */
  try { await buildCombine({ getPack, putPack, log, S, full }) } catch (e) { log("combine: " + e.message) }
  /* NBA play types, hustle and matchup defense (job/cbbnbastats.mjs) */
  try { await buildNbaStats({ getPack, putPack, packStatus, log, curNba, live: nbaLive, full }) } catch (e) { log("nbastats: " + e.message) }

  /* last season's conference records in the file kept since it ended, once (Dec 24) */
  if (!off) try { await fixConfRecords({ getPack, putPack, log, y: S - 1, confOf: id => ((H.adj[S - 1] || {})[id] || [])[1] }) } catch (e) { log("conference records: " + e.message) }
  /* the last ten finished seasons, for the season picker (job/cbbpast.mjs) */
  try { const curGames = G.filter(g => g.season === S && g.status === "final").map(g => [g.id, g.startDate.slice(0, 10), g.homeTeamId, g.awayTeamId, g.homePoints, g.awayPoints, g.neutralSite ? 1 : 0, g.conferenceGame ? 1 : 0, null, null, g.seasonType === "postseason" ? 1 : 0, g.tournament || null]);
    await buildPast({ cb, getPack, putPack, log, S, off, full, hist, grade, profileOf, H, NCAA, curGames }) } catch (e) { log("past seasons: " + e.message) }

  /* ---------- shot charts ---------- */
  /* this season: the full play-by-play engine (minutes, on/off, clutch, comebacks, lineups … — job/cbbpbp.mjs), which writes the shot
     chart too; earlier seasons keep their shooting-only charts */
  /* context for the on-court numbers: each opponent's adjusted net (quality of competition) and each teammate's win shares per 40 */
  const pbpCtx = { adjNet: Object.fromEntries(Object.entries(H.adj[S] || {}).map(([k, v]) => [k, v[0]])), rating: Object.fromEntries(rowsS.filter(r => r.min >= 150 && r.ws40 != null).map(r => [r.id, r.ws40])) };
  /* height and position (0 = PG … 4 = C) for matching defenders to attackers */
  pbpCtx.size = {}; { const PI = { PG: 0, SG: 1, SF: 2, PF: 3, C: 4 }; for (const h of hist) if (h.r.s <= S && (!pbpCtx.size[h.r.id] || h.r.s === S)) pbpCtx.size[h.r.id] = [(H.ht[h.r.id] || [])[0] || null, PI[h.d.p5] ?? 2] }
  /* the day's bad beats (Dec 3, job/cbbbeats.mjs): from the plays the pass below reads, against the lines in the games pack just written */
  let BT = null, GBY = null; try { const { beatOf, rejudge, BEATS_V, wcbOf } = await import("./cbbbeats.mjs"); const GP = await getPack(`p${S}_cbb-games`).catch(() => null); GBY = Object.fromEntries(((GP && GP.games) || []).map(g => [g.id, g]));
    BT = await getPack(`p${S}_cbb-beats`).catch(() => null); if (!BT || BT.season !== S || !BT.b) BT = { v: BEATS_V, season: S, b: {} };
    /* Dec 15: the list from before the 1-in-4 rule is judged again from the open play file, not re-read from CBBD */
    if (Object.values(BT.b).some(b => b.h2 == null)) { const { REL, readParquet } = await import("./cbbcombine.mjs"), n0 = Object.keys(BT.b).length;
      const rows = await readParquet(REL(`espn_mens_college_basketball_pbp/play_by_play_${S}.parquet`), ["game_id", "period_number", "clock_minutes", "clock_seconds", "home_score", "away_score"]).catch(e => (log("bad beats: play file " + e.message), null));
      if (rows && rows.length) { const r = rejudge(BT, rows, Object.fromEntries(Object.values(GBY).map(g => [g.id, g.sid]))); log(`bad beats judged again: ${n0} → ${r.kept} kept, ${r.out} likely flips out, ${r.wait} not in the play file yet`) } }
    BT.v = BEATS_V;
    /* What could've been (Dec 19): the games already read this season are looked at once from the open play file (finished 2+ days ago, so the file
       has them); new games from the plays the pass below reads */
    { const { wcbFill } = await import("./cbbbeats.mjs"), wc = BT.wc || {}, old = Object.entries(GBY).filter(([id, g]) => !wc[id] && g && g.ln && g.ln.sp != null && g.hs != null && Date.parse(g.d) < Date.now() - 2 * 864e5);
      if (old.length) { const { REL, readParquet } = await import("./cbbcombine.mjs");
        const rows = await readParquet(REL(`espn_mens_college_basketball_pbp/play_by_play_${S}.parquet`), ["game_id", "game_play_number", "type_text", "team_id", "home_team_id", "shooting_play", "home_score", "away_score"]).catch(e => (log("what could've been: play file " + e.message), null));
        if (rows && rows.length) { const r = wcbFill(BT, rows, GBY, Object.fromEntries(Object.values(GBY).map(g => [g.id, g.sid]))); log(`what could've been: ${r.looked} of ${old.length} games looked at from the play file, ${r.hits} in (${Object.keys(BT.w || {}).length} this season)`) } } }
    pbpCtx.onGame = (gid, ps) => { const x = beatOf(GBY[gid], ps); if (x) BT.b[gid] = x;
      const y = wcbOf(GBY[gid], ps); if (y.seen) { (BT.wc = BT.wc || {})[gid] = 1; if (y.w) (BT.w = BT.w || {})[gid] = y.w } } } catch (e) { log("bad beats: " + e.message) }
  const PB = await runPbp({ cb, getPack, putPack, log, S, G, D1, full, shots: { addShot, blankAgg, ZONES }, pool, ctx: pbpCtx, summary: fetchSummary });
  if (BT) try { BT.at = Date.now(); await putPack(`p${S}_cbb-beats`, BT); log(`bad beats: ${Object.keys(BT.b).length} this season`) } catch (e) { log("bad beats: " + e.message) }
  const SHOT_FROM = 2021;
  const shotSeasons = (full ? Array.from({ length: S - SHOT_FROM + 1 }, (_, i) => SHOT_FROM + i) : [S - 1]).filter(y => y !== S);
  for (const y of shotSeasons) {
    let P = full ? null : await getPack(`p${y}_cbb-shots`).catch(() => null);
    /* a season the play-by-play engine charted (fromPbp) is final once the next one starts — re-reading it here added every shot a second
       time on top (gameIds is empty in those packs; Oct 13 opening-night check, would have hit 2025–26 on the first in-season run) */
    if (P && (P.done || P.fromPbp)) { log(`shots ${y}: complete`); continue }
    if (!P) P = { season: y, zones: ZONES, players: {}, teams: {}, gameIds: [], done: false };
    const have = new Set(P.gameIds);
    const yGames = y === S ? G.filter(g => g.season === y) : null;
    let dates;
    if (yGames && yGames.length) dates = [...new Set(yGames.filter(g => g.status === "final" && !have.has(g.id)).map(g => g.startDate.slice(0, 10)))].sort();
    else { dates = []; for (let d = new Date(Date.UTC(y - 1, 10, 1)); d <= new Date(Date.UTC(y, 3, 10)); d.setUTCDate(d.getUTCDate() + 1)) dates.push(d.toISOString().slice(0, 10)) }
    log(`shots ${y}: ${dates.length} days to read`);
    let added = 0;
    await pool(dates, 4, async dt => {
      const plays = await cb("/plays/date", { date: dt, shootingPlaysOnly: "true" }).catch(e => { log(`shots ${y}: ${dt} skipped this run (${e.message.slice(0, 60)})`); return [] });   /* Oct 24: one day timing out (504) no longer stops the whole run; it is read again next time */
      const fresh = new Set();
      for (const p of plays) {
        if (have.has(p.gameId) || p.season !== y) continue; fresh.add(p.gameId);
        const sh = (p.shotInfo || {}).shooter || {}; if (!sh.id && !p.teamId) continue;
        if (sh.id) addShot(P.players[sh.id] = P.players[sh.id] || blankAgg(), p);
        if (p.teamId) { const T = P.teams[p.teamId] = P.teams[p.teamId] || { o: blankAgg(), d: blankAgg() }; addShot(T.o, p) }
        if (p.opponentId) { const T = P.teams[p.opponentId] = P.teams[p.opponentId] || { o: blankAgg(), d: blankAgg() }; addShot(T.d, p) }
      }
      for (const g of fresh) have.add(g); added += fresh.size;
    });
    P.gameIds = [...have];
    /* the Division I average by zone, for colouring the charts */
    const avg = ZONES.map(() => [0, 0]); for (const [id, T] of Object.entries(P.teams)) if (D1.has(+id)) T.o.z.forEach((v, i) => { avg[i][0] += v[0]; avg[i][1] += v[1] });
    P.avg = avg; P.through = new Date().toISOString().slice(0, 10);
    P.done = Date.now() > Date.UTC(y, 3, 20);
    /* players: only Division I players with 25+ shots are kept (the pack stays small) */
    const keep = {}; for (const [id, A] of Object.entries(P.players)) if (A.z.reduce((a, v) => a + v[1], 0) + A.r.reduce((a, v) => a + v[1], 0) >= 25 || A.ft[1] >= 25) keep[id] = A;
    P.players = keep;
    log(`shots ${y}: ${added} new games, ${Object.keys(keep).length} players`);
    await putPack(`p${y}_cbb-shots`, P);
  }

  /* ---------- publish ---------- */
  /* each pick's grade from his final college season before the draft (seasons after ${KNOWN_TO} were never in the fit) */
  const hBy = {}; for (const h of hist) (hBy[h.r.id] = hBy[h.r.id] || []).push(h);
  /* every NBA player's college seasons (Oct 10 — the owner: "do pro players not have profiles?" … "like college"): the College tab of his NBA page */
  { const want = new Set(Object.values(NBA).map(X => X.cid).filter(Boolean)), car = {};
    for (const [y, rows] of Object.entries(ALL)) for (const r of rows) if (want.has(r.id) && r.min > 0) { const c = [+y, r.tm, r.g, r.gs, r.min, r.pts, r.reb, r.ast, r.stl, r.blk, r.tov, r.fgm, r.fga, r.tpm, r.tpa, r.ftm, r.fta, r3(r.ws40)]; c.sid = r.sid ? String(r.sid) : null; (car[r.id] = car[r.id] || []).push(c) }
    for (const [eid, X] of Object.entries(NBA)) if (car[X.cid]) {
      let A = car[X.cid];
      /* nobody goes back to college after an NBA game: a later season under his number is another man's (Moses Brown: UCLA 2019, NBA 2020, "Northern Illinois 2022") */
      { const f = (X.seasons[0] || [])[0], B = f ? A.filter(c => c[0] < f) : A; if (B.length) A = B }
      /* one CBBD id can hold two players (A.J. Lawson: North Texas–McNeese and South Carolina): when some rows carry his own ESPN id, rows
         carrying a different ESPN id are someone else's */
      if (A.some(c => c.sid === String(eid))) A = A.filter(c => !c.sid || c.sid === String(eid));
      /* a stray one-game row under another team in a season where he played 5+ games for his own team is dropped (see lastTeamOf) */
      A = A.filter((c, _, B) => !(c[2] <= 1 && B.some(d => d[0] === c[0] && d[1] !== c[1] && d[2] >= 5))).sort((a, b) => a[0] - b[0]);
      X.car = A.map(c => c.slice());
      /* his college: the team of his last season there, where he played the most games */
      const ly = A[A.length - 1][0], lt = A.filter(c => c[0] === ly).sort((a, b) => b[2] - a[2])[0]; X.col = lt[1]; X.colY = ly;
      /* still two full seasons in one year (no ESPN ids on those rows to tell them apart): say so on his page rather than guess */
      if (A.some(c => c[2] >= 5 && A.some(d => d !== c && d[0] === c[0] && d[1] !== c[1] && d[2] >= 5))) { X.carMixed = 1; delete X.col; delete X.colY } } }
  /* each NBA player's final college season, for the Blind résumé game and his NBA profile */
  for (const X of Object.values(NBA)) { const a = (hBy[X.cid] || []).filter(h => h.r.min >= 200).sort((x, y) => y.r.s - x.r.s)[0];
    if (a) X.cl = { s: a.r.s, tm: a.r.tm, yr: a.yr, pos: a.r.pos, p5: a.d.p5, g: a.r.g, mpg: r1(a.d.mpg), grade: grade(a.m), prof: profileOf(a), ...inOrder(a), ...Object.fromEntries(["pts40", "reb40", "ast40", "stl40", "blk40", "tov40", "ts", "tpp", "tpr", "ftp", "usg", "ws40", "ht", "net"].map(k => [k, r3(a.d[k])])) } }
  const finalGrade = d => { const a = (hBy[d._id] || []).filter(h => h.r.s <= d.year).sort((x, y) => y.r.s - x.r.s || y.r.min - x.r.min)[0]; return a ? { g: grade(a.m), s: a.r.s, fresh: a.r.s > KNOWN_TO ? 1 : 0, p5: a.d.p5 } : null };
  const draftOut = draft.map(d => ({ y: d.year, pk: d.overall, rd: d.round, nm: d.name, nba: d.draftTeam, col: d.sourceTeamCollegeId || null, from: d.sourceTeamCollegeId ? null : [...new Set([d.sourceTeamLocation, d.sourceTeamName].filter(Boolean))].join(" "), rk: d.overallRank || null, pos: d.position, ht: d.height, id: d._id || null, our: d._id ? finalGrade(d) : null }));
  const meta = { built: Date.now(), season: S, next: NEXT, off, test, pickTest: GM.test, trainSeasons: `${TRAIN_FROM}–${KNOWN_TO}`, nTrain: train.length, recTrain: recRows.length, calls: CALLS, feats: FEATS };
  /* Oct 23 (the owner: "so when they start moving a up or down triangle fits to say how they are trending on score"): each player's BoardScore a
     week ago rides along — g.wk = the score from the last snapshot at least 6 days old (kept in the pack as trend {at, s: {id: score}}) */
  let trend = null; try { const old = await getPack(`p${S}_cbb-core`); trend = old && old.trend || null; if (trend && trend.gv !== GRADE_V) trend = { at: Date.now(), gv: GRADE_V, s: {} };   /* the grade itself changed (Dec 26): nobody rose or fell, so the triangles start over from this run's numbers */
    const now = Date.now(); if (!trend || now - trend.at >= 6 * 864e5) { const prevS = {}; if (old) for (const p of old.players || []) if (p.g && p.g.score != null) prevS[p.id] = p.g.score; trend = old ? { at: now, gv: GRADE_V, s: prevS, from: trend && trend.s || null } : null } } catch (e) { log("trend: " + e.message) }
  if (trend && !Object.keys(trend.s).length) for (const p of board) if (p.g && p.g.score != null) trend.s[p.id] = p.g.score;
  if (trend) for (const p of board) { const w = trend.s[p.id]; if (w != null && p.g) p.g.wk = w }
  await putPack(`p${S}_cbb-core`, { trend, meta, players: board, bands, qs: QS, bandStats: BAND_STATS, teamNames: Object.fromEntries(Object.entries(TEAM).map(([id, t]) => [id, [t.school, t.abbreviation, t.primaryColor]])) });
  await putPack(`p${S}_cbb-careers`, careers);
  try { const { mineCareers, putMine } = await import("./nflmine.mjs"); await putMine(putPack, `p${S}_cbb-nowc-`, mineCareers(careers)) } catch (e) { log(`nowc ${S}: ${e.message}`) }   /* each player's own rows, for his page (Dec 24) */
  await putPack(`p${S}_cbb-teams`, { season: S, next: NEXT, teams, polls: pollPack });
  await putPack(`p${S}_cbb-draft`, { picks: draftOut.map(d => ({ ...d, tag: d.id && NBA_BY_CID[d.id] ? NBA_BY_CID[d.id].tag.t : null })), test });
  await putPack(`p${S}_cbb-nba`, { curNba, players: NBA, cols: ["season", "team", "gp", "gs", "min", "pts", "reb", "ast", "stl", "blk", "tov", "fgm", "fga", "tpm", "tpa", "ftm", "fta", "playoffs[gp,gs,min,pts]"], carCols: ["season", "team", "g", "gs", "min", "pts", "reb", "ast", "stl", "blk", "tov", "fgm", "fga", "tpm", "tpa", "ftm", "fta", "ws40"] });
  try { await finSave() } catch (e) { log("finished-season cache: " + e.message) }
  await site("PUT", "/api/pack-index", { body: INDEX });
  const mins = ((Date.now() - started) / 60e3).toFixed(1);
  const msg = `Basketball · ${board.length} players · ${Object.keys(teams).length} teams · test AUC ${test.aucDrafted}/${test.aucR1}/${test.aucLottery} · ${CALLS} CBBD calls${LEFT != null ? ` (${LEFT.toLocaleString()} left)` : ""} · ${mins} min`;
  log(msg);
  console.log(`::notice title=cbb run::${String(msg).replace(/[\r\n]+/g, " ").slice(0, 3000)}`);
  if (GM && GM.test) console.log(`::notice title=cbb pick::${JSON.stringify(GM.test.seasons.map(t => ({ s: t.season, right: t.pickRight, brier: t.brier, miss: t.marginMiss, ats: t.atsWin, n: t.atsDisagree3 })))}`);
  await site("POST", "/api/job/report", { body: { kind: MODE, ok: true, message: msg, detail: { test, calls: CALLS }, started } }).catch(e => log("report failed: " + e.message));
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(async e => {
  console.error("FAILED:", e.stack || e.message);
  await site("POST", "/api/job/report", { body: { kind: MODE, ok: false, message: ("Basketball job failed: " + e.message).slice(0, 900), started } }).catch(() => { });
  process.exit(1);
});
