/* Data Busters 29 (Dec 5 — the owner, 2:04 am: "you can run all of these that are possible"; 8:10 pm: "feel free to run the data busters"):
   do NBA rookies drafted by contenders develop better? Runs as a probe (MODE=probe PROBE=db29); nothing is written to the site.
   Prediction first (rule 12): tagged on draft night — the drafting team's regular-season win % the season just ended (a contender: .600 or
   better) — then scored on how the player turned out by his third season, against players taken in the same part of the draft by everyone else.
   Picks: CBBD /draft/picks (one call). Seasons: the site's NBA history pack (p2000_cbb-nbahist: ESPN box-score season lines, 2009 on).
   Team records: ESPN schedules (sportsdataverse). Drafts 2008–2022, so every player has had three seasons. */
import { configure, cb, getPack } from "./cbb.mjs";

const REL = y => `https://github.com/sportsdataverse/sportsdataverse-data/releases/download/espn_nba_schedules/nba_schedule_${y}.csv`;
function parseCsv(t) { const out = []; let row = [], f = "", q = false;
  for (let i = 0; i < t.length; i++) { const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { f += '"'; i++ } else q = false } else f += ch }
    else if (ch === '"') q = true; else if (ch === ",") { row.push(f); f = "" } else if (ch === "\n") { row.push(f); out.push(row); row = []; f = "" } else if (ch !== "\r") f += ch }
  if (f || row.length) { row.push(f); out.push(row) } return out }
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, "").replace(/[^a-z]/g, "");
const nick = s => String(s || "").trim().split(/\s+/).pop().toLowerCase();

export async function run({ site, token }) {
  configure({ site, token: process.env.JOB_TOKEN || token, mode: "cbb" });
  const H = await getPack("p2000_cbb-nbahist"); if (!H || !H.seasons) return { ok: false, error: "no NBA history" };
  const draft = await cb("/draft/picks"); if (!Array.isArray(draft) || !draft.length) return { ok: false, error: "no draft picks" };
  const keys = Object.keys(draft[0]);
  /* team win % by season (regular season), keyed by full name and by nickname */
  const WP = {};
  for (let y = 2008; y <= 2022; y++) { let t = null; for (let k = 0; k < 3 && !t; k++) { try { const r = await fetch(REL(y), { redirect: "follow" }); if (r.ok) t = await r.text() } catch (e) { } }
    if (!t) continue; const R = parseCsv(t), h = R[0], c = n => h.indexOf(n); const I = { st: c("season_type"), hl: c("home_location"), hn: c("home_name"), al: c("away_location"), an: c("away_name"), hs: c("home_score"), as: c("away_score"), cm: c("status_type_completed") };
    const W = {}; for (const r of R.slice(1)) { if (I.st >= 0 && String(r[I.st]) !== "2") continue; const hs = +r[I.hs], as = +r[I.as]; if (!(hs >= 0 && as >= 0) || hs === as) continue;
      for (const [nm, won] of [[`${r[I.hl]} ${r[I.hn]}`, hs > as], [`${r[I.al]} ${r[I.an]}`, as > hs]]) { const o = W[nm] = W[nm] || [0, 0]; o[won ? 0 : 1]++ } }
    WP[y] = {}; for (const [nm, [w, l]] of Object.entries(W)) if (w + l >= 40) { WP[y][nm.toLowerCase()] = w / (w + l); WP[y]["~" + nick(nm)] = w / (w + l) } }
  /* players' season lines by normalized name */
  const BY = {}; for (const [s, P] of Object.entries(H.seasons)) for (const [eid, r] of Object.entries(P)) { const k = norm(r[0]); ((BY[k] = BY[k] || {})[eid] = BY[k][eid] || {})[s] = r }
  const teamOf = d => d.nbaTeam || d.nbaTeamName || d.team || d.draftTeam || "";
  const rows = [], miss = { team: 0, player: 0 };
  for (const d of draft) { const y = +d.year, ov = +d.overall; if (!(y >= 2008 && y <= 2022 && ov >= 1)) continue;
    const tn = String(teamOf(d)), wp = (WP[y] || {})[tn.toLowerCase()] ?? (WP[y] || {})["~" + nick(tn)];
    if (wp == null) { miss.team++; continue }
    const cand = BY[norm(d.name)] || {}; let best = null;
    for (const [eid, S] of Object.entries(cand)) { const first = Math.min(...Object.keys(S).map(Number)); if (first >= y + 1 && first <= y + 2 && (!best || first < best.first)) best = { eid, first, S } }
    const s3 = best && best.S[String(y + 3)], s1 = best && best.S[String(y + 1)];
    const per36 = r => r && r[4] > 0 ? 36 * (r[5] + r[6] + r[7]) / r[4] : null, mpg = r => r && r[2] > 0 ? r[4] / r[2] : 0;
    if (!best) miss.player++;
    rows.push({ y, ov, tn, wp, con: wp >= .6, inY3: !!(s3 && s3[2] >= 20), mpg1: mpg(s1), mpg3: mpg(s3), p1: per36(s1), p3: per36(s3) });
  }
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null, f1 = v => v == null ? "—" : v.toFixed(1);
  const sum = L => { const g = L.filter(r => r.p1 != null && r.p3 != null && r.mpg1 >= 8 && r.mpg3 >= 8);
    return `${L.length} picks · in the league with 20+ games in year 3 ${(100 * L.filter(r => r.inY3).length / Math.max(1, L.length)).toFixed(0)}% · year-3 minutes a game ${f1(avg(L.map(r => r.mpg3)))} (rookie ${f1(avg(L.map(r => r.mpg1)))}) · points+rebounds+assists per 36, rookie → year 3 (both 8+ mpg, ${g.length}): ${f1(avg(g.map(r => r.p1)))} → ${f1(avg(g.map(r => r.p3)))} (${(avg(g.map(r => r.p3 - r.p1)) >= 0 ? "+" : "")}${f1(avg(g.map(r => r.p3 - r.p1)))})` };
  const out = {};
  for (const [lab, lo, hi] of [["picks 1–10", 1, 10], ["11–20", 11, 20], ["21–30", 21, 30], ["31–60", 31, 60]]) { const L = rows.filter(r => r.ov >= lo && r.ov <= hi);
    out[lab] = { contender: sum(L.filter(r => r.con)), others: sum(L.filter(r => !r.con)) } }
  out["picks 11–60, the worst teams (under .400) for contrast"] = sum(rows.filter(r => r.ov >= 11 && r.wp < .4));
  return { ok: true, draftFields: keys.join(","), drafts: "2008–2022", picks: rows.length, contenderPicks: rows.filter(r => r.con).length, miss, teamsWithRecords: Object.keys(WP).length, out };
}
