/* Big files packed (Dec 27, the Speed Audit; the owner, 10:00 am, on lighter files: "yes"). College football's coaches file writes every game twice, once for each coach, and every draft pick once for each
   coach who had him: 948 KB of the first college page, brotli and all. Packed, a game and a pick are in it once, in columns; the page puts the same file back together as it reads it (pzCo, the same text in
   public/index.html: tests/run.mjs holds the two together). job/squeezedata.mjs makes the packed copy and stores it only if it unpacks to the original's own text, letter for letter; src/api/tight.js hands it out
   only while it is marked with the fingerprint of the file as it is now. No page, number or original changes. */
const col = a => { if (!a.some(v => typeof v === "string")) return a; const m = new Map(), d = []; return { d, i: a.map(v => { if (!m.has(v)) { m.set(v, d.length); d.push(v) } return m.get(v) }) } };
const rows = L => { const w = L.length ? L[0].length : 0; if (L.some(r => r.length !== w)) throw new Error("rows of two lengths"); return Array.from({ length: w }, (_, i) => col(L.map(r => r[i]))) };
const neg = v => v == null ? v : 0 - v;
/* a game's line: [season, week, bowl, opponent, home/away, points, theirs, their conference, conference game, their rank, ours, spread, lead after three, most ahead, most behind, us, their level, id, home side] */
export function packCo(file) {
  const co = file.co, C = co.coaches, G = new Map(), T = [], ti = new Map(), tn = t => { if (!ti.has(t)) { ti.set(t, T.length); T.push(t) } return ti.get(t) }, next = new Map(), wait = new Map();
  for (const c of C) { if (Object.keys(c).join() !== "k,n,hire,s,G,P") throw new Error("a coach with other fields"); c.G.forEach((g, i) => { if (g.length !== 19 || !Number.isInteger(g[17]) || (g[18] !== 0 && g[18] !== 1)) throw new Error("a game of another shape"); let e = G.get(g[17]); if (!e) { G.set(g[17], e = {}); next.set(g[17], []); wait.set(g[17], 0) } if (e[g[18]]) throw new Error("one side of a game twice"); e[g[18]] = g; if (i) { next.get(c.G[i - 1][17]).push(g[17]); wait.set(g[17], wait.get(g[17]) + 1) } }) }
  /* one order for all of them, in which every coach's own order holds: by season, week and id where it's free */
  const key = id => { const g = G.get(id)[1] || G.get(id)[0]; return g[0] * 1e13 + g[1] * 1e10 + id }, h = [], up = v => { let i = h.push(v) - 1; while (i) { const p = i - 1 >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p } }, pop = () => { const r = h[0], l = h.pop(); if (h.length) { h[0] = l; for (let i = 0; ;) { let c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && h[c + 1][0] < h[c][0]) c++; if (h[i][0] <= h[c][0]) break; [h[c], h[i]] = [h[i], h[c]]; i = c } } return r[1] };
  for (const [id, n] of wait) if (!n) up([key(id), id]); const O = []; while (h.length) { const id = pop(); O.push(id); for (const n of next.get(id)) { wait.set(n, wait.get(n) - 1); if (!wait.get(n)) up([key(n), n]) } } if (O.length !== G.size) throw new Error("the games have no one order");
  const cf = new Map(), at = new Map(), n = {}; for (const c of C) for (const g of c.G) { const k = tn(g[3]) + "|" + g[0]; if (cf.has(k) && cf.get(k) !== g[7]) throw new Error("two conferences in a season"); cf.set(k, g[7]) }
  const A = O.map(id => { const e = G.get(id), a = e[0], x = e[1] || [a[0], a[1], a[2], a[15], neg(a[4]), a[6], a[5], 0, a[8], a[10], a[9], neg(a[11]), neg(a[12]), neg(a[14]), neg(a[13]), a[3]]; for (const s of [1, 0]) if (e[s]) { const t = e[s][15]; at.set(t + "|" + id, n[t] = (n[t] === undefined ? -1 : n[t]) + 1) }
    return [x[0], x[1], x[2], tn(x[15]), tn(x[3]), x[4], x[5], x[6], x[8], x[9], x[10], x[11], x[12], x[13], x[14], id, (e[1] ? 1 : 0) + (a ? 2 : 0), e[1] ? e[1][16] : null, a ? a[16] : null] });
  const g = rows(A); g[15] = g[15].map((v, i, a) => i ? v - a[i - 1] : v);
  const m = C.map(c => { const o = []; for (const q of c.G) { const t = tn(q[15]), p = at.get(q[15] + "|" + q[17]), k = o.length - 3; if (k >= 0 && o[k] === t && o[k + 1] + o[k + 2] === p) o[k + 2]++; else o.push(t, p, 1) } return o });
  /* a pick once; what a coach's own line of him says otherwise, beside it */
  const P = C.flatMap(c => c.P), D = [], di = new Map(), ov = new Set(); const pi = P.map(p => { const k = p[0] + "|" + p[2]; if (!di.has(k)) { di.set(k, D.length); D.push(p) } const q = D[di.get(k)]; if (p.length !== q.length) throw new Error("a pick of another shape"); p.forEach((v, i) => { if (v !== q[i]) { if (v && typeof v === "object") throw new Error("a pick of another shape"); ov.add(i) } }); return di.get(k) }), V = [...ov].sort((a, b) => a - b);
  const F = [...cf].map(([k, v]) => [...k.split("|").map(Number), v]);
  return { ...file, co: { ...co, coaches: 0 }, z: { v: 1, T, f: rows(F), g, m, c: [col(C.map(c => c.k)), col(C.map(c => c.n)), col(C.map(c => c.hire))], sn: C.map(c => c.s.length), s: rows(C.flatMap(c => c.s)), pn: C.map(c => c.P.length), p: rows(D), pi, V, pv: V.map(i => col(P.map(p => p[i]))) } } }
