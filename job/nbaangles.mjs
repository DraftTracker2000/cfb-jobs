/* Today's NBA betting angles (Nov 28 — the owner, 11:05 pm: "so the ones you want"; hunt 84, docs/research/pattern-hunt-84.md). The four that held
   walking forward (each season's rules picked only from the seasons before it, 5+ seasons at 53.5%+), as tested:
     rf7   a road favorite of 7+ → its team total over                                  476–369 (56.3%, 7 seasons)
     fbp   the day's biggest fast-break gap — a defense that gives up few fast-break points against an offense that scores few → that
           team's total over                                                             570–472 (54.7%, 8)
     rest  top team vs top team: a rest edge of 2+ days → the rested team covers           125–98 (56.1%, 9)
     off3  top team vs top team: 3+ days off → its team total over                       124–101 (55.1%, 9)
   Top = the team's win % so far (10+ games; before that, last season's) in the top half of the league that day. Regular season and play-in
   (the playoffs were tested apart; nothing held). Team totals are the line's own (total and spread split), as tested.
   Data: ESPN's team box scores (sportsdataverse's public files, as job/cbbnba.mjs), today's lines from our own odds pulls (/api/lines), and
   for this season's earlier days ESPN's closing line kept with the referee data (p2000_cbb-refs) — worked out once, blind (bf, rule 17).
   Output: pack "p<season>_cbb-nbaang" = { t, v, season, day, team: [angle…], past: { day: { team } } }; an angle =
   { k, lab, day, h, a, team, opp, bet: { t: "tt" | "ats", side, dir, line }, why, hit, rec, r (1 won · 0 lost · null push), bf } */
import { REL, getCsv, rowsOf } from "./cbbnba.mjs";

export const NBA_ANG = [
  { k: "rf7-tt-over", lab: "Road favorite of 7+", hit: 56.3, rec: [476, 369] },
  { k: "fbp-tt-over", lab: "Fast-break defense", hit: 54.7, rec: [570, 472] },
  { k: "tvt-rest-ats", lab: "Rest edge, top teams", hit: 56.1, rec: [125, 98] },
  { k: "tvt-off3-tt-over", lab: "3+ days off, top teams", hit: 55.1, rec: [124, 101] }];
const A = Object.fromEntries(NBA_ANG.map(x => [x.k, x]));
const etDay = ms => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const dnum = day => Math.round(Date.parse(day + "T12:00:00Z") / 864e5);
const nick = s => String(s || "").replace("Trail Blazers", "Blazers").trim().split(/\s+/).pop();
const med = a => { a = a.filter(x => x != null && isFinite(x)).sort((p, q) => p - q); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2 };
const half = v => Math.round(v * 2) / 2;
const mean = a => { const v = a.filter(x => x != null && isFinite(x)); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null };

/* one season of team games (regular season 2, playoffs 3, play-in 5) from ESPN's team box scores */
export function boxGames(text) {
  const n = v => { const x = parseFloat(v); return isFinite(x) ? x : null }, out = [];
  for (const r of rowsOf(text)) { const st = +r.season_type; if (![2, 3, 5].includes(st)) continue; const pf = n(r.team_score), pa = n(r.opponent_team_score); if (pf == null || pa == null) continue;
    const ms = Date.parse(r.game_date_time); if (!isFinite(ms)) continue;
    out.push({ gid: String(r.game_id), st, ms, day: etDay(ms), team: r.team_abbreviation, opp: r.opponent_team_abbreviation, home: r.team_home_away === "home", nick: nick(r.team_display_name), pf, pa, fbp: n(r.fast_break_points) }) }
  return out;
}

/* everything known about the league going into a day, from the games before it */
/* each team's game days from the season's schedule: { team: ["YYYY-MM-DD", …] }, regular season, play-in and playoffs, postponed and canceled games out. The box-score file can run a few
   days behind it (Dec 15, data audit #71: on Dec 4 the Mavericks and Spurs read "3 days off" two days after they'd played) */
