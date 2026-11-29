# Hunt 83 (Nov 28, 2026 — the owner, 6:15 pm: "yup", to giving college basketball the same full sweep as college football's hunts 81 and 82).
# STUDY ONLY. Men's college basketball angles, every area, walk-forward and by tier (CLAUDE.md rules 12 and 15): each season's rules are picked
# only from the seasons before it (over break-even in both halves of them, n >= 40) and scored in that season; split high-major vs high-major,
# the rest vs the rest, high-major vs the rest, and walked inside each tier. High-majors: ACC, Big Ten, Big 12, SEC, Big East, Pac-12 through 2024.
#  1. Stat mismatches — the day's single biggest gap (each team on its previous 10 games this season, 5+): points, made threes, three-point %,
#     effective FG %, rebounds, offensive rebounds, turnovers, steals, blocks, assists, free-throw attempts, possessions.
#  2. Spots — rest, home underdogs, road favorites, neutral sites, conference play, AP rankings, upsets last game, rematches, rivalries,
#     line movement, totals at the extremes, the calendar (November, February, conference tournaments, the NCAA tournament).
#  3. Moneylines, by return.
# Each rule is tried as: that team covers / the other side, its team total over / under, the game over / under. Graded on CBBD's lines
# (the books' average spread and total). Prints aggregate tables only.
import math, json, os, re
import numpy as np, pandas as pd
from load import answers, frame, pick
import hunt79

HM = {'ACC', 'Big Ten', 'Big 12', 'SEC', 'Big East'}
def is_hm(conf, season):
    c = str(conf or '')
    return c in HM or (c == 'Pac-12' and season <= 2024)

def num(s): return pd.to_numeric(s, errors='coerce')

def opp_of(T, c):   # the same game's value for the other team (a dict lookup: a MultiIndex .get per row is far too slow here)
    d = dict(zip(zip(T.gid, T.team), T[c])); return [d.get(k, np.nan) for k in zip(T.gid, T.opp)]

