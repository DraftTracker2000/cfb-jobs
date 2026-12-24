/* Revenge games (Dec 2 — the owner's pick, 2:06 am: "Revenge games flag"; 9:48 am, how players load: "Data job builds a list (Recommended)").
   This season's games not yet played where
     - a player meets a team he played 3+ seasons and 40+ regular-season games for, and his teams haven't played them since he left
       (the same rule as the TV-crew notes' "first game against them since he left", bcVsOpp in public/index.html), or
     - a head coach meets a team he was head coach of, the first meeting since he left.
   Only the first such game each season counts. A player has to be a regular for his team this season (3+ games and 60% of its games).
   From our own game logs (p<Y>_nfl-logs-<S>, p<Y>_nfl-def-<S>, 1999 on) and nflverse's schedule (coaches).
   Output: pack p2000_nflrevenge = { v, at, season, rows: [[gameId, "p" | "c", gsis | "", name, team, oldTeam, firstSeason, lastSeason, games]] } */
import { csvRows } from "./lib/files.mjs";
import { coachOf } from "./nflcoaches.mjs";
const SCHED = "https://github.com/nflverse/nflverse-data/releases/download/schedules/games.csv";
const FRAN = { OAK: "LV", SD: "LAC", STL: "LA", LAR: "LA", RAI: "LV", SDG: "LAC", SL: "LA" }, ft = t => FRAN[t] || t;

/* the schedule rows → regular-season games, a moved team under its current name */
export function schedFrom(S) { const h = S[0], c = k => h.indexOf(k), G = [];
  for (let i = 1; i < S.length; i++) { const x = S[i]; if (x[c("game_type")] !== "REG") continue; const hs = x[c("home_score")], as = x[c("away_score")];
    G.push({ id: x[c("game_id")], s: +x[c("season")], w: +x[c("week")], d: x[c("gameday")] || "", h: ft(x[c("home_team")]), a: ft(x[c("away_team")]),
      done: hs !== "" && hs != null && as !== "" && as != null, hc: coachOf(x[c("game_id")], x[c("home_team")], x[c("home_coach")]) || "", ac: coachOf(x[c("game_id")], x[c("away_team")], x[c("away_coach")]) || "" }) }
  return G.sort((p, q) => p.s - q.s || p.w - q.w || p.d.localeCompare(q.d)) }

/* logs: { gsis: [[season, week, team]] } (regular season, any order); name: gsis → name */
export function revengeRows({ G, season, logs, name = g => g, keep = () => true }) {
  const rows = [], after = (s, w, x) => x.s > s || (x.s === s && x.w > w), meets = (x, t, o) => (x.h === t && x.a === o) || (x.a === t && x.h === o);
  const left = G.filter(x => x.s === season && !x.done), done = G.filter(x => x.done);
  const tgN = {}; for (const x of done) if (x.s === season) for (const t of [x.h, x.a]) tgN[t] = (tgN[t] || 0) + 1;
  /* players */
  for (const [g, R0] of Object.entries(logs)) {
    if (!keep(g)) continue;
    const R = R0.map(([s, w, t]) => ({ s, w, t: ft(t) })).sort((p, q) => p.s - q.s || p.w - q.w), cur = R.filter(r => r.s === season); if (!cur.length) continue;
    const T = cur[cur.length - 1].t, nT = cur.filter(r => r.t === T).length; if (nT < Math.max(3, (tgN[T] || 0) * .6)) continue;
    for (const O of [...new Set(R.map(r => r.t))]) { if (O === T) continue; const with_ = R.filter(r => r.t === O), yrs = [...new Set(with_.map(r => r.s))].sort((a, b) => a - b);
      if (yrs.length < 3 || with_.length < 40) continue; const last = with_[with_.length - 1];
      const on = new Set(R.filter(r => r.t !== O && after(last.s, last.w, r)).map(r => r.s + "|" + r.t));
      if (done.some(x => after(last.s, last.w, x) && [...on].some(k => { const [s, t] = k.split("|"); return x.s === +s && meets(x, t, O) }))) continue;
      const nx = left.find(x => meets(x, T, O)); if (!nx) continue;
      rows.push([nx.id, "p", g, name(g), T, O, yrs[0], yrs[yrs.length - 1], with_.length]) } }
  /* head coaches */
  const seen = new Set();
  for (const x of left) for (const [c, T, O] of [[x.hc, x.h, x.a], [x.ac, x.a, x.h]]) { if (!c || T === O || seen.has(c + "|" + O)) continue; seen.add(c + "|" + O);
    const was = done.filter(y => (y.hc === c && y.h === O) || (y.ac === c && y.a === O)); if (!was.length) continue; const last = was[was.length - 1];
    if (done.some(y => after(last.s, last.w, y) && ((y.hc === c && y.a === O) || (y.ac === c && y.h === O)))) continue;
    const ys = [...new Set(was.map(y => y.s))]; rows.push([x.id, "c", "", c, T, O, ys[0], ys[ys.length - 1], was.length]) }
  return rows }

