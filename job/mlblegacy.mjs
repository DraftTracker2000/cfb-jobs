/* Baseball's fielding and LegacyScore (Dec 24, 2026 — the owner, 8:35 am: "Yes, as pictured" and "Yes, a Fielding page"; docs/plans/baseball-pages/legacy.md has every test).
   Fielding: runs saved, from the box scores alone. The plays a man made at his spot against what the league's men made there on as many balls in play; about half of a season's difference is kept (HALF, KEEP), the part that holds up
   the next year. Where the plays say where each ball was hit (1989 on), that's read too: how often each spot turns that ball into an out, and did he; the two together say next season better than either (every spot but first). LegacyScore: his play (hitting, running, pitching, fielding; half his career, half his best seven seasons), then honors, then October. The awards are public/lab/bsb-awards.json, by hand.
   Packs: legacy (everybody with a career worth 8 wins), field (careers and best seasons at each spot), f<decade> (every season of 300 innings at a spot). */
import fs from "node:fs"; import path from "node:path"; import { NOTICE } from "./mlbtables.mjs"; import { groupOf } from "./mlbmen.mjs";
export const SPOTS = { 2: "C", 3: "1B", 4: "2B", 5: "3B", 6: "SS", 7: "LF", 8: "CF", 9: "RF" };
const RV = { 3: .75, 4: .75, 5: .8, 6: .75, 7: .84, 8: .84, 9: .84 }, KEEP = { 2: .7, 3: .5, 4: .45, 5: .7, 6: .5, 7: .6, 8: .6, 9: .6 }, HALF = .5;   /* second and short kept less (the Baseball Checker's count, Dec 24): assists there also say who was pitching and who took the throw */
const LEFT = { 3: -.10, 4: -.12, 5: .16, 6: .10, 7: -.02, 8: 0, 9: .02 };   /* how much more a spot sees when a left-hander pitches */
const POS = { C: 9, SS: 7, CF: 2.5, "2B": 3, "3B": 2, LF: -7, RF: -7, "1B": -10, DH: -15, P: 0, OF: -4 }, W1 = { BB: .69, HBP: .72, S: .89, D: 1.27, T: 1.62, HR: 2.10 };
export const HON = { mvp: 4.5, cy: 3.75, roy: .75 }, STAND = .8;
const S0 = () => new Map(), sum = (m, k, v) => m.set(k, (m.get(k) || 0) + v), obj = (m, k, f) => { let v = m.get(k); if (!v) m.set(k, v = f()); return v };

/* every man's innings (in outs), putouts, assists, errors, double plays and passed balls at each spot, by season and club, regular season */
export function readFielding(REPO, { from = 1895, to = 2100 } = {}) {
  const S = path.join(REPO, "seasons"), F = new Map();
  for (const y of fs.readdirSync(S).filter(d => /^\d{4}$/.test(d)).map(Number).filter(y => y >= from && y <= to).sort((a, b) => a - b))
    for (const f of fs.readdirSync(path.join(S, String(y))).filter(f => new RegExp(`^${y}\\.EB.$`).test(f)).sort()) { let v = "", h = "", reg = true;
      for (const l of fs.readFileSync(path.join(S, String(y), f), "latin1").split(/\r?\n/)) {
        if (l.startsWith("stat,dline")) { if (!reg) continue; const c = l.split(","), p = +c[5]; if (p < 2 || p > 9) continue; const r = obj(F, `${y}|${c[3] === "0" ? v : h}|${c[2]}|${p}`, () => [0, 0, 0, 0, 0, 0, 0]); r[0]++; for (const [i, q] of [[1, 6], [2, 7], [3, 8], [4, 9], [5, 10], [6, 12]]) r[i] += Math.max(0, parseInt(c[q], 10) || 0) }
        else if (l.startsWith("id,")) reg = true; else if (l.startsWith("info,")) { const c = l.split(","); if (c[1] === "visteam") v = c[2]; else if (c[1] === "hometeam") h = c[2]; else if (c[1] === "gametype") reg = c[2] === "regular" } } }
  return [...F].map(([k, r]) => { const [y, t, id, p] = k.split("|"); return { y: +y, t, id, p: +p, G: r[0], O: r[1], PO: r[2], A: r[3], E: r[4], DP: r[5], PB: r[6] } });
}
const tab = d => { const ix = {}; (d.c || []).forEach((c, i) => ix[c] = i); return (r, c) => Math.max(0, r[ix[c]] || 0) };

