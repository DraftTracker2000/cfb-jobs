/* The 26 regular-season NBA games the open box-score files leave out (Dec 15, data audit #65): two of Kobe Bryant's in 2005-06 alone, so his 2,832
   points read 2,752 and the season record went to James Harden. job/nba-missing-games.json holds their box scores (18 from ESPN's own game pages, 8
   added up from the open play-by-play; each side's points add up to the final). Every job that reads a season's file puts them back here, and
   only the ones that file doesn't have, so nothing is counted twice if the source fills them in. */
import { readFileSync } from "node:fs";
const D = JSON.parse(readFileSync(new URL("./nba-missing-games.json", import.meta.url), "utf8")), IX = Object.fromEntries(D.cols.map((c, i) => [c, i]));
export const MISS_YEARS = [...new Set(D.g.map(g => g.y))];
/* and the seasons whose own lines are put right (Dec 26): one already kept is read once more */
export const FIX_YEARS = [...new Set([...D.fix.map(g => g.y), ...D.twice.map(t => t[0])])];
const LONG = { fgm: "field_goals_made", fga: "field_goals_attempted", tpm: "three_point_field_goals_made", tpa: "three_point_field_goals_attempted", ftm: "free_throws_made", fta: "free_throws_attempted", oreb: "offensive_rebounds", dreb: "defensive_rebounds",
  ast: "assists", stl: "steals", blk: "blocks", tov: "turnovers", pf: "fouls" };
const q = v => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s };
const split = l => { const o = []; let c = "", k = false; for (let i = 0; i < l.length; i++) { const x = l[i]; if (k) { if (x === '"') { if (l[i + 1] === '"') { c += '"'; i++ } else k = false } else c += x } else if (x === '"') k = true; else if (x === ",") { o.push(c); c = "" } else if (x !== "\r") c += x } o.push(c); return o };
function add(y, text, kind) {
  const G = D.g.filter(g => g.y === +y); if (!text || !G.length) return text; const L = text.split("\n"), H = split(L[0]), gi = H.indexOf("game_id"); if (gi < 0) return text;
  const ti = H.indexOf("team_abbreviation"), have = new Set(), tm = {}, TF = H.map((h, i) => [h, i]).filter(([h]) => /^team_(id|name|uid|slug|location|display_name|short_display_name|color|alternate_color|logo)$/.test(h));
  for (let i = 1; i < L.length; i++) { if (!L[i]) continue; const f = split(L[i]); have.add(f[gi]); if (f.length === H.length && !tm[f[ti]]) tm[f[ti]] = Object.fromEntries(TF.map(([h, j]) => [h, f[j]])) }
  const out = []; for (const g of G) { if (have.has(g.id)) continue;
    for (const s of ["h", "a"]) { const ab = g[s], op = g[s === "h" ? "a" : "h"], me = s === "h" ? g.hs : g.as, th = s === "h" ? g.as : g.hs, A = tm[ab] || {}, O = tm[op] || {}, P = g.p.filter(r => r[0] === ab);
      const base = { ...A, game_id: g.id, season: g.y, season_type: 2, game_date: g.d, team_id: s === "h" ? g.hid : g.aid, team_abbreviation: ab, team_score: me, opponent_team_score: th, team_winner: me > th, opponent_team_id: s === "h" ? g.aid : g.hid, opponent_team_abbreviation: op,
        opponent_team_name: O.team_name, opponent_team_location: O.team_location, opponent_team_display_name: O.team_display_name, home_away: s === "h" ? "home" : "away", team_home_away: s === "h" ? "home" : "away" };
      if (kind === "team") { const t = k => P.reduce((v, r) => v + r[IX[k]], 0), r = { ...base, total_rebounds: t("oreb") + t("dreb"), team_turnovers: 0, total_turnovers: t("tov") }; for (const k in LONG) r[LONG[k]] = t(k); out.push(r) }
      else for (const p of P) { const r = { ...base, athlete_id: p[IX.id], athlete_display_name: p[IX.name], starter: p[IX.starter] ? "True" : "False", did_not_play: "False", minutes: p[IX.min], points: p[IX.pts], rebounds: p[IX.oreb] + p[IX.dreb] }; for (const k in LONG) r[LONG[k]] = p[IX[k]]; out.push(r) } } }
  return out.length ? text.replace(/\s*$/, "\n") + out.map(r => H.map(h => q(r[h])).join(",")).join("\n") + "\n" : text }
