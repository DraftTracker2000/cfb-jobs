/* NBA trades since 2015 (Oct 24 — the owner on Be the GM: who a team will move "should take history into account … team records when they
   made trades"). NBA.com's official player movement log (the same one nba.com/players/transactions shows), trades only: each row is one
   piece a team received — a player, a draft pick, cash or draft consideration — and who it came from. The site matches players to its
   own season lines by name and reads each team's record from the season's games.
   Pack p2000_cbb-nbatrades: { v: 1, t, r: [[date "YYYY-MM-DD", trade id, received-by team name, from team name, what, NBA.com player id (0 = not a player)]] } */
const URL = "https://stats.nba.com/js/data/playermovement/NBA_Player_Movement.json";
const H = { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", "Referer": "https://www.nba.com/", "Origin": "https://www.nba.com", "Accept": "application/json, text/plain, */*" };
export function parseTradeRow(x) {
  const m = String(x.TRANSACTION_DESCRIPTION || "").match(/^(.+?) received (.+?) from (.+?)\.?$/); if (!m) return null;
  const what = m[2].replace(/^(guard|forward|center|guard-forward|forward-guard|forward-center|center-forward)\s+/i, "").trim();
  return [String(x.TRANSACTION_DATE || "").slice(0, 10), String(x.GroupSort || "").replace(/^Trade\s*/, ""), m[1].trim(), m[3].trim(), what, +x.PLAYER_ID || 0];
}
export async function buildNbaTrades({ putPack, log = console.log }) {
  const ac = new AbortController(), to = setTimeout(() => ac.abort(), 60000);
  const r = await fetch(URL, { headers: H, signal: ac.signal }).finally(() => clearTimeout(to)); if (!r.ok) throw new Error("player movement " + r.status);
  const J = await r.json(), R = ((J && J.NBA_Player_Movement && J.NBA_Player_Movement.rows) || []).filter(x => x.Transaction_Type === "Trade").map(parseTradeRow).filter(Boolean);
  R.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
  await putPack("p2000_cbb-nbatrades", { v: 1, t: Date.now(), r: R });
  log(`nba trades: ${R.length} pieces in ${new Set(R.map(x => x[1])).size} trades, ${R[0] && R[0][0]} to ${R.length && R[R.length - 1][0]}`); return R;
}
/* NBA playoff games since 2003 (Oct 24 — the owner picked "Name the champion" for the NBA side: a playoff run — the opponents and the series —
   name the team). ESPN's scoreboard, day by day through each spring's playoffs (about 75 reads a season, once; finished seasons are kept). The site builds the series from the games.
   Pack p2000_cbb-nbapo: { v: 1, t, s: { season: [[date, home abbr, away abbr, home pts, away pts, home name, away name, note]] } }.
   Finished seasons are kept from the last run; the current one is re-read. */
export async function buildNbaPlayoffs({ getPack, putPack, log = console.log, upto }) {
  const prev = await getPack("p2000_cbb-nbapo").catch(() => null), S = (prev && prev.s) || {}; let reads = 0;
  const last = upto || new Date().getUTCFullYear();
  /* 2020's playoffs were in the bubble (August–October) and 2021's ran late (May–July) */
  const WIN = { 2020: [7, 15, 9, 13], 2021: [4, 20, 6, 22] };
  for (let y = 2003; y <= last; y++) { if (S[y] && S[y].length && y < last && (!WIN[y] || (prev && prev.v >= 2))) continue; const [m0, d0, m1, d1] = WIN[y] || [3, 12, 5, 24];
    /* ESPN's scoreboard takes one day at a time for the NBA (a date range is refused): every day from mid-April to late June */
    try { const out = [], ev = [];
      for (let t = Date.UTC(y, m0, d0); t <= Date.UTC(y, m1, d1); t += 864e5) { const d = new Date(t).toISOString().slice(0, 10).replace(/-/g, "");
        const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${d}&seasontype=3`, { headers: { "User-Agent": "Mozilla/5.0 (mycbbbigboard.com data job)" } }); reads++;
        if (r.ok) { const J = await r.json(); ev.push(...(J.events || [])) } await new Promise(z => setTimeout(z, 120)) }
      for (const e of ev) { const c = (e.competitions || [])[0]; if (!c || !(c.status && c.status.type && c.status.type.completed)) continue;
        const h = (c.competitors || []).find(x => x.homeAway === "home"), a = (c.competitors || []).find(x => x.homeAway === "away"); if (!h || !a) continue;
        out.push([String(e.date || "").slice(0, 10), h.team.abbreviation, a.team.abbreviation, +h.score, +a.score, h.team.displayName, a.team.displayName, ((c.notes || [])[0] || {}).headline || ""]) }
      out.sort((p, q) => p[0].localeCompare(q[0])); if (out.length) S[y] = out; log(`nba playoffs ${y}: ${out.length} games`) } catch (e) { log(`nba playoffs ${y}: ${e.message}`) } }
  await putPack("p2000_cbb-nbapo", { v: 2, t: Date.now(), s: S }); log(`nba playoffs: ${Object.keys(S).length} seasons, ${Object.values(S).reduce((a, x) => a + x.length, 0)} games, ${reads} ESPN reads`); return S;
}
/* Every NBA playoff bracket since 1970 (Oct 24 — the owner: "no way to find it just by searching nba champions and then looking at who they beat …
   just the champions if we can go back far enough … the same thing for the team that lost the finals … chasing larry"). Wikipedia's
   "{year} NBA playoffs" page carries the bracket as a template (12TeamBracket, 16TeamBracket …): each series' two teams, their seeds (E1,
   W4 …) and series wins. One read a season; finished seasons are kept.
   Pack p2000_cbb-nbabrk: { v: 1, t, s: { season: [[round, team A, seed A, wins A, team B, seed B, wins B]] }, rd: { season: [round names] } } */
const WUA = { "User-Agent": "mycbbbigboard.com data job (basketball stats site; contact via the site)" };
export function parseNbaBracket(w) {
  const cands = [...String(w).matchAll(/\{\{\s*\d+TeamBracket[^]*?\n\}\}/g)].map(m => m[0]); const t = cands.find(c => /Finals/i.test(c) && /RD4/.test(c)) || cands.sort((a, b) => b.length - a.length)[0]; if (!t) return null;
  const P = {}, names = [];
  for (const m of t.matchAll(/\|\s*RD(\d)\s*=\s*([^\n|]*)/g)) names[+m[1]] = m[2].replace(/\[\[[^|\]]*\|([^\]]*)\]\]/g, "$1").replace(/[\[\]']/g, "").trim();
  for (const m of t.matchAll(/\|\s*RD(\d)-(seed|team|score)(\d+)\s*=\s*([^\n]*)/g)) { const k = m[1] + "|" + (+m[3]); (P[k] = P[k] || {})[m[2]] = m[4].trim() }
  const clean = v => String(v || "").replace(/\{\{\s*nowrap\s*\|/gi, "").replace(/\}\}/g, "").replace(/'{2,}/g, "").replace(/<[^>]*>/g, "").replace(/\*/g, "").trim();
  const LINKED = new Set(), team = v => { const c = clean(v), m = c.match(/\[\[([^|\]]+)(?:\|[^\]]*)?\]\]/); if (!m) return c.replace(/[\[\]]/g, "") || null; const n = m[1].replace(/^\d{4}[–-]\d{2,4}\s+/, "").replace(/\s+season$/, "").trim(); LINKED.add(n); return n };
  const out = [];
  for (const k of Object.keys(P)) { const [r, i] = k.split("|").map(Number); if (i % 2 === 0) continue; const A = P[k], B = P[r + "|" + (i + 1)]; if (!A || !B) continue;
    const ta = team(A.team), tb = team(B.team), sa = parseInt(clean(A.score)), sb = parseInt(clean(B.score)); if (!ta || !tb || isNaN(sa) || isNaN(sb)) continue;
    out.push([r, ta, clean(A.seed), sa, tb, clean(B.seed), sb]) }
  /* later rounds often name a team by its city only ("Chicago", "LA Lakers"): give it the full name it has elsewhere in the bracket */
  const full = [...LINKED];
  const fix = n => { if (full.includes(n)) return n; const L = n.replace(/^LA\s+/, "Los Angeles "), hit = full.filter(f => f === L || f.startsWith(L + " ")); return hit.length === 1 ? hit[0] : n };
  for (const x of out) { x[1] = fix(x[1]); x[4] = fix(x[4]) }
  out.sort((a, b) => a[0] - b[0]); return { s: out, rd: names.slice(1) };
}
export async function buildNbaBrackets({ getPack, putPack, log = console.log, upto }) {
  const prev0 = await getPack("p2000_cbb-nbabrk").catch(() => null), prev = prev0 && prev0.v >= 2 ? prev0 : null, S = (prev && prev.s) || {}, RD = (prev && prev.rd) || {}; let reads = 0, bad = [];
  const now = new Date(), last = upto || (now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1);
  /* four seasons a read (Wikipedia returns several pages' text at once), with retries — one read a season was throttled after three */
  const need = []; for (let y = 1970; y <= last; y++) if (!(S[y] && S[y].length && y < last)) need.push(y);
  for (let k = 0; k < need.length; k += 4) { const Y = need.slice(k, k + 4), titles = Y.map(y => y + " NBA playoffs"); let j = null;
    for (let a = 0; a < 4 && !j; a++) { try { const r = await fetch(`https://en.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&redirects=1&format=json&formatversion=2&titles=${encodeURIComponent(titles.join("|"))}`, { headers: WUA }); reads++;
      if (r.ok) j = await r.json(); else { log(`nba brackets: ${r.status}`); await new Promise(z => setTimeout(z, 3000 * (a + 1))) } } catch (e) { await new Promise(z => setTimeout(z, 3000 * (a + 1))) } }
    if (!j) { for (const y of Y) { try { const r = await fetch(`https://en.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&redirects=1&format=json&formatversion=2&titles=${encodeURIComponent(y + " NBA playoffs")}`, { headers: WUA }); reads++; const j2 = await r.json(), p2 = ((j2.query || {}).pages || [])[0], w = p2 && p2.revisions && p2.revisions[0] && p2.revisions[0].slots.main.content, B = w && parseNbaBracket(w); if (B && B.s.length) { S[y] = B.s; RD[y] = B.rd } else bad.push(y + ":" + r.status) } catch (e) { bad.push(y + ":" + e.message) } await new Promise(z => setTimeout(z, 800)) } continue }
    const red = {}; for (const x of (j.query && j.query.redirects) || []) red[x.to] = x.from;
    for (const pg of (j.query && j.query.pages) || []) { const ti = red[pg.title] || pg.title, y = +String(ti).slice(0, 4); let w = pg.revisions && pg.revisions[0] && pg.revisions[0].slots.main.content;
      /* a batch can leave a page's text out (it continues in a later read): fetch that one on its own */
      if (!w) try { const r = await fetch(`https://en.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&redirects=1&format=json&formatversion=2&titles=${encodeURIComponent(y + " NBA playoffs")}`, { headers: WUA }); reads++; const j2 = await r.json(), p2 = ((j2.query || {}).pages || [])[0]; w = p2 && p2.revisions && p2.revisions[0] && p2.revisions[0].slots.main.content; await new Promise(z => setTimeout(z, 600)) } catch (e) { }
      const B = w && parseNbaBracket(w); if (B && B.s.length) { S[y] = B.s; RD[y] = B.rd } else bad.push(y) }
    await new Promise(z => setTimeout(z, 1000)) }
  await putPack("p2000_cbb-nbabrk", { v: 2, t: Date.now(), s: S, rd: RD }); log(`nba brackets: ${Object.keys(S).length} seasons, ${reads} Wikipedia reads${bad.length ? `, no bracket: ${bad.join(" ")}` : ""}`); return S;
}
/* Every NBA player's teams, season by season, back to the 1960s (Oct 24 — the owner on Teammate chain: "it only covers seasons since 2008–09 …
   this makes it a non-starter bc people would be frustrated by that"). From Wikipedia: the members of each team's "players" category,
   and each player's infobox (years1 / team1 …: {{nbay|1993|start}}–{{nbay|1998|end}}, [[2003–04 NBA season|2004]], or plain years).
   A player traded during a season is on both teams that season. Teams are folded into franchises (Bullets → Wizards, SuperSonics →
   Thunder …). Pack p2000_cbb-nbacareers: { v: 1, t, p: { name: [[franchise, first season, last season]] } } — seasons by their start year. */
export const NBA_FR = { "Atlanta Hawks": "ATL", "St. Louis Hawks": "ATL", "Boston Celtics": "BOS", "Brooklyn Nets": "BKN", "New Jersey Nets": "BKN", "New York Nets": "BKN", "Charlotte Hornets": "CHA", "Charlotte Bobcats": "CHA",
  "Chicago Bulls": "CHI", "Cleveland Cavaliers": "CLE", "Dallas Mavericks": "DAL", "Denver Nuggets": "DEN", "Detroit Pistons": "DET", "Golden State Warriors": "GS", "San Francisco Warriors": "GS", "Philadelphia Warriors": "GS",
  "Houston Rockets": "HOU", "San Diego Rockets": "HOU", "Indiana Pacers": "IND", "Los Angeles Clippers": "LAC", "LA Clippers": "LAC", "San Diego Clippers": "LAC", "Buffalo Braves": "LAC", "Los Angeles Lakers": "LAL", "Minneapolis Lakers": "LAL",
  "Memphis Grizzlies": "MEM", "Vancouver Grizzlies": "MEM", "Miami Heat": "MIA", "Milwaukee Bucks": "MIL", "Minnesota Timberwolves": "MIN", "New Orleans Pelicans": "NO", "New Orleans Hornets": "NO", "New Orleans/Oklahoma City Hornets": "NO",
  "New York Knicks": "NY", "Oklahoma City Thunder": "OKC", "Seattle SuperSonics": "OKC", "Orlando Magic": "ORL", "Philadelphia 76ers": "PHI", "Syracuse Nationals": "PHI", "Phoenix Suns": "PHX", "Portland Trail Blazers": "POR",
  "Sacramento Kings": "SAC", "Kansas City Kings": "SAC", "Kansas City-Omaha Kings": "SAC", "Kansas City–Omaha Kings": "SAC", "Cincinnati Royals": "SAC", "Rochester Royals": "SAC", "San Antonio Spurs": "SA", "Toronto Raptors": "TOR",
  "Utah Jazz": "UTAH", "New Orleans Jazz": "UTAH", "Washington Wizards": "WSH", "Washington Bullets": "WSH", "Capital Bullets": "WSH", "Baltimore Bullets": "WSH", "Chicago Zephyrs": "WSH", "Chicago Packers": "WSH" };
/* (Dec 24) a page can put a stop's years and its team on one line ("| years1 = 2002–2006 | team1 = [[Philadelphia 76ers]]"): John Salmons, Brad Miller, Reggie Evans, T. J. Ford and Raja Bell's Phoenix weren't read. Each on its own line first */
export const oneALine = w => String(w).replace(/([^\n\s])[ \t]*\|[ \t]*((?:years|team)\d+)[ \t]*=/g, "$1\n| $2 =");
export function parseNbaCareer(w0, nowStart) {
  const w = oneALine(w0), k = w.search(/\{\{\s*Infobox basketball/i); if (k < 0) return null; const box = w.slice(k, k + 12000), P = {};
  for (const m of box.matchAll(/\n\s*\|\s*(years|team)(\d+)\s*=\s*([^\n]*)/g)) (P[m[2]] = P[m[2]] || {})[m[1]] = m[3];
  const out = [];
  for (const i of Object.keys(P).sort((a, b) => a - b)) { const { years, team } = P[i]; if (!years || !team) continue;
    const tm = (team.match(/\[\[([^|\]]+)/) || [])[1] || team.replace(/[\[\]']/g, "").trim(), fr = NBA_FR[tm.trim()]; if (!fr) continue;
    /* each year mark: {{nbay|Y|start}} / {{nbay|Y|end}} / {{nbay|Y}} = the season starting Y; [[1993–94 NBA season|1994]] = that season; a plain year */
    const marks = []; for (const m of years.matchAll(/\{\{\s*nbay\s*\|\s*(\d{4})[^}]*\}\}|\[\[(\d{4})[–-]\d{2,4} NBA season[^\]]*\]\]|\b(19|20)(\d{2})\b|present/gi)) {
      if (/present/i.test(m[0])) marks.push({ s: nowStart, plain: 0 }); else if (m[1]) marks.push({ s: +m[1], plain: 0 }); else if (m[2]) marks.push({ s: +m[2], plain: 0 }); else marks.push({ s: +(m[3] + m[4]), plain: 1 }) }
    if (!marks.length) continue; const a = marks[0], b = marks[marks.length - 1];
    /* plain years are calendar years: "1979–1992" is the 1979–80 season through 1991–92 */
    const s0 = a.s, s1 = marks.length === 1 ? a.s : b.plain ? Math.max(s0, b.s - 1) : b.s; out.push([fr, s0, s1]) }
  return out.length ? out : null;
}
/* how decorated an NBA career was: the infobox highlights that are NBA honors (All-Star picks, All-NBA, titles, awards — not college) — the chain game's
   two ends are players people know */
export function nbaHonors(w) { const k = String(w).search(/\n\s*\|\s*highlights\s*=/); if (k < 0) return 0; const rest = w.slice(k).trimStart(), e = rest.search(/\n\s*\|\s*[a-z_]+\s*=|\n\}\}/); const h = (e < 0 ? rest : rest.slice(0, e)).replace(/^\s*\|\s*highlights\s*=\s*/, "\n"); return h.split("\n").filter(l => /^\s*\*/.test(l) && /NBA|All-Star|Hall of Fame/i.test(l) && !/NCAA|All-American|college|G League|D-League|WNBA|EuroLeague|FIBA|Olympic/i.test(l)).length }
/* his NBA honors with their seasons (Oct 24 — the owner: "for team pages on the history tab it would have the award counts mvps. all-pro's etc
   and then those would be the players that are added to those team pages"): each highlights line read for the honor and its years —
   {{nbay|1994|end}} = the 1994–95 season, {{nbafy|1981}} = the 1981 Finals (1980–81), {{nasg|1995}} = the 1995 All-Star Game (1994–95),
   a plain year = the season ending that year; a range ("{{nasg|1995}}–{{nasg|1998}}") is every season in it. Seasons by start year.
   Kinds: mvp, fmvp, champ, allstar, nba1/nba2/nba3 (All-NBA teams), def (All-Defensive), dpoy, roy, smoy, mip, scoring, hof. */
const AW_KIND = [[/Conference Finals|NBA Cup|In-Season Tournament/i, null], [/Finals Most Valuable|Finals MVP/i, "fmvp"], [/All-Star Game (?:Most Valuable|MVP)|All-Star MVP/i, null], [/Most Valuable Player|\bMVP\b/i, "mvp"], [/NBA champion/i, "champ"],
  [/All-Star/i, "allstar"], [/All-NBA First/i, "nba1"], [/All-NBA Second/i, "nba2"], [/All-NBA Third/i, "nba3"], [/All-NBA Team/i, "nba1"], [/All-Defensive/i, "def"], [/Defensive Player of the Year/i, "dpoy"],
  [/All-Rookie/i, null], [/Rookie of the Year/i, "roy"], [/Sixth Man/i, "smoy"], [/Most Improved/i, "mip"], [/scoring champion|points leader/i, "scoring"], [/Hall of Fame/i, "hof"]];
export function nbaAwards(w) { const k = String(w).search(/\n\s*\|\s*highlights\s*=/); if (k < 0) return []; const rest = w.slice(k).trimStart(),   /* (Dec 25) a blank line above the list hid it all: Banchero's Rookie of the Year, Vin Baker's two All-NBA teams */
    e = rest.search(/\n\s*\|\s*[a-z_]+\s*=|\n\}\}/), out = [];
  /* footnotes and refs out (Russell's titles line carries a footnote citing the FIBA Hall of Fame), and nothing from his coaching years */
  let h = (e < 0 ? rest : rest.slice(0, e)).replace(/^\s*\|\s*highlights\s*=\s*/, "\n").replace(/<ref[^>]*\/>/g, "").replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, "").replace(/\{\{\s*efn[^{}]*\}\}/gi, "");
  const co = h.search(/(?:'''|\n\s*;)\s*As (?:an? )?(?:head |assistant )?(?:coach|executive)/i); if (co > 0) h = h.slice(0, co);
  /* Oct 25: link targets dropped first ("[[1951–52 NBA season|1952]]" is 1952), every line has to say NBA (other leagues' Finals MVPs
     were counting), the All-Star Game MVP and conference-finals MVP aren't the MVP or Finals MVP, and the Hall of Fame is its own field */
  if (/\n\s*\|\s*HOF_player\s*=\s*[^\s|}]/i.test(w)) out.push(["hof", 0]);
  for (const l00 of h.split("\n")) { const l0 = l00.replace(/\s\|\s*[a-z_]+\s*=.*$/i, "");   /* Nov 21: the next field can sit on the same line ("… MVP (2004) | stats_league = NBA" made a college tournament MVP an NBA one) */
    const l = l0.replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, "$1"); if (!/^\s*\*/.test(l) || !/NBA/.test(l0) || /NCAA|All-American|college|G League|D-League|Development League|NBDL|WNBA|EuroLeague|FIBA|Olympic|ABA\b/i.test(l)) continue;
    const kd = AW_KIND.find(([re]) => re.test(l0)); if (!kd || !kd[1]) continue; const kind = kd[1];
    if (kind === "hof") { if (!out.some(x => x[0] === "hof")) out.push(["hof", 0]); continue }
    const par = l.slice(l.indexOf("(") >= 0 ? l.indexOf("(") : l.length); const marks = [];
    for (const m of par.matchAll(/\{\{\s*(nbay|nbafy|nasg)\s*\|\s*(\d{4})[^}]*\}\}|\b((?:19|20)\d{2})\b|([–-])/gi)) {
      if (m[4]) { marks.push("-"); continue } const y = m[2] ? +m[2] : +m[3]; const t = (m[1] || "").toLowerCase();
      marks.push(t === "nbay" ? y : t ? y - 1 : y - 1) }
    const S = []; for (let i = 0; i < marks.length; i++) { if (marks[i] === "-") continue; if (marks[i + 1] === "-" && typeof marks[i + 2] === "number") { for (let y = marks[i]; y <= marks[i + 2] && y - marks[i] < 25; y++) S.push(y); i += 2 } else S.push(marks[i]) }
    for (const y of [...new Set(S)]) if (!out.some(x => x[0] === kind && x[1] === y)) out.push([kind, y]) }
  return out }
/* All-Star picks from Wikipedia's "List of NBA All-Stars" (Nov 15 — the owner, 7:59 am: "are all star boards an option"; 8:14 am: "yes to 1-4"):
   the infobox lines put some players a pick too high (Kobe 19 for 18, Bird 13 for 12, Doc Rivers 5 for 1 — coaching and contest lines
   read as picks), so the list is the record for every player on it. Its third column holds the game years ("2005–2026", "1970–1977;
   1979–1989"); a pick is stored by season start year like the rest (the 1998 game = 1997–98 → 1997). No game in 1999 (lockout). */
export function parseAllStarList(html) {
  const tabs = String(html).split(/<table[^>]*class="[^"]*wikitable/).slice(1), out = {};
  for (const t of tabs) { const body = t.split("</table>")[0]; if (!/Selections/i.test(body.slice(0, 1500))) continue;
    for (const tr of body.split(/<tr[\s>]/).slice(1)) { const td = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1]); if (td.length < 3) continue;
      const nm = ((td[0].match(/title="([^"]+)"/) || [])[1] || "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s*\([^)]*\)\s*$/, "").trim(); if (!nm) continue;
      const n = +td[1].replace(/<[^>]*>/g, "").trim(), txt = td[2].replace(/<[^>]*>/g, "").replace(/&#8211;|&ndash;/g, "–"), ys = [];
      for (const p of txt.split(/[;,]/)) { const m = p.match(/(\d{4})\s*[–\-−]\s*(\d{2,4})/); if (m) { let b = +m[2]; if (b < 100) b = Math.floor(+m[1] / 100) * 100 + b; for (let y = +m[1]; y <= b; y++) if (y !== 1999) ys.push(y) } else { const y = parseInt(p); if (y > 1900) ys.push(y) } }
      if (n && ys.length === n) out[nm] = ys.map(y => y - 1) }
    if (Object.keys(out).length) break }
  return out }
/* the list is asked for up to four times when Wikipedia says it's busy, and the last good one is kept (p2000_cbb-allstars): on Dec 26 one "429" right after the careers were read again left dunk-contest winners as All-Stars (Mac McClung 3).
   Held to the kept list the file isn't marked, so the next run asks again */
export async function fixAllStars({ getPack, putPack, log = console.log, force = false, wait = ms => new Promise(z => setTimeout(z, ms)) }) {
  const C = await getPack("p2000_cbb-nbacareers"); if (!C || !C.aw) return log("all-stars: no careers pack");
  if (C.asv === 1 && !force) return;
  const ask = async () => { for (let a = 0; a < 4; a++) { if (a) await wait(20000 * a); try { const r = await fetch("https://en.wikipedia.org/w/api.php?" + new URLSearchParams({ action: "parse", page: "List of NBA All-Stars", prop: "text", format: "json", formatversion: "2" }), { headers: WUA });
    if (r.ok) return parseAllStarList((await r.json()).parse.text); log("all-stars: list read failed " + r.status) } catch (e) { log("all-stars: " + e.message) } } return {} };
  let L = await ask(), n = Object.keys(L).length, live = n >= 400;
  if (!live) { const K = await getPack("p2000_cbb-allstars").catch(() => null); if (!K || !K.l || Object.keys(K.l).length < 400) return log(`all-stars: only ${n} players read — left as it was`); L = K.l; log(`all-stars: the last good list, ${Object.keys(L).length} players`) }
  /* names as keys without accents or punctuation. A name the list spells another way (Mike Conley Jr., Rod Hundley,
     Nathaniel Clifton) is the same player when the last name and every year match. Picks outside a player's own NBA years are never
     given to him (two players named Eddie Johnson share one name here). */
  const SFX = /\s+(Jr\.?|Sr\.?|II|III|IV)$/, key = s => String(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, ""), AKA = { "Metta Sandiford-Artest": "Metta World Peace" };
  const byKey = {}, byLast = {}, last = s => key(String(s).replace(SFX, "").split(/\s+/).pop());
  for (const [nm, ys] of Object.entries(L)) { byKey[key(nm)] = ys; (byLast[last(nm)] = byLast[last(nm)] || []).push(ys) }
  let changed = 0, removed = 0, added = 0; const ex = [];
  for (const nm of new Set([...Object.keys(C.aw), ...Object.keys(C.p || {})])) { const have = (C.aw[nm] || []).filter(x => x[0] === "allstar").map(x => x[1]).sort((a, b) => a - b);
    const want = byKey[key(AKA[nm] || nm)] || ((byLast[last(nm)] || []).find(ys => have.length && ys.join() === have.join())) || [];
    if (want.join() === have.join()) continue;
    const st = (C.p || {})[nm]; if (st && st.length && want.some(y => !st.some(t => y >= t[1] - 1 && y <= t[2]))) { if (ex.length < 12) ex.push(`${nm} left as is (list years outside his career)`); continue } if (!want.length) removed++; else if (!have.length) added++; else changed++; if (ex.length < 12) ex.push(`${nm} ${have.length}→${want.length}`);
    const rest = (C.aw[nm] || []).filter(x => x[0] !== "allstar"); const nw = rest.concat(want.map(y => ["allstar", y])); if (nw.length) C.aw[nm] = nw; else delete C.aw[nm] }
  if (live) { C.asv = 1; await putPack("p2000_cbb-allstars", { v: 1, t: Date.now(), l: L }).catch(e => log("all-stars: " + e.message)) } else delete C.asv; await putPack("p2000_cbb-nbacareers", C);
  log(`all-stars: list of ${Object.keys(L).length} players · ${changed} counts fixed, ${removed} players' picks taken off (not on the list), ${added} added · ${ex.join(", ")}`) }
/* G League honors read as NBA ones (Nov 21 — found building Lock It In's NBA side: NBA MVP for Ansu Sesay 2001–02, Tony Allen 2003–04,
   Matt Carroll 2004–05 and Rookie of the Year for Desmond Penigar 2003–04, James Thomas 2004–05; the owner, 2:50 am: "seems like a no brainer
   fix"). The highlights line said "NBA Development League", which the reader didn't leave out; it does now. This pass reads again only the
   pages of players in a season that has two winners of a one-winner award, with the fixed reader, and keeps their All-Star picks as they are
   (fixAllStars set those from the league's list). */
export async function fixMinorAwards({ getPack, putPack, log = console.log, force = false }) {
  const C = await getPack("p2000_cbb-nbacareers"); if (!C || !C.aw) return log("minor-league awards: no careers pack");
  if (C.mlv === 1 && !force) return;
  /* by hand first (Nov 21, 12:13 pm — the owner: "why wouldn't you just manually make the changes to the awards"): the five G League awards that were
     read as NBA ones, checked against each player's page on Nov 21. No Wikipedia needed, so a busy Wikipedia can't stop it */
  const HAND = [["Ansu Sesay", "mvp", 2001], ["Tony Allen", "mvp", 2003], ["Matt Carroll", "mvp", 2004], ["Desmond Penigar", "roy", 2003], ["James Thomas", "roy", 2004]], hd = [];
  for (const [nm, k, y] of HAND) { const L = C.aw[nm]; if (!L) continue; const i = L.findIndex(x => x[0] === k && x[1] === y); if (i < 0) continue; L.splice(i, 1); hd.push(`${nm} −${k} ${y}`); if (!L.length) delete C.aw[nm] }
  if (hd.length) log("minor-league awards by hand: " + hd.join(" · "));
  const ONE = ["mvp", "fmvp", "dpoy", "roy", "smoy", "mip", "scoring"], by = {};
  for (const [nm, aw] of Object.entries(C.aw)) for (const [k, y] of aw) if (ONE.includes(k)) (by[k + "|" + y] = by[k + "|" + y] || []).push(nm);
  const TIES = new Set(["roy|1970", "roy|1994", "roy|1999"]), sus = [...new Set(Object.entries(by).filter(([k, L]) => L.length > 1 && !TIES.has(k)).flatMap(([, L]) => L))]; if (!sus.length) { C.mlv = 1; await putPack("p2000_cbb-nbacareers", C); return log("minor-league awards: nothing to fix") }
  const now = new Date(), nowStart = now.getUTCMonth() >= 8 ? now.getUTCFullYear() : now.getUTCFullYear() - 1, done = {}, out = [];
  const tl = sus.flatMap(n => [n, n + " (basketball)"]);
  /* names the plain title doesn't reach (James Thomas): the search's first few basketball pages */
  for (const n of sus) { try { const r = await fetch("https://en.wikipedia.org/w/api.php?" + new URLSearchParams({ format: "json", formatversion: "2", action: "query", list: "search", srsearch: `${n} basketball`, srlimit: "3" }), { headers: WUA }); await new Promise(z => setTimeout(z, 1200)); if (r.status === 429) { log("minor-league awards: search busy (429): " + (await r.text()).slice(0, 160).replace(/\s+/g, " ")); break } if (r.ok) { const j = await r.json(); for (const x of (j.query && j.query.search) || []) if (String(x.title).replace(/\s*\([^)]*\)\s*$/, "").trim() === n && !tl.includes(x.title)) tl.push(x.title) } } catch (e) { } }
  for (let k = 0; k < tl.length; k += 20) { const q = new URLSearchParams({ format: "json", formatversion: "2", action: "query", prop: "revisions", rvprop: "content", rvslots: "main", rvsection: "0", redirects: "1", titles: tl.slice(k, k + 20).join("|") });
    /* Nov 21: the 8:07 am run got a 429 here after the searches ran back to back; now the searches pause, and a busy answer waits and tries again */
    let r; for (let a = 0; a < 5; a++) { r = await fetch("https://en.wikipedia.org/w/api.php?" + q, { headers: WUA }); if (r.status !== 429 && r.status < 500) break; await new Promise(z => setTimeout(z, 4000 * (a + 1) ** 2)) }
    if (!r.ok) return log("minor-league awards: read failed " + r.status + " — left as it was · " + (await r.text().catch(() => "")).slice(0, 200).replace(/\s+/g, " ")); const j = await r.json();
    for (const pg of (j.query && j.query.pages) || []) { const w = pg.revisions && pg.revisions[0] && pg.revisions[0].slots.main.content; if (!w || !parseNbaCareer(w, nowStart)) continue; const nm = String(pg.title).replace(/\s*\([^)]*\)\s*$/, "").trim(); if (sus.includes(nm) && !done[nm]) done[nm] = nbaAwards(w) }
    await new Promise(z => setTimeout(z, 400)) }
  let fixed = 0; for (const nm of sus) { const nw = done[nm]; if (!nw) { out.push(nm + " not read"); continue } const old = C.aw[nm] || [], keepAS = old.filter(x => x[0] === "allstar"), next = nw.filter(x => x[0] !== "allstar").concat(keepAS);
    const gone = old.filter(x => !next.some(y => y[0] === x[0] && y[1] === x[1])), added = next.filter(x => !old.some(y => y[0] === x[0] && y[1] === x[1]));
    if (gone.length || added.length) { fixed++; out.push(`${nm}: ${gone.map(x => "−" + x[0] + " " + x[1]).concat(added.map(x => "+" + x[0] + " " + x[1])).join(" ")}`) }
    if (next.length) C.aw[nm] = next; else delete C.aw[nm] }
  C.mlv = 1; await putPack("p2000_cbb-nbacareers", C); log(`minor-league awards: ${sus.length} players read again, ${fixed} changed · ${out.join(" · ")}`) }
/* where a player came from (Oct 26 — the owner: "we have draft data … don't we know where players like luka came from"): the infobox's high
   school, college, the clubs he played for before his first NBA season, nationality and draft line */
/* a name kept on one line ({{nowrap|[[College of Southern Idaho]] (1971–1973)}}) is still the name: the reader dropped it, so 45 men lost a junior college and others half a high school (Dec 29) */
/* a list written as a template, over several lines ({{Plainlist| * [[A]] * [[B]] }}, {{ubl|A|B}}), as one line: "A, B" (Dec 25: Kawhi Leonard's high school read "{{Plainlist|") */
export const flatLists = w => String(w).replace(/\[\[[^\[\]|]*\|([^\[\]]*)\]\]/g, "$1").replace(/\[\[([^\[\]]*)\]\]/g, "$1").replace(/\{\{\s*(?:nowrap|nobr|no ?wrap)\s*\|([^{}]*)\}\}/gi, "$1").replace(/\{\{\s*(?:plain ?list|ubl|unbulleted list|flat ?list|hlist)\s*\|([^{}]*)\}\}/gi, (m, x) => x.split(/\n?\s*\*\s*|\|/).map(v => v.replace(/\s+/g, " ").trim()).filter(v => v && !/^\w+\s*=/.test(v)).join(", "));
/* a list written as plain lines under the field (| college = * [[Tyler JC]] * [[Marquette]], each on its own line), as one line. The reader took the field's own line only, so 780 men with a high school had no
   college (Jimmy Butler, Dennis Rodman) and others lost all but the first school, a star in front of it (Dec 26) */
export const fieldLists = w => String(w).replace(/(\n[ \t]*\|[ \t]*(?:high_school|college)[ \t]*=)([^\n]*)((?:\s*\n[ \t]*\*[^\n]*)*)/gi, (m, k, first, rest) => !rest && !/^\s*\*/.test(first) ? m : k + " " + [first, ...rest.split("\n")].map(v => v.replace(/^[\s*]+/, "").trim()).filter(Boolean).join(", "));
export function nbaOrigin(w0) { const w = fieldLists(oneALine(flatLists(String(w0).replace(/<!--[\s\S]*?-->/g, "")))), f = k => { const m = w.match(new RegExp(`\\n[ \\t]*\\|[ \\t]*${k}[ \\t]*=[ \\t]*([^\\n]*)`, "i")); return m ? m[1].replace(/<ref[^>]*\/>|<ref[^>]*>.*?<\/ref>/g, "").replace(/\{\{[^{}]*\}\}/g, "").replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, "$1").replace(/\[\[([^\]]*)\]\]/g, "$1").replace(/<br\s*\/?>/g, ", ").replace(/''+/g, "").replace(/&ndash;/g, "–").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\{\{.*$/, "").replace(/\s+/g, " ").trim() : "" };
  const o = { hs: f("high_school"), col: f("college"), nat: f("nationality"), dy: +f("draft_year").replace(/\D/g, "").slice(0, 4) || null, dr: +f("draft_round").replace(/\D/g, "") || null, dp: +f("draft_pick").replace(/\D/g, "") || null, dt: f("draft_team"), pre: [] };
  const first = (w.match(/\|\s*career_start\s*=\s*(\d{4})/i) || [])[1];
  for (let i = 1; i <= 8; i++) { const yrs = f(`years${i}`), tm = f(`team${i}`); if (!yrs || !tm) continue; const y0 = +(yrs.match(/\d{4}/) || [])[0]; if (/NBA|Lakers|Celtics|Mavericks|Hawks|Nets|Hornets|Bulls|Cavaliers|Nuggets|Pistons|Warriors|Rockets|Pacers|Clippers|Grizzlies|Heat|Bucks|Timberwolves|Pelicans|Knicks|Thunder|Magic|76ers|Suns|Trail Blazers|Kings|Spurs|Raptors|Jazz|Wizards|SuperSonics|Bobcats|Hornets/.test(tm)) break; o.pre.push([yrs, tm]) }
  if (!o.hs && !o.col && !o.pre.length && !o.dy) return null; return o }
/* Two men, one name (Dec 26). The file is kept by name, so both men's clubs were on one line and the last page read put its honors, college and draft pick over the other's: Johnny Davis of the 2022 Wizards had 1976's Dayton and a title, and
   Eddie Johnson's two All-Star games were gone. The one who played last keeps the name; the other is "Eddie Johnson (1977)", by the fall of his first season. L = that name's pages: [{ p, h, aw, o }] */
export function twoMen(nm, L) { const end = x => Math.max(...x.p.map(c => c[2])), start = x => Math.min(...x.p.map(c => c[1])), on = [], out = {};
  for (const x of L) if (x.p.length && !on.some(y => JSON.stringify([y.p, y.o]) === JSON.stringify([x.p, x.o]))) on.push(x); if (!on.length) { if (L.length) out[nm] = L[L.length - 1]; return out }
  on.sort((a, b) => end(b) - end(a) || start(b) - start(a)); on.forEach((x, i) => { let k = i ? `${nm} (${start(x)})` : nm; while (out[k]) k += "*"; out[k] = x }); return out }
const plainName = t => String(t).replace(/\s*\([^)]*\)\s*$/, "").trim(), readMan = (w, nowStart) => { const p0 = parseNbaCareer(w, nowStart); if (!p0) return null; const p = p0.filter((c, i) => p0.findIndex(x => x.join() === c.join()) === i); let o = null; try { o = nbaOrigin(w) } catch { } return { p, h: nbaHonors(w), aw: nbaAwards(w), o } };
const putMan = (C, k, x) => { C.p[k] = x.p; for (const [f, v] of [["h", x.h], ["aw", x.aw && x.aw.length ? x.aw : null], ["o", x.o]]) { C[f] = C[f] || {}; if (v) C[f][k] = v; else delete C[f][k] } };
/* the same for the file on hand, without reading 5,000 pages again: the clubs' lists of names (30 reads), then only the pages of names two men have */
export async function splitNames({ getPack, putPack, log = console.log }) {
  const C = await getPack("p2000_cbb-nbacareers"); if (!C || !C.p) return log("shared names: no careers pack"); if (C.two === 1) return;
  const now = new Date(), nowStart = now.getUTCMonth() >= 8 ? now.getUTCFullYear() : now.getUTCFullYear() - 1, T = new Set(); let reads = 0;
  const call = async q => { for (let a = 0; a < 5; a++) { const r = await fetch("https://en.wikipedia.org/w/api.php?" + new URLSearchParams({ format: "json", formatversion: "2", ...q }), { headers: WUA }).catch(() => null); reads++; if (r && r.ok) { const j = await r.json(); if (!j.error) return j } await new Promise(z => setTimeout(z, 4000 * (a + 1) ** 2)) } return null };
  for (const t of new Set(Object.keys(NBA_FR))) { let cont = {}; for (let g = 0; g < 40; g++) { const j = await call({ action: "query", list: "categorymembers", cmtitle: `Category:${t} players`, cmlimit: "500", cmnamespace: "0", ...cont }); if (!j) return log(`shared names: the list for ${t} didn't come, left as it was`); for (const m of (j.query && j.query.categorymembers) || []) T.add(m.title); if (!j.continue) break; cont = j.continue } await new Promise(z => setTimeout(z, 400)) }
  const by = {}; for (const t of T) (by[plainName(t)] = by[plainName(t)] || []).push(t); const names = Object.keys(by).filter(n => by[n].length > 1), want = names.flatMap(n => by[n]), W = {};
  for (let k = 0; k < want.length; k += 20) { let cont = {}; for (let g = 0; g < 20; g++) { const j = await call({ action: "query", prop: "revisions", rvprop: "content", rvslots: "main", rvsection: "0", titles: want.slice(k, k + 20).join("|"), ...cont }); if (!j) break; for (const pg of (j.query && j.query.pages) || []) { const w = pg.revisions && pg.revisions[0] && pg.revisions[0].slots && pg.revisions[0].slots.main.content; if (w) W[pg.title] = w } if (!j.continue) break; cont = j.continue } await new Promise(z => setTimeout(z, 400)) }
  const done = [], short = []; for (const n of names) { if (by[n].some(t => !W[t])) { short.push(n); continue } const M = twoMen(n, by[n].map(t => readMan(W[t], nowStart)).filter(Boolean)); if (Object.keys(M).length < 2) continue; for (const k in M) putMan(C, k, M[k]); done.push(Object.keys(M).join(" / ")) }
  if (!short.length) C.two = 1; if (done.length) { delete C.asv; await putPack("p2000_cbb-nbacareers", C) } else if (C.two) await putPack("p2000_cbb-nbacareers", C);   /* the All-Star list is read over them next */
  log(`shared names: ${names.length} names with two pages, ${done.length} are two NBA men and are apart now, ${reads} reads${short.length ? ` · a page didn't come for ${short.join(", ")}: tried again next time` : ""} · ${done.join(" · ")}`) }
/* once (Dec 26): the men kept with no college, or with a star left in front of a school, read again: 1,418 of 4,850, 57 reads of Wikipedia. A man is only changed when the page is his (same draft line, same first high school) and says
   more than we have; nothing is ever emptied */
export const sameMan = (o, n) => !!n && (o.dy || null) === (n.dy || null) && (o.dr || null) === (n.dr || null) && (o.dp || null) === (n.dp || null) && (!clean1(o.hs) || clean1(o.hs)[0] === "(" || clean1(n.hs).startsWith(clean1(o.hs).split(",")[0])) && (!!o.dy || !!o.hs);
const clean1 = v => String(v || "").replace(/<!--[\s\S]*?-->/g, "").replace(/,(?:\s*,)+/g, ",").replace(/^[\s*,]+|[\s,]+$/g, "");
/* what a read before Dec 29 left behind: a comma where a school was, or a note to Wikipedia's editors */
const holed = v => /^\s*,|,\s*,|,\s*$|<!--/.test(v || "");
export const originWant = O => Object.keys(O || {}).filter(n => { const o = O[n]; return o && ((!clean1(o.col) && (o.hs || o.dy)) || /^\s*\*/.test(o.hs || "") || /^\s*\*/.test(o.col || "") || holed(o.hs) || holed(o.col)) });
export function putOrigin(o, n) { let k = 0; for (const f of ["hs", "col"]) if (clean1(n[f]) && clean1(n[f]).length >= clean1(o[f]).length && n[f] !== o[f]) { o[f] = n[f]; k = 1 } return k }
export async function fixOrigins({ getPack, putPack, log = console.log }) {
  const C = await getPack("p2000_cbb-nbacareers"); if (!C || !C.o) return log("two schools: no careers pack"); if (C.orl === 2) return;
  const want = originWant(C.o), T = want.flatMap(n => [plainName(n), plainName(n) + " (basketball)"]), W = {}, got = []; let reads = 0, bad = 0;
  for (let k = 0; k < T.length; k += 50) { let j = null; for (let a = 0; a < 4 && !j; a++) { const r = await fetch("https://en.wikipedia.org/w/api.php?" + new URLSearchParams({ format: "json", formatversion: "2", action: "query", prop: "revisions", rvprop: "content", rvslots: "main", rvsection: "0", titles: T.slice(k, k + 50).join("|") }), { headers: WUA }).catch(() => null); reads++; if (r && r.ok) { const x = await r.json().catch(() => null); if (x && !x.error) j = x } if (!j) await new Promise(z => setTimeout(z, 4000 * (a + 1) ** 2)) }
    if (!j) { bad++; continue } for (const pg of (j.query && j.query.pages) || []) { const w = pg.revisions && pg.revisions[0] && pg.revisions[0].slots && pg.revisions[0].slots.main.content; if (w) W[pg.title] = w } if (j.continue) bad++; await new Promise(z => setTimeout(z, 500)) }
  for (const n of want) for (const t of [plainName(n), plainName(n) + " (basketball)"]) { const x = W[t] && nbaOrigin(W[t]); if (!sameMan(C.o[n], x)) continue; const was = C.o[n].col; if (putOrigin(C.o[n], x)) got.push([n, was, C.o[n].col]); break }
  if (!bad) C.orl = 2; if (got.length || C.orl === 2) await putPack("p2000_cbb-nbacareers", C);
  log(`two schools: ${want.length} men read again, ${got.length} put right (${got.filter(g => !clean1(g[1]) && g[2]).length} had no college), ${reads} reads${bad ? `, ${bad} came short: tried again next time` : ""} · ${got.slice(0, 40).map(g => `${g[0]}: ${g[2]}`).join(" · ")}`) }
export async function buildNbaCareers({ getPack, putPack, log = console.log }) {
  const now = new Date(), nowStart = now.getUTCMonth() >= 8 ? now.getUTCFullYear() : now.getUTCFullYear() - 1, cats = [...new Set(Object.keys(NBA_FR))].map(t => `Category:${t} players`);
  /* the names first (500 a read, each player once however many teams he played for), then the top of each page — the infobox —
     fifty players a read */
  const P = {}, HN = {}, AW = {}, OR = {}, MEN = {}, T = new Set(); let reads = 0; const miss = [];
  const call = async q => { for (let a = 0; a < 4; a++) { try { const r = await fetch("https://en.wikipedia.org/w/api.php?" + new URLSearchParams({ format: "json", formatversion: "2", ...q }), { headers: WUA }); reads++; if (r.ok) { const j = await r.json(); if (!j.error) return j; log(`nba careers: ${j.error.code} ${j.error.info}`) } else log(`nba careers: ${r.status}`) } catch (e) { log(`nba careers: ${e.message}`) } await new Promise(z => setTimeout(z, 3000 * (a + 1))) } return null };
  /* a category whose listing fails is tried again (Oct 24: the Lakers' and Pistons' lists failed once, and Kobe, Magic and Isiah — one team
     each — went missing) */
  for (const cat of cats) for (let tryN = 0; tryN < 3; tryN++) { let cont = {}, n = 0, ok = true;
    for (let g = 0; g < 40; g++) { const j = await call({ action: "query", list: "categorymembers", cmtitle: cat, cmlimit: "500", cmnamespace: "0", ...cont }); if (!j) break;
      for (const m of (j.query && j.query.categorymembers) || []) { T.add(m.title); n++ } if (!j.continue) break; cont = j.continue }
    await new Promise(z => setTimeout(z, 300)); if (n) break; if (tryN === 2) miss.push(cat); else await new Promise(z => setTimeout(z, 5000)) }
  const titles = [...T], text = new Set(); let sec = true, failed = [];
  const batch = async (L, failTo) => { let cont = {}, got = 0;
    for (let g = 0; g < 20; g++) { let j = await call({ action: "query", prop: "revisions", rvprop: "content", rvslots: "main", ...(sec ? { rvsection: "0" } : {}), titles: L.join("|"), ...cont });
      if (!j) { failTo.push(...L); break }
      for (const pg of (j.query && j.query.pages) || []) { const w = pg.revisions && pg.revisions[0] && pg.revisions[0].slots && pg.revisions[0].slots.main.content; if (!w) continue; text.add(pg.title);
        got++; const x = readMan(w, nowStart); if (x) (MEN[plainName(pg.title)] = MEN[plainName(pg.title)] || {})[pg.title] = x }
      if (!j.continue) break; cont = j.continue }
    await new Promise(z => setTimeout(z, 400)); return got };
  /* fifty a read; any read that fails is tried again ten at a time, then one at a time */
  let pages = 0; for (let k = 0; k < titles.length; k += 50) pages += await batch(titles.slice(k, k + 50), failed);
  let f2 = []; for (let k = 0; k < failed.length; k += 10) pages += await batch(failed.slice(k, k + 10), f2);
  let f3 = []; for (const t of f2) pages += await batch([t], f3);
  /* (Dec 24) a page can come back with no text and no error (Kevin Huerter, Stephen Jackson and Anthony Mason in October): asked for again, ten at a time, then by itself */
  const gone = () => titles.filter(t => !text.has(t)); let lost = gone(); if (lost.length) { log(`nba careers: ${lost.length} pages came back empty, asked for again`); for (let k = 0; k < lost.length; k += 10) pages += await batch(lost.slice(k, k + 10), []); for (const t of gone().slice(0, 200)) pages += await batch([t], []) } lost = gone();
  for (const n in MEN) { const M = twoMen(n, Object.values(MEN[n])); for (const k in M) putMan({ p: P, h: HN, aw: AW, o: OR }, k, M[k]) }
  /* a poor read never replaces a good one */
  const was = await getPack("p2000_cbb-nbacareers").catch(() => null), n0 = was && was.p ? Object.keys(was.p).length : 0; if (Object.keys(P).length < .99 * n0) { log(`nba careers: only ${Object.keys(P).length} players this time, ${n0} on file: kept as it was`); return was.p }
  /* a man whose page didn't come back this time keeps what's on file; so does everybody we can't find while a club's list is missing */
  if (n0) { const gonePg = new Set(lost.map(plainName)), held = Object.keys(was.p).filter(n => !P[n] && (miss.length || gonePg.has(n) || gonePg.has(plainName(n)))); for (const n of held) { P[n] = was.p[n]; for (const [N, k] of [[HN, "h"], [AW, "aw"], [OR, "o"]]) if (!N[n] && was[k] && was[k][n]) N[n] = was[k][n] } 
    /* one of two men's pages missing: both stay as they are on file, or the other would take his name */
    if (was.two) for (const n of gonePg) if (P[n] && was.p[n]) { const K = o => Object.keys(o).filter(k => plainName(k) === n); for (const k of K(P)) { delete P[k]; delete HN[k]; delete AW[k]; delete OR[k] } for (const k of K(was.p)) putMan({ p: P, h: HN, aw: AW, o: OR }, k, { p: was.p[k], h: (was.h || {})[k], aw: (was.aw || {})[k], o: (was.o || {})[k] }) }
    if (held.length) log(`nba careers: ${held.length} kept from the file on hand, their pages didn't come back (${held.slice(0, 20).join(", ")})`) }
  if (n0) { const add = Object.keys(P).filter(n => !was.p[n]), out = Object.keys(was.p).filter(n => !P[n]); log(`nba careers: ${add.length} men who weren't there (${add.slice(0, 40).join(", ")})${out.length ? `, ${out.length} not there now (${out.slice(0, 20).join(", ")})` : ""}`) }
  log(`nba careers: ${pages} of ${titles.length} pages read${lost.length ? `, ${lost.length} still empty (${lost.slice(0, 12).join(", ")})` : ""}${f3.length ? `, ${f3.length} never came back` : ""}`);
  await putPack("p2000_cbb-nbacareers", { v: 11, two: 1, t: Date.now(), p: P, h: HN, aw: AW, o: OR }); log(`nba careers: ${Object.keys(P).length} players, ${reads} Wikipedia reads${miss.length ? ` · nothing from ${miss.length}: ${miss.join(", ")}` : ""}`); return P;
}
/* probe (MODE=probe, PROBE=nba-careers-test): the infobox honors of a few players, raw and as read */
export async function run() { const L = ["Magic Johnson", "LeBron James"];
  const r = await fetch("https://en.wikipedia.org/w/api.php?" + new URLSearchParams({ format: "json", formatversion: "2", action: "query", prop: "revisions", rvprop: "content", rvslots: "main", rvsection: "0", titles: L.join("|") }), { headers: WUA }); const j = await r.json();
  return (j.query.pages || []).map(p => { const w = p.revisions[0].slots.main.content, k = w.search(/\n\s*\|\s*highlights\s*=/); return { t: p.title, hof: (w.match(/\n\s*\|\s*(?:bbhof|hof\w*|halloffame|hof_player)\s*=[^\n]*/gi) || []).join(" ").slice(0, 300), hl: k < 0 ? null : w.slice(k, k + 6000).split("\n").filter(l => /champion|MVP|Most Valuable/i.test(l)).map(l => l.slice(0, 220)).join("\n"), aw: nbaAwards(w).filter(x => x[0] === "champ" || x[0] === "mvp") } }) }
