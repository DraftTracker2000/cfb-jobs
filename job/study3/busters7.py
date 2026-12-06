# Basketball Data Busters, list 2, college half (Dec 6, 2026 — the owner, 1:02 am: "and then run the data busters you listed before this list as
# well"). STUDY ONLY: prints aggregate tables, writes nothing to the site. Prediction first (rule 12): every tag is known before tip-off, scored
# against the closing line (52.4% to break even) and the wins the line expected. By tier (rule 15): high-majors and the rest, and by matchup.
#  c1 a top-25 team after its first loss          c2 after a big jump in the AP poll         c3 home underdogs in conference play
#  c4 revenge: the second meeting after a loss     c5 NCAA tournament games and the total      c6 NCAA teams playing in their home state
#  c7 the first game after the holiday break      c8 offensive-rebounding underdogs           c9 First Four winners in the round of 64
#  c10 a hot three-point night, the next game     c11 mid-majors with a road win at a high-major, in the NCAA
import numpy as np, pandas as pd
from load import frame, answers, pick, num
from tiers2 import note
from busters5 import cov, su, tiers
from busters6 import games, xw, hmj

def totals():
    l2 = frame('bb_lines', flat=False); OU = {}
    for gid, LL in zip(pick(l2, 'gameId'), pick(l2, 'lines')):
        if not isinstance(LL, list) or not LL: continue
        c = [x for x in LL if 'consensus' in str(x.get('provider', '')).lower()] or LL
        v = [x.get('overUnder') for x in c if x.get('overUnder') is not None]
        if v: OU[str(gid)] = float(np.mean([float(a) for a in v]))
    return OU

def polls(T, log):
    """each team's AP rank going into each game: the latest AP poll released before tip-off"""
    rk = frame('bb_rankings')
    log('rankings columns: ' + ', '.join(sorted(c for c in rk.columns if not c.startswith('_')))[:400])
    R = pd.DataFrame({'season': num(pick(rk, 'season', '_year')), 'week': num(pick(rk, 'week')), 'poll': pick(rk, 'pollType', 'poll').astype(str),
                      't': pick(rk, 'teamId').astype(str), 'rank': num(pick(rk, 'ranking', 'rank'))})
    dc = next((c for c in ('pollDate', 'date', 'firstGameStart') if c in rk.columns), None)
    R = R[R.poll.str.contains('AP', na=False)].copy()
    if dc:
        R['d'] = pd.to_datetime(rk.loc[R.index, dc], errors='coerce', utc=True); how = f'poll dates from {dc}'
    else:   # no date on the poll: week 1 = the preseason poll, released before the season's first game; each later poll a week apart
        s0 = T.groupby('season').date.min(); R['d'] = [s0.get(s) + pd.Timedelta(days=7 * (w - 1)) - pd.Timedelta(days=1) if pd.notna(s0.get(s)) else pd.NaT for s, w in zip(R.season, R.week)]
        how = 'poll dates from the week number (week 1 = before the first game, then a week apart)'
    log(f'AP polls: {len(R)} rows, {R.season.nunique()} seasons · {how}')
    R = R.dropna(subset=['d']); R['d'] = pd.to_datetime(R.d, utc=True).dt.tz_convert(None); return R

