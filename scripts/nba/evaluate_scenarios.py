"""Compare one maximum-probability class per game. No confidence-based filtering."""

from pathlib import Path
import json, sys
import numpy as np
import pandas as pd

root = Path(sys.argv[1])
raw = pd.read_json(root / "scenarios.jsonl", lines=True, convert_dates=False)
meta = pd.read_csv(root / "scenarios.csv")
old = meta[meta.year <= 2022]
refs = pd.read_csv(root / "checked.csv")
d = raw.merge(
    meta[["year", "id", "margin", "ht"]].rename(columns={"margin": "diff"}),
    on=["id", "year"],
    validate="one_to_one",
).merge(refs, on="id", validate="one_to_one")
assert len(d) == len(raw) == 4934 and d.ht.notna().all()
assert (d["diff"] == d.home_score - d.away_score).all()
assert np.array_equal(
    d[["home_score", "away_score"]].values, np.array(d.score.tolist())
)
p = d.p.to_numpy()
win = np.stack([p, 1 - p], axis=1)
winner = (d["diff"] < 0).to_numpy().astype(int)
points = d.home_score + d.away_score


def multiply(left, right):
    return (left[:, :, None] * right[:, None, :]).reshape(len(d), -1)


def pair(x):
    return np.stack([1 - x, x], axis=1)


def matrix(key):
    return np.array(d[key].to_list()).reshape(len(d), -1)


half = matrix("half")
spread = matrix("margin")
joint = matrix("total")
leader = np.select([d.ht > 0, d.ht == 0], [0, 1], default=2)
wide = (d["diff"].abs() > 10).to_numpy().astype(int)
over = (points > 220).to_numpy().astype(int)
share = (abs(old.margin) > 10).mean()
models = [
    ("220.5", over, pair(d.updated), pair(d.old), ["Alt", "Üst"], "v314"),
    (
        "galip_toplam",
        2 * over + winner,
        joint,
        multiply(pair(d.old), win),
        ["Ev Alt", "Dep Alt", "Ev Üst", "Dep Üst"],
        "v314 bağımsız",
    ),
    (
        "galip_toplam_kontrol",
        2 * over + winner,
        joint,
        multiply(pair(d.updated), win),
        ["Ev Alt", "Dep Alt", "Ev Üst", "Dep Üst"],
        "yeni bağımsız",
    ),
    (
        "devre_sonuc",
        2 * leader + winner,
        half,
        multiply(half.reshape(-1, 3, 2).sum(axis=2), win),
        ["1/1", "1/2", "X/1", "X/2", "2/1", "2/2"],
        "devre ve kazanan bağımsız",
    ),
    (
        "galip_fark",
        2 * wide + winner,
        spread,
        multiply(pair(np.full(len(d), share)), win),
        ["Ev 1–10", "Dep 1–10", "Ev 11+", "Dep 11+"],
        "sabit tarihsel fark payı",
    ),
    (
        "fark_11",
        wide,
        pair(spread[:, 2:].sum(1)),
        pair(np.full(len(d), share)),
        ["1–10", "11+"],
        "sabit tarihsel fark payı",
    ),
]
groups = {
    "recent": d.year >= 2023,
    "selection": d.year <= 2025,
    "later": d.year >= 2026,
    "current": d.year == 2027,
    **{str(y): d.year == y for y in range(2023, 2027)},
}
rng = np.random.default_rng(315)
day = pd.to_datetime(d.date, utc=True).dt.tz_convert("America/New_York").dt.date
out = d[
    ["year", "id", "date", "home_name", "away_name", "home_score", "away_score", "ht"]
].copy()
out["ht"] = out.ht.astype(int)
for col in ["home_name", "away_name"]:
    out[col] = out[col].str.split().str.join(" ")
out["kaynak"] = "https://www.espn.com/nba/game/_/gameId/" + out.id.astype(str)


def metrics(y, z):
    assert np.allclose(z.sum(1), 1)
    return np.stack(
        [
            (z.argmax(1) == y).astype(int),
            ((np.eye(z.shape[1])[y] - z) ** 2).sum(1) / (2 if z.shape[1] == 2 else 1),
            -np.log(z[np.arange(len(z)), y].clip(1e-12)),
        ],
        axis=1,
    )


summary = []
for name, y, z, b, labels, ref in models:
    vals = metrics(y, z)
    baseline = metrics(y, b)
    if not name.endswith("kontrol"):
        out[name + "_tahmin"] = np.array(labels)[z.argmax(1)]
        out[name + "_olasılık"] = z.max(1)
        out[name + "_sonuç"] = np.array(labels)[y]
        out[name + "_isabet"] = vals[:, 0].astype(int)
        for i, label in enumerate(labels):
            out[name + " " + label] = z[:, i]
    for tag, mask in groups.items():
        sel = vals[mask]
        oldvals = baseline[mask]
        delta = sel[:, 0] - oldvals[:, 0]
        block = (
            pd.DataFrame({"d": delta, "n": 1}).groupby(day[mask].values).sum().values
        )
        samples = block[rng.integers(len(block), size=(2000, len(block)))].sum(1)
        low, high = np.quantile(samples[:, 0] / samples[:, 1], [0.025, 0.975])
        summary.append(
            [
                tag,
                name,
                ref,
                len(sel),
                int(oldvals[:, 0].sum()),
                int(sel[:, 0].sum()),
                sel[:, 0].mean(),
                *oldvals.mean(0)[1:],
                *sel.mean(0)[1:],
                low,
                high,
            ]
        )
stats = pd.DataFrame(
    summary,
    columns=[
        "period",
        "market",
        "reference",
        "games",
        "reference_hits",
        "hits",
        "accuracy",
        "reference_brier",
        "reference_logloss",
        "brier",
        "logloss",
        "gain_low",
        "gain_high",
    ],
)
stats.to_csv(root / "comparison.csv", index=False, encoding="utf-8-sig")
out.to_csv(
    root / "predictions.csv", index=False, encoding="utf-8-sig", float_format="%.7f"
)
print(
    stats[stats.period.isin(["recent", "later", "current"])]
    .drop(columns=["reference"])
    .round(5)
    .to_string(index=False)
)
# Snapshot only the entries displayed on the panel; no per-game archives in the bundle.
shown = stats[
    stats.market.isin(["220.5", "galip_toplam", "devre_sonuc", "galip_fark"])
    & stats.period.isin(["current", "recent"])
]
summary = {
    period: {r.market: int(r.hits) for r in shown[shown.period == period].itertuples()}
    | {"n": int(groups[period].sum())}
    for period in ["current", "recent"]
}
summary["end"] = d.date.max()[:10]
Path("app/basketball/scenario-results.json").write_text(
    json.dumps(summary, indent=2) + "\n"
)
