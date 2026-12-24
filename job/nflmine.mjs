/* A pro's own lines from every finished season, split by player (Dec 23, 2026; the Speed Audit). A player's page read each season he played whole: every man's
   plays (p<Y>_nfl-pbp-<S>, ~0.38 MB each) and every man's games (p<Y>_nfl-logs-<S>, ~0.16 MB), 4.9 MB for a ten-year man, for the few rows that are his.
   Written here, from those same files and nothing else:
     p<Y>_nfl-mine-<00..63>  { v: 1, cols: {S: the games' columns}, s: {S: {gap: lgGap, yh: lgYh, duo: 1 if that season has pairs, pbp: 1, logs: 1}},
                               p: {player id: {S: { l: his games' rows, pa / re / ru: his passing / receiving / rushing entry, d: {reg|post: {passer: {receiver: x}}},
                                                    g: {game id: that game's row}, k: how many QB, RB, WR, TE had more PPR points a game (8+ regular-season games each) }}} }
     p<Y>_nfl-mine-ix        { v: 1, at, src: {file: sha it was made from} }   made again when one changes, and every 30 days (a man's position can)
   A passer has every receiver he threw to. A receiver has each of his passers, with the passer's targets to everybody else added up under "_": the page works out his share of
   the passer's targets from the total. Finished seasons only: this season still comes from its own files. Which file a man is in: mineOf(id).
   A page never reads these files: GET /api/mine/nfl/<player id> (src/api/mine.js) answers with that one man, 1.5 KB in the middle, 34 KB for the longest careers. */
import { gzipSync } from "node:zlib";
export const V = 1, N = 64;
/* the same as in src/api/mine.js (a test holds them together) */
export const mineOf = id => { let h = 2166136261; for (const c of String(id)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0 } h ^= h >>> 15; h = Math.imul(h, 2246822507) >>> 0; h ^= h >>> 13; return String((h >>> 0) % N).padStart(2, "0") };
const KP = ["QB", "RB", "WR", "TE"];
/* a season's passer → receiver pairs, handed to each man in them: put(his id, side, passer, {receiver: line, _: the passer's targets to everybody else}) */
function pairs(duo, put) { for (const side of ["reg", "post"]) { const U = (duo || {})[side]; if (!U) continue;
  for (const qb in U) { const T = Object.entries(U[qb]), all = T.reduce((a, q) => a + (q[1][0] || 0), 0); put(qb, side, qb, U[qb]);
    for (const [to, x] of T) if (to !== qb) put(to, side, qb, T.length > 1 ? { [to]: x, _: [all - (x[0] || 0)] } : { [to]: x }) } } }
/* src: {logs: {S: file}, pbp: {S: file}, pos: {player id: position}} → the 64 files */
export function mineBuild(src) {
  const out = {}; for (let i = 0; i < N; i++) out[String(i).padStart(2, "0")] = { v: V, cols: {}, s: {}, p: {} };
  const F = Object.values(out), of = (id, S) => { const P = out[mineOf(id)].p, m = P[id] = P[id] || {}; return m[S] = m[S] || {} };
  for (const [S, L] of Object.entries(src.logs)) { if (!L || !L.p) continue; for (const f of F) { f.cols[S] = L.cols; (f.s[S] = f.s[S] || {}).logs = 1 } for (const id in L.p) of(id, S).l = L.p[id];
    /* the page's "Breakout age" ranks him in the season: the same sum as nflBreakout in public/index.html */
    const ti = L.cols.indexOf("type"), fi = L.cols.indexOf("fp"), A = { QB: [], RB: [], WR: [], TE: [] }, me = {}, ps = src.pos || {};
    for (const id in L.p) { const R = L.p[id].filter(r => r[ti] === "R"); if (R.length < 8) continue; me[id] = R.reduce((a, r) => a + (+r[fi] || 0), 0) / R.length; const q = ps[id] === "FB" ? "RB" : ps[id]; if (A[q]) A[q].push(me[id]) }
    for (const id in me) of(id, S).k = KP.map(q => A[q].reduce((n, v) => n + (v > me[id] ? 1 : 0), 0)) }
  for (const [S, B] of Object.entries(src.pbp)) { if (!B) continue; let gap = B.lgGap || null;
    if (!gap && B.team) { gap = {}; for (const t in B.team) { const g = B.team[t].gapO || {}; for (const k in g) { const a = gap[k] = gap[k] || [0, 0]; a[0] += g[k][0]; a[1] += g[k][1] } } }   /* as the page adds them up */
    for (const f of F) { const x = f.s[S] = f.s[S] || {}; x.pbp = 1; if (gap) x.gap = gap; if (B.lgYh) x.yh = B.lgYh; if (B.duo) x.duo = ["reg", "post"].filter(k => B.duo[k]) }
    for (const [k, a] of [["pass", "pa"], ["rec", "re"], ["rush", "ru"]]) for (const id in B[k] || {}) of(id, S)[a] = B[k][id];
    pairs(B.duo, (id, side, qb, R) => { const x = of(id, S); ((x.d = x.d || {})[side] = x.d[side] || {})[qb] = R });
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
export async function runMine({ y, ix, get, put, log = console.log, force = false }) {
  if (!Object.keys(ix).length) throw new Error("nflmine: the file list didn't load, nothing written");
  const name = p => ix[`p${y}_nfl-${p}`] ? `p${y}_nfl-${p}` : null, src = {}, L = {}, B = {};
  for (let S = 1999; S < y; S++) for (const k of ["logs", "pbp"]) { const n = name(`${k}-${S}`); if (n) src[n] = ix[n].sha }
  const had = await get(`p${y}_nfl-mine-ix`).catch(() => null); if (!force && ix[`p${y}_nfl-costyle`] && had && had.v === V && Date.now() - (had.at || 0) < 30 * 864e5 && JSON.stringify(had.src) === JSON.stringify(src)) { log("nflmine: no finished season changed"); return { files: 0 } }
  for (const n of Object.keys(src)) { const d = await get(n); if (!d) throw new Error("nflmine: " + n + " didn't load, nothing written"); const m = /-(logs|pbp)-(\d{4})$/.exec(n); (m[1] === "logs" ? L : B)[m[2]] = d }
  const pl = await get(`p${y}_nfl-players`), PL = pl && (pl.p || pl.players || pl), pos = {}, pc = pl && pl.cols ? pl.cols.indexOf("pos") : 1; for (const id in PL || {}) if (Array.isArray(PL[id])) pos[id] = PL[id][pc];
  if (Object.keys(pos).length < 500) throw new Error("nflmine: the players didn't load, nothing written");
  const out = mineBuild({ logs: L, pbp: B, pos }); let bytes = 0; for (const [k, d] of Object.entries(out)) bytes += await put(`p${y}_nfl-mine-${k}`, d); await put(`p${y}_nfl-costyle`, { v: V, at: Date.now(), s: mineStyle(B) }); await put(`p${y}_nfl-mine-ix`, { v: V, at: Date.now(), src });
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
