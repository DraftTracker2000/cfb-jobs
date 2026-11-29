# Hunt 85 (Nov 28, 2026 — the owner, 11:30 pm: "1-7 good", on his notes in the Data Busters review). STUDY ONLY. Follow-ups on four college
# football debates, prediction first (rule 12), power programs and the rest apart (rule 15):
#  A. Lane Kiffin: when do his teams actually struggle late — season by season, then by spot, with his worst late year left out
#  B. Coaches who get more out of transfers (like "do coaches get more out of their recruits"): a coach's teams' rating change beyond what was
#     expected, in his heavy-transfer seasons; tagged from 2021–23, scored on 2024–26
#  C. Does a portal jump last: teams that jumped 8+ points in rating, with 30+ transfers in or fewer — what's left one and two seasons on
#  D. Clemson and the old top 10, year by year (rating, transfers in); and across every power program, does taking more transfers keep a team's level
# Prints aggregate tables only.
import numpy as np, pandas as pd
from load import frame, pick, num
import cfb_base

P5 = {'SEC', 'Big Ten', 'ACC', 'Big 12'}
def power(conf, season, team=None):
    c = str(conf or ''); return c in P5 or (c == 'Pac-12' and season <= 2023) or (c == 'Big East' and season <= 2012) or team == 'Notre Dame'

def rec(v): v = pd.Series(v).dropna(); return f'{int(v.sum())}-{int(len(v) - v.sum())}' if len(v) else '0-0'
def ats(T): c = T.cover.dropna(); c = c[c != 0]; return f'{int((c > 0).sum())}-{int((c < 0).sum())}'
def su(T): return f'{int((T.margin > 0).sum())}-{int((T.margin < 0).sum())}'

