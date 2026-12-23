/* The NFL's better keys to the game, and top corners who are out, saved week by week (Dec 23, 2026).
   KEYS (the owner, 12:13 am Dec 23: "Find better keys first"). Four things a key can name, and only when this defense is clearly soft or clearly tough at it:
     stuff = backs' runs stopped for no gain · press = dropbacks where the quarterback is hit or sacked · short = yards a throw under 10 yards downfield · wr = yards a throw to receivers.
   Saved to p<Y>_nfl-keys before kickoff and never changed after it (rule 17); once a game is played its keys are marked with what happened. Regular season only is counted; playoff games carry po: 1.
   TOP CORNERS: p<Y>_nfl-topcb keeps, for each game, each defense's top two corners, whether each is out, and our number for the quarterback facing them.
   How a key is worked out isn't in this file (the owner, 1:11 am Dec 23: "Keep them private"): the job reads it from the site with its token, and without it nothing is saved. */
export const KINDS = ["stuff", "press", "short", "wr"];
/* what the site hands the job; throws unless it's all there */
export function keyRules(r) { const n = v => typeof v === "number" && isFinite(v), ok = r && r.k && KINDS.every(m => r.k[m] && ["sg", "K", "o", "d", "mu", "sd", "md"].every(f => n(r.k[m][f])) && r.k[m].sd > 0) && n(r.q) && n(r.cut) && r.cb && ["tk", "pd", "int", "min"].every(f => n(r.cb[f]));
  if (!ok) throw new Error("the private rules couldn't be read"); return r }
export const KEY_COLS = ["game_id", "week", "season_type", "posteam", "defteam", "play_type", "sack", "qb_hit", "qb_scramble", "air_yards", "yards_gained", "receiver_player_id", "rusher_player_id", "qb_spike", "qb_kneel"];
const NOW = { STL: "LA", SD: "LAC", OAK: "LV" }, tm = t => NOW[t] || t;
/* one play into { "game|offense": { g, w, o, d, x: { kind: [chances, sum] } } } */
export function keyAdd(A, o, POS) { if (o.season_type !== "REG" || !o.posteam || (o.play_type !== "pass" && o.play_type !== "run") || o.qb_spike === "1" || o.qb_kneel === "1") return;
  const k = o.game_id + "|" + o.posteam, g = A[k] = A[k] || { g: o.game_id, w: +o.week, o: tm(o.posteam), d: tm(o.defteam), x: {} }, ad = (m, v) => { const x = g.x[m] = g.x[m] || [0, 0]; x[0]++; x[1] += v }, y = +o.yards_gained || 0, sk = o.sack === "1";
  if (o.play_type === "pass" || o.qb_scramble === "1") { ad("press", sk || o.qb_hit === "1" ? 1 : 0); const ay = o.air_yards === "" || o.air_yards === "NA" || o.air_yards == null ? null : +o.air_yards;
    if (ay != null && !sk) { if (ay < 10) ad("short", y); if (POS[o.receiver_player_id] === "WR") ad("wr", y) } }
  else if (["RB", "FB", "HB"].includes(POS[o.rusher_player_id] || "RB")) ad("stuff", y <= 0 ? 1 : 0) }
/* a season's games (before week w, or all) added up: base = the league's rate, o / d = each team's [chances, sum] */
export function keySum(games, w = 99) { const S = { base: {}, o: {}, d: {} }, B = {}, add = (T, m, x) => { const a = T[m] = T[m] || [0, 0]; a[0] += x[0]; a[1] += x[1] };
  for (const g of games) { if (g.w >= w) continue; for (const m of KINDS) if (g.x[m]) { add(S.o[g.o] = S.o[g.o] || {}, m, g.x[m]); add(S.d[g.d] = S.d[g.d] || {}, m, g.x[m]); add(B, m, g.x[m]) } }
  for (const m in B) S.base[m] = B[m][1] / B[m][0]; return S }
