/* Past seasons (Oct 10 — the owner: "i saw all the previous seasons weren't built out for college basketball like the football side").
   Football lets you pick any of the last ten seasons; this does the same for basketball. Everything comes from data the job already has:
     - every player-season since 2012 is already scored by the draft model (hist in job/cbb.mjs), so each one gets its BoardScore and
       profile from the same model as this season's board
     - team ratings (H.adj), style (p2000_cbb-teamhist), results (p2000_cbb-ghist) and the NCAA bracket (p2000_cbb-ncaa)
   The only new CBBD reads are the AP polls, one call per season, kept in the pack and reused.

   Pack p{y}_cbb-past: { v, season, built, cols, players: [[...cols]], teams: { id: { conf, rec: [w, l, cw, cl], o, d, n, rn, pace, tpr, efg,
   oefg, orb, tovf, ap, apPre, ncaa: [seed, wins, played the First Four, made the round of 64] } } }. Draft outcomes are not stored: the page joins them from the current
   draft pack, so a player drafted years later shows up without rewriting old seasons.
   Seasons: the last ten finished ones (max(2012, S − 9) … S − 1, plus S once it's over). Rewritten when the format changes or the pack is a
   week old, so BoardScores stay on the current model. */
export const PAST_V = 13;   /* 13: the position-award finalists too (316 player-seasons) */   /* 12: Hall of Fame position-award lists set positions */   /* 11: bigs listed SF, Boozer stays PF */   /* 10 (Oct 23): a PF listing who plays like a wing is a SF */ /* 9 (Oct 23): a CBBD group his height can't fit gives way */ /* was 8 */   /* 8 (Oct 23): the same for one-word listings (G, F, C); 7 (Oct 23): a listing his height can't fit is ignored; 6 (Oct 23): positions from the recruiting listing; 3: conference records leave out conference tournaments (detected, see confTourneyIds); 4–5 (Oct 11): team nets on one scale (fixAdjScale), outliers to SRS */
export const PAST_COLS = ["id", "nm", "tm", "p5", "yr", "ht", "g", "gs", "min", "pts", "reb", "orb", "ast", "stl", "blk", "tov", "fgm", "fga", "tpm", "tpa", "ftm", "fta", "usg", "ortg", "drtg", "porp", "ws40", "score", "prof", "pD", "pR1", "pL"];
const r1 = x => x == null || !isFinite(x) ? null : Math.round(x * 10) / 10;
const r3 = x => x == null || !isFinite(x) ? null : Math.round(x * 1000) / 1000;

/* the season's AP poll from CBBD /rankings rows: final (last week, postseason after regular season) and preseason (first week) */
export function apPolls(rows) {
  const ap = (rows || []).filter(p => /ap/i.test(p.pollType || "")); if (!ap.length) return { fin: {}, pre: {} };
  const wk = p => (p.seasonType === "postseason" ? 100 : 0) + (p.week || 0), hi = Math.max(...ap.map(wk)), lo = Math.min(...ap.map(wk));
  const at = w => Object.fromEntries(ap.filter(p => wk(p) === w && p.ranking).map(p => [p.teamId, p.ranking]));
  return { fin: at(hi), pre: at(lo) };
}

/* conference-tournament games (CBBD lists them as ordinary regular-season conference games). From Feb 25 on, a conference's tournament
   starts at its first neutral-site conference game or the first third meeting of the same two teams (leagues that play the tournament
   on campus play everyone twice in the season); every conference game of that league from then on is the tournament.
   rows: [id, date, home, away, hPts, aPts, neutral, confGame, …]; confOf: team id → conference. Returns the set of game ids. */
export function confTourneyIds(rows, confOf) {
  const cg = rows.filter(r => r[7]).sort((a, b) => String(a[1]).localeCompare(String(b[1]))), meet = {}, start = {}, thrice = {};   /* thrice: leagues that play everyone three times in the season (third meetings before Feb 25), so a third meeting isn't the tournament there: the WAC, 2026 (Dec 24) */
  for (const r of cg) { const k = Math.min(r[2], r[3]) + "-" + Math.max(r[2], r[3]), n = meet[k] = (meet[k] || 0) + 1, c = confOf(r[2]) || confOf(r[3]), md = String(r[1]).slice(5, 10);
    if (c && n === 3 && md < "02-25") thrice[c] = 1; if (c && !start[c] && md >= "02-25" && md <= "04-30" && (r[6] || n >= (thrice[c] ? 4 : 3))) start[c] = r[1] }
  const out = new Set(); for (const r of cg) { const c = confOf(r[2]) || confOf(r[3]); if (c && start[c] && r[1] >= start[c]) out.add(r[0]) }
  return out;
}

