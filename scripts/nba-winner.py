import json,datetime,sys
import numpy as np
from scipy.special import expit
from scipy.optimize import minimize
def sample(year):
 history={};base=[];params=json.load(open('app/basketball/validated-form-model.json'))
 X=[];Y=[]
 for g in json.load(open('/tmp/nba%d.json'%year)):
  if g['neutral']:continue
  time=datetime.datetime.fromisoformat(g['tipoff'].replace('Z','+00:00')).timestamp()/3600
  h,a=[history.setdefault(g[k]['id'],[]) for k in ('home','away')]
  m=g['score'][0]-g['score'][1]
  if min(len(h),len(a))>=5:
   def features(rows):
    def avg(n,cap):
     v=rows[-n:]
     return sum(max(-cap,min(cap,d))-2*s for _,d,s,*_ in v)/(len(v)+8)
    return np.array([avg(82,20),avg(20,20),avg(10,100),sum(np.sign(d) for _,d,s,*_ in rows)/(len(rows)+8),float(time-rows[-1][0]<=32)])
   f=[np.mean([r[3:] for r in rows[-10:]],axis=0) for rows in (h,a)]+[(np.sum([r[3:] for r in rows],axis=0)+1140)/(len(rows)+10) for rows in (h,a)]
   base.append(np.concatenate(f)@params["win_coef"]+params["win_intercept"])
   X.append([1,*(features(h)-features(a))]);Y.append(m>0)
  h.append((time,m,1,*g['score']));a.append((time,-m,-1,*g['score'][::-1]))
 return np.array(X),np.array(Y,dtype=float),np.array(base)
data=[sample(int(y)) for y in sys.argv[1:]]
for cols in [[0,1,2,5]]:
 x,y,_=[np.concatenate(p) for p in zip(*data[:2])]
 w=minimize(lambda w:np.logaddexp(0,(1-2*y)*(x[:,cols]@w)).sum()+2*w@w,np.zeros(len(cols))).x
 print(cols,w)
 for x,y,b in data[2:]:
  for weight in [0,.25]:
   p=expit(weight*(x[:,cols]@w)+(1-weight)*b)
   print(len(y),sum((p>=.5)==y),np.mean((p-y)**2),-np.mean(y*np.log(p)+(1-y)*np.log(1-p)))
