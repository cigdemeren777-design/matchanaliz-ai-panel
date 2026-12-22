#!/usr/bin/env python3
"""Audit Euro 2024 first-half card counts, never substitute missing last-five games.

Usage: python scripts/audit-statsbomb-cards.py --cache-dir /absolute/cache --output /report.json
Uses StatsBomb Open Data (attribution: StatsBomb, https://github.com/statsbomb/open-data).
This is a small tournament replay, not evidence of general card calibration.
"""
import argparse
import concurrent.futures
import datetime as dt
import hashlib
import json
import math
from pathlib import Path
import subprocess
import urllib.request


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache-dir", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--ref", help="Pinned StatsBomb Open Data commit; defaults to current remote HEAD")
    args = parser.parse_args()
    ref = args.ref or subprocess.check_output(
        ["git", "ls-remote", "https://github.com/statsbomb/open-data.git", "HEAD"], text=True
    ).split()[0]
    if len(ref) != 40 or any(c not in "0123456789abcdef" for c in ref):
        raise ValueError("A full source commit SHA is required")
    cache = args.cache_dir / ref
    cache.mkdir(parents=True, exist_ok=True)

    def read(path):
        file = cache / path
        if not file.exists():
            url = f"https://raw.githubusercontent.com/statsbomb/open-data/{ref}/data/{path}"
            body = urllib.request.urlopen(url, timeout=30).read()
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(body)
        body = file.read_bytes()
        return json.loads(body), {"path": "data/" + path, "sha256": hashlib.sha256(body).hexdigest()}

    matches, list_source = read("matches/55/282.json")

    def audit(match):
        events, source = read(f"events/{match['match_id']}.json")
        ids = [event.get("id") for event in events]
        error = None
        if not ids or any(not isinstance(value, str) for value in ids) or len(set(ids)) != len(ids):
            error = "missing_or_duplicate_event_ids"
        periods = {event.get("period") for event in events if event.get("type", {}).get("name") == "Half End"}
        if not {1, 2}.issubset(periods):
            error = "incomplete_regular_time"
        home, away = match["home_team"], match["away_team"]
        teams = {home["home_team_id"], away["away_team_id"]}
        first = 0
        for event in events:
            cards = [event.get(key, {}).get("card") for key in ("foul_committed", "bad_behaviour")]
            cards = [card for card in cards if card is not None]
            if not cards:
                continue
            if len(cards) != 1 or cards[0].get("name") not in {"Yellow Card", "Red Card"}:
                error = "ambiguous_or_second_yellow_card"
                continue
            period = event.get("period")
            if period not in {1, 2, 3, 4} or event.get("team", {}).get("id") not in teams:
                error = "unknown_card_period_or_team"
            if period == 1:
                first += 1
        return {"id": str(match["match_id"]), "date": match["match_date"],
                "homeId": home["home_team_id"], "awayId": away["away_team_id"],
                "home": home["home_team_name"], "away": away["away_team_name"],
                "firstHalfCards": first if error is None else None, "missingReason": error, "source": source}

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        records = list(pool.map(audit, matches))
    records.sort(key=lambda row: (row["date"], row["id"]))
    predictions = []
    for target in records:
        histories = []
        for team in (target["homeId"], target["awayId"]):
            last = sorted((row for row in records if row["date"] < target["date"] and
                           team in (row["homeId"], row["awayId"])),
                          key=lambda row: (row["date"], row["id"]), reverse=True)[:5]
            histories.append(last)
        if target["firstHalfCards"] is None or any(len(rows) != 5 or any(
                row["firstHalfCards"] is None for row in rows) for rows in histories):
            continue
        # Exactly the production estimateCountTotals mean and 1.5 Poisson tail.
        rate = sum(sum(row["firstHalfCards"] for row in rows) / 5 for rows in histories) / 2
        upper = 1 - math.exp(-rate) * (1 + rate)
        observed = int(target["firstHalfCards"] >= 2)
        predictions.append({"id": target["id"], "home": target["home"], "away": target["away"],
                            "date": target["date"], "historyIds": [[row["id"] for row in rows] for rows in histories],
                            "lambda": rate, "over15": upper, "actualOver15": bool(observed),
                            "brier": (upper - observed) ** 2,
                            "logLoss": -math.log(max(1e-15, upper if observed else 1 - upper))})
    count = len(predictions)
    report = {"generatedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
              "attribution": "StatsBomb Open Data", "sourceRepository": "https://github.com/statsbomb/open-data",
              "sourceCommit": ref, "competition": "UEFA Euro 2024", "sources": [list_source] + [row["source"] for row in records],
              "matches": len(records), "verifiedFirstHalfCounts": sum(row["firstHalfCards"] is not None for row in records),
              "missingCounts": [{"id": row["id"], "reason": row["missingReason"]} for row in records if row["firstHalfCards"] is None],
              "eligiblePredictions": count,
              "metrics": {"brier": sum(row["brier"] for row in predictions) / count,
                          "logLoss": sum(row["logLoss"] for row in predictions) / count} if count else None,
              "predictions": predictions,
              "limitations": ["Single selected tournament; no parameter tuning or claim of general calibration.",
                              "Only earlier tournament dates count; pre-tournament histories are unavailable here.",
                              "Exact five games per team; no replacement for missing/ambiguous card records.",
                              "Second-yellow semantics treated as missing; extra-time cards excluded from first half.",
                              "Each reported yellow/red card counts once; not Iddaa settlement points."]}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    print(json.dumps({key: report[key] for key in ("sourceCommit", "matches", "verifiedFirstHalfCounts", "eligiblePredictions", "metrics")}))


if __name__ == "__main__":
    main()