const edge = (P, cur, last, t, side, m, b) => { const c = (cur[side][t] || {})[m] || [0, 0], l = (last[side][t] || {})[m] || [0, 0]; return ((c[1] - c[0] * b) + P.q * (l[1] - l[0] * b)) / (c[0] + P.q * l[0] + P.k[m].K) };
const r4 = v => v == null ? null : Math.round(v * 1e4) / 1e4, rate = x => x && x[0] ? x[1] / x[0] : null;
/* what the offense would do at it against an average defense, by the same rule. P = keyRules(…) everywhere below */
const usual = (P, cur, last, off, m) => last.base[m] + P.k[m].o * edge(P, cur, last, off, "o", m, last.base[m]);
/* one offense against one defense → its clear keys, none to two: [{ k, s: "soft" | "tough" (the defense), d: [its rate, rank with 1 the toughest, of], lg, o: the offense's rate, y: 1 when these are last season's rates }] */
export function keysOf(P, cur, last, off, def) { const W = P.k; const L = KINDS.filter(m => last.base[m] != null).map(m => ({ m, z: (W[m].sg * W[m].d * edge(P, cur, last, def, "d", m, last.base[m]) - W[m].mu) / W[m].sd })).sort((a, b) => a.z - b.z), out = [];
  const say = (m, s) => { const S = Object.keys(cur.d).length >= 32 && Math.min(...Object.values(cur.d).map(x => (x[m] || [0])[0])) >= 15 ? cur : last, all = Object.values(S.d).map(x => rate(x[m])).filter(v => v != null), v = rate((S.d[def] || {})[m]); if (v == null) return;
    const rk = 1 + all.filter(x => W[m].sg < 0 ? x > v : x < v).length; if (s === "soft" ? rk <= all.length * 2 / 3 : rk > all.length / 3) return;   /* the rank a member sees has to say the same thing: in the matching third */
    out.push({ k: m, s, d: [r4(v), rk, all.length], lg: r4(S.base[m]), o: r4(rate((S.o[off] || {})[m])), ...(S === last ? { y: 1 } : {}) }) };
  if (!L.length) return out; const hi = L[L.length - 1], lo = L[0]; if (hi.z > P.cut) say(hi.m, "soft"); if (lo.z < -P.cut) say(lo.m, "tough"); return out }
/* after the game: his offense's number at it that day, what it usually does, and whether it went the way the key says */
export function keyWent(P, key, cur, last, off, x) { const W = P.k; const v = rate(x && x[key.k]); if (v == null) return null; const u = usual(P, cur, last, off, key.k), r = W[key.k].sg * (v - u) - W[key.k].md; return { v: r4(v), u: r4(u), ok: (key.s === "soft" ? r > 0 : r < 0) ? 1 : 0 } }
/* "2026-12-27", "13:00" Eastern → ms */
export function koMs(d, t) { if (!d || !t) return null; const f = o => Date.parse(`${d}T${t}:00${o}`), a = f("-05:00"); if (!isFinite(a)) return null; const h = new Date(a).toLocaleTimeString("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit" }); return h === t.padStart(5, "0") ? a : f("-04:00") }
const DAY = 864e5;
/* the saved file and this run → the new one. SCH = [{ id, season, type, week, home, away, ko, done }]; games = this season's plays added up (keyAdd's values) */
export function keyPack(RU, prev, Y, games, last, SCH, now = Date.now()) { const P = { v: 1, s: Y, first: prev ? prev.first : now, at: now, kinds: KINDS, last, g: { ...((prev && prev.g) || {}) } }, log = { open: 0, keys: 0, graded: 0 }, by = {}; for (const g of games) by[g.g + "|" + g.o] = g;
  const need = SCH.filter(g => g.season === Y && g.type === "REG" && g.done && now - g.ko > 2 * DAY).map(g => g.id), have = new Set(games.map(g => g.g)), miss = need.filter(id => !have.has(id)); if (miss.length) throw new Error(`${miss.length} finished games aren't in the plays yet (${miss.slice(0, 3).join(", ")})`);
  for (const g of SCH) { if (g.season !== Y || !g.ko || g.type === "PRE") continue; const reg = g.type === "REG";
    if (g.ko > now && g.ko < now + 8 * DAY && !g.done) { const cur = keySum(games, reg ? g.week : 99), a = keysOf(RU, cur, last, g.away, g.home), h = keysOf(RU, cur, last, g.home, g.away); P.g[g.id] = { w: g.week, ko: g.ko, at: now, ...(reg ? {} : { po: 1 }), a, h }; log.open++; log.keys += a.length + h.length }
    else { const x = P.g[g.id]; if (!x || !g.done || !reg || x.r) continue; const A = by[g.id + "|" + g.away], H = by[g.id + "|" + g.home]; if (!A || !H) continue; const cur = keySum(games, g.week), f = (L, t, G) => L.map(k => ({ ...k, r: keyWent(RU, k, cur, last, t, G.x) }));
      P.g[g.id] = { ...x, a: f(x.a, g.away, A), h: f(x.h, g.home, H), r: 1 }; log.graded++ } }
  return { pack: P, log } }
