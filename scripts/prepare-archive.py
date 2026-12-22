"""Read local reduced CSV extracts. No player names or birth dates are retained."""
from pathlib import Path
import sys, gzip, json, csv, datetime, re
from collections import defaultdict
src=Path(sys.argv[1])
out=Path("archive")
out.mkdir(exist_ok=True)
def write(name,obj):
    (out/name).write_bytes(gzip.compress(json.dumps(obj,ensure_ascii=False,separators=(',',':')).encode(),mtime=0))
files={p.name:p.read_text(encoding="utf-8-sig") for p in sorted((src/'fd').glob('*.csv'))}
assert len(files)==216
write('scores.json.gz',files)
sheets=defaultdict(list)
for file in sorted(src.glob("teams*.raw")):
    for mid,tid,side,kind,pid in csv.reader(file.open()):
        if kind=='starting11' and pid.isdigit() and int(pid)>0:
            sheets[mid,tid,side].append(int(pid))
games=[]
seen=set()
for r in csv.DictReader((src/'matches1.raw').open()):
    mid=r['match_id']
    key=(r['season'],r['home_id'],r['away_id'])
    assert key not in seen
    seen.add(key)
    date=datetime.datetime.strptime(r['kickoff'].split(',')[0],'%a %d %b %Y').date().isoformat()
    home,away=[sheets[mid,r[side+'_id'],side] for side in ['home','away']]
    good=len(home)==len(away)==11 and len(set(home+away))==22
    games.append([date,r['season'],int(mid),r['home'],r['away'],int(r['home_score']),int(r['away_score']),home if good else [],away if good else []])
games.sort()
print(len(games),sum(bool(g[7]) for g in games))
write('starters.json.gz',games)
