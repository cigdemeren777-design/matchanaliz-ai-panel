import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import {createRequire} from "node:module";
import {build} from "esbuild";

const root=new URL("..",import.meta.url).pathname;
const {outputFiles}=await build({stdin:{resolveDir:root,contents:`
 export * from './app/analysis/match-insights.ts';
 export * from './app/theme-script.ts';
`},bundle:true,platform:"node",format:"esm",write:false});
const {playerForecasts,themeBootstrapScript}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const roster=()=>Array.from({length:11},(_,i)=>({athlete:{id:String(i),displayName:"Player "+i},starter:true,stats:[{name:"shotsOnTarget",value:i+1}]}));
const history=()=>Array.from({length:5},(_,i)=>({header:{id:String(100000+i),competitions:[{date:`2026-10-${20-i}T18:00:00Z`,status:{type:{name:"STATUS_FULL_TIME"}}}]},rosters:[{team:{id:"1"},roster:roster()}]}));

test("all eligible confirmed starters receive forecasts, while unconfirmed candidates remain limited to five",()=>{
 const current={rosters:[{team:{id:"1"},roster:roster()}]};
 const confirmed=playerForecasts(history(),current,"1");
 assert.equal(confirmed.confirmed,true);
 assert.equal(confirmed.predictions.length,11);
 assert.equal(confirmed.predictions.find(row=>row.id==="0").recentShots,5);
 const unconfirmed=playerForecasts(history(),{},"1");
 assert.equal(unconfirmed.confirmed,false);assert.equal(unconfirmed.predictions.length,5);
 for(const row of unconfirmed.predictions){
  const same=confirmed.predictions.find(other=>other.id===row.id);
  assert.equal(same.expected,row.expected);
  assert.ok(same.atLeastOne<row.atLeastOne);
  assert.ok(same.atLeastOne>=same.atLeastTwo&&same.atLeastTwo>=same.atLeastThree);
 }
});

test("missing shot data still leaves an individual starter without a forecast instead of inventing a value",()=>{
 const rows=history();rows[0].rosters[0].roster[0].stats=[];
 const result=playerForecasts(rows,{rosters:[{team:{id:"1"},roster:roster()}]},"1");
 assert.equal(result.squad.length,11);assert.equal(result.predictions.length,10);
 assert.equal(result.predictions.some(row=>row.id==="0"),false);
});

test("prepaint bootstrap applies the persisted theme synchronously and safely handles denied storage",()=>{
 const run=value=>{const document={documentElement:{dataset:{}}};vm.runInNewContext(themeBootstrapScript,{document,localStorage:{getItem:()=>value}});return document.documentElement.dataset.theme;};
 assert.equal(run("true"),"dark");assert.equal(run("false"),"light");assert.equal(run(null),"light");assert.equal(run("garbage"),"light");
 const document={documentElement:{dataset:{}}};
 assert.doesNotThrow(()=>vm.runInNewContext(themeBootstrapScript,{document,localStorage:{getItem:()=>{throw new Error("SecurityError");}}}));
 assert.equal(document.documentElement.dataset.theme,"light");
});

test("server layout places the non-deferred theme bootstrap before body content",async()=>{
 const bundle=await build({stdin:{resolveDir:root,contents:`
 import React from 'react';
 import {renderToStaticMarkup} from 'react-dom/server';
 import RootLayout from './app/layout.tsx';
 export const html=renderToStaticMarkup(React.createElement(RootLayout,null,React.createElement('main',null,'body-marker')));
 `},bundle:true,platform:"node",format:"cjs",write:false,loader:{".css":"empty"}});
 const loaded={exports:{}};
 new Function("require","module","exports",bundle.outputFiles[0].text)(createRequire(import.meta.url),loaded,loaded.exports);
 const html=loaded.exports.html;
 assert.ok(html.indexOf(themeBootstrapScript)>html.indexOf("<head>"));
 assert.ok(html.indexOf(themeBootstrapScript)<html.indexOf("<body>"));
 assert.ok(html.indexOf(themeBootstrapScript)<html.indexOf("body-marker"));
 assert.match(html,/<script>\(function\(\)/);
});
