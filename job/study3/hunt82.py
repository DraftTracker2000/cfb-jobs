# Hunt 82 (Nov 28, 2026 — the owner, 12:29 pm: "i’m still on the no college football player props or betting on individual players. but we
# should definitely exhaust all areas of angles"). STUDY ONLY. Every other area of college football angles, each as a rule on team-games,
# through the same walk forward as hunt 81 (CLAUDE.md rule 12: each season's rules are picked only from the seasons before it — over the
# break-even in both halves of them, n >= 40 — then scored in that season) and split by tier (rule 15: power vs power, the rest vs the rest,
# power vs the rest; and walked inside each tier). No player props, no player bets.
# Areas: weather · travel and time zones · altitude · kickoff day, time and rest · line movement · rankings · look-ahead and letdown ·
# revenge · rivalries · coaching changes · season timing and bowl eligibility · overreaction to last week · totals at the extremes ·
# neutral sites · teaser legs (break-even 72.4%) · moneylines (priced, by return). Each spot is tried six ways: that team covers or the
# other side does, its team total over or under, the game over or under. Graded on CFBD's main lines (consensus spread, else the books'
# average; the books' average total; moneylines: the consensus price, else the first book's). Prints aggregate tables only.
import math
from zoneinfo import ZoneInfo
import numpy as np, pandas as pd
from load import answers, year_of
import hunt79, cfb_base

ET = ZoneInfo('America/New_York')
POWER = {'SEC', 'Big Ten', 'ACC', 'Big 12'}
def is_power(conf, team, season):
    c = str(conf or '')
    return team == 'Notre Dame' or c in POWER or (c in ('Pac-12', 'Pac-10') and season <= 2023) or (c == 'Big East' and season <= 2012)

def hav(a, b, c, d):
    if any(x is None or (isinstance(x, float) and math.isnan(x)) for x in (a, b, c, d)): return np.nan
    a, b, c, d = map(math.radians, (a, b, c, d)); h = math.sin((c - a) / 2) ** 2 + math.cos(a) * math.cos(c) * math.sin((d - b) / 2) ** 2
    return 3958.8 * 2 * math.asin(math.sqrt(h))

def tzoff(tz, dt):
    try: return ZoneInfo(tz).utcoffset(dt.to_pydatetime().replace(tzinfo=None)).total_seconds() / 3600
    except Exception: return np.nan

def num(v):
    try: return float(v)
    except Exception: return np.nan

