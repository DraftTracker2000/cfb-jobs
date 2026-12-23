/* ── the contracts pack (Oct 2): every player on an NFL roster or practice squad now, and what he counts on the cap this year and the
   next three. Step 1: what the rules decide on their own — drafted rookies (the rookie scale), undrafted rookies and practice-squad players
   (minimums), plus any veteran deal entered from a public report (data/nfl-contracts.json, one record per deal with its source link).
   Everyone else is "terms pending" until his deal is entered. Rosters: nflverse's weekly rosters (the NFL's own roster feed). ── */
import { readFile } from "node:fs/promises";
import { minSalary, psWeekly, rookieDeal, raiseSalary, CAP, SRC } from "./caprules.mjs";

const NFLV = "https://github.com/nflverse/nflverse-data/releases/download/weekly_rosters/roster_weekly_";
function csv(t) {
  const out = []; let row = [], f = "", q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++ } else q = false } else f += c }
    else if (c === '"') q = true; else if (c === ",") { row.push(f); f = "" } else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(f); out.push(row); row = []; f = "" } else f += c }
  if (f || row.length) { row.push(f); out.push(row) } return out;
}
/* the roster file writes some draft clubs the league's way */
const CLUB = { AZ: "ARI", ARZ: "ARI", BLT: "BAL", CLV: "CLE", HST: "HOU", LAR: "LA", SL: "LA", STL: "LA", SD: "LAC", OAK: "LV", JAC: "JAX", WSH: "WAS" };
export const CT_COLS = ["name", "team", "pos", "status", "kind", "draftYear", "pick", "yearsExp", "cap", "sb", "est", "src", "srcLabel", "note", "total", "years", "type"];
/* est: 0 reported · 1 later years estimated · 2 every year estimated (only a length + total was reported)
   kind: rookie (drafted, on his scale deal) · udfa (undrafted, first three years) · ps (practice squad) · vet (deal entered from a report)
   · terms (a deal's length and total were reported but not what it counts each year — still counted as pending)
   · option (a first-rounder in year five: option or extension, not entered yet) · pending (a veteran whose deal isn't entered yet)
   · min (terms never reported; practice-squad call-up, in-season signing or checked by hand — counted at the minimum, every year estimated) */
/* the date of a trade this league year between teams a and b that names the player (picks pack "trades" rows: [date, team, partner, gave, got],
   a player written "POS Name"), else null */