def build(log):
    rows = []; KEY = {}
    def flat(d, pre=''):
        o = {}
        for k, v in d.items():
            if isinstance(v, dict): o.update(flat(v, pre + k + '.'))
            else: o[pre + k] = v
        return o
    for path, L in answers('bb_tgames'):
        for r in L or []:
            if not isinstance(r, dict): continue
            f = flat(r)
            def first(*pats):   # the key each pattern matches, found once and kept (the answers share one shape)
                kk = KEY.get(pats)
                if kk is None or kk not in f:
                    kk = next((k for p in pats for k in f if re.fullmatch(p, k)), '')
                    if kk: KEY[pats] = kk
                return f.get(kk, np.nan) if kk else np.nan
            rows.append((f.get('gameId'), f.get('season'), f.get('team'), f.get('opponent'), f.get('isHome'), f.get('startDate'), f.get('conference'), f.get('opponentConference'),
                         first(r'teamStats\.points(\.total)?'), first(r'opponentStats\.points(\.total)?'),
                         first(r'teamStats\.(threePointFieldGoals|threePointers)\.made'), first(r'teamStats\.(threePointFieldGoals|threePointers)\.attempted'),
                         first(r'teamStats\.fieldGoals\.made'), first(r'teamStats\.fieldGoals\.attempted'),
                         first(r'teamStats\.rebounds\.total', r'teamStats\.rebounds'), first(r'teamStats\.rebounds\.offensive'),
                         first(r'teamStats\.turnovers\.total', r'teamStats\.turnovers'), first(r'teamStats\.steals'), first(r'teamStats\.blocks'), first(r'teamStats\.assists'),
                         first(r'teamStats\.possessions', r'teamStats\.pace'), first(r'teamStats\.freeThrows\.attempted')))
    T = pd.DataFrame(rows, columns=['gid', 'season', 'team', 'opp', 'home', 'date', 'conf', 'oconf', 'pf', 'pa', 'm3', 'a3', 'fgm', 'fga', 'reb', 'oreb', 'tov', 'stl', 'blk', 'ast', 'poss', 'fta'])
    for c in ['pf', 'pa', 'm3', 'a3', 'fgm', 'fga', 'reb', 'oreb', 'tov', 'stl', 'blk', 'ast', 'poss', 'fta']: T[c] = num(T[c])
    T = T.drop_duplicates(['gid', 'team'])
    g = frame('bb_games', flat=False)
    gi = {k: i for i, k in enumerate(pick(g, 'id'))}
    col = lambda *n: dict(zip(pick(g, 'id'), pick(g, *n)))
    hm, neu, cg, st, tour, dt, hc, ac = col('homeTeam'), col('neutralSite'), col('conferenceGame'), col('seasonType'), col('tournament'), col('startDate'), col('homeConference'), col('awayConference')
    T['date'] = T.date.fillna(T.gid.map(dt)); T['dt'] = pd.to_datetime(T.date, utc=True, errors='coerce'); T = T.dropna(subset=['dt'])
    T['is_home'] = [h == t if isinstance(h, str) else bool(x) for h, t, x in zip(T.gid.map(hm), T.team, T.home)]
    T['neutral'] = T.gid.map(neu).fillna(False).astype(bool); T['conf_game'] = T.gid.map(cg).fillna(False).astype(bool)
    T['post'] = T.gid.map(st).astype(str).str.lower().eq('postseason'); T['tour'] = T.gid.map(tour).astype(str)
    T['conf'] = T.conf.fillna(pd.Series([(hc.get(a) if i else ac.get(a)) for a, i in zip(T.gid, T.is_home)], index=T.index))
    T['oconf'] = T.oconf.fillna(pd.Series([(ac.get(a) if i else hc.get(a)) for a, i in zip(T.gid, T.is_home)], index=T.index))
    # lines: the books' average spread (home side) and total; the open where given; the consensus moneyline, else the first book's
    l = frame('bb_lines', flat=False); LN = {}
    for gid, Ls in zip(pick(l, 'gameId', 'id'), pick(l, 'lines')):
        if not isinstance(Ls, list) or not Ls: continue
        m = lambda k: (lambda v: float(np.mean(v)) if v else np.nan)([float(x[k]) for x in Ls if x.get(k) not in (None, '')])
        c = [x for x in Ls if str(x.get('provider', '')).lower() == 'consensus'] or Ls
        LN[gid] = {'sp': m('spread'), 'ou': m('overUnder'), 'sp0': m('spreadOpen'), 'ou0': m('overUnderOpen'),
                   'hml': next((float(x['homeMoneyline']) for x in c if x.get('homeMoneyline') not in (None, '')), np.nan),
                   'aml': next((float(x['awayMoneyline']) for x in c if x.get('awayMoneyline') not in (None, '')), np.nan)}
    X = T.gid.map(LN); get = lambda k: np.array([x[k] if isinstance(x, dict) else np.nan for x in X], dtype=float)
    sgn = np.where(T.is_home, 1.0, -1.0)
    T['line'] = sgn * get('sp'); T['exp'] = -T.line; T['ou'] = get('ou'); T['exp0'] = -sgn * get('sp0'); T['ou0'] = get('ou0')
    T['ml'] = np.where(T.is_home, get('hml'), get('aml'))
    T['margin'] = T.pf - T.pa; T['cover'] = T.margin + T.line; T['win'] = (T.margin > 0).astype(float)
    T['p3'] = T.m3 / T.a3.where(T.a3 > 0); T['efg'] = (T.fgm + .5 * T.m3) / T.fga.where(T.fga > 0)
    T['imp'] = (T.ou + T.exp) / 2
    T['cov'] = np.where(T.cover > 0, 1.0, np.where(T.cover < 0, 0.0, np.nan))
    T['tto'] = np.where(T.pf > T.imp, 1.0, np.where(T.pf < T.imp, 0.0, np.nan))
    T['gov'] = np.where(T.pf + T.pa > T.ou, 1.0, np.where(T.pf + T.pa < T.ou, 0.0, np.nan))
    T['mlp'] = np.where(T.ml.isna() | (T.margin == 0), np.nan, np.where(T.margin > 0, np.where(T.ml > 0, T.ml / 100, 100 / T.ml.abs()), -1.0))
    hmA = np.array([is_hm(c, s) for c, s in zip(T.conf, T.season)]); hmB = np.array([is_hm(c, s) for c, s in zip(T.oconf, T.season)])
    T['tier'] = np.where(hmA & hmB, 'HvH', np.where(~hmA & ~hmB, 'RvR', 'HvR'))
    et = T.dt.dt.tz_convert('America/New_York'); T['day'] = et.dt.date.astype(str); T['mon'] = et.dt.month; T['hr'] = et.dt.hour; T['dow'] = et.dt.dayofweek
    # schedule context (same season)
    T = T.sort_values(['team', 'dt']); g2 = T.groupby(['team', 'season'])
    for c in ('dt', 'margin', 'cover', 'exp', 'opp', 'win'): T['p_' + c] = g2[c].shift(1)
    T['n_opp'] = g2.opp.shift(-1)
    T['rest'] = (T.dt - T.p_dt).dt.total_seconds() / 86400
    T['orest'] = opp_of(T, 'rest')
    T['gno'] = g2.cumcount() + 1; T['ng'] = g2.gid.transform('count')
    # earlier meeting this season
    T = T.sort_values('dt'); seen = {}; prevm = []
    for s, t, o, m in zip(T.season, T.team, T.opp, T.margin): k = (s, t, o); prevm.append(seen.get(k, np.nan)); seen[k] = m
    T['lastm'] = prevm
    # AP poll: the latest poll before the game
    rk = frame('bb_rankings', flat=False)
    if len(rk):
        R = pd.DataFrame({'season': pick(rk, 'season'), 'pd': pd.to_datetime(pick(rk, 'pollDate'), utc=True, errors='coerce'), 'pt': pick(rk, 'pollType').astype(str),
                          'team': pick(rk, 'team', 'school'), 'rank': num(pick(rk, 'ranking', 'rank'))})
        R = R[R.pt.str.contains('AP') & R.team.notna()].sort_values('pd')
        polls = {s: sorted(set(x.pd)) for s, x in R.groupby('season')}; RK = {(s, d, t): r for s, d, t, r in zip(R.season, R.pd, R.team, R['rank'])}
        def rank_at(s, t, dt_, back=0):
            P = [d for d in polls.get(s, []) if d < dt_]
            if len(P) <= back: return np.nan
            return RK.get((s, P[-1 - back], t), np.nan)
        T['rk'] = [rank_at(s, t, d) for s, t, d in zip(T.season, T.team, T.dt)]; T['ork'] = [rank_at(s, o, d) for s, o, d in zip(T.season, T.opp, T.dt)]
        T['p_rk'] = [rank_at(s, t, d, 1) for s, t, d in zip(T.season, T.team, T.dt)]
        T['p_ork'] = [rank_at(s, o, d) if isinstance(o, str) else np.nan for s, o, d in zip(T.season, T.p_opp, T.dt)]
    else: T['rk'] = T['ork'] = T['p_rk'] = T['p_ork'] = np.nan
    try:
        RV = json.load(open(os.path.join(os.path.dirname(__file__), 'cbb-rivalries.json')))['r']; RV = {frozenset((x['a'], x['b'])) for x in RV}
    except Exception: RV = set()
    T['riv'] = [frozenset((a, b)) in RV for a, b in zip(T.team, T.opp)]
    log(f'hunt83 data: {len(T)} team-games · lines {T.line.notna().mean():.2f} · totals {T.ou.notna().mean():.2f} · open {T.exp0.notna().mean():.2f} · moneylines {T.ml.notna().mean():.2f} · AP {T.rk.notna().mean():.2f} · rivalries {int(T.riv.sum())}')
    return T

