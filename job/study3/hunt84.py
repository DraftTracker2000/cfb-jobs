# Hunt 84 (Nov 28, 2026 — the owner, 9:02 pm: "you should give nba the same treatment"): the NBA's turn at hunt 83's full sweep.
# STUDY ONLY. NBA game angles, every area, walk-forward and by tier (CLAUDE.md rule 12; the pro side's top-vs-top / top-vs-bottom splits): each
# season's rules are picked only from the seasons before it (over break-even in both halves of them, n >= 40) and scored in that season.
# Tiers, from what was known before each game: a team is "top" when its win % so far this season (10+ games; before that, last season's) is in the
# top half of the league that day, else "bottom" — TvT, BvB, TvB.
#  1. Stat mismatches — the day's single biggest gap (each team on its previous 10 games this season, 5+): points, made threes, three-point %,
#     effective FG %, rebounds, offensive rebounds, turnovers, steals, blocks, assists, free-throw attempts, possessions, fast-break points,
#     points in the paint, fouls.
#  2. Spots — rest (back-to-backs, 3 games in 4 nights, rest edges), home and road underdogs and favorites, top vs bottom, the last game
#     (blowouts, upsets, covers), rematches, road trips and home stands, totals at the extremes for the season, the calendar (the first and
#     last weeks), and the playoffs on their own (the zig-zag: after a playoff loss).
# Each rule is tried as: that team covers / the other side, its team total over / under, the game over / under.
# Lines: ESPN's closing spread and total, kept on the site (p<Y>_cbb-refraw-n, p2000_cbb-refs — the "nbarefs" batch). Box scores: ESPN's team
# box scores (sportsdataverse's public files, the ones job/cbbnba.mjs already reads), joined on ESPN's game id. Regular season and play-in
# apart from the playoffs. Prints aggregate tables only.
import os, re, glob, gzip, json, urllib.request
import numpy as np, pandas as pd
import hunt79

REL = 'https://github.com/sportsdataverse/sportsdataverse-data/releases/download/espn_nba_team_boxscores/team_box_{}.csv'

def num(s): return pd.to_numeric(s, errors='coerce')

def opp_of(T, c):
    d = dict(zip(zip(T.gid, T.team), T[c])); return [d.get(k, np.nan) for k in zip(T.gid, T.opp)]

def lines(D, log):
    L = {}
    for f in sorted(glob.glob(os.path.join(D, 'site_nbarefs_*.json.gz'))):
        P = json.load(gzip.open(f)); cols = P.get('cols') or []; g = P.get('g') or {}
        if isinstance(g, dict) and 'n' in g and isinstance(g['n'], dict): g = g['n']   # p2000_cbb-refs: { c, n }, rows start with the season
        for gid, r in g.items():
            o = dict(zip(cols, r)); f = lambda v: float(v) if isinstance(v, (int, float)) and v == v else np.nan
            L[str(gid)] = (f(o.get('spread')), f(o.get('total')), o.get('neutral') or 0)
    log(f'hunt84 lines: {len(L)} NBA games kept with ESPN\'s line ({sum(1 for v in L.values() if v[0] == v[0])} with a spread)')
    return L

def boxes(D, seasons, log):
    out = []
    for y in seasons:
        p = os.path.join(D, f'nba_team_box_{y}.csv')
        if not os.path.exists(p):
            try: urllib.request.urlretrieve(REL.format(y), p)
            except Exception as e: log(f'hunt84 box {y}: {e}'); continue
        out.append(pd.read_csv(p, low_memory=False))
    B = pd.concat(out, ignore_index=True)
    log(f'hunt84 boxes: {len(B)} team-games, {B.season.min()}–{B.season.max()}')
    return B

