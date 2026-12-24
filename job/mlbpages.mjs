/* Baseball's league-wide pages (Dec 24, 2026; docs/plans/baseball-pages, docs/boards/baseball-pages.md). The owner: "i just want it all built as best you can".
   One pass over every box score since 1895 and the game logs, the same files the other tables are built from. It writes:
   p2000_mlb-oct        every October series: who, how it went, every game with its score, pitchers of record, crowd · p2000_mlb-octmen every man's line in every series
   p2000_mlb-rec        single-game records, streaks, no-hitters, cycles, milestones, clubs' records
   p2000_mlb-mgr        every manager since 1876, a row a season and a club, and his Octobers
   p2000_mlb-ballpark   every park: when, whose, how it played, its walls, its biggest crowd
   p2000_mlb-vs         every club against every other, season by season
   p2000_mlb-s<year>    every game of a season: date, clubs, runs by inning, hits, errors, pitchers of record, park, crowd, time
   p2000_mlb-b<yyyymm>  the box scores of a month
   Checks (pagesCheck), or nothing is written: October's series against Retrosheet's own October logs; every club's season against the season tables; every man's homers, hits and strikeouts
   in the boxes against his season lines. Small letters and digits only in a file's name: the site takes no others. */
import fs from "node:fs"; import path from "node:path";
import { csv, NOTICE } from "./mlbtables.mjs"; import { siteFix } from "./mlbplays.mjs"; import { frOf } from "./mlbteams.mjs";

export const PAGEV = 1, ROUND = { wildcard: "WC", divisionseries: "DV", lcs: "LC", worldseries: "WS" };
/* a hitter's line in a box: who (his place in the month's list), spot in the order, positions, then these; zeros at the end dropped */
export const HB = ["AB", "R", "H", "2B", "3B", "HR", "RBI", "BB", "SO", "SB", "HBP", "SF", "SH", "CS", "GDP"], PB = ["OUTS", "H", "R", "ER", "BB", "SO", "HR", "BF"];
const num = x => { const s = (x ?? "").trim(); return s === "" || s === "?" ? -1 : +s }, k0 = x => x < 0 ? 0 : x;
const BI = { AB: 6, R: 7, H: 8, "2B": 9, "3B": 10, HR: 11, RBI: 12, SH: 13, SF: 14, HBP: 15, BB: 16, IBB: 17, SO: 18, SB: 19, CS: 20, GDP: 21, INT: 22 }, PI = { OUTS: 5, BF: 7, H: 8, HR: 11, R: 12, ER: 13, BB: 14, SO: 16, HBP: 17 };
const trim = L => { let i = L.length; while (i && L[i - 1] === 0) i--; return L.slice(0, i).map(x => x < 0 ? "-" : x).join(",") };

/* the best m of a kind, everybody level with the last kept (up to `most`; `cut` says how many more were level) */
export class Top { constructor(m = 25, most = 60) { this.m = m; this.most = most; this.L = []; this.min = -Infinity }
  add(v, row) { if (v < this.min) return; this.L.push([v, row]); if (this.L.length > 4000) this.trim() }
  trim() { this.L.sort((a, b) => b[0] - a[0]); if (this.L.length > this.m) { this.min = this.L[this.m - 1][0]; let i = this.m; while (i < this.L.length && this.L[i][0] === this.min) i++; this.L.length = i } }
  /* a list never stops in the middle of a tie: when the last group is too long to show, it's left off whole and counted */
  out() { this.trim(); let L = this.L, left = 0; if (L.length > this.most) { const v = L[L.length - 1][0], k = L.filter(x => x[0] > v); left = L.length - k.length; if (k.length) L = k; else { L = L.slice(0, this.most); left = this.L.length - this.most } } return { left, r: L.map(([v, r]) => [v, ...r]) } } }

