"""Run with the December 12 replay directory. Uses only earlier days of the same season."""
from pathlib import Path
import json,sys,collections,math
import numpy as np
from scipy.stats import skellam
base=Path(sys.argv[1])
windows=[5,10,20,0]
groups=collections.defaultdict(list)
for folder in (base,base/'holdout'):
    ref={r['id']:r for r in json.loads((folder/'actual-replay.json').read_text())}
    for r in json.loads((folder/'inputs.json').read_text()):
        if r['season'] in ['2324','2425','2526','2627'] and r['code']!='T2':
            groups[r['slug'],r['season']].append((r,ref.get(r['id'])))
samples=collections.defaultdict(list)
for (slug,season),rows in groups.items():
    past=collections.defaultdict(list)
    for r,m in sorted(rows,key=lambda z:z[0]['kickoff']):
        teams=[r['homeKey'],r['awayKey']]
        for k,field,line in [('goals','score',0),('half','halfScore',1),('cards','cards',5),('corners','corners',10),('homeShots','shots',4),('awayShots','shots',4)]:
            if not m or not r.get(field):continue
            side=0 if k=='homeShots' else 1 if k=='awayShots' else None
            if side!=None and (not m.get('shots') or not m['shots'][side]):continue
            if field in ('cards','corners') and not m.get(field):continue
            pairs=[]
            for i,name in enumerate(teams):
                x=[a.get(field) and a[field][::1 if role==i else -1] for a,role in past[name] if a['day']<r['day']]
                pairs.append(x)
            # Same eligible targets for all windows. No backfilling missing games.
            if season=='2627':
                # Check each shortlisted horizon on currently available fixtures.
                if any(len(x)<5 for x in pairs):continue
            elif any(len(x)<20 or not all(x) for x in pairs):continue
            obs=r[field]
            if k=='goals':y=int(obs[0]==obs[1])+2*int(obs[0]<obs[1]);b=m['g']
            elif k=='half':y=int(sum(obs)>0);b=m['half']
            elif side!=None:y=int(obs[side]>=line);b=m['shots'][side][3]
            else:y=int(sum(obs)>=line);b=m[field][2]
            estimates=[b]
            for w in windows:
                vals=pairs[0][-w:]+pairs[1][-w:]
                if not all(vals) or min(map(len,pairs))<w:
                    estimates.append(b);continue
                if k=='goals':
                    estimates.append([.9*b[i]+.1*sum(v[i] for v in vals)/len(vals) for i in (0,1)])
                else:
                    rate=sum((sum(v) if side==None else v[side])>=line for v in vals)/len(vals)
                    estimates.append(.9*b+.1*rate)
            samples[slug,k].append((season,y,estimates,r['model']['rho'],m['ms'],[all(x[-w:]) and len(x)>=w for w in windows for x in pairs]))
        for i,name in enumerate(teams):past[name].append((r,i))
policy={};report=[]
for (slug,k),rows in sorted(samples.items()):
    y=np.array([x[1] for x in rows])[:,None]
    pred=np.array([x[2] for x in rows])
    if k=='goals':
        h,a=pred[:,:,0],pred[:,:,1]
        adj=np.array([x[3]for x in rows])[:,None]*h*a*np.exp(-h-a)
        win=1-skellam.cdf(0,h,a)+adj;draw=skellam.pmf(0,h,a)-2*adj
        pred=np.stack([win,draw,1-win-draw],axis=2)
        assert np.max(abs(pred[:,0]-np.array([x[4] for x in rows])))<1e-5
        labels=np.eye(3)[y];loss=((pred-labels)**2).sum(2);hit=pred.argmax(2)==y
        ll=-np.log((pred*labels).sum(2))
    else:
        loss=(pred-y)**2;hit=(pred>=.5)==y;ll=-np.log(np.where(y,pred,1-pred))
    stats={}
    for season in ['2324','2425','2526']:
        mask=np.array([x[0]==season for x in rows])
        if not mask.any():continue
        stats[season]=dict(n=int(mask.sum()),brier=loss[mask].mean(0).tolist(),hit=hit[mask].mean(0).tolist(),logloss=ll[mask].mean(0).tolist())
    report.append(dict(slug=slug,market=k,stats=stats))
    if len(stats)<3 or min(s['n'] for s in stats.values())<90:continue
    idx=1+int(np.argmin(np.mean([s['brier'][1:] for s in list(stats.values())[:2]],axis=0)))
    if all(s['brier'][idx]<s['brier'][0]-.0002 and s['logloss'][idx]<s['logloss'][0] for s in stats.values()) and stats['2526']['hit'][idx]>=stats['2526']['hit'][0]:
        if windows[idx-1] in (5,10):
            active=np.array([r[0]=='2627' and all(r[5][2*(idx-1):2*idx]) for r in rows])
            stats['2627']=dict(n=int(active.sum()),delta=float(np.mean(loss[active,idx]-loss[active,0])) if active.any() else None)
            if active.sum()<30 or stats['2627']['delta']>=0:continue
        policy.setdefault(slug,{})[k]=windows[idx-1]
        s=stats['2526'];print(slug,k,windows[idx-1],s['n'],[round(s['brier'][j],5)for j in (0,idx)])
Path('/tmp/windows.json').write_text(json.dumps(policy,indent=2)+'\n')
Path('/tmp/window-report.json').write_text(json.dumps(dict(windows=['baseline',5,10,20,'season'],results=report)))
print(len(report))
