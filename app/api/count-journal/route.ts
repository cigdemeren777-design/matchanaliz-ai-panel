import {and,desc,eq} from "drizzle-orm";
import {z} from "zod";
import {getDb} from "../../../db";
import {countJournalMatches,countJournalPicks} from "../../../db/schema";
import {countResultDelay,countRetention,enrollCountFixture,loadCountCandidate} from "../../../lib/count-journal-store";
import {readLimitedBody} from "../../../lib/request-body";
import {getChatGPTUser} from "../../chatgpt-auth";
import {countKinds,countMatchTotal,minimumCountMatches,recentFirstHalfCards,targetCountMatches} from "../../analysis/count-history";
import {countFixtureKey,countJournalMetrics,countLabels,journalKinds,teamShotJournalLine} from "../../analysis/count-journal";
import type {CountFixture,CountPick} from "../../analysis/count-journal";
import {leagueCardTotal,leagueCountForecast} from "../../analysis/league-count-history";
import {cardTotalCalibrationName} from "../../analysis/count-calibration";
import {calculateForecast} from "../../analysis/model";
import {teamShotForecast,teamShotSideValidated} from "../../analysis/team-shot-model";
import {estimateCountTotals} from "../../analysis/count-model";
import {over} from "../../analysis/set-pieces";
import {finalMatchCounts} from "../../analysis/final-counts";
import {canTrackFixture,canTrackLeague} from "../../analysis/tracking";
import {GET as detailHistory} from "../match-count-history/route";
import type {CountHistory} from "../../analysis/count-history";

export const dynamic="force-dynamic";
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
const fixtureInput=z.object({id:z.string().min(1).max(180),leagueId:z.string().min(1).max(80),season:z.number().int().min(2020).max(2100),
  home:z.string().min(1).max(90),away:z.string().min(1).max(90),kickoff:z.string().max(40).refine(value=>Number.isFinite(Date.parse(value)))}).strict();
const input=z.discriminatedUnion("action",[
  z.object({action:z.literal("recover"),fixture:fixtureInput}).strict(),
  z.object({action:z.literal("lock"),fixture:fixtureInput,kind:z.enum(journalKinds),
    line:z.number().min(.5).max(39.5).refine(line=>line%1===.5)}).strict(),
]);

export async function GET(request:Request) {
  const user=await getChatGPTUser();
  try{
    const db=getDb();
    const key=new URL(request.url).searchParams.get("key");
    const [match]=key&&key.length<=350?await db.select({resolved:countJournalMatches.resolved,checkedAt:countJournalMatches.checkedAt,
      done:countJournalMatches.done}).from(countJournalMatches).where(eq(countJournalMatches.key,key)).limit(1):[];
    const rows=user?await db.select({pick:countJournalPicks,fixture:countJournalMatches.fixture,result:countJournalMatches.resolved,done:countJournalMatches.done})
      .from(countJournalPicks).innerJoin(countJournalMatches,eq(countJournalPicks.matchKey,countJournalMatches.key))
      .where(eq(countJournalPicks.owner,user.userId)).orderBy(desc(countJournalPicks.lockedAt)).limit(500):[];
    const picks=rows.map(({pick,fixture,result,done})=>({
      fixture,matchKey:pick.matchKey,kind:pick.kind,line:pick.line,direction:pick.direction,p:pick.probability,
      model:pick.model,lockedAt:pick.lockedAt,league:fixture.leagueId,label:countLabels[pick.kind],outcome:result?.[pick.kind],done,
    }));
    return reply({signedIn:!!user,match,picks,metrics:countJournalMetrics(picks)});
  }catch{return reply({error:"Kart ve korner günlüğü yüklenemedi."},503);}
}

