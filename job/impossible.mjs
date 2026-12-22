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

  /* ── basketball, college and pro (the Data Fixer) ── */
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
