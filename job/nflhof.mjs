/* MODE=nflhof — Pro Football Hall of Famers and their awards, from each one's Wikipedia infobox (Oct 30, 6:24–6:36 pm, the owner: "yes on the
   hall of famers" · "hall of famers and their awards. then just do the team totals of the awards on the history page" · "this should
   just be the hall of famers and anyone that we think tracks as one that retires and is in the system but they are not eligible yet").
   About ten Wikipedia reads: the inductee category (one list), then fifty infoboxes a read. Players only (coaches and contributors are
   left out; NFL head coaches already carry their own Hall of Fame mark). Each player: his teams with their seasons and every honor with
   its season, so the NFL team History tab can total them by franchise. EXTRA (comma-separated page titles) adds players who track as
   Hall of Famers but aren't eligible yet; they're marked hof:0. Writes pack p1990_nfl-hof (new; nothing else touched).
   Oct 31: Hall of Fame snubs added to the same pack as hof:-1 with `snub` {semis, finals, why, top, said} (findSnubs below; ~10 more
   reads); they're added after the team totals and never count toward them. */
import { gzipSync } from "node:zlib";
const WUA = { "User-Agent": "mycfbbigboard.com data job (football stats site; contact via the site)" };
/* a long list of titles goes as a POST (the API takes queries either way); the last failure is kept for the error message */
export let wikiFail = "";
const api = async q => { const body = new URLSearchParams({ format: "json", formatversion: "2", ...q }), post = String(body).length > 1500;
  /* Wikipedia's "too many requests" (429, Oct 31): wait what it asks (Retry-After) or 20 s more each try, up to 6 tries */
  for (let a = 0; a < 6; a++) { let wait = 2000 * (a + 1); try { const r = await fetch("https://en.wikipedia.org/w/api.php" + (post ? "" : "?" + body), post ? { method: "POST", headers: { ...WUA, "Content-Type": "application/x-www-form-urlencoded" }, body } : { headers: WUA });
      if (r.ok) return r.json(); wikiFail = `HTTP ${r.status} ${(await r.text()).slice(0, 200)}`; if (r.status === 429) wait = Math.max(20000 * (a + 1), 1000 * (+r.headers.get("retry-after") || 0)) } catch (e) { wikiFail = String(e && e.message || e).slice(0, 200) }
    if (a < 5) await new Promise(z => setTimeout(z, Math.min(wait, 120000))) } return null };

/* franchise by any name it has played under (the site's nflverse codes; moved teams count as one franchise, as on the History tab) */
const FR = [[/Arizona Cardinals|St\.? Louis Cardinals \(football\)|Phoenix Cardinals|Chicago Cardinals|St\.? Louis Cardinals/, "ARI"], [/Atlanta Falcons/, "ATL"], [/Baltimore Ravens/, "BAL"], [/Buffalo Bills/, "BUF"],
  [/Carolina Panthers/, "CAR"], [/Chicago Bears|Decatur Staleys|Chicago Staleys/, "CHI"], [/Cincinnati Bengals/, "CIN"], [/Cleveland Browns/, "CLE"], [/Dallas Cowboys/, "DAL"], [/Denver Broncos/, "DEN"],
  [/Detroit Lions|Portsmouth Spartans/, "DET"], [/Green Bay Packers/, "GB"], [/Houston Texans/, "HOU"], [/Indianapolis Colts|Baltimore Colts/, "IND"], [/Jacksonville Jaguars/, "JAX"],
  [/Kansas City Chiefs|Dallas Texans \(AFL\)|Dallas Texans/, "KC"], [/Las Vegas Raiders|Oakland Raiders|Los Angeles Raiders/, "LV"], [/Los Angeles Chargers|San Diego Chargers/, "LAC"],
  [/Los Angeles Rams|St\.? Louis Rams|Cleveland Rams/, "LA"], [/Miami Dolphins/, "MIA"], [/Minnesota Vikings/, "MIN"], [/New England Patriots|Boston Patriots/, "NE"], [/New Orleans Saints/, "NO"],
  [/New York Giants/, "NYG"], [/New York Jets|New York Titans/, "NYJ"], [/Philadelphia Eagles|Phil-Pitt/, "PHI"], [/Pittsburgh Steelers|Pittsburgh Pirates \(football\)/, "PIT"],
  [/San Francisco 49ers/, "SF"], [/Seattle Seahawks/, "SEA"], [/Tampa Bay Buccaneers/, "TB"], [/Tennessee Titans|Tennessee Oilers|Houston Oilers/, "TEN"],
  [/Washington Commanders|Washington Redskins|Washington Football Team|Boston Redskins|Boston Braves \(NFL\)/, "WAS"]];
const frOf = s => { for (const [re, t] of FR) if (re.test(s)) return t; return null };
const ROMAN = s => { const V = { I: 1, V: 5, X: 10, L: 50, C: 100 }; let n = 0; s = String(s).toUpperCase(); for (let i = 0; i < s.length; i++) { const a = V[s[i]], b = V[s[i + 1]] || 0; if (!a) return null; n += a < b ? -a : a } return n };
const field = (w, k) => { const m = w.match(new RegExp(`\\n[ \\t]*\\|[ \\t]*${k}[ \\t]*=([\\s\\S]*?)(?=\\n[ \\t]*\\|[ \\t]*[A-Za-z_0-9]+[ \\t]*=|\\n\\}\\})`, "i")); return m ? m[1] : "" };
const clean = s => String(s).replace(/<ref[^>]*\/>/g, "").replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, "").replace(/\{\{\s*efn[^{}]*\}\}/gi, "").replace(/<!--[\s\S]*?-->/g, "");
const unlink = s => s.replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, "$1").replace(/\[\[([^\]]*)\]\]/g, "$1");
/* seasons named in a piece of text: {{nfly|1985}}, a plain year, Super Bowl numerals (Super Bowl N = the 1965+N season), ranges with – */
function seasons(par, sb) {
  const marks = []; for (const m of par.matchAll(/\{\{\s*(?:[Nn]fly|[Aa]fly|[Nn][Ff][Ll] [Yy]ear|[Aa][Ff][Ll] [Yy]ear)\s*\|\s*(\d{4})(?:\s*\|\s*(\d{4}))?[^}]*\}\}|\b((?:19|20)\d{2})\b|\b([IVXL]+)\b|([–-])/g)) {
    if (m[5]) { marks.push("-"); continue } if (m[1]) { marks.push(+m[1]); if (m[2]) marks.push("-", +m[2]); continue } if (m[3]) { marks.push(+m[3]); continue }
    m[3] = m[4]; if (sb && m[3]) { const n = ROMAN(m[3]); if (n && n < 80) marks.push(1965 + n) } }
  const S = []; for (let i = 0; i < marks.length; i++) { if (marks[i] === "-") continue; if (marks[i + 1] === "-" && typeof marks[i + 2] === "number") { for (let y = marks[i]; y <= marks[i + 2] && y - marks[i] < 25; y++) S.push(y); i += 2 } else S.push(marks[i]) }
  return [...new Set(S)] }
