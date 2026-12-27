/* This week's college football betting angles (Nov 19 — the owner, 1:24 pm: "i don't know why you can't access the lines"; study hunt 79,
   docs/checks/college-angles-test-2026-11-19.txt). Only what held in both halves of the test (2014–19 / 2020–26), the week's single biggest
   mismatch among FBS-vs-FBS games with a line, each team judged on its previous 10 games (crossing seasons, 5+ needed):
     ball security (offense rarely turns it over vs a defense that rarely forces it) → that team covers 63.5% (67/61), its team total over 57.9% (57/59)
     yards a carry → game under 57.9% (62/55) · points → game under 57.7% (62/54) · yards a pass → game under 55.6% (58/53), other team covers 55.2% (56/55)
   CFBD through the site's proxy (finished seasons cost no call; this season about one call a week of games).
   Output: pack "pYYYY_colang" = { t, v, season, week, games, team: [ { k, lab, gid, team, opp, bet, why, hit, h } ], past: { week: [...] } } */
import { gzipSync } from "node:zlib";

/* hunt 80 (Nov 19 — the owner, 5:04 pm: "1 & 2 you have the go ahead to do both"): walking forward — each season's rules picked from the seasons
   before only — these held; hit = how they did in the seasons after they were picked (h = won, lost). Yards a pass → other side covers went 21–23 and came off. */
/* Dec 23 (the owner's picks: "Power vs power only", "Take both off"; docs/research/unders-dec23/CLOSER.md): the unders on points, yards a carry, yards a pass and a newly ranked team run only
   between two power programs from here on: 236–163 together since 2014. The 4th-quarter team total under is done.
   Dec 24 (his BT-E: "Keep only the newly ranked one"; the Data Checker found no split before 2024 for the other three): points, yards a carry and yards a pass are done too, before their power rows had
   made a pick. The newly ranked one is a new row (…-pow-…), so weeks already saved keep the old ones and their count (rule 17). end: the last week an angle picks for · from: the first; no earlier week is filled */
const LAST = [2026, 15], NEXT = [2026, 16], FALL = [2027, 1], POW_H = [126, 93], POW_HIT = 57.5, wkIn = (A, g) => { const n = g.season * 100 + g.week; return (!A.end || n <= A.end[0] * 100 + A.end[1]) && (!A.from || n >= A.from[0] * 100 + A.from[1]) };
const TESTED = [
  { k: "give", bet: "ats-me", hit: 56.6, h: [111, 85], lab: "Ball security" },
  { k: "give", bet: "tt-over", hit: 55.4, h: [107, 86], lab: "Ball security" },
  { k: "ypc", bet: "tot-under", hit: 54.8, h: [57, 47], lab: "Yards a carry", end: LAST },
  { k: "pf", bet: "tot-under", hit: 54.3, h: [57, 48], lab: "Points", end: LAST },
  { k: "ypa", bet: "tot-under", hit: 54.1, h: [73, 62], lab: "Yards a pass", end: LAST },
  /* hunt 81 (Nov 28 — the owner, 10:41 am: "sure add it"; docs/research/pattern-hunt-81.md): the week's biggest success-rate mismatch (that
     offense vs the other defense) → bet against that team. Forward 58–45 in 7 seasons; power vs power 28–22, the rest 22–17. Counts from the
     week it was added (rule 17): weeks already saved keep what they had. */
  { k: "succ", bet: "ats-other", hit: 56.3, h: [58, 45], lab: "Success rate", add: [2026, 13], end: LAST },
  /* Dec 24 (his BT-J: "Off the page, keep counting it"; docs/research/two-gaps-dec24): weeks 1 to 10 only, 71–48 by one count and 63–48 by the other, picked and graded here from the 2027 season and shown nowhere
     (the page lists only the angles in its COL_ANG_FWD) */
  { k: "succ", id: "succ-wk10-watch", bet: "ats-other", hit: 56.8, h: [63, 48], lab: "Success rate", from: FALL, lastWk: 10 },
  /* hunt 81, walked forward inside the Group of 5 (Nov 28 — the owner, 10:52 am: "Add both, G5 games only"): among Group of 5 vs Group of 5
     games only, the week's biggest 4th-quarter-points mismatch (that offense vs the other defense) → under. Forward inside the Group of 5:
     its team total under 61–44 (7 seasons), the game under 78–57 (9 seasons). */
  { k: "q4", bet: "tt-under", hit: 58.1, h: [61, 44], lab: "4th-quarter points", g5: true, add: [2026, 13], end: LAST },
  { k: "q4", bet: "tot-under", hit: 57.8, h: [78, 57], lab: "4th-quarter points", g5: true, add: [2026, 13], end: LAST },
  /* Dec 24 (his BT-J: "Yes, only at 7 or more"): the week's biggest, and only when the spread is 7 or more: from the 2027 season. Under 62–41 to 2025 by the Data Checker's count (72–43 by the other), 64–46 with 2026 to week 12; under 7 it lost on both */
  { k: "q4", id: "q4-big-tot-under", bet: "tot-under", hit: 58.2, h: [64, 46], lab: "4th-quarter points", g5: true, from: FALL, minSp: 7 }];
