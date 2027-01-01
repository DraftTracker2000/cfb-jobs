/* The scheduled data job. GitHub Actions runs this (see .github/workflows/data-job.yml).

   It opens the live board in a headless browser, signed in as the data job, and asks
   the board to build its data in "builder" mode — the same code, the same math, but
   with no per-visit limits, so every season's game logs are measured completely.
   The finished pieces are uploaded to the site and published as one new version.
   Every device then downloads that version instead of building its own.

   Modes
     live     this season's stats and games (Saturdays, Thu/Fri nights, Sunday)
     weekly   this season in full + recalibrate against history (Monday/Tuesday)
     history  rebuild everything from scratch (manual — after a model change, or once a year)
     views    this season + every past season's view (manual — quicker than history)
     qb       this season + the QB profile data (splits, spread, Clutch Gene) for every team, every season any view shows (2013 on)
     coaches  the COACHES tab's data (every head coach's stops, games, lines, polls, draftees and
              their NFL careers) → pack pYYYY_coaches, plus the availability pack it uses; ~10–20 min
     nfl      the NFL side from nflverse (job/nfl.mjs): games, players, this season's and last season's logs and play-by-play, depth charts,
              plus the coordinators from Wikipedia (job/staff.mjs); a few minutes; also runs with weekly
     nflhistory  the same for every season since 1999
     nfldraft    games started by every player, every season since 2001 (depth charts), and every team's draft classes graded (pack nfl-draft); ~10 min
     honors   the bowl / playoff / conference-title file for the team History picture (p1990_honors) → packs only, a few minutes
     extras   the small college files the game-day build also makes (value per play pYYYY_ppa, Trending's numbers pYYYY_ct) → packs only, a few minutes
     nflhof   Pro Football Hall of Famers and their awards, from Wikipedia (job/nflhof.mjs) → pack p1990_nfl-hof, ~10 reads
     probe    single-feature checks in a browser (job/probes.mjs; PROBE picks them) → notices on the GitHub run, nothing written
     look     the look check only (job/look.mjs) on PAGE_PATH → notice on the run
     cdef     the college defense chart (every FBS team's defenders, from the charted plays) → packs only
     dgtest   defender draft-grade test (Lab): refits and blind-scores the grade → pYYYY_dgtest, packs only
     grtest   grade test (Lab, PAGE_PATH=/lab/): held-out draft accuracy of the lab grade vs the old one, and every player's BoardScore
              next to the live one → pYYYY_grtest, packs only
     oltest   the OL draft chance: every FBS lineman, refit and graded → pYYYY_oltest + pYYYY_olgrade, packs only (weekly, Wednesday)
     avail    NFL availability only (weekly roster status 2016 on → weeks active / injured / away), a few minutes; also runs with weekly and history
     study    pattern hunt 3 (job/study.mjs, Nov 1 — the owner 10:25 pm: study calls OK; 10:45 pm: keep everything): CFBD/CBBD pulls, every answer
              archived as study-only packs p<Y>_study-… (admin and job only); the analysis runs on the runner and prints only results;
              STUDY picks batches; stops at STUDY_FLOOR calls left (default 46,000)
     prefetch finished-season CFBD answers pulled once and kept for good as builder-cache packs (job/prefetch.mjs, Oct 30): plays 2014–25,
              games/players 2021–25, the defender-grade pulls 2011–25; always the Lab page; stops at 4,000 CFBD calls left;
              PREFETCH_DRY=1 lists what it would ask for (no browser, no CFBD call) → packs only
     pbpfill  past seasons' college play-by-play packs (p<Y>_pbp) get the fields this season's builds add (first scores, drives, QB→receiver
              pairs, kicks), added onto the pack and nothing else changed, plus a study-only red-zone pack p<Y>_study-rzt (job/pbpfill.mjs, Nov 1);
              first, every season's CFBD plays, drives and game context kept whole as study packs p<Y>_study-cfb-pbp-* (job/cfbarchive.mjs);
              always the Lab page; PBPFILL_SEASONS picks the seasons (default 2014 on); PREFETCH_DRY=1 (the dry box) lists seasons, pack
              sizes and CFBD calls, no browser and no CFBD call → packs only

   Needs:  SITE_URL   e.g. https://yourdomain.com
           JOB_TOKEN  from the admin page (Data & updates → Job token)

   How the board and this job talk (the board side is added at the crossover —
   see docs/HOW-THIS-SITE-WORKS.md, "Builder mode"):
     page URL        /?builder=<mode>
     before build    window.__BUILDER_SEED(files)       ← the live version's files, so
                                                          history isn't fetched again
     while running   window.__BUILDER = { stage, progress }
     when finished   window.__BUILDER = { done:true, files:{name:data}, coverage:{year:0..1},
                                          finishedThrough, note }
     on failure      window.__BUILDER = { error:"…" }                                          */

import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import * as MIXW from "./mixw.mjs";
import { refreshRefs } from "./refs.mjs";
import { buildAvailability, uploadAvailability } from "./avail.mjs";
import { buildInjHist, uploadInjHist } from "./injhist.mjs";
import { buildInjImpact, uploadInjImpact } from "./injimpact.mjs";
import { buildCollegeAvail, uploadCollegeAvail, archiveCollegeAvail } from "./cavail.mjs";
import { buildNfl } from "./nfl.mjs";
import { buildStaff } from "./staff.mjs";
import { guardWrites } from "./impossible.mjs";

const SITE = (process.env.SITE_URL || "").replace(/\/+$/, "");
const JOB = process.env.JOB_TOKEN || "";
/* a mode not on this list used to fall through to "live" — Oct 7, a "dgtest" run published a live build from the Lab page. Unknown now fails. */
const MODES = ["cfbkeys", "colneeds", "boardsum", "release", "cavail", "look", "crawl", "probe", "extras", "honors", "live", "weekly", "history", "views", "qb", "avail", "coaches", "cdef", "nfl", "nflhistory", "nfldraft", "dgtest", "oltest", "grtest", "colgap", "cfbholes", "nflrec", "cfbrec", "style", "punt", "prefetch", "nflhof", "study", "pbpfill", "nflpick", "cfbpick", "thisday", "nflstad", "colang", "fproj", "recmap", "awhist", "nfledge", "sitemap", "mlb", "mlbnow"];
if (process.env.MODE && !MODES.includes(process.env.MODE)) { console.error("Unknown MODE " + process.env.MODE); process.exit(1) }
const MODE = process.env.MODE || "live";
const NOFRESH = ["probe", "look", "crawl", "study", "release"].includes(MODE) || /test$/.test(MODE);
const PACKS_ONLY = ["cfbkeys", "extras", "honors", "coaches", "cdef", "dgtest", "oltest", "grtest", "prefetch", "pbpfill", "nflpick", "cfbpick", "colang", "fproj", "sitemap", "mlb", "mlbnow"];   // these write packs only; the shared data version is unchanged
/* the Sunday-afternoon catch-up is a "live" run that also rebuilds this season's player files and the coaches/teams data,
   so it gets far longer than a game-day run */
const SUNDAY_CATCHUP = MODE === "live" && process.env.CATCHUP === "1";
const LIMIT_MIN = SUNDAY_CATCHUP ? 120 : { cfbkeys: 15, cavail: 10, crawl: 75, probe: 40, extras: 30, honors: 30, live: 45, weekly: 150, history: 340, views: 200, qb: 120, avail: 30, coaches: 150, cdef: 90, dgtest: 60, oltest: 90, grtest: 60, sitemap: 150, nfl: 30, nflpick: 20, cfbpick: 25, fproj: 15, colang: 20, nflstad: 15, nflhistory: 120, nfldraft: 60, colgap: 150, punt: 60, prefetch: 180, study: 300, pbpfill: 300, mlb: 60 }[MODE];
/* prefetch always runs on the Lab page: the hook it needs (window.__PREFETCH) is a Lab builder */
const PAGE = MODE === "prefetch" || MODE === "pbpfill" || MODE === "cfbpick" || MODE === "fproj" ? "/lab/" : ["/", "/lab/", "/lab/?nav2"].includes(process.env.PAGE_PATH) ? process.env.PAGE_PATH : "/";                                  // the lab page (/lab/) can be used here to try a builder before it's pushed
if (PAGE.includes("?") && MODE !== "crawl" && MODE !== "look") { console.error(`PAGE_PATH ${PAGE} (the new header) is for the look check and the crawl only`); process.exit(1) }   /* Nov 10 */
const started = Date.now();

if (!SITE || !JOB) { console.error("SITE_URL and JOB_TOKEN are required"); process.exit(1) }

