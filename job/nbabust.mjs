/* Basketball Data Busters, NBA half (Dec 5 — the owner, 10:1x pm, on the basketball list: "All 22 (Recommended)"). Runs as a probe (MODE=probe
   PROBE=nbabust); nothing is written to the site. We keep no old NBA betting lines, so — as the earlier NBA studies did — every game is judged
   against what the two teams' season form says: expected home margin = home team's season margin a game − the away team's (each without this
   game) + that season's home edge. "Beat form" = actual margin minus that. Prediction first: every tag is known before tip-off.
   Seasons 2010–2026 (ESPN box scores via sportsdataverse); playoffs from the site's p2000_cbb-nbapo; missed games and minutes from
   p2000_cbb-nbahist; coaches from p2000_cbb-nbastats (each coach's Wikipedia record table).
    11 after a blowout loss · 12 the first game after the All-Star break · 13 win streaks · 14 bad teams after the trade deadline ·
    15 a midseason coaching change · 16 are three-point-heavy teams streakier · 19 a star sitting · 20 big favorites playing down ·
    21 Game 7 at home · 22 the night after overtime */
import { configure, getPack } from "./cbb.mjs";
import { REL, getCsv, rowsOf } from "./cbbnba.mjs";

const f1 = v => v == null || !isFinite(v) ? "—" : (v >= 0 ? "+" : "") + v.toFixed(2), pc = (a, b) => b ? (100 * a / b).toFixed(1) + "%" : "—";
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null, sd = a => { const m = mean(a); return a.length > 1 ? Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)) : null };
const sum = L => `${L.length} · beat form by ${f1(mean(L.map(r => r.res)))} a game · beat it in ${pc(L.filter(r => r.res > 0).length, L.length)} · won ${pc(L.filter(r => r.m > 0).length, L.length)}`;