/* lines the file has blank (Dec 26): the six play-in games of May 2021, zeros for everybody (Tatum's 50 among them), and 22 games of Olbrich's whose row has no name. Each man's line goes over his blank one, or in with his team's
   when he has none; a line the source has filled in since is left as it is. And a man written twice in one season, under two ids: the second one's rows go */
export function putRight(y, text) {
  const G = D.fix.filter(g => g.y === +y), T = new Map(D.twice.filter(t => t[0] === +y).map(t => [t[1], t[2]])); if (!text || !(G.length || T.size)) return text;
  const L = text.split("\n"), H = split(L[0]), at = Object.fromEntries(H.map((h, i) => [h, i])); if (at.game_id == null || at.athlete_id == null) return text; const idOf = v => String(v || "").replace(/\.0$/, ""), ofMan = h => /^(athlete_|starter$|ejected$|did_not_play$|active$|reason$|sc_|plus_minus$)/.test(h);
  const W = new Map(G.map(g => [g.id, new Map(g.p.map(r => [r[1], r]))])), own = new Set(), man = {}, mate = {}, two = new Map();
  if (T.size) for (let i = 1; i < L.length; i++) { const f = split(L[i]); if ([...T.values()].includes(idOf(f[at.athlete_id]))) own.add(f[at.game_id] + "|" + idOf(f[at.athlete_id])) }
  const put = (f, r) => { const S = { minutes: r[IX.min], points: r[IX.pts], rebounds: r[IX.oreb] + r[IX.dreb], starter: r[IX.starter] ? "True" : "False", did_not_play: "False", reason: "", plus_minus: "", athlete_id: r[1], athlete_display_name: r[2] }; for (const k in LONG) S[LONG[k]] = r[IX[k]]; for (const k in S) if (at[k] != null) f[at[k]] = String(S[k]); return f.map(q).join(",") };
  const out = [L[0]]; for (let i = 1; i < L.length; i++) { const l = L[i]; if (!l) { out.push(l); continue } const f = split(l), g = f[at.game_id], id = idOf(f[at.athlete_id]);
    if (T.has(id) && own.has(g + "|" + T.get(id))) continue; const M = W.get(g); if (id && G.some(x => x.p.some(r => r[1] === id)) && !man[id]) man[id] = f;
    if (M) { mate[g + "|" + f[at.team_abbreviation]] = f; const r = M.get(id); if (r) { M.delete(id); if (!(+f[at.minutes] > 0) && !(+f[at.points] > 0)) { out.push(put(f, r)); continue } } } out.push(l) }
  const more = []; for (const g of G) for (const r of W.get(g.id).values()) { const t = mate[g.id + "|" + r[0]]; if (!t) continue; more.push(put(H.map((h, j) => ofMan(h) ? /^athlete_/.test(h) && man[r[1]] ? man[r[1]][j] : "" : t[j]), r)) }
  return more.length ? out.join("\n").replace(/\s*$/, "\n") + more.join("\n") + "\n" : out.join("\n") }
/* the men whose lines of a season are put right, for a kept file that only needs those men again */
export const fixMen = y => new Set(D.fix.filter(g => g.y === +y).flatMap(g => g.p.map(r => r[1])));
/* a season's player box-score file / team box-score file (CSV text), with the games it leaves out added at the end */
export const withMissing = (y, text) => putRight(y, add(y, text, "player"));
export const withMissingTeams = (y, text) => add(y, text, "team");
