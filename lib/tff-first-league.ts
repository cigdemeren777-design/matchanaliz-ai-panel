import {attachMatchDetails} from "../app/analysis/matched-history";
import round19 from "../app/data/tff-first-league-round19.json";
import currentRound from "../app/data/tff-first-league-current.json";
import snapshot from "../app/data/tff-first-league-fixtures.json";
import {applyOfficialScoreEvidence} from "./official-score-evidence";
import {parseOpenMatchday} from "../app/analysis/feed-source";
import {normalize} from "../app/analysis/fixtures";
import type {Feed,Fixture,League} from "../app/analysis/fixtures";

export const firstLeagueSlug="TUR_2_first-league";
export const firstLeagueProgram="https://www.tff.org/default.aspx?ftxtID=2966&pageID=600";
const mirror="https://raw.githubusercontent.com/oladeeayo/open-matchday/master/data/TUR_2_1-lig/";
const day=86_400_000,maxBytes=1_200_000;
const emptyMirror="gw,date,time,home,away";
const teams:Readonly<Record<string,string>>={
 "3661":"Ümraniyespor","3593":"Boluspor","52":"Antalyaspor","2861":"Manisa FK","74":"Sivasspor",
 "3611":"Fatih Karagümrük","6":"Ankara Keçiörengücü","8758":"Mardin 1969 Spor","3623":"Pendikspor",
 "82":"Muğlaspor","4824":"Bodrum FK","9387":"Iğdır FK","130":"Bandırmaspor","72":"Kayserispor",
 "3617":"İstanbulspor","34":"Batman Petrolspor","3602":"Sarıyer","3601":"Bursaspor","2020":"Van Spor FK",
 "964":"Esenler Erokspor",
};
const mirrorNames=new Map(Object.entries({
 "Keciorengucu":"Ankara Keçiörengücü", "Mardin 1969":"Mardin 1969 Spor", "Karagumruk":"Fatih Karagümrük",
 "Bodrumspor":"Bodrum FK", "Vanspor FK":"Van Spor FK", "Istanbulspor AS":"İstanbulspor", "Erokspor":"Esenler Erokspor",
}).map(([alias,name])=>[normalize(alias),normalize(name)]));
const mirrorTeam=(name:string)=>mirrorNames.get(normalize(name))??normalize(name);

async function readCorroboratedSchedule(league:League,season:number,request:typeof fetch,now:number,backup:Fixture[]) {
 if(!backup.length)return null;
 const code=String(season).slice(-2)+String(season+1).slice(-2);
 const fixturesUrl=`${mirror}fixtures_${code}.csv`;
 const resultsUrl=`${mirror}results_${code}.csv`;
 const read=async(url:string,result:boolean)=>{
  try{
   const response=await request(url,{signal:AbortSignal.timeout(8000),cache:"no-store",credentials:"omit"});
   if(!response.ok)return [];
   const csv=await response.text();
   if(csv.length>maxBytes)return [];
   return parseOpenMatchday(result?emptyMirror:csv,result?csv:emptyMirror,league,season,now);
  }catch{return [];}
 };
 const [scheduled,completed]=await Promise.all([read(fixturesUrl,false),read(resultsUrl,true)]);
 // This mirror moves games from fixtures.csv into results.csv. Use either
 // archive to confirm the TFF occurrence, never the mirror's score here.
 const corroborates=(row:Fixture,match:Fixture)=>mirrorTeam(match.home)===normalize(row.home)&&mirrorTeam(match.away)===normalize(row.away)&&
  Math.abs(Date.parse(match.kickoff)-Date.parse(row.kickoff))<=2*day;
 let usedResults=false;
 const fixtures=backup.flatMap(row=>{
  if(row.score||row.resumeFrom||Date.parse(row.kickoff)<now-day)return [];
  const a=scheduled.filter(match=>corroborates(row,match));
  const b=completed.filter(match=>corroborates(row,match));
  const matches=[...a,...b];
  if(a.length>1||b.length>1||!matches.length||matches.some(match=>match.dateOnly||match.kickoff!==row.kickoff))return [];
  usedResults||=!a.length&&!!b.length;
  return [row];
 });
 return fixtures.length?{fixtures,url:usedResults?resultsUrl:fixturesUrl}:null;
}
const clean=(html:string)=>html.replace(/<[^>]+>/g," ").replace(/&nbsp;/gi," ").replace(/\s+/g," ").trim();
const fromHref=(row:string,part:"EvSahibi"|"Misafir")=>{
 const matches=[...row.matchAll(new RegExp('<a\\s+[^>]*id="[^"]*_hyp'+part+'"[^>]*href="Default\\.aspx\\?pageID=(?:28|395)(?:&amp;|&)kulupID=(\\d{1,8})"[^>]*>','gi'))];
 return matches.length===1?matches[0][1]:null;
};

