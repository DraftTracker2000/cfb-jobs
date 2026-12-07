# College football coach development (Dec 6, 2026 — the owner, idea 64 "Does a coach develop players (year-to-year growth)": "you can run this
# sure"). STUDY ONLY. Basketball has this (B01, the coach development card); this is football's. A returning player at the same school: his
# change in production a game from one season to the next, minus what his own level, his seasons on a roster, his position group and the
# team's SRS change predict (one regression over every FBS pair). Prediction first (rule 12): a coach's average from 2014-2019 pairs tags him;
# then his players' 2020-2025 pairs are scored — do the tagged developers' players keep beating what was predicted? Then by tier (rule 15).
# Production: QB passing + rushing yards; RB rushing + receiving; WR/TE receiving; defenders tackles + 2 TFL + 3 sacks + 2 PD + 4 INT (the
# site's needs rule). Per game uses the team's games that season.
import numpy as np, pandas as pd
import cfb_base
from load import frame, pick, num

GRP = {'QB': 'QB', 'RB': 'RB', 'FB': 'RB', 'WR': 'WR', 'TE': 'TE', 'DL': 'DL', 'DE': 'DL', 'DT': 'DL', 'NT': 'DL', 'EDGE': 'DL', 'LB': 'LB', 'ILB': 'LB', 'OLB': 'LB',
       'DB': 'DB', 'CB': 'DB', 'S': 'DB', 'FS': 'DB', 'SS': 'DB'}
P5 = {'SEC', 'Big Ten', 'Big 12', 'ACC'}
tier = lambda c, t, y: 'power' if c in P5 or (c == 'Pac-12' and y <= 2023) or (c == 'Big East' and y <= 2012) or t == 'Notre Dame' else 'rest'