export function tradedWith(trades, name, a, b, Y) {
  const norm = v => String(v).toLowerCase().replace(/[.']/g, "").replace(/\s+(jr|sr|ii|iii|iv|v)$/, "").trim();
  if (!Array.isArray(trades) || !name) return null; const nm = norm(name);
  for (const t of trades) { if (!t || String(t[0]) < `${Y}-03-01`) continue; const pair = [t[1], t[2]];
    if (!(pair.includes(a) && pair.includes(b))) continue;
    if ([...(t[3] || []), ...(t[4] || [])].some(s => { const x = norm(s); return x === nm || x.endsWith(" " + nm) })) return String(t[0]) }
  return null }
/* A man who changes teams during a season with his contract (data audit #102, Dec 15): the new team pays the salary for the weeks he's there, the old team
   keeps what it has paid and the signing bonus. Before, the new team was charged his whole year and the old team nothing (the 49ers read $351 million).
   cap: his number by year · w0: his first week on the new team · sb: the signing bonus, when reported · n: the years it's spread over, at most five.
   → { cap: the new team's numbers, left: what stays with the old team this year } */
export function splitMove(cap, Y, w0, sb, n) {
  if (cap[Y] == null) return null; const pro = sb && n ? Math.min(cap[Y], sb / Math.min(5, n)) : 0, out = {};
  for (const y in cap) out[y] = +y === +Y ? Math.round((cap[y] - pro) * Math.max(0, Math.min(18, 19 - w0)) / 18) : Math.max(0, Math.round(cap[y] - pro));
  return { cap: out, left: Math.round(cap[Y] - out[Y]) } }
/* A drafted man on a practice squad (Dec 22: Cedric Tillman, cut by Cleveland in August, on New Orleans's practice squad, then signed). Nobody can be on one under the deal he was drafted on: it ended
   when he was cut and nobody claimed him. Before, 34 men were still paid on it, some through 2029. Now each week is paid as he spent it: the practice squad's pay, the league minimum on the
   team, or his draft deal's salary in the weeks before he was cut.
   A: [week, club, status] by week · rd: his draft deal → { cap: { year: his club's number }, left: { club: what earlier clubs paid }, ps, on: weeks on his club's practice squad and on the team }, or null when he was never on a practice squad */
/* before: he was on a practice squad in an earlier season (33 more, the Checker's 9:37 pm list: Jordan McFadden, Kimani Vidal, Malachi Corley…), so no week of this one is on his draft deal */
export function endedDeal(A, Y, exp, team, rd, before = false) {
  const W = A.slice().sort((a, b) => a[0] - b[0]), d0 = before ? [0] : W.find(a => a[2] === "DEV"); if (!d0) return null; const pay = {}; let ps = 0, on = 0; const last = W[W.length - 1][0];
  for (let w = 1; w <= 18; w++) { let h = W.filter(a => a[0] <= w).pop(); const nx = h && h[0] < w ? W.find(a => a[0] > w) : null; if (nx && nx[2] === "DEV" && nx[1] === h[1]) h = [h[0], nx[1], "DEV"];   if (!h || (w <= last && w - h[0] > 1)) continue;   /* one week without a row is a bye (called up for the game before it, he was back on the squad); longer, he was on no team */
    if (!["ACT", "INA", "RES", "DEV", "PUP", "SUS", "NWT", "EXE"].includes(h[2])) continue;
    const v = h[2] === "DEV" ? psWeekly(Y, exp) : rd && w < d0[0] ? Math.max(0, (rd.cap[Y] || 0) - (rd.sb || 0) / 4) / 18 : minSalary(Y, exp) / 18; pay[h[1]] = (pay[h[1]] || 0) + v; if (h[1] === team) h[2] === "DEV" ? ps++ : on++ }
  const cap = { [Y]: Math.round(pay[team] || 0) }, left = {}; for (const t in pay) if (t !== team) left[t] = Math.round(pay[t]);
  for (let n = 1; exp + n < 3; n++) cap[Y + n] = minSalary(Y + n, exp + n);   /* under three years in, he's his club's to keep at the minimum */
  return { cap, left, ps, on } }
export async function contractPack(Y, log, extra = null, base = null, trades = null, rosters = null) {
  const r = await fetch(NFLV + Y + ".csv", { redirect: "follow" }); if (!r.ok) { log(`contracts: rosters ${r.status}`); return null }
  const R = csv(await r.text()), H = R[0], ix = k => H.indexOf(k);
  const iW = ix("week"), iG = ix("gsis_id"), iN = ix("full_name"), iT = ix("team"), iP = ix("position"), iS = ix("status"), iE = ix("entry_year"), iR = ix("rookie_year"),
    iD = ix("draft_number"), iX = ix("years_exp"), iGT = ix("game_type"), iDC = ix("draft_club");
  let wk = 0; for (let i = 1; i < R.length; i++) { const w = +R[i][iW]; if (w > wk && (!R[i][iGT] || R[i][iGT] === "REG")) wk = w }
  /* the hand-entered deals file: from the site (base, behind the job token) — the public job repo doesn't carry it — else from disk */
  let deals = base && Object.keys(base).length ? { ...base } : {}; if (!Object.keys(deals).length) { try { deals = JSON.parse(await readFile(new URL("../data/nfl-contracts.json", import.meta.url), "utf8")).deals || {} } catch { } }
  if (!Object.keys(deals).length) log("contracts: the deals file wasn't available — veterans show as terms pending");
  /* deals the admin entered on the site (contract upkeep, src/api/condeals.js) win over the file's — they're the newer report */
  if (extra && typeof extra === "object") { const n = Object.keys(extra).length; for (const g in extra) { const { at, by, ...d } = extra[g]; deals[g] = d } if (n) log(`contracts: ${n} deal${n === 1 ? "" : "s"} entered on the site`) }
  /* when each player first shows up on his current team this season, and whether he's been on a practice squad —
     used for the "terms never reported, counted at the minimum" estimate (Oct 2) */
  const seen = {}; for (let i = 1; i < R.length; i++) { const x = R[i], w = +x[iW]; if (!x[iG] || !w || (x[iGT] && x[iGT] !== "REG")) continue;
    const s = seen[x[iG]] = seen[x[iG]] || { ps: false, first: {}, A: [] }; s.A.push([w, x[iT], x[iS]]); if (x[iS] === "DEV") s.ps = true; else if (!(x[iT] in s.first) || w < s.first[x[iT]]) s.first[x[iT]] = w }
  /* every man on a practice squad in the three seasons before this one (rosters: a season → its weekly file) */
  const PAST = new Set(), pastN = []; if (rosters) for (let y = Y - 3; y < Y; y++) { let t = null; try { t = await rosters(y) } catch { } if (!t) { log(`contracts: ${y}'s weekly rosters weren't read, so a deal that ended that year isn't seen`); continue }
    const L = csv(t), h = L[0], g = h.indexOf("gsis_id"), s = h.indexOf("status"); let n = 0; for (let i = 1; i < L.length; i++) if (L[i][s] === "DEV" && L[i][g]) { PAST.add(L[i][g]); n++ } pastN.push(n) }
  const p = {}, years = [Y, Y + 1, Y + 2, Y + 3], moved = [], LEFT = {}, raised = [], moreRaise = [], ended = [];
  /* each player's latest weekly roster row (Oct 26 data check: the weekly roster file has no rows for teams on a bye that week, so
     reading only the latest week left four whole teams out — Josh Allen had no contract while Buffalo was off) — the last two weeks */
  const LAST = {}; for (let i = 1; i < R.length; i++) { const x = R[i], w = +x[iW]; if (!x[iG] || !w || (x[iGT] && x[iGT] !== "REG")) continue; if (!LAST[x[iG]] || w > +R[LAST[x[iG]]][iW]) LAST[x[iG]] = i }
  for (const ii of Object.values(LAST)) { const x = R[ii]; if (+x[iW] < wk - 1) continue;
    const g = x[iG], st = x[iS], entry = +x[iE] || +x[iR] || null, pick = +x[iD] || null, exp = +x[iX] || 0, team = x[iT];
    if (!["ACT", "RES", "INA", "PUP", "DEV", "SUS", "NWT", "EXE"].includes(st)) continue;
    let kind, cap = {}, sb = null, est = 1, src = null, lab = null, note = null, total = null, span = null, dt = null;
    /* a deal entered for one team doesn't follow a player who's been traded or released and signed elsewhere —
       he goes back to "terms pending" (and the admin list flags him) until his new deal is entered */
    /* (Dec 12 audit, accuracy fix) a deal does follow a player who was TRADED — an NFL contract goes with him. Before, a traded starter fell
       through to "pending" and then to the in-season-signing minimum (15 of 17 moved players, Quenton Nelson and Jeffery Simmons at ~$650K).
       A trade between his old and new team that names him, from this season's trades in the picks pack, carries his entered deal over;
       a player released and signed elsewhere still goes back to pending until his new deal is entered. */
    const d0 = deals[g], tr = d0 && !d0.min && d0.team && d0.team !== team ? tradedWith(trades, x[iN], d0.team, team, Y) : null;
    const d = d0 && !d0.min && (!d0.team || d0.team === team || tr) ? d0 : null;
    if (d0 && !d0.min && (!d || tr)) moved.push([g, x[iN], d0.team, team].concat(tr ? [tr] : []));
    if (d) { kind = d.cap && Object.keys(d.cap).length ? "vet" : "terms"; for (const y of years) if (d.cap && d.cap[y] != null) cap[y] = d.cap[y]; sb = d.sb ?? null; est = d.estAll ? 2 : d.est ? 1 : 0; src = d.src || null; lab = d.srcLabel || null; note = d.note || null; total = d.total ?? null; span = d.years || null; dt = d.type || null;
      /* a second deal with the team that drafted him, signed while his rookie deal still ran (first-rounders: through the option year) — an
         extension (Oct 26 — the owner: Ja'Marr Chase's deal isn't a "veteran deal") */
      if (tr) note = `Traded from ${d0.team} (${tr}) — his deal came with him.` + (note ? " " + note : "");
      if (!dt && iDC >= 0 && x[iDC] && x[iDC] === team && entry && pick) { const sy = +String(d.signed || d.years || "").slice(0, 4); if (sy && sy <= entry + (pick <= 32 ? 4 : 3)) dt = "ext"; else if (!sy && exp >= 4) dt = "second" } }
    else if (st === "DEV") { kind = "ps"; cap[Y] = psWeekly(Y, exp) * 18 }
    else if (entry && seen[g] && (seen[g].ps || PAST.has(g)) && entry >= Y - (pick ? 3 : 2)) { const rd = pick ? rookieDeal(entry, pick) : null, was = PAST.has(g), E = endedDeal(seen[g].A, Y, exp, team, rd, was); kind = "min"; est = 2; src = "min"; cap = E.cap;
      ended.push([x[iN], team, rd ? rd.cap[Y] || 0 : minSalary(Y, exp), cap[Y], pick ? 1 : 0, was ? 1 : 0]); for (const t in E.left) (LEFT[t] = LEFT[t] || []).push([g, E.left[t]]);
      note = `The deal he ${pick ? "was drafted on" : "signed as an undrafted rookie"} ended when he was cut. Terms never reported since: ` + [E.ps ? `practice-squad pay for ${E.ps} week${E.ps === 1 ? "" : "s"}` : "", E.on ? `the league minimum for ${E.on === 18 ? "the season" : `${E.on} on the team`}` : ""].filter(Boolean).join(", ") + "." }
    else if (pick && entry && entry >= Y - 3) { kind = "rookie"; const rd = rookieDeal(entry, pick); for (const y of years) if (rd.cap[y] != null) cap[y] = rd.cap[y]; sb = rd.sb; est = rd.est ? 1 : 0; src = "scale";
      /* the fourth-year raise (Dec 22): only while he's on the deal he was drafted on — his first team, or one he was traded to this year */
      const y4 = entry + 3, rs = raiseSalary(y4, g), dc = iDC >= 0 ? CLUB[x[iDC]] || x[iDC] : "", own = !dc || dc === team || tradedWith(trades, x[iN], dc, team, Y);
      if (rs && y4 >= Y && own) { /* traded before the season: the bonus share stays with the club that paid it */ const v = Math.round((dc && dc !== team && ((seen[g] || { first: {} }).first[team] || 1) <= 1 ? 0 : rd.sb / 4) + rs); if (v > (cap[y4] || 0)) { raised.push([x[iN], team, cap[y4] || 0, v]); cap[y4] = v; note = "Fourth-year raise earned on playing time" + (rs >= 5e6 ? " and a Pro Bowl" : "") + "." } }
      else if (rs && y4 >= Y) moreRaise.push(`${x[iN]} ${dc}→${team}`) }
    else if (pick && entry === Y - 4 && pick <= 32) kind = "option";
    else if (!pick && entry && entry >= Y - 2) { kind = "udfa"; for (let n = 0; Y + n < entry + 3 && n < 4; n++) cap[Y + n] = minSalary(Y + n, exp + n); src = "min" }
    else kind = "pending";
    /* terms never reported: a player who came up from a practice squad or signed during the season, or one checked by hand and
       flagged {min:true} in the deals file, is counted at the league minimum for his experience (the veteran-benefit charge for
       4+ years), for the weeks he's been on the team — an estimate, shown with ≈ */
    if (kind === "pending") { const s = seen[g] || { first: {} }, w0 = s.first[team] || 1, flag = d0 && d0.min && (!d0.team || d0.team === team);
      if (flag || s.ps || w0 > 1) { kind = "min"; est = 2; src = "min"; cap[Y] = Math.round((exp >= 4 ? minSalary(Y, 2) : minSalary(Y, exp)) * (19 - w0) / 18);
        note = "Terms never reported — counted at the league minimum for his experience" + (w0 > 1 ? `, from week ${w0} when he joined` : "") + "." } }
    /* who had him before, this season (a trade or a claim brings the contract along) */
    { const F = (seen[g] || { first: {} }).first, w0 = F[team], old = w0 > 1 ? Object.entries(F).filter(([t, w]) => t !== team && w < w0).sort((a, b) => b[1] - a[1])[0] : null, from = tr ? d0.team : old && (kind === "rookie" || kind === "udfa") ? old[0] : null;
      if (from && w0) { const yr = String((d && d.years) || "").match(/\d{4}/g) || [], y0 = kind === "rookie" ? entry : +String((d && d.signed) || yr[0] || "").slice(0, 4) || null, y1 = kind === "rookie" ? entry + 3 : yr.length ? +yr[yr.length - 1] : null;
        const M = splitMove(cap, Y, w0, sb, y0 && y1 && Y - y0 < 5 ? y1 - y0 + 1 : 0); if (M && M.left > 0) { cap = M.cap; (LEFT[from] = LEFT[from] || []).push([g, M.left]); note = (note ? note + " " : "") + `The number is ${team}'s share of ${Y}, from week ${w0}; ${from} carries the rest.` } } }
    p[g] = [x[iN], team, x[iP], st, kind, entry, pick, exp, cap, sb, est, src, lab, note, total, span, dt];
  }
  /* each team: what's known for each year, how many players are still pending, and the practice squad on its own */
  const teams = {};
  for (const g in p) { const [, t, , st, kind, , , , cap] = p[g]; const T = teams[t] = teams[t] || { known: {}, pending: 0, option: 0, ps: 0, psN: 0, n: 0 };
    if (kind === "ps") { T.ps += cap[Y] || 0; T.psN++ } else T.n++;
    if (kind === "pending" || kind === "terms") T.pending++; else if (kind === "option") T.option++;
    for (const y in cap) T.known[y] = (T.known[y] || 0) + cap[y] }
  /* what a team still carries this year for men who left with their contracts (in known, and on its own as left) */
  for (const t in LEFT) if (teams[t]) { const v = LEFT[t].reduce((a, r) => a + r[1], 0); teams[t].left = v; teams[t].known[Y] = (teams[t].known[Y] || 0) + v }
  const byKind = {}; for (const g in p) byKind[p[g][4]] = (byKind[p[g][4]] || 0) + 1;
  if (moved.length) log(`contracts: ${moved.length} entered deals no longer match the roster team: ${moved.map(m => m[1] + " " + m[2] + "→" + m[3] + (m[4] ? " (traded " + m[4] + ", deal carried)" : "")).join(", ")}`);
  if (raised.length) log(`contracts: ${raised.length} fourth-year raises, ${(raised.reduce((a, r) => a + r[3] - r[2], 0) / 1e6).toFixed(1)} million in all${moreRaise.length ? `; not given to ${moreRaise.length} who changed teams without a trade we have: ${moreRaise.join(", ")}` : ""}`);
  if (ended.length) { const D = ended.filter(e => e[4]), f = L => L.map(e => `${e[0]} ${e[1]} ${(e[2] / 1e6).toFixed(2)}→${(e[3] / 1e6).toFixed(2)}`).join(", "); log(`contracts: first deals that ended on a practice squad: ${D.length} drafted men (${D.filter(e => e[5]).length} in an earlier season) and ${ended.length - D.length} undrafted · this season: ${f(D.filter(e => !e[5]))} · earlier: ${f(D.filter(e => e[5]))}`) }
  log(`contracts: week ${wk} rosters, ${Object.keys(p).length} players — ${Object.entries(byKind).map(([k, n]) => k + " " + n).join(", ")}`);
  return { season: Y, week: wk, years, cap: CAP, cols: CT_COLS, p, teams, moved, sources: SRC, at: Date.now() };
}
