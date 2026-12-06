# Data Busters 20–34 (Dec 5, 2026 — the owner, 2:04 am: "you can run all of these that are possible"; 8:10 pm: "feel free to run the data busters").
# STUDY ONLY: prints aggregate tables, writes nothing to the site. Prediction first (rule 12): each question is asked as "if you had bet it
# before the game (or the season), did it beat the line / the expectation?" — cover rate against 52.4% and points beyond the line. College
# by tier (rule 15): power programs / high-majors vs the rest, and by matchup, with each group's share of the sample.
#  20 home teams at night (college)            21 primetime home underdogs (NFL)          22 a long layoff before a bowl
#  23 late-season form for bowls               24 freshman QBs on the road                25 conference title game losers in the playoff
#  26 college hoops after a blowout loss       27 free-throw shooting and March upsets     28 three-point-heavy teams in March
#  30 backs after a 300-carry season (NFL)     31 yards after catch year to year (NFL)     32 recruiting class rank → titles three years later
#  33 penalties and losing (college)           34 a first-quarter lead, college vs NFL
#  (29, NBA rookies drafted by contenders, runs as a job probe: it needs the site's NBA history pack.)
import io, time, urllib.request
import numpy as np, pandas as pd
from load import frame, pick, num
import cfb_base
from tiers2 import power, note

def cov(c):
    c = pd.Series(c).dropna(); c = c[c != 0]
    if not len(c): return '0-0'
    w = int((c > 0).sum()); l = int((c < 0).sum())
    return f'{w}-{l} ({100 * w / max(1, w + l):.1f}%, {c.mean():+.1f})'

def su(m):
    m = pd.Series(m).dropna(); return f'{int((m > 0).sum())}-{int((m < 0).sum())} ({100 * (m > 0).mean():.1f}%)' if len(m) else '0-0'

def tiers(T, f, lab, out, extra=None):
    """f(group frame) -> string; groups: all, power, the rest, P vs P, G vs G, P vs G (the team's side), with each share"""
    n = len(T)
    for nm, m in (('all', np.ones(n, bool)), ('power', T.pw.values), ('the rest', ~T.pw.values), ('P vs P', (T.pw & T.opw).values),
                  ('G vs G', (~T.pw & ~T.opw).values), ('P vs G', (T.pw & ~T.opw).values), ('G vs P', (~T.pw & T.opw).values)):
        z = T[m]
        if len(z): out.append(f'{lab} · {nm} ({100 * len(z) / max(1, n):.0f}%): {f(z)}')

NF = 'https://github.com/nflverse/nflverse-data/releases/download/'
def get(url, **kw):
    err = None
    for k in range(3):
        try:
            with urllib.request.urlopen(url, timeout=180) as r: return pd.read_csv(io.BytesIO(r.read()), low_memory=False, **kw)
        except Exception as e: err = e; time.sleep(5)
    raise err

def cfb():
    G, T, CO, TS = cfb_base.build()
    T = T.copy(); T['pw'] = [power(c, t, int(s)) for c, t, s in zip(T.conf, T.team, T.season)]
    T['opw'] = [power(c, t, int(s)) for c, t, s in zip(T.oconf, T.opp, T.season)]
    T['dt'] = pd.to_datetime(T.date, utc=True, errors='coerce')
    return G, T, CO, TS

def postlines():
    l = frame('cf_plines', flat=False); sp = {}
    for gid, L in zip(pick(l, 'id'), pick(l, 'lines')):
        if not isinstance(L, list) or not L: continue
        v = [x.get('spread') for x in L if str(x.get('provider', '')).lower() == 'consensus' and x.get('spread') is not None] or [x.get('spread') for x in L if x.get('spread') is not None]
        v = [float(a) for a in v if a not in (None, '')]
        if v: sp[gid] = -float(np.mean(v))
    return sp

