/* The big data files squeezed tight (Dec 23, src/api/tight.js). Reads each file the site already has, squeezes it with brotli 11, unpacks it again to be sure it is the same, and
   stores it beside the original. Only files over 100 KB that members' pages read, and only the ones whose tight copy is missing or belongs to an older build. No calls to any
   data feed; no original is changed. Stops by itself after MINUTES and goes on from there next time.
   Env: JOB_TOKEN · SITE_URL · DRY=1 (count only, store nothing) · MINUTES (40) · ONLY part of a name · published by tools/sync-jobs.mjs, run by squeeze-data.yml */
import zlib from "node:zlib"; import os from "node:os"; import { Worker, isMainThread, parentPort } from "node:worker_threads"; import { appendFileSync } from "node:fs"; import { packer, packText } from "./packz.mjs";
const C = zlib.constants;
export const squeeze = raw => { const b = zlib.brotliCompressSync(raw, { params: { [C.BROTLI_PARAM_QUALITY]: 11, [C.BROTLI_PARAM_LGWIN]: 24, [C.BROTLI_PARAM_MODE]: C.BROTLI_MODE_TEXT, [C.BROTLI_PARAM_SIZE_HINT]: raw.length } }); if (!zlib.brotliDecompressSync(b).equals(raw)) throw new Error("didn't unpack to the same file"); return b };
export const MIN = 100 * 1024;
/* members' files only: not the builders' own answers, the studies, the baseball builder or the model's weights */
export const wanted = name => !/_bc-|_study-|_mlb-|-model$|_pickmodel$/.test(name) && !/^model_/.test(name);
/* what is left to do, biggest first. packs: the pack index · files: the shared data's list · have: the tight copies there are */
export function todo(packs, files, have) { const L = [];
  for (const [n, v] of Object.entries(packs || {})) if (v && v.sha && v.bytes >= MIN && wanted(n)) { L.push({ kind: "pack", name: n, sha: v.sha, bytes: v.bytes }); ((packer(n) || [])[1] || []).slice(0, (packer(n) || [])[3]).forEach((f, i) => L.push({ kind: i ? "z" + (i + 1) : "z", name: n, sha: v.sha, bytes: v.bytes })) }   /* z: the packed copy as well (job/packz.mjs, Dec 27) */
  for (const [n, v] of Object.entries(files || {})) if (v && v.sha && v.bytes >= MIN && wanted(n)) L.push({ kind: "snap", name: n, sha: v.sha, bytes: v.bytes });
  return { all: L, left: L.filter(x => (have[x.kind + ":" + x.name] || [])[0] !== x.sha).sort((a, b) => (b.kind === "snap") - (a.kind === "snap") || b.bytes - a.bytes) } }