def run(reg, log, D):
    B, T = games(); out = {}
    T = T.sort_values(['date']).reset_index(drop=True)
    L = T[T.cv.notna()]; reg_ = ~T.st.str.startswith('post')
    f = lambda z: f'covered {cov(z.cv)} · {xw(z)}'
    fc = lambda z: f'covered {cov(z.cv)}'
    g = T.groupby(['t', 'season'])
    T['n'] = g.cumcount(); T['prev_m'] = g.m.shift(1); T['prev_d'] = g.date.shift(1)
    T['losses_before'] = g.m.transform(lambda x: (x < 0).astype(int).cumsum().shift(1).fillna(0))
    T['wins_before'] = g.m.transform(lambda x: (x > 0).astype(int).cumsum().shift(1).fillna(0))
    # ---------- c1 and c2: AP poll ----------
    try:
        R = polls(T, log); RK = {}
        for (t, s), d in R.sort_values('d').groupby(['t', 'season']): RK[(t, s)] = (d.d.values, d['rank'].values)
        WK = {s: np.sort(d.d.unique()).astype('datetime64[ns]') for s, d in R.groupby('season')}
        def rank_at(t, s, dt):
            x = RK.get((t, s));
            if x is None: return np.nan
            i = np.searchsorted(x[0], np.datetime64(dt.tz_convert(None)), side='right') - 1
            if i < 0: return np.nan
            # ranked only if this team was in the latest poll released before the game
            W = WK.get(s, np.array([], dtype='datetime64[ns]')); j = np.searchsorted(W, np.datetime64(dt.tz_convert(None)), side='right') - 1
            return x[1][i] if j >= 0 and x[0][i] == W[j] else np.nan
        def prev_rank(t, s, dt):   # rank in the poll before the latest one
            x = RK.get((t, s)); W = WK.get(s, np.array([], dtype='datetime64[ns]'))
            if not len(W): return np.nan
            j = np.searchsorted(W, np.datetime64(dt.tz_convert(None)), side='right') - 1
            if j < 1 or x is None: return np.nan
            k = np.where(x[0] == W[j - 1])[0]; return x[1][k[0]] if len(k) else 99
        T['rk'] = [rank_at(t, s, d) for t, s, d in zip(T.t, T.season, T.date)]
        Z = T[T.cv.notna() & reg_ & T.rk.notna()]
        fl = Z[(Z.prev_m < 0) & (Z.losses_before == 1) & (Z.wins_before >= 3)]
        o = [f'C1 A TOP-25 TEAM AFTER ITS FIRST LOSS (ranked going in, lost for the first time last game after 3+ wins), regular season with a line: {len(fl)}',
             f'  ranked, after any other loss: {cov(Z[(Z.prev_m < 0) & ~Z.index.isin(fl.index)].cv)} · ranked, after a win: {cov(Z[Z.prev_m > 0].cv)}',
             f'  top 10 after the first loss: {fc(fl[fl.rk <= 10])} · 11–25: {fc(fl[fl.rk > 10])} · won {su(fl.m)}']
        tiers(fl, f, 'first loss', o)
        ex = fl.sort_values('date').tail(8); o.append('  latest: ' + ', '.join(f'{n} {int(s)} vs {on}' for n, s, on in zip(ex.tn, ex.season, ex.on))); out['c1'] = o
        T['prk'] = [prev_rank(t, s, d) if pd.notna(r) else np.nan for t, s, d, r in zip(T.t, T.season, T.date, T.rk)]
        T['jump'] = T.prk - T.rk   # places climbed in the latest poll (unranked before = 26)
        T.loc[T.prk == 99, 'jump'] = 26 - T.rk
        # only the first game after each poll
        T['pollwk'] = [np.searchsorted(WK.get(s, np.array([], dtype='datetime64[ns]')), np.datetime64(d.tz_convert(None)), side='right') for s, d in zip(T.season, T.date)]
        T['firstafter'] = ~T.duplicated(['t', 'season', 'pollwk'])
        Z = T[T.cv.notna() & reg_ & T.rk.notna() & T.firstafter & T.jump.notna()]
        o = [f'C2 AFTER A BIG JUMP IN THE AP POLL (the first game after the poll; regular season with a line): {len(Z)} ranked team-games']
        for lab, m in (('climbed 6+ places (ranked before)', (Z.jump >= 6) & (Z.prk != 99)), ('newly ranked', Z.prk == 99), ('climbed 1–5', Z.jump.between(1, 5)), ('same', Z.jump == 0), ('dropped', Z.jump < 0)):
            o.append(f'  {lab}: {int(m.sum())} · {fc(Z[m])}')
        tiers(Z[(Z.jump >= 6) & (Z.prk != 99)], fc, 'climbed 6+', o); tiers(Z[Z.prk == 99], fc, 'newly ranked', o); out['c2'] = o
    except Exception as e: out['c1'] = [f'c1/c2 failed: {e!r}']
    # ---------- c3 home underdogs in conference play ----------
    try:
        Z = L[L.cg & L.home & (L.line > 0) & ~L.st.str.startswith('post')]
        o = [f'C3 HOME UNDERDOGS IN CONFERENCE PLAY (regular season with a line): {len(Z)}', f'  road underdogs in conference play: {fc(L[L.cg & ~L.home & ~L.neutral & (L.line > 0) & ~L.st.str.startswith("post")])}',
             f'  home dogs of 1–4.5: {fc(Z[Z.line < 5])} · 5–9.5: {fc(Z[Z.line.between(5, 9.5)])} · 10+: {fc(Z[Z.line >= 10])} · won {su(Z.m)}']
        for lab, m in (('Dec–Jan', Z.mon.isin([12, 1])), ('Feb–Mar', Z.mon.isin([2, 3]))): o.append(f'  {lab}: {fc(Z[m])}')
        tiers(Z, f, 'home dogs, conference', o); out['c3'] = o
    except Exception as e: out['c3'] = [f'c3 failed: {e!r}']
    # ---------- c4 revenge ----------
    try:
        T['meet'] = T.groupby(['t', 'o', 'season']).cumcount(); T['meet_prev_m'] = T.groupby(['t', 'o', 'season']).m.shift(1)
        Z = T[T.cv.notna() & (T.meet == 1) & reg_]
        o = [f'C4 THE SECOND MEETING (same season, regular season with a line): {len(Z)} team-games']
        for lab, m in (('lost the first by 15+', Z.meet_prev_m <= -15), ('lost the first by 1–14', Z.meet_prev_m.between(-14, -1)), ('won the first by 1–14', Z.meet_prev_m.between(1, 14)), ('won the first by 15+', Z.meet_prev_m >= 15)):
            o.append(f'  {lab}: {int(m.sum())} · {fc(Z[m])}')
        tiers(Z[Z.meet_prev_m <= -15], f, 'revenge after a 15+ loss', o)
        ex = Z[Z.meet_prev_m <= -15].sort_values('date').tail(6); o.append('  latest: ' + ', '.join(f'{n} vs {on} {int(s)}' for n, on, s in zip(ex.tn, ex.on, ex.season))); out['c4'] = o
    except Exception as e: out['c4'] = [f'c4 failed: {e!r}']
    # ---------- c5 NCAA games and the total ----------
    try:
        OU = totals(); B['ou'] = B.gid.map(OU); B['tot'] = B.hp + B.ap
        B['ncaa'] = B.tour.str.contains('NCAA', case=False, na=False) & B.st.str.startswith('post')
        Z = B[B.ncaa & B.ou.notna()]; d = Z.tot - Z.ou
        Rg = B[~B.st.str.startswith('post') & B.ou.notna()]; dr = Rg.tot - Rg.ou
        un = lambda x: f'{int((x < 0).sum())} unders – {int((x > 0).sum())} overs ({100 * (x < 0).sum() / max(1, (x != 0).sum()):.1f}% under, {x.mean():+.1f} points)'
        o = [f'C5 NCAA TOURNAMENT GAMES AND THE TOTAL (with a closing total): {len(Z)} games', f'  NCAA: {un(d)}', f'  every regular-season game: {un(dr)}',
             f'  neutral-site regular-season games: {un((B.tot - B.ou)[B.neutral & ~B.st.str.startswith("post") & B.ou.notna()])}']
        Z = Z.assign(pw=[hmj(c, s) for c, s in zip(Z.hc, Z.season)], opw=[hmj(c, s) for c, s in zip(Z.ac, Z.season)])
        for lab, m in (('high-major vs high-major', Z.pw & Z.opw), ('both outside', ~Z.pw & ~Z.opw), ('one of each', Z.pw ^ Z.opw)): o.append(f'  {lab} ({100 * m.mean():.0f}%): {un((Z.tot - Z.ou)[m])}')
        for lab, m in (('total under 135', Z.ou < 135), ('135–145', Z.ou.between(135, 145)), ('over 145', Z.ou > 145)): o.append(f'  {lab}: {un((Z.tot - Z.ou)[m])}')
        for lab, m in (('2014–2019', Z.season <= 2019), ('2021–2026', Z.season >= 2021)): o.append(f'  {lab}: {un((Z.tot - Z.ou)[m])}')
        out['c5'] = o
    except Exception as e: out['c5'] = [f'c5 failed: {e!r}']
    # ---------- c6 NCAA teams playing in their home state ----------
    try:
        g = frame('bb_games'); stc = next((c for c in ('venueState', 'state', 'venue.state') if c in g.columns), None)
        log('games location columns: ' + ', '.join(c for c in g.columns if any(k in c.lower() for k in ('venue', 'city', 'state', 'location'))))
        if not stc: raise ValueError('no venue state in the games file')
        VS = dict(zip(pick(g, 'id').astype(str), g[stc].astype(str)))
        T['vs'] = T.gid.map(VS)
        H = T[T.home & reg_ & T.vs.notna() & (T.vs != 'nan')]; home_st = H.groupby('t').vs.agg(lambda x: x.value_counts().index[0])
        T['hst'] = T.t.map(home_st)
        N = T[T.ncaa & (T.cv.notna() | T.exp.notna())].copy(); N['instate'] = (N.vs == N.hst) & N.vs.notna()
        N['oinst'] = np.array([(v == home_st.get(o_)) for v, o_ in zip(N.vs, N.o)], dtype=bool)
        o = [f'C6 NCAA TEAMS PLAYING IN THEIR HOME STATE (venue state = the state of the team\'s home games): {int(N.instate.sum())} team-games of {len(N)}']
        for lab, m in (('in its home state, opponent not', N.instate & ~N.oinst), ('both in their home state', N.instate & N.oinst), ('away from home state, opponent in its', ~N.instate & N.oinst), ('neither', ~N.instate & ~N.oinst)):
            o.append(f'  {lab}: {int(m.sum())} · {f(N[m])}')
        tiers(N[N.instate & ~N.oinst], f, 'in-state edge', o)
        ex = N[N.instate & ~N.oinst].sort_values('date').tail(8); o.append('  latest: ' + ', '.join(f'{n} {int(s)} ({v})' for n, s, v in zip(ex.tn, ex.season, ex.vs))); out['c6'] = o
    except Exception as e: out['c6'] = [f'c6 failed: {e!r}']
    # ---------- c7 the first game after the holiday break ----------
    try:
        T['gap'] = (T.date - T.prev_d).dt.days
        md = T.date.dt.tz_convert('America/New_York'); T['md'] = md.dt.month * 100 + md.dt.day
        hol = T.cv.notna() & reg_ & (T.gap >= 7) & ((T.md >= 1220) | (T.md <= 108)) & (T.n > 3)
        Z = T[hol]
        o = [f'C7 THE FIRST GAME AFTER THE HOLIDAY BREAK (7+ days off, Dec 20 – Jan 8; regular season with a line): {len(Z)}',
             f'  every other game with 7+ days off: {fc(T[T.cv.notna() & reg_ & (T.gap >= 7) & ~hol & (T.n > 3)])} · 2–6 days off: {fc(T[T.cv.notna() & reg_ & T.gap.between(2, 6)])}',
             f'  home after the break: {fc(Z[Z.home])} · road: {fc(Z[~Z.home & ~Z.neutral])} · favorites: {fc(Z[Z.line < 0])} · underdogs: {fc(Z[Z.line > 0])}']
        tiers(Z, fc, 'after the holiday break', o); out['c7'] = o
    except Exception as e: out['c7'] = [f'c7 failed: {e!r}']
    # ---------- c8 and c10: from the team box scores ----------
    try:
        rows = []
        for path, Lb in answers('bb_tgames'):
            for r in Lb or []:
                if isinstance(r, dict): rows.append(pd.json_normalize(r).iloc[0].to_dict())
        TB = pd.DataFrame(rows)
        col = lambda *ks: next((c for c in TB.columns if all(k.lower() in c.lower() for k in ks)), None)
        orb, odrb = col('teamStats', 'rebounds', 'offensive'), col('opponentStats', 'rebounds', 'defensive')
        tpm, tpa = col('teamStats', 'threePoint', 'made'), col('teamStats', 'threePoint', 'attempted')
        log(f'box columns: oreb={orb} opp dreb={odrb} 3pm={tpm} 3pa={tpa}')
        TB['gid'] = TB['gameId'].astype(str); TB['t'] = TB['teamId'].astype(str); TB['season'] = num(TB['season'])
        for k, c in (('orb', orb), ('odrb', odrb), ('tpm', tpm), ('tpa', tpa)): TB[k] = num(TB[c]) if c else np.nan
        S = TB.groupby(['t', 'season']).agg(orb=('orb', 'sum'), odrb=('odrb', 'sum')).reset_index(); S['orp'] = S.orb / (S.orb + S.odrb)
        S['q'] = S.groupby('season').orp.transform(lambda x: pd.qcut(x.rank(method='first'), 3, labels=False)); K = S.set_index(['t', 'season'])
        N = T[T.ncaa & (T.line > 0)].copy(); N['q'] = [K.q.get((t, s), np.nan) for t, s in zip(N.t, N.season)]
        o = [f'C8 OFFENSIVE-REBOUNDING UNDERDOGS IN MARCH (NCAA underdogs, offensive rebound rate in thirds within each season): {int(N.q.notna().sum())}']
        for q, lab in ((2, 'best third on the offensive glass'), (1, 'middle'), (0, 'worst third')): o.append(f'  {lab}: {int((N.q == q).sum())} · {f(N[N.q == q])}')
        tiers(N[N.q == 2], f, 'glass-crashing underdogs', o)
        # same ilk, regular season: underdogs in February–March conference games (the rate from the whole season, so this part looks ahead a little)
        Rr = T[T.cv.notna() & reg_ & (T.line > 0) & T.mon.isin([2, 3])].copy(); Rr['q'] = [K.q.get((t, s), np.nan) for t, s in zip(Rr.t, Rr.season)]
        o.append(f'  regular-season underdogs, Feb–Mar: best third {fc(Rr[Rr.q == 2])} · worst third {fc(Rr[Rr.q == 0])} (season rate includes these games)'); out['c8'] = o
        # c10 hot three-point night
        TB = TB.merge(T[['gid', 't', 'season', 'date']], on=['gid', 't', 'season'], how='inner').sort_values('date')
        TB['p3'] = TB.tpm / TB.tpa
        TB['cum_m'] = TB.groupby(['t', 'season']).tpm.transform(lambda x: x.shift(1).cumsum()); TB['cum_a'] = TB.groupby(['t', 'season']).tpa.transform(lambda x: x.shift(1).cumsum())
        TB['p3_before'] = TB.cum_m / TB.cum_a
        TB['hot'] = (TB.tpa >= 15) & (TB.p3 >= TB.p3_before + .15) & (TB.cum_a >= 60)
        TB['cold'] = (TB.tpa >= 15) & (TB.p3 <= TB.p3_before - .15) & (TB.cum_a >= 60)
        TB['nxt_hot'] = TB.groupby(['t', 'season']).hot.shift(1); TB['nxt_cold'] = TB.groupby(['t', 'season']).cold.shift(1); TB['nxt_p3'] = TB.p3
        J = T.merge(TB[['gid', 't', 'nxt_hot', 'nxt_cold', 'p3', 'p3_before']], on=['gid', 't'], how='inner')
        Z = J[J.cv.notna() & ~J.st.str.startswith('post')]
        o = [f'C10 THE GAME AFTER A HOT THREE-POINT NIGHT (15+ threes tried, 15+ points over the team\'s own rate so far): {int((Z.nxt_hot == True).sum())} next games with a line',
             f'  after a hot night: {fc(Z[Z.nxt_hot == True])} · shot {100 * Z[Z.nxt_hot == True].p3.mean():.1f}% from three (own rate going in {100 * Z[Z.nxt_hot == True].p3_before.mean():.1f}%)',
             f'  after a cold night: {fc(Z[Z.nxt_cold == True])} · shot {100 * Z[Z.nxt_cold == True].p3.mean():.1f}% (rate going in {100 * Z[Z.nxt_cold == True].p3_before.mean():.1f}%)',
             f'  everyone else: {fc(Z[(Z.nxt_hot != True) & (Z.nxt_cold != True)])}']
        tiers(Z[Z.nxt_hot == True], fc, 'after a hot three-point night', o); out['c10'] = o
    except Exception as e: out['c8'] = [f'c8/c10 failed: {e!r}']
    # ---------- c9 First Four winners ----------
    try:
        N = T[T.ncaa].copy(); r1 = N[(N.seed + N.oseed) == 17]; r1d = r1.groupby('season').date.min()
        N['ff'] = [d < r1d.get(s) - pd.Timedelta(hours=12) if pd.notna(r1d.get(s)) else False for d, s in zip(N.date, N.season)]
        ffw = N[N.ff & (N.m > 0)]; nx = []
        for t, s in zip(ffw.t, ffw.season):
            z = N[(N.t == t) & (N.season == s) & ~N.ff].sort_values('date').head(1); nx.append(z)
        Z = pd.concat(nx) if nx else N.head(0)
        o = [f'C9 FIRST FOUR WINNERS IN THE ROUND OF 64: {len(Z)} games ({int(N.ff.sum() / 2)} First Four games found, 2011 on)', f'  First Four winners: {f(Z)} · won {su(Z.m)} · line {Z.line.mean():+.1f}',
             f'  every other team seeded 11–16 in round one: {f(r1[r1.seed.between(11, 16) & ~r1.set_index(["t", "season"]).index.isin(list(zip(Z.t, Z.season)))])}',
             f'  11 seeds from the First Four: {f(Z[Z.seed == 11])} · 16 seeds: {f(Z[Z.seed == 16])}']
        tiers(Z, f, 'First Four winners', o)
        ex = Z.sort_values('date').tail(8); o.append('  latest: ' + ', '.join(f'{n} {int(s)} ({"won" if m > 0 else "lost"})' for n, s, m in zip(ex.tn, ex.season, ex.m))); out['c9'] = o
    except Exception as e: out['c9'] = [f'c9 failed: {e!r}']
    # ---------- c11 mid-majors with a road win at a high-major ----------
    try:
        RW = T[reg_ & ~T.pw & T.opw & ~T.home & ~T.neutral & (T.m > 0) & ~T.cg]
        had = set(zip(RW.t, RW.season))
        N = T[T.ncaa & ~T.pw & (T.cv.notna() | T.exp.notna())].copy(); N['rw'] = np.array([(t, s) in had for t, s in zip(N.t, N.season)], dtype=bool)
        o = [f'C11 MID-MAJORS WITH A NONCONFERENCE ROAD WIN AT A HIGH-MAJOR, IN THE NCAA: {int(N.rw.sum())} team-games ({len(had)} team-seasons with such a win)']
        for lab, m in (('had the road win', N.rw), ('didn\'t', ~N.rw)): o.append(f'  {lab}: {int(m.sum())} · {f(N[m])}')
        o.append(f'  against high-majors in the NCAA: had it {f(N[N.rw & N.opw])} · didn\'t {f(N[~N.rw & N.opw])}')
        o.append(f'  as underdogs: had it {f(N[N.rw & (N.line > 0)])} · didn\'t {f(N[~N.rw & (N.line > 0)])}')
        ex = N[N.rw].drop_duplicates(['t', 'season']).sort_values('season').tail(8); o.append('  e.g. ' + ', '.join(f'{n} {int(s)}' for n, s in zip(ex.tn, ex.season))); out['c11'] = o
    except Exception as e:
        import traceback; out['c11'] = [f'c11 failed: {e!r} ' + ' | '.join(traceback.format_exc().splitlines()[-8:])[:900]]
    for k in sorted(out, key=lambda x: int(x[1:])):
        for l in out[k]: log(l)
        note(k, out[k])


