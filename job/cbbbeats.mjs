/* College basketball bad beats, the day's list (Dec 3 — the owner's pick, 8:07 am: "Yes, add it to the job"). The same read as the line under each
   finished game's chart on the site (bbBeatLine in public/cbb/index.html): the score with 2:00 left in the 2nd half against the final, on the closing
   spread and total; a flip of either side is a bad beat. Read from the plays the play-by-play pass already downloads (job/cbbpbp.mjs calls onGame
   for each new finished game), so no extra CBBD calls. Pack p{S}_cbb-beats = { v, at, season, b: { gameId: { d, h, a, hs, as, sp, ou, s0, s1, t0,
   t1, lt, lsec, lper, ltype } } } — s/t: who was covering / over-under at 2:00 left (0) and at the end (1), +1 home cover or over, −1 away or
   under, 0 push; lt: the team that scored last, lsec / lper its clock, ltype CBBD's play type.
   v2 (Dec 15 — the owner, 8:50 pm: "there are 630 bad beats this season?", and his pick "1 in 4 chance or less"): a flip counts only when it had a
   25% chance or less from the score with 2:00 left. Late scoring carries most games just under the total over it anyway. The chances come from
   finished seasons (job/bad-beats.json, the same file as public/data/bad-beats.json; docs/research/bad-beats-dec15/). ps / pt: the chance of the
   spread's and the total's flip; h2 / a2: the score with 2:00 left. A flip that was likely is left out (s1 = s0, t1 = t0). */
import { readFileSync } from "node:fs";
export const BEATS_V = 2;
export const BEAT_T = JSON.parse(readFileSync(new URL("./bad-beats.json", import.meta.url), "utf8"));
/* T: one sport's table; the score at 2:00, the home line, the total, and each side's state then and at the end → the two chances, in percent */
export function beatOdds(T, h, a, sp, ou, o) {
  const at = (R, k) => k <= 0 ? 100 : R[k - 1] || 0, nd = (c, push) => push ? Math.ceil(c) : Math.floor(c) + 1, m = h - a, i = Math.min(Math.abs(m), T.pts.length - 1);
  return [o.s0 !== o.s1 ? at(T[(o.s1 || -o.s0) * (m >= 0 ? 1 : -1) > 0 ? "up" : "dn"][i], nd(Math.abs(m + sp), o.s1 === 0)) : null, o.t0 !== o.t1 ? at(T.pts[i], nd(ou - h - a, o.t1 === 0)) : null] }
/* keeps only the unlikely flips; null when neither is */
export function beatKeep(T, max, h, a, sp, ou, o) { const [ps, pt] = beatOdds(T, h, a, sp, ou, o), s = ps != null && ps <= max, t = pt != null && pt <= max; if (!s && !t) return null;
  return { ...o, s1: s ? o.s1 : o.s0, t1: t ? o.t1 : o.t0, ps: s ? ps : null, pt: t ? pt : null } }
