// Usage: node scripts/evaluate-card-comparison.mjs <football-data mirror> <output.json>
// Real 2025/26 chronological replay. No historical Iddaa prices are assumed.
import {readFileSync,writeFileSync} from "node:fs";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {build} from "esbuild";
import Papa from "papaparse";
const [directory,output]=process.argv.slice(2);
if(!directory||!output)throw new Error("Supply data checkout and output path");
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`export * from "./app/analysis/set-pieces.ts";export * from "./app/analysis/count-comparison.ts";`},bundle:true,platform:"node",format:"esm",write:false});
const {setPieceForecast,countComparison}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const sources=[],results=[];
const count=value=>/^\d{1,2}$/.test(value??"")?Number(value):null;
const mean=rows=>rows.reduce((a,b)=>a+b,0)/rows.length;
for(const code of ["E0","D1","I1","SP1","F1","T1"]){
 const path=resolve(directory,"data/fd/2526",code+".csv"),raw=readFileSync(path);
 sources.push({path:"data/fd/2526/"+code+".csv",sha256:createHash("sha256").update(raw).digest("hex")});
 const rows=Papa.parse(raw.toString("utf8"),{header:true,skipEmptyLines:true}).data.flatMap(row=>{
  const parts=row.Date?.split("/");if(parts?.length!==3)return [];
  const date=`${parts[2].length===2?"20"+parts[2]:parts[2]}-${parts[1]}-${parts[0]}`;
  const values=[row.HY,row.AY,row.HR,row.AR].map(count);if(values.some(n=>n===null)||!Number.isFinite(Date.parse(date)))return [];
  return [{date,time:row.Time??"",home:row.HomeTeam,away:row.AwayTeam,home_yellow:row.HY,away_yellow:row.AY,home_red:row.HR,away_red:row.AR}];
 }).sort((a,b)=>a.date.localeCompare(b.date));
 for(const row of rows){
  const automatic=setPieceForecast(rows,row.home,row.away,row.date+"T23:00:00Z");
  const comparison=countComparison("cards",automatic,undefined,Date.parse(row.date));if(!comparison)continue;
  const h=Number(row.home_yellow)+Number(row.home_red),a=Number(row.away_yellow)+Number(row.away_red),actual=h>a?0:h===a?1:2;
  const p=Object.values(comparison.probabilities),pick=p.indexOf(Math.max(...p));
  const past=rows.filter(x=>x.date<row.date),frequencies=[0,0,0];
  for(const x of past){const hx=Number(x.home_yellow)+Number(x.home_red),ax=Number(x.away_yellow)+Number(x.away_red);frequencies[hx>ax?0:hx===ax?1:2]++;}
  const baseline=frequencies.map(n=>n/past.length);
  const brier=values=>values.reduce((sum,n,i)=>sum+(n-Number(i===actual))**2,0);
  results.push({league:code,date:row.date,hit:pick===actual,brier:brier(p),baselineBrier:brier(baseline)});
 }
}
if(!results.length)throw new Error("No historical forecasts");
const report={generatedAt:new Date().toISOString(),source:"football-data.co.uk historical mirror",season:"2025/26",sources,n:results.length,
 accuracy:mean(results.map(row=>Number(row.hit))),brier:mean(results.map(row=>row.brier)),baselineBrier:mean(results.map(row=>row.baselineBrier)),
 limitations:["Kart adedi sarı=1, kırmızı=1; İddaa kart puanı değildir.","Her tahminde yalnız önceki tarihler kullanıldı; eş tarihli sonuçlar dışlandı.","Bu değerlendirme ilk yarı korneri, kupon kârlılığı veya günlük İddaa oranlarını doğrulamaz.","Modelin takım kart dağılımlarının bağımsızlığı varsayımı korunmuştur."]};
writeFileSync(output,JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify({n:report.n,accuracy:report.accuracy,brier:report.brier,baselineBrier:report.baselineBrier}));
