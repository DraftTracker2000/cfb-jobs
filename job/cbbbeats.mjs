/* College basketball bad beats, the day's list (Dec 3 — the owner's pick, 8:07 am: "Yes, add it to the job"). The same read as the line under each
   finished game's chart on the site (bbBeatLine in public/cbb/index.html): the score with 2:00 left in the 2nd half against the final, on the closing
   spread and total; a flip of either side is a bad beat. Read from the plays the play-by-play pass already downloads (job/cbbpbp.mjs calls onGame
   for each new finished game), so no extra CBBD calls. Pack p{S}_cbb-beats = { v, at, season, b: { gameId: { d, h, a, hs, as, sp, ou, s0, s1, t0,
   t1, lt, lsec, lper, ltype } } } — s/t: who was covering / over-under at 2:00 left (0) and at the end (1), +1 home cover or over, −1 away or
   under, 0 push; lt: the team that scored last, lsec / lper its clock, ltype CBBD's play type. */
export const BEATS_V = 1;
const st = (d, l) => d > l ? 1 : d < l ? -1 : 0;
export function beatOf(g, plays) {
  if (!g || !g.ln || (g.ln.sp == null && g.ln.ou == null) || g.hs == null || g.as == null) return null;
  const L = (plays || []).filter(p => p.period >= 1).sort((a, b) => a.period - b.period || (+b.secondsRemaining || 0) - (+a.secondsRemaining || 0) || (a.id || 0) - (b.id || 0));
  if (L.length < 20) return null;
  const last = L[L.length - 1], hs = +last.homeScore, as = +last.awayScore; if (hs !== +g.hs || as !== +g.as) return null;   // the plays have to end on the final
  const late = p => p.period > 2 || (p.period === 2 && (+p.secondsRemaining || 0) < 120);
  let h = 0, a = 0; for (const p of L) if (!late(p)) { h = +p.homeScore || 0; a = +p.awayScore || 0 }
  const sp = g.ln.sp, ou = g.ln.ou, s0 = sp != null ? st(h - a, -sp) : 0, s1 = sp != null ? st(hs - as, -sp) : 0, t0 = ou != null ? st(h + a, ou) : 0, t1 = ou != null ? st(hs + as, ou) : 0;
  if (s0 === s1 && t0 === t1) return null;
  let ph = h, pa = a, lp = null; for (const p of L) if (late(p) && (+p.homeScore !== ph || +p.awayScore !== pa)) { lp = { p, tm: +p.homeScore !== ph ? g.h : g.a }; ph = +p.homeScore; pa = +p.awayScore }
  if (!lp) return null;
  return { d: String(g.d || "").slice(0, 10), h: g.h, a: g.a, hs, as, sp, ou, s0, s1, t0, t1, lt: lp.tm, lsec: +lp.p.secondsRemaining || 0, lper: lp.p.period, ltype: lp.p.playType || "" };
}
