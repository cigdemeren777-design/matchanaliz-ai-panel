"""Paired game-day bootstrap for NBA total 230.5. Output season-level CSV."""

import pandas as pd
import numpy as np
import sys

d = pd.read_csv(sys.argv[1])
d["day"] = pd.to_datetime(d.date, utc=True).dt.tz_convert("America/New_York").dt.date
rng = np.random.default_rng(312)
print(
    "seasons,n,old_hits,new_hits,old_brier,new_brier,old_logloss,new_logloss,old_mae,new_mae,old_coverage,new_coverage,hit_diff_low_pp,hit_diff_high_pp,brier_diff_low,brier_diff_high"
)
for k, g in [
    *d.groupby("year"),
    ("2023-27", d[d.year >= 2023]),
    ("2026-27", d[d.year >= 2026]),
    ("2009-11", d[d.year <= 2011]),
]:
    g = g.copy()
    for m in ["312", "New"]:
        q = g["p" + m].clip(1e-12, 1 - 1e-12)
        g["hit" + m] = ((q >= 0.5) == g.y).astype(int)
        g["brier" + m] = (g.y - q) ** 2
        g["loss" + m] = -np.log(np.where(g.y, q, 1 - q))
        g["mae" + m] = abs(g["total" + m] - g.points)
    agg = g.groupby("day").agg(
        n=("id", "size"),
        dh=("hitNew", "sum"),
        base=("hit312", "sum"),
        b=("brierNew", "sum"),
        b0=("brier312", "sum"),
    )
    draws = rng.integers(0, len(agg), size=(4000, len(agg)))

    def ci(diff):
        return np.quantile(
            diff.values[draws].sum(1) / agg.n.values[draws].sum(1), [0.025, 0.975]
        )

    vals = [
        g[a + m].mean()
        for a in ["brier", "loss", "mae", "interval"]
        for m in ["312", "New"]
    ]
    print(
        k,
        len(g),
        g.hit312.sum(),
        g.hitNew.sum(),
        *np.round([*vals, *ci(100 * (agg.dh - agg.base)), *ci(agg.b - agg.b0)], 6),
        sep=","
    )
