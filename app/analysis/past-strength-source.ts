import Papa from "papaparse";
import {sameTeam,teamKey} from "./fixtures";
import type {Feed,Fixture,Score} from "./fixtures";
import {readCountPair} from "./count-source-fields";
import {archivedStrength} from "./past-strength";
import type {StrengthHistory} from "./past-strength";

const extensionCodes={
  "GER_2_2-bundesliga": "D2",
  "ENG_3_league-one": "E2",
  "ENG_4_league-two": "E3",
  "ENG_5_national-league": "EC",
  "FRA_2_ligue-2": "F2",
  "ITA_2_serie-b": "I2",
  "SCO_2_championship": "SC1",
  "SCO_3_league-one": "SC2",
  "SCO_4_league-two": "SC3",
  "ESP_2_segunda-division": "SP2"
} as const;
export const historyCodes:Readonly<Record<string,string>>={
  ...extensionCodes,
  "ENG_1_premier-league":"E0",
  "ENG_2_championship":"E1","GER_1_bundesliga":"D1","ITA_1_serie-a":"I1","ESP_1_la-liga":"SP1",
  "FRA_1_ligue-1":"F1","TUR_1_super-lig":"T1","BEL_1_pro-league":"B1","NED_1_eredivisie":"N1",
  "GRE_1_super-league":"G1","SCO_1_premiership":"SC0","POR_1_primeira-liga":"P1",
};

