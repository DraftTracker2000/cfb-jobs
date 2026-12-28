/* A pro's own lines from every finished season, split by player (Dec 23, 2026; the Speed Audit). A player's page read each season he played whole: every man's
   plays (p<Y>_nfl-pbp-<S>, ~0.38 MB each) and every man's games (p<Y>_nfl-logs-<S>, ~0.16 MB), 4.9 MB for a ten-year man, for the few rows that are his.
   Written here, from those same files and nothing else:
     p<Y>_nfl-mine-<00..63>  { v: 1, cols: {S: the games' columns}, s: {S: {gap: lgGap, yh: lgYh, duo: 1 if that season has pairs, pbp: 1, logs: 1}},
                               p: {player id: {S: { l: his games' rows, a: the games he played with no line [week, game, team, opponent, his snaps, the team's], pa / re / ru: his passing / receiving / rushing entry, d: {reg|post: {passer: {receiver: x}}},
                                                    g: {game id: that game's row}, k: how many QB, RB, WR, TE had more PPR points a game (8+ regular-season games each) }}} }
     p<Y>_nfl-mine-ix        { v: 1, at, src: {file: sha it was made from} }   made again when one changes, and every 30 days (a man's position can)
   A passer has every receiver he threw to. A receiver has each of his passers, with the passer's targets to everybody else added up under "_": the page works out his share of
   the passer's targets from the total. Finished seasons only: this season still comes from its own files. Which file a man is in: mineOf(id).
   And (Dec 24, v 3) for a man with a target, a catch or a carry: q: one for each of his rows in l, [the passer with the most dropbacks for his team that game, his team's targets], 0 for a playoff game
   (s: {S: {qb: 1, or 2 when the season's logs name almost no targets}}); and last season, ts: {team he was targeted for: that team's targets by situation} (s: {S: {ts: 1}}). His "With each QB" read every
   season he played whole for the first, and "His share by situation" last season's whole plays for the second.
   Beside them, p<Y>_nfl-stops { v, s: {last season: {defender's id: [run tackles, run stops, games]}} }, what the grade reads of last season's plays: 6 KB for 390.
   A page never reads these files: GET /api/mine/nfl/<player id> (src/api/mine.js) answers with that one man, 1.5 KB in the middle, 34 KB for the longest careers. */
import { gzipSync } from "node:zlib";
export const V = 1, N = 64, NFL_V = 3;   /* NFL_V 2 (Dec 24): with the games he played and did nothing in · 3: who threw to him, and his share by situation last season */
/* the same as in src/api/mine.js (a test holds them together) */
export const mineOf = id => { let h = 2166136261; for (const c of String(id)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0 } h ^= h >>> 15; h = Math.imul(h, 2246822507) >>> 0; h ^= h >>> 13; return String((h >>> 0) % N).padStart(2, "0") };
const KP = ["QB", "RB", "WR", "TE"];
/* a season's passer → receiver pairs, handed to each man in them: put(his id, side, passer, {receiver: line, _: the passer's targets to everybody else}) */
function pairs(duo, put) { for (const side of ["reg", "post"]) { const U = (duo || {})[side]; if (!U) continue;
  for (const qb in U) { const T = Object.entries(U[qb]), all = T.reduce((a, q) => a + (q[1][0] || 0), 0); put(qb, side, qb, U[qb]);
    for (const [to, x] of T) if (to !== qb) put(to, side, qb, T.length > 1 ? { [to]: x, _: [all - (x[0] || 0)] } : { [to]: x }) } } }
/* a season's game passers, team targets, and whether its logs name almost no targets: the page's kmGameQbs, kmTeamTgt and kmBadSeason (a test holds them together) */
export function gameQbs(L) { const c = Object.fromEntries(L.cols.map((k, i) => [k, i])), Q = {}, T = {}; let t = 0, r = 0;
  for (const id in L.p) for (const x of L.p[id]) { if (x[c.type] !== "R") continue; const k = x[c.game] + "|" + x[c.team], n = (x[c.att] || 0) + (x[c.sk] || 0), q = Q[k]; T[k] = (T[k] || 0) + (x[c.tgt] || 0); t += x[c.tgt] || 0; r += x[c.rec] || 0;
    if (n && (!q || n > q[1] || (n === q[1] && ((x[c.att] || 0) > q[2] || ((x[c.att] || 0) === q[2] && id < q[0]))))) Q[k] = [id, n, x[c.att] || 0] }
  return { q: Object.fromEntries(Object.entries(Q).map(([k, a]) => [k, a[0]])), t: T, bad: r > 0 && t < 1.1 * r } }