const KIND = [[/Super Bowl (?:Most Valuable|MVP)/i, "sbmvp"], [/Super Bowl champion/i, "sb"], [/\b(?:NFL|AFL|AAFC) champion/i, "champ"], [/Pro Bowl MVP|Pro Bowl Most/i, null],
  [/UPI|NEA\b|Bert Bell|PFWA|Sporting News|Kansas City Committee|Newspaper Enterprise/i, null], [/Second-team All-Pro/i, null], [/Comeback Player/i, "cpoy"], [/Walter Payton|\bMan of the Year/i, "wpmoy"], [/All-Rookie|Rookie of the (?:Week|Month)/i, null], [/Offensive Rookie of the Year/i, "oroy"], [/Defensive Rookie of the Year/i, "droy"], [/(?:NFL|AP|AFL)\b.*Rookie of the Year/i, "roy"], [/Rookie of the Year/i, null],
  [/Offensive Player of the Year/i, "opoy"], [/Defensive Player of the Year/i, "dpoy"], [/Most Valuable Player|\bMVP\b/i, "mvp"],
  [/First-team All-Pro|All-Pro \(first team\)|\bAll-Pro\b(?!.*Second)/i, "ap1"], [/Pro Bowl|AFL All-Star/i, "pb"], [/All-Decade/i, "dec"], [/Anniversary|All-Time Team/i, "ann"]];
