import {sameTeam} from "../app/analysis/fixtures";
import type {Fixture,Score} from "../app/analysis/fixtures";

export const northernPremierSlug="ENG_7_northern-premier-league";
const origin="https://www.thenpl.co.uk", minute=60_000;
const longDay=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",weekday:"long",day:"numeric",month:"long",year:"numeric"});
const shortDay=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",weekday:"short",day:"numeric",month:"short",year:"numeric"});
const hour=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const text=(s:string)=>s.replace(/<[^>]*>/g,"").replace(/&amp;/g,"&").replace(/&#(?:x27|39);|&apos;/gi,"'").replace(/&nbsp;/g," ").trim();
const organizerAliases=new Map([
 ["hyde","Hyde United"],["ashton utd","Ashton United"],["gainsborough","Gainsborough Trinity"],["alfreton","Alfreton Town"],
]);
const name=(s:string)=>organizerAliases.get(s.toLowerCase())??s;
const same=(a:string,b:string)=>sameTeam(name(a),name(b));
const pending=(f:Fixture,now:number)=>!f.score&&!f.dateOnly&&!f.postponed&&now-Date.parse(f.kickoff)>=90*minute&&now-Date.parse(f.kickoff)<=36*60*minute;
async function page(path:string,request:typeof fetch){
 try{
  const r=await request(origin+path,{signal:AbortSignal.timeout(4300),cache:"no-store",redirect:"error"});
  if(!r.ok||r.url&&r.url!==origin+path)return "";
  const html=await r.text();
  return html.length<=1_800_000?html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,""):"";
 }catch{return "";}
}

function listed(html:string,fixture:Fixture):string[]{
 const kickoff=Date.parse(fixture.kickoff);
 const days=html.split(/<h4 class="fixture-match-list-by-competition__date-title">([^<]+)<\/h4>/);
 const matches=new Set<string>();
 for(let i=1;i<days.length;i+=2){
  if(text(days[i])!==longDay.format(kickoff).replace(",",""))continue;
  const divisions=days[i+1].split(/<h4 class="fixture-match-list-by-competition__competition-title">\s*<span[^>]*>([^<]+)<\/span>\s*<\/h4>/);
  for(let j=1;j<divisions.length;j+=2){
   if(text(divisions[j])!=="Premier Division")continue;
   for(const row of divisions[j+1].matchAll(/<li class="fixture-match-list__item">([\s\S]*?)<\/li>/g)){
    const data=row[1];
    const id=data.match(/class="fixture-match__score-link" href="(\/match\/[a-f0-9]{24})"/)?.[1];
    const teams=Array.from(data.matchAll(/class="fixture-match__team-name"[^>]*>([^<]+)<\/span>/g),v=>text(v[1]));
    if(id&&teams.length===2&&same(fixture.home,teams[0])&&same(fixture.away,teams[1]))matches.add(id);
   }
  }
 }
 return [...matches];
}

function settled(html:string,fixture:Fixture):Score|null{
 const kickoff=Date.parse(fixture.kickoff);
 const division=html.match(/class="match-details__strap[^"]*">([^<]+)<\/div>/)?.[1];
 const dateTime=html.match(/class="match-details__meta [^"]*"><span>Match \d+<\/span><span>([^<]+)<\/span><span>([^<]+)<\/span>/);
 if(division!=="Premier Division"||!dateTime||text(dateTime[1])!==shortDay.format(kickoff).replace(",","").replace("Sept","Sep")||
  text(dateTime[2])!==hour.format(kickoff))return null;
 const main=html.split('class="match-details__main"')[1]?.split('class="match-details__tabs"')[0]??"";
 const teams=Array.from(main.matchAll(/class="match-details__team-name [^"]*"[^>]*>([^<]+)<\/a>/g),v=>text(v[1]));
 if(teams.length!==2||!same(fixture.home,teams[0])||!same(fixture.away,teams[1]))return null;
 if(!/class="match-details__pill [^"]*">FT<\/div>/.test(main))return null;
 const score=main.match(/class="match-details__score [^"]*">\s*(\d{1,2})\s*-\s*(\d{1,2})\s*<\/div>/);
 return score&&+score[1]<=30&&+score[2]<=30?[+score[1],+score[2]]:null;
}

export async function readNorthernPremierFinals(fixtures:Fixture[],request:typeof fetch,now:number){
 const candidates=fixtures.filter(f=>pending(f,now));
 if(!candidates.length)return fixtures;
 const calendar=await page("/results",request);
 const verified=new Map<Fixture,Fixture>();
 const found=candidates.map(f=>({fixture:f,paths:listed(calendar,f)})).filter(x=>x.paths.length===1).slice(0,12);
 await Promise.all(found.map(async ({fixture,paths:[path]})=>{
  const score=settled(await page(path,request),fixture);
  if(score)verified.set(fixture,{...fixture,score,live:undefined,regularTimeVerified:true,
   scoreObservedAt:new Date(now).toISOString(),sourceUrl:origin+path});
 }));
 return verified.size?fixtures.map(f=>verified.get(f)??f):fixtures;
}
