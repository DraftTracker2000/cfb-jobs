# Data Busters by round (Dec 6): "Post play wins in the playoffs" (db-jump-shooters/2) split by round. Same shot classes as
# docs/research/db-dec1/q3_q4_jump_post.py (NBA play-by-play 2010-2026); playoff teams in thirds by post moves; each series won against what the
# two teams' regular-season records expected (a logistic fit on every series). STUDY ONLY. usage: python3 postround.py PBP_DIR
import pandas as pd, numpy as np, sys, glob, json
P = sys.argv[1]; T = []; G = []
for f in sorted(glob.glob(f"{P}/pbp_*.parquet")):
    d = pd.read_parquet(f, columns=["game_id", "season", "season_type", "type_text", "text", "team_id", "home_team_id", "away_team_id", "home_score", "away_score", "shooting_play", "score_value", "game_date"])
    s = d[(d.shooting_play == True) & (~d.type_text.str.contains("Free Throw", na=False)) & (d.season_type == 2)].copy()
    s["post"] = s.type_text.str.contains("Hook|Turnaround|Fade Away|Fadeaway", case=False, na=False)
    T.append(s.groupby(["season", "team_id"]).agg(post=("post", "mean")).reset_index())
    G.append(d.groupby("game_id").agg(season=("season", "first"), st=("season_type", "first"), h=("home_team_id", "first"), a=("away_team_id", "first"), hs=("home_score", "max"), as_=("away_score", "max"), date=("game_date", "max")).reset_index())
T = pd.concat(T); G = pd.concat(G); G["hw"] = G.hs > G.as_
rows = []
for side, w in (("h", True), ("a", False)):
    x = G[["season", "st", side, "hw", "date", "game_id"]].rename(columns={side: "team_id"}); x["opp"] = G["a" if side == "h" else "h"].values; x["won"] = x.hw if w else ~x.hw; rows.append(x)
L = pd.concat(rows); reg = L[L.st == 2].groupby(["season", "team_id"]).won.mean().to_dict()
PO = L[L.st == 3].copy(); PO["pair"] = [tuple(sorted((a, b))) for a, b in zip(PO.team_id, PO.opp)]
S = []
for (s, pr), d in PO.groupby(["season", "pair"]):
    a = pr[0]; da = d[d.team_id == a]
    if len(da) < 4: continue
    wa = int(da.won.sum()); S.append({"season": s, "a": a, "b": pr[1], "start": da.date.min(), "win": a if wa > len(da) - wa else pr[1]})
S = pd.DataFrame(S)
S["round"] = [1 + int(((S.season == s) & ((S.a == a) | (S.b == a)) & (S.start < st)).sum()) for s, a, st in zip(S.season, S.a, S.start)]
# expectation: logistic on the regular-season win % gap
S["gap"] = [reg.get((s, a), .5) - reg.get((s, b), .5) for s, a, b in zip(S.season, S.a, S.b)]; S["aw"] = (S.win == S.a).astype(float)
from scipy.optimize import minimize
nll = lambda k: -np.sum(S.aw * np.log(1 / (1 + np.exp(-k[0] * S.gap))) + (1 - S.aw) * np.log(1 - 1 / (1 + np.exp(-k[0] * S.gap))))
k = minimize(nll, [5.0]).x[0]; S["pa"] = 1 / (1 + np.exp(-k * S.gap))
PT = T.set_index(["season", "team_id"]).post.to_dict()
teams = pd.concat([S[["season", "a"]].rename(columns={"a": "t"}), S[["season", "b"]].rename(columns={"b": "t"})]).drop_duplicates()
teams["post"] = [PT.get((s, t)) for s, t in zip(teams.season, teams.t)]
teams["q"] = teams.groupby("season").post.transform(lambda x: pd.qcut(x.rank(method="first"), 3, labels=False))
Q = teams.set_index(["season", "t"]).q.to_dict()
R = []
for r in S.itertuples():
    for t, o, p in ((r.a, r.b, r.pa), (r.b, r.a, 1 - r.pa)): R.append({"round": r.round, "q": Q.get((r.season, t)), "oq": Q.get((r.season, o)), "won": float(r.win == t), "p": p})
R = pd.DataFrame(R)
RN = {1: "first round", 2: "second round", 3: "conference finals", 4: "Finals"}
out = {"series": len(S), "by round": {RN[i]: int((S["round"] == i).sum()) for i in RN}, "logistic k": round(k, 2)}
f = lambda z: f"{len(z)} series · won {int(z.won.sum())} vs {z.p.sum():.1f} expected ({z.won.sum() - z.p.sum():+.1f})"
for q, lab in ((2, "most post moves"), (1, "middle"), (0, "fewest")):
    z = R[R.q == q]; out[lab] = {"all": f(z), **{RN[i]: f(z[z["round"] == i]) for i in RN}}
z = R[(R.q == 2) & (R.oq == 0)]; out["most against fewest"] = {"all": f(z), **{RN[i]: f(z[z["round"] == i]) for i in RN}}
print(json.dumps(out, indent=1))