export function parseHof(w) {
  /* a player who now coaches or runs a team (Faulk, Deion, Lynch) has his playing position in career_position */
  const cp = unlink(clean(field(w, "career_position"))).trim(), pos = cp || unlink(clean(field(w, "position"))).trim();
  /* teams and their seasons — "As player" only */
  /* Wikipedia renamed the field in 2026 (pastteams → past_teams): the Dec 15 run found no teams for anyone and saved it */
  let pt = clean(field(w, "past_teams") || field(w, "pastteams") || field(w, "teams")); const co = pt.search(/As (?:a )?(?:head )?coach|As executive|'''Coach/i); if (co > 0) pt = pt.slice(0, co);
  /* link targets dropped first: "[[Boston Braves (NFL)|Boston Braves / Redskins]] / [[Washington Redskins]] (1932–1937)" (Oct 30) */
  const T = []; for (const l0 of pt.split("\n")) { if (!/^\s*\*/.test(l0) || /practice squad|offseason|\*\s*\{\{\s*small/i.test(l0)) continue; const l = unlink(l0), k = l.search(/\s\(/), t = frOf(k >= 0 ? l.slice(0, k) : l); if (!t) continue;
    const par = k >= 0 ? l.slice(k) : "", y = seasons(par); if (/present/i.test(par)) y.push(NOW_SEASON());
    /* a stint marked with the infobox's footnote star ("* Offseason or practice squad member only": Chad Johnson, "Miami Dolphins (2012)*")
       stays in `t` as before but is tagged `off`, which only the snubs' Pro Bowl path reads (a named array property: JSON leaves it out of the pack) */
    if (y.length) { const e = [t, Math.min(...y), Math.max(...y)]; if (/\)\s*(?:\*|\{\{\s*sup\s*\|\s*\*\s*\}\}|<sup>\s*\*\s*<\/sup>)\s*$/i.test(l.trim())) e.off = 1; T.push(e) } }
  let h = clean(field(w, "highlights")); const hc = h.search(/'''\s*\{\{\s*center\s*\|\s*(?:As )?(?:an? )?(?:head )?(?:coach|executive)|'''\s*As (?:a )?(?:head )?coach|'''\s*As executive|\n;\s*As (?:a )?(?:head )?coach|\n;\s*As (?:an )?executive/i); if (hc > 0) h = h.slice(0, hc);
  const A = []; for (const l0 of h.split("\n")) { if (!/^\s*\*/.test(l0)) continue; const l = unlink(l0); const kd = KIND.find(([re]) => re.test(l)); if (!kd || !kd[1]) continue;
    const k = kd[1], cnt = +((l.match(/(\d+)\s*×/) || [])[1] || 1), par = l.slice(l.indexOf("(") >= 0 ? l.indexOf("(") : l.length), ys = seasons(par, k === "sb" || k === "sbmvp");
    if (k === "dec" || k === "ann") { A.push([k, ys[0] || 0]); continue }
    if (ys.length) for (const y of ys) A.push([k, y]); else for (let i = 0; i < cnt; i++) A.push([k, 0]) }
  /* (Dec 15, data audit #40) the yearly awards count only from his first NFL season on: the infobox lists college, CFL and USFL ones in the same
     words (Drew Brees's Big Ten Offensive Player of the Year, Warren Moon's Grey Cup MVPs), and a line about a record ("most MVP awards, 5") has
     no year. All-Pro teams, titles and Pro Bowls keep their own rule: some early players' first clubs aren't in `t`. */
  const y0 = T.length ? Math.min(...T.map(t => t[1])) : 0, aw = A.filter(([k, y]) => !/^(mvp|opoy|dpoy|wpmoy|oroy|droy|roy|cpoy)$/.test(k) || (y && y >= y0));
  return { pos, cp: !!cp, t: T, aw } }
/* the NFL season now: September onward is this year's season, January–August still last year's */
const NOW_SEASON = (d = new Date()) => d.getUTCMonth() >= 8 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
/* who comes off the not-yet-eligible list (Oct 31, 2:08 pm — the owner: "if they sign with a team and actually play, or in their 7th year after
   2 times through"). L = his last season played (from his infobox teams; "present" = this season). A player becomes eligible 5 full
   seasons after he retires, so his first ballot is the class of L+6 and his second L+7; once the L+7 class is announced (early February)
   and he wasn't picked, he comes off. He also comes off if he's playing again: a season after the one we listed him for (`since`, his last
   season when he was put on the list) or this season. Snubs are their own list (findSnubs, the owner's yes Oct 31, 3:33 pm), not kept here. */
export function hofWaitOff(L, now = new Date(), listedLast = null) {
  if (!L) return null;
  const y = now.getUTCFullYear(), afterVote = now.getUTCMonth() >= 1;   // February onward: that year's class is out
  /* playing again = a season after the one we listed him for that has already been played (in season, September–January, this season's
     games are still going, so a fresh signing doesn't count until the season is done; the September 8 run can't drop a man who only signed) */
  const m = now.getUTCMonth(), played = (m >= 8 || m === 0) ? NOW_SEASON(now) - 1 : NOW_SEASON(now);
  if (listedLast && L > listedLast && L <= played) return "playing again";
  if (y > L + 7 || (y === L + 7 && afterVote)) return `passed over twice (eligible ${L + 6} and ${L + 7})`;
  return null }
const teamIn = (T, y) => { const L = T.filter(([, a, b]) => y >= a && y <= b); return L.length ? L[L.length - 1][0] : null };

/* ---- Hall of Fame snubs (Oct 31, 3:33 pm — the owner: "yes" to: "start from the players the Hall's own voters have named as semifinalists or
   finalists in past years but never elected. Those lists are public announcements. Then apply your filters (10+ honors, or top 25 in a
   stat), using the honors from the Wikipedia pages our Hall of Fame list already reads. That avoids the record book entirely.")
   Wikipedia has no page listing the semifinalists or finalists (checked Oct 31: no yearly class articles, no list page), so the candidates
   are the player pages that say so, found with a few full-text searches; a player counts only when his own page gives the year(s) the
   Hall's selection committee named him (prose, or the title of the Hall announcement it cites). Modern-era only (senior, coach and
   contributor mentions are left out). Kept when he has 10+ Pro Bowls + first-team All-Pros (his infobox, parseHof) or is top 25 all-time
   in his position's main stat on Wikipedia's career-leader list (those lists cite Pro Football Reference — on the source flag list). */
export const SNUB_SEARCH = ['insource:"finalist" insource:"Pro Football Hall of Fame"', 'insource:"finalists" insource:"Pro Football Hall of Fame"',
  'insource:"semifinalist" insource:"Hall of Fame" football', 'insource:"semifinalists" insource:"Hall of Fame" football', 'insource:"semi-finalist" insource:"Hall of Fame" football'];
/* the stat categories: key, words for the page, the list page, its stat column, the positions it's the main stat for */
export const LEADERS = [
  ["passyds", "passing yards", "List of NFL career passing yards leaders", /^Yds$/, /quarterback/i],
  ["passtd", "passing touchdowns", "List of NFL career passing touchdowns leaders", /^TDs$/, /quarterback/i],
  ["rushyds", "rushing yards", "List of NFL career rushing yards leaders", /^Yards$/, /running back|halfback|fullback|tailback/i],
  ["rushtd", "rushing touchdowns", "List of NFL career rushing touchdowns leaders", /^Touchdowns$/, /running back|halfback|fullback|tailback/i],
  ["rec", "receptions", "List of NFL career receptions leaders", /^Receptions$/, /wide receiver|tight end|flanker|split end|^end\b|\bend$/i],
  ["recyds", "receiving yards", "List of NFL career receiving yards leaders", /^Yards$/, /wide receiver|tight end|flanker|split end|^end\b|\bend$/i],
  ["rectd", "receiving touchdowns", "List of NFL career receiving touchdowns leaders", /^Touchdowns$/, /wide receiver|tight end|flanker|split end|^end\b|\bend$/i],
  ["sacks", "sacks", "List of NFL career sacks leaders", /^Sacks$/, /defensive end|defensive tackle|linebacker|defensive line|nose tackle/i],
  ["ints", "interceptions", "List of NFL career interceptions leaders", /^Ints$/, /cornerback|safety|defensive back/i],
  ["pts", "points scored", "List of NFL career scoring leaders", /^Points$/, /kicker/i],
  ["puntyds", "punting yards", "List of NFL career punting yards leaders", /^Yards$/, /punter/i],
  ["apy", "all-purpose yards", "List of NFL career all-purpose yards leaders", /all-purpose/i, /return/i]];
/* a wikitable's rows with rowspans carried down (the passing lists give each team stint its own row under one rowspan'd player).
   Each table: { cap, head: [header text], hraw: header source, rows: [[cell]] } — a carried cell is the same object on every row it spans. */
const topSplit = (s, sep) => { const out = []; let d = 0, last = 0; for (let i = 0; i < s.length; i++) { const c2 = s.slice(i, i + 2);
    if (c2 === "[[" || c2 === "{{") { d++; i++; continue } if (c2 === "]]" || c2 === "}}") { d = Math.max(0, d - 1); i++; continue }
    if (!d && s.slice(i, i + sep.length) === sep) { out.push(s.slice(last, i)); i += sep.length - 1; last = i + 1 } } out.push(s.slice(last)); return out };
/* one cell: `rowspan=2 style="…" | content` → its content, rowspan and colspan */
const cellOf = raw => { const p = topSplit(raw, "|"), isAttr = p.length > 1 && !/\[\[|\{\{/.test(p[0]) && /=/.test(p[0]), attr = isAttr ? p[0] : "", t = isAttr ? p.slice(1).join("|") : raw;
  return { t: t.trim(), rs: +((attr.match(/rowspan\s*=\s*"?(\d+)/i) || [])[1] || 1), cs: +((attr.match(/colspan\s*=\s*"?(\d+)/i) || [])[1] || 1), h: false } };
const headText = s => s.replace(/\{\{\s*efn[^{}]*(?:\{\{[^{}]*\}\}[^{}]*)*\}\}/gi, "").replace(/\{\{\s*(?:tooltip|abbr)\s*\|([^|}]*)\|[^}]*\}\}/gi, "$1").replace(/\{\{\s*shy\s*\}\}/gi, "").replace(/\{\{\s*sronly\s*\|([^}]*)\}\}/gi, "$1")
  .replace(/<br\s*\/?>/gi, " ").replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, "$1").replace(/\[\[([^\]]*)\]\]/g, "$1").replace(/'''?/g, "").replace(/\s+/g, " ").trim();
export function wikiTables(w) {
  const T = []; let cur = null, row = null;
  for (const line of clean(w).split("\n")) { const l = line.trim();
    if (l.startsWith("{|")) { cur = { cap: "", head: [], hraw: "", rows: [] }; row = null; T.push(cur); continue } if (!cur) continue;
    if (l.startsWith("|}")) { cur = null; continue } if (l.startsWith("|+")) { cur.cap += l.slice(2); continue }
    if (l.startsWith("|-")) { row = []; cur.rows.push(row); continue }
    if (l.startsWith("!") || l.startsWith("|")) { const h = l[0] === "!"; if (!row) { row = []; cur.rows.push(row) }
      for (const c of topSplit(l.slice(1), h ? "!!" : "||").flatMap(x => h ? topSplit(x, "||") : [x])) { const o = cellOf(c); o.h = h; row.push(o) } continue }
    if (row && row.length) row[row.length - 1].t += "\n" + line }   /* a cell that runs onto the next line */
  for (const t of T) { t.rows = t.rows.filter(r => r.length);
    const hi = t.rows.findIndex(r => r.every(c => c.h) && r.length > 1); if (hi >= 0) { t.head = t.rows[hi].flatMap(c => Array(c.cs).fill(headText(c.t))); t.hraw = t.rows[hi].map(c => c.t).join(" ¦ "); t.rows = t.rows.slice(hi + 1) }
    const carry = []; t.rows = t.rows.map(r => { const g = []; let k = 0;
      for (let col = 0; col < Math.max(t.head.length, r.length + carry.length); col++) { if (carry[col] && carry[col].n > 0) { g[col] = carry[col].c; carry[col].n--; continue } const c = r[k++]; if (!c) break; g[col] = c; if (c.rs > 1) carry[col] = { c, n: c.rs - 1 } }
      return g }) }
  return T }
const num = s => { const m = String(s).replace(/<[^>]*>/g, "").replace(/\{\{[^{}]*\}\}/g, "").match(/-?\d[\d,]*(?:\.\d+)?/); return m ? +m[0].replace(/,/g, "") : null };
/* who a player cell links to: [[Target|Label]] or {{sortname|First|Last|link}} → { w: page title, nm: shown name } */
const whoOf = s => { let m = s.match(/\{\{\s*sortname\s*\|([^|}]*)\|([^|}]*)(?:\|([^|}]*))?[^}]*\}\}/i); if (m) { const nm = `${m[1].trim()} ${m[2].trim()}`; return { w: (m[3] && !/=/.test(m[3]) && m[3].trim()) || nm, nm } }
  m = s.match(/\[\[([^\]|#]+)(?:\|([^\]]*))?\]\]/); if (m) return { w: m[1].trim(), nm: (m[2] || m[1]).replace(/\s*\([^)]*\)\s*$/, "").trim() }; const t = unlink(s).replace(/\{\{[^{}]*\}\}|<[^>]*>|[*^†‡]/g, "").trim(); return t ? { w: t, nm: t } : null };
/* a career-leader page's ranking: the first ranking table plus any that carry its ranks on (receptions splits at 19); a table whose ranks
   start over (the playoff list on the passing-touchdown page), a "reign" or unofficial table, or a playoff table ends it. Rank comes from the
   values (ties share a rank). Returns [{ w, nm, v, r }] best first, and how far down the page's list goes (`deep`). */
export function leaderRank(w, statRe) {
  const plain = unlink(clean(w)).replace(/\{\{\s*NFL [Yy]ear\s*\|\s*(\d{4})[^}]*\}\}/g, "$1"), out = new Map(); let lastRank = 0, used = 0;
  const through = ((plain.match(/(?:Updated |current |accurate |Rank is as of )?(?:through|as of) ((?:Week \d+|the )[^'\n.<]{2,40}?(?:season|\d{4}))/i) || [])[1] || "").replace(/\s+NFL season$/, " season");
  for (const t of wikiTables(w)) { const ri = t.head.findIndex(h => /^Rank\b/i.test(h)), pi = t.head.findIndex(h => /^Player\b|^Name\b/i.test(h)), si = t.head.findIndex(h => statRe.test(h));
    if (ri < 0 || pi < 0 || si < 0 || /playoff|postseason|reign|unofficial|historical|progression/i.test(t.cap + " " + t.hraw)) { if (used && ri >= 0) break; continue }
    const first = t.rows.map(r => r[ri] && num(r[ri].t)).find(x => x != null); if (used && !(first > lastRank)) break;
    const seen = new Set(); for (const r of t.rows) { const pc = r[pi], sc = r[si]; if (!pc || !sc || seen.has(pc)) continue; seen.add(pc); const who = whoOf(pc.t), v = num(sc.t); if (!who || v == null || frOf(who.w)) continue;
      const rk = r[ri] && num(r[ri].t); if (rk != null) lastRank = Math.max(lastRank, rk); const k = who.w; if (!out.has(k) || out.get(k).v < v) out.set(k, { w: who.w, nm: who.nm, v }) }
    used++ }
  const L = [...out.values()].sort((a, b) => b.v - a.v); for (const x of L) x.r = 1 + L.filter(y => y.v > x.v).length;
  return { L, deep: L.length, tables: used, through: through.trim() } }
/* the years his own page says the Hall's selection committee named him a semifinalist / finalist (modern era). `last` = his last season. */
const OTHER_HALL = /College Football Hall of Fame|Canadian Football Hall|CFL Hall|Black College|Polynesian|Ring of Honor|Wall of Fame|Athletic Hall|Sports Hall of Fame|High School|State Hall|Hall of Fame Game|Arena Football|Hall of Honor|Legends/i;
const NEG = /\bnot (?:been |yet |again )?(?:named|selected|chosen|make|made|among)\b|\bfail(?:s|ed)? to\b|\bleft off\b|\bsnub|\bmiss(?:es|ed)? (?:the )?cut|\bpassed over\b/i;
export function ballotYears(w, last, nowY = new Date().getUTCFullYear()) {
  const semis = new Set(), finals = new Set(), said = [];
  /* modern era: from his first eligible class (5 full seasons retired: last + 6). The modern-era window is about 25 seasons (Ellard, last
     season 1998: "the class of 2023 … his last year with the Modern Era class") but not exactly (Tasker, 1997, was a Modern-Era finalist for
     2024), so a year more than 30 after his last season is taken as the senior ballot and left out (Jim Tyrer, 1974: finalist for 2025) */
  const lo = (last || 1960) + 6, hi = Math.min(nowY + 1, (last || nowY) + 30);
  const take = (s, mustClass) => { if (!/finalist/i.test(s) || !/Hall of Fame/i.test(s)) return; if (/senior|\bcoach(?:es|ing)? (?:finalist|semifinalist)|as an? (?:coach|contributor)|contributor/i.test(s)) return;
    if (OTHER_HALL.test(s) && !/Pro Football Hall of Fame/i.test(s)) return; if (NEG.test(s)) return;
    /* a keyword with a "not / never / nor / n't" shortly before it doesn't count ("has never advanced to a semi-finalist", "has not even been
       selected as a semifinalist", "has never been one of the 15 finalists" — Holmes, Alexander, Rice, Oct 31 dry run) */
    const toks = [...s.matchAll(/(semi-?\s?finalists?)|(finalists?)|\b((?:19|20)\d{2})\b(?:\s*(?:–|-|&ndash;|to|through)\s*((?:19|20)\d{2})\b)?/gi)], kw = toks.filter(m => m[1] || m[2]);
    for (const k of kw) k.neg = /\b(?:not|never|nor|no longer)\b|n't\b/i.test(s.slice(Math.max(0, k.index - 60), k.index));
    if (!kw.length) return; let got = 0;
    for (const m of toks) { if (!m[3]) continue; if (mustClass && !new RegExp(`(?:Class of|for(?: the)?(?: class of)?|in)\\s*${m[3]}`, "i").test(s.slice(Math.max(0, m.index - 20), m.index + 4))) continue;
      const before = kw.filter(k => k.index < m.index).pop(), after = kw.find(k => k.index > m.index); let k = before;
      if (!k) { if (!after) continue; const gap = s.slice(m.index + m[0].length, after.index); if (gap.length > 45 || /[;]|\band\b|inducted|named to|wall|ring|retire/i.test(gap)) continue; k = after }
      /* semifinalists are announced in November for the next year's class: "On November 22, 2011, Tasker was named …" = the Class of 2012 */
      const fall = !mustClass && /(?:November|December)(?:\s+\d{1,2},?)?\s*$/i.test(s.slice(Math.max(0, m.index - 16), m.index)) ? 1 : 0;
      const ys = []; for (let y = +m[3] + fall; y <= +(m[4] || m[3]) + fall && ys.length < 20; y++) ys.push(y);
      if (k.neg) continue;
      for (const y of ys) if (y >= lo && y <= hi) { (/semi/i.test(k[0]) ? semis : finals).add(y); got++ } }
    if (got && said.length < 3) said.push(unlink(s).replace(/\s+/g, " ").trim().slice(0, 220)) };
  /* the titles of what his page cites (the Hall's announcements: "… Semifinalists for Pro Football Hall of Fame's Class of 2023") */
  for (const m of w.matchAll(/<ref[^>]*>([\s\S]*?)<\/ref>/gi)) { for (const t of m[1].matchAll(/\|\s*title\s*=\s*([^|}]+)/gi)) take(t[1], true); for (const t of m[1].matchAll(/\[https?:\/\/\S+\s+([^\]]+)\]/g)) take(t[1], true) }
  const prose = unlink(clean(w)).replace(/\{\{[^{}]*\}\}/g, " ").replace(/'''?/g, "");
  for (const s of prose.split(/(?<=[.!?])\s+(?=[A-Z])|\n+/)) take(s, false);
  /* a year he was a finalist he was a semifinalist too; show each year once, under the furthest he got */
  for (const y of finals) semis.delete(y);
  return { semis: [...semis].sort((a, b) => a - b), finals: [...finals].sort((a, b) => a - b), said } }
