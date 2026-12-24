/* The day each defense tag starts (Dec 23, 2026: the owner's yes to DC-2, "Did the tag hold?"). The site works the tags out fresh each time and never kept when one began, so nothing could say how
   top men have done against a defense since it was tagged. From now on every run that writes the tags' numbers also writes who has each tag:
     p<Y>_nfl-tagdays (job/nfl.mjs, after the hunt pack) and p<Y>_cfb-tagdays (job/findings.mjs, after the college findings), both
     { v: 1, first: the first day saved, at, day, t: { tag: { team: [{ a: day it started, w: the week its numbers run through, v: value, n: games, r: rank or null,
       from: 1 = already on when saving began, s: the season the tag's numbers come from, z: day it ended, zw }] } } }
   Forward only: a start is never moved, a tag that comes back opens a new row, and a run with too few teams changes nothing.
   The NFL rule is the page's own (public/index.html huntDtTags and what it calls), moved here unchanged; tests/tagdays.mjs holds the two together. */
export const NFL_TAGS = ["rb", "te", "wr", "ay", "ru", "sk"], COL_TAGS = ["qb_killer", "wr_killer", "te_killer", "rb_killer", "rb_rec_killer", "run_stuffer", "sack_defense", "pick_defense"];
const UP = { sk: 1 }, BAR2 = 46 * .1 / 1341;
const lg = z => { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, .1208650973866179e-2, -.5395239384953e-5]; let y = z, t = z + 5.5; t -= (z + .5) * Math.log(t); let s = 1.000000000190015; for (const k of c) s += k / ++y; return -t + Math.log(2.5066282746310005 * s / z) };
function cf(x, a, b) { const E = 3e-14, F = 1e-300, qab = a + b, qap = a + 1, qam = a - 1; let c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < F) d = F; d = 1 / d; let h = d;
  for (let m = 1; m <= 300; m++) { const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < F) d = F; c = 1 + aa / c; if (Math.abs(c) < F) c = F; d = 1 / d; h *= d * c;
    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < F) d = F; c = 1 + aa / c; if (Math.abs(c) < F) c = F; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < E) break } return h }
const ib = (x, a, b) => { if (x <= 0) return 0; if (x >= 1) return 1; const bt = Math.exp(lg(a + b) - lg(a) - lg(b) + a * Math.log(x) + b * Math.log(1 - x)); return x < (a + 1) / (a + b + 2) ? bt * cf(x, a, b) / a : 1 - bt * cf(1 - x, b, a) / b };
const p2 = (t, df) => df > 0 && isFinite(t) ? ib(df / (df + t * t), df / 2, .5) : NaN, p1 = (t, df) => { const p = p2(t, df); return isNaN(p) ? NaN : t > 0 ? p / 2 : 1 - p / 2 };
const rp = (r, k) => k > 3 && isFinite(r) ? p1(r * Math.sqrt((k - 2) / Math.max(1e-9, 1 - r * r)), k - 2) : NaN, mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const corr = (a, b) => { const n = a.length; if (n < 3) return NaN; const ma = mean(a), mb = mean(b); let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y } return saa && sbb ? sab / Math.sqrt(saa * sbb) : NaN };
function yoy(R, bar, hold, ok = () => true) { const by = {}; for (const x of R) by[x.key + "|" + x.s] = x; const P = []; for (const x of R) { const y = by[x.key + "|" + (x.s + 1)]; if (y && ok(x, y)) P.push([x, y]) }
  const r = corr(P.map(p => p[0].v), P.map(p => p[1].v)), k = P.length, mx = Math.max(0, ...R.map(x => x.s)), H = P.filter(p => p[1].s > mx - hold), rh = corr(H.map(p => p[0].v), H.map(p => p[1].v)), p = rp(r, k); return { r, k, p, pass: p < bar && rh > 0 && rp(rh, H.length) < .1 } }
/* each team-season's head coach: the one with the most regular-season games played; now = the one on its latest game listed */
function coaches(G) { const C = {}; for (const g of G) { if (g.type !== "REG" || g.homeScore == null) continue; for (const [t, c] of [[g.home, g.homeCoach], [g.away, g.awayCoach]]) { if (!c) continue; const k = g.season + "|" + t, m = C[k] = C[k] || {}; m[c] = (m[c] || 0) + 1 } }
  const out = {}; for (const k in C) out[k] = Object.entries(C[k]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0]; return out }
