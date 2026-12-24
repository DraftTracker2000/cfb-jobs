/* NO PACK GOES OUT WITH AN IMPOSSIBLE NUMBER (BB-4, Dec 22, 2026 — the owner, 10:57 am, on the list it was on: "these all seem like functional things
   that are a must to do"). One shared list of things that can't be true: more hits than at-bats, more made than tried, more games than a season
   has. A job's pack is held to its lines at the moment it is written. A bad one is not written: the site keeps the copy it has, the run goes
   red and says which man, which season and which line. It never edits or drops a number.

   WHERE IT RUNS: job/build.mjs and job/cbb.mjs call guardWrites() once, at the top. From then on every PUT to /api/pack/<name> in that run goes
   through here, whichever file sends it. A pack no line names isn't even opened. A script that starts on its own (perf, findings, pcheck …)
   needs the same one line if its packs are to be checked.

   HOW A SPORT ADDS ITS LINES — in LINES below, under its own heading:
     { pack: /_cbb-something$/,            which packs, by name
       rows: table("p", "c"),              how to walk it (the shapes are below; or your own generator that yields { who, get, gaps })
       cant: [ ["made > tried", ["fgm", "fga"], g => g("fgm") > g("fga")] ] }
   Each line: what can't be true in a few words · the columns it reads · the test (true = impossible). g("col") is that row's number.
   - A row's own list of gaps names columns the source doesn't fully know: the number there is what IS known, so the truth can only be higher.
     Unless you say otherwise a line skips a row with any of its columns in gaps. A fourth item names the only columns whose gap excuses the
     row: over("IBB", "BB", ["BB"]) is excused by a gap in BB only; over() on its own is never excused. Excuse as little as the good packs allow: the
     948 careers with plate appearances too low (Dec 22) all had PA in gaps, and a line that skipped them would have let them through.
   - Write only what CAN'T be true, never what's unlikely. A record season, a shortened year or a trade must pass.
   - Run it on the packs as they are first (node tools/impossible.mjs <file or folder>): a line that fires on good data is a wrong line.
   - A line naming a column the pack doesn't have is a warning in the log, not a stop. */
import { gunzipSync } from "node:zlib";

/* ── shapes ── */
const getter = (cols, r) => { const ix = cols.ix || (Object.defineProperty(cols, "ix", { value: Object.fromEntries(cols.map((k, i) => [k, i])) }), cols.ix); return k => r[ix[k]] };
const gapsOf = (cols, r) => { const i = cols.indexOf("gaps"); return i < 0 || !r[i] ? null : new Set(String(r[i]).split(" ")) };
/* { [key]: { id: [[…], […]] }, [cols]: [names] } — many rows a man; label = the columns that name the row */
export const table = (key, cols, label = ["year", "team"]) => function* (o) { const c = o[cols]; for (const [id, L] of Object.entries(o[key] || {})) for (const r of L) { const get = getter(c, r); yield { who: [id, ...label.map(get)].filter(x => x != null).join(" "), get, gaps: gapsOf(c, r), cols: c } } };
/* { [key]: { id: […] } } — one row a man */
export const single = (key, cols) => function* (o) { const c = o[cols]; for (const [id, r] of Object.entries(o[key] || {})) yield { who: id, get: getter(c, r), gaps: gapsOf(c, r), cols: c } };
/* { [key]: { id: { year: { split: […] } } } } */
export const splits = (key, cols) => function* (o) { const c = o[cols]; for (const [id, Y] of Object.entries(o[key] || {})) for (const [y, S] of Object.entries(Y)) for (const [s, r] of Object.entries(S)) yield { who: `${id} ${y} ${s}`, get: getter(c, r), gaps: null, cols: c } };