def run(reg, log, D):
    G, T, CO, TS = cfb()
    g0 = frame('cf_games')
    extra = pd.DataFrame({'gid': pick(g0, 'id'), 'venue': pick(g0, 'venueId', 'venue_id').astype(str).str.replace(r'\.0$', '', regex=True),
                          'notes': pick(g0, 'notes').astype(str), 'hls': pick(g0, 'homeLineScores', 'home_line_scores'), 'als': pick(g0, 'awayLineScores', 'away_line_scores')}).drop_duplicates('gid')
    T = T.merge(extra, on='gid', how='left')
    R = T[T.both_fbs & T.stype.astype(str).str.startswith('reg')]
    sections = {}

    # ---------- 20 home teams at night ----------
    try:
        v = frame('cf_venues'); VZ = dict(zip(pick(v, 'id').astype(str), pick(v, 'timezone')))
        H = R[(R.ishome == 1) & R.cover.notna()].copy()
        def local(dt, vz):
            try: return dt.tz_convert(vz if isinstance(vz, str) and vz else 'America/New_York').hour
            except Exception: return dt.tz_convert('America/New_York').hour
        H['hr'] = [local(d, VZ.get(vn)) if pd.notna(d) else np.nan for d, vn in zip(H.dt, H.venue)]
        H = H[H.hr.notna() & (H.hr >= 9)]   # 9 am+ local (a missing time comes through as midnight)
        H['night'] = H.hr >= 19
        o = [f'20 HOME AT NIGHT (college, home team, kickoff 7 pm local or later vs earlier; regular season, FBS vs FBS, 2004 on): {len(H)} games, night {int(H.night.sum())}']
        tiers(H, lambda z: f'night covered {cov(z[z.night].cover)} won {su(z[z.night].margin)} · day covered {cov(z[~z.night].cover)} won {su(z[~z.night].margin)}', 'home', o)
        for a, b in ((2004, 2013), (2014, 2019), (2020, 2026)):
            z = H[(H.season >= a) & (H.season <= b)]; o.append(f'  {a}–{b}: night {cov(z[z.night].cover)} · day {cov(z[~z.night].cover)}')
        sections['db20'] = o
    except Exception as e: sections['db20'] = [f'20 failed: {e!r}']

    # ---------- 22, 23, 25 bowls and the playoff ----------
    try:
        PL = postlines(); P = T[T.both_fbs & T.stype.astype(str).str.startswith('post')].copy()
        # the line from this team's side: home rows keep it, away rows flip it (neutral rows: CFBD's listed home is "home")
        hm = dict(zip(G.gid, G.home)); P['exp2'] = [(PL.get(g) if hm.get(g) == t else (-PL[g] if g in PL else np.nan)) for g, t in zip(P.gid, P.team)]
        P['cover'] = P.margin - P.exp2
        AL = T[T.both_fbs | True].sort_values('dt')
        last = {}
        prev = []
        for g, t, s, d, st in zip(AL.gid, AL.team, AL.season, AL.dt, AL.stype.astype(str)):
            if st.startswith('post'): prev.append((g, t, last.get((t, s))))
            else: last[(t, s)] = d
        LD = {(g, t): d for g, t, d in prev}
        P['rest'] = [((dd - LD[(g, t)]).days if LD.get((g, t)) is not None and pd.notna(dd) else np.nan) for g, t, dd in zip(P.gid, P.team, P.dt)]
        op = P[['gid', 'team', 'rest']].rename(columns={'team': 'opp', 'rest': 'orest'}); P = P.merge(op, on=['gid', 'opp'], how='left')
        P['gap'] = P.rest - P.orest
        o = [f'22 BOWL LAYOFF (bowls and playoff games with a line, FBS vs FBS, 2004 on): {int(P.cover.notna().sum())} team-games; days since the team\'s last game']
        Z = P[P.cover.notna() & P.rest.notna()]
        for lo, hi in ((0, 21), (22, 28), (29, 35), (36, 99)):
            z = Z[(Z.rest >= lo) & (Z.rest <= hi)]; o.append(f'  {lo}–{hi} days: {len(z)} · covered {cov(z.cover)} won {su(z.margin)}')
        y = Z[Z.gap >= 7]
        tiers(y, lambda z: f'covered {cov(z.cover)} won {su(z.margin)}', 'the team with 7+ more days off than its opponent', o)
        sections['db22'] = o
        # 23: late-season form — the last 4 games' points beyond the line vs the season's
        RS = R[R.cover.notna()].sort_values('dt')
        form = {}
        for (t, s), d in RS.groupby(['team', 'season']):
            if len(d) >= 8: form[(t, s)] = (d.cover.tail(4).mean(), d.cover.mean(), d.margin.tail(4).mean(), d.margin.mean())
        Z = P[P.cover.notna()].copy()
        Z['l4'] = [form.get((t, s), (np.nan,) * 4)[0] for t, s in zip(Z.team, Z.season)]
        Z['all'] = [form.get((t, s), (np.nan,) * 4)[1] for t, s in zip(Z.team, Z.season)]
        oz = Z[['gid', 'team', 'l4', 'all']].rename(columns={'team': 'opp', 'l4': 'ol4', 'all': 'oall'}); Z = Z.merge(oz, on=['gid', 'opp'], how='left').dropna(subset=['l4', 'ol4'])
        Z['hot'] = (Z.l4 - Z.ol4) >= 7; Z['hotonly'] = Z.hot & ((Z['all'] - Z.oall) < 3)
        o2 = [f'23 LATE-SEASON FORM FOR BOWLS ({len(Z)} team-games with a line and 8+ lined games that season): a team whose last 4 games beat the line by 7+ more a game than its opponent\'s last 4']
        tiers(Z[Z.hot], lambda z: f'covered {cov(z.cover)} won {su(z.margin)}', 'hotter finish', o2)
        tiers(Z[Z.hotonly], lambda z: f'covered {cov(z.cover)} won {su(z.margin)}', 'hotter finish but not 3+ better over the whole season', o2)
        r1 = Z[['cover', 'l4']].corr().iloc[0, 1]; r2 = Z[['cover', 'all']].corr().iloc[0, 1]
        o2.append(f'  how well each lines up with the bowl result beyond the line: last 4 r {r1:.3f} · full season r {r2:.3f}')
        sections['db23'] = o2
        # 25: conference title game losers in the playoff (2014 on)
        ccg = T[T.notes.str.contains('Championship', case=False, na=False) & T.stype.astype(str).str.startswith('reg') & (T.season >= 2014)]
        lost = {(t, s) for t, s, m in zip(ccg.team, ccg.season, ccg.margin) if m < 0}; won = {(t, s) for t, s, m in zip(ccg.team, ccg.season, ccg.margin) if m > 0}
        cfp = P[P.notes.str.contains('Playoff|National Championship', case=False, na=False) & (P.season >= 2014)].copy()
        cfp['grp'] = ['lost its title game' if (t, s) in lost else ('won its title game' if (t, s) in won else 'no title game') for t, s in zip(cfp.team, cfp.season)]
        o3 = [f'25 TITLE GAME LOSERS IN THE PLAYOFF (CFP games 2014 on: {cfp.gid.nunique()} games)']
        for k, z in cfp.groupby('grp'):
            o3.append(f'  {k}: {len(z)} games, {z[["team", "season"]].drop_duplicates().shape[0]} teams · won {su(z.margin)} · covered {cov(z.cover)} · e.g. ' +
                      ', '.join(f'{t} {s}' for t, s in z[["team", "season"]].drop_duplicates().sort_values('season').tail(6).values))
        sections['db25'] = o3
    except Exception as e: sections['db22'] = [f'22/23/25 failed: {e!r}']

    # ---------- 24 freshman QBs on the road ----------
    try:
        from cfb_box import box
        B = box(); ro = frame('cf_roster')
        cid = lambda x: str(x).replace('.0', '') if str(x).endswith('.0') else str(x)
        RY = {(cid(i), int(s)): y for i, s, y in zip(pick(ro, 'id'), num(pick(ro, 'season', '_year')), num(pick(ro, 'year'))) if pd.notna(s) and pd.notna(y)}
        q = B[(B.att >= 1) & B.conf.notna() & ~B.post].copy()
        st = q.sort_values('att', ascending=False).drop_duplicates(['game_id', 'team'])
        st['cls'] = [RY.get((cid(p), int(s))) for p, s in zip(st.pid, st.season)]
        o0 = f'roster ids matched for {100 * st.cls.notna().mean():.0f}% of starters 2011 on'
        st = st[st.cls.notna() & (st.season >= 2011)]
        TT = R[R.cover.notna()][['gid', 'team', 'cover', 'margin', 'pw', 'opw']].copy(); TT['gid'] = TT.gid.astype(str)
        st['gid'] = st.game_id.astype(str); st = st.merge(TT, on=['gid', 'team'])
        road = st[st.ha == 'away']
        o = [o0, f'24 FRESHMAN QBs ON THE ROAD (starter = most passes; class year from CFBD rosters, 2011 on; a redshirt freshman is listed as a freshman): {len(road)} road starts with a line, freshmen {int((road.cls == 1).sum())}']
        tiers(road, lambda z: f'freshman covered {cov(z[z.cls == 1].cover)} won {su(z[z.cls == 1].margin)} · upperclassman covered {cov(z[z.cls >= 3].cover)}', 'road starter', o)
        hm = st[st.ha == 'home']; o.append(f'  at home, freshman: covered {cov(hm[hm.cls == 1].cover)} · upperclassman {cov(hm[hm.cls >= 3].cover)}')
        sections['db24'] = o
    except Exception as e: sections['db24'] = [f'24 failed: {e!r}']

    # ---------- 32 recruiting class rank → titles three years later ----------
    try:
        rt = frame('cf_rteams'); RK = {(t, int(y)): r for t, y, r in zip(pick(rt, 'team'), num(pick(rt, 'year', '_year')), num(pick(rt, 'rank'))) if pd.notna(y) and pd.notna(r)}
        ccg = T[T.notes.str.contains('Championship', case=False, na=False) & T.stype.astype(str).str.startswith('reg')]
        conf = {(t, s) for t, s, m in zip(ccg.team, ccg.season, ccg.margin) if m > 0}
        nat = T[T.notes.str.contains('National Championship', case=False, na=False) & (T.margin > 0)]; natl = {(t, s) for t, s in zip(nat.team, nat.season)}
        pl = T[T.notes.str.contains('Playoff|National Championship', case=False, na=False) & T.stype.astype(str).str.startswith('post')]; po = {(t, s) for t, s in zip(pl.team, pl.season)}
        S = TS.copy(); S['pw'] = [power(c, t, int(s)) for c, t, s in zip(S.conf, S.team, S.season)]
        S['cls'] = [RK.get((t, int(s) - 3)) for t, s in zip(S.team, S.season)]
        S = S[S.cls.notna() & (S.season >= 2007) & (S.season <= 2025)]
        o = [f'32 RECRUITING CLASS RANK → TITLES THREE YEARS LATER (class year Y → season Y+3, 2004–2022 classes): {len(S)} team-seasons']
        for nm, z0 in (('power', S[S.pw]), ('the rest', S[~S.pw])):
            for lo, hi in ((1, 5), (6, 10), (11, 25), (26, 50), (51, 200)):
                z = z0[(z0.cls >= lo) & (z0.cls <= hi)]
                if len(z): o.append(f'  {nm}, class #{lo}–{hi}: {len(z)} · conference title game won {100 * np.mean([(t, s) in conf for t, s in zip(z.team, z.season)]):.1f}% · '
                                    f'playoff/BCS-era title game {100 * np.mean([(t, s) in po for t, s in zip(z.team, z.season)]):.1f}% · national title {sum((t, s) in natl for t, s in zip(z.team, z.season))}')
        sections['db32'] = o
    except Exception as e: sections['db32'] = [f'32 failed: {e!r}']

    # ---------- 33 penalties and losing (college) ----------
    try:
        s = frame('cf_tstats'); S = pd.DataFrame({'team': pick(s, 'team'), 'season': num(pick(s, 'season', '_year')), 'k': pick(s, 'statName', 'stat_name'), 'v': num(pick(s, 'statValue', 'stat_value'))})
        W = S.pivot_table(index=['team', 'season'], columns='k', values='v', aggfunc='first')
        if 'penaltyYards' in W and 'games' in W:
            W['pyg'] = W.penaltyYards / W.games; W = W.reset_index()[['team', 'season', 'pyg']]
            nx = W.copy(); nx['season'] += 1; nx = nx.rename(columns={'pyg': 'prev'})
            Z = R[R.cover.notna()].merge(nx, on=['team', 'season'], how='inner')
            Z['q'] = Z.groupby('season').prev.transform(lambda x: pd.qcut(x.rank(method='first'), 5, labels=False))
            oz = Z[['gid', 'team', 'prev']].rename(columns={'team': 'opp', 'prev': 'oprev'}); Z = Z.merge(oz, on=['gid', 'opp'], how='left')
            o = [f'33 PENALTIES AND LOSING (college; last season\'s penalty yards a game, so it\'s known before the season): {len(Z)} team-games with a line']
            tiers(Z, lambda z: f'most-penalized fifth covered {cov(z[z.q == 4].cover)} won {su(z[z.q == 4].margin)} · least-penalized fifth covered {cov(z[z.q == 0].cover)} won {su(z[z.q == 0].margin)}', 'by last season', o)
            y = Z[(Z.prev - Z.oprev) >= 15]; o.append(f'  the team with 15+ more penalty yards a game last season than its opponent: covered {cov(y.cover)} won {su(y.margin)}')
            sections['db33'] = o
        else: sections['db33'] = ['33: no penaltyYards/games in the season stats: ' + ', '.join(sorted(W.columns))[:400]]
    except Exception as e: sections['db33'] = [f'33 failed: {e!r}']

    # ---------- 34 first-quarter lead, college ----------
    try:
        H = R[(R.ishome == 1) & R.hls.apply(lambda x: isinstance(x, list) and len(x) >= 4)].copy()
        H['q1'] = [h[0] - a[0] if isinstance(a, list) and len(a) >= 1 else np.nan for h, a in zip(H.hls, H.als)]
        H = H[H.q1.notna() & (H.q1 != 0)].copy(); H['lead'] = H.q1.abs(); H['ldwin'] = np.sign(H.q1) == np.sign(H.margin)
        H['ldcov'] = np.where(H.q1 > 0, H.cover, -H.cover); H['ldfav'] = np.where(H.q1 > 0, H.exp, -H.exp) > 0
        o = [f'34 A FIRST-QUARTER LEAD, COLLEGE (regular season FBS vs FBS with quarter scores: {len(H)} games with a Q1 leader)']
        for lo, hi in ((1, 7), (8, 14), (15, 99)):
            z = H[(H.lead >= lo) & (H.lead <= hi)]
            tiers(z, lambda d: f'leader won {100 * d.ldwin.mean():.1f}% (favorite leading {100 * d[d.ldfav].ldwin.mean():.1f}% · underdog leading {100 * d[~d.ldfav].ldwin.mean():.1f}%) · covered {cov(d.ldcov)}', f'Q1 lead {lo}–{hi}', o)
        sections['db34'] = o
        CQ = H
    except Exception as e: sections['db34'] = [f'34 college failed: {e!r}']; CQ = None

    # ---------- NFL: 21, 30, 31, 34 ----------
    try:
        with urllib.request.urlopen('https://github.com/nflverse/nfldata/raw/master/data/games.csv', timeout=180) as r: N = pd.read_csv(io.BytesIO(r.read()))
        N = N[N.result.notna() & N.spread_line.notna()].copy(); N['ats'] = N.result - N.spread_line
        N['prime'] = N.gametime.astype(str).str[:2].apply(lambda h: h.isdigit() and int(h) >= 19)
        dog = N[(N.spread_line < 0) & (N.game_type == 'REG') & (N.location.astype(str) != 'Neutral')]
        o = [f'21 PRIMETIME HOME UNDERDOGS (NFL, kickoff 7 pm ET or later, regular season, {int(N.season.min())}–{int(N.season.max())}): home dogs {len(dog)}, primetime {int(dog.prime.sum())}',
             f'  primetime home dogs covered {cov(dog[dog.prime].ats)} won {su(dog[dog.prime].result)} · daytime home dogs covered {cov(dog[~dog.prime].ats)} won {su(dog[~dog.prime].result)}']
        for a, b in ((1999, 2009), (2010, 2017), (2018, 2026)):
            z = dog[(dog.season >= a) & (dog.season <= b)]; o.append(f'  {a}–{b}: primetime {cov(z[z.prime].ats)} · daytime {cov(z[~z.prime].ats)}')
        for wd in ('Monday', 'Thursday', 'Sunday'):
            z = dog[dog.prime & (dog.weekday == wd)]; o.append(f'  {wd} night home dogs: {cov(z.ats)}')
        sections['db21'] = o
    except Exception as e: sections['db21'] = [f'21 failed: {e!r}']
    try:
        Wk = []
        for y in range(2003, 2026):
            try: Wk.append(get(NF + f'stats_player/stats_player_week_{y}.csv'))
            except Exception: pass
        W = pd.concat(Wk); W = W[W.season_type == 'REG']
        for c in ('carries', 'rushing_yards', 'receptions', 'targets', 'receiving_yards', 'receiving_yards_after_catch', 'fantasy_points_ppr', 'rushing_tds'): W[c] = num(W[c]).fillna(0) if c in W else 0
        S = W.groupby(['player_id', 'season']).agg(pos=('position', 'first'), name=('player_display_name', 'first') if 'player_display_name' in W else ('player_id', 'first'),
                                                   g=('week', 'nunique'), car=('carries', 'sum'), ry=('rushing_yards', 'sum'), rec=('receptions', 'sum'), tgt=('targets', 'sum'),
                                                   recy=('receiving_yards', 'sum'), yac=('receiving_yards_after_catch', 'sum'), ppr=('fantasy_points_ppr', 'sum')).reset_index()
        nx = S[['player_id', 'season', 'g', 'car', 'ry', 'ppr']].copy(); nx['season'] -= 1
        J = S[S.pos == 'RB'].merge(nx, on=['player_id', 'season'], how='left', suffixes=('', '_n'))
        o = [f'30 BACKS AFTER A 300-CARRY SEASON (NFL regular season, {int(S.season.min())}–{int(S.season.max())}; next season compared with backs who had 250–299)']
        for lab, m in (('300+', J.car >= 300), ('250–299', (J.car >= 250) & (J.car < 300)), ('200–249', (J.car >= 200) & (J.car < 250))):
            z = J[m & (J.season <= 2024)]
            o.append(f'  {lab}: {len(z)} seasons · next season games {z.g_n.fillna(0).mean():.1f} (was {z.g.mean():.1f}) · yards a carry {(z.ry_n.sum() / max(1, z.car_n.sum())):.2f} (was {(z.ry.sum() / z.car.sum()):.2f}) · '
                     f'PPR a game {(z.ppr_n / z.g_n).mean():.1f} (was {(z.ppr / z.g).mean():.1f}) · missed the next season or under 8 games {100 * (z.g_n.fillna(0) < 8).mean():.0f}%')
        top = J[(J.car >= 300) & (J.season <= 2024)].sort_values('season').tail(8)
        o.append('  latest 300-carry seasons: ' + ', '.join(f'{n} {s} ({int(c)} → {int(cn) if pd.notna(cn) else 0})' for n, s, c, cn in zip(top.name, top.season, top.car, top.car_n)))
        sections['db30'] = o
        # 31 yards after catch
        Rr = S[S.pos.isin(['WR', 'TE', 'RB']) & (S.rec >= 30) & (S.season >= 2006)].copy(); Rr['ypr'] = Rr.yac / Rr.rec
        Rr['rel'] = Rr.ypr - Rr.groupby(['season', 'pos']).ypr.transform('mean')
        nx = Rr[['player_id', 'season', 'rel', 'recy', 'tgt']].copy(); nx['season'] -= 1
        J2 = Rr.merge(nx, on=['player_id', 'season'], suffixes=('', '_n'))
        o2 = [f'31 YARDS AFTER CATCH YEAR TO YEAR (NFL, 30+ catches, YAC a catch against his position that season; {len(J2)} back-to-back pairs, 2006–2025)']
        for p in ('WR', 'TE', 'RB'):
            z = J2[J2.pos == p]; r = z[['rel', 'rel_n']].corr().iloc[0, 1]
            hi = z[z.rel >= z.groupby('season').rel.transform(lambda x: x.quantile(.85))]
            o2.append(f'  {p}: r {r:.2f} ({len(z)} pairs) · top 15% {hi.rel.mean():+.2f} → next season {hi.rel_n.mean():+.2f} a catch, {100 * (hi.rel_n > 0).mean():.0f}% above average again')
        ypr = J2.recy / J2.tgt; J2['rpt'] = ypr; J2['rpt_n'] = J2.recy_n / J2.tgt_n
        o2.append(f'  for comparison, yards a target: r {J2[["rpt", "rpt_n"]].corr().iloc[0, 1]:.2f}')
        sections['db31'] = o2
    except Exception as e: sections['db30'] = [f'30/31 failed: {e!r}']
    try:
        rows = []
        for y in range(2012, 2026):
            try: P_ = get(NF + f'pbp/play_by_play_{y}.csv.gz', compression='gzip', usecols=['game_id', 'season_type', 'qtr', 'total_home_score', 'total_away_score', 'home_team', 'away_team', 'spread_line', 'result'])
            except Exception: continue
            P_ = P_[P_.season_type == 'REG']
            q1 = P_[P_.qtr == 1].groupby('game_id')[['total_home_score', 'total_away_score']].max()
            fin = P_.groupby('game_id')[['spread_line', 'result']].first()
            j = q1.join(fin); j['season'] = y; rows.append(j)
        Nq = pd.concat(rows); Nq['q1'] = Nq.total_home_score - Nq.total_away_score; Nq = Nq[(Nq.q1 != 0) & Nq.result.notna()]
        Nq['lead'] = Nq.q1.abs(); Nq['ldwin'] = np.sign(Nq.q1) == np.sign(Nq.result); Nq['ldfav'] = np.where(Nq.q1 > 0, Nq.spread_line, -Nq.spread_line) > 0
        Nq['ldcov'] = np.where(Nq.q1 > 0, Nq.result - Nq.spread_line, -(Nq.result - Nq.spread_line))
        o = sections.get('db34', []); o.append(f'34 THE NFL, SAME QUESTION (regular season 2012–2025, play-by-play: {len(Nq)} games with a Q1 leader)')
        for lo, hi in ((1, 7), (8, 14), (15, 99)):
            z = Nq[(Nq.lead >= lo) & (Nq.lead <= hi)]
            o.append(f'  NFL Q1 lead {lo}–{hi} ({len(z)}): leader won {100 * z.ldwin.mean():.1f}% (favorite leading {100 * z[z.ldfav].ldwin.mean():.1f}% · underdog leading {100 * z[~z.ldfav].ldwin.mean():.1f}%) · covered {cov(z.ldcov)}')
        sections['db34'] = o
    except Exception as e: sections.setdefault('db34', []).append(f'34 NFL failed: {e!r}')

    # ---------- college hoops: 26, 27, 28 ----------
    try:
        g = frame('bb_games')
        B = pd.DataFrame({'gid': pick(g, 'id').astype(str), 'season': num(pick(g, 'season', '_year')), 'h': pick(g, 'homeTeamId').astype(str), 'a': pick(g, 'awayTeamId').astype(str),
                          'hn': pick(g, 'homeTeam').astype(str), 'an': pick(g, 'awayTeam').astype(str), 'hc': pick(g, 'homeConference').astype(str), 'ac': pick(g, 'awayConference').astype(str),
                          'hp': num(pick(g, 'homePoints')), 'ap': num(pick(g, 'awayPoints')), 'neutral': pick(g, 'neutralSite').fillna(False).astype(bool),
                          'date': pd.to_datetime(pick(g, 'startDate'), errors='coerce', utc=True), 'st': pick(g, 'seasonType').astype(str), 'tour': pick(g, 'tournament').astype(str),
                          'hs': num(pick(g, 'homeSeed')), 'as': num(pick(g, 'awaySeed'))}).dropna(subset=['hp', 'ap', 'date']).drop_duplicates('gid')
        l2 = frame('bb_lines', flat=False); SP = {}
        for gid, LL in zip(pick(l2, 'gameId'), pick(l2, 'lines')):
            if not isinstance(LL, list) or not LL: continue
            c = [x for x in LL if 'consensus' in str(x.get('provider', '')).lower()] or LL
            v = [x.get('spread') for x in c if x.get('spread') is not None]
            if v: SP[str(gid)] = float(np.mean([float(a) for a in v]))
        B['sp'] = B.gid.map(SP)   # CBBD spread, home side (negative = home favored)
        HM = {'ACC', 'Big Ten', 'Big 12', 'SEC', 'Big East'}
        hmj = lambda c, s: c in HM or (c == 'Pac-12' and s <= 2024)
        h = pd.DataFrame({'gid': B.gid, 'season': B.season, 'date': B.date, 't': B.h, 'tn': B.hn, 'o': B.a, 'pw': [hmj(c, s) for c, s in zip(B.hc, B.season)], 'opw': [hmj(c, s) for c, s in zip(B.ac, B.season)],
                          'm': B.hp - B.ap, 'cv': (B.hp - B.ap) + B.sp, 'st': B.st, 'tour': B.tour, 'seed': B.hs, 'oseed': B['as'], 'sp': B.sp})
        a = pd.DataFrame({'gid': B.gid, 'season': B.season, 'date': B.date, 't': B.a, 'tn': B.an, 'o': B.h, 'pw': [hmj(c, s) for c, s in zip(B.ac, B.season)], 'opw': [hmj(c, s) for c, s in zip(B.hc, B.season)],
                          'm': B.ap - B.hp, 'cv': (B.ap - B.hp) - B.sp, 'st': B.st, 'tour': B.tour, 'seed': B['as'], 'oseed': B.hs, 'sp': -B.sp})
        TG = pd.concat([h, a], ignore_index=True).sort_values('date')
        TG['prevm'] = TG.groupby(['t', 'season']).m.shift(1)
        Z = TG[TG.cv.notna() & TG.prevm.notna()]
        o = [f'26 COLLEGE HOOPS AFTER A BLOWOUT LOSS (the next game, with a line; {int(B.season.min())}–{int(B.season.max())}): {len(Z)} team-games with a line and a game before']
        for lab, m in (('lost the last game by 20+', Z.prevm <= -20), ('lost by 10–19', (Z.prevm <= -10) & (Z.prevm > -20)), ('won by 20+', Z.prevm >= 20)):
            tiers(Z[m].rename(columns={}), lambda d: f'covered {cov(d.cv)} won {su(d.m)}', lab, o)
        sections['db26'] = o
        s = frame('bb_stats')
        A = pd.DataFrame({'tid': pick(s, 'teamId').astype(str), 'season': num(pick(s, 'season', '_year')), 'fta': num(pick(s, 'freeThrows.attempted')), 'ftm': num(pick(s, 'freeThrows.made')),
                          'fga': num(pick(s, 'fieldGoals.attempted')), 'tpa': num(pick(s, 'threePointFieldGoals.attempted')), 'tpm': num(pick(s, 'threePointFieldGoals.made'))})
        TM = A.groupby(['tid', 'season']).sum(numeric_only=True).reset_index(); TM['ft'] = TM.ftm / TM.fta; TM['r3'] = TM.tpa / TM.fga; TM['p3'] = TM.tpm / TM.tpa
        TM['ftq'] = TM.groupby('season').ft.transform(lambda x: pd.qcut(x.rank(method='first'), 3, labels=False))
        TM['r3q'] = TM.groupby('season').r3.transform(lambda x: pd.qcut(x.rank(method='first'), 4, labels=False))
        K = TM.set_index(['tid', 'season'])
        M = TG[TG.tour.str.contains('NCAA', case=False, na=False) & TG.st.str.startswith('post') & TG.seed.notna() & TG.oseed.notna()].copy()
        for c in ('ft', 'ftq', 'r3', 'r3q', 'p3'): M[c] = [K[c].get((t, s), np.nan) for t, s in zip(M.t, M.season)]
        M['dog'] = M.seed > M.oseed; M['big'] = (M.seed - M.oseed) >= 4
        o = [f'27 FREE THROWS AND MARCH UPSETS (NCAA tournament, the worse seed; FT% from the season\'s player lines, thirds within each season): {int(M.gid.nunique())} games']
        for q, lab in ((2, 'top third FT%'), (1, 'middle third'), (0, 'bottom third')):
            z = M[M.dog & (M.ftq == q)]; zb = z[z.big]
            o.append(f'  worse seed, {lab}: {len(z)} · won {su(z.m)} covered {cov(z.cv)} · 4+ seed lines worse: won {su(zb.m)} covered {cov(zb.cv)}')
        sections['db27'] = o
        o = [f'28 THREE-POINT-HEAVY TEAMS IN MARCH (NCAA tournament; share of shots from three, quarters within each season)']
        for q, lab in ((3, 'heaviest quarter'), (2, '2nd'), (1, '3rd'), (0, 'lightest quarter')):
            z = M[M.r3q == q]; zf = z[~z.dog & (z.seed < z.oseed)]
            o.append(f'  {lab}: {len(z)} games · won {su(z.m)} covered {cov(z.cv)} · as the better seed won {su(zf.m)} covered {cov(zf.cv)}')
        hv = M[(M.r3q == 3)]; o.append(f'  heaviest quarter, hot shooters (35%+ from three) vs not: {cov(hv[hv.p3 >= .35].cv)} · {cov(hv[hv.p3 < .35].cv)}')
        sections['db28'] = o
    except Exception as e: sections['db26'] = [f'26/27/28 failed: {e!r}']

    for k in sorted(sections):
        for l in sections[k]: log(l)
        note(k, sections[k])


