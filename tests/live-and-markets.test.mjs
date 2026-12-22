import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";

const {outputFiles} = await build({
  stdin:{contents:`
    export * from "./app/analysis/fixtures.ts";
    export * from "./app/analysis/feed-source.ts";
    export * from "./app/analysis/nations-source.ts";
    export * from "./app/analysis/model.ts";
    export * from "./app/analysis/coupon.ts";
    export * from "./app/analysis/image-analysis.ts";`,resolveDir:new URL("..",import.meta.url).pathname},
  bundle:true,platform:"node",format:"esm",write:false,
});
const {calculateForecast,couponEstimate,eventProbability,fixtureCompetition,fixtureStatus,goalForecast,isMarket,leagues,marketAvailable,marketMentions,
  findImageMatches,interpretImage,loadFeeds,markets,nationsEdition,nationsLeagueId,parseNationsLeague,parseOpenLiga,parseOpenMatchday,readCouponSelections,readLeague,searchFixtures}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));

const league=leagues.find(l=>l.id==="de");
const kickoff="2026-11-08T16:30:00Z";
const now=Date.parse("2026-11-08T17:44:00Z");
const raw={matchID:83232,matchDateTimeUTC:kickoff,team1:{teamName:"SC Freiburg"},team2:{teamName:"1. FC Union Berlin"},
  matchIsFinished:false,lastUpdateDateTime:"2026-11-08T17:44:00Z",matchResults:[{resultTypeID:1,pointsTeam1:0,pointsTeam2:0},{resultTypeID:2,pointsTeam1:1,pointsTeam2:0}],
  goals:[{scoreTeam1:1,scoreTeam2:0,matchMinute:null}]};
const [fixture]=parseOpenLiga([raw],league,2026,now);
const history=Array.from({length:40},(_,i)=>({id:"h-"+i,home:i%2===0?"SC Freiburg":"Ev "+i,away:i%2===1?"Union Berlin":"Dep "+i,
  kickoff:new Date(now-(i+1)*86_400_000).toISOString(),score:[2,1]}));