export function schedDays(text) { const D = {}; if (!text) return D;
  for (const r of rowsOf(text)) { if (![2, 3, 5].includes(+r.season_type) || /postpon|cancel/i.test(r.status_type_name || "")) continue;   /* a game whose day has passed counts even before the file marks it final */ const ms = Date.parse(r.date); if (!isFinite(ms)) continue; const d = etDay(ms); for (const t of [r.home_abbreviation, r.away_abbreviation]) if (t) (D[t] = D[t] || []).push(d) }
  return D }
export function context(G, lastWp, SD = {}) {
  const by = {}, byGame = {};
  for (const g of G) { (by[g.team] = by[g.team] || []).push(g); byGame[g.gid + "|" + g.team] = g }
  for (const t in by) by[t].sort((a, b) => a.ms - b.ms);
  /* each game's win % going in: 10+ regular-season games this season, else last season's (.5 when new) */
  for (const t in by) { let w = 0, n = 0, wp = null; for (const g of by[t]) { if (g.st !== 3) { wp = n >= 10 ? w / n : (lastWp[t] != null ? lastWp[t] : .5) } g.wp = wp; if (g.st !== 3) { n++; if (g.pf > g.pa) w++ } } }
  const before = (t, day) => (by[t] || []).filter(g => g.day < day);
  const form = (t, day) => { const P = before(t, day), L = P.slice(-10); if (L.length < 5) return null;
    return { o_fbp: mean(L.map(g => g.fbp)), d_fbp: mean(L.map(g => { const o = byGame[g.gid + "|" + g.opp]; return o ? o.fbp : null })) } };
  const rest = (t, day) => { const P = before(t, day), L = [...P.map(g => g.day), ...(SD[t] || []).filter(d => d < day)].sort(); return L.length ? dnum(day) - dnum(L[L.length - 1]) - 1 : null };
  /* win % going into this game: the same rule, counted from the games before the day */
  const wpIn = (t, day) => { const P = before(t, day).filter(g => g.st !== 3); return P.length >= 10 ? P.filter(g => g.pf > g.pa).length / P.length : (lastWp[t] != null ? lastWp[t] : .5) };
  /* top half that day: against every team's win % as it stood going into its most recent game before the day (as tested) */
  const topCut = day => { const v = []; for (const t in by) { const P = before(t, day); if (P.length && P[P.length - 1].wp != null) v.push(P[P.length - 1].wp) } return v.length >= 20 ? med(v) : .5 };
  return { by, byGame, form, rest, wpIn, topCut };
}

