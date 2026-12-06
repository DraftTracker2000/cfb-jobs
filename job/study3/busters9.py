# Betting Data Busters, college basketball half (Dec 6, 2026 — the owner, 8:28 am: "run the data busters"). STUDY ONLY: prints tables.
# Prediction first (rule 12): everything is known before tip-off. By tier (rule 15): high-majors, the rest, and by matchup.
#  h1 two slow teams and the total: both teams in the slowest quarter of D-I by possessions a game so far this season (5+ games each)
#  h2 the letdown: the game after beating a ranked team (an unranked team after the upset, a ranked team after a ranked win)
import numpy as np, pandas as pd
from load import answers, num
from busters5 import cov, su, tiers
from busters6 import games, xw
from busters7 import totals, polls

def run(reg, log, D):
    B, T = games(); T = T.sort_values('date').reset_index(drop=True); out = {}
    OU = totals(); B['ou'] = B.gid.map(OU); B['tot'] = B.hp + B.ap; B['over'] = B.tot - B.ou
    # ---------- h1 ----------
    try:
        rows = []
        for path, Lb in answers('bb_tgames'):
            for r in Lb or []:
                if isinstance(r, dict): rows.append(pd.json_normalize(r).iloc[0].to_dict())
        TB = pd.DataFrame(rows); poss = next((c for c in TB.columns if c.startswith('teamStats') and 'possessions' in c.lower()), None) or next((c for c in TB.columns if 'pace' in c.lower()), None)
        gk = next((c for c in ('gameId', 'game_id', 'id') if c in TB.columns), None); log('tgames columns: ' + ', '.join(c for c in TB.columns if 'id' in c.lower())[:300])
        TB = pd.DataFrame({'gid': TB[gk].astype(str), 't': TB['teamId'].astype(str), 'p': num(TB[poss])}).dropna()
        P = T[['gid', 't', 'season', 'date']].merge(TB, on=['gid', 't'], how='left').sort_values('date')
        g = P.groupby(['t', 'season']); P['n'] = g.p.transform(lambda x: x.notna().cumsum().shift(1).fillna(0)); P['pace'] = g.p.transform(lambda x: x.expanding().mean().shift(1))
        P.loc[P.n < 5, 'pace'] = np.nan
        P['q'] = P.groupby('season').pace.transform(lambda x: x.rank(pct=True))   # where his pace so far sits among every team-game that season
        Q = P.set_index(['gid', 't']).q
        T['pq'] = [Q.get((gd, t), np.nan) for gd, t in zip(T.gid, T.t)]; T['opq'] = [Q.get((gd, o), np.nan) for gd, o in zip(T.gid, T.o)]
        G1 = T[T.home | (T.neutral & (T.t < T.o))].copy()   # one row per game
        G1['over'] = G1.gid.map(B.set_index('gid').over); G1 = G1.dropna(subset=['over', 'pq', 'opq'])
        ov = lambda z: (lambda c: f"over {int((c > 0).sum())}-{int((c < 0).sum())} ({100 * (c > 0).mean():.1f}%), {z.over.mean():+.2f} vs the total, n {len(z)}")(z.over[z.over != 0]) if len(z) else '—'
        o = [f'H1 TWO SLOW TEAMS (both in the slowest quarter by possessions a game so far, 5+ games each), totals: {int(((G1.pq <= .25) & (G1.opq <= .25)).sum())} games']
        for lab, m in (('both slowest quarter', (G1.pq <= .25) & (G1.opq <= .25)), ('both fastest quarter', (G1.pq >= .75) & (G1.opq >= .75)), ('one slow, one fast', ((G1.pq <= .25) & (G1.opq >= .75)) | ((G1.pq >= .75) & (G1.opq <= .25))), ('every game', np.ones(len(G1), bool))):
            o.append(f'  {lab}: {ov(G1[m])}')
        S = G1[(G1.pq <= .25) & (G1.opq <= .25)]; tiers(S, ov, 'both slow', o)
        o.append(f'  by half: 2015-2020 {ov(S[S.season <= 2020])} · 2021 on {ov(S[S.season >= 2021])}'); out['h1'] = o
    except Exception as e: out['h1'] = [f'h1 failed: {e!r}']
    # ---------- h2 ----------
    try:
        R = polls(T, log); RK = {}
        for (t, s), d in R.sort_values('d').groupby(['t', 'season']): RK[(t, s)] = (d.d.values, d['rank'].values)
        WK = {s: np.sort(d.d.unique()).astype('datetime64[ns]') for s, d in R.groupby('season')}
        def rank_at(t, s, dt):
            x = RK.get((t, s)); W = WK.get(s, np.array([], dtype='datetime64[ns]'))
            if x is None or not len(W): return np.nan
            j = np.searchsorted(W, np.datetime64(dt.tz_convert(None)), side='right') - 1; i = np.searchsorted(x[0], np.datetime64(dt.tz_convert(None)), side='right') - 1
            return x[1][i] if j >= 0 and i >= 0 and x[0][i] == W[j] else np.nan
        T['rk'] = [rank_at(t, s, d) for t, s, d in zip(T.t, T.season, T.date)]; T['ork'] = [rank_at(o, s, d) for o, s, d in zip(T.o, T.season, T.date)]
        g = T.groupby(['t', 'season']); T['pm'] = g.m.shift(1); T['pork'] = g.ork.shift(1); T['prk'] = g.rk.shift(1)
        L = T[T.cv.notna() & ~T.st.str.startswith('post')]
        f = lambda z: f'covered {cov(z.cv)} · {xw(z)}'
        up = L[(L.pm > 0) & L.pork.notna() & L.prk.isna()]; rw = L[(L.pm > 0) & L.pork.notna() & L.prk.notna()]; base = L[(L.pm > 0) & L.pork.isna()]
        o = [f'H2 THE GAME AFTER BEATING A RANKED TEAM, regular season with a line',
             f'  unranked team after an upset of a ranked team: {len(up)} · {f(up)}', f'  ranked team after beating a ranked team: {len(rw)} · {f(rw)}', f'  after any other win (scale): {f(base)}',
             f'  unranked upset winners, next game on the road: {f(up[~up.home & ~up.neutral])} · at home: {f(up[up.home])}']
        tiers(up, f, 'after an upset', o); o.append(f'  by half: to 2018 {f(up[up.season <= 2018])} · 2019 on {f(up[up.season >= 2019])}'); out['h2'] = o
    except Exception as e: out['h2'] = [f'h2 failed: {e!r}']
    for k, L_ in out.items():
        for l in L_: log(f'[DB9] {l}')
    s = ' ‖‖ '.join(' | '.join(v) for v in out.values()); [print(f'::notice title=db9 {i + 1}::{s[i * 3900:(i + 1) * 3900]}') for i in range((len(s) + 3899) // 3900)]
