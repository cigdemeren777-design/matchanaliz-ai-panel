// Usage: node scripts/evaluate-recommendations.mjs <football-data mirror> <output.json>
// Chronological analysis-only replay: no historical Iddaa odds are invented.
import {readFileSync,writeFileSync} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {build} from "esbuild";
import Papa from "papaparse";

export function binaryMetrics(rows) {
  if(!rows.length)return {n:0,hits:0,hitRate:null,brier:null,meanProbability:null,calibrationGap:null};
  let hits=0,brier=0,predicted=0;
  for(const {p,hit} of rows){
    if(!Number.isFinite(p)||p<0||p>1||typeof hit!=="boolean")throw new Error("Invalid probability or settlement");
    hits+=Number(hit);predicted+=p;brier+=(p-Number(hit))**2;
  }
  return {n:rows.length,hits,hitRate:hits/rows.length,brier:brier/rows.length,meanProbability:predicted/rows.length,
    calibrationGap:predicted/rows.length-hits/rows.length};
}

// Frozen v35 selector, before the new central-line and risk eligibility rules.
export function legacyFamily(id) {
  if(/^(home|draw|away|1x|x2|12)$/.test(id))return "Maç sonucu ve çifte şans";
  if(/^(over|under)-[0-8]\.5$/.test(id))return "Toplam gol";
  if(/^(btts|no-btts)$/.test(id))return "Karşılıklı gol";
  if(/^iy-(home|draw|away|1x|x2|12|btts|no-btts|(over|under)-[0-4]\.5)$/.test(id))return "İlk yarı";
  return null;
}

export function legacyTopThree(rows) {
  const seen=new Set();
  return [...rows].sort((a,b)=>b.p-a.p||a.market.localeCompare(b.market)).filter(row=>{
    const family=legacyFamily(row.market);if(!family||seen.has(family))return false;seen.add(family);return true;
  }).slice(0,3);
}