/* the day's angles. games: [{ h, a, sp (home spread), ou, neutral }] (team abbreviations) */
export function pickDay(C, games, day, nm = x => x) {
  const out = [], cut = C.topCut(day), Sd = [];
  for (const g of games) { if (g.sp == null || !isFinite(g.sp)) continue;
    const hr = C.rest(g.h, day), ar = C.rest(g.a, day), ht = C.wpIn(g.h, day) >= cut, at = C.wpIn(g.a, day) >= cut, ou = g.ou != null && isFinite(g.ou) ? +g.ou : null;
    const sides = [[g.h, g.a, -g.sp, hr, ar, true], [g.a, g.h, +g.sp, ar, hr, false]];
    for (const [t, o, exp, r, or, home] of sides) { const imp = ou != null ? (ou + exp) / 2 : null, base = { day, h: g.h, a: g.a, team: nm(t), opp: nm(o), tm: t, om: o };
      /* a road favorite of 7+ → its team total over */
      if (!home && !g.neutral && exp >= 7 && imp != null) out.push({ ...base, k: "rf7-tt-over", bet: { t: "tt", side: nm(t), dir: "over", line: half(imp) }, why: `${nm(t)} favored by ${exp} on the road` });
      if (ht && at) {
        /* top vs top: a rest edge of 2+ days → the rested team covers */
        if (r != null && or != null && r - or >= 2) out.push({ ...base, k: "tvt-rest-ats", bet: { t: "ats", side: nm(t), line: -exp }, why: `${nm(t)} have had ${r} days off, the ${nm(o)} ${or}` });
        /* top vs top: 3+ days off → its team total over */
        if (r != null && r >= 3 && imp != null) out.push({ ...base, k: "tvt-off3-tt-over", bet: { t: "tt", side: nm(t), dir: "over", line: half(imp) }, why: `${nm(t)} have had ${r} days off` }) }
      const L = C.form(t, day), O = C.form(o, day); if (L && O && L.d_fbp != null && O.o_fbp != null && imp != null) Sd.push({ base, t, o, a: -L.d_fbp, b: -O.o_fbp, imp, L, O }) } }
  /* the day's single biggest fast-break gap: my defense gives up few fast-break points, their offense scores few (z within the day) */
  if (Sd.length >= 2) { const z = k => { const v = Sd.map(s => s[k]), m = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1)) || 1; return v.map(x => (x - m) / sd) };
    const za = z("a"), zb = z("b"); let bi = 0; for (let i = 1; i < Sd.length; i++) if (za[i] + zb[i] > za[bi] + zb[bi]) bi = i; const s = Sd[bi];
    out.push({ ...s.base, k: "fbp-tt-over", bet: { t: "tt", side: nm(s.t), dir: "over", line: half(s.imp) }, why: `${nm(s.t)} give up ${s.L.d_fbp.toFixed(1)} fast-break points a game · ${nm(s.o)} score ${s.O.o_fbp.toFixed(1)}` }) }
  return out.map(x => ({ ...x, lab: A[x.k].lab, hit: A[x.k].hit, rec: A[x.k].rec }));
}

/* a pick's result from the final score: 1 won, 0 lost, null push */
export function grade(a, G) { const g = G.find(x => x.day === a.day && x.team === a.tm && x.opp === a.om); if (!g) return undefined;
  const v = a.bet.t === "ats" ? g.pf - g.pa + a.bet.line : g.pf - a.bet.line; return v > 0 ? 1 : v < 0 ? 0 : null }