def build(D, log):
    L = lines(D, log)
    B = boxes(D, range(2003, 2028), log)
    T = pd.DataFrame({'gid': B.game_id.astype(str), 'season': num(B.season).astype(int), 'stype': num(B.season_type), 'dt': pd.to_datetime(B.game_date_time, utc=True, errors='coerce', format='ISO8601'),
                      'team': B.team_abbreviation.astype(str), 'opp': B.opponent_team_abbreviation.astype(str), 'is_home': B.team_home_away.astype(str).eq('home'),
                      'pf': num(B.team_score), 'pa': num(B.opponent_team_score), 'm3': num(B.three_point_field_goals_made), 'a3': num(B.three_point_field_goals_attempted),
                      'fgm': num(B.field_goals_made), 'fga': num(B.field_goals_attempted), 'reb': num(B.total_rebounds), 'oreb': num(B.offensive_rebounds),
                      'tov': num(B.total_turnovers).fillna(num(B.turnovers)), 'stl': num(B.steals), 'blk': num(B.blocks), 'ast': num(B.assists), 'fta': num(B.free_throws_attempted),
                      'fbp': num(B.fast_break_points), 'pip': num(B.points_in_paint), 'fls': num(B.fouls)})
    T = T[T.stype.isin([2, 3, 5]) & T.dt.notna() & T.pf.notna() & T.pa.notna()].drop_duplicates(['gid', 'team'])
    T['poss'] = T.fga - T.oreb + T.tov + .44 * T.fta
    # where ESPN's kept line is missing (2023-24, 2024-25): the lines we bought (a snapshot before each day's first tip, the books' median),
    # matched on the day (Eastern) and the home team's nickname; checked against ESPN on 2022-23: median gap 0.5 point, 84% within 1
    nick = lambda x: str(x).replace('Trail Blazers', 'Blazers').split(' ')[-1]
    et0 = T.dt.dt.tz_convert('America/New_York').dt.date.astype(str)
    hn = dict(zip(B.game_id.astype(str) + '|' + B.team_home_away.astype(str), B.team_display_name.astype(str)))
    OL = {}
    for f in sorted(glob.glob(os.path.join(D, 'site_nbalines_*.json.gz'))):
        for snap in (json.load(gzip.open(f)).get('games') or {}).values():
            for x in snap.get('g') or []:
                Bk = [v for v in (x.get('b') or {}).values() if isinstance(v, list)]
                if len(Bk) < 2: continue
                s_ = [v[0] for v in Bk if v[0] is not None]; t_ = [v[3] for v in Bk if len(v) > 3 and v[3] is not None]
                d_ = str(pd.Timestamp(x['ko']).tz_convert('America/New_York').date())
                OL[d_ + '|' + nick(x.get('h'))] = (float(np.median(s_)) if s_ else np.nan, float(np.median(t_)) if t_ else np.nan)
    fill = 0
    for gid, d_, h in zip(T.gid, et0, T.is_home):
        if not h or (gid in L and L[gid][0] == L[gid][0]): continue
        o = OL.get(d_ + '|' + nick(hn.get(gid + '|home', '')))
        if o: L[gid] = (o[0], o[1], L.get(gid, (0, 0, 0))[2]); fill += 1
    log(f'hunt84 bought lines: {len(OL)} games read, {fill} filled where ESPN had none')
    sp = np.array([L.get(g, (np.nan, np.nan, 0))[0] for g in T.gid], dtype=float); ou = np.array([L.get(g, (np.nan, np.nan, 0))[1] for g in T.gid], dtype=float)
    T['neutral'] = [bool(L.get(g, (0, 0, 0))[2]) for g in T.gid]
    T['line'] = np.where(T.is_home, sp, -sp); T['exp'] = -T.line; T['ou'] = ou
    T['post'] = T.stype.eq(3)
    T['margin'] = T.pf - T.pa; T['cover'] = T.margin + T.line; T['win'] = (T.margin > 0).astype(float)
    T['p3'] = T.m3 / T.a3.where(T.a3 > 0); T['efg'] = (T.fgm + .5 * T.m3) / T.fga.where(T.fga > 0)
    T['imp'] = (T.ou + T.exp) / 2
    T['cov'] = np.where(T.cover > 0, 1.0, np.where(T.cover < 0, 0.0, np.nan))
    T['tto'] = np.where(T.pf > T.imp, 1.0, np.where(T.pf < T.imp, 0.0, np.nan))
    T['gov'] = np.where(T.pf + T.pa > T.ou, 1.0, np.where(T.pf + T.pa < T.ou, 0.0, np.nan))
    T.loc[T.line.isna(), ['cov', 'tto']] = np.nan; T.loc[T.ou.isna(), ['gov', 'tto']] = np.nan
    et = T.dt.dt.tz_convert('America/New_York'); T['day'] = et.dt.date.astype(str); T['mon'] = et.dt.month; T['dow'] = et.dt.dayofweek
    T['dnum'] = (et.dt.tz_localize(None).dt.normalize() - pd.Timestamp('2000-01-01')).dt.days
    # schedule context (same season, every game counted)
    T = T.sort_values(['team', 'dt']); g2 = T.groupby(['team', 'season'])
    for c in ('dt', 'margin', 'cover', 'exp', 'opp', 'win', 'is_home', 'post', 'dnum'): T['p_' + c] = g2[c].shift(1)
    T['rest'] = T.dnum - T.p_dnum - 1
    T['in4'] = g2.dnum.transform(lambda s: s.rolling(4, min_periods=1).apply(lambda w: (w >= w[-1] - 3).sum(), raw=True))
    T['gno'] = g2.cumcount() + 1
    reg = ~T.post; T['rgno'] = T[reg].groupby(['team', 'season']).cumcount() + 1; T['rng'] = T[reg].groupby(['team', 'season']).gid.transform('count')
    # straight road games / home games, this one included
    run = []; prev = None; k = 0
    for t, s, h in zip(T.team, T.season, T.is_home):
        key = (t, s, h); k = k + 1 if key == prev else 1; prev = key; run.append(k)
    T['streak'] = run; T['p_streak'] = T.groupby(['team', 'season']).streak.shift(1)
    # wins so far (before this game), this season's regular season
    T['w_so'] = T[reg].groupby(['team', 'season']).win.transform(lambda s: s.shift(1).cumsum()); T['g_so'] = T.rgno - 1
    last = T[reg].groupby(['team', 'season']).win.mean().rename('wpct').reset_index(); last['season'] += 1
    T = T.merge(last, on=['team', 'season'], how='left').rename(columns={'wpct': 'lastw'})
    T['wp'] = np.where(T.g_so >= 10, T.w_so / T.g_so.where(T.g_so > 0), T.lastw.fillna(.5))
    T.loc[T.post, 'wp'] = np.nan
    T['wp'] = T.groupby(['team', 'season']).wp.ffill()   # playoffs: the regular season's final win %
    # top half that day: the team's win % against every team's latest win % before the day
    T = T.sort_values('dt'); top = []
    for s, d in T.groupby('season'):
        cur = {}; days = {}
        for day, x in d.groupby('dnum', sort=True):
            vals = sorted(cur.values()); med = np.median(vals) if len(vals) >= 20 else .5
            for i, (t, w) in zip(x.index, zip(x.team, x.wp)): days[i] = (w if w == w else .5) >= med
            for t, w, gs in zip(x.team, x.wp, x.g_so):
                if w == w: cur[t] = w
        top.append(pd.Series(days))
    T['top'] = pd.concat(top)
    T['otop'] = opp_of(T, 'top'); T['orest'] = opp_of(T, 'rest'); T['oin4'] = opp_of(T, 'in4'); T['owp'] = opp_of(T, 'wp')
    T['tier'] = np.where(T.top & (T.otop == True), 'TvT', np.where(~T.top & (T.otop == False), 'BvB', 'TvB'))
    # earlier meeting this season
    seen = {}; prevm = []
    for s, t, o, m in zip(T.season, T.team, T.opp, T.margin): k2 = (s, t, o); prevm.append(seen.get(k2, np.nan)); seen[k2] = m
    T['lastm'] = prevm
    # the season's totals: this game's total against the season so far (the median of earlier lined games)
    T['ou_rel'] = np.nan
    for s, d in T[T.ou.notna()].groupby('season'):
        med = d.groupby('dnum').ou.median().sort_index(); cm = med.expanding().median().shift(1)
        T.loc[d.index, 'ou_rel'] = d.ou - d.dnum.map(cm)
    # playoffs: game number in the series
    pn = []; ser = {}
    for i, (s, t, o, p) in enumerate(zip(T.season, T.team, T.opp, T.post)):
        if not p: pn.append(np.nan); continue
        k2 = (s, t, o); ser[k2] = ser.get(k2, 0) + 1; pn.append(ser[k2])
    T['sgame'] = pn
    log(f'hunt84 data: {len(T)} team-games · spread {T.line.notna().mean():.2f} · total {T.ou.notna().mean():.2f} · playoffs {int(T.post.sum())} · lines by season '
        + ' '.join(f'{s}:{v:.2f}' for s, v in T.groupby('season').line.apply(lambda v: v.notna().mean()).items()))
    return T

