/* NFL clinching, tiebreaker-exact (Dec 1 — the owner, 3:40 pm: "you should do whatever makes the site the best"; plan docs/plans/NFL-CLINCHING.md).
   For each team and goal (z top seed, y division, x playoff spot, e eliminated): settled already, or the smallest sets of this week's results
   that settle it. A line is only made when it holds every way the rest of the season goes (searched; see settled()); a team whose search
   runs out of its budget gets no line. Checked against the league's published lists for 2024 weeks 16-18 and 2025 weeks 15-17: 44 of 51
   lines the same, 0 wrong (docs/research/db-dec1/clinch_exact.mjs runs it on any past week).
   Output: pack p2000_nflclinch = { v, at, season, week, done: { TEAM: "zyxe" letters settled }, lines: [[TEAM, kind, [[[home, away, winner], …], …]]], open: n } */
import { csvRows } from "./lib/files.mjs";
export const DIVS = { "AFC East": ["BUF", "MIA", "NE", "NYJ"], "AFC North": ["BAL", "CIN", "CLE", "PIT"], "AFC South": ["HOU", "IND", "JAX", "TEN"], "AFC West": ["DEN", "KC", "LV", "LAC"],
  "NFC East": ["DAL", "NYG", "PHI", "WAS"], "NFC North": ["CHI", "DET", "GB", "MIN"], "NFC South": ["ATL", "CAR", "NO", "TB"], "NFC West": ["ARI", "LA", "SF", "SEA"] };
export const ALIAS = { OAK: "LV", SD: "LAC", STL: "LA", LAR: "LA" };
const DIV = {}, CONF = {}; for (const [d, L] of Object.entries(DIVS)) for (const t of L) { DIV[t] = d; CONF[t] = d.slice(0, 3) }
export const T = Object.keys(DIV);
class Need { constructor(key, G) { this.key = key; this.G = G } }