export async function run({ site, token }) {
  configure({ site, token: process.env.JOB_TOKEN || token, mode: "cbb" });
  const out = { ok: true }, G = [], OT = {};
  let hdr = null;
  for (let y = 2010; y <= 2026; y++) {
    const t = await getCsv(REL("espn_nba_team_boxscores", `team_box_${y}.csv`)).catch(() => null); if (!t) continue;
    const R = rowsOf(t); if (!hdr) hdr = Object.keys(R[0] || {}).join(",");
    const CN = {}; for (const r of R) if (String(r.season_type) === "2") CN[r.team_abbreviation] = (CN[r.team_abbreviation] || 0) + 1;   /* (Dec 6) All-Star and rookie showcase "teams" are filed as regular season: out */
    for (const r of R) { if (String(r.season_type) !== "2" || !(CN[r.team_abbreviation] >= 40 && CN[r.opponent_team_abbreviation] >= 40)) continue; const m = +r.team_score - +r.opponent_team_score; if (!isFinite(m)) continue;
      G.push({ y, id: r.game_id, d: String(r.game_date).slice(0, 10), t: r.team_abbreviation, o: r.opponent_team_abbreviation, home: r.team_home_away === "home", m,
        fga: +r.field_goals_attempted || 0, tpa: +(r.three_point_field_goals_attempted ?? r.three_point_field_goals_made_three_point_field_goals_attempted) || 0 }) }
    const s = await getCsv(REL("espn_nba_schedules", `nba_schedule_${y}.csv`)).catch(() => null);
    if (s) for (const r of rowsOf(s)) { const p = +(r.status_period ?? r.period); if (p > 4) OT[r.id || r.game_id] = p }
  }
  const PART = process.env.PART || "a";
  out.games = G.length / 2; out.boxCols = (hdr || "").slice(0, 400); out.otGames = Object.keys(OT).length;
  /* season margins and home edge */
  const TS = {}, HE = {}; for (const g of G) { const k = g.y + g.t; (TS[k] = TS[k] || { s: 0, n: 0, fga: 0, tpa: 0 }); TS[k].s += g.m; TS[k].n++; TS[k].fga += g.fga; TS[k].tpa += g.tpa; if (g.home) (HE[g.y] = HE[g.y] || []).push(g.m) }
  const he = Object.fromEntries(Object.entries(HE).map(([y, L]) => [y, mean(L) / 1]));   // the home team's average margin = the home edge (teams balance out over a season)
  const loo = (y, t, m) => { const X = TS[y + t]; return X && X.n > 1 ? (X.s - m) / (X.n - 1) : 0 };
  for (const g of G) { const ex = loo(g.y, g.t, g.m) - loo(g.y, g.o, -g.m) + (g.home ? he[g.y] : -he[g.y]); g.ex = ex; g.res = g.m - ex }
  const BY = {}; for (const g of G) (BY[g.y + g.t] = BY[g.y + g.t] || []).push(g); for (const k in BY) BY[k].sort((a, b) => a.d.localeCompare(b.d));
  const prevOf = new Map(); for (const k in BY) BY[k].forEach((g, i) => { if (i) prevOf.set(g, BY[k][i - 1]) });
  const ALL = G.filter(g => prevOf.has(g));
  if (PART === "a") {
  /* 11 */ out.q11_blowout = { "lost the last game by 20+": sum(ALL.filter(g => prevOf.get(g).m <= -20)), "by 30+": sum(ALL.filter(g => prevOf.get(g).m <= -30)), "everyone else": sum(ALL.filter(g => prevOf.get(g).m > -20)) };
  /* 12: the All-Star break = each season's longest league-wide gap in February */
  const days = y => [...new Set(G.filter(g => g.y === y).map(g => g.d))].sort(); const brk = {};
  for (let y = 2010; y <= 2026; y++) { const D = days(y).filter(d => d.slice(5, 7) === "02"); let best = null; for (let i = 1; i < D.length; i++) { const gap = (Date.parse(D[i]) - Date.parse(D[i - 1])) / 864e5; if (!best || gap > best.gap) best = { gap, after: D[i] } } if (best && best.gap >= 4) brk[y] = best.after }
  const firstAfter = []; for (const k in BY) { const y = +k.slice(0, 4), b = brk[y]; if (!b) continue; const g = BY[k].find(x => x.d >= b); if (g) firstAfter.push(g) }
  out.q12_allstar = { seasons: Object.keys(brk).length, "first game after the break": sum(firstAfter), home: sum(firstAfter.filter(g => g.home)), road: sum(firstAfter.filter(g => !g.home)),
    "teams .600+ before the break": sum(firstAfter.filter(g => { const L = BY[g.y + g.t].filter(x => x.d < g.d); return L.length && L.filter(x => x.m > 0).length / L.length >= .6 })) };
  /* 13: win streaks */
  const streak = g => { const L = BY[g.y + g.t]; let n = 0; for (let i = L.indexOf(g) - 1; i >= 0 && L[i].m > 0; i--) n++; return n };
  ALL.forEach(g => g.ws = streak(g));
  out.q13_streaks = { "won the last 5–7": sum(ALL.filter(g => g.ws >= 5 && g.ws <= 7)), "8+": sum(ALL.filter(g => g.ws >= 8)), "0–4": sum(ALL.filter(g => g.ws < 5)) };
  /* 14: bad teams after the trade deadline (Feb 8 as the line; it moves a few days year to year) */
  const tk = { bad: [[], []], rest: [[], []] };
  for (const k in BY) { const L = BY[k], pre = L.filter(g => g.d.slice(5) < "02-08" || g.d.slice(5) > "09-01"), post = L.filter(g => g.d.slice(5) >= "02-08" && g.d.slice(5) < "06-01"); if (pre.length < 30 || post.length < 15) continue;
    const wp = pre.filter(g => g.m > 0).length / pre.length, b = wp < .4 ? tk.bad : tk.rest; b[0].push(mean(pre.map(g => g.m))); b[1].push(mean(post.map(g => g.m))) }
  out.q14_deadline = { "under .400 at the deadline": `${tk.bad[0].length} team-seasons · margin a game ${f1(mean(tk.bad[0]))} before → ${f1(mean(tk.bad[1]))} after (${f1(mean(tk.bad[1]) - mean(tk.bad[0]))})`,
    "everyone else": `${tk.rest[0].length} · ${f1(mean(tk.rest[0]))} → ${f1(mean(tk.rest[1]))} (${f1(mean(tk.rest[1]) - mean(tk.rest[0]))})` };
  /* 15: midseason coaching changes */
  try { const K = await getPack("p2000_cbb-nbastats"), C = (K && K.coh) || {}, TM = {};
    for (const [nm, X] of Object.entries(C)) for (const r of X.r || []) { const k = r[0] + "|" + r[1]; (TM[k] = TM[k] || []).push({ nm, g: (+r[2] || 0) + (+r[3] || 0) }) }
    const ch = [], bad = [];
    for (const [k, L] of Object.entries(TM)) { if (L.length !== 2) continue; const [y, tm] = k.split("|"); const prev = TM[(+y - 1) + "|" + tm] || []; const first = L.find(c => prev.some(p => p.nm === c.nm)) || null; if (!first) continue;
      const GL = BY[y + tm]; if (!GL || GL.length < 60) { bad.push(k); continue } const n = first.g; if (n < 5 || n > GL.length - 10) continue;
      const before = GL.slice(0, n), after = GL.slice(n); ch.push({ k, nm: L.find(c => c !== first).nm, pre: mean(before.map(g => g.m)), post: mean(after.map(g => g.m)), pre10: mean(before.slice(-10).map(g => g.m)), post10: mean(after.slice(0, 10).map(g => g.m)) }) }
    out.q15_coach = { changes: ch.length, notMatched: bad.length, "margin a game before → after": `${f1(mean(ch.map(c => c.pre)))} → ${f1(mean(ch.map(c => c.post)))}`, "last 10 before → first 10 after": `${f1(mean(ch.map(c => c.pre10)))} → ${f1(mean(ch.map(c => c.post10)))}`,
      improved: `${ch.filter(c => c.post > c.pre).length} of ${ch.length}`, latest: ch.sort((a, b) => b.k.localeCompare(a.k)).slice(0, 8).map(c => `${c.k} ${c.nm} ${f1(c.pre)}→${f1(c.post)}`).join(" · "),
      compare: "bad teams' own drift after February (q14) is the same-ilk check" } } catch (e) { out.q15_coach = "failed: " + e.message }
  /* 16: three-point-heavy teams and how much their games swing */
  const TSL = Object.entries(TS).filter(([k, X]) => X.n >= 60 && X.fga > 0).map(([k, X]) => ({ k, y: +k.slice(0, 4), r3: X.tpa / X.fga, sdres: sd(BY[k].map(g => g.res)), sdm: sd(BY[k].map(g => g.m)) }));
  const byY = {}; for (const x of TSL) (byY[x.y] = byY[x.y] || []).push(x); for (const y in byY) { const L = byY[y].sort((a, b) => a.r3 - b.r3); L.forEach((x, i) => x.q = Math.floor(4 * i / L.length)) }
  out.q16_threes = Object.fromEntries([3, 2, 1, 0].map(q => [["lightest", "2nd", "3rd", "heaviest"][q] + " quarter of three-point share", `${TSL.filter(x => x.q === q).length} team-seasons · game-to-game swing against form ${(mean(TSL.filter(x => x.q === q).map(x => x.sdres)) || 0).toFixed(2)} points`]));
  return out }
  /* 19: a team's top player (most minutes a game, 30+) sitting — what it costs against form (2010 on; rest and injury aren't told apart) */
  try { const H = await getPack("p2000_cbb-nbahist"), S = (H && H.seasons) || {}, MI = (H && H.miss) || {}; const star = {};
    for (const [y, P] of Object.entries(S)) for (const [eid, r] of Object.entries(P)) { const mpg = r[2] ? r[4] / r[2] : 0; if (mpg < 30 || r[2] < 40) continue; const k = y + r[1]; if (!star[k] || mpg > star[k].mpg) star[k] = { eid, mpg, nm: r[0] } }
    const sat = [], played = [];
    for (const g of G) { const s = star[g.y + g.t]; if (!s) continue; const miss = ((MI[g.y] || {})[s.eid] || []).map(String); (miss.includes(g.d.replace(/-/g, "")) ? sat : played).push(g) }
    out.q19_star = { "the team's top player sat": sum(sat), played: sum(played), note: "against season form, which already includes the games he missed" } } catch (e) { out.q19_star = "failed: " + e.message }
  /* 20: big favorites by form */
  out.q20_bigfav = { "favored by 10+ on form": sum(G.filter(g => g.ex >= 10)), "15+": sum(G.filter(g => g.ex >= 15)), "favored by 3–9.9": sum(G.filter(g => g.ex >= 3 && g.ex < 10)),
    "10+ against a team under .300": sum(G.filter(g => { if (g.ex < 10) return false; const X = TS[g.y + g.o]; const L = BY[g.y + g.o]; return L && L.filter(x => x.m > 0).length / L.length < .3 })) };
  /* 21: Game 7 at home */
  try { const P = await getPack("p2000_cbb-nbapo"), S = (P && P.s) || {}; const g7 = [], g16 = [], all = [];
    for (const [y, L] of Object.entries(S)) for (const r of L) { const won = r[3] > r[4]; all.push(won); if (/game 7\b/i.test(r[7] || "")) g7.push({ y, h: r[1], a: r[2], won }); else if (/game [1-6]\b/i.test(r[7] || "")) g16.push(won) }
    out.q21_game7 = { "Game 7s": g7.length, "home team won": pc(g7.filter(x => x.won).length, g7.length), "Games 1–6 at home": pc(g16.filter(Boolean).length, g16.length), "every playoff game at home": pc(all.filter(Boolean).length, all.length),
      since2015: pc(g7.filter(x => +x.y >= 2015 && x.won).length, g7.filter(x => +x.y >= 2015).length), latest: g7.slice(-8).map(x => `${x.y} ${x.a}@${x.h} ${x.won ? "home" : "road"}`).join(" · ") } } catch (e) { out.q21_game7 = "failed: " + e.message }
  /* 22: the night after overtime (back-to-backs) */
  const b2b = ALL.filter(g => (Date.parse(g.d) - Date.parse(prevOf.get(g).d)) / 864e5 === 1);
  out.q22_overtime = { "back-to-back after an overtime game": sum(b2b.filter(g => OT[prevOf.get(g).id])), "back-to-back after regulation": sum(b2b.filter(g => !OT[prevOf.get(g).id])), "after overtime with a day off or more": sum(ALL.filter(g => OT[prevOf.get(g).id] && !b2b.includes(g))) };
  return out;
}
