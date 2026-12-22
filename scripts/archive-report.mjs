// node scripts/archive-report.mjs <league outputs directory> <lineup output path>
import {readFileSync,readdirSync,writeFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
const [, ,dir,linePath]=process.argv;
const source=JSON.parse(gunzipSync(readFileSync('archive/scores.json.gz')));
const squads=JSON.parse(readFileSync(linePath));
const leagues=readdirSync(dir).filter(p=>p.endsWith(".json")).sort().map(p=>JSON.parse(readFileSync(dir+"/"+p)));
assert.equal(new Set(leagues.map(x=>x.code)).size,18);
const keys=Object.keys(leagues[0].seasons['1617'].metrics);
assert.equal(keys.length,11);
let tested=0,valid=0,excluded=0,warmup=0;
for(const {code,seasons} of leagues){
 assert.equal(Object.keys(seasons).length,12);
 for(const [season,s] of Object.entries(seasons)){
   const raw=source[season+code+".csv"];
   assert.equal(s.sha256,createHash("sha256").update(raw).digest("hex"));
   delete s.sha256;
   valid+=s.valid;excluded+=s.excluded;tested+=s.tested;
   if(season==="1516"){warmup+=s.valid;continue;}
   assert(s.tested>0&&s.tested<=s.valid);
   s.sums=keys.map(k=>{
     const e=s.metrics[k],values=[...e.b,...e.ll,e.hit];
     assert(values.every(v=>Number.isFinite(v)&&v>=0));
     return values.map(v=>+v.toFixed(8));
   });
   delete s.metrics;
 }
 delete seasons['1516'];
}
assert(tested>=50000&&squads.tested>=5000);
const report={valid,excluded,tested,warmup,keys,leagues,squads};
writeFileSync("app/data/extended-replay.json",JSON.stringify(report));
console.log({valid,excluded,tested,warmup});