export function buildPages(REPO, tables, { from = 1895, to = 2100, boxes = true, emit = null, book = null, log = () => {} } = {}) {
  const S = path.join(REPO, "seasons"), years = fs.readdirSync(S).filter(d => /^\d{4}$/.test(d)).map(Number).filter(y => y >= from && y <= to).sort((a, b) => a - b), people = tables["p2000_mlb-people"].p;
  const out = {}, head = { v: PAGEV, t: Date.now(), from: years[0], thru: years[years.length - 1], src: "Retrosheet (Chadwick Baseball Bureau's copy)", notice: NOTICE };
  const put = (n, o) => { if (emit) emit("p2000_mlb-" + n, o); else out["p2000_mlb-" + n] = o };
  const C = { games: 0, post: 0, noLine: 0, wl: {}, men: {}, sizes: {} };
  /* records: every row starts [value, who or club, date, against, ...] */
  const G1 = {}, top = (k, m, most) => G1[k] ??= new Top(m, most), nohit = [], cycles = [], four = [];
  const ST = {}, streak = {}, tops = { hit: new Top(25, 60), base: new Top(25, 60), hr: new Top(25, 60), rbi: new Top(25, 60), gp: new Top(25, 40), win: new Top(25, 60) };
  const endS = (id, k, st) => { if (st && st.n >= ({ hit: 20, base: 35, hr: 5, rbi: 8, gp: 300, win: 9 })[k]) tops[k].add(st.n, [id, st.a, st.b, st.t]) };
  const run = (id, k, d, t, alive) => { const o = streak[id] ??= {}, s = o[k]; if (alive === null) return; if (alive) { if (s) { s.n++; s.b = d; if (!s.t.includes(t)) s.t.push(t) } else o[k] = { n: 1, a: d, b: d, t: [t] } } else if (s) { endS(id, k, s); o[k] = null } };
  const MARK = { HR: [500], H: [3000], RBI: [1500], SB: [500], W: [300], K: [3000], SV: [400] }, car = {}, miles = [];
  const mile = (id, k, by, row) => { if (people[id][10]) return;   /* a career that began before 1895 isn't all here (Cy Young's 300th) */
    const o = car[id] ??= {}, a = o[k] || 0, b = o[k] = a + by; for (const m of MARK[k]) if (a < m && b >= m) miles.push([k, m, id, ...row]) };
  const club = {}, clubTop = { won: new Top(25, 60), lost: new Top(25, 60) }, vs = {}, parks = {}, hm = {}, oct = {}, octM = {}, octGames = [];
  const teamRun = (t, w, d) => { const o = club[t] ??= { won: null, lost: null }; if (w === null) return;   /* a tie neither ends nor adds to a run (the 1916 Giants' 26) */
    for (const [k, hit] of [["won", w], ["lost", !w]]) { const s = o[k]; if (hit) { if (s) { s.n++; s.b = d } else o[k] = { n: 1, a: d, b: d } } else if (s) { if (s.n >= 12) clubTop[k].add(s.n, [t, s.a, s.b]); o[k] = null } } };

  for (const y of years) { const dir = path.join(S, String(y)), files = fs.readdirSync(dir), GL = {}, all = [], seen = new Set();
    const gf = files.find(f => /^GL\d{4}\.TXT$/i.test(f)); if (gf) for (const l of fs.readFileSync(path.join(dir, gf), "latin1").split(/\r?\n/)) { if (!l) continue; const c = csv(l); GL[c[0] + c[1] + c[6]] = [+c[9], +c[10], String(c[14] || "").trim().toUpperCase(), c[11], c[3], c[16]] }
    for (const f of files.filter(f => /\.EB[ANFE]$/i.test(f)).sort()) { let g = null; const L = f.slice(-1).toUpperCase();
      const fin = () => { if (!g) return; const gt = (g.i.gametype || "").toLowerCase(), kind = L === "E" ? ROUND[gt] : !gt || gt === "regular" || gt === "playoff" ? "" : undefined; if (kind === undefined || seen.has(g.id)) return; seen.add(g.id); g.kind = kind; g.d = (g.i.date || "").replace(/\D/g, ""); g.n = g.i.number || "0"; all.push(g) };
      for (const l of fs.readFileSync(path.join(dir, f), "latin1").split(/\r?\n/)) { if (l.startsWith("id,")) { fin(); g = { id: l.slice(3).trim(), i: {}, b: [], p: [], f: [], L: [null, null], hr: [], tp: 0 } } else if (!g) continue;
        else if (l.startsWith("info,")) { const c = l.split(","); g.i[c[1]] = (c[2] || "").trim() } else if (l.startsWith("stat,")) { const c = l.split(","); if (c[1] === "bline") g.b.push(c); else if (c[1] === "pline") g.p.push(c); else if (c[1] === "dline") g.f.push(c) }
        else if (l.startsWith("line,")) { const c = l.split(","); g.L[+c[1]] = c.slice(2).map(x => x.trim() === "" ? null : +x) } else if (l.startsWith("event,hrline")) g.hr.push(l.split(",").slice(2)); else if (l.startsWith("event,tpline")) g.tp++ } fin() }
    /* a game the log has and the box files don't (forfeits mostly: fourteen since 1895) goes in with its score alone */
    { const have = new Set(all.filter(g => !g.kind).map(g => g.d + g.n + g.i.hometeam)); for (const [k, q] of Object.entries(GL)) if (!have.has(k)) { C.logOnly = (C.logOnly || 0) + 1; all.push({ id: k.slice(9) + k.slice(0, 9), d: k.slice(0, 8), n: k[8], kind: "", bare: 1, i: { visteam: q[4], hometeam: k.slice(9), site: q[5] }, b: [], p: [], f: [], L: [[q[0]], [q[1]]], hr: [], tp: 0 }) } }
    all.sort((a, b) => a.d + a.n < b.d + b.n ? -1 : a.d + a.n > b.d + b.n ? 1 : a.id < b.id ? -1 : 1);

    const tl = [], pl = [], ml = [], ix = (A, M, x) => { let i = M.get(x); if (i == null) { i = A.push(x) - 1; M.set(x, i) } return i }, tM = new Map(), pM = new Map(), mM = new Map(), rows = [], months = {}, gp = {}, clubN = {};
    for (const g of all) { const w = g.i, tm = [w.visteam, w.hometeam], d = g.d, post = !!g.kind, park = siteFix(g.id, w.site) || "?", lg = GL[d + g.n + tm[1]];
      const side = [0, 1].map(s => g.b.filter(c => +c[3] === s)), psd = [0, 1].map(s => g.p.filter(c => +c[3] === s).sort((a, b) => +a[4] - +b[4])), tot = (A, i) => A.reduce((a, c) => a + k0(num(c[i])), 0);
      const R = [0, 1].map(s => g.L[s] && g.L[s].length ? g.L[s].reduce((a, x) => a + (x || 0), 0) : tot(side[s], BI.R)), H = side.map(A => tot(A, BI.H)), outs = psd.map(A => tot(A, PI.OUTS));
      const E = [0, 1].map(s => { let e = 0, no = false; for (const c of g.f) if (+c[3] === s) { const x = num(c[9]); if (x < 0) no = true; else e += x } return no ? -1 : e }), inn = g.bare ? 0 : Math.max((g.L[0] || []).length, (g.L[1] || []).length) || Math.ceil(Math.max(...outs) / 3);
      /* who won: a forfeit goes to the club the log gives it to */
      const ff = !post && lg ? lg[2] : "", win = ff === "V" ? 0 : ff === "H" ? 1 : ff === "T" || R[0] === R[1] ? -1 : R[0] > R[1] ? 0 : 1;
      C.games++; if (post) C.post++; if (!g.L[0] || !g.L[1]) C.noLine++;
      const at = num(w.attendance), min = num(w.timeofgame), ds = +d, hrs = {};
      rows.push([ds, +g.n || 0, ix(tl, tM, tm[0]), ix(tl, tM, tm[1]), R[0], R[1], ix(pl, pM, park), /night/i.test(w.daynight || "") ? 1 : 0, g.bare ? ["", ""] : [0, 1].map(s => g.L[s] ? g.L[s].map(x => x == null ? "x" : x > 9 ? `(${x})` : x).join("") : ""), g.bare ? [-1, -1] : H, g.bare ? [-1, -1] : E, [w.wp, w.lp, w.save].map(x => x && people[x] ? ix(ml, mM, x) : -1), at > 0 ? at : 0, min > 0 ? min : 0, g.kind || 0, ff === "V" || ff === "H" ? 1 : 0]);

      /* the box */
      if (boxes && !g.bare) { const mo = months[d.slice(0, 6)] ??= { men: [], M: new Map(), g: {} }, mi = id => ix(mo.men, mo.M, id), pos = {};
        for (const c of g.f) { const k = c[3] + c[2], p = num(c[5]); if (p > 0 && p < 11 && !(pos[k] ??= []).includes(p)) pos[k].push(p) }
        for (const c of g.b) { const k = c[3] + c[2]; if (!pos[k]) pos[k] = [] }
        mo.g[`${d}${+g.n || 0}${tm[1]}`] = { b: side.map(A => A.slice().sort((a, b) => +a[4] - +b[4] || +a[5] - +b[5]).map(c => `${mi(c[2])},${+c[4]}${+c[5] > 1 ? "+" : ""},${pos[c[3] + c[2]].map(x => x.toString(36)).join("")}|${trim(HB.map(q => num(c[BI[q]])))}`)), p: psd.map(A => A.map(c => `${mi(c[2])}|${trim(PB.map(q => num(c[PI[q]])))}`)), ...(g.hr.length ? { h: g.hr.map(c => [+c[0], mi(c[1]), c[2] ? mi(c[2]) : -1, num(c[3]), num(c[4])]) } : {}) } }

      /* October */
      if (post) { const [a, b] = [...tm].sort(), k = `${y}|${g.kind}|${a}|${b}`, o = oct[k] ??= { y, r: g.kind, t: [a, b], w: [0, 0, 0], g: [] }; if (win < 0) o.w[2]++; else o.w[tm[win] === a ? 0 : 1]++;
        o.g.push([ds, tm[0] === a ? 0 : 1, R[0], R[1], park, inn, w.wp || "", w.lp || "", w.save || "", at > 0 ? at : 0, H[0], H[1], +g.n || 0]); const M = octM[k] ??= { b: {}, p: {} };
        for (const c of g.b) { const v = M.b[c[2]] ??= [tm[+c[3]] === a ? 0 : 1, 0, ...HB.map(() => 0)]; v[1]++; HB.forEach((q, i) => v[2 + i] += k0(num(c[BI[q]]))) }
        for (const s of [0, 1]) psd[s].forEach((c, i) => { const v = M.p[c[2]] ??= [tm[s] === a ? 0 : 1, 0, 0, 0, 0, 0, ...PB.map(() => 0)]; v[1]++; if (!i) v[2]++; if (c[2] === w.wp) v[3]++; if (c[2] === w.lp) v[4]++; if (c[2] === w.save) v[5]++; PB.forEach((q, j) => v[6 + j] += k0(num(c[PI[q]]))) }) }

      /* no-hitters: nine innings or more, the whole game, no hits (the rule since 1991); a perfect one: 27 up, 27 down */
      for (const s of [0, 1]) if (outs[s] >= 27 && H[1 - s] === 0 && !side[1 - s].some(c => num(c[BI.H]) < 0) && R[s] >= R[1 - s] - 99) nohit.push([ds, psd[s].map(c => c[2]), tm[s], tm[1 - s], R[s], R[1 - s], tot(psd[s], PI.BF) === outs[s] && E[s] === 0 && outs[s] >= 27 && tot(psd[s], PI.BB) === 0 && !side[1 - s].some(c => k0(num(c[BI.HBP])) || k0(num(c[BI.CS])) || k0(num(c[BI.GDP]))) ? 1 : 0, tot(psd[s], PI.SO), g.kind || 0, tot(psd[s], PI.BB)]);
      /* single games */
      for (const c of g.b) { const s = +c[3], id = c[2]; if (!people[id]) continue; const v = q => k0(num(c[BI[q]])), h = v("H"), tb = h + v("2B") + 2 * v("3B") + 3 * v("HR"), at = [id, ds, tm[s], tm[1 - s], g.kind || 0, inn], sc = post ? "o" : "";
        const add = (k, x, lo) => { if (x >= lo) top(sc + k, 25, 60).add(x, [...at, `${v("AB")},${v("R")},${h},${v("HR")},${v("RBI")}`]) };
        add("H", h, post ? 4 : 5); add("HR", v("HR"), post ? 2 : 3); add("RBI", v("RBI"), post ? 5 : 7); add("R", v("R"), post ? 4 : 5); add("TB", tb, post ? 9 : 12); add("SB", v("SB"), post ? 3 : 4); add("BB", v("BB"), 4); add("2B", v("2B"), 3); add("3B", v("3B"), 3);
        if (v("HR") >= 4) four.push([ds, id, tm[s], tm[1 - s], v("HR"), v("RBI"), g.kind || 0]);
        if (v("2B") && v("3B") && v("HR") && h - v("2B") - v("3B") - v("HR") > 0) cycles.push([ds, id, tm[s], tm[1 - s], h, v("RBI"), g.kind || 0]);
        if (post) continue;
        const pa = v("AB") + v("BB") + v("HBP") + v("SF"), on = h + v("BB") + v("HBP") > 0;
        run(id, "hit", ds, tm[s], h > 0 ? true : v("AB") + v("SF") > 0 ? false : null); run(id, "base", ds, tm[s], on ? true : pa > 0 ? false : null);
        run(id, "hr", ds, tm[s], v("HR") > 0 ? true : pa > 0 ? false : null); run(id, "rbi", ds, tm[s], v("RBI") > 0 ? true : pa > 0 ? false : null);
        for (const k of ["H", "RBI", "SB"]) if (v(k)) mile(id, k, v(k), [ds, tm[s], tm[1 - s], ""]);
        if (v("HR")) { const off = g.hr.filter(q => q[1] === id); for (let i = 0; i < v("HR"); i++) mile(id, "HR", 1, [ds, tm[s], tm[1 - s], off[i] ? off[i][2] : ""]) } }
      for (const s of [0, 1]) psd[s].forEach((c, i) => { const id = c[2]; if (!people[id]) return; const v = q => k0(num(c[PI[q]])), at = [id, ds, tm[s], tm[1 - s], g.kind || 0, inn, `${v("OUTS")},${v("H")},${v("R")},${v("BB")},${v("SO")}`], sc = post ? "o" : "";
        if (v("SO") >= (post ? 10 : 14)) top(sc + "K", 25, 60).add(v("SO"), at); if (v("OUTS") >= (post ? 27 : 42)) top(sc + "IP", 25, 60).add(v("OUTS"), at); if (v("BB") >= 10) top(sc + "PBB", 25, 60).add(v("BB"), at); if (v("H") >= 18) top(sc + "PH", 25, 60).add(v("H"), at);
        if (post) return; if (v("SO")) mile(id, "K", v("SO"), [ds, tm[s], tm[1 - s], ""]); if (id === w.wp) { run(id, "win", ds, tm[s], true); mile(id, "W", 1, [ds, tm[s], tm[1 - s], ""]) } else if (id === w.lp) run(id, "win", ds, tm[s], false); if (id === w.save) mile(id, "SV", 1, [ds, tm[s], tm[1 - s], ""]) });
      /* clubs in one game */
      for (const s of [0, 1]) { const at = [tm[s], ds, tm[1 - s], R[s], R[1 - s], g.kind || 0, inn], sc = post ? "o" : ""; if (R[s] >= (post ? 12 : 20)) top(sc + "tR", 25, 50).add(R[s], at); if (H[s] >= (post ? 16 : 24)) top(sc + "tH", 25, 50).add(H[s], at); const hr = tot(side[s], BI.HR); if (hr >= (post ? 4 : 7)) top(sc + "tHR", 25, 60).add(hr, at); if (R[s] - R[1 - s] >= (post ? 9 : 16)) top(sc + "tD", 25, 50).add(R[s] - R[1 - s], at) }
      { const at = [tm[1], ds, tm[0], R[1], R[0], g.kind || 0, inn], sc = post ? "o" : ""; if (inn >= (post ? 13 : 19)) top(sc + "tI", 25, 50).add(inn, at); if (R[0] + R[1] >= (post ? 20 : 30)) top(sc + "tT", 25, 50).add(R[0] + R[1], at); if (at && num(w.attendance) >= 40000) top(sc + "tA", 25, 50).add(num(w.attendance), [...at, park]); if (y > 1900 && min >= (post ? 270 : 330) && min < 600) top(sc + "tM", 25, 50).add(min, at) }
      if (post) continue;

      /* season records, club against club, the runs at home and away, the parks */
      for (const s of [0, 1]) { const q = C.wl[y + tm[s]] ??= [0, 0, 0, 0, 0]; if (win < 0) q[2]++; else q[win === s ? 0 : 1]++; q[3] += R[s]; q[4] += R[1 - s]; teamRun(tm[s], win < 0 ? null : win === s, ds) }
      { const f = [frOf(tm[0]), frOf(tm[1])], o = f[0] < f[1] ? 0 : 1, k = f[o] + f[1 - o], v = (vs[k] ??= {})[y] ??= [0, 0, 0, 0, 0]; if (win < 0) v[2]++; else v[win === o ? 0 : 1]++; v[3] += R[o]; v[4] += R[1 - o] }
      if (g.bare) continue;
      const P = parks[park] ??= { g: 0, a: ds, b: ds, t: {}, y: {}, at: [0, 0], big: [0], R: 0, HR: 0, nh: 0, inn: 0 }; P.g++; if (ds < P.a) P.a = ds; if (ds > P.b) P.b = ds; const tt = P.t[tm[1]] ??= [0, y, y]; tt[0]++; tt[1] = Math.min(tt[1], y); tt[2] = Math.max(tt[2], y); P.y[y] = (P.y[y] || 0) + 1; if (at > 0) { P.at[0] += at; P.at[1]++; if (at > P.big[0]) P.big = [at, ds, tm[0], tm[1]] }
      const hr2 = tot(side[0], BI.HR) + tot(side[1], BI.HR), ou = outs[0] + outs[1]; P.R += R[0] + R[1]; P.HR += hr2; P.inn += ou;
      for (const s of [0, 1]) { const q = hm[y + tm[s]] ??= { h: {}, a: [0, 0, 0, 0] }, v = s ? q.h[park] ??= [0, 0, 0, 0] : q.a; v[0]++; v[1] += R[0] + R[1]; v[2] += hr2; v[3] += ou }
      /* games played in a row: he's in a line of every game his club plays */
      for (const s of [0, 1]) { const t = tm[s], here = new Set(side[s].map(c => c[2])); (clubN[t] ??= []).push([ds, here]) } }

    /* a run of games played: by club in order; a man who changes clubs keeps it going only if he misses none of the new club's games */
    { const by = {}; for (const [t, L] of Object.entries(clubN)) L.forEach(([d, here], i) => { for (const id of here) (by[id] ??= {})[t] ??= []; for (const id of here) by[id][t].push(i) });
      for (const [id, o] of Object.entries(by)) { const segs = Object.entries(o).map(([t, I]) => [t, I, clubN[t]]).sort((a, b) => a[2][a[1][0]][0] - b[2][b[1][0]][0]); let cur = streak[id]?.gp || null; const last = cur && cur.y === y - 1 && cur.end ? cur : null; if (cur && !last) { endS(id, "gp", cur); cur = null }
        for (const [t, I, L] of segs) { const first = L[I[0]][0]; if (cur) { const missed = segs.length > 1 && cur.t[cur.t.length - 1] !== t ? L.some(([d], i) => i < I[0] && d > cur.b) : I[0] > 0; if (missed) { endS(id, "gp", cur); cur = null } }
          let prev = I[0] - 1; for (const i of I) { if (cur && i !== prev + 1) { endS(id, "gp", cur); cur = null } if (cur) { cur.n++; cur.b = L[i][0]; if (!cur.t.includes(t)) cur.t.push(t) } else cur = { n: 1, a: L[i][0], b: L[i][0], t: [t] }; prev = i }
          if (cur) { cur.y = y; cur.end = I[I.length - 1] === L.length - 1 } }
        (streak[id] ??= {}).gp = cur }
      for (const [id, o] of Object.entries(streak)) if (o.gp && o.gp.y < y) { endS(id, "gp", o.gp); o.gp = null } }
    for (const [k, o] of Object.entries(clubN)) void k, o;
    put("s" + y, { ...head, y, t: tl, p: pl, m: ml, g: rows }); for (const [mo, o] of Object.entries(months)) put("b" + mo, { v: PAGEV, m: o.men, hb: HB, pb: PB, g: o.g }); log(`${y}: ${all.length} games`) }

  for (const [id, o] of Object.entries(streak)) for (const k in o) if (o[k]) { o[k].open = 1; endS(id, k, o[k]) } for (const [t, o] of Object.entries(club)) for (const k of ["won", "lost"]) if (o[k] && o[k].n >= 12) clubTop[k].add(o[k].n, [t, o[k].a, o[k].b]);
  /* October: the series the winner's way round, every year's in order */
  const RO = { WC: 0, DV: 1, LC: 2, WS: 3 }, series = Object.entries(oct).map(([k, o]) => { const f = o.w[0] >= o.w[1] ? 0 : 1; return { k, y: o.y, r: o.r, t: f ? [o.t[1], o.t[0]] : o.t, w: f ? [o.w[1], o.w[0], o.w[2]] : o.w, f, g: o.g.map(q => [q[0], f ? 1 - q[1] : q[1], ...q.slice(2)]) } }).sort((a, b) => a.y - b.y || RO[a.r] - RO[b.r] || (a.g[0][0] - b.g[0][0]) || (a.k < b.k ? -1 : 1));
  const lgOf = (t, y) => ((tables["p2000_mlb-teams"].y[y] || []).find(r => r[0] === t) || [])[2] || "";
  put("oct", { ...head, c: ["year", "round", "league", "winner", "loser", "won", "lost", "tied", "games"], gc: ["date", "visitor (0 the winner of the series)", "visitor's runs", "home runs scored", "park", "innings", "won", "lost", "saved", "crowd", "visitor's hits", "home hits", "game of the day"], s: series.map(o => [o.y, o.r, o.r === "WS" ? "" : lgOf(o.t[0], o.y), o.t[0], o.t[1], ...o.w, o.g]) });
  put("octmen", { ...head, hb: ["club", "G", ...HB], pb: ["club", "G", "GS", "W", "L", "SV", ...PB], s: Object.fromEntries(series.map(o => { const M = octM[o.k], fix = X => Object.fromEntries(Object.entries(X).map(([id, v]) => [id, [o.f ? 1 - v[0] : v[0], ...v.slice(1)].join(",").replace(/(,0)+$/, "")])); return [`${o.y}${o.r}${o.t[0]}`, { b: fix(M.b), p: fix(M.p) }] })) });
  const J = Object.fromEntries(Object.entries(G1).map(([k, t]) => [k, t.out()]));
  put("rec", { ...head, one: J, no: nohit, cyc: cycles, four, run: Object.fromEntries([...Object.entries(tops), ...Object.entries(clubTop)].map(([k, t]) => [k, t.out()])), mile: miles.map(q => { const K = tables["p2000_mlb-careers"], w = /^(W|K|SV)$/.test(q[0]) ? "p" : "b", c = K[w][q[2]], n = c && c[K["c" + w].indexOf(q[0] === "K" ? "SO" : q[0])]; return [...q, n == null ? 0 : car[q[2]][q[0]] - n] }) });
  /* the parks. How one played: runs (homers) in a club's games there against the same club's games on the road, per out, every season it was the club's main park, added up; 100 is even */
  const main = {}; for (const [k, q] of Object.entries(hm)) { const e = Object.entries(q.h).sort((a, b) => b[1][0] - a[1][0])[0]; if (!e || e[1][0] < 25 || q.a[0] < 25) continue; const [p, h] = e, y = +k.slice(0, 4); (main[p] ??= []).push([y, k.slice(4), h, q.a]) }
  const names = tables["p2000_mlb-parks"] ? tables["p2000_mlb-parks"].p : {}, ref = {}; for (const l of fs.readFileSync(path.join(REPO, "reference", "ballparks.csv"), "utf8").split(/\r?\n/).slice(1)) { const c = csv(l); if (c[0]) ref[c[0]] = c }
  const pf = (L, i) => { let a = 0, b = 0, c = 0, d = 0; for (const [, , h, r] of L) { a += h[i]; b += h[3]; c += r[i]; d += r[3] } return b && d && c ? Math.round(1000 * (a / b) / (c / d)) / 10 : null };
  const nhAt = {}; for (const s of nohit) if (!s[8]) nhAt[s[0] + s[2]] = 1; const last = years[years.length - 1];
  put("ballpark", { ...head, c: ["park", "name", "other names", "city", "state", "first game", "last game", "games", "clubs", "runs a game", "homers a game", "runs, 100 is even", "homers, 100 is even", "seasons as a main park", "average crowd", "biggest crowd", "by year", "to the wall: from, to, then left line, left-center, center, right-center, right line"],
    r: Object.entries(parks).map(([k, P]) => { const q = names[k] || [], z = ref[k] || [], L = (main[k] || []).sort((a, b) => a[0] - b[0]); return [k, q[0] || z[1] || k, q[1] || z[2] || "", q[2] || z[3] || "", q[3] || z[4] || "", P.a, P.b, P.g, Object.entries(P.t).map(([t, v]) => [t, ...v]).sort((a, b) => b[1] - a[1]), +(P.R / P.g).toFixed(2), +(P.HR / P.g).toFixed(2), pf(L, 1), pf(L, 2), L.length, P.at[1] ? Math.round(P.at[0] / P.at[1]) : 0, P.big, L.map(x => [x[0], x[1], pf([x], 1), pf([x], 2)]), book ? book.w[k] || [] : []] }).sort((a, b) => b[7] - a[7]) });
  put("vs", { ...head, note: "franchise + franchise, in the alphabet's order: year → won, lost, tied by the first, runs for it, runs against", p: Object.fromEntries(Object.entries(vs).map(([k, o]) => [k, Object.entries(o).map(([y, v]) => [+y, ...v].join(",")).join(";")])) });
  { const pa = Object.fromEntries((tables["p2000_mlb-search"]?.r || []).map(r => [r[0], r[6] || 0])), by = {}; for (const [id, p] of Object.entries(people)) { const m = /^(\d{4})-?(\d\d)-?(\d\d)$/.exec(p[2] || ""); if (m && m[2] > "00" && m[3] > "00") (by[m[2] + "-" + m[3]] ??= []).push([id, +m[1], p[9] ? 1 : 0, pa[id] || 0]) }
    put("born", { ...head, c: ["man", "year", "Hall of Fame"], d: Object.fromEntries(Object.entries(by).map(([d, L]) => [d, L.sort((a, b) => b[2] - a[2] || b[3] - a[3]).slice(0, 8).map(x => x.slice(0, 3))])) }) }
  put("mgr", { ...head, ...managers(REPO, S, series) });
  return { packs: out, C, series, last, nohit, cycles, miles, tops, parks } }

