/* Today's college basketball betting angles (Nov 19 — the owner, 1:24 pm: "why keep saying stuff you'd call short instead just fixing it";
   study hunt 79, docs/checks/college-angles-test-2026-11-19.txt). Only what held in both halves (2015–20 / 2021–26): the day's single
   biggest mismatch among games with a line, each team judged on its previous 10 games this season (5+ needed):
     rebounding (a team that rebounds a lot vs a defense that gives up a lot of rebounds) → its team total over 54.0% (55/53)
     forced turnovers (a defense that forces a lot vs an offense that gives it away) → its team total over 53.2% (54/53)
     three-point defense (a defense that allows few made threes vs an offense that makes few) → the other side covers 53.6% (53/54)
   No CBBD call: reads this season's game logs and games packs (job/cbbgames.mjs) after they're written.
   Output: pack "pYYYY_cbb-angles" = { t, v, season, day, games, team: [ { k, lab, gid, team, opp, bet, why, hit, h } ], past: { day: { team } } } */

/* hunt 80 (Nov 19): walking forward only three-point defense held (284–244, 53.8%); rebounding (201–198) and forced turnovers (249–245) came off */
/* Dec 24 (docs/research/hoops-gaps-dec24, both split every way): from LIMIT_DAY, offensive rebounding only on a day with 20 or more games to rank (447–340 against 232–241 on smaller days)
   and three-point defense only at a total of 133 or more (456–373 against 211–228). Days already picked keep what they had (rule 17) */
export const LIMIT_DAY = "2026-12-26"; const LIMITS = { m3: { minOu: 133, hit: 55.0, h: [456, 373] }, orb: { minG: 20, hit: 56.8, h: [447, 340] } };
const TESTED = [
  { k: "m3", side: "d", bet: "ats-other", hit: 53.7, h: [246, 212], lab: "Three-point defense" },
  /* hunt 83 (Nov 28 — the owner, 6:5x pm: "add the ones that ACTUALLY held"; docs/research/pattern-hunt-83.md): held forward in 5+ seasons at 53.5%+
     in the games they're used in */
  { k: "orb", side: "o", bet: "tt-over", hit: 53.3, h: [352, 308], lab: "Offensive rebounding", add: "2026-11-28" }];
/* (Nov 28, 8:12 pm rerun — the owner: "hoping tournament was left out of the regular season games") the records above and below are the regular season
   alone; conference tournaments and the NCAA (seasonType postseason) were tested apart and nothing held there, so postseason games get no angles */
/* hunt 83's spots: every game in the spot gets the bet. HvH = both teams high-major (ACC, Big Ten, Big 12, SEC, Big East; Pac-12 through 2024),
   RvR = neither. Forward records inside those games:
     b2b   RvR: a team on a back-to-back (1 day or less) against a rested one (2+) → its team total under 173–126
     neu   RvR: a neutral-site game with a favorite → under 2,276–1,977
     t10   HvH: a top-10 team favored by 15+ against an unranked one → the underdog covers 89–73
     lo    HvH: a total of 125 or under → over 81–61
   (Not added: the test's "last 3 regular-season games" spot counted games left including the postseason — known only afterwards.) */
const BB_SPOTS = [
  { k: "b2b-tt-under", hit: 57.9, h: [173, 126], lab: "Back-to-back", end: "2026-12-25" },   /* off after Dec 25 (the owner, Dec 23: "Take both off"): 158–146 the three seasons to 2025–26, 14–13 this season on real back-to-backs. Its saved picks stay in the record (rule 17) */
  { k: "neu-tot-under", hit: 53.5, h: [2276, 1977], lab: "Neutral site" },
  { k: "t10-ats-dog", hit: 54.9, h: [89, 73], lab: "Top-10 big favorite" }, { k: "lo-tot-over", hit: 53.5, h: [215, 187], lab: "Low total" }];   /* every finished season under the page's rule, 53.5%, his pick Dec 26 ("Keep it, with 53.5% and slight"); it said 57.0 (81–61) before */
