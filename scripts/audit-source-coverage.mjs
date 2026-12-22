import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";

const [directory,asOf,from,to,through]=process.argv.slice(2);
if(!directory||!Number.isFinite(Date.parse(asOf))||![from,to,through].every(day=>/^\d{4}-\d{2}-\d{2}$/.test(day??""))) {
  throw Error("Usage: node scripts/audit-source-coverage.mjs CSV_DIR AS_OF START_DATE LAST_PLAYED_DATE LAST_FIXTURE_DATE");
}
const root=fileURLToPath(new URL("..",import.meta.url));
const {outputFiles}=await build({stdin:{resolveDir:root,contents:`
  export {attachMatchDetails} from './app/analysis/matched-history';
  export {readFirstLeagueSchedule} from './lib/tff-first-league';
  export {accuracyDay} from './app/analysis/accuracy';
  export {dailyEvidence} from './app/analysis/daily-outcome';
  export {leagues,sameTeam,searchFixtures} from './app/analysis/fixtures';
  export {parseOpenMatchday} from './app/analysis/feed-source';
  export {readCountPair,readFirstHalfCorners} from './app/analysis/count-source-fields';
  export {calculateForecast} from './app/analysis/model';
  export {applyOfficialScoreEvidence} from './lib/official-score-evidence';
  export {countHistorySample,minimumCountMatches} from "./app/analysis/count-history";
  export {leagueCountForecast,leagueCountHistory} from './app/analysis/league-count-history';
  export {teamShotForecast,teamShotSideValidated} from './app/analysis/team-shot-model';
  export {corroboratedResultClock} from './app/analysis/measured-xg';`,loader:"js"},
  bundle:true,platform:"node",format:"esm",write:false});
