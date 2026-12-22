"""NBA regular season, all scores including OT; no prices, lines or postgame input.
Sources: https://github.com/NocturneBear/NBA-Data-2010-2024 and https://github.com/fivethirtyeight/data/tree/master/nba-elo
Run: python scripts/train-nba-form.py  (place regular_season_totals_2010_2024.csv as modern.csv, nbaallelo.csv as history.csv alongside).
"""
import pandas as pd,numpy as np,json,hashlib
from collections import defaultdict
from sklearn.linear_model import Ridge,LogisticRegression
from scipy.special import expit
from sklearn.metrics import brier_score_loss,log_loss
d=pd.read_csv('modern.csv',dtype={'GAME_ID':str}); o=pd.read_csv('history.csv')
o=o[(o.lg_id=='NBA')&(o.game_location=='H')&(o.is_playoffs==0)]
alias={'NJN':'BKN','BRK':'BKN','NOH':'NOP','CHO':'CHA','PHO':'PHX'};norm=lambda x:alias.get(x,x)
known={(str(pd.Timestamp(r.date_game).date()),norm(r.team_id),norm(r.opp_id)):(r.pts,r.opp_pts) for r in o.itertuples() if r.year_id>=2011}
games=[]; matched=conflicts=0
for gid,g in d.groupby('GAME_ID'):
 assert len(g)==2 and g.TEAM_ID.nunique()==2 and g.GAME_DATE.nunique()==1
 h=g[g.MATCHUP.str.contains(' vs. ',regex=False)].iloc[0];a=g[g.MATCHUP.str.contains(' @ ',regex=False)].iloc[0]
 assert h.PTS!=a.PTS and h.PLUS_MINUS==h.PTS-a.PTS and a.PLUS_MINUS==-h.PLUS_MINUS
 date=h.GAME_DATE[:10];key=(date,norm(h.TEAM_ABBREVIATION),norm(a.TEAM_ABBREVIATION))
 if key in known:
  matched+=1; conflicts+=known[key]!=(h.PTS,a.PTS)
 games.append((date,gid,int(h.SEASON_YEAR[:4]),int(h.TEAM_ID),int(a.TEAM_ID),int(h.PTS),int(a.PTS)))
assert conflicts==0
hist=defaultdict(list); league=[]; rows=[]; previous_date=None
for date,gid,s,h,a,hp,ap in sorted(games):
 if date>='2020-07-30' and date<='2020-10-15':continue # NBA bubble, home designation nominal
 if date!=previous_date:
  L0=np.mean(league[-300:]) if league else 100.; previous_date=date
 hs=hist[s,h];as_=hist[s,a]; hh=np.array(hs[-10:]);aa=np.array(as_[-10:])
 if min(len(hh),len(aa))>=5:
  n,m=len(hh),len(aa);shr=lambda arr:(np.sum(arr,axis=0)+456)/(len(arr)+4)
  H,A=shr(hh),shr(aa);bh=(H[0]+A[1])/2+1.25;ba=(A[0]+H[1])/2-1.25
  L=L0;stats=lambda lst:(np.array(lst).sum(axis=0)+10*114)/(len(lst)+10)
  hs_,as2=stats(hs),stats(as_)
  X=[*hh.mean(axis=0),*aa.mean(axis=0),*hs_,*as2]
  rows.append((date,gid,s,X,[hp,ap],[bh,ba],L))
 hs.append([hp,ap]);as_.append([ap,hp]);league.append((hp+ap)/2)
X=np.array([r[3] for r in rows]);Y=np.array([r[4] for r in rows]);B=np.array([r[5] for r in rows]);S=np.array([r[2] for r in rows]);L=np.array([r[6] for r in rows])
train=S<2021;cal=S==2021;test=S>=2022
reg=Ridge(alpha=100).fit(X[train],Y[train]);lr=LogisticRegression(C=0.1,max_iter=2000).fit(X[train],(Y[train,0]>Y[train,1]).astype(int))
P=reg.predict(X);win=lr.predict_proba(X)[:,1];N=np.stack([L+1.25,L-1.25],axis=1)
out={'source_sha256':hashlib.sha256(open('modern.csv','rb').read()).hexdigest(),'verified_against_538':matched,'conflicts':conflicts,'counts':[int(i.sum()) for i in [train,cal,test]],'first_last_test':[rows[i][0] for i in [np.flatnonzero(test)[0],np.flatnonzero(test)[-1]]],'features':['home_10_scored','home_10_allowed','away_10_scored','away_10_allowed','home_season_scored','home_season_allowed','away_season_scored','away_season_allowed'],'point_coef':reg.coef_.tolist(),'point_intercept':reg.intercept_.tolist(),'win_coef':lr.coef_[0].tolist(),'win_intercept':float(lr.intercept_[0]),'test':{}}
for label,pr,p in [('candidate',P,win),('panel',B,expit((B[:,0]-B[:,1])/7.5)),('home_prior',N,np.full(len(Y),(Y[train,0]>Y[train,1]).mean()))]:
 u=Y[test];v=pr[test];w=(u[:,0]>u[:,1]);mae=lambda x:np.abs(x).mean();t={'home_mae':mae(u[:,0]-v[:,0]),'away_mae':mae(u[:,1]-v[:,1]),'total_mae':mae(u.sum(1)-v.sum(1)),'margin_mae':mae((u[:,0]-u[:,1])-(v[:,0]-v[:,1])),'win_brier':brier_score_loss(w,p[test]),'win_accuracy':np.mean((p[test]>=.5)==w),'win_logloss':log_loss(w,p[test])}
 for typ,transform,cuts in [('total',lambda x:x.sum(1),[210.5,220.5,230.5]),('margin',lambda x:x[:,0]-x[:,1],[5.5])]:
  residual=np.sort(transform(Y[cal])-transform(pr[cal]))
  out[label+'_'+typ+'_residuals']=residual.tolist()
  for cut in cuts:
   prob=1-np.searchsorted(residual,cut-transform(v),side='right')/len(residual)
   t[f'{typ}_gt_{cut}_brier']=brier_score_loss(transform(u)>cut,prob)
 out['test'][label]=t
pd.DataFrame([{'date':r[0],'game_id':r[1],'home_points':r[4][0],'away_points':r[4][1],'project_home':P[i,0],'project_away':P[i,1],'home_probability':win[i],'baseline_home':B[i,0],'baseline_away':B[i,1]} for i,r in enumerate(rows) if test[i]]).to_csv('local_test_games.csv',index=False)
json.dump(out,open('local_model.json','w')); print(json.dumps({k:out[k] for k in ['counts','verified_against_538','conflicts','first_last_test','test']},indent=2))