RN = {0: 'First Four', 1: 'round of 64', 2: 'round of 32', 3: 'Sweet 16', 4: 'Elite Eight', 5: 'Final Four', 6: 'title game'}

def rounds(T):
    """each NCAA game's round: the First Four is before the first round-of-64 game (seeds adding to 17); after that, a team's nth game is round n"""
    N = T[T.ncaa].sort_values('date').copy(); r1 = N[(N.seed + N.oseed) == 17].groupby('season').date.min()
    N['ff'] = np.array([bool(pd.notna(r1.get(s)) and d < r1.get(s) - pd.Timedelta(hours=12)) for d, s in zip(N.date, N.season)], dtype=bool)
    M = N[~N.ff].copy(); M['rnd'] = M.groupby(['t', 'season']).cumcount() + 1
    R = M.groupby('gid').rnd.max().to_dict(); R.update({g: 0 for g in N[N.ff].gid}); return R

def run_b(reg, log, D):
    """Dec 6, 1:26 am — the owner: "playoff and tournaments should be looked at as a whole and then by round". Every NCAA test of Dec 5–6, by round."""
    import bbyears
    B, T = games(); out = {}
    f = lambda z: f'covered {cov(z.cv)} · {xw(z)}'
    R = rounds(T); T['rnd'] = T.gid.map(R); N = T[T.ncaa].copy()
    log('NCAA games by round: ' + ' · '.join(f'{RN[r]} {int((N.rnd == r).sum() / 2)}' for r in range(7)) + f' · no round {int(N.rnd.isna().sum())}')
    def by_round(Z, fn, lab, o, groups=((1,), (2,), (3,), (4,), (5, 6))):
        for g in groups:
            z = Z[Z.rnd.isin(g)]; o.append(f'  {lab} · {" + ".join(RN[r] for r in g)}: {len(z)} · {fn(z)}')
        z = Z[Z.rnd >= 3]; o.append(f'  {lab} · Sweet 16 on: {len(z)} · {fn(z)}')
    # C5 under by round
    try:
        OU = totals(); B['ou'] = B.gid.map(OU); B['tot'] = B.hp + B.ap; B['rnd'] = B.gid.map(R)
        Z = B[B.rnd.notna() & B.ou.notna()].copy(); Z['d'] = Z.tot - Z.ou
        un = lambda x: f'{int((x.d < 0).sum())} unders – {int((x.d > 0).sum())} overs ({100 * (x.d < 0).sum() / max(1, (x.d != 0).sum()):.1f}% under, {x.d.mean():+.1f} points)'
        o = [f'C5R NCAA GAMES AND THE TOTAL, BY ROUND: {len(Z)} games · all {un(Z)}']
        for r in range(7): o.append(f'  {RN[r]}: {int((Z.rnd == r).sum())} · {un(Z[Z.rnd == r])}')
        o.append(f'  Sweet 16 on: {un(Z[Z.rnd >= 3])}')
        for lab, m in (('2014–2019', Z.season <= 2019), ('2021–2026', Z.season >= 2021)):
            o.append(f'  {lab} · round of 64 {un(Z[m & (Z.rnd == 1)])} · round of 32 {un(Z[m & (Z.rnd == 2)])} · Sweet 16 on {un(Z[m & (Z.rnd >= 3)])}')
        out['c5'] = o
    except Exception as e: out['c5'] = [f'c5r failed: {e!r}']
    # C6 home state, C8 glass dogs, C11 mid-majors
    try:
        g = frame('bb_games'); VS = dict(zip(pick(g, 'id').astype(str), g['state'].astype(str)))
        T['vs'] = T.gid.map(VS); H = T[T.home & ~T.st.str.startswith('post') & T.vs.notna() & (T.vs != 'nan')]; hs = H.groupby('t').vs.agg(lambda x: x.value_counts().index[0])
        N = T[T.ncaa].copy(); N['ins'] = np.array([(v == hs.get(t)) for v, t in zip(N.vs, N.t)], bool); N['oins'] = np.array([(v == hs.get(o_)) for v, o_ in zip(N.vs, N.o)], bool)
        Z = N[N.ins & ~N.oins]; o = [f'C6R NCAA TEAMS IN THEIR HOME STATE, BY ROUND: all {len(Z)} · {f(Z)}']; by_round(Z, f, 'in its home state', o, ((0, 1), (2,), (3, 4, 5, 6))); out['c6'] = o
    except Exception as e: out['c6'] = [f'c6r failed: {e!r}']
    try:
        rows = []
        for path, Lb in answers('bb_tgames'):
            for r in Lb or []:
                if isinstance(r, dict): rows.append(pd.json_normalize(r).iloc[0].to_dict())
        TB = pd.DataFrame(rows); col = lambda *ks: next((c for c in TB.columns if all(k.lower() in c.lower() for k in ks)), None)
        poss = next((c for c in TB.columns if c.startswith('teamStats') and 'possessions' in c.lower()), None) or next((c for c in TB.columns if 'pace' in c.lower()), None)
        tov = next((c for c in TB.columns if c.startswith('teamStats.turnovers') and c.endswith('total')), None) or next((c for c in TB.columns if c.startswith('teamStats.turnovers')), None)
        TB['t'] = TB['teamId'].astype(str); TB['season'] = num(TB['season'])
        TB['p'] = num(TB[poss]); TB['to'] = num(TB[tov]); TB['orb'] = num(TB[col('teamStats', 'rebounds', 'offensive')]); TB['odrb'] = num(TB[col('opponentStats', 'rebounds', 'defensive')])
        S = TB.groupby(['t', 'season']).agg(p=('p', 'mean'), to=('to', 'sum'), pp=('p', 'sum'), orb=('orb', 'sum'), odrb=('odrb', 'sum')).reset_index()
        S['tor'] = S.to / S.pp; S['orp'] = S.orb / (S.orb + S.odrb)
        for k, c in (('pq', 'p'), ('tq', 'tor'), ('oq', 'orp')): S[k] = S.groupby('season')[c].transform(lambda x: pd.qcut(x.rank(method='first'), 3, labels=False))
        K = S.set_index(['t', 'season']); U = N[N.line > 0].copy()
        for k in ('pq', 'tq', 'oq'): U[k] = [K[k].get((t, s), np.nan) for t, s in zip(U.t, U.season)]
        for key, q, lab, nm in (('bb3', ('pq', 0), 'slowest third', '3R SLOW-TEMPO UNDERDOGS'), ('bb4', ('tq', 0), 'fewest turnovers', '4R CAREFUL UNDERDOGS'), ('c8', ('oq', 2), 'best on the glass', 'C8R GLASS-CRASHING UNDERDOGS')):
            Z = U[U[q[0]] == q[1]]; o = [f'{nm} IN THE NCAA, BY ROUND ({lab}): all {len(Z)} · {f(Z)}']
            by_round(Z, f, 'all', o, ((0, 1), (2,), (3, 4, 5, 6))); Zh = Z[Z.pw]; o.append(f'  high-majors: all {len(Zh)} · {f(Zh)}'); by_round(Zh, f, 'high-majors', o, ((0, 1), (2,), (3, 4, 5, 6)))
            out[key] = o
    except Exception as e: out['bb3'] = [f'3/4/8 by round failed: {e!r}']
    try:
        RW = T[~T.st.str.startswith('post') & ~T.pw & T.opw & ~T.home & ~T.neutral & (T.m > 0) & ~T.cg]; had = set(zip(RW.t, RW.season))
        Z = N[~N.pw & np.array([(t, s) in had for t, s in zip(N.t, N.season)], bool)]; Zn = N[~N.pw & ~np.array([(t, s) in had for t, s in zip(N.t, N.season)], bool)]
        o = [f'C11R MID-MAJORS WITH A ROAD WIN AT A HIGH-MAJOR, BY ROUND: all {len(Z)} · {f(Z)}']; by_round(Z, f, 'had it', o, ((0, 1), (2,), (3, 4, 5, 6))); by_round(Zn, f, 'didn\'t', o, ((0, 1), (2,), (3, 4, 5, 6))); out['c11'] = o
    except Exception as e: out['c11'] = [f'c11r failed: {e!r}']
    try:
        s = frame('bb_stats')
        A = pd.DataFrame({'pid': pick(s, 'athleteId').astype(str), 'season': num(pick(s, 'season', '_year')), 'tid': pick(s, 'teamId').astype(str), 'team': pick(s, 'team'), 'name': pick(s, 'name'), 'min': num(pick(s, 'minutes'))})
        A = A[A['min'] > 0].sort_values('min', ascending=False).drop_duplicates(['pid', 'season'])
        RO = bbyears.roster_rows(); RC = bbyears.recruits(); Fs = bbyears.first_season(A.pid, A.season, RO, RC); RC, rc = bbyears.link(A, Fs, RC, log)
        RC = RC.sort_values(['stars', 'rating'], ascending=False).drop_duplicates('pid').set_index('pid')
        A['f'] = A.pid.map(Fs); A['yr'] = A.season - A.f + 1; A['stars'] = A.pid.map(RC.stars); A['fr5'] = (A.yr == 1) & (A.stars >= 5)
        sh = (A[A.fr5].groupby(['tid', 'season'])['min'].sum() / A.groupby(['tid', 'season'])['min'].sum()).fillna(0)
        N['oad'] = [sh.get((t, s_), 0) for t, s_ in zip(N.t, N.season)]
        Z = N[(N.oad >= .1) & (N.seed <= 4)]; Zn = N[(N.oad == 0) & (N.seed <= 4)]
        o = [f'7R ONE-AND-DONE 1–4 SEEDS (five-star freshmen 10%+ of minutes), BY ROUND: all {len(Z)} · {f(Z)}']
        by_round(Z, f, 'freshman-led', o, ((1,), (2,), (3,), (4, 5, 6))); by_round(Zn, f, 'no five-star freshmen', o, ((1,), (2,), (3,), (4, 5, 6))); out['bb7'] = o
    except Exception as e: out['bb7'] = [f'7 by round failed: {e!r}']
    for k in out:
        for l in out[k]: log(l)
        note(k + 'r', out[k])