// seeds for one conference from a full list of results [{h, a, r}] (r = home's result 1 / .5 / 0); forced: open ties already decided
function seedsOf(conf, res, nWC, forced, why = null) {
  const g = {}; for (const t of T) g[t] = [];
  for (const { h, a, r } of res) { g[h].push([a, r]); g[a].push([h, 1 - r]) }
  const Wf = {}, Lo = {}, hasDead = {}; for (const t of T) { Wf[t] = 0; Lo[t] = 0 } for (const x of res) { if (x.d) { Lo[x.h]++; Lo[x.a]++; hasDead[x.h] = hasDead[x.a] = 1 } else { Wf[x.h] += x.r; Wf[x.a] += 1 - x.r } }
  // strength of victory / schedule: the games still open are summed exactly (each one is a win for one side), so t wins the step only if
  // it is ahead of each other club whichever way those games go
  const DG = res.filter(x => x.d);
  const wts = (t, vic) => { const m = {}; let n = 0; for (const [o, r] of g[t]) { const w = vic ? r : 1; if (!w) continue; m[o] = (m[o] || 0) + w; n += w * g[o].length } return [m, n] };
  const beats = (t, u, vic) => { const [mt, nt] = wts(t, vic), [mu, nu] = wts(u, vic); if (!nt || !nu) return false; const c = o => (mt[o] || 0) / nt - (mu[o] || 0) / nu;
    let d = 0; for (const o of T) d += c(o) * Wf[o]; for (const x of DG) d += Math.min(c(x.h), c(x.a)); return d > 1e-12 };
  const byRange = (G, vic) => { if (G.some(t => hasDead[t])) return null; const top = G.filter(t => G.every(u => u === t || beats(t, u, vic))); return top.length === 1 ? top[0] : null };
  const pctF = (t, f) => { let s = 0, n = 0; for (const [o, r] of g[t]) if (f(o)) { s += r; n++ } return n ? s / n : null };
  const pct = t => pctF(t, () => true);
  const common = G => T.filter(u => !G.includes(u) && G.every(t => g[t].some(([o]) => o === u)));
  const h2h = G => t => pctF(t, o => G.includes(o) && o !== t);
  const sweep = G => t => { const vs = (u, o) => g[u].filter(([x]) => x === o), beat = u => G.every(o => o === u || (vs(u, o).length && vs(u, o).every(([, r]) => r === 1))), lost = u => G.every(o => o === u || (vs(u, o).length && vs(u, o).every(([, r]) => r === 0)));
    return beat(t) ? 1 : lost(t) ? -1 : 0 };
  const steps = (G, wild) => { const C = common(G);
    if (!wild) return [h2h(G), t => pctF(t, o => DIV[o] === DIV[t]), t => pctF(t, o => C.includes(o)), t => pctF(t, o => CONF[o] === CONF[t])];
    const cg = G.every(t => g[t].filter(([o]) => C.includes(o)).length >= 4);
    return [G.length === 2 ? h2h(G) : sweep(G), t => pctF(t, o => CONF[o] === CONF[t]), t => cg ? pctF(t, o => C.includes(o)) : null] };
  const best = (G, wild) => { if (G.length === 1) return G[0];
    if (wild) { const dv = {}; for (const t of G) (dv[DIV[t]] = dv[DIV[t]] || []).push(t); const reps = Object.values(dv).map(L => L.length > 1 ? best(L, false) : L[0]); if (reps.length < G.length) return best(reps, true) }
    const SS = steps(G, wild); for (let si = 0; si < SS.length; si++) { const f = SS[si], v = G.map(t => [t, f(t)]); if (v.some(x => x[1] == null)) continue; const top = Math.max(...v.map(x => x[1]));
      const keep = v.filter(x => Math.abs(x[1] - top) < 1e-9).map(x => x[0]); if (keep.length < G.length) { if (why && keep.length === 1) why.push([keep[0], G.filter(x => x !== keep[0]), si, wild, G.length]); return keep.length === 1 ? keep[0] : best(keep, wild) } }
    const sv = byRange(G, true); if (sv) { if (why) why.push([sv, G.filter(x => x !== sv), "sov", wild, G.length]); return sv }   // strength of schedule only counts after an exact tie in strength of victory — not tried
    const key = (wild ? "w:" : "d:") + [...G].sort().join("/"); if (key in forced) return forced[key]; throw new Need(key, G) };
  const order = (L, wild) => { const out = [], rem = [...L]; while (rem.length) { const top = Math.max(...rem.map(pct)); const tied = rem.filter(t => Math.abs(pct(t) - top) < 1e-9); const b = best(tied, wild); out.push(b); rem.splice(rem.indexOf(b), 1) } return out };
  const divs = Object.keys(DIVS).filter(d => d.startsWith(conf)), win = divs.map(d => order(DIVS[d], false)[0]);
  const rem = T.filter(t => CONF[t] === conf && !win.includes(t)), wc = [];
  while (wc.length < nWC) { const top = Math.max(...rem.map(pct)); const tied = rem.filter(t => Math.abs(pct(t) - top) < 1e-9);
    const dv = {}; for (const t of tied) (dv[DIV[t]] = dv[DIV[t]] || []).push(t); const reps = Object.values(dv).map(L => L.length > 1 ? order(L, false)[0] : L[0]);
    const b = best(reps, true); wc.push(b); rem.splice(rem.indexOf(b), 1) }
  return { win, seeds: [...order(win, true), ...wc] } }
/* the standings as they are now, by the league's steps (Dec 4 — the owner, 12:14 pm: "when there are tiebreakers just say why in that moment they
   lead the tie breaker"): each conference's seeds 1-7 and the first club out, and for every club that's where it is because of a tiebreaker,
   which clubs it was level with and the step that put it ahead. why rows: [team, [clubs it's ahead of], step (0, 1, 2, 3 or "sov"; "coin"),
   wild (a wild-card tie), size of the tie]. Games not played yet don't count. */
export function standingsNow(fixed, nSeed = 7) {
  const out = {};
  for (const conf of ["AFC", "NFC"]) { const why = []; let S = null, forced = {};
    for (let k = 0; k < 64 && !S; k++) { try { S = seedsOf(conf, fixed, nSeed - 4, forced, why) } catch (e) { if (!(e instanceof Need)) throw e; why.push([e.G[0], e.G.slice(1), "coin", e.key[0] === "w", e.G.length]); forced = { ...forced, [e.key]: e.G[0] } } }
    const seen = new Set(), rows = []; for (const r of why) { const k = r[0] + ">" + r[1].join(","); if (!seen.has(k)) { seen.add(k); rows.push(r) } }
    out[conf] = { seeds: S ? S.seeds : [], why: rows } }
  return out }
// is there a way the open ties go that makes pred true?
function anyWay(conf, res, nWC, pred, forced = {}) {
  try { return pred(seedsOf(conf, res, nWC, forced)) } catch (e) { if (!(e instanceof Need)) throw e; return e.G.some(x => anyWay(conf, res, nWC, pred, { ...forced, [e.key]: x })) } }
const inGoal = (t, kind, S) => kind === "y" ? S.win.includes(t) : kind === "z" ? S.seeds[0] === t : S.seeds.includes(t);