def load_extra(log):
    """per-game: venue, kickoff, weather, open/close lines, moneylines; per team-season: home location; per season-week: AP ranks"""
    gx = {}
    for path, L in answers('cf_games'):
        for g in L or []:
            if not isinstance(g, dict): continue
            gx[g.get('id')] = {'venue': g.get('venueId'), 'tbd': bool(g.get('startTimeTBD')), 'home': g.get('homeTeam')}
    wx = {}
    for path, L in answers('cf_weather'):
        for w in L or []:
            if isinstance(w, dict): wx[w.get('id')] = {'indoor': bool(w.get('gameIndoors')), 'temp': num(w.get('temperature')), 'wind': num(w.get('windSpeed')),
                                                        'rain': num(w.get('precipitation')), 'snow': num(w.get('snowfall'))}
    ln = {}
    for path, L in answers('cf_lines'):
        for x in L or []:
            ls = x.get('lines') or [] if isinstance(x, dict) else []
            if not ls: continue
            c = [l for l in ls if str(l.get('provider', '')).lower() == 'consensus'] or ls
            sp = [num(l.get('spread')) for l in c if l.get('spread') not in (None, '')]; so = [num(l.get('spreadOpen')) for l in c if l.get('spreadOpen') not in (None, '')]
            ou = [num(l.get('overUnder')) for l in ls if l.get('overUnder') not in (None, '')]; oo = [num(l.get('overUnderOpen')) for l in ls if l.get('overUnderOpen') not in (None, '')]
            hm = [num(l.get('homeMoneyline')) for l in c if l.get('homeMoneyline') not in (None, '')]; am = [num(l.get('awayMoneyline')) for l in c if l.get('awayMoneyline') not in (None, '')]
            m = lambda v: float(np.nanmean(v)) if v and not all(math.isnan(a) for a in v) else np.nan
            ln[x.get('id')] = {'sp0': m(so), 'ou': m(ou), 'ou0': m(oo), 'hml': hm[0] if hm else np.nan, 'aml': am[0] if am else np.nan}
    ven = {}
    for path, L in answers('cf_venues'):
        for v in L or []:
            if isinstance(v, dict):
                loc = v.get('location') or {}
                ven[v.get('id')] = {'lat': num(v.get('latitude', loc.get('x'))), 'lon': num(v.get('longitude', loc.get('y'))), 'elev': num(v.get('elevation')),
                                    'tz': v.get('timezone'), 'dome': bool(v.get('dome'))}
    home = {}
    for path, L in answers('cf_teams'):
        y = year_of(path)
        for t in L or []:
            if not isinstance(t, dict): continue
            loc = t.get('location') or {}
            home[(t.get('school'), y)] = {'lat': num(loc.get('latitude')), 'lon': num(loc.get('longitude')), 'elev': num(loc.get('elevation')), 'tz': loc.get('timezone')}
    rk = {}
    for path, L in answers('cf_rankings'):
        for w in L or []:
            if not isinstance(w, dict) or str(w.get('seasonType', 'regular')) != 'regular': continue
            for p in w.get('polls') or []:
                if 'AP' not in str(p.get('poll', '')): continue
                for r in p.get('ranks') or []: rk[(w.get('season'), w.get('week'), r.get('school'))] = r.get('rank')
    log(f'hunt82 data: {len(gx)} games · weather {len(wx)} · lines {len(ln)} · venues {len(ven)} · team homes {len(home)} · AP ranks {len(rk)}')
    return gx, wx, ln, ven, home, rk

