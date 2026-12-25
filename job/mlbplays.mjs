/* Baseball's parks and hands, from Retrosheet's play-by-play (Dec 22, 2026 — the owner, 10:42 am: "the fields and the field dimensions for all the
   major league teams … note … which hand they throw with (all positions not just pitcher) or what side of the plate they bat from or if they
   are switch hitters, youll need to be sure that every season accounts for the right stadium played in for those games").
   Source and notice: the same as job/mlbtables.mjs. Read:
   - THE PARK: every game's own header (info,site) in the box-score files — 220,038 of 220,038 regular-season games name one. Never the team's
     usual home: a game moved to another park counts where it was played.
   - THE HANDS: that season's roster file (bats, throws), else the people file. A switch hitter's side is the opposite of the pitcher's hand;
     Retrosheet's own notes of an unusual side for one plate appearance (badj, padj) win over both. Unknown stays unknown.
   - WHERE IT WENT: Retrosheet's hit location ("F78D") as one of seven directions, the same ones a park's distances are given at:
     LL left-field line · LF · LC left-center · CF · RC right-center · RF · RL right-field line. With no location, the outfielder who fielded
     a hit gives LF, CF or RF. Retrosheet has no distance in feet: "deep" is as far as it goes.
   Only full play-by-play (.EV files) is read, not the games deduced from newspapers (.ED); `cover` says how much of each season that is.
   Self-check: each batter's season added up over both pitching hands is held against his line in job/mlbtables.mjs. */
import fs from "node:fs"; import path from "node:path";
import { csv, NOTICE, HAND_FIX } from "./mlbtables.mjs";

/* THE PARK, where the box file has it wrong (Dec 22, the Data Checker held all 220,038 to Retrosheet's game logs: 135 differ). Each was looked up:
   - 1911 Giants: the box file says Hilltop Park all year. The Polo Grounds burned after the first two games; the Giants were at Hilltop April 15 to
     May 30 (Retrosheet's own park list) and home from June 28.
   - May 30, 1912, Athletics at New York: Polo Grounds. Sep 1, 1915, Reds at Braves: Braves Field, open since Aug 18.
   - Sep 7, 1931, Senators at Red Sox, both games: Fenway; that year's 15 games at Braves Field were all on Sundays, and this was a Monday.
   The rest the box file has right, and the log wrong (BOX_RIGHT): the 2026 Rays, back at Tropicana Field; Boston's last game of 2026, there too;
   May 5, 1901, moved after the Cardinals' park burned; Sep 24, 1899, Louisville's home game in St. Louis, its own park closed since Sep 2. */
export const siteFix = (id, box) => /^NY11911/.test(id) ? (id.slice(7, 11) <= "0413" ? "NYC10" : id.slice(7, 11) >= "0628" ? "NYC14" : box) : { NYA191205300: "NYC14", BSN191509010: "BOS08", BOS193109071: "BOS07", BOS193109072: "BOS07" }[id] || box;
const BOX_RIGHT = id => /^TBA2026/.test(id) || ["BOS202609270", "SLN190105050", "LS3189909242"].includes(id);

export const ZONES = ["LL", "LF", "LC", "CF", "RC", "RF", "RL"];
/* a location code → direction */
export function zoneOf(code) { const m = /^(\d{1,3})(.*)$/.exec(code || ""); if (!m) return ""; const [, d, s] = m;
  if (/F/.test(s) && !/^[78]\d?$/.test(d) || /F$/.test(s)) return "";   /* foul ground */
  if (d === "7") return /L/.test(s) ? "LL" : "LF"; if (d === "9") return /L/.test(s) ? "RL" : "RF"; if (d === "78") return "LC"; if (d === "89") return "RC"; if (d === "8") return "CF";
  if (d === "5" || d === "25") return /L/.test(s) || d === "25" ? "LL" : "LF"; if (d === "3" || d === "23") return /L/.test(s) || d === "23" ? "RL" : "RF";
  if (d === "56" || d === "15") return "LF"; if (d === "34" || d === "13") return "RF"; if (d === "6") return /M/.test(s) ? "CF" : "LC"; if (d === "4") return /M/.test(s) ? "CF" : "RC"; if (d === "1" || d === "2") return "CF"; return "" }