// Provider spellings are local to the given competition, never global team aliases.
const names:Record<string,Record<string,string>>={
  SC2:{"Airdrie Utd":"Airdrieonians","Queen of Sth":"Queen of South"},
  SC3:{"Elgin":"Elgin City","Forfar":"Forfar Athletic","Annan Athletic":"Annan"},
  D2:{"Bochum": "VfL Bochum", "Hertha": "Hertha BSC", "Darmstadt": "SV Darmstadt 98", "Heidenheim": "1. FC Heidenheim 1846", "Osnabruck": "VfL Osnabrück", "Karlsruhe": "Karlsruher SC", "Bielefeld": "DSC Arminia Bielefeld", "Magdeburg": "1. FC Magdeburg", "Braunschweig": "Eintracht Braunschweig", "Wolfsburg": "VfL Wolfsburg", "Kaiserslautern": "1. FC Kaiserslautern", "Cottbus": "Energie Cottbus", "Hannover": "Hannover 96", "Nurnberg": "1. FC Nürnberg", "Dresden": "Dynamo Dresden", "St Pauli": "FC St. Pauli", "Greuther Furth": "SpVgg Greuther Fürth"},
  E2:{"Leicester": "Leicester City", "Oxford": "Oxford United", "Milton Keynes Dons": "MK Dons", "Luton": "Luton Town", "Wycombe": "Wycombe Wanderers", "Bradford": "Bradford City", "Peterboro": "Peterborough United", "Burton": "Burton Albion", "Cambridge": "Cambridge United", "Wigan": "Wigan Athletic", "Huddersfield": "Huddersfield Town", "Sheffield Weds": "Sheffield Wednesday", "Mansfield": "Mansfield Town", "Doncaster": "Doncaster Rovers", "Plymouth": "Plymouth Argyle", "Stockport": "Stockport County"},
  E3:{"Oldham": "Oldham Athletic", "Accrington": "Accrington Stanley", "Colchester": "Colchester United", "Salford": "Salford City", "Cheltenham": "Cheltenham Town", "Rotherham": "Rotherham United", "Crewe": "Crewe Alexandra", "Grimsby": "Grimsby Town", "Exeter": "Exeter City", "Northampton": "Northampton Town", "Swindon": "Swindon Town", "Tranmere": "Tranmere Rovers", "Shrewsbury": "Shrewsbury Town", "York": "York City", "Bristol Rvs": "Bristol Rovers"},
  EC:{"Southend": "Southend United", "Boston Utd": "Boston United", "Aldershot": "Aldershot Town", "Carlisle": "Carlisle United", "Forest Green": "Forest Green Rovers", "Halifax": "FC Halifax Town", "Fylde": "AFC Fylde", "Harrogate": "Harrogate Town", "Solihull": "Solihull Moors", "Hartlepool": "Hartlepool United", "Hornchurch": "AFC Hornchurch", "Kidderminster": "Kidderminster Harriers", "Scunthorpe": "Scunthorpe United", "Yeovil": "Yeovil Town", "Sutton": "Sutton United"},
  F2:{"Boulogne": "US Boulogne CO", "Nancy": "AS Nancy Lorraine", "Clermont": "Clermont Foot 63", "Reims": "Stade de Reims", "Dunkerque": "USL Dunkerque", "Grenoble": "Grenoble Foot 38", "Metz": "FC Metz", "Guingamp": "En Avant Guingamp", "Montpellier": "Montpellier Hérault SC", "Dijon": "Dijon FCO", "Nantes": "FC Nantes", "Red Star": "Red Star FC", "Annecy": "FC Annecy", "Rodez": "Rodez Aveyron Football", "Laval": "Stade Lavallois MFC", "Sochaux": "FC Sochaux-Montbéliard", "St Etienne": "AS Saint-Étienne"},
  I2:{"Avellino": "US Avellino", "Verona": "Hellas Verona"},
  SC1:{"Ayr": "Ayr United", "Inverness C": "Inverness Caledonian Thistle", "Dunfermline": "Dunfermline Athletic", "Queens Park": "Queen's Park", "Morton": "Greenock Morton", "Partick": "Partick Thistle", "Raith Rvs": "Raith Rovers"},
  SP2:{"Sociedad B": "Real Sociedad II", "Castellon": "Castellón", "Andorra": "FC Andorra", "Cadiz": "Cádiz", "Celta B": "RC Celta Fortuna", "Oviedo": "Real Oviedo", "Valladolid": "Real Valladolid", "Cordoba": "Córdoba", "Leganes": "Leganés", "Sp Gijon": "Sporting Gijón", "Sabadell": "CD Sabadell", "Almeria": "Almería"},
  D1:{"M'gladbach":"Borussia Mönchengladbach","Ein Frankfurt":"Eintracht Frankfurt"},
  SP1:{Vallecano:"Rayo Vallecano",Santander:"R. Racing Club",Espanol:"RCD Espanyol de Barcelona",
    "La Coruna":"RC Deportivo","Ath Madrid":"Atlético de Madrid",Sociedad:"Real Sociedad"},
  F1:{Strasbourg:"RC Strasbourg Alsace",Angers:"Angers SCO","Paris SG":"Paris Saint-Germain"},
  T1:{Buyuksehyr:"Istanbul Basaksehir",Goztep:"Göztepe"},
  E1:{Blackburn:"Blackburn Rovers",Bolton:"Bolton Wanderers",Preston:"Preston North End",Charlton:"Charlton Athletic",
    Derby:"Derby County",Lincoln:"Lincoln City",Norwich:"Norwich City","West Brom":"West Bromwich Albion",
    QPR:"Queens Park Rangers",Stoke:"Stoke City",Swansea:"Swansea City",Birmingham:"Birmingham City",Cardiff:"Cardiff City"},
  B1:{Kortrijk:"KV Kortrijk",Standard:"Standard Liege","St Truiden":"Sint-Truidense","St. Gilloise":"Union St.-Gilloise",
    Gent:"KAA Gent",Mechelen:"KV Mechelen",Charleroi:"Royal Charleroi SC","Oud-Heverlee Leuven":"OH Leuven",
    Waregem:"Zulte-Waregem",Genk:"Racing Genk",Beveren:"Waasland-Beveren"},
  N1:{Nijmegen:"N.E.C. Nijmegen","For Sittard":"Fortuna Sittard","AZ Alkmaar":"AZ","Den Haag":"ADO Den Haag",Zwolle:"PEC Zwolle"},
  G1:{Olympiakos:"Olympiacos",Levadeiakos:"Levadiakos","Asteras Tripolis":"Asteras Tripoli"},
  SC0:{Hearts:"Heart of Midlothian"},
  P1:{Maritimo:"Marítimo M.",Guimaraes:"Vitória SC",Estrela:"Estrela Amadora","Sp Lisbon":"Sporting CP",
    "Sp Braga":"SC Braga","Academico Viseu":"Académico",Nacional:"CD Nacional"},
};

