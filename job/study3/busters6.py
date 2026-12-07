# Basketball Data Busters, college half (Dec 5, 2026 — the owner, 10:1x pm, on the basketball list: "All 22 (Recommended)"). STUDY ONLY: prints
# aggregate tables, writes nothing to the site. Prediction first (rule 12): every tag is known before tip-off, scored against the closing line
# (52.4% to break even) and, for March, against the wins the line expected. By tier (rule 15): high-majors (ACC, Big Ten, Big 12, SEC, Big East,
# Pac-12 through 2024) and the rest, and by matchup.
#  1 1 and 2 seeds in round one          2 a long conference tournament run     3 slow-tempo underdogs in March     4 low-turnover underdogs in March
#  5 early conference tournament losers  6 preseason top-25 teams early          7 one-and-done teams in March      8 transfer-heavy rosters, early and late
#  9 senior night                       10 big conference favorites late         17 after an upset win              18 rivalry underdogs
import json, os
from statistics import NormalDist
import numpy as np, pandas as pd
from load import frame, answers, pick, num
from tiers2 import note
from busters5 import cov, su, tiers

HM = {'ACC', 'Big Ten', 'Big 12', 'SEC', 'Big East'}
hmj = lambda c, s: c in HM or (c == 'Pac-12' and s <= 2024)
ND = NormalDist(0, 11)

def games():
    g = frame('bb_games')
    B = pd.DataFrame({'gid': pick(g, 'id').astype(str), 'season': num(pick(g, 'season', '_year')), 'h': pick(g, 'homeTeamId').astype(str), 'a': pick(g, 'awayTeamId').astype(str),
                      'hn': pick(g, 'homeTeam').astype(str), 'an': pick(g, 'awayTeam').astype(str), 'hc': pick(g, 'homeConference').astype(str), 'ac': pick(g, 'awayConference').astype(str),
                      'hp': num(pick(g, 'homePoints')), 'ap': num(pick(g, 'awayPoints')), 'neutral': pick(g, 'neutralSite').fillna(False).astype(bool), 'cg': pick(g, 'conferenceGame').fillna(False).astype(bool),
                      'date': pd.to_datetime(pick(g, 'startDate'), errors='coerce', utc=True), 'st': pick(g, 'seasonType').astype(str), 'tour': pick(g, 'tournament').astype(str),
                      'hs': num(pick(g, 'homeSeed')), 'as': num(pick(g, 'awaySeed'))}).dropna(subset=['hp', 'ap', 'date']).drop_duplicates('gid')
    l2 = frame('bb_lines', flat=False); SP = {}
    for gid, LL in zip(pick(l2, 'gameId'), pick(l2, 'lines')):
        if not isinstance(LL, list) or not LL: continue
        c = [x for x in LL if 'consensus' in str(x.get('provider', '')).lower()] or LL
        v = [x.get('spread') for x in c if x.get('spread') is not None]
        if v: SP[str(gid)] = float(np.mean([float(a) for a in v]))
    B['sp'] = B.gid.map(SP)
    rows = []
    for side in ('h', 'a'):
        o = 'a' if side == 'h' else 'h'; sg = 1 if side == 'h' else -1
        rows.append(pd.DataFrame({'gid': B.gid, 'season': B.season, 'date': B.date, 't': B[side], 'tn': B[side + 'n'], 'o': B[o], 'on': B[o + 'n'],
                                  'pw': [hmj(c, s) for c, s in zip(B[side + 'c'], B.season)], 'opw': [hmj(c, s) for c, s in zip(B[o + 'c'], B.season)],
                                  'home': (side == 'h') & ~B.neutral, 'neutral': B.neutral, 'cg': B.cg, 'm': sg * (B.hp - B.ap), 'line': sg * B.sp,   # line: this team's spread (negative = favored)
                                  'st': B.st, 'tour': B.tour, 'seed': B[side + 's'], 'oseed': B[o + 's']}))
    T = pd.concat(rows, ignore_index=True).sort_values('date')
    T['cv'] = T.m + T.line; T['exp'] = [ND.cdf(-x) if pd.notna(x) else np.nan for x in T.line]; T['win'] = (T.m > 0).astype(float)
    T['ncaa'] = T.tour.str.contains('NCAA', case=False, na=False) & T.st.str.startswith('post')
    T['mon'] = T.date.dt.tz_convert('America/New_York').dt.month
    return B, T

