import assert from 'node:assert/strict';import test from 'node:test';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';import {build} from 'esbuild';
const {outputFiles}=await build({stdin:{resolveDir:new URL('..',import.meta.url).pathname,contents:`export * from './app/analysis/accuracy';export * from './app/analysis/daily-audit';export * from './lib/accuracy-scan';`},bundle:true,platform:'node',format:'esm',write:false});
const a=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const now=Date.parse('2026-11-20T12:00:00Z');
const row=(key,status)=>({key,status,origin:'model'});

test('empirical accuracy excludes unknowns and keeps genuine zero and hundred percent',()=>{
 const stats=a.accuracyTotals([row('a','correct'),row('b','incorrect'),row('c','pending'),row('d','unverified'),row('e','unsupported')]);
 assert.equal(stats.rate,.5);assert.equal(stats.total,5);assert.equal(a.accuracyTotals([]).rate,null);
 assert.equal(a.accuracyTotals([row('a','incorrect')]).rate,0);assert.equal(a.accuracyTotals([row('a','correct')]).rate,1);
});

test('a repeated selection across coupons and the archive counts once; contradictory results do not become a hit',()=>{
 const rows=[row('same','correct'),row('same','correct'),row('same','pending'),row('other','incorrect')];
 assert.equal(a.accuracyTotals(rows).total,2);assert.equal(a.accuracyTotals(rows).rate,.5);
 const conflict=a.accuracyTotals([...rows,row('same','incorrect')]);assert.equal(conflict.conflict,1);assert.equal(conflict.rate,0);
 assert.notEqual(a.selectionKey('Arsenal','Chelsea','2026-11-19','home','en'),
  a.selectionKey('Arsenal','Chelsea','2026-11-19','home','eng_cup_efl-cup'));
 assert.equal(a.selectionKey('Barcelona (Kadın)','Arsenal (Kadın)','2026-11-19','home')===a.selectionKey('Barcelona','Arsenal','2026-11-19','home'),false);
});

test('score, half and corner markets use their own evidence and never turn missing counts into zero',()=>{
 const fixture={score:[2,1]};assert.equal(a.evaluateAccuracyMarket('home',fixture),'correct');assert.equal(a.evaluateAccuracyMarket('away',fixture),'incorrect');
 assert.equal(a.evaluateAccuracyMarket('iy-home',fixture),'unverified');
 assert.equal(a.evaluateAccuracyMarket('iy-no-btts',{score:[0,0],halfScore:[0,0]}),'correct');
 assert.equal(a.evaluateAccuracyMarket('iy-home',{score:[0,0],halfScore:[1,0]}),'unverified');
 assert.equal(a.evaluateAccuracyMarket('count:cornersFirstHalf:under:5.5',fixture),'unverified');
 assert.equal(a.evaluateAccuracyMarket('count:cornersFirstHalf:under:5.5',{...fixture,counts:{home_corners_1h:'0',away_corners_1h:'0'}}),'correct');
 assert.equal(a.evaluateAccuracyMarket('count:cornersFirstHalf:under:5.5',{...fixture,counts:{home_corners_1h:'',away_corners_1h:'0'}}),'unverified');
 const inconsistent={...fixture,counts:{home_corners:'2',away_corners:'1',home_corners_1h:'3',away_corners_1h:'1'}};
 assert.equal(a.evaluateAccuracyMarket('count:cornersFirstHalf:under:5.5',inconsistent),'unverified');
 assert.equal(a.evaluateAccuracyMarket('count:corners:under:5.5',inconsistent),'correct');
 assert.equal(a.evaluateAccuracyMarket('some-unsupported-market',fixture),'unsupported');
 assert.equal(a.couponAccuracyStatus(['correct','incorrect']),'incorrect');assert.equal(a.couponAccuracyStatus(['incorrect','pending']),'pending');
 assert.equal(a.couponAccuracyStatus(['correct','unverified']),'unverified');
});

