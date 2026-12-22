import {eventProbability,formatNumber,formatProbability,goalsProbability,firstHalfScores} from "./model";
import type {Forecast} from "./model";
import {LinkOut} from "../reporting";
import {sameTeam,formatHistoryDate,formatObservedKickoff} from "./fixtures";
import {IddaaQuote} from "./iddaa-odds-panel";
import {europeanLeaguePhaseFor} from "./european-league-phase";

const pct = formatProbability;
const outcomes=[["home","1"],["draw","X"],["away","2"]] as const;
const comboLines=[1.5,2.5,3.5,4.5] as const;

export function GoalDetails({forecast}: {forecast: Forecast}) {
  const {home,away}=forecast.fixture;
  const headlines=[
    {team:home,market:"home-over-0.5"},
    {team:away,market:"away-over-0.5"},
  ] as const;
  const top=forecast.distribution.slice(0,5);
  const first=firstHalfScores(forecast)?.filter(cell=>cell.p>0).slice(0,5);
  const europeanPhase=forecast.fixture.europeanLeaguePhase?europeanLeaguePhaseFor(forecast.feed.league.slug):undefined;
  const halfTimeSource=forecast.fixture.championsLeaguePhase?"https://goalkhabar.com/champions-league/results/":europeanPhase?.halfTimeSource;
  return <section className="goal-analysis" aria-label="Gol ve skor olasılıkları">
    <div className="goal-highlights">{headlines.map(({team,market})=><div className="goal-highlight" key={market}>
      <span>{team} · 1+ gol</span>
      <strong>{pct(eventProbability(forecast,[market]))}</strong>
      <IddaaQuote marketId={market}/>
    </div>)}</div>
    <details className="analysis-scope" open>
      <summary>Gol dağılımı ve olası skorlar</summary>
      <p>Gol beklentisi <strong>{formatNumber(forecast.homeGoals)} – {formatNumber(forecast.awayGoals)}</strong>.</p>
      <h4>İY · İlk yarı</h4>
      {!forecast.strength&&forecast.status!=="live"&&forecast.halfShare!==undefined&&(forecast.halfScoreSample??0)<30&&<p>Genel ilk yarı gol payı · {pct(forecast.halfShare)}</p>}
      {halfTimeSource&&first?.length&&<p className="analysis-hint">İlk yarı hesabı lig aşaması devre skorlarını kullanır. <a href={halfTimeSource} target="_blank" rel="noreferrer">Devre skorları arşivi</a>{europeanPhase&&<> · <a href={europeanPhase.calendar} target="_blank" rel="noreferrer">UEFA fikstürü</a></>}</p>}
      {first?.length?<>
        <p>İlk yarı sonucu · {outcomes.map(([id,label])=>`${label} ${pct(eventProbability(forecast,["iy-"+id]))}`).join(" · ")}</p>
        <ScoreList scores={first} label="İlk yarı skorları"/>
      </>:<p>İlk yarı skoru için doğrulanmış devre verisi bekleniyor.</p>}
      <h4>MS · Maç sonu</h4>
      <ScoreList scores={top} label="Maç sonu skorları"/>
      <div className="scroll-table">
        <table className="goal-table">
          <thead><tr><th scope="col">Gol sayısı</th><th scope="col">{home}</th><th scope="col">{away}</th></tr></thead>
          <tbody>{[0,1,2,3,4].map(goals=><tr key={goals}>
            <th scope="row">{goals===4?"4+":goals}</th>
            {(["home","away"] as const).map(side=><td key={side}>{pct(goalsProbability(forecast,side,goals,goals===4?Infinity:goals))}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <p>Toplam gol dağılımı · 0–2 gol {pct(goalsProbability(forecast,"total",0,2))} · 3–4 gol {pct(goalsProbability(forecast,"total",3,4))} · 5+ gol {pct(goalsProbability(forecast,"total",5))}.</p>
      <p>Her iki takım 1+ gol · {pct(eventProbability(forecast,["home-over-0.5","away-over-0.5"]))}.</p>
    </details>
    <details className="analysis-scope">
      <summary>Maç sonucu ve toplam gol</summary>
      <p>Her hücre, maç sonucunun ve gol seçiminin birlikte gerçekleşmesi için model olasılığını gösterir.</p>
      <div className="scroll-table">
        <table className="goal-table" aria-label="Maç sonucu ve toplam gol birleşik olasılıkları">
          <thead><tr><th scope="col">Toplam gol</th>{outcomes.map(([id,label])=><th scope="col" key={id}>{label}</th>)}</tr></thead>
          <tbody>{comboLines.flatMap(line=>(["under","over"] as const).map(side=><tr key={side+line}>
            <th scope="row">{formatNumber(line,1)} {side==="over"?"Üst":"Alt"}</th>
            {outcomes.map(([id])=><td key={id}>{pct(eventProbability(forecast,[`${id}-total-${side}-${line}`]))}</td>)}
          </tr>))}</tbody>
        </table>
      </div>
    </details>
  </section>;
}

function ScoreList({scores,label}:{scores:Forecast["distribution"];label:string}) {
  return <div className="goal-score-list" aria-label={label}>
    {scores.map(({home,away,p})=><div key={home+"-"+away}><b>{home}–{away}</b><small>{pct(p)}</small></div>)}
  </div>;
}

export function FormDetails({forecast}: {forecast:Forecast}) {
  const detailTime=formatObservedKickoff(forecast.feed.details?.observedAt);
  const strengthTime=formatObservedKickoff(forecast.strength?.observedAt);
  const {home,away}=forecast.fixture;
  return <details className="analysis-scope">
    <summary>Son maçlar ve veri kaynakları</summary>
    <p>{forecast.leagueSample} {forecast.basis==="national"?"doğrulanmış milli takım eğitim maçı":"lig maçı"} kullanıldı. {forecast.basis==="national"?"En güncel form/kanıt maçı":"Son işlenen maç"} {formatHistoryDate({kickoff:forecast.latestScore,dateOnly:forecast.latestScoreDateOnly})}.</p>
    {forecast.phaseTeamSample&&<p>Gol tahmininde {home} için {forecast.phaseTeamSample[0]}, {away} için {forecast.phaseTeamSample[1]} lig aşaması maçı kullanıldı. İç ve dış saha sonuçları kendi lig ortalamalarına göre dengelendi.</p>}
    {forecast.leagueTeamSample&&<p>Gol modelinde {home} için {forecast.leagueTeamSample[0]}, {away} için {forecast.leagueTeamSample[1]} iç ve dış saha maçı kullanıldı. Sonuçlar sahanın lig ortalamasına göre ağırlıklandırıldı.</p>}
    {(["home","away"] as const).map(side=>{
      const team=side==="home"?home:away;
      const form=side==="home"?forecast.homeForm:forecast.awayForm;
      const venue=forecast.venueGoals[side];
      const count=side==="home"?forecast.homeSample:forecast.awaySample;
      return <div className="goal-team-form" key={side}>
        <strong>{team}</strong>
        <p>{count} {forecast.basis==="national"?"milli takım eğitim":side==="home"?"iç saha":"dış saha"} maçı.{venue&&<> · {forecast.basis==="national"?"Son beş maçta maç başına":"Maç başına"} {formatNumber(venue[0])} attı, {formatNumber(venue[1])} yedi.</>}</p>
        <p>Son {form.last.length} {forecast.basis==="national"?"doğrulanmış milli takım maçı":"lig maçı"} · {form.wins} G, {form.draws} B, {form.losses} M · {form.gf} gol attı, {form.ga} gol yedi.</p>
        <ul>{form.last.map(row=>{
          const atHome=sameTeam(row.home,team);
          const [scored,conceded]=atHome?row.score:[row.score[1],row.score[0]];
          return <li key={row.id}>{forecast.basis==="national"?formatHistoryDate(row)+" · ":""}{atHome?row.away:row.home} · {row.neutral?"Tarafsız saha":atHome?"İç saha":"Dış saha"} · {scored}–{conceded}</li>;
        })}</ul>
      </div>;
    })}
    {forecast.feed.details&&<p>
      <LinkOut href={forecast.feed.details.source}>Maç istatistikleri</LinkOut> · <LinkOut href={forecast.feed.details.corroboration}>İkinci kaynak</LinkOut>
      <br/><LinkOut href={forecast.feed.details.events}>Kart olayları</LinkOut>
      {forecast.feed.details.schedule&&<> · <LinkOut href={forecast.feed.details.schedule}>Fikstür kontrolü</LinkOut></>}
      {detailTime&&<><br/>{detailTime} TSİ</>}
    </p>}
    {forecast.strength&&<p><LinkOut href={forecast.strength.source}>Football-Data · geçmiş piyasa ortalamaları</LinkOut>
      <br/>{forecast.strength.sample} maç{strengthTime&&<> · {strengthTime} TSİ</>}
      <br/>{home} {forecast.strength.home} maç · {away} {forecast.strength.away} maç</p>}
    <p>{forecast.modelName??(forecast.basis==="claude"?"Takım gücü · Dixon–Coles":"Poisson")}</p>
    {forecast.halfShare!==undefined&&<p>İlk yarı gol payı {pct(forecast.halfShare)} · {forecast.halfScoreSample??0} lig devre skoru</p>}
    {forecast.status==="archive"&&<p>Geriye dönük hesap.</p>}
  </details>;
}
