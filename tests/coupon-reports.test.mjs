import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:'export * from "./app/data/coupon-reports.ts"; export {workspaceSchema,emptyWorkspace} from "./app/data/records.ts";'},bundle:true,platform:"node",format:"esm",write:false});
const {couponReportSchema,parseReportImport,mergeCouponReports,reportAudit,legEvidence,workspaceSchema,emptyWorkspace}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const leg=(index,market,odds)=>({home:`Home ${index}`,away:`Away ${index}`,market,odds,reportedResult:"won",score:[2,1],halfScore:null,firstHalfCorners:null,firstHalfCards:null});
function receipt(){return {id:"RPT-example",provider:"iddaa",source:"screenshot",reportedAt:"2026-11-16T00:00:00Z",receiptTime:"15.11.2026 22:19",origin:"user-reported-panel",result:"won",displayedTotalOdds:"3.00",stake:"200.00",payout:"600.75",basePayout:"539.58",bonusPayout:"61.17",currency:"TRY",note:"Generic test fixture",legs:[
  leg(1,{kind:"first-half-cards",line:1.5,side:"under"},"1.32"),
  {...leg(2,{kind:"first-half-corners",line:3.5,side:"over"},"1.26"),firstHalfCorners:4},
  {...leg(3,{kind:"btts",side:"yes"},"1.40"),score:[2,3]},
  leg(4,{kind:"home-win-and-over",line:2.5},"1.29"),
]};}
const envelope=reports=>JSON.stringify({format:"matchanaliz-coupon-reports",version:1,reports});

test("a reported four-selection receipt remains one coupon, separate from generated coupon limits",()=>{
  const reports=parseReportImport(envelope([receipt()]));assert.equal(reports.length,1);assert.equal(reports[0].legs.length,4);
});
test("receipt payouts use the decimal leg product rather than the rounded total",()=>{
  const audit=reportAudit(receipt());assert.equal(Number(audit.product),3.0037392);assert.equal(audit.roundedOdds,"3.00");
  assert.equal(audit.expectedPayout,"600.75");assert.equal(audit.net,"400.75");assert.equal(audit.payoutMatches,true);assert.equal(audit.displayedOddsMatch,true);assert.equal(audit.bonusMatches,true);
});
test("a reported winning card bet does not invent the missing first-half card count",()=>{
  const report=receipt();assert.equal(report.legs[0].firstHalfCards,null);assert.equal(legEvidence(report.legs[0]).hit,null);
  assert.deepEqual(reportAudit(report).evidence.map(x=>x.hit),[null,true,true,true]);
});
test("reported zero counts are actual evidence and differ from missing counts",()=>{
  const item=receipt().legs[0];assert.equal(legEvidence({...item,firstHalfCards:0}).hit,true);assert.equal(legEvidence({...item,firstHalfCards:2}).hit,false);
});
test("conflicting outcomes stay visible without silently rewriting the reported provider settlement",()=>{
  const report=receipt();report.legs[1].firstHalfCorners=3;assert.deepEqual(reportAudit(report).conflicts,[1]);assert.equal(report.legs[1].reportedResult,"won");
});
test("same-home combined outcome requires both a home win and strictly more than the line",()=>{
  const item=receipt().legs[3];assert.equal(legEvidence({...item,score:[1,1]}).hit,false);assert.equal(legEvidence({...item,score:[1,0]}).hit,false);assert.equal(legEvidence({...item,score:[1,2]}).hit,false);
});
test("lost and pending receipts do not become positive return examples",()=>{
  const report=receipt();report.result="lost";report.legs[0].reportedResult="lost";report.payout="0.00";
  assert.equal(couponReportSchema.safeParse(report).success,true);assert.equal(reportAudit(report).expectedPayout,"0.00");assert.equal(reportAudit(report).net,"-200.00");
  report.result="pending";report.payout=null;assert.equal(reportAudit(report).expectedPayout,null);assert.equal(reportAudit(report).net,null);
});
test("void selections refund their stake contribution and cannot multiply the price",()=>{
  const report=receipt();report.legs=report.legs.slice(0,1);report.legs[0].reportedResult="void";report.result="void";
  assert.equal(reportAudit(report).product,"1");assert.equal(reportAudit(report).expectedPayout,"200.00");
});
test("payment and promotion mismatches are flagged without treating either as verified profit",()=>{
  const report=receipt();report.payout="600.00";report.displayedTotalOdds="2.00";
  const audit=reportAudit(report);assert.equal(audit.payoutMatches,false);assert.equal(audit.displayedOddsMatch,false);assert.equal(audit.bonusMatches,false);
});
test("receipt schema cannot promote self-reported data into probabilities or verification status",()=>{
  const report=receipt();report.modelProbability=.99;assert.equal(couponReportSchema.safeParse(report).success,false);
  delete report.modelProbability;report.legs[0].verified=true;assert.equal(couponReportSchema.safeParse(report).success,false);
});
test("duplicate imports with changed IDs or selection order are not counted twice",()=>{
  const report=receipt(),duplicate={...receipt(),id:"RPT-duplicate",legs:receipt().legs.reverse()};
  const merged=mergeCouponReports({[report.id]:report},[duplicate]);assert.equal(merged.added,0);assert.equal(Object.keys(merged.reports).length,1);
  assert.equal(parseReportImport(envelope([report,report])).length,1);
});
test("an import cannot silently overwrite a previously saved receipt",()=>{
  const report=receipt();assert.throws(()=>mergeCouponReports({[report.id]:report},[{...report,payout:"100.00"}]),/Aynı kimlikle/);
});
test("old workspaces stay compatible and report records enforce matching keys",()=>{
  assert.deepEqual(workspaceSchema.parse(emptyWorkspace),emptyWorkspace);
  assert.equal(workspaceSchema.safeParse({...emptyWorkspace,couponReports:{wrong:receipt()}}).success,false);
  assert.equal(workspaceSchema.safeParse({...emptyWorkspace,couponReports:{"RPT-example":receipt()}}).success,true);
});
test("invalid prices, ambiguous money, duplicate fixtures and contradictory receipt states are rejected",()=>{
  for(const edit of [r=>r.legs[0].odds="1,32",r=>r.stake="200",r=>r.payout="NaN",r=>r.legs[0].firstHalfCards=-1,r=>r.legs[0].market.line=1,r=>r.legs.push(r.legs[0]),r=>r.legs[0].reportedResult="lost"]){
    const report=receipt();edit(report);assert.equal(couponReportSchema.safeParse(report).success,false);
  }
  assert.throws(()=>parseReportImport(" ".repeat(500_001)),/500 KB/);
  assert.throws(()=>parseReportImport("{broken"),/geçerli JSON/);
});
