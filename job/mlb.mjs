/* The yearly baseball job (Dec 21, 2026; docs/boards/baseball.md). Once a year, after Retrosheet's December release:
   1. clone Chadwick Baseball Bureau's GitHub copy of Retrosheet onto this runner (about 2.5 GB, nothing kept: the runner is wiped after);
   2. build the tables (job/mlbtables.mjs) and refuse to upload if the self-check against Retrosheet's game logs misses more than a handful;
   3. put the league's official numbers on the seasons and careers where they differ (job/mlbofficial.mjs, from Retrosheet's own list);
   4. deal the same rows out again man by man, 96 small files, so a player's page opens one (job/mlbmen.mjs, Dec 23);
   5. write the thirteen packs p2000_mlb-… and the small ones with the job token. They are the admin's and the job's only (src/api/packs.js, `_mlb-`, Dec 21).
   dry = build and report, write nothing. Nothing here calls a paid API. */
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { execFileSync } from "node:child_process"; import { gzipSync, gunzipSync } from "node:zlib";
import { buildMlbTables, leaguesOff } from "./mlbtables.mjs"; import { buildMlbPlays } from "./mlbplays.mjs"; import { checkPack, say } from "./impossible.mjs"; import { applyOfficial } from "./mlbofficial.mjs"; import { splitMen, checkMen } from "./mlbmen.mjs"; import { buildDeep, deepPacks, addLike, addLeaders } from "./mlbdeep.mjs"; import { buildTeams, teamCheck, teamPacks } from "./mlbteams.mjs"; import { leadPacks } from "./mlblead.mjs"; import { dayPacks, daysCheck } from "./mlbdays.mjs"; import { buildPages, pagesCheck, clutchPack } from "./mlbpages.mjs"; import { legacyPacks, legacyCheck } from "./mlblegacy.mjs"; import { SPLIT, V } from "./mlbdeep.mjs";

const REPO_URL = process.env.MLB_REPO || "https://github.com/chadwickbureau/retrosheet";   /* MLB_REPO: a local copy, for a dry run */
const MAX_OFF = 20;   /* Dec 21 build: 3 of 217,642 games with a team line differ from the game logs (one RBI or one double play, Retrosheet's own two files) */