def build(log):
    G, T, CO, TS = cfb_base.build()
    gx, wx, ln, ven, home, rk = load_extra(log)
    T = T[T.both_fbs & T.exp.notna() & (T.stype == 'regular')].copy()
    T['dt'] = pd.to_datetime(T.date, utc=True, errors='coerce'); T = T.dropna(subset=['dt']).sort_values('dt')
    L = T.gid.map(ln)
    T['ou'] = [x['ou'] if isinstance(x, dict) else np.nan for x in L]; T['ou0'] = [x['ou0'] if isinstance(x, dict) else np.nan for x in L]
    sp0 = [x['sp0'] if isinstance(x, dict) else np.nan for x in L]
    ish = np.array([isinstance(x, dict) and x.get('home') == t for x, t in zip(T.gid.map(gx), T.team)])   # this row is CFBD's home side (neutral sites too)
    T['exp0'] = np.where(ish, -np.array(sp0, dtype=float), np.array(sp0, dtype=float))   # expected margin at the open, this team's side
    T['ml'] = [(x['hml'] if h else x['aml']) if isinstance(x, dict) else np.nan for x, h in zip(L, ish)]
    T['imp'] = (T.ou + T.exp) / 2
    T['cov'] = np.where(T.cover > 0, 1.0, np.where(T.cover < 0, 0.0, np.nan))
    T['tto'] = np.where(T.pf > T.imp, 1.0, np.where(T.pf < T.imp, 0.0, np.nan))
    T['gov'] = np.where(T.pf + T.pa > T.ou, 1.0, np.where(T.pf + T.pa < T.ou, 0.0, np.nan))
    T['mlp'] = np.where(T.ml.isna() | (T.margin == 0), np.nan, np.where(T.margin > 0, np.where(T.ml > 0, T.ml / 100, 100 / T.ml.abs()), -1.0))
    pw = np.array([is_power(c, t, s) for c, t, s in zip(T.conf, T.team, T.season)]); po = np.array([is_power(c, t, s) for c, t, s in zip(T.oconf, T.opp, T.season)])
    T['tier'] = np.where(pw & po, 'PvP', np.where(~pw & ~po, 'GvG', 'PvG')); T['pw'] = pw
    # kickoff (Eastern), weather, venue, travel
    X = T.gid.map(gx); W = T.gid.map(wx)
    T['tbd'] = [x['tbd'] if isinstance(x, dict) else True for x in X]
    et = T.dt.dt.tz_convert('America/New_York'); T['hr'] = et.dt.hour + et.dt.minute / 60; T['dow'] = et.dt.dayofweek; T['mon'] = et.dt.month
    T['indoor'] = [w['indoor'] if isinstance(w, dict) else np.nan for w in W]
    for k in ('temp', 'wind', 'rain', 'snow'): T[k] = [w[k] if isinstance(w, dict) else np.nan for w in W]
    V = [ven.get(x['venue']) if isinstance(x, dict) else None for x in X]
    T['velev'] = [v['elev'] if v else np.nan for v in V]
    for c in ('dome',): T['vdome'] = [v['dome'] if v else np.nan for v in V]
    H = [home.get((t, s)) or home.get((t, s - 1)) for t, s in zip(T.team, T.season)]; HO = [home.get((t, s)) or home.get((t, s - 1)) for t, s in zip(T.opp, T.season)]
    T['miles'] = [hav(h['lat'], h['lon'], v['lat'], v['lon']) if h and v else np.nan for h, v in zip(H, V)]
    T['latd'] = [v['lat'] - h['lat'] if h and v else np.nan for h, v in zip(H, V)]   # + = playing north of home
    T['helev'] = [h['elev'] if h else np.nan for h in H]; T['oelev'] = [h['elev'] if h else np.nan for h in HO]
    T['tzd'] = [tzoff(v['tz'], d) - tzoff(h['tz'], d) if h and v and h.get('tz') and v.get('tz') else np.nan for h, v, d in zip(H, V, T.dt)]   # + = playing east of home
    # schedule context: previous and next game (same season), rest days
    T = T.sort_values(['team', 'dt'])
    g = T.groupby(['team', 'season'])
    for c in ('dt', 'margin', 'cover', 'exp', 'opp', 'gid', 'win'): T['p_' + c] = g[c].shift(1)
    for c in ('opp', 'dt'): T['n_' + c] = g[c].shift(-1)
    T['rest'] = (T.dt - T.p_dt).dt.days
    O = T.set_index(['gid', 'team']); T['orest'] = [O.rest.get((a, b), np.nan) for a, b in zip(T.gid, T.opp)]
    T['wins_b'] = g.win.cumsum() - T.win; T['gno'] = g.cumcount() + 1; T['ng'] = g.gid.transform('count')
    # AP ranks: the poll of that week (else the week before)
    R = lambda s, w, t: rk.get((s, w, t)) or rk.get((s, w - 1, t))
    T['rk'] = [R(s, w, t) for s, w, t in zip(T.season, T.week, T.team)]; T['ork'] = [R(s, w, t) for s, w, t in zip(T.season, T.week, T.opp)]
    T['p_ork'] = [R(s, w - 1, o) if isinstance(o, str) else None for s, w, o in zip(T.season, T.week, T.p_opp)]
    T['n_ork'] = [R(s, w, o) if isinstance(o, str) else None for s, w, o in zip(T.season, T.week, T.n_opp)]
    T['p_rk'] = [rk.get((s, w - 1, t)) for s, w, t in zip(T.season, T.week, T.team)]
    # last season's meeting with this opponent
    last = {}
    for s, t, o, m in zip(T.season, T.team, T.opp, T.margin): last[(s, t, o)] = m
    T['lastm'] = [last.get((s - 1, t, o), np.nan) for s, t, o in zip(T.season, T.team, T.opp)]
    # coaches: first season at this school; facing a school he coached the year before
    co = CO.set_index(['team', 'season']).coach
    T['newco'] = [isinstance(c, str) and co.get((t, s - 1)) not in (None, c) for c, t, s in zip(T.coach, T.team, T.season)]
    prevteam = {}
    for (t, s), c in co.items(): prevteam[(c, s)] = t
    T['vsold'] = [isinstance(c, str) and prevteam.get((c, s - 1)) == o for c, s, o in zip(T.coach, T.season, T.opp)]
    # turnovers last game (box scores)
    rows = []
    for path, L in answers('cf_box'):
        for r in L or []:
            gid, team, conf, ha, pts, aid, name, st = r
            if not isinstance(st, dict): continue
            rows.append((gid, team, pd.to_numeric(st.get('passing.INT'), errors='coerce'), pd.to_numeric(st.get('fumbles.LOST'), errors='coerce')))
    if rows:
        B = pd.DataFrame(rows, columns=['gid', 'team', 'int', 'fl']).fillna(0).groupby(['gid', 'team']).sum().reset_index()
        gv = {(a, b): i + f for a, b, i, f in zip(B.gid, B.team, B.int, B.fl)}
        T['give'] = [gv.get((a, b), np.nan) for a, b in zip(T.gid, T.team)]; T['take'] = [gv.get((a, b), np.nan) for a, b in zip(T.gid, T.opp)]
        T['p_tom'] = T.groupby(['team', 'season'])['take'].shift(1) - T.groupby(['team', 'season'])['give'].shift(1)
    else: T['p_tom'] = np.nan
    return T

