#!/usr/bin/env python3
"""Normalize bounded, provenance-labelled men's international normal-time history.

Usage: python3 scripts/build-national-history.py RAW_DIR [OUTPUT]
RAW_DIR contains results.csv, goalscorers.csv and sources.json, downloaded from
martj42/international_results. Output is deterministic for identical inputs.
No price, prediction, future fixture or user record enters this transformation.
"""
import argparse
import collections
import csv
import hashlib
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[1]
REPO = "https://github.com/martj42/international_results"
RESULTS_URL = "https://raw.githubusercontent.com/martj42/international_results/master/results.csv"
GROUP_SOURCE = "https://www.concacaf.com/competitions/nations-league/news/2026-27-concacaf-nations-league-september-october-schedule-confirmed"
GROUPS_SOURCE = "https://www.concacaf.com/competitions/nations-league/news/2026-27-concacaf-nations-league-groups-confirmed"
AS_OF = "2026-11-16T23:48:55Z"
# These dates are the entire source result cohort, not a selection by outcome.
GROUP_START, GROUP_END = "2026-09-01", "2026-10-31"
PRIMARY_FORM = {
    ("2026-09-26", "Canada", "Chile"): (1, 0, "https://canadasoccer.com/match/6620/"),
    ("2026-10-03", "Canada", "Peru"): (2, 0, "https://canadasoccer.com/match/6619/"),
    ("2026-10-06", "United States", "Canada"): (1, 0, "https://canadasoccer.com/match/6630/"),
}