/* every manager since 1876, from the game logs: who ran the club that day. The National Association (1871–75) isn't counted as a major league.
   The log names whoever was in the dugout; the official record gives a coach's fill-in games to the manager he stood in for. So a gap of up to 20 games between two spells of the same man at the same club is his:
   tested against the official seasons (Dec 24): 3,282 of 4,075 exactly right without it, 3,412 of 3,726 with it, and 20 games is the best length. The longer absences are by hand, from the public record. */
export const FILLED = { "1896PIT": ["donop101", "mackc101"], "1909BSN": ["dahlb102", "bowef102"], "1913SLN": ["konee101", "huggm101"], "1924BSN": ["rudod101", "bancd101"], "1928NY1": ["bresr102", "mcgrj101"], "1929NY1": ["schar103", "mcgrj101"], "1930NY1": ["bancd101", "mcgrj101"], "1931NY1": ["bancd101", "mcgrj101"], "1932NY1": ["bancd101", "mcgrj101"], "1933CIN": ["ens-j101", "bushd102"], "1995TEX": ["narrj001", "oatej101"], "1999NYA": ["zimmd101", "torrj101"], "2020CLE": ["aloms001", "frant001"], "2021CLE": ["haled801", "frant001"], "2022CHA": ["cairm001", "larut101"], "2025CIN": ["benaf001", "frant001"] };
export function whoRan(L, max = 20) { const who = L.map(g => { const f = FILLED[g.y + g.t]; return f && g.id === f[0] ? f[1] : g.id }), sp = []; who.forEach((w, i) => { const z = sp[sp.length - 1]; if (z && z[0] === w) z[2] = i + 1; else sp.push([w, i, i + 1]) });
  for (let i = 0; i < sp.length;) { let j = i + 1; while (j < sp.length && sp[j][1] - sp[i][2] <= max && sp[j][0] !== sp[i][0]) j++; if (sp[i][0] && j < sp.length && j > i + 1 && sp[j][0] === sp[i][0] && sp[j][1] - sp[i][2] <= max) { for (let q = sp[i][2]; q < sp[j][1]; q++) who[q] = sp[i][0]; sp[i][2] = sp[j][2]; sp.splice(i + 1, j - i) } else i++ } return who }