export function runsSaved(rows, T) {
  const Q = T["p2000_mlb-pit"], q = tab(Q), P = T["p2000_mlb-people"].p, LG = new Map(), bip = S0(), arm = S0(), all = S0(), tm = S0(), lg = S0(), lb = S0(), la = S0(), lall = S0();
  for (const [y, L] of Object.entries(T["p2000_mlb-teams"].y)) for (const r of L) LG.set(`${y}|${r[0]}`, `${y}|${r[2]}`);
  for (const [id, L] of Object.entries(Q.p)) for (const r of L) { const k = `${r[0]}|${r[1]}`, b = Math.max(0, q(r, "OUTS") + q(r, "H") - q(r, "HR") - q(r, "SO")); sum(bip, k, b); sum(all, k, b); if (P[id] && P[id][6] === "L") sum(arm, k, b) }
  const F = rows.filter(r => LG.has(`${r.y}|${r.t}`)), add = (o, r) => { for (const c of ["O", "PO", "A", "E", "DP", "PB"]) o[c] = (o[c] || 0) + r[c]; return o }, zero = () => ({ O: 0, PO: 0, A: 0, E: 0, DP: 0, PB: 0 }), X9 = () => Object.fromEntries(Object.keys(SPOTS).map(p => [p, zero()]));
  for (const r of F) add(obj(tm, `${r.y}|${r.t}`, X9)[r.p], r);
  for (const [k, X] of tm) { const l = LG.get(k); sum(lb, l, bip.get(k) || 0); sum(la, l, arm.get(k) || 0); sum(lall, l, all.get(k) || 0); const Z = obj(lg, l, X9); for (const p in X) add(Z[p], X[p]) }
  const ground = (X, skip) => { let i = 0, o = 0; for (const p of [3, 4, 5, 6]) if (p !== skip) i += X[p].A; for (const p of [7, 8, 9]) if (p !== skip) o += X[p].PO; return i / Math.max(1, i + o) };
  for (const r of F) { const k = `${r.y}|${r.t}`, l = LG.get(k), X = tm.get(k), Z = lg.get(l), L = Z[r.p], p = r.p, o = r.O; r.R = 0; if (!L.O || !lb.get(l)) continue; let v;
    if (p === 2) v = .35 * (r.A - L.A / L.O * o) * .8 - .27 * (r.PB - L.PB / L.O * o) - .4 * (r.E - L.E / L.O * o);
    else { const gx = ground(X, p), gl = ground(Z, p), f = gl > 0 && gl < 1 ? p >= 7 ? (1 - gx) / (1 - gl) : gx / gl : 1, lh = (arm.get(k) || 0) / Math.max(1, all.get(k) || 0) - (la.get(l) || 0) / Math.max(1, lall.get(l) || 0);
      const m = p >= 7 ? "PO" : "A", exp = L[m] / lb.get(l) * (bip.get(k) || 0) * (o / (X[p].O || 1)) * f ** .6 * (1 + LEFT[p] * lh); v = RV[p] * (r[m] - exp);
      if (p >= 7) v += .45 * (r.A - L.A / L.O * o); if (p === 4 || p === 6) v += .2 * (r.DP - L.DP / L.O * o); if (p === 3) v += .045 * (r.PO - L.PO / L.O * o); v -= .15 * (r.E - L.E / L.O * o) }
    r.R = v * KEEP[p] * HALF }
  return F;
}

