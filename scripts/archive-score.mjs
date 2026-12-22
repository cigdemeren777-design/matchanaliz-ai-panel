// Input snapshot and naming are identical to replay-validation.mjs. Run once per league.
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {build} from "esbuild";
import Papa from "papaparse";
const {outputFiles}=await build({stdin:{contents:['fixtures','model','form-context'].map(x=>'export * from "./app/analysis/'+x+'.ts"').join(';'),resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const {leagues,calculateForecast,formContext,sameTeam}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const [dir,out,code]=process.argv.slice(2);
const codes={E0:'ENG_1',SP1:'ESP_1',T1:'TUR_1',N1:'NED_1',D1:'GER_1',I1:'ITA_1',F1:'FRA_1',P1:'POR_1',E1:'ENG_2',E2:'ENG_3',E3:'ENG_4',D2:'GER_2',SP2:'ESP_2',I2:'ITA_2',F2:'FRA_2',B1:'BEL_1',SC0:'SCO_1',G1:'GRE_1'};
const league=leagues.find(l=>l.slug.startsWith(codes[code]+'_'));
if(!league)throw Error(code);
const keys=['away-over-1.5','btts','iy-away','iy-draw','iy-home','over-2.5','home-over-1.5','iy-over-0.5','home','draw','away'];
const summary={league:league.slug,code,name:league.name,seasons:{}};
const seen=new Set();
let last=[];
for(let yr=15;yr<=26;yr++){
 const season=String(yr)+(yr+1);
 const raw=readFileSync(dir+'/'+season+code+'.csv','utf8');
 const rows=[];
 const batch=summary.seasons[season]={sha256:createHash('sha256').update(raw).digest('hex'),valid:0,excluded:0,tested:0,metrics:{}};
 for(const r of Papa.parse(raw,{header:true,skipEmptyLines:true}).data){
  const [d,m,y]=r.Date?.trim().split('/')??[];
  const year=y?.length===2?'20'+y:y;
  const date=year+'-'+m?.padStart(2,'0')+'-'+d?.padStart(2,'0');
  const home=r.HomeTeam?.trim(),away=r.AwayTeam?.trim();
  const values=[r.FTHG,r.FTAG,r.HTHG,r.HTAG];
  const [h,a,x,yh]=values.map(Number);
  const id=[code,date,home,away].join('|');
  if(!home||!away||home===away||seen.has(id)||!values.every(s=>/^\d+$/.test(s))||x>h||yh>a||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||![2000+yr,2001+yr].includes(+year)){batch.excluded++;continue;}
  seen.add(id);
  // Noon is just a sorting anchor. No score from the same date is available.
  rows.push({id,home,away,kickoff:date+'T12:00:00.000Z',score:[h,a],halfScore:[x,yh]});
 }
 batch.valid=rows.length;
 rows.sort((a,b)=>a.kickoff.localeCompare(b.kickoff));
 const all=last.concat(rows);
 last=rows;
 if(yr===15)continue;
 for(const r of rows){
   const fixture={...r,score:null,halfScore:undefined},now=Date.parse(r.kickoff)-3600000;
   const feed={league,season:2000+yr,fixtures:all.filter(x=>x.kickoff<r.kickoff),source:{name:'Football Data',url:'https://www.football-data.co.uk/'},fetchedAt:new Date(now).toISOString()};
   const {forecast:f}=calculateForecast({fixture,feed},now);
   if(!f)continue;
   // Non-1X2 markets only scan matches involving one of the two teams.
   const subset={...f,feed:{...feed,fixtures:feed.fixtures.filter(t=>[t.home,t.away].some(name=>sameTeam(name,r.home)||sameTeam(name,r.away)))}};
   const [h,a]=r.score,[x,y]=r.halfScore;
   const hits=[a>=2,h*a>0,x<y,x===y,x>y,h+a>=3,h>=2,x+y>=1,h>a,h===a,h<a];
   const results=keys.map((k,j)=>formContext(j>=2&&j<=4?f:subset,k,now));
   if(results.some(t=>!t||!Number.isFinite(t.candidate)||t.adjusted==null))continue;
   batch.tested++;
   results.forEach(({base,candidate},j)=>{
     const e=batch.metrics[keys[j]]??={b:[0,0],ll:[0,0],hit:0};
     const hit=Number(hits[j]);e.hit+=hit;
     [base,candidate].forEach((p,i)=>{e.b[i]+=(p-hit)**2;e.ll[i]-=Math.log(Math.max(1e-12,hit?p:1-p))});
   });
 }
 writeFileSync(out+'/'+code+'.json',JSON.stringify(summary));
 console.error(code,season,batch.valid,batch.tested);
}