/* each defense's top two corners from this season's earlier games, among those in enough of them. D = { gsis: [week, type, game, team, opp, solo, ast, tfl, sk, qbh, int, pd …] } */
export function topCorners(P, D, NAMES, t, w) { const c = P.cb; const gm = new Set(), C = []; for (const id in D) for (const r of D[id]) if (r[1] === "R" && r[3] === t && r[0] < w) gm.add(r[0]);
  for (const id in D) { const p = NAMES[id]; if (!p || !/^(CB|DB)$/.test(p[1] || "")) continue; const R = D[id].filter(r => r[1] === "R" && r[3] === t && r[0] < w && r[5] + r[6] + r[8] + r[9] + r[10] + r[11] > 0); if (R.length < Math.max(2, gm.size * c.min)) continue;
    C.push([id, p[0], R.reduce((a, r) => a + c.tk * (r[5] + r[6]) + c.pd * r[11] + c.int * r[10], 0) / R.length]) }
  return C.sort((a, b) => b[2] - a[2]).slice(0, 2) }
/* fin: 1 = that defense's report for the game had its Out / Doubtful / Questionable list by then; 0 = too early in the week to know.
   ST = { gsis: [week, "Out" …] } the injury report · RO = { gsis: [week, status, team] } the newest roster row · FP = our projections file */
export function cbPack(RU, prev, Y, D, NAMES, ST, RO, FP, SCH, FIN = new Set(), now = Date.now()) { const P = { v: 1, s: Y, first: prev ? prev.first : now, at: now, cols: { cb: ["gsis", "name", "out", "why"], qb: ["gsis", "name", "our number then", "before the books"] }, note: "the number just before kickoff is in p<Y>_nfl-fproj-wk<W>", g: { ...((prev && prev.g) || {}) } }, log = { games: 0, out: [] };
  for (const g of SCH) { if (g.season !== Y || g.type === "PRE" || !g.ko || g.done || g.ko <= now || g.ko > now + 8 * DAY) continue; const side = (def, off) => { const cb = topCorners(RU, D, NAMES, def, g.type === "REG" ? g.week : 99).map(([id, nm]) => { const s = ST[id], r = RO[id];
        const why = s && s[0] === g.week && /^(Out|Doubtful)$/.test(s[1] || "") ? s[1] : r && r[2] !== def ? "not on the team" : r && /^(RES|PUP|SUS|NWT|EXE|CUT|DEV)$/.test(r[1]) ? r[1] : null; if (why) log.out.push(`${def} ${nm} (${why})`); return [id, nm, why ? 1 : 0, why] });
      const q = FP && FP.week === g.week ? Object.entries(FP.p || {}).filter(([, r]) => r.ps === "QB" && r.tm === off && !r.o && r.p != null).sort((a, b) => b[1].p - a[1].p)[0] : null; return { cb, fin: FIN.has(g.week + "|" + def) ? 1 : 0, qb: q ? [q[0], q[1].nm, q[1].p, q[1].ow ?? null] : null } };
    P.g[g.id] = { w: g.week, ko: g.ko, at: now, home: side(g.home, g.away), away: side(g.away, g.home) }; log.games++ }
  return { pack: P, log } }