/* every ball put in play and where it went, 1989 on: how often each spot makes that ball an out, and did he. Runs by man, spot and season, the league even at each spot */
export function readZones(REPO, { from = 1989, to = 2100 } = {}) {
  const S = path.join(REPO, "seasons"), out = new Map();
  for (const y of fs.readdirSync(S).filter(d => /^\d{4}$/.test(d)).map(Number).filter(y => y >= Math.max(1989, from) && y <= to)) { const A = []; let bip = 0;
    for (const f of fs.readdirSync(path.join(S, String(y))).filter(f => new RegExp(`^${y}[A-Z\\d]{3}\\.EV[ANF]$`).test(f)).sort()) { let at = [{}, {}], reg = true;
      for (const l of fs.readFileSync(path.join(S, String(y), f), "latin1").split(/\r?\n/)) {
        if (l.startsWith("play,")) { if (!reg) continue; const q = l.split(","), d = 1 - +q[2], bas = q.slice(6).join(",").split(".")[0].split("/"), main = bas[0]; let o = 0, hit = 0, err = 0, m;
          if (/^(K|W|I|HP|NP|SB|CS|PO|WP|PB|BK|DI|DGR|OA|C|H|FLE)/.test(main)) continue; if (/^[SDT](\d|$|GR)/.test(main)) hit = 1; else if ((m = /^\d*E(\d)/.exec(main))) err = +m[1]; else if (/^FC/.test(main)) o = +main[2] || 0; else if ((m = /^(\d)/.exec(main))) o = +m[1]; else continue;
          bip++; const z = bas.slice(1).map(x => /^(BG|BP|BL|G|L|F|P)(\d[\dMSDLFX]*)/.exec(x.replace(/[+-]/g, ""))).find(Boolean); if (z && !z[2].includes("F")) A.push([z[0], o, hit, err, at[d]]) }
        else if (l.startsWith("start,") || l.startsWith("sub,")) { const q = l.split(","), n = q.length, t = +q[n - 3]; at[t] = { ...at[t], [+q[n - 1]]: q[1] } } else if (l.startsWith("id,")) { at = [{}, {}]; reg = true } else if (l.startsWith("info,gametype")) reg = l.includes("regular") } }
    if (A.length < bip * .75) continue;   /* a season that mostly doesn't say where the ball went goes by its box scores alone */
    const Z = new Map(); for (const [z, o] of A) { const c = obj(Z, z, () => Array(10).fill(0)); c[0]++; if (o) c[o]++ }
    const V = new Map(), n9 = {}, t9 = {}; for (const [z, o, hit, err, at] of A) { const c = Z.get(z); if (c[0] < 25) continue; let all = 0; for (let p = 1; p <= 9; p++) all += c[p] / c[0];
      for (let p = 4; p <= 9; p++) { const pp = c[p] / c[0], id = at[p]; if (!id || (pp < .005 && o !== p)) continue; let v; if (o === p) v = 1 - all; else if (hit) v = -pp; else if (err === p) v = -Math.max(all, .5); else continue; v *= p >= 7 ? .84 : .76; const e = obj(V, `${id}|${p}`, () => [0, 0]); e[0] += v; e[1] += pp; t9[p] = (t9[p] || 0) + v; n9[p] = (n9[p] || 0) + pp } }
    for (const [k, [v, n]] of V) { const p = k.split("|")[1]; out.set(`${k}|${y}`, v - t9[p] / n9[p] * n) } }
  return out;
}
/* the two together, then held to the spread of the box scores alone, one multiplier a spot (full seasons, 2020 left out), so that a season then and a season now can stand side by side */
export const spread = L => { const m = L.reduce((a, b) => a + b, 0) / (L.length || 1); return Math.sqrt(L.reduce((a, b) => a + (b - m) ** 2, 0) / (L.length || 1)) };
export function blend(F, Z) {
  const O = S0(), has = new Set([...Z.keys()].map(k => +k.split("|")[2])), W = F.filter(r => r.p >= 4 && has.has(r.y)), M = S0(), by = {}; for (const r of W) sum(O, `${r.id}|${r.p}|${r.y}`, r.O);
  for (const r of W) { const k = `${r.id}|${r.p}|${r.y}`, o = obj(M, k, () => ({ p: r.p, y: r.y, O: 0, a: 0, b: 0 })); r.box = r.R; r.R = .5 * r.R + .5 * (Z.get(k) || 0) * r.O / (O.get(k) || 1); o.O += r.O; o.a += r.box; o.b += r.R }
  for (const o of M.values()) if (o.O >= 2700 && o.y !== 2020) (by[o.p] ??= []).push(o); const x = {}; for (const p in by) x[p] = by[p].length >= 30 ? spread(by[p].map(o => o.a)) / (spread(by[p].map(o => o.b)) || 1) : 1;
  for (const r of W) r.R *= x[r.p] ?? 1; return { n: W.length, x } }