def run_b(reg, log, D):
    """25 and 32 again (Dec 5, 8:5x pm): CFBD's notes name few conference title games before the last few seasons, so a title game is now also
    a conference game played Dec 1–10 (as well as any game whose notes say Championship)."""
    G, T, CO, TS = cfb()
    g0 = frame('cf_games')
    extra = pd.DataFrame({'gid': pick(g0, 'id'), 'notes': pick(g0, 'notes').astype(str)}).drop_duplicates('gid')
    T = T.merge(extra, on='gid', how='left')
    et = T.dt.dt.tz_convert('America/New_York')
    T['ccg'] = T.stype.astype(str).str.startswith('reg') & ((T.notes.str.contains('Championship', case=False, na=False)) | (T.conf_game & (et.dt.month == 12) & np.where(T.season == 2020, (et.dt.day >= 18) & (et.dt.day <= 20), et.dt.day <= 10)))   # 2020's title games were Dec 18–19
    ccg = T[T.ccg]
    log(f'title games found by season: ' + ' '.join(f'{int(s)}:{n}' for s, n in ccg.groupby('season').gid.nunique().items()))
    won = {(t, s) for t, s, m in zip(ccg.team, ccg.season, ccg.margin) if m > 0}; lost = {(t, s) for t, s, m in zip(ccg.team, ccg.season, ccg.margin) if m < 0}
    PL = postlines(); hm = dict(zip(G.gid, G.home))
    P = T[T.both_fbs & T.stype.astype(str).str.startswith('post')].copy()
    P['cover'] = P.margin - pd.Series([(PL.get(g) if hm.get(g) == t else (-PL[g] if g in PL else np.nan)) for g, t in zip(P.gid, P.team)], index=P.index)
    # the four-team years' semifinals carry a bowl's name in CFBD's notes, not "Playoff": a semifinal is the title game teams' other bowl game that season
    nt = P[P.notes.str.contains('National Championship', case=False, na=False)]; ntt = {(t, s) for t, s in zip(nt.team, nt.season)}
    semi = set(P[[(t, s) in ntt for t, s in zip(P.team, P.season)] & ~P.notes.str.contains('National Championship', case=False, na=False) & (P.season <= 2023)].gid)
    P['cfp'] = P.notes.str.contains('Playoff|National Championship', case=False, na=False) | P.gid.isin(semi)
    cfp = P[P.cfp & (P.season >= 2014)].copy()
    cfp['grp'] = ['lost its title game' if (t, s) in lost else ('won its title game' if (t, s) in won else 'no title game') for t, s in zip(cfp.team, cfp.season)]
    o3 = [f'25 TITLE GAME LOSERS IN THE PLAYOFF (CFP games 2014 on: {cfp.gid.nunique()} games, {len(semi)} of them four-team-era semifinals found through the title game teams)']
    for k, z in cfp.groupby('grp'):
        tm = z[['team', 'season']].drop_duplicates().sort_values('season')
        o3.append(f'  {k}: {len(z)} games, {len(tm)} teams · won {su(z.margin)} · covered {cov(z.cover)} · ' + ', '.join(f'{t} {s}' for t, s in tm.values))
    pw = cfp[cfp.season <= 2023]; o3.append(f'  the four-team years only (2014–2023): ' + ' · '.join(f'{k} won {su(z.margin)} covered {cov(z.cover)}' for k, z in pw.groupby('grp')))
    rt = frame('cf_rteams'); RK = {(t, int(y)): r for t, y, r in zip(pick(rt, 'team'), num(pick(rt, 'year', '_year')), num(pick(rt, 'rank'))) if pd.notna(y) and pd.notna(r)}
    nat = T[T.notes.str.contains('National Championship', case=False, na=False) & (T.margin > 0)]; natl = {(t, s) for t, s in zip(nat.team, nat.season)}
    po = {(t, s) for t, s in zip(P[P.cfp].team, P[P.cfp].season)}
    S = TS.copy(); S['pw'] = [power(c, t, int(s)) for c, t, s in zip(S.conf, S.team, S.season)]
    S['cls'] = [RK.get((t, int(s) - 3)) for t, s in zip(S.team, S.season)]
    S = S[S.cls.notna() & (S.season >= 2007) & (S.season <= 2025)]
    o = [f'32 RECRUITING CLASS RANK → TITLES THREE YEARS LATER (class year Y → season Y+3, 2004–2022 classes): {len(S)} team-seasons']
    for nm, z0 in (('power', S[S.pw]), ('the rest', S[~S.pw])):
        for lo, hi in ((1, 5), (6, 10), (11, 25), (26, 50), (51, 200)):
            z = z0[(z0.cls >= lo) & (z0.cls <= hi)]
            if len(z): o.append(f'  {nm}, class #{lo}–{hi}: {len(z)} · won its conference title game {100 * np.mean([(t, s) in won for t, s in zip(z.team, z.season)]):.1f}% · '
                                f'played in the playoff or the title game {100 * np.mean([(t, s) in po for t, s in zip(z.team, z.season)]):.1f}% · national titles {sum((t, s) in natl for t, s in zip(z.team, z.season))}')
    for l in o3 + o: log(l)
    note('db25', o3); note('db32', o)