// wins-only proof (same as the page's marks): W wins so far (ties half), L games left
function winsOnly(t, kind, W, L, nSeed) { const mn = u => W[u], mx = u => W[u] + L[u], conf = T.filter(u => u !== t && CONF[u] === CONF[t]), riv = conf.filter(u => DIV[u] === DIV[t]);
  if (kind === "z") return conf.every(u => mx(u) < mn(t)); const y = riv.every(u => mx(u) < mn(t)); if (kind === "y") return y;
  if (kind === "x") { if (y) return true; const C = conf.filter(u => mx(u) >= mn(t)), D0 = new Set(conf.filter(u => DIV[u] !== DIV[t]).map(u => DIV[u])); for (const u of C) D0.delete(DIV[u]); return C.length + D0.size <= nSeed - 1 }
  return riv.some(u => mn(u) > mx(t)) && conf.filter(u => mn(u) > mx(t)).length >= nSeed }
// can't make it on wins alone (for the e search: no way in)
function winsOnlyOut(t, kind, W, L, nSeed) { const mn = u => W[u], mx = u => W[u] + L[u], conf = T.filter(u => u !== t && CONF[u] === CONF[t]), riv = conf.filter(u => DIV[u] === DIV[t]);
  if (kind === "z") return conf.some(u => mn(u) > mx(t)); if (kind === "y") return riv.some(u => mn(u) > mx(t));
  if (!riv.some(u => mn(u) > mx(t))) return false;   // could still win the division
  // wild card: in a division with k clubs sure to finish ahead, at least k - 1 of them aren't its winner
  const k = {}; for (const u of conf) if (mn(u) > mx(t)) k[DIV[u]] = (k[DIV[u]] || 0) + 1; let nw = 0; for (const d in k) nw += k[d] - 1; return nw >= nSeed - 4 }


// ---- schedule-aware bounds (ties in the standings all go against t for a clinch, all for t for elimination; tiebreakers not used) ----
function maxflow(n, E, s, k) { // E: [u, v, cap]; Dinic
  const head = new Array(n).fill(-1), to = [], cap = [], nx = []; const add = (u, v, c) => { to.push(v); cap.push(c); nx.push(head[u]); head[u] = to.length - 1; to.push(u); cap.push(0); nx.push(head[v]); head[v] = to.length - 1 };
  for (const [u, v, c] of E) add(u, v, c); let f = 0; const lv = new Array(n), it = new Array(n);
  const bfs = () => { lv.fill(-1); lv[s] = 0; const q = [s]; for (let i = 0; i < q.length; i++) { const u = q[i]; for (let e = head[u]; e !== -1; e = nx[e]) if (cap[e] > 0 && lv[to[e]] < 0) { lv[to[e]] = lv[u] + 1; q.push(to[e]) } } return lv[k] >= 0 };
  const dfs = (u, m) => { if (u === k) return m; for (; it[u] !== -1; it[u] = nx[it[u]]) { const e = it[u], v = to[e]; if (cap[e] > 0 && lv[v] === lv[u] + 1) { const d = dfs(v, Math.min(m, cap[e])); if (d > 0) { cap[e] -= d; cap[e ^ 1] += d; return d } } } return 0 };
  while (bfs()) { for (let i = 0; i < n; i++) it[i] = head[i]; let d; while ((d = dfs(s, 1e9)) > 0) f += d } return f }
