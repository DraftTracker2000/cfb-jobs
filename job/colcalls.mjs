/* College coaches' 4th-down calls, this season (Nov 16 — the owner, 7:29 pm: "i was thinking about it for college too"; 7:32 pm: "yes it should
   be on the site"). Seasons 2014 on were counted once into public/data/cfb-team-calls.json (docs/research/patternhunt3/colcalls.mjs); this keeps
   the season in progress current: CFBD's plays week by week through the site's data door, counted the same way, into p<season>_col-calls
   { v, at, season, cols, r: [[team, season, …counts]] }. The page uses this pack's rows for this season in place of the file's.
   Counting, per offense: n4 4th downs where it ran, passed, punted or tried a field goal, leaving out the last 5:00 of the 4th quarter,
   overtime and plays with the score more than 21 apart · go / cv went for it, converted (gained the distance or scored) · sn / sgo / scv the
   same on 4th-and-1–2 from its own 40 on · run / runm, pass / passm by kind (a sack is a pass). Two-point tries aren't counted. */
import { gzipSync } from "node:zlib";
import { colDriveAdd, driveOut, driveModel } from "./drives.mjs";
export const COLC_COLS = ["team", "season", "g", "n4", "go", "cv", "sn", "sgo", "scv", "run", "runm", "pass", "passm"];
const RUN = /^(Rush|Rushing Touchdown)$/, PASS = /^(Pass Reception|Pass Completion|Pass Incompletion|Passing Touchdown|Sack|Pass Interception Return|Interception|Interception Return Touchdown)$/,
  PICK = /Interception/,   /* a pass picked off never converts (Dec 15, data audit #54): "Interception Return Touchdown" ends in Touchdown too, and the feed's yards on any pick are the defender's return */
  KICK = /^(Punt|Punt Return|Punt Return Touchdown|Punt Team Fumble Recovery|Blocked Punt|Blocked Punt Touchdown|Field Goal Good|Field Goal Missed|Blocked Field Goal|Blocked Field Goal Touchdown|Missed Field Goal Return|Missed Field Goal Return Touchdown)$/;
/* (Dec 24) the feed files a punt that's run back under its own name (1,820 this season, 780 last, a handful before), and a play that ends in a fumble under who got the ball: then the play's own words say what was called
   (a touchdown's text ends with the extra point, "(Smith KICK)", which isn't the call). A completion is "Pass Completion" in some games since 2025.
   A fumble the other side gets never converts, whatever the yards say, and its "Touchdown" is theirs */
const FUM = /^Fumble/, OWN = /^Fumble Recovery \(Own\)/;
export const callOf = p => { const pt = p.playType || ""; if (RUN.test(pt)) return "run"; if (PASS.test(pt)) return "pass"; if (KICK.test(pt)) return "kick"; if (!FUM.test(pt)) return "";
  const t = String(p.playText || "").replace(/\([^()]*\bkick[^()]*(\)|$)/gi, " "); return /\bkick-?off|kicks off/i.test(t) ? "" : /\bpunt|field goal/i.test(t) ? "kick" : /\bsack|\bpass/i.test(t) ? "pass" : /\b(run|rush)/i.test(t) ? "run" : "" };
