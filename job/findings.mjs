/* Findings packs (Nov 1, 2026 — the owner, 10:03 am: the college and basketball findings "are good to go", Lab first). Uploads what
   docs/research/patternhunt3/findings.py (job/study3/findings.py) built on the runner from the study archive:
     p2026_cfb-findings  { cfbfind: { … } }   p2026_cbb-findings  { cbbfind: { … } }
   Signed-in readable like any pack (no _study- in the name). Finished numbers only. Schema: docs/HOW-THIS-SITE-WORKS.md, "Findings packs".
   Run by the Study job's "focus:findings" steps; DRY=1 ("dry" in the batches box) lists names, sizes and tag counts and writes nothing.
   A pack whose build had section errors is held back when the copy on the site has fewer errors (nothing good is replaced by less).
   usage: node job/findings.mjs <dir with the built .json files> */
import { colTags, tagDays, etDay } from "./tagdays.mjs";
import { readFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { guardWrites } from "./impossible.mjs";

export function summary(name, j) {
  const k = Object.keys(j)[0], P = j[k] || {}, out = [];
  const add = (lab, c) => { if (c) out.push(`${lab} ${Object.entries(c).map(([a, b]) => `${a} ${b}`).join(" ")}`) };
  for (const [t, x] of Object.entries(P.defense || {})) add(t + (x.family && x.family.passes ? "" : " (family fails)"), x.counts);
  for (const [t, x] of Object.entries(P.coach_style || {})) add(t + (x.family && x.family.passes ? "" : " (family fails)"), x.counts);
  for (const t of ["recruit_hits", "transfers", "draft_flags", "home_court", "coach_development", "coach_retention", "coach_beyond_talent", "late_risers"]) if (P[t]) add(t, P[t].counts);
  for (const t of ["home_underdog"]) if (P[t]) out.push(`${t} passes ${P[t].passes}`);
  if (P.home_field && P.home_field.both_ranked) out.push(`both_ranked passes ${P.home_field.both_ranked.passes}`);
  return { key: k, errors: P.errors || [], lines: out };
}

/* every tag the site would show, by name (Dec 22: the counts alone can't be checked): team tags for the pack's latest season, and every coach, player or class marked "shows"
   → { "defense.wr_killer|Syracuse": "tag -21.4" } */
export function tagsOf(P) {
  const out = {}, val = x => typeof x === "number" ? String(Math.round(x * 100) / 100) : "";
  const walk = (o, path) => { if (!o || typeof o !== "object") return;
    const c = Array.isArray(o.cols) ? o.cols : null, si = c ? c.indexOf("shows") : -1;
    if (si >= 0) for (const k in o) { const v = o[k]; if (k === "cols" || !v || typeof v !== "object") continue;
      if (Array.isArray(v) && Array.isArray(v[0])) { for (const r of v) if (r[si] === true) out[`${path}|${r[0]}${c[1] === "team" ? " (" + r[1] + ")" : ""}`] = "shows"; continue }
      const T = Object.entries(v).filter(([, R]) => Array.isArray(R) && Array.isArray(R[0]) && R[0].length === c.length); if (!T.length) continue;
      const yi = c.indexOf("season"), sd = c.indexOf("side"), vi = c.indexOf("value"), last = Math.max(...T.flatMap(([, R]) => R.map(r => r[yi] || 0)));
      for (const [t, R] of T) for (const r of R) if (r[si] === true && r[yi] === last) out[`${path}|${t}`] = `${sd >= 0 ? r[sd] === 1 ? "tag " : "other end " : ""}${val(r[vi])}` }
    for (const k in o) { const v = o[k]; if (!v || typeof v !== "object" || k === "cols" || k === "counts" || k === "family") continue;
      if (!Array.isArray(v) && v.shows === true) out[`${path}|${k}`] = val(v.v ?? v.est) || "shows"; else if (!Array.isArray(v)) walk(v, path ? path + "." + k : k) } };
  walk(P, ""); return out;
}
/* old and new side by side: which tags leave, which arrive, which stay, a line for each kind of tag */
export function tagDiff(A, B) {
  const a = tagsOf(A || {}), b = tagsOf(B || {}), fam = {}, side = v => /^other end/.test(v) ? "other end" : "tag";
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const [f, n] = k.split("|"), F = fam[f] = fam[f] || { gone: [], new: [], same: [] };
    if (!(k in b)) F.gone.push(`${n} (${a[k]})`); else if (!(k in a)) F.new.push(`${n} (${b[k]})`); else if (side(a[k]) !== side(b[k])) { F.gone.push(`${n} (${a[k]})`); F.new.push(`${n} (${b[k]})`) } else F.same.push(`${n} (${a[k]} → ${b[k]})`) }
  return Object.entries(fam).sort().map(([f, F]) => ({ f, ...F }));
}

