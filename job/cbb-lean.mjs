/* Our total for a college basketball game (Dec 26, 2026, his yes: "Yes, both"; docs/research/who-stands-out-dec26, METHOD and RESULTS; the Data Checker's recount held). How many points the final total should land from the
   closing one, from nothing but how earlier games landed against theirs: the building, both coaches, both teams this season and last, the two coaches against each other, the whole sport's last 900 games, and the height of the gym.
   Weighted once on the seasons before (job/cbb-lean-<season>.json, made by state.py there: one season's file, and a new season has none until it's made again). Never looks at today's total or at another game on the same day.
   Finished seasons since 2016-17 at 1.5 points or more: 2,626-2,036. */
import { readFileSync } from "node:fs";
export const LEAN_MIN = 1.5, HIGH_FT = 4000;
const CAP = 22, HFA = 3.4, STEP = .07, CUTS = [.10, .35, .65], etDay = d => new Date(d).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
export function leanFile(S) { try { return JSON.parse(readFileSync(new URL(`./cbb-lean-${S}.json`, import.meta.url), "utf8")) } catch { return null } }
/* games: the season's games pack ({ id, d, h, a, n, st, hs, as, post, ln: { sp (home), ou } }) -> { id: { p: points over (+) or under (-) the number, lv: [home, away] level: 0 the top 10%, 1 the next 25%, 2 the next 30%, 3 the rest } } */
export function leanAll(games, S, J = leanFile(S)) { if (!J || J.season !== S) return {};
  const cp = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.slice()])), gym = cp(J.gym), co = J.co.map(v => v.slice()), h2 = cp(J.h2h), now = {}, rec = J.rec.slice(), rate = { ...J.rate }, out = {}, by = {};
  for (const g of games) if (g.s === S || g.s == null) { if (g.post) continue; const d = etDay(g.d); (by[d] = by[d] || []).push(g) }
  const m = (v, k) => v ? v[1] / (v[0] + k) : 0, add = (o, k, c) => { const v = o[k] = o[k] || [0, 0]; v[0]++; v[1] += c }, K = J.k, pair = (a, b) => Math.min(a, b) + "-" + Math.max(a, b);
  for (const d of Object.keys(by).sort()) { const L = by[d], sport = rec.length > 30 ? rec.reduce((a, b) => a + b, 0) / rec.length : 0;
    const srt = Object.values(rate).sort((a, b) => b - a), cu = srt.length > 8 ? CUTS.map(c => srt[Math.min(srt.length - 1, Math.floor(c * srt.length))]) : null, level = t => !cu || rate[t] == null ? null : cu.filter(c => rate[t] < c).length;
    for (const g of L) { const n = g.n ? 0 : 1, a = J.coach[g.h], b = J.coach[g.a], H = J.high[g.h] || 0, up = n && H >= HIGH_FT;
      const x = [n * m(gym[g.h], K.gym), a == null ? 0 : m(co[a], K.coach), b == null ? 0 : m(co[b], K.coach), m(now[g.h], K.team), m(now[g.a], K.team), m(J.last[g.h], K.prev), m(J.last[g.a], K.prev), a == null || b == null ? 0 : m(h2[pair(a, b)], K.h2h), sport, up ? (J.high[g.a] ? .8 : 1) : 0, up ? (H - HIGH_FT) / 1000 : 0];
      out[g.id] = { p: x.reduce((s, v, i) => s + v * J.w[i], 0), lv: [level(g.h), level(g.a)] } }
    for (const g of L) if (g.st === "final" && g.hs != null && g.ln) { const ou = +g.ln.ou, a = J.coach[g.h], b = J.coach[g.a];
      if (ou >= 105 && ou <= 185) { const c = Math.max(-CAP, Math.min(CAP, g.hs + g.as - ou)); rec.push(c); if (rec.length > 900) rec.shift(); add(now, g.h, c); add(now, g.a, c); if (!g.n) add(gym, g.h, c); if (a != null) add(co, a, c); if (b != null) add(co, b, c); if (a != null && b != null) add(h2, pair(a, b), c) }
      if (g.ln.sp != null) { const s = +g.ln.sp, r = t => rate[t] || 0, df = r(g.h) - r(g.a); let im = -s - (g.n ? 0 : HFA); if (g.n && Math.abs(s) >= 5 && df * im < 0 && Math.abs(df) >= 5) im = -im; const e = STEP * (im - df); rate[g.h] = r(g.h) + e; rate[g.a] = r(g.a) - e } } }
  return out }
/* the bet in one game, or null. Not between two top-10% teams, nor a top-10% team and the third group: it did nothing there (153-141) */
export function leanPick(o, ou) { if (!o || !(ou >= 105 && ou <= 185) || !(Math.abs(o.p) >= LEAN_MIN)) return null; const [a, b] = o.lv.slice().sort((x, y) => (x ?? 9) - (y ?? 9)); if (a === 0 && (b === 0 || b === 2)) return null;
  return { dir: o.p > 0 ? "over" : "under", our: Math.round((ou + o.p) * 10) / 10 } }
/* a gym 4,000 feet up or more, a visitor from below that, and not two big conferences (both: two high-majors): over */
export function highPick(g, J, both) { const H = J && J.high[g.h]; return H >= HIGH_FT && !J.high[g.a] && !g.n && !both ? H : 0 }
