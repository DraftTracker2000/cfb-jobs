/* (Dec 5) a look at the NBA history pack's shape before the Data Busters test on rookies drafted by contenders. Read-only; nothing is written. */
import { configure, getPack } from "./cbb.mjs";
export async function run({ site, token }) {
  configure({ site, token: process.env.JOB_TOKEN || token, mode: "cbb" });
  const H = await getPack("p2000_cbb-nbahist").catch(e => ({ err: e.message }));
  if (!H || H.err) return { ok: false, err: H && H.err };
  const top = Object.keys(H), P = H.players || H.p || {}, ids = Object.keys(P), withDraft = ids.filter(i => P[i] && P[i].draft);
  const one = withDraft[0] ? P[withDraft[0]] : P[ids[0]];
  return { ok: true, top, sizes: Object.fromEntries(top.map(k => [k, H[k] && typeof H[k] === "object" ? Object.keys(H[k]).length : H[k]])), players: ids.length, withDraft: withDraft.length,
    sample: JSON.stringify(one).slice(0, 1500), draftYears: [...new Set(withDraft.map(i => P[i].draft[0]))].sort().join(","), otherKeys: top.filter(k => k !== "players").map(k => k + ":" + JSON.stringify(H[k]).slice(0, 300)) };
}