M0 = {'pf': 1, 'm3': 1, 'p3': 1, 'efg': 1, 'reb': 1, 'oreb': 1, 'tov': -1, 'stl': 1, 'blk': 1, 'ast': 1, 'fta': 1, 'poss': 1, 'fbp': 1, 'pip': 1, 'fls': -1}

def mismatch_rows(T):
    M = {k: v for k, v in M0.items() if T[k].notna().mean() > .5}
    for m in M: T['d_' + m] = opp_of(T, m)
    T = hunt79.rolling(T, M, n=10, minn=5, by_season=True)
    for m in M: T['opp_r_' + m] = opp_of(T, 'r_' + m); T['opp_rd_' + m] = opp_of(T, 'r_d_' + m)
    return T, M

LAB = {('cov', 1): 'covers', ('cov', 0): 'other side covers', ('tto', 1): 'team total over', ('tto', 0): 'team total under', ('gov', 1): 'game over', ('gov', 0): 'game under'}

def picks_for(X, M, keep):
    for m, sg in M.items():
        for side in ('o', 'd'):
            if side == 'o': a, b = sg * X['r_' + m], sg * X['opp_rd_' + m]
            else: a, b = -sg * X['r_d_' + m], -sg * X['opp_r_' + m]
            X2 = X.assign(_a=a, _b=b).dropna(subset=['_a', '_b'])
            if len(X2) < 200: continue
            X2 = X2.assign(_z=hunt79.zs(X2, '_a', ['day']) + hunt79.zs(X2, '_b', ['day']))
            top = X2.sort_values('_z', ascending=False).groupby('day').head(1)
            for bet in ('cov', 'tto', 'gov'):
                for d in (1, 0):
                    v = top[bet] if d else 1 - top[bet]
                    keep.append(pd.DataFrame({'rule': f'stat|{m}|{side} → {LAB[(bet, d)]}', 'season': top.season.values, 'tier': top.tier.values, 'r': v.values}))

