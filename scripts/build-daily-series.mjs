// Offline, reproducible freeze using downloaded public sources. Never overwrites an existing series.
// node scripts/build-daily-series.mjs <source-directory>
import {build} from "esbuild";
import {readFileSync,writeFileSync,existsSync,mkdtempSync,rmSync} from "node:fs";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {resolve,basename} from "node:path";
import {tmpdir} from "node:os";

const root=new URL("..",import.meta.url).pathname,dir=resolve(process.argv[2]??""),now=Date.now();
const output=resolve(root,"public/daily-series-20261116.json"),metadata=resolve(root,"app/data/daily-series-meta.json");
if(existsSync(output))throw new Error("Kilitli seri zaten var; mevcut tahminler yeniden yazılmaz.");
const {outputFiles}=await build({stdin:{resolveDir:root,contents:`
 export {parseOpenMatchday} from './app/analysis/feed-source';export {leagues,teamKey} from './app/analysis/fixtures';
 export {calculateForecast} from './app/analysis/model';export {baseMatches} from './app/data/records';
 export {recommendations,matchRecommendations} from './app/analysis/recommendations';
 export {selectDailySeries,seriesDay,fixtureDayKey} from './app/analysis/daily-series';
`},bundle:true,platform:"node",format:"esm",write:false});
const e=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const manifest=JSON.parse(readFileSync(resolve(dir,"manifest.json"),"utf8"));
const legacy=e.baseMatches.filter(m=>m.id.startsWith("TEST-"));
if(legacy.length!==500)throw new Error("Beklenen eski 500 kayıt bulunamadı.");
const old=new Set(legacy.flatMap(m=>[-1,0,1].map(offset=>e.fixtureDayKey(m.home,m.away,new Date(Date.parse(m.date)+offset*86_400_000).toISOString().slice(0,10)))));
const candidates=[],feeds=new Map();let excludedOverlap=0;
for(const source of manifest){
  if(!source.files.every(file=>file.path))continue;
  const league=e.leagues.find(l=>l.slug===source.slug);if(!league||league.cup)continue;
  const contents=source.files.map(file=>{
    const data=readFileSync(file.path);
    if(createHash("sha256").update(data).digest("hex")!==file.sha256||Date.parse(file.fetchedAt)>now)throw new Error("Kaynak özeti veya zamanı geçersiz.");
    return data.toString("utf8");
  });
  const fixtures=e.parseOpenMatchday(contents[0],contents[1],league,2026,now);
  const feed={league,season:2026,fixtures,source:{name:"open-matchday",url:source.files[0].url},fetchedAt:source.files[0].fetchedAt};
  feeds.set(league.id,{feed,files:source.files});
  for(const fixture of fixtures){
    const kickoff=Date.parse(fixture.kickoff);
    if(fixture.score||kickoff<=now+30*60_000||kickoff>now+45*86_400_000)continue;
    if(old.has(e.fixtureDayKey(fixture.home,fixture.away,e.seriesDay(kickoff)))){excludedOverlap++;continue;}
    const f=e.calculateForecast({fixture,feed},now).forecast;
    if(!f||f.homeForm.last.length<5||f.awayForm.last.length<5)continue;
    candidates.push({id:fixture.id,home:fixture.home,away:fixture.away,kickoff:fixture.kickoff,forecast:f,priority:Math.min(f.homeSample,f.awaySample)+Math.min(f.leagueSample,300)/1000});
  }
}
const chosen=e.selectDailySeries(candidates,500,now),history={},matches=[];
for(let index=0;index<chosen.length;index++){
  const f=chosen[index].forecast;
  const selections=e.matchRecommendations(e.recommendations(f,null,now).filter(row=>row.p>=.60)).map(row=>({market:row.market,label:row.market.startsWith("count:")?row.family:undefined,family:row.family,p:row.p,odd:null,reasons:row.reasons}));
  // Labels come from the same production market catalogue, not generated prose.
  if(!selections.length||selections.length>3)throw new Error("Her maç 1–3 uygun analiz alternatifi içermeli.");
  for(const team of [f.homeForm,f.awayForm])for(const row of team.last){
    if(Date.parse(row.kickoff)+7_200_000>now||!row.score)throw new Error("Geçmiş veri kesimi ihlali.");
    history[row.id]={id:row.id,kickoff:row.kickoff,home:row.home,away:row.away,score:row.score,halfScore:row.halfScore??null,shots:row.shots??null};
  }
  matches.push({id:"DAILY-"+String(index+1).padStart(4,"0"),fixtureId:f.fixture.id,leagueId:f.feed.league.id,league:f.feed.league.name,home:f.fixture.home,away:f.fixture.away,kickoff:f.fixture.kickoff,day:e.seriesDay(Date.parse(f.fixture.kickoff)),source:f.feed.source.url,model:f.basis==="claude"?"Takım gücü Dixon–Coles v29":"Poisson · lig ve saha v12",basis:f.ratingBasis??"poisson",leagueSample:f.leagueSample,homeSample:f.homeSample,awaySample:f.awaySample,expectedGoals:[f.homeGoals,f.awayGoals],history:[f.homeForm.last.map(x=>x.id),f.awayForm.last.map(x=>x.id)],selections});
}
const labelBundle=await build({stdin:{resolveDir:root,contents:`export {recommendationLabel} from './app/analysis/recommendations';`},bundle:true,platform:"node",format:"esm",write:false});
const {recommendationLabel}=await import("data:text/javascript;base64,"+Buffer.from(labelBundle.outputFiles[0].text).toString("base64"));
for(const row of matches)for(const choice of row.selections)choice.label=recommendationLabel(choice.market);
const files=["model.ts","ratings.ts","prior.json","score-markets.ts","recommendations.ts","recommendation-evidence.ts","recommendation-corners.ts","set-pieces.ts","fixtures.ts","feed-source.ts","daily-series.ts"];
const engineHash=createHash("sha256");for(const file of files)engineHash.update(file).update(readFileSync(resolve(root,"app/analysis",file)));
const used=new Set(matches.map(row=>row.leagueId));
const sources=[...feeds.entries()].filter(([id])=>used.has(id)).flatMap(([leagueId,value])=>value.files.map(file=>({leagueId,url:file.url,sha256:file.sha256,fetchedAt:file.fetchedAt})));
const days=[...new Set(matches.map(row=>row.day))].map(day=>({day,count:matches.filter(row=>row.day===day).length}));
const data={id:"DAILY-20261116",generatedAt:new Date(now).toISOString(),engineHash:engineHash.digest("hex"),sourceCommit:execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),count:matches.length,legacyCount:legacy.length,startDay:days[0].day,endDay:days.at(-1).day,days,matches,history,sources,limitations:[
 "İddaa kaynağına bu ortamdan erişilemedi; gerçek oran, MBS ve oynanabilirlik doğrulanmadı. Oranlar null bırakıldı.",
 "Kâr beklentisi yalnız girilen varsayımsal oran ve ham model olasılığına koşulludur; gerçekleşmiş kâr veya kanıtlanmış değer avantajı değildir.",
 "Seçimler alternatif analizlerdir. Aynı maçtan bağımsız bahisler gibi çarpılmaz ve birlikte oynama önerisi sayılmaz.",
 "Tahminler kayıt anındaki bilgilerle sabittir. Maça kadar kadro, form ve fikstür değişebilir; güncel analizin yerini almaz.",
 "Son beş maç, bağlı lig kaynağındaki tamamlanmış kayıtlardır; tüm turnuvaları kapsamaz. Sonuçlar henüz oluşmadı.",
 "17–18 Kasım için aynı koşulları sağlayan maç bulunmadı. Kesintisiz günlük seri 19 Kasım'da başlar.",
]};
if(matches.some(row=>Date.parse(row.kickoff)<=Date.now()))throw new Error("Üretim sırasında bir maç başladı; seri yazılmadı.");
const publicFiles=[...feeds.entries()].filter(([id])=>used.has(id)).flatMap(([leagueId,value])=>value.files.map(file=>({leagueId,url:file.url,sha256:file.sha256,fetchedAt:file.fetchedAt,file:basename(file.path)})));
const temporary=mkdtempSync(resolve(tmpdir(),"matchanaliz-series-"));
try{
  writeFileSync(resolve(temporary,"manifest.json"),JSON.stringify(publicFiles,null,2));
  execFileSync("tar",["-czf",resolve(root,"public/daily-series-sources-20261116.tar.gz"),"-C",dir,...publicFiles.map(file=>file.file),"-C",temporary,"manifest.json"]);
}finally{rmSync(temporary,{recursive:true,force:true});}
const raw=JSON.stringify(data);writeFileSync(output,raw+"\n");
const meta={id:data.id,path:"/daily-series-20261116.json",count:data.count,legacyCount:data.legacyCount,startDay:data.startDay,endDay:data.endDay,generatedAt:data.generatedAt,days:data.days,leagues:used.size,engineHash:data.engineHash,sha256:createHash("sha256").update(raw+"\n").digest("hex")};
writeFileSync(metadata,JSON.stringify(meta,null,2)+"\n");
console.log(JSON.stringify({...meta,available:candidates.length,excludedOverlap,selections:matches.reduce((n,row)=>n+row.selections.length,0),bytes:Buffer.byteLength(raw)}));
