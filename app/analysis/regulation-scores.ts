import {sameTeam} from "./fixtures";
import type {Fixture,Score} from "./fixtures";
import {dailyEvidence} from "./daily-outcome";

const clausuraSource="https://www.afa.com.ar/es/posts/programacion-de-los-octavos-de-final-del-torneo-clausura";
// The frozen series was generated before this MatchAnaliz ingestion rule took effect.
const clausuraRuleEffectiveAt=Date.parse("2026-11-27T00:00:00Z");
const clausuraArchive=[
  ["2026-11-21","Defensa y Justicia","Barracas Central","DAILY-0097"],
  ["2026-11-21","Argentinos Juniors","Independiente","DAILY-0106"],
  ["2026-11-22","Rosario Central","Gimnasia (Mendoza)","DAILY-0147"],
  ["2026-11-22","River Plate","Lanús","DAILY-0151"],
  ["2026-11-23","Instituto (Córdoba)","Huracán","DAILY-0155"],
  ["2026-11-26","Boca Juniors","Independiente Rivadavia","DAILY-0204"],
] as const;

const argentinePlayoffs:readonly {day:string;home:string;away:string;score:Score;half:Score;extra:Score;source:string}[]=[
  {day:"2026-11-20",home:"Vélez Sarsfield",away:"Belgrano (Córdoba)",score:[1,1],half:[0,1],extra:[2,2],
    source:"https://www.365scores.com/es/news/velez-vs-belgrano-tiempo-extra-vivo/"},
  {day:"2026-11-23",home:"Gimnasia La Plata",away:"Newell's Old Boys",score:[2,2],half:[1,0],extra:[4,2],
    source:"https://as.com/resultados/futbol/argentina/2026/directo/octavos_a_1_6af1a18123d5842/"},
];

// These two rows match the independent 90-minute evidence in the daily archive.
export function normalizeArgentinePlayoffScore(fixture:Fixture,asOf=Date.now()):Fixture {
  const day=fixture.kickoff.slice(0,10);
  if(day<"2026-11-20"||day>"2026-12-13")return fixture;
  const {id,home,away,kickoff,score}=fixture;
  const useClausuraRule=asOf>=clausuraRuleEffectiveAt;
  const evidence=score&&argentinePlayoffs.find(row=>row.day===day&&sameTeam(row.home,home)&&sameTeam(row.away,away));
  if(!useClausuraRule&&!evidence)return fixture;
  const stage={id,home,away,kickoff,dateOnly:fixture.dateOnly,...(useClausuraRule?{knockoutStage:true as const}:{})};
  const unverified={...stage,score:null,regularTimeVerified:false,sourceUrl:clausuraSource};
  if(!score)return unverified;
  if(!evidence){
    const match=clausuraArchive.find(([date,h,a])=>date===day&&sameTeam(h,home)&&sameTeam(a,away));
    const archive=match&&dailyEvidence(match[3],asOf);
    const outcome=archive?.outcome;
    if(!archive||!outcome?.score||outcome.score.some((value,i)=>value!==score[i]))return unverified;
    return {...stage,...outcome,regularTimeVerified:true,sourceUrl:archive.record.source1,scoreObservedAt:archive.record.checkedAt};
  }
  if (!score.every((value,i)=>value===evidence.extra[i])&&!score.every((value,i)=>value===evidence.score[i])) {
    return unverified;
  }
  // The feed's match totals may include the extra period, including shots and cards.
  return {...stage,score:evidence.score,halfScore:evidence.half,regularTimeVerified:true,sourceUrl:evidence.source};
}
