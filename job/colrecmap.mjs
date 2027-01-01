/* The college map's national view (Nov 24 — the owner, 9:25 pm: "yes a … heat map is the base view"): every high-school recruit who signed with a
   school, all schools, by hometown — from CollegeFootballData's recruiting lists (/recruiting/players?year=Y&classification=HighSchool), one call
   per class year through the proxy (past classes are kept by the proxy, so a re-run costs only the newest years).

   Only recruits with a school (committedTo) and a hometown we can place. Nothing else is read or changed.
   Where a town is (Dec 31): the site's own list first (/data/us-towns.json, as on the map), the feed's spot only when we don't list it. The feed has 94 towns in the wrong place
   (Winter Park, Fla., by Naples; Kearney, Mo., in Nebraska), 463 signees; a: the few that need his high school: three it has wrong outright, and two with a twin in the same state.
   From abroad (Jan 1): kept by country, the feed's codes turned into names (/data/recruit-abroad.json).
   Output: p2000_cfb-recmap = { v: 2, from, to, at, sch: [school…], pos: [position…], town: ["City|ST|Country"…],
     r: [[lon×100, lat×100, stars, class year, school index, position index, town index, name]] } — the map's own row shape is built from it
     on the page (name, class · stars, town, state, country, position), so towns, heat, states and the finder work as they do for one school. */

import { gzipSync } from "node:zlib";

/* an apostrophe the feed garbled ("Jesâ€™Ius Ragland") back to one */
export const recName = s => String(s || "").replace(/Ã¢â‚¬[˜™œËœ]*|â€[™˜]/g, "'");
/* the way the town list writes a name (nz in public/from.html, nzTown in src/api/birth.js) */
export const nzTown = s => String(s || "").toLowerCase().replace(/\bsaint\b/g, "st").replace(/\bst\./g, "st").replace(/\bfort\b/g, "ft").replace(/\bft\./g, "ft").replace(/\bmount\b/g, "mt").replace(/\bmt\./g, "mt").replace(/[^a-z]/g, "");
/* a recruit from outside the 50 states: [town, country], the same line as on the page (public/from.html, colFrom) */
export const colFrom = (A, T, city, st, co, hs) => { const home = !co || /^(usa|us|united states)$/i.test(co), k = st + "|" + nzTown(city) + "|", m = A.m[k + (hs || "")] || A.m[k]; if (home && T.st[st]) return [city, "USA"]; if (m) return m; const c = A.cc[co] || (home ? A.cs[st] || "" : co); return [A.no.includes(city) || nzTown(city) === nzTown(c) ? "" : city, c] };
export function spotOf(T, x) { const h = x.hometownInfo || {}, st = x.stateProvince || "", us = !x.country || /^(usa|us|united states)$/i.test(x.country), city = (us && T.a && T.a[[st, nzTown(x.city), x.school || ""].join("|")]) || x.city || "", t = us && T.c[st + "|" + nzTown(city)], lat = t ? t[0] / 100 : +h.latitude, lon = t ? t[1] / 100 : +h.longitude;
  return { city, lat, lon, ours: !!t, ok: isFinite(lat) && isFinite(lon) && !!(lat || lon) } }
export async function buildColRecMap({ site, token, from = 2002, to, log = console.log }) {
  const H = { headers: { Authorization: "Bearer " + token } };
  let calls = 0;
  const cf = async path => { for (let k = 0; k < 4; k++) { try { const r = await fetch(site + "/api/cfbd?path=" + encodeURIComponent(path), H); if (r.ok) { if (!r.headers.get("x-kept")) calls++; return r.json() }
    if (r.status === 429) await new Promise(r => setTimeout(r, 5000)) } catch (e) { } await new Promise(r => setTimeout(r, 1500)) } throw new Error("CFBD failed: " + path) };
  const sch = [], si = new Map(), pos = [], pi = new Map(), town = [], ti = new Map(), r = [], per = {};
  const ix = (L, M, v) => { if (!M.has(v)) { M.set(v, L.length); L.push(v) } return M.get(v) };
  let T = null; for (let k = 0; k < 4 && !T; k++) { T = await fetch(site + "/data/us-towns.json?at=" + Date.now()).then(r => r.ok ? r.json() : null).catch(() => null); if (!T) await new Promise(r => setTimeout(r, 2000)) } if (!T || !T.c || Object.keys(T.c).length < 30000) throw new Error("the town list didn't load");
  let A = null; for (let k = 0; k < 4 && !A; k++) { A = await fetch(site + "/data/recruit-abroad.json?at=" + Date.now()).then(r => r.ok ? r.json() : null).catch(() => null); if (!A) await new Promise(r => setTimeout(r, 2000)) } if (!A || !A.cc || !A.cs) throw new Error("the list of countries didn't load");
  let noLoc = 0, noSch = 0, ours = 0, abroad = 0;
  for (let y = from; y <= to; y++) {
    const L = await cf(`/recruiting/players?year=${y}&classification=HighSchool`); let n = 0;
    for (const x of L || []) { const t = x.committedTo, S = spotOf(T, x), { ours: own, ok } = S, [c1, co] = colFrom(A, T, x.city || "", x.stateProvince || "", x.country || "", x.school), far = co && co !== "USA", city = far ? c1 : S.city, lat = ok ? S.lat : 0, lon = ok ? S.lon : 0;
      if (!t) { noSch++; continue } if (!ok && !far) { noLoc++; continue } if (own) ours++; if (far) abroad++;   /* the feed has no spot for a man from abroad: 0, 0 here, and the page finds his town or his country itself (Jan 1: 400 were left out for it) */
      r.push([Math.round(lon * 100), Math.round(lat * 100), +x.stars || 0, y, ix(sch, si, t), ix(pos, pi, x.position || ""), ix(town, ti, [city, x.stateProvince || "", co || "USA"].join("|")), recName(x.name)]); n++ }
    per[y] = n; log(`recmap: ${y} · ${n} signees`) }
  log(`recmap: ${r.length} signees, ${sch.length} schools, ${from}–${to} · left out: ${noSch} with no school, ${noLoc} with no hometown coordinates · ${ours} placed by our own town list, ${abroad} from abroad · ${calls} CFBD calls`);
  return { d: { v: 2, from, to, at: Date.now(), sch, pos, town, r }, per, noSch, noLoc, abroad, calls };
}

export async function uploadColRecMap({ api, d }) {
  const gz = gzipSync(Buffer.from(JSON.stringify(d))), name = "p2000_cfb-recmap";
  const u = await api("PUT", `/api/pack/${name}`, { raw: true, body: gz, headers: { "x-encoding": "gzip", "Content-Type": "application/json" } });
  await api("PUT", "/api/pack-index", { body: { [name]: { sha: u.sha, bytes: u.bytes, at: Date.now() } } });
  return { bytes: gz.length };
}