/* last season's conference records in p{y}_cbb-teams, the file the site keeps from the day the season ended (Data Fixer, Dec 24). It was made when the tournament's first day was guessed wrong for
   eight leagues, and a run only makes this season's: 65 of 365 teams were off (Boise State 11-8, really 12-8; ESPN's schedule agrees on all 65). Counted from our own games file, no calls.
   Only those two numbers change, and a file is looked at once (confFix). confOf: the league a team was in that season */
export function confRecords(games, y, confOf) {
  const G = (games || []).filter(g => g.s === y && g.st === "final" && g.hs != null && g.as != null && g.hs !== g.as), R = {};
  const T = confTourneyIds(G.map(g => [g.id, String(g.d).slice(0, 10), g.h, g.a, g.hs, g.as, g.n ? 1 : 0, g.c ? 1 : 0]), confOf);
  for (const g of G) if (g.c && !g.post && !T.has(g.id)) for (const [t, w] of [[g.h, g.hs > g.as], [g.a, g.as > g.hs]]) (R[t] = R[t] || [0, 0])[w ? 0 : 1]++;
  return R }
export async function fixConfRecords({ getPack, putPack, log, y, confOf }) {
  const n = `p${y}_cbb-teams`, P = await getPack(n).catch(() => null); if (!P || !P.teams || P.season !== y || P.confFix) return null;
  const O = await getPack(`p${y}_cbb-games`).catch(() => null), R = confRecords(O && O.games, y, confOf), ids = Object.keys(P.teams).filter(i => P.teams[i].rec && R[i]), all = Object.keys(P.teams).length;
  if (ids.length < .9 * all) { log(`conference records ${y}: only ${ids.length} of ${all} teams could be counted, left as they were`); return null }
  const mv = ids.filter(i => P.teams[i].rec[2] !== R[i][0] || P.teams[i].rec[3] !== R[i][1]), odd = mv.filter(i => R[i][0] > P.teams[i].rec[0] || R[i][1] > P.teams[i].rec[1]);
  if (odd.length) { log(`conference records ${y}: ${odd.length} teams would have more league games than games, left as they were`); return null }
  const eg = mv.map(i => `${P.teams[i].nm} ${P.teams[i].rec[2]}-${P.teams[i].rec[3]} → ${R[i].join("-")}`); for (const i of mv) { P.teams[i].rec[2] = R[i][0]; P.teams[i].rec[3] = R[i][1] }
  P.confFix = 1; await putPack(n, P); log(`conference records ${y}: ${mv.length} of ${ids.length} teams put right${eg.length ? ": " + eg.join(", ") : ""}`); return mv }

/* one season's teams: records from game rows ([id, date, home, away, hPts, aPts, neutral, confGame, …]), ratings, style, bracket */
export function pastTeams({ adj = {}, games = [], style = {}, ncaaRows = [], polls = { fin: {}, pre: {} } }) {
  const T = {};
  const ids = Object.keys(adj).map(Number);
  const nets = ids.map(id => [id, adj[id][0]]).filter(x => x[1] != null).sort((a, b) => b[1] - a[1]), rn = Object.fromEntries(nets.map(([id], i) => [id, i + 1]));
  for (const id of ids) { const st = style[id] || [];
    T[id] = { conf: adj[id][1] || null, rec: [0, 0, 0, 0], o: st[0] ?? null, d: st[1] ?? null, n: r1(adj[id][0]), rn: rn[id] || null, pace: st[2] ?? null, tpr: st[3] ?? null, tovf: st[4] ?? null, efg: st[5] ?? null, oefg: st[6] ?? null, orb: st[7] ?? null,
      ap: polls.fin[id] || null, apPre: polls.pre[id] || null, ncaa: null } }
  /* conference record: regular-season conference games only (CBBD marks conference-tournament games as conference games too) */
  const tourney = confTourneyIds(games, id => (adj[id] || [])[1]);
  for (const g of games) { const [gid, , h, a, hp, ap, , cg, , , post, tour] = g; if (hp == null || ap == null || hp === ap) continue;
    for (const [id, won] of [[h, hp > ap], [a, ap > hp]]) { const t = T[id]; if (!t) continue; t.rec[won ? 0 : 1]++; if (cg && !post && !tour && !tourney.has(gid)) t.rec[won ? 2 : 3]++ } }
  for (const r of ncaaRows) { const [, , h, a, hs, as, hp, ap, , , first] = r;
    for (const [id, sd, won] of [[h, hs, hp > ap], [a, as, ap > hp]]) { const t = T[id]; if (!t) continue; const n = t.ncaa = t.ncaa || [sd, 0, 0, 0];
      if (first) { n[2] = 1; continue } n[3] = 1; if (won) n[1]++ } }
  return T;
}