if (!isMainThread) parentPort.on("message", ({ raw, z, part }) => { try { const b = squeeze(z ? Buffer.from(packText(z, Buffer.from(raw).toString("utf8"), part)) : Buffer.from(raw)); parentPort.postMessage({ b }) } catch (e) { parentPort.postMessage({ err: e.message }) } });
else if (process.env.SQUEEZE_RUN || /squeezedata\.mjs$/.test(process.argv[1] || "")) await run();
async function run() {
  const E = process.env, S = (E.SITE_URL || "https://mycfbbigboard.com").replace(/\/+$/, ""), DRY = E.DRY === "1", t0 = Date.now(), MAX = (+E.MINUTES || 40) * 6e4, mb = n => (n / 1048576).toFixed(1) + " MB", out = []; const say = s => { out.push(s); console.log(s) };
  const ask = async (m, p, tok, o = {}) => { let last; for (let i = 0; i < 3; i++) { if (i) await new Promise(r => setTimeout(r, 3000 * i)); try { const r = await fetch(S + p, { method: m, ...o, headers: { Authorization: "Bearer " + tok, ...(o.headers || {}) } }); if (r.ok) return r; last = new Error(`${m} ${p.replace(/\?.*/, "")} → ${r.status}`); if (r.status < 500 && r.status !== 429) break } catch (e) { last = e } } throw last };
  const ses = await (await ask("POST", "/api/job/session", E.JOB_TOKEN, { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ who: "probe" }) })).json(), tok = ses.token; if (!tok) throw new Error("no session");
  const packs = (await (await ask("GET", "/api/pack-index", tok)).json()).packs, meta = await (await ask("GET", "/api/snap-meta", tok)).json(), have = (await (await ask("GET", "/api/tight", E.JOB_TOKEN)).json()).files;
  let { all, left } = todo(packs, meta.files, have); if (E.ONLY) left = left.filter(x => x.name.includes(E.ONLY));
  const sum = L => L.reduce((t, x) => t + x.bytes, 0); say(`### The data files squeezed tight${DRY ? " (count only, nothing stored)" : ""}`); say(`${all.length} files over 100 KB, ${mb(sum(all))} · ${all.length - left.length} already have their tight copy · to do now: ${left.length} files, ${mb(sum(left))}`);
  if (DRY) { const G = {}; for (const x of left) { const k = x.kind === "snap" ? "saved data" : x.name.replace(/^p\d+_/, "").replace(/[-_]?\d+$/, ""); (G[k] ||= [0, 0])[0]++; G[k][1] += x.bytes } for (const [k, v] of Object.entries(G).sort((a, b) => b[1][1] - a[1][1]).slice(0, 25)) say(`- ${k}: ${v[0]}, ${mb(v[1])}`) }
  else { let was = 0, now = 0, done = 0, bad = 0, skip = 0; const Q = left.slice(), one = async w => { while (Q.length && Date.now() - t0 < MAX) { const x = Q.shift(); try {
        /* the original (gzip asked for by name), and the fingerprint that came with these very bytes: a build that lands in between can't be mismarked */
        const r = await ask("GET", x.kind !== "snap" ? "/api/pack/" + x.name : `/api/snap/${x.name}?v=${encodeURIComponent(meta.current)}`, tok, { headers: { "accept-encoding": "gzip" } }), of = (r.headers.get("etag") || "").replace(/^W\/|"/g, ""), raw = new Uint8Array(await r.arrayBuffer());
        const a = await new Promise((z, no) => { w.once("message", z); w.once("error", no); w.postMessage({ raw, z: x.kind[0] === "z" ? x.name : "", part: +x.kind.slice(1) || 1 }) }); if (a.err) throw new Error(a.err); if (!/^[0-9a-f]{16}$/.test(of)) throw new Error("no fingerprint"); if (a.b.length >= x.bytes) { skip++; continue }
        await ask("PUT", `/api/tight/${x.kind}/${x.name}?of=${of}`, E.JOB_TOKEN, { body: a.b }); done++; was += x.bytes; now += a.b.length } catch (e) { bad++; console.log("  left as it is: " + (x.kind[0] === "z" ? "packed, " : "") + x.name + " · " + e.message) } } };
    const W = Array.from({ length: Math.max(1, Math.min(4, os.cpus().length)) }, () => new Worker(new URL(import.meta.url))); await Promise.all(W.map(one)); W.forEach(w => w.terminate());
    say(`squeezed ${done}: ${mb(was)} → ${mb(now)}${was ? ` (${Math.round(100 - 100 * now / was)}% less)` : ""} in ${Math.round((Date.now() - t0) / 60000)} min${skip ? ` · ${skip} no smaller, left out` : ""}${bad ? ` · ${bad} left as they are` : ""}${Q.length ? ` · ${Q.length} still to do, next time` : ""}`); if (bad > 10 && !done) process.exitCode = 1 }
  if (E.GITHUB_STEP_SUMMARY) appendFileSync(E.GITHUB_STEP_SUMMARY, out.join("\n\n") + "\n");
}
