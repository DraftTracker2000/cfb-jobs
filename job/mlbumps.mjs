/* Baseball's plate umpires (Dec 24, 2026; the owner picked "B, list + tap to open"; docs/mockups/baseball-umpires-2026-12-24). From the game logs: who had the plate, both clubs' walks, strikeouts and runs, who won.
   From its list of ejections: who tossed whom. It writes:
   p2000_mlb-umps     the men working in the last season: the last three seasons and the whole career
   p2000_mlb-umpsall  everybody before them, careers only (History, as with players)
   A game's walks are held against the usual: what those two clubs' games had that season, less the league's, for the same number of outs. Intentional walks are left out where they were kept (since 1955).
   What carries to the next year, 2008 to 2025, and why the page opens as it does: walks (the fifth with the most +0.83 a game, then +0.21), tossing (since 1950: the quickest fifth 4.9 per 100 games, then 2.9; the slowest 0.3, then 1.7);
   strikeouts only over three seasons; runs don't, so they're a column, never the order.
   Check (umpsCheck), or nothing is written: every man's plate games counted again from the box scores. */
import fs from "node:fs"; import path from "node:path"; import { csv, NOTICE } from "./mlbtables.mjs"; import { frOf } from "./mlbteams.mjs";
const num = x => x === "" || x === undefined || +x < 0 ? null : +x, MAJ = new Set(["AL", "NL", "FL"]), r2 = v => Math.round(v * 100) / 100;
export const UMIN = 60, UALL = 100, UCLUB = 15;   /* plate games to be listed, over three seasons · a career, in History · a club's games with him */
/* the usual for a game: a's and b's own games that season, less the league's, for its outs. S = { club or "*": [sum, outs] } */
export const usual = (S, a, b, outs) => { const f = t => S[t] && S[t][1] ? S[t][0] / S[t][1] : 0; return (f(a) + f(b) - f("*")) * outs };

export function buildUmps(REPO, { from = 1895, to = 2100 } = {}) {
  const dir = path.join(REPO, "seasons"), G = [], U = {}, BIO = {}, EJ = {}, WORK = {}, IDS = new Set(), years = fs.readdirSync(dir).filter(y => /^\d{4}$/.test(y) && +y >= from && +y <= to).map(Number).sort((a, b) => a - b);
  for (const y of years) { const d = path.join(dir, String(y)), F = fs.readdirSync(d), gl = F.find(f => /^gl\d{4}\.txt$/i.test(f)); if (!gl) continue; 
    for (const l of fs.readFileSync(path.join(d, gl), "latin1").split(/\r?\n/)) { if (!l) continue; const c = csv(l); if (!MAJ.has(c[4])) continue; IDS.add(c[6] + c[0] + c[1]); for (let i = 77; i < 89; i += 2) if (c[i]) { const w = WORK[c[i]] ??= [y, y]; w[1] = y } if (!c[77]) continue;   /* WORK: his first and last season on any base */
      const two = (a, b, x, z) => { const p = num(c[a]), q = num(c[b]); return p === null || q === null ? null : p + q - (x ? (num(c[x]) || 0) + (num(c[z]) || 0) : 0) };
      (U[c[77]] ??= { id: c[77], n: "", tos: {}, ej: {} }).n = c[78]; G.push({ y, u: c[77], a: c[3], h: c[6], as: +c[9], hs: +c[10], o: num(c[11]) || 54, b: two(30, 58, 31, 59), k: two(32, 60), r: +c[9] + +c[10] }) } }
  /* who tossed whom: Retrosheet's own list of every ejection since 1889 (Dec 24, the Baseball Checker: the plays' notes are short before 1907; Bob Emslie tossed John McGraw 14 times, not 5). Regular season only, by the games above */
  let post = 0; for (const l of fs.readFileSync(path.join(REPO, "reference", "ejections.csv"), "latin1").split(/\r?\n/).slice(1)) if (l) { const c = csv(l), y = +c[1].slice(-4); if (!IDS.has(c[0])) { if (y >= from && y <= to) post++; continue } (EJ[c[7]] ??= []).push([y, c[3]]); BIO[c[3]] = c[4] }
  return { G, U, BIO, EJ, WORK, post, years: [...new Set(G.map(g => g.y))], thru: G.reduce((m, g) => Math.max(m, g.y), 0) } }

