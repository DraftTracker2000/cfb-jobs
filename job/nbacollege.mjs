/* Which college man an NBA man was (Dec 23, 2026, the Catch-All). ESPN's id settles it for most; the rest were joined by name alone, and eleven of them were another man's: a one-game player at
   Reinhardt was Jason Williams (Florida, the 7th pick of 1998), Apprentice School's was Jason Smith (Colorado State, the 20th of 2007). About 70 more had no college at all, because two men in the
   college data share the name (Tristan Thompson, Dion Waiters, Joe Harris). So: a short list by hand, then the school his own career record gives him, then the name alone as before. */

/* by hand, ESPN id → his school in our data, or [school, the name he played under there], or null when he has none there (he left before 2008, or never played Division I). Sources: ESPN's bios (espn.com/nba/player/bio), nba.com, the schools */
export const NBA_COLLEGE = {
  933: null,                    /* Jason Williams: Florida, before our data; was Reinhardt */
  3081: null,                   /* Mike Harris: Rice 2001–05; was Rhode Island */
  3243: null,                   /* Nick Young: USC 2004–07, the 16th pick of 2007; read Arkansas-Pine Bluff 2008 under his own number */
  3232: null,                   /* Jason Smith: Colorado State 2004–07; was Apprentice School */
  6534: null,                   /* Ivan Johnson: Cal State San Bernardino, not Division I; was Alabama State */
  6530: "Fresno State",         /* Greg Smith, 2009–11; the career record under his name is a 1968 pick's */
  2528096: "Lamar",             /* Mike James, 2008–12; the record under his name is an older Mike James's */
  4401416: ["Marquette", "Juan Anderson"],   /* Juan Toscano-Anderson, 2011–15: he played there as Juan Anderson */
  2198243: "Duquesne",          /* Aaron Jackson, 2005–09; was Westminster (MO) */
  2234666: "New Mexico State",  /* Jonathan Gibson, 2006–10; was Tabor */
  2325499: "NC State",          /* C.J. Williams, 2008–12; was Stephen F. Austin */
  4397126: "UCLA",              /* Moses Brown, 2018–19; read Northern Illinois 2022, another man under the same number */
  4433157: null,                /* Josh Hall: straight from Moravian Prep; was Wesley */
  5167876: null                 /* Tyler Smith: straight from high school ball; was Reinhardt */
};

const AL = { "appalachian state": "app state", "usc upstate": "south carolina upstate", "ole miss": "ole miss", "mississippi": "ole miss", "connecticut": "uconn", "central florida": "ucf", "massachusetts": "massachusetts", "umass": "massachusetts", "hawaii": "hawai'i", "miami (florida)": "miami", "miami (fl)": "miami", "long beach state": "long beach state", "cal": "california", "pitt": "pittsburgh", "st john's": "st. john's", "loyola (il)": "loyola chicago", "loyola–chicago": "loyola chicago", "north carolina state": "nc state", "southern california": "usc" };
const nz = s => { const x = String(s || "").toLowerCase().trim(); return (AL[x] || x).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "") };
/* "* Iowa State (2006–2008) * Syracuse (2009–2010)" → [["Iowa State", 2006, 2008], ["Syracuse", 2009, 2010]] */
export const schools = s => [...String(s || "").replace(/<!--[\s\S]*?-->/g, " ").matchAll(/\*?\s*([^*()]+(?:\([A-Z]{2}\))?)\s*\((\d{4})(?:\s*[–-]\s*(\d{4}))?\)/g)].map(m => [m[1].replace(/^[\s,;·]+/, "").trim(), +m[2], +(m[3] || m[2])]).filter(x => x[0]);

export const nameKey = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, "").replace(/[^a-z]/g, "");   /* the same as normName in job/cbb.mjs */
/* the men who share a name in the NBA itself ("Chris Johnson" twice, "Tony Mitchell" twice): his career record is kept by name, so it could be the other one's */
export function sharedNames(names, normName) { const n = {}, d = new Set(); for (const [id, nm] of Object.entries(names)) { const k = normName(nm); if (n[k] && n[k] !== id) d.add(k); n[k] = id } return d }

/* fy = his first NBA season (the year it ended) in our data; rows(id) = [[season, team name] …] of a college man; O = career records by name.
   → a college id, null (none), or undefined (nothing here says: join him the old way) */
export function collegeOf({ eid, nm, fy, O, byName, normName, rows, shared }) {
  const k = normName(nm), ids = [...(byName[k] || [])], at = (id, school, y0, y1) => rows(id).some(([s, t]) => nz(t) === nz(school) && (y0 == null || s > y0 && s <= y1 + 1) && s <= fy);
  if (String(eid) in NBA_COLLEGE) { const h = NBA_COLLEGE[eid]; if (!h) return null; const [s, as] = Array.isArray(h) ? h : [h], c = (as ? [...(byName[normName(as)] || [])] : ids).filter(id => at(id, s)); return c.length === 1 ? c[0] : null }
  if (!O || shared && shared.has(k)) return undefined;
  const keys = O[nm] ? [nm] : Object.keys(O).filter(n => normName(n) === k); if (keys.length !== 1) return undefined;
  const o = O[keys[0]]; if (!o || !(o.dy <= fy) || !(o.dy >= fy - 15)) return undefined;   /* a father's record: George King, drafted 1950 */
  for (const [s, y0, y1] of schools(o.col).reverse()) { const c = ids.filter(id => at(id, s, y0, y1)); if (c.length === 1) return c[0] }
  return undefined }
