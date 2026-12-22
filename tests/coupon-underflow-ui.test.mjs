import assert from "node:assert/strict";
import test from "node:test";
import {createRequire} from "node:module";
import {build} from "esbuild";

test("positive coupon underflow is distinguished from impossible bets in UI and factual answers",async()=>{
  const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`
    import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
    import {CouponPanel} from './app/analysis/coupon-panel';
    import {answerQuestion} from './app/analysis/questions';
    const estimate={p:0,underflow:true,logProbability:-800,matches:[]};
    export const html=renderToStaticMarkup(React.createElement(CouponPanel,{forecasts:[],legs:[],changeLegs(){},odds:'',changeOdds(){},estimate,calculated:true,trackingAllowed:true,calculate(){},findMatches:async()=>''}));
    const coupon={...estimate,matches:[{p:.001,forecast:{fixture:{home:'Team A',away:'Team B'}}}]};
    export const underflowAnswer=answerQuestion('Kupon riski ne?',[],coupon,'').join(' ');
    export const zeroAnswer=answerQuestion('Kupon riski ne?',[],{...coupon,underflow:false,logProbability:-Infinity},'').join(' ');
  `},bundle:true,platform:"node",format:"cjs",write:false});
  const loaded={exports:{}};new Function("require","module","exports",outputFiles[0].text)(createRequire(import.meta.url),loaded,loaded.exports);
  assert.match(loaded.exports.html,/<strong>Sayısal sınırın altında<\/strong>/);assert.doesNotMatch(loaded.exports.html,/<strong>%0,0<\/strong>/);
  assert.match(loaded.exports.underflowAnswer,/pozitif.*tam sıfır olarak yorumlanmamalı/);assert.match(loaded.exports.zeroAnswer,/model olasılığı %0,0/);
});