async function api(method, path, { body, token = JOB, headers = {}, raw } = {}) {
  const r = await fetch(SITE + path, { method, body: raw ? body : body && JSON.stringify(body),
    headers: { Authorization: "Bearer " + token, ...(body && !raw ? { "Content-Type": "application/json" } : {}), ...headers } });
  const t = await r.text(); let j = null; try { j = JSON.parse(t) } catch { }
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${(j && j.message) || t.slice(0, 200)}`);
  return j;
}
const STAGES = {};
const stageLine = () => { const L = Object.entries(STAGES).filter(([, ms]) => ms >= 30e3).sort((a, b) => b[1] - a[1]).slice(0, 5); return L.length ? " · slowest: " + L.map(([k, ms]) => `${k} ${(ms / 60e3).toFixed(1)}m`).join(", ") : "" };
/* CollegeFootballData calls this run spent (Oct 8 audit: 23.8k of the 75k month used by the 9th, with nothing saying where they went):
   the calls-left counter read when the run signs in and again when it reports */
let CF0 = null, CFTOK = null;
let CFERR = "";
const cfbdLeft = async () => { if (!CFTOK) return null; try { const r = await fetch(SITE + "/.netlify/functions/cfbd?path=%2Finfo", { headers: { Authorization: "Bearer " + CFTOK } }); const t = await r.text(); let j = null; try { j = JSON.parse(t) } catch { } if (!(j && j.remainingCalls != null)) CFERR = `${r.status} ${t.slice(0, 120)}`; return j && j.remainingCalls != null ? +j.remainingCalls : null } catch (e) { CFERR = e.message; return null } };
/* the run signs in again before reporting (a later sign-in, like the pack-index read, ends the first session) */
const report = async (ok, message, detail) => { if (CF0 != null) { try { CFTOK = (await api("POST", "/api/job/session")).token } catch { } }
  const left = CF0 != null ? await cfbdLeft() : null, used = left != null ? CF0 - left : null;
  /* Oct 20 (weekly check: "the football runs don't log their CFBD call counts"): the same numbers as a GitHub notice, next to the
     basketball job's. CFBD and CBBD share one monthly pool (Tier 3, 75,000, resets on the 1st), so both counters fall together. */
  if (used != null) console.log(`::notice title=CFBD::${MODE} run used ${used.toLocaleString()} CFBD calls · ${left.toLocaleString()} left this month (pool shared with CBBD)`);
  return api("POST", "/api/job/report", { body: { kind: MODE, ok, message: (message + (used != null ? ` · ${used.toLocaleString()} CFBD calls during the run (${left.toLocaleString()} left this month)` : CFERR ? ` · CFBD counter: ${CFERR}` : "") + stageLine()).slice(0, 1200), detail: { ...(detail || {}), cfbd: used != null ? { used, left } : undefined, stages: Object.fromEntries(Object.entries(STAGES).map(([k, v]) => [k, Math.round(v / 1000)])) }, started } }).catch(e => console.error("report failed:", e.message)) };

async function main() {
  guardWrites();   /* BB-4 (Dec 22): no pack with an impossible number goes out, whichever file sends it (job/impossible.mjs) */
  /* MODE=mlb (Dec 22, docs/boards/baseball.md): baseball's tables, parks and hands from Retrosheet's yearly release (job/mlb.mjs). By hand, once a
     year; "dry" builds and checks and writes nothing. No page, no paid API; its packs are the admin's and the job's only. */
  if (MODE === "mlb") { const dry = process.env.PREFETCH_DRY === "1", { runMlb } = await import("./mlb.mjs");
    try { await runMlb({ site: SITE, jobToken: JOB, dry }) } catch (e) { const m = String(e && e.message || e).slice(0, 600); console.log("::warning title=mlb failed::" + m.replace(/[\r\n]+/g, " ")); throw new Error("baseball tables: " + m) }   /* thrown, not reported here: main()'s catch reports it, and both was two alerts (Jan 1) */
    await report(true, "baseball tables" + (dry ? " · dry run, nothing written" : "")); return }
  /* MODE=mlbnow (Dec 26, docs/plans/baseball-moves): which club every man is on today, from ESPN's list of moves and the ones typed by hand (job/mlbnow.mjs). One small file, under a minute; "dry" says what it would write */
  if (MODE === "mlbnow") { const dry = process.env.PREFETCH_DRY === "1", { runNow } = await import("./mlbnow.mjs"); let o;
    try { o = await runNow({ site: SITE, jobToken: JOB, dry }) } catch (e) { const m = String(e && e.message || e).slice(0, 600); console.log("::warning title=mlbnow failed::" + m.replace(/[\r\n]+/g, " ")); throw new Error(/^where they are now/.test(m) ? m : "where they are now: " + m) }
    await report(true, `where they are now: ${Object.keys(o.c).length} men` + (dry ? " · dry run, nothing written" : "")); return }
  /* MODE=boardsum (Nov 10): the board's summary on its own, from the version that's live now (job/boardsum.mjs) */
  if (MODE === "boardsum") { const { chromium } = await import("playwright"), { boardSum } = await import("./boardsum.mjs");
    const r = await boardSum({ site: SITE, jobToken: JOB, page: process.env.PAGE_PATH === "/lab/" ? "/lab/" : "/", chromium, log: x => console.log(x) });
    await report(true, `board summary · ${r.rows} rows · ${r.kb} KB · version ${r.snap}`); return }
  /* the NFL side: straight from nflverse's files (job/nfl.mjs) — its own runs, and part of the weekly refresh */
  if (MODE === "nfl" || MODE === "nflhistory" || MODE === "nfldraft" || MODE === "weekly") {
    const now = new Date(), curYear = now.getUTCMonth() >= 2 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
    let sess = null; try { sess = await api("POST", "/api/job/session") } catch { }
    const getPack = async n => { const r = await fetch(SITE + "/api/pack/" + n, { headers: { Authorization: "Bearer " + (sess && sess.token) } }); return r.ok ? r.json() : null };
    const getIndex = async () => { try { const r = await fetch(SITE + "/api/pack-index", { headers: { Authorization: "Bearer " + (sess && sess.token) } }); return r.ok ? (await r.json()).packs : null } catch { return null } };
    /* coordinators: Wikipedia's current lists, so in-season firings and next season's staffs come through by themselves */
    let STAFF = {};
    try { STAFF = await buildStaff(); if (Object.keys(STAFF).length >= 28) { const r = await api("PUT", "/api/job/nflstaff", { body: { teams: STAFF } }); console.log(`staff: ${r.changed.length ? r.changed.join("; ") : "no changes"}`) } }
    catch (e) { console.log("staff: " + e.message) }
    try {
      const r = await buildNfl({ api, getPack, curYear, all: MODE === "nflhistory", startsOnly: MODE === "nfldraft", staff: STAFF, getIndex });
      console.log(`nfl: ${r.packs} packs, ${r.mb.toFixed(1)} MB, seasons ${r.seasons[0]}–${r.seasons[r.seasons.length - 1]}, ${r.minutes.toFixed(1)} min`);
      if (r.held && r.held.length) console.log("nfl: held back (much smaller than last time): " + r.held.join(", "));
      /* this week's betting angles (Nov 19, job/nflangles.mjs): from nflverse's play-by-play and schedule; never fails the run */
      try { const { buildAngles, uploadAngles, backfillAngles } = await import("./nflangles.mjs"); const pv = await getPack(`p${curYear}_nfl-angles`).catch(() => null);
        let ang = await buildAngles({ season: curYear, prev: pv && pv.angles, log: x => console.log(x) });
        /* this season's earlier weeks, worked out once (then kept in the pack) and graded by building again with them */
        if (await backfillAngles({ season: curYear, ang, log: x => console.log(x) })) ang = await buildAngles({ season: curYear, prev: ang, log: x => console.log(x) }); const u = await uploadAngles({ api, season: curYear, data: ang });
        const rec = Object.values(ang.past || {}).flatMap(w => [...(w.team || []), ...(w.rb || []), ...(w.sched || [])]).filter(x => x.r === 0 || x.r === 1);
        console.log(`::notice title=angles::${u.name} ${(u.bytes / 1024).toFixed(0)} KB · week ${ang.week} · ${ang.team.length} team angles · ${ang.rb.filter(x => x.best).length} best RB TD matchups · record so far ${rec.filter(x => x.r === 1).length}-${rec.filter(x => x.r === 0).length}`) }
      catch (e) { console.log("angles: " + e.message) }
      /* records (Nov 24 — the owner 3:47 pm): season and career top 10s from our game logs, 1999 on (job/nflrecords.mjs); never fails the run */
      try { const { buildNflRecords } = await import("./nflrecords.mjs"); const { gzipSync } = await import("node:zlib"); const R = await buildNflRecords({ getPack, cur: curYear, log: x => console.log(x) });
        const u = await api("PUT", "/api/pack/p2000_nfl-records", { raw: true, body: gzipSync(Buffer.from(JSON.stringify(R))), headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
        await api("PUT", "/api/pack-index", { body: { "p2000_nfl-records": { sha: u.sha, bytes: u.bytes, at: Date.now() } } });
        console.log(`::notice title=NFL records::${Object.keys(R.st).length} stats · 1999–${R.through} · ${R.act.length} active players in the career top 10s · ${(u.bytes / 1024).toFixed(0)} KB`) }
      catch (e) { console.log("records: " + e.message) }
      /* every player's own lines from the finished seasons, split by player (Dec 23, job/nflmine.mjs): his page read each season whole. Made from the files already saved, only when one of
         them changed; the 64 files aren't put on the pack list (pages ask /api/mine), only the one that says what they were made from; never fails the run */
      try { const { runMine, runCoCol, zip } = await import("./nflmine.mjs"), idx = {}, ix = (await getIndex()) || {};
        const put = async (n, d) => { const g = zip(d), u = await api("PUT", "/api/pack/" + n, { raw: true, body: g, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } }); if (/-(ix|costyle|cocol|stops)$/.test(n)) idx[n] = { sha: u.sha, bytes: u.bytes, at: Date.now() }; return g.length };
        const m = await runMine({ y: curYear, ix, get: getPack, put }); await runCoCol({ y: curYear, ix, get: getPack, put }).catch(e => console.log(e.message));   /* the NFL coaches' college years, for their pages (Dec 24) */
        if (Object.keys(idx).length) await api("PUT", "/api/pack-index", { body: idx });
        if (m.files) { console.log(`::notice title=by player::${m.files} files, ${Math.round(m.bytes / 1024)} KB`) } }
      catch (e) { console.log("by player: " + e.message) }
      /* clinching (Dec 1 — the owner, 3:40 pm: "you should do whatever makes the site the best"; job/nflclinch.mjs): this week's "what clinches it"
         lines with the league's tiebreakers, and who has settled what; from week 10 on; never fails the run */
      try { const { buildNflClinch } = await import("./nflclinch.mjs"); const { gzipSync } = await import("node:zlib"); const C = await buildNflClinch({ season: curYear, log: x => console.log(x),
          /* the full run on Tuesdays (UTC — after Monday night's game) or when asked (CLINCH=full); the other runs keep Tuesday's pack for the week */
          full: now.getUTCDay() === 2 || process.env.CLINCH === "full", redo: process.env.CLINCH === "full", prev: await getPack("p2000_nflclinch").catch(() => null) });
        let Cw = C; if (C.keep) { const P = await getPack("p2000_nflclinch").catch(() => null); Cw = P ? { ...P, now: C.now, nowAt: Date.now() } : null; console.log(`clinching: week ${C.week} already worked out — kept; the standings-now tiebreakers refreshed`) }
        /* (Dec 4) the first full run (22 min of searching) lost its save to "fetch failed" — the connection had gone stale while it worked; try it again */
        const again = async f => { for (let i = 0; ; i++) { try { return await f() } catch (e) { if (i >= 2) throw e; console.log(`clinching: saving again after "${e.message}"`); await new Promise(r => setTimeout(r, 5000 * (i + 1))) } } };
        if (Cw && Cw.week != null) { const u = await again(() => api("PUT", "/api/pack/p2000_nflclinch", { raw: true, body: gzipSync(Buffer.from(JSON.stringify(Cw))), headers: { "x-encoding": "gzip", "Content-Type": "application/json" } }));
          await again(() => api("PUT", "/api/pack-index", { body: { p2000_nflclinch: { sha: u.sha, bytes: u.bytes, at: Date.now() } } }));
          console.log(`::notice title=clinching::week ${Cw.week} · ${Cw.lines.length} lines · ${Object.keys(Cw.done || {}).length} teams settled · ${Cw.open} left open${C.keep ? " (kept)" : ""}`) } }
      catch (e) { console.log("clinching: " + e.message) }
      /* revenge games (Dec 2 — the owner's pick, 9:48 am: "Data job builds a list"; job/nflrevenge.mjs): this season's first meetings with a
         player's or head coach's old team, for the Games page; never fails the run */
      try { const { buildNflRevenge } = await import("./nflrevenge.mjs"); const { gzipSync } = await import("node:zlib"); const RV = await buildNflRevenge({ getPack, cur: curYear, log: x => console.log(x) });
        const u = await api("PUT", "/api/pack/p2000_nflrevenge", { raw: true, body: gzipSync(Buffer.from(JSON.stringify(RV))), headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
        await api("PUT", "/api/pack-index", { body: { p2000_nflrevenge: { sha: u.sha, bytes: u.bytes, at: Date.now() } } });
        console.log(`::notice title=revenge games::${RV.rows.filter(r => r[1] === "p").length} players · ${RV.rows.filter(r => r[1] === "c").length} coaches · ${(u.bytes / 1024).toFixed(1)} KB · ${RV.rows.slice(0, 4).map(r => `${r[3]} (${r[4]}) vs ${r[5]} ${r[0]}`).join(" | ")}`) }
      catch (e) { console.log("revenge games: " + e.message) }
      if (MODE !== "weekly") { await report(!(r.held && r.held.length), `NFL · ${r.packs} packs · ${r.mb.toFixed(1)} MB · seasons ${r.seasons[0]}–${r.seasons[r.seasons.length - 1]}${r.held && r.held.length ? ` · HELD BACK (under 40% of last size): ${r.held.join(", ")}` : ""}`); return }
    } catch (e) { if (MODE !== "weekly") throw e; console.log("nfl: " + e.message) }
  }
  /* college availability reports (job/cavail.mjs): its own quick run Wednesday night to Saturday morning, and the start of every live run */
  if (MODE === "cavail" || MODE === "live") {
    const now = new Date(), season = now.getUTCMonth() >= 2 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
    try { const all = [], data = await buildCollegeAvail({ all }); const up = await uploadCollegeAvail({ api, season, data });
      /* every report kept for good in p{year}_cavail-arc (Oct 28, job/cavail.mjs) — after the pack above, and never failing the run */
      try { const ss = await api("POST", "/api/job/session"), readPack = async n => { const r = await fetch(SITE + "/api/pack/" + n, { headers: { Authorization: "Bearer " + (ss && ss.token) } }); return { status: r.status, j: r.ok ? await r.json() : null } };
        const a = await archiveCollegeAvail({ api, readPack, season, all }); if (a) console.log(`college availability archive: ${a.name} · ${a.added} report version(s) added · ${a.games} games kept${a.bytes ? ` · ${(a.bytes / 1024).toFixed(0)} KB` : ""}`) }
      catch (e) { console.log("college availability archive: " + e.message) }
      const n = Object.values(data.t).reduce((a, x) => a + x.p.length, 0), msg = `college availability · ${Object.keys(data.t).length} teams · ${n} players listed · ${Object.entries(data.src).map(([k, v]) => k + " " + v).join(", ")} · ${(up.bytes / 1024).toFixed(0)} KB`;
      console.log(`::notice title=college availability::${msg} · ${Object.entries(data.t).slice(0, 4).map(([t, x]) => `${t} ${x.type} ${x.d} vs ${x.opp}: ${x.p.slice(0, 3).map(p => p[0] + " " + p[3]).join(", ")}`).join(" | ")}`); if (MODE === "cavail") { await report(!Object.values(data.src).every(v => /^error/.test(v)), msg); return } }
    catch (e) { if (MODE === "cavail") throw e; console.log("college availability: " + e.message) }
  }
  /* NFL availability (weekly roster status) — its own quick run, and part of weekly / history runs */
  if (MODE === "avail" || MODE === "weekly" || MODE === "history" || MODE === "coaches") {
    const now = new Date(), season = now.getUTCMonth() >= 8 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
    /* finished seasons are read once and kept (Oct 12): last run's pack supplies every season before this one */
    let prev = null, prevFill = 0; try { const ss = await api("POST", "/api/job/session"); const r = await fetch(SITE + `/api/pack/p${season}_availability`, { headers: { Authorization: "Bearer " + (ss && ss.token) } }); if (r.ok) { const j = await r.json(); prevFill = (j && j.avail && j.avail.f1618) || 0; prev = j && j.avail && j.avail.v === 2 ? j.avail.d : null } } catch { }
    const data = await buildAvailability({ to: season, prev, prevFill });
    const up = await uploadAvailability({ api, season, data });
    console.log(`availability: ${up.name} uploaded (${(up.bytes / 1024).toFixed(0)} KB)`);
    /* injury history, week by week (Oct 23 — the mini profile's Injuries tab): finished seasons kept from the last pack */
    try { let pi = null; try { const ss = await api("POST", "/api/job/session"); const r = await fetch(SITE + `/api/pack/p${season}_injhist`, { headers: { Authorization: "Bearer " + (ss && ss.token) } }); if (r.ok) { const j = await r.json(); pi = j && j.injhist && j.injhist.v === 2 ? j.injhist : null } } catch { }
      /* games he left hurt need the game logs, and for the latest game ESPN's current injury list (the site's slimmed copy) */
      const ss2 = await api("POST", "/api/job/session"), getPackIH = async n => { const r = await fetch(SITE + "/api/pack/" + n, { headers: { Authorization: "Bearer " + (ss2 && ss2.token) } }); return r.ok ? r.json() : null };
      let espnNow = null; try { const r = await fetch(SITE + "/api/inj", { headers: { Authorization: "Bearer " + (ss2 && ss2.token) } }); if (r.ok) { const j = await r.json(); espnNow = {}; for (const [e, x] of Object.entries((j && j.r) || {})) if (x && x[1]) espnNow[e] = x[1] } } catch { }
      const ih = await buildInjHist({ to: season, prev: pi, getPack: getPackIH, nflSeason: now.getUTCMonth() >= 2 ? now.getUTCFullYear() : now.getUTCFullYear() - 1, espnNow }); const u2 = await uploadInjHist({ api, season, data: ih });
      console.log(`injury history: ${u2.name} uploaded (${(u2.bytes / 1024).toFixed(0)} KB, ${ih.inj.length} injury names)`) } catch (e) { console.log("injury history: " + e.message) }
    /* what happens after an injury (Oct 24, job/injimpact.mjs): from the injury history and the NFL game logs, no CFBD calls */
    try { const ss = await api("POST", "/api/job/session"); const getPack = async n => { const r = await fetch(SITE + "/api/pack/" + n, { headers: { Authorization: "Bearer " + (ss && ss.token) } }); return r.ok ? r.json() : null };
      const nflSeason = now.getUTCMonth() >= 2 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
      const ii = await buildInjImpact({ getPack, season, nflSeason }); const u3 = await uploadInjImpact({ api, season, data: ii });
      const top = Object.entries(ii.g).sort((a, b) => b[1][0] - a[1][0]).slice(0, 12).map(([k, v]) => `${k} ${v[0]}× ${Math.round(100 * v[1])}% (fell off ${Math.round(100 * v[2])}%)`).join(" · ");
      console.log(`::notice title=injury impact::${u3.name} ${(u3.bytes / 1024).toFixed(0)} KB · ${Object.keys(ii.g).length} groups · no injury: ${JSON.stringify(ii.base)} · missed a season: ${JSON.stringify(ii.posAvg)} · ${Object.keys(ii.s || {}).length} players · ${top}`) } catch (e) { console.log(`::warning title=injury impact::${String(e && e.message || e).slice(0, 500)}`) }
    if (MODE === "avail") { await report(true, `availability · ${Object.keys(data).length} seasons · ${(up.bytes / 1024).toFixed(0)} KB`); return }
  }
  const { chromium } = await import("playwright"); const { lookCheck, lookMsg } = await import("./look.mjs");

  /* the big public files first, so the board's build can use them (prefetch builds nothing, so it leaves them alone) */
  if (MODE !== "prefetch" && MODE !== "study" && MODE !== "pbpfill") { const refs = await refreshRefs({ site: SITE, jobToken: JOB, mode: MODE });
    console.log(`reference files: ${refs.refreshed} refreshed of ${refs.checked}`) }

  /* Oct 26: runs that only look (probe, look) or test (…test) sign in as the probe user, so their page loads share the server's copies
     of current-season CFBD data instead of paying fresh calls (src/cfbd.js) */
  const sess = await api("POST", "/api/job/session", { body: NOFRESH ? { who: "probe" } : undefined });
  console.log(`[${MODE}] signed in to ${SITE}`);
  /* MODE=prefetch, PREFETCH_DRY=1: the list and what's already kept, from the pack index only — no browser, no CFBD call (not even /info) */
  const PF_DRY = MODE === "prefetch" && process.env.PREFETCH_DRY === "1";
  let PF = null; const PFS = {};
  if (MODE === "prefetch") { PF = await import("./prefetch.mjs");
    let idx = null; try { const r = await fetch(SITE + "/api/pack-index", { headers: { Authorization: "Bearer " + sess.token } }); if (r.ok) idx = (await r.json()).packs || null } catch { }
    if (!idx) throw new Error("prefetch: couldn't read the pack index, so it can't tell what's already kept — stopped before asking CFBD for anything");
    const list = PF.prefetchPaths(PF.pageSeason()), plan = PF.planLines(PF.prefetchPlan(list, idx));
    console.log(`prefetch: ${list.length} paths · ${Object.keys(idx).filter(k => /_bc-api\d+-/.test(k)).length} builder-cache answers in the pack index`);
    for (const p of plan) console.log(`::notice title=prefetch ${p.g}${PF_DRY ? " (dry run)" : ""}::${p.line.slice(0, 3500)}`);
    console.log(`::notice title=prefetch built packs::${PF.derivedLine(idx)}`);
    if (PF_DRY) { const k = plan.reduce((a, p) => a + p.kept, 0);
      console.log(`::notice title=prefetch dry run::${list.length} paths · ${k} already kept as packs · ${list.length - k} would be asked for (each 0 calls if the proxy kept it since Oct 24, else 1) · floor ${PF.FLOOR.toLocaleString()} CFBD calls left · nothing fetched`);
      return }
    PFS.idx = idx; PFS.list = list }
  CFTOK = sess.token; CF0 = await cfbdLeft(); if (CF0 != null) console.log(`::notice title=CFBD::calls left at the start of this ${MODE} run: ${CF0.toLocaleString()}`);
  /* this week's college football betting angles (Nov 19, job/colangles.mjs): MODE=colang on its own, and inside the weekly run; never fails the weekly run */
  /* every FBS team's needs by group (Dec 7 — the owner, 3:22 pm: portal fits, "Yes, add it"): job/colneeds.mjs, the team page's rule for all teams */
  if (MODE === "colneeds" || MODE === "weekly") { try { const { buildColNeeds, uploadColNeeds } = await import("./colneeds.mjs"), { pageSeason } = await import("./prefetch.mjs"), season = pageSeason();
      const cf = async p => { for (let k = 0; k < 3; k++) { try { const r = await fetch(SITE + "/api/cfbd?path=" + encodeURIComponent(p), { headers: { Authorization: "Bearer " + sess.token } });
          if (r.ok) return r.json(); if (r.status >= 400 && r.status < 500 && r.status !== 429) return null; if (r.status === 429) await new Promise(z => setTimeout(z, 20000)) } catch (e) { } await new Promise(z => setTimeout(z, 2000 * (k + 1))) } throw new Error("CFBD " + p + " failed 3 times") };
      const data = await buildColNeeds({ cf, season, log: x => console.log(x) }), u = await uploadColNeeds({ api, season, data });
      console.log(`::notice title=college needs::${Object.keys(data.t).length} teams · ${u.name} ${(u.bytes / 1024).toFixed(0)} KB`);
      if (MODE === "colneeds") { await report(true, `college needs · ${Object.keys(data.t).length} teams`); return } } catch (e) { console.log("college needs: " + e.message); if (MODE === "colneeds") { await report(false, "college needs: " + e.message); return } } }
  /* college's better keys to the game (Dec 23, job/cfbkeys.mjs): with the weekly run and the two lines runs, or by hand (cfbkeys). Free play files; one schedule call the site already keeps */
  /* every college player's own part of the finished seasons, split by player (Dec 23, job/nflmine.mjs): made from the play-by-play files already saved, only when one of them changed; never fails the run */
  if (MODE === "cfbkeys" || MODE === "weekly") try { const { runMineCol, zip } = await import("./nflmine.mjs"), { pageSeason } = await import("./prefetch.mjs"), H = { Authorization: "Bearer " + sess.token }, idx = {}, g = async u => { const r = await fetch(SITE + u, { headers: H }); return r.ok ? r.json() : null };
      const m = await runMineCol({ y: pageSeason(), ix: ((await g("/api/pack-index")) || {}).packs || {}, get: n => g("/api/pack/" + n), put: async (n, d) => { const b = zip(d), u = await api("PUT", "/api/pack/" + n, { raw: true, body: b, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } }); if (/-ix$/.test(n)) idx[n] = { sha: u.sha, bytes: u.bytes, at: Date.now() }; return b.length } });
      if (m.files) { await api("PUT", "/api/pack-index", { body: idx }); console.log(`::notice title=college by player::${m.files} files, ${Math.round(m.bytes / 1024)} KB`) } }
    catch (e) { console.log("::warning title=college by player::" + String(e && e.message || e).slice(0, 300)) }
  /* the drafted men's real last college seasons (Dec 24, runLast): reads nothing once everybody is in; never fails the run */
  if (MODE === "cfbkeys" || MODE === "weekly") try { const { runLast, zip } = await import("./nflmine.mjs"), { pageSeason } = await import("./prefetch.mjs"), H = { Authorization: "Bearer " + sess.token }, idx = {}, g = async u => { const r = await fetch(SITE + u, { headers: H }); return r.ok ? r.json() : null };
      const m = await runLast({ y: pageSeason(), cf: p => g("/api/cfbd?path=" + encodeURIComponent(p)), ix: ((await g("/api/pack-index")) || {}).packs || {}, get: n => g("/api/pack/" + n), put: async (n, d) => { const b = zip(d), u = await api("PUT", "/api/pack/" + n, { raw: true, body: b, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } }); idx[n] = { sha: u.sha, bytes: u.bytes, at: Date.now() } } });
      if (m.men) { await api("PUT", "/api/pack-index", { body: idx }); console.log(`::notice title=last college seasons::${m.men} men added, ${m.all} in all`) } }
    catch (e) { console.log("::warning title=last college seasons::" + String(e && e.message || e).slice(0, 300)) }
  if (MODE === "cfbkeys" || MODE === "weekly" || MODE === "colang") { try { const { runCfbKeys } = await import("./cfbkeys.mjs"), { pageSeason } = await import("./prefetch.mjs"), season = pageSeason(), H = { Authorization: "Bearer " + sess.token };
      const { n } = await runCfbKeys({ api, season, log: x => console.log(x), getPack: k => fetch(SITE + "/api/pack/" + k, { headers: H }).then(r => r.ok ? r.json() : null), cf: async p => { for (let k = 0; k < 3; k++) { const r = await fetch(SITE + "/api/cfbd?path=" + encodeURIComponent(p), { headers: H }).catch(() => null); if (r && r.ok) return r.json(); await new Promise(z => setTimeout(z, 3000 * (k + 1))) } throw new Error("the schedule didn't come") } });
      console.log(`::notice title=college keys::${n.open} games ahead, ${n.keys} keys, ${n.graded} marked`); if (MODE === "cfbkeys") { await report(true, `college keys · ${n.open} games ahead · ${n.keys} keys`); return } }
    catch (e) { if (MODE === "cfbkeys") throw e; console.log(`::warning title=college keys::${String(e && e.message || e).slice(0, 300)}`) } }
  /* the days behind baseball's Past games (Dec 25, job/mlbday.mjs): the NFL's, NBA's and college's games so far this year and last. Free files, a few seconds; never fails the run */
  if (MODE === "weekly") try { const { runDays } = await import("./mlbday.mjs"), y = new Date().getUTCFullYear(); await runDays({ site: SITE, jobToken: JOB, years: [y - 1, y] }) } catch (e) { console.log("::warning title=any day failed::" + String(e && e.message || e).slice(0, 400)) }
  if (MODE === "colang" || MODE === "weekly") { try { const { buildColAngles, uploadColAngles } = await import("./colangles.mjs"), { pageSeason } = await import("./prefetch.mjs"), season = pageSeason();
      const cf = async p => { for (let k = 0; k < 3; k++) { try { const r = await fetch(SITE + "/api/cfbd?path=" + encodeURIComponent(p), { headers: { Authorization: "Bearer " + sess.token } });
          if (r.ok) return r.json(); if (r.status >= 400 && r.status < 500 && r.status !== 429) return null; if (r.status === 429) await new Promise(z => setTimeout(z, 20000)) } catch (e) { } await new Promise(z => setTimeout(z, 2000 * (k + 1))) } throw new Error("CFBD " + p + " failed 3 times") };
      const prev = await fetch(SITE + `/api/pack/p${season}_colang`, { headers: { Authorization: "Bearer " + sess.token } }).then(r => r.ok ? r.json() : null).catch(() => null);
      const rivals = await fetch(SITE + "/data/cfb-rivalries.json").then(r => r.ok ? r.json() : null).then(j => j && j.r ? j.r.map(x => [x[2], x[3]]) : null).catch(() => null);
      const data = await buildColAngles({ cf, season, prev, rivals, log: x => console.log(x) }), u = await uploadColAngles({ api, season, data });
      console.log(`::notice title=college angles::week ${data.week} · ${data.team.map(a => `${a.lab} ${a.bet.t === "tease" ? a.bet.side + " +" + a.bet.line + " → +" + a.bet.to : a.bet.t === "tot" ? (a.bet.dir || "under") + " " + a.bet.line : a.bet.side + " " + (a.bet.t === "tt" ? (a.bet.dir || "over") + " " : "") + a.bet.line}`).join(" | ")} · ${u.name} ${(u.bytes / 1024).toFixed(0)} KB`);
      if (MODE === "colang") { await report(true, `college angles · week ${data.week} · ${data.team.length} angles`); return } }
    catch (e) { if (MODE === "colang") throw e; console.log("college angles: " + e.message) } }
  /* MODE=pbpfill (job/pbpfill.mjs, Nov 1): the plan from the pack index and each season's pack — the dry run stops here (no browser, no CFBD call) */
  let PBF = null;
  if (MODE === "pbpfill") { const M = await import("./pbpfill.mjs"); const { pageSeason } = await import("./prefetch.mjs"); const cur = pageSeason();
    const getPack = async n => { const r = await fetch(SITE + "/api/pack/" + n, { headers: { Authorization: "Bearer " + sess.token } }); return r.ok ? r.json() : null };
    let idx = null; try { const r = await fetch(SITE + "/api/pack-index", { headers: { Authorization: "Bearer " + sess.token } }); if (r.ok) idx = (await r.json()).packs || null } catch { }
    if (!idx) throw new Error("pbpfill: couldn't read the pack index — stopped before anything");
    const seasons = M.parseSeasons(process.env.PBPFILL_SEASONS || "", cur), plan = await M.planFill({ seasons, idx, getPack, cur });
    for (const s of plan) console.log(`::notice title=pbpfill plan ${s.y}${process.env.PREFETCH_DRY === "1" ? " (dry run)" : ""}::${M.planLine(s)}`);
    const todo = plan.filter(s => s.todo), est = todo.reduce((a, s) => a + s.est, 0);
    console.log(`::notice title=pbpfill plan::${seasons[0]}–${seasons[seasons.length - 1]} · ${todo.length} of ${plan.length} seasons to fill (${todo.map(s => s.y).join(" ") || "none"}) · at most ${est} CFBD calls · budget ${M.BUDGET.toLocaleString()} for the run, floor ${M.FLOOR.toLocaleString()} left${CF0 != null ? ` · ${CF0.toLocaleString()} left now` : ""}`);
    /* the study archive first (job/cfbarchive.mjs — Oct 31 10:45 pm): its plan, sized from the plays the builders already keep gzipped
       (p<Y>_bc-… of the same /plays answers, 2014–25); the run then reads every season through the proxy */
    const A = await import("./cfbarchive.mjs"), PF = await import("./prefetch.mjs"), dry = process.env.PREFETCH_DRY === "1" ? " (dry run)" : "";
    let man = null; try { man = await getPack(A.MANIFEST) } catch { }
    const wk = [...Array(16)].map((_, i) => "r" + (i + 1)).concat(["p1"]);
    const kept = y => { let b = 0, n = 0; for (const w of wk) { const e = idx[PF.bcPackName(A.playsPath(y, w), cur)]; if (e) { b += e.bytes; n++ } } return { b, n } };
    const meas = seasons.map(y => kept(y)).filter(x => x.n >= 15), avg = meas.length ? meas.reduce((a, x) => a + x.b, 0) / meas.length : null;
    let aMB = 0, aMax = 0, aN = 0;
    for (const y of seasons) { const done = A.seasonDone(man, idx, y), x = kept(y), b = x.n >= 15 ? x.b : avg;
      if (!done) { aN++; aMB += (b || 0) / 1048576; aMax += A.seasonMax(y, null) }
      console.log(`::notice title=archive plan ${y}${dry}::${done ? "already archived — left as it is" : `plays ${x.n >= 15 ? `${(x.b / 1048576).toFixed(1)} MB gz (measured: the builders' kept copy, ${x.n} weeks)` : avg ? `about ${(avg / 1048576).toFixed(1)} MB gz (the measured seasons' average; earlier seasons have fewer plays)` : "size not known yet"} · at most ${A.seasonMax(y, null)} CFBD calls (0 for any the proxy kept)`}`) }
    console.log(`::notice title=archive plan::${aN} seasons to archive · plays about ${aMB.toFixed(0)} MB gzipped (box scores and context measured as they come) · one pack per week, each well under the 24 MB pack limit · KV: the Workers Paid plan includes 1 GB, then $0.50 per GB-month · at most ${aMax.toLocaleString()} CFBD calls`);
    if (process.env.PREFETCH_DRY === "1") { await report(true, `pbpfill dry run · archive ${aN} seasons (plays ~${aMB.toFixed(0)} MB gz, at most ${aMax} calls) · ${todo.length} seasons to fill · at most ${est} CFBD calls`); return }
    const putPack = async (n, gz) => api("PUT", `/api/pack/${n}`, { raw: true, body: gz, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
    const putIndex = async ix => api("PUT", "/api/pack-index", { body: ix });
    /* every answer through the site's proxy with this run's sign-in: X-Kept = the proxy's copy, no CFBD call */
    const cf = async p => { for (let k = 0; k < 3; k++) { try { const r = await fetch(SITE + "/api/cfbd?path=" + encodeURIComponent(p), { headers: { Authorization: "Bearer " + sess.token } });
        if (r.ok) return { j: await r.json(), kept: !!r.headers.get("x-kept") }; if (r.status >= 400 && r.status < 500 && r.status !== 429) return { j: null, kept: false };
        if (r.status === 429) await new Promise(z => setTimeout(z, 20000)) } catch (e) { } await new Promise(z => setTimeout(z, 2000 * (k + 1))) } throw new Error("CFBD " + p + " failed 3 times") };
    /* (Nov 8, the data save) the archive is written again only when asked (PBP_ARCHIVE=1): the proxy keeps every finished season's plays,
       drives and context itself, and the released study packs would otherwise all be rebuilt by the next fill */
    const AR = process.env.PBP_ARCHIVE === "1" ? await A.runArchive({ seasons, idx, cf, left: cfbdLeft, getPack, putPack, putIndex, budget: M.BUDGET, floor: M.FLOOR, deadline: started + 150 * 60e3, log: x => console.log(x) })
      : { seasons: [], packs: 0, mb: 0, calls: 0, stop: "archive not asked for (PBP_ARCHIVE=1)" };
    for (const x of AR.seasons) console.log(`::${x.err ? "warning" : "notice"} title=archive ${x.y}::${x.skip ? x.skip : x.err ? "ERROR " + x.err : `${x.weeks} weeks · ${(x.rows.plays || 0).toLocaleString()} plays · ${x.rows.drives || 0} drives · ${x.rows.games || 0} games · box ${x.rows.box || 0} · lines ${x.rows.lines || 0} · weather ${x.rows.weather || 0} · media ${x.rows.media || 0} · advanced ${x.rows.adv || 0}${x.noPlays ? " · NO PLAYS from CFBD" : ""} · ${x.packs} packs, ${((x.kb || 0) / 1024).toFixed(1)} MB gz · ${x.empty} empty answers · ${x.calls} CFBD calls (${x.left.toLocaleString()} left before this season)`}`);
    console.log(`::${AR.stop === "error" || AR.indexFailed || AR.manifestFailed ? "warning" : "notice"} title=archive::${AR.packs} packs, ${AR.mb.toFixed(1)} MB gzipped · ${AR.calls} CFBD calls${AR.stop ? ` · stopped: ${AR.stop}` : " · every season done"}${AR.indexFailed ? " · PACK INDEX WRITE FAILED" : ""} · manifest ${A.MANIFEST}`);
    if (!todo.length) { await report(!AR.indexFailed, `pbpfill · archive ${AR.packs} packs, ${AR.mb.toFixed(1)} MB, ${AR.calls} calls · nothing to fill`); return }
    PBF = { M, plan, idx, getPack, AR } }

  /* MODE=study: pattern hunt 3's college pulls (job/study.mjs) — read through the proxy with the probe sign-in, archived as study-only packs,
     analysed on the runner (job/study3); the run's CFBD total goes on the report like every run's */
  if (MODE === "study") { const { runStudy } = await import("./study.mjs");
    const d = await runStudy({ site: SITE, token: sess.token, job: JOB, log: x => console.log(x) });
    await report(true, `study · ${d.batches} batches · ${d.calls} calls (CFBD + CBBD) · ${d.keptMB} MB of finished-season answers newly kept by the proxy`); return }
  /* MODE=punt: college punts and returns from CFBD, 2015 on (job/cfbpunt.mjs, Oct 28 — the owner: yes); finished seasons are kept and never fetched again */
  /* MODE=thisday: every day's "This day in history" moments (job/thisday.mjs, Nov 6 — the owner: "might as well just run it now"); no ESPN reads */
  if (MODE === "thisday") { const { buildThisDay } = await import("./thisday.mjs"); const { gzipSync } = await import("node:zlib");
    const getPack = async n => { if (!n) return null; const r = await fetch(SITE + "/api/pack/" + n, { headers: { Authorization: "Bearer " + sess.token } }); return r.ok ? r.json() : null };
    const getIndex = async () => { try { const r = await fetch(SITE + "/api/pack-index", { headers: { Authorization: "Bearer " + sess.token } }); return r.ok ? (await r.json()).packs : null } catch { return null } };
    const putPack = async (n, obj) => { const r = await api("PUT", `/api/pack/${n}`, { raw: true, body: gzipSync(Buffer.from(JSON.stringify(obj))), headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
      await api("PUT", "/api/pack-index", { body: { [n]: { sha: r.sha, bytes: r.bytes, at: Date.now() } } }); return r };
    const d = await buildThisDay({ site: SITE, token: sess.token, getPack, getIndex, putPack, log: x => console.log(x) });
    console.log(`::notice title=this day::${d.msg}`); await report(true, d.msg); return }
  if (MODE === "punt") { const { buildPunts } = await import("./cfbpunt.mjs");
    const getIndex = async () => { try { const r = await fetch(SITE + "/api/pack-index", { headers: { Authorization: "Bearer " + sess.token } }); return r.ok ? (await r.json()).packs : null } catch { return null } };
    const d = await buildPunts({ site: SITE, token: sess.token, api, getIndex, log: x => console.log(x) });
    for (const x of d.seasons) console.log(`::notice title=punts ${x.y}::${x.stopped ? "stopped (CFBD budget floor)" : `${x.plays} punts · ${x.punters ?? 0} punters · ${x.returners ?? 0} returners${x.kb ? ` · ${x.kb} KB` : ""}${x.short ? " · too few, not written" : ""}`}`);
    console.log(`::notice title=punt scores::${(d.scores || []).map(x => x.y + ": " + x.drives).join(" · ") || "none new"}`);
    console.log(`::notice title=punts::${d.calls} CFBD calls`);
    await report(true, `punts · ${d.seasons.length} seasons · ${d.calls} calls`); return }
  /* MODE=nflhof: Pro Football Hall of Famers and their awards from Wikipedia (job/nflhof.mjs, Oct 30 — the owner: "yes on the hall of famers");
     ~10 Wikipedia reads, no CFBD; job/nflhof-extra.json = page titles of players who track as Hall of Famers but aren't eligible yet (the owner sets the bar); dry (the
     run's dry box) writes nothing */
  if (MODE === "nflhof") { const { buildNflHof } = await import("./nflhof.mjs"); const { gzipSync } = await import("node:zlib");
    const putPack = async (n, gz) => api("PUT", `/api/pack/${n}`, { raw: true, body: gz, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
    const putIndex = async ix => api("PUT", "/api/pack-index", { body: ix });
    let extra = []; try { extra = JSON.parse((await import("node:fs")).readFileSync(new URL("./nflhof-extra.json", import.meta.url), "utf8")) } catch { }
    /* job/nflhof-snub-years.json: each class's modern-era finalists from a news report (Oct 31, the owner 5:13 pm); required — without it the snubs would shrink */
    const snubYears = JSON.parse((await import("node:fs")).readFileSync(new URL("./nflhof-snub-years.json", import.meta.url), "utf8"));
    /* job/nflhof-pb-candidates.json: the Pro Bowl path's own candidate pages (Oct 31, the owner 8:31 pm); required, the same way */
    const pbCands = JSON.parse((await import("node:fs")).readFileSync(new URL("./nflhof-pb-candidates.json", import.meta.url), "utf8"));
    let d; try { d = await buildNflHof({ putPack, putIndex, extra, snubYears, pbCands, dry: process.env.PREFETCH_DRY === "1", log: x => console.log(x) }) } catch (e) { console.log(`::warning title=nfl hof failed::${String(e && e.stack || e).replace(/[\r\n]+/g, " ").slice(0, 3000)}`); throw e }
    await report(true, `nfl hof · ${d.nh} Hall of Famers + ${d.n - d.nh} not yet eligible + ${d.ns} snubs · ${d.reads} Wikipedia reads${process.env.PREFETCH_DRY === "1" ? " · dry run" : ""}`); return }
  /* MODE=colgap: college missed-game check from box scores (job/colgap.mjs, Oct 24) */
  /* college season-stat holes (Nov 24 — the owner 3:17 pm: "data run is fine"): players CFBD's season totals leave out, rebuilt from its box
     scores, one pack per past season (job/cfbholes.mjs); the proxy adds them back. PROBE = seasons, e.g. 2010 or 2004-2025 (empty = 2004 to last season) */
  const cfbRecords = async () => { const { buildCfbRecords } = await import("./cfbrecords.mjs"); const { gzipSync } = await import("node:zlib");
    const now = new Date(), cur = now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
    /* PROBE: "games" adds the single-game lists (week-by-week box scores, slow); "dry" builds and compares with the saved pack, uploads nothing */
    const PF = (MODE === "cfbrec" ? process.env.PROBE || "" : "").split(",").map(x => x.trim()), getPackC = async n => { const r = await fetch(SITE + "/api/pack/" + n, { headers: { Authorization: "Bearer " + sess.token } }); return r.ok ? r.json() : null };
    const O0 = await getPackC("p2000_cfb-records");
    const R = await buildCfbRecords({ site: SITE, token: sess.token, cur, games: PF.includes("games"), log: x => console.log(x) });
    if (!PF.includes("games") && O0 && O0.st) for (const [k, x] of Object.entries(R.st)) if (O0.st[k] && O0.st[k].gm && !x.gm) x.gm = O0.st[k].gm;   /* a plain weekly run keeps the single games the slow run made */
    if (PF.includes("dry")) { const diff = []; for (const k of Object.keys(R.st)) for (const f of ["ss", "cr", "ca"]) if (JSON.stringify((O0 && O0.st && O0.st[k] && O0.st[k][f]) || null) !== JSON.stringify(R.st[k][f] || null)) diff.push(k + "." + f);
      for (const [k, x] of Object.entries(R.st)) console.log(`cfbrec dry: ${k} · game ${x.gm && x.gm[0] ? x.gm[0][1] + " " + x.gm[0][4] + " (" + x.gm[0][3] + " " + x.gm[0][2] + " wk " + x.gm[0][5] + " v " + x.gm[0][6] + ")" : "-"}${x.club ? ` · club ${x.club.at}: ${x.club.L.length}` : ""}${x.pace ? ` · pace ${x.pace.map(r => r[1] + " " + r[5]).join(", ")}` : ""}`);
      const msg = `college records dry · lists already on the page that would change: ${diff.length ? diff.join(", ") : "none"} · ${(JSON.stringify(R).length / 1024).toFixed(0)} KB raw`; console.log(`::notice title=college records dry::${msg}`); await report(true, msg); return }
    const u = await api("PUT", "/api/pack/p2000_cfb-records", { raw: true, body: gzipSync(Buffer.from(JSON.stringify(R))), headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
    await api("PUT", "/api/pack-index", { body: { "p2000_cfb-records": { sha: u.sha, bytes: u.bytes, at: Date.now() } } });
    const msg = `college records · ${Object.keys(R.st).length} stats · ${R.first}–${R.through} · ${R.act.length} active in the career top 10s · ${(u.bytes / 1024).toFixed(0)} KB`; console.log(`::notice title=college records::${msg}`); if (MODE === "cfbrec") await report(true, msg) };
  if (MODE === "cfbrec") { await cfbRecords(); return }
  if (MODE === "nflrec") { const { buildNflRecords } = await import("./nflrecords.mjs"); const { gzipSync } = await import("node:zlib");
    const now = new Date(), cur = now.getUTCMonth() >= 2 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
    const getPack = async n => { const r = await fetch(SITE + "/api/pack/" + n, { headers: { Authorization: "Bearer " + sess.token } }); return r.ok ? r.json() : null };
    const R = await buildNflRecords({ getPack, cur, log: x => console.log(x) });
    /* PROBE = "dry": build and compare with the saved pack (the lists already on the page must come out the same), upload nothing */
    if ((process.env.PROBE || "").trim() === "dry") { const O = await getPack("p2000_nfl-records"), diff = [];
      for (const k of Object.keys(R.st)) for (const f of ["ss", "cr", "ca"]) if (JSON.stringify((O && O.st && O.st[k] && O.st[k][f]) || null) !== JSON.stringify(R.st[k][f] || null)) diff.push(k + "." + f);
      const cnt = f => Object.values(R.st).filter(x => x[f] && (f === "club" ? x[f].L.length : x[f].length)).length;
      for (const [k, x] of Object.entries(R.st)) console.log(`nflrec dry: ${k} · game ${x.gm[0] ? x.gm[0][1] + " " + x.gm[0][4] + " (" + x.gm[0][2] + " wk " + x.gm[0][5] + " v " + x.gm[0][6] + ")" : "-"} · rookie ${x.rk[0] ? x.rk[0][1] + " " + x.rk[0][4] + " (" + x.rk[0][2] + ")" : "-"} · playoffs ${x.ps[0] ? x.ps[0][1] + " " + x.ps[0][4] + " (" + x.ps[0][2] + ")" : "-"} · playoff career ${x.pc[0] ? x.pc[0][1] + " " + x.pc[0][2] : "-"}${x.club ? ` · club ${x.club.at}: ${x.club.L.length}` : ""}${x.pace ? ` · pace ${x.pace.map(r => r[1] + " " + r[5]).join(", ")}` : ""}`);
      const msg = `NFL records dry · lists already on the page that would change: ${diff.length ? diff.join(", ") : "none"} · single games ${cnt("gm")}, rookies ${cnt("rk")}, playoffs ${cnt("ps")}/${cnt("pc")}, clubs ${cnt("club")}, pace ${cnt("pace")} stats · ${(JSON.stringify(R).length / 1024).toFixed(0)} KB raw`;
      console.log(`::notice title=NFL records dry::${msg}`); await report(true, msg); return }
    const u = await api("PUT", "/api/pack/p2000_nfl-records", { raw: true, body: gzipSync(Buffer.from(JSON.stringify(R))), headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
    await api("PUT", "/api/pack-index", { body: { "p2000_nfl-records": { sha: u.sha, bytes: u.bytes, at: Date.now() } } });
    const msg = `NFL records · ${Object.keys(R.st).length} stats · 1999–${R.through} · ${R.act.length} active in the career top 10s · ${(u.bytes / 1024).toFixed(0)} KB`; console.log(`::notice title=NFL records::${msg}`); await report(true, msg); return }
  /* the college map's national view (Nov 24 — the owner, 9:25 pm): every high-school signee by hometown, all schools (job/colrecmap.mjs). PROBE = "dry" builds without uploading */
  /* award winners' seasons (Nov 24 — the owner, 11:36 pm, yes to the awards ideas): each past winner's season line and team (job/awhist.mjs); PROBE = "dry" builds without uploading */
  /* EDGE as its own group (Nov 25 — the owner, 12:42 am: "the ap split is fine"): who plays on the edge, from the depth charts (job/nfledge.mjs) — a new pack the live page doesn't read */
  if (MODE === "nfledge") { const { buildNflEdge } = await import("./nfledge.mjs"); const { gzipSync } = await import("node:zlib");
    const now = new Date(), cur = now.getUTCMonth() >= 2 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
    const getPack = async n => { const r = await fetch(SITE + "/api/pack/" + n, { headers: { Authorization: "Bearer " + sess.token } }); return r.ok ? r.json() : null };
    const R = await buildNflEdge({ getPack, cur, log: x => console.log(x) });
    const DP = await getPack(`p${cur}_nfl-dplayers`), iP = DP.cols.indexOf("pos"), iL = DP.cols.indexOf("last"), nmI = 0, E = new Set(R.edge);
    const lab = {}, act = {}; for (const g of R.edge) { const r = DP.p[g]; if (!r) continue; lab[r[iP]] = (lab[r[iP]] || 0) + 1; if (+r[iL] >= cur) act[r[iP]] = (act[r[iP]] || 0) + 1 }
    const byName = {}; for (const [g, r] of Object.entries(DP.p)) (byName[r[nmI]] = byName[r[nmI]] || []).push(g);
    for (const n of ["Myles Garrett", "T.J. Watt", "Micah Parsons", "Khalil Mack", "Nick Bosa", "Brian Burns", "Nik Bonitto", "Von Miller", "DeMarcus Ware", "Jared Allen", "Fred Warner", "Roquan Smith", "Bobby Wagner", "Cameron Heyward", "Aaron Donald", "Lavonte David", "Shaquille Leonard", "Haason Reddick", "Leonard Floyd", "Chandler Jones"])
      for (const g of byName[n] || []) { const x = R.p[g]; console.log(`edge check: ${n} · ${DP.p[g][iP]} → ${E.has(g) ? "EDGE" : "stays"} · ${x ? `edge ${x[0]} / off ${x[1]} / interior ${x[2]} weeks · ${x[3]} sacks in ${x[4]} games` : "no chart weeks"}`) }
    const viaSacks = R.edge.filter(g => { const x = R.p[g], n = x[0] + x[1] + x[2]; return x[0] / n < 0.5 });
    console.log(`edge: by the sacks check: ${viaSacks.map(g => (DP.p[g] || [g])[0]).join(", ")}`);
    const u = await api("PUT", "/api/pack/p2000_nfl-edge", { raw: true, body: gzipSync(Buffer.from(JSON.stringify(R))), headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
    await api("PUT", "/api/pack-index", { body: { "p2000_nfl-edge": { sha: u.sha, bytes: u.bytes, at: Date.now() } } });
    const msg = `NFL edge · ${R.edge.length} edge players ${R.first}–${R.through} (roster ${Object.entries(lab).map(([k, v]) => k + " " + v).join(", ")}) · this season ${Object.entries(act).map(([k, v]) => k + " " + v).join(", ")} · ${viaSacks.length} by the sacks check · ${(u.bytes / 1024).toFixed(0)} KB`;
    console.log(`::notice title=NFL edge::${msg}`); await report(true, msg); return }
  if (MODE === "awhist") { const { buildAwHist } = await import("./awhist.mjs"); const { gzipSync } = await import("node:zlib");
    const now = new Date(), cur = now.getUTCMonth() >= 2 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
    const getPack = async n => { const r = await fetch(SITE + "/api/pack/" + n, { headers: { Authorization: "Bearer " + sess.token } }); return r.ok ? r.json() : null };
    const R = await buildAwHist({ site: SITE, token: sess.token, getPack, cur, log: x => console.log(x) });
    let kb = 0; const DRY = (process.env.PROBE || "").trim() === "dry"; if (!DRY) { const u = await api("PUT", "/api/pack/p2000_awards-hist", { raw: true, body: gzipSync(Buffer.from(JSON.stringify(R))), headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
      await api("PUT", "/api/pack-index", { body: { "p2000_awards-hist": { sha: u.sha, bytes: u.bytes, at: Date.now() } } }); kb = u.bytes / 1024 }
    const msg = `award winners · college ${Object.values(R.col).flat().filter(r => r[4]).length} lines · NFL ${Object.values(R.nfl).flat().filter(r => r[2]).length} matched · ${R.miss.length} missed${DRY ? " · dry run" : ` · ${kb.toFixed(0)} KB`}`;
    console.log(`::notice title=award winners::${msg}`); await report(true, msg); return }
  if (MODE === "recmap") { const { buildColRecMap, uploadColRecMap } = await import("./colrecmap.mjs");
    const now = new Date(), to = now.getUTCMonth() >= 7 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
    const b = await buildColRecMap({ site: SITE, token: sess.token, from: 2002, to, log: x => console.log(x) });
    const up = (process.env.PROBE || "").trim() === "dry" ? { bytes: 0 } : await uploadColRecMap({ api, d: b.d });
    const msg = `college recruit map · ${b.d.r.length} signees · ${b.d.sch.length} schools · ${b.d.from}–${b.d.to} · left out ${b.noSch} with no school, ${b.noLoc} with no coordinates · ${b.abroad} from abroad · ${b.calls} CFBD calls · ${(up.bytes / 1024).toFixed(0)} KB · by year ${JSON.stringify(b.per)}`;
    console.log(`::notice title=recmap::${msg}`); await report(true, msg); return }
  if (MODE === "cfbholes") { const { buildCfbHoles, uploadCfbHoles } = await import("./cfbholes.mjs");
    const now = new Date(), last = (now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1) - 1, spec = (process.env.PROBE || "").trim(), years = [];
    if (/^\d{4}-\d{4}$/.test(spec)) { const [a, b] = spec.split("-").map(Number); for (let y = a; y <= Math.min(b, last); y++) years.push(y) }
    else if (/^\d{4}(,\d{4})*$/.test(spec)) years.push(...spec.split(",").map(Number).filter(y => y <= last));
    else if (/^check:/.test(spec)) { const { checkCfbHoles } = await import("./cfbholes.mjs"); const [a, b] = spec.slice(6).split("-").map(Number); const ys = []; for (let y = a; y <= (b || a); y++) ys.push(y);
      const L = await checkCfbHoles({ site: SITE, token: sess.token, years: ys, log: x => console.log(x) });
      for (let i = 0, k = 0; i < L.length && k < 10; k++) { let s2 = ""; while (i < L.length && (s2 + L[i]).length < 5800) s2 += L[i++] + " | "; console.log(`::notice title=holes check ${k + 1}::${s2}`) }
      await report(true, `college stat holes check · ${ys.join(",")}`); return }
    else for (let y = 2004; y <= last; y++) years.push(y);
    const d = await buildCfbHoles({ site: SITE, token: sess.token, years, log: x => console.log(x) });
    const up = process.env.PREFETCH_DRY === "1" ? { bytes: 0, packs: 0 } : await uploadCfbHoles({ api, out: d.out });
    for (let i = 0, k = 0; i < d.sum.length && k < 8; k++) { let s = ""; while (i < d.sum.length && (s + d.sum[i]).length < 5800) s += d.sum[i++] + " | "; console.log(`::notice title=college stat holes ${k + 1}::${s}`) }
    await report(true, `college stat holes · ${Object.keys(d.out).length} seasons · ${d.calls} calls · ${up.packs} packs, ${(up.bytes / 1024).toFixed(0)} KB`); return }
  if (MODE === "colgap") { const { buildColGap, uploadColGap } = await import("./colgap.mjs");
    let hand = []; try { hand = (await (await fetch(SITE + "/data/col-injuries.json")).json()).p || [] } catch { }
    let d; try { d = await buildColGap({ site: SITE, token: sess.token, hand }) } catch (e) { console.log(`::warning title=college gaps failed::${String(e && e.stack || e).slice(0, 3000)}`); throw e }
    let up = { bytes: 0 }; try { up = await uploadColGap({ api, data: d }) } catch (e) { console.log(`::warning title=college gaps upload failed::${String(e && e.message || e).slice(0, 1500)}`) }
    const n = Object.keys(d.p).length, gaps = Object.values(d.p).reduce((a, r) => a + r[2].length, 0);
    console.log(`::notice title=college gaps::${d.players} players · ${d.teamSeasons} team-seasons · ${d.calls} CFBD calls${d.stopped ? " (stopped early, budget)" : ""} · ${n} players with a missed stretch · ${gaps} stretches · ${(up.bytes / 1024).toFixed(0)} KB`);
    const C = d.check.map(c => `${c[0]} ${c[1]} (by hand: ${c[2]}): ${c[3] ? `last played ${c[3][0]} vs ${c[3][1]}, missed ${c[3][2]}${c[3][3] ? " to season end" : ""}` : "no gap seen"}`);
    for (let i = 0, k = 0; i < C.length && k < 6; k++) { let s = ""; while (i < C.length && (s + C[i]).length < 5800) s += C[i++] + " | "; console.log(`::notice title=college gaps check ${k + 1}::${s}`) }
    console.log(`::notice title=college gaps unplaced::${d.miss.join(", ").slice(0, 5800)}`);
    await report(true, `college gaps · ${n} players · ${gaps} stretches · ${d.calls} calls`); return }
  /* punts and returns, this season's file (Oct 28): every weekly run refreshes the season being played; finished seasons are kept (~18 CFBD calls) */
  if (MODE === "weekly") { try { const { buildPunts } = await import("./cfbpunt.mjs");
      const getIndex = async () => { try { const r = await fetch(SITE + "/api/pack-index", { headers: { Authorization: "Bearer " + sess.token } }); return r.ok ? (await r.json()).packs : null } catch { return null } };
      const d = await buildPunts({ site: SITE, token: sess.token, api, getIndex, log: x => console.log(x) }); const c = d.seasons[d.seasons.length - 1];
      console.log(`::notice title=punts::${c ? `${c.y}: ${c.plays} punts` : "nothing new"} · ${d.calls} CFBD calls`) } catch (e) { console.log(`::warning title=punts failed::${String(e && e.message || e).slice(0, 1500)}`) } }
  /* the college record book (job/cfbrecords.mjs), every weekly run — its header always said so, but no schedule ran it: the lists stood still from Nov 25 to Dec 15
     (data audit #11: Jeremiah Smith 44 touchdowns for 47). ~6 calls; the single games stay as the slow run made them; never fails the run */
  if (MODE === "weekly") { try { await cfbRecords() } catch (e) { console.log(`::warning title=college records failed::${String(e && e.message || e).slice(0, 1500)}`) } }
  /* college tacklers, this season's file (Nov 29 — the owner: "Weekly, with the Tuesday run (Recommended)"): job/cfbtklrun.mjs, the same build
     as MODE=probe PROBE=cfbtkl; finished seasons are kept; a short rebuild keeps the live file; never fails the run */
  if (MODE === "weekly") { try { const { run } = await import("./cfbtklrun.mjs"); const d = await run({ site: SITE, log: x => console.log(x) });
      console.log(`::notice title=college tacklers::${(d.out || []).join(" | ").slice(0, 1500) || "nothing new"}`) } catch (e) { console.log(`::warning title=college tacklers failed::${String(e && e.message || e).slice(0, 1500)}`) } }
  /* "In their stadium" on NFL team pages (Nov 7, job/nflstad.mjs): every weekly run, or MODE=nflstad by hand → pack p2000_nflstad. Paused 11:27 am
     until the IR list was done (the owner: "don't redo the stadium search until ive finished your whole list"); back on at 1 pm with his lookups counted */
  if (MODE === "nflstad" || MODE === "weekly") { try { const { buildStadiums } = await import("./nflstad.mjs"); const { gzipSync } = await import("node:zlib");
      const now = new Date(), y = now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1, fx = await fetch(SITE + "/data/nfl-injuries.json").then(r => r.ok ? r.json() : null).catch(() => null), d = await buildStadiums({ to: y, fixes: fx && fx.p });
      if (Object.keys(d.t).length < 30) throw new Error(`only ${Object.keys(d.t).length} teams — not published`);
      const gz = gzipSync(Buffer.from(JSON.stringify({ nflstad: d }))), r = await api("PUT", "/api/pack/p2000_nflstad", { raw: true, body: gz, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
      await api("PUT", "/api/pack-index", { body: { p2000_nflstad: { sha: r.sha, bytes: r.bytes, at: Date.now() } } });
      console.log(`::notice title=stadiums::${Object.keys(d.t).length} teams through ${d.through} · ${(r.bytes / 1024).toFixed(0)} KB`) }
    catch (e) { console.log(`::warning title=stadiums failed::${String(e && e.stack || e).slice(0, 2000)}`); if (MODE === "nflstad") throw e }
    if (MODE === "nflstad") { await report(true, "stadiums"); return } }
  /* style matchups (Oct 25, job/stylepack.mjs): every weekly run, or MODE=style by hand → pack p2000_cfbstyle */
  if (MODE === "style" || MODE === "weekly") { try { const { buildStyle } = await import("./stylepack.mjs"); const { gzipSync } = await import("node:zlib");
      const now = new Date(), y = now.getUTCMonth() >= 2 ? now.getUTCFullYear() : now.getUTCFullYear() - 1, d = await buildStyle({ site: SITE, token: sess.token, year: y });
      const gz = gzipSync(Buffer.from(JSON.stringify({ cfbstyle: d }))), r = await api("PUT", "/api/pack/p2000_cfbstyle", { raw: true, body: gz, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
      await api("PUT", "/api/pack-index", { body: { p2000_cfbstyle: { sha: r.sha, bytes: r.bytes, at: Date.now() } } });
      console.log(`::notice title=style matchups::${Object.keys(d.t).length} teams through week ${d.wk} · ${d.calls} CFBD calls · ${(r.bytes / 1024).toFixed(0)} KB`) }
    catch (e) { console.log(`::warning title=style matchups failed::${String(e && e.stack || e).slice(0, 2000)}`); if (MODE === "style") throw e }
    if (MODE === "style") { await report(true, "style matchups"); return } }
  /* MODE=release: the data save (job/release.mjs, Nov 8) — the dry box lists and deletes nothing */
  if (MODE === "release") { const { runRelease } = await import("./release.mjs"); const dry = process.env.PREFETCH_DRY === "1";
    const R = await runRelease({ site: SITE, token: sess.token, job: JOB, dry });
    console.log(`::notice title=release::${dry ? "dry run · " : ""}${R.checked} on the list · ${R.passed} passed the check · ${R.stayed} stay · ${R.deleted} ${dry ? "would be" : ""} released${(R.skipEg || []).length ? " · skipped e.g. " + R.skipEg.join(" ‖ ") : ""}${(R.stayEg || []).length ? " · stays e.g. " + R.stayEg.join(" ‖ ") : ""}`);
    await report(true, `release${dry ? " (dry run)" : ""} · ${R.deleted} packs ${dry ? "would go" : "released"} · ${R.stayed} stay`); return }
  /* MODE=probe: single-feature checks in a browser (job/probe.mjs, job/probes.mjs), results as notices on the run; PROBE picks them */
  if (MODE === "probe") { const { runProbes } = await import("./probe.mjs"); const browser = await chromium.launch();
    try { await runProbes({ browser, site: SITE, token: sess.token, only: process.env.PROBE || "" }) } finally { await browser.close() } return }
  /* MODE=look: only the look check (job/look.mjs), on the page set by PAGE_PATH */
  /* MODE=crawl: the weekly crawl (job/crawl.mjs, Nov 8) — every view of both boards and the deep views and additions; reported as its own run */
  /* MODE=sitemap (Dec 2): the full site map — every box on every page and profile tab, read inside (job/sitemapfull.mjs); output in the run log */
  if (MODE === "sitemap") { const { siteMapFull } = await import("./sitemapfull.mjs"); const browser = await chromium.launch(); const M = await siteMapFull({ browser, site: SITE, token: sess.token }); await browser.close();
    console.log(`::notice title=sitemap::${M.views} views read · ${M.bytes} bytes`); return }
  if (MODE === "crawl") { const { crawlCheck, crawlMsg } = await import("./crawl.mjs"); const browser = await chromium.launch(); const C = await crawlCheck({ browser, site: SITE, token: sess.token, ...(PAGE && PAGE !== "/" ? { pages: [[PAGE, "football"], ["/cbb" + PAGE, "basketball"]] } : {}) });   /* PAGE_PATH "/lab/?nav2" crawls both Labs with the new header (Nov 10) */ await browser.close();
    await api("POST", "/api/job/report", { body: { kind: "crawl", ok: C.ok, message: crawlMsg(C), detail: C } });
    console.log(`::${C.ok ? "notice" : "warning"} title=crawl::${crawlMsg(C).replace(/[\r\n]+/g, " ")}`); for (const p of C.problems.slice(0, 40)) console.log("  " + p); return }
  if (MODE === "look") { const browser = await chromium.launch(); const L = await lookCheck({ browser, site: SITE, token: sess.token, page: PAGE }); await browser.close();
    await api("POST", "/api/job/report", { body: { kind: "look", ok: L.ok, message: lookMsg(L), detail: L } });
    /* Oct 11: also put the result on the run itself, so it can be read from GitHub without opening the site */
    console.log(`::${L.ok ? "notice" : "warning"} title=look ${PAGE}::${lookMsg(L).replace(/[\r\n]+/g, " ")}`); return }
  /* (Dec 19; the owner, 8:49 am: "we should just be pulling new data and game data") a catch-up with no FBS game started since 12 hours before
     the last one (p<Y>_rcv's time, written by every catch-up and weekly run) stops here: one call. Without that time, or the game list, it runs as before */
  if (SUNDAY_CATCHUP) { try { const now = new Date(), season = now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
      const ixr = await fetch(SITE + "/api/pack-index", { headers: { Authorization: "Bearer " + sess.token } }), ix = ixr.ok ? (await ixr.json()).packs : null, last = ix && ix[`p${season}_rcv`] && ix[`p${season}_rcv`].at;
      const r = last ? await fetch(SITE + "/api/cfbd?path=" + encodeURIComponent(`/games?year=${season}&seasonType=both&classification=fbs`), { headers: { Authorization: "Bearer " + sess.token } }) : null;
      const G = r && r.ok ? await r.json() : null;
      if (Array.isArray(G) && G.length) { const since = last - 432e5, fresh = G.filter(g => g.completed && Date.parse(g.startDate) > since);
        if (!fresh.length) { const msg = `catch-up skipped: no FBS game finished since the last one (${new Date(last).toISOString().slice(0, 16)} UTC)`; console.log(`::notice title=catch-up::${msg}`); await report(true, msg); return }
        console.log(`::notice title=catch-up::${fresh.length} FBS game${fresh.length === 1 ? "" : "s"} since the last one: ${fresh.slice(0, 8).map(g => `${g.awayTeam} at ${g.homeTeam}`).join(", ")}${fresh.length > 8 ? " …" : ""}`) } }
    catch (e) { console.log("catch-up check: " + e.message + " (runs as before)") } }
  /* college coaches' 4th-down calls this season (Nov 16, job/colcalls.mjs): Sunday catch-ups and the weekly run; never fails the run */
  if (SUNDAY_CATCHUP || MODE === "weekly") { try { const now = new Date(), season = now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
      const { colCallsSeason } = await import("./colcalls.mjs"); const R = await colCallsSeason({ site: SITE, token: sess.token, api, season });
      if (R) console.log(`college calls: ${R.name} · ${R.teams} teams · ${R.weeks} weeks · ${(R.bytes / 1024).toFixed(0)} KB`) } catch (e) { console.log("college calls: " + e.message) } }
  /* the live version's files seed the build, so unchanged history isn't downloaded again */
  let seed = {};
  if (MODE !== "history" && MODE !== "prefetch" && MODE !== "pbpfill") {
    try {
      const meta = await api("GET", "/api/snap-meta", { token: sess.token });
      for (const name of Object.keys((meta && meta.files) || {})) {
        const r = await fetch(SITE + "/api/snap/" + name, { headers: { Authorization: "Bearer " + sess.token } });
        if (r.ok) seed[name] = await r.text();   /* kept as text: parsed in the page, one file at a time (Nov 29) */
      }
      console.log(`seeded from ${meta && meta.current || "nothing"} (${Object.keys(seed).length} files)`);
    } catch (e) { console.log("no live version to seed from:", e.message) }
  }

  /* Nov 29: every builder run since Nov 28 3:07 pm ET ended "Target page, context or browser has been closed" about 30 s in — the page itself
     died. A larger heap for the page, and a line when it dies, so the run says why */
  const browser = await chromium.launch({ args: ["--js-flags=--max-old-space-size=6144"] });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.on("pageerror", e => console.log("page error:", e.message));
  page.on("crash", () => console.log("::warning title=page crashed::the board page's renderer died (out of memory is the usual cause) at " + new Date().toISOString()));
  const T0 = Date.now(), step = m => console.log(`[${((Date.now() - T0) / 1000).toFixed(1)} s] ${m}`);
  /* Oct 31: a builder line that starts "[builder] ::notice title=…::" or "::warning" goes on the run as its own annotation (the college play-by-play
     additions' before → after line, cgNotice in the page) — the "builder messages" annotation keeps only the first 6 and last 4 lines */
  const BLOG = []; page.on("console", m => { const t = m.text(); if (/^\[builder\] ::(notice|warning) /.test(t)) { console.log(t.slice(10)); return }
    if (/^\[builder\]/.test(t)) { console.log(t); if (BLOG.length < 400) BLOG.push(t) } });
  await page.goto(SITE + "/404");                                     // any page on the site, to set storage
  await page.evaluate(t => { localStorage.clear(); localStorage.setItem("cfbTok", t) }, sess.token);
  /* MODE=qb with seasons in the probe box (Nov 5 — the owner, 8:23 pm: "ok" to building past college seasons' play-by-play packs): those seasons'
     p<Y>_pbp only, e.g. "2021,2022,2023" (?pbpy=) */
  const PBPY = MODE === "qb" && /^\d{4}(,\d{4})*$/.test(process.env.PROBE || "") ? process.env.PROBE : "";
  await page.goto(`${SITE}${PAGE}?builder=${MODE}${SUNDAY_CATCHUP ? "&catchup=1" : ""}${PBPY ? "&pbpy=" + PBPY : ""}`, { waitUntil: "domcontentloaded" });
  step("page loaded");
  await page.waitForFunction(() => typeof window.__BUILDER_SEED === "function" || window.__BUILDER, null, { timeout: 120000 });
  step("builder ready");
  /* a page without the prefetch hook would take "prefetch" for an ordinary build — stop before it starts */
  /* a page-only builder the page doesn't know yet (Nov 5: the first cfbpick run reached the Lab page before the deploy carried its hook, fell
     through to the full build and spent 640 CFBD calls): stop before anything is uploaded */
  if (["nflpick", "cfbpick", "fproj"].includes(MODE)) { await page.waitForFunction(() => typeof go === "function", null, { timeout: 60000 }).catch(() => null);
    if (!(await page.evaluate(m => typeof go === "function" && go.toString().includes('BUILDER==="' + m + '"'), MODE).catch(() => false))) { await browser.close(); throw new Error(`${MODE}: ${PAGE} has no ${MODE} builder yet — is the change deployed?`) } }
  if (MODE === "prefetch" && !(await page.evaluate(() => window.__PREFETCH_V === 1))) { await browser.close(); throw new Error(`prefetch: ${PAGE} has no prefetch hook (window.__PREFETCH_V) — is the Lab change live?`) }
  if (MODE === "pbpfill" && !(await page.evaluate(() => window.__PBPFILL_V === 1))) { await browser.close(); throw new Error(`pbpfill: ${PAGE} has no fill hook (window.__PBPFILL_V) — is the Lab change live?`) }
  /* Nov 29: the whole seed went over as one parsed object (59 MB of JSON, millions of values) and the browser connection died mid-call,
     every builder run since Nov 28 3:07 pm ET. Now each file goes over as plain text and is parsed in the page */
  step(`seeding ${Object.keys(seed).length} files, ${(Object.values(seed).reduce((a, t) => a + t.length, 0) / 1e6).toFixed(1)} MB`);
  for (const [name, txt] of Object.entries(seed)) {
    const ok = await page.evaluate(([n, t]) => { try { (window.__SEEDQ = window.__SEEDQ || {})[n] = JSON.parse(t); return true } catch (e) { return false } }, [name, txt]);
    if (!ok) console.log(`seed file ${name} isn't readable JSON, left out`);
    seed[name] = null;
  }
  await page.evaluate(() => { const s = window.__SEEDQ || {}; window.__SEEDQ = null; return window.__BUILDER_SEED && window.__BUILDER_SEED(s) });
  step("seeded");

  let lastStage = "";
  const deadline = Date.now() + LIMIT_MIN * 60e3;
  /* how long each stage takes (Oct 3: "how would we speed them up" — measure first): stage names grouped by what comes before
     a colon or a count ("Run detail 2026: 5 of 120" → "Run detail 2026"), timed to the 5-second poll */
  const grp = st => String(st || "").split(":")[0].replace(/\d+ of \d+/, "").trim() || "start";
  let gNow = "loading the board", gAt = Date.now();
  const tick = st => { const g = grp(st); if (g !== gNow) { STAGES[gNow] = (STAGES[gNow] || 0) + (Date.now() - gAt); gNow = g; gAt = Date.now() } };
  let B;
  for (;;) {
    B = await page.evaluate(() => window.__BUILDER || null);
    if (B && (B.done || B.error)) break;
    if (B && B.stage && B.stage !== lastStage) { lastStage = B.stage; tick(B.stage); console.log(`… ${B.stage}${B.progress != null ? ` (${Math.round(B.progress * 100)}%)` : ""}`) }
    if (Date.now() > deadline) { tick("(timed out)"); throw new Error(`Timed out after ${LIMIT_MIN} min at "${lastStage}"`); }
    await new Promise(r => setTimeout(r, 5000));
  }
  tick("(done)");
  if (B.error) throw new Error("Board reported: " + B.error);
  B = await page.evaluate(() => { const b = window.__BUILDER; return { fileNames: b.fileNames || [], packNames: b.packNames || [], coverage: b.coverage, finishedThrough: b.finishedThrough, note: b.note } });
  /* MODE=prefetch: the page is ready; hand it the paths one at a time (job/prefetch.mjs). Each kept answer is uploaded as it comes, and the
     pack index is written once at the end. */
  if (MODE === "prefetch") {
    if (!(await page.evaluate(() => typeof window.__PREFETCH === "function"))) throw new Error("prefetch: the page didn't set up window.__PREFETCH");
    const cur = await page.evaluate(() => CURYEAR);
    if (cur !== PF.pageSeason()) throw new Error(`prefetch: the page's season ${cur} isn't the job's ${PF.pageSeason()} — stopped`);
    const putPack = async (n, gz) => api("PUT", `/api/pack/${n}`, { raw: true, body: gz, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
    const putIndex = async ix => api("PUT", "/api/pack-index", { body: ix });
    const R = await PF.runPrefetch({ page, list: PFS.list, idx: PFS.idx, left: cfbdLeft, putPack, putIndex, deadline: deadline - 10 * 60e3, log: x => console.log(x) });
    for (const [g, v] of Object.entries(R.perGroup)) console.log(`::notice title=prefetch ${g}::${PF.GROUP_NAME[g] || g} · ${v.stored} already kept · ${v.proxyKept} from the proxy's kept copy · ${v.fetched} fetched from CFBD · ${v.empty} empty · ${v.errors} failed · ${v.calls} CFBD calls`);
    console.log(`::${R.stop && !/floor|time/.test(R.stop) ? "warning" : "notice"} title=prefetch::${R.packs} packs uploaded (${(R.kb / 1024).toFixed(1)} MB) · ${R.calls} CFBD calls${R.left != null ? ` · about ${R.left.toLocaleString()} left` : ""}${R.stop ? ` · stopped: ${R.stop}` : " · list finished"}${R.indexFailed ? " · PACK INDEX WRITE FAILED" : ""}`);
    B.note = `prefetch · ${R.packs} answers kept · ${R.stored} already kept · ${R.calls} CFBD calls${R.stop ? ` · stopped: ${R.stop}` : ""}`; B.packNames = []; PFS.R = R }
  /* MODE=pbpfill: one season at a time (job/pbpfill.mjs); each season's packs go up as they come, the pack index once at the end */
  if (MODE === "pbpfill") {
    if (!(await page.evaluate(() => typeof window.__PBPFILL === "function"))) throw new Error("pbpfill: the page didn't set up window.__PBPFILL");
    const cur = await page.evaluate(() => CURYEAR); const { pageSeason } = await import("./prefetch.mjs");
    if (cur !== pageSeason()) throw new Error(`pbpfill: the page's season ${cur} isn't the job's ${pageSeason()} — stopped`);
    const putPack = async (n, gz) => api("PUT", `/api/pack/${n}`, { raw: true, body: gz, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
    const putIndex = async ix => api("PUT", "/api/pack-index", { body: ix });
    const R = await PBF.M.runFill({ page, plan: PBF.plan, idx: PBF.idx, left: cfbdLeft, getPack: PBF.getPack, putPack, putIndex, deadline: Math.min(deadline, started + 310 * 60e3) - 10 * 60e3, log: x => console.log(x), used0: PBF.AR.calls });
    for (const x of R.seasons) console.log(`::${x.err ? "warning" : "notice"} title=pbpfill ${x.y}::${((x.err ? "ERROR " + x.err + " · " : "") + (x.line || x.skip || "") + (x.packs && x.packs.length ? " · uploaded " + x.packs.join(", ") : "") + (x.calls != null ? ` · ${x.calls} CFBD calls · ${x.sec}s` : "")).replace(/[\r\n]+/g, " ").slice(0, 3900)}`);
    const bad = R.seasons.filter(x => x.err).length;
    console.log(`::${bad || R.indexFailed || (R.stop && !/budget|floor|time/.test(R.stop)) ? "warning" : "notice"} title=pbpfill::${R.packs} packs uploaded (${(R.kb / 1024).toFixed(1)} MB; ${R.bc} fetched answers not re-kept as builder-cache packs — the proxy and the archive have them) · ${R.calls} CFBD calls (${R.proxyKept} answers from the proxy's kept copies)${bad ? ` · ${bad} season(s) with errors` : ""}${R.stop ? ` · stopped: ${R.stop}` : " · every planned season done"}${R.indexFailed ? " · PACK INDEX WRITE FAILED" : ""}`);
    B.note = `pbpfill · archive ${PBF.AR.packs} packs, ${PBF.AR.mb.toFixed(1)} MB, ${PBF.AR.calls} calls${PBF.AR.stop ? ` (stopped: ${PBF.AR.stop})` : ""} · ${R.seasons.filter(x => x.packs && x.packs.length).map(x => x.y).join(" ") || "no seasons"} filled · ${R.calls} CFBD calls${R.stop ? ` · stopped: ${R.stop}` : ""}`; B.packNames = []; PBF.R = R }
  /* Oct 12: finished-season answers the page saved this run (BC_NEW, see apiFin) go up in every mode, so the next run reads them instead of CFBD */
  { const extra = await page.evaluate(() => { try { const P = window.__PACKS = window.__PACKS || {}; const L = []; for (const [k, v] of Object.entries(typeof BC_NEW === "object" ? BC_NEW : {})) if (!P[k]) { P[k] = v; L.push(k) } return L } catch (e) { return [] } });
    if (extra.length) { B.packNames = [...B.packNames, ...extra]; console.log(`saved for next runs: ${extra.length} finished-season answers`) } }

  /* files come out of the page one at a time (a whole build at once can be too big to hand over) */
  const version = new Date().toISOString().replace(/[-:]/g, "").slice(0, 13) + "-" + MODE;   // e.g. 20260926T1430-live
  const names = B.fileNames;
  if (!names.length && !PACKS_ONLY.includes(MODE)) throw new Error("The board finished but produced no files");
  let bytes = 0;
  for (const name of names) {
    const txt = await page.evaluate(n => JSON.stringify(window.__FILES[n]), name);
    const gz = gzipSync(Buffer.from(txt));
    bytes += gz.length;
    await api("PUT", `/api/snap/${version}/${name}`, { raw: true, body: gz, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
    console.log(`uploaded ${name} (${(gz.length / 1024).toFixed(0)} KB)`);
  }

  /* detail packs: overwritten in place, then listed in one index */
  const index = {}, held = [];
  /* a pack under 40% of its last size is held back (Oct 6: an empty NFL schedule went out once) */
  let prevIx = {}, ssTok = null; try { const ss = await api("POST", "/api/job/session"); ssTok = ss && ss.token; const r = await fetch(SITE + "/api/pack-index", { headers: { Authorization: "Bearer " + ssTok } }); if (r.ok) prevIx = (await r.json()).packs || {} } catch { }
  /* Oct 28: a season's grade detail also comes as pieces (p<season>_res-ds<k>, written by the page's resShards). They're listed in that
     season's p<season>_res-dsix (each piece's sha), not in the pack index, and a piece whose sha matches the last list isn't uploaded again. */
  const DS = /^(p\d{4})_res-ds(\d+)$/, dsPrev = {}, dsNew = {}; let dsPut = 0, dsSame = 0;
  const dsPrevOf = async pre => { if (!(pre in dsPrev)) { dsPrev[pre] = null; try { const r = await fetch(`${SITE}/api/pack/${pre}_res-dsix`, { headers: { Authorization: "Bearer " + ssTok } }); if (r.ok) dsPrev[pre] = (await r.json()).res || null } catch { } } return dsPrev[pre] };
  for (const name of B.packNames) {
    let txt = await page.evaluate(n => JSON.stringify(window.__PACKS[n]), name);
    /* Nov 5 (5:24 pm, P2-20): grade row weights never go to browsers; the Team mix sums go to p<Y>_res-mix-model (job/mixw.mjs) */
    { const wm = MIXW.RES_W.exec(name); if (wm) { const o = JSON.parse(txt), res = o && o.res;
      if (wm[2] === "board" && res) { const mp = MIXW.mixPack(res), mgz = gzipSync(Buffer.from(JSON.stringify({ res: mp })));
        await api("PUT", `/api/pack/${wm[1]}_res-mix-model`, { raw: true, body: mgz, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
        console.log(`team mix sums: ${wm[1]}_res-mix-model · ${Object.keys(mp.p).length} players (${(mgz.length / 1024).toFixed(0)} KB)`) }
      const n = MIXW.stripW(wm[2], res); if (n) { txt = JSON.stringify(o); console.log(`${name}: ${n} row weights taken out`) } } }
    const gz = gzipSync(Buffer.from(txt));
    { const dm = DS.exec(name); if (dm) { if (held.includes(`${dm[1]}_res-detail`)) continue; const sha = createHash("sha256").update(gz).digest("hex").slice(0, 16), k = +dm[2], pv = await dsPrevOf(dm[1]);
      if (pv && Array.isArray(pv.s) && pv.s[k] === sha) dsSame++; else { await api("PUT", `/api/pack/${name}`, { raw: true, body: gz, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } }); dsPut++ }
      (dsNew[dm[1]] = dsNew[dm[1]] || [])[k] = sha; continue } }
    const was = prevIx[name] && prevIx[name].bytes; if (was > 4096 && gz.length < .4 * was) { held.push(name); console.log(`HELD ${name}: ${gz.length} bytes vs ${was} last time`); continue }
    const r = await api("PUT", `/api/pack/${name}`, { raw: true, body: gz, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
    index[name] = { sha: r.sha, bytes: r.bytes, at: Date.now() };
  }
  for (const [pre, s] of Object.entries(dsNew)) {
    /* the list goes out only when every piece is there and the season's whole detail file wasn't held back */
    if (held.includes(`${pre}_res-detail`) || s.length < 2 || s.some(x => !x)) { console.log(`::warning title=detail pieces::${pre}: list not updated (${held.includes(`${pre}_res-detail`) ? "detail held back" : "pieces missing"})`); continue }
    const gz = gzipSync(Buffer.from(JSON.stringify({ res: { n: s.length, s, at: Date.now() } })));
    const r = await api("PUT", `/api/pack/${pre}_res-dsix`, { raw: true, body: gz, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
    index[`${pre}_res-dsix`] = { sha: r.sha, bytes: r.bytes, at: Date.now() };
  }
  if (dsPut || dsSame) console.log(`detail pieces: ${dsPut} uploaded, ${dsSame} unchanged`);
  if (held.length) B.note = (B.note || MODE) + ` · HELD BACK (under 40% of last size): ${held.join(", ")}`;
  /* Oct 11: the run's logs can't be read from here, so what went wrong goes on the run as annotations — held packs and the builder's own
     messages (first and last few, and how many) */
  if (held.length) console.log(`::warning title=held packs::${held.join(", ")}`);
  /* (Refine 2, audit 2 D2-05) the first 6 and the last 4 — or all of them when there are 10 or fewer (7–9 lines printed the middle ones twice) */
  if (BLOG.length) console.log(`::notice title=builder messages (${BLOG.length})::${(BLOG.length > 10 ? [...BLOG.slice(0, 6), "…", ...BLOG.slice(-4)] : BLOG).join(" | ").replace(/[\r\n]+/g, " ").slice(0, 3500)}`);
  if (Object.keys(index).length) {
    await api("PUT", "/api/pack-index", { body: index });
    const mb = Object.values(index).reduce((a, x) => a + x.bytes, 0) / 1048576;
    console.log(`detail packs: ${B.packNames.length} uploaded (${mb.toFixed(1)} MB)`);
    console.log(`::notice title=packs::${Object.entries(index).map(([n, x]) => `${n} ${Math.round(x.bytes / 1024)} KB`).join(", ").slice(0, 3000)}`);
  }
  await browser.close();

  if (PACKS_ONLY.includes(MODE)) {          // packs only — the shared data version is unchanged
    const mins = ((Date.now() - started) / 60e3).toFixed(1);
    console.log(`coaches: ${B.packNames.join(", ")} · ${mins} min`);
    if (MODE === "prefetch") { await report(!PFS.R.stop || /floor|time/.test(PFS.R.stop), B.note); return }
    if (MODE === "pbpfill") { await report(!PBF.R.indexFailed && !PBF.R.seasons.some(x => x.err), B.note); return }
    await report(true, `${B.note || MODE} · ${B.packNames.length} pack${B.packNames.length === 1 ? "" : "s"}`); return;
  }
  const pub = await api("POST", "/api/snap/publish", { body: { version, files: names, coverage: B.coverage || {}, finishedThrough: B.finishedThrough || 0, note: B.note || MODE } });
  const mins = ((Date.now() - started) / 60e3).toFixed(1);
  console.log(`published ${version} · fingerprint ${pub.fingerprint} · ${mins} min`);
  await report(true, `${B.note || MODE} · ${names.length} files, ${(bytes / 1048576).toFixed(1)} MB${B.packNames.length ? ` · ${B.packNames.length} detail packs` : ""} · fingerprint ${pub.fingerprint}`, { version, coverage: B.coverage })
  /* the board's summary for pages that show the board without loading it (Nov 10 — job/boardsum.mjs), made from the version just published */
  try { const { boardSum } = await import("./boardsum.mjs"); const r = await boardSum({ site: SITE, jobToken: JOB, page: "/", want: version, chromium, log: x => console.log(x) });
    console.log(`::notice title=board summary::${r.rows} rows · ${r.kb} KB · version ${r.snap}`) } catch (e) { console.log(`::warning title=board summary not made::${String(e && e.message || e).slice(0, 500)}`) };
  /* the look check once a day, not after every game-day update (Oct 9: ~3 min of Actions time each, up to 26 runs on a Saturday; a layout
     break doesn't need catching every 30 minutes). Standalone "look" runs are unaffected. */
  let lookDue = MODE === "live";
  if (lookDue) { try { const h = await api("GET", "/api/job/health"); lookDue = !(h.jobs || []).some(j => j.kind === "look" && Date.now() - j.finished_at < 20 * 36e5)   /* Oct 11: a failing look re-ran after every game-day update (3 min of Actions each); now once a day either way */ } catch (e) { } }
  /* Oct 11: every look run right after a game-day publish timed out waiting for the tabs, while a standalone look minutes later passed
     (34 views, all clear) — give Cloudflare's store the minute or two it takes to spread a publish before looking */
  if (lookDue) await new Promise(r => setTimeout(r, 120000));
  if (lookDue) { try { const browser2 = await chromium.launch(); 
    /* (Dec 24) with its own sign-in, as a member sees it: the build's (__datajob) skips every kept copy, so the look check waited on the source, paid for the calls and reported "slow data call … (miss)" that no member had */
    const own = await api("POST", "/api/job/session", { body: { who: "probe" } });
    const L = await lookCheck({ browser: browser2, site: SITE, token: own.token, page: PAGE }); await browser2.close();
    await api("POST", "/api/job/report", { body: { kind: "look", ok: L.ok, message: lookMsg(L), detail: L } }) } catch (e) { console.log("look check: " + e.message) } }
}

main().catch(async e => {
  console.error("FAILED:", e.message);
  await report(false, e.message.slice(0, 900));
  process.exit(1);
});
