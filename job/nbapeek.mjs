/* (Dec 5) a look at the NBA history pack's shape before the Data Busters test on rookies drafted by contenders. Read-only; nothing is written. */
import { configure, getPack } from "./cbb.mjs";
const show = v => { try { return String(JSON.stringify(v)).slice(0, 700) } catch (e) { return String(e) } };
export async function run({ site, token }) {
  configure({ site, token: process.env.JOB_TOKEN || token, mode: "cbb" });
  const out = { ok: true };
  for (const n of ["p2000_cbb-nbahist", "p2000_cbb-draft", "p2000_cbb-nbadraft"]) {
    const H = await getPack(n).catch(e => ({ err: e.message }));
    if (!H || typeof H !== "object") { out[n] = "none"; continue }
    const top = Object.keys(H); out[n] = { top: top.slice(0, 20), peek: Object.fromEntries(top.slice(0, 8).map(k => { const v = H[k]; const ks = v && typeof v === "object" ? Object.keys(v) : null;
      return [k, ks ? { n: ks.length, keys: ks.slice(0, 5), first: show(v[ks[0]]) } : show(v)] })) };
  }
  return out;
}
