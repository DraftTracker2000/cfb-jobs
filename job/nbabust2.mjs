/* Basketball Data Busters, list 2, NBA half (Dec 6 — the owner, 1:02 am: "and then run the data busters you listed before this list as well").
   Runs as a probe (MODE=probe PROBE=nbabust2-a / -b); nothing is written to the site. We keep no old NBA betting lines, so every game is judged
   against season form, as in nbabust.mjs: expected margin = the team's regular-season margin a game − the opponent's (each without this game)
   + the home edge. Playoff games use the full regular-season margins and the playoff home edge. Prediction first: every tag is known before tip-off.
   Seasons 2010–2026 (ESPN box scores and schedules via sportsdataverse).
    a: n1 the playoff zig-zag · n2 Game 1 road winners · n3 the first home game after a long road trip · n4 a rematch after a 20+ loss (and any loss)
       n5 afternoon tips · n6 Christmas Day · n7 top seeds that clinched early · n8 hot three-point games within a playoff series · n11 late tankers next season
    b: n9 right after trading away a starter (player box scores)
   n10 (contract year) is not run: we keep no old NBA contracts. */
import { getCsv, rowsOf, REL } from "./cbbnba.mjs";

const f1 = v => v == null || !isFinite(v) ? "—" : (v >= 0 ? "+" : "") + v.toFixed(2), pc = (a, b) => b ? (100 * a / b).toFixed(1) + "%" : "—";
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const sum = L => `${L.length} · beat form by ${f1(mean(L.map(r => r.res)))} a game · beat it in ${pc(L.filter(r => r.res > 0).length, L.length)} · won ${pc(L.filter(r => r.m > 0).length, L.length)}`;
const WEST = new Set(["DAL", "DEN", "GS", "HOU", "LAC", "LAL", "MEM", "MIN", "NO", "NOP", "NOH", "NOK", "OKC", "PHX", "POR", "SAC", "SA", "UTAH", "UTA", "SEA"]);
const day = d => Date.parse(d) / 864e5;

async function load() {
  const G = [], P = [], SCH = {}; let schCols = null;
  for (let y = 2010; y <= 2026; y++) {
    const t = await getCsv(REL("espn_nba_team_boxscores", `team_box_${y}.csv`)).catch(() => null); if (!t) continue;
    const R0 = rowsOf(t), CN = {}; for (const r of R0) if (String(r.season_type) === "2") CN[r.team_abbreviation] = (CN[r.team_abbreviation] || 0) + 1;
    const real = new Set(Object.keys(CN).filter(k => CN[k] >= 40));   /* All-Star and rookie showcase "teams" (EAST, WEST, LEB, WORLD …) are filed as regular season */
    for (const r of R0) { const st = String(r.season_type); if (st !== "2" && st !== "3") continue; if (!real.has(r.team_abbreviation) || !real.has(r.opponent_team_abbreviation)) continue; const m = +r.team_score - +r.opponent_team_score; if (!isFinite(m)) continue;
      (st === "2" ? G : P).push({ y, id: r.game_id, d: String(r.game_date).slice(0, 10), t: r.team_abbreviation, o: r.opponent_team_abbreviation, home: r.team_home_away === "home", m,
        tpm: +(r.three_point_field_goals_made ?? 0) || 0, tpa: +(r.three_point_field_goals_attempted ?? 0) || 0 }) }
    const s = await getCsv(REL("espn_nba_schedules", `nba_schedule_${y}.csv`)).catch(() => null);
    if (s) { const R = rowsOf(s); if (!schCols && R[0]) schCols = Object.keys(R[0]).filter(k => /date|time|start/i.test(k)).join(",");
      for (const r of R) { const iso = r.date || r.start_date || r.game_date_time; if (iso) SCH[r.id || r.game_id] = iso } }
  }
  return { G, P, SCH, schCols };
}