export const runStops = B => Object.fromEntries(Object.entries((B && B.df) || {}).filter(([, d]) => d.Q).map(([id, d]) => [id, [d.Q[0], d.Q[2], d.g || 0]]));
/* src: {logs: {S: file}, pbp: {S: file}, pos: {player id: position}, last: the last finished season} → the 64 files */
export function mineBuild(src) {
  const out = {}; for (let i = 0; i < N; i++) out[String(i).padStart(2, "0")] = { v: NFL_V, cols: {}, s: {}, p: {} };
  const F = Object.values(out), of = (id, S) => { const P = out[mineOf(id)].p, m = P[id] = P[id] || {}; return m[S] = m[S] || {} };
  for (const [S, L] of Object.entries(src.logs)) { if (!L || !L.p) continue; for (const f of F) { f.cols[S] = L.cols; (f.s[S] = f.s[S] || {}).logs = 1 } for (const id in L.p) of(id, S).l = L.p[id];
    { const c = k => L.cols.indexOf(k), g = c("game"), t = c("team"), n = c("tsnp"), T = {}; for (const id in (L.act && L.act.p) || {}) { const A = L.act.p[id].filter(a => a[4] > 0); if (!L.p[id] || !A.length) continue; if (!T.on) { T.on = 1; for (const q in L.p) for (const r of L.p[q]) if (r[n] > 0) T[r[g] + "|" + r[t]] = Math.max(T[r[g] + "|" + r[t]] || 0, r[n]) }
      of(id, S).a = A.map(a => [a[0], a[1], a[2], a[3], a[4], T[a[1] + "|" + a[2]] || 0]) } }
    if (["game", "team", "type", "att", "sk", "tgt", "rec", "car"].every(k => L.cols.includes(k))) { const c = Object.fromEntries(L.cols.map((k, i) => [k, i])), W = gameQbs(L); for (const f of F) f.s[S].qb = W.bad ? 2 : 1;
      for (const id in L.p) if (L.p[id].some(x => x[c.tgt] || x[c.rec] || x[c.car])) of(id, S).q = L.p[id].map(x => { const k = x[c.game] + "|" + x[c.team]; return x[c.type] === "R" ? [W.q[k] || null, W.t[k] || 0] : 0 }) }
    /* the page's "Breakout age" ranks him in the season: the same sum as nflBreakout in public/index.html */
    const ti = L.cols.indexOf("type"), fi = L.cols.indexOf("fp"), A = { QB: [], RB: [], WR: [], TE: [] }, me = {}, ps = src.pos || {};
    for (const id in L.p) { const R = L.p[id].filter(r => r[ti] === "R"); if (R.length < 8) continue; me[id] = R.reduce((a, r) => a + (+r[fi] || 0), 0) / R.length; const q = ps[id] === "FB" ? "RB" : ps[id]; if (A[q]) A[q].push(me[id]) }
    for (const id in me) of(id, S).k = KP.map(q => A[q].reduce((n, v) => n + (v > me[id] ? 1 : 0), 0)) }
  for (const [S, B] of Object.entries(src.pbp)) { if (!B) continue; let gap = B.lgGap || null;
    if (!gap && B.team) { gap = {}; for (const t in B.team) { const g = B.team[t].gapO || {}; for (const k in g) { const a = gap[k] = gap[k] || [0, 0]; a[0] += g[k][0]; a[1] += g[k][1] } } }   /* as the page adds them up */
    for (const f of F) { const x = f.s[S] = f.s[S] || {}; x.pbp = 1; if (gap) x.gap = gap; if (B.lgYh) x.yh = B.lgYh; if (B.duo) x.duo = ["reg", "post"].filter(k => B.duo[k]) }
    for (const [k, a] of [["pass", "pa"], ["rec", "re"], ["rush", "ru"]]) for (const id in B[k] || {}) of(id, S)[a] = B[k][id];
    pairs(B.duo, (id, side, qb, R) => { const x = of(id, S); ((x.d = x.d || {})[side] = x.d[side] || {})[qb] = R });
    if (+S === src.last && B.tsit && B.tsit.t) { for (const f of F) f.s[S].ts = 1; for (const [t, T] of Object.entries(B.tsit.t)) for (const id in T.all || {}) (of(id, S).ts = of(id, S).ts || {})[t] = T }
    /* the games' margins, only his */
    const L = src.logs[S], gi = L && L.cols ? L.cols.indexOf("game") : -1; if (gi >= 0 && B.game) for (const id in L.p) { const x = of(id, S); for (const r of L.p[id]) if (B.game[r[gi]]) (x.g = x.g || {})[r[gi]] = B.game[r[gi]] } }
  return out }