/* hunt 82 (Nov 28 — the owner, 12:29 pm: "we should definitely exhaust all areas of angles"; 12:4x pm picks; docs/research/pattern-hunt-82.md):
   spots from the schedule — every game in the spot gets the bet, not just the week's biggest. Forward records (walk forward, by tier):
     alt   home team at 4,000+ ft vs a visitor from under 2,000 ft → home covers 92–60 (power vs power 39–20, the rest 45–37)
     l10   power vs power: a team that just lost as a 10+ favorite → game under 108–75 (9 seasons, inside power vs power)
     nrk   a team newly in the AP poll → game under 104–82 (power vs power 69–49, the rest 26–20)
     riv   power vs power rivalry game with a home underdog → the favorite covers 165–128
     tease power vs power road underdog of +1.5 to +2.5 teased 6 → +7.5 to +8.5: legs 107–27 (79.9%; break-even 72.4% a leg) */
const SPOTS = [
  { k: "alt-ats-me", hit: 60.5, h: [92, 60], lab: "Altitude", add: [2026, 13] },
  { k: "l10-tot-under", hit: 59.0, h: [108, 75], lab: "After a big upset loss", add: [2026, 13] },
  { k: "nrk-tot-under", hit: 55.9, h: [104, 82], lab: "Newly ranked", add: [2026, 13], end: LAST },
  { k: "nrk-pow-tot-under", hit: POW_HIT, h: POW_H, lab: "Newly ranked", from: NEXT },
  { k: "riv-ats-fav", hit: 56.3, h: [165, 128], lab: "Rivalry", add: [2026, 13] },
  { k: "tease-leg", hit: 79.9, h: [107, 27], lab: "Teaser leg", need: 72.4, add: [2026, 13] }];
/* add: [season, week] an angle went on the board. (Nov 28 — the owner, 11:15 am: "go live with the college stuff now … include what the record
   would be this season on what the computer pulls thanks to the algo like you did nfl") Its earlier weeks that season are worked out once, blind
   (each week from the games before it, by this same picker), and marked bf (CLAUDE.md rule 17); the angles already saved in a week are never
   touched — only the new angle's pick is added. */
const ADDK = Object.fromEntries([...TESTED.filter(A => A.add).map(A => [A.k + "-" + A.bet, A.add]), ...SPOTS.filter(A => A.add).map(A => [A.k, A.add])]);
/* power programs (CLAUDE.md rule 15; the 2026 Pac-12 stays with the rest — the owner, Nov 27) */
const POWER = new Set(["SEC", "Big Ten", "ACC", "Big 12"]);
const isPow = (conf, team, y) => team === "Notre Dame" || POWER.has(conf) || ((conf === "Pac-12" || conf === "Pac-10") && y <= 2023) || (conf === "Big East" && y <= 2012);
const M = { pf: 1, ypc: 1, ypa: 1, give: -1, succ: 1, q4: 1 };
const r2 = v => v == null ? null : Math.round(v * 100) / 100;
const fbs = x => String(x || "").toLowerCase() === "fbs";

