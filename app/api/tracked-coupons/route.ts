import {and, desc, eq, isNotNull} from "drizzle-orm";
import {getDb} from "../../../db";
import {trackedCoupons} from "../../../db/schema";
import {getChatGPTUser} from "../../chatgpt-auth";
import {leagues} from "../../analysis/league-catalog";
import {nationsLeagueId} from "../../analysis/nations-source";
import {readLeague,seasonStart} from "../../analysis/feed-source";
import {calculateForecast, eventProbability} from "../../analysis/model";
import {couponEstimate} from "../../analysis/coupon";
import {canTrackFixture, canTrackLeague, learnedProbability, needsHalfTime, resultDelay, trackingInput, trackingMetrics, trackingThreshold} from "../../analysis/tracking";
import type {LockedMatch, TrackedCoupon} from "../../analysis/tracking";
import {readLimitedBody} from "../../../lib/request-body";
import {physicalMatchKey} from "../../analysis/coupon-constraints";

export const dynamic="force-dynamic";

const poissonVersion="Poisson · lig ve saha modeli v12";
const claudeVersion="Takım gücü Dixon–Coles · v29";
const mixedVersion="Takım gücü Dixon–Coles + Poisson · v29";

function json(data:unknown,status=200) {
  return Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
}

function publicRow({id,savedAt,modelVersion,probability,calibrated,matches,outcomes,hit}:typeof trackedCoupons.$inferSelect):TrackedCoupon {
  return {id,savedAt,modelVersion,probability,calibrated,matches,outcomes,hit};
}

export async function GET() {
  const user=await getChatGPTUser();
  if (!user) return json({error:"Kupon takibi için ChatGPT hesabınla giriş yap."},401);
  try {
    const db=getDb();
    const [rows,settled]=await Promise.all([
      db.select().from(trackedCoupons).where(eq(trackedCoupons.owner,user.userId)).orderBy(desc(trackedCoupons.savedAt)).limit(50),
      db.select({probability:trackedCoupons.probability,calibrated:trackedCoupons.calibrated,hit:trackedCoupons.hit})
        .from(trackedCoupons).where(and(eq(trackedCoupons.owner,user.userId),isNotNull(trackedCoupons.hit)))
        .orderBy(desc(trackedCoupons.savedAt)).limit(500),
    ]);
    return json({coupons:rows.map(publicRow),metrics:trackingMetrics(settled.flatMap(row=>row.hit===null?[]:[{...row,hit:row.hit}]))});
  } catch {
    return json({error:"Kupon takibi şu anda yüklenemedi."},503);
  }
}