def run_c(reg, log, D):
    """27 and 28 by tier (Dec 5, 9:4x pm, rule 15): the team's own conference that season, high-major or not."""
    g = frame('bb_games')
    B = pd.DataFrame({'gid': pick(g, 'id').astype(str), 'season': num(pick(g, 'season', '_year')), 'h': pick(g, 'homeTeamId').astype(str), 'a': pick(g, 'awayTeamId').astype(str),
                      'hc': pick(g, 'homeConference').astype(str), 'ac': pick(g, 'awayConference').astype(str), 'hp': num(pick(g, 'homePoints')), 'ap': num(pick(g, 'awayPoints')),
                      'st': pick(g, 'seasonType').astype(str), 'tour': pick(g, 'tournament').astype(str), 'hs': num(pick(g, 'homeSeed')), 'as': num(pick(g, 'awaySeed'))}).dropna(subset=['hp', 'ap']).drop_duplicates('gid')
    l2 = frame('bb_lines', flat=False); SP = {}
    for gid, LL in zip(pick(l2, 'gameId'), pick(l2, 'lines')):
        if not isinstance(LL, list) or not LL: continue
        c = [x for x in LL if 'consensus' in str(x.get('provider', '')).lower()] or LL
        v = [x.get('spread') for x in c if x.get('spread') is not None]
        if v: SP[str(gid)] = float(np.mean([float(a) for a in v]))
    B['sp'] = B.gid.map(SP); HM = {'ACC', 'Big Ten', 'Big 12', 'SEC', 'Big East'}; hmj = lambda c, s: c in HM or (c == 'Pac-12' and s <= 2024)
    rows = []
    for side in ('h', 'a'):
        o = 'a' if side == 'h' else 'h'; sg = 1 if side == 'h' else -1
        rows.append(pd.DataFrame({'gid': B.gid, 'season': B.season, 't': B[side], 'pw': [hmj(c, s) for c, s in zip(B[side + 'c'], B.season)], 'opw': [hmj(c, s) for c, s in zip(B[o + 'c'], B.season)],
                                  'm': sg * (B.hp - B.ap), 'cv': sg * (B.hp - B.ap) + sg * B.sp, 'st': B.st, 'tour': B.tour, 'seed': B[side + 's'], 'oseed': B[o + 's']}))
    TG = pd.concat(rows, ignore_index=True)
    s = frame('bb_stats')
    A = pd.DataFrame({'tid': pick(s, 'teamId').astype(str), 'season': num(pick(s, 'season', '_year')), 'fta': num(pick(s, 'freeThrows.attempted')), 'ftm': num(pick(s, 'freeThrows.made')),
                      'fga': num(pick(s, 'fieldGoals.attempted')), 'tpa': num(pick(s, 'threePointFieldGoals.attempted')), 'tpm': num(pick(s, 'threePointFieldGoals.made'))})
    TM = A.groupby(['tid', 'season']).sum(numeric_only=True).reset_index(); TM['ft'] = TM.ftm / TM.fta; TM['r3'] = TM.tpa / TM.fga
    TM['ftq'] = TM.groupby('season').ft.transform(lambda x: pd.qcut(x.rank(method='first'), 3, labels=False)); TM['r3q'] = TM.groupby('season').r3.transform(lambda x: pd.qcut(x.rank(method='first'), 4, labels=False))
    K = TM.set_index(['tid', 'season'])
    M = TG[TG.tour.str.contains('NCAA', case=False, na=False) & TG.st.str.startswith('post') & TG.seed.notna() & TG.oseed.notna()].copy()
    for c in ('ftq', 'r3q'): M[c] = [K[c].get((t, s), np.nan) for t, s in zip(M.t, M.season)]
    M['dog'] = M.seed > M.oseed; M['big'] = (M.seed - M.oseed) >= 4
    out = [f'27/28 BY TIER: NCAA tournament team-games {len(M)}, high-major {int(M.pw.sum())} ({100 * M.pw.mean():.0f}%)']
    for nm, z0 in (('high-major', M[M.pw]), ('the rest', M[~M.pw]), ('high-major vs high-major', M[M.pw & M.opw]), ('the rest vs a high-major', M[~M.pw & M.opw])):
        for q, lab in ((2, 'top third FT%'), (0, 'bottom third FT%')):
            z = z0[z0.dog & (z0.ftq == q)]; zb = z[z.big]
            out.append(f'  27 {nm}, worse seed, {lab}: {len(z)} · won {su(z.m)} covered {cov(z.cv)} · 4+ seeds worse won {su(zb.m)} covered {cov(zb.cv)}')
        for q, lab in ((3, 'heaviest three-point quarter'), (0, 'lightest quarter')):
            z = z0[z0.r3q == q]; out.append(f'  28 {nm}, {lab}: {len(z)} · won {su(z.m)} covered {cov(z.cv)}')
    for l in out: log(l)
    note('db27-28tier', out)


