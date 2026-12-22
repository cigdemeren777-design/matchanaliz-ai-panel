import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";

test("Basketball scenarios show the correct team orientation and two reversal paths",async()=>{
 const {outputFiles}=await build({stdin:{resolveDir:process.cwd(),contents:`
  import {createElement} from "react";
  import {renderToStaticMarkup} from "react-dom/server";
  import {ScenarioTable} from "./app/basketball/scenario-table";
  export const render=()=>renderToStaticMarkup(createElement(ScenarioTable,{
   home:"Boston Celtics",away:"Golden State Warriors",
   data:{half:[[.44,.08],[.03,.02],[.13,.3]],margin:[[.2,.3],[.4,.1]],total:[[.1,.25],[.5,.15]]}
  }));
 `},format:"cjs",platform:"node",bundle:true,write:false,jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'}});
 const bundle={exports:{}};
 new Function("require","module","exports",outputFiles[0].text)(createRequire(import.meta.url),bundle,bundle.exports);
 const markup=bundle.exports.render();
 assert.match(markup,/Boston Celtics önde.*%44,0.*%8,0/);
 assert.match(markup,/Berabere.*%3,0.*%2,0/);
 assert.match(markup,/220,5 Üst.*%50,0.*%15,0/);
 assert.match(markup,/geride bitiren.*%21,0/);
 assert.match(markup,/kim olursa olsun.*%50,0/);
 assert.doesNotMatch(markup,/NaN|undefined/);
});

test("audit keeps the current NBA sample nested within the 4934 games",()=>{
 const {recent,current}=JSON.parse(readFileSync("app/basketball/scenario-results.json","utf8"));
 assert.equal(recent.n,4934);
 assert.equal(current.n,345);
 assert.equal(recent["220.5"],3331);
 assert.equal(current["220.5"],210);
 for(const k of ["galip_toplam","devre_sonuc","galip_fark"]){
  assert.ok(recent[k]>current[k] && current[k]>0 && current[k]<=current.n && recent[k]<=recent.n);
 }
});
