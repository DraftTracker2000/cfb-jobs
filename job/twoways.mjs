/* Both sides of the ball, and Off the bench (Dec 24, 2026 — his yes: "Yes, both"; docs/plans/records-two): this season's rows for two more kinds on NFL Records. Every season through 2025 is in
   public/data/nfl-two-ways.json, counted once by the same rules (docs/plans/records-two: both2.py, bench.py, make-file.py). → p<Y>_nfl-twoways { v, s: { season: { both, big, bench } } }, the last run's seasons kept.
   both: 50+ yards from scrimmage and 10+ tackles, with an interception or two passes defended (one, for a man listed on defense). big: linemen and linebackers who caught or ran one in. bench: the starter threw fewer
   than 15, the other man threw more than he did and at least 10; the starter is who dropped back first in the plays. Playoffs in. */
import { teamStarts } from "./tookover.mjs";
export const TW_NEED = ["player_id", "player_display_name", "position", "week", "season_type", "team", "attempts", "passing_yards", "passing_tds", "passing_interceptions", "receptions", "receiving_yards", "receiving_tds", "rushing_yards", "rushing_tds",
  "def_tackles_solo", "def_tackles_with_assist", "def_tackle_assists", "def_interceptions", "def_pass_defended"];
const BIG = /^(OL|T|G|C|OT|OG|DE|DT|NT|DL|LB|ILB|OLB|MLB)$/, DEF = /^(DE|DT|NT|DL|LB|ILB|OLB|MLB|CB|S|DB|FS|SS|SAF)$/, SHOW = { T: "OT", G: "OG", DL: "DT", ILB: "LB", OLB: "LB", MLB: "LB", FS: "S", SS: "S", SAF: "S", DB: "CB" };
/* rows: stats_player_week's; plays: the play-by-play's (tookover.mjs' columns); posOf: id → the position he's listed at this season */
export function twoWays(S, rows, plays, isQB, posOf = () => "") { const P = {}, ST = teamStarts(plays, isQB, true), n = (o, k) => +o[k] || 0, by = {};
  for (const o of rows) { const id = o.player_id; if (!id || id === "NA") continue; const p = P[id] = P[id] || { nm: o.player_display_name, pos: String(posOf(id) || o.position || "").toUpperCase(), oy: 0, td: 0, rec: 0, tk: 0, i: 0, pd: 0 }; p.t = o.team; p.oy += n(o, "receiving_yards") + n(o, "rushing_yards");
    p.td += n(o, "receiving_tds") + n(o, "rushing_tds"); p.rec += n(o, "receptions"); p.tk += n(o, "def_tackles_solo") + n(o, "def_tackles_with_assist") + n(o, "def_tackle_assists"); p.i += n(o, "def_interceptions"); p.pd += n(o, "def_pass_defended");
    if (n(o, "attempts") > 0) (by[o.team + "|" + +o.week] = by[o.team + "|" + +o.week] || []).push([id, n(o, "attempts"), n(o, "passing_yards"), n(o, "passing_tds"), n(o, "passing_interceptions")]) }
  const show = p => SHOW[p.pos] || p.pos, both = [], big = [], bench = [];
  for (const id in P) { const p = P[id]; if (p.oy >= 50 && p.tk >= 10 && (p.i >= 1 || p.pd >= 2 || (DEF.test(p.pos) && p.pd >= 1))) both.push([id, p.nm, show(p), S, p.t, p.oy, p.tk, p.i]); if (p.td > 0 && BIG.test(p.pos)) big.push([id, p.nm, show(p), [[S, p.t, p.td, p.rec]]]) }
  for (const t in ST) for (const g of ST[t]) { const L = by[t + "|" + g.week]; if (!L || !g.qb) continue; const s = L.find(x => x[0] === g.qb); if (!s || s[1] >= 15) continue; const m = L.filter(x => x[0] !== g.qb && x[1] > s[1] && x[1] >= 10).sort((a, b) => b[1] - a[1])[0]; if (m) bench.push([g.week, t, g.opp, m[0], (P[m[0]] || {}).nm, g.qb, (P[g.qb] || {}).nm, m[2], m[3], m[4], g.pf, g.pa]) }
  return { both: both.sort((a, b) => b[5] - a[5]), big: big.sort((a, b) => b[3][0][2] - a[3][0][2]), bench: bench.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1)) } }