/* pull, middle or the other way, for the side he batted from */
export const spray = (z, side) => !z || !side ? "" : z === "LC" || z === "CF" || z === "RC" ? "mid" : (z[0] === "L") === (side === "R") ? "pull" : "oppo";

/* one play → { r: result, z: direction, ty: G F L P B, bt: a bunt's own kind (G P L), loc, ab } or null when the plate appearance isn't over */
export function readPlay(raw) { const ev = String(raw || "").replace(/[#!?]/g, ""), basic = ev.split(".")[0], [b, ...m] = basic.split("/"); let r = null;
  if (/^K/.test(b)) r = "K"; else if (/^IW?(\+|$)/.test(b)) r = "IW"; else if (/^W(\+|$)/.test(b)) r = "W"; else if (/^HP(\+|$)/.test(b)) r = "HP"; else if (/^(HR|H)(\d|$)/.test(b)) r = "HR"; else if (/^DGR/.test(b) || /^D(\d|$)/.test(b)) r = "D"; else if (/^T(\d|$)/.test(b)) r = "T"; else if (/^S(\d|$)/.test(b)) r = "S"; else if (/^C$/.test(b)) r = "C"; else if (/^FC/.test(b)) r = "FC"; else if (/^E\d/.test(b)) r = "E"; else if (/^\d/.test(b)) r = /E\d/.test(b) ? "E" : "O"; else return null;
  const sh = m.some(x => /^SH/.test(x) || /^SAC/.test(x)), sf = m.some(x => /^SF/.test(x)); let loc = "", ty = "", bt = "";
  if (!/^(K|IW|W|HP|C)$/.test(r)) for (const x of m) { const q = /^(BG|BP|BL|G|F|L|P)?(\d{1,3}[A-Z]*)?[+-]*$/.exec(x); if (!q || (!q[1] && !q[2]) || /^(TH|REL|SF|SH|DP|FO|FL|LDP|GDP|NDP)/.test(x)) continue; if (q[1]) { if (!ty && q[1][0] === "B") bt = q[1][1]; ty = ty || (q[1][0] === "B" ? "B" : q[1]) } if (q[2]) loc = loc || q[2] }
  let z = zoneOf(loc); if (!z && /^(S|D|T|HR)$/.test(r)) { const f = /^[A-Z]+(\d)/.exec(b); z = f ? { 7: "LF", 8: "CF", 9: "RF" }[f[1]] || "" : "" }
  return { r, z, ty, ...(bt ? { bt } : {}), loc, ab: !(r === "IW" || r === "W" || r === "HP" || r === "C" || sh || sf) } }

const SPL = ["PA", "AB", "H", "2B", "3B", "HR", "BB", "SO", "HBP", "pull", "mid", "oppo"];   /* pull/mid/oppo: balls in play with a known direction, homers included */
const PK = ["PA", "AB", "H", "2B", "3B", "HR", ...ZONES.map(z => "HR " + z)];

export function buildMlbPlays(REPO, { from = 1895, to = 2100, tables = null, keepPA = false, log = () => {} } = {}) {
  const t0 = Date.now(), S = path.join(REPO, "seasons"), years = fs.readdirSync(S).filter(d => /^\d{4}$/.test(d)).map(Number).filter(y => y >= from && y <= to).sort((a, b) => a - b);
  const bio = {}; { const L = fs.readFileSync(path.join(REPO, "reference", "biofile0.csv"), "latin1").split(/\r?\n/), H = csv(L[0]); for (const l of L.slice(1)) { if (!l) continue; const c = csv(l); const x = HAND_FIX[c[0]] || ["", ""]; bio[c[0]] = [x[0] || c[H.indexOf("bats")], x[1] || c[H.indexOf("throws")]] } }
  const PARK = {}; { const L = fs.readFileSync(path.join(REPO, "reference", "ballparks.csv"), "utf8").split(/\r?\n/); for (const l of L.slice(1)) { if (!l) continue; const c = csv(l); PARK[c[0]] = { nm: c[1], aka: c[2], city: c[3], st: c[4] } } }
  const parks = {}, where = {}, games = {}, bat = {}, pit = {}, pk = {}, cover = {}, hands = {}, pas = {}, counts = { games: 0, noPark: 0, unknownPark: {}, pa: 0, noSide: 0, noHand: 0, twoHands: [], siteFixed: 0, siteOff: [], check: { rows: 0, ok: 0, off: [] } };
  const add = (T, k, h, p, side) => { const r = (T[k] = T[k] || {})[h] = T[k][h] || Array(SPL.length).fill(0); r[0]++; if (p.ab) r[1]++; const i = { S: 2, D: 2, T: 2, HR: 2 }[p.r]; if (i) r[2]++; if (p.r === "D") r[3]++; if (p.r === "T") r[4]++; if (p.r === "HR") r[5]++; if (p.r === "W" || p.r === "IW") r[6]++; if (p.r === "K") r[7]++; if (p.r === "HP") r[8]++; const s = spray(p.z, side); if (s) r[SPL.indexOf(s)]++ };
  for (const y of years) { const dir = path.join(S, String(y)), files = fs.readdirSync(dir), ros = {}, site = {};
    /* the game logs: each game's park a second time, and which teams were in the leagues that year */
    const LOG = {}, club = new Set(); { const gl = files.find(f => /^GL\d{4}\.TXT$/i.test(f)); if (gl) for (const l of fs.readFileSync(path.join(dir, gl), "latin1").split(/\r?\n/)) { if (!l) continue; const c = csv(l); LOG[c[6] + c[0] + c[1]] = c[16]; club.add(c[3]); club.add(c[6]) } }
    /* a man's hands that season (Dec 22): 21 times his rosters disagree, nearly always an All-Star roster against his own club's (it had Bob Veale
       throwing right and Cedric Mullins switch-hitting in 2021). The one the people file agrees with wins; if it agrees with none, his club's */
    { const say = {}; for (const f of files.filter(f => /\.ROS$/i.test(f))) { const own = club.has(f.slice(0, 3)) ? 0 : 1; for (const l of fs.readFileSync(path.join(dir, f), "latin1").split(/\r?\n/)) { const c = l.split(","); if (!c[0]) continue; const o = say[c[0]] = say[c[0]] || [[new Set(), new Set()], [new Set(), new Set()]]; [3, 4].forEach((j, i) => { if (/^[LRB]$/.test(c[j])) o[i][own].add(c[j]) }) } }
      for (const [id, o] of Object.entries(say)) ros[id] = [0, 1].map(i => { const all = new Set([...o[i][0], ...o[i][1]]), S = all.size > 1 && o[i][0].size ? o[i][0] : all, b = bio[id] && bio[id][i]; if (all.size > 1) counts.twoHands.push(`${y} ${id} ${i ? "throws" : "bats"} ${[...all].join("/")}`); return all.has(b) ? b : [...S][0] || "" }) }
    const handOf = (id, i) => (ros[id] && ros[id][i]) || (bio[id] && /^[LRB]$/.test(bio[id][i]) ? bio[id][i] : "");
    /* every regular-season game and its park */
    const GY = games[y] = [], cv = cover[y] = { g: 0, plays: 0, bip: 0, dir: 0 };
    for (const f of files.filter(f => /\.EB[ANF]$/i.test(f)).sort()) { let g = null; const fl = () => { if (!g) return; { const s = siteFix(g.id, g.site); if (s !== g.site) { counts.siteFixed++; g.site = s } if (LOG[g.id] && LOG[g.id] !== g.site && !BOX_RIGHT(g.id)) counts.siteOff.push(`${g.id} box ${g.site} log ${LOG[g.id]}`) } counts.games++; cv.g++; if (!g.site) { counts.noPark++; return } if (!PARK[g.site]) counts.unknownPark[g.site] = (counts.unknownPark[g.site] || 0) + 1;
        site[g.id] = g.site; const P = parks[g.site] = parks[g.site] || { y0: y, y1: y, n: 0 }; P.y1 = y; P.n++; const w = ((where[y] = where[y] || {})[g.home] = where[y][g.home] || {}); w[g.site] = (w[g.site] || 0) + 1;
        GY.push([g.date.slice(5).replace("/", ""), +g.num || 0, g.vis, g.home, g.site, /night/i.test(g.dn || "") ? "N" : /day/i.test(g.dn || "") ? "D" : ""]) };
      for (const l of fs.readFileSync(path.join(dir, f), "latin1").split(/\r?\n/)) { if (l.startsWith("id,")) { fl(); g = { id: l.slice(3).trim() } } else if (g && l.startsWith("info,")) { const c = l.split(","), v = (c[2] || "").trim(); if (c[1] === "site") g.site = v; else if (c[1] === "date") g.date = v; else if (c[1] === "number") g.num = v; else if (c[1] === "visteam") g.vis = v; else if (c[1] === "hometeam") g.home = v; else if (c[1] === "daynight") g.dn = v } } fl() }
    /* the plays */
    const PAY = keepPA ? (pas[y] = []) : null;
    for (const f of files.filter(f => /\.EV[ANF]$/i.test(f)).sort()) { let id = null, cur = [null, null], ba = {}, pa_ = {}, ok = false, np = null;
      for (const l of fs.readFileSync(path.join(dir, f), "latin1").split(/\r?\n/)) { const c = l.split(",");
        if (c[0] === "id") { id = c[1].trim(); cur = [null, null]; ba = {}; pa_ = {}; np = null; ok = !!site[id]; if (ok) cv.plays++ }
        else if (!ok) continue;
        else if (c[0] === "badj") ba[c[1]] = c[2]; else if (c[0] === "padj") pa_[c[1]] = c[2];
        else if (c[0] === "start" || c[0] === "sub") { if (c[5] && c[5].trim() === "1") cur[+c[3]] = c[1] }
        else if (c[0] === "play") { const p = readPlay(c[6]); if (!p) { if (/^NP/.test(c[6] || "") && (!np || np.side !== c[2] || np.inn !== c[1])) np = { who: c[3], pi: cur[1 - +c[2]], n: [], side: c[2], inn: c[1] }; if (/^NP/.test(c[6] || "")) np.n.push([c[3], cur[1 - +c[2]], c[4] || ""]); continue }
          /* the official scorer's two rules for a change in the middle of a plate appearance: a strikeout goes to the man who had two strikes on
             him when he was hit for; a walk goes to the pitcher who left with the count 2-0, 2-1, 3-0, 3-1 or 3-2 */
          let who = c[3], pi = cur[1 - +c[2]]; const chg = np && np.side === c[2] && np.inn === c[1] ? np.n : []; np = null;
          if (p.r === "K") { const x = chg.find(x => x[0] !== who && /^.2/.test(x[2])); if (x) who = x[0] } else if (p.r === "W" || p.r === "IW") { const x = chg.find(x => x[1] && x[1] !== pi && /^(20|21|3[012])/.test(x[2])); if (x) pi = x[1] } let hand = pa_[pi] || handOf(pi, 1); if (hand === "B") hand = "";
          let side = ba[who] || handOf(who, 0); if (side === "B") side = hand === "L" ? "R" : hand === "R" ? "L" : ""; delete ba[who]; delete pa_[pi];
          counts.pa++; if (!side) counts.noSide++; if (!hand) counts.noHand++; const isBip = !/^(K|IW|W|HP|C)$/.test(p.r); if (isBip) { cv.bip++; if (p.z) cv.dir++ }
          add(bat, `${who}|${y}`, `${hand || "?"}${side || "?"}`, p, side); if (pi) add(pit, `${pi}|${y}`, side || "?", p, side);
          const k = `${site[id]}|${y}`, R = (pk[k] = pk[k] || {})[side || "?"] = pk[k][side || "?"] || Array(PK.length).fill(0); R[0]++; if (p.ab) R[1]++; if (/^(S|D|T|HR)$/.test(p.r)) R[2]++; if (p.r === "D") R[3]++; if (p.r === "T") R[4]++; if (p.r === "HR") { R[5]++; if (p.z) R[6 + ZONES.indexOf(p.z)]++ }
          if (PAY) PAY.push([id, +c[1], +c[2], who, side, pi, hand, p.r, p.ty, p.loc, site[id]]) } } }
    for (const [k, o] of Object.entries(ros)) { const b = bio[k] || ["", ""]; if ((o[0] && o[0] !== b[0]) || (o[1] && o[1] !== b[1])) (hands[k] = hands[k] || {})[y] = [o[0] || b[0], o[1] || b[1]] }
    log(`${y}: ${cv.plays}/${cv.g} games with plays`) }
  /* the check: seasons where every game has plays, each batter against his own line */
  if (tables) { const T = tables["p2000_mlb-bat"], ix = k => T.c.indexOf(k), ck = counts.check; for (const [id, L] of Object.entries(T.p)) { const by = {}; for (const r of L) { const o = by[r[0]] = by[r[0]] || [0, 0, 0, 0, 0, 0, 0, 0, 0]; ["PA", "AB", "H", "2B", "3B", "HR", "BB", "SO", "HBP"].forEach((k, i) => o[i] += r[ix(k)]) }
      for (const [y, o] of Object.entries(by)) { if (!cover[y] || cover[y].plays !== cover[y].g || !o[0]) continue; const s = Array(9).fill(0); for (const r of Object.values(bat[`${id}|${y}`] || {})) for (let i = 0; i < 9; i++) s[i] += r[i]; ck.rows++; if (s.every((v, i) => v === o[i])) ck.ok++; else ck.off.push([id, y, s.join(" "), o.join(" ")]) } } }
  if (tables) { const T = tables["p2000_mlb-pit"], ix = k => T.c.indexOf(k), ck = counts.pcheck = { rows: 0, ok: 0, off: [] }; for (const [id, L] of Object.entries(T.p)) { const by = {}; for (const r of L) { const o = by[r[0]] = by[r[0]] || [0, 0, 0, 0, 0, 0, 0, 0]; ["BF", "H", "2B", "3B", "HR", "BB", "SO", "HBP"].forEach((k, i) => o[i] += r[ix(k)]) }
      for (const [y, o] of Object.entries(by)) { if (!cover[y] || cover[y].plays !== cover[y].g || !o[0]) continue; const s = Array(8).fill(0); for (const r of Object.values(pit[`${id}|${y}`] || {})) [0, 2, 3, 4, 5, 6, 7, 8].forEach((j, i) => s[i] += r[j]); ck.rows++; if (s.every((v, i) => v === o[i])) ck.ok++; else ck.off.push([id, y, s.join(" "), o.join(" ")]) } } }
  const head = { v: 1, t: Date.now(), from: years[0], thru: years[years.length - 1], src: "Retrosheet (Chadwick Baseball Bureau's copy)", notice: NOTICE }, un = (T) => { const o = {}; for (const [k, v] of Object.entries(T)) { const [a, y] = k.split("|"); (o[a] = o[a] || {})[y] = v } return o };
  const packs = {
    "p2000_mlb-parks": { ...head, c: ["name", "also", "city", "state", "first", "last", "games"], p: Object.fromEntries(Object.entries(parks).map(([k, P]) => { const q = PARK[k] || {}; return [k, [q.nm || k, q.aka || "", q.city || "", q.st || "", P.y0, P.y1, P.n]] })), home: where },
    "p2000_mlb-parkhand": { ...head, c: PK, y: un(pk), cover },
    "p2000_mlb-bathand": { ...head, c: SPL, key: "pitcher's hand, then the side he batted from (LR = left-handed pitcher, batting right); ? = not known", p: un(bat) },
    "p2000_mlb-pithand": { ...head, c: SPL, key: "the side the batter hit from", p: un(pit) },
    "p2000_mlb-hands": { ...head, note: "seasons whose roster lists a hand the people file doesn't: [bats, throws]", p: hands },
    "p2000_mlb-games": { ...head, c: ["month and day", "game of the day", "visitor", "home", "park", "day or night"], y: games } };
  counts.secs = Math.round((Date.now() - t0) / 1000); return { packs, counts, pas, cover } }