export async function POST(request:Request) {
  const user=await getChatGPTUser();
  if (!user) return json({error:"Kupon takibi için ChatGPT hesabınla giriş yap."},401);
  if (request.headers.get("origin")!==new URL(request.url).origin) return json({error:"İstek kaynağı geçersiz."},403);
  const limited=await readLimitedBody(request,4096);
  if(limited.kind==="oversized")return json({error:"Kupon bilgisi çok uzun."},413);
  if(limited.kind!=="ready")return json({error:"Kupon bilgisi okunamadı."},400);
  const raw=limited.text;
  let body:unknown;
  try { body=JSON.parse(raw); } catch { return json({error:"Kupon bilgisi okunamadı."},400); }
  const parsed=trackingInput.safeParse(body);
  if (!parsed.success) return json({error:"Bu kupon otomatik takibe uygun değil."},400);
  const season=seasonStart(new Date(Date.now()));
  const selected=parsed.data.matches.map(match=>({...match,markets:[...new Set(match.markets)].sort(),
    league:leagues.find(league=>league.id===match.leagueId)})).sort((a,b)=>a.fixtureId.localeCompare(b.fixtureId));
  if (selected.some(match=>!match.league||!canTrackLeague(match.league)||match.season<season-1||match.season>season+1)) {
    return json({error:"Bu maçın ligi veya sezonu takibe uygun değil."},400);
  }
  const fingerprint=JSON.stringify(selected.map(({fixtureId,markets})=>[fixtureId,markets]));
  try {
    const db=getDb();
    const identical=and(eq(trackedCoupons.owner,user.userId),eq(trackedCoupons.fingerprint,fingerprint));
    const existing=await db.select().from(trackedCoupons).where(identical).get();
    if (existing) return json(publicRow(existing));
    const feeds=new Map<string,ReturnType<typeof readLeague>>();
    const resolved=await Promise.all(selected.map(async match=>{
      const key=match.leagueId+":"+match.season;
      let feed=feeds.get(key);
      if (!feed) { feed=readLeague(match.league!,match.season); feeds.set(key,feed); }
      const source=await feed;
      const fixtures=source.fixtures.filter(fixture=>fixture.id===match.fixtureId);
      return {match,feed:source,fixture:fixtures.length===1?fixtures[0]:undefined};
    }));
    const now=Date.now();
    const locked:LockedMatch[]=[];
    const forecasts=[];
    const physicalFixtures=new Set<string>();
    for (const {match,feed,fixture} of resolved) {
      if (!fixture||fixture.score||Date.parse(fixture.kickoff)<=now) return json({error:"Kupon yalnızca maçlar başlamadan önce kilitlenebilir."},422);
      if (!canTrackFixture(feed.league,fixture)) return json({error:"Takip için UEFA lig aşaması veya normal lig fikstürü gerekli."},422);
      const forecast=calculateForecast({fixture,feed},now).forecast;
      if (!forecast) return json({error:"Kaynak verisi modeli yeniden hesaplamak için yetersiz."},422);
      const physical=physicalMatchKey(forecast);
      if(physicalFixtures.has(physical))return json({error:"Aynı maç farklı kaynak kimlikleriyle iki kez kilitlenemez."},422);
      physicalFixtures.add(physical);
      forecasts.push(forecast);
      locked.push({leagueId:match.leagueId,season:match.season,fixtureId:fixture.id,markets:match.markets,
        home:fixture.home,away:fixture.away,kickoff:fixture.kickoff,
        probabilities:Object.fromEntries(match.markets.map(market=>[market,eventProbability(forecast,[market])]))});
    }
    const estimate=couponEstimate(locked.flatMap(match=>match.markets.map(market=>({fixtureId:match.fixtureId,market}))),forecasts);
    if (!estimate||!Number.isFinite(estimate.p)||estimate.p<=0) return json({error:"Bu kupon için geçerli bir model olasılığı hesaplanamadı."},422);
    if (!parsed.data.manual && estimate.p<trackingThreshold) return json({error:`Sunucu hesabında model olasılığı %${Math.round(trackingThreshold*100)} eşiğini sağlamadı.`},422);
    const versioned=forecasts.some(forecast=>forecast.feed.league.cup||forecast.goalCalibration);
    const version=versioned?[...new Set(forecasts.map(forecast=>forecast.goalCalibration??(forecast.feed.league.cup?forecast.modelName??forecast.feed.league.name:
      forecast.basis==="claude"?claudeVersion:forecast.feed.league.id===nationsLeagueId?"Poisson · Uluslar Ligi seviye modeli v14":poissonVersion)))].sort().join(" + ")
      :forecasts.every(forecast=>forecast.basis==="claude")?claudeVersion
      :forecasts.some(forecast=>forecast.basis==="claude")?mixedVersion
      :locked.some(match=>match.leagueId===nationsLeagueId)?"Poisson · Uluslar Ligi seviye modeli v14":poissonVersion;
    const recent=await db.select({probability:trackedCoupons.probability,calibrated:trackedCoupons.calibrated,hit:trackedCoupons.hit,matches:trackedCoupons.matches})
      .from(trackedCoupons).where(and(eq(trackedCoupons.owner,user.userId),eq(trackedCoupons.modelVersion,version),isNotNull(trackedCoupons.hit)))
      .orderBy(desc(trackedCoupons.savedAt)).limit(500);
    const savedAt=Date.now();
    if (locked.some(match=>Date.parse(match.kickoff)<=savedAt)) return json({error:"Maç başladı. Tahmin kilitlenmedi."},422);
    const usesHalfTime=locked.some(match=>match.markets.some(needsHalfTime));
    const comparable=recent.flatMap(row=>row.hit===null||row.matches.some(match=>match.markets.some(needsHalfTime))!==usesHalfTime
      ? [] : [{...row,hit:row.hit}]);
    const [created]=await db.insert(trackedCoupons).values({
      id:crypto.randomUUID(),owner:user.userId,fingerprint,matches:locked,savedAt,
      modelVersion:version,
      probability:estimate.p,calibrated:learnedProbability(estimate.p,comparable),
      nextCheckAt:Math.max(...locked.map(match=>Date.parse(match.kickoff)))+resultDelay,
    }).onConflictDoNothing().returning();
    const saved=created??await db.select().from(trackedCoupons).where(identical).get();
    return saved?json(publicRow(saved),created?201:200):json({error:"Kupon kaydedilemedi."},503);
  } catch {
    return json({error:"Fikstür kaynağına veya kayıt alanına ulaşılamadı. Yeniden hesaplayıp tekrar dene."},503);
  }
}