def rivals():
    try:
        import json, os
        p = os.path.join(os.path.dirname(__file__), 'cfb-rivalries.json')
        R = json.load(open(p))['r']; return {frozenset((a, b)) for _, _, a, b, *_ in R}
    except Exception: return set()

def spots(T, log):
    one = (T.ishome == 1) | ((T.ishome == .5) & (T.team < T.opp))   # game-level rules: one row a game
    out_ = ~T.indoor.fillna(False).astype(bool) & ~T.vdome.fillna(False).astype(bool)
    fav, dog = T.exp >= 0.5, T.exp <= -0.5
    RV = rivals(); riv = pd.Series([frozenset((a, b)) in RV for a, b in zip(T.team, T.opp)], index=T.index)
    p_riv = pd.Series([isinstance(o, str) and frozenset((a, o)) in RV for a, o in zip(T.team, T.p_opp)], index=T.index)
    late = T.gno >= T.ng - 1
    S = {
        # weather (outdoor games)
        'wx|wind 15+ mph': one & out_ & (T.wind >= 15), 'wx|wind 20+ mph': one & out_ & (T.wind >= 20),
        'wx|32°F or colder': one & out_ & (T.temp <= 32), 'wx|85°F or hotter': one & out_ & (T.temp >= 85),
        'wx|rain': one & out_ & (T.rain > 0.02) & ~(T.snow > 0), 'wx|snow': one & out_ & (T.snow > 0),
        'wx|crisp fall day (45–62°F, under 10 mph, dry)': one & out_ & T.temp.between(45, 62) & (T.wind < 10) & ~(T.rain > 0.02),
        'wx|windy, underdog': out_ & (T.wind >= 15) & dog, 'wx|35°F or colder, road team from 7°+ south': out_ & (T.temp <= 35) & (T.ishome == 0) & (T.latd >= 7),
        # travel and time zones
        'travel|road team 1,500+ miles': (T.ishome == 0) & (T.miles >= 1500), 'travel|road team 1,000+ miles, underdog': (T.ishome == 0) & (T.miles >= 1000) & dog,
        'travel|west-coast team, noon Eastern or earlier, out east': (T.tzd >= 2) & (T.hr <= 12.5) & ~T.tbd,
        'travel|team 2+ time zones east of home': (T.tzd >= 2), 'travel|team 2+ time zones west of home, night': (T.tzd <= -2) & (T.hr >= 19) & ~T.tbd,
        # altitude
        'alt|home at 4,000+ ft vs a low visitor': (T.ishome == 1) & (T.velev >= 1219) & (T.oelev < 600), 'alt|visitor at altitude from sea level': (T.ishome == 0) & (T.velev >= 1219) & (T.helev < 600),
        # kickoff day, time, rest
        'kick|weekday game (Tue–Fri)': one & T.dow.between(1, 4), 'kick|weekday favorite': T.dow.between(1, 4) & fav, 'kick|weekday underdog': T.dow.between(1, 4) & dog,
        'kick|night (7 pm Eastern+)': one & (T.hr >= 19) & ~T.tbd, 'kick|noon (12:30 Eastern or earlier)': one & (T.hr <= 12.5) & ~T.tbd,
        'kick|late night (10 pm Eastern+)': one & (T.hr >= 22) & ~T.tbd, 'kick|night road favorite 7+': (T.hr >= 19) & ~T.tbd & (T.ishome == 0) & (T.exp >= 7),
        'rest|short rest (6 days or fewer) vs a normal week': (T.rest <= 6) & (T.orest >= 7), 'rest|off a bye vs a team off a short week': (T.rest >= 13) & (T.orest <= 6),
        'rest|both off a bye': (T.rest >= 13) & (T.orest >= 13) & one,
        # line movement (open to close)
        'move|spread moved 2+ toward this team': (T.exp - T.exp0) >= 2, 'move|spread moved 3+ toward this team': (T.exp - T.exp0) >= 3,
        'move|spread moved 2+ toward, underdog': ((T.exp - T.exp0) >= 2) & dog, 'move|total up 3+': one & ((T.ou - T.ou0) >= 3), 'move|total down 3+': one & ((T.ou - T.ou0) <= -3),
        'move|no move, big favorite 14+': ((T.exp - T.exp0).abs() < 0.5) & (T.exp >= 14),
        # rankings (AP)
        'rank|unranked home underdog vs a ranked team': (T.ishome == 1) & dog & T.rk.isna() & T.ork.notna(), 'rank|ranked road favorite vs unranked': (T.ishome == 0) & fav & T.rk.notna() & T.ork.isna(),
        'rank|ranked team after a loss': T.rk.notna() & (T.p_margin < 0), 'rank|newly ranked': T.rk.notna() & T.p_rk.isna() & (T.week > 1),
        'rank|ranked vs ranked underdog': T.rk.notna() & T.ork.notna() & dog, 'rank|top 10 favorite of 20+ vs unranked': (T.rk <= 10) & T.ork.isna() & (T.exp >= 20),
        'rank|unranked team that just beat a ranked team': T.rk.isna() & (T.p_margin > 0) & T.p_ork.notna(),
        # look-ahead, letdown, sandwich
        'spot|favorite 7+ with a ranked opponent next': (T.exp >= 7) & T.ork.isna() & T.n_ork.notna(), 'spot|after beating a ranked team': (T.p_margin > 0) & T.p_ork.notna() & T.ork.isna(),
        'spot|sandwich (ranked before and after, unranked now)': T.p_ork.notna() & T.n_ork.notna() & T.ork.isna(),
        'spot|after a rivalry game': p_riv & ~riv,
        # revenge
        'rev|lost to this team last season': T.lastm < 0, 'rev|lost by 20+ to this team last season': T.lastm <= -20, 'rev|beat this team by 20+ last season': T.lastm >= 20,
        # rivalries
        'riv|rivalry game underdog': riv & dog, 'riv|rivalry home underdog': riv & dog & (T.ishome == 1), 'riv|rivalry game total': riv & one, 'riv|rivalry big favorite 14+': riv & (T.exp >= 14),
        # coaching
        'coach|first-year coach, weeks 1–4': T.newco & (T.week <= 4), 'coach|first-year coach, last 4 games': T.newco & (T.gno >= T.ng - 3),
        'coach|coach facing his school of last season': T.vsold,
        # season timing
        'time|weeks 1–2 game total': one & (T.week <= 2), 'time|week 1 favorite': (T.week == 1) & fav, 'time|November game total': one & (T.mon == 11),
        'time|needs one win for a bowl (5 wins, last 2 games)': late & (T.wins_b == 5), 'time|out of it (3 or fewer wins, November)': (T.mon == 11) & (T.wins_b <= 3) & (T.gno >= 8),
        'time|last regular-season game': (T.gno == T.ng) & one,
        # overreaction
        'over|covered by 20+ last game': T.p_cover >= 20, 'over|missed the line by 20+ last game': T.p_cover <= -20,
        'over|won the turnover battle by 3+ last game': T.p_tom >= 3, 'over|lost the turnover battle by 3+ last game': T.p_tom <= -3,
        'over|won by 35+ last game': T.p_margin >= 35, 'over|lost as a 10+ favorite last game': (T.p_exp >= 10) & (T.p_margin < 0),
        # totals at the extremes, neutral sites
        'tot|total 65+': one & (T.ou >= 65), 'tot|total 42 or under': one & (T.ou <= 42), 'tot|total 70+': one & (T.ou >= 70),
        'neut|neutral-site favorite': (T.ishome == .5) & fav, 'neut|neutral-site game total': (T.ishome == .5) & one,
    }
    have = {k: int(v.fillna(False).sum()) for k, v in S.items()}
    log('hunt82 spot sizes: ' + ' · '.join(f'{k.split("|")[1]} {n}' for k, n in have.items()))
    return {k: v.fillna(False).astype(bool) for k, v in S.items()}

