/* A number in any other season (LF-P, Dec 25, 2026 — his pick: "A, last season, the best and the worst"; docs/plans/any-season): the values behind "This Season at a Glance" on an NFL player's page, for every
   finished season on file, so the page can say where this year's number would have ranked. → p<Y>_nfl-anyszn { v, at, rows: { pos: [[row, scale]] }, src: { season: the sha of its game logs }, s: { season: { QB|RB|WR|TE: [a list a row] } } }.
   A list is every man's value, smallest first, as whole numbers (the value times ANY_ROWS' scale, fine enough that two men who aren't tied don't look it), each written as the step up from the one before it. The rows, the minimums and the three-game floor are the page's own
   (NGL in public/index.html; tests/anyseason.mjs holds the two together). A season is counted again only when its game logs change. */
const RT = (a, b) => b ? a / b : null;
export const ANY_ROWS = { QB: { min: x => x.att >= 60, rows: [["Pass yards a game", 1000, x => x.pyd / x.g], ["Yards an attempt", 100000, x => RT(x.pyd, x.att)], ["Pass TDs a game", 1000, x => x.ptd / x.g], ["INT per 100 throws", 100000, x => RT(100 * x.int, x.att)], ["Rush yards a game", 1000, x => x.ryd / x.g], ["EPA a play", 100000, x => RT(x.ep, x.pl)]] },
  RB: { min: x => x.car >= 30, rows: [["Rush yards a game", 1000, x => x.ryd / x.g], ["Yards a carry", 100000, x => RT(x.ryd, x.car)], ["Touches a game", 1000, x => (x.car + x.rec) / x.g], ["Rec yards a game", 1000, x => x.yds / x.g], ["Snap share", 100000, x => x.sn], ["Total TDs a game", 1000, x => (x.rtd + x.td) / x.g]] },
  WR: { min: x => x.tgt >= 12, rows: [["Targets a game", 1000, x => x.tgt / x.g], ["Target share", 100000, x => x.ts], ["Yards a game", 1000, x => x.yds / x.g], ["Yards a catch", 100000, x => RT(x.yds, x.rec)], ["TDs a game", 1000, x => x.td / x.g], ["Air yards share", 100000, x => x.as, 2006]] } };
ANY_ROWS.TE = ANY_ROWS.WR;
const KEYS = ["att", "pyd", "ptd", "int", "car", "ryd", "rtd", "tgt", "rec", "yds", "td", "snp", "tsnp"], ps = p => p === "FB" ? "RB" : p;
/* one season: L = its game logs pack { cols, p }, posOf: id → his position. A list with nothing in it but zeros (no snaps or targets on file that year) is left empty; so is one with fewer than
   20 men, or missing one in ten or more of them (snaps, 2020 to 2022). A row's fourth item is the first season it can be trusted: no play has air yards before 2006, but the logs hold scraps of them for 1999 to 2003
   (three receivers in 2003, about half a season's worth in 1999), and those would have been every receiver's best season (the Data Checker, Dec 25) */
export function seasonLists(L, posOf, season = 9999) { const ix = Object.fromEntries(L.cols.map((c, i) => [c, i])), v = (r, k) => ix[k] == null || r[ix[k]] == null ? 0 : +r[ix[k]], P = {};
  for (const id in L.p) { const C = ANY_ROWS[ps(posOf(id))]; if (!C) continue; const R = L.p[id].filter(r => r[ix.type] === "R"); if (R.length < 3) continue; const o = { g: R.length, ep: 0, pl: 0, ts: 0, as: 0 };
    for (const k of KEYS) o[k] = R.reduce((a, r) => a + v(r, k), 0); for (const r of R) { if (r[ix.epa] != null) { o.ep += +r[ix.epa]; o.pl += v(r, "att") + v(r, "car") } o.ts += v(r, "tgtShare"); o.as += v(r, "airShare") }
    o.ts /= R.length; o.as /= R.length; o.sn = o.tsnp ? o.snp / o.tsnp : null; if (C.min(o)) (P[ps(posOf(id))] = P[ps(posOf(id))] || []).push(o) }
  const out = {}; for (const q in P) out[q] = ANY_ROWS[q].rows.map(([, k, f, from]) => { if (season < (from || 0)) return []; const A = P[q].map(f).filter(z => z != null && isFinite(z)).map(z => Math.round(z * k)).sort((a, b) => a - b); return A.length < 20 || A.length < .9 * P[q].length || A.every(z => z === 0) ? [] : A.map((z, i) => i ? z - A[i - 1] : z) });
  return out }
/* prev: the last run's file. shaOf / logsOf: a season → its game logs' sha / the pack. Returns null when nothing changed */
export async function anySeason({ prev, seasons, shaOf, logsOf, posOf, now = Date.now() }) { const out = { v: 1, at: now, rows: Object.fromEntries(Object.keys(ANY_ROWS).map(q => [q, ANY_ROWS[q].rows.map(([l, k]) => [l, k])])), src: {}, s: {} }, did = []; let same = !!(prev && prev.v === 1 && prev.s);
  for (const s of seasons) { const sha = shaOf(s) || ""; if (same && sha && prev.src[s] === sha && prev.s[s]) { out.src[s] = sha; out.s[s] = prev.s[s]; continue }
    const L = await logsOf(s), X = L && L.p && L.cols ? seasonLists(L, posOf, +s) : null; if (X && X.QB && X.RB) { out.s[s] = X; out.src[s] = sha; did.push(s) } else if (prev && prev.s && prev.s[s]) { out.s[s] = prev.s[s]; out.src[s] = prev.src[s] } }   /* a season that couldn't be read keeps what it had, and is tried again */
  return did.length ? { out, did } : null }
