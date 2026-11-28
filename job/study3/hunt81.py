# Hunt 81 (Nov 28, 2026 — the owner, 9:22 am: "the college side is not as robust even with teams. we don't have a algo for i think anything but
# NFL on how we pick our angles every week"; 8:35 am: "we need to be the most accurate as possible so that ends up happening by testing everything").
# STUDY ONLY. College football angles to the NFL's standard: the NFL's stat set (points, EPA a play, success rate, explosive plays, third downs,
# red-zone touchdowns, sacks, giveaways, yards a carry / a pass, first-half and fourth-quarter points) from the play-by-play and box scores, plus
# schedule spots, then the walk-forward prediction test (CLAUDE.md rule 12): each season's rules are picked only from the seasons before it
# (over 52.4% in both halves of them), then scored in that season. Every forward pick is also split by matchup (rule 15): power vs power, the rest
# vs the rest, power vs the rest. Each team is judged on its previous 10 games (crossing seasons, 5+ needed); a stat angle is the week's single
# biggest mismatch in that stat. Graded on the closing line: cover, team total over, game over. Prints aggregate tables only.
import numpy as np, pandas as pd
from load import answers
import hunt79, cfb_base, cfb_plays

POWER = {'SEC', 'Big Ten', 'ACC', 'Big 12'}
def is_power(conf, team, season):
    c = str(conf or '')
    return team == 'Notre Dame' or c in POWER or (c in ('Pac-12', 'Pac-10') and season <= 2023) or (c == 'Big East' and season <= 2012)

def play_stats(log):
    try: P = cfb_plays.plays()
    except ValueError:   # no cf_plays in this run (Nov 28: the pull pool was under its floor) — the box-score stats only
        log('hunt81: no play-by-play in this run — EPA, success, explosive, third down, red zone, sacks, halves left out')
        return pd.DataFrame(columns=['gid', 'team', 'epa', 'succ', 'expl', 'third', 'sackr', 'rztd', 'q4', 'h1'])
    P = P[~P.post]
    pt = P.pt.str.lower()
    run = pt.str.contains('rush')
    pas = pt.str.contains('pass') | pt.str.contains('sack') | pt.str.contains('interception')
    P['scrim'] = (run | pas) & P.down.between(1, 4)
    P['sack'] = pt.str.contains('sack')
    P['dropback'] = pas
    need = np.where(P.down == 1, .5, np.where(P.down == 2, .7, 1.0)) * P.distance
    P['succ'] = (P.yardsGained >= need) & P.scrim
    P['expl'] = (P.yardsGained >= 20) & P.scrim
    P['third'] = (P.down == 3) & P.scrim
    P['third_ok'] = P.third & (P.yardsGained >= P.distance)
    P['td_o'] = pt.str.contains('touchdown') & ~pt.str.contains('interception|fumble|punt|kickoff|blocked')
    P['fg'] = pt.str.contains('field goal good')
    P['pts'] = np.where(P.td_o, 7, np.where(P.fg, 3, 0))
    S = P[P.scrim]
    g = S.groupby(['gameId', 'offense'])
    A = pd.DataFrame({'epa': g.ppa.mean(), 'succ': g.succ.mean(), 'expl': g.expl.mean(),
                      'third': g.third_ok.sum() / g.third.sum().where(g.third.sum() > 0),
                      'sackr': S[S.dropback].groupby(['gameId', 'offense']).sack.mean()})
    # red zone: drives that reached the 20, share that ended in an offensive touchdown
    D = P.groupby(['gameId', 'offense', 'driveId']).agg(rz=('yardsToGoal', lambda s: (s <= 20).any()), td=('td_o', 'any')).reset_index()
    R = D[D.rz].groupby(['gameId', 'offense']).td.mean().rename('rztd')
    Q = P.groupby(['gameId', 'offense']).apply(lambda x: pd.Series({'q4': x.pts[x.period == 4].sum(), 'h1': x.pts[x.period <= 2].sum()}))
    A = A.join(R, how='left').join(Q, how='left').reset_index().rename(columns={'gameId': 'gid', 'offense': 'team'})
    log(f'hunt81: play stats for {len(A)} team-games')
    return A

def picks_for(X, M, wk, keep):
    for m, sg in M.items():
        for side in ('o', 'd'):
            if side == 'o': a, b = sg * X['r_' + m], sg * X['opp_rd_' + m]
            else: a, b = -sg * X['r_d_' + m], -sg * X['opp_r_' + m]
            X2 = X.assign(_a=a, _b=b).dropna(subset=['_a', '_b'])
            if len(X2) < 200: continue
            X2 = X2.assign(_z=hunt79.zs(X2, '_a', wk) + hunt79.zs(X2, '_b', wk))
            top = X2.sort_values('_z', ascending=False).groupby(wk).head(1)
            for bet in ('cov', 'tto', 'gov'):
                for d in (1, 0):
                    v = top[bet] if d else 1 - top[bet]
                    keep.append(pd.DataFrame({'rule': f'{m}|{side}|{bet}|{"for" if d else "fade"}', 'season': top.season.values, 'tier': top.tier.values, 'r': v.values}))