// can the open games put t out of the playoffs (t loses all its games, every standings tie goes against t)?
function canPushOut(t, W, open, nSeed) { const conf = CONF[t], nWC = nSeed - 4, W2 = {}, L2 = {}; for (const u of T) { W2[u] = 2 * W[u]; L2[u] = 0 }
  const G = []; for (const [h, a] of open) { if (h === t) { W2[a] += 2; continue } if (a === t) { W2[h] += 2; continue } if (CONF[h] !== conf && CONF[a] !== conf) continue; G.push([h, a]); L2[h] += 2; L2[a] += 2 }
  const th = W2[t], others = T.filter(u => u !== t && CONF[u] === conf), cand = others.filter(u => W2[u] + L2[u] >= th), need = u => Math.max(0, th - W2[u]);
  const feas = A => { const dem = A.reduce((x, u) => x + need(u), 0); if (!dem) return true; const tid = {}; A.forEach((u, i) => tid[u] = 2 + G.length + i); const E = []; const n = 2 + G.length + A.length;
    G.forEach(([h, a], i) => { E.push([0, 2 + i, 2]); if (h in tid) E.push([2 + i, tid[h], 2]); if (a in tid) E.push([2 + i, tid[a], 2]) }); A.forEach(u => E.push([tid[u], 1, need(u)])); return maxflow(n, E, 0, 1) >= dem };
  const riv = cand.filter(u => DIV[u] === DIV[t]); if (!riv.length) return false;
  const byDiv = {}; for (const u of cand) if (DIV[u] !== DIV[t]) (byDiv[DIV[u]] = byDiv[DIV[u]] || []).push(u); const divs = Object.keys(byDiv);
  const subsets = (L, k) => { const out = []; const go = (i, cur) => { if (cur.length === k) { out.push([...cur]); return } for (let j = i; j < L.length; j++) { cur.push(L[j]); go(j + 1, cur); cur.pop() } }; go(0, []); return out };
  // extra (non-winners ahead) needed: nWC, from the rivals (size - 1) and other divisions (size - 1, size >= 2)
  const parts = (i, left) => { if (left === 0) return [[]]; if (i === divs.length) return []; const L = byDiv[divs[i]], out = [];
    for (const rest of parts(i + 1, left)) out.push(rest); for (let k = 2; k <= L.length && k - 1 <= left; k++) for (const S of subsets(L, k)) for (const rest of parts(i + 1, left - (k - 1))) out.push([...S, ...rest]); return out };
  for (let kr = 1; kr <= riv.length && kr - 1 <= nWC; kr++) for (const R of subsets(riv, kr)) for (const O of parts(0, nWC - (kr - 1))) if (feas([...R, ...O])) return true;
  return false }
// can the open games get t in (t wins all its games, every standings tie goes t's way)?
function canGetIn(t, W, open, nSeed, mode = "both") { const conf = CONF[t], nWC = nSeed - 4, W2 = {}; for (const u of T) W2[u] = 2 * W[u];
  const G = []; for (const [h, a] of open) { if (h === t || a === t) { W2[t] += 2; continue } if (CONF[h] !== conf && CONF[a] !== conf) continue; G.push([h, a]) }
  const th = W2[t], others = T.filter(u => u !== t && CONF[u] === conf);
  const feas = Eset => { const capOf = u => CONF[u] !== conf || Eset.has(u) ? 1e9 : th - W2[u]; if (others.some(u => capOf(u) < 0)) return false; const idx = {}; let n = 2 + G.length; const E = [];
    G.forEach(([h, a], i) => { E.push([0, 2 + i, 2]); for (const u of [h, a]) { if (!(u in idx)) { idx[u] = n++; E.push([idx[u], 1, capOf(u)]) } E.push([2 + i, idx[u], 2]) } }); return maxflow(n, E, 0, 1) >= 2 * G.length };
  const riv = others.filter(u => DIV[u] === DIV[t]);
  if (mode !== "wild" && feas(new Set(others.filter(u => DIV[u] !== DIV[t])))) return true;   // wins the division
  if (mode === "div") return false;
  const byDiv = {}; for (const u of others) (byDiv[DIV[u]] = byDiv[DIV[u]] || []).push(u); const divs = Object.keys(byDiv);
  const forced = u => W2[u] > th;
  const subsets = (L, k) => { const out = []; const go = (i, cur) => { if (cur.length === k) { out.push([...cur]); return } for (let j = i; j < L.length; j++) { cur.push(L[j]); go(j + 1, cur); cur.pop() } }; go(0, []); return out };
  const pick = (i, left) => { if (i === divs.length) return [[]]; const L = byDiv[divs[i]], f = L.filter(forced), out = [];
    for (let e = 0; e <= left; e++) { const k = Math.min(L.length, 1 + e); if (f.length > k) continue; const free = L.filter(u => !forced(u)); for (const S of subsets(free, k - f.length)) for (const rest of pick(i + 1, left - e)) out.push([...f, ...S, ...rest]); if (k === L.length) break } return out };
  for (const Es of pick(0, nWC - 1)) if (feas(new Set(Es))) return true;
  return false }