/* ── baseball (the Baseball Builder) ── */
const over = (a, b, excuse = []) => [`${a} > ${b}`, [a, b], g => g(a) > g(b), excuse], below0 = cols => cols.map(k => [`${k} below zero`, [k], g => typeof g(k) === "number" && g(k) < 0, []]);
const HIT = [over("AB", "PA"), over("H", "AB"), ["2B+3B+HR > H", ["2B", "3B", "HR", "H"], g => g("2B") + g("3B") + g("HR") > g("H"), []], ["H+SO > AB", ["H", "SO", "AB"], g => g("H") + g("SO") > g("AB"), []]];
const BAT = [...HIT, over("HR", "R"), over("IBB", "BB", ["BB"]), over("GDP", "AB"), ["AB+BB+HBP > PA", ["AB", "BB", "HBP", "PA"], g => g("AB") + g("BB") + g("HBP") > g("PA"), []], over("SO", "PA"), ...below0(["G", "PA", "AB", "R", "H", "2B", "3B", "HR", "RBI", "BB", "IBB", "SO", "HBP", "SH", "SF", "SB", "CS", "GDP"])];
const PIT = [over("ER", "R"), over("GS", "G"), over("CG", "GS"), over("SHO", "CG"), over("HR", "H"), over("IBB", "BB", ["BB"]), over("SO", "BF", ["BF"]), over("EROUTS", "OUTS"), ["W+L > G", ["W", "L", "G"], g => g("W") + g("L") > g("G"), []], ["GS+GF > G", ["GS", "GF", "G"], g => g("GS") + g("GF") > g("G"), []], ["EROUTS < OUTS with nothing missing", ["EROUTS", "OUTS"], g => g("EROUTS") < g("OUTS"), ["ER"]], ...below0(["G", "GS", "CG", "SHO", "GF", "W", "L", "SV", "OUTS", "BF", "H", "R", "ER", "EROUTS", "HR", "BB", "IBB", "SO"])];
const SIDE = [...HIT, ["AB+BB+HBP > PA", ["AB", "BB", "HBP", "PA"], g => g("AB") + g("BB") + g("HBP") > g("PA"), []], ["directions > PA", ["pull", "mid", "oppo", "PA"], g => g("pull") + g("mid") + g("oppo") > g("PA")]];
const ZHR = ["LL", "LF", "LC", "CF", "RC", "RF", "RL"].map(z => "HR " + z);
/* ── football and basketball (the Data Fixer) ── their packs leave a number they don't know empty, so a line only reads a row where all its numbers are there */
const num = (g, ...K) => K.every(k => typeof g(k) === "number" && isFinite(g(k)));
const more = (a, b) => [`${a} > ${b}`, [a, b], g => num(g, a, b) && g(a) > g(b), []], most = (k, n, what) => [what || `${k} over ${n}`, [k], g => num(g, k) && g(k) > n, []];
/* rows under a path, "*" any key: at(["s", "*", "K", "*"], o => o.kCols, …) reads s[year].K[kicker]; one row there, or a list of them */
export const at = (path, colsOf, label = []) => function* (o) { const cols = colsOf(o) || []; const walk = function* (x, i, who) { if (x == null) return;
  if (i < path.length) { if (path[i] === "*") { for (const k of Object.keys(x)) yield* walk(x[k], i + 1, [...who, k]) } else yield* walk(x[path[i]], i + 1, who); return }
  if (!Array.isArray(x)) return; for (const r of Array.isArray(x[0]) ? x : [x]) { const get = getter(cols, r); yield { who: [...who, ...label.map(get)].filter(z => z != null).join(" "), get, gaps: null, cols } } }; yield* walk(o, 0, []) };
