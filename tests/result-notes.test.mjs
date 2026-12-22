import assert from "node:assert/strict";
import test from "node:test";
import {createRequire} from "node:module";
import {build} from "esbuild";

test("verification evidence never becomes a prediction error explanation",async()=>{
  const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`
    import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
    import {ResultNotes} from './app/result-notes';import {resultSchema} from './app/data/records';
    export const parse=value=>resultSchema.parse(value);
    export const render=(result,hit)=>renderToStaticMarkup(React.createElement(ResultNotes,{result,hit}));
  `},bundle:true,platform:"node",format:"cjs",write:false});
  const loaded={exports:{}};new Function("require","module","exports",outputFiles[0].text)(createRequire(import.meta.url),loaded,loaded.exports);
  const {parse,render}=loaded.exports;
  const result=parse({status:"reported",score:"2-1",reason:"Tarih ve skor iki kaynakta eşleşti.",source1:"",source2:""});
  const correct=render(result,true);assert.match(correct,/Tarih ve skor/);assert.doesNotMatch(correct,/Hata nedeni|yanılma/);
  const incorrect=render(result,false);assert.match(incorrect,/Tarih ve skor/);assert.match(incorrect,/<strong>Hata nedeni<\/strong>/);assert.match(incorrect,/henüz incelenmedi/);
  assert.doesNotMatch(render(result,null),/Hata nedeni/);assert.match(render(undefined,null),/Sonuç bekleniyor/);
});