export async function POST(request:Request) {
  const user=await getChatGPTUser();
  if(!user)return reply({error:"Günlüğü kullanmak için giriş yap."},401);
  if(request.headers.get("origin")!==new URL(request.url).origin)return reply({error:"İstek kaynağı geçersiz."},403);
  const body=await readLimitedBody(request,2000);
  if(body.kind!=="ready")return reply({error:"Maç bilgisi okunamadı."},400);
  let data:unknown;
  try {data=JSON.parse(body.text);} catch {return reply({error:"Maç bilgisi okunamadı."},400);}
  const parsed=input.safeParse(data);
  if(!parsed.success)return reply({error:"Maç veya çizgi geçersiz."},400);
  const task=parsed.data,now=Date.now(),kickoff=Date.parse(task.fixture.kickoff);
  if(task.action==="recover"&&(kickoff+countResultDelay>now||kickoff+countRetention<=now)||
     task.action==="lock"&&(kickoff<=now||kickoff>now+40*86_400_000))return reply({error:"Maç bu işlem için uygun zaman aralığında değil."},422);
  try{
    const db=getDb();
    const candidate=await loadCountCandidate(task.fixture,undefined,task.action==="recover"?now:undefined);
    if(!candidate)return reply({error:"Aynı maç ve başlama saati doğrulanamadı."},422);
    const {fixture,feed}=candidate;
    const match:CountFixture={...task.fixture,home:fixture.home,away:fixture.away};
    if(task.action==="recover"){
      const evidence=finalMatchCounts(candidate,now,null)??{};
      if(countKinds.some(kind=>typeof evidence[kind]?.value!=="number"))await enrollCountFixture(db,match,now,evidence);
      return reply({ok:true});
    }
    if(fixture.score||!canTrackLeague(feed.league)||!canTrackFixture(feed.league,fixture))return reply({error:"Maç öncesi normal süre modeli gerekli."},422);
    const matchKey=countFixtureKey(match);
    const key=and(eq(countJournalPicks.owner,user.userId),eq(countJournalPicks.matchKey,matchKey),eq(countJournalPicks.kind,task.kind),eq(countJournalPicks.line,task.line));
    const saved=await db.select().from(countJournalPicks).where(key).get();
    if(saved)return reply({ok:true});
    const kind=task.kind;
    const shotSide=kind==="homeShots"?0:kind==="awayShots"?1:null;
    const goals=kind==="cards"||kind==="corners"||shotSide!==null?calculateForecast(candidate,now).forecast:null;
    const adjusted=kind==="cards"||kind==="corners"?goals?.setPieces?.[kind]:null;
    const strength=adjusted?.strengthBaseline?adjusted:undefined;
    const cards=goals&&!strength&&kind==="cards"?leagueCardTotal(candidate,now,[goals.homeGoals,goals.awayGoals]):null;
    const league=kind==="corners"||kind==="cornersFirstHalf"||kind==="cards"?strength??cards??leagueCountForecast(candidate,now)?.[kind]:null;
    let upper=league?over(league.total,task.line):undefined;
    let model=strength?"Lig temposu ve oyun verisi · 2026-12":cards?cardTotalCalibrationName:"Lig ve takım · negatif binom v122";
    if(shotSide!==null){
      const forecast=teamShotForecast(candidate,now,goals?[goals.homeGoals,goals.awayGoals]:undefined)?.[shotSide];
      if(task.line!==teamShotJournalLine||!forecast?.strengthAdjusted&&!teamShotSideValidated(feed.league.slug,shotSide))return reply({error:"Bu takım için doğrulanmış 4+ şut modeli yok."},422);
      upper=forecast?.probability;
      model=forecast?.strengthAdjusted?"Takım şutu ve rakip savunması · 2026-12":forecast?.calibrated?"Takım isabetli şut · bağlam v182":"Takım isabetli şut · lig ve takım geçmişi";
    }else if(upper===undefined){
      const url=new URL("/api/match-count-history",request.url);
      url.search=new URLSearchParams({league:feed.league.slug,home:fixture.home,away:fixture.away,kickoff:fixture.kickoff}).toString();
      const history=await (await detailHistory(new Request(url))).json() as CountHistory;
      const samples=kind==="cardsFirstHalf"?history.recent?.map(rows=>recentFirstHalfCards(rows,now).flatMap(row=>row.total===null?[]:[row.total])):
        history.teams?.map(rows=>rows.flatMap(row=>{const total=countMatchTotal(row,kind as typeof countKinds[number]);return total===null?[]:[total];}).slice(0,targetCountMatches));
      if(samples?.length===2&&samples.every(rows=>rows.length>=minimumCountMatches)){
        upper=estimateCountTotals(samples[0],samples[1],task.line).over;
        model="Doğrulanmış yakın maçlar · Poisson";
      }
    }
    if(upper===undefined||!Number.isFinite(upper)||upper<0||upper>1)return reply({error:"Kilit için doğrulanmış örneklem yetersiz."},422);
    await enrollCountFixture(db,match,kickoff+countResultDelay);
    const lockedAt=Date.now();
    if(lockedAt>=kickoff)return reply({error:"Maç başladı."},422);
    const direction:CountPick["direction"]=shotSide!==null||upper>=.5?"over":"under";
    await db.insert(countJournalPicks).values({owner:user.userId,matchKey,kind:task.kind,line:task.line,direction,
      probability:direction==="over"?upper:1-upper,model,lockedAt}).onConflictDoNothing();
    return reply({ok:true},201);
  }catch{return reply({error:"Günlük kaydı şu anda işlenemedi."},503);}
}
