import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";

const {outputFiles} = await build({
  stdin:{contents:`
    export * from "./app/analysis/fixtures.ts";
    export * from "./app/analysis/model.ts";
    export * from "./app/analysis/team-news.ts";
    export * from "./app/analysis/questions.ts";`,
    resolveDir:new URL("..",import.meta.url).pathname},
  bundle:true,platform:"node",format:"esm",write:false,
});
const {answerQuestion,calculateForecast,eventProbability,goalsProbability,leagues,publishedNews,questionPrompt,scoreDistribution,sourceUrl,squadScenario} =
  await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));

const now=Date.parse("2026-11-08T17:00:00Z");
const kickoff="2026-11-08T18:00:00Z";
const fixture={id:"tr-example",home:"Besiktas",away:"Gençlerbirligi",kickoff,score:null};
const history=Array.from({length:40},(_,i)=>({
  id:`history-${i}`,home:i%2===0?"Beşiktaş":`Ev ${i}`,away:i%2===1?"Gençlerbirliği":`Dep ${i}`,
  kickoff:new Date(now-(i+1)*86_400_000).toISOString(),score:[2,1],
}));
const candidate={fixture,feed:{league:leagues.find(({id})=>id==="tr"),season:2026,
  fixtures:[fixture,...history],source:{name:"test",url:"https://example.com/"},fetchedAt:kickoff}};
const analysis=calculateForecast(candidate,now);
const news=publishedNews(candidate);
const scenario=squadScenario(analysis.forecast,news,now);
const match={analysis,news,scenario,forecast:analysis.forecast};

test("team news is tied to the exact fixture and retains source provenance",()=>{
  assert.equal(news.home.lineup.players.length,11);
  assert.equal(news.home.lineup.status,"probable");
  assert.equal(news.away.absences.find(player=>player.name==="Dimitrios Goutas").source.name,"Gençlerbirliği SK");
  assert.equal(publishedNews({...candidate,fixture:{...fixture,kickoff:"2027-05-08T18:00:00Z"}}),null);
  assert.equal(sourceUrl("javascript:alert(1)"),null);
});

test("absence scenario changes probabilities and preserves the base",()=>{
  assert.equal(scenario.homeOut,3);
  assert.equal(scenario.awayOut,1);
  assert.notEqual(eventProbability(scenario.forecast,["home"]),eventProbability(analysis.forecast,["home"]));
  assert.ok(Math.abs(["home","draw","away"].reduce((s,m)=>s+eventProbability(scenario.forecast,[m]),0)-1)<1e-10);
  assert.equal(squadScenario(analysis.forecast,news,Date.parse("2026-11-06T16:00:00Z")),null);
});

test("a published starter overrides an absence and a post-kickoff report has no effect",()=>{
  const adjusted=squadScenario(analysis.forecast,{
    home:{absences:[news.home.absences[0]],lineup:{...news.home.lineup,status:"confirmed",players:["Fabio Miretti"]}},
    away:{absences:[{...news.away.absences[0],source:{...news.away.absences[0].source,date:"2026-11-08T18:20:00Z"}}]},
  },Date.parse("2026-11-08T19:00:00Z"));
  assert.equal(adjusted,null);
});

test("free-text answer combines club absences and quantified scenario",()=>{
  const answer=answerQuestion("Deplasmanın eksikleri kim ve gol beklentisi nasıl değişiyor?",[match],null,"").join(" ");
  assert.match(answer,/Dimitrios Goutas/);
  assert.doesNotMatch(answer,/Can Keleş/);
  assert.match(answer,/Temel gol beklentisi/);
  assert.match(answer,/Senaryo/);
  assert.match(answerQuestion("Miretti oynayacak mı?",[match],null,"").join(" "),/Fabio Miretti.*eksik/);
});

test("answers a concrete score and joint-market question without a preset",()=>{
  assert.match(answerQuestion("2-1 biter mi?",[match],null,"").join(" "),/2–1 tam skorunun model olasılığı/);
  assert.match(answerQuestion("MS 1 ve 2,5 üst beraber olur mu?",[match],null,"").join(" "),/birlikte gerçekleşme olasılığı/);
  assert.match(answerQuestion("İlk yarıda kaç korner olur?",[match],null,"").join(" "),/ek veri gerekiyor/);
  assert.match(answerQuestion("Ev sahibi son 3 maçta nasıldı?",[match],null,"").join(" "),/son 3 lig maçında/);
});

test("match news remains available when a numeric forecast cannot be computed",()=>{
  const without={...match,analysis:{...analysis,forecast:null,reason:"Skor bekleniyor."},scenario:null,forecast:null};
  assert.match(answerQuestion("İlk 11 kimlerden oluşuyor?",[without],null,"").join(" "),/Muhtemel 11/);
  assert.match(questionPrompt("Eksikleri açıkla",[without],null,""),/genclerbirligi\.org\.tr/);
});

test("distinguishes the modal exact score, home team goals and the away goal",()=>{
  const f={...analysis.forecast,homeGoals:2.86,awayGoals:.60,distribution:scoreDistribution(2.86,.60)};
  assert.deepEqual([f.distribution[0].home,f.distribution[0].away],[2,0]);
  assert.equal(Math.round(goalsProbability(f,"home",3)*1000),545);
  assert.equal(Math.round(goalsProbability(f,"away",1)*1000),451);
  assert.ok(Math.abs(goalsProbability(f,"home",3)-eventProbability(f,["home-over-2.5"]))<1e-10);
  assert.ok(Math.abs(eventProbability(f,["home-over-2.5","away-over-0.5"])-.246)<.001);
  const p=[0,1,2,3,4].reduce((sum,n)=>sum+goalsProbability(f,"away",n,n===4?Infinity:n),0);
  assert.ok(Math.abs(p-1)<1e-10);
  const answer=answerQuestion("Beşiktaş 3 gol atar mı? 1,50 oran",[{
    ...match,forecast:f,analysis:{...analysis,forecast:f},
  }],null,"").join(" ");
  assert.match(answer,/3\+ gol %54,5/);
  assert.match(answer,/tam 3 gol/);
  assert.match(answer,/başabaş eşiği %66,7/);
});

test("published Adelaide–Brisbane absences match the date and ordered teams without changing the pre-match scenario",()=>{
  const f={...fixture,kickoff:"2026-12-15T08:30:00Z",home:"Adelaide United FC",away:"Brisbane Roar FC"};
  const c={fixture:f,feed:{...candidate.feed,league:leagues.find(({slug})=>slug==="AUS_1_a-league")}};
  const result=publishedNews(c);
  assert.deepEqual(result.home.absences.map(row=>row.name),["Jake Najdovski","Ryan White"]);
  assert.equal(result.away.absences[0].name,"Dimitri Valkanis");
  assert.equal(result.away.absences[0].source.name,"A-Leagues");
  assert.equal(publishedNews({...c,fixture:{...f,home:f.away,away:f.home}}),null);
  assert.equal(publishedNews({...c,fixture:{...f,kickoff:"2026-12-16T08:30:00Z"}}),null);
  const forecast={...analysis.forecast,fixture:f};
  assert.equal(squadScenario(forecast,result,Date.parse("2026-12-15T11:00:00Z")),null);
});

test("a penalty question does not silently fall back to generic match odds",()=>{
  for(const question of ["Bu maçta penaltı olur mu?","Seri penaltılara gider mi?"]){
    const answer=answerQuestion(question,[match],null,"").join(" ");
    assert.match(answer,/Penaltı olasılığı hesaplanmadı/);
    assert.doesNotMatch(answer,/Ev sahibi %|Beraberlik %|Deplasman %/);
  }
});
