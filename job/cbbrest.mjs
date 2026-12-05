/* The rest piece in the basketball pick, tested (Dec 5 — found while checking the college basketball drop-down: the live pick's rest gap weight is
   −4.39 per (rest days home − away)/3, i.e. about 1.5 points AGAINST the more rested team, back-to-backs aside; the owner, 2:27 pm: "this is
   verrrrrrrry interesting"). Runs as a probe (MODE=probe PROBE=cbbrest); nothing is written to the site. Built on job/cbbtest.mjs (same rows, same fit).
   Rule 12 order: does it predict? Each set is trained on 2017–23 and scored blind on 2024, 2025, 2026 and 2027 so far:
     keep     what the site uses now: own home edge, rest gap + back-to-back, shooting luck
     b2bOnly  the same without the rest gap (back-to-backs kept)
     gapFix   the rest gap only when both teams played within the last 10 days (a team's first game counted as 7 days of rest before)
     noRest   neither
   Rule 15: every score also for high-majors vs high-majors, the rest vs the rest, and high-major vs the rest (each team's conference that season).
   And, without any model: how far off the no-rest pick was (actual home margin − its margin) by the rest gap, back-to-backs left out. */
import { configure, cb, getPack } from "./cbb.mjs";
import { pickX, seasonFrac, fitPick, pickP, pickM, ranges, pickLine, homeCover } from "./cbbgames.mjs";

const ALT = /^(Air Force|Colorado|Colorado State|Denver|Northern Colorado|Wyoming|New Mexico|Utah|Utah State|BYU|Utah Valley|Weber State|Southern Utah|Montana State|Idaho State|Northern Arizona|Nevada|UTEP|New Mexico State|Montana)$/;
const TZ = { ET: "CT DE FL GA IN KY ME MD MA MI NH NJ NY NC OH PA RI SC VT VA WV DC", CT: "AL AR IL IA KS LA MN MS MO NE ND OK SD TN TX WI", MT: "AZ CO ID MT NM UT WY", PT: "CA NV OR WA", AK: "AK", HI: "HI" };
const TZN = { ET: 0, CT: 1, MT: 2, PT: 3, AK: 4, HI: 5 };
const tzOf = st => { for (const [k, v] of Object.entries(TZ)) if (v.split(" ").includes(st)) return TZN[k]; return null };

