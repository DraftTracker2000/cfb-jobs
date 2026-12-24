/* College football's better keys to the game, saved week by week (Dec 23, 2026 — his pick, "A, a sentence", NFL and college both).
   Four things a key can name, and only when this defense is clearly soft or clearly tough at it, against the offenses it has faced:
     stuff = runs stopped for no gain · sack = sacks a dropback · throw = yards a throw · run = yards a run.
   Each team is rated on both sides at once (every offense against every defense it met), last season counting for less as this one goes on. FBS against FBS only, regular season
   only, from the open play files (cfbfastR). A defense that sacks a lot is never a key: it was a coin flip (the Data Checker, Dec 23); one that rarely does can be. Tested by tier on 2024–26: docs/research/keys-college-dec23/.
   Saved to p<Y>_cfb-keys before kickoff and never changed after it (rule 17); once a game is played its keys are marked with what happened. No key before week 3.
   How a key is worked out isn't in this file ("Keep them private"): the job reads it from the site with its token, and without it nothing is saved. */
import { gzipSync } from "node:zlib";
import { CTAG_COLS, ctagAdd, tagPack } from "./teamtags.mjs";
export const KINDS = ["stuff", "sack", "throw", "run"], WAIT = 3;
const F = ["sg", "K", "rho", "o", "d", "mu", "sd", "a", "md", "cut"];
/* what the site hands the job; throws unless it's all there */
export function cfbRules(r) { const n = v => typeof v === "number" && isFinite(v); if (!(r && r.k && KINDS.every(m => r.k[m] && F.every(f => n(r.k[m][f])) && r.k[m].sd > 0 && r.k[m].K > 0))) throw new Error("the private rules couldn't be read"); return r }
export const PLAY_COLS = ["game_id", "week", "season_type", "pos_team", "def_pos_team", "home_team_division", "away_team_division", "rush", "pass", "sack", "yards_gained", "play_text"];
/* one play into { "game|offense": { g, w, o, d, x: { kind: [chances, sum] } } } */
export function cfbAdd(A, p) { const dv = [p.home_team_division, p.away_team_division].map(x => x == null || x === "" || x === "NaN" ? null : String(x)); if (dv.some(x => x && x !== "fbs") || !p.pos_team || !p.def_pos_team) return; const id = String(Number(p.game_id)), k = id + "|" + p.pos_team, one = v => Number(v) === 1;
  const g = A[k] = A[k] || { g: id, w: Number(p.week), po: String(p.season_type) !== "regular" ? 1 : 0, o: p.pos_team, d: p.def_pos_team, n: 0, x: {}, ...(dv.includes(null) ? { u: 1 } : {}) }, ad = (m, v) => { const x = g.x[m] = g.x[m] || [0, 0]; x[0]++; x[1] += v }, y = Number(p.yards_gained) || 0, run = one(p.rush) && !/kneel|t(akes|ook) a knee/i.test(p.play_text || ""), pass = one(p.pass), sk = one(p.sack);
  if (run) { ad("stuff", y <= 0 ? 1 : 0); ad("run", Math.max(-10, Math.min(30, y))) } if (pass || sk) ad("sack", sk ? 1 : 0); if (pass && !sk) ad("throw", y); if (run || pass) g.n++ }
/* a season's offense-games, a real game's worth of plays only. The newest games can come without their division (u): both teams have to be FBS elsewhere in the file */
export function cfbGames(A) { const L = Object.values(A), T = new Set(L.filter(g => !g.u).flatMap(g => [g.o, g.d])); return L.filter(g => g.n >= 30 && (!g.u || (T.has(g.o) && T.has(g.d)))).map(({ u, ...g }) => g) }
/* A z = v by elimination (A symmetric, positive) */
function solve(A, v) { const n = v.length; for (let i = 0; i < n; i++) { const p = A[i][i]; for (let j = i + 1; j < n; j++) { const f = A[j][i] / p; if (!f) continue; const a = A[j], b = A[i]; for (let k = i; k < n; k++) a[k] -= f * b[k]; v[j] -= f * v[i] } } for (let i = n - 1; i >= 0; i--) { let s = v[i]; for (let k = i + 1; k < n; k++) s -= A[i][k] * v[k]; v[i] = s / A[i][i] } return v }
/* one kind, both sides rated at once: { b: the average, o: { team: over it }, d: { team } }. pr = last season's */
export function rate(G, m, K, pr, rho) { const T = [...new Set(G.flatMap(g => [g.o, g.d]))].sort(), ix = Object.fromEntries(T.map((t, i) => [t, i])), n = T.length, M = Array.from({ length: 2 * n }, () => new Float64Array(2 * n)), v = new Float64Array(2 * n); let c = 0, s = 0; for (const g of G) if (g.x[m]) { c += g.x[m][0]; s += g.x[m][1] } const b = s / Math.max(1, c);
  for (const g of G) { const x = g.x[m]; if (!x || !x[0]) continue; const w = x[0], y = x[1] - b * w, i = ix[g.o], j = n + ix[g.d]; M[i][i] += w; M[j][j] += w; M[i][j] += w; M[j][i] += w; v[i] += y; v[j] += y }
  for (let i = 0; i < 2 * n; i++) { M[i][i] += K; if (pr) v[i] += K * rho * ((i < n ? pr.o : pr.d)[T[i % n]] || 0) } if (n) solve(M, v); return { b, o: Object.fromEntries(T.map((t, i) => [t, v[i]])), d: Object.fromEntries(T.map((t, i) => [t, v[n + i]])) } }