test('all 1000 immutable model records are scanned without recomputing predictions; existing 48 verified outcomes remain usable offline',async()=>{
 const manifest=JSON.parse(readFileSync(new URL('../app/data/accuracy-manifest.json',import.meta.url),'utf8'));
 const sha=p=>createHash('sha256').update(readFileSync(new URL(p,import.meta.url))).digest('hex');
 assert.equal(manifest.sources.seed,sha('../app/data/seed.json'));assert.equal(manifest.sources.daily,sha('../public/daily-series-20261116.json'));
 assert.equal(a.lockedAccuracyMatches,1000);assert.equal(a.accuracyModelGroups.flat().length,1000);
 const offline={get:async()=>null};const observations=[];for(let i=0;i<a.accuracyModelGroups.length;i++)observations.push(...await a.scanModelGroup(i,now,offline));
 const seed=JSON.parse(readFileSync(new URL('../app/data/seed.json',import.meta.url),'utf8')),results=JSON.parse(readFileSync(new URL('../app/data/forward-results.json',import.meta.url),'utf8'));
 const known=seed.pros.filter(m=>results[m.id]?.status==='verified'&&Date.parse(results[m.id].checkedAt)<=now);const expected=known.filter(m=>{const [h,b]=results[m.id].score.split(/[-–:]/).map(Number);return m.pick===(h>b?'1':h<b?'2':'X');}).length;
 const stats=a.accuracyTotals(observations);assert.equal(stats.correct+stats.incorrect,48);assert.equal(stats.correct,expected);assert.ok(stats.pending>0);assert.ok(stats.unverified>0);
});

test('daily frozen selections require a verified archive final; only exact feed fixtures can disagree',async()=>{
 const i=a.accuracyModelGroups.findIndex(group=>group.some(m=>m.id==='DAILY-0011')),target=a.accuracyModelGroups[i].find(m=>m.id==='DAILY-0011');
 const fixture={id:target.fixtureId,home:target.home,away:target.away,kickoff:target.kickoff,score:[2,1],halfScore:[1,0]};
 const feeds={get:async()=>({fixtures:[fixture]})};
 const rows=await a.scanModelGroup(i,now,feeds);const key=market=>a.archiveSelectionKey(target,market);
 assert.ok(target.markets.every(m=>rows.find(r=>r.key===key(m)).status==='unverified'));
 const verifiedAt=Date.parse('2026-11-25T12:00:00Z');
 const conflict=await a.scanModelGroup(i,verifiedAt,feeds);
 assert.ok(target.markets.every(m=>conflict.find(r=>r.key===key(m)).status==='conflict'));
 const wrong={get:async()=>({fixtures:[{...fixture,kickoff:'invalid'},{
  ...fixture,kickoff:new Date(Date.parse(fixture.kickoff)+3600000).toISOString(),
 }]})};
 const changed=await a.scanModelGroup(i,verifiedAt,wrong);
 for(const market of target.markets)assert.equal(changed.find(r=>r.key===key(market)).status,
  a.evaluateAccuracyMarket(market,{score:[1,1],halfScore:[1,0]}));
});

test('coupon scan ignores stored hit flags, rejects reused fixture IDs and retains trusted saved scores only when source is unreachable',async()=>{
 const match={leagueId:'en',season:2026,fixtureId:'fixture-one',home:'Arsenal',away:'Chelsea',kickoff:'2026-11-18T18:00:00Z',markets:['away']};
 const coupon={id:'one',matches:[match],savedAt:Date.parse('2026-11-17T10:00:00Z'),hit:true,outcomes:[{fixtureId:match.fixtureId,score:[2,0],won:true,source:'https://example.test/results'}]};
 const rows=await a.scanTrackedCoupon(coupon,now,{get:async()=>null});assert.equal(rows[0].status,'incorrect');assert.equal(rows[1].status,'incorrect');
 const changed=await a.scanTrackedCoupon(coupon,now,{get:async()=>({season:2026,league:{slug:'ENG_1_premier-league'},fixtures:[{id:match.fixtureId,home:match.home,away:match.away,kickoff:'2026-11-19T18:00:00Z',score:[0,2]}]})});assert.equal(changed[0].status,'unverified');
 const invalid=await a.scanTrackedCoupon({...coupon,savedAt:Date.parse(match.kickoff)+1},now,{get:async()=>null});assert.equal(invalid[0].status,'unverified');
});

test('locked archive cohorts are split by frozen id and every one of 1000 rows lands in exactly one cohort',async()=>{
 assert.equal(a.archiveGroup('TEST-0001'),'first500');assert.equal(a.archiveGroup('DAILY-0500'),'daily500');
 assert.equal(a.archiveGroup('TEST-1'),null);assert.equal(a.archiveGroup('x-DAILY-0001'),null);
 const manifest=JSON.parse(readFileSync(new URL('../app/data/accuracy-manifest.json',import.meta.url),'utf8'));
 const counts={first500:0,daily500:0};for(const r of manifest.rows)counts[a.archiveGroup(r.id)]++;
 assert.deepEqual(counts,{first500:500,daily500:500});
 // Offline feed: every archive observation must still carry its cohort, and none may be mislabelled personal.
 const feeds={failures:0,async get(){this.failures++;return null;}};const seen=new Set();
 for(let i=0;i<a.accuracyModelGroups.length;i++)for(const o of await a.scanModelGroup(i,now,feeds)){assert.ok(o.group==='first500'||o.group==='daily500');seen.add(o.group);}
 assert.deepEqual([...seen].sort(),['daily500','first500']);
});