const NOT_PERSON = /^(?:List of|Deaths in|History of|\d{4}\b)|\bseason$|football team$|\bfootball$|\bNFL Honors$|Super Bowl|All-Decade|All-Time Team|Ring of Honor|High School|University|College\b|\balumni\b|\bpeople\b|\bmembers\b|\(TV series\)|episodes|Hall of Fame$|Legends team|\bAward$|\bin sports$|\bin the United States$|\bin American television$/i;
const PLAYER_POS = /(back|end|tackle|guard|center|quarterback|linebacker|receiver|safety|kicker|punter|lineman|tailback|fullback|halfback|wingback|returner|cornerback)/i;
/* the snubs: searches + the hand-kept finalist years → candidate pages (not in the Hall, not on the wait list) → their infoboxes → the
   players' whole pages (ballot years) → the rule (Oct 31 8:15 pm): a snub was never elected and either was named a modern-era
   finalist 2+ times, or was a finalist / semifinalist with 10+ Pro Bowls + first-team All-Pros or a top-25 career stat. `years` = job/nflhof-snub-years.json (each class's finalists from a news report of that year).
   A second way on, the Pro Bowl path (Oct 31 8:25 pm: "clay clearly should be in. 6 pro-bowls in 10 yard and had years shortened by
   injury. that's a stud that got snubbed all day. gotta be like injury shortened career with more than +50% of probowls appearances through
   his seasons."; 8:31 pm, OK'ing "Pro Bowls in more than half his seasons (at least 5), never elected, eligible": "if that's how you have to
   see it then ok" · "all of those are fine to add with my clay rule"): 5+ Pro Bowls, Pro Bowls in more than half his seasons (the seasons
   his infobox's team years cover), not in the Hall, and eligible (5 full seasons retired: last season + 6 ≤ this year). No ballot years
   needed; any he has are kept. Every candidate read is tested, and `pbList` = job/nflhof-pb-candidates.json adds the pages the searches
   can't find (they never mention a finalist or semifinalist). */