def rows_for(T, S):
    keep = []
    for nm, msk in S.items():
        d = T[msk]
        for bet in ('cov', 'tto', 'gov'):
            if nm.startswith(('wx|', 'tot|', 'time|weeks', 'time|Nov', 'move|total', 'kick|weekday game', 'kick|night (', 'kick|noon', 'kick|late', 'riv|rivalry game total', 'neut|neutral-site game', 'rest|both', 'time|last')) and bet != 'gov': continue
            for dr in (1, 0):
                v = d[bet] if dr else 1 - d[bet]
                lab = {('cov', 1): 'covers', ('cov', 0): 'other side covers', ('tto', 1): 'team total over', ('tto', 0): 'team total under', ('gov', 1): 'game over', ('gov', 0): 'game under'}[(bet, dr)]
                keep.append(pd.DataFrame({'rule': f'{nm} → {lab}', 'season': d.season.values, 'tier': d.tier.values, 'r': v.values}))
    return pd.concat(keep, ignore_index=True)

def walk(R, out, lab, be=.524, n_min=40, kind='rate', show=12):
    R = R.dropna(subset=['r'])
    if kind == 'rate': R = R[(R.r == 0) | (R.r == 1)]
    seasons = sorted(int(s) for s in R.season.unique()); F = []
    for Y in seasons:
        prior = [s for s in seasons if s < Y]
        if len(prior) < 4: continue
        h = len(prior) // 2; A, B = prior[:h], prior[h:]
        P = R[R.season.isin(prior)].groupby('rule').apply(lambda x: pd.Series({'ra': x[x.season.isin(A)].r.mean(), 'rb': x[x.season.isin(B)].r.mean(), 'n': len(x)}))
        sel = set(P[(P.ra > be) & (P.rb > be) & (P.n >= n_min)].index)
        F.append(R[(R.season == Y) & R.rule.isin(sel)].assign(Y=Y))
    F = pd.concat(F) if F else R.iloc[:0].assign(Y=0)
    rec = lambda f: f'{int(f.r.sum())}-{int((1 - f.r).sum())} ({100 * f.r.mean():.1f}%)' if kind == 'rate' else f'{len(f)} bets, {f.r.sum():+.1f} units ({100 * f.r.mean():+.1f}% a bet)'
    out.append(f'{lab} ALL forward {rec(F) if len(F) else "none"} (break-even {"%.1f%%" % (100 * be) if kind == "rate" else "0"})')
    for t in ('PvP', 'GvG', 'PvG'):
        f = F[F.tier == t]
        if len(f): out.append(f'  {lab} forward {t}: {rec(f)}, {100 * len(f) / max(1, len(F)):.0f}% of picks')
    rows = []
    for k, f in F.groupby('rule'):
        if f.Y.nunique() < 3: continue
        x = R[R.rule == k]
        tiers = ' · '.join(f'{t} {rec(f[f.tier == t])}' for t in ('PvP', 'GvG', 'PvG') if (f.tier == t).any())
        rows.append((f.r.mean(), f'{k} · forward {rec(f)}, {f.Y.nunique()} seasons [{tiers}] · all seasons {rec(x)}'))
    for _, s in sorted(rows, reverse=True)[:show]: out.append('  ' + s)
    if len(rows) > show: out.append(f'  … {len(rows) - show} more picked in 3+ seasons, all below the ones above')