export function legacy(T, F, { ballpark, oct, awards }) {
  const P = T["p2000_mlb-people"].p, B = T["p2000_mlb-bat"], Q = T["p2000_mlb-pit"], PO = T["p2000_mlb-post"], b = tab(B), q = tab(Q), pb = tab({ c: PO.cb }), pp = tab({ c: PO.cp }), ps = B.c.indexOf("pos"), pps = PO.cb.indexOf("pos"), thru = T["p2000_mlb-teams"].thru;
  const pf = new Map(); for (const r of ballpark.r) { const L = r[16]; L.forEach(([y, t], i) => { const W = L.slice(Math.max(0, i - 2), i + 3).map(x => x[2]).filter(Boolean); pf.set(`${y}|${t}`, W.length ? (1 + W.reduce((a, c) => a + c, 0) / W.length / 100) / 2 : 1) }) }
  const won = v => W1.BB * v.BB + W1.HBP * v.HBP + W1.S * (v.H - v["2B"] - v["3B"] - v.HR) + W1.D * v["2B"] + W1.T * v["3B"] + W1.HR * v.HR, K = ["PA", "AB", "H", "2B", "3B", "HR", "BB", "HBP", "R", "SB", "CS"], KP = ["R", "OUTS", "H", "HR", "BB", "HBP", "SO"];
  const pit = new Set(Object.entries(Q.p).filter(([id, L]) => L.reduce((s, r) => s + q(r, "OUTS"), 0) / 1.4 >= (B.p[id] || []).reduce((s, r) => s + b(r, "PA"), 0)).map(x => x[0]));
  const z = ks => () => Object.fromEntries(ks.map(k => [k, 0])), lg = S0(), lp = S0(), tm = S0(), load = S0(), games = {}, bipOf = (r, g) => Math.max(0, g(r, "OUTS") + g(r, "H") - g(r, "HR") - g(r, "SO"));
  for (const [id, L] of Object.entries(B.p)) if (!pit.has(id)) for (const r of L) { const o = obj(lg, `${r[0]}|${r[2]}`, z(K)); for (const k of K) o[k] += b(r, k) }
  for (const [id, L] of Object.entries(Q.p)) for (const r of L) { for (const o of [obj(lp, `${r[0]}|${r[2]}`, z([...KP, "BIP"])), obj(tm, `${r[0]}|${r[1]}`, z([...KP, "BIP"]))]) { for (const k of KP) o[k] += q(r, k); o.BIP += bipOf(r, q) } sum(obj(load, r[0], S0), id, q(r, "OUTS")) }
  for (const [y, L] of Object.entries(T["p2000_mlb-teams"].y)) games[y] = Math.max(...L.map(r => r[3] + r[4]));
  const full = y => Math.min(1.5, 162 / games[y]);   /* a short season is stretched to 162 games, but no more than half again: 2020's 60 games stay two hot months */
  /* what an ace threw: the ten heaviest loads, over nine full seasons, for a 162-game year */
  const raw = {}, ace = {}; for (const [y, m] of load) if (games[y] >= 100) raw[y] = [...m.values()].sort((a, c) => c - a).slice(0, 10).reduce((a, c) => a + c, 0) / 10 * 162 / games[y];
  for (const y of load.keys()) { const L = []; for (let i = y - 4; i <= y + 4; i++) if (raw[i]) L.push(raw[i]); ace[y] = L.length ? L.reduce((a, c) => a + c, 0) / L.length : 738 }
  const bat = (r, g, ix, l, f, rep) => { const v = {}; for (const k of K) v[k] = g(r, k); if (!v.PA || !l || !l.PA) return 0; const rpa = l.R / l.PA; let x = ((won(v) / v.PA) / (won(l) / l.PA) / f ** .5 - 1) * 1.9 * rpa * v.PA; const sb = v.SB - l.SB / l.PA * v.PA;
    x += l.CS > 50 ? .2 * sb - .42 * (v.CS - l.CS / l.PA * v.PA) : .08 * sb;
    if (rep) { const s = String(r[ix] || "").split(/\s+/).filter(t => t.includes(":")).map(t => t.split(":")), n = s.reduce((a, t) => a + +t[1], 0) || 1; x += v.PA * 20 / 600 + s.reduce((a, t) => a + (POS[t[0]] || 0) * +t[1], 0) / n * v.PA / 650 } return x / (10 * (rpa / .118) ** .7) };
  const arm = (r, g, l, t, f, y, rep) => { const o = g(r, "OUTS"); if (!o || !l || !l.OUTS) return 0; const ra = l.R / l.OUTS; let s = ra * f * o - g(r, "R"); if (t && t.BIP && l.BIP) s -= .75 * .8 * bipOf(r, g) * ((l.H - l.HR) / l.BIP - (t.H - t.HR) / t.BIP);   /* his fielders' share of the outs */
    const st = g(r, "GS") / (g(r, "G") || 1), own = -(1.4 * (g(r, "HR") - l.HR / l.OUTS * o) + .32 * (g(r, "BB") - l.BB / l.OUTS * o) - .27 * (g(r, "SO") - l.SO / l.OUTS * o)), w = Math.min(.6, Math.max(.3, l.BIP / (l.OUTS + l.H + l.BB) - .3)); s = (1 - w) * s + w * own;
    return (s + (rep ? o * ra * (.24 * st + .10 * (1 - st)) : 0)) * (rep ? (738 / ace[y]) ** .75 : 1) / (10 * (ra * 27 / 4.5) ** .7) };
  /* ONE: the same season without the ace count above, for BoardScore (his pick, Dec 31: "Take it out"). It evens out eras for a career; in one season, where men who played the same year stand side by side, a win is worth a win without it */
  const S = S0(), ONE = S0(), SB = S0(), GL = S0(), CL = S0(), put = (id, y, l, k, x) => { sum(obj(S, id, S0), y, x); sum(obj(ONE, id, S0), y, k === "p" ? x / (738 / ace[y]) ** .75 : x); sum(obj(SB, id, S0), `${y}|${l}|${k}`, x) };
  for (const id in P) { if (!pit.has(id)) for (const r of B.p[id] || []) { put(id, r[0], r[2], "b", bat(r, b, ps, lg.get(`${r[0]}|${r[2]}`), pf.get(`${r[0]}|${r[1]}`) ?? 1, true) * full(r[0])); sum(obj(CL, id, S0), r[1], b(r, "G")) }
    for (const r of Q.p[id] || []) { put(id, r[0], r[2], "p", arm(r, q, lp.get(`${r[0]}|${r[2]}`), tm.get(`${r[0]}|${r[1]}`), pf.get(`${r[0]}|${r[1]}`) ?? 1, r[0], true) * full(r[0])); if (pit.has(id)) sum(obj(CL, id, S0), r[1], q(r, "OUTS")) } }
  const fy = S0(); for (const r of F) if (!pit.has(r.id)) sum(fy, `${r.id}|${r.y}`, r.R);
  for (const [k, v] of fy) { const [id, ys] = k.split("|"), y = +ys, s = S.get(id); if (!s || !s.has(y)) continue; const l = lp.get(`${y}|AL`) || lp.get(`${y}|NL`), x = v / (10 * (l.R / l.OUTS * 27 / 4.5) ** .7) * full(y); sum(s, y, x); sum(ONE.get(id), y, x); sum(GL, id, x); let best = null; for (const [n, w] of SB.get(id)) { const a = n.split("|"); if (+a[0] === y && a[2] === "b" && (best === null || w > best[1])) best = [n, w] } if (best) sum(SB.get(id), best[0], x) }
  /* honors. In a year nobody voted, the league's best season by our own number stands in, at four fifths. Never in a year after the last one typed in: that's a year still waiting for its awards */
  const H = S0(), HL = {}, have = new Set(), last = Math.max(...awards.mvp.map(r => r[0])), hl = (id, k) => { const o = HL[id] ??= {}; o[k] = (o[k] || 0) + 1 };
  for (const k in HON) for (const [y, l, id] of awards[k]) { sum(H, id, HON[k]); hl(id, k); have.add(`${k}|${y}|${l}`) }
  const top = {}; for (const [id, m] of SB) { const a = {}; for (const [n, v] of m) { const [y, l, k] = n.split("|"); a[`mvp|${y}|${l}`] = (a[`mvp|${y}|${l}`] || 0) + v; if (k === "p") a[`cy|${y}|${l}`] = v } for (const n in a) if (!top[n] || a[n] > top[n][0]) top[n] = [a[n], id] }
  for (let y = 1895; y <= Math.min(thru, last); y++) for (const l of ["AL", "NL"]) for (const k of ["mvp", "cy"]) { const n = `${k}|${y}|${l}`; if (have.has(n) || have.has(`${k}|${y}|ML`) || !top[n]) continue; sum(H, top[n][1], HON[k] * STAND); hl(top[n][1], k + "x") }
  /* October: three times over, a full one worth the same in any year, plus one for a Series MVP */
  const og = {}; for (const r of oct.s) for (const t of [r[3], r[4]]) { const o = og[r[0]] ??= {}; o[t] = (o[t] || 0) + r[5] + r[6] + r[7] } const oy = y => og[y] ? 10 / Math.max(...Object.values(og[y])) : 1, OC = S0();
  for (const [id, L] of Object.entries(PO.b)) if (!pit.has(id)) for (const r of L) sum(OC, id, 3 * oy(r[0]) * (bat(r, pb, pps, lg.get(`${r[0]}|${r[2]}`), 1, false) + pb(r, "PA") * 20 / 600 / 10));
  for (const [id, L] of Object.entries(PO.p)) for (const r of L) { const l = lp.get(`${r[0]}|${r[2]}`); if (l) sum(OC, id, 3 * oy(r[0]) * (arm(r, pp, l, null, 1, r[0], false) + pp(r, "OUTS") * .15 * l.R / Math.max(1, l.OUTS) / 10)) }
  for (const [, , id] of awards.ws) { sum(OC, id, 1); hl(id, "ws") }
  const R = []; for (const [id, m] of S) { const v = [...m.values()].sort((a, c) => c - a), car = v.reduce((a, c) => a + Math.max(0, c), 0), pk = v.slice(0, 7).reduce((a, c) => a + c, 0); if (car < 8) continue; const ys = [...m.keys()], play = (car + pk) / 2, h = H.get(id) || 0, o = Math.max(0, OC.get(id) || 0), c = [...CL.get(id) || []].sort((a, e) => e[1] - a[1])[0];
    R.push({ id, t: c ? c[0] : "", y0: P[id][10] ? +String(P[id][7]).slice(0, 4) : Math.min(...ys), y1: Math.max(...ys), play, h, o, gl: GL.get(id) || 0, hl: HL[id] || {}, cut: P[id][10] ? 1 : 0, pit: pit.has(id) ? 1 : 0, all: play + h + o }) }
  R.sort((a, c) => c.all - a.all || (a.id < c.id ? -1 : 1)); const mx = R.length ? R[0].all : 1; for (const r of R) r.s = 100 * (Math.max(0, r.all) / mx) ** .6; R.seasons = ONE; return R;
}
/* BoardScore, a season at a time (his picks, Dec 31: "Yes, as pictured", then the scale, "New: six in the 90s"; docs/plans/baseball-boardscore): the season's worth LegacyScore adds up but for its count of what an ace threw in his day (ONE, above), with no honors and no October,
   on one scale since 1895. The best season ever is 100, about five men a year reach 90, the middle full-time man is about 64. Goes into each season's own file (y1895 ...) as bs: { id: score }, with a decimal for the order; 88.46 is kept as 88.4, so the whole number on the page is 88, never 89 */