/* a coach's or executive's infobox can give his playing position as a code (Frank Gore, Reggie Wayne: career_position = rb / wr) */
const POS_AB = { qb: "Quarterback", rb: "Running back", hb: "Halfback", fb: "Fullback", wr: "Wide receiver", te: "Tight end", ot: "Offensive tackle", t: "Tackle", og: "Guard", g: "Guard", c: "Center", ol: "Offensive lineman",
  de: "Defensive end", dt: "Defensive tackle", nt: "Nose tackle", dl: "Defensive lineman", lb: "Linebacker", olb: "Linebacker", ilb: "Linebacker", mlb: "Linebacker", cb: "Cornerback", s: "Safety", fs: "Safety", ss: "Safety", db: "Defensive back", k: "Placekicker", pk: "Placekicker", p: "Punter", kr: "Kick returner", pr: "Punt returner" };
const honTxt = (pb, ap1) => [pb ? `${pb} Pro Bowl${pb === 1 ? "" : "s"}` : "", ap1 ? `${ap1} first-team All-Pro` : ""].filter(Boolean).join(" + ");
const span = Y => { const y = [...Y].sort((a, b) => a - b); return y.length > 1 && y[y.length - 1] - y[0] === y.length - 1 ? `${y[0]}–${String(y[y.length - 1]).slice(2)}` : y.join(", ") };
/* the Pro Bowl path's test, from his infobox (parseHof): { pb, n: seasons his team years cover, last, ok } */
export function pbPath(x, nowY = new Date().getUTCFullYear()) {
  const yrs = new Set(); for (const e of x.t) if (!e.off) for (let y = e[1]; y <= e[2]; y++) yrs.add(y);
  const pb = x.aw.filter(a => a[0] === "pb").length, ap1 = x.aw.filter(a => a[0] === "ap1").length, n = yrs.size, last = n ? Math.max(...yrs) : null;
  return { pb, ap1, n, last, ok: pb >= 5 && pb * 2 > n && !!last && last + 6 <= nowY } }
