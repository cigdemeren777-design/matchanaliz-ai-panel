// Compare yesterday's available information with a separate counterfactual using actual starters.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {build} from 'esbuild';
const {outputFiles}=await build({stdin:{contents:['fixtures','model'].map(x=>'export * from "./app/analysis/'+x+'.ts"').join(';'),resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const {leagues,calculateForecast,goalForecast,eventProbability}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const league=leagues.find(l=>l.slug.startsWith('ENG_1_'));
const games=JSON.parse(gunzipSync(readFileSync('archive/starters.json.gz')));
const rows=games.map(([date,season,id,home,away,h,a])=>({id:String(id),season,home,away,kickoff:date+'T12:00:00.000Z',score:[h,a]}));
const report={total:rows.length,complete:0,tested:0,seasons:{}};
let year='',previous=[],current=[],recent=new Map();
for(const [i,r] of rows.entries()){
 if(year!==r.season){previous=current;current=[];recent=new Map();year=r.season;}
 const stats=report.seasons[year]??={total:0,complete:0,tested:0,b:[0,0,0],ll:[0,0,0],correct:[0,0,0]};
 stats.total++;
 const xi=games[i].slice(7);
 const teams=[r.home,r.away];
 const history=teams.map(team=>recent.get(team)??[]);
 if(xi[0].length===11){
   report.complete++;stats.complete++;
   if(history.every(ls=>ls.length>=2&&ls.every(g=>g.time<r.kickoff&&g.players.length===11))){
     const feed={league,fixtures:previous.concat(current.filter(x=>x.kickoff<r.kickoff)),season:Number(year.slice(0,4)),source:{name:"Premier League Data",url:"https://github.com/TimHoare/Premier_League_Data"},fetchedAt:r.kickoff};
     const {forecast:f}=calculateForecast({fixture:{...r,score:null},feed},Date.parse(r.kickoff)-3600000);
     if(f){
       const change=(a,b)=>a.filter(p=>!b.includes(p)).length*.005;
       const past=history.map(([a,b])=>change(a.players,b.players));
       const simulated=history.map(([a],j)=>change(a.players,xi[j]));
       const label=r.score[0]>r.score[1]?0:r.score[0]===r.score[1]?1:2;
       [[0,0],past,simulated].forEach(([h,a],k)=>{
         const model=k?{...f,...goalForecast(f.homeGoals*(1-h)*(1+a),f.awayGoals*(1-a)*(1+h),undefined,f.rho,f.halfShare)}:f;
         const p=['home','draw','away'].map(id=>eventProbability(model,[id]));
         if(Math.abs(p.reduce((x,y)=>x+y)-1)>1e-6)throw Error(r.id);
         stats.b[k]+=p.reduce((s,v,j)=>s+(v-Number(j===label))**2,0);
         stats.ll[k]-=Math.log(Math.max(1e-12,p[label]));
         stats.correct[k]+=Number(p.indexOf(Math.max(...p))===label);
       });
       stats.tested++;report.tested++;
     }
   }
 }
 teams.forEach((t,j)=>recent.set(t,[{time:r.kickoff,players:xi[j]},...history[j]].slice(0,2)));
 current.push(r);
}
console.log(JSON.stringify(report));
