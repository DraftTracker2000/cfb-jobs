/* One basketball game's referee line from ESPN's game summary (Oct 21 — the owner: referees "for college basketball and nba"): shared by the
   worker (every finished game it keeps) and the basketball data job (last season's games, read once).
   → [date, home abbr, away abbr, home pts, away pts, home fouls, away fouls, home FTA, away FTA, neutral 1|0, total line, home spread, officials[], home ESPN id, away ESPN id]
   or null when the game isn't final or lists no officials. The spread is the home team's (negative = home favored), from ESPN's betting
   line ("ARIZ -8.5"). */
export const BB_REF_COLS = ["date", "home", "away", "hs", "as", "hF", "aF", "hFTA", "aFTA", "neutral", "total", "spread", "refs", "hId", "aId"];
/* one official, one spelling (Dec 15, data audit #53): ESPN writes some names two ways — a double space (Nate  Green, Tony  Crisp) or the initials
   with and without dots (JB DeRosa, J.B. DeRosa). "Jr." is never dropped: Robert Riley and Robert Riley Jr. worked the same day 66 times. */
const REF_SAME = { "Williset Del Valle": "Williset del Valle" };
export const refNm = n => { n = String(n || "").replace(/\s+/g, " ").trim(); n = n.replace(/^([A-Z])\.?([A-Z])\.?(?= [A-Z])/, "$1.$2."); return REF_SAME[n] || n };
export function bbRefRow(j) {
  const co = ((j && j.header && j.header.competitions) || [])[0] || {}, cs = co.competitors || [], st = ((co.status || {}).type || {}).state;
  if (st !== "post" || ((co.status || {}).type || {}).completed === false) return null;   /* called off is "post" too (Chicago's wet court, Jan 8, 2026) */
  const off = ((j.gameInfo || {}).officials || []).map(o => refNm(o.displayName || o.fullName)).filter(Boolean);
  if (!off.length) return null;
  const side = h => cs.find(x => x.homeAway === h) || {}, H = side("home"), A = side("away"), ab = T => ((T.team || {}).abbreviation) || "";
  const tstat = (T, re) => { const tb = ((j.boxscore || {}).teams || []).find(t => String((t.team || {}).id) === String((T.team || {}).id)); const s = tb && (tb.statistics || []).find(x => re.test(x.name || ""));
    return s ? String(s.displayValue) : null };
  const n = v => { const x = parseFloat(v); return isFinite(x) ? x : null }, fta = T => { const v = tstat(T, /^freeThrowsMade-freeThrowsAttempted$/); return v && v.includes("-") ? n(v.split("-")[1]) : null };
  const pc = (j.pickcenter || [])[0] || {}; let sp = null;
  { const m = String(pc.details || "").match(/^([A-Z0-9&.'-]+)\s+(-?\d+(?:\.\d+)?)$/); if (m) { const v = +m[2]; sp = m[1] === ab(H) ? v : m[1] === ab(A) ? -v : null } else if (/^even|pk/i.test(String(pc.details || ""))) sp = 0 }
  return [String(co.date || "").slice(0, 10), ab(H), ab(A), n(H.score), n(A.score), n(tstat(H, /^fouls$/)), n(tstat(A, /^fouls$/)), fta(H), fta(A), co.neutralSite ? 1 : 0, n(pc.overUnder), sp, off, String((H.team || {}).id || ""), String((A.team || {}).id || "")];
}
/* an NBA game two of the 30 clubs played (ESPN's ids 1 to 30): All-Star teams have higher ids, and 0-0 is a night called off (Dec 26) */
export const nbaClubs = r => !(+r.hId > 30 || +r.aId > 30 || (r.hs === 0 && r.as === 0));
