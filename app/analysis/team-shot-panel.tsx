import {LinkOut} from "../reporting";
import type {Candidate,Score} from "./fixtures";
import type {CountHistory} from "./count-history";
import {formatProbability} from "./model";
import {finalTeamShots, teamShotForecast, teamShotFrequencies, teamShotReferences, teamShotSideValidated, teamShotThresholds} from "./team-shot-model";

export function TeamShotPanel({candidate, now, goals, history = null, supplemental, checking = false}: {
  candidate: Candidate; now: number; goals?:Score;history?: CountHistory | null; supplemental?: (CountHistory|null)[]; checking?: boolean;
}) {
  const final = finalTeamShots(candidate,now,history);
  const estimates = teamShotForecast(candidate,now,goals);
  const references = teamShotReferences(candidate,now,history,supplemental);
  const unavailable = checking ? "Şut geçmişi aranıyor…" : "Takım şut kaydı bulunamadı.";
  const teams = [candidate.fixture.home,candidate.fixture.away].map((name,side)=>{
    const model = estimates?.[side]?.strengthAdjusted || teamShotSideValidated(candidate.feed.league.slug,side) ? estimates?.[side] : null;
    const reference = references[side];
    const form = reference && reference.scope!=="league" ? reference : null;
    return {name,model,form,probabilities:model?.probabilities??(form?teamShotFrequencies(form.counts):null)};
  });
  return <section className="analysis-scope" aria-label="Takım isabetli şut">
    <h3>Takım isabetli şut</h3>
    {final?.status==="verified"&&<p>Maç sonu · <LinkOut href={final.source}>{teams[0].name} {final.counts[0]} – {teams[1].name} {final.counts[1]}</LinkOut></p>}
    {final?.status==="conflict"&&<p role="status">Maç sonu isabetli şut sayıları kaynaklarda çelişiyor. {final.sources.map((source,index)=>
      <span key={source}>{index>0?" · ":""}<LinkOut href={source}>Kaynak {index+1}</LinkOut></span>)}</p>}
    {teams.some(team=>team.probabilities)?<>
      <div className="scroll-table">
        <table className="goal-table" aria-label="Takım başına 1+ ile 10+ isabetli şut yüzdeleri">
          <thead><tr><th scope="col">En az</th>{teams.map(team=><th key={team.name} scope="col">{team.name}<br/>
            <small>{team.model?"Model":team.form?<LinkOut href={team.form.source}>Geçmiş {team.form.total} maç</LinkOut>:unavailable}</small>
          </th>)}</tr></thead>
          <tbody>{teamShotThresholds.map((threshold,index)=><tr key={threshold}>
            <th scope="row">{threshold}+</th>{teams.map(team=><td key={team.name}>{team.probabilities?formatProbability(team.probabilities[index]):"—"}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
    </>:!final&&<p role="status">{unavailable}</p>}
  </section>;
}