def spots(T):
    one = T.is_home; home = T.is_home & ~T.neutral; road = ~T.is_home & ~T.neutral
    fav, dog = T.exp >= .5, T.exp <= -.5; b2b = T.rest == 0; ob2b = T.orest == 0
    return {
        'rest|back-to-back vs rested': b2b & (T.orest >= 1), 'rest|rested vs a back-to-back': (T.rest >= 1) & ob2b, 'rest|both on a back-to-back game': one & b2b & ob2b,
        'rest|back-to-back, road game': b2b & road, 'rest|3 games in 4 nights vs fresher': (T.in4 >= 3) & (T.oin4 < 3), 'rest|rest edge of 2+ days': (T.rest - T.orest) >= 2,
        'rest|3+ days off': T.rest >= 3, 'rest|back-to-back favorite': b2b & fav, 'rest|back-to-back game total': one & (b2b | ob2b),
        'loc|home underdog': home & dog, 'loc|home underdog of 7+': home & (T.exp <= -7), 'loc|road underdog of 10+': road & (T.exp <= -10),
        'loc|road favorite': road & fav, 'loc|home favorite of 10+': home & (T.exp >= 10), 'loc|road favorite of 7+': road & (T.exp >= 7),
        'loc|3rd+ straight road game': road & (T.streak >= 3), 'loc|5th+ straight road game': road & (T.streak >= 5), 'loc|first home game after 3+ on the road': home & (T.p_is_home == False) & (T.p_streak >= 3),
        'loc|4th+ straight home game': home & (T.streak >= 4),
        'tier|top team favored vs bottom': T.top & (T.otop == False) & fav, 'tier|top team underdog vs bottom': T.top & (T.otop == False) & dog,
        'tier|bottom team home underdog vs top': home & ~T.top & (T.otop == True) & dog, 'tier|top vs top underdog': T.top & (T.otop == True) & dog,
        'tier|win % gap of .250+, favorite': ((T.wp - T.owp) >= .25) & fav,
        'last|lost as a 7+ favorite last game': (T.p_exp >= 7) & (T.p_margin < 0), 'last|won by 20+ last game': T.p_margin >= 20, 'last|lost by 20+ last game': T.p_margin <= -20,
        'last|covered by 15+ last game': T.p_cover >= 15, 'last|missed the line by 15+ last game': T.p_cover <= -15, 'last|won as a 7+ underdog last game': (T.p_exp <= -7) & (T.p_margin > 0),
        'last|lost by 20+ last game, home': home & (T.p_margin <= -20),
        'rev|lost to this team earlier this season': T.lastm < 0, 'rev|lost by 15+ to this team earlier this season': T.lastm <= -15, 'rev|beat this team by 15+ earlier this season': T.lastm >= 15,
        'tot|total 10+ over the season so far': one & (T.ou_rel >= 10), 'tot|total 10+ under the season so far': one & (T.ou_rel <= -10),
        'tot|total 6+ over the season so far': one & (T.ou_rel >= 6), 'tot|total 6+ under the season so far': one & (T.ou_rel <= -6),
        'cal|first 10 games, underdog': (T.rgno <= 10) & dog, 'cal|first 10 games total': one & (T.rgno <= 10),
        'cal|last 15 games, bottom team underdog': (T.rgno > T.rng - 15) & ~T.top & dog, 'cal|last 15 games, top team favorite': (T.rgno > T.rng - 15) & T.top & fav,
        'cal|last 5 games total': one & (T.rgno > T.rng - 5), 'cal|December game total': one & (T.mon == 12), 'cal|March game total': one & (T.mon == 3),
        'cal|Sunday home underdog': home & dog & (T.dow == 6),
    }