const feed={league,season:2026,fixtures:[fixture,...history],source:{name:"OpenLigaDB"}};
const candidate={fixture,feed};
const equal=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} ≠ ${b}`);

test("only match data with a reported score can become an automatic live forecast",()=>{
  assert.deepEqual(fixture.live.score,[1,0]);
  assert.equal(fixture.live.minute,59);
  assert.equal(fixtureStatus(fixture,now),"live");
  assert.equal(searchFixtures("Freiburg Union Berlin",[feed],now).auto.fixture.id,fixture.id);
  const blank=parseOpenLiga([{...raw,matchResults:[],goals:[]}],league,2026,now)[0];
  assert.equal(fixtureStatus(blank,now),"live-pending");
  assert.equal(calculateForecast({fixture:blank,feed},now).forecast,null);
  assert.equal(fixtureStatus(fixture,now+121_000),"live-pending");
  const finished=parseOpenLiga([{...raw,matchIsFinished:true}],league,2026,now)[0];
  assert.deepEqual(finished.score,[1,0]);
  assert.equal(finished.live,undefined);
});

test("live rates use only remaining minutes and keep the reported goals",()=>{
  const f=calculateForecast(candidate,now).forecast;
  const pre=calculateForecast({fixture:{...fixture,live:undefined},feed},Date.parse(kickoff)-1).forecast;
  assert.equal(f.status,"live");
  assert.equal(f.basis,pre.basis);
  equal(f.homeGoals,1+pre.homeGoals*(1-pre.halfShare)*31/45);
  equal(f.awayGoals,pre.awayGoals*(1-pre.halfShare)*31/45);
  assert.ok(f.distribution.every(cell=>cell.home>=1));
  equal(eventProbability(f,["over-0.5"]),1);
  equal(eventProbability(f,["rest-home"])+eventProbability(f,["rest-draw"])+eventProbability(f,["rest-away"]),1);
  equal(eventProbability(f,["iy-draw"]),1);
  equal(eventProbability(f,["htft-draw-home"]),eventProbability(f,["home"]));
});

test("missing half score disables second-half live markets and combined calculations",()=>{
  const live={...fixture.live,halfTime:undefined};
  const f={...candidate,status:"live",...goalForecast(2,1,live)};
  assert.equal(marketAvailable(f,"2y-home"),false);
  assert.equal(couponEstimate([{fixtureId:fixture.id,market:"2y-home"}],[f]),null);
  assert.equal(marketAvailable(f,"rest-home"),true);
});

test("full score, handicap, first and second half, and joint alternatives reconcile",()=>{
  const f={...candidate,status:"upcoming",...goalForecast(2.5,1.1)};
  equal(eventProbability(f,["hcp-0-1-home"])+eventProbability(f,["hcp-0-1-draw"])+eventProbability(f,["hcp-0-1-away"]),1);
  equal(eventProbability(f,["home-total-over-2.5"]),eventProbability(f,["home","over-2.5"]));
  equal(eventProbability(f,["htft-home-away"]),eventProbability(f,["iy-home","away"]));
  equal(eventProbability(f,["score-2-1"]),eventProbability(f,["score-2-1","home","btts"]));
  equal(eventProbability(f,["highest-half-home"])+eventProbability(f,["highest-half-draw"])+eventProbability(f,["highest-half-away"]),1);
  assert.equal(marketAvailable(f,"rest-home"),false);
  assert.equal(new Set(markets.map(m=>m.id)).size,markets.length);
  assert.ok(markets.every(m=>isMarket(m.id)));
});

test("matches explicit Iddaa selections without mistaking a score for a team",()=>{
  assert.deepEqual(marketMentions("Maç Sonucu ve Alt/Üst 4.5: 1 ve Alt"),["home-total-under-4.5"]);
  assert.deepEqual(marketMentions("İY/MS X/2"),["htft-draw-away"]);
  assert.deepEqual(marketMentions("Handikaplı Maç Sonucu (0:1): X"),["hcp-0-1-draw"]);
  assert.deepEqual(marketMentions("İlk yarı 1,5 üst"),["iy-over-1.5"]);
  assert.deepEqual(marketMentions("Deplasman Yarı Kazanır: Evet"),["away-wins-either-half"]);
});


test("combined selections preserve the picked outcome and explicit goal direction",()=>{
  for (const [line,expected] of [
    ["MS ve Alt/Üst 2,5: 1 ve Üst","home-total-over-2.5"],
    ["Çifte Şans ve Alt/Üst 2,5: 1X ve Alt","1x-total-under-2.5"],
    ["KG ve Alt/Üst 3,5: Yok ve Üst","no-btts-total-over-3.5"],
    ["Maç Sonucu ve Alt/Üst\n2,5: 1 ve Alt","home-total-under-2.5"],
    ["Maç Sonucu ve Alt/Üst 2,5:\n2 ve Üst","away-total-over-2.5"],
  ]) {
    const result=readCouponSelections(line,[candidate]);
    assert.deepEqual(result.legs,[{fixtureId:fixture.id,market:expected}],line);
    assert.equal(result.unsupported,false,line);
  }
  for (const line of ["Maç Sonucu ve Alt/Üst 5,5: 1 ve Alt","MS ve Alt/Üst 2,5",
    "MS ve Alt Üst 2,5: 1X ve Alt","MS ve Alt/Üst 2,5: 1 ve Alt/Üst"]) {
    assert.deepEqual(marketMentions(line),[],line);
    assert.equal(readCouponSelections(line,[candidate]).unsupported,true,line);
  }
  assert.deepEqual(marketMentions("MS 1 İlk Yarı 0,5 Üst"),["home","iy-over-0.5"]);
  assert.deepEqual(marketMentions("İY 1,5 Üst ve MS 2,5 Alt"),["iy-over-1.5","under-2.5"]);
});

test("Alt/Üst headings use the picked direction and retain the period",()=>{
  for (const [line,market] of [
    ["Alt/Üst 2,5: Üst","over-2.5"],
    ["Alt/Üst 2,5: Alt","under-2.5"],
    ["2,5 Alt/Üst: Üst","over-2.5"],
    ["İlk Yarı 1,5 Alt/Üst: Üst","iy-over-1.5"],
    ["İY Alt/Üst 1,5: Üst","iy-over-1.5"],
    ["İkinci Yarı 1,5 ALT UST: Alt","2y-under-1.5"],
    ["Alt/Üst 2,5:\nAlt","under-2.5"],
    ["Alt/Üst\n2,5: Üst","over-2.5"],
  ]) {
    const result=readCouponSelections(line,[candidate]);
    assert.deepEqual(result.legs,[{fixtureId:fixture.id,market}],line);
    assert.equal(result.unsupported,false,line);
  }
  assert.deepEqual(marketMentions("İY 1,5 Alt/Üst: Üst ve MS 2,5 Alt"),["iy-over-1.5","under-2.5"]);

  for (const line of ["Alt/Üst", "Alt/Üst 2,5", "2,5 Alt/Üst:", "2,5 Alt/Üst: Alt/Üst", "2,5 Alt/Üst: Alt veya Üst"]) {
    assert.deepEqual(marketMentions(line),[],line);
    assert.equal(readCouponSelections(line,[candidate]).unsupported,true,line);
  }
});

test("image analysis never computes a partial coupon after an unreadable Alt/Üst selection",()=>{
  const heading="SC Freiburg – Union Berlin";
  const valid=heading+"\nKG Var\n2,5 Alt/Üst: Üst";
  const accepted=interpretImage(valid,findImageMatches(valid,[feed],now),{},now);
  assert.deepEqual(accepted.analyses[0].markets,["btts","over-2.5"]);
  assert.ok(accepted.estimate);

  const invalid=heading+"\nKG Var\n2,5 Alt/Üst:";
  const rejected=interpretImage(invalid,findImageMatches(invalid,[feed],now),{},now);
  assert.equal(rejected.unsupported,true);
  assert.equal(rejected.estimate,null);
});

test("automatic live status requires a fresh source timestamp",()=>{
  const sourceUpdate=(lastUpdateDateTime,timeZoneID)=>parseOpenLiga([{...raw,lastUpdateDateTime,timeZoneID}],league,2026,now)[0];
  for (const update of [undefined,"invalid","2026-11-08T17:34:00Z","2026-11-08T17:44:01Z",
    "2026-11-08T17:44:00","2026-11-08T16:29:59Z"]) {
    assert.equal(fixtureStatus(sourceUpdate(update),now),"live-pending",update);
  }
  const fresh=sourceUpdate("2026-11-08T18:43:00","W. Europe Standard Time");
  assert.equal(fresh.live.observedAt,now-60_000);
  assert.equal(fixtureStatus(fresh,now),"live");
  const summer=Date.parse("2026-08-09T17:44:00Z");
  const [summerFixture]=parseOpenLiga([{...raw,matchDateTimeUTC:"2026-08-09T16:30:00Z",
    lastUpdateDateTime:"2026-08-09T19:43:00",timeZoneID:"W. Europe Standard Time"}],league,2026,summer);
  assert.equal(summerFixture.live.observedAt,summer-60_000);
});

test("open-matchday uses fixed UTC+1 in summer and winter",()=>{
  const tr=leagues.find(l=>l.id==="tr");
  const games="gw,date,time,home,away\n1,2026-08-15,18:00,Ev,Dep\n10,2026-11-08,14:00,Dep,Ev";
  const empty="gw,date,time,home,away,ft_home,ft_away,source";
  assert.deepEqual(parseOpenMatchday(games,empty,tr,2026).map(f=>f.kickoff),
    ["2026-08-15T17:00:00.000Z","2026-11-08T13:00:00.000Z"]);
});

test("first-half goal probabilities use the same share as the Python score engine",()=>{
  const f={...candidate,status:"upcoming",...goalForecast(1.65,1)};
  equal(eventProbability(f,["iy-over-0.5"]),1-Math.exp(-2.65*0.44));
  equal(eventProbability(f,["2y-over-0.5"]),1-Math.exp(-2.65*0.56));
  const live={...fixture.live,minute:25,halfTime:undefined};
  const firstHalf={...candidate,status:"live",...goalForecast(1.65,1,live)};
  equal(firstHalf.homeGoals,1+1.65*(0.44*20/45+0.56));
  equal(eventProbability(firstHalf,["over-1.5","iy-over-0.5"]),eventProbability(firstHalf,["over-1.5"]));
});


test("image text calculates a complete combined selection and rejects an unsupported one",()=>{
  const heading="SC Freiburg – Union Berlin";
  const valid=heading+"\nMaç Sonucu ve Alt/Üst\n2,5: 1 ve Alt";
  const result=interpretImage(valid,findImageMatches(valid,[feed],now),{},now);
  assert.deepEqual(result.analyses[0].markets,["home-total-under-2.5"]);
  assert.ok(result.estimate);
  equal(result.estimate.p,eventProbability(result.analyses[0].forecast,["home","under-2.5"]));

  const invalid=heading+"\nKG Var\nMaç Sonucu ve Alt/Üst 5,5: 1 ve Alt";
  const rejected=interpretImage(invalid,findImageMatches(invalid,[feed],now),{},now);
  assert.deepEqual(rejected.analyses[0].markets,["btts"]);
  assert.equal(rejected.unsupported,true);
  assert.equal(rejected.estimate,null);
});


test("world catalog keeps old IDs and includes UEFA Nations League",()=>{
  assert.equal(leagues.length,93);
  assert.equal(new Set(leagues.map(l=>l.id)).size,leagues.length);
  assert.equal(new Set(leagues.map(l=>l.country)).size,39);
  assert.deepEqual(leagues.slice(0,8).map(l=>l.id).sort(),["de","en","es","fr","it","nl","pt","tr"]);
  for (const slug of ["BRA_1_serie-a","MEX_1_liga-mx","JPN_1_j1-league","AUS_1_a-league","SAU_1_pro-league","UEFA_1_champions-league"]) {
    assert.ok(leagues.some(l=>l.slug===slug),slug);
  }
});

test("calendar-year league imports compatible source results and respects UTC date at midnight",()=>{
  const brazil=leagues.find(l=>l.slug==="BRA_1_serie-a");
  const games="gw,date,time,home,away\n38,2026-11-08,00:30,Flamengo,Palmeiras";
  const scores=[
    "gw,date,time,home,away,ft_home,ft_away,ft_result,source",
    "12,2026-03-10,02:00,Flamengo,Botafogo,2,0,H,espn",
    "13,2026-04-11,03:00,Santos,Palmeiras,1,1,D,soccerway",
    "14,2026-04-18,03:00,Cruzeiro,Palmeiras,2,0,D,espn",
    "15,2026-05-02,03:00,Vasco,Palmeiras,3,0,H,unknown",
    "16,2026-05-09,03:00,Palmeiras,Sporting,0,,D,espn",
  ].join("\n");
  const rows=parseOpenMatchday(games,scores,brazil,2026);
  assert.equal(rows[0].kickoff,"2026-11-08T23:30:00.000Z");
  assert.deepEqual(rows.map(row=>row.score),[null,[2,0],[1,1]]);
});

test("partial league feed remains searchable and scoped loading requests only that league",async()=>{
  const japan=leagues.find(l=>l.slug==="JPN_1_j1-league");
  const fixtures="gw,date,time,home,away\n35,2026-11-09,12:00,Kashima Antlers,Urawa Reds";
  const calls=[];
  const mockFetch=async url=>{
    calls.push(url);
    return url.includes("/fixtures_") ? new Response(fixtures) : new Response(null,{status:404});
  };
  const feed=await readLeague(japan,2026,mockFetch);
  assert.equal(feed.partial,true);
  assert.equal(searchFixtures("Kashima Antlers Urawa Reds",[feed],now).auto.fixture.home,"Kashima Antlers");
  const fetch=globalThis.fetch;
  try {
    globalThis.fetch=mockFetch;
    const result=await loadFeeds(new Date(now),[japan]);
    assert.equal(result.feeds.length,1);
    assert.deepEqual(result.partial,[japan.name]);
    assert.deepEqual(result.missing,[]);
    await loadFeeds(new Date(now),[japan]);
  } finally {
    globalThis.fetch=fetch;
  }
  assert.equal(calls.length,6);
  assert.equal(calls.filter(url=>url.startsWith("https://cdn.jsdelivr.net/")&&url.includes("/results_")).length,2);
  assert.ok(calls.every(url=>url.includes(japan.slug)&&url.endsWith("_2627.csv")));
});

test("explicit fixture refresh reloads only the selected league and revalidates browser cache",async()=>{
  const league=leagues.find(l=>l.slug==="NOR_1_eliteserien");
  const original=globalThis.fetch;
  const calls=[];
  let opponent="Brann";
  globalThis.fetch=async (url,options)=>{
    calls.push({url:String(url),cache:options.cache});
    return new Response(String(url).includes("/fixtures_")
      ? `gw,date,time,home,away\n1,2026-11-15,18:00,Molde,${opponent}`
      : "gw,date,time,home,away,ft_home,ft_away,ft_result,source");
  };
  try {
    const first=await loadFeeds(new Date(now),[league]);
    assert.equal(first.feeds[0].fixtures[0].away,"Brann");
    opponent="Viking";
    assert.equal((await loadFeeds(new Date(now),[league])).feeds[0].fixtures[0].away,"Brann");
    assert.equal(calls.length,2);
    const fresh=await loadFeeds(new Date(now),[league],true);
    assert.equal(fresh.feeds[0].fixtures[0].away,"Viking");
    assert.equal(calls.length,4);
    assert.ok(calls.slice(2).every(call=>call.cache==="no-cache"&&call.url.includes(league.slug)));
    assert.equal((await loadFeeds(new Date(now),[league])).feeds[0].fixtures[0].away,"Viking");
    assert.equal(calls.length,4);
  } finally {
    globalThis.fetch=original;
  }
});

test("cup fixtures are searchable and never used as unverified regulation-score predictions",()=>{
  const cup=leagues.find(l=>l.slug==="UEFA_1_champions-league");
  const upcoming={...fixture,kickoff:"2026-11-09T18:00:00Z",live:undefined};
  const cupFeed={...feed,league:cup,fixtures:[upcoming,...history]};
  const found=searchFixtures("Freiburg Union Berlin",[cupFeed],now).auto;
  assert.ok(found);
  const report=calculateForecast(found,now);
  assert.equal(report.forecast,null);
  assert.match(report.reason,/normal süre/);
});

test("phase half scores fill a missing period only when the final and fixture agree",()=>{
 const league=leagues.find(l=>l.slug==="UEFA_1_champions-league");
 const fixtures="gw,date,time,home,away";
 const header=fixtures+",ft_home,ft_away,ft_result,source,ht_home,ht_away\n";
 const parse=row=>parseOpenMatchday(fixtures,header+row,league,2026)[0].halfScore;
 assert.deepEqual(parse("1,2026-09-08,17:45,AEK Athens,LASK,1,0,H,fixturedl,,"),[1,0]);
 assert.equal(parse("1,2026-09-08,17:45,AEK Athens,LASK,2,0,H,fixturedl,,"),undefined);
 assert.equal(parse("1,2026-09-08,17:45,AEK Athens,LASK,1,0,H,fixturedl,0,0"),undefined);
 assert.equal(parse("1,2026-09-09,17:45,AEK Athens,LASK,1,0,H,fixturedl,,"),undefined);
});

test("the 2026/27 Champions League league phase enables regulation score analysis with two venue matches",()=>{
  const league=leagues.find(l=>l.slug==="UEFA_1_champions-league");
  const csv="gw,date,time,home,away";
  const played=[
    "1,2026-09-08,18:45,Galatasaray,Example A,2,1,H",
    "3,2026-10-20,18:45,Galatasaray,Example B,3,0,H",
    "1,2026-09-09,18:45,Example C,Aston Villa,0,2,A",
    "4,2026-11-03,21:00,Example D,Aston Villa,1,2,A",
    "1,2026-10-14,20:00,Excluded,Galatasaray,10,0,H",
    ...Array.from({length:30},(_,i)=>`4,2026-11-04,21:00,Home ${i},Away ${i},1,1,D`),
  ];
  // The valid date alone is insufficient: the source round must also match.
  const fixtures=parseOpenMatchday(csv+"\n5,2026-11-24,18:45,Galatasaray,Aston Villa\n5,2026-08-24,18:45,Galatasaray,Aston Villa",
    csv+",ft_home,ft_away,ft_result,source\n"+played.map(line=>line+",fixturedl").join("\n"),league,2026);
  const target=fixtures.find(row=>row.championsLeaguePhase&&!row.score);
  assert.ok(target);
  assert.equal(target.kickoff,"2026-11-24T17:45:00.000Z");
  assert.equal(fixtures.find(row=>row.home==="Excluded").regularTimeVerified,undefined);
  const now=Date.parse("2026-11-23T12:00:00Z");
  const analysis=calculateForecast({fixture:target,feed:{league,fixtures,season:2026}},now).forecast;
  assert.equal(analysis?.leagueSample,34);
  assert.equal(analysis?.homeSample,2);
  assert.equal(analysis?.awaySample,2);
  assert.ok(analysis?.distribution.length>0);
  assert.equal(analysis.periods,undefined);
  assert.equal(analysis.phaseTeamSample,undefined);
  assert.equal(calculateForecast({fixture:{...target,championsLeaguePhase:undefined},feed:{league,fixtures,season:2026}},now).forecast,null);
});

test("Champions League can fill a thin venue sample using both venues and prior verified league-phase results",()=>{
  const league=leagues.find(l=>l.slug==="UEFA_1_champions-league");
  const header="gw,date,time,home,away";
  const csv=header+"\n5,2026-11-24,21:00,Arsenal,Borussia Dortmund";
  const played=[
    "1,2026-09-08,20:00,Arsenal,Rival A,3,1,H",
    "2,2026-10-13,20:00,Rival B,Arsenal,1,3,A",
    "3,2026-10-21,20:00,Rival C,Arsenal,0,2,A",
    "1,2026-09-09,20:00,Borussia Dortmund,Rival D,2,1,H",
    "2,2026-10-14,20:00,Rival E,Borussia Dortmund,1,1,D",
    "3,2026-10-20,20:00,Borussia Dortmund,Rival F,2,0,H",
    ...Array.from({length:30},(_,i)=>`4,2026-11-04,21:00,Home ${i},Away ${i},2,1,H`),
    "3,2026-11-04,21:00,Rival G,Arsenal,0,20,A",
    "5,2026-11-25,21:00,Arsenal,Rival H,20,0,H",
  ];
  const fixtures=parseOpenMatchday(csv,header+",ft_home,ft_away,ft_result,source\n"+played.map(line=>line+",fixturedl").join("\n"),league,2026);
  const fixture=fixtures.find(row=>!row.score),now=Date.parse("2026-11-24T12:00:00Z");
  const analyze=rows=>calculateForecast({fixture,feed:{league,fixtures:rows,season:2026}},now).forecast;
  const forecast=analyze(fixtures);
  assert.ok(forecast);
  assert.deepEqual(forecast.phaseTeamSample,[3,3]);
  assert.deepEqual([forecast.homeSample,forecast.awaySample,forecast.leagueSample],[1,1,36]);
  assert.match(forecast.modelName,/iç ve dış saha/);
  assert.ok(Math.abs(forecast.distribution.reduce((sum,cell)=>sum+cell.p,0)-1)<1e-12);
  assert.equal(forecast.periods,undefined);
  const previous=fixtures.filter(row=>row.home!=="Rival G"&&row.away!=="Rival H");
  assert.equal(analyze(previous).homeGoals,forecast.homeGoals);
  assert.equal(analyze(previous).awayGoals,forecast.awayGoals);
  assert.equal(analyze(previous.filter(row=>row.home!=="Rival B")),null);
});

test("mixed-league coupon text resolves and computes each match",()=>{
  const brazil=leagues.find(l=>l.slug==="BRA_1_serie-a");
  const japan=leagues.find(l=>l.slug==="JPN_1_j1-league");
  const fixtureFor=(id,home,away)=>({id,home,away,kickoff:"2026-11-09T18:00:00Z",score:null});
  const f1=fixtureFor("bra","Flamengo","Palmeiras");
  const f2=fixtureFor("jpn","Kashima Antlers","Urawa Reds");
  const samples=game=>history.map(row=>({...row,home:row.home==="SC Freiburg"?game.home:row.home,away:row.away==="Union Berlin"?game.away:row.away}));
  const feeds=[{...feed,league:brazil,fixtures:[f1,...samples(f1)]},{...feed,league:japan,fixtures:[f2,...samples(f2)]}];
  const imageText="Flamengo – Palmeiras\nMS 1\nKashima Antlers – Urawa Reds\n2,5 Alt";
  const result=interpretImage(imageText,findImageMatches(imageText,feeds,now),{},now);
  assert.deepEqual(result.analyses.map(item=>item.candidate.feed.league.slug),[brazil.slug,japan.slug]);
  assert.ok(result.estimate?.p>0);
});

test("image coupon computes five matched games and rejects a missing declared game",()=>{
  const teams=[["Flamengo","Palmeiras"],["Kashima Antlers","Urawa Reds"],["Leipzig","Lens"],
    ["Real Madrid","PSV"],["Galatasaray","Aston Villa"]];
  const choices=["MS 1","2,5 Alt","Maç Sonucu ve Alt/Üst 1,5:\n1 ve\nÜst","1. Yarı Sonucu: 1","1. Yarı Sonucu: 1"];
  const feeds=teams.map(([home,away],i)=>{
    const game={id:"image-game-"+i,home,away,kickoff:"2026-11-09T18:00:00Z",score:null};
    const samples=history.map(row=>({...row,home:row.home==="SC Freiburg"?home:row.home,
      away:row.away==="Union Berlin"?away:row.away}));
    return {...feed,fixtures:[game,...samples]};
  });
  const rows=teams.map(([home,away],i)=>home+" – "+away+"\n"+choices[i]);
  const analyze=rows=>{
    const text=["Paylaşılan Kupon Detay","(5 Maç)",...rows,"Toplam Oran 9,46","2 Maç"].join("\n");
    return interpretImage(text,findImageMatches(text,feeds,now),{},now);
  };
  const result=analyze(rows);
  assert.deepEqual(result.analyses.map(item=>item.markets),
    [["home"],["under-2.5"],["home-total-over-1.5"],["iy-home"],["iy-home"]]);
  assert.equal(result.estimate?.matches.length,5);
  assert.ok(result.estimate.p>0);
  assert.equal(analyze(rows.slice(0,4)).incomplete,true);
  assert.equal(analyze(rows.slice(0,4)).estimate,null);
});


test("UEFA Nations League uses official regulation results and ignores conflicting or non-group records",()=>{
  const team=(internationalName,teamCode)=>({internationalName,teamCode});
  const fixture={id:"2047999",seasonYear:"2027",competition:{id:"2014"},type:"GROUP_STAGE",
    status:"FINISHED",group:{league:{metaData:{leagueShortName:"LA"}}},
    kickOffTime:{dateTime:"2026-10-06T18:45:00Z"},homeTeam:team("Türki̇ye","TUR"),awayTeam:team("Belgium","BEL"),
    score:{regular:{home:1,away:1},total:{home:2,away:1}}};
  const [match]=parseNationsLeague([fixture],2026);
  assert.equal(match.home,"Türkiye");
  assert.equal(match.division,"LA");
  assert.deepEqual(match.score,[1,1]);
  assert.equal(parseNationsLeague([{...fixture,status:"UPCOMING"}],2026)[0].score,null);
  assert.equal(parseNationsLeague([{...fixture,score:{total:{home:2,away:1}}}],2026)[0].score,null);
  assert.deepEqual(parseNationsLeague([fixture,{...fixture,score:{regular:{home:2,away:1}}}],2026),[]);
  assert.deepEqual(parseNationsLeague([{...fixture,type:"KNOCKOUT"}],2026),[]);
  assert.equal(nationsEdition(2027),2026);
});

test("Nations League looks up Turkish team names and forecasts only using the same tier",()=>{
  const league=leagues.find(l=>l.id===nationsLeagueId);
  const target={id:"nl-target",home:"Türkiye",away:"Belgium",kickoff:"2026-11-12T17:00:00.000Z",score:null,division:"LA"};
  const previous=(id,home,away,division)=>({id,home,away,division,kickoff:"2026-10-06T18:45:00.000Z",score:[2,1]});
  const tierA=Array.from({length:12},(_,i)=>previous("nl-a-"+i,i===0?"Türkiye":"A Ev "+i,i===1?"Belgium":"A Dep "+i,"LA"));
  const tierB=Array.from({length:30},(_,i)=>previous("nl-b-"+i,"B Ev "+i,"B Dep "+i,"LB"));
  const at=Date.parse("2026-11-09T00:00:00Z");
  const feed={league,fixtures:[target,...tierA,...tierB]};
  const candidate=searchFixtures("Türkiye Belçika",[feed],at).auto;
  assert.equal(candidate.fixture,target);
  const forecast=calculateForecast(candidate,at).forecast;
  assert.equal(forecast.leagueSample,12);
  assert.equal(forecast.homeSample,1);
  assert.equal(forecast.awaySample,1);
  assert.ok(couponEstimate([{fixtureId:target.id,market:"over-1.5"}],[forecast]).p>0);
  assert.equal(calculateForecast({fixture:target,feed:{...feed,fixtures:[target,...tierA.slice(0,11),...tierB]}},at).forecast,null);
});


test("RFEF-confirmed Mirandés cup tie merges the two CSV rows without touching distinct clubs or dates",()=>{
  const cup=leagues.find(row=>row.slug==="ESP_CUP_copa-del-rey");
  const h="gw,date,time,home,away";
  const games=h+"\n1,2026-12-16,21:00,Mirandes,Dep. A Coruna\n8,2026-12-16,21:00,Mirandés,Deportivo\n8,2026-12-16,21:00,Mirandés,Deportivo Fabril\n9,2026-12-19,21:00,Mirandés,Deportivo";
  const fixtures=parseOpenMatchday(games,h,cup,2026);
  assert.equal(fixtures.length,3);
  assert.ok(fixtures[0].id.endsWith("-1-mirandes-dep a coruna"));
  assert.equal(fixtures[0].away,"Deportivo");
  assert.ok(fixtures[0].sourceUrl.startsWith("https://rfef.es/"));
  assert.equal(fixtures[1].away,"Deportivo Fabril");
  const current=Date.parse("2026-12-16T00:00:00Z");
  for(const text of ["CD Mirandés RC Deportivo 16.12.2026","Mirandes Dep. A Coruna 16.12.2026"]) {
    const result=searchFixtures(text,[{league:cup,fixtures}],current);
    assert.equal(result.matches.length,1,text);
    assert.equal(result.auto?.fixture.id,fixtures[0].id,text);
  }
});

test("UEFA Jablonec fixture uses one official identity while either Iberia spelling remains searchable",()=>{
 const league=leagues.find(l=>l.slug==="UEFA_1_conference-league");
 const h="gw,date,time,home,away",k="6,2026-12-17,21:00,Jablonec,";
 const games=[h,k+"Iberia Tbilisi",k+"Iberia 1999",k+"Iberia 1999 U19","7,2026-12-18,21:00,Jablonec,Iberia 1999"].join("\n");
 const rows=parseOpenMatchday(games,h,league,2026);
 const tie=rows.filter(f=>f.kickoff==="2026-12-17T20:00:00.000Z"&&!f.away.includes("U19"));
 assert.equal(rows.length,3);assert.equal(tie.length,1);assert.equal(tie[0].away,"Iberia Tbilisi");
 assert.match(tie[0].sourceUrl,/2050412/);
 const now=Date.parse("2026-12-16T21:00Z");
 for(const name of ["Iberia 1999","Iberia Tbilisi"]){
  assert.equal(searchFixtures("Jablonec - "+name+" 17.12.2026",[{league,fixtures:rows}],now).auto?.fixture.id,tie[0].id);
 }
 const final=parseOpenMatchday(games,h+",ft_home,ft_away,ft_result,source\n"+k+"Iberia 1999,2,1,H,espn",league,2026);
 assert.deepEqual(final.find(f=>f.id===tie[0].id)?.score,[2,1]);
});

test("the exact NFF promotion playoff is labeled and excluded from regular-season forecasts",()=>{
 const league=leagues.find(l=>l.slug==="NOR_1_eliteserien");
 const h="gw,date,time,home,away",rows=[h,"16,2026-12-17,18:00,Kongsvinger,HamKam",
  "17,2026-12-20,18:00,Kongsvinger,HamKam","18,2026-12-17,18:00,HamKam,Kongsvinger"].join("\n");
 const fixtures=parseOpenMatchday(rows,h,league,2026);
 assert.equal(fixtures.length,3);
 const [fixture,other,reverse]=fixtures,feed={league,season:2026,fixtures};
 assert.equal(fixture.promotionPlayoff,true);
 assert.match(fixture.sourceUrl,/9256906/);
 assert.equal(fixtureCompetition({fixture,feed}),"Eliteserien yükselme elemesi");
 assert.equal(fixtureCompetition({fixture:other,feed}),"Eliteserien");
 assert.equal(reverse.promotionPlayoff,undefined);
 const analysis=calculateForecast({fixture,feed},Date.parse("2026-12-17T01:00:00Z"));
 assert.equal(analysis.forecast,null);
 assert.match(analysis.reason,/yükselme elemesi/);
});
