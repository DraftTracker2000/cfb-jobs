# Data Busters by round, NFL (Dec 6, 2026 — the owner, 1:26 am: "playoff and tournaments should be looked at as a whole and then by round";
# 1:29 am: "it should apply to all the data busters that it would cover"). STUDY ONLY: prints tables. nflverse games file (closing lines,
# moneylines, starting QBs, coaches, game_type WC / DIV / CON / SB) and weekly player stats. Each test: the whole first, then by round.
# usage: python3 nflround.py games.csv.gz [weekly-dir]
import sys, os, json
import numpy as np, pandas as pd
from statistics import NormalDist

RN = {'WC': 'wild card', 'DIV': 'divisional', 'CON': 'conference title', 'SB': 'Super Bowl'}
ND = NormalDist(0, 13.5)

def ml_p(ml):
    if pd.isna(ml): return np.nan
    return 100 / (ml + 100) if ml > 0 else -ml / (-ml + 100)

def load(path):
    g = pd.read_csv(path)
    g = g[g.home_score.notna()].copy()
    ph, pa = g.home_moneyline.map(ml_p), g.away_moneyline.map(ml_p)
    g['ph'] = np.where(ph.notna() & pa.notna(), ph / (ph + pa), [1 - ND.cdf(-s) if pd.notna(s) else np.nan for s in g.spread_line])   # spread_line: home favored by
    rows = []
    for side, o in (('home', 'away'), ('away', 'home')):
        sg = 1 if side == 'home' else -1
        rows.append(pd.DataFrame({'gid': g.game_id, 'season': g.season, 'rt': g.game_type, 'week': g.week, 'date': g.gameday, 't': g[side + '_team'], 'o': g[o + '_team'],
                                  'm': sg * (g.home_score - g.away_score), 'p': g.ph if side == 'home' else 1 - g.ph, 'qb': g[side + '_qb_name'], 'oqb': g[o + '_qb_name'],
                                  'coach': g[side + '_coach'], 'ocoach': g[o + '_coach'], 'pf': g[side + '_score'], 'pa': g[o + '_score']}))
    T = pd.concat(rows, ignore_index=True); T['win'] = np.where(T.m > 0, 1.0, np.where(T.m < 0, 0.0, .5)); return T

def wx(z):
    z = z[z.p.notna()]; return f'{int((z.m > 0).sum())}-{int((z.m < 0).sum())}, {z.win.sum() - z.p.sum():+.1f} wins over the odds ({len(z)})' if len(z) else '—'

def by_round(Z, f):
    return {RN[k]: f(Z[Z.rt == k]) for k in RN}

