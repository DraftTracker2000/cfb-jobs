/* Raise watch (Dec 23, 2026; the owner's pick on DF-2: "A, one line you tap"; "seems fine then to add, no?"). Third-year men, picked in rounds 2 to 7, whose playing time has earned them the
   league's automatic raise in the last year of the deal they were drafted on (caprules.mjs has the rule), and what each adds to his team's next cap.
   → p<Y>_nfl-raises { v, s, year, of: the year the raise amounts are from, men: { gsis: [name, team, position, level, 1 = earned whatever happens from here · 0 = on pace, his number now, with the raise, the difference, [his share of the plays, three seasons]] }, n }
   → p<Y>_nfl-raisesnaps, the job's own notes: past seasons are added up once and kept, this season week by week, and a week with a later one behind it is never read again.
   Snaps: Sleeper's weekly stats, the same reads the job makes for the game logs. Nothing is saved until the linemen's names are in: a quarter of the list is linemen. */
import { rookieDeal, raiseLevel, TENDER, PROBOWL } from "./caprules.mjs";
const r0 = v => Math.round(v), nz = v => +v || 0;
/* this year's third-year men on the deal they were drafted on. C = the contracts file · RD = { gsis: draft round } */
export function raiseClass(C, Y, RD) { const o = {}; for (const [g, x] of Object.entries(C.p || {})) if (x[4] === "rookie" && x[5] === Y - 2 && RD[g] >= 2) o[g] = { n: x[0], t: x[1], p: x[2], rd: RD[g], pick: x[6], now: (x[8] || {})[Y + 1] || 0 }; return o }
/* one week of Sleeper's stats → { gsis: [offense, his team's offense, defense, his team's defense] } for these men */
export function weekSnaps(J, IDS, men) { const o = {}; for (const k in J) { const g = IDS[k], x = J[k]; if (!g || !men[g] || (x.off_snp == null && x.def_snp == null)) continue; o[g] = [nz(x.off_snp), nz(x.tm_off_snp), nz(x.def_snp), nz(x.tm_def_snp)] } return o }
/* weeks added up: [offense, team, defense, team, games] */
export function addUp(wks) { const o = {}; for (const M of Object.values(wks)) for (const g in M) { const a = o[g] = o[g] || [0, 0, 0, 0, 0], x = M[g]; for (let i = 0; i < 4; i++) a[i] += x[i]; a[4]++ } return o }
/* his share of the plays over `games` of his team's: the side he plays on, his team's plays a game in the games he dressed for */
export function shareOf(x, games) { if (!x || !x[4] || !games) return 0; const d = x[2] > x[0], tm = (d ? x[3] : x[1]) / x[4]; return tm ? Math.min(1, Math.max(x[0], x[2]) / (tm * games)) : 0 }
/* S = { season: { gsis: sums } } · played = { team: this season's finals } → the file */
export function raisePack(men, S, Y, played, now = Date.now()) { const yr = Y + 1, T = TENDER[yr] || TENDER[Y]; if (!T) throw new Error(`no raise amounts for ${yr} or ${Y}`); const P = { v: 1, s: Y, year: yr, of: TENDER[yr] ? yr : Y, at: now, men: {}, n: 0 };
  for (const [g, m] of Object.entries(men)) { const a = shareOf((S[Y - 2] || {})[g], 17), b = shareOf((S[Y - 1] || {})[g], 17), x = (S[Y] || {})[g], pb = (PROBOWL[g] || []).some(y => y >= Y - 2 && y <= Y), sh = [a, b, shareOf(x, played[m.t] || 0)], lv = raiseLevel(m.rd, sh, pb); if (!lv) continue;
    const sal = lv === 3 ? T.second : T.orig + (lv === 2 ? 250000 : 0), nw = r0(sal + rookieDeal(Y - 2, m.pick).sb / 4); if (nw <= m.now) continue;
    P.men[g] = [m.n, m.t, m.p, lv, raiseLevel(m.rd, [a, b, shareOf(x, 17)], pb) ? 1 : 0, r0(m.now), nw, nw - r0(m.now), sh.map(v => r0(100 * v))]; P.n++ }
  return P }
/* the reads. get(season, week) → Sleeper's week or null · prev = last run's notes · readNow = false on days nothing new can be in */
export async function raiseSnaps({ prev, Y, IDS, men, get, readNow = true, wait = () => { } }) { const N = prev && prev.v === 1 && prev.s === Y ? prev : { v: 1, s: Y, past: {}, wk: {}, fin: {} }, have = new Set(Object.values(IDS)), miss = Object.keys(men).filter(g => have.has(g) && !(N.ids || []).includes(g)); let reads = 0;
  /* a man who has joined the list since (a contract corrected), or whose name has been matched since (Dec 26), means reading the seasons again */
  if (miss.length) { N.past = {}; N.wk = {}; N.fin = {}; N.men = Object.keys(men); N.ids = N.men.filter(g => have.has(g)) }
  for (const y of [Y - 2, Y - 1]) if (!N.past[y]) { const W = {}; for (let w = 1; w <= 18; w++) { const J = await get(y, w); reads++; if (!J) throw new Error(`${y} week ${w} couldn't be read`); W[w] = weekSnaps(J, IDS, men); await wait() } N.past[y] = addUp(W) }
  if (readNow || !Object.keys(N.wk).length) { let last = 0; for (let w = 1; w <= 18; w++) { if (N.fin[w] && N.wk[w]) { last = w; continue } const J = await get(Y, w); reads++; const M = J ? weekSnaps(J, IDS, men) : {}; if (!Object.keys(M).length) break; N.wk[w] = M; last = w; await wait() } for (const w in N.wk) if (+w < last) N.fin[w] = 1 }
  return { notes: N, reads, S: { ...N.past, [Y]: addUp(N.wk) } } }