def mismatch_rows(T, keep):
    M = {'pf': 1, 'm3': 1, 'p3': 1, 'efg': 1, 'reb': 1, 'oreb': 1, 'tov': -1, 'stl': 1, 'blk': 1, 'ast': 1, 'fta': 1, 'poss': 1}
    M = {k: v for k, v in M.items() if T[k].notna().mean() > .5}
    for m in M: T['d_' + m] = opp_of(T, m)
    T = hunt79.rolling(T, M, n=10, minn=5, by_season=True)
    for m in M:
        T['opp_r_' + m] = opp_of(T, 'r_' + m); T['opp_rd_' + m] = opp_of(T, 'r_d_' + m)
    return T, M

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
                    lab = {('cov', 1): 'covers', ('cov', 0): 'other side covers', ('tto', 1): 'team total over', ('tto', 0): 'team total under', ('gov', 1): 'game over', ('gov', 0): 'game under'}[(bet, d)]
                    keep.append(pd.DataFrame({'rule': f'stat|{m}|{side} → {lab}', 'season': top.season.values, 'tier': top.tier.values, 'r': v.values}))

def spots(T):
    one = T.is_home | (T.neutral & (T.team < T.opp)); home = T.is_home & ~T.neutral; road = ~T.is_home & ~T.neutral
    fav, dog = T.exp >= .5, T.exp <= -.5
    return {
        'rest|back-to-back (1 day or less) vs rested 2+': (T.rest <= 1.5) & (T.orest >= 2), 'rest|5+ days off vs 2 or fewer': (T.rest >= 5) & (T.orest <= 2.5),
        'loc|home underdog': home & dog, 'loc|home underdog of 7+': home & (T.exp <= -7), 'loc|road favorite of 10+': road & (T.exp >= 10),
        'loc|neutral-site favorite': T.neutral & fav, 'loc|neutral-site game total': T.neutral & one,
        'conf|conference game underdog of 10+': T.conf_game & (T.exp <= -10), 'conf|non-conference favorite of 20+': ~T.conf_game & (T.exp >= 20),
        'conf|conference game total': T.conf_game & one, 'conf|non-conference game total': ~T.conf_game & one,
        'rank|unranked home underdog vs a ranked team': home & dog & T.rk.isna() & T.ork.notna(), 'rank|ranked road favorite vs unranked': road & fav & T.rk.notna() & T.ork.isna(),
        'rank|ranked team after a loss': T.rk.notna() & (T.p_margin < 0), 'rank|newly ranked': T.rk.notna() & T.p_rk.isna(),
        'rank|top 10 favorite of 15+ vs unranked': (T.rk <= 10) & T.ork.isna() & (T.exp >= 15), 'rank|ranked vs ranked underdog': T.rk.notna() & T.ork.notna() & dog,
        'last|lost as a 10+ favorite last game': (T.p_exp >= 10) & (T.p_margin < 0), 'last|won by 30+ last game': T.p_margin >= 30, 'last|lost by 20+ last game': T.p_margin <= -20,
        'last|covered by 15+ last game': T.p_cover >= 15, 'last|missed the line by 15+ last game': T.p_cover <= -15, 'last|beat a ranked team last game': (T.p_margin > 0) & T.p_ork.notna(),
        'rev|lost to this team earlier this season': T.lastm < 0, 'rev|lost by 15+ to this team earlier this season': T.lastm <= -15, 'rev|beat this team by 15+ earlier this season': T.lastm >= 15,
        'riv|rivalry game underdog': T.riv & dog, 'riv|rivalry home underdog': T.riv & home & dog, 'riv|rivalry game total': T.riv & one,
        'move|spread moved 2+ toward this team': (T.exp - T.exp0) >= 2, 'move|spread moved 2+ toward, underdog': ((T.exp - T.exp0) >= 2) & dog,
        'move|total up 3+': one & ((T.ou - T.ou0) >= 3), 'move|total down 3+': one & ((T.ou - T.ou0) <= -3),
        'tot|total 160+': one & (T.ou >= 160), 'tot|total 125 or under': one & (T.ou <= 125),
        'cal|November game total': one & (T.mon == 11), 'cal|February game total': one & (T.mon == 2), 'cal|November favorite of 15+': (T.mon == 11) & (T.exp >= 15),
        'cal|conference tournament favorite': T.post & ~T.tour.str.contains('NCAA|NIT|CBI|CIT', na=False) & fav, 'cal|NCAA tournament underdog': T.tour.str.contains('NCAA', na=False) & dog,
        'cal|NCAA tournament game total': T.tour.str.contains('NCAA', na=False) & one, 'cal|last 3 regular-season games, underdog': ~T.post & (T.gno >= T.ng - 2) & dog,
        'time|late tip (9 pm Eastern+) game total': one & (T.hr >= 21), 'time|Saturday home underdog': home & dog & (T.dow == 5),
    }