def xw(z):   # wins against the line's expectation
    z = z[z.exp.notna()]; return f'won {int(z.win.sum())} vs {z.exp.sum():.1f} expected ({z.win.sum() - z.exp.sum():+.1f})' if len(z) else 'no lines'

def run(reg, log, D):
    B, T = games(); out = {}
    log('tournament names (top 25): ' + ' | '.join(f'{k}:{v}' for k, v in B.tour.value_counts().head(25).items()))
    log('season types: ' + ' | '.join(f'{k}:{v}' for k, v in B.st.value_counts().items()))
    L = T[T.cv.notna()]
    f = lambda z: f'covered {cov(z.cv)} · {xw(z)}'
    N = T[T.ncaa].copy()
    # NCAA round one: seeds adding to 17
    N['r1'] = (N.seed + N.oseed) == 17
    # ---------- 1 ----------
    try:
        o = [f'1 TOP SEEDS IN ROUND ONE (NCAA, seeds adding to 17, with a line): {int((N.r1 & N.cv.notna()).sum() / 2)} games']
        for sd in (1, 2, 3, 4):
            z = N[N.r1 & (N.seed == sd) & N.cv.notna()]; o.append(f'  {sd} seeds: {len(z)} · won {su(z.m)} · covered {cov(z.cv)} · by {z.m.mean():.1f} a game against a line of {-z.line.mean():.1f}')
        z = N[N.r1 & N.seed.isin([1, 2]) & N.cv.notna()]
        tiers(z, lambda d: f'covered {cov(d.cv)}', '1 and 2 seeds', o)
        out['bb1'] = o
    except Exception as e: out['bb1'] = [f'1 failed: {e!r}']
    # ---------- 2 and 5: conference tournaments ----------
    try:
        CT = T[T.st.str.startswith('post') & ~T.ncaa & T.cg & ~T.tour.str.contains('NIT|CBI|CIT|Crown|Invitational', case=False, na=False)]
        first = N.groupby(['t', 'season']).date.min()
        cnt, lost1, won_all = {}, set(), set()
        for (t, s), d in CT.groupby(['t', 'season']):
            if (t, s) not in first.index: continue
            d = d[(d.date < first[(t, s)]) & (d.date > first[(t, s)] - pd.Timedelta(days=12))]
            if not len(d): continue
            cnt[(t, s)] = len(d)
            if len(d) == 1 and d.m.iloc[0] < 0: lost1.add((t, s))
            if d.m.iloc[-1] > 0: won_all.add((t, s))
        F = N[N.date == N.groupby(['t', 'season']).date.transform('min')].copy()   # each team's first NCAA game
        F['ct'] = [cnt.get((t, s), 0) for t, s in zip(F.t, F.season)]
        o = [f'2 A LONG CONFERENCE TOURNAMENT RUN (each team\'s first NCAA game, by conference tournament games in the 12 days before): {len(F)} team-games']
        for lab, m in (('0 games (a bye or no tournament)', F.ct == 0), ('1–2 games', F.ct.between(1, 2)), ('3 games', F.ct == 3), ('4+ games', F.ct >= 4)):
            o.append(f'  {lab}: {int(m.sum())} · {f(F[m])}')
        tiers(F[F.ct >= 3], f, '3+ conference tournament games', o)
        out['bb2'] = o
        F['early'] = [(t, s) in lost1 for t, s in zip(F.t, F.season)]; F['champ'] = [(t, s) in won_all for t, s in zip(F.t, F.season)]
        o = [f'5 EARLY CONFERENCE TOURNAMENT LOSERS IN THE NCAA (lost their first conference tournament game; first NCAA game): {int(F.early.sum())}']
        for lab, m in (('lost its first conference tournament game', F.early), ('won its conference tournament', F.champ), ('everyone else', ~F.early & ~F.champ)):
            o.append(f'  {lab}: {int(m.sum())} · {f(F[m])}')
        tiers(F[F.early], f, 'early losers', o)
        ex = F[F.early].sort_values('season').tail(8); o.append('  latest: ' + ', '.join(f'{n} {int(s)}' for n, s in zip(ex.tn, ex.season)))
        out['bb5'] = o
    except Exception as e: out['bb2'] = [f'2/5 failed: {e!r}']
    # ---------- 3 and 4: tempo and turnovers from the team box scores ----------
    try:
        rows = []
        for path, Lb in answers('bb_tgames'):
            for r in Lb or []:
                if not isinstance(r, dict): continue
                fl = pd.json_normalize(r).iloc[0].to_dict(); rows.append(fl)
        TB = pd.DataFrame(rows)
        poss = next((c for c in TB.columns if c.startswith('teamStats') and 'possessions' in c.lower()), None) or next((c for c in TB.columns if 'pace' in c.lower()), None)
        tov = next((c for c in TB.columns if c.startswith('teamStats.turnovers') and c.endswith('total')), None) or next((c for c in TB.columns if c.startswith('teamStats.turnovers')), None)
        log(f'box columns: possessions={poss} turnovers={tov} · ' + ', '.join(sorted(c for c in TB.columns if 'pace' in c.lower() or 'possess' in c.lower() or 'turnover' in c.lower()))[:600])
        TB['t'] = TB['teamId'].astype(str); TB['season'] = num(TB['season']); TB['p'] = num(TB[poss]); TB['to'] = num(TB[tov])
        S = TB.groupby(['t', 'season']).agg(p=('p', 'mean'), to=('to', 'sum'), pp=('p', 'sum')).reset_index(); S['tor'] = S.to / S.pp
        S['pq'] = S.groupby('season').p.transform(lambda x: pd.qcut(x.rank(method='first'), 3, labels=False)); S['tq'] = S.groupby('season').tor.transform(lambda x: pd.qcut(x.rank(method='first'), 3, labels=False))
        K = S.set_index(['t', 'season'])
        D_ = N[N.line > 0].copy()   # the underdog by the line
        D_['pq'] = [K.pq.get((t, s), np.nan) for t, s in zip(D_.t, D_.season)]; D_['tq'] = [K.tq.get((t, s), np.nan) for t, s in zip(D_.t, D_.season)]
        o = [f'3 SLOW-TEMPO UNDERDOGS IN MARCH (NCAA underdogs by the line, possessions a game in thirds within each season): {int(D_.pq.notna().sum())}']
        for q, lab in ((0, 'slowest third'), (1, 'middle'), (2, 'fastest third')): o.append(f'  {lab}: {int((D_.pq == q).sum())} · {f(D_[D_.pq == q])}')
        tiers(D_[D_.pq == 0], f, 'slow underdogs', o); out['bb3'] = o
        o = [f'4 LOW-TURNOVER UNDERDOGS IN MARCH (NCAA underdogs, turnovers a possession in thirds within each season): {int(D_.tq.notna().sum())}']
        for q, lab in ((0, 'fewest turnovers'), (1, 'middle'), (2, 'most turnovers')): o.append(f'  {lab}: {int((D_.tq == q).sum())} · {f(D_[D_.tq == q])}')
        tiers(D_[D_.tq == 0], f, 'careful underdogs', o); out['bb4'] = o
    except Exception as e: out['bb3'] = [f'3/4 failed: {e!r}']
    # ---------- 6 preseason top 25 early ----------
    try:
        rk = frame('bb_rankings')
        R = pd.DataFrame({'season': num(pick(rk, 'season', '_year')), 'week': num(pick(rk, 'week')), 'poll': pick(rk, 'pollType', 'poll').astype(str), 't': pick(rk, 'teamId').astype(str), 'rank': num(pick(rk, 'ranking', 'rank'))})
        R = R[R.poll.str.contains('AP', na=False)]; w0 = R.groupby('season').week.transform('min'); P0 = R[R.week == w0]
        pre = {(t, s): r for t, s, r in zip(P0.t, P0.season, P0['rank']) if pd.notna(r)}
        Z = L[~L.st.str.startswith('post')].copy(); Z['pre'] = [pre.get((t, s)) for t, s in zip(Z.t, Z.season)]
        o = [f'6 PRESEASON TOP-25 TEAMS (AP preseason poll), regular season with a line: {int(Z.pre.notna().sum())} team-games']
        for lab, m in (('November', Z.mon == 11), ('December', Z.mon == 12), ('January', Z.mon == 1), ('February–March', Z.mon.isin([2, 3]))):
            z = Z[m & Z.pre.notna()]; o.append(f'  {lab}: ranked preseason {len(z)} · covered {cov(z.cv)} · top 10 {cov(z[z.pre <= 10].cv)}')
        tiers(Z[Z.pre.notna() & (Z.mon == 11)], lambda d: f'covered {cov(d.cv)}', 'preseason top 25 in November', o); out['bb6'] = o
    except Exception as e: out['bb6'] = [f'6 failed: {e!r}']
    # ---------- 7 one-and-done teams ----------
    try:
        rc = frame('bb_recruits')
        RC = pd.DataFrame({'aid': pick(rc, 'athleteId').astype(str), 'year': num(pick(rc, 'year', '_year')), 'stars': num(pick(rc, 'stars')), 'rank': num(pick(rc, 'ranking'))})
        five = {a: y for a, y, s, r in zip(RC.aid, RC.year, RC.stars, RC['rank']) if (s == 5 or (pd.notna(r) and r <= 25)) and a not in ('nan', 'None')}
        s = frame('bb_stats')
        A = pd.DataFrame({'aid': pick(s, 'athleteId').astype(str), 'season': num(pick(s, 'season', '_year')), 't': pick(s, 'teamId').astype(str), 'min': num(pick(s, 'minutes'))})
        A['fr5'] = [(a in five) and (five[a] in (sn - 1, sn)) for a, sn in zip(A.aid, A.season)]
        sh = A.groupby(['t', 'season']).apply(lambda d: d[d.fr5]['min'].sum() / max(1, d['min'].sum()))
        N['oad'] = [sh.get((t, s_), 0) for t, s_ in zip(N.t, N.season)]
        Z = N[N.cv.notna() | N.exp.notna()]
        o = [f'7 ONE-AND-DONE TEAMS IN MARCH (NCAA games; a top-25 or five-star freshman class playing 25%+ of the team\'s minutes): {int((Z.oad >= .25).sum())} team-games']
        for lab, m in (('25%+ of minutes to top freshmen', Z.oad >= .25), ('10–25%', Z.oad.between(.1, .25, inclusive='left')), ('under 10%', Z.oad < .1)):
            o.append(f'  {lab}: {int(m.sum())} · {f(Z[m])}')
        sm = Z[(Z.oad < .1) & Z.seed.isin(Z[Z.oad >= .25].seed.unique())]; o.append(f'  same seeds, under 10%: {len(sm)} · {f(sm)}')
        ex = Z[Z.oad >= .25].drop_duplicates(['t', 'season']).sort_values('season').tail(8); o.append('  e.g. ' + ', '.join(f'{n} {int(s_)}' for n, s_ in zip(ex.tn, ex.season)))
        out['bb7'] = o
    except Exception as e: out['bb7'] = [f'7 failed: {e!r}']
    # ---------- 8 transfer-heavy rosters ----------
    try:
        pt = frame('bb_portal')
        log('portal columns: ' + ', '.join(sorted(c for c in pt.columns if not c.startswith('_')))[:500])
        dest = next((c for c in ('destination.id', 'destinationTeamId', 'destination.teamId', 'destinationId') if c in pt.columns), None)
        PT = pd.DataFrame({'t': pick(pt, dest or 'destination').astype(str).str.replace(r'\.0$', '', regex=True), 'season': num(pick(pt, 'season', 'year', '_year'))})
        cntp = PT.groupby(['t', 'season']).size()
        Z = L[~L.st.str.startswith('post')].copy(); Z['tin'] = [cntp.get((t, s_), 0) for t, s_ in zip(Z.t, Z.season)]
        Z['q'] = Z.groupby('season').tin.transform(lambda x: x.rank(pct=True))
        o = [f'8 TRANSFER-HEAVY ROSTERS (incoming transfers, top 15% within each season), regular season with a line: {int((Z.q >= .85).sum())} team-games']
        for lab, m in (('November–December', Z.mon.isin([11, 12])), ('January', Z.mon == 1), ('February–March', Z.mon.isin([2, 3]))):
            o.append(f'  {lab}: transfer-heavy {cov(Z[m & (Z.q >= .85)].cv)} · fewest transfers (bottom 15%) {cov(Z[m & (Z.q <= .15)].cv)}')
        tiers(Z[(Z.q >= .85) & Z.mon.isin([11, 12])], lambda d: f'covered {cov(d.cv)}', 'transfer-heavy, Nov–Dec', o); out['bb8'] = o
    except Exception as e: out['bb8'] = [f'8 failed: {e!r}']
    # ---------- 9 senior night: each team's last regular-season home game ----------
    try:
        H = T[T.home & ~T.st.str.startswith('post')]; last = H.groupby(['t', 'season']).date.transform('max'); Z = H[(H.date == last) & H.cv.notna()]
        o = [f'9 SENIOR NIGHT (each team\'s last regular-season home game, with a line): {len(Z)}', f'  every other home game: covered {cov(H[(H.date != last) & H.cv.notna()].cv)}']
        tiers(Z, lambda d: f'covered {cov(d.cv)} won {su(d.m)}', 'last home game', o); out['bb9'] = o
    except Exception as e: out['bb9'] = [f'9 failed: {e!r}']
    # ---------- 10 big conference favorites, early and late ----------
    try:
        Z = L[L.cg & ~L.st.str.startswith('post') & (L.line <= -10)]
        o = [f'10 BIG CONFERENCE FAVORITES (10+ points, conference games with a line): {len(Z)}']
        for lab, m in (('December–January', Z.mon.isin([12, 1])), ('February', Z.mon == 2), ('March', Z.mon == 3)): o.append(f'  {lab}: {int(m.sum())} · covered {cov(Z[m].cv)}')
        tiers(Z[Z.mon.isin([2, 3])], lambda d: f'covered {cov(d.cv)}', 'Feb–Mar big favorites', o); out['bb10'] = o
    except Exception as e: out['bb10'] = [f'10 failed: {e!r}']
    # ---------- 17 after an upset win ----------
    try:
        T['prev_line'] = T.groupby(['t', 'season']).line.shift(1); T['prev_m'] = T.groupby(['t', 'season']).m.shift(1)
        Z = T[T.cv.notna() & T.prev_line.notna()]
        o = [f'17 AFTER AN UPSET WIN (won the last game as a 7+ point underdog), next game with a line: {int(((Z.prev_line >= 7) & (Z.prev_m > 0)).sum())}']
        for lab, m in (('upset win as a 7+ underdog', (Z.prev_line >= 7) & (Z.prev_m > 0)), ('upset win as a 3–6.5 underdog', Z.prev_line.between(3, 6.5) & (Z.prev_m > 0)), ('everyone else', ~((Z.prev_line >= 3) & (Z.prev_m > 0)))):
            o.append(f'  {lab}: {int(m.sum())} · covered {cov(Z[m].cv)}')
        tiers(Z[(Z.prev_line >= 7) & (Z.prev_m > 0)], lambda d: f'covered {cov(d.cv)}', 'after a 7+ upset win', o); out['bb17'] = o
    except Exception as e: out['bb17'] = [f'17 failed: {e!r}']
    # ---------- 18 rivalry underdogs ----------
    try:
        RV = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cbb-rivalries.json')))
        RV = RV.get('rivalries', RV) if isinstance(RV, dict) else RV
        pairs = {frozenset((str(r.get('aId')), str(r.get('bId')))) for r in RV if r.get('aId') and r.get('bId')}
        Z = L[[frozenset((t, o_)) in pairs for t, o_ in zip(L.t, L.o)] & (L.line > 0)]
        o = [f'18 RIVALRY UNDERDOGS ({len(pairs)} rivalries from the site\'s list; the underdog, with a line): {len(Z)}',
             f'  every other underdog: covered {cov(L[(L.line > 0)].cv)}', f'  rivalry underdogs at home: {cov(Z[Z.home].cv)} · on the road: {cov(Z[~Z.home & ~Z.neutral].cv)} · 7+ point dogs: {cov(Z[Z.line >= 7].cv)}']
        tiers(Z, lambda d: f'covered {cov(d.cv)}', 'rivalry underdogs', o); out['bb18'] = o
    except Exception as e: out['bb18'] = [f'18 failed: {e!r}']
    for k in sorted(out, key=lambda x: int(x[2:])):
        for l in out[k]: log(l)
        note(k, out[k])


