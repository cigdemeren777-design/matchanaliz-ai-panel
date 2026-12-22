// Input: football-data CSV files from kzlmry/futbol-veri-aynasi at
// d1381a335e42c8223cecae70898a18b47a630651 data/fd/{season}/{code}.csv
// Save as {season}{code}.csv. Only the first ten columns are read.
import {readFileSync} from "node:fs";
import {build} from "esbuild";
import Papa from "papaparse";
const {outputFiles}=await build({stdin:{contents:['fixtures','model','form-context','team-news'].map(x=>'export * from "./app/analysis/'+x+'.ts"').join(';'),resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const {leagues,calculateForecast,formContext}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const stats={},dir=process.argv[2];
const outcomes=['away-over-1.5','btts','iy-away','iy-draw','iy-home','over-2.5','home-over-1.5','iy-over-0.5','home','draw','away'];
const counts={};
const earlier=process.argv.includes('--earlier');
const pools={original:{E0:'ENG',SP1:'ESP',T1:'TUR',N1:'NED',D1:'GER'},external:{I1:'ITA',F1:'FRA',P1:'POR'}};
for(const [pool,codes] of Object.entries(pools)){
 counts[pool]={eligible:0,skipped:0};
 for(const [code,prefix] of Object.entries(codes)){
 const league=leagues.find(l=>l.slug.startsWith(prefix+'_1_'));
 const rows=[];
 for(const season of earlier?['2223','2324']:['2425','2526','2627']){
 const raw=readFileSync(dir+'/'+season+code+'.csv','utf8');
 for(const r of Papa.parse(raw,{header:true,skipEmptyLines:true}).data){
 if(![r.FTHG,r.FTAG,r.HTHG,r.HTAG].every(s=>/^\d+$/.test(s)))continue;
 const [d,m,y]=r.Date.split('/');
 const kickoff=new Date(y+'-'+m+'-'+d+'T'+r.Time+':00Z').toISOString();
 rows.push({id:code+rows.length,kickoff,home:r.HomeTeam,away:r.AwayTeam,score:[+r.FTHG,+r.FTAG],halfScore:[+r.HTHG,+r.HTAG],season});
 }}
 rows.sort((a,b)=>a.kickoff.localeCompare(b.kickoff));
 for(const r of rows){
 if(r.season===(earlier?'2223':'2425'))continue;
 const now=Date.parse(r.kickoff)-3600000,fixture={...r,score:null,halfScore:null};
 const feed={league,fixtures:rows.filter(x=>x.kickoff.slice(0,10)<r.kickoff.slice(0,10)),season:+r.kickoff.slice(0,4),source:{name:'Football Data',url:'https://www.football-data.co.uk/'},fetchedAt:new Date(now).toISOString()};
 const {forecast:f}=calculateForecast({fixture,feed},now);

 if(!f){counts[pool].skipped++;continue;}
 counts[pool].eligible++;
 const [h,a]=r.score,[x,y]=r.halfScore;
 const hits=[a>=2,h*a>0,x<y,x===y,x>y,h+a>=3,h>=2,x+y>=1,h>a,h===a,h<a];
 for(const [j,id] of outcomes.entries()){
   const result=formContext(f,id,now);
   if(result?.candidate==null||result.adjusted==null)continue;
   const hit=hits[j];
   for(const split of [pool,pool+r.season,code]){
     const group=stats[split]??={};
     const entry=group[id]??={n:0,b:[0,0,0],ll:[0,0,0],wins:0,days:{}};
     entry.n++;entry.wins+=Number(hit);
     const day=r.kickoff.slice(0,10);
     const block=entry.days[day]??={sum:0,n:0};
     block.n++;block.sum+=(result.candidate-hit)**2-(result.base-hit)**2;
     [result.base,result.adjusted,result.candidate].forEach((p,i)=>{
       entry.b[i]+=(p-hit)**2;entry.ll[i]-=Math.log(Math.max(1e-12,hit?p:1-p));
     });
   }
 }
 }
 console.error(code,counts[pool]);
 }
}
for(const group of Object.values(stats))for(const entry of Object.values(group)){
 const blocks=Object.values(entry.days),mean=(entry.b[2]-entry.b[0])/entry.n;
 const se=Math.sqrt(blocks.reduce((s,d)=>s+(d.sum-d.n*mean)**2,0)*blocks.length/(blocks.length-1))/entry.n;
 entry.interval=[mean-1.96*se,mean+1.96*se].map(v=>+v.toFixed(7));
 delete entry.days;
 for(const key of ['b','ll'])entry[key]=entry[key].map(v=>+(v/entry.n).toFixed(7));
}
console.log(JSON.stringify({counts,stats}));