export function managers(REPO, S, series) { const M = {}, nm = {}, G = {};
  const T = {}; for (const ln of fs.readFileSync(path.join(REPO, "reference", "teams.csv"), "utf8").split(/\r?\n/).slice(1)) { const c = csv(ln); if (c[0]) (T[c[0]] ??= []).push(c) }
  const all = fs.readdirSync(S).filter(d => /^\d{4}$/.test(d) && +d >= 1876).sort(), rec = {};
  for (const y of all) { const dir = path.join(S, y), gf = fs.readdirSync(dir).find(f => /^GL\d{4}\.TXT$/i.test(f)); if (!gf) continue;
    for (const l of fs.readFileSync(path.join(dir, gf), "latin1").split(/\r?\n/)) { if (!l) continue; const c = csv(l), a = +c[9], b = +c[10], ff = String(c[14] || "").trim().toUpperCase(); if (!Number.isFinite(a) || !Number.isFinite(b)) continue; const w = ff === "V" ? 0 : ff === "H" ? 1 : ff === "T" || a === b ? -1 : a > b ? 0 : 1;
      for (const [s, t, lg, id, name] of [[0, c[3], c[4], c[89], c[90]], [1, c[6], c[7], c[91], c[92]]]) { const R = rec[y + t] ??= [0, 0, lg]; if (w >= 0) R[w === s ? 0 : 1]++; const ok = id && name !== "(none)"; if (ok) nm[id] = name; (G[t] ??= []).push({ o: c[0] + c[1], y, t, lg, d: c[0], id: ok ? id : "", w: w < 0 ? 2 : w === s ? 0 : 1 }) } } }
  for (const L of Object.values(G)) { L.sort((a, b) => a.o < b.o ? -1 : 1); whoRan(L).forEach((id, i) => { if (!id) return; const g = L[i], r = (M[id] ??= {})[g.y + g.t] ??= [0, 0, 0, g.lg, g.d, g.d]; r[g.w]++; if (g.d < r[4]) r[4] = g.d; if (g.d > r[5]) r[5] = g.d }) }
  /* his Octobers, from October's own logs: the man in the dugout for each game */
  const O = {}; for (const [f, r] of [["GLWC", "WC"], ["GLDV", "DV"], ["GLLC", "LC"], ["GLWS", "WS"]]) for (const l of fs.readFileSync(path.join(REPO, "gamelog", f + ".TXT"), "latin1").split(/\r?\n/)) { if (!l) continue; const c = csv(l), y = c[0].slice(0, 4), a = +c[9], b = +c[10]; for (const [s, t, id, name] of [[0, c[3], c[89], c[90]], [1, c[6], c[91], c[92]]]) { if (!id || name === "(none)") continue; nm[id] ??= name; const q = (O[id] ??= {})[`${y}|${r}|${t}`] ??= [0, 0]; if (a !== b) q[(a > b ? 0 : 1) === s ? 0 : 1]++ } }
  /* the logs misspell some (Tony Lovullo, Skip Schumacher): a man's name is the people file's, where it has him */
  { const L = fs.readFileSync(path.join(REPO, "reference", "biofile0.csv"), "utf8").split(/\r?\n/), h = csv(L[0]).map(x => x.trim().toLowerCase()), at = n => h.indexOf(n), [i0, l0, u0] = [at("id"), at("lastname"), at("usename")]; if (i0 < 0 || l0 < 0 || u0 < 0) throw new Error("biofile0.csv: the names have moved: " + h.slice(0, 8).join(","));
    for (const l of L.slice(1)) { const c = csv(l); if (nm[c[i0]] && c[u0] && c[l0]) { const jr = /\b(Jr|Sr)\.?$/.exec(nm[c[i0]]); nm[c[i0]] = `${c[u0]} ${c[l0]}${jr && !/(Jr|Sr)\.?$/.test(c[l0]) ? ` ${jr[1]}.` : ""}` } } }
  const won = new Set(series.map(o => `${o.y}|${o.r}|${o.t[0]}`)), name = (t, y) => { const L = T[t] || [], q = L.find(x => y >= +x[4] && y <= +x[5]) || L[L.length - 1]; return q ? `${q[2]} ${q[3]}`.replace(/\bSt\.(?=\S)/g, "St. ") : t };
  const old = {}; for (const o of Object.values(M)) for (const k of Object.keys(o)) if (+k.slice(0, 4) < 1895) old[k] = name(k.slice(4), +k.slice(0, 4));
  return { c: ["year and club", "won", "lost", "tied", "league", "first day", "last day"], oc: ["year", "round", "club", "won", "lost", "took the series"], old, club: Object.fromEntries(Object.entries(rec).filter(([k]) => +k.slice(0, 4) < 1895)),
    m: Object.fromEntries(Object.entries(M).map(([id, o]) => [id, [nm[id], Object.entries(o).sort((a, b) => a[0].slice(0, 4) - b[0].slice(0, 4) || (a[1][4] < b[1][4] ? -1 : 1)).map(([k, r]) => [k, ...r]), Object.entries(O[id] || {}).map(([k, q]) => { const [y, r, t] = k.split("|"); return [+y, r, t, ...q, won.has(k) ? 1 : 0] })]])) } }