// settled(t, kind, fixed results, open games): true if the goal holds (kind x/y/z) — or t is out (kind e) — every way the open games go.
// budget: leaves to try before giving up (returns null = couldn't settle it in time)
export function settled(t, kind, fixed, open, nSeed, budget = 2e5, opt = {}) {
  const conf = CONF[t], nWC = nSeed - 4, W = {}, L = {}; for (const u of T) { W[u] = 0; L[u] = 0 }
  for (const { h, a, r } of fixed) { W[h] += r; W[a] += 1 - r } for (const [h, a] of open) { L[h]++; L[a]++ }
  let want = kind === "e" ? S => inGoal(t, "x", S) : S => !inGoal(t, kind, S);   // what a counterexample looks like
  // a division-only question: only games with a club of t's division in them can change it
  let divOnly = kind === "y"; if (kind === "e" && !canGetIn(t, W, open, nSeed, "wild")) { divOnly = true; want = S => S.win.includes(t) }
  // games that can't matter: both clubs (or the only club of this conference) can never reach t's wins
  const behind = u => CONF[u] !== conf || W[u] + L[u] < W[t];
  /* Dec 24 (the Data Checker): or, for in and out, when both are already sure to finish above him: however their game goes, each stays ahead of him. Houston, the Jets and Las Vegas ran out of room without it */
  const sure = u => behind(u) || (kind === "e" || kind === "x") && CONF[u] === conf && W[u] > W[t] + L[t];
  const live = open.filter(([h, a]) => divOnly ? (DIV[h] === DIV[t] || DIV[a] === DIV[t]) : !(sure(h) && sure(a)) && (CONF[h] === conf || CONF[a] === conf)), dead = open.filter(x => !live.includes(x));
  const deadRes = dead.map(([h, a]) => ({ h, a, r: .5, d: 1 }));
  // order: the ones touching t first, then the rest; outcomes tried bad-for-t first
  live.sort((p, q) => ((q[0] === t || q[1] === t) - (p[0] === t || p[1] === t)));
  const res = [...fixed, ...deadRes], n = live.length; let leaves = 0;
  // first a quick random look for a counterexample, leaning the way that helps find one (most questions are open, and this finds it fast)
  { let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let s = 0; s < (opt.tries ?? 300); s++) { const p = .55 + .45 * (s % 10) / 9, R = [...res];
      for (const [h, a] of live) { const goodH = kind === "e" ? (h === t ? 1 : a === t ? 0 : (W[h] > W[a] ? 0 : 1)) : (h === t ? 0 : a === t ? 1 : (W[h] >= W[a] ? 1 : 0)); const x = rnd();
        R.push({ h, a, r: x < .01 ? .5 : x < p ? goodH : 1 - goodH }) }
      if (anyWay(conf, R, nWC, want)) return false } }
  /* then structured looks (Dec 3 — ties at the cut): clubs level with t are separated by the tiebreakers, so a counterexample usually needs a rival's
     wins to come from outside the conference and its losses inside it (or the reverse). Each look fixes t's own games the bad way, plays every
     rival-vs-outsider game one way for the whole look, and every rival-vs-rival game at random. Anything found is a real completion checked with
     the full tiebreakers (anyWay), so these looks can only settle more questions, never a wrong one. */
  { let seed = 987654; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, isR = u => CONF[u] === conf && u !== t;
    for (let s = 0; s < (opt.tries2 ?? 600); s++) { const mode = s % 4, R = [...res];
      for (const [h, a] of live) { let r;
        if (h === t || a === t) r = kind === "e" ? (h === t ? 1 : 0) : (h === t ? 0 : 1);
        else if (isR(h) !== isR(a)) { const rivalWins = mode === 0 || (mode === 2 && rnd() < .7) || (mode === 3 && rnd() < .3); r = isR(h) ? (rivalWins ? 1 : 0) : (rivalWins ? 0 : 1) }
        else { const x = rnd(); r = x < .02 ? .5 : x < .51 ? 1 : 0 }
        R.push({ h, a, r }) }
      if (anyWay(conf, R, nWC, want)) return false } }
  let nodes = 0; const used = new Uint8Array(n);
  // which game next: t's own first, then the one whose clubs are closest to the line (a club that must win out to matter decides fast)
  const slack = u => CONF[u] !== conf ? 99 : kind === "e" ? Math.abs(W[u] - (W[t] + L[t])) : W[u] + L[u] - W[t];
  const pick = () => { let bi = -1, bv = 1e9; for (let k = 0; k < n; k++) { if (used[k]) continue; const [h, a] = live[k]; const v = h === t || a === t ? -1 : Math.min(slack(h), slack(a)); if (v < bv) { bv = v; bi = k } } return bi };
  const rec = depth => { if (++nodes > budget) throw "budget";
    if (kind === "e" ? winsOnlyOut(t, "x", W, L, nSeed) : winsOnly(t, kind, W, L, nSeed)) return false;   // no counterexample down here
    if (depth < (opt.flowDepth ?? 6)) { const rest = live.filter((_, k) => !used[k]); if (kind === "e" ? !canGetIn(t, W, rest, nSeed, divOnly ? "div" : "both") : kind === "x" && !canPushOut(t, W, rest, nSeed)) return false }
    if (depth === n) { leaves++; return anyWay(conf, res, nWC, want) }
    const i = pick(), [h, a] = live[i]; used[i] = 1;
    const out = u => CONF[u] !== conf || W[u] + L[u] < W[t];
    const opts = out(h) && out(a) && !divOnly ? [.5] : (() => { const good = kind === "e" ? (h === t ? 1 : a === t ? 0 : (W[h] > W[a] ? 0 : 1)) : (h === t ? 0 : a === t ? 1 : (W[h] >= W[a] ? 1 : 0)); return [good, 1 - good, .5] })();
    let found = false;
    for (const r of opts) { W[h] += r; W[a] += 1 - r; L[h]--; L[a]--; res.push({ h, a, r });
      found = rec(depth + 1); res.pop(); W[h] -= r; W[a] -= 1 - r; L[h]++; L[a]++; if (found) break }
    used[i] = 0; return found };
  try { return !rec(0) } catch (e) { if (e === "budget") return null; throw e } }

