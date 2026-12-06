/* Probe (Dec 6 — the owner, 5:30 pm: "i want all those" — the live drop-down's timeouts and drive in progress): what ESPN's NFL scoreboard
   and game summary send for a live game's timeouts and current drive. Read-only; nothing is written to the site. */
export async function run({ log }) {
  const B = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/";
  const sb = await fetch(B + "scoreboard").then(r => r.json());
  const ev = (sb.events || []).filter(e => e.status && e.status.type && e.status.type.state === "in"), g = ev[0];
  if (!g) return { ok: false, live: 0 };
  const c = g.competitions[0], j = await fetch(B + "summary?event=" + g.id).then(r => r.json()), cur = j.drives && j.drives.current;
  const cut = o => o ? Object.fromEntries(Object.entries(o).filter(([k, v]) => typeof v !== "object" || v === null)) : null;
  const hc = j.header && j.header.competitions && j.header.competitions[0];
  return { ok: true, live: ev.length, game: g.shortName, sbSit: cut(c.situation), sumSit: cut(j.situation), hdrSit: cut(hc && hc.situation),
    hdrComp: hc ? hc.competitors.map(x => ({ ab: x.team && x.team.abbreviation, keys: Object.keys(x).join(","), to: x.timeouts })) : null,
    curKeys: cur ? Object.keys(cur) : null,
    cur: cur ? { ...cut(cur), team: cur.team && cur.team.abbreviation, start: cut(cur.start), startYL: cur.start && cur.start.yardLine, timeElapsed: cut(cur.timeElapsed), nplays: (cur.plays || []).length } : null,
    sbComp: c.competitors.map(x => ({ ab: x.team.abbreviation, keys: Object.keys(x).join(",") })) };
}