def main():
    T = load(sys.argv[1]); W = sys.argv[2] if len(sys.argv) > 2 else None; out = {}
    P = T[T.rt != 'REG']; R = T[T.rt == 'REG']
    out['games'] = {k: int((P.rt == k).sum() / 2) for k in RN}
    # January QBs: 8+ playoff starts
    st = P.groupby('qb').size(); Q = st[st >= 8].index
    out['january_qbs'] = {'qbs': len(Q), 'all their playoff starts': wx(P[P.qb.isin(Q)]), **by_round(P[P.qb.isin(Q)], wx),
                          'by quarterback, by round': {q: {RN[k]: wx(P[(P.qb == q) & (P.rt == k)]) for k in RN} for q in ('Tom Brady', 'Patrick Mahomes', 'Peyton Manning', 'Aaron Rodgers', 'Josh Allen', 'Lamar Jackson', 'Ben Roethlisberger', 'Drew Brees')}}
    out['eli'] = {'all': wx(P[P.qb == 'Eli Manning']), **by_round(P[P.qb == 'Eli Manning'], wx), 'as the underdog': wx(P[(P.qb == 'Eli Manning') & (P.p < .5)])}
    # coaches who beat the regular-season odds before: playoff wins over the odds
    R2 = R[R.p.notna()].sort_values(['season', 'week']); cum = {}
    rows = []
    for s in sorted(T.season.unique()):
        for _, r in P[(P.season == s) & P.p.notna()].iterrows():
            c = cum.get(r.coach, [0.0, 0]); rows.append((r.rt, r.coach, r.win - r.p, c[0] / c[1] if c[1] >= 50 else np.nan, c[1], r.m))
        for c, d in R2[R2.season == s].groupby('coach'):
            x = cum.get(c, [0.0, 0]); cum[c] = [x[0] + (d.win - d.p).sum(), x[1] + len(d)]
    C = pd.DataFrame(rows, columns=['rt', 'coach', 'wb', 'rb', 'n', 'm'])
    top = C[C.rb >= .05]; beat = C[C.rb > 0]
    f = lambda z: f'{len(z)} games · {z.wb.sum():+.1f} wins over the odds' if len(z) else '—'
    out['coaches'] = {'beat the regular-season odds by .05+ a game before (about a win a year)': f(top), 'beat them at all': f(beat), 'did not': f(C[C.rb <= 0]),
                      **{RN[k]: f'top {f(top[top.rt == k])} | beat at all {f(beat[beat.rt == k])} | did not {f(C[(C.rb <= 0) & (C.rt == k)])}' for k in RN}}
    # defense wins championships: top-5 defense & 10th-or-worse offense vs top-5 offense & 10th-or-worse defense
    sr = R.groupby(['season', 't']).agg(pf=('pf', 'mean'), pa=('pa', 'mean')).reset_index()
    sr['ork'] = sr.groupby('season').pf.rank(ascending=False); sr['drk'] = sr.groupby('season').pa.rank(ascending=True)
    K = sr.set_index(['season', 't'])
    T['dt'] = [(K.drk.get((s, t), 99) <= 5) and (K.ork.get((s, t), 0) >= 10) for s, t in zip(T.season, T.t)]
    T['ot'] = [(K.ork.get((s, t), 99) <= 5) and (K.drk.get((s, t), 0) >= 10) for s, t in zip(T.season, T.o)]
    D = T[T.dt & T.ot]
    out['defense'] = {'playoffs': wx(D[D.rt != 'REG']), 'regular season': wx(D[D.rt == 'REG']), **by_round(D[D.rt != 'REG'], wx)}
    # rivalries into January: coaches with 3+ regular-season meetings before; the one ahead in their series
    meet = {}; rv = []
    for s in sorted(T.season.unique()):   # that season's regular-season meetings count before its playoffs
        for _, r in R[R.season == s].iterrows():
            k = (r.coach, r.ocoach); w = meet.setdefault(k, [0, 0]); w[0 if r.m > 0 else 1] += 1 if r.m != 0 else 0
        for _, r in P[(P.season == s) & P.p.notna()].iterrows():
            k = (r.coach, r.ocoach); w = meet.get(k, [0, 0])
            if w[0] + w[1] >= 3 and w[0] > w[1]: rv.append(r)
    V = pd.DataFrame(rv)
    out['rivalries'] = {'coach ahead in the series': wx(V), **by_round(V, wx)}
    # best team (regular-season point margin) and the better team game by game, by round
    sr['md'] = sr.pf - sr.pa; best = sr.loc[sr.groupby('season').md.idxmax()].set_index('season').t
    MD = sr.set_index(['season', 't']).md
    P2 = P[[MD.get((s, t), 0) > MD.get((s, o), 0) for s, t, o in zip(P.season, P.t, P.o)]]
    out['best_team'] = {'better point margin won the game': f'{int((P2.m > 0).sum())} of {len(P2)} ({100 * (P2.m > 0).mean():.1f}%)',
                        **{RN[k]: f'{int((P2[P2.rt == k].m > 0).sum())} of {int((P2.rt == k).sum())} ({100 * (P2[P2.rt == k].m > 0).mean():.1f}%)' for k in RN}}
    fate = {}
    for s, t in best.items():
        G = P[(P.season == s) & (P.t == t)]
        if not len(G): fate['missed or bye-and-out' if False else 'missed the playoffs'] = fate.get('missed the playoffs', 0) + 1; continue
        lost = G[G.m < 0]; k = lost.rt.iloc[0] if len(lost) else 'won it'
        k = RN.get(k, k) if k != 'won it' else 'won the Super Bowl'; fate[('out in the ' + k) if k != 'won the Super Bowl' else k] = fate.get(('out in the ' + k) if k != 'won the Super Bowl' else k, 0) + 1
    out['best_team']['what happened to the best team'] = fate
    # Jefferson and Chase in the playoffs, by round (weekly stats)
    if W:
        L = []
        for y in range(2020, 2026):
            fp = os.path.join(W, f'w{y}.csv')
            if os.path.exists(fp):
                d = pd.read_csv(fp, low_memory=False); L.append(d[d.player_display_name.isin(['Justin Jefferson', "Ja'Marr Chase"]) & (d.season_type == 'POST')])
        if L:
            J = pd.concat(L); J['rt'] = J.week.map(lambda w: None)
            gm = P[['season', 'week', 't', 'rt']].drop_duplicates()
            J = J.merge(gm, left_on=['season', 'week', 'team'], right_on=['season', 'week', 't'], how='left', suffixes=('_x', ''))
            out['jefferson_chase'] = {n: {RN.get(k, str(k)): f'{len(d)} games · {int(d.receiving_yards.sum())} yards · {int(d.receiving_tds.sum())} TD' for k, d in J[J.player_display_name == n].groupby('rt')} for n in J.player_display_name.unique()}
    print(json.dumps(out, indent=1, default=str))

main()
