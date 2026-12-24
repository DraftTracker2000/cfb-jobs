/* The chance of a score on this drive (FC-2, Dec 23 — the owner, 1:00 am: "yes and try the other two go"; his pick 8:23 am, "A: next to the drive"). Tested blind on 2025 and 2026 in
   docs/research/drive-chance-dec23/ (README there): the league's own number from the down, distance, spot, time and score, moved by this offense and the defense it faces.
   public/data/drive-nfl.json and drive-cfb.json hold the model (export.py there). Here: each team's rating this season, kept current. A drive's worth is its 3 or 7 points less what
   the league makes from its first snap; every offense and defense is solved together, pulled toward average (k drives of it; college starts from last season's, at .8).
   The same sums as ridge.py; tests/drives.mjs checks them, and the page's own copy of driveP (fieldview.js), against the study's numbers. */
import { coachOf } from "./nflcoaches.mjs";
const num = v => v == null || v === "" || v === "NA" ? null : +v;
/* a tree is one flat list, a node before its left side before its right: [feature + 1, threshold] or [0, value] */
const step = (T, x) => { let i = 0; const skip = j => { let n = 1; while (n) { n += T[j] ? 1 : -1; j += 2 } return j }; while (T[i]) i = x[T[i] - 1] <= T[i + 1] ? i + 2 : skip(i + 2); return T[i + 1] };
export function driveP(M, x) { const s = M.base.slice(); M.trees.forEach((T, i) => { s[i % 3] += step(T, x) }); const m = Math.max(...s), e = s.map(v => Math.exp(v - m)), t = e[0] + e[1] + e[2]; return e.map(v => v / t) }   /* [nothing, field goal, touchdown] */
/* D: [offense, defense, worth] a drive → { team: [offense, defense] }; a defense above 0 gives up more than it should */
export function driveRate(D, k, carry, prior) { const T = [...new Set(D.flatMap(d => [d[0], d[1]]))].sort(), n = T.length, ix = Object.fromEntries(T.map((t, i) => [t, i])), A = Array.from({ length: 2 * n }, () => new Float64Array(2 * n + 1));
  for (const [o, d, r] of D) { const a = ix[o], b = ix[d] + n; A[a][a]++; A[b][b]++; A[a][b]++; A[b][a]++; A[a][2 * n] += r; A[b][2 * n] += r }
  T.forEach((t, i) => { const p = (carry && prior && prior[t]) || [0, 0]; A[i][i] += k; A[i + n][i + n] += k; A[i][2 * n] += k * carry * p[0]; A[i + n][2 * n] += k * carry * p[1] });
  for (let c = 0; c < 2 * n; c++) { const R = A[c], v = R[c]; for (let r = c + 1; r < 2 * n; r++) { const f = A[r][c] / v; if (f) for (let j = c; j <= 2 * n; j++) A[r][j] -= f * R[j] } }   /* the matrix is positive definite: no swaps needed */
  const x = new Array(2 * n); for (let r = 2 * n - 1; r >= 0; r--) { let s = A[r][2 * n]; for (let j = r + 1; j < 2 * n; j++) s -= A[r][j] * x[j]; x[r] = s / A[r][r] }
  return Object.fromEntries(T.map((t, i) => [t, [+x[i].toFixed(3), +x[i + n].toFixed(3)]])) }
const worth = (M, d) => { const p = driveP(M, d.x); return [d.o, d.d, [0, 3, 7][d.y] - (3 * p[1] + 7 * p[2])] };
export const driveOut = (M, X, prior) => { const D = Object.values(X).map(d => worth(M, d)); return D.length ? { n: D.length, t: driveRate(D, M.k, M.carry, prior) } : null };
/* the NFL: nflverse's own drives, regular season, through the 4th quarter */
export function nflDriveAdd(X, o) { const dn = num(o.down), yl = num(o.yardline_100); if (o.season_type !== "REG" || !o.posteam || o.posteam === "NA" || !dn || yl == null || +o.qtr > 4 || o.two_point_attempt === "1" || !["run", "pass", "punt", "field_goal", "qb_kneel", "qb_spike", "no_play"].includes(o.play_type)) return;
  const k = o.game_id + "|" + o.fixed_drive; if (!X[k]) X[k] = { o: o.posteam, d: o.defteam, y: o.fixed_drive_result === "Touchdown" ? 2 : o.fixed_drive_result === "Field goal" ? 1 : 0, x: [yl, dn, num(o.ydstogo), num(o.half_seconds_remaining), num(o.score_differential), +o.qtr] } }
/* college: CollegeFootballData's plays, FBS against FBS (the teams the model's file lists). The score it gives is after the play, so a first-snap score is taken back off,
   its kick with it: 7 on 17,372 touchdowns of 2025 and 2026, 6 when the kick or the two failed, 8 when the two was good */