def run_c(reg, log, D):
    """Dec 6 — the older March boards by round: three-point-heavy teams, free-throw underdogs, March chaos, experience, last year's tournament
    minutes, tournament coaches. Against the closing line (2014 on) and the wins it expected; seeds from the brackets."""
    import bbyears
    B, T = games(); out = {}
    f = lambda z: f'covered {cov(z.cv)} · {xw(z)}'
    R = rounds(T); T['rnd'] = T.gid.map(R); N = T[T.ncaa & T.rnd.notna()].copy()
    RG = ((0, 1), (2,), (3,), (4, 5, 6))
    def by_round(Z, fn, lab, o):
        for g in RG:
            z = Z[Z.rnd.isin(g)]; o.append(f'  {lab} · {" + ".join(RN[r] for r in g)}: {len(z)} · {fn(z)}')
    # chaos: the worse seed's win rate, each round
    try:
        Z = N[N.seed.notna() & N.oseed.notna() & (N.seed > N.oseed)]
        o = [f'CHAOS BY ROUND (the worse seed, games between different seeds): {len(Z)}']
        for r in range(1, 7):
            z = Z[Z.rnd == r]; o.append(f'  {RN[r]}: worse seed won {int((z.m > 0).sum())} of {len(z)} ({100 * (z.m > 0).mean():.1f}%) · {xw(z)}')
        out['chaos'] = o
    except Exception as e: out['chaos'] = [f'chaos failed: {e!r}']
    # three-point share and free-throw % from the team box scores
    try:
        rows = []
        for path, Lb in answers('bb_tgames'):
            for r in Lb or []:
                if isinstance(r, dict): rows.append(pd.json_normalize(r).iloc[0].to_dict())
        TB = pd.DataFrame(rows); col = lambda *ks: next((c for c in TB.columns if all(k.lower() in c.lower() for k in ks)), None)
        ex_ = lambda c: c if c in TB.columns else None
        c3a, cfa, cftm, cfta = ex_('teamStats.threePointFieldGoals.attempted'), ex_('teamStats.fieldGoals.attempted'), ex_('teamStats.freeThrows.made'), ex_('teamStats.freeThrows.attempted')
        log(f'box: 3pa={c3a} fga={cfa} ftm={cftm} fta={cfta}')
        TB['t'] = TB['teamId'].astype(str); TB['season'] = num(TB['season'])
        for k, c in (('a3', c3a), ('fa', cfa), ('ftm', cftm), ('fta', cfta)): TB[k] = num(TB[c]) if c else np.nan
        S = TB.groupby(['t', 'season']).agg(a3=('a3', 'sum'), fa=('fa', 'sum'), ftm=('ftm', 'sum'), fta=('fta', 'sum')).reset_index()
        S['r3'] = S.a3 / S.fa; S['ft'] = S.ftm / S.fta; S['q3'] = S.groupby('season').r3.transform(lambda x: pd.qcut(x.rank(method='first'), 4, labels=False)); K = S.set_index(['t', 'season'])
        N['q3'] = [K.q3.get((t, s), np.nan) for t, s in zip(N.t, N.season)]
        Z = N[N.q3 == 3]; o = [f'THREE-HEAVY TEAMS IN THE NCAA, BY ROUND (heaviest quarter): all {len(Z)} · {f(Z)}']; by_round(Z, f, 'all', o); by_round(Z[Z.pw], f, 'high-majors', o)
        z = N[N.q3 == 0]; o.append(f'  lightest quarter · all: {f(z)}'); by_round(z, f, 'lightest', o); out['three'] = o
        N['ft'] = [K.ft.get((t, s), np.nan) for t, s in zip(N.t, N.season)]; N['oft'] = [K.ft.get((t, s), np.nan) for t, s in zip(N.o, N.season)]
        U = N[(N.seed - N.oseed >= 3) & (N.ft - N.oft >= .03)]
        o = [f'FREE-THROW UNDERDOGS, BY ROUND (seeded 3+ lines worse, 3+ points better at the line): {len(U)} · upsets {int((U.m > 0).sum())} · {f(U)}']; by_round(U, f, 'all', o); by_round(U[U.pw & U.opw], f, 'high-major vs high-major', o); out['ft'] = o
    except Exception as e: out['three'] = [f'three/ft failed: {e!r}']
    # experience and last year's tournament minutes
    try:
        s = frame('bb_stats')
        A = pd.DataFrame({'pid': pick(s, 'athleteId').astype(str), 'season': num(pick(s, 'season', '_year')), 'tid': pick(s, 'teamId').astype(str), 'team': pick(s, 'team'), 'name': pick(s, 'name'), 'min': num(pick(s, 'minutes'))})
        A = A[A['min'] > 0].sort_values('min', ascending=False).drop_duplicates(['pid', 'season'])
        RO = bbyears.roster_rows(); RC = bbyears.recruits(); Fs = bbyears.first_season(A.pid, A.season, RO, RC)
        A['f'] = A.pid.map(Fs); A['prior'] = (A.season - A.f).clip(lower=0)
        ex = A.dropna(subset=['prior']).groupby(['tid', 'season']).apply(lambda d: np.average(d.prior, weights=d['min']))
        ncaa_ts = set(zip(N.t, N.season))
        # a player's team last season
        last = A.set_index(['pid', 'season']).tid; A['ltid'] = [last.get((p, s - 1)) for p, s in zip(A.pid, A.season)]
        A['lastncaa'] = np.array([(lt, s - 1) in ncaa_ts if isinstance(lt, str) else False for lt, s in zip(A.ltid, A.season)], dtype=bool)
        tm = A[A.lastncaa].groupby(['tid', 'season'])['min'].sum(); tot = A.groupby(['tid', 'season'])['min'].sum(); tshare = (tm / tot).fillna(0)
        N['ex'] = [ex.get((t, s), np.nan) for t, s in zip(N.t, N.season)]
        N['xq'] = N.groupby('season').ex.transform(lambda x: pd.qcut(x.rank(method='first'), 3, labels=False) if x.notna().sum() >= 3 else np.nan)
        o = [f'EXPERIENCE, BY ROUND (minutes-weighted prior seasons, thirds within each tournament)']
        for q, lab in ((2, 'most experienced'), (0, 'least experienced')):
            Z = N[N.xq == q]; o.append(f'  {lab} · all: {len(Z)} · {f(Z)}'); by_round(Z, f, lab, o)
        out['exp'] = o
        N['ts'] = [tshare.get((t, s), 0) for t, s in zip(N.t, N.season)]; N['ots'] = [tshare.get((t, s), 0) for t, s in zip(N.o, N.season)]
        Z = N[(N.ts - N.ots) >= .25]
        o = [f'LAST YEAR\'S TOURNAMENT MINUTES, BY ROUND (the side with 25+ points more of its minutes from players on last year\'s NCAA teams): {len(Z)} · {f(Z)}']; by_round(Z, f, 'more experienced side', o); by_round(Z[Z.pw], f, 'high-majors', o); out['tmin'] = o
    except Exception as e:
        import traceback; out['exp'] = [f'experience failed: {e!r} ' + ' | '.join(traceback.format_exc().splitlines()[-9:])[:1500]]
    # tournament coaches: tagged on 2015–20 NCAA games against the line (4+ games), scored on 2021–26 by round
    try:
        co = frame('bb_coaches', flat=False); CO = {}
        for _, r in co.iterrows():
            for x in (r.get('seasons') or []): CO[(str(x.get('teamId')), int(x.get('season')))] = f"{r.get('firstName', '')} {r.get('lastName', '')}".strip()
        N['coach'] = [CO.get((t, int(s))) for t, s in zip(N.t, N.season)]
        E = N[(N.season <= 2020) & N.cv.notna() & N.coach.notna()].groupby('coach').cv.agg(['mean', 'size']); E = E[E['size'] >= 4].sort_values('mean')
        top, bot = set(E.tail(10).index), set(E.head(10).index)
        L2 = N[(N.season >= 2021) & N.coach.notna()]
        o = [f'TOURNAMENT COACHES, BY ROUND (tagged on 2015–20, 4+ games: {len(E)} coaches; scored 2021–26). top: {", ".join(sorted(top))}']
        for lab, S_ in (('top 10', top), ('bottom 10', bot)):
            Z = L2[L2.coach.isin(S_)]; o.append(f'  {lab} · all: {len(Z)} · {f(Z)}'); by_round(Z, f, lab, o)
        out['coach'] = o
    except Exception as e: out['coach'] = [f'coaches failed: {e!r}']
    for k in out:
        for l in out[k]: log(l)
        note('c_' + k, out[k])