const coachNow = (G, t, s) => { let c = null, w = -1; for (const g of G) { if (g.season !== s) continue; if (g.home === t && g.week > w) { c = g.homeCoach; w = g.week } if (g.away === t && g.week > w) { c = g.awayCoach; w = g.week } } return c };
function season(H, s, k) { const D = H && H.s && H.s[s] && H.s[s].dt; if (!D) return []; const i = 3 * (H.dtCols || ["rb", "te", "ay", "ru"]).indexOf(k), L = []; if (i < 0) return L;
  for (const t in D) { const r = D[t]; if (!r || r[i] == null || r[i + 1] < 6) continue; L.push({ t, v: r[i] / 100, n: r[i + 1], sd: r[i + 2] == null ? null : r[i + 2] / 100 }) }
  L.sort((a, b) => UP[k] ? b.v - a.v : a.v - b.v); L.forEach((x, j) => { x.rk = j + 1; x.of = L.length; x.k = k }); return L }
const passes = x => { if (!x || x.sd == null || !(x.sd > 0) || x.n < 6) return false; const p = p2(x.v / (x.sd / Math.sqrt(x.n)), x.n - 1); return (UP[x.k] ? x.v > 0 : x.v < 0) && x.rk <= Math.ceil(x.of / 5) && p < .05 };
/* who has each NFL tag now → { tag: { team: { v, n, r, s } } }, or null when this season isn't all there */
export function nflTags(H, G, S) { const D = H && H.s && H.s[S] && H.s[S].dt; if (!D || Object.keys(D).length < 32) return null; const M = coaches(G), ss = Object.keys(H.s).map(Number), out = {};
  for (const k of NFL_TAGS) { out[k] = {}; const R = []; for (const s of ss) for (const x of season(H, s, k)) R.push({ key: x.t, s, v: x.v, coach: M[s + "|" + x.t] || null });
    if (!yoy(R, BAR2, 5).pass) continue; const nw = yoy(R, 1, 5, (a, b) => a.coach && b.coach && a.coach !== b.coach), resets = !(nw.p < .05 && nw.r > 0), A = season(H, S, k), B = season(H, S - 1, k);
    for (const t in D) { const a = A.find(x => x.t === t), b = B.find(x => x.t === t), cN = M[S + "|" + t] || coachNow(G, t, S), cL = M[(S - 1) + "|" + t], same = !!(cN && cN === cL); let g = 0; for (let i = 1; i < D[t].length; i += 3) if (D[t][i] > g) g = D[t][i];
      const x = passes(a) ? [a, S] : g < 6 && passes(b) && (same || !resets) ? [b, S - 1] : null; if (x) out[k][t] = { v: Math.round(x[0].v * 100) / 100, n: x[0].n, r: x[0].rk, s: x[1] } } }
  return out }
/* the college ones, from the findings: the page's colDefRows (this season's row, or last season's while there's none) */
export function colTags(F, S) { const D = F && F.defense; if (!D) return null; const out = {}; let seen = 0;
  for (const k of COL_TAGS) { const d = D[k]; if (!d || !d.t || k === "rb_rec_killer") continue;   /* backs' catches is a rank only (Dec 23) */ out[k] = {}; const live = !!(d.family && d.family.passes), on = r => !!(r && live && r[6] && r[4] === 1);
    for (const t in d.t) { const a = d.t[t].find(r => r[0] === S), b = d.t[t].find(r => r[0] === S - 1); if (a || b) seen++; const x = on(a) ? a : !a && on(b) ? b : null; if (x) out[k][t] = { v: x[1], n: x[3], r: null, s: x[0] } } }
  return seen >= 100 ? out : null }
/* yesterday's file and who has each tag now → the new file. A tag's numbers can come from last season early on: moving to this season's keeps the same start */
export function tagDays(prev, now, day, w = null) { if (!now) return null; if (prev && !prev.t) throw new Error("the last file came back without its rows, so nothing is saved over it"); const old = prev || null, out = { v: 1, first: old ? old.first : day, at: Date.now(), day, t: {} }, log = { on: [], off: [], kept: 0 };
  for (const k of new Set([...Object.keys(old ? old.t : {}), ...Object.keys(now)])) { const O = (old && old.t[k]) || {}, N = now[k], T = out.t[k] = {}; for (const t in O) T[t] = O[t].map(r => ({ ...r }));
    if (!N) continue;   /* this tag wasn't in the run at all: leave its rows as they are */
    for (const t in N) { const L = T[t] = T[t] || [], x = L[L.length - 1]; if (x && !x.z) { log.kept++; continue } L.push({ a: day, w, ...N[t], ...(old ? {} : { from: 1 }) }); log.on.push(k + " " + t) }
    for (const t in T) { const x = T[t][T[t].length - 1]; if (x && !x.z && !N[t]) { x.z = day; x.zw = w; log.off.push(k + " " + t) } } }
  return { pack: out, log } }
export const etDay = (ms = Date.now()) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
