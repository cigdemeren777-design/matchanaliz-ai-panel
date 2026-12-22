#!/bin/bash
# Run from the project root after installing dependencies.
set -eu
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/scores" "$work/league"
python3 - "$work/scores" <<'PY'
import json,gzip,sys,pathlib,re
for name,data in json.load(gzip.open('archive/scores.json.gz')).items():
    assert re.fullmatch(r'\d{4}[A-Z]+\d.csv',name)
    (pathlib.Path(sys.argv[1])/name).write_bytes(data.encode())
PY
echo 'E0 E1 E2 E3 D1 D2 F1 SP1 SP2 N1 T1 I1 I2 F2 P1 B1 SC0 G1' | xargs -P4 -n1 node scripts/archive-score.mjs "$work/scores" "$work/league"
node scripts/archive-lineups.mjs > "$work/xi.json"
node scripts/archive-report.mjs "$work/league" "$work/xi.json"
