import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
const mocks={
 'react':`export const useState=(...args)=>globalThis.ocrHarness.useState(...args);export const useRef=(...args)=>globalThis.ocrHarness.useRef(...args);export const useMemo=f=>f();`,
 'react/jsx-runtime':`export const Fragment=Symbol.for('fragment');export const jsx=(type,props)=>({type,props});export const jsxs=jsx;`,
 'lucide-react':`export const FileImage=()=>null,Plus=()=>null,X=()=>null;`,
 '../reporting':`export const LinkOut=()=>null,PanelTitle=()=>null;`,
 './coupon':`export const decimalOdds=()=>null,readCouponSelections=()=>({legs:[]}),hasUnsupportedCornerCombination=()=>false,couponSelectionImpact=()=>[];`,
 './model':`export const formatNumber=String,formatProbability=String,isMarket=()=>true,marketAvailable=()=>true,marketLabel=String;`,
 './score-markets':`export const rulesUrl='https://example.test';`,
 './tracked-coupons':`export const AutomaticCouponTracking=()=>null;`,
 './tracking':`export const canTrackFixture=()=>false,isTrackableMarket=()=>false,trackingThreshold=.4;`,
 './iddaa-odds-panel':`export const IddaaOddsProvider=()=>null,IddaaQuote=()=>null,IddaaMarketOptions=()=>null;`,
 './coupon-markets':`export const couponSelectionAvailable=()=>true,couponSelectionLabel=String,parseCornerMarket=()=>null;`,
 './ocr':`export const readCouponImage=()=>new Promise(resolve=>{globalThis.ocrHarness.resolve=resolve;});`,
};
const {outputFiles}=await build({stdin:{resolveDir:new URL('..',import.meta.url).pathname,contents:`export {CouponPanel} from './app/analysis/coupon-panel';`},bundle:true,platform:'node',format:'esm',write:false,plugins:[{name:'controlled-ocr',setup(b){b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:'mock'}:null);b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path]}));}}]});
const {CouponPanel}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const nodes=n=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(nodes):[n,...nodes(n.props?.children)];
const text=n=>n==null?'':typeof n==='object'?Array.isArray(n)?n.map(text).join(''):text(n.props?.children):String(n);
function harness(){
 const values=[];let index=0,view;
 const h={useState(initial){const i=index++;if(!(i in values))values[i]=typeof initial==='function'?initial():initial;return[values[i],next=>values[i]=typeof next==='function'?next(values[i]):next];},useRef(initial){const i=index++;if(!(i in values))values[i]={current:initial};return values[i];},render(){globalThis.ocrHarness=h;index=0;view=CouponPanel({forecasts:[],legs:[],changeLegs(){},odds:'',changeOdds(){},estimate:null,calculated:false,trackingAllowed:false,calculate(){},findMatches:async()=>''});},find(predicate){return nodes(view).find(predicate);},output(){return text(view);},async settle(){for(let i=0;i<4;i++){await new Promise(resolve=>setImmediate(resolve));h.render();}}};h.render();return h;
}
test('typing during real component OCR completion preserves manual edits; unchanged text accepts recognition',async()=>{
 const h=harness(),upload=()=>h.find(n=>n.props?.['aria-label']==='Kupon ekran görüntüsü').props.onChange({currentTarget:{files:[{type:'image/png',size:10}],value:'fixture'}});
 upload();await h.settle();assert.equal(typeof h.resolve,'function');
 h.find(n=>n.type==='textarea').props.onChange({target:{value:'My edited coupon'}});h.render();h.resolve('Old screenshot coupon');await h.settle();
 assert.equal(h.find(n=>n.type==='textarea').props.value,'My edited coupon');assert.match(h.output(),/Yazdıkların korundu/);
 upload();await h.settle();h.resolve('Fresh recognized coupon');await h.settle();assert.equal(h.find(n=>n.type==='textarea').props.value,'Fresh recognized coupon');
 delete globalThis.ocrHarness;
});