export async function evaluateRecommendations(directory,output) {
  const root=new URL("../",import.meta.url).pathname;
  const {outputFiles}=await build({stdin:{resolveDir:root,contents:`
    export * from "./app/analysis/model.ts";
    export * from "./app/analysis/fixtures.ts";
    export * from "./app/analysis/recommendations.ts";
    export {marketById} from "./app/analysis/score-markets.ts";
    export {priorAvailableAt} from "./app/analysis/ratings.ts";
  `},bundle:true,platform:"node",format:"esm",write:false});
  const engine=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
  const {calculateForecast,eventProbability,marketAvailable,markets,marketById,leagues,recommendations,matchRecommendations,recommendationShortlists,recommendationPolicy,priorAvailableAt}=engine;
  if(typeof recommendationShortlists!=="function"||!recommendationPolicy)throw new Error("Production recommendation policy is missing");
  const codes={E0:"ENG_1_premier-league",D1:"GER_1_bundesliga",I1:"ITA_1_serie-a",SP1:"ESP_1_la-liga",F1:"FRA_1_ligue-1",T1:"TUR_1_super-lig"};
  const sources=[];
  const integer=value=>typeof value==="string"&&/^\d{1,2}$/.test(value.trim())?Number(value):null;
  function read(season,code){
    const raw=readFileSync(resolve(directory,"data/fd",season,code+".csv"));
    sources.push({season,league:code,path:`data/fd/${season}/${code}.csv`,sha256:createHash("sha256").update(raw).digest("hex")});
    const rows=Papa.parse(raw.toString("utf8").replace(/^\uFEFF/,""),{header:true,skipEmptyLines:true}).data;
    const seen=new Set();
    return rows.flatMap((row,index)=>{
      const parts=row.Date?.split("/").map(Number);if(parts?.length!==3||!row.HomeTeam||!row.AwayTeam||row.HomeTeam===row.AwayTeam)return [];
      const [day,month,year]=parts,fullYear=year<100?2000+year:year,dateObject=new Date(Date.UTC(fullYear,month-1,day));
      if(dateObject.getUTCFullYear()!==fullYear||dateObject.getUTCMonth()!==month-1||dateObject.getUTCDate()!==day)return [];
      const date=dateObject.toISOString().slice(0,10),h=integer(row.FTHG),a=integer(row.FTAG);
      if(h===null||a===null||row.FTR!==(h>a?"H":h<a?"A":"D"))return [];
      const identity=[date,row.HomeTeam,row.AwayTeam].join("|");if(seen.has(identity))throw new Error("Duplicate historical match "+identity);seen.add(identity);
      const pair=(h,a)=>integer(row[h])!==null&&integer(row[a])!==null?[integer(row[h]),integer(row[a])]:undefined;
      return [{id:`${code}-${season}-${index}`,home:row.HomeTeam,away:row.AwayTeam,date,kickoff:date+"T12:00:00Z",score:[h,a],
        halfScore:pair("HTHG","HTAG"),shots:pair("HST","AST"),counts:Object.fromEntries([["home_corners","HC"],["away_corners","AC"],
          ["home_yellow","HY"],["away_yellow","AY"],["home_red","HR"],["away_red","AR"]].map(([key,column])=>[key,row[column]??""]))}];
    }).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  }
  function settled(fixture,selection){
    const rule=marketById.get(selection.market);if(!rule)return null;
    const score=rule.segment==="full"?fixture.score:rule.segment==="first"?fixture.halfScore:null;
    return score?{market:selection.market,p:selection.p,fixtureId:fixture.id,date:fixture.date,hit:rule.test(score)}:null;
  }
  function selectionSummary(rows){
    const distribution={};for(const row of rows)distribution[row.market]=(distribution[row.market]??0)+1;
    return {...binaryMetrics(rows),markets:distribution,
      under:binaryMetrics(rows.filter(row=>/^under-/.test(row.market))),
      over:binaryMetrics(rows.filter(row=>/^over-/.test(row.market))),
      firstHalfUnder:binaryMetrics(rows.filter(row=>/^iy-under-/.test(row.market))),
      firstHalfOver:binaryMetrics(rows.filter(row=>/^iy-over-/.test(row.market)))};
  }
  async function run(season){
    const oldTop=[],newTop=[],oldUnder=[],oldOver=[],newUnder=[],newOver=[],fixedUnder=[],fixedOver=[];
    const examples=[];let eligible=0,sourceMatches=0,noModel=0,newAbstentions=0;
    const byLeague={},ratingPathCounts={priorBacked:0,seasonOnly:0,venuePoisson:0};
    for(const [code,slug] of Object.entries(codes)){
      const rows=read(season,code),league=leagues.find(row=>row.slug===slug);if(!league)throw new Error("Unknown historical league");
      let leagueEligible=0;sourceMatches+=rows.length;
      for(const fixture of rows){
        const history=rows.filter(row=>row.date<fixture.date);
        if(history.some(row=>row.date>=fixture.date||row.id===fixture.id))throw new Error("Future result leak");
        // Strip the target's score, half score, shots and counts before any model
        // or evidence helper can inspect it. Source kickoff zones are unknown.
        const target={id:fixture.id,home:fixture.home,away:fixture.away,kickoff:fixture.kickoff,score:null};
        const candidate={fixture:target,feed:{league,season:2000+Number(season.slice(0,2)),fixtures:[...history,target],
          source:{name:"Football-Data mirror",url:"https://www.football-data.co.uk/"},fetchedAt:fixture.kickoff}};
        const now=Date.parse(fixture.kickoff)-1,f=calculateForecast(candidate,now).forecast;
        if(!f){noModel++;continue;}eligible++;leagueEligible++;
        ratingPathCounts[f.ratingBasis==="history"?"priorBacked":f.ratingBasis==="season"?"seasonOnly":"venuePoisson"]++;
        const oldRows=markets.flatMap(({id:market})=>{
          if(!legacyFamily(market)||!marketAvailable(f,market))return [];
          const p=eventProbability(f,[market]);return Number.isFinite(p)&&p>0&&p<1?[{market,p}]:[];
        }).sort((a,b)=>b.p-a.p||a.market.localeCompare(b.market));
        // Restrict both ranked lists to the same score-market universe. The
        // production pool can also contain corners, whose settlement is outside
        // this goal replay and must not silently displace a settled score pick.
        const newRows=recommendations(f,null,now).filter(row=>legacyFamily(row.market)!==null),newAlternatives=matchRecommendations(newRows),oldAlternatives=legacyTopThree(oldRows);
        if(!newAlternatives.length)newAbstentions++;
        const append=(target,list)=>{for(const row of list){const actual=settled(fixture,row);if(actual)target.push(actual);}};
        append(oldTop,oldAlternatives);append(newTop,newAlternatives);
        append(oldUnder,oldRows.filter(row=>/^under-/.test(row.market)).slice(0,1));
        append(oldOver,oldRows.filter(row=>/^over-/.test(row.market)).slice(0,1));
        const shortlist=recommendationShortlists(newRows);
        append(newUnder,shortlist.under);append(newOver,shortlist.over);
        append(fixedUnder,oldRows.filter(row=>row.market==="under-2.5"));
        append(fixedOver,oldRows.filter(row=>row.market==="over-2.5"));
        if(examples.length<6&&oldAlternatives.some(row=>/^under-[4-8]\.5$/.test(row.market))&&newAlternatives.some(row=>/^over-/.test(row.market))){
          examples.push({league:code,date:fixture.date,home:fixture.home,away:fixture.away,
            old:oldAlternatives.map(({market,p})=>({market,p})),new:newAlternatives.map(({market,p})=>({market,p}))});
        }
      }
      byLeague[code]={sourceMatches:rows.length,eligibleMatches:leagueEligible};
      process.stderr.write(`${season} ${code} complete\n`);
    }
    return {sourceMatches,eligibleMatches:eligible,noModelMatches:noModel,newNoAlternativeMatches:newAbstentions,byLeague,ratingPathCounts,
      legacyTopThree:selectionSummary(oldTop),newTopThree:selectionSummary(newTop),
      legacyDirectionLeaders:{under:selectionSummary(oldUnder),over:selectionSummary(oldOver)},
      newCentralLineShortlists:{under:selectionSummary(newUnder),over:selectionSummary(newOver)},
      fixedEventsUnchangedModel:{under2_5:selectionSummary(fixedUnder),over2_5:selectionSummary(fixedOver)},examples};
  }
  const diagnostic=await run("2425"),holdout=await run("2526");
  const report={generatedAt:new Date().toISOString(),sourceRepository:"https://github.com/Char2mant/futbol-veri-aynasi",
    sourceCommit:execFileSync("git",["-C",directory,"rev-parse","HEAD"],{encoding:"utf8"}).trim(),sources,
    analysisOnly:true,excludedCouponFilters:["Current source minimum-selection constraint (MBC interpretation not officially confirmed)","Minimum five verified historical records per team","Complete-market model/reference disagreement threshold (20 percentage points)"],
    baselineSiteVersion:35,baselineCommit:"055a6d43cd463f87355e21c1d98f1362dccc5dcf",policy:recommendationPolicy,
    priorAvailableFrom:new Date(priorAvailableAt).toISOString(),
    diagnosticSeason:"2024/25",holdoutSeason:"2025/26",diagnostic,holdout,
    replayedMarkets:"Score-market subset only: legacy and new lists exclude corner/card/player markets before ranking.",
    protocol:"Same-season expanding history, every match on the prediction day excluded. Target score/half-score/shots/counts removed from all inputs. V35 comparator reproduces legacy p-only family ranking. New score-market alternatives and 2.5 goal shortlists use exact production selectors with no prices. Policy is fixed as a product eligibility rule; it is not fitted to either season. Base model probabilities are unchanged.",
    limitations:[
      "Historical Iddaa prices, market suspension and settlement availability are not supplied. Coupon profitability, 2.00 odds availability and current source connectivity are not evaluated.",
      "Old and new selected events/coverage differ. Their hit rates and Brier scores cannot alone demonstrate improved calibration or predictive accuracy on the same event.",
      "The fixed 2.5 event metrics document unchanged base probability quality. Central-line filtering changes the product selection, not the model's mathematical goal distribution.",
      "Multiple selections from the same historical match are correlated and are not independent sample matches.",
      "Only six domestic leagues are replayed. Missing early-season history yields abstentions; cup/international/player/card/corner markets are not validated by this goal replay.",
      "Actual source kickoff time zones are unknown; synthetic noon UTC is used and all same-date results are excluded conservatively."
      ,"Model-path counts are explicit: forecasts before priorAvailableFrom cannot validate the prior-backed production path. Product coupon filters (source MBC, current odds, minimum verified history) are not validated by this price-free analysis replay."
    ]};
  writeFileSync(output,JSON.stringify(report,null,2)+"\n");
  console.log(JSON.stringify({eligible:holdout.eligibleMatches,old:holdout.legacyTopThree,new:holdout.newTopThree,newDirections:holdout.newCentralLineShortlists},null,2));
  return report;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const [directory,output]=process.argv.slice(2);if(!directory||!output)throw new Error("Supply a data checkout and output report path");
  await evaluateRecommendations(directory,output);
}
