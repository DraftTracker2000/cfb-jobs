/* The yearly baseball job (Dec 21, 2026; docs/boards/baseball.md). Once a year, after Retrosheet's December release:
   1. clone Chadwick Baseball Bureau's GitHub copy of Retrosheet onto this runner (about 2.5 GB, nothing kept: the runner is wiped after);
   2. build the tables (job/mlbtables.mjs) and refuse to upload if the self-check against Retrosheet's game logs misses more than a handful;
   3. put the league's official numbers on the seasons and careers where they differ (job/mlbofficial.mjs, from Retrosheet's own list);
   4. deal the same rows out again man by man, 96 small files, so a player's page opens one (job/mlbmen.mjs, Dec 23);
   5. write the thirteen packs p2000_mlb-… and the 96 with the job token. They are the admin's and the job's only (src/api/packs.js, `_mlb-`, Dec 21).
   dry = build and report, write nothing. Nothing here calls a paid API. */
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { execFileSync } from "node:child_process"; import { gzipSync } from "node:zlib";
import { buildMlbTables, leaguesOff } from "./mlbtables.mjs"; import { buildMlbPlays } from "./mlbplays.mjs"; import { checkPack, say } from "./impossible.mjs"; import { applyOfficial } from "./mlbofficial.mjs"; import { splitMen, checkMen } from "./mlbmen.mjs";

const REPO_URL = process.env.MLB_REPO || "https://github.com/chadwickbureau/retrosheet";   /* MLB_REPO: a local copy, for a dry run */
const MAX_OFF = 20;   /* Dec 21 build: 3 of 217,642 games with a team line differ from the game logs (one RBI or one double play, Retrosheet's own two files) */

export async function runMlb({ site, jobToken, dry = false, from = 1895, log = console.log }) {
  const t0 = Date.now(), dir = fs.mkdtempSync(path.join(os.tmpdir(), "retro-"));
  try {
    execFileSync("git", ["clone", "--depth", "1", "--quiet", REPO_URL, dir], { stdio: "inherit", timeout: 30 * 60 * 1000 });
    const rel = JSON.parse(fs.readFileSync(path.join(dir, "RELEASE.json"), "utf8"));
    log(`::notice title=mlb::Retrosheet ${rel.name} (${rel.release}) cloned in ${Math.round((Date.now() - t0) / 1000)} s`);
    const { packs, counts } = buildMlbTables(dir, { from, log: () => {} });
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
    /* the league's official numbers on the seasons and careers (Dec 22), after the checks above, which hold the plays to the box scores */
    const of = applyOfficial(packs, JSON.parse(fs.readFileSync(new URL("./mlb-official.json", import.meta.url), "utf8")), { log });
    log(`::notice title=mlb::official numbers: ${of.cells} on ${of.rows} seasons, ${of.filled} gaps filled, ${of.moved} left alone because ours has changed, ${of.noRow} without a season`);
    for (const p of Object.values(packs)) p.release = rel.release;
    /* every pack held to the shared list (job/impossible.mjs) before the first one is written, so a bad one never leaves half a set */
    const imp = Object.entries(packs).map(([n, o]) => { const r = checkPack(n, o); for (const w of r.warn) log("::warning title=mlb::" + w); return r.bad.length ? say(n, r.bad) : "" }).filter(Boolean); if (imp.length) throw new Error(imp.join(" | "));
    /* one small file for a player's page (Dec 23): the same rows, read back and held to the whole-league packs, or nothing is written */
    const men = splitMen(packs), mc = checkMen(packs, men.packs); if (mc.off.length) throw new Error(`players' files don't match the packs (${mc.off.length}: ${mc.off.slice(0, 5).join("; ")}) — nothing written`);
    const kb = Object.values(men.packs).map(o => gzipSync(Buffer.from(JSON.stringify(o))).length / 1024).sort((a, b) => a - b); for (const p of Object.values(men.packs)) p.release = rel.release;
    log(`::notice title=mlb::players' files: ${kb.length}, ${mc.rows} rows all matching, ${kb[0].toFixed(0)} to ${kb[kb.length - 1].toFixed(0)} KB`); Object.assign(packs, men.packs);
    const auth = { Authorization: "Bearer " + jobToken }, index = {};
    for (const [n, o] of Object.entries(packs)) { const gz = gzipSync(Buffer.from(JSON.stringify(o)));
      if (!/_mlb-[mx]\d\d$/.test(n)) log(`${n}: ${(gz.length / 1024).toFixed(0)} KB gzipped`);
      if (dry) continue;
      const r = await fetch(site + "/api/pack/" + n, { method: "PUT", body: gz, headers: { ...auth, "x-encoding": "gzip", "Content-Type": "application/json" } });
      if (!r.ok) throw new Error(`pack ${n}: ${r.status}`); const x = await r.json(); index[n] = { sha: x.sha, bytes: x.bytes, at: Date.now() } }
    if (!dry) { const r = await fetch(site + "/api/pack-index", { method: "PUT", body: JSON.stringify(index), headers: { ...auth, "Content-Type": "application/json" } }); if (!r.ok) throw new Error("pack index " + r.status) }
    log(`::notice title=mlb::${dry ? "dry run — nothing written" : Object.keys(index).length + " packs written"} · ${Math.round((Date.now() - t0) / 1000)} s in all`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }) } }