def run(reg, log, D):
    G, T, CO, TS = cfb_base.build()
    s = frame('cf_pstats')
    S = pd.DataFrame({'pid': pick(s, 'playerId', 'player_id').astype(str), 'name': pick(s, 'player'), 'pos': pick(s, 'position').astype(str).str.upper(), 'team': pick(s, 'team'),
                      'y': num(pick(s, 'season', '_year')), 'k': pick(s, 'category').astype(str) + '_' + pick(s, 'statType', 'stat_type').astype(str), 'v': num(pick(s, 'stat'))}).dropna(subset=['v', 'y'])
    S['y'] = S.y.astype(int)
    W = S.pivot_table(index=['pid', 'y', 'team', 'name', 'pos'], columns='k', values='v', aggfunc='first').reset_index().fillna(0)
    g = lambda c: W[c] if c in W else 0
    W['grp'] = W.pos.map(GRP); W = W.dropna(subset=['grp'])
    W['prod'] = np.select([W.grp == 'QB', W.grp == 'RB', W.grp.isin(['WR', 'TE'])],
                          [g('passing_YDS') + g('rushing_YDS'), g('rushing_YDS') + g('receiving_YDS'), g('receiving_YDS')],
                          g('defensive_TOT') + 2 * g('defensive_TFL') + 3 * g('defensive_SACKS') + 2 * g('defensive_PD') + 4 * g('interceptions_INT'))
    ts = TS.set_index(['team', 'season']); W['gp'] = [ts.games.get((t, y), np.nan) for t, y in zip(W.team, W.y)]
    W = W[W.gp >= 8].copy(); W['pg'] = W['prod'] / W.gp
    # the position group's scale differs a lot (QB yards vs tackles): standardize within group and season
    W['z'] = W.groupby(['grp', 'y']).pg.transform(lambda x: (x - x.mean()) / (x.std() or 1))
    W['n'] = W.groupby('pid').y.rank(method='first')                     # seasons with stats so far (a stand-in for class year)
    a = W[['pid', 'y', 'team', 'grp', 'z', 'n', 'name']]; b = a[['pid', 'y', 'team', 'z']].copy(); b['y'] -= 1
    j = a.merge(b, on=['pid', 'y'], suffixes=('', '_n')); j = j[j.team == j.team_n].copy()
    j['dsrs'] = [ts.srs.get((t, y + 1), np.nan) - ts.srs.get((t, y), np.nan) for t, y in zip(j.team, j.y)]; j = j.dropna(subset=['dsrs'])
    j['chg'] = j.z_n - j.z
    X = np.column_stack([np.ones(len(j)), j.z, j.dsrs, np.minimum(j.n, 4)] + [(j.grp == k).astype(float) for k in ['QB', 'RB', 'WR', 'TE', 'DL', 'LB']])
    bb = np.linalg.lstsq(X, j.chg, rcond=None)[0]; j['res'] = j.chg - X @ bb
    co = CO.set_index(['team', 'season']).coach; cf = TS.set_index(['team', 'season']).conf
    j['coach'] = [co.get((t, y + 1)) for t, y in zip(j.team, j.y)]; j['tier'] = [tier(cf.get((t, y + 1)), t, y + 1) for t, y in zip(j.team, j.y)]
    j = j.dropna(subset=['coach'])
    log(f'coachdevfb: {len(j)} returning-player pairs ({j.y.min()}-{j.y.max() + 1}); residual SD {j.res.std():.3f} (in standard deviations of production a game)')
    E = j[(j.y + 1 >= 2014) & (j.y + 1 <= 2019)]; L = j[j.y + 1 >= 2020]
    tagE = E.groupby('coach').res.agg(['mean', 'size']); tagE = tagE[tagE['size'] >= 60]
    top = set(tagE.sort_values('mean', ascending=False).head(max(10, len(tagE) // 10)).index); bot = set(tagE.sort_values('mean').head(max(10, len(tagE) // 10)).index)
    out = []
    def sc(Z, lab):
        if not len(Z): return f'{lab}: none'
        t_ = Z[Z.coach.isin(top)]; b_ = Z[Z.coach.isin(bot)]; o_ = Z[~Z.coach.isin(top | bot) & Z.coach.isin(tagE.index)]
        f = lambda z: f'{z.res.mean():+.3f} ({len(z)} pairs, {z.coach.nunique()} coaches, beat the prediction {100 * (z.res > 0).mean():.0f}%)' if len(z) else '—'
        return f'{lab}: tagged developers {f(t_)} · tagged worst {f(b_)} · other tagged coaches {f(o_)}'
    out.append(f'tagged 2014-19 (60+ pairs): {len(tagE)} coaches; top {len(top)}: ' + ', '.join(f'{c} {tagE.loc[c, "mean"]:+.2f}' for c in tagE.sort_values("mean", ascending=False).head(15).index))
    out.append('worst: ' + ', '.join(f'{c} {tagE.loc[c, "mean"]:+.2f}' for c in tagE.sort_values("mean").head(10).index))
    out.append(sc(L, 'SCORED 2020-25, everyone'))
    out.append(sc(L[L.tier == 'power'], 'power programs (' + f'{100 * (L.tier == "power").mean():.0f}% of pairs)'))
    out.append(sc(L[L.tier == 'rest'], 'the rest'))
    for gg in ['QB', 'RB', 'WR', 'TE', 'DL', 'LB', 'DB']: out.append(sc(L[L.grp == gg], gg))
    # year to year: does a coach's development one season predict the next (2014 on, coaches with 20+ pairs both seasons)
    cy = j[j.y + 1 >= 2014].groupby(['coach', 'y']).res.agg(['mean', 'size']).reset_index(); cy = cy[cy['size'] >= 20]
    nx = cy.merge(cy.assign(y=cy.y - 1), on=['coach', 'y'], suffixes=('', '_n'))
    if len(nx) >= 30: out.append(f'one season to the next, the same coach (20+ pairs each): r {np.corrcoef(nx["mean"], nx.mean_n)[0, 1]:.2f} over {len(nx)} coach-seasons')
    # the current top 15 on everything 2014-2025 (what a card would show), 80+ pairs
    allc = j[j.y + 1 >= 2014].groupby('coach').res.agg(['mean', 'size']); allc = allc[allc['size'] >= 80].sort_values('mean', ascending=False)
    out.append('all 2014-2025, 80+ pairs, top 15: ' + ', '.join(f'{c} {r["mean"]:+.2f} ({int(r["size"])})' for c, r in allc.head(15).iterrows()))
    out.append('bottom 10: ' + ', '.join(f'{c} {r["mean"]:+.2f} ({int(r["size"])})' for c, r in allc.tail(10).iterrows()))
    # (Dec 7 — the owner, 3:22 pm, on coach development: "Show it") every coach with 80+ returning-player pairs 2014-2025, for the coach page:
    # [his number, pairs, rank, of], and by group where he has 25+ pairs; the share of his pairs at power programs
    G = j[j.y + 1 >= 2014]; allc = allc.copy(); allc['rk'] = range(1, len(allc) + 1)
    js = {'at': int(j.y.max() + 1), 'of': len(allc), 'c': {}}
    for c, r in allc.iterrows():
        g = G[G.coach == c]; by = g.groupby('grp').res.agg(['mean', 'size']); by = {k: round(float(v['mean']), 2) for k, v in by.iterrows() if v['size'] >= 25}
        js['c'][c] = [round(float(r['mean']), 2), int(r['size']), int(r['rk']), by, round(float((g.tier == 'power').mean()), 2)]
    import json as _j; s2 = _j.dumps(js, separators=(',', ':'))
    for i in range((len(s2) + 3899) // 3900): print(f'::notice title=coachdevjson {i + 1}::{s2[i * 3900:(i + 1) * 3900]}')
    for o in out: log('[CDFB] ' + o)
    s_ = ' ‖ '.join(out); [print(f'::notice title=coachdevfb {i + 1}::{s_[i * 3900:(i + 1) * 3900]}') for i in range((len(s_) + 3899) // 3900)]