/* the teams' file in two: 1, everything but the names (schools, styles, drives, report cards), which is all that most pages read; 2, the names: every recruiting class since 2012 and every man in the portal
   since 2021, in columns, a portal man who is in a class by his place there */
export const packTm = file => { const t = file.tm; if (!t.rec || !t.portal || !t.teams) throw new Error("the teams' file has another shape"); return { ...file, tm: { ...t, rec: 0, portal: 0 }, z: { v: 1 } } };
export function packTmN(file) { const { rec, portal } = file.tm, H = [], R = [], P = [], at = new Map(), y = Object.keys(rec), n = y.map(k => Object.keys(rec[k]).length);
  for (const k of y) for (const s in rec[k]) { const q = rec[k][s]; if (q.length !== 3) throw new Error("a class of another shape"); H.push([s, q[0], q[1], q[2].length]); for (const p of q[2]) { at.set(p[0], R.length); R.push(p) } }
  const py = Object.keys(portal), pn = py.map(k => portal[k].length); for (const k of py) for (const p of portal[k]) P.push(p);
  return { z: { v: 1, y, n, h: rows(H), r: rows(R).map((c, i) => i ? c : R.map(p => p[0])), py, pn, p: rows(P).map((c, i) => i ? c : P.map(p => at.has(p[0]) ? at.get(p[0]) : p[0])) } } }
/* college basketball's game logs (p<S>_cbb-logs): a man's row starts with his game, its date, his team, the opponent and home or away, which his team's own row has; his points, game score and net rating follow from the
   rest. Packed: which of his team's games it was, and the other columns; a row where one of the three doesn't follow keeps its own */
const LOG_COLS = "gid,date,team,opp,ha,start,min,pts,reb,orb,ast,stl,blk,tov,pf,fgm,fga,tpm,tpa,ftm,fta,gameScore,ortg,usg,drtg,net";
export function packLogs(file) {
  if (!file.cols || String(file.cols.player) !== LOG_COLS || !file.players || !file.teams) throw new Error("the logs have another shape"); const at = new Map(); for (const t in file.teams) file.teams[t].forEach((r, i) => at.set(t + "|" + r[0], [i, r]));
  const p = Object.keys(file.players), n = p.map(k => file.players[k].length), t = [], g = [], R = [], e = []; let last = -1, lt = null;
  for (const k of p) { last = -1; lt = null; for (const r of file.players[k]) { const q = at.get(r[2] + "|" + r[0]); if (r.length !== 26 || !q || q[1][1] !== r[1] || q[1][2] !== r[3] || q[1][3] !== r[4]) throw new Error("a row his team doesn't have"); t.push(r[2]); if (lt !== r[2]) last = -1; g.push(q[0] - last); last = q[0]; lt = r[2]; const d = logOwn(r); if (d[0] !== r[7] || d[1] !== r[21] || d[2] !== r[25]) e.push([R.length, r[7], r[21], r[25]]); R.push(r) } }
  return { ...file, players: 0, z: { v: 1, p, n, t: col(t), g, c: [5, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22, 23, 24].map(i => col(R.map(r => r[i]))), e } } }
