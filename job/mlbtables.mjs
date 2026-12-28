/* Baseball's tables from Retrosheet's box scores (Dec 21, 2026 — the owner, 10:11 am: "we could probably start a baseball engine to start doing all
   the backend things"; the board: docs/boards/baseball.md).
   Source: Retrosheet, through Chadwick Baseball Bureau's GitHub copy (github.com/chadwickbureau/retrosheet), cloned onto the job's runner
   only; nothing raw is kept. Every pack carries Retrosheet's notice, word for word, and it shows wherever these numbers show.
   Read: the box-score files (seasons/<Y>/<Y>*.EB?), which hold one batting, pitching and fielding line per player for every game
   (checked Dec 21: 2026's 1,214 AL and 1,215 NL games, 1908's 622 and 622 — the same as the game logs). Wins, losses and saves come from
   each game's header (info,wp / lp / save). Team seasons come from the game logs (GL<Y>.TXT). People from reference/biofile0.csv.
   What counts: the American and National Leagues and the Federal League (1914–15) — the files lettered A, N and F — regular season
   (tiebreaker games, "playoff", count as regular season, as MLB counts them), and the postseason (files lettered E: wild card, division
   series, LCS, World Series) kept apart. All-Star and exhibition games are left out. Files lettered R (the Negro Leagues and others) are
   counted, not read, until the owner says whether they go in.
   A field Retrosheet doesn't know is written -1 in its box score (1908's batters' strikeouts, 1,248 lines): the season row adds up what is
   known and names the field in its last column ("SO"), so nothing unknown is passed off as zero.
   Self-check: every team-game's batting and pitching lines are added up and held against the game log's team line for the same game. */
import fs from "node:fs"; import path from "node:path";

/* elected after Retrosheet's file was made, by hand (the Hall's own site and ESPN, Dec 6, 2026: the Contemporary Era committee, both on all 16 ballots). Its next file will have them; a man in both is still one man */
/* his hometown as one line. Retrosheet writes the same Cuban city "Havana" and "La Habana": one name here, as on the map (tools/map-baseball.mjs); the province keeps its own */
export const born = o => [/^cuba$/i.test(o.birthcountry || "") && /^la habana$/i.test(o.birthcity || "") ? "Havana" : o.birthcity, o.birthstate, o.birthcountry].filter(Boolean).join(", ");
export const HALL = new Set(["baked002", "bochb002"]);   /* Dusty Baker, Bruce Bochy */
export const inHall = (id, o) => (o && o.HOF === "HOF") || HALL.has(id) ? 1 : 0;
export const NOTICE = "The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at \"www.retrosheet.org\".";
const POST = new Set(["worldseries", "lcs", "divisionseries", "wildcard"]);
/* men Retrosheet lists by a nickname that's a slur today go by their given names (the owner's yes, Dec 23, LA-B): eleven of them, 1895 to 1944 */
export const givenName = o => /^(nig|chink|jap)$/i.test(o.usename || "") ? (g => g.length === 1 ? (o.fullname || "").split(" ").slice(0, 2).map(x => x + ".").join(" ") : g || o.usename)((o.fullname || "").split(" ")[0]) : o.usename || "";
export const BAT = ["G", "PA", "AB", "R", "H", "2B", "3B", "HR", "RBI", "BB", "IBB", "SO", "HBP", "SH", "SF", "SB", "CS", "GDP"];
export const PIT = ["G", "GS", "CG", "SHO", "GF", "W", "L", "SV", "OUTS", "BF", "H", "2B", "3B", "HR", "R", "ER", "BB", "IBB", "SO", "HBP", "WP", "BK", "EROUTS"];   /* EROUTS: the outs of the games whose earned runs are known. A row with ER in its gaps (1903–06) has no ERA to show: ER belongs to EROUTS, never to OUTS */
const POS = ["", "P", "C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"];