const st = (d, l) => d > l ? 1 : d < l ? -1 : 0;
export function beatOf(g, plays) {
  if (!g || !g.ln || (g.ln.sp == null && g.ln.ou == null) || g.hs == null || g.as == null) return null;
  const L = (plays || []).filter(p => p.period >= 1).sort((a, b) => a.period - b.period || (+b.secondsRemaining || 0) - (+a.secondsRemaining || 0) || (a.id || 0) - (b.id || 0));
  if (L.length < 20) return null;
  const last = L[L.length - 1], hs = +last.homeScore, as = +last.awayScore; if (hs !== +g.hs || as !== +g.as) return null;   // the plays have to end on the final
  const late = p => p.period > 2 || (p.period === 2 && (+p.secondsRemaining || 0) < 120);
  let h = 0, a = 0; for (const p of L) if (!late(p)) { h = +p.homeScore || 0; a = +p.awayScore || 0 }
  const sp = g.ln.sp, ou = g.ln.ou, s0 = sp != null ? st(h - a, -sp) : 0, s1 = sp != null ? st(hs - as, -sp) : 0, t0 = ou != null ? st(h + a, ou) : 0, t1 = ou != null ? st(hs + as, ou) : 0;
  const K = beatKeep(BEAT_T.cbb, BEAT_T.max, h, a, sp, ou, { s0, s1, t0, t1 }); if (!K) return null;
  let ph = h, pa = a, lp = null; for (const p of L) if (late(p) && (+p.homeScore !== ph || +p.awayScore !== pa)) { lp = { p, tm: +p.homeScore !== ph ? g.h : g.a }; ph = +p.homeScore; pa = +p.awayScore }
  if (!lp) return null;
  return { d: String(g.d || "").slice(0, 10), h: g.h, a: g.a, hs, as, sp, ou, ...K, h2: h, a2: a, lt: lp.tm, lsec: +lp.p.secondsRemaining || 0, lper: lp.p.period, ltype: lp.p.playType || "" };
}
/* a season's list from before v2 (no score at 2:00 on it): the score is read from the open play file and each row judged again, with no CBBD calls.
   rows: [{ game_id, period_number, clock_minutes, clock_seconds, home_score, away_score }]. A game the file doesn't have yet keeps its row marked
   w: 1 (the page leaves it out) and is looked for again on the next run. */
export function rejudge(BT, rows, sidOf) {
  const at2 = {}, fin = {}; for (const r of rows || []) { const p = +r.period_number, s = (+r.clock_minutes || 0) * 60 + (+r.clock_seconds || 0), k = String(r.game_id), up = M => { const x = M[k] = M[k] || [0, 0]; x[0] = Math.max(x[0], +r.home_score || 0); x[1] = Math.max(x[1], +r.away_score || 0) };
    up(fin); if (!(p > 2 || (p === 2 && s < 120))) up(at2) }
  /* at neutral sites ESPN and CBBD can name opposite home teams: the final says which way round; a file that doesn't end on our final isn't used */
  const score = (b, k) => { const x = at2[k], f = fin[k]; return !x ? null : f[0] === b.hs && f[1] === b.as ? x : f[0] === b.as && f[1] === b.hs ? [x[1], x[0]] : null };
  let kept = 0, out = 0, wait = 0; for (const [gid, b] of Object.entries(BT.b)) { if (b.h2 != null) { kept++; continue } const x = score(b, String(sidOf[gid])); if (!x) { b.w = 1; wait++; continue }
    const K = beatKeep(BEAT_T.cbb, BEAT_T.max, x[0], x[1], b.sp, b.ou, { s0: b.sp != null ? st(x[0] - x[1], -b.sp) : 0, s1: b.s1, t0: b.ou != null ? st(x[0] + x[1], b.ou) : 0, t1: b.t1 });
    if (!K) { delete BT.b[gid]; out++; continue } delete b.w; Object.assign(b, K, { h2: x[0], a2: x[1] }); kept++ }
  BT.v = BEATS_V; return { kept, out, wait } }
/* WHAT COULD'VE BEEN (Dec 19 — the owner, 4:23 pm: "yeah i’d want a what could’ve been section"; 5:28 pm, his rule "the recommended"): the side that
   lost against the line took the game's last shot (free throws too) or made its last turnover, behind or tied just before it, within 3 of covering.
   BT.w = { gameId: { d, h, a, hs, as, sp, t: 1 home / 0 away had the ball, m: that side's margin just before } }; BT.wc = { gameId: 1 } for each
   finished game with a line that has been looked at, so it's judged once. */