export const BSA = .9, BSB = 3.6;
export function boardScores(S) { const f = w => Math.max(0, 1 - Math.exp(-(w + BSA) / BSB)), o = {}; let mx = 0; for (const m of S.values()) for (const w of m.values()) mx = Math.max(mx, w); for (const [id, m] of S) for (const [y, w] of m) { const v = 100 * f(w) / f(mx), q = r1(v); (o[y] ??= {})[id] = Math.round(q) === Math.round(v) ? q : r1(q - .1) } return o }
/* the same scores on every man's own file, for his page and Compare (his picks, Jan 1: "B, top and every season" and "B, the line and the chart"): bs: { year: score } */
export function ownBoard(packs) { const P = "p2000_mlb-m", files = Object.keys(packs).filter(n => /_mlb-m\d\d$/.test(n)).length, bad = [], seen = new Set(); let scores = 0; if (!files) return { files, men: 0, scores, bad };
  for (const n of Object.keys(packs)) { const m = /_mlb-y(\d{4})$/.exec(n); if (!m) continue; for (const [id, v] of Object.entries(packs[n].y[m[1]].bs || {})) { const o = packs[P + groupOf(id)], h = o && o.m[id]; if (!h) { bad.push(`${m[1]} ${id}: no file of his own`); continue } (h.bs ??= {})[m[1]] = v; seen.add(id); scores++ } } return { files, men: seen.size, scores, bad } }
