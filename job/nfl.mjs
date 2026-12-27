/* The NFL side (Sept 28–29): built straight from nflverse's own files (CC BY 4.0) — no Pro Football Reference,
   OverTheCap, FTN or Next Gen Stats. Runs in the data job (modes "nfl" = this season and last, "nflhistory" = 1999 on)
   and writes packs the board reads:

     p<Y>_nfl-games        every game 1999 on: teams, score, site, rest, closing spread/total/moneylines, coaches, roof,
                           surface, weather, stadium, starting QBs
     p<Y>_nfl-players      every QB/RB/WR/TE who played 1999 on: bio, college, draft, years, headshot, jersey (Oct 31: this season's weekly roster, else the players file)
     p<Y>_nfl-logs-<S>     one season of game logs for those players (regular season and playoffs)
     p<Y>_nfl-pbp-<S>      one season of play-by-play boiled down: passing zones (air yards × direction) for every passer,
                           receiver and defense; late-and-close, third down and red zone lines; runs by direction;
                           each game's score at the half, after three quarters, and its low and high point
                           and each offense's play-call tendencies (team.tend: pass calls by down × distance, run and throw direction,
                           depth, shotgun, no huddle, red zone — Oct 28)
                           and QB short yardage (qsy: designed QB runs on 3rd/4th and 1 and at the goal line 1–2, sneaks = up the middle)
                           and each offense's 4th-down tries (t4) — Oct 31
     p<Y>_nfl-hunt         pattern hunt 1 (Oct 31): each defense against the QBs' own level, each team's TE share of targets, the targets
                           each team lost to departures and every WR/TE/RB who changed teams — every season (huntSeason, huntMerge)
     p<Y>_nfl-picks        who owns each pick of the next three drafts (trades read from ESPN's transaction feed)
     p<Y>_nfl-teams        each season's defense: yards allowed a game (pass, run), points, and FBS-style ranks
     p<Y>_nfl-depth        this week's depth charts (offense, OL and defense), the injury report, who's on reserve, and rookies;
                           spec[t] = the long snapper and holder (LS, H) outside teams[t]; jersey[gsis] for everyone on a roster this week (Oct 31)
     p<Y>_nfl-dplayers     every defender 1999 on (DL, LB, DB): bio, college, draft
     p<Y>_nfl-def-<S>      one season of defensive game logs (tackles, TFL, sacks, QB hits, INT, passes defended, forced fumbles)
                           The pbp pack also carries each defender's plays by zone and side (df), each game's runs by gap (team.gapG)
                           and each game's starting line from the depth chart (ol) — Sept 30

   Every line is a plain array to keep the files small; the column lists sit at the top of each pack ("cols"). */

import { CB_NEED, CB_COLS, calledBack } from "./calledback.mjs";
import { TK_NEED, TK_COLS, tookOver } from "./tookover.mjs";
import { TW_NEED, twoWays } from "./twoways.mjs";
import { anySeason } from "./anyseason.mjs";
import { BC_NEED, BC_COLS, TO_NEED, bounces, turnovers } from "./bounces.mjs";
import { nflCoachScoresOf } from "./nflco.mjs";
import { nflGmScoresOf } from "./nflgm.mjs";
import { nflDriveAdd, driveOut, driveModel, toAdd, toOut } from "./drives.mjs";
import { gunzipSync, gzipSync } from "node:zlib";
import { fixCoaches } from "./staff.mjs";
import { coachOf } from "./nflcoaches.mjs";
import { startersFix, snapAdd, SNAP_COLS } from "./nflstarters.mjs";
import { pickPack } from "./picks.mjs";
import { contractPack } from "./contracts.mjs";
import { classify, notHurt } from "./avail.mjs";
import { wpNfl, wpCurve, wpKeep } from "./wp.mjs";
import { dynFeatures } from "./dyn.mjs";
import { nflTags, tagDays, etDay } from "./tagdays.mjs";
import { NEED as NEXT_NEED, nextMen, nextPack } from "./nextman.mjs";
import { raiseClass, raiseSnaps, raisePack } from "./raisewatch.mjs";
import { TGT_FROM, TGT_TO, TFL_FROM, TFL_TO, targetMen, fillPlays, targetSums, fillLines, fillTfl, tflSums, fillTflLines, epaSpread, epaPlays, epaLines, EPA_OLD, qbSpread } from "./nfltargets.mjs";
import { RING_COLS, ringMen, ringTeam } from "./nflrings.mjs";
import { KEY_COLS, keyRules, keyAdd, keySum, keyPack, cbPack, koMs } from "./nflkeys.mjs";
import { TAG_COLS, tagAdd, tagPack, tagWeek, weekDone } from "./teamtags.mjs"; import { PTAG_COLS, ptagAdd, ptagPack } from "./playertags.mjs";

const NF = "https://github.com/nflverse/nflverse-data/releases/download/";
const SKILL = new Set(["QB", "RB", "FB", "WR", "TE", "HB"]);
const FIRST = 1999;
/* defense (Sept 30: defensive profiles from the depth chart page, DROY/DPOY, defensive leaders) */
const DGRP = p => { p = (p || "").toUpperCase(); return /^(DE|DT|NT|DL|EDGE)$/.test(p) ? "DL" : /^(LB|OLB|ILB|MLB)$/.test(p) ? "LB" : /^(CB|DB|S|FS|SS|SAF)$/.test(p) ? "DB" : null };

/* a season's depth-chart and weekly-stats files are each read by more than one builder in a row (logs, starting line, starts, this week's
   chart): keep the last one of each */
const MEMO = {};
async function get(path, log) {
  const k = (path.match(/^(depth_charts|stats_player|pbp|weekly_rosters)\//) || [])[1];
  if (k) { if (MEMO[k] && MEMO[k].path === path) return MEMO[k].txt; let txt = await get0(path, log); if (k === "depth_charts") txt = await depthIdFix(path, txt, log); if (k === "pbp" || k === "stats_player") txt = await tgtFix(path, txt, log); MEMO[k] = { path, txt }; return txt }
  return get0(path, log);
}
/* 2003–2008: the receiver of a missed throw, found in the written play, and the targets that follow from it; 2003–2011: tackles for loss (Dec 23, job/nfltargets.mjs). A file that can't be filled counts as one that didn't come, so a season
   already saved with its targets is never written over without them; the day the source has them itself, its own file is used as it is */
const TMEN = {}, EPA_WAS = {};
export async function tgtFix(path, txt, log) {
  const [, kind, y] = path.match(/(play_by_play|stats_player_week)_(\d{4})\.csv/) || [], S = +y; if (!txt) return txt;
  if (S === 1999 || S === 2000) { try { if (kind === "play_by_play") { const sp = epaSpread(txt); EPA_WAS[S] = sp; log && log(`nfl: EPA ${S}: a play spreads ${sp.toFixed(2)}, ${sp > EPA_OLD ? "the old ruler, put on the new one" : "the new ruler, left as it is"}`); return sp > EPA_OLD ? epaPlays(txt) : txt }
      if (EPA_WAS[S] == null) await get(`pbp/play_by_play_${S}.csv.gz`, log); if (EPA_WAS[S] == null) throw new Error("no plays"); return EPA_WAS[S] > EPA_OLD && txt.slice(0, txt.indexOf("\n")).includes("receiving_epa") ? epaLines(txt) : txt } catch (e) { log && log(`nfl: EPA ${S}: ${e.message}`); return null } }
  if (!(S >= TGT_FROM && S <= TFL_TO)) return txt;
  if (S <= TGT_TO) txt = await tgtFill(kind, S, txt, log); if (!txt || S < TFL_FROM) return txt;
  try { if (kind === "play_by_play") { const x = S <= 2007 ? fillTfl(txt) : { txt, n: 0, has: -1 }; if (x.n) log && log(`nfl: tackles for loss ${S}: ${x.n} worked out from the plays`); return x.txt }
    if (!txt.slice(0, txt.indexOf("\n")).includes("def_tackles_for_loss")) return txt;
    const t = await get(`pbp/play_by_play_${S}.csv.gz`, log); if (!t) throw new Error("no plays"); const x = fillTflLines(txt, tflSums(t)); if (x.had < 500 && x.n < 1500) throw new Error(`only ${x.n}`); if (x.n) log && log(`nfl: tackles for loss ${S}: ${x.had} → ${x.n}`); return x.txt } catch (e) { log && log(`nfl: ${S} left as it was, its tackles for loss couldn't be filled: ${e.message}`); return null }
}
async function tgtFill(kind, S, txt, log) {
  try { if (kind === "play_by_play") { const rt = await get0(`rosters/roster_${S}.csv`, log), ros = []; if (!rt) throw new Error("no roster"); rows(rt, ["gsis_id", "team", "last_name", "full_name", "jersey_number", "position"], o => ros.push({ ...o })); if (ros.length < 1000) throw new Error(`a roster of ${ros.length}`);
      const { M, n } = targetMen(txt, ros), x = fillPlays(txt, M); if (n.missed > 2000 && x.n < .9 * n.missed) throw new Error(`only ${x.n} of ${n.missed} found`); TMEN[S] = { M, pos: Object.fromEntries(ros.filter(r => r.gsis_id).map(r => [r.gsis_id, [r.full_name, r.position]])) };
      log && log(`nfl: missed throws ${S}: ${x.n} of ${n.missed} given their receiver (${n.catches} by his own catches, ${n.roster + n.name} by the roster, ${n.own} by the file's other column), ${n.nobody} name nobody, ${n.unfound} not found`); return x.txt }
    { let g = 0, c = 0; rows(txt, ["targets", "receptions"], o => { g += num(o.targets) || 0; c += num(o.receptions) || 0 }); if (g > c) return txt }   /* the source has them */
    const t = await get(`pbp/play_by_play_${S}.csv.gz`, log); if (!t || !TMEN[S]) throw new Error("no plays"); const x = fillLines(txt, S, targetSums(t, TMEN[S].M), TMEN[S].pos); if (x.now < 13000) throw new Error(`only ${x.now} targets`);
    log && log(`nfl: targets ${S}: ${x.was} → ${x.now}, ${x.add} lines for men thrown to without a catch`); return x.txt } catch (e) { log && log(`nfl: ${S} left as it was, its targets couldn't be filled: ${e.message}`); return null }
}
/* a dated depth chart (2025 on) can carry the wrong player's id: nflverse joins ESPN's chart to its players file by ESPN id, and a few
   ESPN ids sit on a long-retired namesake (Oct 6 audit: the Lions' rookie RT Blake Miller came through as a Blake Miller born in 1968; also
   James Thompson Jr., Anthony Lucas, Gary Smith III, Fred Davis II, Marlon Jones). An id whose player started 20+ years before this
   season, or one that isn't a gsis id at all, is swapped for the only recent player (rookie season in the last 4) with that exact name. */
const nkJ = x => String(x || "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z]/g, "");
export async function depthIdFix(path, txt, log) {
  const S = +((path.match(/_(\d{4})\.csv/) || [])[1]); if (!txt || !S || !/^dt,/.test(txt)) return txt;
  const pt = await get0("players/players.csv", log); if (!pt) return txt;
  const P = {}, recent = {}; rows(pt, ["gsis_id", "display_name", "rookie_season"], o => { if (!o.gsis_id) return; const r = num(o.rookie_season); P[o.gsis_id] = r;
    if (r != null && r >= S - 4) { const k = nkJ(o.display_name); (recent[k] = recent[k] || new Set()).add(o.gsis_id) } });
  const fix = {}; rows(txt, ["gsis_id", "player_name"], o => { const id = o.gsis_id; if (!id || id in fix) return;
    const bad = !/^00-\d{7}$/.test(id) || (P[id] != null && P[id] < S - 20); if (!bad) { fix[id] = null; return }
    const c = recent[nkJ(o.player_name)]; fix[id] = c && c.size === 1 ? [...c][0] : null });
  const sw = Object.entries(fix).filter(([a, v]) => v && v !== a); if (!sw.length) return txt;
  log && log(`nfl: depth ${S}: ${sw.length} wrong ids fixed (${sw.map(([a, b]) => a + "→" + b).join(", ")})`);
  for (const [a, b] of sw) txt = txt.split("," + a + ",").join("," + b + ",");
  return txt;
}
export async function get0(path, log) {
  if (process.env.NFL_LOCAL) {   /* testing: the files from a local folder, by name */
    const fs = await import("node:fs"), f = process.env.NFL_LOCAL + "/" + path.split("/").pop();
    if (!fs.existsSync(f)) { log && log("nfl: no local " + f); return null }
    const b = fs.readFileSync(f); return path.endsWith(".gz") ? gunzipSync(b).toString("utf8") : b.toString("utf8");
  }
  const r = await fetch(NF + path, { redirect: "follow" });
  if (!r.ok) { log && log(`nfl: ${path} → ${r.status}`); return null }
  const b = Buffer.from(await r.arrayBuffer());
  return path.endsWith(".gz") ? gunzipSync(b).toString("utf8") : b.toString("utf8");
}

/* CSV, one row at a time, keeping only the columns asked for (the play-by-play file has 370+ columns) */
export function rows(txt, want, cb) {
  if (!txt) return;
  let i = 0, n = txt.length, head = null, idx = null;
  const line = () => {
    const out = []; let f = "", q = false;
    for (; i < n; i++) {
      const c = txt.charCodeAt(i);
      if (q) { if (c === 34) { if (txt.charCodeAt(i + 1) === 34) { f += '"'; i++ } else q = false } else f += txt[i] }
      else if (c === 34) q = true;
      else if (c === 44) { out.push(f); f = "" }
      else if (c === 10 || c === 13) { if (c === 13 && txt.charCodeAt(i + 1) === 10) i++; i++; break }
      else f += txt[i];
    }
    out.push(f); return out;
  };
  head = line(); idx = {}; head.forEach((h, j) => idx[h] = j);
  const cols = want.map(w => idx[w]);
  while (i < n) {
    const a = line(); if (a.length < 2) continue;
    const o = {}; want.forEach((w, j) => { const v = cols[j] == null ? "" : a[cols[j]]; o[w] = v }); cb(o);
  }
}
const num = v => { if (v === "" || v == null || v === "NA") return null; const x = +v; return isFinite(x) ? x : null };
const r1 = v => v == null ? null : Math.round(v * 10) / 10, r2 = v => v == null ? null : Math.round(v * 100) / 100;

/* ── games ── */
const GAME_COLS = ["id", "season", "type", "week", "date", "time", "away", "awayScore", "home", "homeScore", "neutral", "awayRest", "homeRest",
  "awayML", "homeML", "spread", "total", "div", "roof", "surface", "temp", "wind", "awayCoach", "homeCoach", "stadium", "awayQB", "homeQB"];
/* Oct 26 audit (M2): nflverse's roof for games abroad is wrong for open-air grounds (the MCG, Stade de France and Munich's Allianz Arena
   came through as "dome"), so those games were called indoors, got no forecast and counted in the indoor splits. Open-air grounds abroad
   are "outdoors" whatever the file says; Frankfurt's and the Bernabéu's retractable roofs keep the file's open/closed when it has one. */
const OPEN_ABROAD = /tottenham|wembley|twickenham|allianz|bayern|olympiastadion|berlin|corinthians|s(ã|a)o paulo|maracan|melbourne|cricket ground|stade de france|azteca|banorte|croke|dublin/i;
export const fixRoof = (roof, stadium) => (stadium && OPEN_ABROAD.test(stadium) && roof !== "outdoors" ? "outdoors" : roof || null);
export async function games(log) {
  /* nflverse moved the schedule to games.csv.gz (Oct 6: the plain .csv started answering 404, and a run wrote an empty schedule) */
  const t = (await get("schedules/games.csv.gz", log)) || (await get("schedules/games.csv", log)); const out = [];
  rows(t, ["game_id", "season", "game_type", "week", "gameday", "gametime", "away_team", "away_score", "home_team", "home_score", "location", "away_rest", "home_rest",
    "away_moneyline", "home_moneyline", "spread_line", "total_line", "div_game", "roof", "surface", "temp", "wind", "away_coach", "home_coach", "stadium", "away_qb_id", "home_qb_id"], o => {
    const s = +o.season; if (!(s >= FIRST)) return;
    out.push([o.game_id, s, o.game_type, +o.week, o.gameday, o.gametime, o.away_team, num(o.away_score), o.home_team, num(o.home_score), o.location === "Neutral" ? 1 : 0,
      num(o.away_rest), num(o.home_rest), num(o.away_moneyline), num(o.home_moneyline), num(o.spread_line), num(o.total_line), num(o.div_game) ? 1 : 0,
      fixRoof(o.roof, o.stadium), o.surface || null, num(o.temp), num(o.wind), coachOf(o.game_id, o.away_team, o.away_coach), coachOf(o.game_id, o.home_team, o.home_coach), o.stadium || null, o.away_qb_id || null, o.home_qb_id || null]);
  });
  /* (the coach's name goes through job/nflcoaches.mjs: mid-season changes the schedule has wrong; Dec 2's three from 2000 moved there Dec 23) */
  return { cols: GAME_COLS, g: out };
}

/* ── players ── */
/* jersey (Oct 31, the owner OK'd: "our NFL packs should carry each player's jersey number"): added as the last column, so every reader that goes by
   "cols" (or by position) reads the other fields as before */
const PLAYER_COLS = ["gsis", "name", "pos", "college", "born", "ht", "wt", "draftYear", "round", "pick", "draftTeam", "rookie", "last", "team", "status", "espn", "headshot", "jersey"];
/* each player's jersey from this season's weekly rosters (the newest regular-season week he's on, not "cut" if he has another row that week);
   nflverse's players file leaves it blank for ~200 current skill players (Oct 31 count: 200 of 955 differ or are blank) */
export async function rosterJerseys(S, log) {
  const J = {}, at = {}; if (!S) return J;
  rows(await get(`weekly_rosters/roster_weekly_${S}.csv`, log), ["gsis_id", "week", "game_type", "status", "jersey_number"], o => {
    if (!o.gsis_id || (o.game_type && o.game_type !== "REG")) return; const n = num(o.jersey_number); if (n == null) return;
    const w = +o.week * 2 + (o.status === "CUT" ? 0 : 1); if (at[o.gsis_id] != null && w < at[o.gsis_id]) return; at[o.gsis_id] = w; J[o.gsis_id] = n });
  return J;
}
/* the players file's jersey: 0 is a real number only since 2023 (the league allowed it then); before that the file's 0 means "not known" */
/* a supplemental-draft pick (Dec 15 — data audit #1): six of them are in nflverse's players file as pick 1 with their real round (Ahmad Brooks,
   3rd round 2006; Milford Brown, 6th 2002; Jared Gaither, 5th and Paul Oliver, 4th 2007; Tony Hollings, 2nd 2003; Manuel Wright, 5th 2005 —
   rounds checked against NFL.com and drafthistory.com). There is no overall pick: the pick stays empty and the round is kept. */
const suppPick = o => num(o.draft_pick) === 1 && num(o.draft_round) > 1;
const fileJersey = (o, last) => { const n = num(o.jersey_number); return n == null || (n === 0 && !(last >= 2023)) ? null : n };
/* the file leaves 547 men's college blank ("NA"), 197 of them on 2026 teams; 285 are filled from the college rosters by the same ESPN id (job/nfl-college-fill.json), the rest are empty, never "NA" (Dec 23) */
let CFILL = null; const colOf = o => { const c = String(o.college_name || "").replace(/&amp;/g, "&").trim(); return c && c !== "NA" ? c : (CFILL && CFILL[o.gsis_id]) || null };
export async function players(log, S) {
  if (!CFILL) try { const { readFileSync } = await import("node:fs"); CFILL = JSON.parse(readFileSync(new URL("./nfl-college-fill.json", import.meta.url), "utf8")).c } catch (e) { CFILL = {}; log && log("nfl: colleges: " + e.message) }
  const t = await get("players/players.csv", log); const out = {}, def = {}, rd = {}; let drafted = [], espn = {}, kp = {}, ol = {};
  let RJ = {}; try { RJ = await rosterJerseys(S, log) } catch (e) { log && log("nfl: roster jerseys: " + e.message) }
  rows(t, ["gsis_id", "display_name", "position", "college_name", "birth_date", "height", "weight", "draft_year", "draft_round", "draft_pick", "draft_team", "rookie_season",
    "last_season", "latest_team", "status", "espn_id", "headshot", "jersey_number"], o => {
    if (!o.gsis_id) return; const last = num(o.last_season), supp = suppPick(o), pk = supp ? null : num(o.draft_pick);
    if (pk && num(o.draft_round)) { const k = num(o.draft_year) + "|" + num(o.draft_round); (rd[k] = rd[k] || []).push(pk) }
    /* (Dec 24) S, the season, not the calendar's year: on January 1 the 137 linemen without a team who last played in 2025 (Joel Bitonio, Bradley Bozeman) would have left the free agents, in the middle of the season */
    if (o.espn_id && last != null && last >= S - 3) espn[String(Math.round(+o.espn_id))] = o.gsis_id;
    /* for matching Sleeper's snaps to our ids: every ESPN id, and name + position */
    if (num(o.draft_round)) DRAFT_RD[o.gsis_id] = num(o.draft_round);
    SNAP_ALL.add(o.gsis_id); if (o.espn_id) SNAP_ESPN[String(Math.round(+o.espn_id))] = o.gsis_id;
    if (o.display_name && last != null && last >= 2020) { const k = snapKey(o.display_name, o.position); (SNAP_NAME[k] = SNAP_NAME[k] || []).push(o.gsis_id); if (last >= S - 1 && o.latest_team) snapTeam(SNAP_TM, o.display_name, o.position, o.latest_team, o.gsis_id) }
    if (/^(K|P|PK)$/i.test(o.position || "") && (last == null || last >= FIRST)) kp[o.gsis_id] = [o.display_name, (o.position || "").toUpperCase(), o.birth_date || null, colOf(o), last, o.latest_team || null];
    /* every drafted player at every position, linemen and kickers included (Sept 30: the GM's draft classes, graded) */
    if (num(o.draft_year) >= FIRST && (pk || supp)) drafted.push([o.gsis_id, o.display_name, (o.position || "").toUpperCase() === "HB" ? "RB" : o.position || null,
      num(o.draft_year), num(o.draft_round), pk, o.draft_team || null, last, o.latest_team || null, o.status || null, colOf(o),
      o.espn_id ? String(Math.round(+o.espn_id)) : null, o.birth_date || null]);
    if (last != null && last < FIRST) return;
    if (DGRP(o.position)) { def[o.gsis_id] = [o.display_name, o.position, colOf(o), o.birth_date || null, num(o.height), wtOf(o.weight),
      num(o.draft_year), num(o.draft_round), pk, o.draft_team || null, num(o.rookie_season), last, o.latest_team || null, o.status || null,
      o.espn_id ? String(Math.round(+o.espn_id)) : null, last != null && last >= S - 2 ? o.headshot || null : null, RJ[o.gsis_id] ?? fileJersey(o, last)]; return }   // photos only for current players (keeps the file small)
    /* current offensive linemen: birthday and draft slot (Oct 1: the NFL trade machine ages every player) */
    if (/^(OL|OT|OG|C|G|T|LT|LG|RG|RT|IOL)$/i.test(o.position || "") && last != null && last >= S - 1) { ol[o.gsis_id] = [o.birth_date || null, num(o.draft_year), num(o.draft_round), pk, o.display_name || null, last, (o.position || "").toUpperCase()]; return }   // name/last/pos added Oct 7 (free-agent linemen in Be the GM)
    if (!SKILL.has((o.position || "").toUpperCase())) return;
    out[o.gsis_id] = [o.display_name, o.position === "HB" ? "RB" : o.position, colOf(o), o.birth_date || null, num(o.height), wtOf(o.weight),
      num(o.draft_year), num(o.draft_round), pk, o.draft_team || null, num(o.rookie_season), last, o.latest_team || null, o.status || null,
      o.espn_id ? String(Math.round(+o.espn_id)) : null, o.headshot || null, RJ[o.gsis_id] ?? fileJersey(o, last)];
  });
  /* the drafted men the players file has no row for (Dec 15 — the owner's pick: "Count as zero starts"): 228 since 2001, so a class is every man it took. Only a pick nobody in
     the file holds is added; the four of them who did start games keep their id, so their starts count */
  if (drafted.length > 1000) try { const { readFileSync } = await import("node:fs"), M = JSON.parse(readFileSync(new URL("./nfl-draft-missing.json", import.meta.url), "utf8")), have = new Set(drafted.filter(d => d[5]).map(d => d[3] + "|" + d[5])); let n = 0;
    for (const [id, nm, pos, y, r, pk, tm, last, col] of M.r) { if (y < FIRST || have.has(y + "|" + pk)) continue; drafted.push([id, nm, pos, y, r, pk, tm, last, null, null, col, null, null]); n++ }
    log && log(`nfl: ${n} drafted players with no row in the players file added to their classes`) } catch (e) { log && log("nfl: drafted players file: " + e.message) }
  /* what a supplemental pick is measured against in the draft classes: the middle of his round that year (slot, the last field; the pick itself stays empty) */
  drafted = drafted.map(d => { if (d[5]) return d; const L = (rd[d[3] + "|" + d[4]] || []).sort((a, b) => a - b); return L.length ? [...d, L[L.length >> 1]] : null }).filter(Boolean);
  return { cols: PLAYER_COLS.slice(1), p: out, def, drafted, espn, kp, ol, olCols: ["born", "draftYear", "round", "pick", "name", "last", "pos"] };
}

/* ── one season of game logs ── */
const DEF_COLS = ["week", "type", "game", "team", "opp", "solo", "ast", "tfl", "sk", "qbh", "int", "pd", "ff", "td", "fr"];   // fr (Oct 23, the owner: "no fumbles recovered … on the player side"): fumbles he recovered from the other team
const LOG_COLS = ["week", "type", "game", "team", "opp", "cmp", "att", "pyd", "ptd", "int", "sk", "car", "ryd", "rtd", "tgt", "rec", "yds", "td", "fl", "tgtShare", "airShare", "epa", "fp", "snp", "tsnp",
  /* scoring bonuses (Oct 4: "Sleeper also has bonuses for all positions, they both do, full lists"): every fumble (lost or not), two-point
     conversions, first downs — from the weekly stats; long touchdowns (40+/50+), pick-sixes thrown and 40+ yard plays — from the play-by-play */
  "fum", "p2", "r2", "c2", "pfd", "rfd", "cfd", "ptd40", "ptd50", "rtd40", "rtd50", "ctd40", "ctd50", "pi6", "cmp40", "car40", "rec40",
  /* Oct 23 (the owner: "do we not have adot and stuff for charts?"): air yards and yards after the catch, thrown and caught, from the weekly stats */
  "pay", "pyac", "ray", "ryac", "cpoeA"];   // cpoeA = the game's CPOE × attempts, so a season sum ÷ attempts is his CPOE
const BON_N = 10;   // the play-by-play ones: ptd40 … rec40
/* offensive snaps, game by game (Oct 3: "so many sites have that and we don't"): Sleeper's public weekly stats (the same free API the
   fantasy pages read) — off_snp and tm_off_snp for every player, 2020 on. Not Pro Football Reference (nflverse's snap file comes from there,
   so it isn't used). Matched to nflverse ids through Sleeper's player list (gsis_id). */
const OPQ_COLS = ["rush in 5", "rush 6-10", "rush 11-20", "rush 21-50", "rush 51+", "tgt behind LOS", "tgt 0-9 air", "tgt 10-19 air", "tgt 20+ air", "tgt red zone", "tgt end zone", "rush competitive", "tgt competitive", "opp 3rd/4th down"];
let SLP_IDS = null, SLP_FULL = false;const SNAP_ESPN = {}, SNAP_NAME = {}, SNAP_ALL = new Set(), DRAFT_RD = {};
const plain = n => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const snapKey = (n, p) => plain(n).toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z]/g, "") + "|" + ({ FB: "RB", HB: "RB" }[String(p || "").toUpperCase()] || String(p || "").toUpperCase());
/* a man of ours by name when the player list has no id for him (Dec 26). His own position first; then any of its kind, since the two lists don't use the same words ("SAF" here, "S" there; a corner is "DB" in one and "CB" in the
   other); then his side of the ball. Only when one man fits: 46 of the 141 on Raise watch's list had no snaps because "S" never met "SAF" */
const POS_KIND = [["CB", "S", "SAF", "FS", "SS", "DB", "NB"], ["LB", "ILB", "OLB", "MLB"], ["DE", "DT", "NT", "DL", "EDGE", "OLB"], ["OT", "G", "C", "OL", "T", "OG", "LT", "RT", "LG", "RG", "IOL"]], DEFS = [...new Set(POS_KIND.slice(0, 3).flat())];
const NICKS = { jake: "jacob", mike: "michael", juju: "julius", bill: "william", will: "william", bobby: "robert", rob: "robert", tony: "anthony", drew: "andrew", bam: "zonovan" }, nick = (a, b) => a.includes(b) || b.includes(a) || a.slice(0, 3) === b.slice(0, 3) || NICKS[a] === b || NICKS[b] === a || (Math.min(a.length, b.length) <= 2 && a[0] === b[0]);
const SNAP_TM = {}, lastKey = n => { const w = plain(n).toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z ]/g, "").trim().split(/ +/); return [w[0], w[w.length - 1]] };
export const snapTeam = (T, name, pos, team, g) => { const [f, l] = lastKey(name), k = l + "|" + ({ LAR: "LA" }[team] || team); (T[k] = T[k] || []).push([g, f, String(pos || "").toUpperCase()]) };
export function snapMate(name, pos, NAMES = SNAP_NAME, team = null, TM = SNAP_TM) { const n = snapKey(name, ""), p = String(pos || "").toUpperCase(), at = L => [...new Set(L.flatMap(x => NAMES[n + x] || []))], L0 = NAMES[snapKey(name, pos)] || [];
  /* two men of one name (Myles Murphy of the Bengals and of the Cardinals; three Jaylon Joneses): the one with his club, whatever each list calls the position */
  const same = at([...new Set([...POS_KIND.filter(k => k.includes(p)).flat(), ...(DEFS.includes(p) ? DEFS : []), p])]); if (team && same.length > 1) { const [, l] = lastKey(name), H = (TM[l + "|" + ({ LAR: "LA" }[team] || team)] || []).filter(x => same.includes(x[0])); if (H.length === 1) return H[0][0] }
  if (L0.length) return L0.length === 1 ? L0[0] : null;
  const kin = POS_KIND.filter(k => k.includes(p)).flat(); let L = at(kin); if (!L.length && DEFS.includes(p)) L = at(DEFS); if (L.length) return L.length === 1 ? L[0] : null;
  /* a nickname in one list (Cam Bynum here, Camryn there; Dax and Daxton Hill): his last name, his club and his kind of position, and a first name that sits inside the other, shares three letters, is initials (T.J. and Tedarrell), or is a plain nickname */
  if (!team) return null; const [f, l] = lastKey(name), C = TM[l + "|" + ({ LAR: "LA" }[team] || team)] || [], O = C.filter(x => f && x[1] === f); if (O.length === 1) return O[0][0];   /* his own name at his own club, whatever the position (Travis Hunter, a receiver there and a corner here) */
  const M = C.filter(x => (kin.length ? kin : [p]).includes(x[2]) && f && x[1] && nick(f, x[1])); return M.length === 1 ? M[0][0] : null }
/* a weight over 500 pounds, or under 100, is a typo in the source, so it is left empty (Dec 22, BB-4: Elijah Jones, Seattle 2022, was 1794; the heaviest real one is 449. Dec 24: Robert Kennedy, a defensive back, was 18) */
export const wtOf = v => { const w = num(v); return w > 500 || w < 100 ? null : w };
/* a team can't have had fewer snaps than one of its men (Dec 22, BB-4: 8 of the last two seasons' games were 1 to 3 short): his own count is the least it had */
export const snapFit = x => { for (const i of [0, 2]) if (x[i] != null && x[i + 1] != null && x[i] > x[i + 1]) x[i + 1] = x[i]; return x };
/* Oct 26 (the owner: "snap counts won't change during the week on wednesday and thursday"): a finished week is read once and kept
   (pYYYY_slpsnaps); the latest week is read again only on Monday, Tuesday and Friday (after Sunday, Monday and Thursday games); on the other
   days a run reads nothing from Sleeper and uses the kept weeks */
let SNAP_GET = null, SNAP_PUT = null;
export function actRows(SN, out, D) {
  const act = {}; if (!SN) return act; const TW = {}, mine = {};
  for (const P of [out, D]) for (const id in P) for (const r of P[id]) { if (r[1] !== "R" || !r[3]) continue; if (r[2]) TW[r[3] + "|" + r[0]] = [r[2], r[4]]; (mine[id] = mine[id] || []).push([r[0], r[3]]) }
  /* a man traded or picked up that week (Dec 26: 26 of 4,121 went to the wrong club, Kris Boyd's Houston game to Arizona): the feed gives his team's snaps that day, and every club's are known from the men with a line */
  const SG = {}, sig = x => x && x[1] > 0 && x[3] > 0 ? x[1] + "|" + x[3] : null, club = {};
  for (const id in mine) for (const [w, t] of mine[id]) { const k = SN[id] && sig(SN[id][w]); if (k) { const c = SG[t + "|" + w] = SG[t + "|" + w] || {}; c[k] = (c[k] || 0) + 1 } }
  for (const tw in SG) { const [k] = Object.entries(SG[tw]).sort((a, b) => b[1] - a[1])[0], w = tw.split("|")[1]; (club[w + "|" + k] = club[w + "|" + k] || []).push(tw.split("|")[0]); SG[tw] = k }
  for (const id in SN) { const M = mine[id]; if (!M) continue;
    for (const [w0, x] of Object.entries(SN[id])) { const w = +w0, on = (x[0] || 0) > 0 || (x[2] || 0) > 0; if (!on || M.some(m => m[0] === w)) continue;
      let t = M.slice().sort((a, b) => Math.abs(a[0] - w) - Math.abs(b[0] - w))[0][1]; const k = sig(x);
      if (k && SG[t + "|" + w] !== k) { const C = club[w + "|" + k] || [], own = C.filter(c => M.some(m => m[1] === c)); if (own.length === 1) t = own[0]; else if (C.length === 1) t = C[0] }   /* not that club's day: one of his others, or the only club it fits */
      const g = TW[t + "|" + w]; if (!g) continue;
      (act[id] = act[id] || []).push([w, g[0], t, g[1], x[0] || 0, x[2] || 0]) } }
  return act;
}
/* a finished season's saved files given the snaps read since (Dec 26): the counts on a man's games, and the games he was in with no line. Nothing else in either file is touched. n = [games with no line, defenders' ones], before and after */
export function snapRows(SN, L, DL) { const cnt = A => Object.values((A && A.p) || {}).reduce((a, x) => a + x.length, 0), was = [cnt(L.act), cnt(DL.act)], iS = L.cols.indexOf("snp"), iT = L.cols.indexOf("tsnp");
  const act = actRows(SN, L.p, DL.p), actDef = {}; for (const id of Object.keys(act)) { if (!DL.p[id]) continue; const A = act[id].filter(a => a[5] > 0); if (A.length) actDef[id] = A.map(a => [a[0], a[1], a[2], a[3], a[5]]); if (!L.p[id]) delete act[id] }
  let rows = 0; const now = [cnt({ p: act }), cnt({ p: actDef })]; if (now[0] < was[0] * .98 || now[1] < was[1] * .98) return { was, now, rows, held: true };
  for (const id in L.p) { const m = SN[id]; if (!m) continue; for (const row of L.p[id]) { if (row[1] !== "R") continue; const x = m[row[0]]; if (x && (row[iS] !== x[0] || row[iT] !== x[1])) { row[iS] = x[0]; row[iT] = x[1]; rows++ } } }
  L.act = { cols: ["week", "game", "team", "opp", "offSnp", "defSnp"], p: act }; DL.act = { cols: ["week", "game", "team", "opp", "defSnp"], p: actDef }; return { was, now, rows } }
const OLP = p => /^(OL|OT|T|LT|RT|OG|G|LG|RG|C|IOL)$/i.test(p || "");
/* raise watch (Dec 23, job/raisewatch.mjs): all three of the site's player lists, so a lineman's snaps have his name on them. null until the linemen's list has been written by the worker's daily read */
async function raiseIds() { const IDS = {}; let ol = 0; for (const q of ["", "?idp=1", "?ol=1"]) { const r = await fetch((process.env.SITE_URL || "https://mycfbbigboard.com") + "/api/slp-players" + q, { headers: { Authorization: "Bearer " + (process.env.JOB_TOKEN || "") } }); if (!r.ok) throw new Error(`player list ${q || "offense"}: ${r.status}`);
    const P = (await r.json()).p || {}; if (q === "?ol=1") ol = Object.keys(P).length; slpTo(P, IDS) }
  return ol >= 100 ? IDS : null }
/* two lots of men whose snaps were thrown away as each week was read, because only today's quarterbacks to kickers were on the list (Dec 24): everybody who has left the league since 2020 (Cam Newton's 2021: 7 games, 8), and every
   defender (Micah Parsons' 2023: 16 games, 17). A game a man was in with no line is only known from his snaps. Sleeper's number → ours, from the site's own lists; null until both are there (the worker writes them on its one read a day) */
/* two tight ends whose numbers are swapped in the feed's own list (Dec 26): its 5133 is Tyler Conklin with Ryan Izzo's ids on him, 5094 is Izzo with Conklin's, so one's snaps were saved as the other's */
const SWAPPED = { 5133: "00-0034270", 5094: "00-0034439" };
/* by his number first, ours or ESPN's; then by name, and only a man nobody has by number (an old Joey Porter in their list mustn't take the young one's snaps) */
export const slpTo = (P, I = {}, { all = SNAP_ALL, espn = SNAP_ESPN, names = SNAP_NAME, tm = SNAP_TM } = {}) => { const had = new Set(Object.values(I)), later = []; for (const k in P) { if (I[k]) continue; const x = P[k], g = String(x[5] || "").trim(), m = SWAPPED[k] && all.has(SWAPPED[k]) ? SWAPPED[k] : g && all.has(g) ? g : x[4] ? espn[String(x[4])] || null : null; if (m) { I[k] = m; had.add(m) } else later.push(k) }
  const by = {}; for (const k of later) { const m = snapMate(P[k][0], P[k][1], names, P[k][2], tm); if (m && !had.has(m)) (by[m] = by[m] || []).push(k) }
  for (const [m, L] of Object.entries(by)) { const on = L.length > 1 && L.some(k => P[k][2]) ? L.filter(k => P[k][2]) : L; if (on.length === 1 || !P[on[0]][2]) for (const k of on) I[k] = m } return I };
/* the three lists put together (Dec 26). Today's quarterbacks to kickers are in it as well: a finished week is never read again for one who is only matched later (Kevin Austin, Matthew Hibner and nine more had no snaps at all this season). The list
   of men who have left has defenders in it from the site's next daily read (681 of 2020's 1,015 had no snaps saved): v is 3 once it has, so the saved weeks are read for them then, once. One of them known only by name never takes a man on today's lists */
export const slpMerge = (PO, PD, PN, T) => { const O = slpTo(PO, {}, T), D = slpTo(PD, {}, T), N = slpTo(PN, {}, T); if (Object.keys(O).length < 100 || Object.keys(D).length < 300) return null;
  const now = new Set([...Object.values(D), ...Object.values(N)]); for (const k in O) if (!PO[k][4] && !PO[k][5] && now.has(O[k])) delete O[k];
  const got = new Set([...Object.values(O), ...Object.values(D)]), M = { ...O, ...D }; for (const k in N) if (!M[k] && !got.has(N[k])) M[k] = N[k];
  return { M, v: Object.values(PO).filter(x => DEFS.includes(x[1])).length >= 100 ? 3 : 2 } };
let SLP_MEN; const slpMen = async () => { if (SLP_MEN !== undefined) return SLP_MEN; const one = async q => { const r = await fetch((process.env.SITE_URL || "https://mycfbbigboard.com") + "/api/slp-players?" + q, { headers: { Authorization: "Bearer " + (process.env.JOB_TOKEN || "") } }); return r.ok ? ((await r.json()) || {}).p || {} : {} };
  const x = slpMerge(await one("old=1"), await one("idp=1"), await one("")); if (!x) return SLP_MEN = null; MEN_V = x.v; return SLP_MEN = x.M };
let MEN_V = 2;   /* 2 (Dec 26): once more, for the 469 defenders of today's rosters nobody had matched by name (Hutchinson, Gardner, Hufanga); 3: with the defenders who have left */
/* a season's saved weeks, read once more for those men only; nothing already saved is changed, and a week that doesn't come leaves the season to be read another day */
/* two men who hold another man's saved weeks (Dec 26, the Data Checker): the Cardinals' Myles Murphy the Bengals' one's, the Seahawks' Elijah Jones the Bears' one's. Their weeks come out as each is read again, and their own go back in */
const NOT_THEIRS = ["00-0039519", "00-0037657", "00-0034270", "00-0034439"];   /* and the two tight ends whose numbers are swapped */
export async function snapsMen(prev, S, ids, read) { let n = 0, out = 0; for (const w of Object.keys(prev.wk)) { const J = await read(S, w); if (!J) return { n, out, done: 0 }; for (const g of NOT_THEIRS) if (prev.wk[w][g]) { delete prev.wk[w][g]; out++ } for (const k in J) { const g = ids[k], x = J[k]; if (!g || prev.wk[w][g] || (x.off_snp == null && x.def_snp == null)) continue; prev.wk[w][g] = [x.off_snp ?? null, x.tm_off_snp ?? null, x.def_snp ?? null, x.tm_def_snp ?? null]; n++ } }
  prev.men = MEN_V; return { n, out, done: 1 } }
async function sleeperSnaps(S, log) {
  if (S < 2020) return null;
  try {
    let prev = null; try { prev = SNAP_GET ? await SNAP_GET(`p${S}_slpsnaps`) : null } catch { } if (!prev || prev.v !== 1) prev = { v: 1, wk: {}, fin: {} };
    const dow = new Date().toLocaleDateString("en-US", { weekday: "short", timeZone: "America/New_York" }), readDay = ["Mon", "Tue", "Fri"].includes(dow);
    const have = Object.keys(prev.wk).length, quiet = have && !readDay;
    if (!quiet && !SLP_IDS) {
    /* Sleeper's player list comes from the site's own copy (/api/slp-players, refreshed by the worker's one read a day), not from Sleeper
       (Oct 11 audit: this run was a second daily read of the 5 MB list, against Sleeper's "once a day at most") */
      const r = await fetch((process.env.SITE_URL || "https://mycfbbigboard.com") + "/api/slp-players", { headers: { Authorization: "Bearer " + (process.env.JOB_TOKEN || "") } }); if (!r.ok) { log(`nfl: site sleeper directory ${r.status}`); return null } const J = await r.json(), P = {};
      for (const [k, x] of Object.entries((J && J.p) || {})) P[k] = { full_name: x[0], position: x[1], team: x[2], espn_id: x[4], gsis_id: x[5] || "" }; SLP_IDS = {};
      /* Sleeper's gsis id when it has one, else its ESPN id, else a unique name + position (newer players often lack the gsis id) */
      for (const k in P) { const p = P[k]; if (!p) continue; let g = SWAPPED[k] && SNAP_ALL.has(SWAPPED[k]) ? SWAPPED[k] : p.gsis_id && SNAP_ALL.has(String(p.gsis_id).trim()) ? String(p.gsis_id).trim() : null;   // only a gsis id we know
        if (!g && p.espn_id) g = SNAP_ESPN[String(p.espn_id)] || null;
        if (!g) g = snapMate(p.full_name, p.position, SNAP_NAME, p.team);
        if (g) SLP_IDS[k] = g }
      { const I = await slpMen().catch(() => null); if (I) { SLP_IDS = { ...I, ...SLP_IDS }; SLP_FULL = true } } }   /* and in the weeks to come */
    let reads = 0, last = 0;
    if (!quiet) for (let w = 1; w <= 18; w++) {
      if (prev.fin[w] && prev.wk[w]) { last = w; continue }
      const r = await fetch(`https://api.sleeper.app/v1/stats/nfl/regular/${S}/${w}`); reads++; if (!r.ok) break; const J = await r.json(); const M = {}; let n = 0;
      for (const k in J) { const x = J[k], g = SLP_IDS[k]; if (!g || (x.off_snp == null && x.def_snp == null)) continue; M[g] = [x.off_snp ?? null, x.tm_off_snp ?? null, x.def_snp ?? null, x.tm_def_snp ?? null]; n++ }
      if (!n) break; prev.wk[w] = M; last = w;
      await new Promise(z => setTimeout(z, 250));   // gentle on Sleeper's API
    }
    let oldIn = 0; if (reads) { if (!SLP_FULL) delete prev.men; else if (!have) prev.men = MEN_V }   /* weeks read without them are read again for them; a season that starts with them never is */
    if (!(prev.men >= 3) && Object.keys(prev.wk).length) { const I = await slpMen().catch(() => null); if (I && !(prev.men >= MEN_V)) { const x = await snapsMen(prev, S, I, async (y, w) => { await new Promise(z => setTimeout(z, 250)); const r = await fetch(`https://api.sleeper.app/v1/stats/nfl/regular/${y}/${w}`).catch(() => null); return r && r.ok ? r.json() : null }); oldIn = 1; log(`nfl: snaps ${S}: ${x.n} player-games of defenders and of men who have left the league since${x.out ? `, ${x.out} that were another man's taken out` : ""}${x.done ? "" : ", not finished"}`) } }
    for (const w in prev.wk) for (const g in prev.wk[w]) snapFit(prev.wk[w][g]);
    for (const w in prev.wk) if (+w < last) prev.fin[w] = 1;   // a week with a later week behind it is final
    if ((!quiet || oldIn) && SNAP_PUT) await SNAP_PUT(`p${S}_slpsnaps`, prev).catch(() => {});
    const out = {}; let n = 0; for (const [w, M] of Object.entries(prev.wk)) for (const g in M) { (out[g] = out[g] || {})[w] = M[g]; n++ }
    log(`nfl: snaps ${S}: ${n} player-games · ${reads} Sleeper reads${quiet ? " (" + dow + ": kept weeks, no reads)" : ""}`); return out;
  } catch (e) { log(`nfl: snaps ${S}: ${e.message}`); return null }
}
/* three games nflverse's weekly file leaves out entirely (found Nov 24 while checking the records: 1999 Wk 1 Ravens at Rams — Marshall Faulk's
   126 missing scrimmage yards; 2000 Wk 3 Chargers at Chiefs; 2000 Wk 6 Bills at Dolphins; every season 2001 on is complete). Their player lines
   come from ESPN's box score for the game (the game summary the site already reads for NFL box scores), matched to our ids by ESPN id; only a
   player with no row for that game already is added. Columns nflverse has and ESPN doesn't (targets, first downs, air yards, EPA) stay 0. */
const GAP_GAMES = { 1999: [[1, "1999_01_BAL_STL", "190912014", { BAL: "BAL", STL: "LA" }]], 2000: [[3, "2000_03_SD_KC", "200917012", { SD: "LAC", KC: "KC" }], [6, "2000_06_BUF_MIA", "201008015", { BUF: "BUF", MIA: "MIA" }]] };
async function gapGames(S, out, D, log) {
  const G = GAP_GAMES[S]; if (!G) return; const nb = (x) => { const n = parseFloat(x); return isFinite(n) ? n : 0 }; let addP = 0, addD = 0, miss = 0;
  for (const [wk, gid, ev, TM] of G) {
    let B = null; try { const r = await fetch("https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=" + ev); if (r.ok) B = await r.json() } catch (e) { }
    const teams = B && B.boxscore && B.boxscore.players; if (!teams || teams.length !== 2) { log(`nfl: gap game ${gid}: no ESPN box score`); continue }
    const ab = teams.map(t => t.team.abbreviation), P = {};
    for (const t of teams) { const me = t.team.abbreviation, tm = TM[me] || me, opp = TM[ab.find(a => a !== me)] || ab.find(a => a !== me);
      for (const c of t.statistics || []) for (const a of c.athletes || []) { const id = String(a.athlete.id), q = P[id] = P[id] || { tm, opp, c: {} }, v = {}; (c.labels || []).forEach((l, i) => v[l] = a.stats[i]); q.c[c.name] = v } }
    for (const [eid, q] of Object.entries(P)) { const g = SNAP_ESPN[eid]; if (!g) { miss++; continue }
      const pa = q.c.passing || {}, ru = q.c.rushing || {}, re = q.c.receiving || {}, fu = q.c.fumbles || {}, de = q.c.defensive || {}, it = q.c.interceptions || {};
      const [cmp, att] = String(pa["C/ATT"] || "0/0").split("/").map(nb), sk = nb(String(pa.SACKS || "0-0").split("-")[0]);
      const pyd = nb(pa.YDS), ptd = nb(pa.TD), int = nb(pa.INT), car = nb(ru.CAR), ryd = nb(ru.YDS), rtd = nb(ru.TD), rec = nb(re.REC), yds = nb(re.YDS), td = nb(re.TD), tgt = nb(re.TGTS), fl = nb(fu.LOST), fum = nb(fu.FUM);
      if ((att || car || rec) && !(out[g] || []).some(r => r[2] === gid)) { const fp = r1(pyd * .04 + ptd * 4 - int * 2 + ryd * .1 + rtd * 6 + rec + yds * .1 + td * 6 - fl * 2);
        (out[g] = out[g] || []).push([wk, "R", gid, q.tm, q.opp, cmp, att, pyd, ptd, int, sk, car, ryd, rtd, tgt, rec, yds, td, fl, null, null, 0, fp, null, null, fum, 0, 0, 0, 0, 0, 0, ...new Array(BON_N).fill(0), 0, 0, 0, 0, 0]); addP++ }
      if ((Object.keys(de).length || Object.keys(it).length) && !(D[g] || []).some(r => r[2] === gid)) { const tot = nb(de.TOT), solo = nb(de.SOLO);
        (D[g] = D[g] || []).push([wk, "R", gid, q.tm, q.opp, solo, Math.max(0, tot - solo), nb(de.TFL), nb(de.SACKS), nb(de["QB HTS"]), nb(it.INT), nb(de.PD), 0, nb(de.TD) + nb(it.TD), 0]); addD++ } } }
  log(`nfl: gap games ${S}: +${addP} offense lines, +${addD} defense lines from ESPN box scores · ${miss} players with no ESPN id match`) }
/* one offense row of the weekly file */
function offRow(o) { const n = k => num(o[k]) || 0, epa = (num(o.passing_epa) || 0) + (num(o.rushing_epa) || 0) + (num(o.receiving_epa) || 0),
    fl3 = n("rushing_fumbles_lost") + n("receiving_fumbles_lost") + n("sack_fumbles_lost"), flR = Math.max(0, n("fumbles_lost_total") - fl3);   /* flR: lost on a return or after a lateral, which the source's three (and its fantasy points) leave out (Dec 23; ESPN's box scores, 417 games since 2014) */
    return [+o.week, o.season_type === "POST" ? "P" : "R", o.game_id || null, o.team || null, o.opponent_team || null,
      n("completions"), n("attempts"), n("passing_yards"), n("passing_tds"), n("passing_interceptions"), n("sacks_suffered"), n("carries"), n("rushing_yards"), n("rushing_tds"),
      n("targets"), n("receptions"), n("receiving_yards"), n("receiving_tds"), fl3 + flR,
      r2(num(o.target_share)), r2(num(o.air_yards_share)), r2(epa), flR && num(o.fantasy_points_ppr) != null ? r1(num(o.fantasy_points_ppr) - 2 * flR) : r1(num(o.fantasy_points_ppr)), null, null,
      Math.max(n("rushing_fumbles") + n("receiving_fumbles") + n("sack_fumbles"), n("fumbles_total")), n("passing_2pt_conversions"), n("rushing_2pt_conversions"), n("receiving_2pt_conversions"),
      n("passing_first_downs"), n("rushing_first_downs"), n("receiving_first_downs"), ...new Array(BON_N).fill(0),
      n("passing_air_yards"), n("passing_yards_after_catch"), n("receiving_air_yards"), n("receiving_yards_after_catch"), num(o.passing_cpoe) != null ? r1(num(o.passing_cpoe) * n("attempts")) : 0] }
/* the league's corrected numbers for 2003–2018 (Dec 23, the Data Checker: 1,071 of offense, 808 of sacks; job/nfl-corrections.json). Each is put on only where the file still says
   what it said when the list was made, so a number the source fixes itself is left alone. PPR points move with it. */
const FPW = { pyd: .04, ptd: 4, int: -2, ryd: .1, rtd: 6, rec: 1, yds: .1, td: 6 };
export function fixLines(F, S, out, D) { const n = { o: 0, d: 0, off: 0, gone: 0 }, I = LOG_COLS.reduce((o, c, i) => (o[c] = i, o), {}), SK = DEF_COLS.indexOf("sk"), at = (T, id, g) => (T[id] || []).find(r => r[2] === g);
  for (const [g, id, st, was, now] of ((F && F.o) || {})[S] || []) { const r = at(out, id, g); if (!r) { n.gone++; continue } if (r[I[st]] !== was) { if (r[I[st]] !== now) n.off++; continue } r[I[st]] = now; if (FPW[st] && r[I.fp] != null) r[I.fp] = r1(r[I.fp] + FPW[st] * (now - was)); n.o++ }
  for (const [g, id, , was, now] of ((F && F.d) || {})[S] || []) { const r = at(D, id, g); if (!r) { if (now) n.gone++; continue } if (r[SK] !== was) { if (r[SK] !== now) n.off++; continue } r[SK] = now; n.d++ }
  return n }
/* a defender's touchdowns (Dec 24): the source's def_tds has the interceptions only; a fumble he took from the other team and scored on is in fumble_recovery_tds (T.J. Watt against
   Denver read 0). Held against every play since 1999: 1,365 of 2,024 game lines right before, 2,022 after (two kick plays, 1999 and 2004, are in def_tds itself). TD_COVER: the same column on a kick or a punt, not the defense's.
   TD_MORE: scores the column misses, a teammate's fumble picked up or a lateral after a turnover, each read in the play. A score on kick coverage from here on needs adding by hand. */
const TD_COVER = new Set("1999_01_SF_JAX 00-0003597,1999_01_CAR_NO 00-0004519,2000_16_DEN_KC 00-0015920,2002_01_DET_MIA 00-0019250,2003_03_STL_SEA 00-0020360,2003_17_DEN_GB 00-0020961,2004_07_NO_OAK 00-0022887,2006_17_ARI_SD 00-0024365,2007_01_PHI_GB 00-0021645,2007_05_SD_DEN 00-0025627,2007_14_OAK_GB 00-0024330,2008_07_MIN_CHI 00-0026282,2008_17_CAR_NO 00-0021224,2009_04_STL_SF 00-0026499,2010_09_DAL_GB 00-0023486,2010_09_ARI_MIN 00-0025668,2012_06_KC_TB 00-0024714,2012_14_ARI_SEA 00-0028180,2013_05_KC_TEN 00-0030127,2013_06_STL_HOU 00-0029794,2014_03_PIT_CAR 00-0028954,2014_05_CIN_NE 00-0026071,2015_10_BUF_NYJ 00-0030073,2017_11_TB_MIA 00-0031120,2017_17_NO_TB 00-0032749,2018_05_NYG_CAR 00-0028128,2019_03_NYJ_NE 00-0033503,2019_07_LA_ATL 00-0034203,2021_09_CHI_PIT 00-0032790,2023_16_NE_DEN 00-0029764,2026_12_WAS_ARI 00-0039368".split(",")),
  TD_MORE = new Set("2000_02_STL_SEA 00-0002373,2000_11_CHI_BUF 00-0013122,2001_15_STL_CAR 00-0010699,2001_16_PIT_CIN 00-0014891,2002_04_CHI_BUF 00-0019699,2002_07_SEA_STL 00-0004717,2003_12_DET_MIN 00-0006927,2004_13_CIN_BAL 00-0010634,2005_04_SF_ARI 00-0015151,2005_18_WAS_TB 00-0022777,2006_11_TEN_PHI 00-0019648,2007_07_MIN_DAL 00-0024263,2008_02_SF_SEA 00-0022692,2009_01_NYJ_HOU 00-0026313,2010_14_DEN_ARI 00-0022930,2013_03_GB_CIN 00-0022045,2019_14_DEN_HOU 00-0027872,2022_06_SF_ATL 00-0036302,2023_09_MIA_KC 00-0037193".split(","));
export const defTds = o => { const n = k => +o[k] || 0, k = (o.game_id || "") + " " + o.player_id; return n("def_tds") + (n("fumble_recovery_opp") > 0 && !TD_COVER.has(k) ? n("fumble_recovery_tds") : 0) + (TD_MORE.has(k) ? 1 : 0) };
let LFIX = null; const lineFix = async () => { if (LFIX) return LFIX; const { readFileSync } = await import("node:fs"); return LFIX = JSON.parse(readFileSync(new URL("./nfl-corrections.json", import.meta.url), "utf8")) };
export async function logs(S, log) {
  const t = await get(`stats_player/stats_player_week_${S}.csv`, log); if (!t) return null; const out = {}, D = {}, DO = {};
  rows(t, ["player_id", "position", "week", "season_type", "game_id", "team", "opponent_team", "completions", "attempts", "passing_yards", "passing_tds", "passing_interceptions",
    "sacks_suffered", "carries", "rushing_yards", "rushing_tds", "targets", "receptions", "receiving_yards", "receiving_tds", "rushing_fumbles_lost", "receiving_fumbles_lost",
    "sack_fumbles_lost", "fumbles_lost_total", "rushing_fumbles", "receiving_fumbles", "sack_fumbles", "fumbles_total", "passing_2pt_conversions", "rushing_2pt_conversions", "receiving_2pt_conversions",
    "passing_first_downs", "rushing_first_downs", "receiving_first_downs", "passing_air_yards", "passing_yards_after_catch", "receiving_air_yards", "receiving_yards_after_catch", "passing_cpoe", "target_share", "air_yards_share", "passing_epa", "rushing_epa", "receiving_epa", "fantasy_points_ppr",
    "def_tackles_solo", "def_tackles_with_assist", "def_tackle_assists", "def_tackles_for_loss", "def_sacks", "def_qb_hits", "def_interceptions", "def_pass_defended", "def_fumbles_forced", "def_tds", "fumble_recovery_opp", "fumble_recovery_tds"], o => {
    if (!o.player_id) return;
    if (DGRP(o.position)) { const n = k => num(o[k]) || 0;
      (D[o.player_id] = D[o.player_id] || []).push([+o.week, o.season_type === "POST" ? "P" : "R", o.game_id || null, o.team || null, o.opponent_team || null,
        n("def_tackles_solo") + n("def_tackles_with_assist"), n("def_tackle_assists"), n("def_tackles_for_loss"),   /* Dec 15 (data audit #4): a shared tackle where he had first credit ("with assist") is a solo tackle in the league's count, not an assist (Patrick Willis 2010: 101 and 27 on NFL.com; we had 92 and 36). Totals don't change. */ n("def_sacks"), n("def_qb_hits"), n("def_interceptions"), n("def_pass_defended"),
        n("def_fumbles_forced"), defTds(o), n("fumble_recovery_opp")]);
      if (n("attempts") || n("carries") || n("receptions") || n("targets")) (DO[o.player_id] = DO[o.player_id] || []).push(offRow(o)); return }   /* a defender who also plays offense keeps those games too (Dec 23: Travis Hunter's catches were on no page) */
    if (!SKILL.has((o.position || "").toUpperCase())) return;
    (out[o.player_id] = out[o.player_id] || []).push(offRow(o));
  });
  await gapGames(S, out, D, log);
  if (S >= 2003 && S <= 2018) { const F = await lineFix(), x = fixLines(F, S, out, D), y = fixLines({ o: F.o }, S, DO, {}); log(`nfl: the league's corrected numbers ${S}: ${x.o + y.o} of offense, ${x.d} of sacks${x.off ? ` · ${x.off} the source has changed since` : ""}${x.gone - y.o > 0 ? ` · ${x.gone - y.o} with no line` : ""}`) }
  if (S >= 2003 && S <= 2018) { const t = LOG_COLS.indexOf("tgt"), r = LOG_COLS.indexOf("rec"); for (const T of [out, DO]) for (const id in T) for (const x of T[id]) if (x[r] > x[t]) x[t] = x[r] }   /* a catch the league gave him later, or one on a lateral, was thrown to him too (8 lines to 2008, and Brandon Saine's in Green Bay's 2011 game with Oakland, Dec 24: Rodgers was given the attempt with it) */
  /* snaps from Sleeper, regular season (2020 on) */
  const SN = await sleeperSnaps(S, log); if (SN) for (const id in out) { const m = SN[id]; if (!m) continue; for (const row of out[id]) { if (row[1] !== "R") continue; const x = m[row[0]]; if (x) { row[23] = x[0]; row[24] = x[1] } } }
  /* Nov 5 (5:27 pm on the clubs, #73: "some players just do 0's. unfortunate we don't have snap counts" · 5:31 pm: "sleeper. no scraping.
     just one read or if not then don't do it"): games he played with no stat line — snaps in the Sleeper week we already read (offense 2020 on;
     defense from the weeks read after Nov 5, the same read) and no row in this file. Kept as act { week, game, team, opp, off snaps, def
     snaps }; the team is his team in his nearest game that season, the game and opponent that team's game that week. */
  const act = actRows(SN, out, D), actDef = {}; for (const id of Object.keys(act)) { if (!D[id]) continue; const A = act[id].filter(a => a[5] > 0); if (A.length) actDef[id] = A.map(a => [a[0], a[1], a[2], a[3], a[5]]); if (!out[id]) delete act[id] }   /* a defender's go with the defenders' file */
  log(`nfl: played with no stat line ${S}: ${Object.values(act).reduce((a, x) => a + x.length, 0)} player-games`);
  return { cols: LOG_COLS, s: S, p: out, act: { cols: ["week", "game", "team", "opp", "offSnp", "defSnp"], p: act }, def: { cols: DEF_COLS, s: S, p: D, act: { cols: ["week", "game", "team", "opp", "defSnp"], p: actDef }, ...(Object.keys(DO).length ? { oc: LOG_COLS, o: DO } : {}) } };   /* o: a defender's offense, in the offense's columns (oc) */
}

/* Comebacks and game-winning drives, the standard way (Dec 23 — the owner: "what ever the standard is then do the actual standard"). The league keeps no official count; teams publish theirs. The Patriots' words, on their list
   of Tom Brady's wins: a "4th quarter comeback win from a tie or deficit". Held to what the Patriots, Steelers, Colts, Buccaneers, Giants and the AP have printed: 30 of 32 totals the same (docs/audits/nfl-comebacks-2026-12-23).
   - A drive counts when his offense scores on it (a touchdown or a field goal) and it ends in the 4th quarter or overtime; it can start in the 3rd. A defense's or a returner's score isn't his.
   - Game-winning drive: it starts tied or behind, ends ahead for good, and his team wins. One a game; nobody's when they were tied or behind again after it and a return, a blocked kick or a safety won it.
   - Comeback: it starts behind, by any score, and his team wins (or ties). It doesn't have to take the lead: one that ties it counts too. One a game.
   - Chances: games he had the ball in the 4th or overtime tied or down 1–8.
   His = who threw most on the drive; no pass on it, who last threw for them. → clutch: [chances, comebacks, winning drives] of the regular season, then the same three of the playoffs */
export function p4Clutch(DRV, FS, of) { const S = {}, put = (id, d, i) => { const x = S[id] = S[id] || [0, 1, 2, 3, 4, 5].map(() => new Set()); x[i + (d.post ? 3 : 0)].add(d.g) }, W = {};
  for (const d of Object.values(DRV)) { if (!d.firm || !(d.q >= 4)) continue; const top = Object.entries(d.P).sort((a, b) => b[1] - a[1])[0], id = top ? top[0] : d.near, f = FS[d.g]; if (!id) continue;
    if (d.d4 != null && d.d4 <= 0 && d.d4 >= -8) put(id, d, 0); if (!f || d.d0 == null || d.d1 == null || !/^(Touchdown|Field goal)$/.test(d.r || "")) continue; const won = f[0] === d.t ? f[2] - f[3] : f[3] - f[2];
    if (won >= 0 && d.d0 < 0 && d.d1 > d.d0) { put(id, d, 1); put(id, d, 0) } if (won > 0 && d.d0 <= 0 && d.d1 > 0) { if (!W[d.g] || W[d.g][1].n < d.n) W[d.g] = [id, d] } }
  /* ahead for good: tied or behind again after it, and a return, a blocked kick or a safety won it, so it's nobody's (Dec 23, the Data Checker: Matt Ryan's 46 in print) */
  const lost = {}; for (const e of Object.values(DRV)) { const w = W[e.g]; if (w && e.d1 != null && e.n > w[1].n && (e.t === w[1].t ? e.d1 : -e.d1) <= 0) lost[e.g] = 1 }
  for (const [id, d] of Object.values(W)) { if (lost[d.g]) continue; put(id, d, 2); put(id, d, 0) } for (const id in S) { const n = S[id].map(x => x.size); of(id).clutch = n[3] ? n : n.slice(0, 3) } }

/* ── one season of play-by-play, boiled down ── */
const ZONE = ay => ay == null ? null : ay < 0 ? "B" : ay < 10 ? "S" : ay < 20 ? "I" : "D";
const LOC = { left: "L", middle: "M", right: "R" };
/* a passing line: attempts, completions, yards, TD, INT, sacks, fumbles lost, EPA sum, first downs */
const line = () => [0, 0, 0, 0, 0, 0, 0, 0, 0];
/* yards are passing yards: a sack's lost yards aren't his throws' (Dec 15, data audit #30 — they were taken off, so Y/A read low for every quarterback: Josh Allen 2026 7.5 for 7.9) */
function addPass(L, o) { if (o.sack) { L[5]++; if (o.fl) L[6]++; L[7] += o.epa; return } L[0]++; if (o.cmp) { L[1]++; L[2] += o.yds } if (o.td) L[3]++; if (o.int) L[4]++; if (o.fl) L[6]++; L[7] += o.epa; if (o.fd) L[8]++ }
/* play-call tendencies (Oct 28 — each NFL offense's play-call mix): every called play (a dropback — sacks and scrambles included, it was
   called as a pass — or a designed run), regular season and playoffs; no kneels, spikes, two-pointers, aborted snaps or plays wiped out
   by a penalty → team[t].tend = { n: [plays, pass calls], dd: { down + distance (S 1–3, M 4–7, L 8+ to go): [plays, pass calls] },
   run: designed runs [left, middle, right], edge: of those, runs to the ends, loc: aimed throws [left, middle, right], len: [short, deep]
   (nflverse's pass length: deep = 15+ yards in the air), sg: plays from shotgun, nh: plays with no huddle, rz: inside the 20 [plays, pass calls] } */
export const TEND_COLS = "n [plays, pass calls] · dd[down+S/M/L (1–3, 4–7, 8+ to go)] [plays, pass calls] · run [left, middle, right] designed runs · edge runs to the ends · loc [left, middle, right] aimed throws · len [short, deep] · sg shotgun plays · nh no-huddle plays · rz inside the 20 [plays, pass calls]";
export function tendAdd(TD, o) {
  if (!o.posteam || o.two_point_attempt === "1" || o.qb_spike === "1" || o.qb_kneel === "1" || o.aborted_play === "1") return;
  const pass = o.qb_dropback === "1" || o.play_type === "pass", run = !pass && o.play_type === "run"; if (!pass && !run) return;
  const x = TD[o.posteam] = TD[o.posteam] || { n: [0, 0], dd: {}, run: [0, 0, 0], edge: 0, loc: [0, 0, 0], len: [0, 0], sg: 0, nh: 0, rz: [0, 0] };
  x.n[0]++; if (pass) x.n[1]++;
  const dn = num(o.down), tg = num(o.ydstogo);
  if (dn >= 1 && dn <= 4 && tg != null && tg > 0) { const k = dn + (tg <= 3 ? "S" : tg <= 7 ? "M" : "L"), c = x.dd[k] = x.dd[k] || [0, 0]; c[0]++; if (pass) c[1]++ }
  if (o.shotgun === "1") x.sg++; if (o.no_huddle === "1") x.nh++;
  if ((num(o.yardline_100) ?? 99) <= 20) { x.rz[0]++; if (pass) x.rz[1]++ }
  if (run) { const i = { left: 0, middle: 1, right: 2 }[o.run_location]; if (i != null) { x.run[i]++; if (i !== 1 && o.run_gap === "end") x.edge++ } }
  else if (o.sack !== "1" && o.qb_scramble !== "1") { const i = { left: 0, middle: 1, right: 2 }[o.pass_location]; if (i != null) x.loc[i]++;
    if (o.pass_length === "short") x.len[0]++; else if (o.pass_length === "deep") x.len[1]++ }
}
/* coach's challenges (Oct 28 — the owner's go on data set 10, "NFL challenges from our pbp"): the play-by-play's own line, "Kansas City challenged
   the short of the line to gain ruling, and the play was REVERSED" (won) or "… Upheld" (lost) → team[t].ch = [challenges, won]. Booth reviews
   ("The Replay Official reviewed …") aren't the coach's and aren't counted. */
const CH_NAME = { "Arizona": "ARI", "Atlanta": "ATL", "Baltimore": "BAL", "Buffalo": "BUF", "Carolina": "CAR", "Chicago": "CHI", "Cincinnati": "CIN", "Cleveland": "CLE", "Dallas": "DAL", "Denver": "DEN",
  "Detroit": "DET", "Green Bay": "GB", "Houston": "HOU", "Indianapolis": "IND", "Jacksonville": "JAX", "Kansas City": "KC", "Las Vegas": "LV", "Oakland": "LV", "Los Angeles Chargers": "LAC", "San Diego": "LAC",
  "Los Angeles Rams": "LA", "St. Louis": "LA", "Miami": "MIA", "Minnesota": "MIN", "New England": "NE", "New Orleans": "NO", "New York Giants": "NYG", "New York Jets": "NYJ", "Philadelphia": "PHI",
  "Pittsburgh": "PIT", "San Francisco": "SF", "Seattle": "SEA", "Tampa Bay": "TB", "Tennessee": "TEN", "Washington": "WAS" };
export function chAdd(CH, o) { const d = o.desc; if (!d || d.indexOf("challenged") < 0) return;
  const re = /([A-Z][A-Za-z.]+(?: [A-Z][A-Za-z.]+)*) challenged the .+? ruling, and the play was (REVERSED|Upheld)/g; let m;
  while ((m = re.exec(d))) { const nm = m[1].split(". ").pop(), t = CH_NAME[nm] || ([o.posteam, o.defteam].find(x => x && CH_NAME[nm] === x)); if (!t) continue;
    const x = CH[t] = CH[t] || [0, 0]; x[0]++; if (m[2] === "REVERSED") x[1]++ } }
/* QB short yardage and 4th-down tries (Oct 31, 2:30 am — the owner on "Allen 18 of 20 on 3rd/4th-and-1 sneaks": "can't we infer from the play by
   play? at least for like the goal line and fourth down ones or 3rd and 1 or inches. same with other qbs. like jalen hurts."). From nflverse's
   plays, regular season and playoffs, as the rest of the pack:
   qsy — designed QB runs: the ball carrier is a QB in the players file; no scrambles (nflverse marks a scramble play_type "run" with
     qb_scramble 1), kneels, spikes, two-pointers or aborted snaps. s1 = 3rd or 4th down with 1 to go (ydstogo ≤ 1, inches included),
     g2 = goal to go at the 1 or 2, any down. Each as every such run (s1, g2); m = run_location "middle" (the gamebook's "up the middle" —
     the only ones the page calls sneaks); u = under center (not shotgun) at the middle or a guard (the gamebook often writes a sneak as
     "left guard": Allen's 2025–26 3rd/4th-and-1 runs are 13 "up the middle" of 33). → [runs, conversions (first down or touchdown),
     rushing touchdowns], by player (p) and by offense (t).
   t4 — each offense's 4th-down tries: a run or pass on 4th down (sacks, scrambles, fakes and fumbled snaps included; punts, field goals,
     kneels, spikes and plays wiped out by a penalty aren't — nflverse calls those play types punt / field_goal / qb_kneel / qb_spike /
     no_play), converted = nflverse's fourth_down_converted → [tries, converted] overall (all), by distance (d: 1, 2-3, 4-6, 7+), run / pass,
     and who[gsis] = [carried, converted, threw (sacks included), converted]. */
export const QSY_KEYS = ["s1", "s1m", "s1u", "g2", "g2m", "g2u"];
export const SY_COLS = ["posteam", "two_point_attempt", "qb_kneel", "qb_spike", "aborted_play", "play_type", "down", "ydstogo", "yardline_100", "goal_to_go", "fourth_down_converted",
  "rusher_player_id", "passer_player_id", "qb_scramble", "run_location", "run_gap", "shotgun", "rush_touchdown", "first_down"];
export function syAdd(SX, o, POS) {
  if (!o.posteam || o.two_point_attempt === "1" || o.qb_kneel === "1" || o.qb_spike === "1") return;
  const pt = o.play_type; if (pt !== "run" && pt !== "pass") return;
  const dn = num(o.down), tg = num(o.ydstogo), T = o.posteam, id = v => v && v !== "NA" ? v : null;
  if (dn === 4 && tg != null && tg >= 1) { const F = SX.t4 = SX.t4 || {}, x = F[T] = F[T] || { all: [0, 0], d: {}, run: [0, 0], pass: [0, 0], who: {} }, c = o.fourth_down_converted === "1" ? 1 : 0;
    const b = tg <= 1 ? "1" : tg <= 3 ? "2-3" : tg <= 6 ? "4-6" : "7+";
    for (const a of [x.all, x.d[b] = x.d[b] || [0, 0], x[pt]]) { a[0]++; a[1] += c }
    const w = id(pt === "run" ? o.rusher_player_id : o.passer_player_id); if (w) { const y = x.who[w] = x.who[w] || [0, 0, 0, 0], k = pt === "run" ? 0 : 2; y[k]++; y[k + 1] += c } }
  if (pt !== "run" || o.qb_scramble === "1" || o.aborted_play === "1") return;
  const r = id(o.rusher_player_id); if (!r || !POS || String(POS[r] || "").toUpperCase() !== "QB") return;
  const yl = num(o.yardline_100), s1 = dn >= 3 && tg != null && tg <= 1, g2 = o.goal_to_go === "1" && yl != null && yl <= 2; if (!s1 && !g2) return;
  const mid = o.run_location === "middle", uc = o.shotgun !== "1" && (mid || o.run_gap === "guard"), td = o.rush_touchdown === "1" ? 1 : 0, cv = o.first_down === "1" || td ? 1 : 0;
  const Q = SX.qsy = SX.qsy || { p: {}, t: {} };
  for (const M of [Q.p[r] = Q.p[r] || {}, Q.t[T] = Q.t[T] || {}]) for (const [on, k] of [[s1, "s1"], [g2, "g2"]]) { if (!on) continue;
    for (const [on2, kk] of [[true, k], [mid, k + "m"], [uc, k + "u"]]) if (on2) { const a = M[kk] = M[kk] || [0, 0, 0]; a[0]++; a[1] += cv; a[2] += td } }
}
export function syOut(SX) {
  return { qsy: { cols: ["runs", "conv", "td"], keys: "s1 3rd/4th and 1 · g2 goal to go at the 1–2, any down · m up the middle (sneaks) · u under center, middle or guard",
      note: "designed QB runs (no scrambles, kneels, two-pointers, aborted snaps); conv = first down or TD; p[gsis], t[offense]", p: (SX.qsy && SX.qsy.p) || {}, t: (SX.qsy && SX.qsy.t) || {} },
    t4: { cols: ["tries", "conv"], whoCols: ["carried", "conv", "threw", "conv"], note: "4th-down runs and passes (sacks, scrambles, fakes, fumbled snaps in; punts, FGs, kneels, spikes, no-plays out); conv = nflverse fourth_down_converted; d by yards to go",
      t: SX.t4 || {} } };
}
/* the same two fields alone, for a finished season whose pack is kept (buildNfl adds them onto it — nothing else in it is rebuilt) */
export async function syOnly(S, log, POS) { const t = await get(`pbp/play_by_play_${S}.csv.gz`, log); if (!t) return null; const SX = {}; rows(t, SY_COLS, o => syAdd(SX, o, POS)); return syOut(SX) }
/* Game flow and duos (Oct 31, 2:08 pm — the owner: "yes" to the four play-by-play additions in docs/BROADCAST-PORTAL.md, catalog 5, 10, 11 and 13).
   From nflverse's plays, regular season and playoffs, every game:
   fsc — the first score of each game: [team, quarter, clock, points] (points 6 = a touchdown of any kind, 3 a field goal, 2 a safety), the
     first play after which either total is above 0 (nflverse's total_home_score / total_away_score are the score after the play).
   drv — each game's drives in order (nflverse's fixed_drive): [team, quarter, result, red zone, snaps]. Team = the side on the drive's first
     snap, punt or field-goal try (a muffed or fumbled kickoff recovered by the kicking team is that team's drive); quarter = nflverse's
     drive_quarter_start; result = nflverse's fixed_drive_result, shortened (DRV_RES); red zone 0 = never snapped inside the 20, 1 = a trip,
     2 = a trip that ended in an offensive touchdown — the same rule as team.sit.rz (a run or pass from the 20 or closer, two-pointers,
     kneels, spikes and aborted snaps out), so a team's trips summed over its drives equal team.sit.o.rz; snaps = runs and passes (two-pointers
     out; a drive with 0 is a kneel-out or a kickoff with no snap after it).
   duo — passer → receiver pairs: [targets, catches, yards, TDs, INTs] per pair, regular season (reg) and playoffs (post) apart. A target is a
     pass play to a named receiver (sacks, two-pointers and plays wiped out by a penalty out); yards = nflverse's receiving_yards on a catch
     (yards_gained when that's empty); a TD is his (a lateral after the catch that scores isn't); an INT is a pick on a throw to him.
     Oct 31, 4:14 pm (the owner: "2. "With each QB" on profiles: share, depth and yards-after-catch splits. - yes"): two more, appended so the first
     five stay where they were — ay = nflverse's air_yards summed over his targets (depth = ay ÷ targets), yac = yards_after_catch summed over
     his catches (YAC = yac ÷ catches). A target or catch with neither on file adds 0 (2025–26: 0 targets without air yards, 1 catch without YAC). */
export const DRV_RES = { "Touchdown": "TD", "Field goal": "FG", "Missed field goal": "MFG", "Punt": "P", "Turnover": "TO", "Turnover on downs": "DN", "End of half": "EH", "Opp touchdown": "OTD", "Safety": "SF" };
export const GM_COLS = ["game_id", "season_type", "posteam", "defteam", "home_team", "away_team", "qtr", "time", "play_type", "two_point_attempt", "qb_kneel", "qb_spike", "aborted_play",
  "yardline_100", "fixed_drive", "fixed_drive_result", "drive_quarter_start", "total_home_score", "total_away_score", "pass_touchdown", "rush_touchdown", "passer_player_id", "receiver_player_id",
  "sack", "complete_pass", "interception", "receiving_yards", "yards_gained", "td_player_id", "lateral_receiver_player_id", "air_yards", "yards_after_catch"];
export const DUO_COLS = ["tgt", "rec", "yds", "td", "int", "ay", "yac"];
export function gmAdd(GX, o) {
  const g = o.game_id; if (!g) return; const id = v => v && v !== "NA" ? v : null, pt = o.play_type, F = GX.fsc = GX.fsc || {};
  if (!F[g]) { const hs = num(o.total_home_score), as = num(o.total_away_score); if (hs != null && as != null && hs + as > 0) F[g] = [hs > 0 ? o.home_team : o.away_team, num(o.qtr), o.time || null, hs + as] }
  const two = o.two_point_attempt === "1", scrim = (pt === "run" || pt === "pass") && !two;
  if (o.posteam && id(o.fixed_drive)) { const DV = GX.drv = GX.drv || {}, D = DV[g] = DV[g] || {}, k = o.fixed_drive;
    const d = D[k] = D[k] || { t: o.posteam, firm: false, q: num(o.drive_quarter_start) ?? num(o.qtr), r: DRV_RES[o.fixed_drive_result] || null, rz: 0, n: 0 };
    if (!d.firm && /^(run|pass|punt|field_goal|qb_kneel|qb_spike)$/.test(pt || "")) { d.t = o.posteam; d.firm = true }
    if (scrim) d.n++;
    if (scrim && o.defteam && o.qb_kneel !== "1" && o.qb_spike !== "1" && o.aborted_play !== "1") { const otd = o.pass_touchdown === "1" || o.rush_touchdown === "1";
      if ((num(o.yardline_100) ?? 99) <= 20 && !d.rz) d.rz = 1; if (otd && d.rz) d.rz = 2 } }
  const ps = id(o.passer_player_id), rc = id(o.receiver_player_id);
  if (pt === "pass" && !two && o.sack !== "1" && ps && rc) { const side = o.season_type === "POST" ? "post" : "reg", U = (GX.duo = GX.duo || { reg: {}, post: {} })[side];
    const x = (U[ps] = U[ps] || {})[rc] = U[ps][rc] || [0, 0, 0, 0, 0, 0, 0], c = o.complete_pass === "1", lr = id(o.lateral_receiver_player_id), td = id(o.td_player_id);
    x[0]++; x[5] += num(o.air_yards) ?? 0;
    if (c) { x[1]++; x[2] += num(o.receiving_yards) ?? num(o.yards_gained) ?? 0; if (o.pass_touchdown === "1" && (td ? td === rc : !lr)) x[3]++; x[6] += num(o.yards_after_catch) ?? 0 } if (o.interception === "1") x[4]++ }
}
export function gmOut(GX) {
  const drv = {}; for (const g in GX.drv || {}) drv[g] = Object.entries(GX.drv[g]).sort((a, b) => +a[0] - +b[0]).map(([, d]) => [d.t, d.q, d.r, d.rz, d.n]);
  return { fsc: { cols: ["team", "qtr", "clock", "pts"], note: "the first score of each game (pts 6 a touchdown of any kind, 3 a field goal, 2 a safety); g[game]", g: GX.fsc || {} },
    drv: { cols: ["team", "qtr", "result", "rz", "snaps"], res: Object.fromEntries(Object.entries(DRV_RES).map(([a, b]) => [b, a])),
      note: "each game's drives in order (nflverse fixed_drive); qtr the drive started in; rz 0 never inside the 20, 1 a red-zone trip, 2 a trip ending in an offensive TD (the team.sit.rz rule); snaps = runs and passes; g[game]", g: drv },
    duo: { cols: DUO_COLS, note: "passer → receiver: reg|post[passer gsis][receiver gsis]; sacks, two-pointers and no-plays out; yds = receiving_yards on catches; td = scored by him; ay = air yards summed over his targets, yac = yards after the catch summed over his catches", reg: (GX.duo && GX.duo.reg) || {}, post: (GX.duo && GX.duo.post) || {} } };
}
/* the same three fields alone, for a finished season whose pack is kept (as syOnly) */
export async function gmOnly(S, log) { const t = await get(`pbp/play_by_play_${S}.csv.gz`, log); if (!t) return null; const GX = {}; rows(t, GM_COLS, o => gmAdd(GX, o)); return gmOut(GX) }
/* a pack's duo built before the two added columns (5 a pair) against a new one: every pair the same and its first five numbers equal — the
   check before the new duo replaces the old one on a kept season (nothing in it changes but the two columns added on) */
export function duoSame5(A, B) { if (!A || !B) return false; for (const side of ["reg", "post"]) { const a = A[side] || {}, b = B[side] || {};
  if (Object.keys(a).length !== Object.keys(b).length) return false;
  for (const q in a) { const x = a[q], y = b[q]; if (!y || Object.keys(x).length !== Object.keys(y).length) return false; for (const r in x) { const u = x[r], v = y[r]; if (!v) return false; for (let i = 0; i < 5; i++) if (u[i] !== v[i]) return false } } }
  return true }
/* Who gets the ball in each situation (Oct 31, 4:11–4:14 pm — the owner: "it's more so goedert gets targeted most in 3rd and this long or 1st and 10
   goes to this player most often, this player second" · "1. Situation tags worded as share … - yes"): each offense's targets by receiver in
   each situation, regular season → tsit.t[team][situation][receiver gsis] = [targets, catches, yards]. A target is the duo rule (a pass play
   to a named receiver with a named passer; sacks, two-pointers and plays wiped out by a penalty out); yards = receiving_yards on a catch
   (yards_gained when that's empty). The team's targets in a situation = the sum over its receivers; "otherwise" = all minus the situation.
   Situations (TS_SITS): all; 1st & 10 (not goal to go); 2nd & 1–3 / 4–7 / 8+; 3rd or 4th & 1–3 / 4–7 / 8+; red zone (snapped from the 20 or
   closer); goal to go; two-minute (the last 2:00 of either half, overtime out); trailing late (4th quarter or overtime, his team behind). */
export const TS_SITS = ["all", "d1", "d2s", "d2m", "d2l", "d3s", "d3m", "d3l", "rz", "g2g", "two", "trl"];
export const TS_COLS = ["season_type", "posteam", "play_type", "two_point_attempt", "sack", "passer_player_id", "receiver_player_id", "complete_pass", "receiving_yards", "yards_gained",
  "down", "ydstogo", "yardline_100", "goal_to_go", "half_seconds_remaining", "qtr", "score_differential"];
export function tsKeys(o) { const dn = num(o.down), tg = num(o.ydstogo), g2g = o.goal_to_go === "1", q = num(o.qtr), hs = num(o.half_seconds_remaining), sd = num(o.score_differential), yl = num(o.yardline_100), K = ["all"];
  const b = tg == null ? null : tg <= 3 ? "s" : tg <= 7 ? "m" : "l";
  if (dn === 1 && tg === 10 && !g2g) K.push("d1"); if (dn === 2 && b) K.push("d2" + b); if ((dn === 3 || dn === 4) && b) K.push("d3" + b);
  if (yl != null && yl <= 20) K.push("rz"); if (g2g) K.push("g2g"); if ((q === 2 || q === 4) && hs != null && hs <= 120) K.push("two"); if (q >= 4 && sd != null && sd < 0) K.push("trl");
  return K }
/* explosive plays and field position by team (Nov 20 — the owner on the idea doc, #38 and #41 "yes for NFL"): for each offense and defense,
   regular-season snaps (runs and passes, no kneels, spikes or 2-point tries), 20+ yard gains, and where its drives started (the yard line of
   each drive's first run or pass, as the offense's own yard line). tx.t[team] = { o: [snaps, 20+ gains, drives, start yard sum], d: [same, allowed] } */
const TX_SEEN = new WeakMap();
export function txAdd(TX, o) {
  if (o.season_type !== "REG" || !o.posteam || !o.defteam || o.posteam === "NA" || (o.play_type !== "pass" && o.play_type !== "run") || o.two_point_attempt === "1" || o.qb_kneel === "1" || o.qb_spike === "1") return;
  const A = TX[o.posteam] = TX[o.posteam] || { o: [0, 0, 0, 0], d: [0, 0, 0, 0] }, B = TX[o.defteam] = TX[o.defteam] || { o: [0, 0, 0, 0], d: [0, 0, 0, 0] }, y = num(o.yards_gained);
  A.o[0]++; B.d[0]++; if (y != null && y >= 20) { A.o[1]++; B.d[1]++ }
  let S = TX_SEEN.get(TX); if (!S) TX_SEEN.set(TX, S = new Set()); const k = o.game_id + "|" + o.fixed_drive, yl = num(o.yardline_100);
  if (o.fixed_drive && !S.has(k) && yl != null) { S.add(k); A.o[2]++; A.o[3] += 100 - yl; B.d[2]++; B.d[3] += 100 - yl } }
export function txOut(TX) { return { tx: { cols: ["snaps", "20+ gains", "drives", "start yard sum"], t: TX } } }
/* penalties (Dec 4 — the owner, 9:23 pm, on NFL penalties by team, player and crew: "yes. these would be good to know"): every accepted flag
   (nflverse's penalty = 1; declined and offsetting flags aren't marked), regular season and playoffs →
   pen = { t: { team: { type: [flags, yards] } }, g: { team: games }, p: { player id: [name, team, flags, yards, { type: flags }] } } */
export const PEN_COLS = ["penalty", "penalty_team", "penalty_player_id", "penalty_player_name", "penalty_yards", "penalty_type"];
const PEN_SEEN = new WeakMap();
export function penAdd(PX, o) {
  const T = PX.t = PX.t || {}, G = PX.g = PX.g || {}, P = PX.p = PX.p || {}; let S = PEN_SEEN.get(PX); if (!S) PEN_SEEN.set(PX, S = new Set());
  for (const tm of [o.home_team, o.away_team]) if (tm && tm !== "NA" && o.game_id && !S.has(o.game_id + "|" + tm)) { S.add(o.game_id + "|" + tm); G[tm] = (G[tm] || 0) + 1 }
  if (o.penalty !== "1" || !o.penalty_team || o.penalty_team === "NA") return;
  const tm = o.penalty_team, ty = o.penalty_type && o.penalty_type !== "NA" ? o.penalty_type : "Other", y = num(o.penalty_yards) || 0, A = (T[tm] = T[tm] || {})[ty] = T[tm][ty] || [0, 0]; A[0]++; A[1] += y;
  const id = o.penalty_player_id; if (!id || id === "NA") return; const q = P[id] = P[id] || [o.penalty_player_name || "", tm, 0, 0, {}]; q[1] = tm; if (o.penalty_player_name && o.penalty_player_name !== "NA") q[0] = o.penalty_player_name; q[2]++; q[3] += y; q[4][ty] = (q[4][ty] || 0) + 1 }
export function penOut(PX) { return { pen: { cols: "t: team → type → [flags, yards] · g: team → games · p: player id → [name, team, flags, yards, {type: flags}]", t: PX.t || {}, g: PX.g || {}, p: PX.p || {} } } }
export function tsAdd(TS, o) {
  const id = v => v && v !== "NA" ? v : null, rc = id(o.receiver_player_id);
  if (o.season_type !== "REG" || o.play_type !== "pass" || o.two_point_attempt === "1" || o.sack === "1" || !id(o.passer_player_id) || !rc || !o.posteam) return;
  const T = TS[o.posteam] = TS[o.posteam] || {}, c = o.complete_pass === "1", y = c ? num(o.receiving_yards) ?? num(o.yards_gained) ?? 0 : 0;
  for (const k of tsKeys(o)) { const x = (T[k] = T[k] || {})[rc] = T[k][rc] || [0, 0, 0]; x[0]++; if (c) { x[1]++; x[2] += y } } }
export function tsOut(TS) { return { tsit: { cols: ["tgt", "rec", "yds"], sits: TS_SITS, note: "t[team][situation][receiver gsis] = [targets, catches, yards], regular season; d1 1st & 10 (not goal to go); d2s/m/l 2nd & 1–3 / 4–7 / 8+; d3s/m/l 3rd or 4th & 1–3 / 4–7 / 8+; rz from the 20 or closer; g2g goal to go; two the last 2:00 of either half (not OT); trl 4th quarter or OT, behind. Team targets = sum over receivers; otherwise = all − the situation", t: TS } } }
/* per game for the betting angles (Nov 5): score by quarter, the first touchdown and each team's first touchdown */
export function btAdd(BT, o) { const g = o.game_id; if (!g) return; const B = BT[g] = BT[g] || { h: o.home_team, a: o.away_team, st: o.season_type, q: {}, pv: [0, 0] };
  const hs = num(o.total_home_score), as = num(o.total_away_score), q = num(o.qtr); if (hs == null || as == null) return;
  if (q != null) B.q[q] = [hs, as];
  const pid = o.td_player_id && o.td_player_id !== "NA" ? o.td_player_id : null;
  if (o.touchdown === "1" && pid) { const tm = hs > B.pv[0] ? B.h : as > B.pv[1] ? B.a : o.posteam; if (tm) { const nmk = () => { const n = o.td_player_name && o.td_player_name !== "NA" ? o.td_player_name : null; if (n) (B.nm = B.nm || {})[pid] = n }; if (!B.ftd) { B.ftd = [tm, pid, q]; nmk() } B.tf = B.tf || {}; if (!B.tf[tm]) { B.tf[tm] = pid; nmk() } } }
  B.pv = [hs, as] }
export function btOut(BT) { const g = {}; for (const [k, B] of Object.entries(BT)) { const { pv, ...r } = B; g[k] = r } return { bet: { note: "per game: h/a teams, st season type, q {quarter: [home, away] cumulative at its end}, ftd [team, scorer, quarter] the game's first TD, tf {team: its first TD scorer}, nm {scorer id: name as the play-by-play gives it}", g } } }
export const BT_COLS = ["game_id", "season_type", "home_team", "away_team", "posteam", "qtr", "total_home_score", "total_away_score", "touchdown", "td_player_id", "td_player_name"];
export async function btOnly(S, log) { const t = await get(`pbp/play_by_play_${S}.csv.gz`, log); if (!t) return null; const BT = {}; rows(t, BT_COLS, o => btAdd(BT, o)); return btOut(BT) }
/* carries by situation (Nov 5), the same situations as tsit */
export function csAdd(CS, o) { const id = v => v && v !== "NA" ? v : null, rr = id(o.rusher_player_id);
  if (o.season_type !== "REG" || o.play_type !== "run" || o.two_point_attempt === "1" || !rr || !o.posteam) return;
  const T = CS[o.posteam] = CS[o.posteam] || {}, y = num(o.yards_gained) ?? 0; for (const k of tsKeys(o)) { const x = (T[k] = T[k] || {})[rr] = T[k][rr] || [0, 0]; x[0]++; x[1] += y } }
export function csOut(CS) { return { csit: { cols: ["car", "yds"], sits: TS_SITS, note: "t[team][situation][rusher gsis] = [carries, yards], regular season; same situations as tsit", t: CS } } }
export const CS_COLS = [...TS_COLS, "rusher_player_id"];
export async function csOnly(S, log) { const t = await get(`pbp/play_by_play_${S}.csv.gz`, log); if (!t) return null; const CS = {}; rows(t, CS_COLS, o => csAdd(CS, o)); return csOut(CS) }
export async function tsOnly(S, log) { const t = await get(`pbp/play_by_play_${S}.csv.gz`, log); if (!t) return null; const TS = {}; rows(t, TS_COLS, o => tsAdd(TS, o)); return tsOut(TS) }
/* "When he's out" (Oct 31, 4:12 pm — the owner: "3. "When he's out" on team pages … - yes or even vice versa WR out more TE usage, could proabably
   start to tip 12 personnel"): each team's regular-season games in order, its targets in each, and for every player it targeted, his targets
   in each of those games and his weekly-roster status that week — so the page can tell who took a missing regular's targets and how each
   position group's share moved. Statuses are nflverse's weekly rosters (game-day inactives are listed from 2019 on): A active, I inactive
   (INA), R reserve (RES: injured reserve, PUP, suspended and the like), O on the team's list as something else (practice squad, cut,
   retired, exempt, traded), "-" not on the team's list that week. Targets are the duo rule. This season and last only (buildNfl).
   → { s, t: { team: { w: [week of each game], n: [team targets each game], p: { gsis: [pos, statuses, [targets each game]] } } } } */
const WO_ST = { ACT: "A", INA: "I", RES: "R" };
export async function woBuild(S, log) {
  const t = await get(`pbp/play_by_play_${S}.csv.gz`, log); if (!t) return null; const RW = await get(`weekly_rosters/roster_weekly_${S}.csv`, log); if (!RW) return null;
  const id = v => v && v !== "NA" ? v : null, G = {}, P = {};
  rows(t, ["season_type", "week", "posteam", "play_type", "two_point_attempt", "sack", "passer_player_id", "receiver_player_id"], o => {
    if (o.season_type !== "REG" || !o.posteam) return; const w = num(o.week); if (w == null) return; const T = G[o.posteam] = G[o.posteam] || {}; T[w] = T[w] || 0;
    const rc = id(o.receiver_player_id); if (o.play_type !== "pass" || o.two_point_attempt === "1" || o.sack === "1" || !id(o.passer_player_id) || !rc) return;
    T[w]++; const m = (P[o.posteam] = P[o.posteam] || {})[rc] = P[o.posteam][rc] || {}; m[w] = (m[w] || 0) + 1 });
  const ST = {}, POSN = {};
  rows(RW, ["gsis_id", "week", "game_type", "team", "status", "position"], o => { if (!o.gsis_id || (o.game_type || "REG") !== "REG" || !o.team) return; const k = o.team + "|" + o.gsis_id, w = +o.week;
    const S0 = ST[k] = ST[k] || {}, c = WO_ST[o.status] || "O"; if (!S0[w] || c === "A") S0[w] = c;   /* two rows the same week: active wins */
    const pc = (POSN[k] = POSN[k] || {}), ps = String(o.position || "").toUpperCase(); if (ps) pc[ps] = (pc[ps] || 0) + 1 });
  const out = {};
  for (const tm in G) { const W = Object.keys(G[tm]).map(Number).sort((a, b) => a - b), p = {};
    for (const rc in P[tm] || {}) { const k = tm + "|" + rc, pc = POSN[k] || {}, pos0 = Object.entries(pc).sort((a, b) => b[1] - a[1])[0], pos = pos0 ? (pos0[0] === "FB" || pos0[0] === "HB" ? "RB" : pos0[0]) : null;
      p[rc] = [pos, W.map(w => (ST[k] && ST[k][w]) || "-").join(""), W.map(w => P[tm][rc][w] || 0)] }
    out[tm] = { w: W, n: W.map(w => G[tm][w]), p } }
  return { s: S, note: "t[team] = { w: week of each regular-season game, n: the team's targets in each, p[gsis] = [position (weekly roster, most-listed), status each game (A active, I inactive, R reserve, O on the list as something else, - not on the list), targets each game] }; targets = passes to a named receiver with a named passer, sacks and two-pointers out", t: out };
}
/* ── Pattern hunt 1 on the site (Oct 31, 10:10 pm — the owner, on the QB killer note, each staff's tight-end lean and the landing-spot meter: "i
   like it if it holds up"; all three held up in docs/research/pattern-hunt-1.md). The same rules as the hunt's scripts
   (docs/research/patternhunt/b0_base.py, b0b_targets.py, s3_usage_line.py H47, s4_moves.py H22, s6_kick_def.py H31), regular season only:
   - qbk[defense] = [EPA a dropback vs the QB's own level × 1000, QB-games, dropbacks, spread of the games × 1000]. Each game's QB = the
     passer with the most dropbacks (passes, sacks, scrambles; passer_id, so scrambles count), 15+ of them; a QB needs 4+ such games that
     season. His game's EPA a dropback minus his EPA a dropback in his other such games that season; a defense's season is the dropback-
     weighted average over the QBs it faced.
   - te[team] = [targets to TEs, all targets]: a target = a pass with a listed receiver (receiver_id — the 2003–08 files carry no
     receiver_player_id on incompletions; since Dec 23 get() fills that in, job/nfltargets.mjs), no sacks, spikes or two-point tries; TE = the players file's position.
   - tg[team][gsis] = [targets, games he had a throw, carry or target for them]: who was on the team (the hunt: had a stat line for them).
   Team codes are today's (OAK → LV, SD → LAC, STL → LA). One read of the season's play-by-play (the same file pbp() just read).
   Pattern hunt 2 (Oct 31, 10:30 pm — the owner: "the ones you truly think work and then tell me what you chose after"; docs/research/
   pattern-hunt-2.md, scripts in patternhunt2/ t1_def.py H53 H54 H56 H59, t4_coach.py H93 H97, t5_qb.py H102 H103):
   - qp[passer] = [pressured dropbacks, their EPA × 100, clean dropbacks, their EPA × 100, sacks on pressured dropbacks]: pressure = a
     dropback with a sack or a QB hit (hurries are NGS/PFF data and aren't used).
   - dt[defense] = four styles, each [season value × 100, games, game-to-game spread × 100] (HUNT_DT): opposing backs' and TEs' receiving
     PPR vs each one's own other games (5+ games), opposing offenses' air yards a throw vs their other games (12+ throws), opposing backs'
     yards a carry vs their own (5+ games, 40+ other carries).
   - ct[team] = [4th downs, went for it, expected go × 100 (the league's rate that season in the same distance × field zone × score band;
     not the last 5:00 of a game or 2:00 of the first half, win chance 5–95%), games with early-down pass rate over expected, sum of those
     games' rates × 10 (nflverse's pass_oe on 1st/2nd down, win chance 20–80%, quarters 1–3; 2006 on)]. */
const HUNT_TM = { OAK: "LV", SD: "LAC", STL: "LA", LAR: "LA", JAC: "JAX" };
export const HUNT_COLS = ["game_id", "season_type", "posteam", "defteam", "play_type", "pass_attempt", "sack", "qb_spike", "two_point_attempt", "qb_dropback", "epa", "passer_id", "rusher_id", "receiver_id",
  "qb_hit", "qb_kneel", "qb_scramble", "complete_pass", "yards_gained", "pass_touchdown", "air_yards", "down", "ydstogo", "yardline_100", "score_differential", "wp", "qtr", "game_seconds_remaining", "pass_oe", "rush_touchdown", "desc", "receiver", "rusher"];
export const HUNT_DT = ["rb", "te", "ay", "ru", "wr", "sk"];   /* wr, sk (Dec 3 — the owner's pick "WR killer + Sack defense", tested prediction-first: tagged on weeks 1–9, held up in weeks 10–18 in 11 and 12 of 14 seasons) */
const hb = (o, k) => { const m = o[k] = o[k] || {}; return m };
export function huntAdd(HX, o) {
  if (o.season_type !== "REG" || !o.posteam || !o.game_id) return;
  const tm = HUNT_TM[o.posteam] || o.posteam, df = HUNT_TM[o.defteam] || o.defteam, g = o.game_id, id = v => v && v !== "NA" ? v : null, ps = id(o.passer_id), ru = id(o.rusher_id), rc = id(o.receiver_id);
  /* 4th downs (go, punt or kick), neutral enough to be a choice */
  if (num(o.down) === 4 && /^(pass|run|punt|field_goal)$/.test(o.play_type || "") && o.qb_kneel !== "1") { const wp = num(o.wp), q = num(o.qtr), gs = num(o.game_seconds_remaining), tg = num(o.ydstogo), yl = num(o.yardline_100), sd = num(o.score_differential);
    if (wp != null && wp >= .05 && wp <= .95 && !(q === 4 && gs < 300) && !(q === 2 && gs < 1920) && tg != null && yl != null && sd != null) {
      const yb = tg <= 1 ? 0 : tg <= 2 ? 1 : tg <= 3 ? 2 : tg <= 5 ? 3 : tg <= 10 ? 4 : 5, fb = Math.max(0, Math.min(9, Math.floor(yl / 10))), sb = Math.sign(sd) * (Math.abs(sd) > 8 ? 2 : 1) * (sd === 0 ? 0 : 1);
      const k = yb + "|" + fb + "|" + sb, go = /^(pass|run)$/.test(o.play_type) ? 1 : 0, L = HX.f4L[k] = HX.f4L[k] || [0, 0]; L[0]++; L[1] += go; const T4 = hb(HX.f4, tm), c = T4[k] = T4[k] || [0, 0]; c[0]++; c[1] += go } }
  /* (Dec 19; the owner, 12:24 pm: "a lot of times it's in the play by play") injury notes: "LAC-15-L.McConkey was injured during the play",
     "… has returned to the game", each at his team's last counted play */
  const note = () => { const d = o.desc || ""; if (!/was injured|has returned/.test(d)) return; for (const m of d.matchAll(/([A-Z]{2,3})-\d+-([A-Za-z][A-Za-z.'\- ]+?) (was injured|has returned)/g)) { const t2 = HUNT_TM[m[1]] || m[1], L = HX.pl[g + "|" + t2]; (HX.inj[g + "|" + t2] = HX.inj[g + "|" + t2] || []).push([L ? L.n - 1 : -1, m[2].trim(), m[3] === "was injured" ? 1 : 0]) } };
  if ((o.play_type !== "pass" && o.play_type !== "run") || o.two_point_attempt === "1" || o.qb_spike === "1") { note(); return }
  /* (Dec 19) each offense-game's plays in order, with each target or carry and its receiving points: the top men and early exits for the RB, TE and WR killers */
  { const L = HX.pl[g + "|" + tm] = HX.pl[g + "|" + tm] || { n: 0, L: [] }, k = L.n++;
    if (o.play_type === "pass" && o.pass_attempt === "1" && o.sack !== "1" && rc) L.L.push([k, rc, 1, o.complete_pass === "1" ? 1 + .1 * (num(o.yards_gained) || 0) + (o.pass_touchdown === "1" ? 6 : 0) : 0]);
    else if (o.play_type === "run" && o.qb_scramble !== "1" && ru) L.L.push([k, ru, 0, 0]);
    if (rc && o.receiver) HX.nm[tm + "|" + o.receiver] = rc; if (ru && o.rusher) HX.nm[tm + "|" + o.rusher] = ru; note() }
  const T = HX.tg[tm] = HX.tg[tm] || {}, seen = x => { const m = T[x] = T[x] || [0, new Set()]; m[1].add(g); return m };
  for (const x of [ps, ru, rc]) if (x) seen(x);
  if (df) HX.gd[g + "|" + tm] = df;
  if (o.qb_dropback === "1" && df) { const k2 = g + "|" + tm, x = HX.sk[k2] = HX.sk[k2] || [0, 0]; x[1]++; if (o.sack === "1") x[0]++ }   /* each offense-game's sacks and dropbacks */
  if (o.qb_dropback === "1" && ps && df) { const k = g + "|" + tm + "|" + ps, q = HX.qg[k] = HX.qg[k] || [g, tm, df, ps, 0, 0]; q[4]++; q[5] += num(o.epa) || 0;
    const e = num(o.epa); if (e != null) { const p = HX.qp[ps] = HX.qp[ps] || [0, 0, 0, 0, 0], pr = o.sack === "1" || o.qb_hit === "1"; if (pr) { p[0]++; p[1] += e; if (o.sack === "1") p[4]++ } else { p[2]++; p[3] += e } } }
  if (o.play_type === "pass" && o.pass_attempt === "1" && o.sack !== "1" && rc) { seen(rc)[0]++;
    if (o.complete_pass === "1") { const r = hb(HX.rec, tm + "|" + rc); r[g] = (r[g] || 0) + 1 + .1 * (num(o.yards_gained) || 0) + (o.pass_touchdown === "1" ? 6 : 0) } }
  if (o.play_type === "pass" && o.pass_attempt === "1" && o.sack !== "1" && num(o.air_yards) != null && df) { const a = HX.ay[g + "|" + tm] = HX.ay[g + "|" + tm] || [0, 0]; a[0] += num(o.air_yards); a[1]++ }
  if (o.play_type === "run" && o.qb_scramble !== "1" && ru) { const r = hb(HX.car, tm + "|" + ru), x = r[g] = r[g] || [0, 0, 0]; x[0]++; x[1] += num(o.yards_gained) || 0; if (o.rush_touchdown === "1") x[2]++ }
  const dn = num(o.down), wp = num(o.wp), po = num(o.pass_oe); if ((dn === 1 || dn === 2) && po != null && wp != null && wp >= .2 && wp <= .8 && num(o.qtr) <= 3) { const x = HX.pe[g + "|" + tm] = HX.pe[g + "|" + tm] || [0, 0]; x[0] += po; x[1]++ }
}
const huntSd = (s1, s2, n) => n > 1 ? Math.sqrt(Math.max(0, (s2 - s1 * s1 / n) / (n - 1))) : null;
/* CAP (Dec 23, DC-1): an array to collect each game behind the six numbers, one row a game → huntGames */
export function huntOut(HX, POS = {}, CAP = null) {
  const cap = CAP ? (k, d, g, t, x) => CAP.push({ k, d, g, t, ...x }) : () => { };
  const pos = id => { const p = String(POS[id] || "").toUpperCase(); return p === "FB" || p === "HB" ? "RB" : p };
  /* defense styles: one value per defense-game, then each defense's season */
  const DG = {}, dg = (k, def, g, v, w = 1) => { const D = hb(hb(DG, k), def), x = D[g] = D[g] || [0, 0]; x[0] += v; x[1] += w };
  /* RB, TE and WR killers on the top man only (Dec 19; the owner, 11:36 and 11:42 am: "killing a backup should never qualify for a tag" · "rb should
     count for the RB1 … wrs should be viewed one by one", WR1 picked 12:2x pm; tested docs/research/dt-dec19/): each offense-game's RB1, TE1 and WR1
     = the man at that spot with the most looks (backs: carries + targets; TEs and WRs: targets) in the team's earlier games that season, among the
     men who had a look in this one (the team's first game: this game's looks). If he leaves early (after his last look the team ran 10+ more plays,
     he'd have had 5+ more looks at his usual rate, 4+ for a TE, and the next man at his spot, not the WR2, got 1+ more than his own usual; or the play-by-play
     says he was injured, with no return note or look after it and 20+ of his team's plays left) that man's
     receiving points from there count for the spot. Value: the spot's receiving PPR against the top man's own average in his other games as a
     top man, 5+ such games. */
  { const TG = {}; for (const key in HX.pl) { const [g, t] = key.split("|"); (TG[t] = TG[t] || []).push(g) }
    const PS = { RB: "rb", TE: "te", WR: "wr" }, slot = [];
    for (const t in TG) { const gs = TG[t].sort(), cop = {}, ctp = {}, M = {};
      for (const g of gs) { const X = HX.pl[g + "|" + t], tp = X.n, per = {};
        for (const [k, id, tg, p] of X.L) { const P = pos(id); if (!PS[P]) continue; const m = per[id] = per[id] || { id, P, op: 0, tg: 0, pts: 0, k1: -1 }; if (P === "RB" || tg) m.op++; if (tg) m.tg++; m.pts += p; m.k1 = k }
        for (const m of Object.values(per)) { m.cop = cop[m.id] || 0; m.ctp = ctp[m.id] || 0; m.rate = m.ctp > 0 ? m.cop / m.ctp : m.op / (m.k1 + 1); const s2 = M[m.id] = M[m.id] || [0, 0]; s2[0] += m.op; s2[1] += tp }
        for (const P of ["RB", "TE", "WR"]) { const L = Object.values(per).filter(m => m.P === P).sort((a, b) => b.cop - a.cop || b.op - a.op || (a.id < b.id ? -1 : 1)); if (!L.length) continue; const top = L[0];
          slot.push({ g, t, P, top, tp, L, skip: P === "WR" && L[1] ? L[1].id : null }) }
        for (const m of Object.values(per)) { cop[m.id] = m.cop + m.op; ctp[m.id] = m.ctp + tp } }
      for (const x of slot) if (x.t === t) x.M = M }
    const V = {}; for (const x of slot) { const { top, tp, L, M, g, t } = x, after = tp - (top.k1 + 1), exp = top.rate * after; let v = top.pts;
      if (after >= 10 && exp >= (x.P === "TE" ? 4 : 5)) { const R = {}; for (const [k, id, tg, p] of HX.pl[g + "|" + t].L) { if (k <= top.k1 || id === top.id || id === x.skip || pos(id) !== x.P) continue; const q = R[id] = R[id] || [0, 0]; if (x.P === "RB" || tg) q[0]++; q[1] += p }
        const best = Object.entries(R).sort((a, b) => b[1][0] - a[1][0] || (a[0] < b[0] ? -1 : 1))[0]; if (best) { const s2 = M[best[0]], rexp = s2 && s2[1] ? s2[0] / s2[1] * after : 0; if (best[1][0] - rexp >= 1) { v += best[1][1]; x.out = 1 } } }
      /* else an injury note: he was hurt, no return note after it, no look after it, and 20+ of his team's plays left → the next man's points from that play */
      if (!x.out) { const N = (HX.inj[g + "|" + t] || []).filter(n => HX.nm[t + "|" + n[1]] === top.id), w = N.filter(n => n[2]).pop();
        if (w && !N.some(n => !n[2] && n[0] >= w[0] && N.indexOf(n) > N.indexOf(w)) && top.k1 <= w[0] + 1 && tp - (w[0] + 1) >= 20) { const R = {};
          for (const [k, id, tg, p] of HX.pl[g + "|" + t].L) { if (k <= w[0] || id === top.id || id === x.skip || pos(id) !== x.P) continue; const q = R[id] = R[id] || [0, 0]; if (x.P === "RB" || tg) q[0]++; q[1] += p }
          const b2 = Object.entries(R).sort((a, b) => b[1][0] - a[1][0] || (a[0] < b[0] ? -1 : 1))[0]; if (b2) { v += b2[1][1]; x.sub = 1 } } }
      (V[t + "|" + top.id + "|" + x.P] = V[t + "|" + top.id + "|" + x.P] || []).push([g, v, x.out || x.sub ? 1 : 0]) }
    for (const key in V) { const [t, , P] = key.split("|"), L = V[key], n = L.length; if (n < 5) continue; const tot = L.reduce((a, x) => a + x[1], 0);
      for (const [g, v, lf] of L) { const def = HX.gd[g + "|" + t]; if (def) { dg(PS[P], def, g, v - (tot - v) / (n - 1)); cap(PS[P], def, g, t, { id: key.split("|")[1], v, u: (tot - v) / (n - 1), all: L.map(y => y[0]), out: lf }) } } } }
  for (const key in HX.car) { const [t, id] = key.split("|"); if (pos(id) !== "RB") continue; const C = HX.car[key], gs = Object.keys(C); if (gs.length < 5) continue; const sc = gs.reduce((a, g) => a + C[g][0], 0), sy = gs.reduce((a, g) => a + C[g][1], 0);
    for (const g of gs) { const oc = sc - C[g][0]; if (oc < 40) continue; const def = HX.gd[g + "|" + t]; if (def) { dg("ru", def, g, C[g][1] - C[g][0] * (sy - C[g][1]) / oc, C[g][0]); cap("ru", def, g, t, { n: C[g][0], y: C[g][1], e: C[g][0] * (sy - C[g][1]) / oc }) } } }
  { const O = {}; for (const k in HX.ay) { const [g, t] = k.split("|"), a = HX.ay[k]; if (a[1] < 12) continue; const o = O[t] = O[t] || [0, 0]; o[0] += a[0]; o[1] += a[1] }
    for (const k in HX.ay) { const [g, t] = k.split("|"), a = HX.ay[k]; if (a[1] < 12) continue; const o = O[t], def = HX.gd[k]; if (!def || o[1] - a[1] <= 0) continue; dg("ay", def, g, (a[0] / a[1] - (o[0] - a[0]) / (o[1] - a[1])) * a[1], a[1]); cap("ay", def, g, t, { n: a[1], v: a[0] / a[1], u: (o[0] - a[0]) / (o[1] - a[1]) }) } }
  /* sacks (in percentage points): each offense-game's sack rate a dropback against that offense's rate in its other games (10+ dropbacks), weighted by dropbacks */
  { const O = {}; for (const k in HX.sk) { const [g, t] = k.split("|"), x = HX.sk[k]; if (x[1] < 10) continue; const o = O[t] = O[t] || [0, 0]; o[0] += x[0]; o[1] += x[1] }
    for (const k in HX.sk) { const [g, t] = k.split("|"), x = HX.sk[k]; if (x[1] < 10) continue; const o = O[t], def = HX.gd[k]; if (!def || o[1] - x[1] <= 0) continue; dg("sk", def, g, 100 * (x[0] / x[1] - (o[0] - x[0]) / (o[1] - x[1])) * x[1], x[1]); cap("sk", def, g, t, { n: x[1], v: x[0], u: x[1] * (o[0] - x[0]) / (o[1] - x[1]) }) } }
  const dt = {}; for (const k of HUNT_DT) for (const def in DG[k] || {}) { const L = Object.values(DG[k][def]), n = L.length, sw = L.reduce((a, x) => a + x[1], 0), v = k === "rb" || k === "te" || k === "wr" ? L.reduce((a, x) => a + x[0], 0) / n : L.reduce((a, x) => a + x[0], 0) / sw;
    const per = L.map(x => k === "rb" || k === "te" || k === "wr" ? x[0] : x[0] / x[1]), sd = huntSd(per.reduce((a, b) => a + b, 0), per.reduce((a, b) => a + b * b, 0), n), r = dt[def] = dt[def] || new Array(HUNT_DT.length * 3).fill(null), i = 3 * HUNT_DT.indexOf(k);
    r[i] = Math.round(100 * v); r[i + 1] = n; r[i + 2] = sd == null ? null : Math.round(100 * sd) }
  /* his team = the one he had the most games for */
  const main = id => { let b = null, n = -1; for (const t in HX.tg) { const x = HX.tg[t][id]; if (x && x[1].size > n) { n = x[1].size; b = t } } return b };
  const qp = {}; for (const id in HX.qp) { const p = HX.qp[id]; if (p[0] + p[2] >= 50) qp[id] = [p[0], Math.round(100 * p[1]), p[2], Math.round(100 * p[3]), p[4], main(id)] }
  /* the year-2 test's table: each WR, TE and RB on one team, 4+ games → [gsis, team, games, PPR a game × 10] (catches, receiving and rushing
     yards and touchdowns from the play-by-play; fumbles and two-pointers aren't in it) */
  const ys = []; { const on = {}; for (const t in HX.tg) for (const id in HX.tg[t]) (on[id] = on[id] || []).push(t);
    for (const id in on) { const P = pos(id); if (!/^(WR|TE|RB)$/.test(P) || on[id].length !== 1) continue; const t = on[id][0], gs = HX.tg[t][id][1]; if (gs.size < 4) continue;
      const R = HX.rec[t + "|" + id] || {}, C = HX.car[t + "|" + id] || {}; let fp = 0; for (const g of gs) { fp += R[g] || 0; const c = C[g]; if (c) fp += .1 * c[1] + 6 * c[2] } ys.push([id, t, gs.size, Math.round(10 * fp / gs.size), P]) } }
  const ct = {}; for (const t in HX.tg) { const F = HX.f4[t] || {}; let n = 0, go = 0, ex = 0; for (const k in F) { const L = HX.f4L[k]; n += F[k][0]; go += F[k][1]; ex += F[k][0] * L[1] / L[0] }
    const E = Object.entries(HX.pe).filter(([k]) => k.split("|")[1] === t); ct[t] = [n, go, Math.round(100 * ex), E.length, Math.round(10 * E.reduce((a, [, x]) => a + x[0] / x[1], 0))] }
  /* the game's QB: most dropbacks for that offense (ties: the passer id that sorts first), 15+ */
  const gq = {}; for (const q of Object.values(HX.qg)) { const k = q[0] + "|" + q[1], b = gq[k]; if (!b || q[4] > b[4] || (q[4] === b[4] && q[3] < b[3])) gq[k] = q }
  const R = Object.values(gq).filter(q => q[4] >= 15), S = {}; for (const q of R) { const s = S[q[3]] = S[q[3]] || [0, 0, 0]; s[0] += q[5]; s[1] += q[4]; s[2]++ }
  const D = {}; for (const q of R) { const s = S[q[3]]; if (s[2] < 4) continue; const eff = q[5] / q[4] - (s[0] - q[5]) / (s[1] - q[4]), d = D[q[2]] = D[q[2]] || [0, 0, 0, 0, 0]; d[0] += eff * q[4]; d[1] += q[4]; d[2]++; d[3] += eff; d[4] += eff * eff }
  const qbk = {}; for (const t in D) { const [ws, w, n, s1, s2] = D[t], m = s1 / n, sd = n > 1 ? Math.sqrt(Math.max(0, (s2 - n * m * m) / (n - 1))) : null; qbk[t] = [Math.round(1000 * ws / w), n, w, sd == null ? null : Math.round(1000 * sd)] }
  const tg = {}, te = {}; for (const t in HX.tg) { const o = tg[t] = {}; let a = 0, e = 0; for (const id in HX.tg[t]) { const [n, gs] = HX.tg[t][id]; o[id] = [n, gs.size]; a += n; if (String(POS[id] || "").toUpperCase() === "TE") e += n } te[t] = [e, a] }
  return { qbk, te, tg, qp, dt, ct, ys };
}
/* the hunt's year-2 test (patternhunt/s10_checks.py yr2), re-run from the table on every write: next season's PPR a game minus this
   season's, for the same player (one team each season, 4+ games both), on age (21–34, one-year bins), season and two indicators — his
   year 1 → 2 and year 2 → 3 (veterans are the baseline); standard errors clustered by player. Also the later half of the rookie classes
   alone, and the last four seasons' changes alone. YS[season] = rows; BORN[gsis] = "YYYY-MM-DD"; ROOK[gsis] = rookie season. */
function huntOls(X, y, cl) {
  const n = y.length, k = X[0].length, A = Array.from({ length: k }, () => new Float64Array(k)), b0 = new Float64Array(k);
  for (let i = 0; i < n; i++) { const x = X[i]; for (let a = 0; a < k; a++) { if (!x[a]) continue; b0[a] += x[a] * y[i]; for (let c = 0; c < k; c++) if (x[c]) A[a][c] += x[a] * x[c] } }
  /* invert (Gauss–Jordan with a tiny ridge for empty dummies) */
  const M = A.map((r, i) => { const z = Array.from(r); z[i] += 1e-9; return z.concat(Array.from({ length: k }, (_, j) => j === i ? 1 : 0)) });
  for (let c = 0; c < k; c++) { let p = c; for (let r = c + 1; r < k; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]]; const d = M[c][c]; if (Math.abs(d) < 1e-12) continue;
    for (let j = 0; j < 2 * k; j++) M[c][j] /= d; for (let r = 0; r < k; r++) if (r !== c && M[r][c]) { const f = M[r][c]; for (let j = 0; j < 2 * k; j++) M[r][j] -= f * M[c][j] } }
  const I = M.map(r => r.slice(k)), b = I.map(r => r.reduce((a, v, j) => a + v * b0[j], 0));
  const S = {}; for (let i = 0; i < n; i++) { const u = y[i] - X[i].reduce((a, v, j) => a + v * b[j], 0), s = S[cl[i]] = S[cl[i]] || new Float64Array(k); for (let a = 0; a < k; a++) s[a] += X[i][a] * u }
  const G = Object.keys(S).length, mid = Array.from({ length: k }, () => new Float64Array(k)); for (const s of Object.values(S)) for (let a = 0; a < k; a++) if (s[a]) for (let c = 0; c < k; c++) mid[a][c] += s[a] * s[c];
  const V = I.map(r => Array.from({ length: k }, (_, c) => { let v = 0; for (let a = 0; a < k; a++) if (r[a]) for (let d = 0; d < k; d++) v += r[a] * mid[a][d] * I[d][c]; return v * G / Math.max(G - 1, 1) }));
  return { b, se: b.map((_, i) => Math.sqrt(Math.max(0, V[i][i]))), G };
}
export function huntY2(YS, BORN = {}, ROOK = {}) {
  const by = {}; for (const s in YS) for (const r of YS[s] || []) (by[r[0]] = by[r[0]] || {})[s] = r;
  const out = {}, posOf = {}; for (const s in YS) for (const r of YS[s]) posOf[r[0]] = r[4];
  for (const P of ["WR", "TE", "RB"]) {
    const rows = []; for (const id in by) { if (posOf[id] !== P) continue; const rk = ROOK[id], bd = BORN[id] ? Date.parse(BORN[id]) : NaN; if (!(rk >= 1999) || !isFinite(bd)) continue;
      for (const s in by[id]) { const a = by[id][s], c = by[id][+s + 1]; if (!c) continue; const exp = +s - rk + 1; if (exp < 1) continue;
        rows.push({ id, s: +s, rk, exp, age: (Date.parse(s + "-09-01") - bd) / 31557600000, dy: (c[3] - a[3]) / 10 }) } }
    const fit = R => { if (R.length < 80) return null; const ages = [...new Set(R.map(r => Math.round(Math.min(34, Math.max(21, r.age)))))].sort((a, b) => a - b).slice(1), ss = [...new Set(R.map(r => r.s))].sort((a, b) => a - b).slice(1);
      const X = R.map(r => { const a = Math.round(Math.min(34, Math.max(21, r.age))); return [1, r.exp === 1 ? 1 : 0, r.exp === 2 ? 1 : 0, ...ages.map(v => a === v ? 1 : 0), ...ss.map(v => r.s === v ? 1 : 0)] });
      const f = huntOls(X, R.map(r => r.dy), R.map(r => r.id)); return { b: Math.round(1000 * f.b[1]) / 1000, se: Math.round(1000 * f.se[1]) / 1000, n: R.filter(r => r.exp === 1).length, G: f.G } };
    const rks = [...new Set(rows.map(r => r.rk))].sort((a, b) => a - b), mid = rks[rks.length >> 1], last = Math.max(...rows.map(r => r.s));
    out[P] = { all: fit(rows), late: fit(rows.filter(r => r.rk >= mid)), lateFrom: mid, hold: fit(rows.filter(r => r.s >= last - 3)), holdFrom: last - 3 + 1 } }
  return out;
}
export const huntNew = () => ({ qg: {}, tg: {}, gd: {}, qp: {}, rec: {}, car: {}, ay: {}, pe: {}, f4: {}, f4L: {}, sk: {}, pl: {}, inj: {}, nm: {} });
/* (Dec 22, the owner, 7:47 am, on the ▲▼ by each defense rank: "i like just the arrows") dtp = the same dt worked out from only the games before the latest
   full week (dtw), the same way, so the page can say which way each defense's rank moved since last week. The week is game_id's second part. A week
   counts once 12 of its games are in (a week has 13 to 16): after only a Thursday or Saturday game the arrows still compare with the week before it
   (the Looks Audit, Dec 22), and don't wait for Monday night */
const HUNT_WKG = 12;
const huntWk = g => +String(g || "").split("_")[1] || 0;
export async function huntSeason(S, log, POS) { const t = await get(`pbp/play_by_play_${S}.csv.gz`, log); if (!t) return null; const HX = huntNew(), R = [], WG = {}; let W = 0;
  rows(t, HUNT_COLS, o => { huntAdd(HX, o); if (o.season_type === "REG") { R.push(o); (WG[huntWk(o.game_id)] = WG[huntWk(o.game_id)] || new Set()).add(o.game_id) } });
  for (const w in WG) if (+w > W && WG[w].size >= HUNT_WKG) W = +w;
  const CAP = [], B = huntOut(HX, POS, CAP); B.gm = CAP; if (W > 1) { try { const HP = huntNew(); for (const o of R) if (huntWk(o.game_id) < W) huntAdd(HP, o); B.dtp = huntOut(HP, POS).dt; B.dtw = W } catch (e) { log && log(`nfl: hunt ${S} last week's dt: ${e.message}`) } }
  return B }
/* The games behind each number (Dec 23, the owner's pick on DC-1: "C · Short, then all"): p<Y>_nfl-huntg, read only when a tag is tapped or a player's page opens.
   d[defense][style] = one row a game, oldest first. Top men (rb te wr): [week, his team, gsis, points × 10, his usual × 10, catches, yards, TDs, usual catches × 10, usual yards × 10, 1 = the next man's points count from when he left];
   the rest: [week, team, value × 10, its usual × 10, chances] — ru: yards, what those carries usually get · ay: air yards a throw · sk: sacks. "Usual" = the same games the number uses. logs = this season's game logs (LOG_COLS). */
export const HUNTG_COLS = { top: ["week", "team", "gsis", "ppr10", "usual10", "rec", "yds", "td", "usualRec10", "usualYds10", "left"], team: ["week", "team", "value10", "usual10", "chances"] };
export function huntGames(CAP, logs) { const D = {}, ci = Object.fromEntries(LOG_COLS.map((c, i) => [c, i])), T = {}, x10 = v => Math.round(10 * v), row = (id, g) => ((logs && logs[id]) || []).find(r => r[ci.game] === g), ln = (id, g) => { const r = row(id, g); return r ? [r[ci.rec] || 0, r[ci.yds] || 0, r[ci.td] || 0] : [0, 0, 0] };
  for (const c of CAP) { const L = hb(hb(D, c.d), c.k), w = huntWk(c.g); if (c.id) { const m = ln(c.id, c.g), O = c.all.filter(g => g !== c.g).map(g => ln(c.id, g)), av = i => O.reduce((a, r) => a + r[i], 0) / O.length; L[c.g + c.t] = [w, c.t, c.id, x10(c.v), x10(c.u), ...m, x10(av(0)), x10(av(1)), ...(c.out ? [1] : [])] }
    else if (c.k === "ru") { const k = c.g + "|" + c.t, z = T[k] = T[k] || { n: 0, y: 0, e: 0 }; z.n += c.n; z.y += c.y; z.e += c.e; L[c.g + c.t] = [w, c.t, x10(z.y), x10(z.e), z.n] }
    else L[c.g + c.t] = [w, c.t, x10(c.v), x10(c.u), c.n] }
  for (const d in D) for (const k in D[d]) D[d][k] = Object.values(D[d][k]).sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1)); return D }
/* Seasons built this run (B[season] = huntOut) onto the last pack (H0). For each arrival season s with s − 1 and s both at hand:
   vac[s][team] = [targets the team had in s − 1 from players not on it in s, its targets in s − 1, the five biggest of them [gsis, targets]];
   mv[s] = every WR, TE or RB on one team in s − 1 and another in s (one team each season):
   [gsis, from, to, his share of the old team's targets × 1000, his share of the new team's × 1000, games then, games now, the new team's
   vacated share × 1000]. tg is kept for the last two seasons only (src), so the next run can redo this season's arrivals. */
export const HUNT_V = 2;   /* 2 (Dec 19): RB, TE and WR killers on the top man (huntOut); a plain run leaves the v1 pack alone until an nflhistory run writes every season again */
/* SRC0 = the job-only pack (p<Y>_nfl-huntsrc: ys[season] = the year-2 table); X = { born, rook } from the players pack. Returns the page's
   pack with y2 = huntY2 re-run on every season on file, and SRC (to write back) — use huntMerge(...).H / .SRC */
export function huntMerge(H0, B, lastPlayed, POS = {}, SRC0 = null, X = {}) {
  const SRC = SRC0 && SRC0.v === HUNT_V ? { v: HUNT_V, ys: { ...(SRC0.ys || {}) } } : { v: HUNT_V, ys: {} };
  for (const s in B) if (B[s] && B[s].ys) SRC.ys[s] = B[s].ys;
  const H = H0 && H0.v === HUNT_V ? JSON.parse(JSON.stringify(H0)) : { v: HUNT_V, s: {}, vac: {}, mv: {}, src: {}, fin: {} };
  try { H.y2 = huntY2(SRC.ys, X.born || {}, X.rook || {}); H.y2.at = Object.keys(SRC.ys).length } catch (e) { H.y2 = null }
  Object.defineProperty(H, "SRC", { value: SRC, enumerable: false });
  for (const k of ["s", "vac", "mv", "src", "fin"]) H[k] = H[k] || {};
  for (const s in B) { if (!B[s]) continue; H.s[s] = { qbk: B[s].qbk, te: B[s].te, qp: B[s].qp, dt: B[s].dt, ct: B[s].ct }; if (B[s].dtp) { H.s[s].dtp = B[s].dtp; H.s[s].dtw = B[s].dtw } if (+s < lastPlayed) H.fin[s] = 1 }
  const tgOf = s => (B[s] && B[s].tg) || H.src[s] || null, one = T => { const at = {}; for (const t in T) for (const id in T[t]) (at[id] = at[id] || []).push(t); return at };
  for (const s0 of Object.keys(B)) for (const s of [+s0, +s0 + 1]) { const A = tgOf(s - 1), N = tgOf(s); if (!A || !N) continue;
    const V = H.vac[s] = {}, tot = T => Object.values(T).reduce((a, x) => a + x[0], 0);
    for (const t in A) { const on = N[t] || {}, L = Object.entries(A[t]).filter(([id, x]) => !(id in on) && x[0] > 0).sort((a, b) => b[1][0] - a[1][0] || (a[0] < b[0] ? -1 : 1));
      V[t] = [L.reduce((a, x) => a + x[1][0], 0), tot(A[t]), L.slice(0, 5).map(([id, x]) => [id, x[0]])] }
    const a0 = one(A), a1 = one(N), M = [];
    for (const id in a1) { const p = String(POS[id] || "").toUpperCase(), pos = p === "FB" || p === "HB" ? "RB" : p; if (!/^(WR|TE|RB)$/.test(pos)) continue;
      if (!a0[id] || a0[id].length !== 1 || a1[id].length !== 1 || a0[id][0] === a1[id][0]) continue; const f = a0[id][0], to = a1[id][0], v = V[to];
      const T0 = tot(A[f]), T1 = tot(N[to]); M.push([id, f, to, T0 ? Math.round(1000 * A[f][id][0] / T0) : null, T1 ? Math.round(1000 * N[to][id][0] / T1) : null, A[f][id][1], N[to][id][1], v && v[1] ? Math.round(1000 * v[0] / v[1]) : null]) }
    H.mv[s] = M.sort((a, b) => (a[0] < b[0] ? -1 : 1)) }
  for (const s in B) if (B[s] && B[s].tg) H.src[s] = B[s].tg;
  for (const s of Object.keys(H.src)) if (+s < lastPlayed - 1) delete H.src[s];
  H.dtCols = HUNT_DT; H.qpCols = ["pressured dropbacks", "their EPA × 100", "clean dropbacks", "their EPA × 100", "sacks on pressured dropbacks", "his team (most games)"]; H.ctCols = ["4th downs", "went for it", "expected go × 100", "games (early-down pass rate)", "sum of game pass rate over expected × 10"];
  H.note = "s[season] = { qbk[defense] = [EPA a dropback vs the QB's own level × 1000 (negative = QBs played below their own level), QB-games, dropbacks, game-to-game spread × 1000], te[team] = [targets to TEs, all targets], qp[passer] (qpCols), dt[defense] = for each of dtCols (rb, te: opposing backs' / TEs' receiving PPR a game vs their own; ay: opposing air yards a throw vs their own; ru: opposing backs' yards a carry vs their own) [season value × 100, games, game spread × 100], dtp = the same from only the games before week dtw (the latest week with 12 or more games in; for the ▲▼), ct[team] (ctCols) } · vac[s][team] = [targets in s − 1 by players not on the team in s, team targets in s − 1, top five [gsis, targets]] · mv[s] = [gsis, from, to, share before × 1000, share after × 1000, games before, games after, new team's vacated share × 1000] (WR/TE/RB on one team each season) · src = the last two seasons' targets and games by team and player · fin[s] = built after the season ended · regular season, nflverse play-by-play";
  return H;
}
/* Coaches' calls (Nov 16 — the owner, 7:31–7:32 pm: "yes. dan campbell in particular has left a lot of points on the board" · "yes it should be
   on the site"): for each head coach and team (nflverse's home_coach / away_coach for the offense), regular season and playoffs:
   g games · n4 4th downs where the team ran, passed, punted or kicked a field goal (no-plays, kneels and spikes out), leaving out the last
   5:00 of the 4th quarter, overtime and plays where the offense's win chance was under 5% or over 95% · go / cv went for it, converted
   (fourth_down_converted) · sn / sgo / scv the same on 4th-and-1–2 from the offense's own 40 on · run / runm, pass / passm the tries by kind ·
   p2 / p2m two-point tries and makes (two_point_conv_result success), p2r / p2rm, p2p / p2pm by run and pass. Same counting as the read-only
   probe the numbers were first shown from (docs/research/patternhunt3/coachcalls.mjs). */
export const CD_COLS = ["g", "n4", "go", "cv", "sn", "sgo", "scv", "run", "runm", "pass", "passm", "p2", "p2m", "p2r", "p2rm", "p2p", "p2pm"];
/* (Dec 24) what the play was. The source marks a play "no play" now and then when the flag came after it and it stood: 435 punts of 2003 and 2004 (holding on the return), Detroit's 42-yard fake in 2022.
   Nobody wrote "No Play" beside it, so it's what was tried */
export const stood = o => { const t = o.play_type; if (t !== "no_play" || !o.desc || /no play/i.test(o.desc)) return t; return o.punt_attempt === "1" ? "punt" : o.field_goal_attempt === "1" ? "field_goal" : o.pass_attempt === "1" ? "pass" : o.rush_attempt === "1" ? "run" : t };
export function cdAdd(CD, o) {
  const T = o.posteam, c = T && coachOf(o.game_id, T, T === o.home_team ? o.home_coach : T === o.away_team ? o.away_coach : null); if (!c || c === "NA") return;
  const k = c + "|" + T, x = CD[k] = CD[k] || { gs: new Set(), v: new Array(CD_COLS.length).fill(0) }, I = n => CD_COLS.indexOf(n), add = n => x.v[I(n)]++;
  if (o.game_id) x.gs.add(o.game_id);
  const pt = stood(o);
  if (o.two_point_attempt === "1") { add("p2"); const ok = o.two_point_conv_result === "success"; if (ok) add("p2m"); if (pt === "run") { add("p2r"); if (ok) add("p2rm") } else if (pt === "pass") { add("p2p"); if (ok) add("p2pm") } return }
  if (o.down !== "4" || !["run", "pass", "punt", "field_goal"].includes(pt) || o.qb_kneel === "1" || o.qb_spike === "1") return;
  const q = num(o.qtr), gsr = num(o.game_seconds_remaining), wp = num(o.wp); if (q == null || q >= 5 || (q === 4 && gsr != null && gsr < 300) || !(wp >= .05 && wp <= .95)) return;
  const go = pt === "run" || pt === "pass", cv = o.fourth_down_converted === "1", tg = num(o.ydstogo), yl = num(o.yardline_100), short = tg != null && yl != null && tg <= 2 && yl <= 60;
  add("n4"); if (go) { add("go"); if (cv) add("cv"); add(pt); if (cv) add(pt + "m") }
  if (short) { add("sn"); if (go) { add("sgo"); if (cv) add("scv") } } }
export function cdOut(CD) { const t = {}; for (const k in CD) { const x = CD[k]; x.v[0] = x.gs.size; t[k] = x.v } return { cols: CD_COLS, note: "coach|team → counts; see cdAdd", t } }
export async function pbp(S, log, POS = null, WPW = null) {
  const t = await get(`pbp/play_by_play_${S}.csv.gz`, log); if (!t) return null;
  const LGD = {}, LYH = {}, CD = {}, DVX = {}, TOX = {};
  const P = {}, R = {}, U = {}, T = {}, G = {}, WX = {}, DRV = {}, LASTQB = {}, FS = {}, DF = {}, OPQ = {}, INJ = {}, BON = {};
  const TTG = {}, RGM = {}, TCH = {}, UGM = {};   /* TCH: team touches (carries + catches) by game and situation; UGM: the games each back carried in (Oct 30) */
  const GPL = {}, SEEN_KEYS = ["passer_player_id", "receiver_player_id", "rusher_player_id", "solo_tackle_1_player_id", "solo_tackle_2_player_id", "assist_tackle_1_player_id", "assist_tackle_2_player_id", "tackle_with_assist_1_player_id", "tackle_with_assist_2_player_id", "pass_defense_1_player_id", "pass_defense_2_player_id", "interception_player_id", "sack_player_id", "half_sack_1_player_id", "half_sack_2_player_id", "qb_hit_1_player_id", "qb_hit_2_player_id", "forced_fumble_player_1_player_id", "forced_fumble_player_2_player_id", "tackle_for_loss_1_player_id", "tackle_for_loss_2_player_id", "lateral_receiver_player_id", "lateral_rusher_player_id"];
  /* who was thrown at on each side (Sept 30: "Detroit's best side" means nothing if Detroit gets torn apart everywhere): each
     receiver's targets and yards by side, and against each defense by side — so a side can be judged against who was thrown at */
  const RS = {}, DS = {}, LG = { L: [0, 0], M: [0, 0], R: [0, 0] }, RZ = {}, DZ = {}, LZ = {};   // the same by zone (depth × side)
  /* each defender's plays, like the college chart but named outright by nflverse: pass plays near him by zone × side (catches he
     tackled, passes defended, picks), run tackles by side (stops = 2 yards or less), sacks, QB hits, forced fumbles, TFLs.
     Sides are the offense's left / middle / right, as the play-by-play gives them. */
  /* where a tackle happens (Oct 1): a "stop" holds the play short of a successful gain — under 45% of the yards needed on 1st down,
     60% on 2nd, all of them on 3rd/4th. Tested 2016–25: a defender's stop share and his average tackle depth repeat year to year (LB 0.43–0.52,
     DB 0.49–0.51, DL 0.25–0.39 — far more than tackle counts tell you), and for DL/LB they predict next year's starts beyond this year's starts
     and tackles (0.11–0.13). More tackles went with a lower stop rate for linebackers (−0.32): volume isn't quality. */
  const STOPN = o => { const dn = num(o.down) || 1, tg = num(o.ydstogo) || 10; return (dn === 1 ? .45 : dn === 2 ? .6 : 1) * tg };
  const df = (id, t) => { const d = DF[id] = DF[id] || { t, P: {}, R: { L: [0, 0], M: [0, 0], R: [0, 0] }, Q: [0, 0, 0, 0, 0, 0], sk: 0, qbh: 0, ff: 0, tfl: 0, g: new Set() }; d.t = t; return d };
  const ids = (o, ks) => { const out = []; for (const k of ks) if (o[k] && o[k] !== "NA" && !out.includes(o[k])) out.push(o[k]); return out };
  const hsF = o => num(o.total_home_score) != null && num(o.total_away_score) != null;
  const WPS = {}, YACS = [], LATS = [], TD = {}, CH = {}, SX = {}, GX = {}, TS = {}, CS = {}, BT = {}, TX = {}, PX = {};
  const pl = (M, id) => M[id] = M[id] || { Z: {}, all: line(), late: line(), third: [0, 0], rz: line(), two: line() };
  /* field position of a snap: backed up (own 1–10), own 11 to midfield, their 49–21, red zone 20–11, inside the 10; short yardage = 3rd or 4th and 1–2 */
  const fpos = o => { const y = num(o.yardline_100) || 50; return y >= 90 ? "bk" : y >= 50 ? "own" : y >= 21 ? "opp" : y >= 11 ? "rz2" : "i10" }, shortY = o => num(o.down) >= 3 && (num(o.ydstogo) || 99) <= 2, longY = o => num(o.down) >= 3 && (num(o.ydstogo) || 0) >= 7;   /* 3rd/4th and 7+ (Oct 29, the owner: "for receivers it should really be 3rd and long … who the QBs most reliable receivers are") */
  const zc = (Z, k) => Z[k] = Z[k] || [0, 0, 0, 0, 0, 0];   // att, cmp, yds, td, int, epa
  rows(t, ["game_id", "season_type", "home_team", "away_team", "posteam", "defteam", "qtr", "down", "ydstogo", "yardline_100", "play_type", "yards_gained", "passing_yards", "pass_location",
    "air_yards", "run_location", "epa", "score_differential", "total_home_score", "total_away_score", "complete_pass", "interception", "touchdown", "td_team", "sack", "fumble_lost",
    "passer_player_id", "receiver_player_id", "rusher_player_id", "qb_spike", "qb_kneel", "two_point_attempt", "first_down", "third_down_converted", "aborted_play", "weather", "roof", "stadium",
    "fixed_drive", "half_seconds_remaining", "posteam_score", "defteam_score", "posteam_score_post", "defteam_score_post", "run_gap", "success",
    "solo_tackle_1_player_id", "solo_tackle_2_player_id", "assist_tackle_1_player_id", "assist_tackle_2_player_id", "tackle_with_assist_1_player_id", "tackle_with_assist_2_player_id",
    "pass_defense_1_player_id", "pass_defense_2_player_id", "interception_player_id", "sack_player_id", "half_sack_1_player_id", "half_sack_2_player_id",
    "qb_hit_1_player_id", "qb_hit_2_player_id", "forced_fumble_player_1_player_id", "forced_fumble_player_2_player_id", "tackle_for_loss_1_player_id", "tackle_for_loss_2_player_id", "desc", "wp", "pass_touchdown", "rush_touchdown", "return_touchdown", "td_player_id", "td_player_name", "receiving_yards", "rushing_yards",
    "lateral_receiver_player_id", "lateral_receiving_yards", "lateral_rusher_player_id", "lateral_rushing_yards", "cpoe", "comp_air_epa", "comp_yac_epa", "qb_scramble", "pass_oe", "qb_dropback", "game_seconds_remaining", "spread_line", "posteam_timeouts_remaining", "defteam_timeouts_remaining", "yards_after_catch", "shotgun", "no_huddle", "pass_length", "goal_to_go", "fourth_down_converted", "punt_attempt", "field_goal_attempt", "pass_attempt", "rush_attempt", "time", "fixed_drive_result", "drive_quarter_start", "home_coach", "away_coach", "two_point_conv_result", "week", "timeout", "timeout_team", ...PEN_COLS], o => {
    const g = o.game_id; if (!g) return; nflDriveAdd(DVX, o); toAdd(TOX, o);   /* each drive's worth and each coach's timeouts (Dec 23, job/drives.mjs) */
    /* Oct 29 (the owner: in-game injuries from our own play-by-play): each game's plays in order, each offense's snaps so far, and the last play every
       player was named on (carry, catch, throw, tackle, sack, pass defended…) — to tell whether a man hurt on a play ever came back */
    const GQ = GPL[g] = GPL[g] || { n: 0, off: {}, seen: {} }, pi = ++GQ.n;
    if (o.posteam && /^(pass|run|qb_kneel|qb_spike|no_play)$/.test(o.play_type || "")) GQ.off[o.posteam] = (GQ.off[o.posteam] || 0) + 1;
    for (const k of SEEN_KEYS) { const v = o[k]; if (v && v !== "NA") GQ.seen[v] = pi }
    /* fantasy bonuses by player and game: [pass TD 40+, 50+, rush TD 40+, 50+, catch TD 40+, 50+, pick-six thrown, completion 40+, run 40+, catch 40+] */
    if (o.two_point_attempt !== "1") { const yg = num(o.yards_gained), id = x => x && x !== "NA" ? x : null;
      const b = (pid, i) => { if (!pid) return; const m = BON[pid] = BON[pid] || {}; (m[g] = m[g] || new Array(BON_N).fill(0))[i]++ };
      const ps = id(o.passer_player_id), rc = id(o.receiver_player_id), ru = id(o.rusher_player_id), tdId = id(o.td_player_id);   /* Oct 26: was `td`, shadowing the play's touchdown flag (the `rz` setup) */
      /* laterals (Oct 4 — Evans caught it for 2 and pitched to Deebo Samuel, who went 80 for the score): the passer gets the whole play;
         each ball carrier gets his own yards, and the touchdown bonus goes to whoever scored */
      const lrc = id(o.lateral_receiver_player_id), lru = id(o.lateral_rusher_player_id), lry = num(o.lateral_receiving_yards) || 0, lrr = num(o.lateral_rushing_yards) || 0;
      const rcY = lrc ? num(o.receiving_yards) ?? (yg - lry) : yg, ruY = lru ? num(o.rushing_yards) ?? (yg - lrr) : yg;
      if (o.pass_touchdown === "1" && yg != null) { if (yg >= 40) b(ps, 0); if (yg >= 50) b(ps, 1);
        const [who, y] = lrc && tdId === lrc ? [lrc, lry] : [rc, rcY]; if (y >= 40) b(who, 4); if (y >= 50) b(who, 5) }
      if (o.rush_touchdown === "1" && yg != null) { const [who, y] = lru && tdId === lru ? [lru, lrr] : [ru, ruY]; if (y >= 40) b(who, 2); if (y >= 50) b(who, 3) }
      if (o.interception === "1" && o.return_touchdown === "1") b(ps, 6);
      if (o.complete_pass === "1" && yg != null) { if (yg >= 40) b(ps, 7); if (rcY >= 40) b(rc, 9); if (lrc && lry >= 40) b(lrc, 9) }
      if (o.play_type === "run" && yg != null) { if (ruY >= 40) b(ru, 8); if (lru && lrr >= 40) b(lru, 8) } }
    /* hurt during a game (Oct 3: "why don't you see it when it says a player was injured during the play?"): the play-by-play's own line,
       "L.McConkey was injured during the play." — kept by game with the quarter; matched to players after the logs are built */
    if (o.desc && o.desc.includes("injured")) { const re = /((?:[A-Z][a-z]?\.){1,2}\s?(?:St\.\s?)?[A-Z][A-Za-z'\-]+(?:\s(?:Jr|Sr|II|III|IV|V)\.?)?) was injured/g; let mm;
      while ((mm = re.exec(o.desc))) (INJ[g] = INJ[g] || []).push([mm[1], num(o.qtr) || null, o.posteam || null, o.defteam || null, pi, GQ.off[o.posteam] || 0, GQ.off[o.defteam] || 0]) }
    /* each ball-carrier's and target's opportunities, by where they came (Oct 3: "where his usage is on the field, middle, redzone,
       what down"): carries by field position, targets by depth, red-zone and end-zone targets, how many came while the game was still
       competitive (win probability 10–90%), and on 3rd/4th down. Values come later, fitted on the past. */
    if (o.season_type !== "POST" && !(o.two_point_attempt === "1" || o.qb_kneel === "1" || o.qb_spike === "1" || o.aborted_play === "1")) {
      const yl = num(o.yardline_100), wp = num(o.wp), comp = wp != null && wp >= .1 && wp <= .9, d34 = num(o.down) >= 3;
      const op = id => { const m = OPQ[id] = OPQ[id] || {}; return m[g] = m[g] || new Array(OPQ_COLS.length).fill(0) };
      if (o.play_type === "run" && o.rusher_player_id && o.rusher_player_id !== "NA" && yl != null) { const x = op(o.rusher_player_id);
        x[yl <= 5 ? 0 : yl <= 10 ? 1 : yl <= 20 ? 2 : yl <= 50 ? 3 : 4]++; if (comp) x[11]++; if (d34) x[13]++ }
      else if (o.play_type === "pass" && o.receiver_player_id && o.receiver_player_id !== "NA" && yl != null) { const x = op(o.receiver_player_id), ay = num(o.air_yards);
        x[ay == null ? 6 : ay < 0 ? 5 : ay < 10 ? 6 : ay < 20 ? 7 : 8]++; if (yl <= 20) x[9]++; if (ay != null && ay >= yl) x[10]++; if (comp) x[12]++; if (d34) x[13]++ } }
    /* drives, for comebacks and game-winning drives (Sept 29: clutch in depth). Whose drive it is, and the score it starts from, come from its first snap, punt or kick (Dec 23): its first row can be a kickoff the
       other side got back. How it ends is read from the scoreboard, since the extra point after a pick-six is the other side's row. A drive with no pass in it is his who last threw for them */
    if (o.posteam && o.fixed_drive) { const k = g + "|" + o.fixed_drive, ps = num(o.posteam_score), ds = num(o.defteam_score), qt = num(o.qtr), m0 = ps != null && ds != null ? ps - ds : null, pid = o.passer_player_id && o.passer_player_id !== "NA" ? o.passer_player_id : null, tq = g + "|" + o.posteam;
      const dv = DRV[k] = DRV[k] || { g, t: o.posteam, n: num(o.fixed_drive), q: null, d0: null, d4: null, d1: null, P: {}, near: null, post: o.season_type !== "REG" };
      if (/^(run|pass|punt|field_goal|qb_kneel|qb_spike)$/.test(o.play_type || "")) { if (!dv.firm) { dv.firm = 1; dv.t = o.posteam; dv.d0 = m0; dv.near = LASTQB[tq] || null } dv.q = qt; if (qt >= 4 && dv.d4 == null) dv.d4 = o.posteam === dv.t || m0 == null ? m0 : -m0; if (pid && o.posteam === dv.t) dv.P[pid] = (dv.P[pid] || 0) + 1 }
      if (pid) LASTQB[tq] = pid; dv.r = o.fixed_drive_result;
      const hs1 = num(o.total_home_score), as1 = num(o.total_away_score); if (hs1 != null && as1 != null) dv.d1 = o.home_team === dv.t ? hs1 - as1 : as1 - hs1 }
    if (hsF(o)) FS[g] = [o.home_team, o.away_team, num(o.total_home_score), num(o.total_away_score)];
    if (!(g in WX)) WX[g] = precipOf(o.weather, fixRoof(o.roof, o.stadium));
    /* the score as the game went: home margin at the half, after three quarters, low and high */
    const hs = num(o.total_home_score), as = num(o.total_away_score), q = num(o.qtr);
    if (hs != null && as != null) { const m = hs - as, x = G[g] = G[g] || [null, null, 0, 0, o.home_team, o.away_team];
      if (q <= 2) x[0] = m; if (q <= 3) x[1] = m; if (m < x[2]) x[2] = m; if (m > x[3]) x[3] = m }
    cdAdd(CD, o); tendAdd(TD, o); chAdd(CH, o); if (POS) syAdd(SX, o, POS); gmAdd(GX, o); tsAdd(TS, o); csAdd(CS, o); btAdd(BT, o); txAdd(TX, o); penAdd(PX, o);
    if (o.two_point_attempt === "1" || o.qb_spike === "1" || o.qb_kneel === "1" || o.aborted_play === "1") return;
    /* pass protection (Oct 1: the best offensive lines): dropbacks, sacks and QB hits, for the offense (prO, and game by game prG)
       and the defense (prD) — so a line's sack rate can be read against the pass rushes it faced */
    if (o.play_type === "pass" && o.posteam && o.defteam) { const hit = !!o.qb_hit_1_player_id || o.sack === "1";
      const pr = (k, tm) => { const x = T[tm] = T[tm] || { off: {}, def: {} }; return x[k] = x[k] || [0, 0, 0] };
      for (const v of [pr("prO", o.posteam), pr("prD", o.defteam)]) { v[0]++; if (o.sack === "1") v[1]++; if (hit) v[2]++ }
      const gq = (T[o.posteam].prG = T[o.posteam].prG || {})[g] = T[o.posteam].prG[g] || [0, 0, 0]; gq[0]++; if (o.sack === "1") gq[1]++; if (hit) gq[2]++ }
    if (o.defteam && (o.play_type === "pass" || o.play_type === "run")) {
      const t = o.defteam, tk = ids(o, ["solo_tackle_1_player_id", "solo_tackle_2_player_id", "assist_tackle_1_player_id", "assist_tackle_2_player_id", "tackle_with_assist_1_player_id", "tackle_with_assist_2_player_id"]);
      for (const id of ids(o, ["sack_player_id"])) df(id, t).sk += 1;
      for (const id of ids(o, ["half_sack_1_player_id", "half_sack_2_player_id"])) df(id, t).sk += .5;
      for (const id of ids(o, ["qb_hit_1_player_id", "qb_hit_2_player_id"])) df(id, t).qbh++;
      for (const id of ids(o, ["forced_fumble_player_1_player_id", "forced_fumble_player_2_player_id"])) df(id, t).ff++;
      for (const id of ids(o, ["tackle_for_loss_1_player_id", "tackle_for_loss_2_player_id"])) df(id, t).tfl++;
      const side = LOC[o.play_type === "pass" ? o.pass_location : o.run_location];
      if (o.play_type === "pass" && o.sack !== "1" && side) { const z = ZONE(num(o.air_yards)), k = (z || "S") + side;
        const hit = (id, i) => { const d = df(id, t); d.g.add(g); const a = d.P[k] = d.P[k] || [0, 0, 0]; a[i]++ };
        if (o.complete_pass === "1") for (const id of tk) { hit(id, 0); const q = df(id, t).Q, y = num(o.yards_gained) || 0; q[3]++; q[4] += y; if (y < STOPN(o)) q[5]++ }
        for (const id of ids(o, ["pass_defense_1_player_id", "pass_defense_2_player_id"])) hit(id, 1);
        for (const id of ids(o, ["interception_player_id"])) hit(id, 2) }
      else if (o.play_type === "run" && side) { const y = num(o.yards_gained) || 0; for (const id of tk) { const d = df(id, t); d.g.add(g); d.R[side][0]++; if (y <= 2) d.R[side][1]++; d.Q[0]++; d.Q[1] += y; if (y < STOPN(o)) d.Q[2]++ } } }
    const pt = o.play_type, epa = num(o.epa) || 0, yds = num(o.yards_gained) || 0, late = q >= 4 && Math.abs(num(o.score_differential) || 0) <= 8,
      third = num(o.down) === 3, rz = (num(o.yardline_100) || 99) <= 20, td = o.touchdown === "1" && (!o.td_team || o.td_team === "NA" || o.td_team === o.posteam), fl = o.fumble_lost === "1",   /* the offense's own touchdown: a fumble run back by the defense is also "touchdown" (Dec 15, data audit #47) */
      two = (num(o.half_seconds_remaining) ?? 999) <= 120 && q !== 5;   // the two-minute drill: last 2:00 of either half
    /* Oct 11 (#334 — the owner on nflverse's unused columns: "i don't get why all this stuff is available and we arent using it"): per QB
       adv = [CPOE sum, plays with CPOE, completed air EPA, completed YAC EPA, attempts, scrambles, dropbacks]; per team proe = [pass rate over
       expected sum (points), plays with it] — nflverse's own models (completion probability, expected pass rate), not ours */
    if (o.qb_dropback === "1" && o.two_point_attempt !== "1") { const qid = o.qb_scramble === "1" ? o.rusher_player_id : o.passer_player_id;
      if (qid && qid !== "NA") { const a = pl(P, qid).adv = pl(P, qid).adv || [0, 0, 0, 0, 0, 0, 0]; a[6]++; if (o.qb_scramble === "1") a[5]++;
        const c = num(o.cpoe); if (c != null) { a[0] += c; a[1]++ } const ae = num(o.comp_air_epa), ye = num(o.comp_yac_epa);   /* completions only (nflverse: 0 on an incompletion); air_epa/yac_epa would charge every incompletion to YAC */ if (ae != null && ye != null && o.sack !== "1") { a[2] += ae; a[3] += ye; a[4]++ } } }
    /* Oct 12 (the owner: NFL team situational lines "yes, obviously" — approved in the first audit): each team's offense and defense on third
       down (conversions), late and close (4th/OT within 8), the two-minute drill (EPA per play) and red-zone trips (drives that reached
       the 20, and how many ended in a touchdown) → team.sit = { o, d } with third [att, conv], late [plays, epa], two [plays, epa], rz [trips, td] */
    if ((pt === "pass" || pt === "run") && o.posteam && o.defteam && o.two_point_attempt !== "1") {
      /* per game, each side's plays, EPA and successes → team.gm[game] = [off plays, off epa, off success, def plays, def epa, def success] (Oct 12) */
      { const ep0 = num(o.epa) || 0, sc = o.success === "1" ? 1 : 0; for (const [t, k] of [[o.posteam, 0], [o.defteam, 3]]) { const x = T[t] = T[t] || { off: {}, def: {} }, gm = (x.gm = x.gm || {})[g] = (x.gm || {})[g] || [0, 0, 0, 0, 0, 0]; gm[k]++; gm[k + 1] += ep0; gm[k + 2] += sc } }
      const S2 = t => { const x = T[t] = T[t] || { off: {}, def: {} }; return x.sit = x.sit || { o: { third: [0, 0], late: [0, 0], two: [0, 0], rzd: {} }, d: { third: [0, 0], late: [0, 0], two: [0, 0], rzd: {} } } };
      const ep = num(o.epa) || 0, k = g + "|" + o.fixed_drive, otd = o.pass_touchdown === "1" || o.rush_touchdown === "1";
      for (const z of [S2(o.posteam).o, S2(o.defteam).d]) {
        if (third) { z.third[0]++; if (o.third_down_converted === "1") z.third[1]++ }
        if (late) { z.late[0]++; z.late[1] += ep } if (two) { z.two[0]++; z.two[1] += ep }
        if ((num(o.yardline_100) ?? 99) <= 20 || (otd && k in z.rzd)) { if (!(k in z.rzd)) z.rzd[k] = 0; if (otd) z.rzd[k] = 1 } } }
    /* special teams (Oct 12 — first audit: "special teams people … hmm. ok"): each team's EPA on its own punts, kickoffs and field goals
       (and extra points), and on the punts and kickoffs it returned → team.st = { pu, ko, fg, pr, kr: [plays, epa] } */
    if (/^(punt|kickoff|field_goal|extra_point)$/.test(o.play_type || "") && o.posteam && o.defteam && num(o.epa) != null) { const ep = num(o.epa);
      const ST = t => { const x = T[t] = T[t] || { off: {}, def: {} }; return x.st = x.st || { pu: [0, 0], ko: [0, 0], fg: [0, 0], pr: [0, 0], kr: [0, 0] } };
      /* nflverse puts the kicking team in posteam on punts and field goals, and the RECEIVING team on kickoffs */
      if (o.play_type === "punt") { const a = ST(o.posteam).pu, b = ST(o.defteam).pr; a[0]++; a[1] += ep; b[0]++; b[1] -= ep }
      else if (o.play_type === "kickoff") { const a = ST(o.defteam).ko, b = ST(o.posteam).kr; a[0]++; a[1] -= ep; b[0]++; b[1] += ep }
      else { const a = ST(o.posteam).fg; a[0]++; a[1] += ep } }
    /* Oct 12 (round 2, on nflverse's win probability added — the owner: "who comes up with this?"): the play's state for OUR win model (the one
       on the game pages), kept in order per game so each play's win probability added can be worked out after the loop; and each
       completion's air yards, side and yards after the catch for our own expected-YAC */
    if (o.posteam && o.defteam && num(o.down) >= 1 && num(o.game_seconds_remaining) != null && num(o.score_differential) != null) {
      const home = o.posteam === o.home_team, sp0 = num(o.spread_line) || 0;
      (WPS[g] = WPS[g] || []).push({ off: o.posteam, m: num(o.score_differential), sec: num(o.game_seconds_remaining), sp: home ? sp0 : -sp0, ytg: num(o.yardline_100) ?? 75, dn: num(o.down), ds: num(o.ydstogo) || 10, home, q: num(o.qtr) || 1, tp: num(o.posteam_timeouts_remaining), td: num(o.defteam_timeouts_remaining),
        pt, ps: o.passer_player_id && o.passer_player_id !== "NA" ? o.passer_player_id : null, ru: o.rusher_player_id && o.rusher_player_id !== "NA" ? o.rusher_player_id : null, rc: o.receiver_player_id && o.receiver_player_id !== "NA" ? o.receiver_player_id : null,
        /* round 3 (the owner ticked "defensive win probability"): the defenders who made the play — sack (halves split), interception, forced fumble */
        dfx: [...ids(o, ["sack_player_id"]).map(id => [id, 1]), ...ids(o, ["half_sack_1_player_id", "half_sack_2_player_id"]).map(id => [id, .5]), ...ids(o, ["interception_player_id"]).map(id => [id, 1]), ...ids(o, ["forced_fumble_player_1_player_id", "forced_fumble_player_2_player_id"]).map(id => [id, 1])], dft: o.defteam }) }
    if (o.passer_player_id && o.complete_pass === "1" && o.receiver_player_id && o.receiver_player_id !== "NA" && num(o.yards_after_catch) != null && num(o.air_yards) != null)
      YACS.push([o.receiver_player_id, Math.max(-5, Math.min(40, Math.round(num(o.air_yards) / 5) * 5)) + "|" + (o.pass_location || "x"), num(o.yards_after_catch)]);
    { const po = num(o.pass_oe); if (po != null && o.defteam && (pt === "pass" || pt === "run") && o.two_point_attempt !== "1") { const tdef = T[o.defteam] = T[o.defteam] || { off: {}, def: {} }, xd = tdef.proeD = tdef.proeD || [0, 0]; xd[0] += po; xd[1]++ } }
    { const po = num(o.pass_oe); if (po != null && o.posteam && (pt === "pass" || pt === "run") && o.two_point_attempt !== "1") { const tt = T[o.posteam] = T[o.posteam] || { off: {}, def: {} }, x = tt.proe = tt.proe || [0, 0]; x[0] += po; x[1]++ } }
    if (pt === "pass" && o.passer_player_id) {
      const ev = { sack: o.sack === "1", cmp: o.complete_pass === "1", int: o.interception === "1", td: td && o.interception !== "1", fl, yds, epa, fd: o.first_down === "1" };
      const p = pl(P, o.passer_player_id), ev0 = ev; { const ev = { ...ev0, yds: num(o.passing_yards) ?? ev0.yds };   /* his own yards on a completion with a lateral */ addPass(p.all, ev); if (late) addPass(p.late, ev); if (rz) addPass(p.rz, ev); if (two) addPass(p.two, ev);
      /* Oct 29 (the owner: "that same data should be on the QBs and WR & TEs"): the same situations as a back's runs — short yardage and field
         position — and, below, which side each throw went (left / middle / right) in each of them */
      { const zb = fpos(o); addPass(p[zb] = p[zb] || line(), ev); if (shortY(o)) addPass(p.sy = p.sy || line(), ev); if (longY(o)) addPass(p.tl = p.tl || line(), ev) } }
      if (third && !ev.sack) { p.third[0]++; if (o.third_down_converted === "1") p.third[1]++ }
      if (!ev.sack && o.receiver_player_id && o.receiver_player_id !== "NA" && o.posteam && o.complete_pass === "1") { const tc = TCH[g + "|" + o.posteam] = TCH[g + "|" + o.posteam] || {}; for (const k2 of ["all", ...(late ? ["late"] : []), ...(rz ? ["rz"] : []), fpos(o), ...(shortY(o) ? ["sy"] : []), ...(longY(o) ? ["tl"] : [])]) tc[k2] = (tc[k2] || 0) + 1 }
      if (!ev.sack && o.receiver_player_id && o.receiver_player_id !== "NA" && o.posteam) { const tg = (TTG[g + "|" + o.posteam] = TTG[g + "|" + o.posteam] || {}); for (const k2 of ["all", ...(late ? ["late"] : []), ...(rz ? ["rz"] : []), fpos(o), ...(shortY(o) ? ["sy"] : []), ...(longY(o) ? ["tl"] : [])]) tg[k2] = (tg[k2] || 0) + 1 }
      const z = ZONE(num(o.air_yards)), d = LOC[o.pass_location];
      if (!ev.sack && z && d) { const k = z + d, add = A => { A[0]++; if (ev.cmp) { A[1]++; A[2] += yds } if (ev.td) A[3]++; if (ev.int) A[4]++; A[5] += epa };
        add(zc(p.Z, k));
        const di = d === "L" ? 0 : d === "M" ? 1 : 2, sit3 = obj => { const S3 = obj.sd = obj.sd || {}, b = key => (S3[key] = S3[key] || [0, 0, 0])[di]++; b("all"); if (late) b("late"); if (rz) b("rz"); b(fpos(o)); if (shortY(o)) b("sy"); if (longY(o)) b("tl") }; sit3(p);
        const off = T[o.posteam] = T[o.posteam] || { off: {}, def: {} }, def = T[o.defteam] = T[o.defteam] || { off: {}, def: {} };
        add(zc(off.off, k)); add(zc(def.def, k));
        if (o.receiver_player_id) { const rid = o.receiver_player_id, ry = ev.cmp ? yds : 0;
          const rs = (RS[rid] = RS[rid] || {})[d] = RS[rid][d] || [0, 0]; rs[0]++; rs[1] += ry; LG[d][0]++; LG[d][1] += ry;
          const dsx = ((DS[o.defteam] = DS[o.defteam] || {})[d] = DS[o.defteam][d] || {}), x = dsx[rid] = dsx[rid] || [0, 0]; x[0]++; x[1] += ry;
          /* Oct 26 audit (H2): was `const rz`, which hid the play's red-zone flag below — every target counted as a red-zone target */
          const rzr = (RZ[rid] = RZ[rid] || {})[k] = RZ[rid][k] || [0, 0]; rzr[0]++; rzr[1] += ry; const lz = LZ[k] = LZ[k] || [0, 0]; lz[0]++; lz[1] += ry;
          const dzx = ((DZ[o.defteam] = DZ[o.defteam] || {})[k] = DZ[o.defteam][k] || {}), xz = dzx[rid] = dzx[rid] || [0, 0]; xz[0]++; xz[1] += ry;
          /* a lateral after the catch (Dec 24): Mike Evans caught it for 2 and pitched to Deebo Samuel, who went 80 for the score. The target, the catch and the 2 are Evans's; the 80 and the touchdown are Samuel's */
          const lat = o.lateral_receiver_player_id && o.lateral_receiver_player_id !== "NA" ? o.lateral_receiver_player_id : null, team0 = ev, yd0 = yds; if (lat && ev.cmp) LATS.push([lat, num(o.lateral_receiving_yards) || 0, ev.td && o.td_player_id === lat, ["all", ...(late ? ["late"] : []), ...(rz ? ["rz"] : []), ...(two ? ["two"] : []), fpos(o), ...(shortY(o) ? ["sy"] : []), ...(longY(o) ? ["tl"] : [])]]);
          { const yds = team0.cmp ? num(o.receiving_yards) ?? yd0 : yd0, ev = { ...team0, yds, td: team0.td && !(lat && o.td_player_id === lat) };
          const r = pl(R, o.receiver_player_id); { const A = zc(r.Z, k); A[0]++; if (ev.cmp) { A[1]++; A[2] += yds } if (ev.td) A[3]++; if (ev.int) A[4]++; A[5] += epa } addPass(r.all, ev); if (late) addPass(r.late, ev); if (rz) addPass(r.rz, ev); if (two) addPass(r.two, ev);
          { const zb = fpos(o); addPass(r[zb] = r[zb] || line(), ev); if (shortY(o)) addPass(r.sy = r.sy || line(), ev); if (longY(o)) addPass(r.tl = r.tl || line(), ev) } sit3(r);
          /* the team's targets in the same situations, in the games he was targeted (his target share there), and his targets behind the line
             of scrimmage (screens, swings, flips — caught in the backfield) */
          const sits = ["all", ...(late ? ["late"] : []), ...(rz ? ["rz"] : []), fpos(o), ...(shortY(o) ? ["sy"] : []), ...(longY(o) ? ["tl"] : [])];
          (RGM[rid] = RGM[rid] || new Set()).add(g + "|" + o.posteam);
          if (num(o.air_yards) < 0) { const bl = r.bl = r.bl || {}; for (const k2 of sits) { const x = bl[k2] = bl[k2] || [0, 0, 0]; x[0]++; if (ev.cmp) { x[1]++; x[2] += yds } } }
          if (third) { r.third[0]++; if (o.third_down_converted === "1") r.third[1]++ } } } }
    } else if (pt === "run" && o.rusher_player_id) {
      /* the line by gap (Sept 30: OL and DL by side): each run's gap — left end / tackle / guard, middle, right guard / tackle / end —
         for the offense running it and the defense stopping it: carries, yards, EPA, successful plays */
      { const loc = o.run_location, gp = o.run_gap, k = loc === "middle" ? "M" : loc === "left" || loc === "right" ? (loc[0].toUpperCase() + ({ end: "E", tackle: "T", guard: "G" }[gp] || "")) : null;
        if (k && k.length === 2 || k === "M") { const tO = T[o.posteam] = T[o.posteam] || { off: {}, def: {} }, tD = T[o.defteam] = T[o.defteam] || { off: {}, def: {} };
          tO.gapO = tO.gapO || {}; tD.gapD = tD.gapD || {}; const x1 = tO.gapO[k] = tO.gapO[k] || [0, 0, 0, 0], x2 = tD.gapD[k] = tD.gapD[k] || [0, 0, 0, 0];
          for (const x of [x1, x2]) { x[0]++; x[1] += yds; x[2] += epa; if (o.success === "1") x[3]++ }
          /* the league at each gap on designed runs only (Oct 16): QB scrambles average far more than a handoff and were lifting the
             league line from 4.1 to 4.4 a carry, so every back's "vs the league" read about 0.3 too low */
          if (o.qb_scramble !== "1") { const lg = LGD[k] = LGD[k] || [0, 0]; lg[0]++; lg[1] += yds }
          /* the same, game by game, for the offense — the line's lift (Sept 30: this year's starters vs how that spot ran last year) */
          const gg = (tO.gapG = tO.gapG || {})[g] = tO.gapG[g] || {}, x3 = gg[k] = gg[k] || [0, 0, 0, 0]; x3[0]++; x3[1] += yds; x3[2] += epa; if (o.success === "1") x3[3]++
          /* the ball carrier's own gaps (Sept 30: the run chart — his yards a carry at each gap against his own average) */
          const ur = U[o.rusher_player_id] = U[o.rusher_player_id] || { dir: {}, all: [0, 0, 0, 0], late: [0, 0, 0, 0], rz: [0, 0, 0, 0], third: [0, 0] };
          const xg = (ur.gap = ur.gap || {})[k] = ur.gap[k] || [0, 0, 0]; xg[0]++; xg[1] += yds; if (o.success === "1") xg[2]++;
          /* direction by situation (Oct 24, the owner: "add percentages for which direction they run in those instances. L CL C CR R"):
             carries left edge / left tackle–guard / middle / right guard–tackle / right edge, for every carry, late and close, red zone, third down */
          const d5 = { LE: 0, LT: 1, LG: 1, M: 2, RG: 3, RT: 3, RE: 4 }[k], sd = ur.sd = ur.sd || { all: [0, 0, 0, 0, 0], late: [0, 0, 0, 0, 0], rz: [0, 0, 0, 0, 0], third: [0, 0, 0, 0, 0] };
          sd.all[d5]++; if (late) sd.late[d5]++; if (rz) sd.rz[d5]++; if (third) sd.third[d5]++;
          /* by field position and short yardage (Oct 24 — the owner: "we could have done things like between groupings of yard lines on the field") */
          const zb = fpos(o); (sd[zb] = sd[zb] || [0, 0, 0, 0, 0])[d5]++; if (shortY(o)) (sd.sy = sd.sy || [0, 0, 0, 0, 0])[d5]++ } }
      const u = U[o.rusher_player_id] = U[o.rusher_player_id] || { dir: {}, all: [0, 0, 0, 0], late: [0, 0, 0, 0], rz: [0, 0, 0, 0], third: [0, 0] };   // carries, yards, TD, EPA
      const add = A => { A[0]++; A[1] += yds; if (td) A[2]++; A[3] += epa };
      add(u.all); if (late) add(u.late); if (rz) add(u.rz); { const zb = fpos(o); add(u[zb] = u[zb] || [0, 0, 0, 0]); if (shortY(o)) { add(u.sy = u.sy || [0, 0, 0, 0]); if (o.first_down === "1" || td) (u.syc = u.syc || [0])[0]++ } } const d = LOC[o.run_location] || "M"; add(u.dir[d] = u.dir[d] || [0, 0, 0, 0]);
      if (third) { u.third[0]++; if (o.third_down_converted === "1") u.third[1]++ }
      /* touch share (Oct 30 — the owner: "the touch share for rbs in the same situations"): his team's carries in each situation, game by game */
      if (o.posteam) { const tc = TCH[g + "|" + o.posteam] = TCH[g + "|" + o.posteam] || {}; for (const k2 of ["all", ...(late ? ["late"] : []), ...(rz ? ["rz"] : []), fpos(o), ...(shortY(o) ? ["sy"] : []), ...(longY(o) ? ["tl"] : [])]) tc[k2] = (tc[k2] || 0) + 1;
        (UGM[o.rusher_player_id] = UGM[o.rusher_player_id] || new Set()).add(g + "|" + o.posteam) }
      /* how his carries go (Oct 16 — the owner on Jeanty: "that jeanty one is eye opening"): every designed carry's yards, counted by yard
         (yards → carries), for the back, the offense, the defense facing it and the league, so the site can split carries into stuffed
         (0 or less) / short (1–3) / good (4–9) / big (10+), find the typical carry, and take out his longest runs. Scrambles left out. */
      if (o.qb_scramble !== "1" && o.yards_gained !== "" && o.yards_gained !== "NA") { const yk = String(Math.round(yds)), inc = H => { H[yk] = (H[yk] || 0) + 1 };
        inc(u.yh = u.yh || {}); inc(LYH);
        if (o.posteam && o.defteam) { const tO = T[o.posteam] = T[o.posteam] || { off: {}, def: {} }, tD = T[o.defteam] = T[o.defteam] || { off: {}, def: {} }; inc(tO.yhO = tO.yhO || {}); inc(tD.yhD = tD.yhD || {}) } }
    }
  });
  p4Clutch(DRV, FS, id => pl(P, id));
  /* round the EPA sums */
  const fix = o => { for (const k in o) { const v = o[k]; if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) if (typeof v[i] === "number" && !Number.isInteger(v[i])) v[i] = r2(v[i]) } else if (v && typeof v === "object") fix(v) } };
  /* each defense's sides against who was thrown at: yards allowed vs what those same receivers get on that side against everyone
     else (their other games, shrunk toward the league's number for that side with 20 targets' weight) → [targets, yards, expected yards] */
  for (const def in DS) { const t0 = T[def] = T[def] || { off: {}, def: {} }; t0.sideAdj = {};
    for (const sd of ["L", "M", "R"]) { const M = DS[def][sd]; if (!M) continue; const lg = LG[sd][0] ? LG[sd][1] / LG[sd][0] : 7; let n = 0, a = 0, e = 0;
      for (const rid in M) { const [tt, yy] = M[rid], tot = RS[rid][sd], ot = tot[0] - tt, oy = tot[1] - yy; n += tt; a += yy; e += tt * (oy + 20 * lg) / (ot + 20) }
      t0.sideAdj[sd] = [n, a, Math.round(e)] }
    t0.zoneAdj = {}; for (const zk in DZ[def] || {}) { const M = DZ[def][zk], lg = LZ[zk][0] ? LZ[zk][1] / LZ[zk][0] : 7; let n = 0, a = 0, e = 0;
      for (const rid in M) { const [tt, yy] = M[rid], tot = RZ[rid][zk], ot = tot[0] - tt, oy = tot[1] - yy; n += tt; a += yy; e += tt * (oy + 10 * lg) / (ot + 10) }
      t0.zoneAdj[zk] = [n, a, Math.round(e)] } }
  /* the run defense by gap against who it faced (Sept 30: use all the data): every carry an offense ran at a gap against this
     defense, against what that offense gets at that gap in its other games (shrunk toward the league's number with 20 carries'
     weight) → team[def].gapAdj[gap] = [carries, yards, expected yards] */
  { const lgG = {}; for (const t in T) for (const k in T[t].gapO || {}) { const a = lgG[k] = lgG[k] || [0, 0]; a[0] += T[t].gapO[k][0]; a[1] += T[t].gapO[k][1] }
    for (const off in T) { const GG = T[off].gapG || {}, tot = T[off].gapO || {};
      for (const g in GG) { const f = FS[g]; if (!f) continue; const def = f[0] === off ? f[1] : f[0]; if (!def || def === off) continue; const tD = T[def] = T[def] || { off: {}, def: {} }; tD.gapAdj = tD.gapAdj || {};
        for (const k in GG[g]) { const [c, y] = GG[g][k], all = tot[k], lg = lgG[k] && lgG[k][0] ? lgG[k][1] / lgG[k][0] : 4.3; if (!all) continue;
          const oc = all[0] - c, oy = all[1] - y, x = tD.gapAdj[k] = tD.gapAdj[k] || [0, 0, 0]; x[0] += c; x[1] += y; x[2] += c * (oy + 20 * lg) / (oc + 20) } } }
    for (const t in T) for (const k in T[t].gapAdj || {}) T[t].gapAdj[k] = T[t].gapAdj[k].map(v => Math.round(v)) }
  for (const id in DF) { DF[id].g = DF[id].g.size; for (const k in DF[id].P) if (!DF[id].P[k].some(Boolean)) delete DF[id].P[k] }
  /* win probability added with our own model (the NFL win chance on the game pages, the same curve: job/wp.mjs, its numbers handed in as WPW, since Dec 23): each play's chance for the offense
     before the snap against the next snap's (from the same side), the last play against the final result; credited to the passer on
     dropbacks, the rusher on runs and the receiver on targets → pass/rush/rec[id].wpa = [plays, wpa sum] */
  { const k1 = {}; for (const g in WPS) k1[g] = WPS[g][0].home; const wp = (x, g) => !WPW ? 0 : wpNfl(WPW, { ...x, k: x.home === k1[g] ? -1 : 1 });   /* the team with the first ball kicks off after the half */
    const add = (M, id, v) => { if (!id) return; const x = pl(M, id); if (!WPW) return; const a = x.wpa = x.wpa || [0, 0]; a[0]++; a[1] += v };   /* no curve: the men and the teams as ever, no column (wpKeep fills it from last time) */
    for (const [g, L] of Object.entries(WPS)) { const fin = FS[g]; for (let i = 0; i < L.length; i++) { const a = L[i]; let j = i + 1; while (L[j] && L[j].pt === "punt") j++;   /* a failed 3rd down is paid for in full: past the punt to the next real snap, since nobody is charged for a punt (the Data Checker, Dec 23) */
        const b = L[j]; let after;
        if (b) { const w = wp(b, g); after = b.off === a.off ? w : 1 - w } else if (fin && fin[2] != null && fin[3] != null) { const hm = a.home ? fin[2] - fin[3] : fin[3] - fin[2]; after = hm > 0 ? 1 : hm < 0 ? 0 : .5 } else continue;
        const d = after - wp(a, g); if (a.pt === "pass") { add(P, a.ps, d); add(R, a.rc, d) } else if (a.pt === "run") add(U, a.ru, d);
        /* the defense gains what the offense lost: a defender's share of the play (half a sack is half) → df[id].wpa = [plays, sum] */
        for (const [id, sh] of a.dfx || []) { const x = df(id, a.dft); if (!WPW) continue; const w = x.wpa = x.wpa || [0, 0]; w[0] += sh; w[1] += -d * sh } } } }
  for (const id in DF) { const d = DF[id]; if (d.g instanceof Set) d.g = d.g.size; if (d.wpa) d.wpa = d.wpa.map(v => Math.round(v * 1000) / 1000) }
  /* our own expected yards after the catch: the league's average YAC this season for the same air-yards band (5-yard steps) and side;
     each receiver's YAC over that, per catch → rec[id].yacx = [catches, yac over expected sum] */
  for (const [id, y, td, sits] of LATS) if (R[id]) for (const k of sits) { const A = R[id][k] = R[id][k] || line(); A[2] += y; if (td) A[3]++ }   /* the man who took the lateral: his yards and touchdown, no target, no catch */
  { const avg = {}; for (const [, k, y] of YACS) { const a = avg[k] = avg[k] || [0, 0]; a[0]++; a[1] += y }
    for (const [id, k, y] of YACS) { const a = avg[k]; if (!a || a[0] < 20) continue; const x = pl(R, id), e = x.yacx = x.yacx || [0, 0]; e[0]++; e[1] += y - a[1] / a[0] } }
  for (const t in T) if (T[t].sit) for (const side of ["o", "d"]) { const z = T[t].sit[side], v = Object.values(z.rzd); z.rz = [v.length, v.filter(Boolean).length]; delete z.rzd }
  for (const t in TD) (T[t] = T[t] || { off: {}, def: {} }).tend = TD[t];
  for (const t in CH) (T[t] = T[t] || { off: {}, def: {} }).ch = CH[t];
  /* his team's targets in each situation, summed over the games he was targeted — his target share there = his targets ÷ this (Oct 29) */
  for (const rid in RGM) { const x = R[rid]; if (!x) continue; const tts = x.tts = {}; for (const gk of RGM[rid]) { const tg = TTG[gk]; if (tg) for (const k in tg) tts[k] = (tts[k] || 0) + tg[k] } }
  /* his team's touches (carries + catches) in each situation over every game he carried or was targeted in → touch share = (his carries +
     his catches) ÷ this. On his run line and his catch line alike, so backs, receivers and tight ends all get it (Oct 30) */
  for (const id of new Set([...Object.keys(UGM), ...Object.keys(RGM)])) { if (!U[id] && !R[id]) continue; const gs = new Set([...(UGM[id] || []), ...(RGM[id] || [])]), tt = {};
    for (const gk of gs) { const tc = TCH[gk]; if (tc) for (const k in tc) tt[k] = (tt[k] || 0) + tc[k] } if (U[id]) U[id].tch = tt; if (R[id]) R[id].tch = { ...tt } }
  fix(P); fix(R); fix(U); fix(T);
  let dch = null; try { dch = driveOut(await driveModel((process.env.SITE_URL || "https://mycfbbigboard.com").replace(/\/+$/, ""), "nfl"), DVX) } catch (e) { log(`nfl: drive ratings ${S}: ${e.message}`) }   /* the page keeps its file's ratings when this is missing */
  return { ...(dch ? { dch } : {}), to: toOut(TOX), s: S,   /* dch, not drv: gmOut below has a drv of its own (M52) */
    lineCols: ["att", "cmp", "yds", "td", "int", "sk", "fl", "epa", "fd"], zoneCols: ["att", "cmp", "yds", "td", "int", "epa"], runCols: ["car", "yds", "td", "epa"],
    gameCols: ["half", "q3", "low", "high", "home", "away"], sideAdjCols: ["targets", "yards", "expected yards"], clutchCols: ["opp", "4qc", "gwd"], gapCols: ["car", "yds", "epa", "succ"], advCols: ["cpoeSum", "cpoeN", "airEpa", "yacEpa", "attN", "scrambles", "dropbacks"], proeCols: ["passOeSum", "plays"], tendCols: TEND_COLS, pass: P, rec: R, rush: U, team: T, lgGap: LGD, lgYh: LYH, yhNote: "yh = { yards gained: designed carries } (QB scrambles left out); lgGap[gap] = [carries, yards] on designed runs", game: G, wx: WX, opq: OPQ, inj: INJ, gpl: GPL, bon: BON,
    dfCols: { P: "zone+side → [catches he tackled, passes defended, INT]", R: "side → [run tackles, stops ≤2 yds]", Q: "[run tackles, yards on them, run stops, catch tackles, yards on them, catch stops]" }, df: DF, cd: cdOut(CD), ...(POS ? syOut(SX) : {}), ...gmOut(GX), ...tsOut(TS), ...csOut(CS), ...btOut(BT), ...txOut(TX), ...penOut(PX) };
}
/* rain or snow at kickoff, from the play-by-play's weather line ("Light Rain Temp: 45° F, …"): 0 clear or dry, 1 rain, 2 snow,
   null when there's no weather line. Indoors is always 0. "Chance of rain" is a forecast, not rain. (Sept 29: temp, wind and
   precipitation each their own toggle) */
export function precipOf(w, roof) {
  if (roof === "dome" || roof === "closed") return 0; if (!w) return null;
  const s = String(w).toLowerCase().replace(/(\d+%\s*)?chanced? (of|for) [a-z ]+/g, "").replace(/\d+%\s*change of [a-z ]+/g, "").replace(/(\d+%\s*)?(rain|snow|showers?|precipitation) chances?( of)?(\s*\d+%)?/g, "")
    .replace(/(after|following) (an? )?(earlier|early|morning|overnight) (rain|snow|showers?)/g, "").replace(/no (rain|snow)/g, "");   /* "10% rain chance", "no chanced of rain", "after morning showers" aren't rain either (Dec 24) */
  if (/snow|flurr|sleet|blizzard|wintry/.test(s)) return 2;
  if (/rain|shower|drizzle|thunder|storm/.test(s)) return 1;
  return 0;
}

/* ── each season's defenses, from the games and the logs ── */
/* (Dec 15 — data audit #3) the schedule writes the moved teams' old codes (STL, SD, OAK), the logs today's (LA, LAC, LV): the Rams through 2015,
   the Chargers through 2016 and the Raiders through 2019 never matched and were missing, and every rank behind them was too high. */
const NOWTM = t => ({ STL: "LA", SD: "LAC", OAK: "LV" })[t] || t;
/* what each defense gave up, from the league's own team lines (Dec 23, the owner's pick: "Yes, the league's way"): pass yards with the yards lost on sacks taken off, and rush yards by every man,
   linemen, punters and defenders too (the player logs leave those out). One small file a season; the same as the raw plays, every defense, 2010 to 2026. → {team: {pass, rush, n: games}} */
/* a team's game as the league corrected it later, 2003 to 2018 (Dec 24): 232 of them, a sack ruled a run or a yard moved, in job/nfl-corrections.json. Only where the file still says what it said */
export function teamFixer(F, S) { const M = Object.fromEntries(((F || {})[S] || []).map(([g, tm, was, now]) => [g + "|" + tm, [was, now]])), K = ["passing_yards", "sack_yards_lost", "rushing_yards"];
  return o => { const x = M[o.game_id + "|" + NOWTM(o.team || "")]; if (!x) return false; const v = K.map(k => Math.abs(num(o[k]) || 0) * (k === "sack_yards_lost" ? 1 : Math.sign(num(o[k]) || 0))); if (!v.every((n, i) => n === x[0][i])) return false; K.forEach((k, i) => { if (v[i] !== x[1][i]) o[k] = String(x[1][i]) }); return true } }
export async function teamWeek(S, log) {
  const t = await get(`stats_team/stats_team_week_${S}.csv`, log); if (!t) return null; const A = {}, fix = S >= 2003 && S <= 2018 ? teamFixer((await lineFix()).t, S) : null;
  rows(t, ["team", "opponent_team", "season_type", "game_id", "passing_yards", "sack_yards_lost", "rushing_yards", "rushing_tds", "passing_tds", "receiving_tds", "passing_interceptions", "fumbles_lost_total", "sacks_suffered"], o => { if (o.season_type !== "REG" || !o.opponent_team) return; if (fix) fix(o); const T = NOWTM(o.opponent_team), d = A[T] = A[T] || { pass: 0, rush: 0, n: 0 };
    d.pass += (num(o.passing_yards) || 0) - Math.abs(num(o.sack_yards_lost) || 0); d.rush += num(o.rushing_yards) || 0; d.n++;
    /* the team's own totals for Broadcast's lines (tm: games, rushing and receiving touchdowns, touchdown passes, interceptions thrown, turnovers, sacks, sacks allowed, takeaways, rush yards, rush yards allowed): the players' lines leave out a sack nobody is credited
       with, a fumble lost on a kick, and the offense of a man listed as a defender (the Portals Checker, Dec 23) */
    const M = NOWTM(o.team || ""), v = k => num(o[k]) || 0, give = v("passing_interceptions") + v("fumbles_lost_total"), z = x => A[x] = A[x] || { pass: 0, rush: 0, n: 0 }, q = x => x.tm = x.tm || new Array(10).fill(0); if (!M) return;
    const a = q(z(M)), b = q(d); a[0]++; a[1] += v("rushing_tds") + v("receiving_tds"); a[2] += v("passing_tds"); a[3] += v("passing_interceptions"); a[4] += give; a[6] += v("sacks_suffered"); a[8] += v("rushing_yards"); b[5] += v("sacks_suffered"); b[7] += give; b[9] += v("rushing_yards") });
  return Object.keys(A).length >= 28 ? A : null }
/* W: {season: teamWeek's}. A season without it is counted from the player logs, sack yards left in, and isn't marked in net */
export function teamsFrom(G, LOGS, W = {}) {
  const out = {}, net = {}, tm = {};
  for (const S of new Set([...Object.keys(LOGS), ...Object.keys(W)])) { const L = LOGS[S], w = W[S]; if (!L && !w) continue; const A = {};
    const gm = {}; for (const g of G.g) if (g[1] === +S && g[2] === "REG" && g[7] != null) for (const t of [NOWTM(g[6]), NOWTM(g[8])]) gm[t] = (gm[t] || 0) + 1;
    if (w) for (const t in w) A[t] = w[t]; else for (const id in L.p) for (const r of L.p[id]) { if (r[1] !== "R" || !r[4]) continue; const d = A[r[4]] = A[r[4]] || { pass: 0, rush: 0 }; d.pass += r[7]; d.rush += r[12] }
    const pts = {}; for (const g of G.g) if (g[1] === +S && g[2] === "REG" && g[7] != null) { const a = NOWTM(g[6]), h = NOWTM(g[8]); pts[a] = (pts[a] || 0) + g[9]; pts[h] = (pts[h] || 0) + g[7] }
    const T = Object.keys(A).filter(t => gm[t]).map(t => ({ t, pass: A[t].pass / (A[t].n || gm[t]), rush: A[t].rush / (A[t].n || gm[t]), pts: (pts[t] || 0) / gm[t] }));
    if (w) { net[S] = 1; const m = Object.keys(w).filter(t => w[t].tm); if (m.length >= 28) tm[S] = Object.fromEntries(m.map(t => [t, w[t].tm])) }
    for (const k of ["pass", "rush", "pts"]) T.sort((a, b) => a[k] - b[k]).forEach((x, i) => x[k + "Rk"] = i + 1);
    out[S] = Object.fromEntries(T.map(x => [x.t, [r1(x.pass), x.passRk, r1(x.rush), x.rushRk, r1(x.pts), x.ptsRk]])) }
  return { cols: ["passAllowed", "passRk", "rushAllowed", "rushRk", "ptsAllowed", "ptsRk"], n: 32, net, tm, s: out };
}

/* ── what each defense does to the other team's best players (Sept 30: "this team focuses on your best output players"):
   every team's No. 1 and No. 2 receiver (WR by targets), top TE and top RB for the season; in each game against a defense, what he
   got against what he averages in his other games that season (5+ games) → per defense and role [games, yards, expected yards,
   targets, expected targets]. RB yards are scrimmage yards. ── */
function roleIndex(L, pos) {
  if (!L) return {}; const tm = {};
  for (const id in L.p) for (const r of L.p[id]) { if (r[1] !== "R" || !r[3]) continue; const p = String(pos[id] || "").toUpperCase(), g = p === "FB" || p === "HB" ? "RB" : p;
    if (!["WR", "TE", "RB"].includes(g)) continue; const x = ((tm[r[3]] = tm[r[3]] || {})[id] = tm[r[3]][id] || { g, tgt: 0, tch: 0 }); x.tgt += r[14]; x.tch += r[14] + r[11] }
  const out = {};
  for (const t in tm) { const A = Object.entries(tm[t]), by = g => A.filter(([, x]) => x.g === g), roles = [];
    const wr = by("WR").sort((a, b) => b[1].tgt - a[1].tgt), te = by("TE").sort((a, b) => b[1].tgt - a[1].tgt)[0], rb = by("RB").sort((a, b) => b[1].tch - a[1].tch)[0];
    if (wr[0]) roles.push(["WR1", wr[0][0]]); if (wr[1]) roles.push(["WR2", wr[1][0]]); if (te) roles.push(["TE1", te[0]]); if (rb) roles.push(["RB1", rb[0]]);
    for (const [role, id] of roles) { const G = L.p[id].filter(r => r[3] === t); if (G.length < 5) continue; const yd = r => r[16] + (role === "RB1" ? r[12] : 0), tg = r => r[14] + (role === "RB1" ? r[11] : 0);
      const sy = G.reduce((a, r) => a + yd(r), 0), st = G.reduce((a, r) => a + tg(r), 0);
      for (const r of G) { if (!r[4]) continue; const n = G.length - 1, x = ((out[r[4]] = out[r[4]] || {})[role] = out[r[4]][role] || [0, 0, 0, 0, 0]);
        x[0]++; x[1] += yd(r); x[2] += (sy - yd(r)) / n; x[3] += tg(r); x[4] += (st - tg(r)) / n } } }
  for (const d in out) for (const k in out[d]) out[d][k] = out[d][k].map(v => Math.round(v * 10) / 10);
  return out;
}

/* ── each game's starting line (Sept 30: the OL position lift): the team's depth chart as it stood before kickoff,
   No. 1 at LT, LG, C, RG, RT. Depth charts are a team's own listing, so a late scratch can slip through. ── */
export async function olStarters(S, G, log) {
  /* 2004: nflverse's charts that year are mostly 2003's (57% of the linemen they list really started), so the line and the starting DBs are the real ones, from ESPN's game
     rosters (job/nfl-ol-2004.json, read once; data audit #2's follow-up, Dec 16, docs/research/ol2004-dec16/) */
  if (S === 2004) try { const { readFileSync } = await import("node:fs"), F = JSON.parse(readFileSync(new URL("./nfl-ol-2004.json", import.meta.url), "utf8")), out = {}, db = {}, T = t => ({ STL: "LA", SD: "LAC", OAK: "LV" }[t] || t);
    for (const k in F.g) { const [g, t] = k.split("|"); (out[T(t)] = out[T(t)] || {})[g] = F.g[k]; if (F.db[k] && F.db[k].length) (db[T(t)] = db[T(t)] || {})[g] = F.db[k] }
    return { cols: ["LT", "LG", "C", "RG", "RT"], g: out, names: F.names, db } } catch (e) { log && log("nfl: 2004 line file: " + e.message) }
  const t = await get(`depth_charts/depth_charts_${S}.csv`, log); if (!t) return null;
  /* two layouts: through 2024 one chart per week ("club_code, week, depth_team, depth_position"); from 2025 dated snapshots ("dt, team, pos_abb, pos_rank") */
  const snaps = {}, wk = {}, N = {}, dbS = {}, dbW = {};
  const DBSL = /^(LCB|RCB|CB|NB|NCB|FS|SS|S|SAF|DB)$/;
  rows(t, ["dt", "team", "pos_abb", "pos_rank", "club_code", "week", "game_type", "depth_team", "depth_position", "gsis_id", "player_name", "full_name"], o => {
    if (!o.gsis_id) return;
    if (o.dt) { const p = (o.pos_abb || "").toUpperCase();
      if (DBSL.test(p) && (+o.pos_rank || 9) === 1) { ((dbS[o.team] = dbS[o.team] || {})[o.dt] = dbS[o.team][o.dt] || new Set()).add(o.gsis_id); return }
      if (!/^(LT|LG|C|RG|RT)$/.test(p)) return;
      const r = +o.pos_rank || 9, x = ((snaps[o.team] = snaps[o.team] || {})[o.dt] = snaps[o.team][o.dt] || {}); (x[p] = x[p] || []).push([r, o.gsis_id]); N[o.gsis_id] = o.player_name }
    else { const p = (o.depth_position || "").toUpperCase();
      if (DBSL.test(p) && (+o.depth_team || 9) === 1) { const k = (o.game_type || "REG") + "|" + (+o.week); ((dbW[o.club_code] = dbW[o.club_code] || {})[k] = dbW[o.club_code][k] || new Set()).add(o.gsis_id); return }
      if (!/^(LT|LG|C|RG|RT)$/.test(p)) return;
      const r = +o.depth_team || 9, k = (o.game_type || "REG") + "|" + (+o.week), x = ((wk[o.club_code] = wk[o.club_code] || {})[k] = wk[o.club_code][k] || {}); (x[p] = x[p] || []).push([r, o.gsis_id]); N[o.gsis_id] = o.full_name } });
  /* Oct 8: the first man on the chart at a spot who was active that week (from 2016, the weekly rosters) — a No. 1 who was inactive or on
     reserve didn't start (6% of line "starts" were weeks like that); same for the starting DBs */
  const act = new Set(); if (S >= 2016) { try { rows(await get0(`weekly_rosters/roster_weekly_${S}.csv`, log), ["gsis_id", "week", "game_type", "status"], o => { if (o.gsis_id && (o.game_type || "REG") === "REG" && o.status === "ACT") act.add(o.gsis_id + "|" + +o.week) }) } catch (e) { log("nfl: OL starters rosters " + S + ": " + e.message) } }
  const isAct = (id, w) => !act.size || act.has(id + "|" + w);
  const pick = (L, w) => { if (!L) return null; const s = L.slice().sort((a, b) => a[0] - b[0]); const f = s.find(z => isAct(z[1], w)); return f ? f[1] : null };
  const out = {}, db = {}, SL = ["LT", "LG", "C", "RG", "RT"];
  for (const g of G.g) { if (g[1] !== S || g[7] == null) continue; const day = g[4] + "T" + (g[5] || "12:00");
    for (const tmE of [g[6], g[8]]) { let x = null; const tm = { STL: "LA", SD: "LAC", OAK: "LV" }[tmE] || tmE;   // stored under today's code, like the logs and pbp
      if (snaps[tmE] || snaps[tm]) { const SN = snaps[tmE] || snaps[tm]; const d = Object.keys(SN).filter(d => d.slice(0, 16) < day).sort().pop(); if (d) x = SN[d] }
      else { const W = wk[tmE] || wk[tm]; if (W) x = W[g[2] + "|" + g[3]] || W["REG|" + g[3]] || null }
      if (x) (out[tm] = out[tm] || {})[g[0]] = SL.map(k => pick(x[k], +g[3]));
      /* the starting DBs that day (the avoidance read: a starter with few throws near him) */
      let d = null; const DS1 = dbS[tmE] || dbS[tm], DW1 = dbW[tmE] || dbW[tm]; if (DS1) { const dd = Object.keys(DS1).filter(v => v.slice(0, 16) < day).sort().pop(); if (dd) d = DS1[dd] } else if (DW1) d = DW1[g[2] + "|" + g[3]] || DW1["REG|" + g[3]] || null;
      if (d && d.size) { const dd2 = [...d].filter(id => isAct(id, +g[3])); if (dd2.length) (db[tm] = db[tm] || {})[g[0]] = dd2 } } }
  const names = {}; for (const tm in out) for (const g in out[tm]) for (const id of out[tm][g]) if (id) names[id] = N[id];
  return { cols: SL, g: out, names, db };
}

/* ── games each player started, by season (Sept 30: grade every GM's draft classes, every position) ──
   A start = listed first at his spot on the team's depth chart for that game (offense, defense, kicker, punter; not returners, holders or
   snappers): through 2024 the week's chart, from 2025 the dated chart as it stood before kickoff — or, for a QB, back, receiver or tight end,
   leading his team at his position in use that game (see below). Depth charts are the team's own listing,
   so a late scratch can slip through — over four seasons that washes out. Regular season only.
   Dec 15 (data audit #2): a quarterback's start is the game's own starting quarterback (nflverse's schedule lists one a side, every game),
   never the chart or his passes — charts kept hurt and benched quarterbacks first (Rex Grossman 42 for 22 in his first four seasons). And a
   chart row doesn't count in a week he was on another team (its roster, or a stat line for it). */
export async function starts(S, G, log) {
  const t = await get(`depth_charts/depth_charts_${S}.csv`, log); if (!t) return null;
  const TG = {}; for (const g of G.g) { if (g[1] !== S || g[2] !== "REG" || g[7] == null) continue; for (const tm of [g[6], g[8]]) (TG[tm] = TG[tm] || []).push([g[3], g[4] + "T" + (g[5] || "12:00"), g[0]]) }
  const TD = t => ({ STL: "LA", SL: "LA", LAR: "LA", SD: "LAC", OAK: "LV", ARZ: "ARI", BLT: "BAL", CLV: "CLE", HST: "HOU" })[t] || t;   /* one code a team, whatever the file calls it */
  const QBS = {}; for (const g of G.g) if (g[1] === S && g[2] === "REG" && g[7] != null) { if (g[25]) QBS[g[0] + "|" + TD(g[6])] = g[25]; if (g[26]) QBS[g[0] + "|" + TD(g[8])] = g[26] }
  const onTm = {}, seeTm = (id, w, t) => (onTm[id + "|" + w] = onTm[id + "|" + w] || new Set()).add(TD(t));
  /* backs, receivers, tight ends and quarterbacks also count as starting a game they led in use — a team's depth chart can list a veteran
     ahead of the back who gets the ball (Jahmyr Gibbs behind David Montgomery): most passes (QB), most carries + targets (RB), the top three
     in targets (WR), most targets (TE) */
  const use = {}, played = new Set();
  { const per = {}; rows(await get(`stats_player/stats_player_week_${S}.csv`, log), ["player_id", "position", "game_id", "team", "season_type", "attempts", "carries", "targets", "week"], o => {
      if (!o.player_id || !o.game_id || o.season_type === "POST") return; played.add(o.game_id + "|" + o.player_id); if (o.team) seeTm(o.player_id, +o.week, o.team); const p = (o.position || "").toUpperCase(), g = o.game_id + "|" + o.team;
      const k = p === "QB" ? "QB" : p === "RB" || p === "HB" || p === "FB" ? "RB" : p === "WR" ? "WR" : p === "TE" ? "TE" : null; if (!k) return;
      if (k === "QB" && QBS[o.game_id + "|" + TD(o.team)]) return;   /* the schedule names the starter */
      const v = k === "QB" ? +o.attempts || 0 : k === "RB" ? (+o.carries || 0) + (+o.targets || 0) : +o.targets || 0; if (!(v > 0)) return;
      ((per[g] = per[g] || {})[k] = per[g][k] || []).push([o.player_id, v]) });
    const TOP = { QB: 1, RB: 1, WR: 3, TE: 1 };
    for (const g in per) { const gid = g.split("|")[0]; for (const k in per[g]) for (const [id] of per[g][k].sort((a, b) => b[1] - a[1]).slice(0, TOP[k])) (use[gid] = use[gid] || new Set()).add(id) } }
  /* 2004 (Dec 15 — the owner: "so we have '03 but not '04 that doesnt make sense"): nflverse's 2004 charts are mostly 2003's (80% of the rows; Sean Taylor had 0 starts for his 13),
     so that season's starters are the real ones, game by game, from ESPN's game rosters — job/nfl-starts-2004.json, read once */
  let REAL = null; if (S === 2004) { try { const { readFileSync } = await import("node:fs"); REAL = JSON.parse(readFileSync(new URL("./nfl-starts-2004.json", import.meta.url), "utf8")).g } catch (e) { log && log("nfl: 2004 starters file: " + e.message) } }
  const snaps = {}, wk = {};
  rows(t, ["dt", "team", "pos_abb", "pos_rank", "club_code", "week", "game_type", "depth_team", "formation", "depth_position", "gsis_id", "position"], o => {
    if (!o.gsis_id) return;
    if (o.dt) { const p = (o.pos_abb || "").toUpperCase(); if (!p || /^(KR|PR|H|LS)$/.test(p) || (+o.pos_rank || 9) !== 1) return;
      ((snaps[o.team] = snaps[o.team] || {})[o.dt] = snaps[o.team][o.dt] || new Set()).add((p === "QB" ? "q:" : "") + o.gsis_id) }
    else { if ((o.game_type || "REG") !== "REG" || (+o.depth_team || 9) !== 1) return; const f = o.formation, p = (o.depth_position || "").toUpperCase();
      if (f === "Special Teams" ? !/^(K|PK|P)$/.test(p) : f !== "Offense" && f !== "Defense") return;
      ((wk[o.club_code] = wk[o.club_code] || {})[+o.week] = wk[o.club_code][+o.week] || new Set()).add((p === "QB" ? "q:" : o.position === "QB" ? "x:" : "") + o.gsis_id) } });   /* "q:" = listed at quarterback; "x:" = a quarterback listed somewhere else (often a typo: Kerry Collins at fullback) — counts only with a stat line that day */
  /* Oct 8: a depth chart keeps an injured starter at No. 1 (2025: J.J. McCarthy counted 17 starts for 10, Purdy 16 for 9, Lamar Jackson 17
     for 12 — and his missed games then never counted as missed hurt). A No. 1 counts only if he played: a quarterback, back, receiver or
     tight end with a stat line in that game; anyone else on the active roster that week (the weekly rosters: inactive and reserve-list
     players didn't play). Before 2016 (no weekly rosters) the chart stands. */
  const RA = S >= 2002 ? await get0(`weekly_rosters/roster_weekly_${S}.csv`, log) : null, RW = S >= 2016 ? RA : null, act = new Map();
  if (RA) rows(RA, ["gsis_id", "team", "week", "game_type", "status"], o => { if (o.gsis_id && o.team && (o.game_type || "REG") === "REG" && o.status === "ACT") seeTm(o.gsis_id, +o.week, o.team) });
  if (RW) rows(RW, ["gsis_id", "week", "game_type", "status", "position"], o => { if (o.gsis_id && (o.game_type || "REG") === "REG" && o.status === "ACT") act.set(o.gsis_id + "|" + +o.week, (o.position || "").toUpperCase()) });
  const SKP = /^(QB|RB|HB|FB|WR|TE)$/, didPlay = (id, w, gid) => { if (!RW) return true; if (played.has(gid + "|" + id)) return true; const p = act.get(id + "|" + w); return p != null && !SKP.test(p) };
  const n = {}, MAP = { STL: "LA", SD: "LAC", OAK: "LV" }, BACK = { LA: "STL", LAC: "SD", LV: "OAK" }, byGame = {};
  for (const tmE in TG) { const alt = MAP[tmE] || BACK[tmE], SN = snaps[tmE] || snaps[alt], W = wk[tmE] || wk[alt], keys = SN ? Object.keys(SN).sort() : null;
    for (const [w, day, gid] of TG[tmE]) { let x = null;
      if (SN) { let d = null; for (const k of keys) { if (k.slice(0, 16) < day) d = k; else break } if (d) x = SN[d] } else if (W) x = W[w];
      const u = byGame[gid] = byGame[gid] || new Set(), tm = TD(tmE), qb = QBS[gid + "|" + tm]; if (qb) u.add(qb);
      if (REAL) { for (const id of REAL[gid + "|" + tmE] || []) u.add(id) }
      else if (x) for (const z of x) { const q = z.startsWith("q:"), t = z.startsWith("x:"), id = q || t ? z.slice(2) : z; if (q && qb || t && !played.has(gid + "|" + id)) continue; const on = onTm[id + "|" + w]; if (on && !on.has(tm)) continue; if (didPlay(id, w, gid)) u.add(id) } } }
  /* one count per player per game: the depth chart's starters and the usage leaders together */
  for (const gid in byGame) { const u = byGame[gid]; if (use[gid]) for (const id of use[gid]) u.add(id); for (const id of u) n[id] = (n[id] || 0) + 1 }
  const games = Math.max(0, ...Object.values(TG).map(a => a.length));
  if (!Object.keys(n).length) return null;
  /* games missed hurt (Oct 6: Mahogany started 10 of 17 in 2025 — he was hurt, not benched): a week his team played while he was on
     injured reserve / PUP / non-football injury, or listed Out or Doubtful, and didn't start. From 2016 (the weekly rosters).
     Oct 7: the same rule as the durability pack (avail.mjs classify) so the grade and the Durability card agree — game-day inactive
     injured (I01) counts, and Out/Doubtful only for a real injury (rest, personal, coach's decision and COVID don't count). */
  const h = {}; if (S >= 2016) { try {
    /* Oct 8: a game-day inactive (A01) listed on that week's report with a real injury counts too — the Durability card's rule (avail.mjs),
       so the grade and the card agree (2025: 244 players had a game the card called hurt and the grade didn't) */
    const out = new Set(), listed = new Set(); rows(await get0(`injuries/injuries_${S}.csv`, log), ["gsis_id", "week", "game_type", "report_status", "report_primary_injury"], o => { if (!o.gsis_id || (o.game_type || "REG") !== "REG") return; const inj = o.report_primary_injury || "", k = o.gsis_id + "|" + +o.week; if (inj && !notHurt(inj)) listed.add(k); if (/^(Out|Doubtful)$/.test(o.report_status || "") && !notHurt(inj)) out.add(k) });
    const played = {}; for (const tmE in TG) { const tm = MAP[tmE] || tmE; for (const [w, , gid] of TG[tmE]) (played[tm] = played[tm] || {})[w] = gid }
    const seen = new Set();
    rows(RW || await get0(`weekly_rosters/roster_weekly_${S}.csv`, log), ["gsis_id", "team", "week", "game_type", "status", "status_description_abbr"], o => {
      if (!o.gsis_id || (o.game_type || "REG") !== "REG") return; const w = +o.week, tm = MAP[o.team] || o.team, gid = played[tm] && played[tm][w]; if (!gid) return;
      const k = o.gsis_id + "|" + w; if (seen.has(k)) return; seen.add(k);
      const c = classify(o.status, o.status_description_abbr || ""), hurt = c === 1 || c === 2 || (o.status === "RES" && o.status_description_abbr === "R49") || out.has(k) || (c === 3 && listed.has(k));
      if (hurt && !(byGame[gid] && byGame[gid].has(o.gsis_id))) h[o.gsis_id] = (h[o.gsis_id] || 0) + 1 });
  } catch (e) { log("nfl: hurt games " + S + ": " + e.message) } }
  return { n, games, h };
}
/* ── kickers and punters, one season (Oct 1: "accuracy in the elements … best from over 50, how many 60+ yarders, longest, power
   on kicks … punts inside the 10, 5 … not predictions, just data") — from the play-by-play: field goals by distance, extra points,
   kicks in wind (15+ mph, outdoors), cold (40° or under) and rain or snow, makes over what the league's kickers make from those
   distances that season, kickoffs (touchbacks, depth); punts: gross and net, inside the 20 / 10 / 5, touchbacks, returns, blocks. ── */
export const K_COLS = ["name", "team", "fgM", "fgA", "u40M", "u40A", "40M", "40A", "50M", "50A", "55M", "55A", "60M", "60A", "long", "xpM", "xpA",
  "windM", "windA", "coldM", "coldA", "wetM", "wetA", "overExp", "ko", "koTB", "koDist", "games", "koRet", "koRetYds", "wideR", "wideL", "short", "blocked", "post",
  "q4M", "q4A", "cluM", "cluA", "gwM", "gwA", "iceM", "iceA",
  "h1M", "h1A", "h2M", "h2A", "inM", "inA", "outM", "outA", "lxpM", "lxpA", "onsA", "onsRec"];
export const P_COLS = ["name", "team", "punts", "gross", "net", "in20", "in10", "in5", "tb", "blocked", "fairCatch", "retYds", "long", "games", "returned",
  "lPunts", "lGross", "lNet", "lIn20", "lTb", "lRet", "lRetYds"];
export async function kicking(S, log) {
  const t = await get(`pbp/play_by_play_${S}.csv.gz`, log); if (!t) return null;
  const FG = [], K = {}, P = {}, DST = {}, KG = {}, PREV = {}, KS = {};
  rows(t, ["game_id", "season_type", "posteam", "yardline_100", "field_goal_attempt", "field_goal_result", "kick_distance", "extra_point_attempt", "extra_point_result",
    "kickoff_attempt", "touchback", "punt_attempt", "punt_blocked", "punt_fair_catch", "return_yards", "kicker_player_id", "kicker_player_name", "punter_player_id",
    "punter_player_name", "weather", "roof", "stadium", "temp", "wind", "desc", "kickoff_out_of_bounds", "kickoff_fair_catch", "punt_out_of_bounds", "punt_downed",
    "defteam", "play_type", "yards_gained", "sack", "interception", "fumble_lost", "fumble_forced", "fumble_recovery_1_team", "safety", "touchdown", "td_team",
    "tackled_for_loss", "pass_defense_1_player_id", "pass_defense_2_player_id", "two_point_attempt", "qtr", "game_seconds_remaining", "score_differential",
    "timeout", "timeout_team", "own_kickoff_recovery", "time"], o => {
    /* late and pressure kicks (Oct 18 — the owner: "kicking splits like when they make their kicks and if they are clutch in the 4th"): 4th quarter
       and OT; a tying or go-ahead kick there (down 0–3 before it); the final 2:00 of the 4th or OT; and "iced" — the defense called a
       timeout on the play right before the kick */
    const iced = PREV.g === o.game_id && PREV.to && PREV.tt === o.defteam;
    PREV.g = o.game_id; PREV.to = o.timeout === "1"; PREV.tt = o.timeout_team;
    ksAdd(KS, o);
    if (o.season_type !== "REG") return;
    const qt = num(o.qtr) || 0, late = qt >= 4, sd = num(o.score_differential), gsr = num(o.game_seconds_remaining);
    const clutch = late && sd != null && sd >= -3 && sd <= 0, gw = clutch && (qt >= 5 || (gsr != null && gsr <= 120));
    /* fantasy D/ST, game by game (Oct 2: ESPN scores yards allowed, passes defended, TFLs): for each defense — yards allowed, sacks,
       INTs, fumbles recovered and forced, safeties, blocked kicks, defensive TDs, return TDs, TFLs, passes defended */
    { const g = o.game_id, pt = o.play_type, D = o.defteam, box = t => { const x = (DST[g] = DST[g] || {})[t] = DST[g][t] || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; return x };
      const scrim = pt === "pass" || pt === "run";
      if (D && scrim && o.two_point_attempt !== "1") { const b = box(D); b[0] += num(o.yards_gained) || 0; if (o.sack === "1") b[1]++; if (o.interception === "1") b[2]++;
        if (o.fumble_forced === "1") b[4]++; if (o.tackled_for_loss === "1" && o.sack !== "1") b[9]++; b[10] += (o.pass_defense_1_player_id && o.pass_defense_1_player_id !== "NA" ? 1 : 0) + (o.pass_defense_2_player_id && o.pass_defense_2_player_id !== "NA" ? 1 : 0) }
      if (o.fumble_lost === "1" && o.fumble_recovery_1_team && o.fumble_recovery_1_team !== "NA") box(o.fumble_recovery_1_team)[3]++;
      if (o.safety === "1" && D) box(D)[5]++;
      if (D && (o.punt_blocked === "1" || o.field_goal_result === "blocked" || o.extra_point_result === "blocked")) box(D)[6]++;
      if (o.touchdown === "1" && o.td_team && o.td_team !== "NA") { const ko = o.kickoff_attempt === "1";
        if (scrim && o.td_team !== o.posteam) box(o.td_team)[7]++;
        /* kickoffs: nflverse's posteam is the receiving team, so either side's TD counts; punts and kicks: the side that didn't kick */
        else if (ko || ((o.punt_attempt === "1" || o.field_goal_attempt === "1") && o.td_team !== o.posteam)) box(o.td_team)[8]++ } }
    /* each kicker's game: field goals by distance and extra points */
    if (o.kicker_player_id && (o.field_goal_attempt === "1" || o.extra_point_attempt === "1")) { const x = (KG[o.kicker_player_id] = KG[o.kicker_player_id] || {})[o.game_id] = KG[o.kicker_player_id][o.game_id] || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      if (o.extra_point_attempt === "1") { x[9]++; if (o.extra_point_result === "good") x[8]++ }
      else { const d = num(o.kick_distance); if (d != null) { const i = d < 40 ? 0 : d < 50 ? 2 : d < 60 ? 4 : 6; x[i + 1]++; if (o.field_goal_result === "made") x[i]++ } } }
    const rf = fixRoof(o.roof, o.stadium), out = rf === "outdoors" || rf === "open", wind = out && num(o.wind) >= 15, cold = out && num(o.temp) != null && num(o.temp) <= 40,
      wet = out && precipOf(o.weather, rf) > 0;   /* rain or snow falling, by the same rule as the games: "20% chance of rain" was a wet kick here (Dec 24) */
    /* how a miss missed (Oct 1: "do we know if kickers miss right or left?"): the play description says wide right / left, short,
       off the upright or crossbar, or blocked */
    const how = o.field_goal_result === "made" ? null : o.field_goal_result === "blocked" || /blocked/i.test(o.desc || "") ? "blocked" : /upright|cross ?bar|doink/i.test(o.desc || "") ? "post" : /wide right/i.test(o.desc || "") ? "wideR" : /wide left/i.test(o.desc || "") ? "wideL" : /short/i.test(o.desc || "") ? "short" : null;
    if (o.field_goal_attempt === "1" && o.kicker_player_id) { const d = num(o.kick_distance); if (d == null) return; FG.push([o.kicker_player_id, o.kicker_player_name, o.posteam, d, o.field_goal_result === "made" ? 1 : 0, wind, cold, wet, o.game_id, how, late, clutch, gw, iced, qt <= 2, o.roof === "dome" || o.roof === "closed"]); return }
    const k = id => K[id] = K[id] || { name: null, team: {}, xpM: 0, xpA: 0, ko: 0, koTB: 0, koDist: 0, koRet: 0, koRetYds: 0, g: new Set(), lxp: [0, 0], ons: [0, 0] };
    /* (Oct 18 — the owner, "might as well"): extra points in the 4th quarter and OT, and onside kicks tried and recovered (the play
       description says "onside"; nflverse never says "squib", so squib kicks can't be told apart) */
    if (o.extra_point_attempt === "1" && o.kicker_player_id) { const x = k(o.kicker_player_id); x.name = o.kicker_player_name; x.xpA++; if (o.extra_point_result === "good") x.xpM++; x.g.add(o.game_id);
      if (late) { x.lxp[1]++; if (o.extra_point_result === "good") x.lxp[0]++ } return }
    if (o.kickoff_attempt === "1" && o.kicker_player_id) { const x = k(o.kicker_player_id); x.name = x.name || o.kicker_player_name; x.ko++; if (o.touchback === "1") x.koTB++; x.koDist += num(o.kick_distance) || 0;
      if (/onside/i.test(o.desc || "")) { x.ons[0]++; if (o.own_kickoff_recovery === "1") x.ons[1]++ }
      /* returned kickoffs (not touchbacks, fair catches or out of bounds) and the yards they went for */
      if (o.touchback !== "1" && o.kickoff_fair_catch !== "1" && o.kickoff_out_of_bounds !== "1" && num(o.return_yards) != null) { x.koRet++; x.koRetYds += num(o.return_yards) } return }
    if (o.punt_attempt === "1" && o.punter_player_id) { const x = P[o.punter_player_id] = P[o.punter_player_id] || { name: o.punter_player_name, team: {}, n: 0, gross: 0, net: 0, in20: 0, in10: 0, in5: 0, tb: 0, bl: 0, fc: 0, ret: 0, rn: 0, long: 0, g: new Set(), L: [0, 0, 0, 0, 0, 0, 0] };
      x.team[o.posteam] = (x.team[o.posteam] || 0) + 1; x.g.add(o.game_id); x.n++;
      if (o.punt_blocked === "1") { x.bl++; return }
      const d = num(o.kick_distance) || 0, r = num(o.return_yards) || 0, tb = o.touchback === "1", y = num(o.yardline_100);
      x.gross += d; x.long = Math.max(x.long, d); x.ret += r; if (tb) x.tb++; if (o.punt_fair_catch === "1") x.fc++;
      if (!tb && o.punt_fair_catch !== "1" && o.punt_out_of_bounds !== "1" && o.punt_downed !== "1") x.rn++;
      x.net += d - r - (tb ? 20 : 0);
      const rn = !tb && o.punt_fair_catch !== "1" && o.punt_out_of_bounds !== "1" && o.punt_downed !== "1";
      let i20 = false; if (!tb && y != null) { const spot = y - d + r; if (spot < 20) { x.in20++; i20 = true } if (spot < 10) x.in10++; if (spot < 5) x.in5++ }   /* inside: a ball on the 20 itself doesn't count (Dec 23) */
      /* late punts (4th quarter and OT): count, gross, net, inside the 20, touchbacks, returned ones and their yards */
      if (late) { const Lp = x.L; Lp[0]++; Lp[1] += d; Lp[2] += d - r - (tb ? 20 : 0); if (i20) Lp[3]++; if (tb) Lp[4]++; if (rn) { Lp[5]++; Lp[6] += r } } } });
  /* the league's make rate by distance this season (smoothed over ±2 yards) — what a kick from there is expected to be worth */
  const by = {}; for (const f of FG) { const b = by[f[3]] = by[f[3]] || [0, 0]; b[0] += f[4]; b[1]++ }
  const exp = d => { let m = 0, n = 0; for (let x = d - 2; x <= d + 2; x++) if (by[x]) { m += by[x][0]; n += by[x][1] } return n ? m / n : .5 };
  for (const f of FG) { const [id, nm, tm, d, made, wind, cold, wet, g, how] = f; const x = K[id] = K[id] || { name: null, team: {}, xpM: 0, xpA: 0, ko: 0, koTB: 0, koDist: 0, koRet: 0, koRetYds: 0, g: new Set(), lxp: [0, 0], ons: [0, 0] };
    x.name = x.name || nm; x.team[tm] = (x.team[tm] || 0) + 1; x.g.add(g);
    const B = x.fg = x.fg || { m: 0, a: 0, b: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]], long: 0, w: [0, 0], c: [0, 0], r: [0, 0], oe: 0, miss: { wideR: 0, wideL: 0, short: 0, blocked: 0, post: 0 }, q4: [0, 0], cl: [0, 0], gw: [0, 0], ic: [0, 0], h: [0, 0, 0, 0], io: [0, 0, 0, 0] };
    { const [, , , , , , , , , , lt, cl, gw, ic, h1, ind] = f; if (lt) { B.q4[1]++; B.q4[0] += made } if (cl) { B.cl[1]++; B.cl[0] += made } if (gw) { B.gw[1]++; B.gw[0] += made } if (ic) { B.ic[1]++; B.ic[0] += made }
      /* first half vs second half and OT; indoors (dome or closed roof) vs outdoors (open roofs count as outdoors) */
      const hi = h1 ? 0 : 2; B.h[hi + 1]++; B.h[hi] += made; const ii = ind ? 0 : 2; B.io[ii + 1]++; B.io[ii] += made }
    if (how) B.miss[how]++;
    B.a++; B.m += made; const i = d < 40 ? 0 : d < 50 ? 1 : d < 55 ? 2 : d < 60 ? 3 : 4; B.b[i][1]++; B.b[i][0] += made; if (made) B.long = Math.max(B.long, d);
    if (wind) { B.w[1]++; B.w[0] += made } if (cold) { B.c[1]++; B.c[0] += made } if (wet) { B.r[1]++; B.r[0] += made } B.oe += made - exp(d) }
  const team = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const KO = {}; for (const id in K) { const x = K[id], B = x.fg || { m: 0, a: 0, b: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]], long: 0, w: [0, 0], c: [0, 0], r: [0, 0], oe: 0 }; if (!B.a && !x.xpA) continue;
    const MS = B.miss || { wideR: 0, wideL: 0, short: 0, blocked: 0, post: 0 };
    KO[id] = [x.name, team(x.team), B.m, B.a, ...B.b.flat(), B.long, x.xpM, x.xpA, ...B.w, ...B.c, ...B.r, Math.round(B.oe * 100) / 100, x.ko, x.koTB, x.ko ? Math.round(x.koDist / x.ko * 10) / 10 : null, x.g.size,
      x.koRet, x.koRetYds, MS.wideR, MS.wideL, MS.short, MS.blocked, MS.post, ...(B.q4 || [0, 0]), ...(B.cl || [0, 0]), ...(B.gw || [0, 0]), ...(B.ic || [0, 0]),
      ...(B.h || [0, 0, 0, 0]), ...(B.io || [0, 0, 0, 0]), ...x.lxp, ...x.ons] }
  const PO = {}; for (const id in P) { const x = P[id]; if (x.n < 5) continue; PO[id] = [x.name, team(x.team), x.n, x.gross, x.net, x.in20, x.in10, x.in5, x.tb, x.bl, x.fc, x.ret, x.long, x.g.size, x.rn, ...x.L] }
  return { K: KO, P: PO, DST, KG, ks: ksOut(KS) };
}
/* each kicker's kicks in order (Oct 31, 2:08 pm — the owner: "yes"; docs/BROADCAST-PORTAL.md catalog 11, for made-in-a-row and kicker answers in
   the search): every field-goal and extra-point try, attempt by attempt — [game, quarter, clock, kind, distance, result]; kind F field goal,
   X extra point; result M made, X missed (wide, short, off the post — "failed" on an extra point), B blocked, A aborted (a bad snap or hold
   on an extra point). Regular season (reg) and playoffs (post) apart, each in game order (nflverse's game ids sort by week), plays in order
   within a game. Field goals with no distance on file are kept (distance null); K's fgA leaves those out. */
export const KS_COLS = ["game", "qtr", "clock", "kind", "dist", "res"];
const KS_RES = { made: "M", good: "M", missed: "X", failed: "X", blocked: "B", aborted: "A" };
export function ksAdd(KS, o) {
  const id = o.kicker_player_id; if (!id || id === "NA" || !o.game_id) return; const fg = o.field_goal_attempt === "1"; if (!fg && o.extra_point_attempt !== "1") return;
  const side = o.season_type === "POST" ? "post" : "reg", M = KS[side] = KS[side] || {};
  (M[id] = M[id] || []).push([o.game_id, num(o.qtr), o.time || null, fg ? "F" : "X", num(o.kick_distance), KS_RES[fg ? o.field_goal_result : o.extra_point_result] || null]);
}
export function ksOut(KS) { const o = { cols: KS_COLS, note: "reg|post[kicker gsis] = every FG (F) and extra-point (X) try in order; res M made, X missed, B blocked, A aborted", reg: {}, post: {} };
  for (const side of ["reg", "post"]) for (const id in KS[side] || {}) o[side][id] = KS[side][id].map((r, i) => [r, i]).sort((a, b) => a[0][0] < b[0][0] ? -1 : a[0][0] > b[0][0] ? 1 : a[1] - b[1]).map(x => x[0]);
  return o }
export async function ksOnly(S, log) { const t = await get(`pbp/play_by_play_${S}.csv.gz`, log); if (!t) return null; const KS = {};
  rows(t, ["game_id", "season_type", "qtr", "time", "field_goal_attempt", "field_goal_result", "kick_distance", "extra_point_attempt", "extra_point_result", "kicker_player_id"], o => ksAdd(KS, o)); return ksOut(KS) }
export const DST_COLS = ["yds", "sk", "int", "fr", "ff", "saf", "blk", "dtd", "sttd", "tfl", "pd"], KG_COLS = ["u40M", "u40A", "40M", "40A", "50M", "50A", "60M", "60A", "xpM", "xpA"];

/* each pick against what that draft slot usually becomes: games started in his first four seasons (fewer for recent classes), as a share of
   the games he could have started, against the league's average share at that pick (smoothed over nearby picks, never rising with later
   picks). A class's grade is its starts over expected, ranked A–F among every team's class that year once it's 3+ seasons old — like the
   college recruiting-class grades. Depth charts start in 2001, so classes before that aren't graded. */
/* "If he'd kicked it" on the coach pages, kept current (Dec 15, data audit #58: the list was made once on Nov 16 and stopped at week 10). Every 4th-down run or pass at the
   opponent's 37 or closer, second half or overtime, the score within 8, with the game's final (the file's own home_score / away_score: the running total on a
   game's last row was wrong in three old games). The rule is docs/research/patternhunt3/ifkicked.mjs's. text = a season's play-by-play (CSV) */
export const IFK_COLS = ["coach", "season", "week", "type", "team", "opp", "home", "qtr", "clock", "ytg", "yl", "sd", "cv", "pf", "pa"];
/* What could've been (Dec 19 — the owner, 4:23 pm: "yeah i’d want a what could’ve been section"; 5:28 pm, his rule "the recommended"): each game's last
   possession from this season's play file — the drive of its last play from scrimmage (a down 1–4) and the score before that drive's first play.
   Pack p<Y>_nfl-wcb = { v, at, s, g: { "AWY@HOM|week": [team, home score, away score] } }; the page judges it against the closing line (wcbCheck). */
export function nflLastPoss(text) { const G = {};
  rows(text, ["game_id", "week", "home_team", "away_team", "posteam", "down", "fixed_drive", "total_home_score", "total_away_score"], o => {
    let g = G[o.game_id]; if (!g) g = G[o.game_id] = { k: `${o.away_team}@${o.home_team}|${o.week}`, ph: 0, pa: 0, dr: null, ds: [0, 0], last: null };
    if (o.fixed_drive !== g.dr) { g.dr = o.fixed_drive; g.ds = [g.ph, g.pa] }
    if ((num(o.down) || 0) >= 1 && o.posteam && o.posteam !== "NA") g.last = [o.posteam, g.ds[0], g.ds[1]];
    const h = num(o.total_home_score), a = num(o.total_away_score); if (h != null) g.ph = h; if (a != null) g.pa = a });
  const out = {}; for (const g of Object.values(G)) if (g.last) out[g.k] = g.last; return out }
export function ifKicked(S, text) { const out = [];
  rows(text, ["game_id", "season_type", "week", "home_team", "away_team", "home_score", "away_score", "home_coach", "away_coach", "posteam", "down", "play_type", "two_point_attempt", "qtr", "time", "ydstogo", "yardline_100", "score_differential", "fourth_down_converted"], o => {
    if (o.down !== "4" || (o.play_type !== "run" && o.play_type !== "pass") || o.two_point_attempt === "1") return;
    const q = +o.qtr, yl = +o.yardline_100, sd = +o.score_differential, h = o.posteam === o.home_team, n = v => v !== "" && v != null && v !== "NA" && isFinite(+v);
    if (q < 3 || !n(o.yardline_100) || yl > 37 || !n(o.score_differential) || Math.abs(sd) > 8 || !n(o.home_score) || !n(o.away_score)) return;
    out.push([coachOf(o.game_id, o.posteam, h ? o.home_coach : o.away_coach), +S, String(+o.week), o.season_type, o.posteam, h ? o.away_team : o.home_team, h ? 1 : 0, q, o.time, +o.ydstogo, yl, sd, o.fourth_down_converted === "1" ? 1 : 0, +(h ? o.home_score : o.away_score), +(h ? o.away_score : o.home_score)]) });
  return out }
const DR_COLS = ["gsis", "name", "pos", "year", "round", "pick", "team", "starts", "expected", "games", "seasons", "last", "now", "status", "college"];
export function draftGrades(drafted, ST, lastDone, lastPlayed) {
  const slot = d => d[5] || d[13] || 0;   /* a supplemental pick has no overall number: the middle of his round (players()) */
  const has = s => ST.s[s] && ST.g[s];
  const win = d => { let st = 0, gm = 0, k = 0; for (let s = d[3]; s <= Math.min(d[3] + 3, lastPlayed); s++) { if (!has(s)) return null; st += ST.s[s][d[0]] || 0; gm += ST.g[s]; k++ } return { st, gm, k } };
  const L = drafted.filter(d => d[3] >= 2001 && slot(d) > 0).map(d => ({ d, w: win(d) })).filter(x => x.w && x.w.gm > 0);
  /* the league's share at each pick, for each number of seasons counted (1–4), from classes that have had that many full seasons */
  const curve = {};
  for (let k = 1; k <= 4; k++) { const sum = {}, cnt = {};
    for (const x of L) { if (x.d[3] + k - 1 > lastDone) continue; let st = 0, gm = 0; for (let s = x.d[3]; s < x.d[3] + k; s++) { st += ST.s[s][x.d[0]] || 0; gm += ST.g[s] }
      const p = Math.min(slot(x.d), 262); sum[p] = (sum[p] || 0) + st / gm; cnt[p] = (cnt[p] || 0) + 1 }
    const raw = []; for (let p = 1; p <= 262; p++) raw[p] = cnt[p] ? [sum[p], cnt[p]] : [0, 0];
    const sm = []; for (let p = 1; p <= 262; p++) { let a = 0, c = 0; for (let q = Math.max(1, p - 7); q <= Math.min(262, p + 7); q++) { a += raw[q][0]; c += raw[q][1] } sm[p] = c ? a / c : 0 }
    for (let p = 2; p <= 262; p++) sm[p] = Math.min(sm[p], sm[p - 1]);
    curve[k] = sm.map(v => v == null ? null : Math.round(v * 1000) / 1000) }
  const p = [];
  for (const x of L) { const d = x.d, ex = (curve[x.w.k] || curve[4])[Math.min(slot(d), 262)] * x.w.gm;
    p.push([d[0], d[1], d[2], d[3], d[4], d[5], d[6], x.w.st, Math.round(ex * 10) / 10, x.w.gm, x.w.k, d[7], d[8], d[9], d[10]]) }
  for (const d of drafted) if (d[3] < 2001 && slot(d) > 0) p.push([d[0], d[1], d[2], d[3], d[4], d[5], d[6], null, null, null, 0, d[7], d[8], d[9], d[10]]);
  /* class grades: starts over expected, per team per draft year, ranked within the year (mid-rank percentile, so ties land in the middle) */
  const cls = {};
  for (const r of p) { if (r[7] == null) continue; const c = ((cls[r[3]] = cls[r[3]] || {})[r[6]] = cls[r[3]][r[6]] || { n: 0, st: 0, ex: 0, k: r[10] }); c.n++; c.st += r[7]; c.ex += r[8]; c.k = Math.max(c.k, r[10]) }
  const grades = {};
  for (const y in cls) { const T = Object.entries(cls[y]), ready = +y + 2 <= lastDone, V = T.map(([, c]) => c.st - c.ex);
    for (const [t, c] of T) { const v = c.st - c.ex, q = (V.filter(z => z < v).length + .5 * Math.max(0, V.filter(z => z === v).length - 1)) / Math.max(1, V.length - 1);
      (grades[t] = grades[t] || {})[y] = [c.n, c.st, Math.round(c.ex), ready ? (q >= .8 ? "A" : q >= .6 ? "B" : q >= .4 ? "C" : q >= .2 ? "D" : "F") : null, c.k, ready ? Math.round(q * 100) / 100 : null] } }
  return { cols: DR_COLS, p, gradeCols: ["picks", "starts", "expected", "grade", "seasons", "percentile"], grades, curve, lastDone, at: Date.now() };
}

/* ── next spring's free agents (Sept 30: "just the list of upcoming free agents", kept current without anyone typing it in) ──
   ESPN's public athlete API lists each player's contract and the last season it covers ("signedThrough"); a player whose deal ends with
   this season is a free agent next spring. Only that year is kept — no money. Where ESPN has nothing, a drafted player's rookie deal is
   worked out from the draft (four seasons; a first-rounder's fifth year is a team option) and marked as such. Restricted / exclusive
   rights are estimated from seasons in the league (ESPN counts this season; 3 → restricted, under 3 → exclusive rights), so they're labeled "likely". */
async function pool(items, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; try { out[k] = await fn(items[k]) } catch { out[k] = null } } })); return out }
export async function freeAgents(Y, drafted, log, espnMap = {}) {
  const E = "https://site.api.espn.com/apis/site/v2/sports/football/nfl", C = "https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/athletes/";
  const j = async u => { for (let t = 0; t < 3; t++) { try { const r = await fetch(u); if (r.ok) return await r.json(); if (r.status === 404) return null } catch { } await new Promise(r => setTimeout(r, 800 * (t + 1))) } return null };
  const T = await j(`${E}/teams`); const teams = ((T && T.sports && T.sports[0].leagues[0].teams) || []).map(x => x.team);
  if (teams.length < 30) { log("nfl fa: ESPN team list unavailable"); return null }
  const byEspn = {}; for (const d of drafted) if (d[11]) byEspn[d[11]] = d;
  const people = [];
  for (const t of teams) { const R = await j(`${E}/teams/${t.id}/roster`); if (!R || !R.athletes) continue;
    for (const g of R.athletes) for (const a of g.items || []) people.push({ id: a.id, n: a.fullName, pos: a.position && a.position.abbreviation, tm: t.abbreviation, exp: a.experience ? a.experience.years : null,
      st: a.status && a.status.type, born: a.dateOfBirth ? a.dateOfBirth.slice(0, 10) : null }) }
  const MAP = { WSH: "WAS", LAR: "LA" };
  const res = await pool(people, 8, async p => { const L = await j(`${C}${p.id}/contracts`); const ys = L && L.items ? L.items.map(i => +((i.$ref.match(/contracts\/(\d+)/) || [])[1])) : [];
    if (!ys.includes(Y)) return { thru: null }; const c = await j(`${C}${p.id}/contracts/${Y}`); return { thru: c && c.signedThrough ? +c.signedThrough : null } });
  const out = []; let espn = 0, rule = 0, none = 0;
  people.forEach((p, i) => { const d = byEspn[p.id]; let thru = res[i] && res[i].thru, src = "espn";
    if (!thru && d && d[3] >= Y - 4) { thru = d[3] + 3; src = d[4] === 1 ? "rookie (option)" : "rookie"; if (d[4] === 1 && Y === d[3] + 4) thru = Y }
    if (!thru) { none++; return } if (src === "espn") espn++; else rule++;
    if (thru !== Y) return;
    const acc = p.exp != null ? p.exp : null, kind = src === "rookie (option)" && Y === d[3] + 3 ? "option" : acc == null ? null : acc >= 4 ? "UFA" : acc === 3 ? "RFA" : "ERFA";
    out.push([p.id, d ? d[0] : espnMap[p.id] || null, p.n, p.pos, MAP[p.tm] || p.tm, acc, p.born, src, kind, p.st === "practice-squad" ? 1 : 0]) });
  log(`nfl fa: ${people.length} players · contract year from ESPN ${espn}, rookie rule ${rule}, unknown ${none} · ${out.length} free agents after ${Y}`);
  return { s: Y, at: Date.now(), cols: ["espn", "gsis", "name", "pos", "team", "seasons", "born", "source", "kind", "ps"], p: out, coverage: { espn, rule, unknown: none, players: people.length } };
}

/* ── this week's depth charts, injuries, reserve lists ── */
export async function depth(S, log) {
  const t = await get(`depth_charts/depth_charts_${S}.csv`, log); const latest = {}, byTeam = {}, dates = {};
  rows(t, ["dt", "team", "gsis_id", "player_name", "pos_abb", "pos_slot", "pos_rank"], o => { if (!latest[o.team] || o.dt > latest[o.team]) latest[o.team] = o.dt; (dates[o.team] = dates[o.team] || new Set()).add(o.dt) });
  /* the chart a week earlier (the newest one at least 6 days older), for "what changed this week" (Sept 30) */
  const before = {}; for (const tm in latest) { const cut = new Date(new Date(latest[tm]).getTime() - 6 * 864e5).toISOString(); before[tm] = [...dates[tm]].filter(d => d <= cut).sort().pop() || null }
  const top = { now: {}, then: {} }, mem = { now: {}, then: {} }, spec = {};
  rows(t, ["dt", "team", "gsis_id", "player_name", "pos_abb", "pos_slot", "pos_rank"], o => {
    /* the long snapper and the holder (Oct 31, the owner OK'd: keep them): their own key, "spec", outside "teams", so every reader that walks the
       units of teams[t] sees exactly what it saw before */
    if (o.dt === latest[o.team] && /^(LS|H)$/i.test(o.pos_abb || "")) { const S2 = spec[o.team] = spec[o.team] || { LS: [], H: [] }; S2[o.pos_abb.toUpperCase()].push([o.gsis_id || null, o.player_name, +o.pos_rank || 9, o.pos_abb.toUpperCase(), +o.pos_slot || 0]) }
    const which = o.dt === latest[o.team] ? "now" : o.dt === before[o.team] ? "then" : null;
    if (which && o.gsis_id) (mem[which][o.team] = mem[which][o.team] || {})[o.gsis_id] = [o.player_name, (o.pos_abb || "").toUpperCase()];
    if (which && (+o.pos_rank || 9) === 1 && o.pos_abb && !/^(KR|PR|H|LS)$/i.test(o.pos_abb)) ((top[which][o.team] = top[which][o.team] || {})[o.pos_abb.toUpperCase() + "|" + (+o.pos_slot || 0)] = [o.gsis_id || null, o.player_name]);
    if (o.dt !== latest[o.team]) return; const p = (o.pos_abb || "").toUpperCase(); const k = p === "QB" ? "QB" : p === "RB" || p === "HB" || p === "FB" ? "RB" : p === "WR" || /^[LRS]?WR$/.test(p) ? "WR" : p === "TE" ? "TE" : /^(LT|LG|C|RG|RT)$/.test(p) ? "OL" : /^(LDE|RDE|LDT|RDT|NT|DE|DT|DL|LOLB|ROLB|EDGE)$/.test(p) ? "DL" : /^(SLB|WLB|MLB|LILB|RILB|ILB|OLB|LB)$/.test(p) ? "LB" : /^(LCB|RCB|CB|NB|FS|SS|S|DB)$/.test(p) ? "DB" : null;
    if (!k) return; const T = byTeam[o.team] = byTeam[o.team] || { QB: [], RB: [], WR: [], TE: [], OL: [], DL: [], LB: [], DB: [] };
    T[k].push([o.gsis_id || null, o.player_name, +o.pos_rank || 9, p, +o.pos_slot || 0]) });
  for (const t in spec) for (const k in spec[t]) { const seen = new Set(); spec[t][k] = spec[t][k].sort((a, b) => a[2] - b[2]).filter(x => { const id = x[0] || x[1]; if (seen.has(id)) return false; seen.add(id); return true }).map(x => [x[0], x[1], x[2], x[3]]) }
  for (const t in byTeam) for (const k in byTeam[t]) { const seen = new Set(); byTeam[t][k] = byTeam[t][k].sort((a, b) => a[2] - b[2] || a[4] - b[4]).filter(x => { const id = x[0] || x[1]; if (seen.has(id)) return false; seen.add(id); return true }).map(x => [x[0], x[1], x[2], x[3]]) }
  /* the injury report: each player's latest week */
  const inj = {}, wk = {}, injW = {};
  rows(await get(`injuries/injuries_${S}.csv`, log), ["gsis_id", "week", "game_type", "report_status", "report_primary_injury", "practice_status", "full_name", "team", "position"], o => {
    if (!o.gsis_id) return; const w = +o.week; ((injW[w] = injW[w] || {})[o.gsis_id] = [o.report_status || null, o.report_primary_injury || null, o.team || null, o.full_name || null, o.position || null]);
    if (wk[o.gsis_id] != null && w < wk[o.gsis_id]) return; wk[o.gsis_id] = w;
    inj[o.gsis_id] = [w, o.report_status || null, o.report_primary_injury || null, o.practice_status || null, o.team || null] });
  /* reserve lists: the latest week of the weekly rosters */
  const res = {}; let lw = 0; const RR = [];
  rows(await get(`weekly_rosters/roster_weekly_${S}.csv`, log), ["gsis_id", "full_name", "team", "position", "status", "status_description_abbr", "week", "rookie_year", "entry_year", "years_exp", "game_type", "jersey_number"], o => {
    if (o.game_type && o.game_type !== "REG") return; RR.push(o); if (+o.week > lw) lw = +o.week });
  const rookie = {};
  /* every position on reserve now (Sept 30: an Injuries page for every team), with the week this stint on reserve started and
     the week he was designated to return (R48), from the weekly rosters */
  const hist = {};
  for (const o of RR) (hist[o.gsis_id] = hist[o.gsis_id] || []).push([+o.week, o.status, o.status_description_abbr || ""]);
  /* each team's own latest roster week (Oct 9: a team on a bye has no rows for the league's newest week, so Carolina read "nobody on reserve") */
  const tlw = {}; for (const o of RR) if (+o.week > (tlw[o.team] || 0)) tlw[o.team] = +o.week;
  const stint = (id, top = lw) => { const H = (hist[id] || []).sort((a, b) => a[0] - b[0]); let since = null, dtr = null;
    for (let w = top; w >= 1; w--) { const x = H.find(h => h[0] === w); if (!x) continue; if (x[1] !== "RES" && x[1] !== "PUP") break; since = w; if (x[2] === "R48") dtr = w }
    return [since, dtr] };
  for (const o of RR) { if (+o.week !== (tlw[o.team] || lw)) continue; const pos = (o.position || "").toUpperCase();
    if (+o.years_exp === 0 || +o.rookie_year === S) rookie[o.gsis_id] = 1;   // every position (Sept 30: R on the team page's defense and line too)
    if (o.status === "RES" || o.status === "PUP") { const [since, dtr] = stint(o.gsis_id, tlw[o.team] || lw); (res[o.team] = res[o.team] || []).push([o.gsis_id, o.full_name, pos === "HB" || pos === "FB" ? "RB" : pos, o.status_description_abbr || o.status, since, dtr]) } }
  const dt = Object.values(latest).sort().pop() || null;   // the newest depth chart date (nflverse updates them daily)
  /* what changed this week, by team (Sept 30: "what changed this week per team on their page"), all from nflverse, so it keeps itself
     current: roster moves (this week's roster vs last week's — signed, claimed or traded in, released or traded away, to and from reserve,
     promoted from or sent to the practice squad; game-day inactives aren't moves), depth-chart starters who changed (the chart now vs a
     week earlier) and players new to (or off) the injury report */
  const chg = {}; let chgInjWeek = null;
  { const W = {}; for (const o of RR) { const w = +o.week; if (w < lw - 3) continue; ((W[w] = W[w] || {})[o.team] = W[w][o.team] || {})[o.gsis_id] = o }
    const onTeam = (w, id) => { for (const tm in W[w] || {}) if (W[w][tm][id] && W[w][tm][id].status !== "CUT") return tm; return null };
    const C = tm => chg[tm] = chg[tm] || { moves: [], dc: [], inj: [] };
    const nm = o => [o.gsis_id, o.full_name, (o.position || "").toUpperCase()];
    /* Oct 22 (the owner: "what changed this week on the nfl page is broken" — Detroit listed its whole roster as "signed"): a team on a bye has
       no rows in that week's file, so last week's roster read as empty. Each team now compares its own newest roster week with its own
       week before that, and a team whose earlier roster is missing or under half the size is skipped rather than flooded */
    const wkOf = tm => Object.keys(W).map(Number).filter(w => W[w][tm] && Object.keys(W[w][tm]).length).sort((x, y) => y - x);
    if (W[lw]) for (const tm of new Set(Object.values(W).flatMap(x => Object.keys(x)))) { const ws = wkOf(tm); if (ws.length < 2 || ws[0] < lw - 1) continue; const wN = ws[0], wP = ws[1];
      const A = W[wP][tm] || {}, B = W[wN][tm]; if (Object.keys(A).length < .5 * Object.keys(B).length) continue;
      for (const id in B) { const b = B[id], a = A[id];
        if (b.status === "CUT") { if (a && a.status !== "CUT") C(tm).moves.push([...nm(b), "released", null]); continue }
        if (!a || a.status === "CUT") { const from = onTeam(wP, id); C(tm).moves.push([...nm(b), from && from !== tm ? "acquired" : b.status === "DEV" ? "signed to practice squad" : "signed", from && from !== tm ? from : null]); continue }
        const x = a.status, y = b.status; if (x === y || (x === "ACT" && y === "INA") || (x === "INA" && y === "ACT")) continue;
        const k = (y === "RES" || y === "PUP") ? "to reserve" + (b.status_description_abbr ? ` (${b.status_description_abbr})` : "") : (x === "RES" || x === "PUP") && (y === "ACT" || y === "INA") ? "activated from reserve" : x === "DEV" && (y === "ACT" || y === "INA") ? "promoted from practice squad" : (x === "ACT" || x === "INA") && y === "DEV" ? "to practice squad" : null;
        if (k) C(tm).moves.push([...nm(b), k, null]) }
      for (const id in A) { const a = A[id]; if (a.status === "CUT" || B[id]) continue; const to = onTeam(wN, id) || onTeam(lw, id); C(tm).moves.push([...nm(a), to && to !== tm ? "left for" : "released", to && to !== tm ? to : null]) } }
    /* trades show up on the depth charts (updated daily) before the weekly roster file: a player on this team's chart now who was on another
       team's chart a week ago was acquired from that team (Oct 1: the Joey Porter Jr. trade) */
    { const was = {}; for (const tm in mem.then) for (const id in mem.then[tm]) was[id] = tm;
      for (const tm in mem.now) for (const id in mem.now[tm]) { const from = was[id]; if (!from || from === tm || (mem.then[tm] || {})[id]) continue;
        const c = C(tm); if (c.moves.some(m => m[0] === id)) { for (const m of c.moves) if (m[0] === id && m[3] !== "acquired") { m[3] = "acquired"; m[4] = from } continue }
        c.moves.push([id, mem.now[tm][id][0], mem.now[tm][id][1], "acquired", from]);
        const c2 = C(from); if (!c2.moves.some(m => m[0] === id)) c2.moves.push([id, mem.now[tm][id][0], mem.now[tm][id][1], "left for", tm]) } }
    for (const tm in top.now) { const N = top.now[tm], P = top.then[tm]; if (!P) continue;
      for (const k in N) { const a = P[k], b = N[k]; if (!a || !b || a[0] === b[0]) continue; C(tm).dc.push([k.split("|")[0], b[0], b[1], a[0], a[1]]) } }
    /* injury report: this week's against last week's — until this week's first report is out (Wednesday), last week's against the one before */
    const iw = Object.keys(injW[lw] || {}).length >= 40 ? lw : lw - 1, I1 = injW[iw] || {}, I0 = injW[iw - 1] || {}, bad = v => /out|doubt|quest/i.test(v || "");
    chgInjWeek = iw;
    for (const id in I1) { const b = I1[id], a = I0[id]; if (bad(b[0]) && (!a || a[0] !== b[0])) C(b[2]).inj.push([id, b[3], (b[4] || "").toUpperCase(), b[0], b[1], a && a[0] || null]) }
    for (const id in I0) { const a = I0[id]; if (bad(a[0]) && !I1[id] && W[lw] && W[lw][a[2]] && W[lw][a[2]][id] && W[lw][a[2]][id].status === "ACT") C(a[2]).inj.push([id, a[3], (a[4] || "").toUpperCase(), "cleared", null, a[0]]) } }
  /* everyone on a team this week, any status but cut/retired (Oct 7: Be the GM's free agents were "not on a depth chart", which listed
     Lane Johnson, hurt and off the Eagles' chart, and practice-squad players as free agents) */
  /* each team's own latest week (Oct 16: teams on a bye in the newest week — DET, CIN, MIN, MIA — were left out, so every one of their
     players read as a free agent, and Tyreek Hill, really released, couldn't be told apart from them) */
  const onRoster = [...new Set(RR.filter(o => +o.week === (tlw[o.team] || lw) && o.gsis_id && !/^(CUT|RET)$/.test(o.status || "")).map(o => o.gsis_id))];
  /* each team's practice squad this week (Oct 16 — the owner: a practice squad dropdown on the depth charts): status DEV on the weekly roster */
  const ps = {}; for (const o of RR) { if (+o.week !== (tlw[o.team] || lw) || o.status !== "DEV" || !o.gsis_id) continue; const pos = (o.position || "").toUpperCase();
    (ps[o.team] = ps[o.team] || []).push([o.gsis_id, o.full_name, pos === "HB" || pos === "FB" ? "RB" : pos]) }
  for (const t in ps) ps[t].sort((a, b) => a[2].localeCompare(b[2]) || a[1].localeCompare(b[1]));
  /* jersey numbers (Oct 31) for everyone on a team's own latest roster week, any position (linemen, kickers, snappers included), not cut/retired */
  const jersey = {}; for (const o of RR) { if (+o.week !== (tlw[o.team] || lw) || !o.gsis_id || /^(CUT|RET)$/.test(o.status || "")) continue; const n = num(o.jersey_number); if (n != null) jersey[o.gsis_id] = n }
  return { spec, specCols: ["gsis", "name", "rank", "slot"], jersey, s: S, at: Date.now(), week: lw, dt, onRoster, ps, psCols: ["gsis", "name", "pos"], cols: ["gsis", "name", "rank", "slot"], teams: byTeam, injCols: ["week", "status", "injury", "practice", "team"], resCols: ["gsis", "name", "pos", "code", "since", "dtr"], inj, reserve: res, rookie,
    chg, chgCols: { moves: ["gsis", "name", "pos", "move", "team"], dc: ["slot", "in gsis", "in", "out gsis", "out"], inj: ["gsis", "name", "pos", "status", "injury", "was"] }, chgSince: before, chgInjWeek };
}

/* ── who was out each week, this season (Oct 21 — the owner: "a counter for how many total games players have missed on your team for being
   declared out or on IR prior to the game … a season counter"): for every week a player's team played, "IR" = on a reserve list for an
   injury (injured reserve, designated to return, PUP, non-football injury; avail.mjs classify 1) and "O" = ruled Out on the week's injury
   report for a real injury, or a game-day inactive listed as hurt (classify 2). Only players with at least one such week are kept, with
   their ESPN and Sleeper ids so the fantasy page can match its rosters. ── */
async function weeklyOut(S, log) {
  const RW = await get0(`weekly_rosters/roster_weekly_${S}.csv`, log), IJ = await get0(`injuries/injuries_${S}.csv`, log); if (!RW) return null;
  const out = new Set(), listed = new Set(); if (IJ) rows(IJ, ["gsis_id", "week", "game_type", "report_status", "report_primary_injury"], o => { if (!o.gsis_id || (o.game_type || "REG") !== "REG" || notHurt(o.report_primary_injury || "")) return; const k = o.gsis_id + "|" + +o.week;
    if (o.report_status === "Out") out.add(k); else if (/Doubtful|Questionable/.test(o.report_status || "")) listed.add(k) });
  const w = {}, ids = {}, seen = new Set(); let maxW = 0;
  rows(RW, ["gsis_id", "week", "game_type", "status", "status_description_abbr", "espn_id", "sleeper_id", "full_name", "team"], o => {
    if (!o.gsis_id || (o.game_type || "REG") !== "REG") return; const wk = +o.week, k = o.gsis_id + "|" + wk; if (seen.has(k)) return; seen.add(k); if (wk > maxW) maxW = wk;
    const c = classify(o.status, o.status_description_abbr || ""), code = c === 1 ? "IR" : (c === 2 || out.has(k)) ? "O" : listed.has(k) ? "L" : null; if (!code) return;
    (w[wk] = w[wk] || {})[o.gsis_id] = [code, o.team || null]; if (!ids[o.gsis_id]) ids[o.gsis_id] = [o.espn_id || null, o.sleeper_id || null, o.full_name || ""] });
  /* someone ruled Out who isn't on that week's roster file yet (a late report) still counts */
  for (const k of out) { const [g, wk] = k.split("|"); if (!(w[wk] && w[wk][g])) (w[wk] = w[wk] || {})[g] = ["O", null] }
  /* Oct 21 (the owner: "he was declared out last week tho" — McConkey): listed Questionable or Doubtful with a real injury = "L"; the page counts him
     out when his team played and he has no game line (a game-day inactive the weekly file still shows as active) */

  return { s: S, at: Date.now(), lastWeek: maxW, w, wCols: ["code IR|O|L (listed questionable/doubtful)", "team that week"], ids, idCols: ["espn", "sleeper", "name"] };
}
/* ── referees (Oct 21 — the owner OK'd it: "just do the espn"): every regular-season and playoff game since 2015 with its referee (the crew chief —
   NFL crews stay together all season, so the referee names the crew), the score, the closing spread and total, and each team's penalties
   and penalty yards. Crews: nflverse's officials file (it fills in after the season starts, so this season is mostly missing), and for a
   finished game of this season it doesn't have yet, ESPN's game summary (its officials list), read once and kept. Penalties: nflverse's
   team-week stats. Finished seasons are built once and kept in the pack; only this season is redone each run. The page adds them up. ── */
const REF_COLS = ["id", "season", "type", "week", "ref", "away", "home", "awayScore", "homeScore", "spread", "total", "awayPen", "homePen", "awayPenYds", "homePenYds"];
const REF_NAME = { "Ron Torbert": "Ronald Torbert", "Bradley Rogers": "Brad Rogers", "Carl Chetters": "Carl Cheffers", "Adrian Hall": "Adrian Hill", "Walt Coleman IV": "Walt Coleman" }, REF_TM = { OAK: "LV", SD: "LAC", STL: "LA" };
export async function refsPack(Y, log, prev) {
  const keep = prev && prev.v === 1 && prev.cols && prev.cols.join() === REF_COLS.join() ? prev : null, done = new Set(keep ? keep.done || [] : []);
  const old = keep ? keep.g.filter(r => done.has(r[1])) : [];
  const OF = await get0("officials/officials.csv", log); if (!OF) return keep;
  /* (Dec 15, data audit #33) the file now names games by nflverse's own id (2015_01_PIT_NE), not the league's number, and has every game from 2001:
     both are looked up, and every season takes it, kept ones too — it corrected 18 crews from 2020 on (checked against Football Zebras' weekly lists). Tony Steratore did referee 2017_06_TB_ARI (the league's game book) */
  const refOld = {}; rows(OF, ["game_id", "position", "official_name"], o => { if (o.position === "Referee" && o.game_id) refOld[o.game_id] = REF_NAME[o.official_name] || o.official_name });
  for (const r of old) if (refOld[r[0]]) r[4] = refOld[r[0]];
  const SC = (await get0("schedules/games.csv.gz", log)) || (await get0("schedules/games.csv", log)); if (!SC) return keep;
  const espnCrew = keep && keep.espn ? keep.espn : {}; let espnNew = 0;
  const out = [...old], need = [];
  rows(SC, ["game_id", "old_game_id", "espn", "season", "game_type", "week", "away_team", "home_team", "away_score", "home_score", "spread_line", "total_line"], o => {
    const s = +o.season; if (!(s >= 2015) || s > Y || done.has(s)) return; const r = [o.game_id, s, o.game_type, +o.week, refOld[o.game_id] || refOld[o.old_game_id] || null, o.away_team, o.home_team, num(o.away_score), num(o.home_score), num(o.spread_line), num(o.total_line), null, null, null, null];
    if (r[7] == null) return; out.push(r); if (!r[4]) need.push([r, o.espn]) });
  /* this season's crews nflverse doesn't have yet: ESPN, once per game */
  for (const [r, e] of need) { if (!e) continue; if (espnCrew[e] === undefined && r[1] === Y && espnNew < 120) { espnNew++;
      try { const j = await (await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${e}`, { headers: { "User-Agent": "mycfbbigboard.com data job" } })).json();
        const o = ((j.gameInfo || {}).officials || []).find(x => /^referee$/i.test((x.position && (x.position.displayName || x.position.name)) || "")); espnCrew[e] = o ? o.displayName || o.fullName : null } catch (x) { } }
    if (espnCrew[e]) r[4] = espnCrew[e] }
  /* penalties: team-week stats, per season (finished seasons only once) */
  const bySeason = {}; for (const r of out) if (r[11] == null) (bySeason[r[1]] = bySeason[r[1]] || []).push(r);
  for (const s of Object.keys(bySeason)) { const T = await get0(`stats_team/stats_team_week_${s}.csv`, log); if (!T) continue; const P = {};
    rows(T, ["game_id", "team", "penalties", "penalty_yards"], o => { if (o.game_id) P[o.game_id + "|" + o.team] = [num(o.penalties), num(o.penalty_yards)] });
    for (const r of bySeason[s]) { const tp = t => P[r[0] + "|" + t] || P[r[0] + "|" + (REF_TM[t] || t)], a = tp(r[5]), h = tp(r[6]);   /* a moved team is under today's name there */ if (a) { r[11] = a[0]; r[13] = a[1] } if (h) { r[12] = h[0]; r[14] = h[1] } } }
  /* a season counts as done once a later one has started and its games have penalties and (nearly all) crews */
  const seasons = [...new Set(out.map(r => r[1]))]; for (const s of seasons) { const L = out.filter(r => r[1] === s); if (s < Y && L.every(r => r[11] != null) && L.filter(r => r[4]).length >= .97 * L.length) done.add(s) }   /* a handful of old games never had a crew listed */
  log(`nfl: refs ${out.length} games · ${out.filter(r => r[4]).length} with a referee · ESPN read ${espnNew}`);
  return { v: 1, at: Date.now(), cols: REF_COLS, g: out, done: [...done], espn: espnCrew };
}
/* what a good copy of each outside-source pack has to contain; a name not listed passes */
export function packProblem(name, o) {
  if (/_nfl-depth$/.test(name)) {
    const T = o && o.teams || {}, withQB = Object.values(T).filter(t => t.QB && t.QB.length && t.QB[0][1]).length;
    if (withQB < 30) return `only ${withQB} teams with a named QB on the depth chart`;
    if (o.week > 0 && o.week <= 18 && Object.keys(o.inj || {}).length < 50) return `only ${Object.keys(o.inj || {}).length} players on the injury report in week ${o.week}`;
    /* Dec 1: the weekly rosters didn't download (nflverse answered 618) and the pack went out with week 0 and nobody on reserve — injury pages
       read "Week 0 injury report" and lost every IR list. Once the season's injury reports have started, a rosterless copy is held. */
    const injWk = Math.max(0, ...Object.values(o.inj || {}).map(x => +x[0] || 0));
    if (injWk >= 1 && (!o.week || !Object.keys(o.reserve || {}).length)) return `no weekly rosters (week ${o.week || 0}, ${Object.keys(o.reserve || {}).length} teams with a reserve list) while the injury reports are at week ${injWk}`;
  }
  if (/_nfl-players$/.test(name)) { const n = o && o.p ? Object.keys(o.p).length : 0; if (n < 2000) return `only ${n} players`; }
  return null;
}
/* ── the run ── */

/* In-game injuries from ESPN's game pages (Oct 25 — the owner: they "should tie back to profile and mini profile injury report ONLY if they are
   declared out for the game. not if they return … a player with a concussion mid game you can assume they were declared out if there is
   no data saying they returned … a concussion count would be really good"). For every finished game of the season (nflverse game id →
   ESPN event id from the schedule), ESPN's public summary: the play text ("X was injured during the play. His return is Out/Questionable…",
   "Injury Update: X has returned to the game"), and ESPN's game injury list (entries dated after kickoff: status and type). Each man is
   matched through the game's box score (team + first initial + last name, one man only) to his ESPN id, then to his gsis id.
   → p<Y>_nfl-ingame-<S>: { s, cols, p: { gsis: { nflverseGameId: [quarter, status, type, returned 0/1, out 0/1] } }, done: [game ids] }
   out = declared out (status Out), or a concussion with no return. Finished games are read once. */
export async function inGame(s, prev, espnToGsis, log = console.log, nameToGsis = {}, base = {}) {
  const SUMU = id => `https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${id}`;
  const t = (await get("schedules/games.csv.gz", log)) || (await get("schedules/games.csv", log)); const G = [];
  rows(t, ["game_id", "season", "espn", "home_score", "game_type"], o => { if (+o.season === s && o.home_score !== "" && o.home_score != null && o.espn) G.push([o.game_id, String(Math.round(+o.espn))]) });
  const out = prev && prev.s === s && prev.espn && prev.v === 5 ? prev : { v: 5, s, cols: ["quarter", "status", "type", "returned", "out", "seenAgain", "source"], espn: {}, p: {}, done: [] };   /* v5 (Oct 29): our play-by-play first (base), ESPN kept apart (espn) and only filling gaps; p = the two merged each run */   /* v2: only men hurt in the game (a play-text line) — ESPN's injury list also carries players out before kickoff */ const done = new Set(out.done || []); let read = 0, fail = 0;
  const nk = v => String(v || "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z]/g, "");
  /* Oct 29 repair (my mistake): the switch to v5 re-read every game from ESPN instead of carrying the v4 records over, and ESPN's game
     injury list now shows a later status — ten men ruled out at the time came back as "questionable". Their "out" from the v4 pack
     (read right after each game, saved in the probe before the switch) is put back once; v5 keeps each game's first read from here on */
  if (!out.fix1) { const OUT_V4 = [["00-0038625", "2026_06_DAL_GB"], ["00-0037255", "2026_03_NYJ_DET"], ["Breece Hall", "2026_03_NYJ_DET"], ["00-0036411", "2026_04_GB_TB"], ["00-0036874", "2026_04_DEN_SF"], ["00-0036934", "2026_04_DET_CAR"], ["Deebo Samuel Sr.", "2026_05_SF_SEA"], ["00-0039013", "2026_06_CAR_PHI"], ["KaVontae Turpin", "2026_06_DAL_GB"], ["Terry McLaurin", "2026_06_WAS_SF"]];
    let nf = 0; for (const [who, gid] of OUT_V4) { const L = /^00-/.test(who) ? [who] : (nameToGsis[nk(who)] || []); if (L.length !== 1) continue; const e = out.espn[L[0]] && out.espn[L[0]][gid]; if (e) { e[1] = "out"; e[3] = 0; e[4] = 1; nf++ } }
    out.fix1 = nf; log(`nfl: in-game injuries: put back ${nf} of 10 "ruled out" from the v4 pack`) }
  for (const [gid, eid] of G) { if (done.has(gid)) continue;
    let j = null; try { const r = await fetch(SUMU(eid)); if (r.ok) j = await r.json() } catch { } if (!j) { fail++; continue } read++;
    const W = {}, put0 = (tm, nm, id) => { const w = String(nm || "").trim().split(/\s+/); if (w.length < 2 || !tm || !id) return; const k = tm + "|" + w[0][0].toUpperCase() + "|" + nk(w.slice(1).join(" ")); const L = W[k] = W[k] || []; if (!L.includes(String(id))) L.push(String(id)) };
    for (const tm of (j.boxscore && j.boxscore.players) || []) { const T = (tm.team && tm.team.abbreviation) || ""; for (const c of tm.statistics || []) for (const a of c.athletes || []) if (a.athlete) put0(T, a.athlete.displayName, a.athlete.id) }
    for (const t2 of j.injuries || []) for (const i of t2.injuries || []) { const a = i.athlete || {}; put0((t2.team && t2.team.abbreviation) || "", a.displayName, a.id) }
    const GT = { CLV: "CLE", BLT: "BAL", ARZ: "ARI", HST: "HOU", LA: "LAR", WAS: "WSH", JAC: "JAX", SL: "LAR", SD: "LAC" };   /* the play text uses the league's own team codes (CLV-K.Concepcion), the box score ESPN's */
    const who = (tm, ab) => { const m = String(ab).match(/^([A-Z][A-Za-z]{0,2})\.\s*(.+)$/); if (!m) return null; const k2 = "|" + m[1][0] + "|" + nk(m[2]); let L = W[tm + k2] || W[(GT[tm] || tm) + k2];
      if (!L) { const A = Object.entries(W).filter(([k]) => k.endsWith(k2)).flatMap(([, v]) => v); if (A.length === 1) L = A } return L && L.length === 1 ? L[0] : null };
    const R = {}, rec = e => R[e] = R[e] || [null, "", "", 0, 0, 0];
    const D0 = ((j.drives && (j.drives.previous || [])) || []).concat(j.drives && j.drives.current ? [j.drives.current] : []);
    for (const d of D0) for (const pl of d.plays || []) { const tx = String(pl.text || ""), q = (pl.period && pl.period.number) || null;
      for (const m of tx.matchAll(/\b([A-Z]{2,3})-([A-Z][A-Za-z.'\- ]{1,30}?) (?:was|is) injured(?: during the play)?\.?(?:\s*(?:His|Her) return is (\w+))?/g)) { const e = who(m[1], m[2].trim()); if (!e) continue; const r = rec(e); if (r[0] == null) r[0] = q; if (m[3]) r[1] = m[3].toLowerCase() }
      for (const m of tx.matchAll(/Injury Update:\s*([A-Z]{2,3})-([A-Z][A-Za-z.'\- ]{1,30}?) (?:has returned|returned) to the game/g)) { const e = who(m[1], m[2].trim()); if (e) rec(e)[3] = 1 }
      for (const m of tx.matchAll(/Injury Update:\s*([A-Z]{2,3})-([A-Z][A-Za-z.'\- ]{1,30}?) (?:has been|is) (?:ruled|declared) out/g)) { const e = who(m[1], m[2].trim()); if (e) rec(e)[1] = "out" } }
    /* seen again: his "F.Last" in any play after the one he was hurt on (a catch, a carry, a tackle) — he came back even without an update line */
    { const PLS = D0.flatMap(d => d.plays || []), ab = {}; for (const [tm, L] of Object.entries(W)) for (const z of L) { } 
      for (const d of D0) for (const pl of d.plays || []) { const tx = String(pl.text || ""); for (const m of tx.matchAll(/\b([A-Z]{2,3})-([A-Z][A-Za-z.'\- ]{1,30}?) (?:was|is) injured/g)) { const e = who(m[1], m[2].trim()); if (e && ab[e] == null) ab[e] = [PLS.indexOf(pl), m[2].trim()] } }
      for (const [e, [i0, nm]] of Object.entries(ab)) { const re = new RegExp("\\b" + nm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b"); if (PLS.slice(i0 + 1).some(pl => re.test(String(pl.text || "")) && !/injur/i.test(String(pl.text || "")))) rec(e)[5] = 1 } }
    const k0 = Date.parse((j.header && j.header.competitions && j.header.competitions[0] && j.header.competitions[0].date) || "") || 0;
    for (const t2 of j.injuries || []) for (const i of t2.injuries || []) { const a = i.athlete || {}, e = String(a.id || ""), d = Date.parse(i.date || "") || 0; if (!e || !k0 || d < k0) continue;
      const r = rec(e), st = String(i.status || "").toLowerCase(), ty = String((i.details && i.details.type) || ""); if (st && (!r[1] || st === "out")) r[1] = st; if (ty) r[2] = ty }
    const NM = {}; for (const tm of (j.boxscore && j.boxscore.players) || []) for (const c of tm.statistics || []) for (const a of c.athletes || []) if (a.athlete) NM[String(a.athlete.id)] = a.athlete.displayName;
    for (const t2 of j.injuries || []) for (const i of t2.injuries || []) if (i.athlete) NM[String(i.athlete.id)] = i.athlete.displayName;
    for (const [e, r] of Object.entries(R)) { const nl = nameToGsis[nk(NM[e])], g = espnToGsis[e] || (nl && nl.length === 1 ? nl[0] : null); if (!g || r[0] == null || /coach/i.test(r[2])) continue;   /* a rookie without an ESPN id in nflverse: by full name (one man only) */   /* hurt during this game only */ r[4] = !r[3] && (r[1] === "out" || /concussion/i.test(r[2])) ? 1 : 0; (out.espn[g] = out.espn[g] || {})[gid] = r }
    done.add(gid); await new Promise(z => setTimeout(z, 150)) }
  out.done = [...done];
  /* merge: our play-by-play decides who was hurt and whether he came back; ESPN adds what the play-by-play can't say (ruled out, the injury,
     an announced return) and covers a man our play-by-play missed */
  out.p = {}; let nb = 0, ne = 0, nboth = 0;
  for (const g of new Set([...Object.keys(base || {}), ...Object.keys(out.espn)])) for (const gid of new Set([...Object.keys((base || {})[g] || {}), ...Object.keys(out.espn[g] || {})])) {
    const b = base && base[g] && base[g][gid], e = out.espn[g] && out.espn[g][gid]; let r;
    if (b && e) { r = [b[0] ?? e[0], e[1] || "", e[2] || "", e[3] ? 1 : 0, 0, b[5] || e[5] || e[3] ? 1 : 0, b[6] + "+espn"]; nboth++ }
    else if (b) { r = b.slice(); nb++ } else { r = e.slice(0, 6).concat(["espn"]); ne++ }
    r[4] = !r[3] && (r[1] === "out" || (/concussion/i.test(r[2]) && !r[5])) ? 1 : 0;   // out = ruled out, or a concussion he never came back from (Oct 25)
    (out.p[g] = out.p[g] || {})[gid] = r }
  log(`nfl: in-game injuries ${s}: ${read} games read${fail ? `, ${fail} not reached` : ""} · ${Object.keys(out.p).length} players (play-by-play only ${nb}, both ${nboth}, ESPN only ${ne})`); return out }

/* each player's last 16 regular-season games of fantasy points over the last three seasons (Nov 10 — the engine rebuild, the owner 11:41 am:
   "keeping all the same data just structuring in a way that benefits everyone"): the pro "Now" ranking (the page's nflNow) read three whole
   seasons of game logs (~45 MB in a phone's memory) for only these numbers. logsOf(s) → that season's logs pack ({cols, p}); src = the
   logs packs' shas, carried so the page uses this only with the same logs it has. Players with fewer than 6 games are left out (the page
   skips them too). */
export async function l16Pack({ SS, logsOf, src }) {
  const R = {};
  for (const s of SS) { const L = await logsOf(s); if (!L || !L.p) throw new Error(`no logs for ${s}`); const C = L.cols || LOG_COLS, wi = C.indexOf("week"), ti = C.indexOf("type"), fi = C.indexOf("fp");
    for (const id in L.p) for (const row of L.p[id]) if (row[ti] === "R") (R[id] = R[id] || []).push([s, row[wi], row[fi]]);
    /* a game he was in for ten snaps or more and did nothing in is a 0, not a game left out (Dec 24: his next game comes closer to it, 4.47 → 4.40 points off, 5.33 → 5.07 for the men it moves most) */
    for (const id in (L.act && L.act.p) || {}) if (R[id]) for (const a of L.act.p[id]) if (a[4] >= 10 && !R[id].some(x => x[0] === s && x[1] === a[0])) R[id].push([s, a[0], 0]) }
  const p = {}; for (const id in R) { const A = R[id].sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (A.length >= 6) p[id] = A.slice(-16).map(x => x[2]) }
  return { v: 2, at: Date.now(), seasons: SS, src, p };
}

export async function buildNfl({ api, getPack, getIndex, curYear, all = false, startsOnly = false, staff = {}, log = console.log }) {
  const t0 = Date.now(), up = {}, index = {}, held = [];
  /* a pack that comes out under 40% of its last size is held back, not written (Oct 6: nflverse moved the schedule file and a run wrote an
     empty schedule over the good one — every NFL view lost this season's games for ten minutes) */
  const prevIx = (getIndex && await getIndex().catch(() => null)) || {};
  SNAP_GET = getPack ? n => getPack(n) : null;
  const put = async (name, obj) => {
    const gz = gzipSync(Buffer.from(JSON.stringify(obj)));
    /* content checks (Oct 9): a source that still answers but sends nonsense keeps its size and slips past the 40% rule */
    const bad = packProblem(name, obj); if (bad) { held.push(`${name} (${bad})`); log(`nfl: HELD ${name}: ${bad}`); return }
    const was = prevIx[name] && prevIx[name].bytes; if (was > 4096 && gz.length < .4 * was && !(obj && obj.v && /_nfl-ingame-/.test(name)))   /* a new version of the in-game file may be smaller on purpose (Oct 25) */ { held.push(`${name} (${(gz.length / 1024).toFixed(0)} KB vs ${(was / 1024).toFixed(0)} KB)`); log(`nfl: HELD ${name}: ${gz.length} bytes vs ${was} last time`); return }
    const r = await api("PUT", `/api/pack/${name}`, { raw: true, body: gz, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
    index[name] = { sha: r.sha, bytes: r.bytes, at: Date.now() }; up[name] = gz.length; log(`nfl: ${name} ${(gz.length / 1024).toFixed(0)} KB`);
  };
  const Y = curYear, P = n => `p${Y}_nfl-${n}`;
  const G = await games(log);
  /* never write over good data with an empty schedule: every NFL pack hangs off it */
  if (!G || !G.g || G.g.length < 1000) throw new Error(`NFL schedule missing or short (${G && G.g ? G.g.length : 0} games) — nothing written`);
  /* the quarterback who really started, from the plays (job/nflstarters.mjs); a season whose plays can't be read keeps the schedule's */
  try { const { readFileSync } = await import("node:fs"), F = JSON.parse(readFileSync(new URL("./nfl-starters.json", import.meta.url), "utf8")).g, QB = new Set(), X = {};
    try { rows(await get("players/players.csv", log), ["gsis_id", "position"], o => { if (o.position === "QB") QB.add(o.gsis_id) }); const t = await get(`pbp/play_by_play_${Y}.csv.gz`, log); if (t) rows(t, SNAP_COLS, o => snapAdd(X, o, QB)) } catch (e) { log(`nfl: this season's starters: ${e.message}`) }
    const n = startersFix(G, F, X); log(`nfl: starting quarterbacks put right: ${n.past} in finished seasons, ${n.now} this season${n.who.length ? ` (${n.who.map(w => w[0] + " " + w[1]).join(", ")})` : ""}`) } catch (e) { log(`nfl: starting quarterbacks: ${e.message}`) }
  /* this season's head coaches where nflverse still has last season's (job/staff.mjs) */
  { const hc = {}; for (const [t, v] of Object.entries(staff || {})) if (v.hc) hc[t] = { hc: v.hc, since: v.hcSince, interim: v.hcInterim }; fixCoaches(G, Y, hc, log) }
  /* Nov 5 (5:24 pm, #61): CoachScore is worked out here and only the scores ride on the games pack (job/nflco.mjs) */
  try { G.co = nflCoachScoresOf(G); log(`nfl: CoachScore for ${Object.keys(G.co).length} coaches`) } catch (e) { log(`nfl: CoachScore failed: ${e.message}`) }
  /* Nov 24 (#59): GMScore the same way (job/nflgm.mjs) — the staff list the page reads (admin edits included), the GM hire dates and the last
     published draft grades; only the scores ride on the games pack */
  try { const SF = (await api("GET", "/api/nflstaff").catch(() => null)) || {}, STF = SF.teams && Object.keys(SF.teams).length >= 28 ? SF.teams : staff;
    const GH = await fetch((process.env.FOOTBALL_URL || "https://mycfbbigboard.com").replace(/\/+$/, "") + "/data/nfl-gm-hires.json").then(r => r.ok ? r.json() : null).catch(() => null);
    let DR = null; try { DR = getPack ? (await getPack(P("draft"))) || (await getPack(`p${Y - 1}_nfl-draft`)) : null } catch { }
    G.gm = nflGmScoresOf(G, STF, GH, DR, Y); log(`nfl: GMScore for ${Object.keys(G.gm).length} GMs${DR ? "" : " (no draft pack: drafting at average)"}`) } catch (e) { log(`nfl: GMScore failed: ${e.message}`) }
  await put(P("games"), G);
  const POS = {}, PLN = {}; let JN0 = [0, 0, 0, 0], jnAfter = [0, 0, 0, 0];
  let DRAFTED = [], ESPN = {}, KP = {}, PLP = {}, DNOW = null, KEYG = null, TAGG = null, PTAGG = null; const DNM = {};
  /* before → after for the jersey and specialists fields (Oct 31): the last published packs against this run's, in the run's annotations */
  const jn = o => { const i = o && o.cols ? o.cols.indexOf("jersey") : -1; return i < 0 ? 0 : Object.values(o.p || {}).filter(r => r[i] != null).length };
  const kb = n => prevIx[n] && prevIx[n].bytes ? (prevIx[n].bytes / 1024).toFixed(0) + " KB" : "?";
  const spN = (o, k) => Object.values((o && o.spec) || {}).filter(x => x[k] && x[k].length).length;
  { let b0 = null, d0 = null; try { b0 = getPack ? await getPack(P("players")) : null } catch { } try { d0 = getPack ? await getPack(P("dplayers")) : null } catch { } JN0 = [jn(b0), b0 && b0.p ? Object.keys(b0.p).length : 0, jn(d0), d0 && d0.p ? Object.keys(d0.p).length : 0] }
  { const PL = await players(log, Y), DP = PL.def; DRAFTED = PL.drafted; ESPN = PL.espn; KP = PL.kp; delete PL.def; delete PL.drafted; delete PL.espn; delete PL.kp; PLP = PL.p; for (const id in PL.p) { POS[id] = PL.p[id][1]; PLN[id] = PL.p[id][0] } await put(P("players"), PL); /* arm length (Nov 5 — the owner, doc item 24: "a"): the official combine's, matched by name and the year he entered the league; null when not tested */
    { let AR = null, one = null; try { const D = await import("./draft.mjs"); one = D.sameMan; AR = await D.combineArms() } catch (e) { log("nfl: combine arms: " + e.message) }
      const ak = s => String(s || "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z]/g, ""); let na = 0;
      for (const id in DP) { const r = DP[id], y = r[6] || r[10], m = AR && y ? one(AR[ak(r[0]) + "|" + y], { college: r[2], wt: r[5] }) : null, a = m ? m.arm : null; r.push(a); if (a) na++ } log(`nfl: arm length for ${na} of ${Object.keys(DP).length} defenders`) }
    for (const id in DP) DNM[id] = [DP[id][0], DP[id][1]]; await put(P("dplayers"), { cols: [...PLAYER_COLS.slice(1), "arm"], p: DP }); jnAfter = [jn(PL), Object.keys(PL.p).length, jn({ cols: PLAYER_COLS.slice(1), p: DP }), Object.keys(DP).length] }
  const lastPlayed = Math.max(...G.g.filter(g => g[7] != null).map(g => g[1]));
  /* first run under a new year prefix (the calendar rolls over in March): write every season again so the page's p<Y> set is complete */
  if (!all && getPack) { let have = null; try { have = await getPack(P("logs-" + FIRST)) } catch { } if (!have) { all = true; log(`nfl: no ${P("logs-" + FIRST)} yet: writing every season`) } }
  const seasons = []; for (let s = all ? FIRST : Math.max(FIRST, lastPlayed - 1); s <= lastPlayed; s++) seasons.push(s);
  /* Oct 12 (the owner: "we should never be refreshing and running stats for things that never change again"): a finished season (before the one
     being played) is built once at this version and skipped after — its packs stay as they are. Bump NFL_DONE_V when what a season's
     packs hold changes, and every finished season is rebuilt once. */
  SNAP_PUT = (n, o) => put(n, o);
  const NFL_DONE_V = 8;   /* 8 (Oct 30, 3:10 pm, the owner: "same with the nfl all seasons rebuild … that will be needed for the scouting reports anyway"): team touches by situation (tch) for touch share */   /* 7 (Oct 29, 11:39 pm): 3rd/4th and long (tl) for QBs and receivers */   /* 6 (Oct 29, the owner: QB/WR/TE by situation): throws and targets by side in each situation, field position and short yardage lines, target share, catches behind the line */   /* 4 (Oct 28): the pbp pack carries each offense's play-call tendencies (team.tend); 5 (Oct 28, the owner: yes): coach's challenges (team.ch) */ let DONE = { s: {} }; try { DONE = (getPack && (await getPack(P("done")))) || DONE } catch { } DONE.s = DONE.s || {};
  if (!all) for (let i = seasons.length - 1; i >= 0; i--) if (seasons[i] < lastPlayed && DONE.s[seasons[i]] === NFL_DONE_V) { log(`nfl: ${seasons[i]} finished, kept`); seasons.splice(i, 1) }
  const LOGS = {}, WXP = {}, STN = {}, PBPIG = {}, SYB = [], GMB = [];
  /* a short read of a pbp pack's QB short-yardage and 4th-down fields, for the run's before → after line */
  const syN = id => String(PLN[id] || id).replace(/^(\S)\S*\s+/, "$1."), isQB = id => String(POS[id] || "").toUpperCase() === "QB";
  const syBrief = B => { if (!B || !B.rush) return "no pack"; const ex = Object.entries(B.rush).filter(([id, x]) => isQB(id) && x.sy).sort((a, b) => b[1].sy[0] - a[1].sy[0]).slice(0, 4).map(([id, x]) => `${syN(id)} ${x.syc ? x.syc[0] : 0}/${x.sy[0]}`).join(", ");
    if (!B.qsy || !B.t4) return `[existing rush.sy, QBs on 3rd/4th and 1–2: ${ex} · qsy/t4 not there]`;
    const sum = (M, k) => Object.values(M).reduce((a, x) => x[k] ? [a[0] + x[k][0], a[1] + x[k][1], a[2] + x[k][2]] : a, [0, 0, 0]), f = a => `${a[1]}/${a[0]}`;
    const top = Object.entries(B.qsy.p).filter(([, x]) => x.s1).sort((a, b) => b[1].s1[0] - a[1].s1[0]).slice(0, 5).map(([id, x]) => `${syN(id)} ${f(x.s1)} (mid ${f(x.s1m || [0, 0])}, uc ${f(x.s1u || [0, 0])})`).join(", ");
    const T4 = Object.values(B.t4.t), lg4 = T4.reduce((a, x) => [a[0] + x.all[0], a[1] + x.all[1]], [0, 0]), t4 = Object.entries(B.t4.t).sort((a, b) => b[1].all[0] - a[1].all[0]).slice(0, 3).map(([t, x]) => `${t} ${f(x.all)}`).join(", ");
    return `[existing rush.sy, QBs on 3rd/4th and 1–2: ${ex} · qsy: ${Object.keys(B.qsy.p).length} QBs, 3rd/4th and 1 ${f(sum(B.qsy.p, "s1"))} (up the middle ${f(sum(B.qsy.p, "s1m"))}), goal line 1–2 ${f(sum(B.qsy.p, "g2"))} · most: ${top} · t4: ${T4.length} teams, ${f(lg4)} · most: ${t4}]` };
  /* the same for first scores, drives and QB → receiver pairs (Oct 31, 2:08 pm): counts, the red-zone trips the drives add up to against
     team.sit.rz (they should be equal), and the pairs with the most targets */
  const gmBrief = B => { if (!B || !B.rush) return "no pack"; const sit = Object.values(B.team || {}).reduce((a, t) => t.sit && t.sit.o && t.sit.o.rz ? [a[0] + t.sit.o.rz[0], a[1] + t.sit.o.rz[1]] : a, [0, 0]);
    if (!B.fsc || !B.drv || !B.duo) return `[team.sit red-zone trips ${sit[1]}/${sit[0]} · fsc/drv/duo not there]`;
    const D = Object.values(B.drv.g).flat(), rz = [D.filter(d => d[3]).length, D.filter(d => d[3] === 2).length], ri = B.drv.cols.indexOf("result"), res = {}; for (const d of D) res[d[ri]] = (res[d[ri]] || 0) + 1;
    const pr = M => Object.entries(M).flatMap(([q, R]) => Object.entries(R).map(([r, x]) => [q, r, x])), reg = pr(B.duo.reg), top = reg.sort((a, b) => b[2][0] - a[2][0]).slice(0, 3).map(([q, r, x]) => `${syN(q)}→${syN(r)} ${x.join("/")}`).join(", ");
    const ay = (B.duo.cols || []).indexOf("ay"), yc = (B.duo.cols || []).indexOf("yac"), dep = ay < 0 ? "no air yards / YAC" : (() => { const T = reg.reduce((a, [, , x]) => [a[0] + x[0], a[1] + x[1], a[2] + x[ay], a[3] + x[yc]], [0, 0, 0, 0]); return `depth ${(T[2] / T[0]).toFixed(2)} air yds a target, YAC ${(T[3] / T[1]).toFixed(2)} a catch` })();
    return `[fsc ${Object.keys(B.fsc.g).length} games · drv ${Object.keys(B.drv.g).length} games, ${D.length} drives (${Object.entries(res).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => k + " " + v).join(", ")}), red-zone trips ${rz[1]}/${rz[0]} (team.sit ${sit[1]}/${sit[0]}) · duo ${reg.length} pairs, ${pr(B.duo.post).length} in the playoffs, ${dep} · most targets: ${top}]` };
  /* the same for targets by situation (tsit) and the when-he's-out pack (Oct 31, 4:14 pm): the targets in "all" against the pairs' regular-season
     targets (the same rule — they should be equal), each situation's league count, and who leads the league's 3rd/4th & 4–7 targets */
  const TSB = [], tsBrief = B => { if (!B || !B.rush) return "no pack"; if (!B.tsit) return "[tsit not there]"; const T = B.tsit.t, tot = k => Object.values(T).reduce((a, x) => a + Object.values(x[k] || {}).reduce((b, r) => b + r[0], 0), 0);
      const duo = B.duo ? Object.values(B.duo.reg).reduce((a, R) => a + Object.values(R).reduce((b, x) => b + x[0], 0), 0) : null;
      const lead = Object.entries(T).flatMap(([t, x]) => Object.entries(x.d3m || {}).map(([id, r]) => [t, id, r[0]])).sort((a, b) => b[2] - a[2]).slice(0, 3).map(([t, id, n]) => `${syN(id)} (${t}) ${n}`).join(", ");
      return `[tsit ${Object.keys(T).length} teams · targets ${tot("all")} (pairs, regular season: ${duo ?? "—"}) · ${TS_SITS.slice(1).map(k => k + " " + tot(k)).join(", ")} · 3rd/4th & 4–7 most: ${lead}]` },
    woBrief = X => { if (!X || !X.t) return "[none]"; const T = Object.values(X.t), g = T.reduce((a, x) => a + x.w.length, 0), n = T.reduce((a, x) => a + x.n.reduce((b, v) => b + v, 0), 0), p = T.reduce((a, x) => a + Object.keys(x.p).length, 0);
      let out = 0; for (const x of T) for (const id in x.p) if (/^(WR|TE|RB)$/.test(x.p[id][0] || "")) for (const c of x.p[id][1]) if (c === "I" || c === "R") out++;
      return `[${T.length} teams, ${g} team-games, ${n} targets, ${p} targeted players, ${out} WR/TE/RB games inactive or on reserve]` };
  /* starts for every season (mode nfldraft: just the starts and the draft grades, every season — the first fill, or a rebuild) */
  const KICK = {};
  if (startsOnly) { for (let s = 2001; s <= lastPlayed; s++) { try { const x = await starts(s, G, log); if (x) STN[s] = x; log(`nfl: starts ${s} ${x ? Object.keys(x.n).length : 0}`) } catch (e) { log("nfl: starts " + s + ": " + e.message) } }
    for (let s = FIRST; s <= lastPlayed; s++) { try { const k = await kicking(s, log); if (k) KICK[s] = k } catch (e) { log("nfl: kicking " + s + ": " + e.message) } } seasons.length = 0 }
  /* pattern hunt 1 (huntSeason): its own pack, p<Y>_nfl-hunt. The first fill is an nflhistory run (every season, from the play-by-play files
     it reads anyway); after that, each run that rebuilds a season adds it (this season every run). A plain run never starts the pack. */
  let HUNT0 = null; if (getPack && !startsOnly) { try { HUNT0 = (await getPack(P("hunt"))) || (await getPack(`p${Y - 1}_nfl-hunt`)) } catch { } }
  const HUNT_ON = !startsOnly && (all || !!(HUNT0 && HUNT0.v === HUNT_V)), HUNTB = {}, IFK = {};
  let WPW = null; if (!startsOnly) { try { WPW = wpCurve(await api("GET", "/api/job/nflwp")) } catch (e) { log(`nfl: the win chance's numbers couldn't be read (${e.message})`) } if (!WPW) log("::warning title=NFL win probability added::the private numbers weren't read; last time's column is kept") }
  for (const s of seasons) {
    const L = await logs(s, log); if (L && s < Y && getPack) { try { const O = await getPack(P("logs-" + s)), a = O && qbSpread(O), b = qbSpread(L); if (a && b && Math.abs(b / a - 1) > .05) log(`::warning title=NFL EPA ${s}::the source's EPA has moved: quarterbacks' games spread ${a.toFixed(2)} in what's saved, ${b.toFixed(2)} in what came (${(100 * (b / a - 1)).toFixed(0)}%). Every season should be on one ruler`) } catch { } }   /* Dec 23: on Dec 17 the source changed its EPA and nothing said so */
    if (L) { const DL = L.def; delete L.def; LOGS[s] = L; if (s === Y) DNOW = DL && DL.p; await put(P("def-" + s), DL) }
    try { const k = await kicking(s, log); if (k) KICK[s] = k } catch (e) { log("nfl: kicking " + s + ": " + e.message) }
    const B = await pbp(s, log, POS, WPW);
    if (B && !WPW) { let O = null; try { O = getPack ? await getPack(P("pbp-" + s)) : null } catch { } log(`nfl: win probability added ${s}: last time's kept for ${wpKeep(B, O)} men`) }
    if (B) { try { const t = await get(`pbp/play_by_play_${s}.csv.gz`, log), R = t ? ifKicked(s, t) : []; if (R.length) IFK[s] = R } catch (e) { log(`nfl: ifkicked ${s}: ${e.message}`) } }   /* the same file, kept in MEMO */
    if (HUNT_ON && B) { try { HUNTB[s] = await huntSeason(s, log, POS) } catch (e) { log(`nfl: hunt ${s}: ${e.message}`) } }   /* the same file pbp() just read (kept in MEMO) */
    if (B && s === Y) { try { const t = await get(`pbp/play_by_play_${s}.csv.gz`, log), A = {}; if (t) { const TG = {}, PG = {}; rows(t, [...new Set([...KEY_COLS, ...TAG_COLS, ...PTAG_COLS])], o => { keyAdd(A, o, POS); tagAdd(TG, o); ptagAdd(PG, o) }); KEYG = Object.values(A); TAGG = TG; PTAGG = PG } } catch (e) { log(`nfl: keys ${s}: ${e.message}`) } }   /* the better keys (job/nflkeys.mjs); the same file, kept in MEMO */
    /* the next man in, scored (Dec 23, job/nextman.mjs): counted from the week after the rule went live, 2026's Week 17, and from Week 1 in every season after */
    if (B && s === Y) { try { const t = await get(`pbp/play_by_play_${s}.csv.gz`, log), A = [], from = Y === 2026 ? 17 : 1; if (t) { rows(t, NEXT_NEED, o => { if (o.season_type === "REG") A.push(o) }); const K = nextPack(Y, from, nextMen(A, POS, PLN, from)); await put(P("nextman"), K); log(`nfl: the next man in, from week ${from}: ${K.rows.length} times${K.rows.length ? " · " + JSON.stringify(K.n) : ""}`) } } catch (e) { log(`nfl: the next man in: ${e.message}`) } }
    /* both sides of the ball, and off the bench (Dec 24, job/twoways.mjs): this season's rows; the last run's other seasons stay */
    if (B && s === Y) { try { const t = await get(`pbp/play_by_play_${s}.csv.gz`, log), w = await get(`stats_player/stats_player_week_${s}.csv`, log), A = [], W = []; if (t && w) { rows(t, TK_NEED, o => A.push(o)); rows(w, TW_NEED, o => W.push(o)); const R = twoWays(s, W, A, i => String(POS[i] || "").toUpperCase() === "QB", i => POS[i]);
      let K = null; try { K = getPack ? (await getPack(P("twoways"))) || (await getPack(`p${Y - 1}_nfl-twoways`)) : null } catch { } await put(P("twoways"), { v: 1, at: Date.now(), s: { ...((K && K.s) || {}), [s]: R } }); log(`nfl: both sides ${s}: ${R.both.length} men, ${R.big.length} big men, ${R.bench.length} games off the bench`) } } catch (e) { log(`nfl: both sides ${s}: ${e.message}`) } }
    /* the bounces, and turnovers from the team file (Dec 24, job/bounces.mjs); both files are ones this run reads already */
    if (B && s === Y) { try { const t = await get(`pbp/play_by_play_${s}.csv.gz`, log), w = await get(`stats_team/stats_team_week_${s}.csv`, log), A = [], W = []; if (t) { rows(t, BC_NEED, o => A.push(o)); if (w) rows(w, TO_NEED, o => W.push(o)); const T = bounces(A), TO = turnovers(W); await put(P("bounces"), { v: 1, at: Date.now(), s, cols: BC_COLS, t: T, to: TO }); log(`nfl: bounces ${s}: ${Object.keys(T).length} teams; turnovers ${Object.values(TO).reduce((a, x) => a + x[0] + x[1], 0)}`) } } catch (e) { log(`nfl: bounces ${s}: ${e.message}`) } }
    /* since he took over (Dec 24, job/tookover.mjs): the quarterbacks who came in for good, their teams' records before and since; the same file, kept in MEMO */
    if (B && s === Y) { try { const t = await get(`pbp/play_by_play_${s}.csv.gz`, log), A = []; if (t) { rows(t, TK_NEED, o => A.push(o)); const R = tookOver(A, i => String(POS[i] || "").toUpperCase() === "QB"); await put(P("tookover"), { v: 1, at: Date.now(), s, wk: A.reduce((a, o) => o.season_type === "REG" ? Math.max(a, +o.week || 0) : a, 0), cols: TK_COLS, r: R }); log(`nfl: took over ${s}: ${R.length} quarterbacks`) } } catch (e) { log(`nfl: took over ${s}: ${e.message}`) } }
    /* called back (Dec 24, job/calledback.mjs): what a flag on his own team took from a man; the same file, kept in MEMO */
    if (B && s === Y) { try { const t = await get(`pbp/play_by_play_${s}.csv.gz`, log), A = []; if (t) { rows(t, CB_NEED, o => A.push(o)); const R = calledBack(A); if (R.length) await put(P("calledback"), { v: 1, at: Date.now(), s, cols: CB_COLS, r: R }); log(`nfl: called back ${s}: ${R.length} plays, ${R.filter(r => r[8]).length} touchdowns${R.some(r => !r[4] || (r[3] === "pass" && !r[5])) ? " · a man without an id" : ""}`) } } catch (e) { log(`nfl: called back ${s}: ${e.message}`) } }
    if (B && s === Y) { try { const t = await get(`pbp/play_by_play_${s}.csv.gz`, log), W = t ? nflLastPoss(t) : null; if (W && Object.keys(W).length) { await put(P("wcb"), { v: 1, at: Date.now(), s, g: W }); log(`nfl: what could've been ${s}: ${Object.keys(W).length} games`) } } catch (e) { log(`nfl: wcb ${s}: ${e.message}`) } }   /* the same file, kept in MEMO */
    /* the play-by-play bonuses onto each game log, then the logs are written */
    if (L) { const BN = (B && B.bon) || {}, at = LOG_COLS.indexOf("ptd40"); let nb = 0; for (const id in L.p) { const m = BN[id]; if (!m) continue; for (const row of L.p[id]) { const x = m[row[2]]; if (x) { for (let i = 0; i < BON_N; i++) row[at + i] = x[i]; nb++ } } }
      if (B) delete B.bon; log(`nfl: logs ${s}: bonuses on ${nb} player-games`); await put(P("logs-" + s), L) }
    if (B) { const RI = roleIndex(LOGS[s], POS); for (const d in RI) { const t0 = B.team[d] = B.team[d] || { off: {}, def: {} }; t0.vsRole = RI[d] } B.vsRoleCols = ["games", "yards", "expected yards", "targets (RB: touches)", "expected"];
      if (s >= 2001) { try { B.ol = await olStarters(s, G, log) } catch (e) { log("nfl: OL starters " + s + ": " + e.message) }
        try { const x = await starts(s, G, log); if (x) STN[s] = x } catch (e) { log("nfl: starts " + s + ": " + e.message) } } for (const g in B.wx) if (B.wx[g] != null) WXP[g] = B.wx[g]; delete B.wx;
      /* opportunity quality and in-game injuries, game by game (private inputs for the fantasy projections) */
      { const O = B.opq, IJ = B.inj, GP = B.gpl; delete B.opq; delete B.inj; delete B.gpl; const inj = {}; const L = LOGS[s];
        if (L && L.p) { const nk = n => String(n || "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z]/g, "");
          /* "L.McConkey", "C.J.Stroud", "A.St. Brown" against "Ladd McConkey", "C.J. Stroud", "Amon-Ra St. Brown": first initial + last name */
          const sfx = x => String(x || "").replace(/\s(Jr|Sr|II|III|IV|V)\.?$/, "").trim();
          const abbr = id => { const x = sfx(PLN[id]); if (!x) return null; const parts = x.split(/\s+/); return parts.length < 2 ? null : nk(parts[0][0] + parts.slice(1).join("")) };
          const dkey = nm => { const x = sfx(nm), rest = x.replace(/^(?:[A-Z][a-z]?\.(?!\s))+/, ""); return nk(x[0] + rest) };
          const byGame = {}; for (const id in L.p) for (const r of L.p[id]) if (r[2]) (byGame[r[2]] = byGame[r[2]] || []).push(id);
          for (const g in IJ) for (const [nm, q] of IJ[g]) { const k = dkey(nm), hit = (byGame[g] || []).filter(id => abbr(id) === k); if (hit.length === 1) (inj[hit[0]] = inj[hit[0]] || {})[g] = q || 0 } 
          /* Oct 29 (the owner: "in-game injuries from our own play-by-play … we only fill gaps with ESPN when needed"): for this season, each man hurt
             on a play — did he come back? Yes if he's named on a later play of that game (a carry, catch, tackle, sack…), or, for the offense,
             if his snaps that game (Sleeper's count) run past what he'd have played by then (his usual share of the plays so far) by 3 or more.
             Otherwise he left the game. ESPN's game pages only fill what this can't see (inGame below). */
          if (s === lastPlayed && GP) { const cx = Object.fromEntries(LOG_COLS.map((c, i) => [c, i]));
            for (const g in IJ) for (const [nm, q, pt, dt, pi, offP, offD] of IJ[g]) { const k = dkey(nm), hit = (byGame[g] || []).filter(id => abbr(id) === k); if (hit.length !== 1 || !pi) continue; const id = hit[0];
              const rows0 = L.p[id] || [], row = rows0.find(r => r[2] === g), tm = row && row[cx.team], snp = row ? row[cx.snp] : null, onOff = tm && tm === pt;
              const sh = rows0.filter(r => r !== row && r[cx.tsnp] > 0 && r[cx.snp] != null).map(r => r[cx.snp] / r[cx.tsnp]).sort((a, b) => a - b), med = sh.length ? sh[sh.length >> 1] : 1;
              const named = ((GP[g] && GP[g].seen) || {})[id] > pi, bySnaps = onOff && snp != null && snp >= Math.round(med * offP) + 3;
              const prevQ = PBPIG[id] && PBPIG[id][g]; if (prevQ && prevQ[0] != null && q != null && prevQ[0] <= q) continue;
              (PBPIG[id] = PBPIG[id] || {})[g] = [q || null, "", "", 0, 0, named || bySnaps ? 1 : 0, named ? "pbp:named" : bySnaps ? "pbp:snaps" : onOff && snp != null ? "pbp:snaps" : "pbp:named"] } } }
        await put(P("opp-" + s), { s, cols: OPQ_COLS, p: O, inj, injNote: "inj[gsis][game] = quarter he was hurt (play-by-play 'was injured during the play')" }) }
      /* before → after for QB short yardage and 4th-down tries (Oct 31): this season's last published pack against this run's */
      if (s === lastPlayed) { let pb = null; try { pb = getPack ? await getPack(P("pbp-" + s)) : null } catch { } SYB.push(`${s} (rebuilt, as every run): ${syBrief(pb)} → ${syBrief(B)} · size ${kb(P("pbp-" + s))}`); GMB.push(`${s} (rebuilt, as every run): ${gmBrief(pb)} → ${gmBrief(B)} · size ${kb(P("pbp-" + s))}`); TSB.push(`${s} (rebuilt, as every run): ${tsBrief(pb)} → ${tsBrief(B)}`) }
      await put(P("pbp-" + s), B); if (s === lastPlayed && SYB.length) { const af = ` → ${((up[P("pbp-" + s)] || 0) / 1024).toFixed(0)} KB`; SYB[SYB.length - 1] += af; if (GMB.length) GMB[GMB.length - 1] += af; if (TSB.length) TSB[TSB.length - 1] += " · pbp pack" + af } }
  }
  /* the finished seasons a plain run keeps (Dec 26): their snaps, read once for the men who had none, once the site's list has the defenders who have left. The season's own files are read back, given the snaps and written; no play-by-play is read */
  if (!startsOnly && getPack) try { await slpMen(); if (SLP_MEN && MEN_V >= 3) for (let y = 2020; y < lastPlayed; y++) { if (seasons.includes(y)) continue; const S0 = await getPack(`p${y}_slpsnaps`).catch(() => null); if (!S0 || S0.men >= MEN_V && S0.on === MEN_V) continue;
      const L = await getPack(P("logs-" + y)).catch(() => null), DL = await getPack(P("def-" + y)).catch(() => null); if (!L || !L.p || !DL || !DL.p) { log(`nfl: snaps ${y}: its saved logs didn't come`); continue }
      const SN = await sleeperSnaps(y, log), S1 = SN && await getPack(`p${y}_slpsnaps`).catch(() => null); if (!S1 || !(S1.men >= MEN_V)) { log(`nfl: snaps ${y}: not all read, tried again next run`); continue }
      const x = snapRows(SN, L, DL); log(`nfl: snaps ${y}: games with no line ${x.was[0]} → ${x.now[0]}, defenders' ${x.was[1]} → ${x.now[1]} · counts on ${x.rows} lines${x.held ? " · fewer than before: held, nothing written" : ""}`); if (x.held) continue;
      await put(P("logs-" + y), L); await put(P("def-" + y), DL); await SNAP_PUT(`p${y}_slpsnaps`, { ...S1, on: MEN_V }) } } catch (e) { log("nfl: past snaps: " + e.message) }
  /* in-game injuries this season (ESPN game pages; finished games kept) */
  if (!startsOnly) try { const eg = {}; for (const [e, g] of Object.entries(ESPN || {})) eg[e] = g; for (const [e, g] of Object.entries(SNAP_ESPN)) if (!eg[e]) eg[e] = g;
    let pv = null; try { pv = getPack ? await getPack(P("ingame-" + lastPlayed)) : null } catch { } const n2g = {}, nk2 = v => String(v || "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z]/g, ""); for (const [g, nm] of Object.entries(PLN)) (n2g[nk2(nm)] = n2g[nk2(nm)] || []).push(g);
    const IG = await inGame(lastPlayed, pv, eg, log, n2g, PBPIG); if (IG) await put(P("ingame-" + lastPlayed), IG) } catch (e) { log("nfl: in-game injuries: " + e.message) }
  /* QB short yardage and 4th-down tries (syAdd, Oct 31) for last season too, without rebuilding it or bumping NFL_DONE_V: a finished season this
     run kept gets qsy and t4 added onto its published pbp pack — every other field exactly as read back, checked before writing, and a pack
     that already has either field is left alone — once (DONE.sy[season] = SY_V). A season this run rebuilt already carries them.
     Oct 31, 2:08 pm (the owner: "yes"): first scores, drives and QB → receiver pairs (gmAdd: fsc, drv, duo) the same way, once (DONE.gm[season] =
     GM_V), in the same read and write as qsy/t4 when both are due — one pack read, every field already in it checked, one write.
     Oct 31, 4:14 pm (the owner: "yes" to situation tags worded as share, and to depth and yards after the catch on "With each QB"): GM_V 2 = the pairs
     carry air yards and YAC (ay, yac). A kept season whose pack has the 5-column pairs gets the 7-column ones in their place only when every
     pair and its first five numbers come out the same (duoSame5) — the two columns are the only change; and targets by situation (tsAdd:
     tsit) are added the same way, once (DONE.ts[season] = TS_V). */
  const SY_V = 1, GM_V = 2, TS_V = 1, CS_V = 1, BT_V = 1; DONE.sy = DONE.sy || {}; DONE.gm = DONE.gm || {}; DONE.ts = DONE.ts || {}; DONE.cs = DONE.cs || {}; DONE.bt = DONE.bt || {}; for (const s of seasons) if (up[P("pbp-" + s)]) { DONE.bt[s] = BT_V; DONE.sy[s] = SY_V; DONE.gm[s] = GM_V; DONE.ts[s] = TS_V; DONE.cs[s] = CS_V }
  if (!startsOnly && getPack) for (const s of [lastPlayed - 1]) { const wantSy = DONE.sy[s] !== SY_V, wantGm = DONE.gm[s] !== GM_V, wantTs = DONE.ts[s] !== TS_V, wantCs = DONE.cs[s] !== CS_V, wantBt = DONE.bt[s] !== BT_V; if (s < FIRST || seasons.includes(s) || (!wantSy && !wantGm && !wantTs && !wantCs && !wantBt)) continue;
    try { const n = P("pbp-" + s), B0 = await getPack(n); if (!B0 || !B0.rush || !B0.pass) { log(`nfl: ${n} not read — ${[wantSy && "QB short yardage", wantGm && "drives / first scores / pairs", wantTs && "targets by situation"].filter(Boolean).join(", ")} not added`); continue }
      const keys0 = Object.keys(B0), sig0 = Object.fromEntries(keys0.map(k => [k, JSON.stringify(B0[k])])), bf = syBrief(B0), gf = gmBrief(B0), tf = tsBrief(B0), add = [], swap = [];
      if (wantSy) { if (B0.qsy || B0.t4) { log(`nfl: ${n} already has qsy/t4 — left as it is`); DONE.sy[s] = SY_V }
        else { const X = await syOnly(s, log, POS);
          if (!X || !Object.keys(X.qsy.p).length || !Object.keys(X.t4.t).length) log(`nfl: ${s} QB short yardage came out empty — not added`); else { B0.qsy = X.qsy; B0.t4 = X.t4; add.push("sy") } } }
      if (wantGm) { const has7 = B0.duo && (B0.duo.cols || []).includes("ay");
        if (has7) { log(`nfl: ${n} already has the pairs with air yards and YAC — left as it is`); DONE.gm[s] = GM_V }
        else if (B0.fsc && B0.drv && B0.duo) { const X = await gmOnly(s, log);
          if (!X || !duoSame5(B0.duo, X.duo)) log(`nfl: ${s} pairs came out different from the pack's (targets, catches, yards, TD, INT) — air yards and YAC not added`);
          else { B0.duo = X.duo; swap.push("duo"); add.push("gm2") } }
        else if (B0.fsc || B0.drv || B0.duo) { log(`nfl: ${n} has only part of fsc/drv/duo — left as it is`); DONE.gm[s] = GM_V }
        else { const X = await gmOnly(s, log);
          if (!X || Object.keys(X.fsc.g).length < 200 || Object.keys(X.drv.g).length < 200 || !Object.keys(X.duo.reg).length) log(`nfl: ${s} drives / first scores / pairs came out short — not added`); else { B0.fsc = X.fsc; B0.drv = X.drv; B0.duo = X.duo; add.push("gm") } } }
      if (wantTs) { if (B0.tsit) { log(`nfl: ${n} already has tsit — left as it is`); DONE.ts[s] = TS_V }
        else { const X = await tsOnly(s, log);
          if (!X || Object.keys(X.tsit.t).length < 32) log(`nfl: ${s} targets by situation came out short — not added`); else { B0.tsit = X.tsit; add.push("ts") } } }
      if (wantCs) { if (B0.csit) { log(`nfl: ${n} already has csit — left as it is`); DONE.cs[s] = CS_V }
        else { const X = await csOnly(s, log);
          if (!X || Object.keys(X.csit.t).length < 32) log(`nfl: ${s} carries by situation came out short — not added`); else { B0.csit = X.csit; add.push("cs") } } }
      if (wantBt) { if (B0.bet) { log(`nfl: ${n} already has bet — left as it is`); DONE.bt[s] = BT_V }
        else { const X = await btOnly(s, log);
          if (!X || Object.keys(X.bet.g).length < 250) log(`nfl: ${s} per-game betting fields came out short — not added`); else { B0.bet = X.bet; add.push("bt") } } }
      if (!add.length) continue;
      const changed = keys0.filter(k => !swap.includes(k) && JSON.stringify(B0[k]) !== sig0[k]); if (changed.length) { log(`nfl: ${n}: existing fields would change (${changed.join(", ")}) — not written`); continue }
      await put(n, B0); if (up[n]) { const sz = `size ${kb(n)} → ${(up[n] / 1024).toFixed(0)} KB`;
        if (add.includes("sy")) { DONE.sy[s] = SY_V; SYB.push(`${s} (kept season, ${keys0.length} existing fields carried as read, 2 added): ${bf} → ${syBrief(B0)} · ${sz}`) }
        if (add.includes("gm")) { DONE.gm[s] = GM_V; GMB.push(`${s} (kept season, ${keys0.length} existing fields carried as read, 3 added): ${gf} → ${gmBrief(B0)} · ${sz}`) }
        if (add.includes("gm2")) { DONE.gm[s] = GM_V; GMB.push(`${s} (kept season, pairs given air yards and YAC — every pair's first five numbers the same as before): ${gf} → ${gmBrief(B0)} · ${sz}`) }
        if (add.includes("bt")) { DONE.bt[s] = BT_V; log(`nfl: ${s} per-game betting fields added (kept season, once) · ${sz}`) }
        if (add.includes("cs")) { DONE.cs[s] = CS_V; log(`nfl: ${s} carries by situation added (kept season, once) · ${sz}`) }
        if (add.includes("ts")) { DONE.ts[s] = TS_V; TSB.push(`${s} (kept season, added once): ${tf} → ${tsBrief(B0)} · ${sz}`) } } }
    catch (e) { log(`nfl: ${s} play-by-play additions: ${e.message}`) } }
  /* "When he's out" (woBuild, Oct 31, 4:12 pm): this season every run, last season once (DONE.wo[season] = WO_V) — a pack of its own, so
     nothing already built is touched. Seasons before 2019 have no game-day inactives in the weekly rosters, so they're never built here. */
  const WO_V = 1; DONE.wo = DONE.wo || {};
  if (!startsOnly) for (const s of [lastPlayed - 1, lastPlayed]) { if (s < 2019 || (s !== lastPlayed && DONE.wo[s] === WO_V)) continue;
    try { const n = P("wo-" + s); let w0 = null; try { w0 = getPack && s === lastPlayed ? await getPack(n) : null } catch { } const X = await woBuild(s, log);
      if (!X || Object.keys(X.t).length < 32) { log(`nfl: ${s} when-he's-out came out short (${X ? Object.keys(X.t).length : 0} teams) — not written`); continue }
      await put(n, X); if (up[n]) { DONE.wo[s] = WO_V; TSB.push(`${n}: ${woBrief(w0)} → ${woBrief(X)} · ${kb(n)} → ${(up[n] / 1024).toFixed(0)} KB`) } }
    catch (e) { log(`nfl: ${s} when-he's-out: ${e.message}`) } }
  /* backfill (Dec 3 — WR killer and sack defense joined the styles): older seasons on file whose styles predate them are read again, a few a
     run, newest first, so the year-to-year test has their history; only the hunt pack changes */
  /* the seasons this run read, over the ones the last run kept; the page takes every other season from /data/nfl-ifkicked.json */
  if (Object.keys(IFK).length) { let k0 = null; try { k0 = getPack ? (await getPack(P("ifkicked"))) || (await getPack(`p${Y - 1}_nfl-ifkicked`)) : null } catch { }
    const s1 = { ...((k0 && k0.s) || {}), ...IFK }; await put(P("ifkicked"), { v: 1, cols: IFK_COLS, s: s1 }); log(`nfl: if he'd kicked it: ${Object.entries(s1).map(([y, L]) => `${y} ${L.length}`).join(", ")}`) }
  if (HUNT_ON && !all && HUNT0 && HUNT0.s) { const old = Object.keys(HUNT0.s).filter(s => !HUNTB[s] && HUNT0.s[s] && HUNT0.s[s].dt && (Object.values(HUNT0.s[s].dt)[0] || []).length < 3 * HUNT_DT.length).sort((a, b) => b - a).slice(0, 4);
    for (const s of old) { try { HUNTB[s] = await huntSeason(+s, log, POS); log(`nfl: hunt ${s} read again for the new styles`) } catch (e) { log(`nfl: hunt ${s}: ${e.message}`) } } }
  let HUNTH = null;
  if (HUNT_ON && Object.keys(HUNTB).some(s => HUNTB[s])) try { let SRC0 = null; try { SRC0 = getPack ? (await getPack(P("huntsrc"))) || (await getPack(`p${Y - 1}_nfl-huntsrc`)) : null } catch { }
    const bi = PLAYER_COLS.indexOf("born") - 1, ri = PLAYER_COLS.indexOf("rookie") - 1, born = {}, rook = {}; for (const id in PLP) { const r = PLP[id]; if (r[bi]) born[id] = r[bi]; if (r[ri] != null) rook[id] = r[ri] }
    const H = huntMerge(HUNT0, HUNTB, lastPlayed, POS, SRC0, { born, rook }), n = P("hunt");
    const brief = X => { if (!X || !X.s) return "[none]"; const ss = Object.keys(X.s), q = (X.s[lastPlayed] || {}).qbk || {}, top = Object.entries(q).sort((a, b) => a[1][0] - b[1][0]).slice(0, 3).map(([t, x]) => `${t} ${(x[0] / 1000).toFixed(3)} (${x[1]} QB-games)`).join(", ");
      return `[${ss.length} seasons${ss.length ? ` ${ss[0]}–${ss[ss.length - 1]}` : ""} · ${lastPlayed}: ${Object.keys(q).length} defenses, QBs furthest below their norm: ${top || "—"} · movers ${Object.values(X.mv || {}).reduce((a, L) => a + L.length, 0)} (${lastPlayed}: ${((X.mv || {})[lastPlayed] || []).length})]` };
    if (Object.keys((H.s[lastPlayed] || {}).te || {}).length < 32) log(`nfl: ${n}: ${lastPlayed} has targets for ${Object.keys((H.s[lastPlayed] || {}).te || {}).length} teams — not written`);
    else { await put(P("huntsrc"), H.SRC); await put(n, H); HUNTH = H; if (up[n]) TSB.push(`${n} (pattern hunt 1: QB killer, TE lean, vacated targets): ${brief(HUNT0)} → ${brief(H)} · ${kb(n)} → ${(up[n] / 1024).toFixed(0)} KB`) } }
    catch (e) { log(`nfl: hunt: ${e.message}`) }
  if (HUNTH && HUNTB[Y] && HUNTB[Y].gm && LOGS[Y]) try { const d = huntGames(HUNTB[Y].gm, LOGS[Y].p), n = Object.keys(d).length; if (n < 32 && lastPlayed < Y) throw new Error("no season yet"); await put(P("huntg"), { v: 1, s: Y, cols: HUNTG_COLS, d }); log(`nfl: the games behind the tags: ${n} defenses`) } catch (e) { log(`nfl: the games behind the tags: ${e.message}`) }   /* DC-1 */
  /* DC-2 (Dec 23): the day each defense tag starts, saved from now on (job/tagdays.mjs) */
  if (HUNTH && HUNTB[Y] && Y === lastPlayed && getPack) try { const n = P("tagdays"), T0 = await getPack(n).catch(() => null), IX = getIndex ? await getIndex().catch(() => null) : null;
    if (!T0 && !(IX && !(n in IX))) throw new Error("the last file couldn't be read, so nothing is saved over it");   /* only a season with no file yet starts a new one */
    const gc = k => GAME_COLS.indexOf(k), GO = G.g.map(r => Object.fromEntries(["season", "type", "week", "home", "away", "homeScore", "homeCoach", "awayCoach"].map(k => [k, r[gc(k)]])));
    const R = tagDays(T0, nflTags(HUNTH, GO, Y), etDay(), (HUNTH.s[Y] || {}).dtw || null); if (!R) throw new Error(`${Y} isn't all there yet`);
    await put(n, R.pack); log(`nfl: tag days${T0 ? "" : " (first save)"}: ${R.log.kept} still on · started: ${R.log.on.join(", ") || "none"} · ended: ${R.log.off.join(", ") || "none"}`) } catch (e) { log(`nfl: tag days not saved: ${e.message}`) }
  if (GMB.length) log(`::notice title=NFL drives, first scores, QB-receiver pairs::${GMB.join(" | ").slice(0, 3800)}`);
  if (SYB.length) log(`::notice title=NFL QB short yardage and 4th downs::${SYB.join(" | ").slice(0, 3800)}`);
  if (TSB.length) log(`::notice title=NFL targets by situation and when he's out::${TSB.join(" | ").slice(0, 3800)}`);
  for (const s of seasons) if (s < lastPlayed && LOGS[s]) DONE.s[s] = NFL_DONE_V; await put(P("done"), DONE);
  /* dynasty inputs (Oct 20, job/dyn.mjs): each player's last 18 league weeks and the windows before, for the page's dynasty model */
  if (!startsOnly) try { const DY = await dynFeatures({ G, PLp: PLP, log, logsOf: async s => LOGS[s] || (getPack ? await getPack(P("logs-" + s)).catch(() => null) : null) });
    if (DY && Object.keys(DY.p).length >= 300) await put(P("dyn"), DY); else log("nfl: dyn: too few players, not written") } catch (e) { log("nfl: dyn: " + e.message) }
  /* kickers and punters by season (this run's seasons over the last run's) */
  if (Object.keys(KICK).length) { let KX = null; try { KX = getPack ? (await getPack(P("kick"))) || (await getPack(`p${Y - 1}_nfl-kick`)) : null } catch { }
    if (!KX || !KX.s) KX = { s: {} };
    /* each kicker's kicks in order (ks, Oct 31, 2:08 pm — the owner: "yes"): a rebuilt season carries them from kicking(); last season, kept, gets
       them added onto its line once — every other field in it as read back, checked before writing (no rebuild, no NFL_DONE_V bump). Each
       season's tries are checked against its own season lines (K: fgA, xpA) in the run's annotation. */
    const ksBrief = (x, s) => { if (!x) return `${s}: no season`; if (!x.ks) return `${s}: ks not there`; const ki = { fgA: K_COLS.indexOf("fgA"), xpA: K_COLS.indexOf("xpA") }; let off = 0, n = 0, f = 0;
      for (const id in x.K || {}) { const L = x.ks.reg[id] || [], F = L.filter(r => r[3] === "F" && r[4] != null).length, X = L.filter(r => r[3] === "X").length; n++; if (F !== x.K[id][ki.fgA] || X !== x.K[id][ki.xpA]) off++ }
      for (const id in x.ks.reg) f += x.ks.reg[id].length;
      return `${s}: ${Object.keys(x.ks.reg).length} kickers, ${f} tries (${Object.values(x.ks.post).reduce((a, L) => a + L.length, 0)} in the playoffs) · against the season lines (FG and XP tries): ${n - off} of ${n} kickers equal` };
    const KSB = []; for (const s in KICK) KSB.push(`${s} (rebuilt): ${ksBrief(KX.s[s], s)} → ${ksBrief(KICK[s], s)}`);
    for (const s in KICK) KX.s[s] = KICK[s];
    if (!startsOnly) for (const s of [lastPlayed - 1]) { const x = KX.s[s]; if (s < FIRST || KICK[s] || !x || !x.K || x.ks) continue;
      try { const sig0 = JSON.stringify(x), bf = ksBrief(x, s), X = await ksOnly(s, log); if (!X || Object.keys(X.reg).length < 20) { log(`nfl: ${s} kicks in order came out short — not added`); continue }
        x.ks = X; const { ks, ...rest } = x; if (JSON.stringify(rest) !== sig0) { delete x.ks; log(`nfl: kick ${s}: existing fields would change — not added`); continue }
        KSB.push(`${s} (kept season, added once): ${bf} → ${ksBrief(x, s)}`) } catch (e) { log(`nfl: ${s} kicks in order: ${e.message}`) } }
    KX.kCols = K_COLS; KX.pCols = P_COLS; KX.dstCols = DST_COLS; KX.kgCols = KG_COLS; KX.who = KP; KX.whoCols = ["name", "pos", "born", "college", "last", "team"]; await put(P("kick"), KX);
    /* this season and last only (Nov 10 — the engine rebuild, the owner 11:41 am: "keeping all the same data just structuring in a way that benefits
       everyone"): the pages that only ever read those two seasons (ratings, team profiles, fantasy, the weekly projections, who's active) read
       this instead of all 28 (19 MB in a phone's memory). The same objects, copied as they are; the full pack stays for careers. */
    { const now = { kCols: KX.kCols, pCols: KX.pCols, dstCols: KX.dstCols, kgCols: KX.kgCols, who: KX.who, whoCols: KX.whoCols, s: {} }; for (const s of [Y - 1, Y]) if (KX.s[s]) now.s[s] = KX.s[s];
      if (Object.keys(now.s).length) await put(P("kick-now"), now) }
    if (KSB.length) log(`::notice title=NFL kicks in order::${KSB.join(" | ").slice(0, 3000)} · kick pack ${kb(P("kick"))} → ${((up[P("kick")] || 0) / 1024).toFixed(0)} KB`) }
  /* the "Now" ranking's last 16 games (l16Pack, Nov 10): made from the logs packs as they stand after this run, with their shas */
  if (!startsOnly) try { const ixAll = { ...prevIx, ...index }, nameOf = part => { let best = null; for (const k in ixAll) { const m = /^p(\d{4})_nfl-(.+)$/.exec(k); if (m && m[2] === part && (best == null || +m[1] > best)) best = +m[1] } return best == null ? null : `p${best}_nfl-${part}` };
    const SS = [Y - 2, Y - 1, Y].filter(s => nameOf(`logs-${s}`)), src = {}; for (const s of SS) src[s] = ixAll[nameOf(`logs-${s}`)].sha;
    const Q = await l16Pack({ SS, src, logsOf: async s => LOGS[s] || (getPack ? await getPack(nameOf(`logs-${s}`)).catch(() => null) : null) });
    if (Object.keys(Q.p).length >= 200) await put(P("l16"), Q); else log(`nfl: l16: only ${Object.keys(Q.p).length} players — not written`) } catch (e) { log("nfl: l16: " + e.message) }
  /* a number in any other season (Dec 25, job/anyseason.mjs): every finished season's lists behind This Season at a Glance; only the seasons whose game logs changed are read */
  if (!startsOnly && getPack) try { const ixAll = { ...prevIx, ...index }, nm = s => ixAll[P("logs-" + s)] ? P("logs-" + s) : ixAll[`p${Y - 1}_nfl-logs-${s}`] ? `p${Y - 1}_nfl-logs-${s}` : null; let pv = null; try { pv = (await getPack(P("anyszn"))) || (await getPack(`p${Y - 1}_nfl-anyszn`)) } catch { }
    const SS = []; for (let s = FIRST; s < Y; s++) if (nm(s)) SS.push(s);
    const R = await anySeason({ prev: pv, seasons: SS, shaOf: s => (ixAll[nm(s)] || {}).sha, logsOf: async s => LOGS[s] || await getPack(nm(s)).catch(() => null), posOf: i => POS[i] });
    if (R) { await put(P("anyszn"), R.out); log(`nfl: any season: ${R.did.length} counted (${R.did[0]}–${R.did[R.did.length - 1]}), ${Object.keys(R.out.s).length} on file, ${((up[P("anyszn")] || 0) / 1024).toFixed(0)} KB`) } else if (pv && !index[P("anyszn")] && !(prevIx[P("anyszn")])) await put(P("anyszn"), pv); else log("nfl: any season: nothing changed") } catch (e) { log("nfl: any season: " + e.message) }
  /* starts by season (this run's seasons over the last run's) and every GM's draft classes, graded */
  { let ST = null; try { ST = getPack ? (await getPack(P("starts"))) || (await getPack(`p${Y - 1}_nfl-starts`)) : null } catch { }
    if (!ST || !ST.s) ST = { s: {}, g: {} };
    ST.h = ST.h || {}; for (const s in STN) { ST.s[s] = STN[s].n; ST.g[s] = STN[s].games; if (STN[s].h && Object.keys(STN[s].h).length) ST.h[s] = STN[s].h }
    ST.cols = "s[season][gsis] = regular-season games listed first at his spot on the depth chart; g[season] = games a team played; h[season][gsis] = games he missed hurt (IR/PUP/NFI, or Out/Doubtful) and didn't start";
    if (Object.keys(STN).length) await put(P("starts"), ST);
    const inProg = G.g.some(g => g[1] === lastPlayed && g[2] === "REG" && g[7] == null), lastDone = inProg ? lastPlayed - 1 : lastPlayed;
    const missing = []; for (let s = 2001; s <= lastPlayed; s++) if (!ST.s[s]) missing.push(s);
    if (missing.length) log(`nfl: draft grades wait for starts in ${missing.join(", ")} (run mode nfldraft once)`);
    else await put(P("draft"), draftGrades(DRAFTED, ST, lastDone, lastPlayed)) }
  if (startsOnly) { await api("PUT", "/api/pack-index", { body: index }); const mb = Object.values(up).reduce((a, b) => a + b, 0) / 1048576; return { packs: Object.keys(up).length, mb, seasons: [2001, lastPlayed], held, minutes: (Date.now() - t0) / 6e4 } }
  /* rain/snow by game: this run's seasons over the last run's */
  { let pw = null; try { pw = getPack ? (await getPack(P("precip"))) || (await getPack(`p${Y - 1}_nfl-precip`)) : null } catch { }
    await put(P("precip"), { cols: "0 clear · 1 rain · 2 snow", g: { ...((pw && pw.g) || {}), ...WXP } }) }
  /* the defense table covers every season with logs on file this run (and keeps older ones from the last run) */
  let prev = null; try { const r = getPack ? (await getPack(P("teams"))) || (await getPack(`p${Y - 1}_nfl-teams`)) : null; prev = r && r.s ? r : null } catch { }
  /* a kept season that is short a team that played (audit #3) is worked out again from its own kept logs, once */
  if (prev && getPack) for (const s in prev.s) { if (LOGS[s]) continue; const n = new Set(G.g.filter(g => g[1] === +s && g[2] === "REG" && g[7] != null).flatMap(g => [NOWTM(g[6]), NOWTM(g[8])])).size; if (Object.keys(prev.s[s]).length >= n) continue;
    try { const L = (await getPack(P("logs-" + s))) || (await getPack(`p${Y - 1}_nfl-logs-${s}`)), x = L && L.p ? teamsFrom(G, { [s]: L }).s[s] : null; if (x && Object.keys(x).length === n) { log(`nfl: defense table ${s}: ${Object.keys(prev.s[s]).length} → ${n} teams`); prev.s[s] = x } else log(`nfl: defense table ${s}: still ${Object.keys(prev.s[s]).length} of ${n} teams`) } catch (e) { log(`nfl: defense table ${s}: ${e.message}`) } }
  /* sack yards off, the league's way: this season and every one this run read, and once each for the older ones (net marks them). A file that can't be read keeps the last run's season */
  const TW = {}; for (const s of new Set([...Object.keys(LOGS), ...Object.keys((prev && prev.s) || {})])) { if (!LOGS[s] && prev && prev.net && prev.net[s]) continue; const w = await teamWeek(+s, log).catch(() => null); if (w) TW[s] = w }
  const TT = teamsFrom(G, LOGS, TW); if (prev) { const pn = prev.net || {}; for (const s in TT.s) if (!TT.net[s] && pn[s] && prev.s[s]) { TT.s[s] = prev.s[s]; TT.net[s] = 1 } TT.s = { ...prev.s, ...TT.s }; TT.net = { ...pn, ...TT.net } }
  { const c = TT.s[lastPlayed] || {}, p = ((prev || {}).s || {})[lastPlayed] || {}; log(`nfl: pass defense, sack yards off in ${Object.keys(TT.net).length} of ${Object.keys(TT.s).length} seasons · ${lastPlayed}: ${Object.keys(c).filter(t => p[t] && p[t][1] !== c[t][1]).length} pass ranks and ${Object.keys(c).filter(t => p[t] && p[t][3] !== c[t][3]).length} rush ranks moved from the last run`) }
  await put(P("teams"), TT);
  try { let d0 = null; try { d0 = getPack ? await getPack(P("depth")) : null } catch { } const DPK = await depth(Y, log); await put(P("depth"), DPK);
    const pl1 = jnAfter, cur = Object.entries(PLP).filter(([, r]) => r[11] >= Y - 1), curJ = cur.filter(([, r]) => r[16] != null).length;
    log(`::notice title=NFL jersey and specialists::players pack: jersey ${JN0[0]} → ${pl1[0]} of ${JN0[1]} → ${pl1[1]} players (played ${Y - 1}+: ${curJ} of ${cur.length}) · defenders pack: jersey ${JN0[2]} → ${pl1[2]} of ${JN0[3]} → ${pl1[3]} · depth pack: teams with a long snapper ${spN(d0, "LS")} → ${spN(DPK, "LS")}, with a holder ${spN(d0, "H")} → ${spN(DPK, "H")}, jerseys ${Object.keys((d0 && d0.jersey) || {}).length} → ${Object.keys(DPK.jersey || {}).length} · teams with a named QB ${Object.values((d0 && d0.teams) || {}).filter(t => t.QB && t.QB.length).length} → ${Object.values(DPK.teams || {}).filter(t => t.QB && t.QB.length).length} · sizes players ${kb(P("players"))} → ${((up[P("players")] || 0) / 1024).toFixed(0)} KB, dplayers ${kb(P("dplayers"))} → ${((up[P("dplayers")] || 0) / 1024).toFixed(0)} KB, depth ${kb(P("depth"))} → ${((up[P("depth")] || 0) / 1024).toFixed(0)} KB${held.length ? " · held: " + held.join(", ") : ""}`) } catch (e) { log("nfl: depth charts: " + e.message) }
  /* what each team is known for, this season so far (Dec 23, job/teamtags.mjs) */
  if (TAGG) try { const K = tagPack(TAGG, "nfl", Y); if (Object.keys(K.t).length !== 32) throw new Error(`${Object.keys(K.t).length} teams`); try { K.p = ptagPack(PTAGG || {}, POS) } catch (e) { log(`nfl: player tags not worked out: ${e.message}`) } try { K.tw = tagWeek(TAGG, Y, weekDone(G.g, Y)); if (K.tw) log(`nfl: tag watch, week ${K.tw.wk}: ${K.tw.up.length} earned, ${K.tw.dn.length} lost`) } catch (e) { log(`nfl: tag watch: ${e.message}`) } await put(P("tags"), K); if (K.p) log(`nfl: player tags: ${["scr", "sk", "th", "st", "yc"].map(k => k + " " + Object.entries(K.p.m).filter(([, x]) => x[k]).sort((a, b) => a[1][k].at(-1) - b[1][k].at(-1)).map(([i]) => PLN[i] || i).join(", ")).join(" · ")}`); const s = k => Object.entries(K.t).filter(([, x]) => x[k] && x[k][2] <= K.top).sort((a, b) => a[1][k][2] - b[1][k][2]).map(([t]) => t).join(", "); log(`nfl: team tags: hard to sack ${s("sk")} · goes for it ${s("go")} · red zone wall ${s("rz")}`) } catch (e) { log(`nfl: team tags not saved: ${e.message}`) }
  /* the better keys and the top corners who are out, saved before each kickoff (Dec 23, job/nflkeys.mjs). Nothing on the page reads them yet */
  if (!startsOnly && getPack) { const ci = Object.fromEntries(GAME_COLS.map((c, i) => [c, i])), SCH = G.g.filter(r => r[ci.season] === Y).map(r => ({ id: r[ci.id], season: Y, type: r[ci.type], week: r[ci.week], home: r[ci.home], away: r[ci.away], ko: koMs(r[ci.date], r[ci.time]), done: r[ci.homeScore] != null }));
    const IX = getIndex ? await getIndex().catch(() => null) : null, last0 = async n => { const x = await getPack(n).catch(() => null); if (!(x && x.g) && !(IX && !(n in IX))) throw new Error("the last file couldn't be read, so nothing is saved over it"); return x && x.g ? x : null };
    let RU = null; try { RU = keyRules(await api("GET", "/api/job/nflkeys")) } catch (e) { log(`nfl: better keys and top corners not saved: the private rules couldn't be read (${e.message})`) }
    if (RU) try { const n = P("keys"), K0 = await last0(n); if (!KEYG && SCH.some(g => g.done && g.type === "REG")) throw new Error(`no ${Y} plays in this run`);
      let last = K0 && K0.s === Y ? K0.last : null; if (!last) { const t = await get0(`pbp/play_by_play_${Y - 1}.csv.gz`, log), A = {}; if (!t) throw new Error(`no ${Y - 1} plays`); rows(t, KEY_COLS, o => keyAdd(A, o, POS)); last = keySum(Object.values(A)) }
      const R = keyPack(RU, K0, Y, KEYG || [], last, SCH); await put(n, R.pack); log(`nfl: better keys${K0 ? "" : " (first save)"}: ${R.log.open} games to come, ${R.log.keys} keys · ${R.log.graded} games marked`) } catch (e) { log(`nfl: better keys not saved: ${e.message}`) }
    if (RU) try { const n = P("topcb"), C0 = await last0(n), ST = {}, RO = {}, FIN = new Set(), FP = await getPack(P("fproj")).catch(() => null); if (!DNOW) throw new Error(`no ${Y} defenders' game logs in this run`);
      rows(await get0(`injuries/injuries_${Y}.csv`, log), ["gsis_id", "week", "report_status", "team"], o => { if (/^(Out|Doubtful|Questionable)$/.test(o.report_status || "")) FIN.add(+o.week + "|" + o.team); if (o.gsis_id && !(ST[o.gsis_id] && ST[o.gsis_id][0] > +o.week)) ST[o.gsis_id] = [+o.week, o.report_status || ""] });
      rows(await get(`weekly_rosters/roster_weekly_${Y}.csv`, log), ["gsis_id", "week", "status", "team"], o => { if (o.gsis_id && !(RO[o.gsis_id] && RO[o.gsis_id][0] > +o.week)) RO[o.gsis_id] = [+o.week, o.status, o.team] }); if (!Object.keys(RO).length || !Object.keys(ST).length) throw new Error("no rosters or no injury report in this run");
      const R = cbPack(RU, C0, Y, DNOW, DNM, ST, RO, FP, SCH, FIN); await put(n, R.pack); log(`nfl: top corners${C0 ? "" : " (first save)"}: ${R.log.games} games to come · out: ${R.log.out.join(", ") || "none"}`) } catch (e) { log(`nfl: top corners not saved: ${e.message}`) } }
  try { const WO = await weeklyOut(Y, log); if (WO && Object.keys(WO.w).length) await put(P("wkout"), WO) } catch (e) { log("nfl: weekly out: " + e.message) }
  try { let prev = null; try { prev = getPack ? await getPack(P("refs")) : null } catch { } const RF = await refsPack(Y, log, prev); if (RF && RF.g && RF.g.length > 1000) await put(P("refs"), RF) } catch (e) { log("nfl: refs: " + e.message) }
  try { const FA = await freeAgents(Y, DRAFTED, log, ESPN); if (FA && FA.p.length >= 200) await put(P("fa"), FA) } catch (e) { log("nfl: free agents: " + e.message) }
  /* who owns each of the next three drafts' picks, from the trades in ESPN's transaction feed (Oct 1) */
  let ex = null, base = null; try { const r = await api("GET", "/api/job/condeals?base=1"); ex = r && r.deals || null; base = r && r.base || null } catch (e) { log("nfl: contracts: site deals not read (" + e.message + ")") }
  let PPK = null; try { const PP = await pickPack(Y, log, getPack ? { get: () => getPack(P("txcache")), put: v => put(P("txcache"), v) } : null, y => get0(`weekly_rosters/roster_weekly_${y}.csv`, log), { ...(base || {}), ...(ex || {}) }); if (PP) { PPK = PP;
    /* Dec 22: what this run changed in the trades and in who owns which pick, so a new wording or a dropped trade shows in the log */
    try { const O = getPack ? await getPack(P("picks")) : null; if (O && O.trades && O.own) { const k = r => [r[0].slice(0, 7), ...[r[1], r[2]].sort(), ...[...r[3], ...r[4]].filter(z => /^[A-Z]/.test(z)).map(z => z.split(" ").pop()).sort()].join(" "), had = new Set(O.trades.map(k)), now = new Set(PP.trades.map(k)), add = PP.trades.filter(r => r[0] >= `${Y}-03-01` && !had.has(k(r))), gone = O.trades.filter(r => r[0] >= `${Y}-03-01` && !now.has(k(r)));
      const who = Q => { const m = {}; for (const t in Q) for (const q of Q[t]) m[q.join(" ")] = t; return m }, a = who(O.own), b = who(PP.own), mv = Object.keys(b).filter(q => a[q] && a[q] !== b[q]);
      log(`nfl picks: trades on file ${O.trades.length} → ${PP.trades.length}; new this league year: ${add.map(r => `${r[0]} ${r[1]}–${r[2]} (${[...r[3], ...r[4]].filter(z => /^[A-Z]/.test(z)).join(", ")})`).join("; ") || "none"}; worded another way or gone: ${gone.map(k).join("; ") || "none"}`);
      log(`nfl picks: picks with a new owner: ${mv.map(q => `${q} ${a[q]}→${b[q]}`).join(", ") || "none"}`) } } catch (e) { log("nfl picks: before and after not read (" + e.message + ")") }
    await put(P("picks"), PP) } } catch (e) { log("nfl: picks: " + e.message) }
  /* Super Bowl rings (Dec 23, job/nflrings.mjs): the finished seasons from the file, any since from the last pack, and a new one once its game is over */
  if (!startsOnly) try { const { readFileSync } = await import("node:fs"), K = JSON.parse(readFileSync(new URL("./nfl-rings.json", import.meta.url), "utf8")), old = getPack ? (await getPack(P("rings")).catch(() => null)) || (await getPack(`p${Y - 1}_nfl-rings`).catch(() => null)) : null, s = { ...((old && old.s) || {}), ...K.s }, ci = Object.fromEntries(GAME_COLS.map((c, i) => [c, i]));
    for (let y = 2026; y <= Y; y++) { const w = ringTeam(G.g, ci, y); if (!w || (s[y] && y < Y)) continue; const rd = async f => { const a = []; rows(await get0(f, log), RING_COLS, o => a.push({ ...o })); return a }, line = []; for (const M of [LOGS[y] && LOGS[y].p, y === Y && DNOW]) for (const id in M || {}) if (M[id].some(r => r[2] === w[1] && r[3] === w[0])) line.push(id);
      const men = ringMen({ y, team: w[0], weekly: await rd(`weekly_rosters/roster_weekly_${y}.csv`), line }); if (men.length >= 45) s[y] = men; log(`nfl: rings ${y}: ${w[0]}, ${men.length} men${men.length < 45 ? ": too few, not saved" : ""}`) }
    await put(P("rings"), { v: 1, s }) } catch (e) { log("nfl: rings: " + e.message) }
  try { const CP = await contractPack(Y, log, ex, base, PPK && PPK.trades, y => get0(`weekly_rosters/roster_weekly_${y}.csv`, log)); if (CP) await put(P("contracts"), CP);
    /* raise watch (Dec 23, DF-2) */
    if (CP && !startsOnly && getPack && Y === lastPlayed) try { const men = raiseClass(CP, Y, DRAFT_RD), IDS = await raiseIds(); if (!IDS) log("nfl: raise watch: waiting for the linemen's names (the worker's next daily read)"); else if (Object.keys(men).length < 60) throw new Error(`only ${Object.keys(men).length} men on their first deals`); else {
      { const nm = new Set(Object.values(IDS)), all = Object.keys(men), un = all.filter(g => !nm.has(g)); if (un.length > .1 * all.length) throw new Error(`${un.length} of ${all.length} men without snap counts (${un.slice(0, 12).map(g => men[g].n).join(", ")}): last run's file stays`) }   /* (Dec 26) 46 of 141 had none and it went up as if all was well */
      const n = P("raisesnaps"), ix = getIndex ? await getIndex().catch(() => null) : null, prev = await getPack(n).catch(() => null); if (!prev && !(ix && !(n in ix))) throw new Error("last run's notes couldn't be read"); const dow = new Date().toLocaleDateString("en-US", { weekday: "short", timeZone: "America/New_York" });
      const R = await raiseSnaps({ prev, Y, IDS, men, readNow: ["Mon", "Tue", "Fri"].includes(dow), wait: () => new Promise(z => setTimeout(z, 250)), get: async (y, w) => { const r = await fetch(`https://api.sleeper.app/v1/stats/nfl/regular/${y}/${w}`); return r.ok ? r.json() : null } });
      const ci = Object.fromEntries(GAME_COLS.map((c, i) => [c, i])), played = {}, seenW = Math.max(0, ...Object.keys(R.notes.wk).map(Number)); for (const g of G.g) if (g[ci.season] === Y && g[ci.type] === "REG" && g[ci.homeScore] != null && g[ci.week] <= seenW) for (const t of [g[ci.home], g[ci.away]]) played[t] = (played[t] || 0) + 1;
      const RP = raisePack(men, R.S, Y, played), L = Object.values(RP.men), named = new Set(Object.values(IDS)), un = Object.keys(men).filter(g => !named.has(g)); await put(n, R.notes); await put(P("raises"), RP);
      log(`nfl: raise watch ${RP.year}: ${RP.n} men (${L.filter(m => m[2] === "OL").length} linemen), ${L.filter(m => m[4]).length} earned, $${(L.reduce((a, m) => a + m[7], 0) / 1e6).toFixed(1)} million · ${Object.keys(men).length} in the class, ${un.length} without snap counts${un.length ? " (" + un.slice(0, 12).map(g => men[g].n).join(", ") + ")" : ""} · ${R.reads} reads`) } } catch (e) { log("nfl: raise watch not saved: " + e.message) } } catch (e) { log("nfl: contracts: " + e.message) }
  await api("PUT", "/api/pack-index", { body: index });
  const mb = Object.values(up).reduce((a, b) => a + b, 0) / 1048576;
  return { packs: Object.keys(up).length, mb, seasons, held, minutes: (Date.now() - t0) / 6e4 };
}
