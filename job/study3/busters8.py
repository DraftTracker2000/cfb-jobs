# Betting Data Busters, college football half (Dec 6, 2026 — the owner, 8:28 am: "run the data busters"; list in the site repo
# docs/checks/betting-busters-2026-12-06.marks.md). STUDY ONLY: prints results. Closing (consensus) lines from CFBD, FBS vs FBS unless said.
# Every test four ways (rule 15): everyone, power programs, the rest, and by matchup (P vs P, G vs G, P vs G), with each group's share.
#  B1 interim coaches in bowl games · B2 overs after a high-scoring game · B3 open-to-close line moves · B4 rivalry unders
#  B5 double-digit favorites and backdoor covers (covering through three quarters, not at the end) · B6 preseason top 10 in September
#  B7 big moneyline favorites vs the price · B8 Group of 5 road favorites against power teams · B9 week 1 lines
import numpy as np, pandas as pd
import cfb_base
from load import frame, pick, num

P5 = {'SEC', 'Big Ten', 'Big 12', 'ACC'}
def power(c, t, y): return c in P5 or (c == 'Pac-12' and y <= 2023) or (c == 'Big East' and y <= 2012) or t == 'Notre Dame'
RIV = [('Alabama', 'Auburn'), ('Michigan', 'Ohio State'), ('Texas', 'Oklahoma'), ('USC', 'Notre Dame'), ('USC', 'UCLA'), ('Florida', 'Georgia'), ('Florida', 'Florida State'),
       ('Clemson', 'South Carolina'), ('Georgia', 'Georgia Tech'), ('Ole Miss', 'Mississippi State'), ('Oregon', 'Oregon State'), ('Washington', 'Washington State'),
       ('Stanford', 'California'), ('Army', 'Navy'), ('Texas', 'Texas A&M'), ('Kansas', 'Kansas State'), ('Iowa', 'Iowa State'), ('Minnesota', 'Wisconsin'),
       ('Michigan', 'Michigan State'), ('Indiana', 'Purdue'), ('Virginia', 'Virginia Tech'), ('North Carolina', 'NC State'), ('North Carolina', 'Duke'), ('Kentucky', 'Louisville'),
       ('Tennessee', 'Alabama'), ('Tennessee', 'Vanderbilt'), ('LSU', 'Arkansas'), ('Arizona', 'Arizona State'), ('Utah', 'BYU'), ('Colorado', 'Colorado State'),
       ('Oklahoma', 'Oklahoma State'), ('Pittsburgh', 'West Virginia'), ('Penn State', 'Pittsburgh'), ('Miami', 'Florida State'), ('Auburn', 'Georgia'), ('LSU', 'Alabama'),
       ('Missouri', 'Kansas'), ('Nebraska', 'Iowa'), ('Baylor', 'TCU'), ('Texas Tech', 'TCU'), ('SMU', 'TCU'), ('Boise State', 'Fresno State'), ('Air Force', 'Colorado State'),
       ('Navy', 'Air Force'), ('Army', 'Air Force'), ('Toledo', 'Bowling Green'), ('Ohio', 'Miami (OH)'), ('Memphis', 'UAB'), ('Hawai\'i', 'Fresno State'), ('Wake Forest', 'NC State'),
       ('Notre Dame', 'Navy'), ('Notre Dame', 'Michigan State'), ('Notre Dame', 'Purdue'), ('Notre Dame', 'Stanford'), ('South Carolina', 'Georgia'), ('Ole Miss', 'LSU'),
       ('Mississippi State', 'Alabama'), ('Arkansas', 'Texas A&M'), ('Oregon', 'Washington'), ('UCLA', 'Stanford'), ('Northwestern', 'Illinois'), ('Rutgers', 'Maryland')]
RK = {tuple(sorted(p)) for p in RIV}