test('cohort breakdown keeps per-source percentages separate while the overall rate counts a shared selection once',()=>{
 const rows=[{key:'s',status:'incorrect',origin:'model',group:'personal'},{key:'s',status:'incorrect',origin:'model',group:'first500'},{key:'t',status:'correct',origin:'model',group:'daily500'}];
 assert.equal(a.accuracyTotals(rows).total,2);assert.equal(a.accuracyTotals(rows).rate,.5);
 assert.equal(a.accuracyTotals(rows.filter(r=>r.group==='personal')).rate,0);
 assert.equal(a.accuracyTotals(rows.filter(r=>r.group==='daily500')).rate,1);
});

test('two-source daily finals settle only first-half outcomes forced by the 90-minute score',async()=>{
 const i=a.accuracyModelGroups.findIndex(group=>group.some(m=>m.id==='DAILY-0001'));
 const record=a.accuracyModelGroups[i].find(m=>m.id==='DAILY-0001');
 const observations=await a.scanModelGroup(i,Date.parse('2026-11-22T12:00Z'),{get:async()=>null});
 const expected={'over-1.5':'incorrect','iy-no-btts':'correct','12':'correct'};
 for (const market of record.markets) {
  const key=a.archiveSelectionKey(record,market);
  assert.equal(observations.find(row=>row.key===key).status,expected[market]);
 }
 assert.equal(a.evaluateVerifiedAccuracyMarket('iy-draw',{score:[0,1]}),'unverified');
});

test('a disputed half-time score does not erase an outcome forced by the verified final',async()=>{
 const index=a.accuracyModelGroups.findIndex(group=>group.some(row=>row.id==='DAILY-0208'));
 const record=a.accuracyModelGroups[index].find(row=>row.id==='DAILY-0208');
 const feed={get:async()=>({fixtures:[{...record,id:record.fixtureId,score:[2,0],halfScore:[0,0]}]})};
 const observations=await a.scanModelGroup(index,Date.parse('2026-12-11T01:20:00Z'),feed);
 assert.equal(observations.find(row=>row.key===a.archiveSelectionKey(record,'iy-1x')).status,'correct');
});

test('the updated archive keeps first-half statistics tied to their own observation time',()=>{
 const series=JSON.parse(readFileSync(new URL('../public/daily-series-20261116.json',import.meta.url),'utf8'));
 const saved=JSON.parse(readFileSync(new URL('../app/data/daily-verified-results.json',import.meta.url),'utf8'));
 const period=Date.parse(saved['DAILY-0442'].periodCheckedAt);
 const before=a.buildDailyAudit(series,period-1,'2026-12-06');
 const after=a.buildDailyAudit(series,period,'2026-12-06');
 assert.equal(after.matches.verified,226);
 assert.deepEqual([after.total.n,after.total.hits],[666,523]);
 assert.equal(before.rows.find(row=>row.match.id==='DAILY-0442').evidence.outcome.counts,undefined);
 assert.deepEqual(after.rows.find(row=>row.match.id==='DAILY-0442').evidence.outcome.counts,{home_corners_1h:'3',away_corners_1h:'1'});
 assert.equal(after.rows.find(row=>row.match.id==='DAILY-0272').evidence.outcome.firstHalfCardTotal,0);
});

test('daily calibration uses frozen odds-free probabilities and only corroborated finals', async()=>{
 const at=Date.parse('2026-11-22T12:00Z');
 const offline={get:async()=>null};
 const observations=(await Promise.all(a.accuracyModelGroups.map((_,index)=>a.scanModelGroup(index,at,offline)))).flat();
 const [goals,doubleChance]=a.dailyCalibration(observations);
 assert.deepEqual([goals.count,goals.hits,doubleChance.count,doubleChance.hits],[48,36,28,21]);
 assert.equal(goals.meanProbability.toFixed(3),'0.841');
 assert.equal(doubleChance.meanProbability.toFixed(3),'0.842');
 const repeated=observations.find(row=>row.calibration?.market==='over-1.5'&&row.status==='incorrect');
 assert.deepEqual(a.dailyCalibration([...observations,repeated]),a.dailyCalibration(observations));
 assert.equal(a.dailyCalibration([...observations,{...repeated,status:'conflict'}])[0].count,47);
});

