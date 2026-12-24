/* Who has a Super Bowl ring (Dec 23, 2026 — the Data Checker: the chip asked for a stat line in the game itself, so a man who was hurt, sat out or never touched the ball had nothing: Gronkowski three, Wentz none).
   The rule everyone uses: on the team when it won. The winner's weekly roster for that game: active, inactive, or on a reserve list (injured, PUP, suspended); not the practice squad, not cut, not retired.
   2002–2015: that roster leaves the reserve lists out, so they come from the season's own roster, which has each man's last club and standing. 1999–2001 have only the season's. Plus anyone with a line that night.
   Finished seasons are in job/nfl-rings.json (made once by tools/research/nfl-rings-make.mjs); a new one is added by the first run after its Super Bowl. Saved to p<Y>_nfl-rings: { v, s: { season: [ids] } }. */
const NOW = { STL: "LA", LAR: "LA", SL: "LA", SD: "LAC", OAK: "LV", JAC: "JAX", ARZ: "ARI", BLT: "BAL", CLV: "CLE", HST: "HOU" }, tm = t => NOW[t] || t, ON = /^(ACT|INA|RES|PUP|RSN|SUS)$/, ID = /^00-\d{7}$/;
export const RING_COLS = ["gsis_id", "team", "week", "status"];
export function ringMen({ y, team, weekly = [], season = [], line = [] }) { const S = new Set([...line].filter(i => ID.test(i))), t = tm(team), W = weekly.filter(r => tm(r.team) === t), last = Math.max(0, ...W.map(r => +r.week || 0));
  for (const r of W) if (+r.week === last && ON.test(r.status || "") && ID.test(r.gsis_id || "")) S.add(r.gsis_id);
  if (y < 2016) for (const r of season) if (tm(r.team) === t && ID.test(r.gsis_id || "") && (y < 2002 ? ON.test(r.status || "") : /^(RES|PUP|SUS)$/.test(r.status || ""))) S.add(r.gsis_id);
  return [...S].sort() }
/* the Super Bowl's winner in a season, from the games pack's rows: null until it's over */
export const ringTeam = (rows, ix, y) => { const g = rows.find(r => r[ix.season] === y && r[ix.type] === "SB" && r[ix.homeScore] != null && r[ix.awayScore] != null); return g ? [g[ix.homeScore] > g[ix.awayScore] ? g[ix.home] : g[ix.away], g[ix.id]] : null };