def rows_for(T, S, keep):
    game = ('loc|neutral-site game', 'conf|conference game total', 'conf|non-conference game', 'riv|rivalry game total', 'move|total', 'tot|', 'cal|November game', 'cal|February', 'cal|NCAA tournament game', 'time|late')
    for nm, msk in S.items():
        d = T[msk.fillna(False).astype(bool)]
        for bet in ('cov', 'tto', 'gov'):
            if nm.startswith(game) and bet != 'gov': continue
            for dr in (1, 0):
                v = d[bet] if dr else 1 - d[bet]
                lab = {('cov', 1): 'covers', ('cov', 0): 'other side covers', ('tto', 1): 'team total over', ('tto', 0): 'team total under', ('gov', 1): 'game over', ('gov', 0): 'game under'}[(bet, dr)]
                keep.append(pd.DataFrame({'rule': f'{nm} → {lab}', 'season': d.season.values, 'tier': d.tier.values, 'r': v.values}))

def walk(R, out, lab, be=.524, n_min=40, kind='rate', show=12):
    R = R.dropna(subset=['r'])
    if kind == 'rate': R = R[(R.r == 0) | (R.r == 1)]
    seasons = sorted(int(s) for s in R.season.unique()); F = []
    G = R.groupby(['rule', 'season']).r.agg(['sum', 'count']).unstack('season').fillna(0)   # per rule and season: total and count, once
    for Y in seasons:
        prior = [s for s in seasons if s < Y]
        if len(prior) < 4: continue
        h = len(prior) // 2; A, B = prior[:h], prior[h:]
        sa, ca = G['sum'][A].sum(axis=1), G['count'][A].sum(axis=1); sb, cb = G['sum'][B].sum(axis=1), G['count'][B].sum(axis=1)
        ok = (ca > 0) & (cb > 0) & (sa / ca.where(ca > 0) > be) & (sb / cb.where(cb > 0) > be) & (ca + cb >= n_min)
        sel = set(ok[ok].index)
        F.append(R[(R.season == Y) & R.rule.isin(sel)].assign(Y=Y))
    F = pd.concat(F) if F else R.iloc[:0].assign(Y=0)
    rec = lambda f: f'{int(f.r.sum())}-{int((1 - f.r).sum())} ({100 * f.r.mean():.1f}%)' if kind == 'rate' else f'{len(f)} bets, {f.r.sum():+.1f} units ({100 * f.r.mean():+.1f}% a bet)'
    out.append(f'{lab} ALL forward {rec(F) if len(F) else "none"}')
    for t in ('HvH', 'RvR', 'HvR'):
        f = F[F.tier == t]
        if len(f): out.append(f'  {lab} forward {t}: {rec(f)}, {100 * len(f) / max(1, len(F)):.0f}% of picks')
    rows = []
    for k, f in F.groupby('rule'):
        if f.Y.nunique() < 3: continue
        x = R[R.rule == k]
        tiers = ' · '.join(f'{t} {rec(f[f.tier == t])}' for t in ('HvH', 'RvR', 'HvR') if (f.tier == t).any())
        rows.append((f.r.mean(), f'{k} · forward {rec(f)}, {f.Y.nunique()} seasons [{tiers}] · all seasons {rec(x)}'))
    for _, s in sorted(rows, reverse=True)[:show]: out.append('  ' + s)
    if len(rows) > show: out.append(f'  … {len(rows) - show} more picked in 3+ seasons, all below the ones above')