const day=86_400_000;
const clock=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/London",year:"numeric",month:"2-digit",day:"2-digit",
  hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
export function ukKickoff(date:string,time:string) {
  if(!/^\d\d\/\d\d\/\d{4}$/.test(date)||!/^\d\d:\d\d$/.test(time))return NaN;
  const stamp=date.split("/").reverse().join("-")+"T"+time;
  const utc=Date.parse(stamp+":00Z");
  if(!Number.isFinite(utc))return NaN;
  const hits=[utc,utc-3_600_000].filter(t=>clock.format(t).replace(" ","T")===stamp);
  return hits.length===1?hits[0]:NaN;
}

type Row=Record<string,string>;
function matches(values:Score|undefined|null,row:Row,h:string,a:string){
  return !!values&&[row[h],row[a]].every((n,i)=>/^\d{1,2}$/.test(n)&&Number(n)===values[i]);
}
function sameTime(fixture:Fixture,uk:number,row:Row){
  const diff=uk-Date.parse(fixture.kickoff);
  if(diff===0)return true;
  // Some result exports use a fixed +1 clock in winter. This exception is
  // only for historical results with matching periods and all ten statistics.
  if(diff!==3_600_000||new Date(uk).toISOString().slice(11,16)!==row.Time)return false;
  return matches(fixture.halfScore,row,"HTHG","HTAG")&&matches(fixture.shots,row,"HST","AST")&&
    matches(readCountPair(fixture.counts??{},"corners"),row,"HC","AC")&&
    matches(readCountPair(fixture.counts??{},"yellow"),row,"HY","AY")&&
    matches(readCountPair(fixture.counts??{},"red"),row,"HR","AR");
}
function prices(row:Row){
  const values=["AvgH","AvgD","AvgA","Avg>2.5","Avg<2.5"].map(k=>/^\d+(?:\.\d+)?$/.test(row[k])?Number(row[k]):NaN);
  if(!values.every(v=>Number.isFinite(v)&&v>1&&v<1000))return null;
  const margin=(odds:number[])=>odds.reduce((s,v)=>s+1/v,0);
  return [margin(values.slice(0,3)),margin(values.slice(3))].every(m=>m>=.98&&m<=1.2)?values:null;
}

export function resultTeamName(slug:string,name:string) {
  if(slug!=="SCO_3_league-one"&&slug!=="SCO_4_league-two")return name;
  const mapping=names[historyCodes[slug]];
  return Object.hasOwn(mapping,name)?mapping[name]:name;
}