/* college basketball's games in the officials' file, for a team's record against the spread: the score, the line and the teams, without the officials and the fouls. The part left out (packRefsB) is made only to
   prove that the two together are the file; it isn't stored */
const REF_A = ["season", "date", "home", "away", "hs", "as", "neutral", "total", "spread", "hId", "aId"];
export function packRefs(file) { const C = file.cols, k = REF_A.map(n => C.indexOf(n)), E = Object.entries(file.g.c); if (k.some(i => i < 0)) throw new Error("the officials' file has other columns"); if (E.some(([, r]) => r.length !== 14 && r.length !== 16)) throw new Error("a game of another shape");
  return { cols: C, z: { v: 1, id: E.map((e, i) => i ? +e[0] - +E[i - 1][0] : +e[0]), k, w: E.map(([, r]) => r.length), c: k.map(i => col(E.map(([, r]) => i < r.length ? r[i] : null))) } } }
const packRefsB = file => { const k = new Set(REF_A.map(n => file.cols.indexOf(n))); return { ...file, g: { ...file.g, c: Object.fromEntries(Object.entries(file.g.c).map(([id, r]) => [id, r.map((v, i) => k.has(i) ? 0 : v)])) } } };
const openRefs = (a, b) => { const A = pzRefs(a), k = new Set(REF_A.map(n => b.cols.indexOf(n))); for (const id in b.g.c) b.g.c[id] = b.g.c[id].map((v, i) => k.has(i) ? A.g.c[id][i] : v); if (Object.keys(A.g.c).join() !== Object.keys(b.g.c).join()) throw new Error("other games"); return b };
/*pz*/
/* the coaches' file put back together from its packed copy (job/packz.mjs has the same text): each game's two sides from the one line, each coach's own list by where his runs start. A file that isn't packed goes through as it is */
function pzCo(j){const Z=j&&j.z;if(!Z)return j;if(Z.v!==1)throw new Error("packed another way");const col=c=>Array.isArray(c)?c:c.i.map(i=>c.d[i]),neg=v=>v==null?v:0-v,T=Z.T,g=Z.g.map(col),f=Z.f.map(col),cf=new Map(),S=T.map(()=>[]);let id=0,a=0,b=0;
 for(let i=0;i<f[0].length;i++)cf.set(f[0][i]*1e4+f[1][i],f[2][i]);
 for(let i=0;i<g[0].length;i++){id+=g[15][i];const y=g[0][i],w=g[1][i],q=g[2][i],h=g[3][i],o=g[4][i],n=g[5][i],p=g[6][i],r=g[7][i],k=g[8][i],u=g[9][i],v=g[10][i],s=g[11][i],t=g[12][i],x=g[13][i],m=g[14][i],e=g[16][i];
  if(e&1)S[h].push([y,w,q,T[o],n,p,r,cf.get(o*1e4+y),k,u,v,s,t,x,m,T[h],g[17][i],id,1]);
  if(e&2)S[o].push([y,w,q,T[h],neg(n),r,p,cf.get(h*1e4+y),k,v,u,neg(s),neg(t),neg(m),neg(x),T[o],g[18][i],id,0])}
 const s=Z.s.map(col),d=Z.p.map(col),pv=Z.pv.map(col),K=Z.c.map(col);
 j.co.coaches=Z.m.map((m,i)=>{let G=[];for(let q=0;q<m.length;q+=3)G=G.concat(S[m[q]].slice(m[q+1],m[q+1]+m[q+2]));const L=[],P=[];
  for(const e=a+Z.sn[i];a<e;a++)L.push(s.map(c=>c[a]));for(const e=b+Z.pn[i];b<e;b++){const r=d.map(c=>c[Z.pi[b]]);Z.V.forEach((x,q)=>{r[x]=pv[q][b]});P.push(r)}
  return {k:K[0][i],n:K[1][i],hire:K[2][i],s:L,G,P}});delete j.z;return j}
