/* Basketball referees (Oct 21 — the owner: "yes do this for college basketball and nba"). ESPN's game summaries list each game's officials;
   for every finished college (Division I) and NBA game of last season and this one, the job keeps one line (src/bbref.js: score, both
   teams' fouls and free-throw attempts, the closing total and spread, the officials) in p2000_cbb-refs. A game is read once; at most
   CAP summaries a run, so the first runs fill last season over a few days and after that each run only reads the new finals.
   The basketball pages add the lines up by referee. */
import { bbRefRow, BB_REF_COLS, refNm } from "./lib/bbref.mjs";
import { readFileSync } from "node:fs";
/* Dec 26: 252 NBA games of October and November 2025 were kept with no spread, and a day that's done is never read again. Spreads for 251 of them are in nba-ref-spreads.json; only an empty one is filled. Their totals aren't in that file, so those stay empty */
export function fillSpreads(P, S = JSON.parse(readFileSync(new URL("./nba-ref-spreads.json", import.meta.url), "utf8")).s) { const i = BB_REF_COLS.indexOf("spread") + 1; let n = 0; for (const id in S) { const r = P.g.n[id]; if (r && r[i] == null) { r[i] = S[id]; n++ } } return n }

const UA = { "User-Agent": "mycbbbigboard.com data job" };
const LG = { c: "mens-college-basketball", n: "nba" };
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, "");
async function j(u) { for (let k = 0; k < 3; k++) { try { const r = await fetch(u, { headers: UA }); if (r.ok) return await r.json(); if (r.status === 404) return null } catch (e) { } await new Promise(r => setTimeout(r, 1500 * (k + 1))) } return null }

/* season S runs Nov (S−1) to mid-April S (college), Oct (S−1) to June S (NBA) */
const span = (lg, S) => lg === "c" ? [new Date(Date.UTC(S - 1, 10, 1)), new Date(Date.UTC(S, 3, 10))] : [new Date(Date.UTC(S - 1, 9, 15)), new Date(Date.UTC(S, 5, 25))];

export const nbaRefs = P => ({ v: P.v, cols: P.cols, at: P.at, g: { n: P.g.n } });
export async function buildBbRefs({ getPack, putPack, log = console.log, S, CAP = 2500 }) {
  let P = await getPack("p2000_cbb-refs").catch(() => null);
  if (!P || P.v !== 1) P = { v: 1, cols: BB_REF_COLS, g: { c: {}, n: {} }, days: { c: {}, n: {} }, none: { c: {}, n: {} } };
  const now = Date.now(); let read = 0, added = 0;
  /* (Dec 15) games kept under an official's other spelling (src/bbref.js refNm) */
  { const i = BB_REF_COLS.indexOf("refs") + 1; for (const lg of ["c", "n"]) for (const r of Object.values(P.g[lg])) { const a = r[i] || [], b = a.map(refNm); if (a.some((x, k) => x !== b[k])) { r[i] = b; added++ } } }
  /* once (Oct 21): reopen the first days of each NBA season so preseason games already kept get taken out */
  if (!P.pre1) { for (const y of [S - 1, S]) { const [a] = span("n", y); for (let k = 0; k < 6; k++) { const d = new Date(a); d.setUTCDate(d.getUTCDate() + k); delete P.days.n[ymd(d)] } } P.pre1 = 1 }
  for (const lg of ["c", "n"]) for (const y of [S - 1, S]) {
    const [a, b] = span(lg, y);
    for (let d = new Date(a); d <= b && d.getTime() < now - 864e5 * 0.5; d.setUTCDate(d.getUTCDate() + 1)) {
      const key = ymd(d); if (P.days[lg][key]) continue;   /* a day whose games are all read */
      if (read >= CAP) break;
      const sb = await j(`https://site.api.espn.com/apis/site/v2/sports/basketball/${LG[lg]}/scoreboard?dates=${key}${lg === "c" ? "&groups=50&limit=500" : ""}`); if (!sb) continue;
      /* regular season and playoffs only — preseason games are left out (Oct 21) */
      const pre = (sb.events || []).filter(e => (e.season || {}).type === 1); for (const e of pre) { if (P.g[lg][e.id]) { delete P.g[lg][e.id]; added++ } P.none[lg][e.id] = 1 }
      const ev = (sb.events || []).filter(e => ((e.status || {}).type || {}).state === "post" && (e.season || {}).type !== 1); let all = true;
      for (const e of ev) { if (P.g[lg][e.id] || P.none[lg][e.id]) continue; if (read >= CAP) { all = false; break }
        read++; const s = await j(`https://site.api.espn.com/apis/site/v2/sports/basketball/${LG[lg]}/summary?event=${e.id}`); if (!s) { all = false; continue }
        const row = bbRefRow(s); if (row) { P.g[lg][e.id] = [y, ...row]; added++ } else P.none[lg][e.id] = 1 }
      /* a past day is done once every final is read (today and yesterday stay open for late games) */
      if (all && d.getTime() < now - 2 * 864e5) P.days[lg][key] = 1;
    }
  }
  { const n = fillSpreads(P); if (n) { added += n; log(`refs: ${n} NBA games given the spread they were kept without`) } }
  P.cols = ["season", ...BB_REF_COLS]; P.at = Date.now();
  if (added || read) await putPack("p2000_cbb-refs", P);
  /* the NBA's games alone, for the NBA pages (Dec 24): 47 KB of the 335 */
  if (added || read || !(await getPack("p2000_cbb-refs-n").catch(() => 1))) await putPack("p2000_cbb-refs-n", nbaRefs(P));
  log(`refs: read ${read} summaries, ${added} games added · college ${Object.keys(P.g.c).length} · NBA ${Object.keys(P.g.n).length}`);
  return P;
}