/* the day's games, the ones already started too: a night run reads only games still to come, and a kept pick whose game had started lost its start time, so the page called it still to come (read back live, Dec 26: the Hawks at 11 pm) */
export const dayGames = (todays, prev, day) => { const L = todays.map(g => ({ h: g.h, a: g.a, sp: g.sp, ou: g.ou, ko: g.ko })), have = new Set(L.map(g => g.h + "|" + g.a)); return [...((prev && prev.day === day && prev.games) || []).filter(g => !have.has(g.h + "|" + g.a)), ...L] };
export async function buildNbaAngles({ getPack, putPack, log = console.log, curNba, getLines, now = Date.now(), csv = null }) {
  const get = async y => csv ? csv(y) : getCsv(REL("espn_nba_team_boxscores", `team_box_${y}.csv`));
  const [cur, last, prev, refs, L] = await Promise.all([get(curNba), get(curNba - 1), getPack(`p${curNba}_cbb-nbaang`).catch(() => null), getPack("p2000_cbb-refs").catch(() => null), getLines ? getLines().catch(() => null) : null]);
  if (!cur) throw new Error("no team box scores for " + curNba);
  const G = boxGames(cur), GL = last ? boxGames(last) : [];
  const lastWp = {}; { const w = {}; for (const g of GL) if (g.st !== 3) { const x = w[g.team] = w[g.team] || [0, 0]; x[1]++; if (g.pf > g.pa) x[0]++ } for (const t in w) lastWp[t] = w[t][0] / w[t][1] }
  const sc = csv ? (csv.sched ? await csv.sched(curNba) : null) : await getCsv(REL("espn_nba_schedules", `nba_schedule_${curNba}.csv`)).catch(() => null);
  const C = context(G, lastWp, schedDays(sc)), N = {}, NM = {}; for (const g of G) { N[g.nick] = g.team; NM[g.team] = g.nick } const nm = t => NM[t] || t;   /* the odds feed's names → ESPN's abbreviations, by nickname */
  const past = Object.assign({}, (prev && prev.past) || {});
  /* (games list is read below; the day's rollover waits for it) */
  /* today: the soonest day with games still to start, from our own lines (the books' median) */
  const games = []; let day = null;
  for (const x of ((L && L.latest && L.latest.g) || [])) { const ko = Date.parse(x.ko); if (!(ko > now)) continue; const h = N[nick(x.h)], a = N[nick(x.a)]; if (!h || !a) continue;
    const B = Object.values(x.b || {}).filter(Array.isArray); if (!B.length) continue; games.push({ h, a, sp: med(B.map(v => v[0])), ou: med(B.map(v => v[3])), ko, day: etDay(ko) }) }
  if (games.length) day = games.map(g => g.day).sort()[0];
  const todays = games.filter(g => g.day === day);
  if (prev && prev.day && prev.day !== day && (prev.team || []).length) past[prev.day] = { team: prev.team };
  let team = pickDay(C, todays, day, nm);
  /* a day already picked keeps its picks as made (rule 17); a later run only adds games whose lines came in since (the day's fast-break pick stays the first one) */
  if (prev && prev.day === day && (prev.team || []).length) { const have = new Set(prev.team.map(a => a.h + "|" + a.a)), fb = prev.team.some(a => a.k === "fbp-tt-over");
    team = [...prev.team, ...team.filter(a => !have.has(a.h + "|" + a.a) && !(fb && a.k === "fbp-tt-over"))] }
  /* this season's earlier days, worked out once from the games before each, on ESPN's closing line (bf: never shown before tip) */
  const RG = (refs && refs.g && refs.g.n) || {}, rc = refs && refs.cols ? Object.fromEntries(refs.cols.map((c, i) => [c, i])) : null, byGid = {};
  for (const g of G) if (g.home) byGid[g.gid] = g;
  if (rc) { const D = {}; for (const [gid, r] of Object.entries(RG)) { if (r[rc.season] !== curNba) continue; const g = byGid[gid]; if (!g || g.st === 3 || r[rc.spread] == null || (day && g.day >= day) || g.day >= etDay(now)) continue;
      (D[g.day] = D[g.day] || []).push({ h: g.team, a: g.opp, sp: +r[rc.spread], ou: r[rc.total] != null ? +r[rc.total] : null, neutral: !!r[rc.neutral] }) }
    let nb = 0; for (const [d, gs] of Object.entries(D)) if (!past[d]) { const P = pickDay(C, gs, d, nm); if (P.length) { past[d] = { team: P.map(a => ({ ...a, bf: 1 })) }; nb++ } }
    if (nb) log(`nba angles: ${nb} earlier days worked out (blind)`) }
  /* grade */
  let w = 0, l = 0; for (const d in past) for (const a of past[d].team || []) { if (a.r === 0 || a.r === 1) { a.r ? w++ : l++; continue } const r = grade(a, G); if (r === undefined) continue; a.r = r; if (r === 1) w++; else if (r === 0) l++ }
  const out = { t: now, v: 1, season: curNba, day, games: dayGames(todays, prev, day), team, past };
  await putPack(`p${curNba}_cbb-nbaang`, out);
  log(`nba angles: ${day || "no day"} · ${todays.length} games with a line · ${team.length} angles${team.length ? " — " + team.map(a => `${a.lab}: ${a.bet.side} ${a.bet.t === "tt" ? "over " + a.bet.line : (a.bet.line > 0 ? "+" : "") + a.bet.line}`).join(" · ") : ""} · this season ${w}–${l}`);
  return out;
}