/* one season's players from scored hist rows: { r (season row), yr, d (derived), m, pD, pR1, pL } */
export function pastPlayers(rows, { grade, profileOf, ht = {} }) {
  const best = {}; for (const h of rows) { const k = h.r.id; if (!best[k] || h.r.min > best[k].r.min) best[k] = h }   /* a mid-season transfer: the bigger stint */
  /* the same caps as this season's board: no more lottery or first-round tags than a draft takes from college */
  const PROF = ["Lottery", "Round 1", "Round 2", "Fringe", "Undrafted"], CAP = [18, 36, 72, 140];
  const capped = (h, i) => { const c = CAP.findIndex(x => i < x), mine = PROF.indexOf(profileOf(h)); return PROF[Math.max(mine < 0 ? 4 : mine, c < 0 ? 4 : c)] };
  return Object.values(best).sort((a, b) => b.m - a.m).map((h, i) => { const r = h.r;
    return [r.id, r.nm, r.tm, h.d.p5, h.yr, (ht[r.id] || [])[0] || null, r.g, r.gs, r.min, r.pts, r.reb, r.orb, r.ast, r.stl, r.blk, r.tov, r.fgm, r.fga, r.tpm, r.tpa, r.ftm, r.fta,
      r1(r.usg), r1(r.ortg), r1(r.drtg), r1(r.porp), r3(r.ws40), grade(h.m), capped(h, i), r3(h.pD), r3(Math.min(h.pD, h.pR1)), r3(Math.min(h.pD, h.pR1, h.pL))] });
}

export async function buildPast({ cb, getPack, putPack, log, S, off, full, hist, grade, profileOf, H, NCAA, curGames = [] }) {
  const last = off ? S : S - 1, first = 2012;   /* Oct 12: every season since 2012 (was the last ten), so a 2013 draft pick who never reached the NBA still has his college page */
  const [GH, TH] = await Promise.all([getPack("p2000_cbb-ghist").catch(() => null), getPack("p2000_cbb-teamhist").catch(() => null)]);
  const byS = {}; for (const h of hist) if (h.r.s >= first && h.r.s <= last) (byS[h.r.s] = byS[h.r.s] || []).push(h);
  let wrote = 0;
  for (let y = last; y >= first; y--) {
    const old = await getPack(`p${y}_cbb-past`).catch(() => null);
    if (!full && old && old.v === PAST_V && Date.now() - old.built < 7 * 864e5 && y < S && !(GH && GH.fixAt > old.built) && !(TH && TH.fixAt > old.built)) continue;   /* fixAt: past results, or the teams' pace, were put right since (Dec 23, 24) */
    if (!byS[y] || !byS[y].length) { log(`past ${y}: no player seasons`); continue }
    const polls = old && old.polls ? old.polls : apPolls(await cb("/rankings", { season: y }).catch(() => []));
    const games = y === S ? curGames : ((GH && GH.seasons && GH.seasons[y]) || []);   /* the cache holds finished seasons; this one comes from the run */
    const teams = pastTeams({ adj: H.adj[y] || {}, games, style: (TH && TH.seasons && TH.seasons[y]) || {}, ncaaRows: (NCAA && NCAA.seasons && NCAA.seasons[y]) || [], polls });
    const players = pastPlayers(byS[y], { grade, profileOf, ht: H.ht });
    await putPack(`p${y}_cbb-past`, { v: PAST_V, season: y, built: Date.now(), cols: PAST_COLS, players, teams, polls });
    wrote++;
  }
  log(`past seasons ${first}–${last}: ${wrote} written`);
  return { first, last };
}
