import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const {outputFiles}=await build({stdin:{contents:['model','form-context','team-news'].map(n=>'export * from "./app/analysis/'+n+'.ts"').join(';'),resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const {formContext,goalForecast,squadScenario}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const now=Date.parse('2026-11-01T11:00Z');
const fixture={home:'Alpha',away:'Bravo',id:'target',kickoff:'2026-11-01T12:00Z'};
const make=(fixtures)=>({...goalForecast(1.5,1),fixture,feed:{league:{},fixtures}});
const rows=Array.from({length:12},(_,i)=>({id:String(i),home:'Bravo',away:'Alpha',score:[2,0],halfScore:[1,0],kickoff:new Date(now-(i+1)*86400000).toISOString()}));
test('reverse orientation, 10/5 limits, overlap, missing half scores',()=>{
 const f=make(rows);
 const r=formContext(f,'away-over-1.5',now);
 assert.deepEqual(r.pair,{n:5,hits:5});assert.equal(r.unique,10);assert.equal(r.local.n,0);
 assert.equal(formContext(f,'iy-away',now).home.hits,10);
 assert.equal(formContext(f,'btts',now).away.hits,0);
 assert.equal(formContext(make(rows.map(r=>({...r,halfScore:null}))),'iy-away',now).adjusted,null);
});
test('exclude future, late, self, duplicated and incomplete results',()=>{
 const row=rows[0];
 const f=make([row,row,{...rows[1],scoreObservedAt:now+10},{...rows[2],id:'target'},{...rows[3],kickoff:fixture.kickoff},{...rows[4],regularTimeVerified:false}]);
 assert.equal(formContext(f,'btts',now).unique,1);
});
test('lineup effect respects time, removes duplicates and ignores probable-only changes',()=>{
 const source={date:'2026-10-31T12:00Z'},players=Array.from({length:11},(_,i)=>'Name'+i);
 const expected={players,source},lineup={players:['Replacement','New',...players.slice(2)],status:'confirmed',source:{date:'2026-11-01T10:55Z'}};
 const news={home:{expected,lineup,absences:[{name:players[0],source,status:'out'},{name:players[3],source,status:'out'}]},away:{absences:[]}};
 const s=squadScenario(make([]),news,now);
 assert.equal(s.homeOut,1);assert.deepEqual(s.homeChanges,['Name1']);
 assert.equal(squadScenario(make([]),news,now-3600000).homeChanges.length,0);
 lineup.status='probable';assert.equal(squadScenario(make([]),news,now).homeChanges.length,0);
});
test('renders selection-specific results in the match card',async()=>{
 const {outputFiles}=await build({entryPoints:['app/analysis/form-panel.tsx'],bundle:true,platform:'node',format:'esm',packages:'external',write:false});
 const url='data:text/javascript;base64,'+Buffer.from(outputFiles[0].text.replaceAll('"react/jsx-runtime"',JSON.stringify(import.meta.resolve("react/jsx-runtime"))).replaceAll('"react"',JSON.stringify(import.meta.resolve("react")))).toString('base64');
 const {FormPanel}=await import(url);
 const {createElement}=await import("react");
 const {renderToStaticMarkup}=await import("react-dom/server");
 const html=renderToStaticMarkup(createElement(FormPanel,{forecast:make(rows),selected:["iy-away"],now,scenario:false}));
 assert.match(html,/Seçimin geçmişi/);assert.match(html,/10 \/ 10/);assert.match(html,/2203 maç/);
});
test('first-half result blend preserves probabilities and blocks late data',()=>{
 const fixtures=Array.from({length:60},(_,i)=>({...rows[0],id:'game'+i,home:'Club '+i,away:'Visitors '+i}));
 const all=['iy-home','iy-draw','iy-away'].map(key=>formContext(make(fixtures),key,now));
 assert.ok(Math.abs(all.reduce((s,r)=>s+r.candidate,0)-1)<1e-9);
 assert.equal(all[0].leagueRate,1);
 assert.ok(all[0].candidate>all[0].base);
 fixtures[0].periodObservedAt=now+1;
 assert.equal(formContext(make(fixtures),'iy-home',now).candidate,null);
});
test('independent validation counts and score ranges',async()=>{
 const {default:stats}=await import('../app/data/market-validation.json',{with:{type:'json'}});
 for(const key of ['original','external','oldOriginal','oldExternal']){
   assert.equal(Object.keys(stats[key]).length,11);
   for(const row of Object.values(stats[key])){
     assert.ok(row.n>0&&row.wins<=row.n);
     assert.ok(row.b.every(x=>x>=0&&x<=1));
     assert.ok(row.ll.every(x=>Number.isFinite(x)&&x>=0));
     assert.ok(row.interval[0]<=row.b[2]-row.b[0]&&row.interval[1]>=row.b[2]-row.b[0]);
   }
 }
});