const FB = [more("cmp", "att"), ["cmp+int > att", ["cmp", "int", "att"], g => num(g, "cmp", "int", "att") && g("cmp") + g("int") > g("att"), []], more("ptd", "cmp"), more("snp", "tsnp"), most("fum", 9), ...below0(["cmp", "att", "ptd", "int", "sk", "car", "rtd", "tgt", "rec", "td", "fl", "fum"])];
const KB = ["u40", "40", "50", "55", "60"], KICK = [more("fgM", "fgA"), more("xpM", "xpA"), ...KB.map(b => more(b + "M", b + "A")), ...["wind", "cold", "wet", "q4", "clu"].map(b => more(b + "M", b + "A")), more("blocked", "fgA"), more("koTB", "ko"),
  ["made by distance > made", ["u40M", "40M", "50M", "fgM"], g => num(g, "u40M", "40M", "50M", "fgM") && g("u40M") + g("40M") + g("50M") > g("fgM"), []], most("long", 76), most("games", 21), ...below0(["fgM", "fgA", "xpM", "xpA", "ko", "koTB"])];
const PUNT = [more("in10", "in20"), more("in5", "in10"), more("in20", "punts"), more("tb", "punts"), more("blocked", "punts"), more("returned", "punts"), most("games", 21), ...below0(["punts", "gross", "in20", "tb", "blocked"])];
const SHOT = [more("fgm", "fga"), more("tpm", "tpa"), more("ftm", "fta"), more("tpm", "fgm"), more("tpa", "fga"), ...below0(["pts", "reb", "ast", "stl", "blk", "tov", "fgm", "fga", "tpm", "tpa", "ftm", "fta"])];
/* a box score with a typo in it (points that aren't its shots added up: 17 of 17,940 college team rows) mustn't hold a whole file back; one row in a hundred is a column out of place */
const adds = rows => function* (o) { let n = 0, off = 0, eg = ""; for (const { who, get: g } of rows(o)) { if (!num(g, "pts", "fgm", "tpm", "ftm")) continue; n++; if (Math.abs(g("pts") - 2 * g("fgm") - g("tpm") - g("ftm")) > .5) { off++; eg = eg || who } } yield { who: `${off} of ${n} rows${eg ? ", the first " + eg : ""}`, get: k => k === "n" ? n : off, gaps: null, cols: ["off", "n"] } };
const ADD = [["points aren't the shots added up, in more than one row in a hundred", ["off", "n"], g => g("off") >= 5 && g("off") > g("n") / 100, []]];
const CKC = ["name", "key", "team", "conf", "year", "a1", "a2", "a3", "m1", "m2", "m3", "pbpLong", "over", "xpA", "xpM", "fgA", "fgM", "long", "a4q", "m4q", "aClose", "mClose", "a1h", "m1h", "aIn", "mIn"];
/* (a touchdown with no carry or catch is real: a lateral) a college game log: { "gm_2026_Alabama": { d: { logs: { man: { game: { opp, wk, "passing_C/ATT": "18/27", … } } } } } } — the numbers are text, some of them two in one */
const CFL = { cmp: ["passing_C/ATT", 0, "passing_COMPLETIONS"], att: ["passing_C/ATT", 1, "passing_ATT"], ptd: ["passing_TD"], int: ["passing_INT"], car: ["rushing_CAR"], rtd: ["rushing_TD"], rec: ["receiving_REC"], rectd: ["receiving_TD"], fgM: ["kicking_FG", 0], fgA: ["kicking_FG", 1], xpM: ["kicking_XP", 0], xpA: ["kicking_XP", 1], solo: ["defensive_SOLO"], tot: ["defensive_TOT"], sacks: ["defensive_SACKS"] }, CFC = Object.keys(CFL);
const cfbLogs = function* (o) { for (const k of Object.keys(o)) { if (!/^gm_/.test(k)) continue; const L = ((o[k] || {}).d || {}).logs || {}; for (const id in L) for (const gm in L[id]) { const r = L[id][gm]; if (!r || typeof r !== "object") continue;
  const val = c => { const [key, i, alt] = CFL[c], v = r[key]; if (v == null) return alt && r[alt] != null ? +r[alt] : null; if (i == null) return +v; const p = String(v).split("/"); return p.length === 2 ? +p[i] : null }; yield { who: `${k.slice(3)} ${id} week ${r.wk} ${r.opp}`, get: val, gaps: null, cols: CFC } } } };