export function parseFirstLeagueProgram(html:string,season:number,now:number):Fixture[]{
 if(html.length>maxBytes||!Number.isFinite(now))return [];
 const headings=[...html.matchAll(/<span\b[^>]*id="[^"]+_lblMacOrgAdi"[^>]*>([^<]+)<\/span>/gi)];
 if(headings.length<1||headings.length>25)return [];
 const rows=new Map<string,{fixture:Fixture;pair:string}>();
 const rejected=new Set<string>();
 for(const [i,h] of headings.entries()){
  if(!/^Trendyol 1\.\s*Lig$/i.test(clean(h[1])))continue;
  const block=html.slice(h.index!+h[0].length,headings[i+1]?.index??html.length);
  const matches=block.split(/<div class="row haftaninMaclariMaclar">/i).slice(1);
  if(matches.length>18)return [];
  for(const match of matches){
   const timeEnd=match.search(/<div[^>]+haftaninMaclariMaclarEvSahibi/i);
   if(timeEnd<0)continue;
   const time=clean(match.slice(0,timeEnd)).match(/^(\d{2})\.(\d{2})\.(\d{4})\s+[^\d]+?\s+([01]\d|2[0-3]):([0-5]\d)$/u);
   const scores=[...match.matchAll(/<a\s+[^>]*id="[^"]*_mac"[^>]*href="Default\.aspx\?pageID=29(?:&amp;|&)macID=(\d{4,9})"[^>]*>([^<]*)<\/a>/gi)];
   const homeId=fromHref(match,"EvSahibi"),awayId=fromHref(match,"Misafir");
   if(!time||scores.length!==1||!homeId||!awayId||!teams[homeId]||!teams[awayId]||homeId===awayId)continue;
   const [,dd,mm,yyyy,hour,minute]=time,local=`${yyyy}-${mm}-${dd}`;
   if(+yyyy!==season&&+yyyy!==season+1)continue;
   const wall=Date.parse(`${local}T${hour}:${minute}:00Z`),ts=wall-3*3_600_000;
   if(!Number.isFinite(ts)||new Date(wall).toISOString().slice(0,10)!==local||ts<now-day||ts>now+10*day)continue;
   const id="tff-"+scores[0][1],pair=homeId+"-"+awayId;
   // TFF announcement 51952: match 375078 continues its original October match.
   const resumeFrom=id==="tff-375078"&&pair==="3661-3593"&&ts===Date.parse("2026-12-10T12:30:00Z")?"56:30":undefined;
   const rawScore=clean(scores[0][2]);
   const goals=rawScore.match(/^(0|[1-9]\d?)\s*[-–]\s*(0|[1-9]\d?)$/u);
   // This source is schedule-only for normal fixtures. Accept the completed
   // continuation's aggregate score only for its exact identity and after the play window.
   const score:[number,number]|null=resumeFrom&&goals&&now>=ts+90*60_000?[+goals[1],+goals[2]]:null;
   // Keep normal fixtures when a number appears in the schedule. That
   // column alone does not identify full time for a normal match.
   if(rawScore!=="-"&&(!goals||+goals[1]>30||+goals[2]>30||id==="tff-375078"&&!resumeFrom))continue;
   const fixture:Fixture={id,home:teams[homeId],away:teams[awayId],kickoff:new Date(ts).toISOString(),score,...(resumeFrom?{resumeFrom}:{}),
    sourceUrl:"https://www.tff.org/Default.aspx?pageID=29&macID="+scores[0][1]};
   const previous=rows.get(id);
   if(previous&&(previous.pair!==pair||previous.fixture.kickoff!==fixture.kickoff||
    (previous.fixture.score&&score&&previous.fixture.score.join("-")!==score.join("-"))))rejected.add(id);
   else if(!previous?.fixture.score||score)rows.set(id,{fixture,pair});
  }
 }
 const all=[...rows.values()];
 return all.filter(({fixture,pair})=>!rejected.has(fixture.id)&&all.filter(x=>x.pair===pair).length===1)
  .map(x=>x.fixture).sort((a,b)=>a.kickoff.localeCompare(b.kickoff)||a.id.localeCompare(b.id));
}

export const firstLeagueFixturePage="https://www.tff.org/Default.aspx?pageId=142";

// The league's own schedule remains available when the cross-league widget is empty.
export function parseFirstLeagueFixturePage(html:string,season:number,now:number):Fixture[]{
 if(html.length>maxBytes||!Number.isFinite(now)||
    !html.includes(`Trendyol 1. Lig ${season}-${season+1} Sezonu Fikst`))return [];
 const dates=[...html.matchAll(/<span id="([\w]+_dtlHaftaninMaclari_ctl\d+)_lblTarih">(\d{2})\.(\d{2})\.(\d{4})<\/span>/gi)];
 if(dates.length>24)return [];
 const rows=new Map<string,Fixture>(), rejected=new Set<string>();
 for(const [i,date] of dates.entries()){
  const [,prefix,dd,mm,yyyy]=date;
  const block=html.slice(date.index!+date[0].length,dates[i+1]?.index??date.index!+5000);
  const time=block.match(new RegExp('<span id="'+prefix+'_lblSaat">([01]\\d|2[0-3]):([0-5]\\d)</span>'));
  const link=(suffix:string,page:number,param:string)=>block.match(new RegExp('<a href="Default\\.aspx\\?pageId='+page+'(?:&amp;|&)'+param+'=(\\d{1,9})" id="'+prefix+'_'+suffix+'"','i'))?.[1];
  const home=link('A2',28,'kulupID'),away=link('A5',28,'kulupID'),id=link('A3',29,'macId');
  if(!time||!id||!home||!away||!teams[home]||!teams[away]||home===away||
     id!==link('A8',29,'macId')||(+yyyy!==season&&+yyyy!==season+1))continue;
  const local=`${yyyy}-${mm}-${dd}`, wall=Date.parse(`${local}T${time[1]}:${time[2]}:00Z`),ts=wall-3*3_600_000;
  if(!Number.isFinite(ts)||new Date(wall).toISOString().slice(0,10)!==local||ts<now-day||ts>now+10*day)continue;
  // Do not repurpose either a continuation or a scoreboard value as a normal full-time result.
  if(id==="375078")continue;
  const fixture:Fixture={id:"tff-"+id,home:teams[home],away:teams[away],kickoff:new Date(ts).toISOString(),score:null,
   sourceUrl:"https://www.tff.org/Default.aspx?pageID=29&macID="+id};
  const prior=rows.get(id);
  if(prior&&(prior.home!==fixture.home||prior.away!==fixture.away||prior.kickoff!==fixture.kickoff))rejected.add(id);
  rows.set(id,fixture);
 }
 return [...rows].filter(([id])=>!rejected.has(id)).map(([,row])=>row)
  .sort((a,b)=>a.kickoff.localeCompare(b.kickoff)||a.id.localeCompare(b.id));
}

export async function readFirstLeagueSchedule(league:League,season:number,request:typeof fetch,now:number):Promise<Feed>{
 let fixtures:Fixture[]=[],fetchedAt=new Date(now).toISOString(),name="TFF · resmî 1. Lig programı",corroboration:string|undefined, sourceUrl=firstLeagueProgram;
 try{
  const response=await request(firstLeagueProgram,{signal:AbortSignal.timeout(8000),cache:"no-store",redirect:"error"});
  if(response.ok&&(!response.url||response.url===firstLeagueProgram)){
   const bytes=await response.arrayBuffer();
   if(bytes.byteLength<=maxBytes){
    // TFF uses Windows-1254, but only ASCII addresses, classes, dates and league headers are parsed.
    fixtures=parseFirstLeagueProgram(new TextDecoder().decode(bytes),season,now);
   }
  }
 }catch{}
 if(!fixtures.length){
  try{
   const response=await request(firstLeagueFixturePage,{signal:AbortSignal.timeout(5000),cache:"no-store",redirect:"error"});
   if(response.ok&&(!response.url||response.url===firstLeagueFixturePage)){
    const bytes=await response.arrayBuffer();
    if(bytes.byteLength<=maxBytes)fixtures=parseFirstLeagueFixturePage(new TextDecoder().decode(bytes),season,now);
   }
   if(fixtures.length){sourceUrl=firstLeagueFixturePage;name="TFF · 1. Lig lig fikstürü";}
  }catch{}
 }
 // Only fall back to the newest independently checked schedule within 24 hours.
 for(const round of [round19,currentRound]){
  if(fixtures.length)break;
  const roundChecked=Date.parse(round.checkedAt);
  if(round.season!==season||now<roundChecked||now-roundChecked>day)continue;
  fixtures=(round.fixtures as Fixture[]).filter(row=>Date.parse(row.kickoff)>=now-day);
  if(fixtures.length){fetchedAt=round.checkedAt;sourceUrl=firstLeagueFixturePage;name="TFF · son doğrulanan lig fikstürü";}
 }
 const checked=Date.parse(snapshot.checkedAt);
 const backup=snapshot.season===season&&now>=checked?(snapshot.fixtures as Fixture[])
  .filter(row=>Date.parse(row.kickoff)>=now-day&&Date.parse(row.kickoff)<=now+10*day):[];
 if(backup.length&&now-checked<=day){
  if(!fixtures.length){
   fixtures=backup;
   fetchedAt=snapshot.checkedAt;
   name="TFF · son doğrulanan 1. Lig programı";
  }else{
   // A stale weekly page can regress a verified continuation to a bare dash.
   // Do not use backup scores to create matches or override a newer explicit score.
   fixtures=fixtures.map(row=>{
    if(!row.resumeFrom||row.score)return row;
    const verified=backup.find(candidate=>candidate.score&&candidate.resumeFrom===row.resumeFrom&&
     candidate.id===row.id&&candidate.home===row.home&&candidate.away===row.away&&candidate.kickoff===row.kickoff);
    return verified??row;
   });
  }
 }
 if(!fixtures.length&&now-checked<=7*day){
  const confirmed=await readCorroboratedSchedule(league,season,request,now,backup);
  if(confirmed){fixtures=confirmed.fixtures;corroboration=confirmed.url;name="TFF arşivi · güncel programla eşleşti";}
 }
 // This independently rechecked match detail remains available even when
 // the weekly program and the fixture/results mirror both miss the occurrence.
 const sariyer=backup.find(row=>row.id==="tff-318264");
 const sariyerChecked=Date.parse("2026-12-13T18:12:00.000Z");
 if(sariyer&&now>=sariyerChecked&&now<sariyerChecked+day&&
    !fixtures.some(row=>row.id===sariyer.id||
     (normalize(row.home)===normalize(sariyer.home)&&normalize(row.away)===normalize(sariyer.away)))){
  if(!fixtures.length){fetchedAt=new Date(sariyerChecked).toISOString();name="TFF · son doğrulanan maç detayı";}
  fixtures=[...fixtures,sariyer];
 }
 const source={name,url:sourceUrl,
  ...(corroboration?{upstream:{name:"open-matchday · fikstür",url:corroboration}}:{})};
 const feed={league,season,fixtures,source,fetchedAt,partial:true};
 const current=applyOfficialScoreEvidence(feed,now);
 // A finished occurrence verified by exact match ID and kickoff must not vanish
 // when the live program and both mirror tables happen to omit it.
 const verified=applyOfficialScoreEvidence({...feed,fixtures:backup.filter(row=>!row.score&&!row.resumeFrom)},now);
 const restored=verified.fixtures.filter(row=>row.regularTimeVerified&&row.score&&
  !current.fixtures.some(existing=>existing.id===row.id||
   (Math.abs(Date.parse(existing.kickoff)-Date.parse(row.kickoff))<2*day&&
    normalize(existing.home)===normalize(row.home)&&normalize(existing.away)===normalize(row.away))));
 if(!current.fixtures.length&&!restored.length)throw Error("1. Lig fikstürü doğrulanamadı.");
 return attachMatchDetails({...current,fixtures:[...current.fixtures,...restored],
  ...(!current.fixtures.length?{source:{...source,name:"TFF · doğrulanmış 1. Lig sonuç kayıtları"}}:{})},now);
}