/* get(name) → the file · ix: the list of files, with each one's sha · y: the season the files are named by. Nothing is written unless a finished season's file changed */
/* An NFL coach's page (Dec 24): eleven style numbers a team, the page's own (NFL_COSTY in public/index.html; a test holds them together), kept as where each team ranked.
     p<Y>_nfl-costyle  { v, at, s: {season: { n: [teams counted, one a number], t: {team: [how many teams it beat, or null]} }} }   finished seasons, 2016 on
     p<Y>_nfl-cocol    { v, src, c: [names' keys] }   the NFL head coaches (1999 on) who are in the college coaches file too: only their pages load it */
const tot = (o, i, f) => Object.entries(o || {}).reduce((a, [k, v]) => a + (!f || f(k) ? (+v[i] || 0) : 0), 0);
export const STYLE = [t => { const a = tot(t.off, 0), c = tot(t.gapO, 0); return a + c ? a / (a + c) : null }, t => { const a = tot(t.off, 0); return a ? tot(t.off, 0, k => k[0] === "D") / a : null }, t => { const a = tot(t.off, 0); return a ? tot(t.off, 0, k => k[1] === "M") / a : null },
  t => { const c = tot(t.gapO, 0); return c ? tot(t.gapO, 0, k => k === "LE" || k === "RE") / c : null }, t => { const a = tot(t.off, 0); return a ? tot(t.off, 5) / a : null }, t => { const c = tot(t.gapO, 0); return c ? tot(t.gapO, 2) / c : null }, t => t.prO && t.prO[0] ? -t.prO[2] / t.prO[0] : null,
  t => t.prD && t.prD[0] ? t.prD[2] / t.prD[0] : null, t => { const a = tot(t.def, 0); return a ? -tot(t.def, 5) / a : null }, t => { const c = tot(t.gapD, 0); return c ? -tot(t.gapD, 2) / c : null }, t => { const a = tot(t.def, 0); return a ? -tot(t.def, 0, k => k[0] === "D") / a : null }];
export function mineStyle(pbp) { const s = {}; for (const [S, B] of Object.entries(pbp)) { if (+S < 2016 || !B || !B.team) continue; const T = Object.keys(B.team), n = [], t = Object.fromEntries(T.map(k => [k, []])), good = v => v != null && isFinite(v);
    STYLE.forEach((f, i) => { const V = T.map(k => f(B.team[k])), G = V.filter(good); n[i] = G.length; T.forEach((k, j) => { t[k][i] = good(V[j]) ? G.filter(x => x < V[j]).length : null }) }); s[S] = { n, t } } return s }