export async function buildColAngles({ cf, season, log = console.log, prev = null, rivals = null }) {
  const G = [], BOX = {};
  for (const y of [season - 1, season]) {
    const g = await cf(`/games?year=${y}&seasonType=regular`); if (!Array.isArray(g)) throw new Error(`no games ${y}`);
    for (const x of g) if (fbs(x.homeClassification || x.home_division) && fbs(x.awayClassification || x.away_division))
      G.push({ id: x.id, season: y, week: x.week, date: x.startDate || x.start_date, home: x.homeTeam || x.home_team, away: x.awayTeam || x.away_team,
        hs: x.homePoints ?? x.home_points ?? null, as: x.awayPoints ?? x.away_points ?? null, hc: x.homeConference ?? x.home_conference ?? "", ac: x.awayConference ?? x.away_conference ?? "",
        neutral: !!(x.neutralSite ?? x.neutral_site), venue: x.venueId ?? x.venue_id ?? null });
  }
  const lines = {}; for (const y of [season - 1, season]) { const L = await cf(`/lines?year=${y}&seasonType=regular`);
    for (const x of L || []) { const ls = x.lines || []; const c = ls.find(l => /consensus/i.test(l.provider || "") && l.spread != null) || ls.find(l => l.spread != null);
      const ou = ls.map(l => +l.overUnder).filter(v => isFinite(v) && v > 0);
      if (c) lines[x.id] = { sp: +c.spread, ou: ou.length ? ou.reduce((a, b) => a + b, 0) / ou.length : null } } }   // CFBD spread: home side, negative = home favored
  const open = G.filter(g => g.season === season && g.hs == null), week = open.length ? Math.min(...open.map(g => g.week)) : null;
  const weeks = {}; for (const g of G) if (g.hs != null) (weeks[g.season] = weeks[g.season] || new Set()).add(g.week);
  for (const y of Object.keys(weeks)) for (const w of weeks[y]) { const B = await cf(`/games/teams?year=${y}&week=${w}&seasonType=regular`);
    for (const x of B || []) for (const t of x.teams || []) { const st = {}; for (const s of t.stats || []) st[s.category] = s.stat;
      const ca = String(st.completionAttempts || "").split(/[-\/]/), att = +ca[1] || null;
      BOX[x.id + "|" + (t.team || t.school)] = { car: +st.rushingAttempts || null, ryd: +st.rushingYards || 0, att, pyd: +st.netPassingYards || 0, give: +st.turnovers || 0 } } }
  /* success rate from the play-by-play, as hunt 81 measured it: scrimmage plays (a rush, pass, sack or interception on downs 1–4) that gained
     half the distance on 1st down, 70% on 2nd, all of it on 3rd and 4th. Finished seasons are the proxy's kept copy (no call). */
  const SUCC = {}, Q4 = {};   // Q4: an offense's 4th-quarter points from its own touchdowns (7) and field goals (3), as hunt 81 counted them
  for (const y of Object.keys(weeks)) for (const w of weeks[y]) { const P = await cf(`/plays?year=${y}&week=${w}&seasonType=regular`); const n = {}, k = {};
    for (const p of P || []) { const pt = String(p.playType ?? "").toLowerCase(), dn = +p.down, dist = +p.distance, yg = +p.yardsGained, qk = p.gameId + "|" + p.offense;
      Q4[qk] = (Q4[qk] || 0) + (+p.period === 4 ? (/touchdown/.test(pt) && !/interception|fumble|punt|kickoff|blocked/.test(pt) ? 7 : /field goal good/.test(pt) ? 3 : 0) : 0);
      if (!(/rush|pass|sack|interception/.test(pt)) || !(dn >= 1 && dn <= 4) || !isFinite(dist) || !isFinite(yg)) continue;
      const key = p.gameId + "|" + p.offense; n[key] = (n[key] || 0) + 1; if (yg >= (dn === 1 ? .5 : dn === 2 ? .7 : 1) * dist) k[key] = (k[key] || 0) + 1 }
    for (const key in n) SUCC[key] = (k[key] || 0) / n[key] }
  /* each team's games in order (FBS vs FBS with a line, as in the test), its numbers and what it allowed */
  const done = G.filter(g => g.hs != null && lines[g.id]).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const val = (g, t) => { const B = BOX[g.id + "|" + t] || {}, H = t === g.home; return { pf: H ? g.hs : g.as, ypc: B.car ? B.ryd / B.car : null, ypa: B.att ? B.pyd / B.att : null, give: B.give ?? null, succ: SUCC[g.id + "|" + t] ?? null, q4: Q4[g.id + "|" + t] ?? null } };
  const H = {}; for (const g of done) for (const [t, o] of [[g.home, g.away], [g.away, g.home]]) (H[t] = H[t] || []).push({ date: String(g.date), o: val(g, t), d: val(g, o) });
  const mean = (A, f) => { const v = A.map(f).filter(x => x != null && isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null };
  /* a team's last 10 games before a date (the week's first kickoff), so an earlier week is worked out only from what was known then */
  const form = (t, before) => { const A = (H[t] || []).filter(x => x.date < before).slice(-10); if (A.length < 5) return null; const o = { n: A.length };
    for (const m in M) { o["o_" + m] = mean(A, x => x.o[m]); o["d_" + m] = mean(A, x => x.d[m]) } return o };
  const z = arr => { const v = arr.filter(x => x != null), m = v.reduce((a, b) => a + b, 0) / (v.length || 1), s = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, v.length - 1)) || 1; return arr.map(x => x == null ? null : (x - m) / s) };
  const f1 = v => v == null ? "—" : (Math.round(v * 10) / 10).toFixed(1);
  const why = (k, s) => k === "give" ? `${s.t} gives it away ${f1(s.L.o_give)} a game · ${s.o} forces ${f1(s.O.d_give)}` : k === "ypc" ? `${s.t} ${f1(s.L.o_ypc)} yds a carry · ${s.o} allows ${f1(s.O.d_ypc)}`
    : k === "pf" ? `${s.t} scores ${f1(s.L.o_pf)} · ${s.o} allows ${f1(s.O.d_pf)}`
    : k === "q4" ? `${s.t} scores ${f1(s.L.o_q4)} in the 4th quarter · ${s.o} allows ${f1(s.O.d_q4)}`
    : k === "succ" ? `${s.t} stays on schedule ${Math.round(100 * s.L.o_succ)}% of plays · ${s.o} allows ${Math.round(100 * s.O.d_succ)}%` : `${s.t} ${f1(s.L.o_ypa)} yds a pass · ${s.o} allows ${f1(s.O.d_ypa)}`;
  /* the spots' data (finished seasons are the proxy's kept copy): venue elevations, each school's home elevation, the AP poll, the rivalry list */
  const VEN = {}; for (const v of (await cf(`/venues`)) || []) VEN[v.id] = +v.elevation;
  const HOMEL = {}; for (const y of [season - 1, season]) for (const t of (await cf(`/teams/fbs?year=${y}`)) || []) { const e = +(t.location && t.location.elevation); if (isFinite(e)) HOMEL[t.school] = e }
  const AP = {}; for (const w of (await cf(`/rankings?year=${season}&seasonType=regular`)) || []) for (const p of w.polls || []) if (/AP/.test(p.poll || "")) for (const r of p.ranks || []) AP[w.week + "|" + r.school] = r.rank;
  const RIV = new Set((rivals || []).map(([a, b]) => [a, b].sort().join("|")));
  const ranked = (w, t) => AP[w + "|" + t] != null;
  const prevG = (t, g) => { let p = null; for (const x of done) { if (x.season !== g.season || String(x.date) >= String(g.date)) continue; if (x.home === t || x.away === t) p = x } return p };
  const pickSpots = WK => { const out = [];
    for (const g of WK) { const ln = lines[g.id]; if (!ln) continue; const hp = isPow(g.hc, g.home, g.season), ap = isPow(g.ac, g.away, g.season), pvp = hp && ap;
      const spH = -ln.sp;   // expected home margin
      const S = A => SPOTS.find(x => x.k === A), push = (A, o) => wkIn(A, g) && out.push({ k: A.k, lab: A.lab, gid: g.id, hit: A.hit, h: A.h, ...(A.need ? { need: A.need } : {}), ...o });
      if (!g.neutral && VEN[g.venue] >= 1219 && HOMEL[g.away] != null && HOMEL[g.away] < 600)
        push(S("alt-ats-me"), { team: g.home, opp: g.away, bet: { t: "ats", side: g.home, line: r2(-spH) }, why: `${g.home} at ${Math.round(VEN[g.venue] * 3.281).toLocaleString()} ft · ${g.away} plays at ${Math.round(HOMEL[g.away] * 3.281).toLocaleString()} ft` });
      if (pvp && ln.ou != null) for (const [t, o] of [[g.home, g.away], [g.away, g.home]]) { const p = prevG(t, g); if (!p || !lines[p.id]) continue; const pe = p.home === t ? -lines[p.id].sp : lines[p.id].sp, pm = p.home === t ? p.hs - p.as : p.as - p.hs;
        if (pe >= 10 && pm < 0) { push(S("l10-tot-under"), { team: t, opp: o, bet: { t: "tot", dir: "under", line: r2(ln.ou) }, why: `${t} lost as a ${Math.round(pe * 2) / 2}-point favorite last time out` }); break } }
      if (ln.ou != null && g.week > 1) for (const [t, o] of [[g.home, g.away], [g.away, g.home]]) if (ranked(g.week, t) && !ranked(g.week - 1, t)) {
        const o1 = { team: t, opp: o, bet: { t: "tot", dir: "under", line: r2(ln.ou) }, why: `${t} just entered the AP poll at No. ${AP[g.week + "|" + t]}` }; push(S("nrk-tot-under"), o1); if (pvp) push(S("nrk-pow-tot-under"), o1); break }
      if (pvp && !g.neutral && RIV.has([g.home, g.away].sort().join("|")) && spH <= -0.5)
        push(S("riv-ats-fav"), { team: g.away, opp: g.home, bet: { t: "ats", side: g.away, line: r2(-(-spH)) }, why: `Rivalry game · ${g.home} a home underdog` });
      if (pvp && !g.neutral && spH >= 1.5 && spH <= 2.5)
        push(S("tease-leg"), { team: g.away, opp: g.home, bet: { t: "tease", side: g.away, line: r2(spH), to: r2(spH + 6) }, why: "Teased 6 through the 3 and the 7" }) }
    return out };
  const pickWeek = WK => { if (!WK.length) return { team: [], S: [] }; const before = WK.map(g => String(g.date)).sort()[0];
    const S = []; for (const g of WK) for (const [t, o, h] of [[g.home, g.away, 1], [g.away, g.home, 0]]) { const L = form(t, before), O = form(o, before); if (!L || !O) continue;
      const ln = lines[g.id], sp = h ? -ln.sp : ln.sp; S.push({ g, t, o, sp, ou: ln.ou, imp: ln.ou != null ? (ln.ou + sp) / 2 : null, L, O }) }
    for (const m in M) { const sg = M[m], a = z(S.map(s => s.L["o_" + m] == null ? null : sg * s.L["o_" + m])), b = z(S.map(s => s.O["d_" + m] == null ? null : sg * s.O["d_" + m]));
      S.forEach((s, i) => { s["mo_" + m] = a[i] == null || b[i] == null ? null : a[i] + b[i] }) }
    /* the Group of 5 angles: the mismatch measured among Group of 5 vs Group of 5 games only */
    const S5 = S.filter(s => !isPow(s.g.home === s.t ? s.g.hc : s.g.ac, s.t, s.g.season) && !isPow(s.g.home === s.o ? s.g.hc : s.g.ac, s.o, s.g.season));
    for (const m in M) { const sg = M[m], a = z(S5.map(s => s.L["o_" + m] == null ? null : sg * s.L["o_" + m])), b = z(S5.map(s => s.O["d_" + m] == null ? null : sg * s.O["d_" + m]));
      S5.forEach((s, i) => { s["m5_" + m] = a[i] == null || b[i] == null ? null : a[i] + b[i] }) }
    const team = [];
    for (const A of TESTED) { const mk = (A.g5 ? "m5_" : "mo_") + A.k, s = (A.g5 ? S5 : S).filter(x => x[mk] != null).sort((a, b) => b[mk] - a[mk])[0]; if (!s || !wkIn(A, s.g) || (A.lastWk && s.g.week > A.lastWk) || (A.minSp && !(Math.abs(s.sp) >= A.minSp))) continue;
      if ((A.bet === "tot-under" || A.bet === "tt-over" || A.bet === "tt-under") && s.ou == null) continue;
      const bet = A.bet === "ats-me" ? { t: "ats", side: s.t, line: r2(-s.sp) } : A.bet === "ats-other" ? { t: "ats", side: s.o, line: r2(s.sp) } : A.bet === "tot-under" ? { t: "tot", dir: "under", line: r2(s.ou) } : { t: "tt", side: s.t, dir: A.bet === "tt-under" ? "under" : "over", line: Math.round(s.imp * 2) / 2 };
      team.push({ k: A.id || A.k + "-" + A.bet, lab: A.lab, gid: s.g.id, team: s.t, opp: s.o, bet, why: why(A.k, s), hit: A.hit, h: A.h }) }
    team.push(...pickSpots(WK));
    return { team, S } };
  const WK = week == null ? [] : G.filter(g => g.season === season && g.week === week && g.hs == null && lines[g.id]);
  const { team, S } = pickWeek(WK);
  /* grade earlier weeks */
  const past = Object.assign({}, (prev && prev.past) || {});
  if (prev && prev.week != null && prev.season === season && prev.week !== week) past[prev.week] = { team: prev.team || [] };
  /* this season's earlier weeks, worked out the same way from the games before each (bf: worked out afterwards, never shown before kickoff) */
  for (const w of [...new Set(G.filter(g => g.season === season && g.hs != null && lines[g.id]).map(g => g.week))]) if (week == null || w < week) if (!past[w]) {
    const P = pickWeek(G.filter(g => g.season === season && g.week === w && g.hs != null && lines[g.id])); if (P.team.length) past[w] = { team: P.team, bf: 1 } }
  for (const w in past) { const need = Object.keys(ADDK).filter(k => ADDK[k][0] === season && +w < ADDK[k][1]), T = past[w].team = past[w].team || [];
    const have = new Set(T.map(a => a.k)), miss = need.filter(k => !have.has(k)); if (!miss.length) continue;
    const P = pickWeek(G.filter(g => g.season === season && g.week === +w && g.hs != null && lines[g.id])); for (const a of P.team) if (miss.includes(a.k)) T.push({ ...a, bf: 1 }) }
  const byId = Object.fromEntries(G.map(g => [g.id, g])), cmp = (a, b) => a > b ? 1 : a < b ? 0 : null;
  for (const w in past) for (const a of past[w].team || []) { if (a.r === 0 || a.r === 1) continue; const g = byId[a.gid]; if (!g || g.hs == null) continue; const b = a.bet,
    pts = t => t === g.home ? g.hs : g.as, mg = t => pts(t) - pts(t === g.home ? g.away : g.home);
    a.r = b.t === "tease" ? cmp(mg(b.side) + b.to, 0) : b.t === "ats" ? cmp(mg(b.side) + b.line, 0) : b.t === "tot" ? (b.dir === "over" ? cmp(g.hs + g.as, b.line) : cmp(b.line, g.hs + g.as)) : b.dir === "under" ? cmp(b.line, pts(b.side)) : cmp(pts(b.side), b.line) }
  const keep = !team.length && prev && prev.season === season && prev.week === week && (prev.team || []).length; if (keep) log(`college angles: kept ${prev.team.length} from the earlier run for week ${week}`);
  { let w = 0, l = 0; for (const x of Object.values(past)) for (const a of x.team || []) { if (a.r === 1) w++; else if (a.r === 0) l++ } log(`college angles: this season so far ${w}–${l}`) }
  log(`college angles: ${season} week ${week} · ${WK.length} FBS games with a line · ${S.length} sides with 5+ games · ${team.length} angles · ${Object.keys(past).length} past weeks`);
  const gOut = g => ({ id: g.id, home: g.home, away: g.away, sp: lines[g.id].sp, ou: lines[g.id].ou, d: g.date, n: g.neutral ? 1 : 0 });
  /* a week already picked keeps its picks exactly as made (rule 17); an angle added that week gets its pick from the games still to play */
  if (!keep && prev && prev.season === season && prev.week === week && (prev.team || []).length) {
    const have = new Set(prev.team.map(a => a.k)), add = team.filter(a => !have.has(a.k) && ADDK[a.k]);
    const gs = [...(prev.games || [])]; for (const a of add) if (!gs.some(g => g.id === a.gid)) { const g = byId[a.gid]; if (g) gs.push(gOut(g)) }
    log(`college angles: week ${week} kept its ${prev.team.length} picks as made, added ${add.length} for the new angles`);
    return { t: Date.now(), v: 1, season, week, games: gs, team: [...prev.team, ...add], past } }
  return { t: Date.now(), v: 1, season, week, games: keep ? prev.games : WK.map(gOut), team: keep ? prev.team : team, past };
}

export async function uploadColAngles({ api, season, data }) {
  const name = `p${season}_colang`, gz = gzipSync(Buffer.from(JSON.stringify(data)));
  const r = await api("PUT", `/api/pack/${name}`, { raw: true, body: gz, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
  await api("PUT", "/api/pack-index", { body: { [name]: { sha: r.sha, bytes: r.bytes, at: Date.now() } } });
  return { name, bytes: r.bytes };
}