def spots(X, keep):
    X = X.sort_values('dt').copy()
    for c in ('exp', 'margin', 'season', 'dt', 'ishome'): X['p_' + c] = X.groupby('team')[c].shift(1)
    X['rest'] = (X.dt - X.p_dt).dt.days
    O = X.set_index(['gid', 'team'])
    X['orest'] = [O.rest.get((g, o), np.nan) for g, o in zip(X.gid, X.opp)]
    same = X.p_season == X.season
    S = {
        'after losing as a 7+ favorite → cover': same & (X.p_exp >= 7) & (X.p_margin < 0),
        'after losing as a 14+ favorite → cover': same & (X.p_exp >= 14) & (X.p_margin < 0),
        'after winning as a 14+ underdog → fade': same & (X.p_exp <= -14) & (X.p_margin > 0),
        'off a bye vs a team that played last week → cover': same & (X.rest >= 13) & (X.orest <= 8),
        'home underdog of 7+ → cover': (X.ishome == 1) & (X.exp <= -7),
        'home underdog of 3–6.5 → cover': (X.ishome == 1) & X.exp.between(-6.5, -3),
        'road favorite of 14+ → fade': (X.ishome == 0) & (X.exp >= 14),
        'second straight road game → fade': (X.ishome == 0) & (X.p_ishome == 0) & same,
        'conference game underdog of 10+ → cover': X.conf_game & (X.exp <= -10),
        'non-conference favorite of 21+ → fade': ~X.conf_game & (X.exp >= 21),
    }
    for nm, msk in S.items():
        d = X[msk & X['cov'].notna()]
        v = 1 - d['cov'] if nm.endswith('fade') else d['cov']
        keep.append(pd.DataFrame({'rule': 'spot|' + nm, 'season': d.season.values, 'tier': d.tier.values, 'r': v.values}))

def walk(R, out, lab='CFB'):
    R = R.dropna(subset=['r']); R = R[(R.r == 0) | (R.r == 1)]
    seasons = sorted(int(s) for s in R.season.unique()); F = []
    for Y in seasons:
        prior = [s for s in seasons if s < Y]
        if len(prior) < 4: continue
        h = len(prior) // 2; A, B = prior[:h], prior[h:]
        P = R[R.season.isin(prior)].groupby('rule').apply(lambda x: pd.Series({'ra': x[x.season.isin(A)].r.mean(), 'rb': x[x.season.isin(B)].r.mean(), 'n': len(x)}))
        sel = set(P[(P.ra > .524) & (P.rb > .524) & (P.n >= 40)].index)
        f = R[(R.season == Y) & R.rule.isin(sel)]; F.append(f.assign(Y=Y))
        out.append(f'{lab} {Y}: {len(sel)} rules picked from {A[0]}–{B[-1]} · forward {int(f.r.sum())}-{int((1 - f.r).sum())} ({100 * f.r.mean():.1f}%)')
        if Y >= seasons[-2]: out.append(f'  {Y} by rule: ' + ' · '.join(f'{k} {int(x.r.sum())}-{int((1 - x.r).sum())}' for k, x in f.groupby('rule')))
    F = pd.concat(F)
    out.append(f'{lab} ALL forward {int(F.r.sum())}-{int((1 - F.r).sum())} = {100 * F.r.mean():.1f}% (break-even 52.4%)')
    for t in ('PvP', 'GvG', 'PvG'):
        f = F[F.tier == t]; out.append(f'  forward {t}: {int(f.r.sum())}-{int((1 - f.r).sum())} ({100 * f.r.mean() if len(f) else float("nan"):.1f}%, {100 * len(f) / max(1, len(F)):.0f}% of picks)')
    # each rule that was picked forward in 3+ seasons: its forward record, overall, and by tier
    g = F.groupby('rule')
    rows = []
    for k, f in g:
        if f.Y.nunique() < 3: continue
        x = R[R.rule == k]
        tiers = ' · '.join(f'{t} {int(f[f.tier == t].r.sum())}-{int((1 - f[f.tier == t].r).sum())}' for t in ('PvP', 'GvG', 'PvG'))
        rows.append((f.r.mean(), f'{k} · forward {int(f.r.sum())}-{int((1 - f.r).sum())} ({100 * f.r.mean():.1f}%, {f.Y.nunique()} seasons) [{tiers}] · all seasons {100 * x.r.mean():.1f}% n{len(x)}'))
    for _, s in sorted(rows, reverse=True): out.append('  ' + s)