def run_d(reg, log, D):
    """Settling 24, 28 and 34 (Dec 5, 9:5x pm — the owner's pick "One rerun to settle them"), one way each, by tier:
       24 a freshman by his recruiting class (season = his high-school class year, or the year after for a redshirt), not CFBD's class-year field,
          which the 2:40 am run found wrong in past seasons; 28 the heaviest three-point quarter in the NCAA tournament against the line AND against
          the wins the line expected; 34 the first-quarter leader by lead size, everyone and the underdog leading, college and NFL the same way."""
    from statistics import NormalDist
    out = {}
    # ---- 24 ----
    try:
        from cfb_box import box
        G, T, CO, TS = cfb()
        rc = frame('cf_recruits'); RYR = {str(i).replace('.0', ''): int(y) for i, y in zip(pick(rc, 'id'), num(pick(rc, 'year', '_year'))) if pd.notna(y)}
        ro = frame('cf_roster', flat=False); CLS = {}
        for pid_, L in zip(pick(ro, 'id').astype(str), pick(ro, 'recruitIds')):
            if isinstance(L, list):
                ys = [RYR[str(r)] for r in L if str(r) in RYR]
                if ys: CLS[pid_.replace('.0', '')] = min(ys)
        B = box(); q = B[(B.att >= 1) & B.conf.notna() & ~B.post].copy()
        st = q.sort_values('att', ascending=False).drop_duplicates(['game_id', 'team'])
        st['cy'] = [CLS.get(str(p).replace('.0', '')) for p in st.pid]; st = st[st.cy.notna() & (st.season >= 2010)]; st['yr'] = st.season - st.cy
        R = T[T.both_fbs & T.stype.astype(str).str.startswith('reg') & T.cover.notna()][['gid', 'team', 'cover', 'margin', 'pw', 'opw']].copy(); R['gid'] = R.gid.astype(str)
        st['gid'] = st.game_id.astype(str); st = st.merge(R, on=['gid', 'team'])
        o = [f'24 SETTLED — FRESHMAN QBs ON THE ROAD by recruiting class (freshman = his class year or the next; 2010 on): {len(st)} starts with a line and a class year; '
             f'by year: ' + ' '.join(f'{int(k)}:{v}' for k, v in st.yr.value_counts().sort_index().items() if 0 <= k <= 6)]
        road = st[st.ha == 'away']
        tiers(road, lambda z: f'freshman (true or redshirt) covered {cov(z[z.yr <= 1].cover)} won {su(z[z.yr <= 1].margin)} · 4th year or later covered {cov(z[z.yr >= 3].cover)} won {su(z[z.yr >= 3].margin)}', 'road starter', o)
        fr = road[road.yr <= 1].drop_duplicates('pid').sort_values('season').tail(10)
        o.append('  latest freshman road starters: ' + ', '.join(f'{n} {t} {int(s)}' for n, t, s in zip(fr.name, fr.team, fr.season)))
        h = st[st.ha == 'home']; o.append(f'  at home: freshman covered {cov(h[h.yr <= 1].cover)} · 4th year or later {cov(h[h.yr >= 3].cover)}')
        out['db24s'] = o
    except Exception as e: out['db24s'] = [f'24 failed: {e!r}']
    # ---- 28 ----
    try:
        g = frame('bb_games')
        Bb = pd.DataFrame({'gid': pick(g, 'id').astype(str), 'season': num(pick(g, 'season', '_year')), 'h': pick(g, 'homeTeamId').astype(str), 'a': pick(g, 'awayTeamId').astype(str),
                           'hc': pick(g, 'homeConference').astype(str), 'ac': pick(g, 'awayConference').astype(str), 'hp': num(pick(g, 'homePoints')), 'ap': num(pick(g, 'awayPoints')),
                           'st': pick(g, 'seasonType').astype(str), 'tour': pick(g, 'tournament').astype(str)}).dropna(subset=['hp', 'ap']).drop_duplicates('gid')
        l2 = frame('bb_lines', flat=False); SP = {}
        for gid, LL in zip(pick(l2, 'gameId'), pick(l2, 'lines')):
            if not isinstance(LL, list) or not LL: continue
            c = [x for x in LL if 'consensus' in str(x.get('provider', '')).lower()] or LL
            v = [x.get('spread') for x in c if x.get('spread') is not None]
            if v: SP[str(gid)] = float(np.mean([float(a) for a in v]))
        Bb['sp'] = Bb.gid.map(SP); HM = {'ACC', 'Big Ten', 'Big 12', 'SEC', 'Big East'}; hmj = lambda c, s: c in HM or (c == 'Pac-12' and s <= 2024)
        Bb = Bb[Bb.tour.str.contains('NCAA', case=False, na=False) & Bb.st.str.startswith('post') & Bb.sp.notna()]
        rows = []
        for side in ('h', 'a'):
            o_ = 'a' if side == 'h' else 'h'; sg = 1 if side == 'h' else -1
            rows.append(pd.DataFrame({'season': Bb.season, 't': Bb[side], 'pw': [hmj(c, s) for c, s in zip(Bb[side + 'c'], Bb.season)], 'opw': [hmj(c, s) for c, s in zip(Bb[o_ + 'c'], Bb.season)],
                                      'm': sg * (Bb.hp - Bb.ap), 'cv': sg * (Bb.hp - Bb.ap) + sg * Bb.sp, 'exp': [NormalDist(0, 11).cdf(-sg * x) for x in Bb.sp]}))
        M = pd.concat(rows, ignore_index=True)
        s = frame('bb_stats')
        A = pd.DataFrame({'tid': pick(s, 'teamId').astype(str), 'season': num(pick(s, 'season', '_year')), 'fga': num(pick(s, 'fieldGoals.attempted')), 'tpa': num(pick(s, 'threePointFieldGoals.attempted'))})
        TM = A.groupby(['tid', 'season']).sum(numeric_only=True).reset_index(); TM['r3'] = TM.tpa / TM.fga
        TM['q'] = TM.groupby('season').r3.transform(lambda x: pd.qcut(x.rank(method='first'), 4, labels=False)); K = TM.set_index(['tid', 'season']).q
        M['q'] = [K.get((t, s_), np.nan) for t, s_ in zip(M.t, M.season)]; M = M[M.q.notna()]
        o = [f'28 SETTLED — THREE-POINT-HEAVY TEAMS IN THE NCAA TOURNAMENT (games with a line, {int(M.season.min())}–{int(M.season.max())}; expected wins from the line): {len(M)} team-games']
        f = lambda z: f'{len(z)} · won {int((z.m > 0).sum())}, the line expected {z.exp.sum():.1f} ({int((z.m > 0).sum()) - z.exp.sum():+.1f}) · covered {cov(z.cv)}'
        tiers(M[M.q == 3], f, 'heaviest quarter', o); tiers(M[M.q == 0], f, 'lightest quarter', o)
        out['db28s'] = o
    except Exception as e: out['db28s'] = [f'28 failed: {e!r}']
    # ---- 34 ----
    try:
        G, T, CO, TS = cfb(); g0 = frame('cf_games')
        ex = pd.DataFrame({'gid': pick(g0, 'id'), 'hls': pick(g0, 'homeLineScores', 'home_line_scores'), 'als': pick(g0, 'awayLineScores', 'away_line_scores')}).drop_duplicates('gid')
        H = T[T.both_fbs & T.stype.astype(str).str.startswith('reg') & (T.ishome == 1) & T.exp.notna()].merge(ex, on='gid')
        H = H[H.hls.apply(lambda x: isinstance(x, list) and len(x) >= 1) & H.als.apply(lambda x: isinstance(x, list) and len(x) >= 1)].copy()
        H['q1'] = [h[0] - a[0] for h, a in zip(H.hls, H.als)]; H = H[H.q1 != 0]
        H['lead'] = H.q1.abs(); H['won'] = np.sign(H.q1) == np.sign(H.margin); H['dog'] = np.where(H.q1 > 0, H.exp, -H.exp) < 0
        rows = []
        for y in range(2012, 2026):
            try: P_ = get(NF + f'pbp/play_by_play_{y}.csv.gz', compression='gzip', usecols=['game_id', 'season_type', 'qtr', 'total_home_score', 'total_away_score', 'spread_line', 'result'])
            except Exception: continue
            P_ = P_[P_.season_type == 'REG']; q1 = P_[P_.qtr == 1].groupby('game_id')[['total_home_score', 'total_away_score']].max(); fin = P_.groupby('game_id')[['spread_line', 'result']].first()
            rows.append(q1.join(fin))
        N = pd.concat(rows); N['q1'] = N.total_home_score - N.total_away_score; N = N[(N.q1 != 0) & N.result.notna() & N.spread_line.notna()]
        N['lead'] = N.q1.abs(); N['won'] = np.sign(N.q1) == np.sign(N.result); N['dog'] = np.where(N.q1 > 0, N.spread_line, -N.spread_line) < 0
        o = [f'34 SETTLED — THE FIRST-QUARTER LEADER, BY LEAD (college regular season FBS vs FBS with quarter scores and a line: {len(H)}; NFL regular season 2012–2025: {len(N)})']
        pct = lambda z: f'{100 * z.won.mean():.1f}% ({len(z)})' if len(z) else '—'
        for lo, hi in ((1, 3), (4, 7), (8, 10), (11, 14), (15, 99)):
            c = H[(H.lead >= lo) & (H.lead <= hi)]; n = N[(N.lead >= lo) & (N.lead <= hi)]
            o.append(f'  up {lo}–{hi if hi < 99 else "+"}: college {pct(c)} · NFL {pct(n)} | underdog leading: college {pct(c[c.dog])} · NFL {pct(n[n.dog])} | college power vs power {pct(c[c.pw & c.opw])} · G5 vs G5 {pct(c[~c.pw & ~c.opw])}')
        a = H[H.dog]; b = N[N.dog]
        o.append(f'  every lead: college {pct(H)} · NFL {pct(N)} | underdog leading: college {pct(a)} · NFL {pct(b)}')
        out['db34s'] = o
    except Exception as e: out['db34s'] = [f'34 failed: {e!r}']
    for k in sorted(out):
        for l in out[k]: log(l)
        note(k, out[k])