// the week's lines: for each team and goal not yet settled, the smallest sets (1 or 2) of this week's results that settle it
export function weekLines(fixed, wk, future, nSeed, opt = {}) {
  // a set of this week's results settles it when, with them in, it holds every way the rest of this week and the season go
  const out = [], all = [...wk, ...future], B = opt.budget;
  /* (Dec 1, 10:2x pm; wired Dec 3) a search that runs out of its budget gets bigger ones (opt.esc), one after another, until opt.deadline: the misses
     against the league's lists were proofs that needed more room (2024 wk 16: Baltimore and the Chargers settle at about a million positions) */
  /* elimination searches get only the first, smaller step: the league's lists are clinching lines, so the time goes to those */
  const sett = (t, kind, fx, op) => { let v = settled(t, kind, fx, op, nSeed, B); for (const b of kind === "e" ? (opt.esc || []).slice(0, 1) : opt.esc || []) { if (v !== null || !(Date.now() < (opt.deadline || 0))) break; v = settled(t, kind, fx, op, nSeed, b) } return v };
  const W = {}; for (const u of T) W[u] = 0; for (const { h, a, r } of fixed) { W[h] += r; W[a] += 1 - r }
  /* (Dec 4 — the owner, 9:37 am: "clinching should be known when it happens") every already-settled question is asked first, for every club,
     and one that runs out gets the bigger searches (opt.escNow) every week, before any time goes to the "clinches with" lines */
  const NOW = {}, settNow = (t, kind) => { let v = settled(t, kind, fixed, all, nSeed, B); for (const b of opt.escNow || []) { if (v !== null || !(Date.now() < (opt.deadline || 0))) break; v = settled(t, kind, fixed, all, nSeed, b) } return v };
  /* (Dec 6 — the owner, 6:59 pm, on the Chargers going out with no "eliminated with …" line that week: "yeah that's an interesting leave out"):
     "is it settled already?" could run out of room (the Chargers on Dec 4: still open after a million positions), and a team whose answer
     was open got no lines at all. Before giving up, split on this week's games one at a time: if one result of a game leaves it open the
     other way (a counterexample exists there), it isn't settled now; if both results of one game settle it, it's settled now. Each branch
     is a smaller search, and both answers are exact. Within the run's time cap (opt.deadline), so the daily quick run stays at its 10 minutes. */
  const split = (t, kind) => { for (const g of wk) { if (!(Date.now() < (opt.deadline || 0))) return null; const rest = [...wk.filter(x => x !== g), ...future]; let both = true;
      for (const w of g) { const v = settled(t, kind, [...fixed, { h: g[0], a: g[1], r: w === g[0] ? 1 : 0 }], rest, nSeed, B); if (v === false) return false; if (v !== true) both = false }
      if (both) return true } return null };
  const settNow2 = (t, kind) => { const v = settNow(t, kind); return v === null ? split(t, kind) : v };
  for (const t of T) { NOW[t + "e"] = settNow2(t, "e"); if (NOW[t + "e"]) continue; for (const kind of ["z", "y", "x"]) NOW[t + kind] = kind === "x" && NOW[t + "y"] || kind !== "z" && NOW[t + "z"] ? true : settNow2(t, kind) }
  const elim = {}; for (const t of T) elim[t] = NOW[t + "e"];
  for (const t of T) for (const kind of ["z", "y", "x", "e"]) {
    if (kind !== "e" && elim[t]) continue;
    const doneK = k => out.some(o => o.t === t && o.kind === k && o.done);
    const now = kind === "e" ? elim[t] : (kind === "x" && doneK("y")) || (kind !== "z" && doneK("z")) ? true : NOW[t + kind]; if (now === null) { out.push({ t, kind, unk: "now" }); continue } if (now) { out.push({ t, kind, done: true }); continue }
    const lit = (g, win) => ({ h: g[0], a: g[1], r: win === g[0] ? 1 : 0 }), others = S => wk.filter(g => !S.some(([x]) => x === g));
    let unk = 0; const suff = S => { const v = sett(t, kind, [...fixed, ...S.map(([g, w]) => lit(g, w))], [...others(S), ...future]); if (v === null) unk++; return v === true };
    // candidate results: both ways of every game with t or a club of t's conference in it
    const cf = u => CONF[u] === CONF[t], rel = wk.filter(([h, a]) => cf(h) || cf(a));
    const L1 = []; for (const g of rel) for (const w of g) L1.push([g, w]);
    const singles = L1.filter(x => suff([x]));
    const cand = L1.filter(([g]) => !singles.some(([g2]) => g2 === g));
    const pairs = []; for (let p = 0; p < cand.length; p++) for (let q = p + 1; q < cand.length; q++) if (cand[p][0] !== cand[q][0] && suff([cand[p], cand[q]])) pairs.push([cand[p], cand[q]]);
    const sets = [...singles.map(x => [x]), ...pairs];
    // longer ones (top seed, late divisions): start from a week that goes all t's way and drop results while it still holds
    for (const tWins of [true, false]) for (const hiLoses of [true, false]) {
      // a rival in t's race (could still catch t, not sure to finish ahead) is the one who should lose; two rivals: try either way
      const Lft = {}; for (const u of T) Lft[u] = 0; for (const [h, a] of all) { Lft[h]++; Lft[a]++ }
      const rival = u => cf(u) && u !== t && W[u] + Lft[u] >= W[t] && W[u] <= W[t] + Lft[t] && (kind !== "y" || DIV[u] === DIV[t]);
      const best = rel.map(g => { const [h, a] = g; if (h === t || a === t) { const tw = kind === "e" ? !tWins : tWins; return [g, tw ? t : (h === t ? a : h)] }
        const rh = rival(h), ra = rival(a), hiH = W[h] >= W[a]; let loser = rh && !ra ? h : ra && !rh ? a : (hiH === hiLoses ? h : a); if (kind === "e") loser = loser === h ? a : h; return [g, loser === h ? a : h] });
      if (!suff(best)) continue; let S = [...best];
      if (sets.some(Q => Q.every(([g, w]) => best.some(([g2, w2]) => g2 === g && w2 === w)))) continue;   // already covered by a shorter set
      for (const x of [...best].reverse()) { const S2 = S.filter(y => y !== x); if (suff(S2)) S = S2 }
      const key = Q => Q.map(([g, w]) => g.join('-') + '>' + w).sort().join(' '); if (S.length <= (opt.maxSet || 6) && !sets.some(Q => key(Q) === key(S))) sets.push(S) }
    /* a result we couldn't settle in time: the line might be missing a way. With nothing proven, say nothing; with ways proven, show them,
       marked part (the owner, 12:09 am Dec 7, on "show the ways it has proved, even when some checks didn't finish?": "yes") */
    if (unk && !sets.length) { out.push({ t, kind, unk: "lines" }); continue }
    if (sets.length) out.push({ t, kind, sets: sets.map(S => S.map(([g, w]) => ({ g, win: w }))), ...(unk ? { part: 1, unk: "part" } : {}) }) }
  // a playoff-spot line that says the same as the division line adds nothing (the league lists the division only)
  const kk = o => o.sets ? o.sets.map(S => S.map(({ g, win }) => g.join('-') + '>' + win).sort().join(' ')).sort().join(' | ') : null;
  const same = (o, k) => o.sets && out.some(p => p.t === o.t && p.kind === k && kk(p) === kk(o));
  return out.filter(o => !((o.kind === "x" && (same(o, "y") || same(o, "z"))) || (o.kind === "y" && same(o, "z")))) }
