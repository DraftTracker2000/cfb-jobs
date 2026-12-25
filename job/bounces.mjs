/* The bounces (Dec 24, 2026 — his yes: "Yes, all three rows"; docs/plans/bounces): how the ball has bounced for each NFL team this season, and its turnovers from the league's own team file.
   → p<Y>_nfl-bounces { v, s, cols, t: { team: [loose balls it got, loose balls in its games, kicks missed against it, kicks tried, misses usual from those distances, points] }, to: { team: [INT taken, fumbles taken,
   INT given, fumbles given] } }. Regular season.
   A loose ball: a fumble either side recovered in its games; out of bounds and wiped-out plays left off. A missed kick: the other team's field goals. A blocked one is the defense's own doing, so blocks are out of both
   the misses and the usual. Points: 4 a loose ball past an even split, 3 a missed kick past the usual. Neither lasts from half to half (docs/research/luck-left-dec23): it's a look back, not a pick. */
export const BC_NEED = ["season_type", "home_team", "away_team", "defteam", "play_type", "fumble", "fumble_out_of_bounds", "fumble_recovery_1_team", "field_goal_attempt", "field_goal_result", "kick_distance"];
export const BC_COLS = ["got", "loose", "missed", "tried", "usual", "points"];
const band = y => y <= 29 ? 0 : y <= 39 ? 1 : y <= 49 ? 2 : y <= 54 ? 3 : 4, ok = v => v && v !== "NA";
export function bounces(plays) { const T = {}, z = t => T[t] = T[t] || [0, 0, 0, 0, 0, 0], K = [], M = [0, 0, 0, 0, 0], N = [0, 0, 0, 0, 0];
  for (const o of plays) { if (o.season_type !== "REG" || !ok(o.home_team)) continue;
    if (o.fumble === "1" && o.play_type !== "no_play" && o.fumble_out_of_bounds !== "1" && ok(o.fumble_recovery_1_team)) for (const t of [o.home_team, o.away_team]) { const x = z(t); x[1]++; if (o.fumble_recovery_1_team === t) x[0]++ }
    if (o.field_goal_attempt === "1" && o.play_type === "field_goal" && /^(made|missed)$/.test(o.field_goal_result || "") && ok(o.defteam)) { const b = band(ok(o.kick_distance) ? +o.kick_distance : 38), miss = o.field_goal_result === "missed" ? 1 : 0; N[b]++; M[b] += miss; K.push([o.defteam, b, miss]) } }
  for (const [t, b, miss] of K) { const x = z(t); x[2] += miss; x[3]++; x[4] += M[b] / N[b] }
  for (const t in T) { const x = T[t]; x[5] = Math.round(100 * (4 * (x[0] - x[1] / 2) + 3 * (x[2] - x[4]))) / 100; x[4] = Math.round(100 * x[4]) / 100 } return T }
/* turnovers from the team file (stats_team_week): a lineman's or a defender's lost fumble is in it, the players' own lines miss those */
export const TO_NEED = ["team", "opponent_team", "season_type", "passing_interceptions", "fumbles_lost_total"];
export function turnovers(rows) { const T = {}, z = t => T[t] = T[t] || [0, 0, 0, 0]; for (const o of rows) { if (o.season_type !== "REG" || !ok(o.team) || !ok(o.opponent_team)) continue; const i = +o.passing_interceptions || 0, f = +o.fumbles_lost_total || 0, a = z(o.team), b = z(o.opponent_team); a[2] += i; a[3] += f; b[0] += i; b[1] += f } return T }