const ADD_DAY = "2026-11-28", NEWK = new Set(["orb-tt-over", ...BB_SPOTS.map(x => x.k)]);
/* teams whose games keep going under (Dec 23 — the owner, 6:52 pm: "angles for one team might not be angles for another team"; docs/research/team-angles-dec23, UNDERS.md).
   Picked before the season from the seasons before it: 57%+ under on 80+ closing totals in a spot, ahead over the last three seasons, the coach there three seasons or more before this one; not
   between two high-majors. Walked forward 2019–20 to now: 298–213 as first counted; 189–152 (124–81 since 2024–25) with the conference tournaments out of the bets and of the history that picks the teams (Dec 24). The list is one season's: a new season has none until it's worked out again (teams4.py).
   Counts from the day it was added (rule 17): no earlier day is filled. id: [spot, under, over before this season], the widest spot first */
const UNDERS_ADD = "2026-12-24", UNDERS = { 2027: {
  166: [["every", 108, 65], ["fav", 57, 30], ["road", 48, 34]], 254: [["every", 129, 91], ["conf", 59, 42]], 284: [["every", 49, 35]], 113: [["home", 88, 56], ["homefav", 49, 31]], 131: [["road", 51, 32]],
  190: [["road", 49, 35]], 263: [["fav", 63, 40]], 307: [["fav", 68, 40]], 262: [["fav", 65, 34]], 81: [["conf", 66, 41]], 25: [["out", 58, 34]] } };
/* picked again with conference tournaments out of the history (Dec 24, his BT-H; docs/research/unders-dec23/TOURNEY.md), Elon (81) and New Hampshire (190) wouldn't be on the list: none from this day on, and what
   they'd picked stays */
const UNDERS_OFF = { 81: "2026-12-25", 190: "2026-12-25" };
const SPOT_WORDS = { every: "games", home: "home games", homefav: "home games as a favorite", road: "road games", fav: "games as a favorite", conf: "conference games", out: "games outside the conference" };
/* the under in one game, or null: g = { h, a, n, c, ln: { sp, ou } } (sp: the home side's), both: two high-majors */
export function teamUnder(g, S, both) { const T = UNDERS[S]; if (!T || both || !g.ln || g.ln.sp == null || !(+g.ln.ou > 0)) return null; let best = null;
  for (const t of [g.h, g.a]) for (const [k, u, o] of UNDERS_OFF[t] && g.d && etDay(g.d) >= UNDERS_OFF[t] ? [] : T[t] || []) { const home = t === g.h, sp = home ? +g.ln.sp : -g.ln.sp;
    const on = k === "every" || (k === "home" && !g.n && home) || (k === "homefav" && !g.n && home && sp < 0) || (k === "road" && !g.n && !home) || (k === "fav" && sp < 0) || (k === "conf" && !!g.c) || (k === "out" && !g.c);
    if (on && (!best || u + o > best.u + best.o)) best = { t, o2: home ? g.a : g.h, k, u, o } } return best }
const BB_HM = new Set(["ACC", "Big Ten", "Big 12", "SEC", "Big East"]);
const r1 = v => v == null || !isFinite(v) ? null : Math.round(v * 10) / 10;
const etDay = d => { try { return new Date(d).toLocaleDateString("en-CA", { timeZone: "America/New_York" }) } catch { return String(d).slice(0, 10) } };

/* two totals angles (Dec 26 — the owner, on the two together: "Yes, both"; docs/research/who-stands-out-dec26, recounted by the Data Checker on each book alone): our own total 1.5+ points off the books' (job/cbb-lean.mjs;
   2,626–2,036 over the ten finished seasons, 55.0% at the worst book's number) and a gym 4,000 feet up or more with a visitor from below, not between two high-majors, over (840–659 since 2013–14).
   Both count from the day they were added (rule 17): no earlier day is filled */
