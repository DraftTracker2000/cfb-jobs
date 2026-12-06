# Team needs backtest (Dec 6, 2026 — the owner, idea 53 portal fits: "yes this would be good if we can truly nail team needs"). STUDY ONLY.
# The site's college football needs rule (public/index.html tmNeedsFill, Lab), run at the end of each season Y from that season's player stats
# and rosters: each group's production and the share going (5th season on a college roster or in the portal = gone, 4th season = half);
# High / Medium / Low. Then the next cycle (portal year Y+1, recruiting class Y+1): did the team add players at the groups it needed?
# Prediction first (rule 12): additions by need level; then by tier (rule 15). Portal data from 2021, so needs 2020-2025.
import numpy as np, pandas as pd
from load import frame, pick, num, norm_name

GRP = {'QB': 'QB', 'RB': 'RB', 'FB': 'RB', 'APB': 'RB', 'WR': 'WR', 'TE': 'TE', 'OL': 'OL', 'OT': 'OL', 'OG': 'OL', 'OC': 'OL', 'C': 'OL', 'G': 'OL', 'T': 'OL',
       'IOL': 'OL', 'DL': 'DL', 'DE': 'DL', 'DT': 'DL', 'NT': 'DL', 'EDGE': 'DL', 'LB': 'LB', 'ILB': 'LB', 'OLB': 'LB', 'DB': 'DB', 'CB': 'DB', 'S': 'DB', 'FS': 'DB', 'SS': 'DB'}
P5 = {'SEC', 'Big Ten', 'Big 12', 'ACC'}

def tier(conf, team, y):
    return 'power' if conf in P5 or (conf == 'Pac-12' and y <= 2023) or (conf == 'Big East' and y <= 2012) or team == 'Notre Dame' else 'rest'

