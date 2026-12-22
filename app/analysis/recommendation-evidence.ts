import type {Forecast} from "./model";
import type {Fixture,Score} from "./fixtures";
import {sameTeam} from "./fixtures";
import {readCountPair,readFirstHalfCorners} from "./count-source-fields";

export type EvidenceRecord={id:string;kickoff:string;dateOnly?:boolean;sourceUrl?:string;home:string;away:string;opponent:string;venue:"home"|"away"|"neutral";score:Score;halfScore:Score|null;shotsOnTarget:Score|null;corners:Score|null;cornersFirstHalf:Score|null;opponentPpg:number|null;opponentSample:number};
export type TeamEvidence={name:string;records:EvidenceRecord[];sample:number;gf:number;ga:number;over25:number;under25:number;btts:number;halfSample:number;halfGoals:number;shotsSample:number;shotsFor:number;shotsAgainst:number;venueSample:number;venueGf:number;venueGa:number};
const validPair=(value:unknown):value is Score=>Array.isArray(value)&&value.length===2&&value.every(n=>Number.isInteger(n)&&n>=0);
const complete=(row:Fixture,cutoff:number)=>validPair(row.score)&&Date.parse(row.kickoff)+(row.dateOnly?48:2)*3_600_000<=cutoff&&
  (!row.scoreObservedAt||Date.parse(row.scoreObservedAt)<=cutoff);
const evidenceCache=new WeakMap<Forecast,{cutoff:number;home:Forecast["homeForm"];away:Forecast["awayForm"];rows:Fixture[];teams:[TeamEvidence,TeamEvidence]}>();