/* everything a key needs for one week: G = this season's games, L = last season's */
export function cfbState(R, G, L, w) { const cur = G.filter(g => !g.po && g.w < w), S = { r: {}, cur, last: L, w }; for (const m of KINDS) { const k = R.k[m], pr = rate(L, m, k.K, null, 0), n = rate(cur, m, k.K, pr, k.rho); S.r[m] = { b: cur.length ? n.b : pr.b, o: t => n.o[t] ?? k.rho * (pr.o[t] || 0), d: t => n.d[t] ?? k.rho * (pr.d[t] || 0) } }
  /* the plain rates a member sees: this season's once he's met three FBS teams, else last season's */
  const plain = A => { const D = {}, O = {}, B = {}, ng = {}; for (const g of A) { ng[g.d] = (ng[g.d] || 0) + 1; for (const m of KINDS) if (g.x[m]) for (const [Q, t] of [[D, g.d], [O, g.o], [B, "all"]]) { const a = (Q[t] = Q[t] || {})[m] = (Q[t][m] || [0, 0]); a[0] += g.x[m][0]; a[1] += g.x[m][1] } } return { D, O, B: B.all || {}, ng } };
  S.now = plain(cur); S.was = plain(L); return S }
const r4 = v => v == null || !isFinite(v) ? null : Math.round(v * 1e4) / 1e4, q = x => x && x[0] ? x[1] / x[0] : null;
/* one defense → its clear keys, none to two; off (may be empty) only adds the offense's own rate */
export function cfbKeysOf(R, S, def, off) { if (S.w < WAIT) return []; const out = [], known = S.now.D[def] || S.was.D[def]; if (!known) return out;
  const Z = KINDS.map(m => { const k = R.k[m]; return { m, z: (k.sg * k.d * S.r[m].d(def) - k.mu) / k.sd } }), hi = Z.filter(x => x.z > R.k[x.m].cut).sort((a, b) => b.z - a.z)[0], lo = Z.filter(x => x.z < -(R.k[x.m].cutT ?? R.k[x.m].cut)).sort((a, b) => a.z - b.z)[0];
  const U = (S.now.ng[def] || 0) >= 3 && Object.values(S.now.ng).filter(n => n >= 3).length >= 60 ? S.now : S.was;
  const say = (m, s) => { const v = q((U.D[def] || {})[m]); if (v == null) return; const all = Object.keys(U.D).filter(t => U.ng[t] >= 3 || t === def).map(t => q(U.D[t][m])).filter(x => x != null), rk = 1 + all.filter(x => R.k[m].sg < 0 ? x > v : x < v).length;
    if (s === "soft" ? rk <= all.length * 2 / 3 : rk > all.length / 3) return;   /* the rank a member sees has to say the same thing: in the matching third */
    out.push({ k: m, s, d: [r4(v), rk, all.length], lg: r4(q(U.B[m])), ...(off ? { o: r4(q((U.O[off] || {})[m])) } : {}), ...(U === S.was ? { y: 1 } : {}) }) };
  if (hi) say(hi.m, "soft"); if (lo) say(lo.m, "tough"); return out }
