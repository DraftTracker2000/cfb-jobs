/* Baseball's Depth (Dec 26, 2026; his BB-M): who started at every spot for every club in the last season, all year and over its last 30 games; the rotation; the bullpen, with who finished. Counted from
   Retrosheet's box files. p2000_mlb-depth { y, c: { club: { n games, p: { spot: [[id, starts, starts in the last 30, OPS]] }, s: [[id, starts, last 30, ERA]], r: [[id, games, finished, games in the last 30, finished in them, ERA]] } } } */
import fs from "node:fs"; import path from "node:path";
export const SPOTS = { 2: "C", 3: "1B", 4: "2B", 5: "3B", 6: "SS", 7: "LF", 8: "CF", 9: "RF", D: "DH" }, LAST = 30;
/* the season's games from the raw box files: every starter is named there with his spot. (The site's own box files lose a man pulled before he took the field, and a DH who moved to the field.) */
function games(dir, y) { const D = path.join(dir, "seasons", String(y)), O = [], seen = new Set(); for (const f of fs.readdirSync(D).filter(f => /\.EB[ANF]$/i.test(f)).sort()) { let g = null; const fin = () => { if (!g || seen.has(g.id) || !/^(|regular|playoff)$/.test((g.i.gametype || "").toLowerCase())) return; seen.add(g.id); O.push(g) };
    for (const l of fs.readFileSync(path.join(D, f), "latin1").split(/\r?\n/)) { if (l.startsWith("id,")) { fin(); g = { id: l.slice(3).trim(), i: {}, st: [{}, {}], p: [[], []] } } else if (!g) continue; else if (l.startsWith("info,")) { const c = l.split(","); g.i[c[1]] = (c[2] || "").trim() }
      else if (l.startsWith("start,")) { const c = l.split(","), n = c.length; g.st[+c[n - 3]][+c[n - 1] === 10 ? "D" : +c[n - 1]] = c[1] } else if (l.startsWith("stat,pline,")) { const c = l.split(","); g.p[+c[3]].push([+c[4], c[2]]) } } fin() }
  const k = g => g.i.date.replace(/\D/g, "") + (g.i.number || "0"); return O.sort((a, b) => k(a) < k(b) ? -1 : k(a) > k(b) ? 1 : 0) }
export function buildDepth(dir, tables, y) { const T = {}, bat = tables["p2000_mlb-bat"], pit = tables["p2000_mlb-pit"];
  for (const g of games(dir, y)) [g.i.visteam, g.i.hometeam].forEach((t, s) => { const P = g.p[s].sort((a, b) => a[0] - b[0]).map(x => x[1]); (T[t] ??= []).push({ st: g.st[s], sp: P[0], rp: P.slice(1), last: P[P.length - 1] }) });
  const line = (Q, id, t) => { const r = (Q.p[id] || []).find(r => r[0] === y && r[1] === t); return k => r ? +r[Q.c.indexOf(k)] || 0 : 0 };
  const ops = (id, t) => { const v = line(bat, id, t), AB = v("AB"), H = v("H"); return AB ? +((H + v("BB") + v("HBP")) / (AB + v("BB") + v("HBP") + v("SF")) + (H + v("2B") + 2 * v("3B") + 3 * v("HR")) / AB).toFixed(3) : null };
  const era = (id, t) => { const v = line(pit, id, t); return v("OUTS") ? +(27 * v("ER") / v("OUTS")).toFixed(2) : null };
  const c = {}; for (const [t, L] of Object.entries(T)) { const E = new Set(L.slice(-LAST)), tally = f => { const o = {}; for (const g of L) { const k = f(g); if (k) { const q = o[k] ??= [0, 0]; q[0]++; if (E.has(g)) q[1]++ } } return Object.entries(o).sort((a, b) => b[1][0] - a[1][0] || b[1][1] - a[1][1]) }, p = {};
    for (const k in SPOTS) p[k] = tally(g => g.st[k]).map(([id, q]) => [id, ...q, ops(id, t)]);
    const o = {}; for (const g of L) { for (const id of g.rp) { const q = o[id] ??= [0, 0, 0, 0]; q[0]++; if (E.has(g)) q[2]++ } if (g.rp.length) { const q = o[g.last]; q[1]++; if (E.has(g)) q[3]++ } }
    c[t] = { n: L.length, p, s: tally(g => g.sp).map(([id, q]) => [id, ...q, era(id, t)]), r: Object.entries(o).map(([id, q]) => [id, ...q, era(id, t)]).sort((a, b) => b[1] - a[1]) } }
  return { v: 1, y, last: LAST, c } }
/* every club's games are the season table's, every game has one starter at every spot, and every pitcher's starts are his own line's */
export function depthCheck(S, tables, games) { const bad = [], pit = tables["p2000_mlb-pit"], GS = pit.c.indexOf("GS"), G = pit.c.indexOf("G"); for (const [t, k] of Object.entries(games)) { const c = S.c[t]; if (!c || c.n !== k) { bad.push(`${t}: ${c && c.n} games of ${k}`); continue }
    for (const p in SPOTS) { const a = c.p[p].reduce((s, r) => s + r[1], 0), b = c.p[p].reduce((s, r) => s + r[2], 0); if (a !== k || b !== Math.min(k, S.last)) bad.push(`${t} ${SPOTS[p]}: ${a} of ${k}, ${b} of the last ${S.last}`) }
    const gs = Object.fromEntries(c.s.map(r => [r[0], r[1]])), rg = Object.fromEntries(c.r.map(r => [r[0], r[1]])); for (const [id, L] of Object.entries(pit.p)) { const r = L.find(r => r[0] === S.y && r[1] === t); if (r && ((gs[id] || 0) !== r[GS] || (gs[id] || 0) + (rg[id] || 0) !== r[G])) bad.push(`${t} ${id}: ${gs[id] || 0} starts and ${rg[id] || 0} in relief, ${r[GS]} and ${r[G] - r[GS]} in the tables`) } }
  return { bad, clubs: Object.keys(games).length } }
