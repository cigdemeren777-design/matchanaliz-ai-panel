import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import {build} from 'esbuild';

const {outputFiles}=await build({
  stdin:{resolveDir:new URL('..',import.meta.url).pathname,contents:"export {default} from './app/analysis/upcoming';"},
  bundle:true,platform:'node',format:'cjs',jsx:'automatic',external:['react','react/*'],write:false,
});
const original=createRequire(import.meta.url);
const real=original('react');
function render(){
  let hook=0;
  const changes=[];
  const useState=initial=>{
    const current=hook++;
    const value=current===8?{leagueId:'tr',result:{feeds:[],missing:[],partial:[]},updatedAt:1,error:false}:
      typeof initial==='function'?initial():initial;
    return [value,next=>changes.push([current,next])];
  };
  const require=name=>name==='react'?{...real,useState,useEffect:()=>{},useMemo:fn=>fn()}:original(name);
  const componentModule={exports:{}};
  new Function('require','module','exports',outputFiles[0].text)(require,componentModule,componentModule.exports);
  const root=componentModule.exports.default({openMatch:()=>{}});
  function leagueSelect(node){
    if(!node||typeof node!=='object')return null;
    if(Array.isArray(node))return node.map(leagueSelect).find(Boolean);
    if(node.type==='select'&&node.props?.value==='tr')return node;
    return leagueSelect(node.props?.children);
  }
  const select=leagueSelect(root);
  assert.ok(select,'league selector should render with existing scope');
  return {select,changes};
}
test('reselecting the loaded league preserves its fixture and refresh state',()=>{
  const {select,changes}=render();
  select.props.onChange({target:{value:'tr'}});
  assert.deepEqual(changes,[]);
  select.props.onChange({target:{value:''}});
  assert.deepEqual(changes,[[1,''],[6,''],[3,40],[8,null]]);
});