/* a CSV line, quotes and all */
export function csv(l) { const o = []; let i = 0, cur = "", q = false; for (; i < l.length; i++) { const ch = l[i];
  if (q) { if (ch === '"') { if (l[i + 1] === '"') { cur += '"'; i++ } else q = false } else cur += ch }
  else if (ch === '"') q = true; else if (ch === ",") { o.push(cur); cur = "" } else cur += ch }
  o.push(cur); return o }

/* team names by year (teams.csv keeps one name across a few renames — the same fixes as tools/baseball/retro-days.mjs, checked Nov 12) */
function teamNames(REPO) { const T = {};
  for (const ln of fs.readFileSync(path.join(REPO, "reference", "teams.csv"), "utf8").split(/\r?\n/).slice(1)) { const c = csv(ln); if (c[0]) (T[c[0]] = T[c[0]] || []).push({ lg: c[1], city: c[2], nick: c[3], y0: +c[4], y1: +c[5] }) }
  const RENAME = { ANA: y => y >= 2005 ? "Los Angeles Angels" : null, TBA: y => y >= 2008 ? "Tampa Bay Rays" : null, CLE: y => y <= 1902 ? "Cleveland Blues" : y <= 1914 ? "Cleveland Naps" : y <= 2021 ? "Cleveland Indians" : null };
  return (code, y) => { if (RENAME[code] && RENAME[code](y)) return RENAME[code](y); const L = T[code] || []; const t = L.find(x => y >= x.y0 && y <= x.y1) || L[L.length - 1]; return t ? `${t.city} ${t.nick}`.trim().replace(/\bSt\.(?=\S)/g, "St. ") : code } }

/* Hands the people file has wrong (Dec 22, the Data Checker's find): fourteen men whose every season's roster says otherwise, and a second
   source agrees with the rosters. [bats, throws], "" = as the file has it. By hand. */
export const HAND_FIX = { broud101: ["", "L"], grifm101: ["L", ""], batef101: ["", "R"], millb113: ["R", ""], clarn101: ["L", ""], ryanj102: ["", "R"], vailb101: ["R", ""], rondh101: ["L", ""], martp002: ["L", ""], greea002: ["", "L"], peted002: ["R", ""], marcr001: ["B", ""], duraj001: ["", "R"], barnc002: ["", "L"] };
/* "Jr." as people know them (Dec 22). Retrosheet's people file has no "known as" field, and its December 2026 release added "Jr." to 20
   players whose November file didn't have it. Two are known that way (Lourdes Gurriel Jr., Victor Mesa Jr.); these 18 are not (Brooks
   Robinson, Eddie Mathews, Harmon Killebrew, CC Sabathia, Eppa Rixey …), so they show as the November file showed them. By hand. */
export const NOT_JR = new Set(["bailb801", "bradj102", "cox-c101", "daleb102", "dalep101", "donoj103", "ferra101", "haggb101", "hutsh101", "killh102", "kurth101", "mathe101", "rixee101", "robib104", "sabac001", "sleal101", "toddj102", "willt102"]);
export const jrOf = (id, full) => /\bJr\.?$/.test(full || "") && !NOT_JR.has(id) ? " Jr." : "";
const num = s => { const n = +s; return Number.isFinite(n) ? n : -1 };
/* a game log field: blank means not known (1895–97's logs have no team totals), not zero */
const gn = s => s === "" || s == null ? -1 : num(s);

/* every season row's league against its team's own that year (the game logs') */
export function leaguesOff(packs) { const lg = {}, off = []; for (const [y, L] of Object.entries(packs["p2000_mlb-teams"].y)) for (const r of L) lg[y + r[0]] = r[2];
  for (const [n, f] of [["bat", "p"], ["pit", "p"], ["post", "b"], ["post", "p"]]) for (const [id, L] of Object.entries(packs["p2000_mlb-" + n][f])) for (const r of L) if (lg[r[0] + r[1]] !== r[2]) off.push(`${id} ${r[0]} ${r[1]} ${r[2]}`); return off }