export function matchingHistory(feed:Feed,csv:string,observedAt:number){
  const code=historyCodes[feed.league.slug];
  if(!code||feed.league.cup||!Number.isFinite(observedAt)||csv.length>1_000_000)return [];
  const parsed=Papa.parse<Row>(csv,{header:true,skipEmptyLines:"greedy"});
  if(parsed.errors.length||parsed.data.length>700||!parsed.meta.fields?.includes("FTR"))return [];
  const aliases=names[code]??{};
  const providerTeam=(s:string)=>Object.hasOwn(aliases,s)?aliases[s]:s;
  const days=new Map<string,Fixture[]>();
  for(const row of feed.shotHistory?.fixtures??feed.fixtures){
    const kickoff=Date.parse(row.kickoff);
    if(!row.score||row.dateOnly||row.live||row.postponed||row.neutral||row.knockoutStage||row.promotionPlayoff||
      row.regularTimeVerified===false||!(kickoff+3*3_600_000<=observedAt)||
      row.scoreObservedAt&&!(Date.parse(row.scoreObservedAt)<=observedAt))continue;
    const key=new Date(kickoff).toISOString().slice(0,10);
    const group=days.get(key)??[];
    group.push(row);
    days.set(key,group);
  }
  type Link={fixture:Fixture;row:Row;kickoff:number;odds:number[]|null};
  const matched=new Map<string,Link|null>();
  for(const row of parsed.data){
    const kickoff=ukKickoff(row.Date,row.Time);
    if(row.Div!==code||!row.HomeTeam||!row.AwayTeam||!(kickoff>=Date.UTC(feed.season,6,1)&&
       kickoff<Date.UTC(feed.season+1,6,1)&&kickoff+3*3_600_000<=observedAt))continue;
    const date=new Date(kickoff).toISOString().slice(0,10);
    const home=providerTeam(row.HomeTeam),away=providerTeam(row.AwayTeam);
    const hits=days.get(date)?.filter(f=>sameTeam(home,f.home)&&sameTeam(away,f.away)&&!sameTeam(f.home,f.away));
    if(hits?.length!==1)continue;
    const f=hits[0],score=f.score!;
    const id=JSON.stringify([date,teamKey(f.home),teamKey(f.away)]);
    if(matched.has(id)||!matches(score,row,"FTHG","FTAG")||!sameTime(f,kickoff,row)||
      row.FTR!==(score[0]>score[1]?"H":score[0]<score[1]?"A":"D"))matched.set(id,null);
    else matched.set(id,{fixture:f,row,kickoff,odds:prices(row)});
  }
  return [...matched.values()].filter((item):item is Link=>item!==null);
}

// Poisson inverse of P(goals >= 3) for a two-way margin-normalized price.
function impliedRate(over:number){
  let lo=0,hi=16;
  for(let i=0;i<46;i++){
    const mid=(lo+hi)/2;
    if(1-Math.exp(-mid)*(1+mid+mid*mid/2)<over)lo=mid;else hi=mid;
  }
  return (lo+hi)/2;
}

type PowerRow={home:string;away:string;kickoff:number;score:Score;odds:number[]};
export function fitHistoricalStrength(rows:PowerRow[],asOf:number) {
  const games=rows.filter(r=>r.kickoff<asOf);
  const teams=[...new Set(games.flatMap(r=>[r.home,r.away]))].sort();
  if(games.length<30||teams.length<4||teams.length>40)return null;
  const ids=new Map(teams.map((k,i)=>[k,i+1]));
  const n=teams.length+1;
  const sample=new Array<number>(n).fill(0);
  const observations=games.map(r=>{
    const h=ids.get(r.home)!,a=ids.get(r.away)!;
    sample[h]++;sample[a]++;
    const [one,,two,over,under]=r.odds;
    const weight=Math.exp((Math.floor(r.kickoff/day)-asOf/day)/90);
    return {h,a,weight,power:Math.log(two/one),tempo:Math.log(impliedRate(under/(over+under)))};
  });
  function solve(field:"power"|"tempo",direction:number,ridge:number,prior:number){
    // Positive diagonal regularization makes the normal equations positive definite.
    const matrix=Array.from({length:n},(_,i)=>{
      const row=new Float64Array(n+1);
      row[i]=i===0?16:ridge;
      return row;
    });
    matrix[0][n]=16*prior;
    for(const row of observations){
      const terms=[[0,1],[row.h,1],[row.a,direction]];
      for(const [i,x] of terms){
        for(const [j,y] of terms)matrix[i][j]+=row.weight*x*y;
        matrix[i][n]+=row.weight*x*row[field];
      }
    }
    for(let i=0;i<n;i++){
      const pivot=matrix[i][i];
      for(let j=i;j<=n;j++)matrix[i][j]/=pivot;
      for(let other=0;other<n;other++)if(other!==i){
        const scale=matrix[other][i];
        for(let j=i;j<=n;j++)matrix[other][j]-=scale*matrix[i][j];
      }
    }
    return matrix.map(r=>r[n]);
  }
  const power=solve("power",-1,1,.36),tempo=solve("tempo",1,2,Math.log(2.65));
  const proof=games.map(r=>[Math.floor(r.kickoff/day),ids.get(r.home)!,ids.get(r.away)!,...r.score].join("."));
  return {asOf,proof,through:Math.max(...games.map(x=>x.kickoff)),sample:games.length,advantage:power[0],tempo:tempo[0],
    teams:Object.fromEntries(teams.map((k,i)=>[k,[sample[i+1],power[i+1],tempo[i+1]] as [number,number,number]]))};
}

