/* Every FBS team's needs by position group (Dec 7 — the owner, 3:22 pm, on portal fits — "teams that need a portal player's spot" — "Yes, add it").
   The same rule as the Lab's "Next season's needs" on college team pages (public/index.html tmNeedsFill): each group's production this season,
   the share going out (a 5th season on any college roster = out of eligibility, a 4th counts half, the portal's outs for next season) against what
   the players coming back already produced; two or more transfers in lower the need a step. Offensive line: seniors and portal outs only.
   Data (CFBD through the site's proxy, one call each, shared): /roster for this season and the four before, /stats/player/season for four
   categories, /player/portal for next season. Output: pack p{season}_colneeds = { at, season, cols, t: { team: { QB: [need 0-2, share out, transfers in], … } } } */
import { gzipSync } from "node:zlib";
export const NEED_G = ["QB", "RB", "WR", "TE", "OL", "DL", "LB", "DB"];
export const grpOf = p => { p = String(p || "").toUpperCase(); return p === "QB" ? "QB" : /^(RB|FB|HB|TB)$/.test(p) ? "RB" : p === "WR" ? "WR" : p === "TE" ? "TE" : /^(OL|OT|OG|C|G|T|IOL)$/.test(p) ? "OL" : /^(DL|DT|DE|NT|EDGE)$/.test(p) ? "DL" : /^(LB|ILB|OLB|MLB)$/.test(p) ? "LB" : /^(DB|CB|S|FS|SS|SAF)$/.test(p) ? "DB" : null };
const nz = x => String(x || "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z]/g, "");
const prod = (g, s) => g === "QB" ? (s.passing_YDS || 0) + (s.rushing_YDS || 0) : g === "RB" ? (s.rushing_YDS || 0) + (s.receiving_YDS || 0) : g === "WR" || g === "TE" ? (s.receiving_YDS || 0) : g === "OL" ? 0 : (s.defensive_TOT || 0) + 2 * (s.defensive_TFL || 0) + 3 * (s.defensive_SACKS || 0) + 2 * (s.defensive_PD || 0) + 4 * (s.defensive_INT || 0);
/* the rule, for one team (rows of its own roster, stats and portal) — exported for the test */
export function needsOf({ R, ST, yrs, outN, inn }) {
  const G = {}; for (const g of NEED_G) G[g] = { tot: 0, out: 0, back: [], sen: 0, may: 0, port: 0, inN: inn.filter(r => grpOf(r.position) === g).length };
  const seen = new Set();
  for (const r of R) { const g = grpOf(r.position); if (!g) continue; seen.add(String(r.id)); const st = ST[r.id], v = st ? prod(g, st.s) : 0, nm = st ? st.n : `${r.firstName || ""} ${r.lastName || ""}`.trim();
    const port = outN.has(nz(nm)), ny = yrs(r.id), sen = ny >= 5, may = !sen && ny === 4, X = G[g]; X.tot += v;
    if (port || sen) { X.out += v; if (sen) X.sen++; if (port) X.port++ } else if (may) { X.out += v / 2; X.may++ } else if (v > 0) X.back.push(v) }
  for (const id in ST) { if (seen.has(String(id))) continue; const o = ST[id], g = grpOf(o.pos); if (!g) continue; const v = prod(g, o.s); G[g].tot += v; if (outN.has(nz(o.n))) { G[g].out += v; G[g].port++ } else if (v > 0) G[g].back.push(v) }
  const out = {};
  for (const g of NEED_G) { const X = G[g]; X.back.sort((a, b) => b - a); let n, L = 0;
    if (g === "OL") { const o = X.sen + X.port + X.may / 2; n = o >= 3 ? 2 : o >= 2 ? 1 : 0 } else { L = X.tot ? X.out / X.tot : 0; const r1 = X.tot && X.back[0] ? X.back[0] / X.tot : 0; n = L >= .6 || (L >= .4 && r1 < .2) ? 2 : L >= .25 ? 1 : 0 }
    if (X.inN >= 2 && n > 0) n--; out[g] = [n, Math.round(L * 100) / 100, X.inN] }
  return out;
}
export async function buildColNeeds({ cf, season: Y, log = console.log }) {
  const rost = []; for (let k = 0; k <= 4; k++) { const r = await cf(`/roster?year=${Y - k}`); if (!Array.isArray(r) || r.length < 300) throw new Error(`roster ${Y - k} short`); rost.push(r) }
  const past = rost.slice(1).map(L => new Set(L.map(r => String(r.id)))), yrs = id => 1 + past.filter(S => S.has(String(id))).length;
  const ST = {}, CONF = {}; for (const c of ["passing", "rushing", "receiving", "defensive"]) { const rows = await cf(`/stats/player/season?year=${Y}&seasonType=regular&category=${c}`) || [];
    for (const r of rows) { if (r.playerId == null) continue; const t = r.team; if (r.conference) CONF[t] = r.conference; const T = ST[t] = ST[t] || {}; const o = T[r.playerId] = T[r.playerId] || { n: r.player, pos: r.position, s: {} }; o.s[r.category + "_" + r.statType] = +r.stat || 0 } }
  const P = await cf(`/player/portal?year=${Y + 1}`) || [], pin = {}, pout = {};
  for (const r of P) { const nm = `${r.firstName || ""} ${r.lastName || ""}`.trim(); if (r.origin && (r.destination || !/withdr/i.test(r.eligibility || ""))) (pout[r.origin] = pout[r.origin] || new Set()).add(nz(nm)); if (r.destination) (pin[r.destination] = pin[r.destination] || []).push(r) }
  const byT = {}; for (const r of rost[0]) (byT[r.team] = byT[r.team] || []).push(r);
  const t = {}; for (const team of Object.keys(byT)) { if (byT[team].length < 40) continue; t[team] = needsOf({ R: byT[team], ST: ST[team] || {}, yrs, outN: pout[team] || new Set(), inn: pin[team] || [] }) }
  log(`college needs ${Y}: ${Object.keys(t).length} teams · high needs ${Object.values(t).reduce((a, x) => a + Object.values(x).filter(v => v[0] === 2).length, 0)} · portal ${P.length} rows`);
  return { at: Date.now(), season: Y, cols: ["need", "out", "in"], t, conf: CONF };
}
export async function uploadColNeeds({ api, season, data }) {
  const name = `p${season}_colneeds`, gz = gzipSync(Buffer.from(JSON.stringify(data)));
  const r = await api("PUT", `/api/pack/${name}`, { raw: true, body: gz, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
  await api("PUT", "/api/pack-index", { body: { [name]: { sha: r.sha, bytes: r.bytes, at: Date.now() } } });
  return { name, bytes: r.bytes };
}