const SLP = ["snp", "tsnp", "dsnp", "tdsnp"];
const CARC = ["season", "team", "g", "gs", "min", "pts", "reb", "ast", "stl", "blk", "tov", "fgm", "fga", "tpm", "tpa", "ftm", "fta"];
export const LINES = [
  { pack: /_mlb-bat$/, rows: table("p", "c"), cant: [...BAT, ["more than 165 games", ["G"], g => g("G") > 165]] },   /* the most anyone has played is 165 (Maury Wills, 1962, three tiebreakers) */
  { pack: /_mlb-pit$/, rows: table("p", "c"), cant: [...PIT, ["more than 165 games", ["G"], g => g("G") > 165]] },
  { pack: /_mlb-post$/, rows: table("b", "cb"), cant: BAT }, { pack: /_mlb-post$/, rows: table("p", "cp"), cant: PIT },
  { pack: /_mlb-careers$/, rows: single("b", "cb"), cant: [...BAT, over("first", "last")] }, { pack: /_mlb-careers$/, rows: single("p", "cp"), cant: [...PIT, over("first", "last")] },
  { pack: /_mlb-teams$/, rows: table("y", "c", ["team"]), cant: [["more than 167 games", ["W", "L", "T"], g => g("W") + g("L") + g("T") > 167], over("home W", "W"), over("home L", "L")] },
  { pack: /_mlb-people$/, rows: single("p", "c"), cant: [["last game before the first", ["debut", "last game"], g => !!g("debut") && !!g("last game") && g("last game") < g("debut")], ["played before he was born", ["born", "debut"], g => !!g("born") && !!g("debut") && g("debut") < g("born")], ["a throwing hand that isn't one", ["throws"], g => !["L", "R", "B", ""].includes(g("throws"))], ["a batting side that isn't one", ["bats"], g => !["L", "R", "B", ""].includes(g("bats"))]] },
  { pack: /_mlb-(bat|pit)hand$/, rows: splits("p", "c"), cant: SIDE },
  { pack: /_mlb-parkhand$/, rows: splits("y", "c"), cant: [over("AB", "PA"), over("H", "AB"), ["2B+3B+HR > H", ["2B", "3B", "HR", "H"], g => g("2B") + g("3B") + g("HR") > g("H"), []], ["homers by direction > homers", [...ZHR, "HR"], g => ZHR.reduce((s, k) => s + g(k), 0) > g("HR")]] },
  { pack: /_mlb-parks$/, rows: single("p", "c"), cant: [over("first", "last")] },

  /* ── football, college and pro (the Data Fixer) ── */
  { pack: /_nfl-logs-\d{4}$/, rows: table("p", "cols", ["week", "opp"]), cant: FB },
  /* the three games of 1999 and 2000 the play-by-play is missing have no targets (41 lines); every season since 2003 has them all (2003–08 since Dec 23, job/nfltargets.mjs) */
  { pack: /_nfl-logs-(200[3-9]|20[1-9]\d)$/, rows: table("p", "cols", ["week", "opp"]), cant: [more("rec", "tgt")] }, { pack: /_nfl-logs-(1999|200[0-2])$/, rows: table("p", "cols", ["week", "opp"]), cant: [["rec > tgt", ["rec", "tgt"], g => g("tgt") > 0 && g("rec") > g("tgt"), []]] },
  { pack: /_nfl-def-\d{4}$/, rows: table("p", "cols", ["week", "opp"]), cant: [most("sk", 9), most("int", 6), ...below0(["solo", "ast", "tfl", "sk", "qbh", "int", "pd", "ff", "td", "fr"])] },
  { pack: /_nfl-kick(-now)?$/, rows: at(["s", "*", "K", "*"], o => o.kCols, ["name"]), cant: KICK }, { pack: /_nfl-kick(-now)?$/, rows: at(["s", "*", "P", "*"], o => o.pCols, ["name"]), cant: PUNT },
  { pack: /_nfl-d?players$/, rows: at(["p", "*"], o => o.cols, ["name"]), cant: [more("rookie", "last"), most("pick", 500), most("ht", 85), most("wt", 500), ["drafted before he was 18", ["born", "draftYear"], g => !!g("born") && num(g, "draftYear") && g("draftYear") - +String(g("born")).slice(0, 4) < 18, []]] },
  { pack: /_ckick$/, rows: at(["rows"], () => CKC, ["name", "team", "year"]), cant: [more("m1", "a1"), more("m2", "a2"), more("m3", "a3"), more("fgM", "fgA"), more("xpM", "xpA"), more("m4q", "a4q"), more("mClose", "aClose"), more("m1h", "a1h"), more("mIn", "aIn"), most("long", 70)] },
  { pack: /_(acc|american-athletic|big-12|big-east|big-ten|conference-usa|fbs-independents|mid-american|mountain-west|pac-10|pac-12|sec|sun-belt|western-athletic)$/, rows: cfbLogs, cant: [more("cmp", "att"), ["cmp+int > att", ["cmp", "int", "att"], g => num(g, "cmp", "int", "att") && g("cmp") + g("int") > g("att"), []], more("ptd", "cmp"), more("fgM", "fgA"), more("xpM", "xpA"), more("solo", "tot"), ...below0(["cmp", "att", "ptd", "int", "car", "rtd", "rec", "rectd", "solo", "tot", "sacks"])] },
  { pack: /_slpsnaps$/, rows: at(["wk", "*", "*"], () => SLP), cant: [more("snp", "tsnp"), more("dsnp", "tdsnp"), ...below0(SLP)] },
  { pack: /_nfl-picks$/, rows: function* (o) { const n = {}; for (const t in o.own || {}) for (const p of o.own[t]) { const k = p.join(" "); (n[k] = n[k] || []).push(t) } const T = Object.keys(o.own || {}); for (let y = o.lo; y <= o.hi; y++) for (let r = 1; r <= 7; r++) for (const t of T) { const L = n[`${y} ${r} ${t}`] || []; yield { who: `${t}'s ${y} round ${r}${L.length ? " (" + L.join(", ") + ")" : ""}`, get: () => L.length, gaps: null, cols: ["owners"] } } },
    cant: [["a pick with no owner, or two", ["owners"], g => g("owners") !== 1, []]] },

  /* ── basketball, college and pro (the Data Fixer) ── */
  { pack: /_cbb-logs$/, rows: at(["players", "*"], o => o.cols && o.cols.player, ["date", "opp"]), cant: [...SHOT, more("orb", "reb"), most("min", 75), most("pf", 7)] },
  { pack: /_cbb-logs$/, rows: adds(at(["players", "*"], o => o.cols && o.cols.player, ["date", "opp"])), cant: ADD }, { pack: /_cbb-logs$/, rows: adds(at(["teams", "*"], o => o.cols && o.cols.team, ["date", "opp"])), cant: ADD },
  { pack: /_cbb-nbalogs(-prev)?$/, rows: adds(table("p", "cols", ["date", "opp"])), cant: ADD }, { pack: /_cbb-nba$/, rows: adds(at(["players", "*", "seasons"], o => o.cols, ["season", "team"])), cant: ADD }, { pack: /_cbb-careers$/, rows: adds(at(["*"], () => CARC, ["season"])), cant: ADD },
  { pack: /_cbb-nbateamhist$/, rows: at(["s", "*", "*"], o => o.cols, ["abbr"]), cant: [["more than 82 games", ["w", "l"], g => num(g, "w", "l") && g("w") + g("l") > 82, []], most("playoffW", 16), most("playoffL", 12), ...below0(["w", "l", "playoffW", "playoffL"])] },
  { pack: /_cbb-logs$/, rows: at(["teams", "*"], o => o.cols && o.cols.team, ["date", "opp"]), cant: [...SHOT, more("orb", "reb"), more("paint", "pts"), more("fastbreak", "pts")] },
  { pack: /_cbb-nbalogs(-prev)?$/, rows: table("p", "cols", ["date", "opp"]), cant: [...SHOT, more("oreb", "reb"), most("min", 70)] },
  { pack: /_cbb-nba$/, rows: at(["players", "*", "seasons"], o => o.cols, ["season", "team"]), cant: [...SHOT, more("gs", "gp"), most("gp", 88)] },
  { pack: /_cbb-nba$/, rows: at(["players", "*", "car"], o => o.carCols, ["season", "team"]), cant: [...SHOT, more("gs", "g"), most("g", 45)] },
  { pack: /_cbb-careers$/, rows: at(["*"], () => CARC, ["season"]), cant: [...SHOT, more("gs", "g"), most("g", 45)] },
];

