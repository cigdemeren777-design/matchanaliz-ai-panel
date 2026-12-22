import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';

const {outputFiles}=await build({entryPoints:[new URL('../app/analysis/fixtures.ts',import.meta.url).pathname],bundle:true,platform:'node',format:'esm',write:false});
const {sameTeam,teamKey,isWomensTeam,womensTeamName,mentionsTeam,searchFixtures}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));

test('explicit women markers share club aliases in a separate team identity',()=>{
  for(const marker of ['Women',"Women's",'Womens','Kadın','Kadin','Kadınlar','Kadinlar','Féminin','Femenino','Femení','Frauen','(K)','(W)']){
    assert.equal(isWomensTeam('FC Barcelona '+marker),true,marker);
    assert.equal(sameTeam('FC Barcelona '+marker,'Barça (Kadın)'),true,marker);
    assert.equal(sameTeam('FC Barcelona '+marker,'Barcelona'),false,marker);
    assert.equal(sameTeam('Barcelona','FC Barcelona '+marker),false,marker);
    assert.equal(teamKey('FC Barcelona '+marker),teamKey('Barça (Kadın)'),marker);
  }
  assert.equal(sameTeam('Bayern Frauen','Bayern Münih (K)'),true);
  assert.equal(sameTeam('Man Utd Women','Manchester United (Kadın)'),true);
  assert.notEqual(teamKey('Barcelona'),teamKey('Barcelona Women'));
  assert.equal(teamKey('Barcelona'),'barcelona');
  assert.equal(sameTeam('OL Lyonnes (Kadın)','Lyon Women'),true);
  assert.equal(sameTeam('HB Køge Women','HB Koge (K)'),true);
  assert.equal(sameTeam('OL Lyonnes','Lyon'),false);
  assert.equal(teamKey('Lyon'),'olympique lyonnais');
});

test('women source names can be scoped explicitly without stripping youth, reserves or ambiguous initials',()=>{
  assert.equal(womensTeamName('Barcelona'),'Barcelona (Kadın)');
  assert.equal(womensTeamName('Barcelona Women'),'Barcelona Women');
  assert.equal(womensTeamName(womensTeamName('Arsenal')),'Arsenal (Kadın)');
  for(const name of ['Barcelona U19','Barcelona II','Barcelona B','Barcelona Reserves']){
    assert.equal(sameTeam(womensTeamName(name),'Barcelona (Kadın)'),false,name);
    assert.equal(sameTeam(womensTeamName(name),name),false,name);
  }
  for(const name of ['Barcelona (F)','Barcelona K','Barcelona W','Womenstown','Frauenfeld']){
    assert.equal(isWomensTeam(name),false,name);
    assert.equal(sameTeam(name,'Barcelona (Kadın)'),false,name);
  }
});

test('unqualified mentions find both scopes but explicit women queries exclude the men',()=>{
  assert.equal(mentionsTeam('Barcelona – Arsenal','Barça (Kadın)'),true);
  assert.equal(mentionsTeam('Barcelona – Arsenal','Barcelona'),true);
  assert.equal(mentionsTeam('Barça (K) – Arsenal (K)','Barcelona (Kadın)'),true);
  assert.equal(mentionsTeam('Barça (K) – Arsenal (K)','Barcelona'),false);
  assert.equal(mentionsTeam('Bayern Frauen Arsenal','Bayern Münih (Kadın)'),true);
  assert.equal(mentionsTeam('Inter Milan Women – Como Women','AC Milan (Kadın)'),false);
  assert.equal(mentionsTeam('Inter Milan Women – AC Milan Women','AC Milan (Kadın)'),true);
});

test('unqualified searches expose men and women choices without auto-selecting either',()=>{
  const now=Date.parse('2026-11-19T12:00:00Z'),kickoff='2026-11-20T18:00:00Z';
  const match=(id,home,away)=>({id,home,away,kickoff,score:null});
  const men=match('men','Barcelona','Arsenal'),women=match('women','Barcelona (Kadın)','Arsenal (Kadın)');
  const feeds=[{league:{id:'men',slug:'men',name:'Men'},fixtures:[men]},
    {league:{id:'women',slug:'women',name:'Kadınlar Şampiyonlar Ligi'},fixtures:[women]}];
  for(const query of ['Barcelona','Barça Arsenal','Barcelona - Arsenal']){
    const result=searchFixtures(query,feeds,now);
    assert.equal(result.auto,null,query);
    assert.deepEqual(result.matches.map(item=>item.fixture.id).sort(),['men','women'],query);
  }
  for(const query of ['Barça Women','Barcelona (K)','Barcelona Kadinlar Arsenal','Barcelona (W) - Arsenal (W)','Barcelona Femenino Arsenal']){
    const result=searchFixtures(query,feeds,now);
    assert.equal(result.auto?.fixture.id,'women',query);
    assert.deepEqual(result.matches.map(item=>item.fixture.id),['women'],query);
  }
});
