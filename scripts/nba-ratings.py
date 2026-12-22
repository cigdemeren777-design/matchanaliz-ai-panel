"""Build Monday pregame snapshots from normalized ESPN finals (scripts/nba-rest.py)."""
import json,datetime as dt,sys
import numpy as np
def read(y):
    games=json.load(open(f'/tmp/nba{y}.json'))
    return [(dt.datetime.fromisoformat(g['tipoff'].replace('Z','+00:00')).timestamp()+86400,
             int(g['home']['id']),int(g['away']['id']),g['score'][0]-g['score'][1]-2)
            for g in games if not g['neutral']]
def ratings(rows,prior):
    x=np.zeros((len(rows),31))
    for i,(_,h,a,_) in enumerate(rows):
        x[i,h]=1
        x[i,a]=-1
    return np.linalg.solve(x.T@x+10*np.eye(31),x.T@np.clip([g[-1] for g in rows],-22,22)+10*prior)
out={}
for year in map(int,sys.argv[1:]):
    prev=read(year-1)
    assert len(prev)>=1200
    prior=ratings(prev,np.zeros(31))*.55
    games=read(year)
    week=7*86400
    start=int(games[0][0]//week)*week-3*86400
    assert max(g[0] for g in prev)<start
    for t in range(start,int(games[-1][0])+1,week):
        out[str(t*1000)]=ratings([r for r in games if r[0]<=t],prior).round(3).tolist()
json.dump(out,open('app/basketball/ratings.json','w'),separators=(',',':'))
