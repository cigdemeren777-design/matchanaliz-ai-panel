"use client";
import {countComparison} from "./count-comparison";
import type {CountHistory,CountHistoryMatch,RecentCountMatch} from "./count-history";
import {over} from "./set-pieces";
import type {SetPieceForecast} from "./set-pieces";
import type {leagueTeamCorners} from "./league-count-history";
import {formatNumber,formatProbability} from "./model";
import {formatKickoff,sameTeam} from "./fixtures";

export function CountComparisonPanel({home,away,automatic,teamCorners,history,phase,domestic,cutoff}:{home:string;away:string;automatic?:SetPieceForecast|null;teamCorners?:ReturnType<typeof leagueTeamCorners>;history:CountHistory|null;phase?:CountHistory|null;domestic?:CountHistory|null;cutoff:number}) {
  const names=[home,"Eşit",away];
  return <div className="count-comparisons">
    <p className="analysis-hint">Maç öncesi tahminler · Canlı olaylar dahil edilmez.</p>
    {teamCorners&&<article className="recommendation-card">
      <h4>Maç genelinde hangi takım daha çok korner kullanır?</h4>
      <div className="probability-grid">{[teamCorners.comparison.home,teamCorners.comparison.draw,teamCorners.comparison.away].map((value,i)=><div key={i}>
        <small>{names[i]}</small><strong>{formatProbability(value)}</strong>
      </div>)}</div>
      <p>{home} <b>{formatNumber(teamCorners.home)}</b> · {away} <b>{formatNumber(teamCorners.away)}</b> beklenen korner.</p>
      <details>
        <summary>Takım korneri olasılıkları</summary>
        <div className="scroll-table"><table className="goal-table">
          <thead><tr><th scope="col">Korner</th><th scope="col">{home}</th><th scope="col">{away}</th></tr></thead>
          <tbody>{[4,5,6,7].map(n=><tr key={n}><th scope="row">{n}+</th><td>{formatProbability(over(teamCorners.homeDist,n-1))}</td><td>{formatProbability(over(teamCorners.awayDist,n-1))}</td></tr>)}</tbody>
        </table></div>
      </details>
    </article>}
    {(["cornersFirstHalf","cards"] as const).map(kind=>{
      const primary=countComparison(kind,automatic,history?.recent,cutoff)
        ??countComparison(kind,undefined,phase?.recent,cutoff);
      const domesticCards=(rows:CountHistoryMatch[],team:string):RecentCountMatch[]=>rows
        .filter(row=>row.yellow&&row.red).slice(0,5)
        .map(stats=>({...stats,stats,side:sameTeam(stats.home,team)?0:1}));
      const domesticWindows:[RecentCountMatch[],RecentCountMatch[]]|undefined=kind==="cards"&&domestic?.teams
        ? [domesticCards(domestic.teams[0],home),domesticCards(domestic.teams[1],away)] : domestic?.recent;
      const result=primary??countComparison(kind,undefined,domesticWindows,cutoff);
      const p=result?[result.probabilities.home,result.probabilities.draw,result.probabilities.away]:[];
      const max=Math.max(...p),leaders=p.flatMap((value,i)=>Math.abs(value-max)<1e-10?[names[i]]:[]);
      return <article className="recommendation-card" key={kind}>
        <h4>{kind==="cards"?"Maç genelinde hangi takım daha çok kart görür?":"İlk yarı hangi takım daha çok korner kullanır?"}</h4>
        {result?<>
          <p>En olası sonuç: <b>{leaders.join(" / ")} · {formatProbability(max)}</b></p>
          <div className="probability-grid">{p.map((value,index)=><div key={index}><small>{names[index]}</small><strong>{formatProbability(value)}</strong></div>)}</div>
          <p>Beklenen adet: {home} <b>{formatNumber(result.expected[0])}</b> · {away} <b>{formatNumber(result.expected[1])}</b>.</p>
          <p>{!primary&&((domestic?.sourceLabel??"Ulusal lig geçmişi")+" · ")}{!primary&&domestic?.sourceLabel?"Deneysel bağımsız Poisson":result.source} · {home} {result.sample[0]}, {away} {result.sample[1]} maç.</p>
          <details><summary>Neden bu sonuç?</summary><p>{result.records?"Takımların son beş maçta ürettiği ve rakiplerine izin verdiği adet ortalamaları eşit ağırlıkla birleştirildi.":"Takım üretimi ve rakibin izin verdiği adetler, ligin saha ortalamalarıyla dengelenip takım dağılımları karşılaştırıldı."}</p>
            {result.records?.map((rows,index)=><div key={index}><b>{index===0?home:away} · {!primary&&domestic?.sourceLabel?"Kart verisi doğrulanan 5 maç":!primary&&kind==="cards"?"kart verisi bulunan son 5 lig maçı":"son 5 maç"}</b><ul>{rows.map(row=><li key={row.id}><a href={row.sourceUrl??"https://www.espn.com/soccer/match/_/gameId/"+row.id} target="_blank" rel="noreferrer">{row.home} – {row.away} · {formatKickoff(row.kickoff)}</a></li>)}</ul></div>)}
          </details>
        </>:<p role="status">Bu karşılaştırma için doğrulanmış takım verisi yeterli değil.{!history?" Geçmiş maç kayıtları bekleniyor.":" Son beş maçta eksik veri varsa daha eski maçla doldurulmaz."}</p>}
      </article>;
    })}
  </div>;
}
