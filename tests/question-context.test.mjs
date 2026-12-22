import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`
 export * from './app/analysis/questions';export {goalForecast} from './app/analysis/model';
`},bundle:true,platform:"node",format:"esm",write:false});
const {answerQuestion,contextualQuestion,questionFixtureIds,questionPrompt,goalForecast}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
function match(id="a",home="Arsenal",away="Chelsea"){
  const fixture={id,home,away,kickoff:"2026-12-01T20:00:00Z",score:null};
  const past=Array.from({length:5},(_,i)=>({id:id+"-past"+i,home,away,kickoff:`2026-10-${20-i}T18:00:00Z`,score:[2,1]}));
  const form={last:past,wins:5,draws:0,losses:0,gf:10,ga:5};
  const feed={league:{id:"en",name:"Premier League",slug:"ENG_1_premier-league"},season:2026,fixtures:[...past,fixture],source:{name:"Test league source",url:"https://example.test/fixtures"}};
  const candidate={fixture,feed};
  const forecast={...candidate,...goalForecast(1.7,.9),basis:"claude",ratingBasis:"history",leagueSample:90,homeSample:9,awaySample:9,latestScore:past[0].kickoff,status:"upcoming",homeForm:form,awayForm:form};
  return {analysis:{candidate,forecast},forecast,news:null,scenario:null};
}
const turn=(question,items)=>({question,contextQuestion:question,answer:["Past answer"],fixtureIds:questionFixtureIds(items),contextLabel:"Past fixture label",answeredAt:1});

test("a named unselected club never receives another selected fixture's probabilities",()=>{
  const items=[match()];
  const answer=answerQuestion("Barcelona kazanır mı?",items,null,"").join(" ");
  assert.match(answer,/Barcelona/);assert.match(answer,/seçili değil/);assert.doesNotMatch(answer,/Arsenal – Chelsea|%/);
  const prompt=questionPrompt("Barcelona kazanır mı?",items,null,"");assert.match(prompt,/doğrulanmış maç verisi aktarılmadı/);assert.doesNotMatch(prompt,/Beklenen goller|Arsenal/);
});
test("an explicitly selected second fixture retains its own identity",()=>{
  const items=[match(),match("b","Liverpool","Tottenham")];
  const answer=answerQuestion("Liverpool kazanır mı?",items,null,"").join(" ");
  assert.match(answer,/Liverpool – Tottenham/);assert.doesNotMatch(answer,/Arsenal – Chelsea/);
});
test("a known player name containing a club name is not mistaken for an unrelated team",()=>{
  const item=match();item.news={home:{absences:[{name:"Milan Škriniar",status:"out",reason:"Kulüp bildirimi",source:{name:"Test club",url:"https://example.test/news",date:"2026-11-01T10:00:00Z"}}]},away:{absences:[]}};
  const answer=answerQuestion("Milan Škriniar oynayacak mı?",[item],null,"").join(" ");assert.match(answer,/Milan Škriniar.*eksik bildirildi/);assert.doesNotMatch(answer,/maçı seçili değil/);
});
test("why follow-ups use prior intent only inside the same fixture context",()=>{
  const items=[match()],question="Arsenal 2,5 üst olur mu?",history=[turn(question,items)];
  const resolved=contextualQuestion("Peki neden?",history,items);assert.match(resolved,/2,5 üst/);assert.match(resolved,/riskleri/);
  const answer=answerQuestion(resolved,items,null,"").join(" ");assert.match(answer,/Dixon–Coles/);assert.match(answer,/eldeki bulgular/);assert.match(answer,/küçük örneklemdir/);
  const changed=[match("b","Liverpool","Tottenham")];assert.equal(contextualQuestion("Peki neden?",history,changed),"Peki neden?");
});
test("switching from over to under in a follow-up does not retain the previous opposite bet",()=>{
  const items=[match()],history=[turn("Arsenal 2,5 üst olur mu?",items)];
  const resolved=contextualQuestion("Peki alt?",history,items);assert.match(resolved,/2,5 alt/);assert.doesNotMatch(resolved,/üst/);
  const answer=answerQuestion(resolved,items,null,"").join(" ");assert.match(answer,/2,5 Alt/);assert.doesNotMatch(answer,/2,5 Üst|birlikte gerçekleşme/);
  assert.equal(contextualQuestion("3,5 üst olur mu?",history,items),"3,5 üst olur mu?");
});
test("model explanations reflect the active scoring engine",()=>{
  const item=match();assert.match(answerQuestion("Model nasıl hesaplıyor?",[item],null,"").join(" "),/Dixon–Coles/);
  item.forecast.basis="poisson";assert.match(answerQuestion("Model nasıl hesaplıyor?",[item],null,"").join(" "),/Poisson · lig ve saha/);
});
test("available count distributions can answer counts without inventing missing player or first-half card facts",()=>{
  const item=match(),count={home:2.1,away:1.5,total:[.1,.2,.3,.4],homeDist:[.1,.2,.3,.4],awayDist:[.1,.2,.3,.4]};
  item.forecast.setPieces={corners:count,cornersFirstHalf:count,cards:count,redCard:null,sample:{league:90,home:9,away:9}};
  const available=answerQuestion("İlk yarı 2,5 korner üst olur mu?",[item],null,"").join(" ");assert.match(available,/korner model beklentisi/);assert.match(available,/Üst %40,0/);assert.doesNotMatch(available,/ek veri gerekiyor/);
  const cards=answerQuestion("İlk yarı kart 1,5 üst mü?",[item],null,"").join(" ");assert.match(cards,/ek veri gerekiyor/);assert.doesNotMatch(cards,/%/);
  const shots=answerQuestion("En fazla isabetli şut çeken oyuncu kim?",[item],null,"").join(" ");assert.match(shots,/bu soru bölümüne bağlı değil/);assert.doesNotMatch(shots,/%/);
});