def run_c2(reg, log, D):
    """Tournament coaches by round again (Dec 6): the first run matched no coaches; log the coaches file's shape, match by team id or name."""
    B, T = games(); f = lambda z: f'covered {cov(z.cv)} · {xw(z)}'
    R = rounds(T); T['rnd'] = T.gid.map(R); N = T[T.ncaa & T.rnd.notna()].copy()
    co = frame('bb_coaches', flat=False)
    log('coaches columns: ' + ', '.join(map(str, co.columns))[:300])
    r0 = co.iloc[0].to_dict() if len(co) else {}; s0 = (r0.get('seasons') or [None])[0]
    log(f'first coach: {str({k: v for k, v in r0.items() if k != "seasons"})[:200]} · first season entry: {str(s0)[:300]}')
    CO = {}
    for _, r in co.iterrows():
        nm = f"{r.get('firstName', '')} {r.get('lastName', '')}".strip() or str(r.get('name', ''))
        for x in (r.get('seasons') or []):
            if not isinstance(x, dict): continue
            yr = x.get('season', x.get('year'))
            if yr is None: continue
            for key in (x.get('teamId'), x.get('team'), x.get('school')):
                if key is not None: CO[(str(key), int(yr))] = nm
    N['coach'] = [CO.get((t, int(s))) or CO.get((n, int(s))) for t, n, s in zip(N.t, N.tn, N.season)]
    log(f'NCAA team-games with a coach: {int(N.coach.notna().sum())} of {len(N)}')
    E = N[(N.season <= 2020) & N.cv.notna() & N.coach.notna()].groupby('coach').cv.agg(['mean', 'size']); E = E[E['size'] >= 4].sort_values('mean')
    top, bot = list(E.tail(10).index), list(E.head(10).index)
    L2 = N[(N.season >= 2021) & N.coach.notna()]
    o = [f'TOURNAMENT COACHES, BY ROUND (tagged on 2015–20 NCAA games against the line, 4+ games: {len(E)} coaches; scored 2021–26)', f'  top 10: {", ".join(top)}', f'  bottom 10: {", ".join(bot)}']
    for lab, S_ in (('top 10', set(top)), ('bottom 10', set(bot))):
        Z = L2[L2.coach.isin(S_)]; o.append(f'  {lab} · all: {len(Z)} · {f(Z)}')
        for g in ((0, 1), (2,), (3,), (4, 5, 6)):
            z = Z[Z.rnd.isin(g)]; o.append(f'  {lab} · {" + ".join(RN[r] for r in g)}: {len(z)} · {f(z)}')
    for l in o: log(l)
    note('c_coach2', o)