export const WCB_TO = /turnover|traveling|offensive foul|bad pass|lost ball|out of bounds|shot clock|3-second|double dribble|kicked ball|backcourt|palming|offensive charge/i;
/* the rule on a game with a line: hasHome, the home lead just before → the row or null */
export function wcbHit(g, hasHome, lead) { const sp = g && g.ln ? g.ln.sp : null; if (sp == null || g.hs == null || g.as == null || lead == null) return null;
  const m = hasHome ? lead : -lead, fin = hasHome ? g.hs - g.as : g.as - g.hs, ln = hasHome ? sp : -sp; if (m > 0 || fin + ln >= 0) return null; const need = -(m + ln);
  return need > 0 && need <= 3 ? { d: String(g.d || "").slice(0, 10), h: g.h, a: g.a, hs: +g.hs, as: +g.as, sp, t: hasHome ? 1 : 0, m } : null }
/* from CBBD's plays (the play-by-play pass, new finished games): the last shot or turnover and the score on the play before it */
export function wcbOf(g, plays) {
  if (!g || !g.ln || g.ln.sp == null || g.hs == null || g.as == null) return { seen: 0 };
  const L = (plays || []).filter(p => p.period >= 1).sort((a, b) => a.period - b.period || (+b.secondsRemaining || 0) - (+a.secondsRemaining || 0) || (a.id || 0) - (b.id || 0));
  if (L.length < 20) return { seen: 0 }; const z = L[L.length - 1]; if (+z.homeScore !== +g.hs || +z.awayScore !== +g.as) return { seen: 0 };
  let i = L.length - 1; while (i >= 0 && !(L[i].isHomeTeam != null && (L[i].shootingPlay || L[i].shotInfo || /Turnover/i.test(L[i].playType || "")))) i--;
  if (i < 0) return { seen: 1, w: null }; const lead = i > 0 ? (+L[i - 1].homeScore || 0) - (+L[i - 1].awayScore || 0) : 0;
  return { seen: 1, w: wcbHit(g, !!L[i].isHomeTeam, lead) } }
/* this season so far, from the open play file (no CBBD calls). rows: [{ game_id, game_play_number, type_text, team_id, home_team_id, shooting_play,
   home_score, away_score }] (ESPN ids); sidOf: our game id → ESPN's. At neutral sites ESPN and CBBD can name opposite home teams: the final says
   which way round, and a game whose file doesn't end on our final is left to be looked at again. */
export function wcbFill(BT, rows, GBY, sidOf) { BT.w = BT.w || {}; BT.wc = BT.wc || {};
  const E = {}; for (const r of rows || []) (E[String(r.game_id)] = E[String(r.game_id)] || []).push(r);
  let looked = 0, hits = 0; for (const [gid, g] of Object.entries(GBY)) { if (BT.wc[gid] || !g || !g.ln || g.ln.sp == null || g.hs == null || g.as == null) continue;
    const gone = Date.parse(g.d) < Date.now() - 10 * 864e5;   /* a game the file still can't match after 10 days is let go, so the file isn't read every run for it */
    const R = E[String(sidOf[gid])]; if (!R || R.length < 20) { if (gone) BT.wc[gid] = 2; continue } R.sort((a, b) => +a.game_play_number - +b.game_play_number);
    let fh = 0, fa = 0; for (const r of R) { fh = Math.max(fh, +r.home_score || 0); fa = Math.max(fa, +r.away_score || 0) }
    const flip = fh === +g.hs && fa === +g.as ? false : fh === +g.as && fa === +g.hs ? true : null; if (flip === null) { if (gone) BT.wc[gid] = 2; continue }
    let i = R.length - 1; while (i >= 0 && !(R[i].team_id != null && String(R[i].team_id) !== "NA" && (R[i].shooting_play === true || R[i].shooting_play === "true" || WCB_TO.test(R[i].type_text || "")))) i--;
    BT.wc[gid] = 1; looked++; if (i < 0) continue;
    const eh = String(R[i].team_id) === String(R[i].home_team_id), lead = i > 0 ? (+R[i - 1].home_score || 0) - (+R[i - 1].away_score || 0) : 0;
    const w = wcbHit(g, flip ? !eh : eh, flip ? -lead : lead); if (w) { BT.w[gid] = w; hits++ } }
  return { looked, hits } }
