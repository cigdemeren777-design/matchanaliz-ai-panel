"""Run from project root after downloading nba_schedule_YEAR.csv as /tmp/bYEAR."""
import csv,json,sys
# https://github.com/sportsdataverse/sportsdataverse-data/releases/download/espn_nba_schedules/nba_schedule_2024.csv
for y in sys.argv[1:]:
 games=[]
 for r in csv.DictReader(open('/tmp/b'+y)):
  if (r['season_type'],r['type_abbreviation'],r['status_type_name'],r['status_type_completed'])!=('2','STD','STATUS_FINAL','true'): continue
  games.append(dict(id=r['id'],tipoff=r['date'],home=dict(id=r['home_id']),away=dict(id=r['away_id']),score=[int(r['home_score']),int(r['away_score'])],neutral=r['neutral_site']=='true',regular=True,state='final'))
 assert len(games)==len(set(g['id'] for g in games)) and (y=='2027' or len(games)==1230)
 json.dump(sorted(games,key=lambda g:g['tipoff']),open('/tmp/nba'+y+'.json','w'))
