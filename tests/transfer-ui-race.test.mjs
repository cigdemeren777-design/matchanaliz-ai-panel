import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';

// Exercise the actual React component's event handlers with a minimal hook
// scheduler. Source/odds dependencies are controlled; this is not a DOM/browser test.
const virtual={
 'react/jsx-runtime':`export const Fragment=Symbol.for("test.fragment");export const jsx=(type,props,key)=>({type,props,key});export const jsxs=jsx;`,
 react:`export const useState=(...a)=>globalThis.transferUiHarness.useState(...a);export const useRef=(...a)=>globalThis.transferUiHarness.useRef(...a);export const useEffect=(...a)=>globalThis.transferUiHarness.useEffect(...a);export const useLayoutEffect=useEffect;`,
 './fixtures':`export const leagues=[];export const formatKickoff=x=>x;export const fixtureStatus=()=>"upcoming";export const fixtureCompetition=c=>c.feed.league.name;`,
 './model':`export const formatNumber=x=>String(x);export const formatProbability=x=>String(x);`,
 './feed-source':`export const loadFeeds=async()=>({feeds:[],missing:[],partial:[]});`,
 './recommendations':`export const turkeyDay=()=>"day";export const generateCoupons=async()=>[globalThis.transferUiHarness.coupon];export const matchRecommendations=()=>[];export const recommendationShortlists=()=>({under:[],over:[]});`,
 './recommendation-panel':`export const RecommendationDetails=()=>null;`,
 './recommendation-data':`export const scanRecommendations=async()=>({choices:[],analyses:[],priced:0});export const splitRecommendationAvailability=()=>({sportsbook:[],analysisOnly:[]});export const refreshGeneratedCoupon=(...a)=>globalThis.transferUiHarness.refresh(...a);`,
 './recommendation-explorer':`export const exploreCoupons=async()=>({coupons:[]});export const validateExploratoryCoupon=()=>null;`,
 './manual-coupon-selection':`export const nightMatchSearch=(query)=>{globalThis.transferUiHarness.lastNightQuery=query;return[];};export const generationContextKey=(mode)=>mode;export const manualMatchSearch=()=>[];export const resolveManualMatches=()=>({found:[],missing:[]});export const updateManualMatches=(x)=>x;`,
 './iddaa-odds':`export const observationAge=()=>0;export const oddsFreshness=60000;`,
};
const root=new URL('..',import.meta.url).pathname;
const {outputFiles}=await build({stdin:{resolveDir:root,contents:`export {DailyCouponPanel} from './app/analysis/daily-coupon-panel';`},bundle:true,platform:'node',format:'esm',write:false,plugins:[{name:'controlled-ui-runtime',setup(b){b.onResolve({filter:/.*/},args=>Object.hasOwn(virtual,args.path)?{path:args.path,namespace:'controlled'}:null);b.onLoad({filter:/.*/,namespace:'controlled'},args=>({contents:virtual[args.path]}));}}]});
const {DailyCouponPanel}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const text=node=>node==null||typeof node==='boolean'?'':typeof node==='string'||typeof node==='number'?String(node):Array.isArray(node)?node.map(text).join(''):text(node.props?.children);
function elements(node){if(!node||typeof node!=='object')return[];if(Array.isArray(node))return node.flatMap(elements);return[node,...elements(node.props?.children)];}
function harness(){
 const state=[],effects=[],pending=[];let index=0,dirty=false,view;
 const h={coupon:{key:'generated',p:.5,odd:2,selections:[]},imports:[],refreshCalls:0,
  props:{hasLegs:true,couponStateKey:'existing-A',manualMatches:[],changeManualMatches(){},mode:'today',changeMode(){},importCoupon(c){h.imports.push(c);}},
  useState(initial){const i=index++;if(!(i in state))state[i]=typeof initial==='function'?initial():initial;return[state[i],value=>{const next=typeof value==='function'?value(state[i]):value;if(!Object.is(next,state[i])){state[i]=next;dirty=true;}}];},
  useRef(initial){const i=index++;if(!(i in state))state[i]={current:initial};return state[i];},
  useEffect(fn,deps){const i=index++,prior=effects[i];if(!prior||deps.some((value,j)=>!Object.is(value,prior.deps[j]))){pending.push(()=>{prior?.cleanup?.();effects[i]={deps,cleanup:fn()};});}},
  refresh(){h.refreshCalls++;return new Promise(resolve=>{h.resolve=resolve;});},
  render(){globalThis.transferUiHarness=h;do{dirty=false;index=0;view=DailyCouponPanel(h.props);while(pending.length)pending.shift()();}while(dirty);return view;},
  button(label){const button=elements(h.render()).find(e=>e.type==='button'&&text(e)===label);assert.ok(button,'Missing button '+label);return button;},
  async settle(){await new Promise(resolve=>setImmediate(resolve));h.render();},
  dispose(){for(const effect of effects)effect?.cleanup?.();delete globalThis.transferUiHarness;},
  output(){return text(h.render());},
 };
 return h;
}

