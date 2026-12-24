/* One college basketball man under two ids (Data Fixer, Dec 24). The source, and ESPN, gave some men a new id partway: Daniss Jenkins is one man at Pacific and another at Iona and St. John's, so his career was cut in two and he was a freshman twice.
   Ids stay as they are (old seasons' shots are filed under them). This says which ids are one man, for what's added up over a career: class year, career lines, records, the recruiting line, the draft pick.
   Proof, either one: A · the same name and the same hometown, seasons that never overlap, no more than three apart, heights within 3 inches, and not a guard and a center; B · the same name at the same school in seasons that follow straight on, heights within an inch, hometowns not at odds. */
const GC = (a, b) => /^(PG|SG|CG|G|GUARD)$/i.test(a || "") && /^(C|CENTER)$/i.test(b || "");
const near = (a, b, n) => !a || !b || Math.abs(a - b) <= n;
export const homeKey = h => { if (!h) return null; const c = String(h.city || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\bsaint\b/g, "st").replace(/[^a-z]/g, ""), s = String(h.state || h.country || "").toLowerCase().replace(/[^a-z]/g, ""); return c && s ? c + "|" + s : null };
/* May the job read every finished season's rosters once for the hometowns (19 calls, then one a year)? Yes since Dec 24, 11:03 am (the OG).
   Off, men are still joined at one school from one season to the next, and by hometown where a full rebuild has read the rosters anyway */
export const ASK_HOMES = true;
/* a season's rosters → {id: hometown}, added to what's there */
export const homesOf = (o, ro) => { for (const t of ro || []) for (const p of t.players || []) { const k = homeKey(p.hometown); if (k && p.id != null) o[p.id] = k } return o };
/* a Jr., II, III or IV in the name, wherever the source puts it ("Jr. Travis Thompson"). Two men can share a name and a hometown and differ only there: Ricky Council II (Providence, UMBC) and his brother
   Ricky Council IV (Wichita State, Arkansas). It can also be one man written two ways (Calvin Williams, Jr. one season and IV the next), so it only counts with more than five seasons played between the two.
   And before the extra Covid year nobody played six: Elon's Aaron Smith (a senior in 2013) isn't the St. Andrews one of 2014 and 2015, both of Raleigh */
export const suffix = nm => (String(nm || "").toLowerCase().replace(/[.,]/g, "").match(/^(jr|sr|ii|iii|iv) | (jr|sr|ii|iii|iv|v)$/) || []).slice(1).find(Boolean) || "";
/* ALL: {season: rows}; home: {id: homeKey}; ht: {id: [inches]}. Returns {of: {id: [ids, first to last]}} for the men with more than one, and the pairs [id, next id, proof, the fewer games of the two] */
export function sameMen(ALL, { home = {}, ht = {}, normName }) {
  const M = {}, by = {}; for (const [y, rows] of Object.entries(ALL)) for (const r of rows || []) { if (!(r.min > 0) || !r.nm) continue; const m = M[r.id]; if (!m) { M[r.id] = { id: r.id, sx: suffix(r.nm), ys: new Set([+y]), y0: +y, y1: +y, g: r.g || 0, pos: r.pos, first: new Set([r.tm]), last: new Set([r.tm]) }; const n = normName(r.nm); if (n) (by[n] = by[n] || []).push(r.id); continue }
    m.g += r.g || 0; m.ys.add(+y); if (+y < m.y0) { m.y0 = +y; m.first = new Set() } if (+y > m.y1) { m.y1 = +y; m.last = new Set() } if (+y === m.y0) m.first.add(r.tm); if (+y === m.y1) m.last.add(r.tm) }
  const of = {}, pairs = []; for (const ids of Object.values(by)) { if (ids.length < 2) continue; const L = ids.map(i => M[i]).sort((a, b) => a.y0 - b.y0 || a.y1 - b.y1), H = i => (ht[i] || [])[0], next = {}, prev = {};
    for (const a of L) for (const b of L) { if (a === b || a.y1 >= b.y0 || GC(a.pos, b.pos) || GC(b.pos, a.pos) || (a.sx && b.sx && a.sx !== b.sx && a.ys.size + b.ys.size > 5) || (b.y1 <= 2020 && a.ys.size + b.ys.size > 5)) continue; const gap = b.y0 - a.y1, ha = home[a.id], hb = home[b.id], A = ha && hb && ha === hb && gap <= 3 && near(H(a.id), H(b.id), 3), B = gap === 1 && !(ha && hb && ha !== hb) && [...a.last].some(t => b.first.has(t)) && near(H(a.id), H(b.id), 1); if (A || B) { (next[a.id] = next[a.id] || []).push([b.id, A ? "home" : "school"]); (prev[b.id] = prev[b.id] || []).push(a.id) } }
    /* only a clean chain: one man after, one man before (two of a name after him, and nobody can say which) */
    for (const a of L) { if (prev[a.id] && prev[a.id].length === 1 && (next[prev[a.id][0]] || []).length === 1) continue; const chain = [a.id]; let c = a.id; for (; ;) { const n = next[c]; if (!n || n.length !== 1 || prev[n[0][0]].length !== 1) break; pairs.push([c, n[0][0], n[0][1], Math.min(M[c].g, M[n[0][0]].g)]); c = n[0][0]; chain.push(c) }
      if (chain.length > 1 && M[c].y1 - M[a.id].y0 < 9) for (const i of chain) of[i] = chain } }
  return { of, pairs: pairs.filter(p => of[p[0]]) } }