/* put on the season files; everybody on a season's list has one, and one season stands at 100 */
export function putBoard(S, packs) { const B = boardScores(S), bad = []; let men = 0, top = 0, hit = 0;   /* hit: a pitcher who only batted that year has none */ for (const y in B) { const D = packs["p2000_mlb-y" + y]; if (!D) { bad.push(`${y}: no season file`); continue } const Y = D.y[y], ids = new Set([...Y.b, ...Y.p].map(r => r[0])); Y.bs = {}; for (const id of ids) { const v = B[y][id]; if (v === undefined && !Y.p.some(r => r[0] === id)) { hit++; continue } if (!(v >= 0 && v <= 100)) { bad.push(`${y} ${id}: ${v}`); continue } Y.bs[id] = v; men++; top += v === 100 } }
  for (const n of Object.keys(packs)) { const m = /_mlb-y(\d{4})$/.exec(n); if (m && !B[m[1]]) bad.push(`${m[1]}: nobody has a score`) } if (!top) bad.push("no season at 100"); const own = ownBoard(packs); if (own.scores !== men) own.bad.push(`${own.scores} scores on the men's own files, ${men} on the seasons'`); if (own.files) bad.push(...own.bad); return { men, hit, seasons: Object.keys(B).length, own: own.men, bad } }
