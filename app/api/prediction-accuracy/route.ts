import {z} from "zod";
import {and,asc,eq,gt,lte} from "drizzle-orm";
import {getDb} from "../../../db";
import {trackedCoupons} from "../../../db/schema";
import {getChatGPTUser} from "../../chatgpt-auth";
import {readLimitedBody} from "../../../lib/request-body";
import {AccuracyFeeds,accuracyModelGroups,scanModelGroup,scanTrackedCoupon} from "../../../lib/accuracy-scan";
import type {AccuracyPage} from "../../analysis/accuracy";
import type {TrackedCoupon} from "../../analysis/tracking";
export const dynamic="force-dynamic";
const input=z.object({phase:z.enum(['coupons','model']),cursor:z.string().max(100).optional(),asOf:z.number().int().optional()}).strict();
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:Request){
 if(request.headers.get('origin')!==new URL(request.url).origin)return reply({error:'İstek kaynağı geçersiz.'},403);
 const body=await readLimitedBody(request,4096);if(body.kind!=='ready')return reply({error:'Tarama isteği okunamadı.'},body.kind==='oversized'?413:400);
 let raw;try{raw=JSON.parse(body.text);}catch{return reply({error:'Tarama isteği geçersiz.'},400);}
 const parsed=input.safeParse(raw);if(!parsed.success)return reply({error:'Tarama isteği geçersiz.'},400);
 const user=await getChatGPTUser(),{phase,cursor}=parsed.data,asOf=parsed.data.asOf??Date.now(),now=Date.now();
 if(asOf>now||asOf<now-2*3600000)return reply({error:'Tarama süresi doldu. Yeniden tara.'},400);
 if(phase==='coupons'&&!user)return reply({error:'Kendi kilitli kuponlarını taramak için giriş yap.',accountScope:'guest'},401);
 const feeds=new AccuracyFeeds();
 try{
  let observations:AccuracyPage['observations'],scanned:number,next:AccuracyPage['next'];
  if(phase==='model'){
   const index=cursor===undefined?0:Number(cursor);
   if(!/^\d{1,3}$/.test(cursor??'0')||!Number.isInteger(index)||index<0||index>=accuracyModelGroups.length)return reply({error:'Tarama adımı geçersiz.'},400);
   observations=await scanModelGroup(index,asOf,feeds);scanned=accuracyModelGroups[index].length;
   next=index+1<accuracyModelGroups.length?{phase:'model',cursor:String(index+1)}:null;
  }else{
   if(cursor!==undefined&&!/^[A-Za-z0-9_-]{1,100}$/.test(cursor))return reply({error:'Kupon tarama adımı geçersiz.'},400);
   const rows=await getDb().select().from(trackedCoupons).where(and(eq(trackedCoupons.owner,user!.userId),lte(trackedCoupons.savedAt,asOf),...(cursor?[gt(trackedCoupons.id,cursor)]:[]))).orderBy(asc(trackedCoupons.id)).limit(11);
   const page=rows.slice(0,10);observations=[];
   for(const row of page)observations.push(...await scanTrackedCoupon(row as TrackedCoupon,asOf,feeds));
   scanned=page.length;next=rows.length>10?{phase:'coupons',cursor:page.at(-1)!.id}:{phase:'model',cursor:'0'};
  }
  return reply({accountScope:user?.userId??'guest',asOf,observations,scanned,next,sourceFailures:feeds.failures} satisfies AccuracyPage);
 }catch{return reply({error:'Tarama tamamlanamadı. Tekrar dene.'},503);}
}