def key(row):
    return row["date"], row["home_team"], row["away_team"]


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("raw_dir", type=pathlib.Path)
    parser.add_argument("output", type=pathlib.Path, nargs="?", default=ROOT / "app/data/national-history.json")
    args = parser.parse_args()
    raw_dir = args.raw_dir
    with (raw_dir / "results.csv").open(newline="", encoding="utf-8-sig") as f:
        results = [r for r in csv.DictReader(f) if "2018-01-01" <= r["date"] <= "2026-11-16"]
    with (raw_dir / "goalscorers.csv").open(newline="", encoding="utf-8-sig") as f:
        scorers = collections.defaultdict(list)
        for r in csv.DictReader(f):
            scorers[key(r)].append(r)
    # Fail rather than collapse two source fixtures silently.
    keys = [key(r) for r in results]
    assert len(keys) == len(set(keys)), "duplicate result identities"

    normal, reasons = {}, collections.Counter()
    for r in results:
        k = key(r)
        if not all(re.fullmatch(r"\d+", r[field] or "") for field in ("home_score", "away_score")):
            reasons["missing_final_score"] += 1
            continue
        final = (int(r["home_score"]), int(r["away_score"]))
        if any(score > 30 for score in final) or r["neutral"] not in ("TRUE", "FALSE"):
            reasons["invalid_score_or_venue"] += 1
            continue
        goals = scorers[k]
        teams = collections.Counter(goal["team"] for goal in goals)
        if set(teams) - {r["home_team"], r["away_team"]}:
            reasons["unknown_goal_team"] += 1
            continue
        if (teams[r["home_team"]], teams[r["away_team"]]) != final:
            reasons["incomplete_goal_coverage"] += 1
            continue
        # Dataset minutes use 45/90 for added-time goals, and 91..120 for ET.
        # Unknown minute is never interpreted as a first/second-half goal.
        if any(not re.fullmatch(r"\d+", goal["minute"] or "") or not 0 <= int(goal["minute"]) <= 125 for goal in goals):
            reasons["unknown_goal_minute"] += 1
            continue
        normal[k] = tuple(sum(goal["team"] == team and int(goal["minute"]) <= 90 for goal in goals)
                          for team in (r["home_team"], r["away_team"]))
        reasons["complete_goal_reconstruction" if goals else "explicit_zero_final"] += 1

    cohorts = collections.defaultdict(list)
    for r in results:
        cohorts[(r["tournament"], r["date"][:4])].append(r)
    # Requiring >=10 prevents an isolated tiny all-zero cohort masquerading as
    # broad training coverage. Every result in each admitted cohort must pass.
    complete = {cohort for cohort, rows in cohorts.items()
                if len(rows) >= 10 and all(key(r) in normal for r in rows)}
    stage_rows = [r for r in results if r["tournament"] == "CONCACAF Nations League"
                  and GROUP_START <= r["date"] <= GROUP_END]
    assert len(stage_rows) == 73, "review stage coverage before updating snapshot"
    stage_keys = {key(r) for r in stage_rows}
    records = []
    for r in results:
        k = key(r)
        cohort = (r["tournament"], r["date"][:4])
        stage = k in stage_keys
        primary = PRIMARY_FORM.get(k)
        if k not in normal and not stage and not primary:
            continue
        final = (int(r["home_score"]), int(r["away_score"]))
        if primary:
            assert final == primary[:2], f"primary source score conflict: {k}"
        score = normal[k] if k in normal else final
        if stage or primary:
            # A documented group stage or completed normal-time friendly is not
            # reconstructed by assuming missing goal events were zero.
            assert score == final, f"unexpected extra-time reconstruction: {k}"
        training = cohort in complete or stage
        identity = "|".join(k)
        method = "complete-goal-reconstruction" if k in normal and sum(final) else "explicit-zero-final"
        if stage:
            method = "documented-group-stage-normal-time"
        elif primary:
            method = "primary-federation-normal-time-report"
        records.append({
            "id": "national-" + hashlib.sha256(identity.encode()).hexdigest()[:20],
            "home": r["home_team"], "away": r["away_team"],
            "kickoff": r["date"] + "T00:00:00Z", "dateOnly": True,
            "score": list(score), "neutral": r["neutral"] == "TRUE",
            "regularTimeVerified": True, "nationalTrainingEligible": training,
            "sourceUrl": primary[2] if primary else RESULTS_URL,
            "division": r["tournament"], "verificationMethod": method,
            **({"normalTimeRuleSource": GROUP_SOURCE} if stage else {}),
        })
    # Recent first leg was outside CSV's Oct6 cutoff. Primary match timeline ends
    # in normal time (90+5); source gives 13 Nov21:00EST = 14 Nov02:00UTC.
    records.append({
        "id": "canada-soccer-6753", "home": "Guatemala", "away": "Canada",
        "kickoff": "2026-11-14T02:00:00Z", "dateOnly": False,
        "score": [2, 3], "neutral": False, "regularTimeVerified": True,
        "nationalTrainingEligible": False,
        "sourceUrl": "https://www.canadasoccer.com/match/6753/",
        "division": "CONCACAF Nations League",
        "verificationMethod": "primary-federation-normal-time-report",
    })
    records.sort(key=lambda r: (r["kickoff"], r["home"], r["away"], r["id"]))
    assert len({r["id"] for r in records}) == len(records)
    complete_report = [{"competition": name, "year": int(year), "sourceResults": len(cohorts[(name, year)]),
                        "normalTimeVerified": len(cohorts[(name, year)])}
                       for name, year in sorted(complete)]
    source_meta = json.loads((raw_dir / "sources.json").read_text())
    sources = [{k: v for k, v in source.items() if k != "path"} for source in source_meta]
    for item in sources:
        filename = item["url"].rsplit("/", 1)[1]
        assert item["sha256"] == sha(raw_dir / filename), f"source hash changed: {filename}"
    sources.extend([
        {"url": GROUP_SOURCE, "checkedOn": "2026-11-16", "scope": "74 scheduled September/October group-stage matches; group stage has no extra time. 73 source result rows included, missing scheduled result/status unresolved."},
        {"url": GROUPS_SOURCE, "checkedOn": "2026-11-16", "scope": "September/October group stage precedes November quarter-finals."},
        *[{"url": row[2], "checkedOn": "2026-11-16", "scope": "Federation completed match score and normal-time timeline; form only."} for row in PRIMARY_FORM.values()],
        {"url": "https://www.canadasoccer.com/match/6753/", "checkedOn": "2026-11-16", "scope": "Guatemala2-3Canada; kickoff13Nov21EST; completed90+5 timeline; form only."},
    ])
    data = {"asOf": AS_OF, "sources": sources, "coverage": {
        "menOnly": True, "resultSourceLatestDate": max(r["date"] for r in results),
        "oldestDate": "2018-01-01", "recordCount": len(records),
        "trainingEligibleCount": sum(r["nationalTrainingEligible"] for r in records),
        "completeCompetitionYearCohorts": complete_report,
        "additionalGroupStageCohort": {"competition": "CONCACAF Nations League", "from": GROUP_START, "through": GROUP_END,
            "sourceResults": len(stage_rows), "scheduledMatches": 74, "missingScheduledResultStatus": "unresolved",
            "selection": "all source result rows in this documented normal-time group-stage date scope, regardless of outcome"},
        "formOnlyCount": sum(not r["nationalTrainingEligible"] for r in records),
        "normalizationCounts": dict(reasons),
        "dateOnlyAvailabilityDelayHours": 48,
        "limitations": [
            "Secondary compiled scores and goal events are not independently verified for every historical match.",
            "Only complete source competition/year cohorts (>=10matches) or an entire documented normal-time stage source cohort train the model; this is not worldwide coverage.",
            "Individually reconstructed records in incomplete cohorts are form evidence only; their availability is sparse and is not a complete last-five guarantee for every team.",
            "One of74scheduled Sep/Oct2026CONCACAFgroup-stage results is absent from the source; its identity/status is unresolved and no result is invented.",
            "Raw final scores include extra time; normal90scores are derived from reconciled goal minutes. Added time is represented by45/90 in this source.",
            "Date-only rows use midnight placeholders and cannot enter model history until48hours later; no exact kickoff time is claimed.",
            "Canada recent friendly evidence is primary-confirmed, form-only; Nov13firstleg is a primary-confirmed form-only supplement outside the result CSV cutoff.",
            "Historical cohort inclusion is retrospective and creates a coverage limitation for chronological diagnostics; no calibration, odds or profit claim follows from this artifact."
        ]}, "records": records}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(json.dumps({"output": str(args.output), "records": len(records), "training": data["coverage"]["trainingEligibleCount"], "completeCohorts": len(complete), "stageSourceRows": len(stage_rows)}))
    for team in ("Canada", "Guatemala"):
        team_rows = [r for r in records if team in (r["home"], r["away"]) and r["kickoff"] >= "2022-11-17"]
        print(json.dumps({"team": team, "trainingFourYears": sum(r["nationalTrainingEligible"] for r in team_rows),
            "lastFive": [{"date": r["kickoff"], "home": r["home"], "away": r["away"], "score": r["score"], "training": r["nationalTrainingEligible"]} for r in team_rows[-5:][::-1]]}))


if __name__ == "__main__":
    main()