const coNm = s => String(s || "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, "").replace(/[^a-z]/g, "");
export function mineCoCol(coaches, names) { const want = new Set(names.filter(Boolean).map(coNm)); return [...new Set(coaches.map(x => coNm(x.n)).filter(k => want.has(k)))].sort() }
export async function runCoCol({ y, ix, get, put, log = console.log }) { const n = `p${y}_coaches`; if (!ix[n]) return 0; const GM = await get(`p${y}_nfl-games`), gc = (GM && GM.cols) || [], names = [...new Set(((GM && GM.g) || []).flatMap(r => [r[gc.indexOf("homeCoach")], r[gc.indexOf("awayCoach")]]))].filter(Boolean); const had = await get(`p${y}_nfl-cocol`).catch(() => null), src = ix[n].sha + "·" + names.length; if (had && had.v === V && had.src === src) return 0;
  const j = await get(n), L = j && (j.co || j).coaches; if (!L || L.length < 300 || names.length < 100) throw new Error("cocol: the coaches didn't load, nothing written"); const c = mineCoCol(L, names); await put(`p${y}_nfl-cocol`, { v: V, src, c }); log(`cocol: ${c.length} NFL head coaches were college head coaches too`); return 1 }
/* a drafted player's real last college season (Dec 24): the "Final college season" line printed the board's own per-game numbers, which count a blowout he left early as part of a game and
   lean on his other years (Lamar Jackson 317 pass yards a game; he threw for 3,660 in 13, 282).
     p2000_cfb-lastsn  { v, at, p: {draft key: [games with a stat, completions, attempts, pass yards, pass TDs, carries, rush yards, rush TDs, catches, receiving yards, receiving TDs]} }
   The totals are the season totals the site keeps (/stats/player/season, bowls in); the games are counted in the box scores we keep. 1,231 of 1,274 men come to the same totals both ways; the rest are a box score
   short, a catch or a game. A finished season doesn't change: a man who's in stays as he is, and only the seasons of new men are read. */
/* men whose season both of ours hold in part (lower-division teams, and six 2011 bowls): ESPN's own season line and game log, read Dec 24; where the school's own totals differ, the school's (eleven men, the last ten looked up Dec 27: ESPN's lower-division lines run a little short). "ESPN id|season" */
export const LAST_FIX = { "534695|2016": [13,0,0,0,0,14,33,1,117,1700,17] /* Cooper Kupp: the school's */, "384853|2011": [13,0,0,0,0,19,124,1,72,1038,7] /* T.Y. Hilton */, "499005|2014": [14,0,0,0,0,287,1553,17,38,536,2] /* David Johnson: the school's */, "4572680|2022": [9,0,0,0,0,3,8,0,27,348,3] /* Tucker Kraft: nine games, the Packers say; the log has seven */, "232857|2011": [12,0,0,0,0,235,1186,9,15,139,1] /* Alfred Morris */, "505844|2013": [10,0,0,0,0,161,1050,12,3,23,0] /* Jerick McKinnon */, "499514|2013": [14,375,568,5050,53,70,62,4,0,0,0] /* Jimmy Garoppolo */, "499085|2014": [12,0,0,0,0,0,0,0,81,861,13] /* MyCole Pruitt */, "5083754|2023": [9,0,0,0,0,6,49,1,57,839,6] /* Ryan Flournoy */, "482169|2011": [12,0,0,0,0,273,1481,27,3,52,0] /* Bernard Pierce */, "529583|2013": [15,0,0,0,0,276,1729,27,23,153,2] /* Lorenzo Taliaferro: the school's */, "4879250|2025": [13,161,224,2719,16,136,777,13,0,0,0] /* Cole Payton: the school's */, "516385|2013": [16,0,0,0,0,413,2509,41,26,258,1] /* Terrance West: the school's */, "4368003|2022": [10,0,0,0,0,4,10,0,66,943,7] /* Andrei Iosivas */, "4879276|2025": [13,0,0,0,0,4,92,1,51,1079,8] /* Bryce Lance */, "4248504|2019": [12,0,0,0,0,3,6,0,72,1039,8] /* Isaiah Coulter */, "184715|2011": [13,0,1,0,0,1,27,0,140,1911,17] /* Jordan White */, "237674|2011": [14,237,384,3216,28,194,1379,11,0,0,0] /* Chandler Harnish */, "4693331|2024": [16,258,351,3251,33,145,631,12,0,0,0] /* Cam Miller */, "4695404|2023": [15,0,2,0,0,236,1578,18,23,199,1] /* Isaiah Davis */, "3119195|2017": [7,0,0,0,0,136,577,5,11,129,0] /* Chase Edmonds */, "4249836|2021": [15,4,4,62,4,240,1686,18,22,150,0] /* Pierre Strong Jr.: the school's */, "4775196|2024": [16,203,300,2759,31,123,1050,15,0,0,0] /* Tommy Mellott: the school's */, "554568|2016": [12,0,0,0,0,2,9,1,90,1337,11] /* Chad Williams: the school's */, "3895785|2019": [16,268,378,3441,29,122,569,7,0,0,0] /* Ben DiNucci */, "3120659|2017": [13,0,0,0,0,1,0,0,66,943,12] /* Daurice Fountain */, "241818|2011": [12,0,0,0,0,0,0,0,35,479,2] /* Evan Rodriguez */, "4887918|2024": [12,0,4,0,0,1,2,0,48,542,3] /* Junior Bergen */, "4044111|2021": [15,238,384,3164,25,73,166,2,2,32,2] /* Chris Oladokun */, "4250945|2022": [11,0,0,0,0,1,6,0,67,1036,6] /* Colton Dowell: the school's */, "4366963|2023": [10,0,0,0,0,160,749,9,68,699,7] /* Dylan Laube: the school's */, "240981|2011": [12,0,0,0,0,0,0,0,34,699,4] /* Junior Hemingway */, "4248822|2021": [11,1,1,16,0,19,140,6,60,813,9] /* Montrell Washington: the school's */, "498387|2013": [14,0,0,0,0,2,25,1,70,990,9] /* Matt Hazel */, "4037311|2020": [10,0,0,0,0,0,0,0,29,439,4] /* Jalen Camp: two games short in ours */ };
export function mineLast(answers, ids) { const S = {}, T = {}, tm = {}, seen = new Set(), C = { passing: { YDS: 3, TD: 4 }, rushing: { CAR: 5, YDS: 6, TD: 7 }, receiving: { REC: 8, YDS: 9, TD: 10 } };
  for (const k in answers || {}) for (const g of Array.isArray(answers[k]) ? answers[k] : []) { if (!g || !Array.isArray(g.teams) || seen.has(g.id)) continue; seen.add(g.id); const here = new Set();
    for (const t0 of g.teams) { const n = t0.team || t0.school; T[n] = (T[n] || 0) + 1; for (const c of t0.categories || []) for (const t of c.types || []) for (const a of t.athletes || []) { const id = String(a.id); if (!ids.has(id)) continue; const s = S[id] = S[id] || Array(11).fill(0); here.add(id); tm[id] = n;
      if (c.name === "passing" && t.name === "C/ATT") { const m = /^(\d+)\/(\d+)$/.exec(String(a.stat).trim()); if (m) { s[1] += +m[1]; s[2] += +m[2] } } else { const i = C[c.name] && C[c.name][t.name]; if (i) s[i] += parseFloat(a.stat) || 0 } } }
    for (const id of here) S[id][0]++ }
  return { S, games: id => T[tm[id]] || 0 } }
/* rows: the season totals of the three categories, as the feed sends them → { id: the ten numbers } */
export function lastTotals(rows, ids) { const C = { passing: { COMPLETIONS: 0, ATT: 1, YDS: 2, TD: 3 }, rushing: { CAR: 4, YDS: 5, TD: 6 }, receiving: { REC: 7, YDS: 8, TD: 9 } }, O = {};
  for (const r of rows) { const i = C[r.category] && C[r.category][r.statType], id = String(r.playerId); if (i === undefined || !ids.has(id)) continue; (O[id] = O[id] || Array(10).fill(0))[i] += +r.stat || 0 } return O }
/* a man's line: the totals from the season's, the games from the box scores; a whole game more when the totals hold one the box scores have no line of his for (Ryan Finley 2018: 316 yards) */
export function lastLine(box, tot, teamGames, pos) { if (!box || !box[0]) return null; if (!tot) return box; const i = pos === "QB" ? 2 : pos === "RB" ? 5 : 8, g = box[0] + (tot[i] - box[i + 1] >= 60 && box[0] < teamGames ? 1 : 0); return [g, ...tot] }
export async function runLast({ y, ix, get, put, cf, log = console.log }) { const n = "p2000_cfb-lastsn", R = await get(`p${y}_res-legacy`), L = R && (R.res || R).list; if (!L || L.length < 1000) throw new Error("lastsn: the Legacy results didn't load, nothing written");
  const had = ix[n] ? await get(n) : null; if (ix[n] && !(had && had.p)) throw new Error("lastsn: the file that's there didn't load, nothing written"); const P = { ...(had && had.v === 1 ? had.p : {}) }, Y = {}; let add = 0; const no = [];
  for (const x of L) if (x.row && x.row.i) { const f = LAST_FIX[x.row.i + "|" + x.row.y]; if (f) { if (String(P[x.key]) !== String(f)) { P[x.key] = f; add++ } } else if (!P[x.key]) (Y[x.row.y] = Y[x.row.y] || []).push(x) }   /* a line put right by hand goes over the one that's in (Dec 27) */
  for (const s of Object.keys(Y).sort()) { const b = `p${s}_study-cfb-box`, d = await get(b), z = d && d.study; if (!z || !z.answers) { no.push(s); continue } const A = z.answers; for (let i = 2; i <= (z.parts || 1); i++) { const q = await get(`${b}-${i}`); if (!q || !q.study) { no.push(s); break } Object.assign(A, q.study.answers) }
    /* a season without its bowls isn't finished here */
    if (no.includes(s) || !Object.keys(A).some(k => /postseason/.test(k) && Array.isArray(A[k]) && A[k].length > 20)) { if (!no.includes(s)) no.push(s); continue }
    const ids = new Set(Y[s].map(x => String(x.row.i))), rows = []; for (const c of ["passing", "rushing", "receiving"]) { const r = await cf(`/stats/player/season?year=${s}&category=${c}`); if (!Array.isArray(r) || r.length < 500) throw new Error(`lastsn: ${s}'s ${c} totals didn't load, nothing written`); rows.push(...r) }
    const B = mineLast(A, ids), T = lastTotals(rows, ids); for (const x of Y[s]) { const id = String(x.row.i), v = lastLine(B.S[id], T[id], B.games(id), x.pos); if (v) { P[x.key] = v; add++ } } }
  if (no.length) log(`lastsn: no whole season of box scores for ${no.join(", ")}, those men wait`); if (!add) { log("lastsn: nobody new"); return { men: 0 } }
  await put(n, { v: 1, at: Date.now(), p: P }); log(`lastsn: ${add} men added, ${Object.keys(P).length} in all`); return { men: add, all: Object.keys(P).length } }
export async function runMine({ y, ix, get, put, log = console.log, force = false }) {
  if (!Object.keys(ix).length) throw new Error("nflmine: the file list didn't load, nothing written");
  const name = p => ix[`p${y}_nfl-${p}`] ? `p${y}_nfl-${p}` : null, src = {}, L = {}, B = {};
  for (let S = 1999; S < y; S++) for (const k of ["logs", "pbp"]) { const n = name(`${k}-${S}`); if (n) src[n] = ix[n].sha }
  const had = await get(`p${y}_nfl-mine-ix`).catch(() => null); if (!force && ix[`p${y}_nfl-costyle`] && had && had.v === NFL_V && Date.now() - (had.at || 0) < 30 * 864e5 && JSON.stringify(had.src) === JSON.stringify(src)) { log("nflmine: no finished season changed"); return { files: 0 } }
  for (const n of Object.keys(src)) { const d = await get(n); if (!d) throw new Error("nflmine: " + n + " didn't load, nothing written"); const m = /-(logs|pbp)-(\d{4})$/.exec(n); (m[1] === "logs" ? L : B)[m[2]] = d }
  const pl = await get(`p${y}_nfl-players`), PL = pl && (pl.p || pl.players || pl), pos = {}, pc = pl && pl.cols ? pl.cols.indexOf("pos") : 1; for (const id in PL || {}) if (Array.isArray(PL[id])) pos[id] = PL[id][pc];
  if (Object.keys(pos).length < 500) throw new Error("nflmine: the players didn't load, nothing written");
  const out = mineBuild({ logs: L, pbp: B, pos, last: y - 1 }); let bytes = 0; for (const [k, d] of Object.entries(out)) bytes += await put(`p${y}_nfl-mine-${k}`, d); await put(`p${y}_nfl-costyle`, { v: V, at: Date.now(), s: mineStyle(B) }); if (B[y - 1]) await put(`p${y}_nfl-stops`, { v: V, s: { [y - 1]: runStops(B[y - 1]) } }); await put(`p${y}_nfl-mine-ix`, { v: NFL_V, at: Date.now(), src });
  log(`nflmine: ${Object.keys(L).length} seasons of games, ${Object.keys(B).length} of plays, ${Object.values(out).reduce((a, f) => a + Object.keys(f.p).length, 0)} men, ${Math.round(bytes / 1024)} KB in ${N} files`); return { files: N, bytes } }
/* College, the same way (the owner's yes, Dec 23, 10:37 pm: "Yes, save them by player"): a player's page read every season of everybody's plays (p<S>_pbp, ~0.48 MB each; a defender's seven of them).
     p<Y>_cfb-mine-<00..63>  { v, s: {S: {pbp: 1, duo: sides}}, p: {player id: {S: { q: his passing entry, f: his defense entry, d: pairs as above, nm: {id: name} of the men in them,
                               l: his game log on defense [name, rows] (p<S>_dlog), g: {game id: that game's row} }}} }   s: also {dl: 1} where that season has the logs
     p<Y>_cfb-mine-dl / -lb / -db   every defender's season two to six years back, for a defender's "Players like him": { v, r: [[id, season, name, school, tackles, TFL, sacks, breakups + picks], …] },
                             newest season first and in the season file's own order, as the page read them
     p<Y>_cfb-mine-ix        as above */
const GRP = pos => /^(DL|DE|DT|NT|EDGE)$/i.test(pos || "") ? "dl" : /LB/i.test(pos || "") ? "lb" : /^(CB|S|DB|FS|SS|SAF)$/i.test(pos || "") ? "db" : null;   /* DEF_GRP in public/index.html */
export function minePool(pbp, y) { const o = { dl: [], lb: [], db: [] }; for (let S = y - 2; S >= y - 6; S--) { const D = (pbp[S] || {}).df || {}; for (const id in D) { const r = D[id], g = GRP(r.pos); if (g) o[g].push([id, S, r.n, r.t, r.tot, r.tfl, r.sk, (r.pd || 0) + (r.int || 0)]) } } return o }
export function mineBuildCol(pbp, logs = {}) {
  const out = {}; for (let i = 0; i < N; i++) out[String(i).padStart(2, "0")] = { v: V, s: {}, p: {} };
  const of = (id, S) => { const P = out[mineOf(id)].p, m = P[id] = P[id] || {}; return m[S] = m[S] || {} };
  for (const [S, B] of Object.entries(pbp)) { if (!B) continue; const nm = (B.duo || {}).nm || {};
    for (const f of Object.values(out)) { f.s[S] = { pbp: 1 }; if (B.duo) f.s[S].duo = ["reg", "post"].filter(k => B.duo[k]) }
    for (const id in B.qb || {}) of(id, S).q = B.qb[id]; for (const id in B.df || {}) of(id, S).f = B.df[id];
    pairs(B.duo, (id, side, qb, R) => { const x = of(id, S); ((x.d = x.d || {})[side] = x.d[side] || {})[qb] = R; for (const k of [qb, ...Object.keys(R)]) if (nm[k]) (x.nm = x.nm || {})[k] = nm[k] }) }
  for (const [S, D] of Object.entries(logs)) { if (!D || !D.p || !D.g) continue; for (const f of Object.values(out)) (f.s[S] = f.s[S] || {}).dl = 1;
    for (const id in D.p) { const x = of(id, S); x.l = D.p[id]; for (const r of D.p[id][1]) if (D.g[r[0]]) (x.g = x.g || {})[r[0]] = D.g[r[0]] } }
  return out }
export async function runMineCol({ y, ix, get, put, log = console.log, force = false }) {
  if (!Object.keys(ix).length) throw new Error("colmine: the file list didn't load, nothing written");
  const src = {}, B = {}, G = {}; for (let S = 2001; S < y; S++) for (const k of ["pbp", "dlog"]) if (ix[`p${S}_${k}`]) src[`p${S}_${k}`] = ix[`p${S}_${k}`].sha;
  const had = await get(`p${y}_cfb-mine-ix`).catch(() => null); if (!force && had && had.v === V && JSON.stringify(had.src) === JSON.stringify(src)) { log("colmine: no finished season changed"); return { files: 0 } }
  for (const n of Object.keys(src)) { const d = await get(n), k = n.slice(6), p = d && d[k]; if (!p) throw new Error("colmine: " + n + " didn't load, nothing written"); (k === "pbp" ? B : G)[n.slice(1, 5)] = p }
  if (!Object.keys(B).length) return { files: 0 };
  const out = mineBuildCol(B, G); let bytes = 0; for (const [k, d] of Object.entries(out)) bytes += await put(`p${y}_cfb-mine-${k}`, d);
  for (const [k, r] of Object.entries(minePool(B, y))) bytes += await put(`p${y}_cfb-mine-${k}`, { v: V, r }); await put(`p${y}_cfb-mine-ix`, { v: V, at: Date.now(), src });
  log(`colmine: ${Object.keys(B).join(", ")}: ${Object.values(out).reduce((a, f) => a + Object.keys(f.p).length, 0)} men, ${Math.round(bytes / 1024)} KB in ${N} files`); return { files: N, bytes } }
/* Basketball, the same way: a college player's page read last season's games of everybody (p<S-1>_cbb-logs, 3.5 MB) up to three times for his thirty rows. Written by job/cbbgames.mjs beside p<S-1>_cbb-mins:
     p<S>_cbb-mine-<00..63>  { v, cols: {season: his rows' and the teams' columns}, p: {player id: {season: { l: his games, t: {team id: that team's rows for those games} }}} }
     p<S>_cbb-mine-ix        { v, at, s: [seasons] }
   f: who he faced: {game id: [[player id, minutes], …]}, the other side's men with 18 minutes or more (the film picks' matchup guess reads no fewer).
   This season's, written with the games file every run:   p<S>_cbb-nowl-<00..63>  the same shape, one season.
   The play-by-play page numbers, written with the plays:  p<S>_cbb-nowq-<00..63>  { v, p: {player id: his whole entry}, t: {player id: his team's minutes and phases} }
     p<S>_cbb-pbpr  { season, players: {id: only the numbers a page ranks somebody else against} }, 0.4 MB where the whole is 3 */
const parts = f => { const out = {}; for (let i = 0; i < N; i++) out[String(i).padStart(2, "0")] = f(); return out };
export function mineBuildBbPbp(PB) { const out = parts(() => ({ v: V, p: {}, t: {} })), rank = {};
  for (const [id, x] of Object.entries(PB.players)) { const F = out[mineOf(id)], T = (PB.teams || {})[x.tm]; F.p[id] = x; if (T) F.t[id] = { minShare: T.minShare, ph: T.ph };
    const r = rank[id] = { nm: x.nm, tm: x.tm, min: x.min }; if (x.min >= 200) r.fwpa = x.fwpa; if (x.min >= 400) r.onoff = x.onoff; if (x.c && x.c.min >= 8) { r.c = { min: x.c.min, pts: x.c.pts }; r.cwpa = x.cwpa }
    if (x.min >= 300) { r.share = x.share; r.ph = x.ph; r.mu = x.mu ? { held40: x.mu.held40 } : x.mu; const d = x.def; r.def = d ? { on: { pp100: d.on.pp100, efg: d.on.efg }, off: { pp100: d.off.pp100 }, stl40: d.stl40, blk40: d.blk40, pf40: d.pf40 } : d } }
  return { parts: out, rank: { season: PB.season, through: PB.through, players: rank } } }
/* a college player's page also wants (Dec 24): p<S>_cbb-nowc-<00..63> { v, p: {player id: his rows of p<S>_cbb-careers} }, and p<S>_cbb-lite { season, coaches: {id: { nm, score }}, bySeason: {year: {team: coach}}, nba: {college id: NBA id} },
   15 KB in place of every coach's whole record and every NBA player's (0.8 MB) */
/* a college team's page (Dec 24): p<S>_cbb-tlogs { v, season, cols, teams }: every team's own game lines, and p<S>_cbb-tmen-<00..31> { v, t: {team id: { p: {player id: his games for that team}, n: {player id: name} }} }.
   And p<S>_cbb-lwho { v, season, w: {player id: [name, his last team]} }, what a list of names needs to link them. Everybody's games, 1.5 MB, were read for each of these */
export const teamPart = id => String((+id || 0) % 32).padStart(2, "0");   /* the page has the same sum (loadTmLogs) */
export function mineTeams(L) { const out = {}; for (let i = 0; i < 32; i++) out[String(i).padStart(2, "0")] = { v: V, t: {} }; const t = L.cols.player.indexOf("team"), nm = L.names || {};
  for (const id in L.teams || {}) out[teamPart(id)].t[id] = { p: {}, n: {} };
  for (const id in L.players) for (const r of L.players[id]) { const F = out[teamPart(r[t])].t, T = F[r[t]] = F[r[t]] || { p: {}, n: {} }; (T.p[id] = T.p[id] || []).push(r); if (nm[id]) T.n[id] = nm[id] }
  const w = {}; for (const id in L.players) { const R = L.players[id]; if (R.length) w[id] = [nm[id] || "", R[R.length - 1][t]] }
  return { parts: out, teams: { v: V, season: L.season, cols: L.cols, teams: L.teams }, who: { v: V, season: L.season, w } } }
export function mineCareers(C) { const out = parts(() => ({ v: V, p: {} })); for (const id in C) out[mineOf(id)].p[id] = C[id]; return out }
export function bbLite({ S, coaches, bySeason, nba }) { const c = {}, n = {}; for (const [id, x] of Object.entries(coaches || {})) { c[id] = { nm: x.nm, score: x.score }; if (x.past) c[id].past = x.past }
  for (const [eid, x] of Object.entries(nba || {})) if (x && x.cid != null && !(x.cid in n)) n[x.cid] = eid; return { season: S, coaches: c, bySeason, nba: n } }
export async function putMine(putPack, pre, P) { const Q = Object.entries(P); while (Q.length) await Promise.all(Q.splice(0, 8).map(([k, d]) => putPack(pre + k, d))) }
export function mineBuildBb(logs, shots = {}) {
  const out = parts(() => ({ v: V, cols: {}, p: {} }));
  /* how many shots of his have a spot in each finished season: his page offers the seasons with some, and loads a season's chart file when it's picked */
  const ss = Object.keys(shots).filter(y => shots[y] && shots[y].players).map(Number); if (ss.length) for (const f of Object.values(out)) { f.ss = ss; f.sh = {} }
  for (const y of ss) for (const id in shots[y].players) { const n = (shots[y].players[id].z || []).reduce((a, z) => a + z[1], 0); if (n > 0) { const h = out[mineOf(id)].sh; (h[id] = h[id] || {})[y] = n } }
  for (const [Y, L] of Object.entries(logs)) { if (!L || !L.players || !L.cols) continue; for (const f of Object.values(out)) f.cols[Y] = L.cols;
    const g = L.cols.player.indexOf("gid"), t = L.cols.player.indexOf("team"), op = L.cols.player.indexOf("opp"), mn = L.cols.player.indexOf("min"), M = {}; for (const id in L.players) for (const r of L.players[id]) if (r[mn] >= 18) (M[r[g] + "|" + r[t]] = M[r[g] + "|" + r[t]] || []).push([id, r[mn]]);
    const tg = L.cols.team.indexOf("gid"), T = {}; for (const id in L.teams || {}) { T[id] = new Map(); for (const r of L.teams[id]) if (!T[id].has(r[tg])) T[id].set(r[tg], r) }
    for (const id in L.players) { const x = { l: L.players[id], t: {}, f: {} }; for (const r of x.l) { if (r[mn] >= 18 && M[r[g] + "|" + r[op]]) x.f[r[g]] = M[r[g] + "|" + r[op]]; const q = T[r[t]] && T[r[t]].get(r[g]); if (q) (x.t[r[t]] = x.t[r[t]] || []).push(q) } const P = out[mineOf(id)].p; (P[id] = P[id] || {})[Y] = x } }
  return out }
export const zip = d => gzipSync(Buffer.from(JSON.stringify(d)), { level: 9 });
