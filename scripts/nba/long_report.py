"""Freeze a single chronological sample and compare forecasts within each market."""

from pathlib import Path
import sys, json
import numpy as np
import pandas as pd

root = Path(sys.argv[1])
raw = pd.read_csv(root / "full.csv", dtype={"id": str})
refs = pd.read_csv(root / "checked.csv", dtype={"id": str, "source_id": str})
assert raw.id.is_unique and refs.id.is_unique
d = raw.merge(refs, on="id", validate="one_to_one")
assert len(d) == len(raw) >= 35000
d["stamp"] = pd.to_datetime(d.date, utc=True)
d = d.sort_values(["stamp", "id"]).tail(35000).copy()
assert (d.home_score + d.away_score == d.points).all() and (
    d.home_score != d.away_score
).all()
assert ((d.points > 230.5) == d.y).all()
assert d[["id", "home", "away", "home_name", "away_name"]].notna().all().all()
assert (
    not d.assign(pair=d.apply(lambda r: tuple(sorted([r.home, r.away])), axis=1))
    .duplicated(["stamp", "pair"])
    .any()
)
assert (d.pNew <= d.over220).all() and (d.over220 <= d.over210).all()
for name in ("home_name","away_name"):
    d[name] = d[name].str.split().str.join(" ")
d["source_url"] = "https://www.espn.com/nba/game/_/gameId/" + d.id
d["pick230"] = np.where(d.pNew >= 0.5, "Üst", "Alt")
d["hit230"] = np.where((d.pNew >= 0.5) == d.y, "İsabetli", "İsabetsiz")
d.drop(columns="stamp").to_csv(
    root / "nba-35000.csv", index=False, encoding="utf-8-sig"
)


def summary(g):
    def hits(k):
        return int(((g[k] >= 0.5) == g.y).sum())

    return dict(
        n=len(g),
        start=g.date.iloc[0][:10],
        end=g.date.iloc[-1][:10],
        hits=hits("pNew"),
        before=hits("p312"),
        under=int((g.y == 0).sum()),
        brier=round(((g.pNew - g.y) ** 2).mean(), 6),
        baselineBrier=round(((g.p312 - g.y) ** 2).mean(), 6),
        mae=round(abs(g.totalNew - g.points).mean(), 4),
        baselineMae=round(abs(g.total312 - g.points).mean(), 4),
    )


periods = {"all": d, "recent": d[d.year >= 2023], "current": d[d.year == 2027]}
out = {k: summary(g) for k, g in periods.items()}
print(out)
Path("app/basketball/totals-replay.json").write_text(json.dumps(out, indent=2) + "\n")
stats = []
for tag, g in [*periods.items(), *d.groupby("year")]:
    for model, hit in [
        ("homeChance", g.home_score > g.away_score),
        ("homeBySix", g.home_score - g.away_score >= 6),
        ("over210", g.points > 210.5),
        ("over220", g.points > 220.5),
        ("p312", g.points > 230.5),
        ("pNew", g.points > 230.5),
    ]:
        v = g[model]
        assert v.between(0, 1).all()
        correct = int(((v >= 0.5) == hit).sum())
        stats.append(
            [
                tag,
                model,
                len(g),
                correct,
                correct / len(g),
                ((v - hit) ** 2).mean(),
                -np.log(np.clip(np.where(hit, v, 1 - v), 1e-12, 1)).mean(),
                v.mean(),
                hit.mean(),
            ]
        )
pd.DataFrame(
    stats,
    columns=[
        "period",
        "model",
        "n",
        "hits",
        "accuracy",
        "brier",
        "log_loss",
        "mean_p",
        "frequency",
    ],
).to_csv(root / "nba-markets.csv", index=False)
