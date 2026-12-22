import assert from "node:assert/strict";
import test from "node:test";
import {binaryMetrics,legacyFamily,legacyTopThree} from "../scripts/evaluate-recommendations.mjs";

test("historical binary metrics report sample, observed hits, Brier and calibration gap independently",()=>{
  const result=binaryMetrics([{p:.8,hit:true},{p:.6,hit:false}]);
  assert.equal(result.n,2);assert.equal(result.hits,1);assert.equal(result.hitRate,.5);assert.ok(Math.abs(result.brier-.2)<1e-12);
  assert.equal(result.meanProbability,.7);assert.ok(Math.abs(result.calibrationGap-.2)<1e-12);
  assert.equal(binaryMetrics([]).brier,null);
  assert.throws(()=>binaryMetrics([{p:NaN,hit:true}]));
});

test("v35 comparator retains broad under eligibility and picks highest probability within each family",()=>{
  assert.equal(legacyFamily("under-8.5"),"Toplam gol");assert.equal(legacyFamily("iy-under-4.5"),"İlk yarı");
  assert.equal(legacyFamily("count:corners:over:8.5"),null);
  const top=legacyTopThree([{market:"home",p:.4},{market:"1x",p:.8},{market:"under-8.5",p:.999},{market:"under-4.5",p:.9},
    {market:"iy-under-4.5",p:.99},{market:"btts",p:.5}]);
  assert.deepEqual(top.map(row=>row.market),["under-8.5","iy-under-4.5","1x"]);
});