/* the teams' file: the light part goes through (its classes and portal are 0 till they're asked for); pzTmN puts them on it, from the names' own part or from the whole file */
const pzTm=j=>{if(j&&j.z){if(j.z.v!==1)throw new Error("packed another way");delete j.z}return j};
function pzTmN(t,j){const Z=j&&j.z;if(!Z){if(j&&j.tm){t.rec=j.tm.rec;t.portal=j.tm.portal}return t}if(Z.v!==1)throw new Error("packed another way");
 const col=c=>Array.isArray(c)?c:c.i.map(i=>c.d[i]),h=Z.h.map(col),r=Z.r.map(col),p=Z.p.map(col),nm=r[0],R={},P={};let a=0,b=0,c=0;
 Z.y.forEach((y,i)=>{const o=R[y]={};for(const e=a+Z.n[i];a<e;a++){const L=[];for(const f=b+h[3][a];b<f;b++)L.push(r.map(q=>q[b]));o[h[0][a]]=[h[1][a],h[2][a],L]}});
 Z.py.forEach((y,i)=>{const L=P[y]=[];for(const e=c+Z.pn[i];c<e;c++)L.push(p.map((q,k)=>k||typeof q[c]==="string"?q[c]:nm[q[c]]))});
 t.rec=R;t.portal=P;return t}
/*zp*/
/*lz*/
/* the game logs opened from their packed copy (job/packz.mjs has the same text): a man's points, game score and net rating from his row, the game itself from his team's */
const logOwn=r=>{const o=v=>Math.round(v*10)/10,p=2*r[15]+r[17]+r[19];return [p,o(p+.4*r[15]-.7*r[16]-.4*(r[20]-r[19])+.7*r[9]+.3*(r[8]-r[9])+r[11]+.7*r[10]+.7*r[12]-.4*r[14]-r[13]),r[22]==null||r[24]==null?null:o(r[22]-r[24])]};
function pzLogs(j){const Z=j&&j.z;if(!Z)return j;if(Z.v!==1)throw new Error("packed another way");const col=c=>Array.isArray(c)?c:c.i.map(i=>c.d[i]),C=Z.c.map(col),T=col(Z.t),P={},E=new Map(Z.e.map(x=>[x[0],x]));let a=0;
 Z.p.forEach((k,i)=>{const L=P[k]=[];let l=-1,lt=null;for(const e=a+Z.n[i];a<e;a++){const t=T[a];if(t!==lt)l=-1;l+=Z.g[a];lt=t;const g=j.teams[t][l],r=[g[0],g[1],t,g[2],g[3],C[0][a],C[1][a],0,C[2][a],C[3][a],C[4][a],C[5][a],C[6][a],C[7][a],C[8][a],C[9][a],C[10][a],C[11][a],C[12][a],C[13][a],C[14][a],0,C[15][a],C[16][a],C[17][a],0],x=E.get(a),d=x?x.slice(1):logOwn(r);r[7]=d[0];r[21]=d[1];r[25]=d[2];L.push(r)}});
 j.players=P;delete j.z;return j}
/*zl*/
/*rz*/
/* the officials' file, college's lines alone (job/packz.mjs has the same text): rows as in the file, with the officials and the fouls left empty */
function pzRefs(j){const Z=j&&j.z;if(!Z)return j;if(Z.v!==1)throw new Error("packed another way");const C=Z.c.map(c=>Array.isArray(c)?c:c.i.map(i=>c.d[i])),g={};let id=0;
 Z.id.forEach((d,n)=>{id+=d;const r=Array(Z.w[n]).fill(null);Z.k.forEach((i,q)=>{if(i<r.length)r[i]=C[q][n]});g[id]=r});return {cols:j.cols,g:{c:g}}}
/*zr*/
export { pzCo, pzTm, pzTmN, pzLogs, pzRefs };
/* which files have a packed copy, how it's made, how it's opened, and how many of its parts are stored (all, if it doesn't say) */
export const PACKED = [[/^p\d{4}_coaches$/, [packCo], pzCo], [/^p\d{4}_cbb-logs$/, [packLogs], pzLogs], [/^p2000_cbb-refs$/, [packRefs, packRefsB], openRefs, 1], [/^p\d{4}_teams$/, [packTm, packTmN], (a, b) => { const j = pzTm(a); pzTmN(j.tm, b); return j }]];
export const packer = name => PACKED.find(([rx]) => rx.test(name)) || null;
/* one part of the packed copy's text (1 or 2), or an error: all its parts together have to unpack to the original's own text */
export function packText(name, text, part = 1) { const p = packer(name); if (!p || !p[1][part - 1]) throw new Error("no packed form"); const T = p[1].map(f => JSON.stringify(f(JSON.parse(text)))); if (JSON.stringify(p[2](...T.map(t => JSON.parse(t)))) !== text) throw new Error("didn't unpack to the same file"); return T[part - 1] }