/* after the game: the offense's number at it that day, what it usually does, and whether it went the way the key says */
export function cfbWent(R, S, key, off, x) { const k = R.k[key.k], a = x && x[key.k]; if (!a || a[0] < 10) return null; const v = q(a), u = S.r[key.k].b + k.a + k.o * S.r[key.k].o(off), r = k.sg * (v - u) - k.md; return { v: r4(v), u: r4(u), ok: (key.s === "soft" ? r > 0 : r < 0) ? 1 : 0 } }
const DAY = 864e5;
/* the saved file and this run → the new one. SCH = [{ id, week, po, home, away, ko, done }], FBS against FBS */
export function cfbKeyPack(R, prev, Y, G, L, SCH, now = Date.now()) { const P = { v: 1, s: Y, first: prev ? prev.first : now, at: now, kinds: KINDS, g: { ...((prev && prev.g) || {}) }, t: {} }, log = { open: 0, keys: 0, graded: 0 }, by = Object.fromEntries(G.map(g => [g.g + "|" + g.o, g])), ST = {}, st = w => ST[w] = ST[w] || cfbState(R, G, L, w);
  const have = new Set(G.map(g => g.g)), due = SCH.filter(g => !g.po && g.done && now - g.ko > 3 * DAY), miss = due.filter(g => !have.has(g.id)); if (miss.length > Math.max(3, due.length * .02)) throw new Error(`${miss.length} of ${due.length} finished games aren't in the plays yet (${miss.slice(0, 3).map(g => g.id).join(", ")})`);
  for (const g of SCH) { if (!g.ko) continue; const w = g.po ? 99 : g.week;
    if (!g.done && g.ko > now && g.ko < now + 8 * DAY) { const S = st(w), a = cfbKeysOf(R, S, g.home, g.away), h = cfbKeysOf(R, S, g.away, g.home); P.g[g.id] = { w: g.week, ko: g.ko, at: now, ...(g.po ? { po: 1 } : {}), a, h }; log.open++; log.keys += a.length + h.length }
    else { const x = P.g[g.id]; if (!x || !g.done || x.r) continue; const A = by[g.id + "|" + g.away], H = by[g.id + "|" + g.home]; if (!A || !H) continue; const S = st(w), f = (K, t, q) => K.map(k => { const r = cfbWent(R, S, k, t, q.x); return r ? { ...k, r } : k }); P.g[g.id] = { ...x, a: f(x.a, g.away, A), h: f(x.h, g.home, H), r: 1 }; log.graded++ } }
  { const S = st(99); for (const t of Object.keys(S.now.D)) { const k = cfbKeysOf(R, S, t); if (k.length) P.t[t] = k } } return { pack: P, log } }
/* the run: MODE=cfbkeys, and inside the weekly run and the two lines runs (Thursday, Saturday morning), so nothing new is scheduled */
export async function runCfbKeys({ api, getPack, cf, season, log, now = Date.now(), dry }) {
  const R = cfbRules(await api("GET", "/api/job/cfbkeys")), { REL, readParquet } = await import("./cbbcombine.mjs"), read = async (y, TG) => { const A = {}; for (const p of await readParquet(REL(`cfbfastR_cfb_pbp/play_by_play_${y}.parquet`), TG ? [...PLAY_COLS, ...CTAG_COLS] : PLAY_COLS)) { cfbAdd(A, p); if (TG) ctagAdd(TG, p) } return cfbGames(A) };
  const M0 = await getPack(`p${season}_cfb-keys-model`).catch(() => null); let L = M0 && M0.s === season - 1 && Array.isArray(M0.g) && M0.g.length > 1000 ? M0.g : null, fresh = !L; if (!L) { L = await read(season - 1); if (L.length < 1000) throw new Error(`only ${L.length} offense-games for ${season - 1}`) }
  const TG = {}, G = await read(season, TG), SCH = (await cf(`/games?year=${season}&seasonType=both`) || []).filter(g => g.homeClassification === "fbs" && g.awayClassification === "fbs").map(g => ({ id: String(g.id), week: g.week, po: g.seasonType === "postseason" ? 1 : 0, home: g.homeTeam, away: g.awayTeam, ko: g.startDate ? Date.parse(g.startDate) : null, done: !!g.completed }));
  if (!SCH.length) throw new Error("no games came back"); const prev = await getPack(`p${season}_cfb-keys`).catch(() => null), { pack, log: n } = cfbKeyPack(R, prev && prev.s === season ? prev : null, season, G, L, SCH, now);
  const put = async (name, d) => { const gz = gzipSync(Buffer.from(JSON.stringify(d))), r = await api("PUT", `/api/pack/${name}`, { raw: true, body: gz, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } }); await api("PUT", "/api/pack-index", { body: { [name]: { sha: r.sha, bytes: r.bytes, at: Date.now() } } }); return r.bytes };
  /* what each team is known for (Dec 23): the same plays, its own file */
  try { const K = tagPack(TG, "cfb", season); if (K.of < 100 && Object.values(K.t).some(x => x.g > 7)) throw new Error(`${K.of} teams`); if (!dry) await put(`p${season}_cfb-tags`, K); n.tags = K; log(`college team tags: ${K.of} teams, top ${K.top} · hard to sack ${Object.entries(K.t).filter(([, x]) => x.sk && x.sk[2] <= 5).sort((a, b) => a[1].sk[2] - b[1].sk[2]).map(([t]) => t).join(", ")}`) } catch (e) { log(`college team tags not saved: ${e.message}`) }
  if (!dry) { if (fresh) await put(`p${season}_cfb-keys-model`, { v: 1, s: season - 1, g: L }); n.kb = Math.round(await put(`p${season}_cfb-keys`, pack) / 1024) } log(`college keys: ${n.open} games ahead, ${n.keys} keys; ${n.graded} marked; ${Object.keys(pack.t).length} defenses with one now${n.kb ? ` · ${n.kb} KB` : ""}`); return { pack, n } }