GAME = ('rest|both on a back-to-back game', 'rest|back-to-back game total', 'tot|', 'cal|first 10 games total', 'cal|last 5 games total', 'cal|December', 'cal|March', 'post|game total', 'post|game 7 total')

def rows_for(T, S, keep):
    for nm, msk in S.items():
        d = T[msk.fillna(False).astype(bool)]
        for bet in ('cov', 'tto', 'gov'):
            if nm.startswith(GAME) and bet != 'gov': continue
            for dr in (1, 0):
                v = d[bet] if dr else 1 - d[bet]
                keep.append(pd.DataFrame({'rule': f'{nm} → {LAB[(bet, dr)]}', 'season': d.season.values, 'tier': d.tier.values, 'r': v.values, **({'rnd': d.rnd.values} if 'rnd' in d.columns else {})}))

def walk(R, out, lab, be=.524, n_min=40, show=12, min_prior=4):
    R = R.dropna(subset=['r']); R = R[(R.r == 0) | (R.r == 1)]
    seasons = sorted(int(s) for s in R.season.unique()); F = []
    if not len(R): out.append(f'{lab}: nothing'); return
    G = R.groupby(['rule', 'season']).r.agg(['sum', 'count']).unstack('season').fillna(0)
    for Y in seasons:
        prior = [s for s in seasons if s < Y]
        if len(prior) < min_prior: continue
        h = len(prior) // 2; A, B = prior[:h], prior[h:]
        sa, ca = G['sum'][A].sum(axis=1), G['count'][A].sum(axis=1); sb, cb = G['sum'][B].sum(axis=1), G['count'][B].sum(axis=1)
        ok = (ca > 0) & (cb > 0) & (sa / ca.where(ca > 0) > be) & (sb / cb.where(cb > 0) > be) & (ca + cb >= n_min)
        F.append(R[(R.season == Y) & R.rule.isin(set(ok[ok].index))].assign(Y=Y))
    F = pd.concat(F) if F else R.iloc[:0].assign(Y=0)
    rec = lambda f: f'{int(f.r.sum())}-{int((1 - f.r).sum())} ({100 * f.r.mean():.1f}%)' if len(f) else '0-0'
    out.append(f'{lab} ALL forward {rec(F) if len(F) else "none"}')
    for t in ('TvT', 'BvB', 'TvB'):
        f = F[F.tier == t]
        if len(f): out.append(f'  {lab} forward {t}: {rec(f)}, {100 * len(f) / max(1, len(F)):.0f}% of picks')
    rows = []
    for k, f in F.groupby('rule'):
        if f.Y.nunique() < 3: continue
        x = R[R.rule == k]; tiers = ' · '.join(f'{t} {rec(f[f.tier == t])}' for t in ('TvT', 'BvB', 'TvB') if (f.tier == t).any())
        last3 = rec(f[f.Y >= max(seasons) - 2])
        rows.append((f.r.mean(), f'{k} · forward {rec(f)}, {f.Y.nunique()} seasons, last 3 {last3} [{tiers}] · all seasons {rec(x)}'))
    for _, s in sorted(rows, reverse=True)[:show]: out.append('  ' + s)
    if len(rows) > show: out.append(f'  … {len(rows) - show} more picked in 3+ seasons, all below the ones above')
    return F

