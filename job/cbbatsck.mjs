/* Probe (Dec 6 — the owner, 5:57 pm: "probably yes to both right?" — rerun the college hoops check against our own lines). Read-only.
   In ESPN's play-by-play file, teams that beat the spread last season beat it again this season 58.5% of the time (2022–26), too good to
   trust from a line we haven't checked. Same test on the site's own college lines (CBBD, consensus where there is one — pack
   p2000_cbb-ghist): each team's average cover margin last season (pulled toward 0, worth 25 games), home minus away, weight fitted on
   2017–21, scored on 2022–26: where it moves the number 1+ point, how often it's on the right side. Four ways by tier (rule 15). */
import { getPack, cb } from "./cbb.mjs";
import { ranges, pickLine } from "./cbbgames.mjs";
const HM = new Set(["ACC", "Big East", "Big Ten", "Big 12", "SEC", "Pac-12"]);
export async function run({ log = console.log }) {
  const GH = await getPack("p2000_cbb-ghist"), HI = await getPack("p2000_cbb-hist");
  if (!GH || !GH.seasons || !GH.lines) return { ok: false, error: "p2000_cbb-ghist missing" };
  /* the pack keeps lines from 2022 on: earlier seasons read from CBBD here (not saved) */
  const prov = {};
  for (let y = 2016; y <= 2021; y++) if (!GH.lines[y] || !Object.keys(GH.lines[y]).length) { GH.lines[y] = {};
    for (const [a, b] of ranges(y, 31)) for (const l of await cb("/lines", { season: y, startDateRange: a, endDateRange: b }).catch(() => [])) { const L = pickLine(l.lines); if (L && L.sp != null) { GH.lines[y][l.gameId] = [L.sp, L.ou]; prov[L.prov] = (prov[L.prov] || 0) + 1 } } }
  const hi = (y, t) => { const c = HI && HI.adj && HI.adj[y] && HI.adj[y][t] && HI.adj[y][t][1]; return !!c && HM.has(c) && !(c === "Pac-12" && y > 2024) };
  const G = [];
  for (const y of Object.keys(GH.seasons).map(Number).sort()) { const L = GH.lines[y] || {};
    for (const r of GH.seasons[y]) { const l = L[r[0]]; if (r[10] || r[4] == null || !l || l[0] == null || l[0] === 0) continue;
      G.push({ y, h: r[2], a: r[3], cm: r[4] - r[5] + l[0], hh: hi(y, r[2]), ah: hi(y, r[3]) }) } }
  const T = {}; for (const g of G) { for (const [t, v] of [[g.h, g.cm], [g.a, -g.cm]]) { const k = t + "|" + g.y, o = T[k] = T[k] || [0, 0]; o[0] += v; o[1]++ } }
  const pr = (t, y) => { const o = T[t + "|" + (y - 1)]; return o ? o[0] / (o[1] + 25) : 0 };
  for (const g of G) g.pd = pr(g.h, g.y) - pr(g.a, g.y);
  const tr = G.filter(g => g.y >= 2017 && g.y <= 2021), te = G.filter(g => g.y >= 2022);
  let sxy = 0, sxx = 0; for (const g of tr) { sxy += g.pd * g.cm; sxx += g.pd * g.pd } const k = sxy / sxx;
  /* the side with the better cover record last season: how often it covered, where the two records differ by a lot (top third of the gap) */
  const gap = te.map(g => Math.abs(g.pd)).sort((x, y) => x - y), cut3 = gap[Math.floor(gap.length * 2 / 3)] || 0;
  const side = A => { const b = A.filter(g => Math.abs(g.pd) >= cut3 && g.cm !== 0); const w = b.filter(g => Math.sign(g.pd) === Math.sign(g.cm)).length; return { games: b.length, betterSideCovered: +(100 * w / Math.max(1, b.length)).toFixed(1) } };
  const score = A => { const b = A.filter(g => Math.abs(k * g.pd) >= 1 && g.cm !== 0); const w = b.filter(g => Math.sign(k * g.pd) === Math.sign(g.cm)).length; return { games: b.length, rightSide: +(100 * w / Math.max(1, b.length)).toFixed(1), of: A.length } };
  const seasons = {}; for (const g of G) seasons[g.y] = (seasons[g.y] || 0) + 1;
  const res = { ok: true, linesBySeason: seasons, earlyProviders: prov, gameSeasons: Object.keys(GH.seasons), weight: +k.toFixed(2),
    bigGap: { everyone: side(te), highVsHigh: side(te.filter(g => g.hh && g.ah)), highVsRest: side(te.filter(g => g.hh !== g.ah)), restVsRest: side(te.filter(g => !g.hh && !g.ah)) },
    everyone: score(te), highVsHigh: score(te.filter(g => g.hh && g.ah)), highVsRest: score(te.filter(g => g.hh !== g.ah)), restVsRest: score(te.filter(g => !g.hh && !g.ah)),
    bySeason: Object.fromEntries([2022, 2023, 2024, 2025, 2026].map(y => [y, score(te.filter(g => g.y === y))])) };
  log(JSON.stringify(res)); return res;
}
