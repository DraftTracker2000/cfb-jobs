/* Who really started at quarterback (Dec 23, 2026 — found by the Studies Maker, 63 games; counted again here, 109 team games since 1999). The open schedule names whoever
   played most, so Brady's and Manning's week-17 starts went to the man who relieved them, and since 2024 it often names the backup who never played (Mariota for
   Jayden Daniels). Worked out from the plays instead: the quarterback of a team's first snap that names one, if he also
     played at least as much as the man the schedule names · or was relieved and never came back · or took four of the first five.
   So a trick first snap or a two-quarterback package changes nothing. Finished seasons are in job/nfl-starters.json (made once from every play since 1999); the season
   being played is worked out each run. Known careers come out exact: Brady 333, Brees 286, Roethlisberger 247, Hasselbeck 160, Garcia 116. */
const NOW = { OAK: "LV", SD: "LAC", STL: "LA" }, tm = t => NOW[t] || t;
/* x: a team's quarterbacks snap by snap; said: the schedule's man → the starter */
export function starterFrom(x, said) { if (!x || !x.length) return said; const a = x[0]; if (a === said) return said; const n = x.filter(v => v === a).length, m = x.filter(v => v === said).length;
  return n >= m || (n >= 2 && x.lastIndexOf(a) < x.indexOf(said)) || x.slice(0, 5).filter(v => v === a).length >= 4 ? a : said }
export const SNAP_COLS = ["game_id", "posteam", "play_type", "passer_player_id", "rusher_player_id"];
/* one play into { "game|team": [quarterback, …] } */
export function snapAdd(X, o, QB) { if ((o.play_type !== "pass" && o.play_type !== "run") || !o.posteam || o.posteam === "NA") return; const q = QB.has(o.passer_player_id) ? o.passer_player_id : QB.has(o.rusher_player_id) ? o.rusher_player_id : null; if (q) (X[o.game_id + "|" + tm(o.posteam)] = X[o.game_id + "|" + tm(o.posteam)] || []).push(q) }
/* the schedule pack { cols, g } put right in place. F = the finished seasons' list { game: { team: id } } · X = this season's snaps (snapAdd) */
export function startersFix(G, F, X = {}) { const c = k => G.cols.indexOf(k), I = [[c("away"), c("awayQB")], [c("home"), c("homeQB")]], id = c("id"), hs = c("homeScore"), n = { past: 0, now: 0, who: [] };
  for (const g of G.g) for (const [t, q] of I) { const p = F && F[g[id]] && F[g[id]][g[t]]; if (p) { if (g[q] !== p) { g[q] = p; n.past++ } continue }
    const x = g[hs] != null && X[g[id] + "|" + tm(g[t])]; if (!x) continue; const s = starterFrom(x, g[q]); if (s !== g[q]) { n.who.push([g[id], g[t], g[q], s]); g[q] = s; n.now++ } }
  return n }
