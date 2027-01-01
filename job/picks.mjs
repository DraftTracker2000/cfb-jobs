/* ── who owns each future draft pick (Oct 1: "if we have transaction data how do we not have the pick data?")
   ESPN's transaction feed (the same source as the injuries) writes every trade out in words: "Acquired DB Joey Porter Jr. from Pittsburgh in
   exchange for a 2027 sixth-round draft pick and a 2028 second-round draft pick." We read every trade since 2024, pull out the future picks that
   moved and which way, and replay them in date order starting from every team holding its own picks. Both teams usually log the same trade,
   so a move logged twice (same pick, same two teams, within 10 days) counts once. A pick handed over is the giver's own of that year and round
   if he still has it, otherwise one he picked up earlier. Conditional picks count as moved. ── */
const PK_ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, "1st": 1, "2nd": 2, "3rd": 3, "4th": 4, "5th": 5, "6th": 6, "7th": 7 };
export const PK_TEAMS = { ARI: ["Arizona", "Cardinals"], ATL: ["Atlanta", "Falcons"], BAL: ["Baltimore", "Ravens"], BUF: ["Buffalo", "Bills"], CAR: ["Carolina", "Panthers"],
  CHI: ["Chicago", "Bears"], CIN: ["Cincinnati", "Bengals"], CLE: ["Cleveland", "Browns"], DAL: ["Dallas", "Cowboys"], DEN: ["Denver", "Broncos"], DET: ["Detroit", "Lions"],
  GB: ["Green Bay", "Packers"], HOU: ["Houston", "Texans"], IND: ["Indianapolis", "Colts"], JAX: ["Jacksonville", "Jaguars"], KC: ["Kansas City", "Chiefs"],
  LV: ["Las Vegas", "Raiders"], LAC: ["Los Angeles Chargers", "Chargers"], LA: ["Los Angeles Rams", "Rams"], MIA: ["Miami", "Dolphins"], MIN: ["Minnesota", "Vikings"],
  NE: ["New England", "Patriots"], NO: ["New Orleans", "Saints"], NYG: ["New York Giants", "Giants"], NYJ: ["New York Jets", "Jets"], PHI: ["Philadelphia", "Eagles"],
  PIT: ["Pittsburgh", "Steelers"], SF: ["San Francisco", "49ers"], SEA: ["Seattle", "Seahawks"], TB: ["Tampa Bay", "Buccaneers"], TEN: ["Tennessee", "Titans"], WAS: ["Washington", "Commanders"] };
const ESPN_AB = { WSH: "WAS", LAR: "LA", OAK: "LV", SD: "LAC", STL: "LA" }, PK_OLD = [[/^Oakland\b/i, "LV"], [/^San Diego\b/i, "LAC"], [/^St\.? Louis\b/i, "LA"]];
export function pkTeam(s) {
  s = String(s || "").replace(/^the\s+/i, "").replace(/N\.Y\./g, "New York").trim();
  for (const [ab, [city, nick]] of Object.entries(PK_TEAMS)) if (new RegExp(`\\b${nick}\\b`, "i").test(s)) return ab;
  for (const [ab, [city]] of Object.entries(PK_TEAMS)) if (!/^(New York|Los Angeles)/.test(city) && new RegExp(`^${city}\\b`, "i").test(s)) return ab;
  for (const [rx, ab] of PK_OLD) if (rx.test(s)) return ab;
  return null;
}
/* every pick a piece of a trade names, in any of the feed's wordings (Dec 22: "2027 fourth- and fifth-round picks", "a sixth-round 2022 pick", "a third-round pick in
   2021 and a second-round pick in 2022" were read as nothing, and the whole trade dropped with them) → [[year or null, round], …] */
