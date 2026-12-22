import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
const {outputFiles}=await build({stdin:{resolveDir:process.cwd(),contents:`
 import {createElement} from "react";
 import {renderToStaticMarkup} from "react-dom/server";
 import {BasketballShell} from "./app/basketball/shell";
 export const render=()=>renderToStaticMarkup(createElement(BasketballShell,{onExit:()=>{}},createElement("section",{},"NBA fikstürü")));
`},format:'cjs',platform:'node',bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
const bundle={exports:{}};
new Function('require','module','exports',outputFiles[0].text)(createRequire(import.meta.url),bundle,bundle.exports);
const {render}=bundle.exports;
test('basketball surface has its own heading, NBA slot and neutral return, with no football navigation or editors',()=>{
 const html=render();
 assert.match(html,/Basketbol Tahmini/);
 assert.match(html,/NBA fikstürü/);
 assert.match(html,/<button[^>]*>.*Ana panele dön<\/button>/);
 assert.doesNotMatch(html,/Maç analizi|Beklenen Maçlar|500 maç|15 tahmin|İleriye dönük|Kupon|Futbol|Deney görünümleri|Tahmin ekle|Kişisel kayıtlar|sidebar/i);
});
