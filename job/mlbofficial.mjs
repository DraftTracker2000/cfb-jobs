/* The official numbers (Dec 22, 2026; docs/boards/baseball.md). Retrosheet's box scores carry its own corrected numbers; where they differ from the
   league's official record it says so in its discrepancy files (retrosheet.org/game.htm). job/mlb-official.json holds those differences, one line a
   player's season, made by tools/baseball/official.mjs. This puts them on the season rows and adds the careers up again.
   A line is "AB 446>445": ours, then the official one. It's used only while ours is still that number, so a game Retrosheet fixes later is never put
   right twice: it's left alone, counted and named. "SO ?>42": our box scores lack some of that season's games, and the official season total fills it.
   The plays (parks, hands, This day) stay as the games have them. Run after the self-checks, which hold the plays to the box scores. */
import { BAT, PIT } from "./mlbtables.mjs";
const PA = ["AB", "BB", "HBP", "SH", "SF"];

export function careersOf(rows, names) { const n = names.length, out = {};
  for (const [id, L] of Object.entries(rows)) { const s = Array(n).fill(0), g = new Set(); for (const r of L) { for (let i = 0; i < n; i++) s[i] += r[3 + i]; for (const x of String(r[r.length - 1]).split(" ").filter(Boolean)) g.add(x) }
    out[id] = [L[0][0], L[L.length - 1][0], ...s, [...g].join(" ")] } return out }

export function applyOfficial(packs, file, { log = () => {} } = {}) {
  const c = { rows: 0, cells: 0, filled: 0, moved: 0, noRow: 0, movedList: [], club: {} };
  for (const [side, name, cols] of [["b", "p2000_mlb-bat", BAT], ["p", "p2000_mlb-pit", PIT]]) { const T = packs[name], at = k => 3 + cols.indexOf(k);
    const ix = {}; for (const [id, L] of Object.entries(T.p)) for (const r of L) ix[`${id}|${r[0]}|${r[1]}`] = r;
    for (const [key, line] of Object.entries(file[side])) { const r = ix[key]; if (!r) { c.noRow++; continue } c.rows++;
      const gaps = new Set(String(r[r.length - 1]).split(" ").filter(Boolean)); let pa = 0;
      for (const cell of line.split(",")) { const [, k, a, z] = /^(\S+) (\?|-?\d+)>(\d+)$/.exec(cell) || []; if (!k || cols.indexOf(k) < 0) throw new Error(`mlb-official.json: ${key} "${cell}"`);
        const i = at(k), was = r[i];
        if (a === "?" ? !gaps.has(k) : (gaps.has(k) || was !== +a)) { c.moved++; if (c.movedList.length < 20) c.movedList.push(`${key} ${cell}, now ${gaps.has(k) ? "?" : was}`); continue }
        r[i] = +z; c.cells++; if (side === "b" && a !== "?") { const q = c.club[`${r[0]}|${r[1]}`] ??= {}; q[k] = (q[k] || 0) + +z - was } if (a === "?") { gaps.delete(k); c.filled++ }
        if (side === "b" && PA.includes(k)) pa += +z - was }
      if (side === "b") r[at("PA")] += pa; else if (!gaps.has("ER")) r[at("EROUTS")] = r[at("OUTS")];
      r[r.length - 1] = [...gaps].join(" ") }
    T.official = file.read }
  const C = packs["p2000_mlb-careers"]; C.b = careersOf(packs["p2000_mlb-bat"].p, BAT); C.p = careersOf(packs["p2000_mlb-pit"].p, PIT); C.official = file.read;
  if (c.moved) for (const x of c.movedList) log("official number not used, ours has changed: " + x);
  return c }

/* the clubs (Dec 26, 2026): a club's batting line is the men's own official differences added on (steals, walks, hits, the rest), its errors come from job/mlb-official-clubs.json. Run before the clubs' files
   are written, after teamCheck, which holds them to the box scores. Runs stay ours: the box scores' are the scoreboard's, and the men's differences made them worse (2,760 of 2,790 club seasons right, then 2,626);
   runs batted in have no second source here, so they stay too. Clubs exactly right against a second source: steals 2,152 → 2,730 of 2,790 · walks 2,212 → 2,496 · hits 2,478 → 2,720 · doubles 2,397 → 2,735 ·
   strikeouts 1,963 → 2,263 · errors 867 → 1,365 of 1,706. What opponents did against a club, and its pitching, stay the box scores'. From 1989 on there are no such files: Retrosheet's are the record's or next to it. */
export const CLUBK = ["AB", "H", "2B", "3B", "HR", "BB", "SO", "HBP", "SB", "CS"];
export function clubsOfficial(Y, TC, used, errs) { const c = { clubs: new Set(), cells: 0, errors: 0, moved: [] };   /* used: what applyOfficial really put on the men (its .club), so a difference it left alone is left alone here too */
  for (const [key, o] of Object.entries(used)) { const [y, t] = key.split("|"), q = Y[y]?.[t]; if (!q) continue; for (const k of CLUBK) if (o[k] && !q.gu.has(k)) { q.u[TC.indexOf(k)] += o[k]; c.cells++; c.clubs.add(y + t) } }
  const e = TC.indexOf("E"); for (const [key, line] of Object.entries(errs.e)) { const [y, t] = key.split("|"), q = Y[y]?.[t], [a, z] = line.split(">").map(Number); if (!q || q.gu.has("E")) continue; if (q.u[e] !== a) { c.moved.push(`${key} ${line}, now ${q.u[e]}`); continue } q.u[e] = z; c.errors++; c.clubs.add(y + t) }
  c.clubs = c.clubs.size; return c }
