"""Chronological comparison of team 4+ shots on target with an expanding venue baseline."""
import argparse
import csv
from datetime import datetime
import hashlib
import json
import math
import random
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("csv", type=Path)
parser.add_argument("--historical", type=Path, action="append", default=[])
parser.add_argument("--day", default="2026-11-23")
parser.add_argument("--home", default="Brentford")
parser.add_argument("--away", default="Everton")
args = parser.parse_args()

def read_results(path):
    rows = []
    with path.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            if "HST" in row:
                if not row.get("Date"):
                    continue
                row = {
                    "date": datetime.strptime(row["Date"], "%d/%m/%Y").date().isoformat(),
                    "time": row.get("Time", ""), "home": row["HomeTeam"], "away": row["AwayTeam"],
                    "ft_home": row["FTHG"], "ft_away": row["FTAG"],
                    "home_target": row["HST"], "away_target": row["AST"],
                }
            if row["date"] >= args.day or not all(
                (row.get(field) or "").isdigit()
                for field in ("ft_home", "ft_away", "home_target", "away_target")
            ):
                continue
            if not all(0 <= int(row[field]) <= 99 for field in ("home_target", "away_target")):
                continue
            rows.append(row)
    rows.sort(key=lambda row: (row["date"], row["time"]))
    identities = {(row["date"], row["home"], row["away"]) for row in rows}
    if len(identities) != len(rows):
        raise ValueError("Duplicate fixtures in the results source")
    return rows


rows = read_results(args.csv)
historical_seasons = [read_results(path) for path in args.historical]


def estimate(history, home, away, side):
    if len(history) < 30:
        return None
    metric = side + "_target"
    scored = lambda row: int(row[metric]) >= 4
    allowed = "away" if side == "home" else "home"
    attack_team, defense_team = (home, away) if side == "home" else (away, home)
    attack = [row for row in history if row[side] == attack_team][-5:]
    defense = [row for row in history if row[allowed] == defense_team][-5:]
    if min(len(attack), len(defense)) < 3:
        return None
    baseline = (sum(map(scored, history)) + 1) / (len(history) + 2)
    shrink = lambda group: (sum(map(scored, group)) + 8 * baseline) / (len(group) + 8)
    return {
        "baseline": baseline,
        "candidate": (shrink(attack) + shrink(defense)) / 2,
        "attack_observations": [int(row[metric]) for row in attack],
        "defense_observations": [int(row[metric]) for row in defense],
        "league_matches": len(history),
    }


def evaluate(side, seasons):
    pairs = []
    for season in seasons:
        for row in season:
            # Exclude the whole target day to avoid result-time assumptions.
            earlier = [past for past in season if past["date"] < row["date"]]
            pred = estimate(earlier, row["home"], row["away"], side)
            if pred:
                pairs.append((row["date"], pred, int(row[side + "_target"]) >= 4))

    def brier(model):
        return sum((pred[model] - hit) ** 2 for _, pred, hit in pairs) / len(pairs)

    def log_loss(model):
        return -sum(math.log(pred[model] if hit else 1 - pred[model]) for _, pred, hit in pairs) / len(pairs)

    if not pairs:
        return {"matches": 0}
    blocks = {}
    for day, pred, hit in pairs:
        delta = (pred["candidate"] - hit) ** 2 - (pred["baseline"] - hit) ** 2
        blocks.setdefault(day, []).append(delta)
    rng = random.Random(42)
    samples = []
    days = list(blocks.values())
    for _ in range(4000):
        draw = [value for group in rng.choices(days, k=len(days)) for value in group]
        samples.append(sum(draw) / len(draw))
    samples.sort()
    return {
        "matches": len(pairs), "days": len(days), "hits": sum(hit for _, _, hit in pairs),
        "baseline_brier": brier("baseline"), "candidate_brier": brier("candidate"),
        "baseline_log_loss": log_loss("baseline"), "candidate_log_loss": log_loss("candidate"),
        "paired_brier_difference_95pct": [samples[100], samples[3899]],
    }


print(json.dumps({
    "source_sha256": hashlib.sha256(args.csv.read_bytes()).hexdigest(),
    "input_cutoff_exclusive": args.day,
    "target": {"home": args.home, "away": args.away, "market": "away shots on target >= 4"},
    "method": "Fixed 8-match league shrinkage and equal attack/defense weights. Earlier dates only. Bootstrap clusters by match day.",
    "target_estimate": estimate(rows, args.home, args.away, "away"),
    "home_replay": evaluate("home", [rows]),
    "away_replay": evaluate("away", [rows]),
    "historical_sources": [hashlib.sha256(path.read_bytes()).hexdigest() for path in args.historical],
    "historical_replay": {side: evaluate(side, historical_seasons) for side in ("home", "away")},
}, ensure_ascii=False, indent=2))