const pbTxt = q => `Pro Bowl in ${q.pb} of ${q.n} seasons (${Math.round(100 * q.pb / q.n)}%)${q.ap1 ? ` + ${q.ap1} first-team All-Pro` : ""}`;
export async function findSnubs({ have, api, log = () => { }, nowY = new Date().getUTCFullYear(), pause = 400, years = null, pbList = null }) {
  const LY = {}, lab = s => [s.outlet, s.date].filter(Boolean).join(", ");
  for (const [y, c] of Object.entries((years && years.classes) || {})) for (const t of c.finalists || []) (LY[t] = LY[t] || {})[+y] = lab(c.src || {});
  let reads = 0; const cand = new Set(), sq = {}, rest = () => new Promise(z => setTimeout(z, pause * 5));   /* searches cost Wikipedia more: ~2 s between them */
  for (const q of SNUB_SEARCH) { await rest(); const j = await api({ action: "query", list: "search", srsearch: q, srlimit: "500", srnamespace: "0", srprop: "" }); reads++;
    if (!j || !j.query) throw new Error(`nflhof snubs: the search "${q}" didn't answer (${wikiFail}) — not writing`); sq[q] = j.query.searchinfo && j.query.searchinfo.totalhits; for (const x of j.query.search || []) cand.add(x.title) }
  const fromList = Object.keys(LY).filter(t => !have.has(t));
  /* the Pro Bowl path's own list: each title's page is named on the run (resolved, redirected, missing, not a player, in the Hall) */
  const PBL = ((pbList && pbList.titles) || []).map(String), PBR = {}; for (const t of PBL) if (have.has(t)) PBR[t] = "in the Hall / wait list";
  const C = [...new Set([...cand].filter(t => !have.has(t) && !NOT_PERSON.test(t)).concat(fromList, PBL.filter(t => !have.has(t))))], X = {}, notPlayer = [], src = {};
  for (let k = 0; k < C.length; k += 50) { const j = await api({ action: "query", prop: "revisions", rvprop: "content", rvslots: "main", rvsection: "0", redirects: "1", titles: C.slice(k, k + 50).join("|") }); reads++;
    if (!j) throw new Error(`nflhof snubs: candidate pages didn't answer (${wikiFail}) — not writing`);
    const red = {}; for (const r of (j.query && j.query.redirects) || []) red[r.to] = r.from;
    const nrm = {}; for (const r of (j.query && j.query.normalized) || []) nrm[r.to] = r.from;
    for (const pg of (j.query && j.query.pages) || []) { const w = pg.revisions && pg.revisions[0] && pg.revisions[0].slots.main.content, from = red[pg.title] || pg.title, asked = nrm[from] || from;
      const pbAsk = PBL.includes(asked) ? asked : null; if (pbAsk) PBR[pbAsk] = pg.title === asked ? "page" : `→ ${pg.title}`;
      if (!w) { if (LY[from]) notPlayer.push(from + " (no page)"); if (pbAsk) PBR[pbAsk] = "no page"; continue } if (have.has(pg.title)) { if (pbAsk) PBR[pbAsk] += " (in the Hall / wait list)"; continue }
      const x = parseHof(w); x.pos = POS_AB[x.pos.trim().toLowerCase()] || x.pos; if (!x.t.length || !PLAYER_POS.test(x.pos)) { if (LY[from]) notPlayer.push(from); if (pbAsk) PBR[pbAsk] += " (not a player page)"; continue } X[pg.title] = x; src[pg.title] = LY[from] || LY[pg.title] || {};
      if (pbAsk) { const q = pbPath(x, nowY); PBR[pbAsk] += ` · ${q.pb} Pro Bowls in ${q.n} seasons, last ${q.last}${q.ok ? "" : " · fails the path"}` } }
    await new Promise(z => setTimeout(z, pause)) }
  /* the career-leader lists, all in one read */
  await rest(); const lj = await api({ action: "query", prop: "revisions", rvprop: "content", rvslots: "main", redirects: "1", titles: LEADERS.map(x => x[2]).join("|") }); reads++;
  const LW = Object.fromEntries((((lj && lj.query && lj.query.pages) || [])).map(p => [p.title, p.revisions && p.revisions[0] && p.revisions[0].slots.main.content]));
  const TOP = {}; for (const [key, , page, re] of LEADERS) { const w = LW[page]; if (!w) throw new Error(`nflhof snubs: ${page} didn't answer (${wikiFail}) — not writing`);
    const R = leaderRank(w, re); if (R.L.filter(x => x.r <= 25).length < 25) throw new Error(`nflhof snubs: ${page} gave only ${R.L.length} ranked players — its table changed; not writing`); TOP[key] = R }
  const norm = s => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s*\([^)]*\)\s*$/, "").replace(/[^a-z0-9]+/g, " ").trim();
  const F = {}; for (const [t, x] of Object.entries(X)) { const pb = x.aw.filter(a => a[0] === "pb").length, ap1 = x.aw.filter(a => a[0] === "ap1").length, fw = [], top = [];
    if (pb + ap1 >= 10) fw.push(honTxt(pb, ap1));
    for (const [key, words, , , posRe] of LEADERS) { if (!posRe.test(x.pos)) continue; const hit = TOP[key].L.find(e => e.r <= 25 && (e.w === t || norm(e.nm) === norm(t)));
      if (hit) { top.push([key, hit.r, hit.v]); fw.push(`top 25 all-time in ${words} (No. ${hit.r}, ${hit.v.toLocaleString("en-US")})`) } }
    F[t] = { x, pb, ap1, fw, top, pbq: pbPath(x, nowY) } }
  /* the players' whole pages, 20 a read: the years his own page gives (the list's years count without them) */
  const K = Object.keys(X), S = {}, noYears = [], offEra = [], pbOnly = [];
  for (let k = 0; k < K.length; k += 20) { const j = await api({ action: "query", prop: "revisions", rvprop: "content", rvslots: "main", redirects: "1", titles: K.slice(k, k + 20).join("|") }); reads++;
    if (!j) throw new Error(`nflhof snubs: the players' pages didn't answer (${wikiFail}) — not writing`);
    for (const pg of (j.query && j.query.pages) || []) { const w = pg.revisions && pg.revisions[0] && pg.revisions[0].slots.main.content, p = F[pg.title]; if (!w || !p) continue;
      const last = p.x.t.length ? Math.max(...p.x.t.map(t => t[2])) : null, B = ballotYears(w, last, nowY), L = src[pg.title] || {};
      /* the list's years must not be the senior ballot (more than 30 seasons after his last — as for his page's years). No lower bound: a
         reported finalist year is after he was eligible, and an infobox can name an offseason-only stint as his last season (Reggie Wayne:
         Patriots 2015*, so "last" reads 2015 and would have dropped his 2020 finalist year) */
      const inEra = y => !last || y <= last + 30, off = Object.keys(L).map(Number).filter(y => !inEra(y)); if (off.length) offEra.push(`${String(pg.title).replace(/\s*\([^)]*\)\s*$/, "")} ${off.join(", ")}`);
      const finals = [...new Set([...B.finals, ...Object.keys(L).map(Number).filter(inEra)])].sort((a, b) => a - b), semis = B.semis.filter(y => !finals.includes(y));
      const nm = String(pg.title).replace(/\s*\([^)]*\)\s*$/, "").trim();
      /* a modern-era finalist 2+ times, or a finalist / semifinalist who meets the filter. (5:13 pm one finalist year counted; the owner, 8:15 pm,
         after learning the Clay Matthews on the list isn't the Packer: "then i don't care. cut the 5" — Matthews Jr., Harrison, Albert Lewis,
         Jim Marshall, Rosey Grier) */
      const ballot = finals.length >= 2 || p.fw.length && (finals.length || semis.length);
      /* or the Pro Bowl path (the owner 8:31 pm). A player the ballot rule already keeps reads as before. */
      if (!ballot && !p.pbq.ok) { if (p.fw.length) noYears.push(pg.title); continue } if (!ballot) pbOnly.push(nm);
      const why = []; if (finals.length) why.push(finals.length === 1 ? `finalist once (${finals[0]})` : `finalist ${finals.length} times (${span(finals)})`);
      if (!ballot) why.push(pbTxt(p.pbq), ...p.fw.filter(s => !/Pro Bowl/.test(s)));
      else { why.push(...p.fw); if (finals.length && !p.fw.some(s => /Pro Bowl/.test(s)) && p.pb + p.ap1) why.push(honTxt(p.pb, p.ap1)) }
      const fsrc = Object.fromEntries(finals.map(y => [y, L[y] || "his Wikipedia page"]));
      S[nm] = { w: pg.title, hof: -1, pos: p.x.pos.replace(/\s+/g, " ").slice(0, 60), t: p.x.t, aw: p.x.aw.map(([k2, y]) => [k2, y, y ? teamIn(p.x.t, y) : null]),
        snub: { semis, finals, why, top: p.top, fsrc, said: B.said } } }
    await new Promise(z => setTimeout(z, pause)) }
  const meta = { searched: sq, pages: C.length, fromList: fromList.length, players: K.length, noYears, offEra, notPlayer, pbList: PBR, pbOnly: pbOnly.sort(),
    lists: Object.fromEntries(Object.entries(TOP).map(([k, R]) => [k, { through: R.through, n: R.deep, top: R.L.slice(0, 1).concat(R.L.filter(x => x.r <= 25).slice(-1)).map(x => `${x.r}. ${x.nm} ${x.v}`) }])) };
  return { S, reads, meta } }