function form(G, P) {
  const TS = {}, HE = {}; for (const g of G) { const k = g.y + g.t; (TS[k] = TS[k] || { s: 0, n: 0, w: 0 }); TS[k].s += g.m; TS[k].n++; if (g.m > 0) TS[k].w++; if (g.home) (HE[g.y] = HE[g.y] || []).push(g.m) }
  const he = Object.fromEntries(Object.entries(HE).map(([y, L]) => [y, mean(L)]));
  const loo = (y, t, m) => { const X = TS[y + t]; return X && X.n > 1 ? (X.s - m) / (X.n - 1) : 0 };
  for (const g of G) { g.ex = loo(g.y, g.t, g.m) - loo(g.y, g.o, -g.m) + (g.home ? he[g.y] : -he[g.y]); g.res = g.m - g.ex }
  const phe = mean(P.filter(g => g.home).map(g => g.m));
  const full = (y, t) => { const X = TS[y + t]; return X ? X.s / X.n : 0 };
  for (const g of P) { g.ex = full(g.y, g.t) - full(g.y, g.o) + (g.home ? phe : -phe); g.res = g.m - g.ex }
  return { TS, he, phe };
}

const byTeam = L => { const BY = {}; for (const g of L) (BY[g.y + g.t] = BY[g.y + g.t] || []).push(g); for (const k in BY) BY[k].sort((a, b) => a.d.localeCompare(b.d)); return BY };