export async function run({ site, token, log = console.log }) {
  configure({ site, token: process.env.JOB_TOKEN || token, mode: "cbb" });   /* the job token (the page session token can't open a job session) */
  const GH = await getPack("p2000_cbb-ghist"), HI = await getPack("p2000_cbb-hist");
  if (!GH || !HI) return { ok: false, error: "history packs missing" };
  const S = 2027;
  /* Oct 11: CBBD's adjusted net rating isn't on one scale from season to season (its slope against SRS: 0.29 in 2014, 2018 and 2023,
     1.1 in 2020, 1.75–1.9 from 2022) and in 2014 and 2023 it barely tracks results (r 0.53 with SRS; Duke 2023 ranked 322nd at 27–9).
     PRIOR=srs swaps it for CBBD's SRS × 1.8, the same scale every season */
  let adj = HI.adj;
  if (process.env.PRIOR === "srs") { adj = {}; for (let y = 2014; y <= S; y++) { const R = await cb("/ratings/srs", { season: y }).catch(() => []); adj[y] = Object.fromEntries(R.map(t => [t.teamId, [Math.round(t.rating * 18) / 10, t.conference]])) } }
  /* PRIOR=hybrid: CBBD's net put on one scale (divided by that season's slope against SRS, × 1.8), and SRS × 1.8 in a season where the
     two disagree (correlation under 0.8) */
  if (process.env.PRIOR === "hybrid") { const { fixAdjScale } = await import("./cbb.mjs"); const SR = {}; for (let y = 2014; y <= S; y++) { const R = await cb("/ratings/srs", { season: y }).catch(() => []); SR[y] = Object.fromEntries(R.map(t => [t.teamId, t.rating])) }
    adj = JSON.parse(JSON.stringify(HI.adj)); const note = fixAdjScale(adj, SR); log("hybrid: " + JSON.stringify(note)) }
  /* this season's games and lines (2026 = last winter) */
  if (!GH.seasons[S]) { const rows = []; for (const [a, b] of ranges(S, 31)) for (const g of await cb("/games", { season: S, startDateRange: a, endDateRange: b })) if (g.status === "final")
    rows.push([g.id, g.startDate.slice(0, 10), g.homeTeamId, g.awayTeamId, g.homePoints, g.awayPoints, g.neutralSite ? 1 : 0, g.conferenceGame ? 1 : 0, g.homeTeamEloStart ?? null, g.awayTeamEloStart ?? null, g.seasonType === "postseason" ? 1 : 0, g.tournament || null]);
    const seen = new Set(); GH.seasons[S] = rows.filter(r => !seen.has(r[0]) && seen.add(r[0])) }
  if (!GH.lines[S]) { GH.lines[S] = {}; for (const [a, b] of ranges(S, 31)) for (const l of await cb("/lines", { season: S, startDateRange: a, endDateRange: b })) { const L = pickLine(l.lines); if (L && L.sp != null) GH.lines[S][l.gameId] = [L.sp, L.ou] } }
  const teams = await cb("/teams"); const TM = Object.fromEntries(teams.map(t => [t.id, t]));
  /* team box scores for shooting luck */
  const Y0 = 2016, BOX = {};
  for (let y = Y0; y <= S; y++) { BOX[y] = {}; for (const [a, b] of ranges(y, 14)) for (const t of await cb("/games/teams", { season: y, startDateRange: a, endDateRange: b })) {
    const o = t.opponentStats || {}, u = t.teamStats || {}; const g = BOX[y][t.gameId] = BOX[y][t.gameId] || {};
    g[t.teamId] = { o3m: (o.threePointFieldGoals || {}).made, o3a: (o.threePointFieldGoals || {}).attempted, oftm: (o.freeThrows || {}).made, ofta: (o.freeThrows || {}).attempted,
      u3m: (u.threePointFieldGoals || {}).made, u3a: (u.threePointFieldGoals || {}).attempted, uftm: (u.freeThrows || {}).made, ufta: (u.freeThrows || {}).attempted } }
    log(`cbbtest: box scores ${y} · ${Object.keys(BOX[y]).length} games`) }
  /* league shooting by season */
  const LG = {}; for (const y in BOX) { let m3 = 0, a3 = 0, mf = 0, af = 0; for (const g of Object.values(BOX[y])) for (const s of Object.values(g)) { if (s.u3a) { m3 += s.u3m; a3 += s.u3a } if (s.ufta) { mf += s.uftm; af += s.ufta } } LG[y] = [m3 / a3, mf / af] }

  /* per season: walk games in date order, recording each team's state before the game */
  const prior = (tid, y) => { const a = (adj[y - 1] || {})[tid]; return a ? a[0] : null };
  const hcaCache = {};
  const hcaOf = (tid, y) => { const k = tid + "|" + y; if (k in hcaCache) return hcaCache[k]; let hs = 0, hn = 0, as = 0, an = 0;
    for (let z = y - 3; z < y; z++) for (const r of GH.seasons[z] || []) { if (r[6] || !r[7] || r[4] == null) continue; if (r[2] === tid) { hs += r[4] - r[5]; hn++ } else if (r[3] === tid) { as += r[5] - r[4]; an++ } }
    if (hn < 10 || an < 10) return hcaCache[k] = null; const raw = (hs / hn - as / an) / 2, n = Math.min(hn, an); return hcaCache[k] = raw * n / (n + 40) };
  const rows = [];
  for (const y of Object.keys(GH.seasons).map(Number).filter(y => y >= Y0).sort()) {
    const L = GH.seasons[y].filter(r => r[4] != null).slice().sort((a, b) => a[1].localeCompare(b[1]));
    const last = {}, lk = {}; let hcaAll = [];
    for (const r of L) { for (const t of [r[2], r[3]]) { const h = hcaOf(t, y); if (h != null) hcaAll.push(h) } }
    const hcaMean = hcaAll.length ? hcaAll.reduce((a, b) => a + b, 0) / hcaAll.length : 0;
    for (const r of L) {
      const [gid, date, h, a, hs, as, neu] = r, d = Date.parse(date), home = neu ? 0 : 1;
      const x = pickX(r[8] != null && r[9] != null ? r[8] - r[9] : 0, prior(h, y) != null && prior(a, y) != null ? prior(h, y) - prior(a, y) : 0, home, seasonFrac(date + "T00:00:00Z", y));
      const rest = t => { const l = last[t]; return l == null ? 7 : Math.max(1, Math.min(7, Math.round((d - l) / 864e5))) };
      const rh = rest(h), ra = rest(a);
      const hh = hcaOf(h, y);
      const sh = TM[h] && TM[h].currentState, sa = TM[a] && TM[a].currentState, th = tzOf(sh), ta = tzOf(sa);
      const altH = ALT.test((TM[h] || {}).school || ""), altA = ALT.test((TM[a] || {}).school || "");
      const luck = t => { const o = lk[t]; return o && o.n >= 3 ? [o.d / o.n, o.o / o.n] : [0, 0] };
      const [dh, oh] = luck(h), [da, oa] = luck(a);
      const recent = t => last[t] != null && d - last[t] <= 10 * 864e5, cf = t => ((adj[y] || {})[t] || (adj[y - 1] || {})[t] || [])[1] || "",   /* a season with no ratings yet (2027 so far): last season's conference */ HMc = new Set(["ACC", "Big Ten", "Big 12", "SEC", "Big East", ...(y <= 2024 ? ["Pac-12"] : [])]);
      const tier = (HMc.has(cf(h)) ? "P" : "G") + (HMc.has(cf(a)) ? "P" : "G");
      rows.push({ y, gid, x, won: hs > as ? 1 : 0, m: hs - as, ln: (GH.lines[y] || {})[gid] || null, tier: tier === "GP" ? "PG" : tier, rh, ra, first: last[h] == null || last[a] == null,
        f: { hca: [home * ((hh ?? hcaMean) - hcaMean) / 3], rest: [(rh - ra) / 3, (rh === 1 ? 1 : 0) - (ra === 1 ? 1 : 0)], b2b: [(rh === 1 ? 1 : 0) - (ra === 1 ? 1 : 0)], gapFix: [recent(h) && recent(a) ? (rh - ra) / 3 : 0, (rh === 1 ? 1 : 0) - (ra === 1 ? 1 : 0)],
          first: [(last[h] == null ? 1 : 0) - (last[a] == null ? 1 : 0), (rh === 1 ? 1 : 0) - (ra === 1 ? 1 : 0)],
          firstGap: [(last[h] == null ? 1 : 0) - (last[a] == null ? 1 : 0), recent(h) && recent(a) ? (rh - ra) / 3 : 0, (rh === 1 ? 1 : 0) - (ra === 1 ? 1 : 0)], alt: [home && altH && !altA ? 1 : 0], tz: [home && th != null && ta != null ? Math.abs(th - ta) / 2 : 0], luck: [(dh - da) / 5, (oh - oa) / 5] } });
      last[h] = d; last[a] = d;
      const B = (BOX[y] || {})[gid]; if (B) for (const t of [h, a]) { const s = B[t]; if (!s || !s.o3a) continue; const [p3, pf] = LG[y]; const o = lk[t] = lk[t] || { n: 0, d: 0, o: 0 }; o.n++;
        o.d += 3 * (s.o3m - p3 * s.o3a) + ((s.oftm || 0) - pf * (s.ofta || 0)); o.o += 3 * (s.u3m - p3 * s.u3a) + ((s.uftm || 0) - pf * (s.ufta || 0)) }
    }
  }
  const TEST = [2024, 2025, 2026, 2027], train = rows.filter(r => r.y < TEST[0] && r.y >= Y0 + 1);
  const score = (P, R, X) => { let ll = 0, br = 0, right = 0, mae = 0, atsN = 0, ats = 0; for (const r of R) { const x = X(r), p = Math.min(1 - 1e-6, Math.max(1e-6, pickP(P, x))), mg = pickM(P, x);
      ll -= r.won * Math.log(p) + (1 - r.won) * Math.log(1 - p); br += (p - r.won) ** 2; right += (p >= .5) === (r.won === 1) ? 1 : 0; mae += Math.abs(mg - r.m);
      if (r.ln && r.ln[0] != null && r.ln[0] !== 0) { const our = -mg; if (Math.abs(our - r.ln[0]) >= 3) { const c = homeCover(r.m, 0, r.ln[0]); if (c !== .5) { atsN++; ats += our < r.ln[0] ? c : 1 - c } } } }
    const n = R.length; return { ll: +(ll / n).toFixed(4), br: +(br / n).toFixed(4), right: +(right / n).toFixed(4), mae: +(mae / n).toFixed(2), ats: atsN ? `${(100 * ats / atsN).toFixed(1)}% of ${atsN}` : "—" } };
  /* (5:3x pm — the owner picked "Test a first-game flag"): first = a team with no game before it in our data this season (an opener, or a team
     from outside Division I), home − away; kept with back-to-backs, and with the rest gap counted only when both played in the last 10 days */
  const SETS = { keep: ["hca", "rest", "luck"], noRest: ["hca", "luck"], first: ["hca", "first", "luck"], firstGap: ["hca", "firstGap", "luck"] };
  const G = { all: () => true, PvP: r => r.tier === "PP", GvG: r => r.tier === "GG", PvG: r => r.tier === "PG" }, out = {}, FIT = {};
  for (const [name, keys] of Object.entries(SETS)) { const X = r => [...r.x, ...keys.flatMap(k => r.f[k])]; const P = fitPick(train.map(r => [X(r), r.won, r.m])); FIT[name] = { P, X };
    out[name] = { mw: P.mw.slice(5).map(v => +v.toFixed(2)) };
    for (const [g, f] of Object.entries(G)) out[name][g] = Object.fromEntries(TEST.map(y => { const R = rows.filter(r => r.y === y && f(r)); return [y, R.length ? { n: R.length, ...score(P, R, X) } : null] })) }
  /* the test, set by set, against what the site uses now: lower log loss is better */
  const cmp = {}; for (const name of Object.keys(SETS)) if (name !== "keep") { cmp[name] = {}; for (const g of Object.keys(G)) cmp[name][g] = TEST.map(y => { const a = out.keep[g][y], b = out[name][g][y]; return a && b ? `${y}: ${(b.ll - a.ll >= 0 ? "+" : "") + (b.ll - a.ll).toFixed(4)} ll, ${(100 * (b.right - a.right) >= 0 ? "+" : "") + (100 * (b.right - a.right)).toFixed(1)} pts right, mae ${(b.mae - a.mae >= 0 ? "+" : "") + (b.mae - a.mae).toFixed(2)}` : `${y}: —` }) }
  /* no model: the no-rest pick's miss by the rest gap (home rest − away rest), back-to-backs out, every test season */
  const NR = FIT.noRest, bk = d => d <= -3 ? "−3 or less" : d <= -1 ? "−2 to −1" : d === 0 ? "0" : d <= 2 ? "+1 to +2" : "+3 or more", res = {};
  for (const r of rows.filter(r => TEST.includes(r.y) && r.rh > 1 && r.ra > 1)) for (const k of ["all", r.first ? "first game for a team" : "both teams played before"]) { const b = (res[k] = res[k] || {})[bk(r.rh - r.ra)] = res[k][bk(r.rh - r.ra)] || { n: 0, s: 0 }; b.n++; b.s += r.m - pickM(NR.P, NR.X(r)) }
  for (const k in res) for (const b in res[k]) res[k][b] = `${res[k][b].n} games, home side ${(res[k][b].s / res[k][b].n >= 0 ? "+" : "") + (res[k][b].s / res[k][b].n).toFixed(2)} pts vs the no-rest pick`;
  const share = Object.fromEntries(Object.keys(G).map(g => [g, TEST.reduce((s, y) => s + rows.filter(r => r.y === y && G[g](r)).length, 0)]));
  return { ok: true, train: `${Y0 + 1}–${TEST[0] - 1} (${train.length} games)`, test: Object.fromEntries(TEST.map(y => [y, rows.filter(r => r.y === y).length])), share, weights: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.mw])), vsKeep: cmp, missByRestGap: res, out };
}
