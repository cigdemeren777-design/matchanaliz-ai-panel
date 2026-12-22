"""Prepare conditional pregame models. Inputs are the checked long_history.py files."""

import csv, datetime as dt, json, re, sys
from pathlib import Path
from collections import defaultdict
import numpy as np
from sklearn.linear_model import LogisticRegression

UTC = dt.timezone.utc


def timestamp(s):
    return dt.datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()


def halftime(raw, game):
    # A partial box, duplicated period or score discrepancy is never a draw.
    margins = []
    periods = int(float(raw["status_period"]))
    if periods < 4:
        return None
    for side, points in zip(("home", "away"), game["score"]):
        text = raw[side + "_linescores"]
        nums = list(map(int, re.findall(r"'value': (\d+)(?:\.0)?[,}]", text)))
        order = list(map(int, re.findall(r"'period': (\d+)(?:\.0)?[,}]", text)))
        # Through 2024 ESPN arrays use positional quarters without a period key.
        if not order and int(raw["season"]) <= 2024 and "period" not in text:
            order = list(range(1, len(nums) + 1))
        if (
            order != list(range(1, periods + 1))
            or len(nums) != periods
            or sum(nums) != points
        ):
            return None
        margins.append(sum(nums[:2]))
    return margins[0] - margins[1]


def snapshots(games, y):
    # A minimum 24-hour lag, no future results even on snapshot days.
    for month in (10, 11, 12, 1, 2, 3, 4, 5, 6):
        for day in [1, 15]:
            epoch = dt.datetime(
                y - int(month >= 10), month, day, tzinfo=UTC
            ).timestamp()
            if epoch > timestamp(games[-1]["tipoff"]) + 86400:
                continue
            prior = [
                sum(g["score"]) for g in games if timestamp(g["tipoff"]) + 86400 < epoch
            ]
            if len(prior) >= 80:
                yield [int(epoch * 1000), len(prior), sum(prior)]


def load(root, y):
    games = json.loads((root / f"nba{y}.json").read_text())
    with (root / f"schedule{y}").open() as f:
        raw = {r["id"]: r for r in csv.DictReader(f)}
    history = defaultdict(list)
    data = []

    def side(team, t):
        rows = history[team]
        last = rows[-10:]

        def avg(col, rows):
            return sum(r[col] for r in rows) / len(rows)

        return np.array(
            [avg(1, last), avg(1, rows), avg(2, last), (t - rows[-1][0]) / 3600]
        )

    for game in games:
        assert game["regular"] and game["state"] == "final" and not game["neutral"]
        h, a = game["home"]["id"], game["away"]["id"]
        t = timestamp(game["tipoff"])
        gid = game["id"]
        assert (
            raw[gid]["date"] == game["tipoff"]
            and raw[gid]["home_id"] == h
            and raw[gid]["away_id"] == a
        )
        m = game["score"][0] - game["score"][1]
        total = sum(game["score"])
        if min(len(history[h]), len(history[a])) >= 5:
            home = side(h, t)
            away = side(a, t)
            assert min(home[3], away[3]) >= 5
            diff = home - away
            rest = 0
            if min(home[3], away[3]) >= 16 and max(home[3], away[3]) <= 168:
                rest = int(away[3] <= 32) - int(home[3] <= 32)
            strength = (0.375 * (diff[0] + diff[1]) + 2 + 2 * rest) / 8
            data.append(
                [
                    y,
                    gid,
                    m,
                    halftime(raw[gid], game),
                    strength,
                    (total - (home[2] + away[2]) / 2) / 20,
                    rest,
                ]
            )
        history[h].append([t, m, total, 1])
        history[a].append([t, -m, total, -1])
    return data, list(snapshots(games, y))


def fit(data):
    train = [r for r in data if r[0] <= 2022]
    margin, half, strength, residual = np.array([r[2:6] for r in train], float).T

    def reg(x, y):
        model = LogisticRegression(C=0.1, max_iter=1000, tol=1e-9).fit(x, y)
        return np.column_stack((model.intercept_, model.coef_)).round(10).tolist()

    sign = np.sign(margin)
    x = (strength * sign)[:, None]
    known = np.isfinite(half)
    # Order: leading, tied, trailing at half-time from the eventual winner's perspective.
    half_y = np.sign(sign[known] * half[known])
    ht = reg(x[known], 1 - half_y)
    spread = reg(x, np.where(abs(margin) <= 5, 0, np.where(abs(margin) <= 10, 1, 2)))
    link = reg(np.column_stack([strength, residual, strength * residual]), margin > 0)[
        0
    ]
    return dict(
        n=len(train), halves=int(known.sum()), ht=ht, spread=spread, link=link[3]
    )


if __name__ == "__main__":
    root = Path(sys.argv[1])
    data = []
    anchors = []
    for year in range(2020, 2028):
        rec, dates = load(root, year)
        data.extend(rec)
        anchors.extend(dates)
        print(year, len(rec), sum(r[3] is not None for r in rec))
    with (root / "scenarios.csv").open("w") as f:
        csv.writer(f).writerows(
            [["year", "id", "margin", "ht", "strength", "residual", "rest"], *data]
        )
    weights = fit(data)
    print(weights)
    Path("app/basketball/scenarios.json").write_text(
        json.dumps(dict(**weights, anchors=anchors), separators=(",", ":")) + "\n"
    )