async function main() {
  guardWrites();   /* BB-4 (Dec 22): no pack with an impossible number goes out, whichever file sends it (job/impossible.mjs) */
  const dir = process.argv[2], SITE = (process.env.SITE_URL || "").replace(/\/+$/, ""), JOB = process.env.JOB_TOKEN || "", DRY = process.env.DRY === "1";
  if (!SITE || !JOB) throw new Error("SITE_URL and JOB_TOKEN are required");
  const files = readdirSync(dir).filter(f => /^p\d{4}_[a-z0-9-]+\.json$/.test(f));
  const sess = await (await fetch(SITE + "/api/job/session", { method: "POST", headers: { Authorization: "Bearer " + JOB, "Content-Type": "application/json" }, body: JSON.stringify({ who: "probe" }) })).json();
  const IX = {};
  for (const f of files) {
    const name = f.replace(/\.json$/, ""), txt = readFileSync(`${dir}/${f}`, "utf8"), j = JSON.parse(txt), s = summary(name, j), gz = gzipSync(Buffer.from(txt));
    let hold = "";
    if (s.errors.length) { try { const r = await fetch(`${SITE}/api/pack/${name}`, { headers: { Authorization: "Bearer " + sess.token } });
      if (r.ok) { const old = await r.json(), oe = ((old[s.key] || {}).errors || []).length; if (oe < s.errors.length) hold = `held back: ${s.errors.length} section errors vs ${oe} in the copy on the site` } } catch (e) { } }
    const head = `${name} · ${(txt.length / 1e3).toFixed(0)} KB (${(gz.length / 1e3).toFixed(0)} KB gzipped)${s.errors.length ? ` · errors: ${s.errors.join("; ")}` : ""}${hold ? " · " + hold : ""}${DRY ? " · dry run, not written" : ""}`;
    console.log(`::${s.errors.length ? "warning" : "notice"} title=findings ${name}::${(head + " ‖ " + s.lines.join(" ‖ ")).slice(0, 4000)}`);
    try { const r = await fetch(`${SITE}/api/pack/${name}`, { headers: { Authorization: "Bearer " + sess.token } }), old = r.ok ? await r.json() : null;
      if (old) { const D = tagDiff(old[s.key], j[s.key]); console.log(`findings ${name}: tags by name against the site's copy (built ${new Date((old[s.key] || {}).built || 0).toISOString().slice(0, 16)})`);
        for (const F of D) { console.log(`findings ${name} ${F.f}: ${F.gone.length} leave, ${F.new.length} arrive, ${F.same.length} stay`); for (const k of ["gone", "new", "same"]) for (let i = 0; i < F[k].length; i += 30) console.log(`   ${k}: ${F[k].slice(i, i + 30).join(" · ")}`) } }
      else console.log(`findings ${name}: no copy on the site to compare with (${r.status})`) } catch (e) { console.log(`findings ${name}: names not compared (${e.message})`) }
    if (DRY || hold) continue;
    const r = await fetch(`${SITE}/api/pack/${name}`, { method: "PUT", body: gz, headers: { Authorization: "Bearer " + JOB, "x-encoding": "gzip", "Content-Type": "application/json" } });
    if (!r.ok) throw new Error(`PUT ${name} → ${r.status} ${(await r.text()).slice(0, 200)}`);
    const w = await r.json(); IX[name] = { sha: w.sha, bytes: w.bytes, at: Date.now() };
    /* DC-2 (Dec 23): the day each college defense tag starts, saved from now on (job/tagdays.mjs) */
    const cy = /^p(\d{4})_cfb-findings$/.exec(name); if (cy) try { const tn = `p${cy[1]}_cfb-tagdays`, o = await fetch(`${SITE}/api/pack/${tn}`, { headers: { Authorization: "Bearer " + sess.token } }); if (!o.ok && o.status !== 404) throw new Error("last file " + o.status);
      const R = tagDays(o.ok ? await o.json() : null, colTags(j[s.key], +cy[1]), etDay()); if (!R) throw new Error("no tags in this run");
      const q = await fetch(`${SITE}/api/pack/${tn}`, { method: "PUT", body: gzipSync(Buffer.from(JSON.stringify(R.pack))), headers: { Authorization: "Bearer " + JOB, "x-encoding": "gzip", "Content-Type": "application/json" } }); if (!q.ok) throw new Error("PUT " + q.status);
      const x = await q.json(); IX[tn] = { sha: x.sha, bytes: x.bytes, at: Date.now() }; console.log(`findings: college tag days: ${R.log.kept} still on · started ${R.log.on.length} · ended ${R.log.off.length}`) } catch (e) { console.log(`findings: college tag days not saved: ${e.message}`) }
  }
  /* the pack index once, at the end (back-to-back index writes drop entries — job/cfbpunt.mjs) */
  if (Object.keys(IX).length) { const r = await fetch(`${SITE}/api/pack-index`, { method: "PUT", body: JSON.stringify(IX), headers: { Authorization: "Bearer " + JOB, "Content-Type": "application/json" } });
    console.log(`findings: pack index ${r.ok ? "updated" : "NOT updated " + r.status} for ${Object.keys(IX).join(", ")}`) }
}
if (process.argv[1] && process.argv[1].endsWith("findings.mjs")) main().catch(e => { console.log(`::warning title=findings failed::${String(e && e.message || e).slice(0, 2000)}`); process.exit(1) });
