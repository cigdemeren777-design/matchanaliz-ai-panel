import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`export * from './app/analysis/workspace-context';`},bundle:true,platform:"node",format:"esm",write:false});
const {sameAnalysisFixture,canApplyLiveUpdate}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const candidate=()=>({fixture:{id:"source-id",home:"Home",away:"Away",kickoff:"2026-11-16T18:00:00Z",score:null},feed:{league:{id:"de"},season:2026}});
test("a reused source ID cannot make a pending response overwrite another fixture or rescheduled kickoff",()=>{
  const requested=candidate();assert.equal(sameAnalysisFixture(requested,candidate()),true);
  for(const patch of [{home:"Home Women"},{away:"Away U21"},{home:"Away",away:"Home"},{kickoff:"2026-11-17T18:00:00Z"},{id:"other"}]){
    assert.equal(sameAnalysisFixture(requested,{...candidate(),fixture:{...candidate().fixture,...patch}}),false);
  }
  assert.equal(sameAnalysisFixture(requested,{...candidate(),feed:{league:{id:"other"},season:2026}}),false);
  assert.equal(sameAnalysisFixture(requested,{...candidate(),feed:{league:{id:"de"},season:2025}}),false);
  assert.equal(sameAnalysisFixture(requested,undefined),false);
});
test("a live refresh begun before a manual or newer automatic score change cannot overwrite that change",()=>{
  const requested=candidate();assert.equal(canApplyLiveUpdate(requested,candidate()),true);
  const manual={...candidate(),fixture:{...candidate().fixture,live:{score:[1,0],minute:20,source:"Manuel",observedAt:20}}};
  assert.equal(canApplyLiveUpdate(requested,manual),false);
  const automatic={...candidate(),fixture:{...candidate().fixture,live:{...manual.fixture.live,source:"OpenLigaDB"}}};
  assert.equal(canApplyLiveUpdate(manual,automatic),false);
  assert.equal(canApplyLiveUpdate(requested,{...candidate(),fixture:{...candidate().fixture,score:[2,1]}}),false);
  assert.equal(canApplyLiveUpdate(requested,undefined),false);
});