/* ── the check ── one pack against its lines → { rows, bad: [[line, how many, [first few]]], warn: [] } */
export const hasLines = (name, lines = LINES) => lines.some(l => l.pack.test(name));
export function checkPack(name, o, lines = LINES) { const bad = new Map(), warn = new Set(); let rows = 0;
  for (const l of lines) { if (!l.pack.test(name)) continue; let n = 0;
    for (const { who, get, gaps, cols } of l.rows(o)) { n++;
      for (const [what, need, test, excuse = need] of l.cant) { const none = cols && need.find(k => !cols.includes(k)); if (none) { warn.add(`${name}: the line "${what}" reads "${none}", which the pack doesn't have`); continue }
        if (gaps && excuse.some(k => gaps.has(k))) continue;
        if (test(get)) { const b = bad.get(what) || [what, 0, []]; b[1]++; if (b[2].length < 5) b[2].push(`${who} (${need.map(k => `${k} ${get(k)}`).join(", ")})`); bad.set(what, b) } } }
    if (!n) warn.add(`${name}: its lines found no rows to read`); rows += n }
  return { rows, bad: [...bad.values()], warn: [...warn] } }
export const say = (name, bad) => `impossible numbers in ${name}, not written: ` + bad.map(([w, n, ex]) => `${w} × ${n}, e.g. ${ex.slice(0, 3).join("; ")}`).join(" · ");

