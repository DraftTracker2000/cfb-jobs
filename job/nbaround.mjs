/* Data Busters by round, NBA (Dec 6 — the owner, 1:26 am: "playoff and tournaments should be looked at as a whole and then by round"; 1:29 am:
   "it should apply to all the data busters that it would cover"). Runs as a probe (PROBE=nbaround); nothing is written to the site.
   ESPN box scores via sportsdataverse, 2010–2026; showcase "teams" (All-Star, rookie games) out. Each test gives the whole first, then by round.
    best-team-title (series won by the better point differential) · db-seed-matchup (series won with home court) · nba-stars-playoffs (25+ ppg stars)
    nba-ft-merchants (free-throw rate kept) · nba-gobert-lift/2 (his teams' playoff defense) */
import { getCsv, rowsOf, REL } from "./cbbnba.mjs";

const pc = (a, b) => b ? (100 * a / b).toFixed(1) + "%" : "—", f1 = v => v == null || !isFinite(v) ? "—" : (v >= 0 ? "+" : "") + v.toFixed(2);
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const RN = ["first round", "second round", "conference finals", "Finals"];

export async function run() {
  const out = { ok: true }, G = [], P = [], PL = [];
  for (let y = 2010; y <= 2026; y++) {
    const t = await getCsv(REL("espn_nba_team_boxscores", `team_box_${y}.csv`)).catch(() => null); if (!t) continue;
    const R0 = rowsOf(t), CN = {}; for (const r of R0) if (String(r.season_type) === "2") CN[r.team_abbreviation] = (CN[r.team_abbreviation] || 0) + 1;
    const real = new Set(Object.keys(CN).filter(k => CN[k] >= 40));
    for (const r of R0) { const st = String(r.season_type); if ((st !== "2" && st !== "3") || !real.has(r.team_abbreviation) || !real.has(r.opponent_team_abbreviation)) continue;
      const m = +r.team_score - +r.opponent_team_score; if (!isFinite(m)) continue;
      const fga = +r.field_goals_attempted || 0, fta = +r.free_throws_attempted || 0, orb = +r.offensive_rebounds || 0, tov = +(r.total_turnovers ?? r.turnovers) || 0;
      (st === "2" ? G : P).push({ y, id: r.game_id, d: String(r.game_date).slice(0, 10), t: r.team_abbreviation, o: r.opponent_team_abbreviation, home: r.team_home_away === "home", m,
        pts: +r.team_score, opp: +r.opponent_team_score, poss: fga - orb + tov + .44 * fta }) }
    const px = await fetch(REL("espn_nba_player_boxscores", `player_box_${y}.csv`), { redirect: "follow" }).then(r => r.ok ? r.text() : null).catch(() => null);
    if (px) for (const r of rowsOf(px)) { const st = String(r.season_type); if ((st !== "2" && st !== "3") || !(+r.minutes > 0) || !real.has(r.team_abbreviation)) continue;
      PL.push({ y, st, id: r.athlete_id, nm: r.athlete_display_name, t: r.team_abbreviation, d: String(r.game_date).slice(0, 10), g: r.game_id, min: +r.minutes, pts: +r.points || 0, fga: +r.field_goals_attempted || 0, fta: +r.free_throws_attempted || 0 }) }
  }
  /* series and rounds */
  const SER = {}; for (const g of P) { const k = g.y + "|" + [g.t, g.o].sort().join("-"); (SER[k] = SER[k] || []).push(g) }
  const series = Object.entries(SER).map(([k, L]) => { const a = L[0].t, mine = L.filter(g => g.t === a).sort((x, z) => x.d.localeCompare(z.d)); return { y: +k.slice(0, 4), a, b: L[0].o, L: mine } }).filter(s => s.L.length >= 4);
  for (const s of series) { const wa = s.L.filter(g => g.m > 0).length; s.win = wa > s.L.length - wa ? s.a : s.b; s.hc = s.L[0].home ? s.a : s.b; s.round = 1 + series.filter(x => x.y === s.y && x !== s && [x.a, x.b].includes(s.a) && x.L[0].d < s.L[0].d).length }
  const rnd = {}; for (const s of series) for (const g of s.L) { rnd[g.id] = s.round }
  out.series = series.length; out.byRound = RN.map((n, i) => `${n} ${series.filter(s => s.round === i + 1).length}`).join(" · ");
  const TS = {}; for (const g of G) { const k = g.y + g.t; (TS[k] = TS[k] || { s: 0, n: 0, pts: 0, opp: 0, poss: 0 }); TS[k].s += g.m; TS[k].n++; TS[k].pts += g.pts; TS[k].opp += g.opp; TS[k].poss += g.poss }
  const md = (y, t) => TS[y + t] ? TS[y + t].s / TS[y + t].n : 0;
  /* best team / better point differential wins the series */
  const bt = r => { const S = series.filter(s => !r || s.round === r); const w = S.filter(s => s.win === (md(s.y, s.a) >= md(s.y, s.b) ? s.a : s.b)).length; return `${w} of ${S.length} (${pc(w, S.length)})` };
  const champ = {}; for (const s of series.filter(s => s.round === 4)) champ[s.y] = s.win;
  const best = {}; for (const k in TS) { const y = +k.slice(0, 4); if (!best[y] || TS[k].s / TS[k].n > md(y, best[y])) best[y] = k.slice(4) }
  const bestRound = y => { const L = series.filter(s => s.y === y && [s.a, s.b].includes(best[y])).sort((a, b) => a.round - b.round); const lost = L.find(s => s.win !== best[y]); return lost ? lost.round : 5 };
  out.bestTeam = { "series won by the better point differential": bt(0), ...Object.fromEntries(RN.map((n, i) => [n, bt(i + 1)])),
    "titles won by the season's best team": `${Object.keys(champ).filter(y => champ[y] === best[y]).length} of ${Object.keys(champ).length}`,
    "where the best team went out": Object.keys(champ).map(y => `${y} ${best[y]} ${bestRound(+y) === 5 ? "won it" : "out in the " + RN[bestRound(+y) - 1]}`).join(" · ") };
  /* home court in a series */
  const hcw = r => { const S = series.filter(s => !r || s.round === r); const w = S.filter(s => s.win === s.hc).length; const gap = mean(S.map(s => { const o = s.hc === s.a ? s.b : s.a; return md(s.y, s.hc) - md(s.y, o) })); return `${w} of ${S.length} (${pc(w, S.length)}) · home team better by ${f1(gap)} a game on average` };
  const near = r => { const S = series.filter(s => (!r || s.round === r) && Math.abs(md(s.y, s.a) - md(s.y, s.b)) < 2); const w = S.filter(s => s.win === s.hc).length; return `${w} of ${S.length} (${pc(w, S.length)})` };
  out.seedMatchup = { "series won with home court": hcw(0), ...Object.fromEntries(RN.map((n, i) => [n, hcw(i + 1)])), "teams within 2 points a game, home court won": near(0), ...Object.fromEntries(RN.map((n, i) => [n + ", within 2", near(i + 1)])) };
  /* stars in the playoffs: 25+ ppg regular season, 8+ playoff games, 2015 on */
  const ps = {}; for (const r of PL) { if (r.y < 2015) continue; const k = r.y + "|" + r.id; const x = ps[k] = ps[k] || { nm: r.nm, y: r.y, reg: [0, 0, 0, 0], po: {} };
    const ts = [r.pts, r.fga, r.fta, 1]; if (r.st === "2") ts.forEach((v, i) => x.reg[i] += v); else { const rd = rnd[r.g] || 0; const a = x.po[rd] = x.po[rd] || [0, 0, 0, 0]; ts.forEach((v, i) => a[i] += v) } }
  const tsp = a => a[1] + .44 * a[2] ? 100 * a[0] / (2 * (a[1] + .44 * a[2])) : null, add = L => L.reduce((s, a) => s.map((v, i) => v + a[i]), [0, 0, 0, 0]);
  const stars = Object.values(ps).filter(x => x.reg[3] >= 40 && x.reg[0] / x.reg[3] >= 25 && add(Object.values(x.po))[3] >= 8);
  const sline = (L, rd) => { const R = L.map(x => ({ reg: x.reg, po: rd ? x.po[rd] : add(Object.values(x.po)) })).filter(z => z.po && z.po[3] >= (rd ? 3 : 8));
    return `${R.length} star-seasons · points a game ${(mean(R.map(z => z.reg[0] / z.reg[3])) || 0).toFixed(1)} → ${(mean(R.map(z => z.po[0] / z.po[3])) || 0).toFixed(1)} · true shooting ${f1(mean(R.map(z => tsp(z.po) - tsp(z.reg))))}` };
  out.stars = { all: sline(stars, 0), ...Object.fromEntries(RN.map((n, i) => [n + " (3+ games in it)", sline(stars, i + 1)])) };
  /* free-throw merchants: 1,500+ regular-season and 150+ playoff minutes; FT rate = FTA / FGA */
  const pm = {}; for (const r of PL) { const k = r.y + "|" + r.id; const x = pm[k] = pm[k] || { reg: [0, 0, 0], po: {} }; const v = [r.fta, r.fga, r.min]; if (r.st === "2") v.forEach((a, i) => x.reg[i] += a); else { const a = x.po[rnd[r.g] || 0] = x.po[rnd[r.g] || 0] || [0, 0, 0]; v.forEach((q, i) => a[i] += q) } }
  const PM = Object.values(pm).map(x => ({ ...x, all: Object.values(x.po).reduce((s, a) => s.map((v, i) => v + a[i]), [0, 0, 0]) })).filter(x => x.reg[2] >= 1500 && x.all[2] >= 150 && x.reg[1] > 0);
  const cut = PM.map(x => x.reg[0] / x.reg[1]).sort((a, b) => b - a)[Math.floor(PM.length / 10)];
  const kept = (L, rd) => { const R = L.map(x => ({ r: x.reg[0] / x.reg[1], p: rd ? x.po[rd] : x.all })).filter(z => z.p && z.p[1] >= 20); return `${R.length} · kept ${pc(mean(R.map(z => (z.p[0] / z.p[1]) / z.r)) * 100, 100)} of their rate` };
  out.ftMerchants = { "player-seasons": PM.length, "top tenth cutoff": cut ? cut.toFixed(2) : null, "top tenth, all rounds": kept(PM.filter(x => x.reg[0] / x.reg[1] >= cut), 0), "everyone else, all rounds": kept(PM.filter(x => x.reg[0] / x.reg[1] < cut), 0),
    ...Object.fromEntries(RN.map((n, i) => [n, `top tenth ${kept(PM.filter(x => x.reg[0] / x.reg[1] >= cut), i + 1)} | everyone else ${kept(PM.filter(x => x.reg[0] / x.reg[1] < cut), i + 1)}`])) };
  /* Gobert: his teams' playoff points allowed per 100 possessions against the opponent's regular-season offense, by round */
  const gobG = new Set(PL.filter(r => /Gobert/.test(r.nm) && r.st === "3").map(r => r.g + "|" + r.t));
  const ortg = (y, t) => TS[y + t] ? 100 * TS[y + t].pts / TS[y + t].poss : null;
  const dl = L => `${L.length} games · allowed ${f1(mean(L.map(g => 100 * g.opp / g.poss - ortg(g.y, g.o))))} per 100 against the opponent's usual · won ${L.filter(g => g.m > 0).length}–${L.filter(g => g.m < 0).length}`;
  const GP = P.filter(g => gobG.has(g.id + "|" + g.t)), AP = P;
  out.gobert = { "his playoff games": dl(GP), "every playoff team": dl(AP), ...Object.fromEntries(RN.map((n, i) => [n, `Gobert ${dl(GP.filter(g => rnd[g.id] === i + 1))} | every team ${dl(AP.filter(g => rnd[g.id] === i + 1))}`])) };
  return out;
}