const PK_O = "(?:first|second|third|fourth|fifth|sixth|seventh|1st|2nd|3rd|4th|5th|6th|7th)", PK_W = "(?:(?:conditional|compensatory|undisclosed|future|NFL|draft)\\s+)*";
const PK_RX = `(?:\\b(two|three)\\s+)?(?:\\b(20\\d\\d)\\s+${PK_W})?\\b(${PK_O}(?:[-\\s]*(?:\\((?:No\\s*)?\\d+\\))?[,\\s]*(?:and\\s+)?(?:an?\\s+)?${PK_W}${PK_O})*)[\\s-]*roun?d(?:er)?s?\\b(?:[\\s-]*${PK_W}(20\\d\\d)|\\s*${PK_W}(?:picks?|selections?|choices?)?\\s*(?:\\([^)]*\\)\\s*)?(?:in|n|of)\\s+(?:the\\s+)?(20\\d\\d)(?:\\s+and\\s+(20\\d\\d)(?!\\s+${PK_W}${PK_O}))?)?`;
export function pkPicks(part) {
  const S = String(part || ""), raw = []; let m; const rx = new RegExp(PK_RX, "gi");
  while ((m = rx.exec(S))) { const R = m[3].match(new RegExp(PK_O, "gi")).map(o => PK_ORD[o.toLowerCase()]), y = +(m[2] || m[4] || m[5]) || null, n = R.length === 1 && m[1] ? (/two/i.test(m[1]) ? 2 : 3) : 1;
    /* a year written after the next pick or before the last one covers this one too: "a first-round, third-round and fourth-round 2021 pick" */
    if (m[6] && n === 2) { raw.push({ y, after: false, R, n: 1, at: m.index, end: rx.lastIndex }, { y: +m[6], after: false, R, n: 1, at: m.index, end: rx.lastIndex }); continue }
    raw.push({ y, after: !m[2] && !!y, R, n, at: m.index, end: rx.lastIndex }) }
  for (let i = raw.length - 2; i >= 0; i--) if (!raw[i].y && raw[i + 1].after && /^[\s,]*(?:and\s+)?(?:an?\s+)?(?:conditional\s+)?$/i.test(S.slice(raw[i].end, raw[i + 1].at))) { raw[i].y = raw[i + 1].y; raw[i].after = true }
  /* "a 2023 second-round and fifth-round pick": the second one, with no "a" of its own, is the same year's */
  for (let i = 1; i < raw.length; i++) if (!raw[i].y && raw[i - 1].y && !raw[i - 1].after && /^[\s,]*(?:and\s+)?$/i.test(S.slice(raw[i - 1].end, raw[i].at))) raw[i].y = raw[i - 1].y;
  return raw.flatMap(g => g.R.flatMap(r => Array(g.n).fill([g.y, r])));
}
const pkList = (part, lo, hi) => pkPicks(part).filter(([y]) => y && y >= lo && y <= hi);
/* one sentence of a transaction, for the club that logged it → { o: the other club, get, give } (what's not said is ""), or null. Waiver claims and baseball aren't trades. */
const PK_CLEAN = x => String(x || "").replace(/\b(Jr|Sr|St|No|Jan|Feb|Aug|Sept|Oct|Nov|Dec)\./g, "$1").replace(/N\.Y\./g, "New York").replace(/\b([A-Z])\./g, "$1");
export function pkSentence(c, T) {
  c = String(c).replace(/\.+$/, "").replace(/\s+(?:terms of the trade|and signed him).*$/i, "").trim(); let m, o, get = "", give = "";
  if (/\bwaivers?\b|exemption|\b(?:RHP|LHP|[123]B|OF|INF)\b/.test(c)) return null;
  const FOR = "(?:in exchange for|in exchange|for)";
  if ((m = c.match(/^(?:Acquired?|Obtained)\s+in\s+a\s+trade\s+from\s+(?:the\s+)?(.+?)\s+((?:[A-Z]{1,4}(?:\/[A-Z]{1,4})?\s+[A-Z]|an?\s|20\d\d\s).+?)\s+(?:in exchange for|for)\s+(.+)$/))) { o = m[1]; get = m[2]; give = m[3] }
  else if ((m = c.match(new RegExp(`^(?:Acquired?|Obtained)\\s+(.+?)\\s+(?:in a trade with|via trade with|from (?:a )?trade with|from)\\s+(?:the\\s+)?(.+?)\\s+(?:in trade\\s+)?(?:along with\\s+(.+?)\\s+)?${FOR}\\s+(.+)$`, "i")))) { o = m[2]; get = m[1] + (m[3] ? " and " + m[3] : ""); give = m[4] }
  else if ((m = c.match(new RegExp(`^Traded\\s+(.+?)\\s+to\\s+(?:the\\s+)?(.+?)\\s+${FOR}\\s+(.+)$`, "i")))) { o = m[2]; give = m[1]; get = m[3] }
  else if ((m = c.match(/^Traded\s+(.+?)\s+to\s+(?:the\s+)?([A-Z][\w.' ]+?)$/))) { o = m[2]; give = m[1] }
  else if ((m = c.match(/^Received\s+(.+?)\s+from\s+(?:a trade with\s+)?(?:the\s+)?(.+?)$/))) { o = m[2]; get = m[1] }
  else if ((m = c.match(/^(?:Acquired?|Obtained)\s+(.+?)\s+from\s+(?:(?:a\s+)?trade\s+with\s+)?(?:the\s+)?([A-Z][\w.' ]+?)$/))) { o = m[2]; get = m[1] }
  else return null;
  o = pkTeam(o); return o && o !== T ? { o, get, give } : null;
}
/* where ESPN's own line is wrong, each checked against the club or a game-day report (Dec 22, the Data Checker's list): [date, a man in it, what's wrong, from, to].
   "off": the trade was called off (a failed physical, or a club backing out) · "turn": the line has it backwards, he went from … to … · "skip": that club's line that day is muddled and another line tells it right */
const PK_HAND = [
  ["2016-08-24", "Stork", "off"], ["2019-06-13", "Roberts", "off"], ["2020-08-03", "Hall", "off"], ["2022-08-09", "Shaheen", "off"], ["2026-03-07", "Crosby", "off"], ["2026-11-10", "Henley", "off"],   /* Denver backed out Nov 11 over his physical (NFL.com, AP); checked Dec 22 */
  ["2017-08-29", "Flowers", "turn", "CIN", "NE"], ["2019-08-30", "Blough", "turn", "CLE", "DET"], ["2022-11-01", "Smith", "turn", "CHI", "BAL"], ["2023-03-15", "Moore", "skip"]];
/* by hand (Dec 22): trades of the 2026 league year ESPN's feed has no line for, and six it tells thinly or wrong (Fields, Brown, Mapu, Okoye, Cisco, Downs; McCord's pick). Every man is on
   the league's own monthly trade list (nfl.com/transactions/league/trades/2026/3, /4, /8, /11); the terms are from the page beside each. Written the way the feed writes them, so the same reader reads both; a row here
   replaces any feed line about the same man and the same two clubs. After the words: whose pick it was, when it wasn't the sender's own; then 1 for a draft-day swap of picks alone, which
   moves its picks but isn't listed as a trade (the feed has almost none of those, so six of them would look like all of them). The older ones at the top are here because they still decide who owns a 2027 or 2028 pick. */
export const PK_ADD = [
  ["2024-11-05", "LA", "Traded CB Tre'Davious White and a 2027 seventh-round pick to Baltimore for a 2026 seventh-round pick."],   // baltimoreravens.com, Nov 5, 2024
  ["2025-04-24", "HOU", "Traded a 2025 fifth-round pick and a 2027 fifth-round pick to Cleveland for two 2025 sixth-round picks and a 2025 seventh-round pick.", null, 1],   // nfl.com, 2025 draft trades
  ["2025-06-30", "MIA", "Traded CB Jalen Ramsey, TE Jonnu Smith and a 2027 seventh-round pick to Pittsburgh for S Minkah Fitzpatrick and a 2027 fifth-round pick."],   // miamidolphins.com
  ["2025-07-01", "NYG", "Traded TE Darren Waller and a 2027 seventh-round pick to Miami for a 2026 sixth-round pick."],   // giants.com; the seventh was conditional and the condition was met (Miami Herald, May 2026)
  ["2025-08-26", "HOU", "Traded T Austin Deculus to Los Angeles Chargers for a 2027 seventh-round pick."],   // chargers.com; conditional. Houston had sent its own away by September and still had one for Detroit in March
  ["2025-08-26", "DAL", "Traded OL Asim Richards and a 2028 seventh-round pick to New Orleans for a 2028 sixth-round pick."],   // dallascowboys.com
  ["2025-08-26", "LA", "Traded T KT Leveston to Cleveland for a 2028 seventh-round pick."],   // therams.com
  ["2025-09-13", "NE", "Traded WR Ja'Lynn Polk and a 2028 seventh-round pick to New Orleans for a 2027 sixth-round pick."],   // nfl.com, espn.com; the feed says a seventh
  ["2025-10-07", "BAL", "Traded OLB Odafe Oweh and a 2027 seventh-round pick to Los Angeles Chargers for S Alohi Gilman and a 2026 fifth-round pick.", { "2027 7": "LA" }],   // chargers.com: "via the Rams"
  ["2025-11-04", "NO", "Traded T Trevor Penning to Los Angeles Chargers for a 2027 sixth-round pick."],   // chargers.com
  ["2026-03-02", "DET", "Traded RB David Montgomery to Houston for G Juice Scruggs, a 2026 fourth-round pick and a 2027 seventh-round pick."],   // profootballrumors.com/2026/11/2026-nfl-trades
  ["2026-03-04", "KC", "Traded CB Trent McDuffie to Los Angeles Rams for a 2026 first-round pick, a 2026 fifth-round pick, a 2026 sixth-round pick and a 2027 third-round pick."],   // thescore.com/nfl/news/3489699
  ["2026-03-05", "CHI", "Traded WR D.J. Moore and a 2026 fifth-round pick to Buffalo for a 2026 second-round pick."],   // cbssports.com/nfl/news/nfl-trade-tracker-grades
  ["2026-03-08", "BUF", "Traded CB Taron Johnson and a 2026 seventh-round pick to Las Vegas for a 2026 sixth-round pick."],   // profootballrumors.com/2026/11/2026-nfl-trades
  ["2026-03-09", "MIA", "Traded S Minkah Fitzpatrick to New York Jets for a 2026 seventh-round pick."],   // profootballrumors.com/2026/11/2026-nfl-trades
  ["2026-03-09", "IND", "Traded WR Michael Pittman Jr. and a 2026 seventh-round pick to Pittsburgh for a 2026 sixth-round pick."],   // profootballrumors.com/2026/11/2026-nfl-trades
  ["2026-03-10", "LV", "Traded QB Geno Smith and a 2026 seventh-round pick to New York Jets for a 2026 sixth-round pick."],   // profootballrumors.com/2026/11/2026-nfl-trades
  ["2026-03-10", "NO", "Traded P Kai Kroeger and a 2028 seventh-round pick to Houston for a 2028 sixth-round pick."],   // neworleanssaints.com, Mar 11
  ["2026-03-11", "DAL", "Traded DT Osa Odighizuwa to San Francisco for a 2026 third-round pick."],   // cbssports.com/nfl/news/nfl-trade-tracker-grades
  ["2026-03-18", "NYJ", "Traded QB Justin Fields to Kansas City for a 2027 sixth-round pick."],   // newyorkjets.com, Mar 18
  ["2026-03-20", "PHI", "Traded S Sydney Brown, a 2026 fourth-round pick and a 2026 sixth-round pick to Atlanta for a 2026 fourth-round pick and a 2026 sixth-round pick."],   // espn.com (Schefter), Mar 20: Nos. 122 and 215 for 114 and 197; the feed says 2027
  ["2026-04-07", "NE", "Traded LB Marte Mapu and a 2027 seventh-round pick to Houston for a 2027 sixth-round pick."],   // espn.com, Apr 7
  ["2026-04-17", "ATL", "Traded DT Ruke Orhorhoro to Jacksonville for DT Maason Smith."],   // the feed, Apr 17; profootballrumors.com
  ["2026-04-23", "DAL", "Traded a 2026 first-round pick and a 2027 seventh-round pick to Philadelphia for a 2026 first-round pick and two 2026 fourth-round picks.", null, 1],   // nfl.com, 2026 draft trades (this one and the five below it marked 1)
  ["2026-04-24", "NYG", "Traded a 2026 fourth-round pick, a 2026 fifth-round pick and a 2027 fourth-round pick to Cleveland for a 2026 third-round pick.", null, 1],
  ["2026-04-25", "SEA", "Traded a 2027 fourth-round pick to Cleveland for a 2026 fifth-round pick.", null, 1],
  ["2026-04-25", "BAL", "Traded a 2026 fifth-round pick and a 2027 sixth-round pick to San Francisco for a 2026 fourth-round pick.", null, 1],
  ["2026-04-25", "LV", "Traded a 2026 fourth-round pick and a 2027 seventh-round pick to Buffalo for a 2026 fourth-round pick.", null, 1],
  ["2026-04-25", "MIN", "Traded a 2026 seventh-round pick and a 2027 sixth-round pick to New England for a 2026 sixth-round pick.", null, 1],
  ["2026-04-24", "SF", "Traded LB Dee Winters to Dallas for a 2026 fifth-round pick."],   // 49ers.com, Apr 24
  ["2026-04-24", "MIN", "Traded LB Jonathan Greenard and a 2026 seventh-round pick to Philadelphia for a 2026 third-round pick and a 2027 third-round pick."],   // the feed, Apr 24; profootballrumors.com
  ["2026-04-25", "LV", "Traded DE Tyree Wilson and a 2026 seventh-round pick to New Orleans for a 2026 fifth-round pick."],   // profootballrumors.com/2026/11/2026-nfl-trades
  ["2026-08-27", "MIA", "Traded WR Tutu Atwell to Los Angeles Rams for RB Jarquez Hunter."],   // espn.com trade tracker (id 48915793)
  ["2026-08-24", "NE", "Traded WR Kayshon Boutte to Houston for S Jaylen Reed and a 2028 seventh-round pick.", { "2028 7": "NO" }],   // cbsnews.com/boston: first New Orleans's
  ["2026-08-29", "ARI", "Traded RB Corey Kiner to New England for a 2028 seventh-round pick.", { "2028 7": "NO" }],   // profootballrumors.com: first New Orleans's
  ["2026-08-29", "BAL", "Traded DT Basil Okoye to New York Giants for a 2028 seventh-round pick."],   // si.com/nfl/ravens, Aug 29; profootballrumors.com
  ["2026-08-29", "MIA", "Traded QB Quinn Ewers to Jacksonville for a 2028 sixth-round pick."],   // espn.com trade tracker
  ["2026-08-29", "BAL", "Traded T Diego Pounds to Kansas City for a conditional 2028 sixth-round pick."],   // baltimoreravens.com, chiefs.com
  ["2026-08-29", "PIT", "Traded T Broderick Jones and a 2027 fourth-round pick to Dallas for a 2027 third-round pick and a 2027 sixth-round pick."],   // espn.com trade tracker
  ["2026-08-30", "GB", "Traded QB Kyle McCord to Miami for a 2028 sixth-round pick.", { "2028 6": "JAX" }],   // espn.com trade tracker: the pick Miami got for Ewers
  ["2026-08-30", "ATL", "Traded CB Clark Phillips III and a 2027 fifth-round pick to Chicago for DT Gervon Dexter Sr."],   // the Bears' and the Chicago Tribune's reports, Aug 30
  ["2026-08-30", "BUF", "Traded C Sedrick Van Pran-Granger and a 2027 seventh-round pick to Indianapolis for a 2027 sixth-round pick."],   // buffalobills.com, Aug 30
  ["2026-08-30", "PIT", "Traded RB Kaleb Johnson to Green Bay for a 2028 sixth-round pick."],   // espn.com trade tracker
  ["2026-08-30", "LV", "Traded C Jordan Meredith and a 2029 seventh-round pick to New York Jets for a 2027 sixth-round pick."],   // espn.com trade tracker
  ["2026-08-30", "LAC", "Traded CB Avery Smith to Seattle for a 2027 sixth-round pick."],   // sports.mynorthwest.com, Aug 30
  ["2026-08-30", "HOU", "Traded C Jarrett Patterson to San Francisco for a 2027 seventh-round pick."],   // espn.com trade tracker
  ["2026-08-30", "DAL", "Traded T Nathan Thomas to Houston for a 2027 seventh-round pick."],   // espn.com trade tracker
  ["2026-08-30", "LAC", "Traded DT TeRah Edwards to Carolina for a 2028 sixth-round pick."],   // espn.com trade tracker
  ["2026-08-30", "MIN", "Traded T Walter Rouse and a 2027 seventh-round pick to New England for a 2027 sixth-round pick.", { "2027 6": "MIN" }],   // vikings.com: Minnesota's own pick, back again
  ["2026-11-09", "NYJ", "Traded S Andre Cisco to Detroit for a 2029 sixth-round pick."],   // agreed as 2028, moved back a year before it closed (The Athletic, through profootballrumors.com, Nov 14)
  ["2026-11-10", "ATL", "Traded C Ryan Neuzil to Baltimore for G Andrew Vorhees and a 2028 sixth-round pick."],   // the clubs, Nov 10 (atlantanewsfirst.com)
  ["2026-11-10", "IND", "Traded WR Josh Downs and a 2027 seventh-round pick to Kansas City for a 2027 fourth-round pick and a 2027 fifth-round pick.", { "2027 7": "BUF" }]];   // espn.com, Nov 10; cbssports.com: the seventh is Buffalo's
/* → the same shape as the feed's lines; hand marks them */
export const pkHandTx = () => PK_ADD.map(([d, tm, x, via, own]) => ({ d, tm, x, via, own, hand: 1 }));
let PK_ADDED = null;
const pkAdded = () => PK_ADDED || (PK_ADDED = PK_ADD.map(([d, tm, x]) => { const D = pkSentence(PK_CLEAN(x), tm), men = [...pkAssets(D.give), ...pkAssets(D.get)].filter(pkIsPl).map(z => z.replace(/^\S+\s+/, "").replace(/\s+(?:Jr|Sr|II|III|IV|V)$/, "").split(" ").pop()); return men.length ? { t: Date.parse(d), c: [tm, D.o].sort().join(), rx: new RegExp(`\\b(?:${men.join("|")})\\b`) } : null }).filter(Boolean));
/* the trade sentences of one transaction, put right → [{ o, get, give }]; more: this season's backwards ones, found from the rosters */
export function pkRead(x, T, date, more = [], hand = 0) {   /* hand: 1, a row of PK_ADD · 2, a feed line beside them */
  const t = Date.parse(date || "") || 0, out = [];
  for (const c of PK_CLEAN(x).split(/\.\s*(?=[A-Z])/)) { let D = pkSentence(c, T); if (!D) continue; if (hand === 1) { out.push(D); continue }
    let drop = hand === 2 && pkAdded().some(a => Math.abs(a.t - t) <= 45 * 864e5 && a.c === [T, D.o].sort().join() && (a.rx.test(D.give) || a.rx.test(D.get)));
    for (const [d, nm, what, from, to] of [...PK_HAND, ...more]) { if (what === "off" && from && [from, to].sort().join() !== [T, D.o].sort().join()) continue; if (Math.abs(Date.parse(d) - t) > (what === "skip" ? 864e5 : 12 * 864e5)) continue; const rx = new RegExp(`\\b${nm}\\b`), g = rx.test(D.give), r = rx.test(D.get); if (!g && !r) continue;
      if (what !== "turn") { drop = true; break }
      /* the line has him going from the wrong club: turn it round */
      if ((g && T === to && D.o === from) || (r && T === from && D.o === to)) D = { o: D.o, get: D.give, give: D.get } }
    if (!drop) out.push(D) }
  return out;
}
/* one transaction → the pick moves in it: [year, round, from, to] */
export function pkMoves(desc, team, lo, hi, date, more, hand) {
  const out = [], T = ESPN_AB[team] || team;
  for (const D of pkRead(desc, T, date, more, hand)) {
    for (const [y, r] of pkList(D.get, lo, hi)) out.push([y, r, D.o, T]);
    for (const [y, r] of pkList(D.give, lo, hi)) out.push([y, r, T, D.o]) }
  return out;
}
/* replay every move → own[team] = [[year, round, original team], …] and a log of what moved */
export function pkOwners(tx, lo, hi, more) {
  const own = {}; for (const t in PK_TEAMS) { own[t] = []; for (let y = lo; y <= hi; y++) for (let r = 1; r <= 7; r++) own[t].push([y, r, t]) }
  const withHand = tx.some(x => x.hand) ? 2 : 0, mv = []; for (const x of tx) { const n = {}; for (const m of pkMoves(x.x, x.tm, lo, hi, x.d, more, x.hand || withHand)) { const k = m.join(); n[k] = (n[k] || 0) + 1; mv.push({ d: Date.parse(x.d) || 0, y: m[0], r: m[1], from: m[2], to: m[3], n: n[k], via: (x.via || {})[m[0] + " " + m[1]] }) } }
  mv.sort((a, b) => a.d - b.d);
  const seen = [], log = [];
  for (const m of mv) {
    if (seen.some(s => s.y === m.y && s.r === m.r && s.n === m.n && s.from === m.from && s.to === m.to && Math.abs(s.d - m.d) <= 10 * 864e5)) continue;
    seen.push(m);
    const L = own[m.from]; let i = m.via ? L.findIndex(p => p[0] === m.y && p[1] === m.r && p[2] === m.via) : -1; if (i < 0) i = L.findIndex(p => p[0] === m.y && p[1] === m.r && p[2] === m.from); if (i < 0) i = L.findIndex(p => p[0] === m.y && p[1] === m.r);
    if (i < 0) continue;                                      // he doesn't hold one (a move we can't follow) — skip it
    const p = L.splice(i, 1)[0]; own[m.to].push(p); log.push([new Date(m.d).toISOString().slice(0, 10), m.y, m.r, p[2], m.from, m.to]);
  }
  for (const t in own) own[t].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return { own, log };
}

/* every trade, as text, for the trade machine's "this GM's trades" (Oct 2). One line per trade, both teams' logs merged. */
const POSRX = "KR|PR|QB|RB|HB|FB|WR|TE|OT|OG|OL|T|G|C|IOL|DT|DE|DL|NT|EDGE|LB|ILB|OLB|MLB|CB|S|FS|SS|DB|K|PK|P|LS|T/G|G/T|C/G|G/C|DE/LB|LB/DE|S/CB|CB/S|OLB/DE|DE/OLB";
const PK_TH = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th"];
/* what a side sent: players as "POS Name", picks as "2027 4th", and in words when the feed doesn't give the year or the round */
function pkAssets(part) {
  const P = pkPicks(part), out = P.filter(p => p[0]).map(([y, r]) => `${y} ${PK_TH[r - 1]}`); let m;
  for (const [y, r] of P) if (!y) out.push(`a ${PK_TH[r - 1]}-round pick`);
  /* a pick named by its number: "the 205th pick", "the No 6 overall pick" */
  const NO = [...String(part).replace(/\([^)]*\)/g, " ").matchAll(/\b(?:No\s+(\d{1,3})\b|(\d{1,3})(?:st|nd|rd|th)\b)(?=[^.]*\b(?:pick|overall))/gi)].filter(z => z[1] || !P.length).map(z => +(z[1] || z[2])).filter(n => n > 0 && n < 270);
  for (const n of NO) out.push(`the ${n}${n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"} pick`);
  if (!P.length && !NO.length && /\b(?:picks?|selections?|choices?|considerations?)\b/i.test(part)) { const y = String(part).match(/20\d\d/); out.push(y ? `an undisclosed ${y[0]} pick` : "an undisclosed pick") }
  const pl = [], rp = new RegExp(`(?:^|[\\s,(])((?:${POSRX})(?:-(?:${POSRX}))?)\\s+([A-Z][\\w.'’-]+(?:\\s+(?:[A-Z][\\w.'’-]+|Jr|Sr|II|III|IV|V))*)`, "g");
  while ((m = rp.exec(part))) pl.push(`${m[1]} ${m[2]}`);
  return [...pl, ...out];
}
const pkIsPl = z => /^[A-Z]/.test(z), pkLast = z => z.replace(/^\S+\s+/, "").replace(/\s+(jr|sr|ii|iii|iv|v)\.?$/i, "").split(" ").pop().toLowerCase().replace(/[^a-z]/g, "");
/* how much a side tells: a named player or pick counts in full, a pick in words a little */
const pkTells = A => A.reduce((n, z) => n + (pkIsPl(z) || /^20\d\d \d/.test(z) ? 1 : .3), 0);
export function pkTrades(tx, more) {
  const L = [], withHand = tx.some(x => x.hand) ? 2 : 0;
  for (const x of tx) { if (x.own) continue; const T = ESPN_AB[x.tm] || x.tm;
    for (const D of pkRead(x.x, T, x.d, more, x.hand || withHand)) {
      const G = pkAssets(D.give), R = pkAssets(D.get); if (![...G, ...R].some(z => pkIsPl(z) || /^20\d\d \d/.test(z))) continue;
      /* a side the feed never gave needs the other side to name a player: a pick alone isn't enough to call it a trade */
      if ((!G.length || !R.length) && ![...G, ...R].some(pkIsPl)) continue;
      const d = String(x.d || "").slice(0, 10), row = [d, T, D.o, G, R];
      /* both clubs log the same trade, sometimes days apart and in other words: one trade when they share a player, or when no player is named and the picks agree. The fuller telling of each side is kept, with the earlier date. */
      const sig = r => [...r[3], ...r[4]], same = L.find(y => { const days = Math.abs(Date.parse(y[0]) - Date.parse(d)) / 864e5; if (days > 60 || !((y[1] === T && y[2] === D.o) || (y[1] === D.o && y[2] === T))) return false;
        const a = sig(y), b = sig(row), pa = a.filter(pkIsPl).map(pkLast), pb = b.filter(pkIsPl).map(pkLast); 
        /* agreed in February, official in March (Wentz, Foles): the same man going the same way inside 60 days is one trade */
        if (days > 10) { const w = r => r[3].filter(pkIsPl).map(z => pkLast(z) + r[1]).concat(r[4].filter(pkIsPl).map(z => pkLast(z) + r[2])); return w(y).some(z => w(row).includes(z)) }
        return pa.length && pb.length ? pa.some(z => pb.includes(z)) : !pa.length && !pb.length && a.slice().sort().join() === b.slice().sort().join() });
      if (same) { const f = same[1] === T, g = f ? G : R, r = f ? R : G; if (pkTells(g) > pkTells(same[3])) same[3] = g; if (pkTells(r) > pkTells(same[4])) same[4] = r; if (d < same[0]) same[0] = d; continue }
      L.push(row) } }
  for (const r of L) for (const i of [3, 4]) if (!r[i].length) r[i] = ["not announced"];
  return L.sort((a, b) => a[0] < b[0] ? 1 : -1);
}
/* this season's trades against the weekly rosters: a man traded should turn up at the club that got him. R: roster csv texts, oldest first → { turn: hand rows for the ones ESPN has backwards, stay: men still at the
   club that sent them (called off, or cut and brought back: Zuttah in 2017, so it's flagged, never dropped) } */
export function pkRosterCheck(trades, R) {
  const D = 864e5, nk = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z]/g, ""), ab = t => PK_CLUB[t] || t;
  const line = l => { const o = []; let c = "", q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === "," && !q) { o.push(c); c = "" } else c += ch } o.push(c); return o };
  /* the Sunday of a week: week 1 is the first one after Labor Day */
  const sun = (y, w) => { const d = new Date(Date.UTC(y, 8, 1)); d.setUTCDate(1 + ((8 - d.getUTCDay()) % 7)); return d.getTime() + 6 * D + (w - 1) * 7 * D };
  const want = new Set(trades.flatMap(r => [...r[3], ...r[4]].filter(pkIsPl).map(z => nk(z.replace(/^\S+\s+/, ""))))), by = {};
  for (const t of R) { if (!t) continue; const L = String(t).split("\n"), h = line(L[0]), I = ["season", "week", "team", "full_name", "football_name", "last_name", "gsis_id"].map(k => h.indexOf(k)); if (I.slice(0, 4).some(i => i < 0)) continue;
    for (const l of L.slice(1)) { if (!l) continue; const c = line(l); for (const k of new Set([nk(c[I[3]]), nk((c[I[4]] || "") + (c[I[5]] || ""))])) { if (!want.has(k)) continue; const g = c[I[6]] || k; ((by[k] = by[k] || {})[g] = by[k][g] || []).push([sun(+c[I[0]], +c[I[1]]), ab(c[I[2]])]) } } }
  const read = (nm, d, from, to) => { let out = ""; for (const a of Object.values(by[nk(nm)] || {})) { a.sort((x, y) => x[0] - y[0]); const t = Date.parse(d), A = a.filter(x => x[0] >= t && x[0] <= t + 215 * D).slice(0, 6).map(x => x[1]), B = a.filter(x => x[0] < t && x[0] >= t - 260 * D), b = B.length ? B[B.length - 1][1] : "";
      if (b === from && A.includes(to)) return "ok"; if (b === to && A.includes(from) && !A.includes(to)) out = "back"; else if (b === from && A.includes(from) && !A.includes(to) && !out) out = "stay" } return out };
  const turn = [], stay = [], hold = [], lastSun = Math.max(0, ...Object.values(by).flatMap(G => Object.values(G).flat().map(x => x[0])));
  for (const r of trades) { const V = [[3, 1, 2], [4, 2, 1]].flatMap(([i, a, b]) => r[i].filter(pkIsPl).map(z => [z.replace(/^\S+\s+/, ""), r[a], r[b], read(z.replace(/^\S+\s+/, ""), r[0], r[a], r[b])]));
    const bk = V.filter(v => v[3] === "back"); if (bk.length && !V.some(v => v[3] === "ok")) turn.push([r[0], bk[0][0].replace(/\s+(Jr|Sr|II|III|IV|V)$/, "").split(" ").pop(), "turn", bk[0][2], bk[0][1]]); for (const v of V) if (v[3] === "stay") { stay.push(`${r[0]} ${v[0]} ${v[1]}→${v[2]}`);
      /* still there two weeks on (Dec 22, the Data Checker; Henley's deal was off for six weeks and nobody was stopped by the log): the trade and its picks wait until someone has looked. If it was real (cut and brought back), it goes in PK_OK. */
      if (lastSun - Date.parse(r[0]) >= 14 * D && !PK_OK.some(k => k === r[0] + " " + v[0])) hold.push([r[0], v[0].replace(/\s+(Jr|Sr|II|III|IV|V)$/, "").split(" ").pop(), "off", v[1], v[2]]) } }
  return { turn, stay, hold };
}
/* looked up and real, though he's back with his old club: "date name" */
const PK_OK = [];
const PK_CLUB = { AZ: "ARI", ARZ: "ARI", BLT: "BAL", CLV: "CLE", HST: "HOU", LAR: "LA", SL: "LA", STL: "LA", SD: "LAC", OAK: "LV", JAC: "JAX", WSH: "WAS" };
/* the next gap, by name (Dec 22, the OG): men whose club changed on the weekly rosters this league year with no line of either club naming them and no trade row; and lines about a trade the reader made nothing of.
   Only men still under a deal with the club they left (Dec 22, the OG: 59 names, most of them spring free agents, could warn nobody): a draft deal runs four years, an undrafted man's three, a first-rounder's
   option makes five, and a veteran's is the one we have entered. A man who turns up on a practice squad, or was on one, had been cut. Without a deal we know of he's counted, not named. */
export function pkUnsaid(R, tx, trades, from, deals = {}) {
  const D = 864e5, ab = t => PK_CLUB[t] || ESPN_AB[t] || t, by = {}, line = l => { const o = []; let c = "", q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === "," && !q) { o.push(c); c = "" } else c += ch } o.push(c); return o };
  const sun = (y, w) => { const d = new Date(Date.UTC(y, 8, 1)); d.setUTCDate(1 + ((8 - d.getUTCDay()) % 7)); return d.getTime() + 6 * D + (w - 1) * 7 * D }, t0 = Date.parse(from);
  for (const t of R) { if (!t) continue; const L = String(t).split("\n"), h = line(L[0]), [s, w, tm, n, f, l, g, st, en, dn] = ["season", "week", "team", "full_name", "football_name", "last_name", "gsis_id", "status", "entry_year", "draft_number"].map(k => h.indexOf(k)); if ([s, w, tm, n, g].some(i => i < 0)) continue;
    for (const r of L.slice(1)) { if (!r) continue; const c = line(r); if (!c[g]) continue; (by[c[g]] = by[c[g]] || []).push([sun(+c[s], +c[w]), ab(c[tm]), c[n], f >= 0 && l >= 0 ? `${c[f]} ${c[l]}` : c[n], c[st] || "", +c[en] || 0, +c[dn] || 0, +c[s]]) } }
  const under = (id, a, z) => { const [, , , , , en, dn, S] = z, d = deals[id]; if (d) { const y = String(d.years || "").match(/20\d\d/g) || [], y0 = +String(d.signed || y[0] || "").slice(0, 4) || 0, runs = (d.cap && d.cap[S] != null) || +y[y.length - 1] >= S; /* begun before this year and still running: it came with him, whichever club it's entered under */ if (runs && (ab(d.team || "") === a || (y0 && y0 < S) || /\btrade/i.test(`${d.signed || ""} ${d.note || ""}`))) return true } return en > 0 && (dn ? S - en <= (dn <= 32 ? 4 : 3) : S - en <= 2) };
  const club = {}; for (const x of tx) { if (Date.parse(x.d) < t0 - 60 * D) continue; const T = ab(x.tm); (club[T] = club[T] || []).push(PK_CLEAN(x.x)) } const all = {}; for (const T in club) all[T] = club[T].join(" ").replace(/[’]/g, "'");
  const inTrade = new Set(trades.filter(r => r[0] >= from).flatMap(r => [...r[3], ...r[4]].filter(pkIsPl).map(pkLast))), out = [], free = [], bare = z => PK_CLEAN(z).replace(/\s+(?:Jr|Sr|II|III|IV|V)$/, "");
  for (const id in by) { const A = by[id]; A.sort((x, y) => x[0] - y[0]); for (let i = 1; i < A.length; i++) { if (A[i][1] === A[i - 1][1] || A[i][0] < t0) continue; const a = A[i - 1][1], b = A[i][1], nm = [bare(A[i][2]), bare(A[i][3])]; if (nm.some(z => (all[a] || "").includes(z) || (all[b] || "").includes(z)) || inTrade.has(pkLast("X " + nm[0]))) continue; const cut = ["DEV", "CUT"]; (!cut.includes(A[i][4]) && !cut.includes(A[i - 1][4]) && under(id, a, A[i]) ? out : free).push([new Date(A[i][0]).toISOString().slice(0, 10), nm[0], a, b]) } }
  out.sort((x, y) => x[0] < y[0] ? 1 : -1); out.free = free; return out;
}
export function pkUnread(tx, trades, from) {
  const men = new Set(trades.filter(r => r[0] >= from).flatMap(r => [...r[3], ...r[4]].filter(pkIsPl).map(pkLast))), out = [];
  for (const x of tx) { if (x.hand || String(x.d).slice(0, 10) < from) continue; const T = ESPN_AB[x.tm] || x.tm;
    for (const c of PK_CLEAN(x.x).split(/\.\s*(?=[A-Z])/)) if (/^(?:Trade|Acquire|Obtain)|in exchange for/i.test(c) && !/waiver|exemption/i.test(c) && !pkSentence(c, T) && !pkAssets(c).filter(pkIsPl).some(z => men.has(pkLast(z)))) out.push(`${String(x.d).slice(0, 10)} ${T} ${c.slice(0, 160)}`) }
  return out;
}
/* the data job's pack: ESPN's transactions for the seasons that could have moved these picks (picks trade up to three years out); every trade since 2016 for the GM history */
export async function pickPack(Y, log, cache = null, rosters = null, deals = {}, now = new Date()) {
  const lo = Y + 1, hi = Y + 3, tx = [];
  const j = async u => { for (let t = 0; t < 3; t++) { try { const r = await fetch(u); if (r.ok) return await r.json() } catch { } await new Promise(r => setTimeout(r, 800 * (t + 1))) } return null };
  /* Oct 12: a finished season's transactions are read once and kept (cache: { get, put } of { s: { season: [...] } }) */
  let C = { s: {} }; try { C = (cache && (await cache.get())) || C } catch { } C.s = C.s || {}; let fresh = 0;
  /* (Jan 1) ESPN files a move under the calendar year it was made (every season 2021-2026 runs January to December), and Y only turns on March 1: a January or February trade is in the next list */
  for (let s = 2016; s <= Math.max(Y, now.getUTCFullYear()); s++) { if (s < Y && C.s[s] && C.s[s].length) { tx.push(...C.s[s]); continue } const got = [];
    for (let p = 1; p <= 10; p++) {
      const J = await j(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/transactions?season=${s}&limit=1000&page=${p}`); if (!J) break;
      for (const t of J.transactions || []) got.push({ d: t.date, x: t.description, tm: t.team && t.team.abbreviation });
      if (p >= (J.pageCount || 1)) break }
    tx.push(...got); if (s < Y && got.length > 200) { C.s[s] = got; fresh++ } }
  if (fresh && cache) try { await cache.put(C) } catch { }
  if (tx.length < 500) { log(`nfl picks: only ${tx.length} transactions from ESPN — skipped`); return null }
  tx.push(...pkHandTx());
  let trades = pkTrades(tx), more = []; const from = `${Y}-03-01`;
  if (rosters) try { const R = [await rosters(Y - 1), await rosters(Y)], C = pkRosterCheck(trades.filter(r => r[0] >= from), R); more = [...C.turn, ...C.hold]; if (more.length) trades = pkTrades(tx, more);
    log(`nfl picks: this season's trades against the rosters: turned round ${C.turn.map(m => `${m[1]} ${m[3]}→${m[4]}`).join(", ") || "none"} · still at the club that sent him, look these up: ${C.stay.join(", ") || "none"} · held off the file until then: ${C.hold.map(m => m[1]).join(", ") || "none"}`);
    const U = pkUnsaid(R, tx, trades, from, deals), Z = pkUnread(tx, trades, from);
    log(`nfl picks: changed clubs under a deal with no line anywhere, look these up, ${U.length} (and ${U.free.length} whose deal was up or who had been cut): ${U.slice(0, 40).map(u => `${u[0]} ${u[1]} ${u[2]}→${u[3]}`).join(", ") || "none"}`); log(`nfl picks: trade lines not read, ${Z.length}: ${Z.slice(0, 8).join(" | ") || "none"}`) } catch (e) { log("nfl picks: rosters not read (" + e.message + ")") }
  const { own, log: moved } = pkOwners(tx.filter(t => +String(t.d).slice(0, 4) >= Y - 3), lo, hi, more);
  log(`nfl picks: ${tx.length} transactions, ${moved.length} pick moves (${lo}–${hi})`);
  return { lo, hi, cols: ["year", "round", "original"], own, moved, movedCols: ["date", "year", "round", "original", "from", "to"], trades, tradeCols: ["date", "team", "partner", "gave", "got"], at: Date.now() };
}