def run(reg, log, D):
    out = []
    G, T, CO, TS = cfb_base.build()
    T = T[T.both_fbs & T.stype.astype(str).str.startswith('reg')].copy()
    T['dt'] = pd.to_datetime(T.date, utc=True, errors='coerce'); T['mon'] = T.dt.dt.tz_convert('America/New_York').dt.month
    T['late'] = T.mon.isin([11, 12])
    TS['pow'] = [power(c, s, t) for c, s, t in zip(TS.conf, TS.season, TS.team)]
    srs = TS.set_index(['team', 'season']).srs
    T['osrs'] = [srs.get((o, s), np.nan) for o, s in zip(T.opp, T.season)]
    T['opow'] = [power(c, s, o) for c, s, o in zip(T.oconf, T.season, T.opp)]
    # ---------- A. Kiffin ----------
    K = T[T.coach == 'Lane Kiffin'].copy()
    out.append(f'A. KIFFIN: {len(K)} regular-season FBS games, {K.season.min()}–{K.season.max()} · lines for {K.cover.notna().sum()}')
    rows = []
    for (s, tm), d in K.groupby(['season', 'team']):
        e, l = d[~d.late], d[d.late]
        rows.append((s, tm, su(e), su(l), ats(l), round(l.cover.mean(), 1) if l.cover.notna().any() else None, round(e.cover.mean(), 1) if e.cover.notna().any() else None))
    out.append('  by season (before Nov SU · Nov on SU · Nov on ATS · Nov on beyond line · before beyond line): ' + ' | '.join(f'{s} {t}: {a} · {b} · {c} · {x} · {y}' for s, t, a, b, c, x, y in rows))
    late = K[K.late & K.cover.notna()]
    worst = late.groupby('season').cover.mean().idxmin() if len(late) else None
    out.append(f'  worst late season against the line: {worst} ({late[late.season == worst].cover.mean():+.1f} a game, ATS {ats(late[late.season == worst])})' if worst else '  no lines')
    KX = K[K.season != worst] if worst else K
    spots = {'favored by 14+': KX.exp >= 14, 'favored by 7–13.5': KX.exp.between(7, 13.5), 'favored by under 7': KX.exp.between(.5, 6.5), 'underdog': KX.exp <= -.5,
             'at home': KX.ishome == 1, 'on the road': KX.ishome == 0, 'vs power teams': KX.opow, 'vs teams rated 10+ (SRS)': KX.osrs >= 10,
             'vs teams rated under 0': KX.osrs < 0, 'November on': KX.late, 'November on, favored by 7+': KX.late & (KX.exp >= 7),
             'November on, vs teams rated 10+': KX.late & (KX.osrs >= 10), 'November on, on the road': KX.late & (KX.ishome == 0)}
    out.append(f'  by spot, {worst} left out (SU · ATS · beyond the line a game · n):')
    for k, m in spots.items():
        d = KX[m.fillna(False)]
        if len(d): out.append(f'    {k}: {su(d)} · {ats(d)} · {d.cover.mean():+.1f} · {len(d)}')
    # ---------- portal ----------
    po = frame('cf_portal')
    PO = pd.DataFrame({'season': num(pick(po, 'season', '_year')), 'dest': pick(po, 'destination'), 'origin': pick(po, 'origin'), 'stars': num(pick(po, 'stars')), 'rating': num(pick(po, 'rating'))})
    PO = PO[PO.dest.notna()]
    tin = PO.groupby(['dest', 'season']).size(); tq = PO.groupby(['dest', 'season']).stars.apply(lambda s: (s >= 3).sum())
    X = TS.copy(); k = list(zip(X.team, X.season))
    X['tin'] = [tin.get(x, 0) for x in k]; X['t3'] = [tq.get(x, 0) for x in k]
    X['prev'] = [srs.get((t, s - 1), np.nan) for t, s in k]; X['next1'] = [srs.get((t, s + 1), np.nan) for t, s in k]; X['next2'] = [srs.get((t, s + 2), np.nan) for t, s in k]
    X['prevcoach'] = [ (TS.set_index(['team', 'season']).coach.get((t, s - 1))) for t, s in k]
    X['newcoach'] = X.coach != X.prevcoach
    X['chg'] = X.srs - X.prev
    R = X[(X.season >= 2021) & X.srs.notna() & X.prev.notna()].copy()
    out.append(f'portal: {len(PO)} transfers with a destination, {int(PO.season.min())}–{int(PO.season.max())} · team-seasons 2021+ with ratings {len(R)} (power {int(R["pow"].sum())})')
    # ---------- B. coaches who get more out of transfers ----------
    # expected change: last season's rating (regression to the middle), recruiting, new coach, transfers in — fitted on all FBS team-seasons 2021+
    R['rec4'] = R.rec4.fillna(R.rec4.median())
    A = np.column_stack([np.ones(len(R)), R.prev, R.rec4, R.newcoach.astype(float), R.tin, R.t3]); b = np.linalg.lstsq(A, R.chg.values, rcond=None)[0]
    R['res'] = R.chg - A @ b
    out.append(f'B. COACHES AND TRANSFERS: expected change fitted on {len(R)} team-seasons (per transfer in {b[4]:+.2f}, per 3-star+ transfer {b[5]:+.2f}); "beyond" = actual minus expected')
    H = R[R.tin >= 15]
    for lab, tier in (('power', True), ('the rest', False)):
        h = H[H['pow'] == tier]; e = h[h.season <= 2023]; l = h[h.season >= 2024]
        ce = e.groupby('coach').res.agg(['mean', 'count']); cl = l.groupby('coach').res.agg(['mean', 'count'])
        tag = ce[(ce['count'] >= 2) & (ce['mean'] >= 3)].index; anti = ce[(ce['count'] >= 2) & (ce['mean'] <= -3)].index
        f_t = l[l.coach.isin(tag)].res; f_a = l[l.coach.isin(anti)].res; f_o = l[~l.coach.isin(tag) & ~l.coach.isin(anti)].res
        both = ce.join(cl, lsuffix='_e', rsuffix='_l', how='inner'); r_ = both['mean_e'].corr(both['mean_l']) if len(both) >= 5 else np.nan
        out.append(f'  {lab}: 15+ transfer seasons {len(h)} ({len(e)} in 2021–23, {len(l)} in 2024–26) · tagged good from 2021–23 ({len(tag)} coaches): 2024–26 beyond {f_t.mean():+.1f} a season ({len(f_t)}) · tagged poor ({len(anti)}): {f_a.mean():+.1f} ({len(f_a)}) · everyone else {f_o.mean():+.1f} ({len(f_o)}) · coaches in both spans {len(both)}, early vs late r {r_:.2f}')
        top = h.groupby('coach').res.agg(['mean', 'count']); top = top[top['count'] >= 3].sort_values('mean', ascending=False)
        out.append(f'    best with 3+ such seasons: ' + ' · '.join(f'{c} {m:+.1f} ({n})' for c, (m, n) in top.head(8).iterrows()))
        out.append(f'    worst: ' + ' · '.join(f'{c} {m:+.1f} ({n})' for c, (m, n) in top.tail(5).iterrows()))
    # ---------- C. does a jump last ----------
    J = X[(X.season >= 2021) & (X.chg >= 8) & X.srs.notna()].copy()
    J['kept1'] = J.next1 - J.prev; J['kept2'] = J.next2 - J.prev
    out.append('C. DOES A JUMP LAST (teams up 8+ in rating; what is left of the gain over the season before the jump):')
    for lab, tier in (('power', True), ('the rest', False)):
        for nm, m in (('30+ transfers in', J.tin >= 30), ('under 30', J.tin < 30)):
            d = J[(J['pow'] == tier) & m]; d1 = d.dropna(subset=['kept1']); d2 = d.dropna(subset=['kept2'])
            if not len(d): continue
            out.append(f'  {lab}, {nm}: {len(d)} jumps (avg +{d.chg.mean():.1f}) · a season on: {d1.kept1.mean():+.1f} kept ({len(d1)}), {100 * (d1.kept1 >= d1.chg / 2).mean():.0f}% kept half · two on: {d2.kept2.mean():+.1f} ({len(d2)})')
    big = J[J['pow'] & (J.tin >= 30)].sort_values('chg', ascending=False).head(10)
    out.append('  biggest power portal jumps: ' + ' · '.join(f'{t} {int(s)} {c:+.1f} → next {n:+.1f}' if n == n else f'{t} {int(s)} {c:+.1f}' for t, s, c, n in zip(big.team, big.season, big.chg, big.kept1)))
    # ---------- D. Clemson and the old top 10 ----------
    PW = X[X['pow'] & X.srs.notna()]
    old = PW[PW.season.between(2016, 2020)].groupby('team').srs.mean().sort_values(ascending=False).head(10).index.tolist()
    out.append('D. OLD TOP 10 (2016–20): ' + ', '.join(old))
    yr = []
    for s in range(2016, 2027):
        c = PW[(PW.team == 'Clemson') & (PW.season == s)]; o = PW[PW.team.isin(old) & (PW.team != 'Clemson') & (PW.season == s)]
        yr.append(f'{s}: Clemson {c.srs.mean():.1f} ({int(c.tin.sum())} in) · other nine {o.srs.mean():.1f} ({o.tin.mean():.0f} in) · Clemson rank among power {int((PW[PW.season == s].srs > c.srs.mean()).sum()) + 1 if len(c) else 0}')
    out.append('  ' + ' | '.join(yr))
    # across every power program: does transfer intake predict next season's change, from the same starting level (prediction first)
    Q = X[X['pow'] & (X.season >= 2022) & X.srs.notna() & X.prev.notna()].copy()
    for lab, m in (('every power program', Q.index == Q.index), ('top third the season before (rating 12+)', Q.prev >= 12)):
        q = Q[m]
        if len(q) < 20: continue
        A2 = np.column_stack([np.ones(len(q)), q.prev, q.tin]); b2 = np.linalg.lstsq(A2, q.chg.values, rcond=None)[0]
        bins = pd.cut(q.tin, [-1, 9, 19, 29, 999], labels=['under 10', '10–19', '20–29', '30+'])
        q2 = q.assign(res=q.chg - (np.column_stack([np.ones(len(q)), q.prev]) @ np.linalg.lstsq(np.column_stack([np.ones(len(q)), q.prev]), q.chg.values, rcond=None)[0]))
        out.append(f'  {lab} 2022–26 ({len(q)} seasons): each transfer in {b2[2]:+.2f} points of change from the same starting rating · beyond the usual change by transfers in: '
                   + ' · '.join(f'{k} {v.mean():+.1f} ({len(v)})' for k, v in q2.groupby(bins, observed=True).res))
    # programs that stayed low on transfers vs the rest, 2016–20 → 2021–26
    lvl = PW.groupby(['team']).apply(lambda d: pd.Series({'a': d[d.season.between(2016, 2020)].srs.mean(), 'b': d[d.season >= 2021].srs.mean(), 'tin': d[d.season >= 2021].tin.sum()}))
    lvl = lvl.dropna(); lvl['d'] = lvl.b - lvl.a
    for nm, m in (('took under 50', lvl.tin < 50), ('took 50–89', lvl.tin.between(50, 89)), ('took 90+', lvl.tin >= 90)):
        d = lvl[m]; out.append(f'  power programs that {nm} transfers 2021–26: {len(d)} · rating change {d.d.mean():+.1f} · among the old top 10: ' + ', '.join(f'{t} {v:+.1f}' for t, v in d[d.index.isin(old)].d.items()))
    for o in out: log(o)
    s_ = ' ‖ '.join(out); [print(f'::notice title=hunt85 {i + 1}::{s_[i * 3900:(i + 1) * 3900]}') for i in range((len(s_) + 3899) // 3900)]