def run(reg, log, D):
    out = []
    T = build(log)
    T = T[T.season >= 2014]
    out.append(f'hunt82 CFB: {len(T)} team-games 2014+ · tiers ' + ' · '.join(f'{t} {100 * (T.tier == t).mean():.0f}%' for t in ('PvP', 'GvG', 'PvG'))
               + f' · weather for {T.wind.notna().mean():.2f} · kickoff for {(~T.tbd).mean():.2f} · travel for {T.miles.notna().mean():.2f} · open lines for {T.exp0.notna().mean():.2f} · moneylines for {T.ml.notna().mean():.2f} · AP ranks {T.rk.notna().mean():.2f}')
    S = spots(T, log)
    R = rows_for(T, S)
    walk(R, out, 'SPOTS', show=25)
    for t in ('PvP', 'GvG'):   # walked inside one tier
        walk(R[R.tier == t], out, f'SPOTS {t}-only', show=10)
    # teaser legs (6 points through 3 and 7), break-even 72.4% a leg
    tz = []
    for nm, msk in {'dog +1.5 to +2.5 → +7.5 to +8.5': T.exp.between(-2.5, -1.5), 'favorite −7.5 to −8.5 → −1.5 to −2.5': T.exp.between(7.5, 8.5),
                    'home dog +1.5 to +2.5': T.exp.between(-2.5, -1.5) & (T.ishome == 1), 'road dog +1.5 to +2.5': T.exp.between(-2.5, -1.5) & (T.ishome == 0),
                    'dog +1.5 to +2.5, total 50 or under': T.exp.between(-2.5, -1.5) & (T.ou <= 50), 'favorite −7.5 to −8.5, total 50 or under': T.exp.between(7.5, 8.5) & (T.ou <= 50)}.items():
        d = T[msk.fillna(False)]; c = d.cover + 6
        tz.append(pd.DataFrame({'rule': 'tease|' + nm, 'season': d.season.values, 'tier': d.tier.values, 'r': np.where(c > 0, 1.0, np.where(c < 0, 0.0, np.nan))}))
    walk(pd.concat(tz, ignore_index=True), out, 'TEASER LEGS', be=.724, n_min=30)
    # moneylines, by return (a $1 bet)
    ml = []
    for nm, msk in {'home underdog +150 to +300': (T.ishome == 1) & T.ml.between(150, 300), 'road underdog +150 to +300': (T.ishome == 0) & T.ml.between(150, 300),
                    'underdog +300 to +600': T.ml.between(300, 600), 'underdog +100 to +150': T.ml.between(100, 150), 'favorite −150 to −300': T.ml.between(-300, -150),
                    'ranked underdog': T.ml.gt(100) & T.rk.notna(), 'rivalry underdog +150+': T.ml.ge(150) & S['riv|rivalry game underdog'],
                    'home underdog vs a ranked team': (T.ishome == 1) & T.ml.gt(100) & T.ork.notna() & T.rk.isna()}.items():
        d = T[msk.fillna(False)]
        ml.append(pd.DataFrame({'rule': 'ml|' + nm, 'season': d.season.values, 'tier': d.tier.values, 'r': d.mlp.values}))
    walk(pd.concat(ml, ignore_index=True), out, 'MONEYLINES', be=0.0, n_min=40, kind='roi')
    for o in out: log(o)
    s_ = ' ‖ '.join(out); [print(f'::notice title=hunt82 {i + 1}::{s_[i * 3900:(i + 1) * 3900]}') for i in range((len(s_) + 3899) // 3900)]
