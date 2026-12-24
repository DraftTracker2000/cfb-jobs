/* College results our source has wrong (Dec 23, 2026 — the Field/Court Checker's count against ESPN's box scores, BK-2, 3, 8 and 10): 167 scores (118 of them kept at
   0–0, most of the first weeks of 2011–12 and 2012–13), 14 more games at 0–0 that nobody has a score for (unknown, not a loss), 113 games it doesn't
   have (Nov 20–21, 2017; the CBI and CIT of 2012 and 2013), and 46 games it keeps twice, the second copy left out (his yes, BK-A). The list: job/cbb-results-fix.json. Put on every time the results file is read, so a rebuild
   can't bring the old scores back. Rows: [id, day, home, away, home pts, away pts, neutral, conference, elo, elo, postseason, tournament]. */
export const RESFIX_V = 1;
export function resultsFix(GH, F, idOf) {
  const n = { fix: 0, open: 0, add: 0, drop: 0 }; if (!GH || !GH.seasons || !F) return n;
  const pair = r => [r[2], r[3]].map(String).sort().join("|"), near = (a, b) => Math.abs(new Date(a) - new Date(b)) <= 864e5 * 1.5;
  for (const [y, rows] of Object.entries(GH.seasons)) { const fx = (F.fix || {})[y] || {}, op = new Set((F.open || {})[y] || []), dr = new Set((F.drop || {})[y] || []);
    for (const r of rows) { const f = fx[r[0]]; if (f && (r[4] !== f[0] || r[5] !== f[1])) { r[4] = f[0]; r[5] = f[1]; n.fix++ } else if (op.has(r[0]) && r[4] === 0 && r[5] === 0) { r[4] = r[5] = null; n.open++ } }
    if (dr.size) { const k = rows.filter(r => !dr.has(r[0])); n.drop += rows.length - k.length; GH.seasons[y] = k }
    const L = GH.seasons[y], have = {}; for (const r of L) (have[pair(r)] = have[pair(r)] || []).push(r[1]);
    for (const [g, day, h, a, hp, ap, neu, cf, post, tour] of (F.add || {})[y] || []) { const H = idOf(h), A = idOf(a); if (H == null || A == null) continue; const k = [H, A].map(String).sort().join("|");
      if ((have[k] || []).some(d => near(d, day))) continue; L.push(["e" + g, day, H, A, hp, ap, neu, cf, null, null, post, tour]); (have[k] = have[k] || []).push(day); n.add++ }
    if (((F.add || {})[y] || []).length) L.sort((p, q) => String(p[1]).localeCompare(String(q[1]))) }
  return n }