def run(reg, log, D):
    out = []
    T = build(log)
    T, M = mismatch_rows(T, None)
    X = T[T.line.notna() & (T.season >= 2015)].copy()
    out.append(f'hunt83 CBB: {len(X)} team-games with a line 2015+ · tiers ' + ' · '.join(f'{t} {100 * (X.tier == t).mean():.0f}%' for t in ('HvH', 'RvR', 'HvR'))
               + f' · stats: {",".join(M)}')
    # (Nov 28, 8:12 pm — the owner: "hoping tournament was left out of the regular season games") the regular season on its own: conference
    # tournaments and the NCAA / NIT / CBI / CIT are tested apart below (each team's last 10 games still run into the tournament, as they would live)
    XP = X[X.post].copy(); X = X[~X.post].copy()
    out.append(f'regular season: {len(X)} team-games · postseason (conference tournaments and after): {len(XP)}')
    keep = []; picks_for(X, M, keep); rows_for(X, spots(X), keep)
    R = pd.concat(keep, ignore_index=True)
    walk(R, out, 'CBB', show=25)
    for t in ('HvH', 'RvR'):   # inside one tier: the day's biggest mismatch among that tier's games, rules from that tier's seasons
        kt = []; picks_for(X[X.tier == t].copy(), M, kt); kt.append(R[~R.rule.str.startswith('stat|') & (R.tier == t)])
        walk(pd.concat(kt, ignore_index=True), out, f'CBB {t}-only', show=10)
    # the postseason on its own (8:12 pm — "test it as only during the conference and ncaa tournament"): the neutral-site under there, and the rest of
    # the spots, every game in them (the season's last weeks, so the day's single biggest mismatch is left to the regular season)
    ncaa = XP.tour.str.contains('NCAA', na=False); ct = ~XP.tour.str.contains('NCAA|NIT|CBI|CIT|Crown', na=False)
    one = XP.is_home | (XP.neutral & (XP.team < XP.opp)); fav = XP.exp >= .5
    SP = {'post|neutral-site favorite (all postseason)': XP.neutral & fav, 'post|neutral-site game (all postseason)': XP.neutral & one,
          'post|conference tournament, neutral-site favorite': ct & XP.neutral & fav, 'post|conference tournament, neutral-site game': ct & XP.neutral & one,
          'post|NCAA tournament favorite': ncaa & fav, 'post|NCAA tournament game': ncaa & one,
          'post|conference tournament, home team': ct & XP.is_home & ~XP.neutral, 'post|conference tournament favorite of 10+': ct & (XP.exp >= 10),
          'post|NCAA tournament underdog of 10+': ncaa & (XP.exp <= -10), 'post|NCAA tournament favorite of 1–5': ncaa & XP.exp.between(1, 5)}
    kp = []
    for nm, msk in SP.items():
        d = XP[msk.fillna(False).astype(bool)]
        for bet in ('cov', 'gov') if not nm.endswith('game (all postseason)') and not nm.endswith('neutral-site game') and not nm.endswith('NCAA tournament game') else ('gov',):
            for dr in (1, 0):
                v = d[bet] if dr else 1 - d[bet]
                kp.append(pd.DataFrame({'rule': f'{nm} → {({("cov", 1): "covers", ("cov", 0): "other side covers", ("gov", 1): "game over", ("gov", 0): "game under"})[(bet, dr)]}',
                                        'season': d.season.values, 'tier': d.tier.values, 'r': v.values}))
    KP = pd.concat(kp, ignore_index=True)
    walk(KP, out, 'CBB POSTSEASON', n_min=30, show=20)
    for t in ('HvH', 'RvR'): walk(KP[KP.tier == t], out, f'CBB POSTSEASON {t}', n_min=30, show=8)
    ml = []
    dog = X.ml > 100
    for nm, msk in {'home underdog +150 to +400': X.is_home & ~X.neutral & X.ml.between(150, 400), 'road underdog +150 to +400': ~X.is_home & ~X.neutral & X.ml.between(150, 400),
                    'underdog +400 to +1000': X.ml.between(400, 1000), 'favorite −150 to −400': X.ml.between(-400, -150), 'ranked underdog': dog & X.rk.notna(),
                    'NCAA tournament underdog': dog & X.tour.str.contains('NCAA', na=False), 'unranked home underdog vs ranked': X.is_home & dog & X.rk.isna() & X.ork.notna()}.items():
        d = X[msk.fillna(False)]; ml.append(pd.DataFrame({'rule': 'ml|' + nm, 'season': d.season.values, 'tier': d.tier.values, 'r': d.mlp.values}))
    walk(pd.concat(ml, ignore_index=True), out, 'CBB MONEYLINES (regular season)', be=0.0, kind='roi')
    for o in out: log(o)
    s_ = ' ‖ '.join(out); [print(f'::notice title=hunt83 {i + 1}::{s_[i * 3900:(i + 1) * 3900]}') for i in range((len(s_) + 3899) // 3900)]
