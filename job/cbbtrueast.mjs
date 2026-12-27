/* True assists, college and NBA, teams and players (Dec 26; the owner: "i want it to be done for both college and nba … and i do want it for players as well"). The home crew decides what counts as an assist, and it's a habit of the building
   (job/cbbhomeast.mjs). Every assist this season is weighed by the building it was made in: its last three finished seasons against the same teams elsewhere, two at least, pulled a little to the middle. A neutral floor has no building.
   The count: docs/research/true-assists-all-dec26. For college teams it calls next season's away games better than the plain number; for players it doesn't, and the NBA's buildings are nearly even now, so there it's to look at.
   Pack p2000_cbb-trueast: { v, season, b: { n: { season: { espn team id: number } } }, c|n: { t: { espn team id: [games, plain, true] }, p: { espn player id: true ÷ plain } } }; plain and true are assists for every 100 baskets.
   Free files (sportsdataverse, GitHub): the season's box scores each run, a finished NBA season once. College's finished seasons are in p2000_cbb-homeast already. */
import { buildingSeason } from "./cbbhomeast.mjs";
const COLS = ["game_id", "season_type", "athlete_id", "team_id", "minutes", "field_goals_made", "assists", "home_away"];
/* the NBA's box rows as the same shape: the 30 clubs only (All-Star teams have higher ids), every game a league game */
export const nbaRows = box => { const T = {}; for (const r of box) if (+r.season_type === 2 && +r.team_id >= 1 && +r.team_id <= 30) (T[String(r.game_id)] = T[String(r.game_id)] || new Set()).add(String(r.team_id));
  const rows = box.filter(r => +r.season_type === 2 && T[String(r.game_id)] && T[String(r.game_id)].size === 2 && +r.team_id <= 30); return { rows, games: Object.keys(T).filter(g => T[g].size === 2).map(g => ({ game_id: g, neutral_site: false, home_conference_id: 1, away_conference_id: 1 })) } };
/* what a building is worth going into season y, from seasons before it: { team id: assists per 100 baskets above the middle } */
export function goingIn(b, y) { const L = {}; for (const s of [y - 3, y - 2, y - 1]) { const S = b && b[s]; if (!S) continue; const v = Object.entries(S).map(([t, x]) => [t, Array.isArray(x) ? x[1] : x]); if (!v.length) continue; const m = v.reduce((a, x) => a + x[1], 0) / v.length; for (const [t, x] of v) (L[t] = L[t] || []).push(x - m) }
  const o = {}; for (const t in L) if (L[t].length >= 2) o[t] = L[t].reduce((a, x) => a + x, 0) / (L[t].length + 1); return o }
/* one season so far. minP: a man needs this many assists a game to be kept */
export function trueSeason(box, games, E, { types = [2, 3], minP = 1 } = {}) {
  const GM = new Map(games.map(g => [String(g.game_id), g])), seen = new Set(), rows = [], home = {}; let A = 0, F = 0;
  for (const r of box) { const id = String(r.game_id), g = GM.get(id); if (!g || !types.includes(+r.season_type) || !(+r.minutes > 0)) continue; const k = id + "|" + r.athlete_id; if (seen.has(k)) continue; seen.add(k);
    const x = { id, t: String(r.team_id), p: String(r.athlete_id), a: +r.assists || 0, f: +r.field_goals_made || 0, neu: g.neutral_site === true, lg: g.neutral_site !== true && g.home_conference_id != null && +g.home_conference_id === +g.away_conference_id && +r.season_type === 2 }; if (r.home_away === "home") home[id] = x.t; rows.push(x); if (x.lg) { A += x.a; F += x.f } }
  if (!F) return null; const base = 100 * A / F, T = {}, P = {};
  for (const x of rows) { const e = x.neu ? 0 : E[home[x.id]] || 0, v = x.a * base / (base + e), t = T[x.t] = T[x.t] || { g: new Set(), f: 0, a: 0, v: 0 }, p = P[x.p] = P[x.p] || { n: 0, a: 0, v: 0 }; p.t = x.t; t.g.add(x.id); t.f += x.f; t.a += x.a; t.v += v; p.n++; p.a += x.a; p.v += v }
  /* a school from outside Division I is in the college file for the game or two it plays here: left out, with its men */
  const most = Math.max(...Object.values(T).map(t => t.g.size)), in_ = t => T[t].f && T[t].g.size >= .4 * most;
  const o = { t: {}, p: {} }, r1 = v => Math.round(10 * v) / 10; for (const t in T) if (in_(t)) o.t[t] = [T[t].g.size, r1(100 * T[t].a / T[t].f), r1(100 * T[t].v / T[t].f)];
  for (const p in P) if (in_(P[p].t) && P[p].a >= minP * P[p].n) o.p[p] = Math.round(1e4 * P[p].v / P[p].a) / 1e4; return o }
export async function buildTrueAst({ getPack, putPack, log, S, read }) {
  if (!read) { const { REL, readParquet } = await import("./cbbcombine.mjs"); read = { c: async y => [await readParquet(REL(`espn_mens_college_basketball_player_boxscores/player_box_${y}.parquet`), COLS), await readParquet(REL(`espn_mens_college_basketball_schedules/mbb_schedule_${y}.parquet`), ["game_id", "neutral_site", "home_conference_id", "away_conference_id"])], n: y => readParquet(REL(`espn_nba_player_boxscores/player_box_${y}.parquet`), COLS) } }
  const P0 = await getPack("p2000_cbb-trueast").catch(() => null), P = P0 && P0.v === 1 ? P0 : { v: 1, b: { n: {} } }, H = await getPack("p2000_cbb-homeast").catch(() => null), say = []; if (P.season !== S) { P.season = S; delete P.c; delete P.n }
  for (const y of [S - 3, S - 2, S - 1]) if (!P.b.n[y]) { const x = await read.n(y).catch(e => (log(`true assists, NBA ${y}: ${e.message}`), null)); if (!x) continue; const q = nbaRows(x), b = buildingSeason(q.rows, q.games, y); if (Object.keys(b).length < 30) { log(`true assists, NBA ${y}: only ${Object.keys(b).length} buildings, left out`); continue } P.b.n[y] = Object.fromEntries(Object.entries(b).map(([t, v]) => [t, v[1]])) }
  for (const y in P.b.n) if (+y < S - 3) delete P.b.n[y];
  const put = (lg, o, n) => { if (!o || Object.keys(o.t).length < n) return; if (P[lg] && Object.keys(o.p).length < .9 * Object.keys(P[lg].p).length) return log(`true assists, ${lg}: fewer men than before, kept the last one`); P[lg] = o; say.push(`${lg === "c" ? "college" : "NBA"} ${Object.keys(o.t).length} teams, ${Object.keys(o.p).length} players`) };
  { const E = goingIn(H && H.b, S), x = Object.keys(E).length >= 250 ? await read.c(S).catch(e => (log("true assists, college: " + e.message), null)) : null; if (x && x[0] && x[1]) put("c", trueSeason(x[0], x[1], E), 200) }
  { const E = goingIn(P.b.n, S), x = Object.keys(E).length === 30 ? await read.n(S).catch(e => (log("true assists, NBA: " + e.message), null)) : null; if (x) { const q = nbaRows(x); put("n", trueSeason(q.rows, q.games, E, { types: [2] }), 30) } }
  if (!say.length) return log("true assists: nothing new"); P.at = Date.now(); await putPack("p2000_cbb-trueast", P); log("true assists: " + say.join(" · ")) }
