/* College basketball records (Dec 2 — the owner's audit pick: football and the NBA have Records, college basketball didn't). Season and
   career top 10s of plain counting stats, Division I, from the season totals the basketball job already keeps (p2000_cbb-hist: every season
   since 2008, CollegeBasketballData) plus this season's — no new calls. Careers count only seasons since 2008. Same shape as p2000_nba-records:
   { through, first, act: [id…], st: { key: { l, side, ss: [[id, name, season, team, value]×10], cr: [[id, name, value, first, last, team]×10],
   ca: [[id, name, value, first, last, team]×10] } } }. Season = the year it ends (2026 = 2025-26). Written by job/cbb.mjs each run. */
const STATS = [["pts", "Points", r => r.pts], ["reb", "Rebounds", r => r.reb], ["ast", "Assists", r => r.ast], ["stl", "Steals", r => r.stl], ["blk", "Blocks", r => r.blk],
  ["tpm", "3-pointers made", r => r.tpm], ["ftm", "Free throws made", r => r.ftm], ["fgm", "Field goals made", r => r.fgm], ["orb", "Offensive rebounds", r => r.orb],
  ["gp", "Games played", r => r.g], ["gs", "Games started", r => r.gs], ["min", "Minutes", r => r.min]];
export function buildCbbRecords({ ALL, TEAM, S }) {
  const tn = id => (TEAM[id] && (TEAM[id].school || TEAM[id].displayName || TEAM[id].name)) || String(id || ""), C = {}, nm = {}, act = new Set(), ys = Object.keys(ALL).map(Number).sort((a, b) => a - b);
  const SS = Object.fromEntries(STATS.map(([k]) => [k, []]));
  for (const y of ys) for (const r of ALL[y] || []) { if (!r || !r.id) continue; const id = String(r.id); nm[id] = r.nm; if (y === S) act.add(id);
    const c = C[id] = C[id] || { v: {}, y0: y, y1: y, t: r.tm }; c.y0 = Math.min(c.y0, y); if (y >= c.y1) { c.y1 = y; c.t = r.tm }
    for (const [k, , f] of STATS) { const v = +f(r) || 0; c.v[k] = (c.v[k] || 0) + v; if (v > 0) SS[k].push([id, r.nm, y, tn(r.tm), v]) } }
  const top = (L, i) => L.sort((a, b) => b[i] - a[i]).slice(0, 10), st = {};
  for (const [k, l] of STATS) { const cr = Object.entries(C).map(([id, c]) => [id, nm[id], c.v[k] || 0, c.y0, c.y1, tn(c.t)]).filter(x => x[2] > 0);
    st[k] = { l, side: "all", ss: top(SS[k], 4), cr: top(cr.slice(), 2), ca: top(cr.filter(x => act.has(x[0])), 2) } }
  const keep = new Set(Object.values(st).flatMap(x => [...x.ss, ...x.cr, ...x.ca].map(r => r[0])));
  return { through: S, first: ys[0], act: [...act].filter(id => keep.has(id)), st, at: Date.now() };
}