/* throws when a pack can't be true; `fatal` tells job/cbb.mjs's retry loop that trying again won't help */
export function guardPack(name, o, { log = console.log, lines = LINES } = {}) { if (!hasLines(name, lines)) return null; const r = checkPack(name, o, lines);
  for (const w of r.warn) log("::warning title=impossible numbers::" + w);
  if (r.bad.length) { const m = say(name, r.bad); log("::error title=impossible number::" + m.slice(0, 900)); throw Object.assign(new Error(m), { fatal: true, impossible: true }) } return r }

/* every PUT to /api/pack/<name> in this run, whoever sends it */
export function guardWrites({ log = console.log, lines = LINES, g = globalThis } = {}) { if (g.fetch.guarded) return; const send = g.fetch; let held = 0;
  const f = async (url, opt) => { const m = opt && String(opt.method || "").toUpperCase() === "PUT" && /\/api\/pack\/([a-z0-9_-]+)(\?|$)/.exec(String(url && url.url || url));
    if (m && hasLines(m[1], lines) && opt.body != null) { let o = null;
      try { const b = typeof opt.body === "string" ? Buffer.from(opt.body) : Buffer.from(opt.body); o = JSON.parse(b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b) } catch (e) { log(`::warning title=impossible numbers::${m[1]}: couldn't be read to check it (${e.message}); sent as it is`) }
      if (o) try { guardPack(m[1], o, { log, lines }) } catch (e) { if (!held++) process.once("exit", () => { if (!process.exitCode) process.exitCode = 1 }); throw e } }   /* red even if the caller logs it and goes on */
    return send(url, opt) }; f.guarded = true; g.fetch = f }
