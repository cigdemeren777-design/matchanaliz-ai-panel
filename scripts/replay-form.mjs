// Input: football-data CSV files from kzlmry/futbol-veri-aynasi at
// d1381a335e42c8223cecae70898a18b47a630651 data/fd/{season}/{code}.csv
// Save as {season}{code}.csv. Only the first ten columns are read.
import {readFileSync} from "node:fs";
import {build} from "esbuild";
import Papa from "papaparse";
const {outputFiles}=await build({stdin:{contents:['fixtures','model','form-context','team-news'].map(x=>'export * from "./app/analysis/'+x+'.ts"').join(';'),resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const {eventProbability,leagues,calculateForecast,formContext,squadScenario,publishedNews}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const stats={},actual=[],dir=process.argv[2];
let eligible=0,skips=0;
for(const [code,prefix] of Object.entries({E0:'ENG',SP1:'ESP',T1:'TUR',N1:'NED',D1:'GER'})){
 const league=leagues.find(l=>l.slug.startsWith(prefix+'_1_'));
 const rows=[];
 for(const season of ['2425','2526','2627']){
 const raw=readFileSync(dir+'/'+season+code+'.csv','utf8');
 for(const r of Papa.parse(raw,{header:true,skipEmptyLines:true}).data){
 if(![r.FTHG,r.FTAG,r.HTHG,r.HTAG].every(s=>/^\d+$/.test(s)))continue;
 const [d,m,y]=r.Date.split('/');
 const kickoff=new Date(y+'-'+m+'-'+d+'T'+r.Time+':00Z').toISOString();
 rows.push({id:code+rows.length,kickoff,home:r.HomeTeam,away:r.AwayTeam,score:[+r.FTHG,+r.FTAG],halfScore:[+r.HTHG,+r.HTAG],season});
 }}
 rows.sort((a,b)=>a.kickoff.localeCompare(b.kickoff));
 for(const r of rows){
 if(r.season==='2425')continue;
 const now=Date.parse(r.kickoff)-3600000,fixture={...r,score:null,halfScore:null};
 const feed={league,fixtures:rows.filter(x=>x.kickoff.slice(0,10)<r.kickoff.slice(0,10)),season:+r.kickoff.slice(0,4),source:{name:'Football Data',url:'https://www.football-data.co.uk/'},fetchedAt:new Date(now).toISOString()};
 const {forecast:f}=calculateForecast({fixture,feed},now);
 if(!f){skips++;continue;}
 eligible++;
 const [h,a]=r.score,[x,y]=r.halfScore;
 for(const [market,hit] of Object.entries({'away-over-1.5':a>=2,btts:h*a>0,'iy-away':x<y})){
 const result=formContext(f,market,now);
 if(result?.adjusted==null)continue;
 const {base,adjusted,pair}=result;
 for(const key of [r.season+' '+market,market,...(pair.n?['pair']:[])]){
 const s=stats[key]??={n:0,b:[0,0],ll:[0,0],correct:[0,0]};s.n++;
 [base,adjusted].forEach((p,i)=>{s.b[i]+=(p-hit)**2;s.ll[i]-=Math.log(hit?p:1-p);s.correct[i]+=Number((p>=.5)===hit)});
 }
 }
 const news=publishedNews(f);
 const at=Date.parse(r.kickoff)-30*60000;
 const before=squadScenario(f,news,at);
 // Ekonomim published 19:58, updated 20:01 TSİ before the 21:00 kickoff.
 const updated=news&&code==='T1'&&r.kickoff==='2026-11-08T18:00:00.000Z'?{...news,home:{...news.home,
 expected:news.home.lineup,lineup:{status:'confirmed',players:'Nübel, Murillo, Agbadou, Emirhan, Rıdvan, Ndidi, Orkun, Salih, İlhan, Trossard, Vlahovic'.split(', '),
 source:{name:'Ekonomim',date:'2026-11-08T20:01:00+03:00',url:'https://www.ekonomim.com/spor/besiktasin-genclerbirligi-maci-ilk-11i-belli-oldu-haberi-929954'}}}}:news;
 const squad=squadScenario(f,updated,at);
 if(squad)actual.push([r.id,r.home,r.away,squad.homeOut,squad.awayOut,squad.homeChanges,
 [f,before.forecast,squad.forecast].map(model=>['home','draw','away'].reduce((sum,key,i)=>sum+(eventProbability(model,[key])-Number(i===(h>a?0:h===a?1:2)))**2,0))]);
 }
 console.error(code,eligible,skips);
}
for(const s of Object.values(stats))for(const k of ['b','ll','correct'])s[k]=s[k].map(v=>+(v/s.n).toFixed(6));
console.log(JSON.stringify({eligible,skips,actual,stats},null,2));
