import assert from 'node:assert/strict';import test from 'node:test';import {build} from 'esbuild';import {createRequire} from 'node:module';
const {outputFiles}=await build({stdin:{resolveDir:new URL('..',import.meta.url).pathname,contents:`export {GET as counts} from './app/api/match-count-history/route';export {GET as players} from './app/api/match-insights/route';export {espnLeagues,historyCompetitionCodes} from './app/analysis/match-insights';export {ForecastCard} from './app/analysis/workspace';`},bundle:true,platform:'node',format:'cjs',write:false});
const loaded={exports:{}};new Function('require','module','exports',outputFiles[0].text)(createRequire(import.meta.url),loaded,loaded.exports);
const {counts,players,espnLeagues,historyCompetitionCodes,ForecastCard}=loaded.exports;
const now=Date.parse('2026-11-17T22:00:00Z'),kickoff='2026-11-18T02:30:00Z';
const teams=[{homeAway:'home',team:{id:'203',displayName:'Mexico'}},{homeAway:'away',team:{id:'1038',displayName:'Jamaica'}}];
const event=(id,date,status='STATUS_FULL_TIME')=>({id,date,league:{slug:'concacaf.nations.league'},competitions:[{date,competitors:teams,status:{type:{name:status}}}]});
const current=event('999999',kickoff,'STATUS_SCHEDULED');const past=Array.from({length:5},(_,i)=>event(String(100000+i),`2026-11-${15-i}T12:00:00Z`));
const summary=game=>({header:{id:game.id,competitions:game.competitions},rosters:teams.map((t,i)=>({team:t.team,roster:[{athlete:{id:String(777+i),displayName:'Synthetic player '+i},starter:true,stats:[{name:'shotsOnTarget',value:2-i}]},
 ...Array.from({length:10},(_,n)=>({athlete:{id:`padding-${i}-${n}`,displayName:'Synthetic defender '+n},starter:true,position:{abbreviation:n===0?'G':'D'},stats:[{name:'shotsOnTarget',value:0}]}))]})),
 boxscore:{teams:teams.map(t=>({...t,statistics:[{name:'yellowCards',displayValue:'1'},{name:'redCards',displayValue:'0'},{name:'wonCorners',displayValue:'5'}]}))},
 keyEvents:[{id:'card1',team:teams[0].team,type:{type:'yellow-card'},period:{number:1},clock:{displayValue:'20'}},{id:'card2',team:teams[1].team,type:{type:'yellow-card'},period:{number:2},clock:{displayValue:'65'}}],
 commentary:[{play:{id:'kickoff',type:{type:'kickoff'},period:{number:1}}},{play:{id:'restart',type:{type:'start-2nd-half'},period:{number:2}}},...Array.from({length:10},(_,i)=>({play:{id:String(100+i),type:{type:'corner-awarded'},period:{number:i<4?1:2},clock:{displayValue:i<4?'25':'60'}}}))]});
test('international detail sources include the same national slugs as fixture discovery',()=>{
 assert.equal(espnLeagues.INTL_concacaf,undefined);
 for(const slug of ['INTL_concacaf-nations','INTL_concacaf-gold','INTL_friendlies','INTL_world'])assert.ok(espnLeagues[slug]);
 assert.ok(historyCompetitionCodes('concacaf.nations.league').includes('concacaf.gold'));
 assert.ok(historyCompetitionCodes('concacaf.nations.league').includes('fifa.worldq.concacaf'));
 assert.deepEqual(historyCompetitionCodes('eng.1'),['all','eng.1']);
});
test('national APIs fetch five histories and return actual-format card/corner/player fields rather than rejecting the league',async t=>{
 t.mock.method(Date,'now',()=>now);const paths=[];
 t.mock.method(globalThis,'fetch',async input=>{
  const u=new URL(String(input));paths.push(u.pathname);
  if(u.pathname.endsWith('/scoreboard'))return Response.json({events:[current]});
  if(u.pathname.endsWith('/schedule'))return Response.json({events:past});
  const id=u.searchParams.get('event'),game=id===current.id?current:past.find(row=>row.id===id);assert.ok(game);return Response.json(summary(game));
 });
 const params=new URLSearchParams({league:'INTL_concacaf-nations',home:'Meksika',away:'Jamaika',kickoff});
 const cardData=await(await counts(new Request('https://test/api/match-count-history?'+params))).json();
 assert.equal(cardData.status,'ready');assert.deepEqual(cardData.recent.map(rows=>rows.length),[5,5]);
 for(const rows of cardData.teams){assert.equal(rows.length,5);assert.equal(rows[0].cornersFirstHalf,4);assert.equal(rows[0].cardsFirstHalf,1);assert.deepEqual(rows[0].yellow,[1,1]);}
 const playerData=await(await players(new Request('https://test/api/match-insights?'+params))).json();
 assert.equal(playerData.status,'ready');assert.deepEqual(playerData.playerWindows.map(w=>w.available),[5,5]);assert.deepEqual(playerData.players.map(p=>p[0].recentShots),[10,5]);
 assert.ok(playerData.players[0][0].atLeastOne>playerData.players[0][0].atLeastTwo&&playerData.players[0][0].atLeastTwo>playerData.players[0][0].atLeastThree);
 assert.ok(paths.some(p=>p.includes('concacaf.gold')));assert.ok(paths.some(p=>p.includes('fifa.worldq.concacaf')));
});
test('forecast sibling component keys stay unique on repeated time updates',()=>{
 const candidate={fixture:{id:'same-match',home:'Mexico',away:'Jamaica',kickoff,score:null},feed:{league:{slug:'INTL_concacaf-nations',name:'CONCACAF'},source:{url:'https://example.test',name:'test'},fetchedAt:new Date(now).toISOString()}};
 for(let i=0;i<20;i++){
  const root=ForecastCard({match:{analysis:{candidate,forecast:null,reason:'test'},forecast:null,news:{},scenario:null},showPlayerInsights:true,legs:[],add:()=>{},addToGenerator:()=>{},toggle:()=>{},save:()=>{},now:now+i*30000,saveLive:()=>{},refreshLive:()=>{},refreshing:false});
  const article=root.props.children;const children=article.props.children.flat(Infinity).filter(Boolean);const keys=children.filter(c=>c&&typeof c==='object'&&c.key!==null).map(c=>c.key);
  assert.equal(new Set(keys).size,keys.length,'duplicate sibling keys can leave stale player panels in the DOM');
  assert.equal(children.filter(c=>c?.type?.name==='MatchInsightsPanel').length,1);
 }
});