const api=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const downloads=JSON.parse(readFileSync(join(directory,"downloads.json"),"utf8"));
const read=record=>{
  const data=readFileSync(join(directory,record.file));
  if(createHash("sha256").update(data).digest("hex")!==record.sha256)throw Error(`Source changed: ${record.file}`);
  return data.toString("utf8");
};
const now=Date.parse(asOf),start=api.accuracyDay(now);
const totals={played:0,half:0,corners:0,halfCorners:0,cards:0,halfCards:0,shots:0};
const upcoming={halfCards:0,halfCardsPartial:0,advancedGoals:0,advancedCards:0,advancedCorners:0,advancedShots:0,publishedShots:0,fixtures:0,searchable:0,dateOnly:0,forecast:0,half:0,corners:0,halfCorners:0,cards:0,shots:0};
const rows=[],missing=[],unavailableForecasts=[],unavailableSearch=[];
const byLeague=new Map();
for(const result of downloads.filter(row=>row.group==="open-matchday"&&!row.file.endsWith("-fixtures.csv"))){
  const slug=result.file.slice(0,-4);
  if(slug==="TUR_2_first-league"&&downloads.some(item=>item.file==="TUR_2_1-lig.csv"&&item.sha256))continue;
  const league=api.leagues.find(row=>row.slug===(slug==="TUR_2_1-lig"?"TUR_2_first-league":slug));
  if(!league)continue;
  const schedule=downloads.find(row=>row.file===slug+"-fixtures.csv");
  if(!result.sha256||!schedule?.sha256){missing.push({league:league.name,results:result.url,fixtures:schedule?.url});continue;}
  const season=2026;
  const source={name:"open-matchday",url:result.url};
  const fixtures=api.parseOpenMatchday(read(schedule),read(result),league,season,now);
  const archive={league,season,fixtures,source};
  const feed=slug==="TUR_2_1-lig"
    ?await api.readFirstLeagueSchedule(league,season,async url=>String(url).endsWith("fixtures_2627.csv")?
      new Response(read(schedule)):new Response("",{status:503}),now)
    :api.attachMatchDetails(api.applyOfficialScoreEvidence(archive,now),now);
  byLeague.set(league.id,feed);
  const regular=fixture=>!!fixture.score&&!fixture.postponed&&!fixture.live&&fixture.regularTimeVerified!==false&&
    (!league.cup&&!fixture.promotionPlayoff&&!fixture.knockoutStage||fixture.regularTimeVerified===true);
  const recent=feed.fixtures.filter(fixture=>{
    const kickoff=Date.parse(fixture.kickoff),day=api.accuracyDay(kickoff);
    return day>=from&&day<=to&&kickoff+7_200_000<=now&&regular(fixture);
  });
  const fields={played:recent.length,half:0,corners:0,halfCorners:0,cards:0,halfCards:0,shots:0};
  for(const fixture of recent){
    const values=fixture.counts??{};
    fields.half+=Number(!!fixture.halfScore);
    fields.corners+=Number(!!api.readCountPair(values,"corners"));
    fields.halfCorners+=Number(!!api.readFirstHalfCorners(values));
    fields.cards+=Number(!!api.readCountPair(values,"yellow")&&!!api.readCountPair(values,"red"));
    fields.halfCards+=Number(Number.isSafeInteger(fixture.firstHalfCardTotal));
    fields.shots+=Number(!!fixture.shots);
  }
  for(const key of Object.keys(totals))totals[key]+=fields[key];
  const next={halfCards:0,halfCardsPartial:0,advancedGoals:0,advancedCards:0,advancedCorners:0,advancedShots:0,publishedShots:0,fixtures:0,searchable:0,dateOnly:0,forecast:0,half:0,corners:0,halfCorners:0,cards:0,shots:0};
  for(const fixture of feed.fixtures){
    const time=Date.parse(fixture.kickoff),day=api.accuracyDay(time);
    if(fixture.score||fixture.postponed||day<start||day>through||!fixture.dateOnly&&time<=now)continue;
    next.fixtures++;
    const query=[fixture.home,fixture.away,day.split("-").reverse().join(".")].join(" ");
    const found=api.searchFixtures(query,[feed],now).matches.some(row=>row.fixture.id===fixture.id);
    if(found)next.searchable++;
    else unavailableSearch.push({league:league.name,home:fixture.home,away:fixture.away,kickoff:fixture.kickoff,query,source:schedule.url});
    if(fixture.dateOnly){next.dateOnly++;continue;}
    const candidate={fixture,feed};
    const {forecast,reason}=api.calculateForecast(candidate,now);
    if(forecast?.status==="upcoming"){
      next.forecast++;
      next.half+=Number(!!forecast.periods);
    } else unavailableForecasts.push({league:league.name,home:fixture.home,away:fixture.away,kickoff:fixture.kickoff,reason});
    const local=api.leagueCountHistory(feed,fixture.home,fixture.away,now);
    const halfCards=local?api.countHistorySample(local,"cardsFirstHalf",now):0;
    next.halfCards+=Number(halfCards>=api.minimumCountMatches);
    next.halfCardsPartial+=Number(halfCards>0);
    const counts=api.leagueCountForecast(candidate,now);
    next.corners+=Number(!!counts?.corners);
    next.halfCorners+=Number(!!counts?.cornersFirstHalf);
    next.cards+=Number(!!counts?.cards);
    const shots=api.teamShotForecast(candidate,now,forecast?[forecast.homeGoals,forecast.awayGoals]:undefined);
    next.shots+=Number(shots?.every(Boolean)??false);
    next.publishedShots+=Number(!!shots?.every((model,side)=>model&&(model.strengthAdjusted||api.teamShotSideValidated(league.slug,side))));
    next.advancedGoals+=Number(!!forecast?.strength);
    next.advancedCards+=Number(!!forecast?.setPieces?.cards?.strengthBaseline);
    next.advancedCorners+=Number(!!forecast?.setPieces?.corners?.strengthBaseline);
    next.advancedShots+=Number(!!shots?.every(model=>model?.strengthAdjusted));
  }
  for(const key of Object.keys(upcoming))upcoming[key]+=next[key];
  rows.push({league:league.name,slug,results:{url:result.url,sha256:result.sha256},fixtures:{url:schedule.url,sha256:schedule.sha256},fields,next});
}
const series=JSON.parse(readFileSync(join(root,"public/daily-series-20261116.json"),"utf8"));
const archived={verified:0,postponed:0,conflict:0,exactCandidate:0,changedClock:0,noCandidate:0,notCovered:0};
const clockChecks={corroborated:0,deltaMinutes:{}};
for(const match of series.matches){
  const evidence=api.dailyEvidence(match.id,now);
  if(evidence){archived[evidence.record.status]++;continue;}
  const feed=byLeague.get(match.leagueId);
  if(!feed){archived.notCovered++;continue;}
  const candidates=feed.fixtures.filter(row=>row.score&&!row.dateOnly&&!row.postponed&&row.regularTimeVerified!==false&&
    api.sameTeam(row.home,match.home)&&api.sameTeam(row.away,match.away));
  const kickoff=Date.parse(match.kickoff);
  const exact=candidates.filter(row=>Date.parse(row.kickoff)===kickoff);
  const nearby=candidates.filter(row=>Math.abs(Date.parse(row.kickoff)-kickoff)<=72*3_600_000);
  if(exact.length===1)archived.exactCandidate++;
  else if(nearby.length){
    archived.changedClock++;
    const minutes=nearby.length===1?(Date.parse(nearby[0].kickoff)-kickoff)/60_000:"ambiguous";
    clockChecks.deltaMinutes[minutes]=(clockChecks.deltaMinutes[minutes]??0)+1;
    clockChecks.corroborated+=Number(nearby.length===1&&api.corroboratedResultClock({fixture:nearby[0],feed},kickoff,now));
  }
  else archived.noCandidate++;
}
console.log(JSON.stringify({asOf,from,to,through,totals,upcoming,archived,clockChecks,unavailableForecasts,unavailableSearch,rows,missing},null,2));