export function sentence(t, kind, sets) { const verb = { z: "clinches the top seed", y: "clinches the division", x: "clinches a playoff spot", e: "is eliminated" }[kind];
  const lit = ({ g, win }) => { const lose = win === g[0] ? g[1] : g[0]; if (kind === "e") return win === t ? null : lose === t ? "a loss" : `a ${win} win`; return win === t ? "a win" : lose === t ? null : `a ${lose} loss` };
  const parts = sets.map(S => S.map(lit)).filter(S => S.every(Boolean)).map(S => S.join(" and ")); return parts.length ? `${t} ${verb} with ${parts.join(", or ")}` : null }


const SCHED = "https://github.com/nflverse/nflverse-data/releases/download/schedules/games.csv";
// the state before the first week with games left: results so far, this week's games, the rest
export function stateFromRows(S, season, today = null) { const h = S[0], c = k => h.indexOf(k), fixed = [], left = [];
  for (let i = 1; i < S.length; i++) { const x = S[i]; if (+x[c("season")] !== season || x[c("game_type")] !== "REG") continue;
    const hm = ALIAS[x[c("home_team")]] || x[c("home_team")], aw = ALIAS[x[c("away_team")]] || x[c("away_team")], hs = x[c("home_score")], as = x[c("away_score")];
    if (hs !== "" && hs != null) fixed.push({ h: hm, a: aw, r: +hs > +as ? 1 : +hs < +as ? 0 : .5 }); else left.push([hm, aw, +x[c("week")]]) }
  if (!left.length) return null; const week = Math.min(...left.map(x => x[2]));
  const day = c("gameday"), stale = day < 0 || !today ? 0 : S.slice(1).filter(x => +x[c("season")] === season && x[c("game_type")] === "REG" && +x[c("week")] === week && (x[c("home_score")] === "" || x[c("home_score")] == null) && x[day] && x[day] < today).length;
  return { stale, fixed, wk: left.filter(x => x[2] === week).map(([h, a]) => [h, a]), future: left.filter(x => x[2] !== week).map(([h, a]) => [h, a]), week, nSeed: season >= 2020 ? 7 : 6 } }