/* the checks: what must hold before a file is written */
export function pagesCheck(R, tables, REPO) { const bad = [], c = { seasons: 0, ok: 0, series: 0, sOk: 0, vs: 0 };
  for (const [y, L] of Object.entries(tables["p2000_mlb-teams"].y)) for (const r of L) { const q = R.C.wl[y + r[0]]; c.seasons++; if (q && q[0] === r[3] && q[1] === r[4]) c.ok++; else bad.push(`${y} ${r[0]} ${q ? q.slice(0, 3).join("-") : "none"} ≠ ${r[3]}-${r[4]}-${r[5]}`) }
  const PO = {}; for (const [f, r] of [["GLWC", "WC"], ["GLDV", "DV"], ["GLLC", "LC"], ["GLWS", "WS"]]) for (const l of fs.readFileSync(path.join(REPO, "gamelog", f + ".TXT"), "latin1").split(/\r?\n/)) { if (!l) continue; const q = csv(l), y = q[0].slice(0, 4), a = +q[9], b = +q[10], k = [q[3], q[6]].sort(), o = PO[`${y}|${r}|${k.join("|")}`] ??= {}; if (a !== b) { const w = a > b ? q[3] : q[6]; o[w] = (o[w] || 0) + 1 } else o.T = (o.T || 0) + 1 }
  const mine = Object.fromEntries(R.series.map(o => [`${o.y}|${o.r}|${[...o.t].sort().join("|")}`, o])); for (const k of new Set([...Object.keys(PO), ...Object.keys(mine)])) { c.series++; const o = mine[k], p = PO[k]; if (o && p && (p[o.t[0]] || 0) === o.w[0] && (p[o.t[1]] || 0) === o.w[1]) c.sOk++; else bad.push(`October ${k}: ${o ? o.w.join("-") : "no boxes"} ≠ ${JSON.stringify(p)}`) }
  return { ...c, bad } }

