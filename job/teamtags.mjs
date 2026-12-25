/* What a football team is known for (Dec 23, 2026 — his pick, "B: one line of tags"). A tag is earned on this season's games so far and shows only while it's earned:
     sk = hard to sack: sacks a dropback, the fewest · go = goes for it: fourth downs tried of the ones past its own 40, not counting the last five minutes · rz = red zone wall (the NFL only):
     trips inside its 20 that end in a touchdown, the fewest.
   NFL: the best five of 32, six games in. College: the top 15% in games between FBS teams, five in. The next game goes the tag's way in nearly every season since 2016, past how good the team is
   (docs/research/tags-dec23; the Data Checker's recount kept these three of the five). Regular season only. Saved to p<Y>_nfl-tags and p<Y>_cfb-tags: { t: { team: { g: games, sk: [sacks, dropbacks, rank] … } }, lg, of }. */
export const TAG_COLS = ["game_id", "week", "season_type", "posteam", "defteam", "play_type", "qb_dropback", "sack", "down", "yardline_100", "qtr", "quarter_seconds_remaining", "fixed_drive", "fixed_drive_result"];
const NOW = { STL: "LA", SD: "LAC", OAK: "LV" }, tm = t => NOW[t] || t, one = v => v === "1" || v === 1 || v === true || v === "1.0", num = v => v === "" || v === "NA" || v == null ? null : +v;
const game = (A, id, o, d) => A[id + "|" + o] = A[id + "|" + o] || { o, d, n: 0, sk: [0, 0], go: [0, 0], dr: {} };
/* one NFL play into { "game|offense": … } */
export function tagAdd(A, p) { if (p.season_type !== "REG" || !p.posteam || !p.defteam) return; const g = game(A, p.game_id, tm(p.posteam), tm(p.defteam)), t = p.play_type, pr = t === "pass" || t === "run", y = num(p.yardline_100);
  if (pr) { g.n++; if (one(p.qb_dropback)) g.sk[1]++; if (one(p.sack)) g.sk[0]++ }
  if (num(p.down) === 4 && y != null && y <= 60 && !(num(p.qtr) === 4 && num(p.quarter_seconds_remaining) < 300) && (pr || t === "punt" || t === "field_goal")) { g.go[1]++; if (pr) g.go[0]++ }
  if (p.fixed_drive && /^(pass|run|punt|field_goal|qb_kneel|qb_spike|no_play)$/.test(t || "")) { const d = g.dr[p.fixed_drive] = g.dr[p.fixed_drive] || { y: 101 }; if (y != null && y < d.y) d.y = y; if (t === "qb_kneel") d.k = 1; d.r = p.fixed_drive_result } }
export const CTAG_COLS = ["down", "yards_to_goal", "period", "TimeSecsRem", "play_type"];
/* one college play (cfbfastR), games between FBS teams only */
export function ctagAdd(A, p) { if (String(p.season_type) !== "regular" || p.home_team_division !== "fbs" || p.away_team_division !== "fbs" || !p.pos_team || !p.def_pos_team) return; const g = game(A, String(Number(p.game_id)), p.pos_team, p.def_pos_team), run = one(p.rush) || Number(p.rush) === 1, pass = one(p.pass) || Number(p.pass) === 1, pr = run || pass;
  if (pr) g.n++; if (pass) { g.sk[1]++; if (Number(p.sack) === 1) g.sk[0]++ }
  if (Number(p.down) === 4 && p.yards_to_goal != null && Number(p.yards_to_goal) <= 60 && !(Number(p.period) === 4 && p.TimeSecsRem != null && Number(p.TimeSecsRem) < 300) && (pr || /Punt|Field Goal/.test(p.play_type || ""))) { g.go[1]++; if (pr) g.go[0]++ } }
/* a season's games → the file. lg: "nfl" | "cfb" */
export function tagPack(A, lg, Y, now = Date.now()) { const T = {}, B = {}, nfl = lg === "nfl", K = nfl ? ["sk", "go", "rz"] : ["sk", "go"], min = nfl ? 6 : 5, add = (t, k, x) => { const a = T[t][k] = T[t][k] || [0, 0], b = B[k] = B[k] || [0, 0]; for (const i of [0, 1]) { a[i] += x[i]; b[i] += x[i] } };
  for (const g of Object.values(A)) { if (g.n < (nfl ? 1 : 20)) continue; for (const t of [g.o, g.d]) T[t] = T[t] || { g: 0 }; T[g.o].g++; add(g.o, "sk", g.sk); add(g.o, "go", g.go);
    if (nfl) { const D = Object.values(g.dr).filter(d => !d.k && d.y <= 20); add(g.d, "rz", [D.filter(d => d.r === "Touchdown").length, D.length]) } }
  const of = Object.values(T).filter(x => x.g >= min).length, r = x => x && x[1] ? x[0] / x[1] : null;
  for (const k of K) { const L = Object.entries(T).filter(([, x]) => x.g >= min && r(x[k]) != null).map(([t, x]) => [t, r(x[k])]); for (const [t, v] of L) T[t][k][2] = 1 + L.filter(z => k === "go" ? z[1] > v : z[1] < v).length }
  return { v: 1, s: Y, at: now, min, top: nfl ? 5 : Math.max(1, Math.round(of * .15)), of, lg: B, t: T } }
/* Tag watch (Dec 24, 2026 — his pick, "Only in Add a card"; docs/plans/tag-watch): who earned a tag in the last finished week and who lost one, worked out from the season's own games, so nothing has to be remembered from
   run to run. A: tagAdd's games (an NFL game's id says its week); sched: the games list's rows. → { wk, up: [[team, tag, its place the week before (null under six games), its place now]], dn } or null */
export function weekDone(sched, Y) { const L = (sched || []).filter(g => +g[1] === +Y && g[2] === "REG"), open = L.filter(g => g[7] == null || g[9] == null).map(g => +g[3]), all = L.map(g => +g[3]); return all.length ? (open.length ? Math.min(...open) - 1 : Math.max(...all)) : 0 }
export function tagWeek(A, Y, wk) { if (!(wk > 1)) return null; const at = w => tagPack(Object.fromEntries(Object.entries(A).filter(([k]) => +k.split("_")[1] <= w)), "nfl", Y), P = at(wk - 1), N = at(wk), pl = (X, t, k) => { const x = X.t[t]; return x && x.g >= X.min && x[k] && x[k][1] && x[k][2] || null }, up = [], dn = [];
  if (!Object.values(N.t).some(x => x.g >= N.min)) return null;
  for (const t in N.t) for (const k of ["sk", "go", "rz"]) { const a = pl(P, t, k), b = pl(N, t, k), h = x => x && x <= N.top; if (!h(a) && h(b)) up.push([t, k, a, b]); else if (h(a) && !h(b)) dn.push([t, k, a, b]) }
  const by = i => (x, y) => x[i] - y[i] || (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0); return { wk, up: up.sort(by(3)), dn: dn.sort(by(2)) } }