/* (Dec 4 — the owner, 10:39 am: "we cant just work it out every tuesday on our own and then share the worked out one?"; his pick ~10:49 am)
   full: the Tuesday run — every question gets the bigger searches, no 10-minute cap (minutes = fullMinutes). prev: the pack as it stands; on the
   other days a pack already worked out for this week is kept (returns { keep: true }), and only a missing one is made, the quick way. A full run
   whose schedule file is behind (a game of this week already played but no score yet) is done the quick way and left for the next run.
   redo: asked for by name (CLINCH=full), so it's worked out again even when this week's was already full (Dec 24: a rule was fixed on a Thursday, and the asked run kept Tuesday's answer) */
/* keep what is on file for this week? full: this run may take the long way; redo: asked for by name */
export const keepClinch = ({ prev, season, week, full, redo }) => !!prev && prev.season === season && prev.week === week && !(redo && full) && (!!prev.full || !full);
export async function buildNflClinch({ season, text = null, budget = 20000, esc = [2e5, 1e6], minutes = 10, escFrom = 15, fromWeek = 10, log = console.log, full = false, fullMinutes = 90, prev = null, redo = false, today = new Date().toISOString().slice(0, 10) } = {}) {
  const t0 = Date.now(), S = csvRows(text || await fetch(SCHED, { redirect: "follow" }).then(r => { if (!r.ok) throw new Error("games.csv: " + r.status); return r.text() }));
  const st = stateFromRows(S, season, today); if (!st) return { v: 1, at: Date.now(), season, week: null, done: {}, lines: [], open: 0, why: "season over" };
  if (st.week < fromWeek) return { v: 1, at: Date.now(), season, week: st.week, done: {}, lines: [], open: 0, why: "too early" };
  if (st.stale && full) { full = false; log(`clinching: the schedule file is behind (${st.stale} game(s) of week ${st.week} played without a score) — the quick way for now`) }
  if (keepClinch({ prev, season, week: st.week, full, redo })) return { keep: true, week: st.week, now: standingsNow(st.fixed, st.nSeed) };
  /* the bigger searches only from week 15, when lines start to exist (the owner's pick, Dec 3 ~9:2x pm: "Late season only"), capped at 10 minutes */
  const L = weekLines(st.fixed, st.wk, st.future, st.nSeed, full ? { budget, esc, escNow: esc, deadline: t0 + fullMinutes * 6e4 } : { budget, esc: st.week >= escFrom ? esc : [], escNow: [], deadline: t0 + minutes * 6e4 }), done = {};
  for (const o of L) if (o.done) done[o.t] = (done[o.t] || "") + o.kind;
  const lines = L.filter(o => o.sets).map(o => [o.t, o.kind, o.sets.map(S => S.map(({ g, win }) => [g[0], g[1], win])), ...(o.part ? [1] : [])]);   // [3] = 1: there may be more ways
  log(`clinching: ${season} week ${st.week}${full ? " (the full run)" : ""} · ${lines.length} lines · ${Object.keys(done).length} teams settled · ${L.filter(o => o.unk).length} left open · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  return { v: 1, at: Date.now(), season, week: st.week, done, lines, open: L.filter(o => o.unk).length, full: !!full, now: standingsNow(st.fixed, st.nSeed) } }
