/* A player's page opens one small file (Dec 23, 2026; docs/boards/baseball.md, "Still open" 7). The whole-league packs stay as they are: this only
   deals the same rows out again, man by man, into 48 even groups. By first letter was the plan, but Q would be 13 KB and M 495.
   p2000_mlb-m00 … m47  who he is, every season, postseason and career
   p2000_mlb-x00 … x47  his numbers against lefties and righties, opened only when they're asked for
   A page works out the group from the id with groupOf (copy it as it is). */
export const GROUPS = 48;
export const groupOf = id => { let h = 7; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 1000003; return String(h % GROUPS).padStart(2, "0") };
/* [field in a man's record, the pack it comes from, the part of that pack] */
const MAN = [["i", "people", "p"], ["b", "bat", "p"], ["p", "pit", "p"], ["cb", "careers", "b"], ["cp", "careers", "p"], ["pb", "post", "b"], ["pp", "post", "p"], ["h", "hands", "p"]];
const SPLIT = [["b", "bathand", "p"], ["p", "pithand", "p"]], P = "p2000_mlb-";

export function splitMen(packs) { const out = {}, T = packs[P + "people"], known = new Set(Object.keys(T.p)), left = {};
  const head = { v: 1, t: T.t, from: T.from, thru: T.thru, src: T.src, notice: T.notice, official: packs[P + "bat"].official };
  const deal = (k, F, extra) => { for (let g = 0; g < GROUPS; g++) out[P + k + String(g).padStart(2, "0")] = { ...head, ...extra, m: {} };
    for (const [f, n, part] of F) for (const [id, v] of Object.entries(packs[P + n][part])) { if (!known.has(id)) { left[n] = (left[n] || 0) + 1; continue } (out[P + k + groupOf(id)].m[id] ??= {})[f] = v } };
  deal("m", MAN, { c: { i: T.c, b: packs[P + "bat"].c, p: packs[P + "pit"].c, cb: packs[P + "careers"].cb, cp: packs[P + "careers"].cp } });
  deal("x", SPLIT, { c: packs[P + "bathand"].c, key: { b: packs[P + "bathand"].key, p: packs[P + "pithand"].key } });
  return { packs: out, left } }

/* read the groups back and hold every man's rows to the whole-league packs: returns what's off (nothing, or the job stops) */
export function checkMen(packs, men) { const off = []; let rows = 0;
  for (const [k, F] of [["m", MAN], ["x", SPLIT]]) { const seen = {}; for (const [f] of F) seen[f] = 0;
    for (const [id] of Object.entries(packs[P + "people"].p)) { const o = men[P + k + groupOf(id)].m[id] || {};
      for (const [f, n, part] of F) { const a = packs[P + n][part][id], b = o[f]; if (a === undefined && b === undefined) continue; seen[f]++; rows += Array.isArray(a) && Array.isArray(a[0]) ? a.length : 1;
        if (JSON.stringify(a) !== JSON.stringify(b)) off.push(`${id} ${n}`) } }
    const have = {}; for (const [n, o] of Object.entries(men)) if (n.startsWith(P + k)) for (const m of Object.values(o.m)) for (const f of Object.keys(m)) have[f] = (have[f] || 0) + 1;
    for (const [f, n] of F) if ((have[f] || 0) !== seen[f]) off.push(`${n}: ${have[f]} in the groups, ${seen[f]} looked up`) }
  return { off, rows } }