/* why a build can't be trusted, or "" (409 players with 405 having teams and 40 snubs in the good file of Oct 31) */
export function hofBroken(P) { const V = Object.values(P), hall = V.filter(p => p.hof >= 0), t = hall.filter(p => p.t && p.t.length).length, sn = V.length - hall.length;
  return hall.length < 340 ? `only ${hall.length} players` : t < .95 * hall.length ? `only ${t} of ${hall.length} players have teams` : sn < 25 ? `only ${sn} snubs` : "" }
export async function buildNflHof({ putPack, putIndex, extra = [], dry = false, log = console.log, wiki = api, pause = 400, snubYears = null, pbCands = null, broken = hofBroken }) {
  let reads = 0; const titles = new Set(); let cont = {};
  for (let g = 0; g < 5; g++) { const j = await wiki({ action: "query", list: "categorymembers", cmtitle: "Category:Pro Football Hall of Fame inductees", cmlimit: "500", cmnamespace: "0", ...cont }); reads++; if (!j) break;
    for (const m of (j.query && j.query.categorymembers) || []) if (!/^List of /.test(m.title)) titles.add(m.title); if (!j.continue) break; cont = j.continue }   /* (Refine 2, D2-05) the category's own list page isn't a person (it showed among the skipped every run) */
  if (titles.size < 300) throw new Error(`nflhof: only ${titles.size} inductees listed — not writing`);
  const XL = Object.fromEntries(extra.map(e => Array.isArray(e) ? e : [e, null])), drop = [];
  const L = [...titles].map(t => [t, 1]).concat(Object.keys(XL).filter(t => !titles.has(t)).map(t => [t, 0]));
  const P = {}, skip = [], miss = [];
  for (let k = 0; k < L.length; k += 50) { const part = L.slice(k, k + 50), hofOf = Object.fromEntries(part);
    const j = await wiki({ action: "query", prop: "revisions", rvprop: "content", rvslots: "main", rvsection: "0", redirects: "1", titles: part.map(x => x[0]).join("|") }); reads++;
    if (!j) { miss.push(...part.map(x => x[0])); continue }
    const red = Object.fromEntries(((j.query && j.query.redirects) || []).map(r => [r.to, r.from]));
    for (const pg of (j.query && j.query.pages) || []) { const w = pg.revisions && pg.revisions[0] && pg.revisions[0].slots.main.content; const src = red[pg.title] || pg.title; if (!w) { miss.push(src); continue }
      const X = parseHof(w); /* players whose teams are long gone (Akron Pros, Brooklyn Dodgers) stay in, with no franchise to count toward */
      const PLAYER = /(back|end|tackle|guard|center|quarterback|linebacker|receiver|safety|kicker|punter|lineman|tailback|fullback|halfback|wingback)/i;
      if (!X.t.length && !PLAYER.test(X.pos) || !X.cp && /coach|owner|executive|commissioner|general manager|official|contributor|founder|president/i.test(X.pos) && !/(back|end|tackle|guard|center|quarterback|linebacker|receiver|safety|kicker|punter|lineman)/i.test(X.pos)) { skip.push(src + (X.t.length ? "" : " (no playing teams read)")); continue }
      const nm = String(pg.title).replace(/\s*\([^)]*\)\s*$/, "").trim();
      if (!(hofOf[src] ?? hofOf[pg.title] ?? 1)) { const last = X.t.length ? Math.max(...X.t.map(t => t[2])) : null, why = hofWaitOff(last, new Date(), XL[src] ?? XL[pg.title] ?? null);
        if (why) { drop.push(`${nm} (last season ${last}: ${why})`); continue } }
      P[nm] = { w: pg.title, hof: hofOf[src] ?? hofOf[pg.title] ?? 1, pos: X.pos.replace(/\s+/g, " ").slice(0, 60), t: X.t, aw: X.aw.map(([k, y]) => [k, y, y ? teamIn(X.t, y) : null]) } }
    await new Promise(z => setTimeout(z, pause)) }
  /* team totals: honors counted to the team he was with that season; Hall of Famers counted to every franchise he played 3+ seasons for */
  const TT = {}; const tt = t => TT[t] || (TT[t] = {});
  for (const p of Object.values(P)) { for (const [k, , t] of p.aw) if (t) tt(t)[k] = (tt(t)[k] || 0) + 1;
    if (p.hof) for (const t of new Set(p.t.filter(([, a, b]) => b - a + 1 >= 3).map(x => x[0]))) tt(t).hof = (tt(t).hof || 0) + 1 }
  /* the snubs go in after the team totals, so they never count toward them (hof: -1; the Lab counts hof > 0 as a Hall of Famer) */
  const gz0 = gzipSync(Buffer.from(JSON.stringify({ v: 1, t: Date.now(), p: P, tt: TT })));
  const have = new Set([...titles, ...Object.values(P).map(p => p.w), ...Object.keys(XL)]);
  const SN = await findSnubs({ have, api: wiki, log, pause, years: snubYears, pbList: pbCands }); reads += SN.reads; const clash = [];
  for (const [nm, s] of Object.entries(SN.S)) { if (P[nm]) { clash.push(nm); continue } P[nm] = s }
  const pack = { v: 1, t: Date.now(), p: P, tt: TT };
  const gz = gzipSync(Buffer.from(JSON.stringify(pack)));
  /* never save a broken read over a good file (Dec 15): nearly every player has teams, and the snubs come out every time */
  const bad = broken(P); if (bad) throw new Error(`nflhof: ${bad} — not writing, the last good file stays`);
  if (!dry) { const u = await putPack("p1990_nfl-hof", gz); await putIndex({ "p1990_nfl-hof": { sha: u.sha, bytes: u.bytes, at: Date.now() } }) } else log("::notice title=nfl hof::dry run — nothing written");
  const V = Object.values(P), nh = V.filter(p => p.hof === 1).length, n = V.filter(p => p.hof >= 0).length, ns = V.filter(p => p.hof === -1).length;
  log(`::notice title=nfl hof list::${drop.length} off the not-yet-eligible list${drop.length ? ": " + drop.join("; ") : ""}`);
  log(`::notice title=nfl hof::${nh} Hall of Fame players + ${n - nh} not yet eligible + ${ns} snubs · ${skip.length} coaches/contributors left out · ${miss.length} pages not read${miss.length ? ` (${miss.slice(0, 20).join(", ")})` : ""} · ${reads} Wikipedia reads (${SN.reads} for the snubs) · ${gz.length} bytes (${gz0.length} without the snubs)`);
  const yrs = s => [s.finals.length ? `finalist ${s.finals.join(", ")}` : "", s.semis.length ? `semifinalist ${s.semis.join(", ")}` : ""].filter(Boolean).join("; ");
  const SL = Object.entries(SN.S).filter(([nm]) => !clash.includes(nm)).sort((a, b) => a[0].localeCompare(b[0]));
  /* the whole list, over as many notices as it takes (GitHub keeps ~4 KB of each and 10 a step, so the evidence sentences stay in the pack: snub.said) */
  { const txt = `${ns} — ${SL.map(([nm, p]) => `${nm} (${(p.pos.split(/[\/,]/)[0] || "").trim()}): ${p.snub.why.join(" + ")}${yrs(p.snub) ? " · " + yrs(p.snub) : ""}`).join(" | ")}`;
    for (let i = 0, n = 1; i < txt.length && n <= 3; i += 3900, n++) log(`::notice title=nfl hof snubs${n > 1 ? " " + n : ""}::${txt.slice(i, i + 3900)}`) }
  const M = SN.meta;
  /* the Pro Bowl path (the owner 8:31 pm): each title on its list and what its page gave, and who's on by that path alone */
  log(`::notice title=nfl hof pro bowl path::on by this path alone (${M.pbOnly.length}): ${M.pbOnly.join(", ") || "none"} · the list (${Object.keys(M.pbList).length}): ${((pbCands && pbCands.titles) || []).map(t => `${t}: ${M.pbList[t] || "not read"}`).join(" | ")}`.slice(0, 3900)); log(`::notice title=nfl hof snub search::searches ${JSON.stringify(M.searched)} · ${M.pages} candidate pages (${M.fromList} from the finalists list not in the Hall) · ${M.players} players read · passed a filter but no ballot years (left out): ${M.noYears.join(", ") || "none"} · finalists-list years outside his modern-era window (left out): ${M.offEra.join("; ") || "none"} · finalists-list names that aren't a player page: ${M.notPlayer.join(", ") || "none"}${clash.length ? ` · name clash, left out: ${clash.join(", ")}` : ""} · lists: ${Object.entries(M.lists).map(([k, v]) => `${k} ${v.top.join(" … ")}`).join(" · ")}`.slice(0, 3900));
  const chk = ["Barry Sanders", "Jerry Rice", "Lawrence Taylor", "Calvin Johnson", "Peyton Manning", "Jim Brown"].map(x => P[x] ? `${x}: ${P[x].t.map(t => t.join(" ")).join(", ")} · ${Object.entries(P[x].aw.reduce((o, [k]) => (o[k] = (o[k] || 0) + 1, o), {})).map(e => e.join(" ")).join(" ")}` : `${x}: missing`);
  log(`::notice title=nfl hof check::${chk.join(" | ").slice(0, 5000)}`);
  log(`::notice title=nfl hof teams::${Object.entries(TT).sort().map(([t, o]) => `${t} hof ${o.hof || 0} mvp ${o.mvp || 0} sb ${o.sb || 0} ap1 ${o.ap1 || 0} pb ${o.pb || 0}`).join(" · ").slice(0, 5800)}`);
  log(`::notice title=nfl hof skipped::${skip.join(", ").slice(0, 5000)}`);
  return { n, nh, ns, reads, skip: skip.length, miss: miss.length, bytes: gz.length, bytes0: gz0.length } }