export function recommendationEvidence(f:Forecast,market:string,now=Date.now()) {
  const cutoff=Math.min(now,Date.parse(f.fixture.kickoff));
  const sourceRows=f.basis==="national"?(f.feed.nationalRecords??[]):f.feed?.fixtures??[];
  function team(name:string,form:Forecast["homeForm"],venue:"home"|"away"):TeamEvidence {
    const seen=new Set<string>();
    const records=(form?.last??[]).filter(row=>row&&complete(row,cutoff)&&(sameTeam(row.home,name)||sameTeam(row.away,name))&&!seen.has(row.id)&&!!seen.add(row.id))
      .sort((a,b)=>Date.parse(b.kickoff)-Date.parse(a.kickoff)).slice(0,5).map(row=>{
        const side=sameTeam(row.home,name)?0:1,opponent=side===0?row.away:row.home;
        const opponentRows=sourceRows.filter(past=>past.id!==row.id&&complete(past,Date.parse(row.kickoff))&&(sameTeam(past.home,opponent)||sameTeam(past.away,opponent)));
        const points=opponentRows.reduce((sum,past)=>{const h=sameTeam(past.home,opponent),forTeam=past.score![h?0:1],against=past.score![h?1:0];return sum+(forTeam>against?3:forTeam===against?1:0);},0);
        const counts=row.counts??{};
        return {id:row.id,kickoff:row.kickoff,...(row.dateOnly?{dateOnly:true}:{}),...(row.sourceUrl?{sourceUrl:row.sourceUrl}:{}),home:row.home,away:row.away,opponent,venue:row.neutral===true?"neutral" as const:side===0?"home" as const:"away" as const,score:row.score!,halfScore:validPair(row.halfScore)?row.halfScore:null,
          shotsOnTarget:validPair(row.shots)?row.shots:null,corners:readCountPair(counts,"corners"),cornersFirstHalf:readFirstHalfCorners(counts),opponentPpg:opponentRows.length>=3?points/opponentRows.length:null,opponentSample:opponentRows.length};
      });
    const side=(row:EvidenceRecord)=>sameTeam(row.home,name)?0:1;
    const venueRows=records.filter(row=>row.venue===venue);
    return {name,records,sample:records.length,gf:records.reduce((sum,row)=>sum+row.score[side(row)],0),ga:records.reduce((sum,row)=>sum+row.score[1-side(row)],0),
      over25:records.filter(row=>row.score[0]+row.score[1]>=3).length,under25:records.filter(row=>row.score[0]+row.score[1]<=2).length,btts:records.filter(row=>row.score.every(n=>n>0)).length,
      halfSample:records.filter(row=>row.halfScore!==null).length,halfGoals:records.reduce((sum,row)=>sum+(row.halfScore?row.halfScore[0]+row.halfScore[1]:0),0),
      shotsSample:records.filter(row=>row.shotsOnTarget!==null).length,shotsFor:records.reduce((sum,row)=>sum+(row.shotsOnTarget?.[side(row)]??0),0),shotsAgainst:records.reduce((sum,row)=>sum+(row.shotsOnTarget?.[1-side(row)]??0),0),
      venueSample:venueRows.length,venueGf:venueRows.reduce((sum,row)=>sum+row.score[side(row)],0),venueGa:venueRows.reduce((sum,row)=>sum+row.score[1-side(row)],0)};
  }
  const cached=evidenceCache.get(f);
  const teams:[TeamEvidence,TeamEvidence]=cached&&cached.cutoff===cutoff&&cached.home===f.homeForm&&cached.away===f.awayForm&&cached.rows===sourceRows?cached.teams:
    [team(f.fixture.home,f.homeForm,"home"),team(f.fixture.away,f.awayForm,"away")];
  evidenceCache.set(f,{cutoff,home:f.homeForm,away:f.awayForm,rows:sourceRows,teams});
  const support:string[]=[],contrary:string[]=[];
  const isFirst=market.startsWith("iy-"),total=market.match(/^(iy-)?(over|under)-(\d+\.5)$/),both=market.match(/^(iy-)?(btts|no-btts)$/);
  const corner=market.match(/^count:(corners|cornersFirstHalf):(over|under):(\d+\.5)$/);
  if(corner){
    for(const t of teams){
      const values=t.records.flatMap(row=>{const pair=corner[1]==="corners"?row.corners:row.cornersFirstHalf;return pair?[pair[0]+pair[1]]:[];});
      const hits=values.filter(n=>corner[2]==="over"?n>Number(corner[3]):n<Number(corner[3])).length;
      if(values.length){support.push(`${t.name}: aynı korner seçimi ${hits}/${values.length} doğrulanmış maçta gerçekleşti.`);contrary.push(`${t.name}: aynı korner seçimi ${values.length-hits}/${values.length} maçta gerçekleşmedi.`);}
      if(values.length<t.sample)contrary.push(`${t.name}: ${t.sample-values.length} maçın ilgili korner verisi eksik; sıfır sayılmadı.`);
    }
  } else if(total||both){
    for(const t of teams){
      const usable=t.records.filter(row=>!isFirst||row.halfScore!==null);
      const hits=usable.filter(row=>{const s=isFirst?row.halfScore!:row.score;if(total){const n=s[0]+s[1],line=Number(total[3]);return total[2]==="over"?n>line:n<line;}return both![2]==="btts"?s.every(n=>n>0):s.some(n=>n===0);}).length;
      if(usable.length){support.push(`${t.name}: aynı seçim ${usable.length} doğrulanmış geçmiş maçın ${hits} tanesinde gerçekleşti.`);contrary.push(`${t.name}: aynı seçim ${usable.length-hits}/${usable.length} maçta gerçekleşmedi.`);}
      if(isFirst&&usable.length<t.sample)contrary.push(`${t.name}: ${t.sample-usable.length} maçın ilk yarı skoru eksik; sıfır sayılmadı.`);
    }
  } else if(/^(?:iy-)?(?:home|draw|away|1x|x2|12)$/.test(market)) {
    const pick=market.replace(/^iy-/,"");
    const focal=pick==="away"||pick==="x2"?1:0;
    const t=teams[focal];
    const usable=t.records.filter(row=>!isFirst||row.halfScore!==null);
    const wins=usable.filter(row=>{const s=isFirst?row.halfScore!:row.score,side=sameTeam(row.home,t.name)?0:1;return s[side]>s[1-side];}).length;
    const draws=usable.filter(row=>{const s=isFirst?row.halfScore!:row.score;return s[0]===s[1];}).length;
    if(usable.length){
      support.push(`${t.name}: ${usable.length} doğrulanmış ${isFirst?"ilk yarı":"maç"} sonucunda ${wins} galibiyet, ${draws} beraberlik.`);
      contrary.push(`${t.name}: ${usable.length-wins-draws} mağlubiyet; geçmiş sonuçlar yaklaşan rakiple aynı koşullarda oynanmadı.`);
    }
  }
  contrary.push("Beş maç küçük örneklemdir; bu görülme sıklıkları model olasılığı değildir. Uzun dönem takım/lig modeli ayrıca kullanılır.");
  const national=f.basis==="national";
  const sourceUrl=national?f.feed.nationalHistory?.source??teams.flatMap(t=>t.records).find(r=>r.sourceUrl)?.sourceUrl:f.feed?.source?.url;
  return {teams,source:national?"Milli takım normal süre geçmişi":f.feed?.source?.name??"Bağlı lig kaynağı",sourceUrl,cutoff,support,contrary,
    scope:f.basis==="national"?"Kayıtlar doğrulanmış normal süreli milli takım karşılaşmalarıdır. Saat verisi olmayan maçlarda yalnız gün gösterilir; eksik devre ve şut verisi üretilmez. Eğitim kapsamı ve son beş maçın kanıt kapsamı farklı olabilir.":"Kayıtlar bağlı lig kaynağındaki maç öncesi en son beş karşılaşmadır; tüm turnuvaların eksiksiz geçmişi olduğu iddia edilmez. Rakip puan ortalaması yalnız o geçmiş maçtan önceki kayıtlardan hesaplanır."};
}