const TOTALS_ADD = "2026-12-27", TOTALS_K = new Set(["lean-tot", "alt-tot-over"]), TOTALS = { "lean-tot": { lab: "Our total", hit: 55, h: [2626, 2036] }, "alt-tot-over": { lab: "High altitude", hit: 55, h: [840, 659] } };
import { pickLine } from "./cbbgames.mjs"; import { leanAll, leanFile, leanPick, highPick } from "./cbb-lean.mjs";

/* a conference tournament game: the feed calls it "regular" season (only the NCAA, NIT and the rest are "postseason"), so it's told by its note or a neutral floor from Feb 24 on
   (Dec 24, docs/research/unders-dec23/TOURNEY.md: finds all 3,633 the feed marks TRNMNT since 2014, and 6 more; the earliest was Feb 26) */
export const confTourney = g => !!g.c && !g.post && /-(02-2[4-9]|03|04)/.test(String(g.d || "").slice(4, 10)) && (!!g.n || /tourn|champ|playoff|quarterfinal|semifinal|\bround\b/i.test(g.note || ""));
export async function buildCbbAngles({ getPack, putPack, log = console.log, S, names = {}, confs = {}, cb = null }) {
  const isHM = id => { const c = confs[id] || ""; return BB_HM.has(c) || (c === "Pac-12" && S <= 2024) };
  const [LG, GM, prev] = await Promise.all([getPack(`p${S}_cbb-logs`), getPack(`p${S}_cbb-games`), getPack(`p${S}_cbb-angles`).catch(() => null)]);
  if (!LG || !LG.teams || !GM || !GM.games) throw new Error("no game logs or games for " + S);
  const C = LG.cols.team, ix = Object.fromEntries(C.map((c, i) => [c, i])), nm = id => names[id] || String(id);
  /* each team's games in date order: mine (m3, reb, tov) and what its opponent did in the same game */
  const row = {}; for (const [t, R] of Object.entries(LG.teams)) for (const r of R) row[r[0] + "|" + t] = r;
  const H = {}; for (const [t, R] of Object.entries(LG.teams)) H[t] = R.map(r => { const o = row[r[0] + "|" + r[ix.opp]];
    return { d: r[ix.date], o: { m3: r[ix.tpm], reb: r[ix.reb], tov: r[ix.tov], orb: r[ix.orb] }, a: { orb: o ? o[ix.orb] : null, m3: o ? o[ix.tpm] : null, reb: o ? o[ix.reb] : r[ix.oppReb], tov: o ? o[ix.tov] : r[ix.oppTov] } } });
  const mean = (A, f) => { const v = A.map(f).filter(x => x != null && isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null };
  const form = (t, day) => { const A = (H[t] || []).filter(x => x.d < day).slice(-10); if (A.length < 5) return null; const o = { n: A.length };
    for (const m of ["m3", "reb", "tov", "orb"]) { o["o_" + m] = mean(A, x => x.o[m]); o["d_" + m] = mean(A, x => x.a[m]) } return o };
  /* the next day with games still to play that have a line (a scheduled game carries 0–0 in the pack, so its status decides) */
  const today = etDay(Date.now()), sched = GM.games.filter(g => g.st === "scheduled" && etDay(g.d) >= today), day = sched.length ? sched.map(g => etDay(g.d)).sort()[0] : null;
  /* the test grouped each day's lined games; with fewer than 5 lines posted yet (the 8 am run, before the books open) there's no day to rank */
  /* the day's lines fresh from CBBD (one call): the games pack only has the lines from the last everyday run, and the books post through the morning */
  if (day && cb) try { const a = new Date(day + "T05:00:00Z"), b = new Date(a.getTime() + 864e5), F = {};
    for (const l of await cb("/lines", { season: S, startDateRange: a.toISOString(), endDateRange: b.toISOString() })) { const L = pickLine(l.lines); if (L && L.sp != null) F[l.gameId] = L }
    let n = 0; for (const g of sched) if (F[g.id]) { g.ln = F[g.id]; n++ } log(`angles: ${n} lines read fresh for ${day}`) } catch (e) { log("angles: fresh lines: " + e.message) }
  const LJ = leanFile(S), LEAN = LJ && day >= TOTALS_ADD ? leanAll(GM.games, S, LJ) : {}; if (LJ && day >= TOTALS_ADD) log(`angles: our total worked out for ${Object.keys(LEAN).length} games`);
  const lined = day ? sched.filter(g => etDay(g.d) === day && !g.post && !confTourney(g) && g.ln && g.ln.sp != null) : [], DG = lined.length >= 5 ? lined : [];
  const pickDay = (DG, day) => { const Sd = []; for (const g of DG) for (const [t, o, h] of [[g.h, g.a, 1], [g.a, g.h, 0]]) { const L = form(t, day), O = form(o, day); if (!L || !O) continue;
    const sp = h ? g.ln.sp : -g.ln.sp, ou = g.ln.ou != null ? +g.ln.ou : null; Sd.push({ g, t, o, sp, ou, imp: ou != null ? (ou - sp) / 2 : null, L, O }) }
  const z = arr => { const v = arr.filter(x => x != null), m = v.reduce((a, b) => a + b, 0) / (v.length || 1), s = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, v.length - 1)) || 1; return arr.map(x => x == null ? null : (x - m) / s) };
  /* side "o": my offense strong vs their defense bad at stopping it · side "d": my defense strong vs their offense weak (turnovers count against the offense) */
  const score = A => { const sg = A.k === "tov" ? -1 : 1;
    const a = z(Sd.map(s => A.side === "o" ? (s.L["o_" + A.k] == null ? null : sg * s.L["o_" + A.k]) : (s.L["d_" + A.k] == null ? null : -sg * s.L["d_" + A.k])));
    const b = z(Sd.map(s => A.side === "o" ? (s.O["d_" + A.k] == null ? null : sg * s.O["d_" + A.k]) : (s.O["o_" + A.k] == null ? null : -sg * s.O["o_" + A.k])));
    return Sd.map((s, i) => a[i] == null || b[i] == null ? null : a[i] + b[i]) };
  const f1 = v => v == null ? "—" : (Math.round(v * 10) / 10).toFixed(1);
  const why = (A, s) => A.k === "orb" ? `${nm(s.t)} grabs ${f1(s.L.o_orb)} offensive boards a game · ${nm(s.o)} allows ${f1(s.O.d_orb)}` : A.k === "reb" ? `${nm(s.t)} grabs ${f1(s.L.o_reb)} boards a game · ${nm(s.o)} allows ${f1(s.O.d_reb)} a game`
    : A.k === "tov" ? `${nm(s.t)} forces ${f1(s.L.d_tov)} turnovers · ${nm(s.o)} gives it away ${f1(s.O.o_tov)}` : `${nm(s.t)} allows ${f1(s.L.d_m3)} made threes a game · ${nm(s.o)} makes ${f1(s.O.o_m3)}`;
  const team = [];
  for (const A of TESTED) { const v = score(A), i = v.reduce((b, x, j) => x != null && (b < 0 || x > v[b]) ? j : b, -1); if (i < 0) continue; const s = Sd[i];
    if (A.bet === "tt-over" && s.imp == null) continue;
    const X = day >= LIMIT_DAY && LIMITS[A.k] || null; if (X && ((X.minG && Sd.length / 2 < X.minG) || (X.minOu && !(s.ou >= X.minOu)))) continue;
    const bet = A.bet === "tt-over" ? { t: "tt", side: nm(s.t), dir: "over", line: Math.round(s.imp * 2) / 2 } : { t: "ats", side: nm(s.o), line: -s.sp };
    team.push({ k: A.k + "-" + A.bet, lab: A.lab, gid: s.g.id, team: nm(s.t), opp: nm(s.o), tid: s.t, oid: s.o, bet, why: why(A, s), hit: (X || A).hit, h: (X || A).h }) }
    /* the spots (hunt 83): every game in them */
    const SP = k => BB_SPOTS.find(x => x.k === k), add = (A, o) => team.push({ k: A.k, lab: A.lab, hit: A.hit, h: A.h, ...o });
    for (const g of DG) { const ln = g.ln, sp = +ln.sp, ou = ln.ou != null ? +ln.ou : null, hh = isHM(g.h), ah = isHM(g.a), HvH = hh && ah, RvR = !hh && !ah;
      const fav = sp < -0.25 ? g.h : sp > 0.25 ? g.a : null, dog = fav == null ? null : fav === g.h ? g.a : g.h, fsp = Math.abs(sp), rest = g.rest || [];
      if (RvR && day <= SP("b2b-tt-under").end) for (const [t, o, i] of [[g.h, g.a, 0], [g.a, g.h, 1]]) if (rest[i] != null && rest[i] <= 1 && rest[1 - i] != null && rest[1 - i] >= 2 && ou != null) {
        const mine = i === 0 ? -sp : sp; add(SP("b2b-tt-under"), { gid: g.id, team: nm(t), opp: nm(o), tid: t, oid: o, bet: { t: "tt", side: nm(t), dir: "under", line: Math.round((ou + mine) / 2 * 2) / 2 }, why: `${nm(t)} played yesterday · ${nm(o)} has had ${rest[1 - i]} days off` }) }
      if (RvR && g.n && fav != null && ou != null) add(SP("neu-tot-under"), { gid: g.id, team: nm(fav), opp: nm(dog), tid: fav, oid: dog, bet: { t: "tot", dir: "under", line: ou }, why: `Neutral site · ${nm(fav)} favored by ${fsp}` });
      const rf = fav === g.h ? g.hr : g.ar, rd = fav === g.h ? g.ar : g.hr;
      if (HvH && fav != null && fsp >= 15 && rf != null && rf <= 10 && rd == null) add(SP("t10-ats-dog"), { gid: g.id, team: nm(dog), opp: nm(fav), tid: fav, oid: dog, bet: { t: "ats", side: nm(dog), line: fsp }, why: `No. ${rf} ${nm(fav)} favored by ${fsp} over unranked ${nm(dog)}` });
      { const U = day >= UNDERS_ADD ? teamUnder(g, S, HvH) : null; if (U) team.push({ k: "team-tot-under", lab: "Games that go under", hit: 55.4, h: [189, 152], gid: g.id, team: nm(U.t), opp: nm(U.o2), tid: U.t, oid: U.o2, bet: { t: "tot", dir: "under", line: ou }, why: `${nm(U.t)}'s ${SPOT_WORDS[U.k]} went under ${U.u}–${U.o} before this season` }) }
      if (day >= TOTALS_ADD && ou != null && LJ) { const T = (k, o) => team.push({ k, ...TOTALS[k], gid: g.id, team: nm(g.h), opp: nm(g.a), tid: g.h, oid: g.a, ...o }), P = leanPick(LEAN[g.id], ou), ft = highPick(g, LJ, HvH);
        if (P) T("lean-tot", { bet: { t: "tot", dir: P.dir, line: ou }, our: P.our, why: `We have it at ${P.our}` });
        if (ft) T("alt-tot-over", { bet: { t: "tot", dir: "over", line: ou }, ft, why: `${ft.toLocaleString("en-US")} feet up` }) }
      if (HvH && ou != null && ou <= 125) add(SP("lo-tot-over"), { gid: g.id, team: nm(g.h), opp: nm(g.a), tid: g.h, oid: g.a, bet: { t: "tot", dir: "over", line: ou }, why: `A total of ${ou} between two high-majors` });
    }
    return { team, Sd } };
  const { team, Sd } = pickDay(DG, day);
  /* grade earlier days */
  const past = Object.assign({}, (prev && prev.past) || {});
  if (prev && prev.day && prev.day !== day && (prev.team || []).length) past[prev.day] = { team: prev.team };
  /* this season's earlier days, worked out the same way from the games before each (bf: worked out afterwards, never shown before tip) */
  { const FD = {}; for (const g of GM.games) if (g.s === S && g.st === "final" && !g.post && !confTourney(g) && g.hs != null && g.ln && g.ln.sp != null) { const d = etDay(g.d); if (!day || d < day) (FD[d] = FD[d] || []).push(g) }
    for (const [d, L] of Object.entries(FD)) if (!past[d] && L.length >= 5) { const P = pickDay(L, d); if (P.team.length) past[d] = { team: P.team, bf: 1 } }
    /* (Nov 28) the angles added today: their earlier days this season worked out once, blind, the saved angles in a day untouched (rule 17) */
    /* once only (Dec 15, with the rest-days fix): that fill is done, so a later correction to a game's dates can't add picks to a saved day */
    const filled = Object.keys(past).some(d => d < ADD_DAY && (past[d].team || []).some(a => a.bf && NEWK.has(a.k)));
    if (!filled) for (const d in past) { if (d >= ADD_DAY || !FD[d] || FD[d].length < 5) continue; const T = past[d].team = past[d].team || [], have = new Set(T.map(a => a.k)), miss = [...NEWK].filter(k => !have.has(k)); if (!miss.length) continue;
      for (const a of pickDay(FD[d], d).team) if (miss.includes(a.k)) T.push({ ...a, bf: 1 }) } }
  const byId = Object.fromEntries(GM.games.map(g => [g.id, g])), cmp = (a, b) => a > b ? 1 : a < b ? 0 : null;
  for (const d in past) for (const a of past[d].team || []) { if (a.r === 0 || a.r === 1) continue; const g = byId[a.gid]; if (!g || g.st !== "final" || g.hs == null) continue;
    const pts = id => +id === +g.h ? g.hs : g.as, me = a.bet.t === "ats" ? a.oid : a.tid, them = +me === +g.h ? g.a : g.h;
    a.r = a.bet.t === "ats" ? cmp(pts(me) - pts(them) + a.bet.line, 0) : a.bet.t === "tot" ? (a.bet.dir === "over" ? cmp(g.hs + g.as, a.bet.line) : cmp(a.bet.line, g.hs + g.as))
      : a.bet.dir === "under" ? cmp(a.bet.line, pts(me)) : cmp(pts(me), a.bet.line) }
  /* never wipe the day's picks: a later run with fewer lines (or none) keeps what an earlier run found for the same day */
  /* a day already picked keeps its picks as made (rule 17); an angle added that day gets its pick alongside */
  if (team.length && prev && prev.day === day && (prev.team || []).length) { const have = new Set(prev.team.map(a => a.k)); const mine = new Set(prev.team.filter(a => a.k === "team-tot-under").map(a => a.gid)), tot = new Set(prev.team.filter(a => TOTALS_K.has(a.k)).map(a => a.k + a.gid)), add = team.filter(a => (TOTALS_K.has(a.k) && !tot.has(a.k + a.gid)) || ((NEWK.has(a.k) || (a.k === "m3-ats-other" && day >= LIMIT_DAY)) && !have.has(a.k)) || (a.k === "team-tot-under" && !mine.has(a.gid))); team.length = 0; team.push(...prev.team, ...add) }
  const keep = !team.length && prev && prev.day === day && (prev.team || []).length; if (keep) log(`angles: kept ${prev.team.length} from the earlier run for ${day}`);
  const out = { t: Date.now(), v: 1, season: S, day, games: keep ? prev.games : DG.map(g => ({ id: g.id, h: g.h, a: g.a, home: nm(g.h), away: nm(g.a), sp: g.ln.sp, ou: g.ln.ou, d: g.d, n: g.n ? 1 : 0 })), team: keep ? prev.team : team, past };
  await putPack(`p${S}_cbb-angles`, out);
  log(`angles: ${day || "no day"} · ${DG.length} games with a line · ${Sd.length} sides with 5+ games · ${out.team.length} angles${out.team.length ? " — " + out.team.map(a => `${a.lab}: ${a.bet.t === "tot" ? (a.bet.dir || "under") + " " + a.bet.line : a.bet.side + " " + (a.bet.t === "tt" ? (a.bet.dir || "over") + " " + a.bet.line : (a.bet.line > 0 ? "+" : "") + a.bet.line)}`).join(" | ") : ""} · ${Object.keys(past).length} past days`);
  return out;
}