test('daily report settles the recorded 90 minute result and keeps pending and postponed matches out of accuracy',async()=>{
 const series=JSON.parse(readFileSync(new URL('../public/daily-series-20261116.json',import.meta.url),'utf8'));
 const latest=a.buildDailyAudit(series,Date.parse(a.dailyAuditAt),a.dailyAuditThroughDay);
 assert.equal(latest.matches.verified,218);
 assert.equal(latest.total.n,643);
 assert.equal(latest.total.hits,506);
 const full=a.buildDailyAudit(series,Date.parse('2026-12-11T01:20:00Z'),'2026-12-06');
 assert.equal(full.rows.length,500);
 assert.deepEqual(full.matches,{verified:218,postponed:1,conflict:0,pending:0,unverified:281});
 assert.equal(full.total.hits,506);
 const previous=a.buildDailyAudit(series,Date.parse('2026-11-26T12:19:07Z'),'2026-11-26');
 assert.deepEqual([previous.matches.verified,previous.total.n,previous.total.hits],[203,600,469]);
 assert.deepEqual(latest.rows.find(row=>row.match.id==='DAILY-0208').evidence.outcome.halfScore,[1,0]);
 assert.deepEqual(latest.rows.find(row=>row.match.id==='DAILY-0204').evidence.outcome.halfScore,[1,0]);
 const offline={get:async()=>null};
 const scanned=(await Promise.all(a.accuracyModelGroups.map((_,i)=>a.scanModelGroup(i,Date.parse(a.dailyAuditAt),offline)))).flat();
 const daily=a.accuracyTotals(scanned.filter(row=>row.group==='daily500'));
 assert.equal(daily.correct,latest.total.hits);
 assert.equal(daily.correct+daily.incorrect,latest.total.n);
 assert.equal(latest.rows.find(row=>row.match.id==='DAILY-0186').status,'verified');
 assert.deepEqual(latest.rows.find(row=>row.match.id==='DAILY-0186').evidence.outcome.halfScore,[0,1]);
 const asOf=Date.parse('2026-11-24T20:24:00Z');
 const audit=a.buildDailyAudit(series,asOf,'2026-11-24');
 assert.equal(audit.rows.length,186);
 assert.deepEqual(audit.firstPick,{
  eligible:49,paired:49,originalHits:37,revisedHits:39,improved:2,worsened:0,unscoredSwitches:0,
 });
 assert.equal(Object.values(audit.matches).reduce((sum,count)=>sum+count,0),186);
 assert.equal(audit.rows.find(row=>row.match.id==='DAILY-0083').status,'postponed');
 assert.equal(audit.rows.find(row=>row.match.id==='DAILY-0186').status,'pending');
 assert.equal(audit.total.n,504);
 assert.deepEqual(audit.highConfidence.map(({market,standard,high})=>[market,standard.n,standard.hits,high.n,high.hits]),[
  ['over-1.5',39,24,80,68],['x2',6,2,11,8],
 ]);
 assert.equal(audit.calibration.baseline.n,108);
 assert.ok(audit.calibration.candidate.brier>audit.calibration.baseline.brier);
 assert.ok(audit.calibration.candidate.logLoss>audit.calibration.baseline.logLoss);
 assert.equal(audit.matches.verified,168);
 assert.equal(audit.rows.find(row=>row.match.id==='DAILY-0004').selections.find(row=>row.market==='iy-1x').status,'correct');
 const prior=a.buildDailyAudit(series,Date.parse('2026-11-24T19:25:00Z'),a.dailyAuditThroughDay);
 const coritiba=prior.rows.find(row=>row.match.id==='DAILY-0001');
 assert.equal(coritiba.evidence.outcome.halfScore,undefined);
 assert.equal(coritiba.selections.find(row=>row.market==='iy-no-btts').status,'correct');
 assert.equal(prior.rows.find(row=>row.match.id==='DAILY-0004').selections.find(row=>row.market==='iy-1x').status,'unverified');
 assert.deepEqual(audit.rows.find(row=>row.match.id==='DAILY-0163').evidence.outcome.score,[2,2]);
 assert.equal(audit.summaries.filter(row=>row.market.startsWith('count:cornersFirstHalf:')).reduce((n,row)=>n+row.n,0),4);
 assert.equal(audit.total.n,audit.summaries.reduce((n,row)=>n+row.n,0));
 const index=a.accuracyModelGroups.findIndex(group=>group.some(row=>row.id==='DAILY-0163'));
 const target=a.accuracyModelGroups[index].find(row=>row.id==='DAILY-0163');
 const extraTime={...target,score:[4,2],halfScore:[1,0]};
 const observations=await a.scanModelGroup(index,asOf,{get:async()=>({fixtures:[extraTime]})});
 for(const market of target.markets){
  const key=a.archiveSelectionKey(target,market);
  const result=a.evaluateAccuracyMarket(market,{score:[2,2],halfScore:[1,0]});
  assert.equal(observations.find(row=>row.key===key).status,result);
 }
});