export async function run() {
  const PART = process.env.PART || "a", out = { ok: true, part: PART };
  const { G, P, SCH, schCols } = await load(); const { TS, phe } = form(G, P);
  out.games = G.length / 2; out.playoffGames = P.length / 2; out.playoffHomeEdge = f1(phe);
  const BY = byTeam(G), PB = byTeam(P);
  if (PART === "a") {
    /* playoff series: the games between a pair in a season, in order */
    const SER = {}; for (const g of P) { const k = g.y + "|" + [g.t, g.o].sort().join("-"); (SER[k] = SER[k] || []).push(g) }
    const series = Object.entries(SER).map(([k, L]) => { const mine = L.filter(g => g.t === L[0].t).sort((a, b) => a.d.localeCompare(b.d)); return { k, y: +k.slice(0, 4), L: mine } }).filter(s => s.L.length >= 4);
    for (const s of series) { const a = s.L[0].t, wa = s.L.filter(g => g.m > 0).length, wb = s.L.length - wa; s.win = wa > wb ? a : s.L[0].o; s.g1home = s.L[0].home ? a : s.L[0].o; s.g1win = s.L[0].m > 0 ? a : s.L[0].o }
    out.series = series.length;
    /* n1 the zig-zag: the next game of a series after losing by 20+ */
    const nxt = []; for (const s of series) for (const side of [0, 1]) { const L = side ? P.filter(g => g.y === s.y && g.t === s.L[0].o && g.o === s.L[0].t).sort((a, b) => a.d.localeCompare(b.d)) : s.L; for (let i = 1; i < L.length; i++) nxt.push({ g: L[i], pm: L[i - 1].m, s }) }
    out.n1_zigzag = { "after a 20+ playoff loss": sum(nxt.filter(x => x.pm <= -20).map(x => x.g)), "after a 10–19 loss": sum(nxt.filter(x => x.pm <= -10 && x.pm > -20).map(x => x.g)), "after a 1–9 loss": sum(nxt.filter(x => x.pm < 0 && x.pm > -10).map(x => x.g)),
      "after a win": sum(nxt.filter(x => x.pm > 0).map(x => x.g)), "after a 20+ loss, at home": sum(nxt.filter(x => x.pm <= -20 && x.g.home).map(x => x.g)), "on the road": sum(nxt.filter(x => x.pm <= -20 && !x.g.home).map(x => x.g)),
      "after a 20+ loss, 2018 on": sum(nxt.filter(x => x.pm <= -20 && x.g.y >= 2018).map(x => x.g)) };
    /* n2 Game 1 road winners */
    const po0 = {}; for (const g of P) if (!po0[g.y] || g.d < po0[g.y]) po0[g.y] = g.d; for (const s of series) s.r1 = day(s.L[0].d) - day(po0[s.y]) < 9;
    for (const s of series) { const t = s.L[0].t; s.round = 1 + series.filter(x => x.y === s.y && x !== s && (x.L[0].t === t || x.L[0].o === t) && x.L[0].d < s.L[0].d).length }
    const rw = series.filter(s => s.g1win !== s.g1home), hw = series.filter(s => s.g1win === s.g1home);
    out.n2_game1 = { "road team won Game 1": `${rw.length} series · went on to win ${pc(rw.filter(s => s.win === s.g1win).length, rw.length)}`, "home team won Game 1": `${hw.length} · won the series ${pc(hw.filter(s => s.win === s.g1home).length, hw.length)}`,
      "home team overall (higher seed)": `won ${pc(series.filter(s => s.win === s.g1home).length, series.length)} of series`, "road Game 1 winners, first round": `${pc(rw.filter(s => s.r1 && s.win === s.g1win).length, rw.filter(s => s.r1).length)} of ${rw.filter(s => s.r1).length}`, "later rounds": `${pc(rw.filter(s => !s.r1 && s.win === s.g1win).length, rw.filter(s => !s.r1).length)} of ${rw.filter(s => !s.r1).length}`,
      "by round": Object.fromEntries([1, 2, 3, 4].map(r => { const R = rw.filter(s => s.round === r), H = hw.filter(s => s.round === r); return [["first round", "second round", "conference finals", "Finals"][r - 1], `road won Game 1 in ${R.length} of ${R.length + H.length} · went on to win ${R.filter(s => s.win === s.g1win).length} (${pc(R.filter(s => s.win === s.g1win).length, R.length)}) · home teams that won Game 1 won ${pc(H.filter(s => s.win === s.g1home).length, H.length)} · ${R.sort((a, b) => b.y - a.y).map(s => `${s.y} ${s.g1win} ${s.win === s.g1win ? "won" : "lost"}`).join(", ")}`] })),
      "road Game 1 winners since 2015": `${pc(rw.filter(s => s.y >= 2015 && s.win === s.g1win).length, rw.filter(s => s.y >= 2015).length)} of ${rw.filter(s => s.y >= 2015).length}`,
      latest: rw.sort((a, b) => b.y - a.y).slice(0, 8).map(s => `${s.y} ${s.g1win} ${s.win === s.g1win ? "won" : "lost"} the series`).join(" · ") };
    /* n3 the first home game after a road trip */
    const hc = { "4+": [], "2–3": [], "home after a home game": [] };
    for (const k in BY) { const L = BY[k]; let run = 0; for (const g of L) { if (g.home) { (run >= 4 ? hc["4+"] : run >= 2 ? hc["2–3"] : run === 0 ? hc["home after a home game"] : []).push(g); run = 0 } else run++ } }
    out.n3_homecoming = Object.fromEntries(Object.entries(hc).map(([k, L]) => [k === "home after a home game" ? k : `first home game after ${k} road games`, sum(L)]));
    /* n4 rematches in the regular season */
    const meets = {}; for (const g of G) { const k = g.y + g.t + "|" + g.o; (meets[k] = meets[k] || []).push(g) }
    const rm = []; for (const L of Object.values(meets)) { L.sort((a, b) => a.d.localeCompare(b.d)); for (let i = 1; i < L.length; i++) rm.push({ g: L[i], pm: L[i - 1].m }) }
    out.n4_rematch = { "lost the last meeting by 20+": sum(rm.filter(x => x.pm <= -20).map(x => x.g)), "lost it by 1–19": sum(rm.filter(x => x.pm < 0 && x.pm > -20).map(x => x.g)), "won it": sum(rm.filter(x => x.pm > 0).map(x => x.g)),
      "lost by 20+, within 30 days": sum(rm.filter(x => x.pm <= -20).filter(x => true).map(x => x.g).filter(g => { const L = meets[g.y + g.t + "|" + g.o]; const i = L.indexOf(g); return i > 0 && day(g.d) - day(L[i - 1].d) <= 30 })) };
    /* n5 afternoon tips (Eastern) */
    out.scheduleTimeColumns = schCols;
    const etH = iso => { const d = new Date(iso); if (isNaN(d)) return null; const s = d.toLocaleString("en-US", { timeZone: "America/New_York", hour: "numeric", hour12: false }); return +s };
    const withT = G.filter(g => SCH[g.id]).map(g => (g.h = etH(SCH[g.id]), g)).filter(g => g.h != null && g.h >= 0);
    out.n5_tips = { gamesWithTimes: withT.length, "tip before 5 pm Eastern": sum(withT.filter(g => g.h < 17)), "home teams, before 5 pm": sum(withT.filter(g => g.h < 17 && g.home)), "road teams, before 5 pm": sum(withT.filter(g => g.h < 17 && !g.home)),
      "home teams, 5 pm or later": sum(withT.filter(g => g.h >= 17 && g.home)), "noon or earlier, home": sum(withT.filter(g => g.h <= 12 && g.home)) };
    /* n6 Christmas Day */
    const xm = G.filter(g => g.d.slice(5) === "12-25");
    out.n6_christmas = { "home teams": sum(xm.filter(g => g.home)), "road teams": sum(xm.filter(g => !g.home)), "every other home game": `home edge ${f1(mean(G.filter(g => g.home && g.d.slice(5) !== "12-25").map(g => g.m)))} vs Christmas ${f1(mean(xm.filter(g => g.home).map(g => g.m)))} a game`,
      "favorites by form (3+)": sum(xm.filter(g => g.ex >= 3)) };
    /* n7 top seeds that clinched early */
    const conf = t => WEST.has(t) ? "W" : "E", n7 = [], confCheck = {};
    for (let y = 2010; y <= 2026; y++) for (const c of ["E", "W"]) {
      const teams = Object.keys(BY).filter(k => +k.slice(0, 4) === y && conf(k.slice(4)) === c); if (teams.length < 10) continue; confCheck[y + c] = teams.length;
      const N = Object.fromEntries(teams.map(k => [k, BY[k].length])), dates = [...new Set(teams.flatMap(k => BY[k].map(g => g.d)))].sort();
      const fin = teams.map(k => [k, TS[k].w]).sort((a, b) => b[1] - a[1]), top = fin[0][0]; let clinchLeft = 0;
      for (const d of dates) { const W = {}, GP = {}; for (const k of teams) { const L = BY[k].filter(g => g.d <= d); W[k] = L.filter(g => g.m > 0).length; GP[k] = L.length }
        const best = Math.max(...teams.filter(k => k !== top).map(k => W[k] + N[k] - GP[k])); if (W[top] > best) { clinchLeft = N[top] - GP[top]; break } }
      const po = PB[top] || [], last10 = BY[top].slice(-10);
      n7.push({ y, c, t: top.slice(4), left: clinchLeft, po, last10, rounds: 0 }) }
    const roundsWon = (y, t) => series.filter(s => s.y === y && (s.L[0].t === t || s.L[0].o === t) && s.win === t).length;
    for (const x of n7) x.rounds = roundsWon(x.y, x.t);
    const early = n7.filter(x => x.left >= 8), late = n7.filter(x => x.left < 8);
    out.n7_clinched = { confTeamCounts: Object.entries(confCheck).filter(([, n]) => n !== 15).map(([k, n]) => k + ":" + n).join(" ") || "all 15", "#1 seeds": n7.length,
      "clinched #1 with 8+ games left": `${early.length} · playoffs: ${sum(early.flatMap(x => x.po))} · rounds won a year ${(mean(early.map(x => x.rounds)) || 0).toFixed(2)} · last 10 regular-season games ${f1(mean(early.flatMap(x => x.last10).map(g => g.res)))}`,
      "clinched later (or on the last week)": `${late.length} · playoffs: ${sum(late.flatMap(x => x.po))} · rounds won a year ${(mean(late.map(x => x.rounds)) || 0).toFixed(2)} · last 10 ${f1(mean(late.flatMap(x => x.last10).map(g => g.res)))}`,
      early: early.map(x => `${x.y} ${x.t} (${x.left} left, ${x.rounds} rounds)`).join(" · ") };
    /* n8 hot three-point games inside a playoff series */
    const h8 = [], c8 = [], a8 = [];
    for (const s of series) for (const side of [0, 1]) { const L = side ? P.filter(g => g.y === s.y && g.t === s.L[0].o && g.o === s.L[0].t).sort((a, b) => a.d.localeCompare(b.d)) : s.L;
      const reg = (BY[s.y + L[0].t] || []).reduce((a, g) => [a[0] + g.tpm, a[1] + g.tpa], [0, 0]); const rp = reg[1] ? reg[0] / reg[1] : null;
      for (let i = 1; i < L.length; i++) { const p = L[i - 1], g = L[i]; if (p.tpa < 25 || g.tpa < 1) continue; const pp = p.tpm / p.tpa, x = { pp, np: g.tpm / g.tpa, rp, g };
        x.s = s; (pp >= .45 ? h8 : pp <= .28 ? c8 : a8).push(x) } }
    const d8 = L => `${L.length} · that game ${(100 * mean(L.map(x => x.pp))).toFixed(1)}% → next game ${(100 * mean(L.map(x => x.np))).toFixed(1)}% (regular season ${(100 * mean(L.map(x => x.rp).filter(v => v != null))).toFixed(1)}%) · next game ${sum(L.map(x => x.g))}`;
    out.n8_threes = { "shot 45%+ from three (25+ tries)": d8(h8), "28% or worse": d8(c8), "in between": d8(a8) };
    /* n11 late tankers the next season */
    const brk = {}; for (let y = 2010; y <= 2026; y++) { const D = [...new Set(G.filter(g => g.y === y).map(g => g.d))].sort().filter(d => d.slice(5, 7) === "02"); let best = null; for (let i = 1; i < D.length; i++) { const gap = day(D[i]) - day(D[i - 1]); if (!best || gap > best.gap) best = { gap, after: D[i] } } if (best && best.gap >= 4) brk[y] = best.after }
    const tk = []; for (const k in BY) { const y = +k.slice(0, 4), t = k.slice(4), b = brk[y]; if (!b || !BY[(y + 1) + t]) continue; const L = BY[k], pre = L.filter(g => g.d < b), post = L.filter(g => g.d >= b); if (pre.length < 30 || post.length < 15) continue;
      const wp = pre.filter(g => g.m > 0).length / pre.length; if (wp >= .4) continue; const nx = BY[(y + 1) + t]; tk.push({ k, pre: mean(pre.map(g => g.m)), post: mean(post.map(g => g.m)), all: TS[k].s / TS[k].n, nxt: TS[(y + 1) + t].s / TS[(y + 1) + t].n, nw: TS[(y + 1) + t].w / TS[(y + 1) + t].n }) }
    const tank = tk.filter(x => x.post - x.pre <= -3), held = tk.filter(x => x.post - x.pre > -3);
    const d11 = L => `${L.length} team-seasons · margin ${f1(mean(L.map(x => x.all)))} → next season ${f1(mean(L.map(x => x.nxt)))} (${f1(mean(L.map(x => x.nxt - x.all)))}) · next season win % ${(100 * mean(L.map(x => x.nw))).toFixed(1)}`;
    out.n11_tank = { "under .400 at the break, 3+ points worse after it": d11(tank), "under .400 at the break, held or improved": d11(held), latest: tank.sort((a, b) => b.k.localeCompare(a.k)).slice(0, 8).map(x => `${x.k} ${f1(x.pre)}→${f1(x.post)}, next ${f1(x.nxt)}`).join(" · ") };
    /* (Dec 6, 1:26 am — the owner: "playoff and tournaments should be looked at as a whole and then by round") */
    const RNM = ["first round", "second round", "conference finals", "Finals"];
    out.n1_byRound = Object.fromEntries(RNM.map((nm, i) => [nm, `after a 20+ loss ${sum(nxt.filter(x => x.s.round === i + 1 && x.pm <= -20).map(x => x.g))} | after any loss ${sum(nxt.filter(x => x.s.round === i + 1 && x.pm < 0).map(x => x.g))}`]));
    out.n8_byRound = Object.fromEntries(RNM.map((nm, i) => [nm, `after 45%+: ${d8(h8.filter(x => x.s.round === i + 1))} | after 28% or worse: ${d8(c8.filter(x => x.s.round === i + 1))}`]));
    const g7 = series.filter(s => s.L.length === 7).map(s => { const g = s.L[6]; return { s, homeWon: g.home ? g.m > 0 : g.m < 0, y: s.y } });
    const g16 = series.flatMap(s => s.L.slice(0, Math.min(6, s.L.length)).map(g => ({ s, homeWon: g.home ? g.m > 0 : g.m < 0 })));
    out.n21_game7_byRound = { all: `${g7.length} Game 7s · home team won ${pc(g7.filter(x => x.homeWon).length, g7.length)} · Games 1–6 ${pc(g16.filter(x => x.homeWon).length, g16.length)}`,
      ...Object.fromEntries(RNM.map((nm, i) => { const G = g7.filter(x => x.s.round === i + 1), H = g16.filter(x => x.s.round === i + 1); return [nm, `${G.length} Game 7s · home won ${G.filter(x => x.homeWon).length} (${pc(G.filter(x => x.homeWon).length, G.length)}) · Games 1–6 at home ${pc(H.filter(x => x.homeWon).length, H.length)}`] })) };
    return out;
  }
  /* b: n9 right after trading away a starter */
  const STINT = {}; let pcols = null;
  for (let y = 2010; y <= 2026; y++) { const tx = await fetch(REL("espn_nba_player_boxscores", `player_box_${y}.csv`), { redirect: "follow" }).then(r => r.ok ? r.text() : null).catch(() => null); if (!tx) continue;
    const R = rowsOf(tx); if (!pcols && R[0]) pcols = Object.keys(R[0]).filter(k => /start|min|team_abb|athlete_id|display_name|season_type/i.test(k)).join(",");
    for (const r of R) { if (String(r.season_type) !== "2" || !(+r.minutes > 0) || !BY[y + r.team_abbreviation] || (BY[y + r.team_abbreviation] || []).length < 40) continue; const k = y + "|" + r.athlete_id + "|" + r.team_abbreviation; const s = STINT[k] = STINT[k] || { y, id: r.athlete_id, nm: r.athlete_display_name, t: r.team_abbreviation, n: 0, min: 0, st: 0, first: "9", last: "0" };
      s.n++; s.min += +r.minutes; if (/true|1/i.test(String(r.starter))) s.st++; const d = String(r.game_date).slice(0, 10); if (d < s.first) s.first = d; if (d > s.last) s.last = d } }
  out.playerCols = pcols;
  const byP = {}; for (const s of Object.values(STINT)) (byP[s.y + "|" + s.id] = byP[s.y + "|" + s.id] || []).push(s);
  const moves = []; for (const L of Object.values(byP)) { if (L.length < 2) continue; L.sort((a, b) => a.first.localeCompare(b.first)); for (let i = 0; i < L.length - 1; i++) { const a = L[i], b = L[i + 1]; if (a.n >= 15 && a.st / a.n >= .5 && a.min / a.n >= 25 && b.first > a.last) moves.push({ y: a.y, nm: a.nm, from: a.t, to: b.t, d: a.last, d2: b.first }) } }
  const win = (k, d, after, n = 10) => { const L = BY[k] || []; return after ? L.filter(g => g.d > d).slice(0, n) : L.filter(g => g.d <= d).slice(-n) };
  const lost = moves.map(x => ({ x, pre: win(x.y + x.from, x.d, false), post: win(x.y + x.from, x.d, true) })).filter(z => z.pre.length >= 8 && z.post.length >= 8);
  const got = moves.map(x => ({ x, pre: win(x.y + x.to, x.d2, false), post: win(x.y + x.to, x.d2 > x.d ? x.d2 : x.d, true) })).filter(z => z.pre.length >= 8 && z.post.length >= 8);
  const d9 = L => `${L.length} · last 10 before ${f1(mean(L.flatMap(z => z.pre).map(g => g.res)))} → first 10 after ${f1(mean(L.flatMap(z => z.post).map(g => g.res)))} against form · margin ${f1(mean(L.flatMap(z => z.pre).map(g => g.m)))} → ${f1(mean(L.flatMap(z => z.post).map(g => g.m)))}`;
  out.n9_trade = { "starters moved midseason (25+ min, started half his games, 15+ games)": moves.length, "the team that lost him": d9(lost), "the team that got him (from his first game there)": d9(got),
    latest: moves.sort((a, b) => b.d.localeCompare(a.d)).slice(0, 10).map(x => `${x.d} ${x.nm} ${x.from}→${x.to}`).join(" · ") };
  return out;
}