export function umpPacks(X) { const { G, U, BIO, EJ, WORK, thru } = X, S = {}; for (const g of G) for (const w of ["b", "k", "r"]) if (g[w] !== null) for (const t of [g.a, g.h, "*"]) { const q = ((S[g.y + w] ??= {})[t] ??= [0, 0]); q[0] += g[w]; q[1] += g.o }
  const by = {}; for (const g of G) (by[g.u] ??= []).push(g);
  /* a stretch of his games: [games, walks, strikeouts, runs, home clubs' wins in 1, tossed]; null where the box scores of the time kept it for fewer than nine games in ten */
  const line = (id, L, y0) => { const d = w => { let n = 0, s = 0; for (const g of L) if (g[w] !== null) { n++; s += g[w] - usual(S[g.y + w], g.a, g.h, g.o) } return n >= .9 * L.length ? r2(s / n) : null }, w = L.filter(g => g.as !== g.hs);
    return [L.length, d("b"), d("k"), d("r"), r2(w.filter(g => g.hs > g.as).length / Math.max(1, w.length)), (EJ[id] || []).filter(e => e[0] >= y0).length] };
  const clubs = L => { const C = {}; for (const g of L) if (g.as !== g.hs) for (const [t, w] of [[g.a, g.as > g.hs], [g.h, g.hs > g.as]]) { const q = (C[frOf(t)] ??= [t, 0, 0, 0]); q[0] = t; q[1] = g.y; q[w ? 2 : 3]++ } const A = Object.values(C).filter(q => q[2] + q[3] >= UCLUB), p = q => q[2] / (q[2] + q[3]); if (A.length < 6) return [[], []]; A.sort((a, b) => p(b) - p(a) || b[2] - a[2]); return [A.slice(0, 3), A.slice(-3).reverse()] };
  const tossed = id => { const T = {}; for (const [y, w] of EJ[id] || []) (T[w] ??= [0, y])[0]++, T[w][1] = y; return Object.entries(T).sort((a, b) => b[1][0] - a[1][0] || b[1][1] - a[1][1]).slice(0, 3).map(([w, [n]]) => [BIO[w] || "", n]).filter(x => x[0]) };
  const now = [], all = []; for (const [id, L] of Object.entries(by)) { const [f, l] = WORK[id], three = L.filter(g => g.y > thru - 3), row = m => [id, U[id].n, f, l, line(id, L, 0), ...(m ? [line(id, three, thru - 2)] : [null]), ...clubs(L), tossed(id)];
    if (l === thru) { if (three.length >= UMIN) now.push(row(1)) } else if (L.length >= UALL) all.push(row(0)) }
  const h = { notice: NOTICE, thru, c: ["id", "name", "first", "last", "car", "three", "win", "lose", "tossed"], s: ["G", "BB", "K", "R", "HW", "EJ"] };
  return { "p2000_mlb-umps": { ...h, min: UMIN, r: now }, "p2000_mlb-umpsall": { ...h, min: UALL, r: all } } }

/* the plate umpire of every box score, against the log's: how many games a man differs by */
export function umpsCheck(X, REPO) { const A = {}, B = {}; for (const g of X.G) A[g.u] = (A[g.u] || 0) + 1; for (const y of X.years) { const d = path.join(REPO, "seasons", String(y)); for (const f of fs.readdirSync(d).filter(f => /\.EB[ANF]$/i.test(f))) for (const l of fs.readFileSync(path.join(d, f), "latin1").split(/\r?\n/)) if (l.startsWith("info,umphome,")) { const u = l.slice(13).trim(); if (u && u !== "(none)") B[u] = (B[u] || 0) + 1 } }
  const off = [...new Set([...Object.keys(A), ...Object.keys(B)])].map(u => [u, A[u] || 0, B[u] || 0]).filter(x => x[1] !== x[2]); return { men: Object.keys(A).length, games: X.G.length, box: Object.values(B).reduce((a, b) => a + b, 0), off } }
