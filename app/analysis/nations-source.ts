import type {Feed,Fixture,League,Score} from "./fixtures";

export const nationsLeagueId = "uefa-nations";
const competition = "2014";
const fixturesPage = "https://www.uefa.com/uefanationsleague/fixtures-results/";

type UefaTeam = {internationalName?:string;teamCode?:string;isPlaceHolder?:boolean};
type UefaMatch = {
  id?:string;
  competition?:{id?:string};
  seasonYear?:string;
  type?:string;
  status?:string;
  group?:{league?:{metaData?:{leagueShortName?:string}}};
  kickOffTime?:{dateTime?:string};
  homeTeam?:UefaTeam;
  awayTeam?:UefaTeam;
  score?:{regular?:{home?:number;away?:number}};
};

export function nationsEdition(season:number) {
  return season - season%2;
}

function teamName(team:UefaTeam|undefined) {
  if (team?.isPlaceHolder||typeof team?.internationalName!=="string") return "";
  const name=team.internationalName.trim().normalize("NFC");
  return team.teamCode==="TUR"?"Türkiye":name.length<=100?name:"";
}

export function parseNationsLeague(data:unknown,season:number):Fixture[] {
  if (!Array.isArray(data)||data.length>250) throw new Error("Beklenmeyen UEFA fikstür biçimi");
  const fixtures=new Map<string,Fixture>();
  const conflicts=new Set<string>();
  for (const entry of data) {
    if (!entry||typeof entry!=="object") continue;
    const row=entry as UefaMatch;
    const tier=row.group?.league?.metaData?.leagueShortName;
    if (row.competition?.id!==competition||row.seasonYear!==String(season+1)||row.type!=="GROUP_STAGE"||
        !/^[0-9]{1,12}$/.test(row.id??"")||!/^(?:LA|LB|LC|LD)$/.test(tier??"")) continue;
    if (!["UPCOMING","LIVE","FINISHED"].includes(row.status??"")) continue;
    const kickoff=row.kickOffTime?.dateTime;
    const home=teamName(row.homeTeam), away=teamName(row.awayTeam);
    if (!kickoff||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(kickoff)||
        !Number.isFinite(Date.parse(kickoff))||!home||!away||home===away) continue;
    const regular=row.score?.regular;
    const score:Score|null=row.status==="FINISHED"&&regular&&
      [regular.home,regular.away].every(goals=>Number.isInteger(goals)&&goals!>=0&&goals!<=30)
      ? [regular.home!,regular.away!] : null;
    const id=`${nationsLeagueId}-${season}-${row.id}`;
    const next={id,kickoff:new Date(kickoff).toISOString(),home,away,score,division:tier};
    const prior=fixtures.get(id);
    if (prior&&JSON.stringify(prior)!==JSON.stringify(next)) conflicts.add(id);
    fixtures.set(id,next);
  }
  return [...fixtures.values()].filter(fixture=>!conflicts.has(fixture.id));
}

export async function readNationsLeague(league:League,season:number,request:typeof fetch=fetch):Promise<Feed> {
  const upstream=`https://match.uefa.com/v5/matches?competitionId=${competition}&seasonYear=${season+1}&limit=250&offset=0`;
  const response=await request(upstream,{credentials:"omit",signal:AbortSignal.timeout(10_000)});
  if (!response.ok) throw new Error("UEFA fikstür kaynağı yanıt vermedi");
  const body=await response.text();
  if (body.length>7_000_000) throw new Error("UEFA fikstür yanıtı beklenenden büyük");
  const fixtures=parseNationsLeague(JSON.parse(body),season);
  if (!fixtures.length) throw new Error("UEFA Uluslar Ligi fikstürü bulunamadı");
  return {league,season,fixtures,source:{name:"UEFA",url:fixturesPage},fetchedAt:new Date().toISOString()};
}
