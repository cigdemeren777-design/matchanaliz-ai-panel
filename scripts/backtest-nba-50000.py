import pandas as pd, numpy as np, json,glob
from collections import defaultdict,Counter
from sklearn.linear_model import Ridge,LogisticRegression
g=[]
o=pd.read_csv('history.csv'); modern=pd.read_csv('modern.csv',dtype={'GAME_ID':str})
for r in o[(o.lg_id=='NBA')&(o._iscopy==0)&(o.is_playoffs==0)&(o.year_id<2011)].itertuples():
 if r.game_location=='N':continue
 h,a,hp,ap=(r.team_id,r.opp_id,r.pts,r.opp_pts) if r.game_location=='H' else (r.opp_id,r.team_id,r.opp_pts,r.pts)
 g.append((r.year_id,pd.Timestamp(r.date_game).date().isoformat(),'538:'+r.game_id,h,a,hp,ap))
for k,v in modern.groupby('GAME_ID'):
 h=v[v.MATCHUP.str.contains(' vs. ',regex=False)].iloc[0];a=v[v.MATCHUP.str.contains(' @ ',regex=False)].iloc[0];s=int(h.SEASON_YEAR[:4])+1;date=h.GAME_DATE[:10]
 if '2020-07-30'<=date<='2020-10-15':continue
 g.append((s,date,'NBA:'+k,str(h.TEAM_ID),str(a.TEAM_ID),h.PTS,a.PTS))
ev={}; cnt=Counter()
for f in glob.glob('espn/*.json'):
 for e in json.load(open(f)):
  c=e['competitions'][0];s=e['season']['year'];k=e['id']
  if s not in (2025,2026) or c['status']['type']['name']!='STATUS_FINAL' or c['neutralSite'] or e['seasonType']['type']!=2:continue
  b={t['homeAway']:(t['team']['id'],int(t['score']['value'])) for t in c['competitors']};h,hp=b['home'];a,ap=b['away']
  row=(s,e['date'][:10],'ESPN:'+k,h,a,hp,ap)
  assert ev.setdefault(k,row)==row;cnt[k]+=1
g+= [v for k,v in ev.items() if cnt[k]==2]
assert len({r[2] for r in g})==len(g)
keys=Counter((r[0],r[1],*sorted((r[3],r[4]))) for r in g); g=[r for r in g if keys[(r[0],r[1],*sorted((r[3],r[4])))]==1]
hist=defaultdict(list); rows=[];shr=lambda x:(x.sum(0)+1140)/(len(x)+10)
for (s,date),group in pd.DataFrame(sorted(g),columns='s date gid h a hp ap'.split()).groupby(['s','date'],sort=True):
 for r in group.itertuples():
  h=np.array(hist[s,r.h]);a=np.array(hist[s,r.a])
  if min(len(h),len(a))<5:continue
  H=h[-10:];A=a[-10:]
  bh,ba=(H.sum(0)+456)/(len(H)+4),(A.sum(0)+456)/(len(A)+4)
  base=np.array([(bh[0]+ba[1])/2+1.25,(ba[0]+bh[1])/2-1.25])
  rows.append((s,date,r.gid,r.h,r.a,r.hp,r.ap,[*H.mean(0),*A.mean(0),*shr(h),*shr(a)],base))
 for r in group.itertuples():
  hist[s,r.h].append((r.hp,r.ap));hist[s,r.a].append((r.ap,r.hp))
y=np.array([[r[5],r[6]] for r in rows]); X=np.array([r[7] for r in rows]); S=np.array([r[0] for r in rows]); B=np.array([r[8] for r in rows]);res=[]
for s in sorted(set(S)):
 train=(S<s)&(S>=s-10);test=S==s
 if len(set(S[train]))<3:continue
 reg=Ridge(alpha=100).fit(X[train],y[train]); win=LogisticRegression(C=.1,max_iter=2000).fit(X[train],(y[train,0]>y[train,1]).astype(int))
 pred=reg.predict(X[test]);pr=win.predict_proba(X[test])[:,1]
 for j,i in enumerate(np.where(test)[0]):
  r=rows[i]; h,a=pred[j]; bh,ba=B[i]; total=bh+ba
  res.append((*r[:7],(total+h-a)/2,(total-h+a)/2,pr[j],bh,ba,1/(1+np.exp(-(bh-ba)/7.5)),int(min(S[train])),int(max(S[train])),int(train.sum())))
d=pd.DataFrame(res,columns='season date game_id home_id away_id actual_home actual_away pred_home pred_away prob_home baseline_home baseline_away baseline_prob train_from train_to train_count'.split())
assert len(d)>=50000 and d.game_id.nunique()==len(d)
d=d.tail(50000).copy();d.insert(0,'rank',range(1,50001));d.to_csv('nba_50000_walk_forward.csv',index=False)
def m(g):
 out={}
 for label,h,a,p in [('candidate','pred_home','pred_away','prob_home'),('baseline','baseline_home','baseline_away','baseline_prob')]:
  w=g.actual_home>g.actual_away; H=g[h]-g.actual_home; A=g[a]-g.actual_away
  out[label]={'hits':int(((g[p]>=.5)==w).sum()),'accuracy':float(((g[p]>=.5)==w).mean()),'brier':float(((g[p]-w)**2).mean()),'margin_mae':float(abs(H-A).mean()),'total_mae':float(abs(H+A).mean()),'home_mae':float(abs(H).mean()),'away_mae':float(abs(A).mean())}
 return {'n':len(g),'from':g.date.min(),'to':g.date.max(),**out}
res={'eligible':len(res),'sources':d.game_id.str.split(':').str[0].value_counts().to_dict(),'all':m(d)}
for lo,hi in [(1900,1979),(1980,1999),(2000,2010),(2011,2024),(2025,2026)]:
 sub=d[d.season.between(lo,hi)]
 if len(sub):res[str(lo)+'-'+str(hi)]=m(sub)
print(json.dumps(res,indent=2))