def run(reg, log, D):
    ro = frame('cf_roster', flat=False)
    R = pd.DataFrame({'id': pick(ro, 'id').astype(str), 'team': pick(ro, 'team'), 'pos': pick(ro, 'position').astype(str).str.upper(), 'y': num(pick(ro, 'year', '_year')),
                      'nm': (pick(ro, 'firstName').astype(str) + pick(ro, 'lastName').astype(str)).map(norm_name)}).dropna(subset=['y'])
    R['y'] = R.y.astype(int); R['grp'] = R.pos.map(GRP); log(f'needbt: roster rows {len(R)}, seasons {R.y.min()}-{R.y.max()}')
    yrsOn = R.groupby('id').y.apply(lambda s: sorted(set(s))).to_dict()
    s = frame('cf_pstats')
    S = pd.DataFrame({'pid': pick(s, 'playerId', 'player_id').astype(str), 'nm': pick(s, 'player').astype(str).map(norm_name), 'pos': pick(s, 'position').astype(str).str.upper(),
                      'team': pick(s, 'team'), 'conf': pick(s, 'conference'), 'y': num(pick(s, 'season', '_year')),
                      'k': pick(s, 'category').astype(str) + '_' + pick(s, 'statType', 'stat_type').astype(str), 'v': num(pick(s, 'stat'))}).dropna(subset=['v', 'y'])
    S['y'] = S.y.astype(int)
    conf = S.drop_duplicates(['team', 'y']).set_index(['team', 'y']).conf.to_dict()
    W = S.pivot_table(index=['pid', 'y', 'team', 'nm', 'pos'], values='v', columns='k', aggfunc='first').reset_index().fillna(0)
    g = lambda c: W[c] if c in W else 0
    W['grp'] = W.pos.map(GRP)
    W['prod'] = np.select([W.grp == 'QB', W.grp == 'RB', W.grp.isin(['WR', 'TE'])],
                          [g('passing_YDS') + g('rushing_YDS'), g('rushing_YDS') + g('receiving_YDS'), g('receiving_YDS')],
                          g('defensive_TOT') + 2 * g('defensive_TFL') + 3 * g('defensive_SACKS') + 2 * g('defensive_PD') + 4 * g('defensive_INT'))   # the site reads defensive_INT (its four categories), so the same here
    po = frame('cf_portal')
    PO = pd.DataFrame({'nm': (pick(po, 'firstName').astype(str) + pick(po, 'lastName').astype(str)).map(norm_name), 'origin': pick(po, 'origin'), 'dest': pick(po, 'destination'),
                       'py': num(pick(po, 'season', '_year')), 'pos': pick(po, 'position').astype(str).str.upper(), 'stars': num(pick(po, 'stars')), 'rating': num(pick(po, 'rating'))}).dropna(subset=['py'])
    PO['py'] = PO.py.astype(int); PO['grp'] = PO.pos.map(GRP); log(f'needbt: portal rows {len(PO)}, years {PO.py.min()}-{PO.py.max()}')
    rc = frame('cf_recruits')
    RC = pd.DataFrame({'team': pick(rc, 'committedTo', 'committed_to'), 'y': num(pick(rc, 'year', '_year')), 'stars': num(pick(rc, 'stars')), 'pos': pick(rc, 'position').astype(str).str.upper()}).dropna(subset=['y'])
    RC['y'] = RC.y.astype(int); RC['grp'] = RC.pos.map(GRP)
    rows = []
    for Y in range(2020, int(PO.py.max())):
        out = set(zip(PO[PO.py == Y + 1].origin, PO[PO.py == Y + 1].nm))
        Wy = W[W.y == Y]; Ry = R[R.y == Y]
        for team, d in Wy.groupby('team'):
            if (team, Y) not in conf or not isinstance(conf[(team, Y)], str): continue
            T = tier(conf[(team, Y)], team, Y)
            for grp in ['QB', 'RB', 'WR', 'TE', 'DL', 'LB', 'DB', 'OL']:
                if grp == 'OL':
                    L = Ry[(Ry.team == team) & (Ry.grp == 'OL')]
                    if not len(L): continue
                    n5 = sum(1 for i in L.id if len([y for y in yrsOn.get(i, []) if Y - 4 <= y <= Y]) >= 5)
                    n4 = sum(1 for i in L.id if len([y for y in yrsOn.get(i, []) if Y - 4 <= y <= Y]) == 4)
                    npo = sum(1 for nm in L.nm if (team, nm) in out); o = n5 + npo + n4 / 2; need = 2 if o >= 3 else 1 if o >= 2 else 0; share = None
                else:
                    x = d[d.grp == grp]; tot = x['prod'].sum()
                    if tot <= 0: continue
                    gone = back = 0.0; top_back = 0.0
                    for _, r in x.iterrows():
                        ny = len([y for y in yrsOn.get(r.pid, []) if Y - 4 <= y <= Y]) or 1
                        if (team, r.nm) in out or ny >= 5: gone += r['prod']
                        elif ny == 4: gone += r['prod'] / 2
                        else: top_back = max(top_back, r['prod'])
                    share = gone / tot; r1 = top_back / tot
                    need = 2 if share >= .6 or (share >= .4 and r1 < .2) else 1 if share >= .25 else 0
                inn = PO[(PO.py == Y + 1) & (PO.dest == team) & (PO.grp == grp)]
                rec = RC[(RC.y == Y + 1) & (RC.team == team) & (RC.grp == grp)]
                rows.append(dict(Y=Y, team=team, tier=T, grp=grp, need=need, share=share, n_in=len(inn), in_star=inn.stars.mean() if len(inn) else np.nan,
                                 n_rec=len(rec), n_rec4=int((rec.stars >= 4).sum())))
    X = pd.DataFrame(rows); log(f'needbt: team-group-seasons {len(X)} ({X.team.nunique()} teams, seasons {X.Y.min()}-{X.Y.max()})')
    lv = {2: 'High', 1: 'Medium', 0: 'Low'}
    def tab(Z, lab):
        out = [f'{lab}: {len(Z)} team-groups']
        for k in (2, 1, 0):
            z = Z[Z.need == k]
            if len(z): out.append(f'{lv[k]} {len(z)}: added a transfer {100 * (z.n_in > 0).mean():.0f}% · transfers a team {z.n_in.mean():.2f} · recruits {z.n_rec.mean():.2f} (4★+ {z.n_rec4.mean():.2f}) · transfer or 4★ {100 * ((z.n_in > 0) | (z.n_rec4 > 0)).mean():.0f}%')
        return ' | '.join(out)
    lines = [tab(X, 'everyone'), tab(X[X.tier == 'power'], 'power programs'), tab(X[X.tier == 'rest'], 'the rest')]
    for grp in ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'DB']: lines.append(tab(X[X.grp == grp], grp))
    for Y in sorted(X.Y.unique()): lines.append(tab(X[X.Y == Y], f'needs {Y} -> {Y + 1}'))
    # QB, the one that matters most: High-need power programs, the share that brought in a transfer QB
    for l in lines: log('[NEEDBT] ' + l)
    s_ = ' ‖ '.join(lines); [print(f'::notice title=needbt {i + 1}::{s_[i * 3900:(i + 1) * 3900]}') for i in range((len(s_) + 3899) // 3900)]
