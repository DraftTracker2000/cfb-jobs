/* Called back (Dec 24, 2026 — his yes to the picture, 6:57 pm; docs/plans/taken-off): the touchdowns and the gains of 20 yards or more that a flag on a man's own team wiped out or cut short.
   → p<Y>_nfl-calledback { v, s, cols, r }, this season's regular season, one row a play. The page gives each man his: the catch, the run, the throw.
   Out: two-point tries, kicks, a call changed on replay (only what stood after it counts), a touchdown that stood with a flag after it, and a play with laterals (whose yards aren't one man's). */
export const CB_NEED = ["game_id", "week", "season_type", "posteam", "defteam", "desc", "play_type", "penalty", "penalty_team", "penalty_type", "penalty_player_name", "yards_gained", "two_point_attempt", "passer_id", "receiver_id", "rusher_id", "passer_player_id", "receiver_player_id", "rusher_player_id"];
/* got: the yards that counted · td 1: it was a touchdown · np 1: the whole play was wiped out (the catch too) */
export const CB_COLS = ["week", "team", "opp", "kind", "by", "to", "yards", "got", "td", "np", "flag", "on"];
const NM = "(\\d+-[A-Z][\\w'.\\-]*(?: (?:St\\. )?[A-Z][\\w'\\-]+\\.?)*?)";
const PASS = new RegExp(NM + " pass (?:(?:short|deep) )?(?:(?:left|middle|right) )?to " + NM + "(?= |$)(?:(?! for ).)*? for (-?\\d+) yards?"), RUN = new RegExp(NM + " (?:scrambles|up the middle|left|right)(?= )(?:(?! for ).)*? for (-?\\d+) yards?");
const id = (...L) => L.find(x => x && x !== "NA") || null;
/* what the play was in its own words: { kind, by, to, yards, td } with the men as the words name them ("33-B.Tuten"), or null */
export function readCalled(o) { let t = String(o.desc || "").split(/\.? (?:PENALTY|Penalty) on /)[0]; if (t.includes("REVERSED")) t = t.split(/REVERSED\.?/).pop(); if (/Lateral/.test(t)) return null;
  const td = t.includes("NULLIFIED") || (t.includes("TOUCHDOWN") && o.play_type === "no_play"), m = PASS.exec(t); if (m) return { kind: "pass", by: m[1], to: m[2], yards: +m[3], td }; const q = RUN.exec(t); return q ? { kind: "run", by: q[1], to: null, yards: +q[2], td } : null }
export function calledBack(plays) { const WHO = {}, out = [], open = [];
  /* a man's id is on the play; the few it isn't on have it on their other plays: "KC|15-P.Mahomes" */
  const say = (o, tag, i) => { if (tag && i) WHO[o.posteam + "|" + tag] = i };
  for (const o of plays) { if (o.season_type !== "REG" || o.two_point_attempt === "1" || !/^(no_play|run|pass)$/.test(o.play_type || "")) continue; const x = readCalled(o); if (!x) continue;
    const by = x.kind === "pass" ? id(o.passer_player_id, o.passer_id) : id(o.rusher_player_id, o.rusher_id, o.passer_id), to = x.kind === "pass" ? id(o.receiver_player_id, o.receiver_id) : null; say(o, x.by, by); say(o, x.to, to);
    if (o.penalty !== "1" || o.penalty_team !== o.posteam) continue; const np = o.play_type === "no_play", got = np ? 0 : +o.yards_gained || 0; if (!x.td && x.yards - got < 20) continue;
    open.push([o, x, by, to, got, np]) }
  for (const [o, x, by, to, got, np] of open) out.push([+o.week, o.posteam, o.defteam, x.kind, by || WHO[o.posteam + "|" + x.by] || null, x.to ? to || WHO[o.posteam + "|" + x.to] || null : null, x.yards, got, x.td ? 1 : 0, got === 0 && /No Play/.test(o.desc) ? 1 : 0, id(o.penalty_type), id(o.penalty_player_name)]);
  return out }
