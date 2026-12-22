import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
import {readFile} from "node:fs/promises";
const {outputFiles}=await build({stdin:{resolveDir:process.cwd(),contents:`
 export * from "./lib/cfa-cup";
 export {readSearchLeague} from "./lib/league-fixtures";
 export {leagues} from "./app/analysis/league-catalog";
 export {calculateForecast} from "./app/analysis/model";
`},bundle:true,platform:"node",format:"esm",write:false});
const {parseCfaCupRound,readSearchLeague,cfaCupSlug,leagues,calculateForecast}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const round='<div data-id="69033682" class="item active">';
const row=(middle="<br> 19:00 <!--",id="69033750",date="16-Dec-2026")=>`<h5 class="fixures-game-date">${date}</h5>
<div class="mob-fixtures row"><div class="col-xs-7"> KRASAVA Ε.Ν.Y.</div><div>${middle}</div>
<div class="col-xs-7">ΑΣΙΛ ΛΥΣΗΣ</div><a href="/En/game_details/69033682/${id}">></a><hr class="half-rule">`;
const now=Date.parse("2026-12-16T07:00:00Z");
const cup=leagues.find(l=>l.slug===cfaCupSlug);
test("CFA schedule is scope checked; exact ordered fixture is 20:00 Türkiye time",async()=>{
 const feed=await readSearchLeague(cup,2026,async url=>{
  assert.equal(url,"https://www.cfa.com.cy/En/fixtures/69033682");
  return new Response(round+row()+row());
 },now);
 assert.equal(feed.fixtures.length,1);
 const [f]=feed.fixtures;
 assert.deepEqual([f.home,f.away,f.kickoff,f.score],["Krasava ENY","ASIL Lysis","2026-12-16T17:00:00.000Z",null]);
 assert.ok(feed.partial&&cup.cup&&cup.forecastUnsupported);
 const analysis=calculateForecast({feed,fixture:f},now);
 assert.equal(analysis.forecast,null);
 assert.match(analysis.reason,/doğrulanmış tahmin modeli yok/);
});
test("ambiguous timing, older rounds, invalid dates and unlabelled scores are not promoted",()=>{
 assert.deepEqual(parseCfaCupRound(round+row()+row("<br> 18:00 <!--")),[]);
 assert.deepEqual(parseCfaCupRound(row()),[]);
 assert.deepEqual(parseCfaCupRound(round+row("2-1","69033750","16-Dec-2026")),[]);
 assert.deepEqual(parseCfaCupRound(round+row(undefined,undefined,"30-Feb-2027")),[]);
});
test("network failure uses only the recent exact fallback and does not fabricate other seasons",async()=>{
 const fail=async()=>new Response("",{status:503});
 const feed=await readSearchLeague(cup,2026,fail,now);
 assert.equal(feed.fixtures[0].id,"cfa-69033750");
 assert.deepEqual((await readSearchLeague(cup,2026,fail,now+86_400_000)).fixtures[0].score,[4,1]);
 await assert.rejects(readSearchLeague(cup,2025,fail,now));
});
if(process.env.CFA_SAVED_HTML)test("actual CFA response yields seven official upcoming fixtures",async()=>{
 const rows=parseCfaCupRound(await readFile(process.env.CFA_SAVED_HTML,"utf8"));
 assert.equal(rows.length,7);
 assert.equal(rows.find(f=>f.id==="cfa-69033750")?.kickoff,"2026-12-16T17:00:00.000Z");
});

test("verified Cyprus final survives an unlabeled score or a missing row without changing other fixtures",async()=>{
 const after=Date.parse("2026-12-17T08:00:00Z");
 const other=row(undefined,"69033751","23-Dec-2026").replace("KRASAVA Ε.Ν.Y.","ΑΠΟΕΛ ΛΕΥΚΩΣΙΑΣ");
 for(const html of [round+row(),round+row("4-1")+other]){
  const f=await readSearchLeague(cup,2026,async()=>new Response(html),after);
  const matches=f.fixtures.filter(x=>x.id==="cfa-69033750");
  assert.equal(matches.length,1);
  assert.deepEqual(matches[0].score,[4,1]);
  assert.equal(matches[0].regularTimeVerified,true);
  assert.ok(f.fixtures.filter(x=>x.id!=="cfa-69033750").every(x=>x.score===null));
 }
});