export function buildStrengthHistory(feed:Feed,csv:string,source:string,digest:string,observedAt:number,asOf:number):StrengthHistory|null{
  if(!(asOf<=observedAt&&asOf%day===0)||!Number.isFinite(observedAt))return null;
  const pairs=matchingHistory(feed,csv,observedAt);
  const rows=pairs.flatMap(({fixture,odds,kickoff})=>odds&&kickoff<asOf?
    [{home:teamKey(fixture.home),away:teamKey(fixture.away),score:fixture.score!,odds,kickoff}]:[]);
  const eligible=(feed.shotHistory?.fixtures??feed.fixtures).filter(r=>r.score&&Date.parse(r.kickoff)<asOf).length;
  if(rows.length<.85*eligible)return null;
  const fitted=fitHistoricalStrength(rows,asOf);
  return fitted?{...fitted,source,digest,observedAt,slug:feed.league.slug,season:feed.season}:null;
}

type PriceFile={source:string;digest:string;observedAt:number;csv:string};
const files=new Map<string,{expires:number;promise:Promise<PriceFile|null>}>();

// The first validated sample ships with the app. Later refreshes run alongside
// the usual league request. Only fitted team coefficients cross the API boundary.
export function readPriceFile(slug:string,season:number,request:typeof fetch,now:number) {
  const code=historyCodes[slug];
  const base=archivedStrength(slug);
  if(!code||!base||typeof window!=="undefined"||season!==base.season||
    now<base.observedAt+3*day||now>=Date.UTC(season+1,6,1))return null;
  const project=Object.hasOwn(extensionCodes,slug)?"kzlmry":"Char2mant";
  const source="https://raw.githubusercontent.com/"+project+"/futbol-veri-aynasi/main/data/fd/2627/"+code+".csv";
  const prior=files.get(source);
  if(prior&&prior.expires>now)return prior.promise;
  const promise=Promise.resolve().then(()=>request(source,{signal:AbortSignal.timeout(1200),credentials:"omit",redirect:"error"}))
    .then(async response=>{
      if(!response.ok||Number(response.headers.get("content-length"))>1_000_000)return null;
      const data=await response.arrayBuffer();
      if(!data.byteLength||data.byteLength>1_000_000)return null;
      const observedAt=Date.now();
      const hash=await crypto.subtle.digest("SHA-256",data);
      const digest=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
      return {source,digest,observedAt,csv:new TextDecoder("utf-8",{fatal:true}).decode(data)};
    }).catch(()=>null);
  files.set(source,{expires:now+5*60_000,promise});
  void promise.then(value=>{if(value&&files.get(source)?.promise===promise)files.set(source,{expires:now+6*3_600_000,promise});});
  return promise;
}

export async function enrichStrength(feed:Feed,source:ReturnType<typeof readPriceFile>):Promise<Feed> {
  if(!source)return feed;
  try{
    const data=await source;
    if(!data)return feed;
    const asOf=Math.floor(data.observedAt/day)*day-6*day;
    const history=buildStrengthHistory(feed,data.csv,data.source,data.digest,data.observedAt,asOf);
    const base=archivedStrength(feed.league.slug);
    if(history&&base&&history.through>base.through&&history.sample>=base.sample)return {...feed,strengthHistory:history};
  }catch{/* Supplemental information can never make a fixture unavailable. */}
  return feed;
}