const CPLAY = new Set(["Rush", "Pass Reception", "Pass Incompletion", "Sack", "Rushing Touchdown", "Passing Touchdown", "Punt", "Punt Return", "Field Goal Good", "Field Goal Missed", "Blocked Field Goal", "Blocked Punt", "Interception Return", "Interception", "Pass Interception Return", "Interception Return Touchdown", "Fumble Recovery (Opponent)", "Fumble Recovery (Own)", "Fumble Return Touchdown", "Pass Completion", "Safety", "Punt Return Touchdown", "Fumble Recovery (Opponent) Touchdown", "Fumble Recovery (Own) Touchdown", "Penalty"]);
export function colDriveAdd(X, p, FBS) { const t = p.playType || "", per = +p.period; if (!CPLAY.has(t) || !(per >= 1 && per <= 4) || !(p.down >= 1 && p.down <= 4) || !(p.yardsToGoal >= 1 && p.yardsToGoal <= 99) || !FBS[p.offense] || !FBS[p.defense] || p.driveId == null) return;
  /* (M53, the Checker, Dec 23) one touchdown in ten of 2025 is typed as a plain run or catch, TOUCHDOWN only in the words (420 of 4,147; the week the words changed, 281 of 302) */
  const w = String(p.playText || ""), said = p.scoring === true && /^(Rush|Pass Reception|Pass Completion)$/.test(t) && /\bTOUCHDOWN\b/i.test(w) && !/intercept|fumble|overturned|no play/i.test(w);
  const y = said || /^(Rushing Touchdown|Passing Touchdown|Fumble Recovery \(Own\) Touchdown)$/.test(t) ? 2 : t === "Field Goal Good" ? 1 : 0, k = p.gameId + "|" + p.driveId + "|" + p.offense, at = [+p.driveNumber || 0, +p.playNumber || 0], c = p.clock || {}, d = X[k];
  const x = [+p.yardsToGoal, +p.down, +p.distance, (+c.minutes || 0) * 60 + (+c.seconds || 0) + (per % 2 ? 900 : 0), (+p.offenseScore || 0) - (+p.defenseScore || 0) - (y === 2 ? /fail|no good|missed|block/i.test(w) ? 6 : /two.?point/i.test(w) ? 8 : 7 : y ? 3 : 0), per];
  if (!d) X[k] = { o: p.offense, d: p.defense, y, x, at }; else { d.y = Math.max(d.y, y); if (at[1] < d.at[1]) { d.x = x; d.at = at } } }
/* the model's file, from the site */
export async function driveModel(site, lg) { const r = await fetch(site + `/data/drive-${lg}.json`); if (!r.ok) throw new Error(`drive-${lg}.json: ${r.status}`); return r.json() }
/* NFL coaches' timeouts (FB-3, Dec 23 — his pick "A: three lines"; docs/research/coach-timeouts-dec23/): regular season, through the 4th quarter. coach|team → games, gone before 2:00
   of the 1st half, gone before 5:00 of the 2nd, left unused at the half, the last week he coached. A challenge costs one only when it was lost ("(Timeout #2.)" in the play's words) */
export const TO_COLS = ["g", "early", "before5", "left", "lw"];
export function toAdd(X, o) { if (o.season_type !== "REG" || !o.game_id || +o.qtr > 4) return; const g = X[o.game_id] = X[o.game_id] || { w: +o.week || 0, h: [o.home_team, coachOf(o.game_id, o.home_team, o.home_coach), 0, 0, 0], a: [o.away_team, coachOf(o.game_id, o.away_team, o.away_coach), 0, 0, 0] };   /* used in the 1st half, before 2:00, before 5:00 of the 2nd */
  if (o.timeout !== "1" || (/challenge/.test(o.desc || "") && !/Timeout #/.test(o.desc))) return; const s = o.timeout_team === g.h[0] ? g.h : o.timeout_team === g.a[0] ? g.a : null, t = num(o.half_seconds_remaining); if (!s) return;
  if (+o.qtr <= 2) { s[2]++; if (t > 120) s[3]++ } else if (t > 300) s[4]++ }
export function toOut(X) { const T = {}; for (const k in X) { const g = X[k]; for (const s of [g.h, g.a]) { if (!s[1] || s[1] === "NA") continue; const v = T[s[1] + "|" + s[0]] = T[s[1] + "|" + s[0]] || [0, 0, 0, 0, 0]; v[0]++; v[1] += s[3]; v[2] += s[4]; v[3] += Math.max(0, 3 - s[2]); v[4] = Math.max(v[4], g.w) } } return { cols: TO_COLS, t: T } }