test('an edited existing coupon is never overwritten by an older in-flight transfer',async t=>{
 const originalWindow=globalThis.window;globalThis.window={setInterval:()=>1};t.after(()=>{globalThis.window=originalWindow;});
 const h=harness();t.after(()=>h.dispose());
 h.button('Bugünün kuponlarını oluştur').props.onClick();await h.settle();
 h.button('Oranları doğrula ve kupona aktar').props.onClick();h.render();
 h.button('Mevcut kuponun yerine doğrulayıp aktar').props.onClick();await h.settle();assert.equal(h.refreshCalls,1);
 h.props={...h.props,couponStateKey:'new-user-edit'};h.render();
 h.resolve(h.coupon);await h.settle();assert.equal(h.imports.length,0);assert.match(h.output(),/mevcut kupon değişti/);
});
test('replacement confirmation is tied to the exact existing coupon, and unchanged confirmation can transfer',async t=>{
 const originalWindow=globalThis.window;globalThis.window={setInterval:()=>1};t.after(()=>{globalThis.window=originalWindow;});
 const h=harness();t.after(()=>h.dispose());
 h.button('Bugünün kuponlarını oluştur').props.onClick();await h.settle();
 h.button('Oranları doğrula ve kupona aktar').props.onClick();h.render();
 h.props={...h.props,couponStateKey:'existing-B'};h.render();
 h.button('Oranları doğrula ve kupona aktar').props.onClick();h.render();assert.equal(h.refreshCalls,0);
 h.button('Mevcut kuponun yerine doğrulayıp aktar').props.onClick();await h.settle();assert.equal(h.refreshCalls,1);
 h.resolve(h.coupon);await h.settle();assert.equal(h.imports.length,1);
});
test('a newly created coupon is protected even when transfer started with an empty coupon',async t=>{
 const originalWindow=globalThis.window;globalThis.window={setInterval:()=>1};t.after(()=>{globalThis.window=originalWindow;});
 const h=harness();h.props={...h.props,hasLegs:false,couponStateKey:'empty'};t.after(()=>h.dispose());
 h.button('Bugünün kuponlarını oluştur').props.onClick();await h.settle();
 h.button('Oranları doğrula ve kupona aktar').props.onClick();await h.settle();assert.equal(h.refreshCalls,1);
 h.props={...h.props,hasLegs:true,couponStateKey:'created-while-fetching'};h.render();h.resolve(h.coupon);await h.settle();assert.equal(h.imports.length,0);
});

test('changing a night team query invalidates generated coupons and rejects an older pending transfer',async t=>{
 const originalWindow=globalThis.window;globalThis.window={setInterval:()=>1};t.after(()=>{globalThis.window=originalWindow;});
 const h=harness();h.props={...h.props,mode:'tonight',hasLegs:false};t.after(()=>h.dispose());
 h.button('Gece maçlarından kupon oluştur').props.onClick();await h.settle();assert.equal(h.lastNightQuery,'');
 h.button('Oranları doğrula ve kupona aktar').props.onClick();await h.settle();assert.equal(h.refreshCalls,1);
 const field=elements(h.render()).find(e=>e.type==='input'&&e.props.placeholder?.startsWith('Örn. Meksika'));
 assert.ok(field);field.props.onChange({target:{value:'Meksika'}});h.render();
 h.resolve(h.coupon);await h.settle();assert.equal(h.imports.length,0);
 h.button('Gece maçlarından kupon oluştur').props.onClick();await h.settle();assert.equal(h.lastNightQuery,'Meksika');
});