def run(reg, log, D):
    out = []
    G, T, CO, TS = cfb_base.build()
    ou = {}
    l = hunt79.frame('cf_lines', flat=False)
    for gid, L in zip(hunt79.pick(l, 'id'), hunt79.pick(l, 'lines')):
        if not isinstance(L, list) or not L: continue
        v = [float(x['overUnder']) for x in L if x.get('overUnder') not in (None, '')]
        if v: ou[gid] = float(np.mean(v))
    rows = []
    for path, L in answers('cf_box'):
        for r in L or []:
            gid, team, conf, ha, pts, aid, name, st = r
            if not isinstance(st, dict): continue
            gget = lambda k: pd.to_numeric(st.get(k), errors='coerce')
            ca = str(st.get('passing.C/ATT') or ''); c_, a_ = (ca.split('/') + ['', ''])[:2]
            rows.append((gid, team, pd.to_numeric(a_, errors='coerce'), gget('passing.YDS'), gget('passing.INT'), gget('rushing.CAR'), gget('rushing.YDS'), gget('fumbles.LOST')))
    B = pd.DataFrame(rows, columns=['gid', 'team', 'att', 'pyds', 'int', 'car', 'ryds', 'fl']).fillna(0).groupby(['gid', 'team']).sum().reset_index()
    T = T[T.both_fbs & T.exp.notna() & (T.stype == 'regular')].merge(B, on=['gid', 'team'], how='left')
    A = play_stats(log)
    if len(A): T = T.merge(A, on=['gid', 'team'], how='left')
    else: T = T.assign(**{c: np.nan for c in A.columns if c not in ('gid', 'team')})
    T['dt'] = pd.to_datetime(T.date, utc=True, errors='coerce'); T = T.dropna(subset=['dt'])
    T['ypc'] = T.ryds / T.car.where(T.car > 0); T['ypa'] = T.pyds / T.att.where(T.att > 0); T['give'] = T.int + T.fl
    M = {'pf': 1, 'epa': 1, 'succ': 1, 'expl': 1, 'third': 1, 'rztd': 1, 'sackr': -1, 'give': -1, 'ypc': 1, 'ypa': 1, 'h1': 1, 'q4': 1}
    O = T.set_index(['gid', 'team'])
    for m in M: T['d_' + m] = [O[m].get((g, o), np.nan) for g, o in zip(T.gid, T.opp)]
    T = hunt79.rolling(T, M, n=10, minn=5)
    O = T.set_index(['gid', 'team'])
    for m in M:
        T['opp_r_' + m] = [O['r_' + m].get((g, o), np.nan) for g, o in zip(T.gid, T.opp)]
        T['opp_rd_' + m] = [O['r_d_' + m].get((g, o), np.nan) for g, o in zip(T.gid, T.opp)]
    T['ou'] = T.gid.map(ou); T['imp'] = (T.ou + T.exp) / 2
    T['cov'] = np.where(T.cover > 0, 1.0, np.where(T.cover < 0, 0.0, np.nan))
    T['tto'] = np.where(T.pf > T.imp, 1.0, np.where(T.pf < T.imp, 0.0, np.nan))
    T['gov'] = np.where(T.pf + T.pa > T.ou, 1.0, np.where(T.pf + T.pa < T.ou, 0.0, np.nan))
    pw = np.array([is_power(c, t, s) for c, t, s in zip(T.conf, T.team, T.season)]); po = np.array([is_power(c, t, s) for c, t, s in zip(T.oconf, T.opp, T.season)])
    T['tier'] = np.where(pw & po, 'PvP', np.where(~pw & ~po, 'GvG', 'PvG'))
    X = T[T.season >= 2014].copy()
    out.append(f'hunt81 CFB: {len(X)} team-games 2014+ · play stats for {X.epa.notna().mean():.2f} · tiers ' + ' · '.join(f'{t} {100 * (X.tier == t).mean():.0f}%' for t in ('PvP', 'GvG', 'PvG')))
    keep = []
    picks_for(X, M, ['season', 'week'], keep)
    spots(X, keep)
    walk(pd.concat(keep, ignore_index=True), out)
    # (Nov 28, 10:41 am — the owner: "what is the bad thing about doing g-5 only?") the same walk forward INSIDE one tier: the week's biggest
    # mismatch among that tier's games only, rules picked from that tier's earlier seasons only, scored on that tier's next season
    Kall = pd.concat(keep, ignore_index=True)
    for t in ('GvG', 'PvP'):
        kt = []; picks_for(X[X.tier == t].copy(), M, ['season', 'week'], kt)
        kt.append(Kall[Kall.rule.str.startswith('spot|') & (Kall.tier == t)])
        walk(pd.concat(kt, ignore_index=True), out, lab=f'{t}-only')
    for o in out: log(o)
    s_ = ' ‖ '.join(out); [print(f'::notice title=hunt81 {i + 1}::{s_[i * 3900:(i + 1) * 3900]}') for i in range((len(s_) + 3899) // 3900)]