const HK = ["mvp", "cy", "roy", "ws", "mvpx", "cyx"], r1 = x => Math.round(x * 10) / 10 || 0;
export function legacyPacks(REPO, T, { ballpark, oct, awards, from = 1895 }) {
  const F = runsSaved(readFielding(REPO, { from }), T), { n: zoned, x: held } = blend(F, readZones(REPO, { from })), L = legacy(T, F, { ballpark, oct, awards }), D = T["p2000_mlb-teams"], head = { v: 1, t: Date.now(), from: D.from, thru: D.thru, src: "Retrosheet (Chadwick Baseball Bureau's copy)", notice: NOTICE }, packs = {};
  packs["p2000_mlb-legacy"] = { ...head, c: ["id", "club", "first", "last", "score", "play", "honors", "October", "glove", "began before 1895", ...HK], r: L.map(r => [r.id, r.t, r.y0, r.y1, r1(r.s), r1(r.play), r1(r.h), r1(r.o), r1(r.gl), r.cut, ...HK.map(k => r.hl[k] || 0)]) };
  const C = ["id", "clubs", "first", "last", "G", "OUTS", "runs", "PO", "A", "E", "DP"], one = S0(), man = S0(), put = (m, k, r) => { const o = obj(m, k, () => ({ id: r.id, p: r.p, y0: r.y, y1: r.y, t: [], G: 0, O: 0, R: 0, PO: 0, A: 0, E: 0, DP: 0 })); o.y1 = Math.max(o.y1, r.y); o.y0 = Math.min(o.y0, r.y); if (!o.t.includes(r.t)) o.t.push(r.t); for (const c of ["G", "O", "R", "PO", "A", "E", "DP"]) o[c] += r[c] };
  for (const r of F) { put(one, `${r.y}|${r.id}|${r.p}`, r); put(man, `${r.id}|${r.p}`, r) }
  const row = o => [o.id, o.t.length > 3 ? [o.t[0], o.t[1], o.t[2]].join() : o.t.join(), o.y0, o.y1, o.G, o.O, r1(o.R), o.PO, o.A, o.E, o.DP], by = (a, c) => c.R - a.R || (a.id < c.id ? -1 : 1), car = {}, best = {}, low = {};
  for (const p in SPOTS) { const M = [...man.values()].filter(o => o.p === +p && o.O >= 4050).sort(by), Y = [...one.values()].filter(o => o.p === +p).sort(by); car[p] = M.slice(0, 100).map(row); low[p] = M.slice(-25).reverse().map(row); best[p] = Y.slice(0, 100).map(row) }
  packs["p2000_mlb-field"] = { ...head, spots: SPOTS, c: C, car, low, best };
  const dec = {}; for (const o of one.values()) if (o.O >= 900) ((dec[Math.floor(o.y0 / 10) * 10] ??= {})[o.p] ??= []).push(o); for (const d in dec) packs["p2000_mlb-f" + d] = { ...head, c: C, p: Object.fromEntries(Object.entries(dec[d]).map(([p, A]) => [p, A.sort(by).map(row)])) };
  return { packs, F, L, zoned, held };
}
/* nothing is written unless the innings at every spot are the club's innings, every club season, and the score's own parts add up */
export function legacyCheck({ packs, F, L }, T) {
  const Q = T["p2000_mlb-pit"], q = tab(Q), out = S0(), o9 = S0(), bad = []; let ok = 0, near = 0, thin = 0; for (const R of Object.values(Q.p)) for (const r of R) sum(out, `${r[0]}|${r[1]}`, q(r, "OUTS")); for (const r of F) { sum(o9, `${r.y}|${r.t}|${r.p}`, r.O); if (!Number.isFinite(r.R)) bad.push(`${r.id} ${r.y}: no number`) }
  for (const [k, n] of out) for (const p in SPOTS) { const x = o9.get(`${k}|${p}`) || 0; if (x === n) ok++; else if (Math.abs(x - n) <= n * .03) near++; else { thin++; if (+k.slice(0, 4) >= 1950) bad.push(`${k} ${SPOTS[p]}: ${x} outs of ${n}`) } }
  L.forEach((r, i) => { if (!(r.s >= 0 && r.s <= 100) || Math.abs(r.play + r.h + r.o - r.all) > 1e-6 || (i && r.s > L[i - 1].s)) bad.push(`${r.id}: score ${r.s}`) }); if (L.length && Math.abs(L[0].s - 100) > 1e-9) bad.push("nobody at 100");
  const f = packs["p2000_mlb-field"]; for (const p in SPOTS) if (T["p2000_mlb-teams"].thru > 1990 && f.car[p].length < 100) bad.push(`${SPOTS[p]}: ${f.car[p].length} careers`); return { ok, near, thin, bad };
}