def run_b(reg, log, D):
    """2, 5, 7 and 18 again (Dec 5, 10:3x pm): CBBD lists conference tournament games as regular-season conference games with no tournament
    name, so they're the neutral-site conference games in March before a team's first NCAA game; one-and-done freshmen through the recruiting
    links (bbyears); the rivalries file is {"r": [...]}."""
    import bbyears
    B, T = games(); out = {}
    f = lambda z: f'covered {cov(z.cv)} · {xw(z)}'
    N = T[T.ncaa].copy(); first = N.groupby(['t', 'season']).date.min()
    try:
        CT = T[T.cg & T.neutral & (T.mon == 3) & ~T.st.str.startswith('post')].copy()
        CT['f0'] = [first.get((t, s)) for t, s in zip(CT.t, CT.season)]; CT = CT[CT.f0.notna() & (CT.date < CT.f0) & (CT.date > CT.f0 - pd.Timedelta(days=14))]
        g = CT.groupby(['t', 'season']); cnt = g.size(); lastm = g.m.last(); firstm = g.m.first()
        F = N[N.date == N.groupby(['t', 'season']).date.transform('min')].copy(); k = list(zip(F.t, F.season))
        F['ct'] = [cnt.get(x, 0) for x in k]; F['early'] = [cnt.get(x, 0) == 1 and firstm.get(x, 1) < 0 for x in k]; F['champ'] = [cnt.get(x, 0) >= 2 and lastm.get(x, -1) > 0 for x in k]
        o = [f'2 A LONG CONFERENCE TOURNAMENT RUN (first NCAA game, by neutral-site conference games in the 14 days before): {len(F)} team-games; {len(CT)} conference tournament games found']
        for lab, m in (('none', F.ct == 0), ('1–2 games', F.ct.between(1, 2)), ('3 games', F.ct == 3), ('4+ games', F.ct >= 4)): o.append(f'  {lab}: {int(m.sum())} · {f(F[m])}')
        tiers(F[F.ct >= 3], f, '3+ conference tournament games', o); out['bb2'] = o
        o = [f'5 EARLY CONFERENCE TOURNAMENT LOSERS IN THE NCAA (lost their only conference tournament game; first NCAA game)']
        for lab, m in (('lost its first conference tournament game', F.early), ('won its conference tournament', F.champ), ('everyone else', ~F.early & ~F.champ)): o.append(f'  {lab}: {int(m.sum())} · {f(F[m])}')
        tiers(F[F.early], f, 'early losers', o)
        ex = F[F.early].sort_values('season').tail(8); o.append('  latest: ' + ', '.join(f'{n} {int(s)}' for n, s in zip(ex.tn, ex.season))); out['bb5'] = o
    except Exception as e: out['bb2'] = [f'2/5 failed: {e!r}']
    try:
        s = frame('bb_stats')
        A = pd.DataFrame({'pid': pick(s, 'athleteId').astype(str), 'season': num(pick(s, 'season', '_year')), 'tid': pick(s, 'teamId').astype(str), 'team': pick(s, 'team'), 'name': pick(s, 'name'), 'min': num(pick(s, 'minutes'))})
        A = A[A['min'] > 0].sort_values('min', ascending=False).drop_duplicates(['pid', 'season'])
        RO = bbyears.roster_rows(); R = bbyears.recruits(); Fs = bbyears.first_season(A.pid, A.season, RO, R); R, rc = bbyears.link(A, Fs, R, log)
        R = R.sort_values(['stars', 'rating'], ascending=False).drop_duplicates('pid').set_index('pid')
        A['f'] = A.pid.map(Fs); A['yr'] = A.season - A.f + 1; A['stars'] = A.pid.map(R.stars); A['fr5'] = (A.yr == 1) & (A.stars >= 5)
        tot = A.groupby(['tid', 'season'])['min'].sum(); fr = A[A.fr5].groupby(['tid', 'season'])['min'].sum(); sh = (fr / tot).fillna(0)
        N['oad'] = [sh.get((t, s_), 0) for t, s_ in zip(N.t, N.season)]
        o = [f'7 ONE-AND-DONE TEAMS IN MARCH (NCAA games; five-star freshmen\'s share of the team\'s minutes): five-star freshman seasons found {int(A.fr5.sum())}']
        for lab, m in (('25%+', N.oad >= .25), ('10–25%', N.oad.between(.1, .25, inclusive='left')), ('under 10% but some', (N.oad > 0) & (N.oad < .1)), ('none', N.oad == 0)): o.append(f'  {lab}: {int(m.sum())} · {f(N[m])}')
        big = N[N.oad >= .1]; same = N[(N.oad == 0) & N.seed.isin(big.seed.unique())]
        o.append(f'  10%+ by seed 1–4: {f(big[big.seed <= 4])} · no five-star freshmen, seeds 1–4: {f(N[(N.oad == 0) & (N.seed <= 4)])}')
        ex = big.drop_duplicates(['t', 'season']).sort_values('season').tail(10); o.append('  e.g. ' + ', '.join(f'{n} {int(s_)}' for n, s_ in zip(ex.tn, ex.season)))
        # Dec 7 (the owner, 6:2x pm: "Run them by tier"): rule 15's four ways
        tiers(big, f, '10%+ of minutes to five-star freshmen', o); tiers(big[big.seed <= 4], f, '1–4 seeds, 10%+', o); tiers(N[(N.oad == 0) & (N.seed <= 4)], f, '1–4 seeds, none', o)
        out['bb7'] = o
    except Exception as e: out['bb7'] = [f'7 failed: {e!r}']
    try:
        RV = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cbb-rivalries.json')))['r']
        pairs = {frozenset((str(r.get('aId')), str(r.get('bId')))) for r in RV if r.get('aId') and r.get('bId')}
        L = T[T.cv.notna()]; Z = L[[frozenset((t, o_)) in pairs for t, o_ in zip(L.t, L.o)] & (L.line > 0)]
        o = [f'18 RIVALRY UNDERDOGS ({len(pairs)} rivalries from the site\'s list; the underdog, with a line): {len(Z)}',
             f'  every other underdog: covered {cov(L[(L.line > 0)].cv)}', f'  rivalry underdogs at home: {cov(Z[Z.home].cv)} · on the road: {cov(Z[~Z.home & ~Z.neutral].cv)} · 7+ point dogs: {cov(Z[Z.line >= 7].cv)}']
        tiers(Z, lambda d: f'covered {cov(d.cv)}', 'rivalry underdogs', o); out['bb18'] = o
    except Exception as e: out['bb18'] = [f'18 failed: {e!r}']
    for k in sorted(out, key=lambda x: int(x[2:])):
        for l in out[k]: log(l)
        note(k, out[k])