def run(reg, log, D):
    G, T, CO, TS = cfb_base.build()
    T = T[T.both_fbs].copy(); T['season'] = T.season.astype(int)
    T['pw'] = [power(c, t, y) for c, t, y in zip(T.conf, T.team, T.season)]; T['opw'] = [power(c, t, y) for c, t, y in zip(T.oconf, T.opp, T.season)]
    T['mu'] = np.where(T.pw & T.opw, 'P vs P', np.where(~T.pw & ~T.opw, 'G vs G', 'P vs G'))
    # lines: open spread, totals (close and open), moneylines — consensus where given, else the average over providers
    l = frame('cf_lines', flat=False); X = {}
    for gid, L in zip(pick(l, 'id'), pick(l, 'lines')):
        if not isinstance(L, list) or not L: continue
        def av(k):
            v = [x.get(k) for x in L if x.get('provider') in ('consensus', 'Consensus') and x.get(k) not in (None, '')] or [x.get(k) for x in L if x.get(k) not in (None, '')]
            try: v = [float(a) for a in v]
            except Exception: return None
            return float(np.mean(v)) if v else None
        X[gid] = (av('spreadOpen'), av('overUnder'), av('overUnderOpen'), av('homeMoneyline'), av('awayMoneyline'))
    g = frame('cf_games'); LS = {}
    for gid, h, a in zip(pick(g, 'id'), pick(g, 'homeLineScores', 'home_line_scores'), pick(g, 'awayLineScores', 'away_line_scores')):
        if isinstance(h, list) and isinstance(a, list) and len(h) >= 3 and len(a) >= 3:
            try: LS[gid] = sum(float(x) for x in h[:3]) - sum(float(x) for x in a[:3])
            except Exception: pass
    hm = G.set_index('gid').home.to_dict()
    def side(gid, team, i, flip):   # a home-side number turned to this team's side
        x = X.get(gid); v = x[i] if x else None
        return None if v is None else (v if hm.get(gid) == team else (-v if flip else v))
    T['open'] = [None if side(gd, t, 0, True) is None else -side(gd, t, 0, True) for gd, t in zip(T.gid, T.team)]   # expected margin at the open
    T['ou'] = [(X.get(gd) or [None] * 5)[1] for gd in T.gid]
    T['ml'] = [(X.get(gd) or [None] * 5)[3 if hm.get(gd) == t else 4] for gd, t in zip(T.gid, T.team)]
    T['oml'] = [(X.get(gd) or [None] * 5)[4 if hm.get(gd) == t else 3] for gd, t in zip(T.gid, T.team)]
    T['q3'] = [None if gd not in LS else (LS[gd] if hm.get(gd) == t else -LS[gd]) for gd, t in zip(T.gid, T.team)]
    T['tot'] = T.pf + T.pa; T['over'] = T.tot - T.ou
    T['cv'] = np.where(T.cover > 0, 1.0, np.where(T.cover < 0, 0.0, np.nan))
    L = T.dropna(subset=['exp']); out = []
    def ats(Z):
        z = Z.dropna(subset=['cv']); return f"{int(z.cv.sum())}-{int((1 - z.cv).sum())} ({100 * z.cv.mean():.1f}%), {Z.cover.mean():+.2f} beyond the line, n {len(Z)}" if len(z) else '—'
    def ovr(Z):
        Z = Z.dropna(subset=['over']); z = Z[Z.over != 0]; return f"over {int((z.over > 0).sum())}-{int((z.over < 0).sum())} ({100 * (z.over > 0).mean():.1f}%), {Z.over.mean():+.2f} vs the total, n {len(Z)}" if len(z) else '—'
    def four(lab, Z, f=ats, team_side=True):
        n = len(Z) or 1
        P = Z[Z.pw] if team_side else Z[Z.mu == 'P vs P']; R = Z[~Z.pw] if team_side else Z[Z.mu == 'G vs G']
        out.append(f"{lab}: everyone {f(Z)} ‖ power {f(P)} [{100 * len(P) / n:.0f}%] ‖ the rest {f(R)} [{100 * len(R) / n:.0f}%] ‖ " +
                   ' · '.join(f"{m} {f(Z[Z.mu == m])} [{100 * (Z.mu == m).sum() / n:.0f}%]" for m in ['P vs P', 'G vs G', 'P vs G']))
    one = lambda Z: Z.drop_duplicates('gid')   # totals: one row per game
    # B1 interim coaches in bowls: the coach of that team-season with fewest games (1-2) when another coached most of the year
    c = frame('cf_info', flat=False); rows = []
    for _, x in c.iterrows():
        nm = f"{x.get('firstName', '')} {x.get('lastName', '')}".strip()
        for s in x['seasons'] if isinstance(x.get('seasons'), list) else []: rows.append((s.get('school'), s.get('year'), nm, s.get('games') or 0))
    C = pd.DataFrame(rows, columns=['team', 'season', 'coach', 'cg']); C = C[C.cg > 0]
    many = C.groupby(['team', 'season']).size(); inter = {k for k in many[many >= 2].index if C[(C.team == k[0]) & (C.season == k[1])].cg.min() <= 2}
    bw = L[L.stype.astype(str).str.startswith('post')].copy(); bw['interim'] = np.array([(t, y) in inter for t, y in zip(bw.team, bw.season)], dtype=bool)
    four('B1 bowl teams led by an interim coach, against the line', bw[bw.interim]); four('B1 every other bowl team', bw[~bw.interim])
    # B2 overs after a high-scoring game: both teams' last game 10+ over its total (regular season, same season)
    gm = one(L[L.stype.astype(str).str.startswith('reg')].dropna(subset=['over'])).sort_values('date').copy(); last = {}; ph = []; pa_ = []
    for _, r in gm.iterrows():
        ph.append(last.get((r.team, r.season))); pa_.append(last.get((r.opp, r.season))); last[(r.team, r.season)] = r.over; last[(r.opp, r.season)] = r.over
    gm['ph'] = ph; gm['pa_'] = pa_; both = gm[(gm.ph >= 10) & (gm.pa_ >= 10)]; bu = gm[(gm.ph <= -10) & (gm.pa_ <= -10)]
    four('B2 totals, both teams\' last game 10+ over', both, ovr, False); four('B2 totals, both last game 10+ under', bu, ovr, False); four('B2 totals, every game (scale)', gm, ovr, False)
    # B3 open to close: the side the line moved toward (by 1.5+ points)
    M = L.dropna(subset=['open']).copy(); M['mv'] = M.exp - M.open
    four('B3 the side the line moved toward by 1.5+', M[M.mv >= 1.5]); four('B3 moved toward by 3+', M[M.mv >= 3]); four('B3 line didn\'t move (under 1)', M[M.mv.abs() < 1])
    # B4 rivalry unders
    R = one(L.dropna(subset=['over'])); R = R[np.array([tuple(sorted((a, b))) in RK for a, b in zip(R.team, R.opp)], dtype=bool)]
    four(f'B4 totals in rivalry games ({len(RK)} rivalries)', R, ovr, False)
    # B5 double-digit favorites; backdoor = covering after three quarters but not at the end (and the reverse)
    F = L[L.exp >= 10].copy(); four('B5 favorites of 10+', F); four('B5 favorites of 10+ in conference games', F[F.conf_game])
    Q = F.dropna(subset=['q3']); Q = Q[Q.cover != 0]; bd = Q[(Q.q3 > Q.exp) & (Q.cover < 0)]; fr = Q[(Q.q3 < Q.exp) & (Q.cover > 0)]
    out.append(f"B5 backdoor: favorites of 10+ covering after three quarters who didn't cover at the end {len(bd)} of {int((Q.q3 > Q.exp).sum())} ({100 * len(bd) / max(1, (Q.q3 > Q.exp).sum()):.1f}%) · not covering after three who did {len(fr)} of {int((Q.q3 < Q.exp).sum())} · power {100 * len(bd[bd.pw]) / max(1, (Q[Q.pw].q3 > Q[Q.pw].exp).sum()):.1f}% · the rest {100 * len(bd[~bd.pw]) / max(1, (Q[~Q.pw].q3 > Q[~Q.pw].exp).sum()):.1f}%")
    # B6 preseason top 10 in September
    rk = frame('cf_rankings', flat=False); pre = {}
    for _, x in rk.iterrows():
        y = x.get('season'); st = str(x.get('seasonType', '')); wk = x.get('week')
        for p in x.get('polls') or []:
            if 'AP' not in str(p.get('poll', '')): continue
            if not (st.startswith('pre') or wk == 1): continue
            for r in p.get('ranks') or []:
                if (r.get('rank') or 99) <= 10 and (y, r.get('school')) not in pre: pre[(int(y), r.get('school'))] = r.get('rank')
    sep = L[pd.to_datetime(L.date, errors='coerce', utc=True).dt.month == 9]
    four('B6 preseason AP top 10 in September games', sep[np.array([(y, t) in pre for y, t in zip(sep.season, sep.team)], dtype=bool)]); four('B6 the same teams October on', L[(pd.to_datetime(L.date, errors='coerce', utc=True).dt.month >= 10).values & np.array([(y, t) in pre for y, t in zip(L.season, L.team)], dtype=bool)])
    # B7 big moneyline favorites vs the price (no-vig chance)
    ml = L.dropna(subset=['ml', 'oml']).copy(); ml = ml[(ml.ml != 0) & (ml.oml != 0)]
    imp = lambda m: np.where(m < 0, -m / (-m + 100), 100 / (m + 100)); ml['p'] = imp(ml.ml) / (imp(ml.ml) + imp(ml.oml))
    def mlf(Z):
        if not len(Z): return '—'
        pay = np.where(Z.ml < 0, 100 / (-Z.ml), Z.ml / 100); ret = np.where(Z.win == 1, pay, np.where(Z.win == 0, -1, 0)).mean()
        return f"won {100 * Z.win.mean():.1f}% vs the price's {100 * Z.p.mean():.1f}%, return {ret:+.3f} a unit, n {len(Z)}"
    for lab, f in [('-1000 or more', ml.ml <= -1000), ('-500 to -999', (ml.ml <= -500) & (ml.ml > -1000)), ('-300 to -499', (ml.ml <= -300) & (ml.ml > -500)), ('+300 or more dogs', ml.ml >= 300)]:
        four(f'B7 moneyline {lab}', ml[f], mlf)
    # B8 Group of 5 road favorites against power teams
    four('B8 Group of 5 road favorites at power teams', L[~L.pw & L.opw & (L.ishome == 0) & (L.exp > 0)])
    four('B8 Group of 5 home favorites against power teams', L[~L.pw & L.opw & (L.ishome == 1) & (L.exp > 0)])
    # B9 week 1
    w1 = L[(L.week == 1) & L.stype.astype(str).str.startswith('reg')]
    four('B9 week 1 favorites', w1[w1.exp > 0]); four('B9 week 1 underdogs', w1[w1.exp < 0]); four('B9 week 1 totals', one(w1), ovr, False)
    for o in out: log('[DB8] ' + o)
    s = ' ‖‖ '.join(out); [print(f'::notice title=db8 {i + 1}::{s[i * 3900:(i + 1) * 3900]}') for i in range((len(s) + 3899) // 3900)]

def run_b(reg, log, D):
    """B1 again with the postseason lines (cf_plines): the first run read regular-season lines only, so bowls had no spread"""
    from busters5 import postlines
    G, T, CO, TS = cfb_base.build(); sp = postlines(); hm = G.set_index('gid').home.to_dict()
    T = T[T.both_fbs & T.stype.astype(str).str.startswith('post')].copy(); T['season'] = T.season.astype(int)
    T['exp'] = [None if gd not in sp else (sp[gd] if hm.get(gd) == t else -sp[gd]) for gd, t in zip(T.gid, T.team)]
    T = T.dropna(subset=['exp']).copy()
    if not len(T): log('[DB8B] no bowl games with a postseason line'); return
    T['cover'] = T.margin - T.exp; T['cv'] = np.where(T.cover > 0, 1.0, np.where(T.cover < 0, 0.0, np.nan))
    T['pw'] = [power(c, t, y) for c, t, y in zip(T.conf, T.team, T.season)]; T['opw'] = [power(c, t, y) for c, t, y in zip(T.oconf, T.opp, T.season)]
    T['mu'] = np.where(T.pw & T.opw, 'P vs P', np.where(~T.pw & ~T.opw, 'G vs G', 'P vs G'))
    c = frame('cf_info', flat=False); rows = []
    for _, x in c.iterrows():
        nm = f"{x.get('firstName', '')} {x.get('lastName', '')}".strip()
        for s in x['seasons'] if isinstance(x.get('seasons'), list) else []: rows.append((s.get('school'), s.get('year'), nm, s.get('games') or 0))
    C = pd.DataFrame(rows, columns=['team', 'season', 'coach', 'cg']); C = C[C.cg > 0]
    many = C.groupby(['team', 'season']).size(); inter = {k for k in many[many >= 2].index if C[(C.team == k[0]) & (C.season == k[1])].cg.min() <= 2}
    T['interim'] = np.array([(t, y) in inter for t, y in zip(T.team, T.season)], dtype=bool)
    ats = lambda Z: (lambda z: f"{int(z.cv.sum())}-{int((1 - z.cv).sum())} ({100 * z.cv.mean():.1f}%), {Z.cover.mean():+.2f} beyond the line, won {int((Z.margin > 0).sum())}-{int((Z.margin < 0).sum())}, n {len(Z)}" if len(z) else '—')(Z.dropna(subset=['cv']))
    out = [f'bowl and playoff games with a line: {len(T) // 2} · interim-coached team-games {int(T.interim.sum())}']
    for lab, Z in (('interim coach', T[T.interim]), ('every other bowl team', T[~T.interim]), ('interim coach as the underdog', T[T.interim & (T.exp < 0)]), ('interim coach as the favorite', T[T.interim & (T.exp > 0)])):
        n = len(Z) or 1
        out.append(f"{lab}: everyone {ats(Z)} ‖ power {ats(Z[Z.pw])} [{100 * Z.pw.sum() / n:.0f}%] ‖ the rest {ats(Z[~Z.pw])} ‖ " + ' · '.join(f"{m} {ats(Z[Z.mu == m])}" for m in ['P vs P', 'G vs G', 'P vs G']))
    I = T[T.interim].sort_values('season').tail(12); out.append('latest: ' + ', '.join(f"{t} {y} ({'W' if m > 0 else 'L'}, {'covered' if cv == 1 else 'no'})" for t, y, m, cv in zip(I.team, I.season, I.margin, I.cv)))
    for o in out: log('[DB8B] ' + o)
    s = ' ‖‖ '.join(out); [print(f'::notice title=db8b {i + 1}::{s[i * 3900:(i + 1) * 3900]}') for i in range((len(s) + 3899) // 3900)]

def run_c(reg, log, D):
    """the first run's leads split by years (2004-2014 vs 2015 on) — week 1 totals, line moves at power programs, rivalry totals"""
    import io, contextlib
    G, T, CO, TS = cfb_base.build()
    T = T[T.both_fbs].dropna(subset=['exp']).copy(); T['season'] = T.season.astype(int)
    T['pw'] = [power(c, t, y) for c, t, y in zip(T.conf, T.team, T.season)]; T['opw'] = [power(c, t, y) for c, t, y in zip(T.oconf, T.opp, T.season)]
    l = frame('cf_lines', flat=False); X = {}
    for gid, L in zip(pick(l, 'id'), pick(l, 'lines')):
        if not isinstance(L, list) or not L: continue
        def av(k):
            v = [x.get(k) for x in L if x.get('provider') in ('consensus', 'Consensus') and x.get(k) not in (None, '')] or [x.get(k) for x in L if x.get(k) not in (None, '')]
            try: return float(np.mean([float(a) for a in v])) if v else None
            except Exception: return None
        X[gid] = (av('spreadOpen'), av('overUnder'))
    hm = G.set_index('gid').home.to_dict()
    T['open'] = [None if not X.get(gd) or X[gd][0] is None else (-X[gd][0] if hm.get(gd) == t else X[gd][0]) for gd, t in zip(T.gid, T.team)]
    T['ou'] = [(X.get(gd) or (None, None))[1] for gd in T.gid]; T['over'] = T.pf + T.pa - T.ou; T['cv'] = np.where(T.cover > 0, 1.0, np.where(T.cover < 0, 0.0, np.nan))
    ats = lambda Z: (lambda z: f"{int(z.cv.sum())}-{int((1 - z.cv).sum())} ({100 * z.cv.mean():.1f}%) n {len(Z)}" if len(z) else '—')(Z.dropna(subset=['cv']))
    ovr = lambda Z: (lambda z: f"over {int((z.over > 0).sum())}-{int((z.over < 0).sum())} ({100 * (z.over > 0).mean():.1f}%) n {len(Z)}" if len(z) else '—')(Z.dropna(subset=['over'])[lambda q: q.over != 0])
    half = lambda Z, f: f"2004-14 {f(Z[Z.season <= 2014])} · 2015 on {f(Z[Z.season >= 2015])}"
    one = lambda Z: Z.drop_duplicates('gid'); out = []
    w1 = one(T[(T.week == 1) & T.stype.astype(str).str.startswith('reg')]); w2 = one(T[(T.week == 2) & T.stype.astype(str).str.startswith('reg')]); wl = one(T[(T.week >= 3) & T.stype.astype(str).str.startswith('reg')])
    out.append(f"WEEK 1 TOTALS · {half(w1, ovr)} ‖ P vs P {half(w1[w1.pw & w1.opw], ovr)} ‖ G vs G {half(w1[~w1.pw & ~w1.opw], ovr)} ‖ P vs G {half(w1[w1.pw != w1.opw], ovr)} ‖ week 2 {half(w2, ovr)} ‖ week 3 on {half(wl, ovr)}")
    M = T.dropna(subset=['open']).copy(); M['mv'] = M.exp - M.open; m = M[M.mv >= 1.5]
    out.append(f"LINE MOVED TOWARD (1.5+) · power {half(m[m.pw], ats)} ‖ the rest {half(m[~m.pw], ats)} ‖ P vs P {half(m[m.pw & m.opw], ats)} ‖ seasons with open lines {sorted(M.season.unique().tolist())[:3]}…{M.season.max()}")
    for o in out: log('[DB8C] ' + o)
    s = ' ‖‖ '.join(out); [print(f'::notice title=db8c {i + 1}::{s[i * 3900:(i + 1) * 3900]}') for i in range((len(s) + 3899) // 3900)]
