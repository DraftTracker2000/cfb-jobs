/* Baseball's coaches (Dec 26, 2026): Retrosheet's reference/coaches.csv into one file for Front office and the profiles. Years since 1908 or so; before about 1990 most men are only "coach" there, with no job.
   p { id: [[first year, last year, club, jobs]] }, years in a row with the same club and jobs in one line; now { club: [[id, job, there since, first day, last day, 1 if he left before the end]] } for the last season;
   nm: the names of men who aren't in the people file. Managers are in the mgr file; the page puts the two together. */
import fs from "node:fs"; import path from "node:path"; import { frOf } from "./mlbteams.mjs";
const csv = s => { const o = []; let q = 0, c = ""; for (const ch of s) if (ch === '"') q ^= 1; else if (ch === "," && !q) { o.push(c); c = "" } else c += ch; o.push(c); return o };
const rows = (dir, f) => fs.readFileSync(path.join(dir, "reference", f), "latin1").split(/\r?\n/).filter(Boolean).map(csv);
export const JOBS = "BPH13UC";   /* bench, pitching, hitting, first base, third base, bullpen, coach: the order they're shown in is the page's */
const day = s => /^\d\d\/\d\d\/\d{4}$/.test(s || "") ? Date.UTC(+s.slice(6), +s.slice(0, 2) - 1, +s.slice(3, 5)) / 864e5 : null, md = s => s ? s.slice(0, 5).replace("/", "") : "";
export function buildStaff(dir, people, mgr, thru) {
  const R = rows(dir, "coaches.csv").slice(1).filter(r => +r[1] <= thru && JOBS.includes(r[3])), by = {}, nm = {}, now = {}, bio = {};
  for (const r of rows(dir, "biofile0.csv")) bio[r[0]] = [r[2], r[1]];
  for (const [id, y, t, j] of R) { const o = (by[id] ??= {}), k = y + "|" + t; o[k] = [...new Set([...(o[k] || ""), j])].sort((a, b) => JOBS.indexOf(a) - JOBS.indexOf(b)).join("") }
  const p = {}; for (const [id, o] of Object.entries(by)) { const L = Object.entries(o).map(([k, j]) => [+k.slice(0, 4), k.slice(5), j]).sort((a, b) => a[0] - b[0]), out = []; for (const [y, t, j] of L) { const z = out.find(q => q[1] === y - 1 && q[2] === t && q[3] === j); if (z) z[1] = y; else out.push([y, y, t, j]) } p[id] = out; if (!people[id]) nm[id] = bio[id] ? `${bio[id][0]} ${bio[id][1]}` : "" }
  const with_ = {}; for (const [id, y, t] of R) (with_[id] ??= new Set()).add(y + "|" + frOf(t)); const since = (id, t) => { let y = thru; while (with_[id].has((y - 1) + "|" + frOf(t))) y--; return y }   /* by the franchise: the A's were OAK until 2024 */, L = R.filter(r => +r[1] === thru), cnt = L.reduce((o, r) => (o[r[5]] = (o[r[5]] || 0) + 1, o), {}), end = day(Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0]);   /* the season's last day: the one most men have, because a few are dated past it */
  for (const [id, , t, j, a, b] of L) (now[t] ??= []).push([id, j, since(id, t), md(a), md(b), day(b) !== null && end - day(b) > 7 ? 1 : 0]);
  for (const A of Object.values(now)) A.sort((x, y) => x[5] - y[5] || "BPHU13C".indexOf(x[1]) - "BPHU13C".indexOf(y[1]) || x[2] - y[2]);
  return { rows: R, pack: { v: 1, y: thru, nm, now, p } } }
/* every line of the source is in the file and nothing else is; every man has a name; all the clubs are there */
export function staffCheck({ rows: R, pack: S }, clubs) { const bad = [], want = new Set(R.map(r => [r[0], r[1], r[2], r[3]].join("|"))), got = new Set(); for (const [id, L] of Object.entries(S.p)) for (const [a, b, t, js] of L) for (let y = a; y <= b; y++) for (const j of js) got.add([id, y, t, j].join("|"));
  for (const k of want) if (!got.has(k)) bad.push("missing " + k); for (const k of got) if (!want.has(k)) bad.push("extra " + k); for (const [id, n] of Object.entries(S.nm)) if (!n) bad.push("no name " + id); for (const t of clubs) if (!(S.now[t] || []).some(r => !r[5])) bad.push("no coaches " + t);
  return { bad, men: Object.keys(S.p).length, lines: want.size, now: Object.values(S.now).flat().length } }
/* on a man's own page: 1 he managed, 2 he only coached */
export function markMen(deep, deepOf, mgr, S) { let n = 0; for (const id of new Set([...Object.keys(mgr), ...Object.keys(S.p)])) { const m = deep["p2000_mlb-d" + deepOf(id)]?.m[id]; if (m) { m.dg = mgr[id] ? 1 : 2; n++ } } return n }
