/* "What he's known for" (DF-11; the owner's pick Dec 24: "A, top of his page"): the things a man did more than nine in ten hitters, starters or relievers
   in the last season on file. Only the ones that carry from one season to the next (docs/plans/baseball-known-for/test-output.txt, 1989 to 2026); what didn't
   carry isn't here: late and close, men on second and third, his side of the plate, home and road, average on balls in play, doubles, homers allowed.
   Kept in his own file: kn = [season, "h" hitter | "s" starter | "r" reliever, [[tag, rank, his number, the average man's], ...] best rank first]. The words are the page's.
   Everybody who has a tag (his yes, Dec 25: "yes same as the others") is p2000_mlb-known: { y, w: { "h" | "s" | "r": { tag: [[id, rank, his number, the club he finished the season with], ...] } } }. */
import { DISC, SPLIT, V, deepOf } from "./mlbdeep.mjs";
const DI = Object.fromEntries(DISC.map((k, i) => [k, i])), TWO = SPLIT.indexOf("two"), SO = V.indexOf("SO"), PA = V.indexOf("PA"), over = (a, b, least) => b >= least ? a / b : null, per = k => o => o[k] / o.PA * 600;
const part = (a, least) => o => over(a.reduce((s, k) => s + o.d[DI[k]], 0), o.d[DI.typed], least), side = k => o => over(o.d[DI[k]], o.d[DI.pull] + o.d[DI.mid] + o.d[DI.oppo], 200);
/* tag: [1 the more the better known, -1 the less; his number, or null where too little of it was written down] */
export const KNOWN = {
  b: { k: [-1, o => o.SO / o.PA], bb: [1, o => (o.BB - o.IBB) / o.PA], sb: [1, per("SB")], fp: [1, o => over(o.d[DI["first swing"]], o.d[DI["PA with pitches"]], 300)], air: [1, part(["F", "P"], 200)], gr: [1, part(["G"], 200)], pull: [1, side("pull")], opp: [1, side("oppo")], hr: [1, per("HR")], hbp: [1, per("HBP")] },
  p: { miss: [1, o => over(o.d[DI.misses], o.d[DI.swings], 300)], bb: [-1, o => (o.BB - o.IBB) / o.BF], gr: [1, part(["G"], 120)], air: [1, part(["F", "P"], 120)], two: [1, o => over(o.two[SO], o.two[PA], 90)], call: [1, o => over(o.d[DI.called], o.d[DI.pitches], 600)], q: [-1, o => over(o.d[DI.pitches], o.d[DI["PA with pitches"]], 180)] } };
/* who is ranked with whom, and what it takes: 400 times up, 120 innings for a starter (six games in ten started), 45 for a reliever (under two in ten) */
export const GROUPS = [["b", "h", o => o.PA >= 400], ["p", "s", o => o.OUTS >= 360 && o.GS >= .6 * o.G], ["p", "r", o => o.OUTS >= 135 && o.GS < .2 * o.G]], TOP = .1;
const num = (s, len) => { const a = (s || "").split(",").map(x => +x || 0); while (a.length < len) a.push(0); return a };

export function addKnown(deep, tables, last) { const men = {}, who = { h: {}, s: {}, r: {} }, out = { hitters: 0, starters: 0, relievers: 0, men: 0, tags: {} };
  for (const s of ["b", "p"]) { const { c, p } = tables[s === "b" ? "p2000_mlb-bat" : "p2000_mlb-pit"], M = men[s] = {}; for (const [id, R] of Object.entries(p)) for (const r of R) if (r[0] === last) { const o = M[id] ??= {}; o.tm = r[1]; c.forEach((k, i) => { if (i > 2 && typeof r[i] === "number") o[k] = (o[k] || 0) + r[i] }) }
    for (const [id, o] of Object.entries(M)) { for (const k of ["SO", "BB", "IBB", "SB", "HR", "HBP", "GS"]) o[k] ||= 0; const x = deep["p2000_mlb-d" + deepOf(id)]?.m[id]?.[s]?.[last]; o.d = num(x && x[2], DISC.length); o.two = num(((x && x[0]) || "").split("|")[TWO], V.length) } }
  const K = {}; for (const [s, g, ok] of GROUPS) { const L = Object.entries(men[s]).filter(([, o]) => ok(o)); out[{ h: "hitters", s: "starters", r: "relievers" }[g]] = L.length;
    for (const [tag, [dir, f]] of Object.entries(KNOWN[s])) { const A = L.map(([id, o]) => [id, f(o)]).filter(x => x[1] !== null && isFinite(x[1])).sort((a, b) => dir * (b[1] - a[1])); if (A.length < 20) continue; const avg = A.reduce((t, x) => t + x[1], 0) / A.length, r4 = v => +v.toFixed(4);
      let at = 0; A.slice(0, Math.round(A.length * TOP)).forEach(([id, v], i) => { if (!i || v !== A[i - 1][1]) at = i + 1; (K[id + s] ??= [id, s, g, []])[3].push([tag, at, r4(v), r4(avg)]); (who[g][tag] ??= []).push([id, at, r4(v), men[s][id].tm]); out.tags[g + tag] = (out.tags[g + tag] || 0) + 1 }) } }
  /* a man known for something on both sides keeps the one he does more of */
  for (const [id, s, g, T] of Object.values(K).sort((a, b) => (men[a[1]][a[0]][a[1] === "b" ? "PA" : "BF"]) - (men[b[1]][b[0]][b[1] === "b" ? "PA" : "BF"]))) { const m = deep["p2000_mlb-d" + deepOf(id)]?.m[id]; if (m) m.kn = [last, g, T.sort((a, b) => a[1] - b[1])] }
  out.men = new Set(Object.values(K).map(x => x[0])).size; out.who = who; return out }