export async function buildNflRevenge({ getPack, cur, first = 1999, text = null, log = console.log }) {
  const t0 = Date.now(), G = schedFrom(csvRows(text || await fetch(SCHED, { redirect: "follow" }).then(r => { if (!r.ok) throw new Error("games.csv: " + r.status); return r.text() })));
  const P = n => `p${cur}_nfl-${n}`, PL = await getPack(P("players")).catch(() => null), DP = await getPack(P("dplayers")).catch(() => null);
  const name = g => (PL && PL.p && PL.p[g] && PL.p[g][0]) || (DP && DP.p && DP.p[g] && DP.p[g][0]) || g;
  const logs = {}, seenG = {};
  for (let s = first; s <= cur; s++) for (const kind of ["logs", "def"]) {
    let L = null; try { L = await getPack(P(kind + "-" + s)) } catch { L = null }
    const T = L && (kind === "def" && L.def ? L.def : L); if (!T || !T.p || !T.cols) { log(`revenge: no ${kind} for ${s}`); continue }
    const c = Object.fromEntries(T.cols.map((k, i) => [k, i]));
    for (const [g, rows] of Object.entries(T.p)) for (const r of rows) { if (r[c.type] !== "R") continue; const k = g + "|" + s + "|" + r[c.week];
      if (seenG[k]) continue; seenG[k] = 1; (logs[g] = logs[g] || []).push([s, +r[c.week], r[c.team]]) } }
  /* who counts (Dec 2 — the owner, 3:11 pm: "it should be limited to mostly first string defenders or skill players. olinemen don’t really change
     anything in a revenge game. others might"; 3:4x pm pick: "Yes, starters only on D"): no offensive linemen; a defender has to be first string on
     his team's depth chart now (rank 1 at any spot); skill players and everyone else stay as regulars (the rule above). No depth chart for a team:
     its defenders are kept, and the log says so. */
  const DC = await getPack(P("depth")).catch(() => null), pos = g => String((PL && PL.p && PL.p[g] && PL.p[g][1]) || (DP && DP.p && DP.p[g] && DP.p[g][1]) || "").toUpperCase();
  const starter = {}; for (const [t, S] of Object.entries((DC && DC.teams) || {})) for (const L of Object.values(S || {})) for (const e of L || []) if (+e[2] === 1) starter[e[0]] = t;
  const OL = /^(T|G|C|OT|OG|OL|OC|LS|IOL)$/, DEF = /^(DE|DT|DL|NT|LB|OLB|ILB|MLB|EDGE|CB|S|SAF|FS|SS|DB)$/, noDC = new Set();
  const keep = g => { const p = pos(g); if (OL.test(p)) return false; if (!DEF.test(p)) return true; if (!DC || !DC.teams) { noDC.add("all"); return true } return !!starter[g] };
  const rows = revengeRows({ G, season: cur, logs, name, keep });
  if (noDC.size) log("revenge: no depth chart pack — defenders kept without the starter check");
  log(`revenge: ${cur} · ${rows.filter(r => r[1] === "p").length} players · ${rows.filter(r => r[1] === "c").length} coaches · ${new Set(rows.map(r => r[0])).size} games · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  return { v: 1, at: Date.now(), season: cur, rows };
}