/* the league's clutch lists, from the players' own splits (job/mlbdeep.mjs): a man on second or third, and late and close (the seventh on, a one-run game or tied). Each season's regulars, and careers.
   Everything's from the plays, so a season without all its plays is a little short (`cover`) */
export function clutchPack(deep, SPLIT, V, { min = 40, minLate = 20, carMin = 300 } = {}) { const at = [SPLIT.indexOf("risp"), SPLIT.indexOf("late"), SPLIT.indexOf("home"), SPLIT.indexOf("road")], sum = (a, b) => a.map((x, i) => x + b[i]), z = () => V.map(() => 0), sv = [], cv = []; let head;
  const read = q => { const L = (Array.isArray(q) ? q[0] : q).split("|"); return at.map(i => { const a = (L[i] || "").split(","), v = V.map((_, j) => +a[j] || 0); return v }) };
  for (const [n, o] of Object.entries(deep)) { if (!/_mlb-d\d+$/.test(n)) continue; head ??= { v: PAGEV, t: o.t, from: o.from, thru: o.thru, src: o.src, notice: o.notice }; for (const [id, m] of Object.entries(o.m)) for (const w of ["b", "p"]) { const C = [z(), z(), z()]; let ys = [];
    for (const [y, q] of Object.entries(m[w] || {})) { const [r, l, h, a] = read(q), t = sum(h, a); C[0] = sum(C[0], r); C[1] = sum(C[1], l); C[2] = sum(C[2], t); ys.push(+y); if (r[0] >= min || l[0] >= minLate) sv.push([id, w === "p" ? 1 : 0, +y, trim(r), trim(l), trim(t)]) }
    if (C[0][0] >= carMin || C[1][0] >= carMin) cv.push([id, w === "p" ? 1 : 0, Math.min(...ys), Math.max(...ys), trim(C[0]), trim(C[1]), trim(C[2])]) } }
  sv.sort((a, b) => a[2] - b[2]); const out = { "p2000_mlb-clutch": { ...head, line: V, c: ["man", "pitcher", "first", "last", "scoring position", "late and close", "all"], r: cv } };
  for (const r of sv) { const k = "p2000_mlb-c" + Math.floor(r[2] / 10) * 10; (out[k] ??= { ...head, line: V, c: ["man", "pitcher", "year", "scoring position", "late and close", "all"], r: [] }).r.push(r) }
  return out }