export function colCallsAdd(X, p, season) {
  const t = p.offense; if (!t) return; const k = t + "|" + season, x = X[k] = X[k] || { gs: new Set(), v: new Array(COLC_COLS.length - 2).fill(0) }, add = n => x.v[COLC_COLS.indexOf(n) - 2]++;
  if (p.gameId) x.gs.add(p.gameId);
  if (p.down !== 4) return; const pt = p.playType || "", c = callOf(p), run = c === "run", pass = c === "pass"; if (!c) return;
  const per = +p.period, clk = p.clock ? (+p.clock.minutes || 0) * 60 + (+p.clock.seconds || 0) : 900, mg = Math.abs((+p.offenseScore || 0) - (+p.defenseScore || 0));
  if (per >= 5 || (per === 4 && clk < 300) || mg > 21) return;
  const go = run || pass, cv = go && !PICK.test(pt) && !(FUM.test(pt) && !OWN.test(pt)) && (/Touchdown$/.test(pt) || (+p.yardsGained || 0) >= (+p.distance || 99)), short = (+p.distance) <= 2 && (+p.yardsToGoal) <= 60;
  add("n4"); if (go) { add("go"); if (cv) add("cv"); add(run ? "run" : "pass"); if (cv) add(run ? "runm" : "passm") }
  if (short) { add("sn"); if (go) { add("sgo"); if (cv) add("scv") } }
}
export const colCallsRows = X => Object.entries(X).map(([k, x]) => { const [t, s] = k.split("|"); x.v[0] = x.gs.size; return [t, +s, ...x.v] });
export async function colCallsSeason({ site, token, api, season, log = console.log }) {
  const get = async p => { for (let k = 0; k < 3; k++) { try { const r = await fetch(site + "/api/cfbd?path=" + encodeURIComponent(p), { headers: { Authorization: "Bearer " + token } }); if (r.ok) return await r.json() } catch (e) { } await new Promise(r => setTimeout(r, 2000 * (k + 1))) } return null };
  /* (Dec 23) each team's drives, from the same plays (no call of its own): p<season>_col-calls.dch = { n, t: { team: [offense, defense] } }, for the chance of a score on this drive.
     A season starts from the one before it: this file's own when it holds that season, else that season's pack */
  let M = null, prior = null; const DX = {}; try { M = await driveModel(site, "cfb"); prior = M.season === season ? M.prior : M.season === season - 1 ? M.teams : null;
    if (!prior) { const r = await fetch(`${site}/api/pack/p${season - 1}_col-calls`, { headers: { Authorization: "Bearer " + token } }), k = r.ok ? await r.json() : null; prior = k && k.dch && k.dch.t } } catch (e) { M = null; log("college calls: drive ratings: " + e.message) }
  const FBS = M ? { ...M.teams, ...prior } : {};
  const X = {}; let weeks = 0;
  for (const [st, W] of [["regular", 16], ["postseason", 1]]) for (let w = 1; w <= W; w++) { const P = await get(`/plays?year=${season}&week=${w}&seasonType=${st}`); if (!P || !P.length) continue; weeks++; for (const p of P) { colCallsAdd(X, p, season); if (M) colDriveAdd(DX, p, FBS) } }
  const r = colCallsRows(X); if (r.length < 100) { log(`college calls: ${season} came out short (${r.length} teams, ${weeks} weeks) — not written`); return null }
  let dch = null; if (M && prior) try { dch = driveOut(M, DX, prior) } catch (e) { log("college calls: drive ratings: " + e.message) } if (dch && M.season === season) { const g = Object.keys(dch.t).filter(t => M.teams[t]).map(t => Math.abs(dch.t[t][0] - M.teams[t][0])).sort((a, b) => a - b); log(`college calls: drive ratings · ${dch.n} drives, ${Object.values(DX).filter(d => d.y === 2).length} touchdowns, ${Object.keys(dch.t).length} teams · from the file's: middle ${g[g.length >> 1]}, most ${g[g.length - 1]}`); if (!(g[g.length >> 1] < .15)) { log("college calls: drive ratings are too far from the file's — not written"); dch = null } }
  const name = `p${season}_col-calls`, gz = gzipSync(Buffer.from(JSON.stringify({ v: 1, at: Date.now(), season, cols: COLC_COLS, r, ...(dch ? { dch } : {}) })));
  const u = await api("PUT", `/api/pack/${name}`, { raw: true, body: gz, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
  await api("PUT", "/api/pack-index", { body: { [name]: { sha: u.sha, bytes: u.bytes, at: Date.now() } } });
  return { name, teams: r.length, weeks, bytes: u.bytes };
}