export async function runMlb({ site, jobToken, dry = false, from = 1895, log = console.log }) {
  const t0 = Date.now(), dir = fs.mkdtempSync(path.join(os.tmpdir(), "retro-"));
  try {
    execFileSync("git", ["clone", "--depth", "1", "--quiet", REPO_URL, dir], { stdio: "inherit", timeout: 30 * 60 * 1000 });
    const rel = JSON.parse(fs.readFileSync(path.join(dir, "RELEASE.json"), "utf8"));
    log(`::notice title=mlb::Retrosheet ${rel.name} (${rel.release}) cloned in ${Math.round((Date.now() - t0) / 1000)} s`);
    const { packs, counts, spots } = buildMlbTables(dir, { from, log: () => {} });
    const c = counts.check, pc = counts.pcheck || { games: 0, off: 0 };
    log(`::notice title=mlb::${counts.games.reg} regular-season and ${counts.games.post} postseason games, ${counts.players} players · game-log check ${c.matched}/${c.games} (${c.off} off) · pitchers vs batters ${pc.games - pc.off}/${pc.games}`);
    if (c.off > MAX_OFF || c.missing || pc.off) { for (const x of c.offList.slice(0, 20)) log(x); throw new Error(`self-check failed (${c.off} off, ${c.missing} missing, ${pc.off} pitcher lines off) — nothing written`) }
    /* a season's league is its team's (Dec 23: since 1997 it came from the file a man's first game was in, so 19,126 National League seasons could say AL, and the other way round) */
    const lgOff = leaguesOff(packs); if (lgOff.length) throw new Error(`${lgOff.length} seasons in the wrong league (${lgOff.slice(0, 5).join("; ")}) — nothing written`);
    /* parks and hands (Dec 22): every game must name a known park, and every batter's season, both hands added up, must be his own line */
    const pl = buildMlbPlays(dir, { from, tables: packs }), q = pl.counts;
    log(`::notice title=mlb::parks and hands: ${q.games} games, ${q.noPark} without a park, ${q.siteFixed} parks corrected, ${q.siteOff.length} at odds with the game log · ${q.pa} plate appearances · batter seasons ${q.check.ok}/${q.check.rows}, pitcher seasons ${q.pcheck.ok}/${q.pcheck.rows}`);
    for (const x of q.siteOff.slice(0, 20)) log("park to look up: " + x);   /* a new one is written as the game has it, and named here */
    if (q.siteOff.length > MAX_OFF || q.noPark || Object.keys(q.unknownPark).length || q.check.off.length > MAX_OFF || q.pcheck.off.length > MAX_OFF) throw new Error(`parks and hands self-check failed (${q.siteOff.length} parks at odds with the log, ${q.noPark} no park, ${Object.keys(q.unknownPark).join(" ")}, ${q.check.off.length} batters, ${q.pcheck.off.length} pitchers) — nothing written`);
    Object.assign(packs, pl.packs);
    /* everything a player's page needs beyond his lines (Dec 23): every play read with the bases and the score kept. Held to the final score of every game and to every man's season line, before the official numbers go on */
    const dr = buildDeep(dir, { from }), dq = dr.counts, dp = deepPacks(dr, packs, dir), db = dp.check.bad;
    log(`::notice title=mlb::every play: ${dq.pa} plate appearances, final scores right ${dq.scoreOk}/${dq.scoreGames}, seasons matching their line ${dp.check.ok}/${dp.check.rows}, ${dp.men} men, ${dp.ties} family ties`); for (const x of db.slice(0, 20)) log(x);
    if (dq.scoreGames - dq.scoreOk > MAX_OFF || db.length > MAX_OFF) throw new Error(`every play: self-check failed (${dq.scoreGames - dq.scoreOk} scores, ${db.length} seasons) — nothing written`);
    /* every game of every season (Dec 23): each man's games added up again and held to his season */
    const lk = dp.logCheck; log(`::notice title=mlb::game logs: ${lk.games} games, seasons matching their line ${lk.ok}/${lk.rows}`); for (const x of lk.bad.slice(0, 20)) log(x); if (lk.bad.length > MAX_OFF) throw new Error(`game logs: ${lk.bad.length} seasons don't add up — nothing written`);
    /* the clubs (Dec 23): every box score again, by club, held to the season tables and to its own men */
    const ppl = packs["p2000_mlb-people"].p, tr = buildTeams(dir, { from, throws: id => ppl[id]?.[6] || "" }), tc = teamCheck(tr, packs);
    log(`::notice title=mlb::clubs: ${tc.games} club games, seasons matching ${tc.ok}/${tc.seasons}, ${tc.forfeits} off by a forfeit or a protest, ${tc.old} before 1901, championship series between division winners ${tc.lcsOk}/${tc.lcs}`); for (const x of tc.bad.slice(0, 20)) log(x); if (tc.bad.length || tc.old > 40 || tc.forfeits > 80) throw new Error(`clubs: ${tc.bad.length} seasons don't match (${tc.forfeits} forfeits, ${tc.old} before 1901) — nothing written`);
    /* the league's official numbers on the seasons and careers (Dec 22), after the checks above, which hold the plays to the box scores */
    const of = applyOfficial(packs, JSON.parse(fs.readFileSync(new URL("./mlb-official.json", import.meta.url), "utf8")), { log });
    log(`::notice title=mlb::official numbers: ${of.cells} on ${of.rows} seasons, ${of.filled} gaps filled, ${of.moved} left alone because ours has changed, ${of.noRow} without a season`);
    addLeaders(dp.packs["p2000_mlb-league"], packs); { const [h, a] = addLike(dp.packs, packs, dr); log(`ten careers like his: ${h} hitters, ${a} pitchers`) } for (const p of Object.values(packs)) p.release = rel.release;
    /* every pack held to the shared list (job/impossible.mjs) before the first one is written, so a bad one never leaves half a set */
    const imp = Object.entries(packs).map(([n, o]) => { const r = checkPack(n, o); for (const w of r.warn) log("::warning title=mlb::" + w); return r.bad.length ? say(n, r.bad) : "" }).filter(Boolean); if (imp.length) throw new Error(imp.join(" | "));
    /* one small file for a player's page (Dec 23): the same rows, read back and held to the whole-league packs, or nothing is written */
    const men = splitMen(packs), mc = checkMen(packs, men.packs); if (mc.off.length) throw new Error(`players' files don't match the packs (${mc.off.length}: ${mc.off.slice(0, 5).join("; ")}) — nothing written`);
    const kb = Object.values(men.packs).map(o => gzipSync(Buffer.from(JSON.stringify(o))).length / 1024).sort((a, b) => a - b); for (const p of Object.values(men.packs)) p.release = rel.release;
    log(`::notice title=mlb::players' files: ${kb.length}, ${mc.rows} rows all matching, ${kb[0].toFixed(0)} to ${kb[kb.length - 1].toFixed(0)} KB`); Object.assign(packs, men.packs);
    { const k = Object.entries(dp.packs).filter(([n]) => /-d\d+$/.test(n)).map(([, o]) => gzipSync(Buffer.from(JSON.stringify(o))).length / 1024).sort((a, b) => a - b); log(`::notice title=mlb::deep files: ${k.length}, ${k[0].toFixed(0)} to ${k[k.length - 1].toFixed(0)} KB, ${(k.reduce((a, b) => a + b) / 1024).toFixed(0)} MB in all`); for (const p of Object.values(dp.packs)) p.release = rel.release; Object.assign(packs, dp.packs) }
    { const k = Object.values(dp.logs).map(o => { o.release = rel.release; return gzipSync(Buffer.from(JSON.stringify(o))).length / 1024 }).sort((a, b) => a - b); log(`::notice title=mlb::game log files: ${k.length}, ${k[0].toFixed(0)} to ${k[k.length - 1].toFixed(0)} KB, ${(k.reduce((a, b) => a + b) / 1024).toFixed(0)} MB in all`); Object.assign(packs, dp.logs) }
    { const tp = teamPacks(tr, packs, JSON.parse(fs.readFileSync(new URL("./mlb-parkbook.json", import.meta.url), "utf8"))), k = Object.values(tp).map(o => { o.release = rel.release; return gzipSync(Buffer.from(JSON.stringify(o))).length / 1024 }).sort((a, b) => a - b); log(`::notice title=mlb::clubs' files: ${k.length}, up to ${k[k.length - 1].toFixed(0)} KB, ${(k.reduce((a, b) => a + b) / 1024).toFixed(0)} MB in all`); Object.assign(packs, tp) }
    /* the leaderboards (Dec 23), from the finished tables: the first man on every list has to be the mark the league file calls the best */
    { const L = leadPacks(packs, packs["p2000_mlb-league"], packs, spots), q = L.counts; if (q.firstsOff.length) throw new Error(`leaders: ${q.firstsOff.length} of ${q.firsts} lists start with the wrong man (${q.firstsOff.slice(0, 5).join("; ")}) — nothing written`); for (const p of Object.values(L.packs)) p.release = rel.release; log(`::notice title=mlb::leaders: ${q.seasons} seasons, ${q.firsts} lists all starting with the league's best mark, ${q.career} careers, ${q.best} seasons, ${q.clubs} club seasons`); Object.assign(packs, L.packs) }
    /* each man's days with each club (Dec 24), held to every box score read again */
    { const X = dayPacks(dr, packs), q = daysCheck(X, dir), z = Object.values(X).reduce((a, o) => a + gzipSync(Buffer.from(JSON.stringify(o))).length, 0); log(`::notice title=mlb::days with a club: ${q.rows} men and clubs, ${Object.keys(X).length} files, ${(z / 1024).toFixed(0)} KB`); for (const b of q.bad.slice(0, 20)) log(b); if (q.bad.length) throw new Error(`days with a club: ${q.bad.length} don't match — nothing written`); Object.assign(packs, X) }
    /* the league-wide pages (Dec 24): October, records, managers, parks, club against club, every game's score and box. Held to the season tables and October's own logs; zipped as they're made, because there are about 1,080 */
    const zipped = {}; { const kb = {}, emit = (n, o) => { o.release = rel.release; const z = zipped[n] = gzipSync(Buffer.from(JSON.stringify(o)), { level: 9 }), k = n.replace("p2000_mlb-", "").replace(/\d+$/, " files"); (kb[k] ??= []).push(z.length / 1024) }, P = buildPages(dir, packs, { from, emit, book: JSON.parse(fs.readFileSync(new URL("./mlb-parkbook.json", import.meta.url), "utf8")) }), q = pagesCheck(P, packs, dir);
      for (const x of q.bad.slice(0, 20)) log("pages: " + x); if (q.bad.length) throw new Error(`pages: ${q.bad.length} seasons or October series don't match — nothing written`); for (const [n, o] of Object.entries(clutchPack(dp.packs, SPLIT, V))) emit(n, o);
      /* fielding and LegacyScore (Dec 24): every glove since 1895, then every career. The innings at each spot are held to the club's own */
      { const g = n => JSON.parse(gunzipSync(zipped["p2000_mlb-" + n])), Y = legacyPacks(dir, packs, { ballpark: g("ballpark"), oct: g("oct"), awards: JSON.parse(fs.readFileSync(new URL("./mlb-awards.json", import.meta.url), "utf8")), from }), w = legacyCheck(Y, packs); for (const x of w.bad.slice(0, 20)) log("fielding: " + x); if (w.bad.length) throw new Error(`fielding and LegacyScore: ${w.bad.length} don't add up — nothing written`);
        for (const [n, o] of Object.entries(Y.packs)) emit(n, o); log(`::notice title=mlb::fielding: ${Y.F.length} men, spots and seasons, ${Y.zoned} with where the balls went; innings right at ${w.ok} club spots, within 3 in 100 at ${w.near}, thin at ${w.thin} before 1950 · LegacyScore: ${Y.L.length} careers`) }
      log(`::notice title=mlb::pages: ${P.C.games} games, ${q.ok}/${q.seasons} club seasons and ${q.sOk}/${q.series} October series right; ${Object.entries(kb).map(([k, L]) => `${k} ${L.length > 1 ? L.length + " of up to " : ""}${Math.max(...L).toFixed(0)} KB`).join(", ")}`) }
    const auth = { Authorization: "Bearer " + jobToken }, index = {};
    for (const [n, o] of [...Object.entries(packs), ...Object.entries(zipped)]) { const gz = Buffer.isBuffer(o) ? o : gzipSync(Buffer.from(JSON.stringify(o)));
      if (!/_mlb-([mxdglwsbcfy]\d+|[tu][a-z\d]{3})$/.test(n)) log(`${n}: ${(gz.length / 1024).toFixed(0)} KB gzipped`);
      if (dry) continue;
      const r = await fetch(site + "/api/pack/" + n, { method: "PUT", body: gz, headers: { ...auth, "x-encoding": "gzip", "Content-Type": "application/json" } });
      if (!r.ok) throw new Error(`pack ${n}: ${r.status}`); const x = await r.json(); if (!/_mlb-([sy]\d{4}|b\d{6})$/.test(n)) index[n] = { sha: x.sha, bytes: x.bytes, at: Date.now() } }   /* the days and boxes (1,074) are opened by name; in the index they would only make every visit read a longer list */
    if (!dry) { const r = await fetch(site + "/api/pack-index", { method: "PUT", body: JSON.stringify(index), headers: { ...auth, "Content-Type": "application/json" } }); if (!r.ok) throw new Error("pack index " + r.status) }
    log(`::notice title=mlb::${dry ? "dry run — nothing written" : Object.keys(index).length + " packs written"} · ${Math.round((Date.now() - t0) / 1000)} s in all`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }) } }