export function buildMlbTables(REPO, { from = 1895, to = 2100, log = console.log } = {}) {   /* 1895: the first season whose box scores are complete (Dec 22 — the owner, 12:41 am: "up to you on the question"; 1876–94 have none in the copy) */
  const t0 = Date.now(), S = path.join(REPO, "seasons"), tName = teamNames(REPO);
  const years = fs.readdirSync(S).filter(d => /^\d{4}$/.test(d)).map(Number).filter(y => y >= from && y <= to).sort((a, b) => a - b);
  const rows = { reg: {}, post: {} };   /* kind → "id|year|team" → { b: [..BAT], bu: Set, p: [..PIT], pu: Set, pos: {} , lg } */
  const counts = { games: { reg: 0, post: 0 }, skipped: {}, otherFiles: {}, check: { games: 0, matched: 0, missing: 0, off: 0, offList: [] } };
  const teamSeasons = {};   /* "year|team" → { lg, w, l, t, rs, ra, hw, hl } */
  const seen = new Set();

  for (const y of years) {
    const dir = path.join(S, String(y)), files = fs.readdirSync(dir);
    /* the game logs: team records, and the self-check's team lines */
    const GLT = {}; const gl = files.find(f => /^GL\d{4}\.TXT$/i.test(f));
    if (gl) for (const ln of fs.readFileSync(path.join(dir, gl), "latin1").split(/\r?\n/)) { if (!ln) continue; const c = csv(ln);
      const [date, nb, , vis, vlg, , home, hlg] = c, vs = +c[9], hs = +c[10];
      GLT[`${home}${date}${nb}`] = { vis, home, vs, hs, vo: c.slice(21, 38).map(gn), ho: c.slice(49, 66).map(gn), ver: gn(c[39]), her: gn(c[67]) };
      for (const [tm, lg, f, a, home_] of [[vis, vlg, vs, hs, 0], [home, hlg, hs, vs, 1]]) { const k = `${y}|${tm}`, T = teamSeasons[k] = teamSeasons[k] || { lg, w: 0, l: 0, t: 0, rs: 0, ra: 0, hw: 0, hl: 0 };
        if (!Number.isFinite(f) || !Number.isFinite(a)) continue; T.rs += f; T.ra += a;
        /* a forfeit (Dec 22, the Data Checker's find): the log's field 15 says who won it — V, H, or T = no decision — whatever the score was
           (the 1979 White Sox 73–87, 1971 Yankees 82–80) */
        const ff = String(c[14] || "").trim().toUpperCase(); let d = f - a; if (ff === "V" || ff === "H") { d = (ff === "H") === !!home_ ? 1 : -1; if (home_) counts.forfeits = (counts.forfeits || 0) + 1 } else if (ff === "T") d = 0;
        if (d > 0) { T.w++; if (home_) T.hw++ } else if (d < 0) { T.l++; if (home_) T.hl++ } else T.t++ } }
    for (const f of files.filter(f => /\.EB[A-Z]$/i.test(f)).sort()) {
      const L = f.slice(-1).toUpperCase();
      if (!"ANFE".includes(L)) { const n = (fs.readFileSync(path.join(dir, f), "latin1").match(/^id,/gm) || []).length; counts.otherFiles[L] = (counts.otherFiles[L] || 0) + n; continue }
      let G = null;
      const flush = () => { if (!G) return; const gt = (G.info.gametype || "").toLowerCase();
        let kind = null; if ("ANF".includes(L)) kind = !gt || gt === "regular" || gt === "playoff" ? "reg" : null; else kind = POST.has(gt) ? "post" : null;
        if (!kind) { counts.skipped[gt || "?"] = (counts.skipped[gt || "?"] || 0) + 1; return }
        if (seen.has(G.id)) { counts.skipped.dup = (counts.skipped.dup || 0) + 1; return } seen.add(G.id);
        counts.games[kind]++; game(G, y, kind, L) };
      for (const ln of fs.readFileSync(path.join(dir, f), "latin1").split(/\r?\n/)) { if (!ln) continue; const c = csv(ln);
        if (c[0] === "id") { flush(); G = { id: c[1], info: {}, b: [], p: [], d: [], dh: [] } }
        else if (!G) continue;
        else if (c[0] === "info") G.info[c[1]] = c[2] || ""; else if (c[0] === "start") { if (+c[5] === 10) G.dh.push(c) }
        else if (c[0] === "stat") { if (c[1] === "bline") G.b.push(c); else if (c[1] === "pline") G.p.push(c); else if (c[1] === "dline") G.d.push(c) } }
      flush() }
    /* the self-check against this season's game logs */
    function game(G, y, kind, L) {
      const team = [G.info.visteam, G.info.hometeam], lg = "ANF".includes(L) ? { A: "AL", N: "NL", F: "FL" }[L] : null;
      const R = rows[kind], app = {};
      const row = (id, side) => { const k = `${id}|${y}|${team[side]}`; app[k] = 1; return R[k] = R[k] || { b: Array(BAT.length).fill(0), bu: new Set(), p: Array(PIT.length).fill(0), pu: new Set(), pos: {}, lg: (teamSeasons[`${y}|${team[side]}`] || {}).lg || lg || "" } };
      const tb = [Array(15).fill(0), Array(15).fill(0)], ter = [0, 0];
      for (const c of G.b) { const side = +c[3], v = c.slice(6, 23).map(num), r = row(c[2], side);
        /* v: ab r h 2b 3b hr rbi sh sf hbp bb ibb k sb cs gdp int */
        const map = { AB: 0, R: 1, H: 2, "2B": 3, "3B": 4, HR: 5, RBI: 6, SH: 7, SF: 8, HBP: 9, BB: 10, IBB: 11, SO: 12, SB: 13, CS: 14, GDP: 15 };
        for (const [k, i] of Object.entries(map)) { if (v[i] < 0) r.bu.add(k); else r.b[BAT.indexOf(k)] += v[i] }
        /* PA (Dec 22): at-bats, walks, hit by pitch, sacrifices, sacrifice flies, interference — what is known added up. Sacrifice flies weren't
           counted before 1908, so an unknown one there is none; any other unknown part marks PA too. (It dropped the whole line before: 2,431
           player-seasons of 1901–06 had more at-bats than plate appearances.) */
        for (const i of [0, 10, 9, 7, 8, 16]) { if (v[i] >= 0) r.b[1] += v[i]; else if (!(i === 8 && y < 1908) && i !== 16) r.bu.add("PA") }
        /* the game log's team line order: ab h 2b 3b hr rbi sh sf hbp bb ibb k sb cs gdp */
        [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].forEach((i, j) => { tb[side][j] += v[i] < 0 ? NaN : v[i] }) }
      const bySide = [[], []]; for (const c of G.p) bySide[+c[3]].push(c);
      for (const side of [0, 1]) { const P = bySide[side].sort((a, b) => +a[4] - +b[4]);
        P.forEach((c, i) => { const v = c.slice(5, 22).map(num), r = row(c[2], side);
          /* v: outs noout bf h 2b 3b hr r er bb ibb k hbp wp bk sh sf */
          const map = { OUTS: 0, BF: 2, H: 3, "2B": 4, "3B": 5, HR: 6, R: 7, ER: 8, BB: 9, IBB: 10, SO: 11, HBP: 12, WP: 13, BK: 14 };
          for (const [k, j] of Object.entries(map)) { if (v[j] < 0) r.pu.add(k); else r.p[PIT.indexOf(k)] += v[j] }
          ter[side] += v[8] < 0 ? NaN : v[8]; if (v[8] >= 0 && v[0] >= 0) r.p[PIT.indexOf("EROUTS")] += v[0];
          r.p[0]++; if (i === 0) { r.p[1]++; if (P.length === 1) { r.p[2]++; if (v[7] === 0) r.p[3]++ } } else if (i === P.length - 1) r.p[4]++;
          if (c[2] === G.info.wp) r.p[5]++; if (c[2] === G.info.lp) r.p[6]++; if (c[2] === G.info.save) r.p[7]++ }) }
      for (const c of G.dh) row(c[1], +c[3]).dh = (row(c[1], +c[3]).dh || 0) + 1;   /* started as the designated hitter: the fielders' lines never say so */
      for (const c of G.d) { const r = row(c[2], +c[3]), p = +c[5]; if (p >= 1 && p <= 10) r.pos[p] = (r.pos[p] || 0) + 1 }   /* one game per position per game; seq rows for the same position count once */
      { const day = (G.info.date || "").replace(/\D/g, "") + (G.info.number || "0"); for (const k of Object.keys(app)) { R[k].b[0]++; if (!(R[k].last > day)) R[k].last = day } }   /* G: every game he's in a line of */
      /* pitchers against the other side's batters, same game: hits, homers, walks, strikeouts and runs allowed */
      { const bs = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]], ps = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]];
        for (const c of G.b) { const v = c.slice(6, 23).map(num); [2, 5, 10, 12, 1].forEach((i, j) => bs[+c[3]][j] += v[i] < 0 ? NaN : v[i]) }
        for (const c of G.p) { const v = c.slice(5, 22).map(num); [3, 6, 9, 11, 7].forEach((i, j) => ps[+c[3]][j] += v[i] < 0 ? NaN : v[i]) }
        const nm = ["H", "HR", "BB", "SO", "R"], bad = [];
        for (const s of [0, 1]) nm.forEach((n, j) => { if (Number.isFinite(bs[1 - s][j]) && Number.isFinite(ps[s][j]) && bs[1 - s][j] !== ps[s][j]) bad.push(`${s ? "home" : "vis"} pitchers ${n} ${ps[s][j]}≠${bs[1 - s][j]}`) });
        const ck = counts.pcheck = counts.pcheck || { games: 0, off: 0, offList: [] }; ck.games++; if (bad.length) { ck.off++; if (ck.offList.length < 5000) ck.offList.push(`${G.id} (${kind}): ${bad.join(", ")}`) } }
      if (kind !== "reg") return;
      const date = (G.info.date || "").replace(/\//g, ""), g = GLT_get(y, `${team[1]}${date}${G.info.number || "0"}`);
      counts.check.games++; if (!g) { counts.check.missing++; return }
      if (g.vo.every(x => x < 0) && g.ho.every(x => x < 0)) { counts.check.noLine = (counts.check.noLine || 0) + 1; return }   /* the log has no team line to hold it against */
      const off = []; for (const side of [0, 1]) { const o = side ? g.ho : g.vo; const names = ["AB", "H", "2B", "3B", "HR", "RBI", "SH", "SF", "HBP", "BB", "IBB", "SO", "SB", "CS", "GDP"];
        names.forEach((n, j) => { if (o[j] >= 0 && Number.isFinite(tb[side][j]) && o[j] !== tb[side][j]) off.push(`${side ? "home" : "vis"} ${n} ${tb[side][j]}≠${o[j]}`) });
        const ger = side ? g.her : g.ver;   /* earned runs charged to this side's pitchers: its own pitching block in the log */
        if (ger >= 0 && Number.isFinite(ter[side]) && ger !== ter[side]) off.push(`${side ? "home" : "vis"} pitchers ER ${ter[side]}≠${ger}`) }
      if (off.length) { counts.check.off++; if (counts.check.offList.length < 5000) counts.check.offList.push(`${G.id}: ${off.join(", ")}`) } else counts.check.matched++ }
    function GLT_get(_, k) { return GLT[k] }
    log(`${y}: ${counts.games.reg} regular, ${counts.games.post} postseason games so far`) }

  /* people (only those in a line we kept) */
  const bio = {}; { const L = fs.readFileSync(path.join(REPO, "reference", "biofile0.csv"), "latin1").split(/\r?\n/), H = csv(L[0]);
    for (const ln of L.slice(1)) { if (!ln) continue; const c = csv(ln), o = {}; H.forEach((h, i) => o[h] = c[i] || ""); const hf = HAND_FIX[o.id]; if (hf) { o.bats = hf[0] || o.bats; o.throws = hf[1] || o.throws } bio[o.id] = o } }
  const d8 = s => /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : (s || "");
  const ids = new Set(); for (const K of Object.values(rows)) for (const k of Object.keys(K)) ids.add(k.split("|")[0]);

  /* the packs */
  const head = { v: 1, t: Date.now(), from: years[0], thru: years[years.length - 1], src: "Retrosheet (Chadwick Baseball Bureau's copy)", notice: NOTICE };
  const posStr = pos => Object.entries(pos).sort((a, b) => b[1] - a[1]).map(([p, n]) => `${POS[p]}:${n}`).join(" ");
  const pack = (kind, which) => { const P = {}, at = new Map(); for (const [k, r] of Object.entries(rows[kind])) { const [id, y, tm] = k.split("|");
      if (which === "b" && !(r.b.slice(1).some(x => x) || Object.keys(r.pos).some(p => p !== "1") || !r.p[0])) continue;   /* a pitcher who never batted or fielded elsewhere has no batting row */
      if (which === "p" && !r.p[0]) continue;
      const vals = which === "b" ? r.b : r.p, gaps = [...(which === "b" ? r.bu : r.pu)].join(" ");
      const w = [+y, tm, r.lg, ...vals, ...(which === "b" ? [posStr(r.pos)] : []), gaps]; at.set(w, r.last || ""); (P[id] = P[id] || []).push(w) }
    for (const L of Object.values(P)) L.sort((a, b) => a[0] - b[0] || (at.get(a) < at.get(b) ? -1 : at.get(a) > at.get(b) ? 1 : a[1] < b[1] ? -1 : 1)); return P };
  /* (Dec 26, the Baseball Checker) a man with two clubs in a season: the clubs in the order he left them, so the last row is the club he finished with. By the club's letters, 83 of 2026's 189 traded men showed the old one */
  const bat = pack("reg", "b"), pit = pack("reg", "p"), pbat = pack("post", "b"), ppit = pack("post", "p");
  const BC = ["year", "team", "lg", ...BAT, "pos", "gaps"], PC = ["year", "team", "lg", ...PIT, "gaps"];
  /* careers: the regular-season rows added up; gaps carried */
  const sum = (L, n0, n) => { const s = Array(n).fill(0), g = new Set(); for (const r of L) { for (let i = 0; i < n; i++) s[i] += r[n0 + i]; for (const x of String(r[r.length - 1]).split(" ").filter(Boolean)) g.add(x) } return [...s, [...g].join(" ")] };
  const careers = { b: {}, p: {} }; for (const [id, L] of Object.entries(bat)) careers.b[id] = [L[0][0], L[L.length - 1][0], ...sum(L, 3, BAT.length)];
  for (const [id, L] of Object.entries(pit)) careers.p[id] = [L[0][0], L[L.length - 1][0], ...sum(L, 3, PIT.length)];
  /* the spot he played most that year, his starts as the designated hitter and his games on the mound counted in (Dec 24, the Baseball Checker's find: a season's list went by his career's: Betts in right in 2026, at short all year) */
  const spots = {}, gpOf = {}; for (const [k, r] of Object.entries(rows.reg)) { const [id, y] = k.split("|"), a = (spots[id] ??= {})[y] ??= {}, add = (p, n) => { if (n) { a[p] = (a[p] || 0) + n; const g = gpOf[id] ??= {}; g[p] = (g[p] || 0) + n } }; for (const [p, n] of Object.entries(r.pos)) if (p !== "1" && p !== "10") add(POS[p], n); add("DH", (r.dh || 0) + (r.pos[10] || 0)); add("P", r.p[0]) }
  const most = o => (Object.entries(o || {}).sort((a, b) => b[1] - a[1])[0] || [""])[0]; for (const Y of Object.values(spots)) for (const y in Y) Y[y] = most(Y[y]);
  const people = {}, search = [];
  for (const id of [...ids].sort()) { const o = bio[id] || {}, name = `${givenName(o)} ${o.lastname || ""}${o.lastname ? jrOf(id, o.fullname) : ""}`.trim() || id;   /* Ken Griffey Jr., not Ken Griffey twice */
    people[id] = [name, o.fullname || "", d8(o.birthdate), born(o), d8(o.deathdate), o.bats || "", o.throws || "", d8(o.debut_p), d8(o.last_p), inHall(id, o), /^\d{4}/.test(o.debut_p || "") && +o.debut_p.slice(0, 4) < years[0] ? 1 : 0];   /* last: 1 = his career began before the tables do, so the career line is a part, not the whole (Cy Young) */
    const B = bat[id] || [], P = pit[id] || []; let all = [...B, ...P]; if (!all.length) all = [...(pbat[id] || []), ...(ppit[id] || [])]; if (!all.length) continue;   /* Dec 23: a man who only ever played in October (Mark Kiger, 2006) can be found too */
    const y0 = Math.min(...all.map(r => r[0])), y1 = Math.max(...all.map(r => r[0]));
    const gp = {}; for (const r of B) for (const x of String(r[3 + BAT.length]).split(" ").filter(Boolean)) { const [p, n] = x.split(":"); gp[p] = (gp[p] || 0) + +n }
    if (!B.length && !P.length) for (const r of pbat[id] || []) for (const x of String(r[3 + BAT.length]).split(" ").filter(Boolean)) { const [p, n] = x.split(":"); gp[p] = (gp[p] || 0) + +n }
    const pg = P.reduce((s, r) => s + r[3], 0); if (pg) gp.P = Math.max(gp.P || 0, pg);
    const tg = {}; for (const r of all) tg[r[1]] = (tg[r[1]] || 0) + r[3];
    search.push([id, name, y0, y1, most(gpOf[id]) || most(gp), Object.entries(tg).sort((a, b) => b[1] - a[1])[0][0]]) }
  const teams = {}; for (const [k, T] of Object.entries(teamSeasons)) { const [y, tm] = k.split("|"); (teams[y] = teams[y] || []).push([tm, tName(tm, +y), T.lg, T.w, T.l, T.t, T.rs, T.ra, T.hw, T.hl]) }
  for (const L of Object.values(teams)) L.sort((a, b) => a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : b[3] - a[3]);
  const packs = {
    "p2000_mlb-people": { ...head, c: ["name", "full name", "born", "birthplace", "died", "bats", "throws", "debut", "last game", "hof", "cut"], p: people },
    "p2000_mlb-bat": { ...head, c: BC, p: bat },
    "p2000_mlb-pit": { ...head, c: PC, p: pit },
    "p2000_mlb-post": { ...head, cb: BC, cp: PC, b: pbat, p: ppit },
    "p2000_mlb-careers": { ...head, cb: ["first", "last", ...BAT, "gaps"], cp: ["first", "last", ...PIT, "gaps"], b: careers.b, p: careers.p },
    "p2000_mlb-teams": { ...head, c: ["team", "name", "lg", "W", "L", "T", "RS", "RA", "home W", "home L"], y: teams },
    "p2000_mlb-search": { ...head, c: ["id", "name", "first", "last", "pos", "team"], r: search } };
  counts.secs = Math.round((Date.now() - t0) / 1000); counts.players = ids.size;
  return { packs, counts, spots } }