def run(reg, log, D):
    out = []
    T = build(D, log)
    T, M = mismatch_rows(T)
    X = T[T.line.notna()].copy()
    out.append(f'hunt84 NBA: {len(X)} team-games with a line, {X.season.min()}–{X.season.max()} · tiers ' + ' · '.join(f'{t} {100 * (X.tier == t).mean():.0f}%' for t in ('TvT', 'BvB', 'TvB'))
               + f' · stats: {",".join(M)}')
    base = X[~X.post & X.is_home]
    out.append(f'base, regular season: home covers {100 * base['cov'].mean():.1f}% · game over {100 * base['gov'].mean():.1f}%')
    XP = X[X.post].copy(); X = X[~X.post].copy()
    out.append(f'regular season and play-in: {len(X)} team-games · playoffs: {len(XP)}')
    keep = []; picks_for(X, M, keep); rows_for(X, spots(X), keep)
    R = pd.concat(keep, ignore_index=True)
    walk(R, out, 'NBA', show=25)
    for t in ('TvT', 'BvB'):
        kt = []; picks_for(X[X.tier == t].copy(), M, kt); kt.append(R[~R.rule.str.startswith('stat|') & (R.tier == t)])
        walk(pd.concat(kt, ignore_index=True), out, f'NBA {t}-only', show=10)
    # the playoffs on their own: every game in each spot
    one = XP.is_home; fav, dog = XP.exp >= .5, XP.exp <= -.5
    SP = {'post|after a playoff loss (zig-zag)': XP.p_post.fillna(False).astype(bool) & (XP.p_margin < 0), 'post|after a playoff loss by 15+': XP.p_post.fillna(False).astype(bool) & (XP.p_margin <= -15),
          'post|after a playoff win by 15+': XP.p_post.fillna(False).astype(bool) & (XP.p_margin >= 15), 'post|home underdog': XP.is_home & dog, 'post|favorite of 7+': XP.exp >= 7,
          'post|underdog of 7+': XP.exp <= -7, 'post|game total': one, 'post|game 1 home favorite': (XP.sgame == 1) & XP.is_home & fav, 'post|game 7 home team': (XP.sgame == 7) & XP.is_home,
          'post|game 7 total': one & (XP.sgame == 7), 'post|first round, top seed side (favorite of 8+)': (XP.sgame <= 7) & (XP.exp >= 8)}
    kp = []; rows_for(XP, SP, kp)
    KP = pd.concat(kp, ignore_index=True)
    walk(KP, out, 'NBA PLAYOFFS', n_min=30, show=20)
    for o in out: log(o)
    s_ = ' ‖ '.join(out); [print(f'::notice title=hunt84 {i + 1}::{s_[i * 3900:(i + 1) * 3900]}') for i in range((len(s_) + 3899) // 3900)]


def run_r(reg, log, D):
    """Dec 6 — the owner: "playoff and tournaments should be looked at as a whole and then by round". The playoff spots' walk-forward picks,
    split by series round (each team's nth series of the season)."""
    out = []
    T = build(D, log); T, M = mismatch_rows(T)
    X = T[T.line.notna()].copy(); XP = X[X.post].copy()
    XP['pair'] = [tuple(sorted((a, b))) for a, b in zip(XP.team, XP.opp)]
    st = XP.groupby(['season', 'pair']).dt.min()
    def rnd(s, t, pr): return 1 + sum(1 for (s2, p2), d in st.items() if s2 == s and t in p2 and p2 != pr and d < st[(s, pr)])
    XP['rnd'] = [rnd(s, t, pr) for s, t, pr in zip(XP.season, XP.team, XP.pair)]
    out.append('playoff team-games by round: ' + ' · '.join(f'{r} {int((XP.rnd == r).sum())}' for r in (1, 2, 3, 4)))
    one = XP.is_home; fav, dog = XP.exp >= .5, XP.exp <= -.5
    SP = {'post|after a playoff loss (zig-zag)': XP.p_post.fillna(False).astype(bool) & (XP.p_margin < 0), 'post|after a playoff loss by 15+': XP.p_post.fillna(False).astype(bool) & (XP.p_margin <= -15),
          'post|after a playoff win by 15+': XP.p_post.fillna(False).astype(bool) & (XP.p_margin >= 15), 'post|home underdog': XP.is_home & dog, 'post|favorite of 7+': XP.exp >= 7,
          'post|underdog of 7+': XP.exp <= -7, 'post|game total': one, 'post|game 1 home favorite': (XP.sgame == 1) & XP.is_home & fav, 'post|game 7 home team': (XP.sgame == 7) & XP.is_home,
          'post|game 7 total': one & (XP.sgame == 7), 'post|first round, top seed side (favorite of 8+)': (XP.sgame <= 7) & (XP.exp >= 8)}
    kp = []; rows_for(XP, SP, kp); KP = pd.concat(kp, ignore_index=True)
    F = walk(KP, out, 'NBA PLAYOFFS', n_min=30, show=20)
    rec = lambda f: f'{int(f.r.sum())}-{int((1 - f.r).sum())} ({100 * f.r.mean():.1f}%)' if len(f) else '0-0'
    RN = {1: 'first round', 2: 'second round', 3: 'conference finals', 4: 'Finals'}
    for r, nm in RN.items(): out.append(f'NBA PLAYOFFS forward, {nm}: {rec(F[F.rnd == r])}')
    for o in out: log(o)
    s_ = ' ‖ '.join(out); [print(f'::notice title=hunt84r {i + 1}::{s_[i * 3900:(i + 1) * 3900]}') for i in range((len(s_) + 3899) // 3900)]