def run_e(reg, log, D):
    """Dec 6 — the owner, 1:26 am: "playoff and tournaments should be looked at as a whole and then by round". Bowls vs each College Football
    Playoff round, for the bowl layoff (22), late-season form (23) and title game losers in the playoff (25). CFP rounds by date within each
    season: the National Championship last, the two games before it the semifinals, then four quarterfinals and four first-round games (2024 on)."""
    G, T, CO, TS = cfb()
    g0 = frame('cf_games'); extra = pd.DataFrame({'gid': pick(g0, 'id'), 'notes': pick(g0, 'notes').astype(str)}).drop_duplicates('gid'); T = T.merge(extra, on='gid', how='left')
    et = T.dt.dt.tz_convert('America/New_York')
    T['ccg'] = T.stype.astype(str).str.startswith('reg') & ((T.notes.str.contains('Championship', case=False, na=False)) | (T.conf_game & (et.dt.month == 12) & np.where(T.season == 2020, (et.dt.day >= 18) & (et.dt.day <= 20), et.dt.day <= 10)))
    ccg = T[T.ccg]; lost = {(t, s) for t, s, m in zip(ccg.team, ccg.season, ccg.margin) if m < 0}; won = {(t, s) for t, s, m in zip(ccg.team, ccg.season, ccg.margin) if m > 0}
    R = T[T.both_fbs & T.stype.astype(str).str.startswith('reg')]
    PL = postlines(); hm = dict(zip(G.gid, G.home))
    P = T[T.both_fbs & T.stype.astype(str).str.startswith('post')].copy()
    P['cover'] = P.margin - pd.Series([(PL.get(g) if hm.get(g) == t else (-PL[g] if g in PL else np.nan)) for g, t in zip(P.gid, P.team)], index=P.index)
    nt = P[P.notes.str.contains('National Championship', case=False, na=False)]; ntt = {(t, s) for t, s in zip(nt.team, nt.season)}
    semi = set(P[np.array([(t, s) in ntt for t, s in zip(P.team, P.season)], dtype=bool) & ~P.notes.str.contains('National Championship', case=False, na=False) & (P.season <= 2023)].gid)
    P['cfp'] = (P.notes.str.contains('Playoff|National Championship', case=False, na=False) | P.gid.isin(semi)) & (P.season >= 2014)
    RD = {}
    for s, d in P[P.cfp].drop_duplicates('gid').sort_values('dt').groupby('season'):
        ids = list(d.gid)[::-1]   # latest first
        for i, g in enumerate(ids): RD[g] = 'title game' if i == 0 else 'semifinal' if i <= 2 else 'quarterfinal' if i <= 6 else 'first round'
    P['rd'] = [RD.get(g, 'bowl') if c else 'bowl' for g, c in zip(P.gid, P.cfp)]
    RO = ['bowl', 'first round', 'quarterfinal', 'semifinal', 'title game']
    log('CFP games by round: ' + ' · '.join(f'{r} {P[P.rd == r].gid.nunique()}' for r in RO))
    f = lambda z: f'{len(z)} · covered {cov(z.cover)} won {su(z.margin)}'
    # 22 layoff
    AL = T.sort_values('dt'); last = {}; prev = []
    for g, t, s, d, st in zip(AL.gid, AL.team, AL.season, AL.dt, AL.stype.astype(str)):
        if st.startswith('post'): prev.append((g, t, last.get((t, s)))); last[(t, s)] = d
        else: last[(t, s)] = d
    LD = {(g, t): d for g, t, d in prev}
    P['rest'] = [((dd - LD[(g, t)]).days if LD.get((g, t)) is not None and pd.notna(dd) else np.nan) for g, t, dd in zip(P.gid, P.team, P.dt)]
    op = P[['gid', 'team', 'rest']].rename(columns={'team': 'opp', 'rest': 'orest'}); P = P.merge(op, on=['gid', 'opp'], how='left'); P['gap'] = P.rest - P.orest
    Z = P[P.cover.notna() & P.rest.notna()]
    o = [f'22R BOWL LAYOFF BY ROUND (the team with 7+ more days off than its opponent; days since its last game, playoff games included)']
    for r in RO: o.append(f'  {r}: 7+ more days off {f(Z[(Z.rd == r) & (Z.gap >= 7)])} · 7+ fewer {f(Z[(Z.rd == r) & (Z.gap <= -7)])}')
    tiers(Z[(Z.rd == 'bowl') & (Z.gap >= 7)], lambda z: f'covered {cov(z.cover)} won {su(z.margin)}', 'bowls, 7+ more days off', o)
    # 23 late form
    RS = R[R.cover.notna()].sort_values('dt'); form = {}
    for (t, s), d in RS.groupby(['team', 'season']):
        if len(d) >= 8: form[(t, s)] = (d.cover.tail(4).mean(), d.cover.mean())
    Z = P[P.cover.notna()].copy(); Z['l4'] = [form.get((t, s), (np.nan,) * 2)[0] for t, s in zip(Z.team, Z.season)]; Z['all'] = [form.get((t, s), (np.nan,) * 2)[1] for t, s in zip(Z.team, Z.season)]
    oz = Z[['gid', 'team', 'l4', 'all']].rename(columns={'team': 'opp', 'l4': 'ol4', 'all': 'oall'}); Z = Z.merge(oz, on=['gid', 'opp'], how='left').dropna(subset=['l4', 'ol4']); Z['hot'] = (Z.l4 - Z.ol4) >= 7
    o2 = [f'23R LATE-SEASON FORM BY ROUND (last 4 games beat the line by 7+ more a game than the opponent\'s)']
    for r in RO: o2.append(f'  {r}: hotter finish {f(Z[(Z.rd == r) & Z.hot])}')
    # 25 title game losers by round
    C = P[P.cfp].copy(); C['grp'] = ['lost its title game' if (t, s) in lost else ('won its title game' if (t, s) in won else 'no title game') for t, s in zip(C.team, C.season)]
    o3 = [f'25R TITLE GAME LOSERS IN THE PLAYOFF, BY ROUND ({C.gid.nunique()} CFP games)']
    for r in RO[1:]:
        z = C[C.rd == r]; o3.append(f'  {r}: ' + ' · '.join(f'{k} {f(zz)}' for k, zz in z.groupby('grp')))
    for k, L in (('db22r', o), ('db23r', o2), ('db25r', o3)):
        for l in L: log(l)
        note(k, L)
