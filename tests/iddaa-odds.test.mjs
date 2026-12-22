import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";

const {outputFiles}=await build({stdin:{resolveDir:new URL("../",import.meta.url).pathname,contents:`
 export * from "./app/analysis/iddaa-odds.ts";
 export * from "./lib/iddaa-source.ts";
 export {GET} from "./app/api/iddaa-odds/route.ts";
`},bundle:true,platform:"node",format:"esm",write:false});
const {iddaaEvents,matchIddaaEvent,parseIddaaMarkets,quoteFor,readIddaaOdds,GET}=await import(
  "data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const start=Date.parse("2026-11-14T18:00:00Z");
const market=(t,st,sov,o)=>({t,st,sov,s:1,o:o.map(([n,odd])=>({n,odd}))});
const event=()=>({i:123456,sid:1,hn:"Fenerbahçe",an:"Galatasaray",d:start/1000,m:[
  market(1,1,"",[["1",2.1],["0",3.2],["2",3.4]]),
  market(2,101,"2.5",[["Alt",1.8],["Üst",1.9]]),
  market(2,48,"8.5",[["Alt",1.7],["Üst",1.95]]),
  market(2,49,"4.5",[["Alt",1.7],["Üst",1.95]]),
  market(2,658,"4.5",[["Alt",1.7],["Üst",1.95]]),
]});
const payload=rows=>({isSuccess:true,data:{events:rows}});

test("Iddaa matching verifies football, both teams, kickoff and ambiguity",()=>{
  const e=event();
  const rows=iddaaEvents(payload([e,{...e,i:9,sid:2}]));
  assert.equal(rows.length,1);
  assert.equal(matchIddaaEvent(rows,"FB","GS",start).i,e.i);
  assert.equal(matchIddaaEvent(rows,"GS","FB",start),null);
  assert.equal(matchIddaaEvent(rows,"Fenerbahçe II","Galatasaray",start),null);
  assert.equal(matchIddaaEvent(rows,e.hn,e.an,start+6*60_000),null);
  assert.equal(matchIddaaEvent([...rows,{...e,i:2}],e.hn,e.an,start),null);
  const derby={...e,hn:"Beşiktaş JK",an:"Galatasaray A.Ş."};
  assert.equal(matchIddaaEvent([derby],"Besiktas","Galatasaray",start),derby);
  assert.throws(()=>iddaaEvents({isSuccess:false,data:{events:[e]}}));
});

test("market prices map exact periods and thresholds; card settlement is never equated with raw counts",()=>{
  const rows=parseIddaaMarkets(event(),"prematch",null);
  const all=rows.flatMap(row=>row.outcomes);
  assert.equal(all.find(row=>row.marketId==="home").odd,2.1);
  assert.equal(all.find(row=>row.marketId==="draw").label,"X");
  assert.equal(all.find(row=>row.marketId==="over-2.5").odd,1.9);
  assert.equal(all.find(row=>row.marketId==="count:corners:over:8.5").odd,1.95);
  assert.equal(all.find(row=>row.marketId==="count:cornersFirstHalf:over:4.5").odd,1.95);
  assert.ok(rows.find(row=>row.label.includes("kart")).outcomes.every(row=>!row.marketId));
  assert.deepEqual(parseIddaaMarkets(event(),"live",null),[]);
});

test("live prices use the live market namespace and expose provider-only markets",()=>{
  const e={...event(),m:[...event().m,
    market(4,4,"",[["1",1.5],["0",3],["2",6]]),
    market(4,14,"3.5",[["Alt",1.8],["Üst",2.2]]),
    market(4,999,"",[["Oyuncu örneği",2.4]])]};
  const config={data:{m:{"4_999":{n:"Oyuncu isabetli şut"}}}};
  const rows=parseIddaaMarkets(e,"live",config);
  assert.equal(rows.flatMap(row=>row.outcomes).find(row=>row.marketId==="home").odd,1.5);
  assert.equal(rows[1].outcomes[1].marketId,"over-3.5");
  assert.equal(rows[2].label,"Oyuncu isabetli şut");
  assert.equal(rows[2].outcomes[0].marketId,undefined);
});

test("closed, malformed and conflicting prices cannot become a current quote",()=>{
  const e={...event(),m:[market(1,1,"",[["1",1],["0",NaN],["2",0]]),
    {...market(2,101,"2.5",[["Alt",1.8],["Üst",1.9]]),isSuspended:true}]};
  assert.deepEqual(parseIddaaMarkets(e,"prematch",null),[]);
  const snapshot={status:"ready",mode:"prematch",fetchedAt:start,source:"https://www.iddaa.com/",markets:parseIddaaMarkets(event(),"prematch",null)};
  assert.equal(quoteFor(snapshot,"home",start+59_000),2.1);
  assert.equal(quoteFor(snapshot,"home",start+60_001),null);
  assert.equal(quoteFor(snapshot,"home",start-5_000),null);
  assert.equal(quoteFor(snapshot,"score-2-1",start),null);
  const duplicate={...snapshot,markets:[...snapshot.markets,{key:"conflict",outcomes:[{marketId:"home",odd:2.5}]}]};
  assert.equal(quoteFor(duplicate,"home",start),null);
  assert.equal(quoteFor({...snapshot,status:"unavailable"},"home",start),null);
});

test("source adapter takes detail prices without resurrecting removed bulletin prices",async()=>{
  const calls=[];
  const read=async url=>{
    calls.push(String(url));
    return Response.json(String(url).includes("/events?")?payload([event()]):String(url).includes("get_market_config")?{data:{m:{}}}:
      {isSuccess:true,data:{...event(),m:[market(1,1,"",[["2",3.6]])]}});
  };
  const data=await readIddaaOdds("FB","GS",start,start-60_000,read);
  assert.equal(data.status,"ready");
  assert.equal(data.mode,"prematch");
  assert.deepEqual(data.event,{id:event().i,home:event().hn,away:event().an,kickoff:new Date(start).toISOString()});
  assert.equal(data.markets.flatMap(row=>row.outcomes).length,1);
  assert.equal(data.markets[0].outcomes[0].odd,3.6);
  assert.ok(calls.every(url=>url.startsWith("https://sportsbookv2.iddaa.com/sportsbook/")));
  assert.ok(calls.some(url=>url.includes("type=0")));
});

test("wrong detail match and network errors fail closed rather than fabricate odds",async()=>{
  const wrong=async url=>Response.json(String(url).includes("/events?")?payload([event()]):
    String(url).includes("get_market_config")?{}:{isSuccess:true,data:{...event(),i:999999}});
  const data=await readIddaaOdds("FB","GS",start,start-60_000,wrong);
  assert.equal(data.status,"unmatched");
  assert.deepEqual(data.markets,[]);
  const failed=await readIddaaOdds("FB","GS",start,start-60_000,async()=>{throw new Error("network blocked");});
  assert.equal(failed.status,"unavailable");
  assert.deepEqual(failed.markets,[]);
  const done=await readIddaaOdds("FB","GS",start,start+7*3_600_000,async()=>{throw new Error("must not fetch");});
  assert.equal(done.status,"ended");
});

test("live requests cannot fall back to pre-match prices",async()=>{
  const calls=[];
  const data=await readIddaaOdds("FB","GS",start,start+60_000,async url=>{
    calls.push(String(url));
    return Response.json(String(url).includes("/events?")?payload([event()]):
      String(url).includes("get_market_config")?{}:{isSuccess:true,data:event()});
  });
  assert.equal(data.mode,"live");
  assert.deepEqual(data.markets,[]);
  assert.ok(calls.some(url=>url.includes("type=1")));
  assert.ok(calls.every(url=>!url.includes("type=0")));
});

test("API rejects invalid match inputs before requesting any source",async()=>{
  for (const query of ["", "home=A&away=A&kickoff=invalid", "home=A&away=B&kickoff=2000-01-01T00:00:00Z"])
    assert.equal((await GET(new Request("https://example.test/api/iddaa-odds?"+query))).status,400);
});

test("cache reuse preserves the real retrieval time and outages never refresh old prices",async()=>{
  const originalFetch=globalThis.fetch,originalNow=Date.now;
  let time=start-3_600_000,calls=0,failing=false;
  Date.now=()=>time;
  globalThis.fetch=async url=>{
    calls++;
    if (failing) return new Response(null,{status:503});
    return Response.json(String(url).includes("/events?")?payload([event()]):
      String(url).includes("get_market_config")?{data:{m:{}}}:{isSuccess:true,data:event()});
  };
  try {
    const first=await readIddaaOdds("FB","GS",start,time);
    assert.equal(calls,3);
    time+=5_000;
    const cached=await readIddaaOdds("FB","GS",start,time);
    assert.equal(cached.fetchedAt,first.fetchedAt);
    assert.equal(calls,3);
    time+=61_000;failing=true;
    const failed=await readIddaaOdds("FB","GS",start,time);
    assert.equal(failed.status,"unavailable");
    assert.equal(failed.fetchedAt,undefined);
    assert.deepEqual(failed.markets,[]);
  } finally {globalThis.fetch=originalFetch;Date.now=originalNow;}
});

test("missing details are marked partial while only recently fetched bulletin prices remain",async()=>{
  const data=await readIddaaOdds("FB","GS",start,start-60_000,async url=>{
    if (String(url).includes("/event/")) throw new Error("detail unavailable");
    return Response.json(String(url).includes("/events?")?payload([event()]):{data:{m:{}}});
  });
  assert.equal(data.status,"ready");
  assert.equal(data.partial,true);
  assert.equal(data.markets[0].outcomes[0].odd,2.1);
});

test("a failed detail body keeps the fresh bulletin while an empty valid detail clears its markets",async()=>{
  for(const [detail,partial,expected] of [[{isSuccess:false},true,2.1],
    [{isSuccess:true,data:{...event(),mbc:3,m:undefined}},true,2.1],[{isSuccess:true,data:{...event(),m:[]}},false,null]]){
    const snapshot=await readIddaaOdds("FB","GS",start,start-60_000,async url=>Response.json(
      String(url).includes("/events?")?payload([event()]):String(url).includes("get_market_config")?{data:{m:{}}}:detail));
    assert.equal(snapshot.status,"ready");
    assert.equal(snapshot.partial,partial);
    assert.equal(quoteFor(snapshot,"home",snapshot.fetchedAt),expected);
    if(detail.data?.mbc)assert.equal(snapshot.minimumSelections,3);
  }
});

test("concurrent requests do not await another Worker's pending source fetch",async t=>{
  const time=start-900_000;
  t.mock.method(Date,"now",()=>time);
  const pending=[];
  t.mock.method(globalThis,"fetch",async url=>{
    if(String(url).includes("/events?"))return new Promise(resolve=>pending.push(()=>resolve(Response.json(payload([event()])))));
    return Response.json(String(url).includes("get_market_config")?{data:{m:{}}}:{isSuccess:true,data:event()});
  });
  const calls=[readIddaaOdds("FB","GS",start,time),readIddaaOdds("FB","GS",start,time)];
  try {assert.equal(pending.length,2);} finally {pending.forEach(finish=>finish());}
  assert.deepEqual((await Promise.all(calls)).map(r=>r.status),["ready","ready"]);
});
