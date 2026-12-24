/* Who was the head coach that day (Dec 23, 2026 — the Portals Checker's count of every coach against the games). The open schedule and play files miss
   some mid-season changes, or cut them at the wrong game: 86 games in 13 team seasons since 1999 sat with the wrong man (Dan Campbell's 2015 Dolphins,
   Ulbrich's 2024 Jets, Kafka's 2025 Giants). Each line: season, team, who started it, the week the next man took over, the next man. Every change checked
   against a news report or the team (docs/audits/portal-checker-2026-12-23/nfl-midseason-coaches.json has each source and all 86 games).
   Used wherever a job reads a coach's name off an nflverse file. A change the files already have right isn't listed. */
export const COACH_WEEK = [
  [2000, "DET", "Bobby Ross", 11, "Gary Moeller"],
  [2000, "ARI", "Vince Tobin", 9, "Dave McGinnis"],
  [2000, "WAS", "Norv Turner", 15, "Terry Robiskie"],
  [2007, "ATL", "Bobby Petrino", 15, "Emmitt Thomas"],
  [2015, "MIA", "Joe Philbin", 6, "Dan Campbell"],
  [2015, "TEN", "Ken Whisenhunt", 9, "Mike Mularkey"],
  [2016, "LA", "Jeff Fisher", 15, "John Fassel"],
  [2019, "CAR", "Ron Rivera", 14, "Perry Fewell"],
  [2024, "NYJ", "Robert Saleh", 6, "Jeff Ulbrich"],
  [2024, "NO", "Dennis Allen", 10, "Darren Rizzi"],
  [2024, "CHI", "Matt Eberflus", 14, "Thomas Brown"],
  [2025, "TEN", "Brian Callahan", 7, "Mike McCoy"],
  [2025, "NYG", "Brian Daboll", 11, "Mike Kafka"]];
/* one name, two men: the files call both Jim Moras "Jim Mora". The Colts' coach to 2001 is the father, Jim E.; the Falcons' and Seahawks' (and UCLA's) is the son, who keeps the name (Dec 24) */
const TWO = { "Jim Mora|IND": "Jim E. Mora" };
const AT = Object.fromEntries(COACH_WEEK.map(r => [r[0] + "|" + r[1], r]));
/* the game's id carries its season and week ("2015_06_MIA_TEN"); said: the name the file gives */
export function coachOf(id, team, said) { const p = String(id || "").split("_"), r = AT[p[0] + "|" + team]; return r ? (+p[1] >= r[3] ? r[4] : r[2]) : TWO[said + "|" + team] || said || null }
