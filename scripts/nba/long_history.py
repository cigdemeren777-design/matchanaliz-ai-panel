"""Link ESPN regular-season finals to archived results. Exclude ambiguous matches."""

import csv, json, sys
from pathlib import Path
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from collections import defaultdict, Counter

root = Path(sys.argv[1])


def rows(file):
    with (root / file).open() as f:
        yield from csv.DictReader(f)


names = "ATL BOS NOH CHI CLE DAL DEN DET GSW HOU IND LAC LAL MIA MIL MIN NJN NYK ORL PHI PHO POR SAC SAS SEA UTA WAS TOR MEM CHA".split()
ids = {name: str(i + 1) for i, name in enumerate(names)}
for i, variants in [
    (3, "CHH NOK NOP"),
    (17, "BRK BKN"),
    (21, "PHX"),
    (25, "OKC"),
    (27, "WSB"),
    (29, "VAN"),
    (30, "CHO"),
]:
    for v in variants.split():
        ids[v] = str(i)
ref = defaultdict(list)
for r in rows("elo.csv"):
    if (
        r["lg_id"] != "NBA"
        or not 1994 <= int(r["year_id"]) <= 2015
        or r["game_location"] != "H"
        or r["is_playoffs"] != "0"
    ):
        continue
    ref[
        datetime.strptime(r["date_game"], "%m/%d/%Y").date(),
        ids[r["team_id"]],
        ids[r["opp_id"]],
    ].append((int(r["pts"]), int(r["opp_pts"]), r["game_id"]))
modern = defaultdict(dict)
for r in rows("modern.csv"):
    if int(r["SEASON_YEAR"][:4]) < 2015:
        continue
    dest = modern[r["GAME_ID"]]
    home = " vs. " in r["MATCHUP"]
    assert home not in dest
    dest[home] = (r["GAME_DATE"][:10], ids[r["TEAM_ABBREVIATION"]], int(r["PTS"]))
for key, m in modern.items():
    (day, h, hp), (day2, a, ap) = m[True], m[False]
    assert day == day2
    ref[datetime.fromisoformat(day).date(), h, a].append((hp, ap, key))
seen = set()
used = set()
checked = []
fail = []
for year in range(1994, 2028):
    box = defaultdict(list)
    if year >= 2025:
        for r in rows(f"team{year}"):
            box[r["game_id"]].append(
                (r["team_home_away"], r["team_id"], int(r["team_score"]))
            )
    games = []
    for r in rows(f"schedule{year}"):
        if (
            r["season_type"],
            r["type_abbreviation"],
            r["status_type_name"],
            r["status_type_completed"],
            r["neutral_site"],
        ) != ("2", "STD", "STATUS_FINAL", "true", "false"):
            continue
        h, a = r["home_id"], r["away_id"]
        gid = r["id"]
        if not all(1 <= int(v) <= 30 for v in (h, a)) or h == a:
            continue
        ts = datetime.fromisoformat(r["date"].replace("Z", "+00:00"))
        day = ts.astimezone(ZoneInfo("America/New_York")).date()
        hp, ap = int(r["home_score"]), int(r["away_score"])
        if year == 2020 and str(day) >= "2020-07-30":
            continue
        if min(hp, ap) <= 0 or hp == ap or r["time_valid"] != "true":
            fail.append([year, gid, "score/time"])
            continue
        if year < 2025:
            possibles = ref[day, h, a] or [
                v for delta in [-1, 1] for v in ref[day + timedelta(days=delta), h, a]
            ]
            if len(possibles) != 1 or possibles[0][:2] != (hp, ap):
                fail.append([year, gid, "reference"])
                continue
            rid = possibles[0][2]
            source = "538" if year <= 2015 else "NBA"
        else:
            if sorted(box[gid]) != [("away", a, ap), ("home", h, hp)]:
                fail.append([year, gid, "box"])
                continue
            rid = gid
            source = "ESPN-box"
        assert gid not in seen and (source, rid) not in used
        seen.add(gid)
        used.add((source, rid))
        games.append(
            dict(
                id=gid,
                tipoff=r["date"],
                home=dict(id=h),
                away=dict(id=a),
                score=[hp, ap],
                neutral=False,
                regular=True,
                state="final",
            )
        )
        checked.append(
            [gid, source, rid, r["home_display_name"], r["away_display_name"], hp, ap]
        )
    games.sort(key=lambda g: g["tipoff"])
    json.dump(games, (root / f"nba{year}.json").open("w"))
print(len(seen), Counter((r[0], r[2]) for r in fail))
with (root / "checked.csv").open("w") as f:
    csv.writer(f).writerows(
        [
            [
                "id",
                "source",
                "source_id",
                "home_name",
                "away_name",
                "home_score",
                "away_score",
            ],
            *checked,
        ]
    )
with (root / "excluded.csv").open("w") as f:
    csv.writer(f).writerows(fail)
