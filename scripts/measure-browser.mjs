// Source-client layout fixture; no live backend or provider connection is claimed.
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE_PATH??'playwright-core');
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const root=fileURLToPath(new URL('..',import.meta.url));
const dir=resolve(process.argv[2]??'/tmp/matchanaliz-browser-measurement'),base='https://matchanaliz.test';mkdirSync(dir,{recursive:true});
const bundle=await build({stdin:{resolveDir:root,contents:`
import React from 'react';import {createRoot} from 'react-dom/client';
import Dashboard from './app/dashboard';import {ThemeToggle} from './app/theme-toggle';
import {MatchInsightsPanel} from './app/analysis/match-insights-panel';
import {IddaaOddsProvider,IddaaOddsPanel} from './app/analysis/iddaa-odds-panel';
import {readCouponSelections} from './app/analysis/coupon';
window.__qaParseCoupon=text=>readCouponSelections(text,[{fixture:{id:'ocr-fixture',home:'Arsenal',away:'Chelsea'}}]);
const candidate={fixture:{id:'fixture-only',home:'Team A',away:'Team B',kickoff:new Date(Date.now()+86400000).toISOString(),score:null},feed:{league:{id:'en',slug:'ENG_1_premier-league'},fixtures:[]}};
const fixtureView=React.createElement('main',{className:'main-inner'},React.createElement('h1',null,'Fixture UI'),React.createElement(MatchInsightsPanel,{candidate,upcoming:true}),React.createElement(IddaaOddsProvider,{candidate},React.createElement(IddaaOddsPanel)));
createRoot(document.getElementById('root')).render(React.createElement(React.Fragment,null,location.hash==='#component-fixture'?fixtureView:React.createElement(Dashboard),React.createElement(ThemeToggle)));
`},bundle:true,platform:'browser',format:'iife',write:false,minify:false,define:{'process.env.NODE_ENV':'"production"'}});
writeFileSync(dir+'/app.js',bundle.outputFiles[0].text);writeFileSync(dir+'/style.css',readFileSync(root+'/app/globals.css'));
const bootstrap=readFileSync(root+'/app/theme-script.ts','utf8').match(/themeBootstrapScript='(.*)';/)[1];
const html=`<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><script>${bootstrap}</script><script defer src="/app.js"></script></head><body><div id="root"></div></body></html>`;
const proxyText=process.env.HTTPS_PROXY??process.env.HTTP_PROXY;
const proxy=proxyText?new URL(proxyText):null;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??'/usr/bin/chromium',chromiumSandbox:true,headless:true,timeout:15000,
 ...(proxy?{proxy:{server:proxy.origin,...(proxy.username?{username:decodeURIComponent(proxy.username),password:decodeURIComponent(proxy.password)}:{})}}:{})});
const sourceHashes=Object.fromEntries(['app/dashboard.tsx','app/globals.css','app/layout.tsx','app/theme-script.ts','app/theme-toggle.tsx','app/analysis/match-insights-panel.tsx','app/analysis/iddaa-odds-panel.tsx'].map(file=>[file,createHash('sha256').update(readFileSync(root+'/'+file)).digest('hex')]));
const report={sourceHashes,clientBundleSha256:createHash('sha256').update(bundle.outputFiles[0].text).digest('hex'),measuredAt:new Date().toISOString(),apiState:'Mocked guest/unavailable; no signed-in user or real provider data.',scope:'Actual source React client components and CSS in real sandboxed Chromium, routed local fixture; API responses mocked (guest or unavailable). Not deployed Worker/session/provider validation, not an actual physical mobile device.',browser:browser.version(),cases:[],themeChecks:[],fixtureChecks:[],workflowChecks:[],nightChecks:[],ocrChecks:[],consoleErrors:[]};
const pages={overview:'Genel bakış',analysis:'Maç ve kupon analizi',upcoming:'Beklenen Maçlar',history:'500 maçlık geçmiş test',forward:'500 maçlık ileriye dönük test',rounds:'15 tahmin turu',matches:'Maç kayıtları',coupons:'Kupon kayıtları','daily-series':'Yeni 500 maç · Günlük seri',tasks:'Sonraki görevler','change-requests':'İstek kutusu'};
try{
 for(const width of JSON.parse(process.env.QA_WIDTHS??'[320,360,768,1280]'))for(const theme of JSON.parse(process.env.QA_THEMES??'["light","dark"]')){
  const context=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:1,reducedMotion:'reduce'});
  const page=await context.newPage();
  let recordsWait=null;let signedIn=false,revision=0,workspace={matches:{},results:{},coupons:{},rounds:{},tasks:{}};
  page.on('pageerror',error=>report.consoleErrors.push({width,theme,message:error.message}));
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin!==base)return route.fulfill({status:503,contentType:'application/json',body:'{"error":"offline test fixture"}'});
   if(url.pathname==='/daily-series-20261116.json')return route.fulfill({contentType:'application/json',body:readFileSync(root+'/public/daily-series-20261116.json','utf8')});
   if(url.pathname==='/api/records'){
    if(!signedIn)return route.fulfill({status:401,contentType:'application/json',body:'{}'});
    if(route.request().method()==='GET'&&recordsWait)await recordsWait;
    if(route.request().method()==='PUT'){const body=route.request().postDataJSON();assert.equal(body.revision,revision);workspace=body.data;revision++;}
    return route.fulfill({contentType:'application/json',body:JSON.stringify({data:workspace,revision})});
   }
   if(url.pathname.startsWith('/ocr/'))return route.fulfill({contentType:url.pathname.endsWith('.js')?'application/javascript':'application/octet-stream',body:readFileSync(root+'/public'+url.pathname)});
   if(url.pathname==='/bootstrap')return route.fulfill({contentType:'text/html',body:'<!doctype html><html><body>bootstrap</body></html>'});
   if(url.pathname==='/style.css')return route.fulfill({contentType:'text/css',body:readFileSync(dir+'/style.css','utf8')});
   if(url.pathname==='/app.js')return route.fulfill({contentType:'text/javascript',body:readFileSync(dir+'/app.js','utf8')});
   if(url.pathname==='/api/match-insights'){
    const players=prefix=>Array.from({length:11},(_,i)=>({id:prefix+i,name:'Test '+prefix+(i+1),minutes:90,games:5,recentShots:8,expected:1.5,atLeastOne:.77,atLeastTwo:.44,atLeastThree:.19,history:[]}));
    const squads=[players('A'),players('B')];
    return route.fulfill({contentType:'application/json',body:JSON.stringify({status:'ready',lineup:[true,true],players:squads,squads})});
   }
   if(url.pathname==='/api/iddaa-odds')return route.fulfill({contentType:'application/json',body:JSON.stringify({status:'ready',mode:'prematch',fetchedAt:Date.now(),serverNow:Date.now(),minimumSelections:1,source:'https://www.iddaa.com/program/futbol',markets:[{key:'fixture',label:'Test maç sonucu',line:'',mbc:3,statusVerified:true,outcomes:[{label:'1',odd:2.1,marketId:'home'},{label:'X',odd:3.2,marketId:'draw'},{label:'2',odd:4.1,marketId:'away'}]}]})});
   if(url.pathname.startsWith('/api/'))return route.fulfill({status:401,contentType:'application/json',body:'{"error":"guest fixture"}'});
   return route.fulfill({contentType:'text/html',body:html});
  });
  await page.goto(base+'/bootstrap');await page.evaluate(value=>localStorage.setItem('matchanaliz-dark',String(value==='dark')),theme);
  await page.addInitScript(()=>{window.__themePaints=[];new PerformanceObserver(list=>{for(const entry of list.getEntries())window.__themePaints.push({name:entry.name,theme:document.documentElement.dataset.theme,background:getComputedStyle(document.body).backgroundColor});}).observe({type:'paint',buffered:true});});
  await page.goto(base+'/#overview');await page.locator('h1').waitFor();await page.waitForTimeout(100);
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),theme);
  const paints=await page.evaluate(()=>window.__themePaints);
  assert.ok(paints.length>0,'No paint observation');assert.ok(paints.every(sample=>sample.theme===theme),'Wrong theme at observed paint');
  for(const [hash,title] of Object.entries(pages)){
   await page.evaluate(hash=>{location.hash=hash;},hash);await page.waitForTimeout(120);
   if(hash==='daily-series'){await page.getByText('Coritiba – Santos',{exact:true}).waitFor();}
   const actual=await page.locator('h1').innerText();
   const layout=await page.evaluate(()=>({viewport:innerWidth,rootWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,theme:document.documentElement.dataset.theme,heading:document.querySelector('h1')?.textContent}));
   const row={width,theme,page:hash,...layout,overflow:Math.max(layout.rootWidth,layout.bodyWidth)-width};
   if(row.overflow>0)row.overflowElements=await page.locator('body *').evaluateAll(elements=>elements.map(el=>({tag:el.tagName,cls:el.className,right:el.getBoundingClientRect().right})).filter(x=>x.right>innerWidth+.1).slice(0,12));
   report.cases.push(row);assert.equal(actual,title,hash+' wrong view');assert.ok(row.overflow<=1,JSON.stringify(row));
   if(['overview','analysis','coupons','daily-series'].includes(hash))await page.screenshot({path:`${dir}/${hash}-${width}-${theme}.png`});
  }
  await page.goto(base+'/#analysis');
  const generationMode=page.getByRole('group',{name:'Kupon üretim modu',exact:true});
  const nightMode=generationMode.getByRole('button',{name:'Gece maçları 00.00–06.00 TSİ',exact:false});
  await nightMode.click();assert.equal(await nightMode.getAttribute('aria-pressed'),'true');
  assert.equal(await generationMode.getByRole('button',{name:'Bugünün maçları',exact:false}).getAttribute('aria-pressed'),'false');
  await page.getByRole('button',{name:'Gece maçlarından kupon oluştur',exact:true}).waitFor();
  await page.getByText('Saat 06.00\'dan önce mevcut gece, daha sonra sıradaki gece kullanılır.',{exact:false}).waitFor();
  const nightLayout=await page.evaluate(()=>({viewport:innerWidth,rootWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth}));
  const nightOverflow=Math.max(nightLayout.rootWidth,nightLayout.bodyWidth)-width;
  assert.ok(nightOverflow<=1,'Night generation controls horizontal overflow');
  await page.screenshot({path:`${dir}/night-generation-${width}-${theme}.png`});
  report.cases.push({width,theme,page:'night-generation',...nightLayout,overflow:nightOverflow});
  await page.goto(base+'/#upcoming');
  const leagueSelect=page.getByLabel('Lig veya kupa',{exact:false});await leagueSelect.selectOption({index:1});
  const nightFixtures=page.getByRole('button',{name:'Gece · 00–06',exact:true});await nightFixtures.click();
  assert.equal(await nightFixtures.getAttribute('aria-pressed'),'true');assert.equal(await leagueSelect.inputValue(),'');
  await page.getByText('Gece maçları · 00.00–06.00',{exact:true}).waitFor();
  await page.getByText('Gece seçimi tüm organizasyonları açar; lig listesinden daraltabilirsin.',{exact:false}).waitFor();
  report.nightChecks.push({width,theme,generationModeSelected:true,generateButtonUpdated:true,fixtureModeSelected:true,leagueFilterReset:true,mockedUnavailableSources:true});
  await page.goto(base+'/#daily-series');await page.getByText('Coritiba – Santos',{exact:true}).waitFor();
  await page.getByLabel('Maç günü',{exact:true}).selectOption('');await page.getByLabel('Takım veya lig ara',{exact:true}).fill('DAILY-0001');
  assert.equal(await page.locator('.series-match').count(),1);
  await page.getByLabel('Varsayımsal ondalık oran (isteğe bağlı)',{exact:true}).fill('1,80');
  await page.locator('.series-expectation').first().waitFor();assert.equal(await page.locator('.series-expectation').count(),3);
  const csvDownload=page.waitForEvent('download');await page.getByRole('button',{name:'Tercihleri CSV indir',exact:true}).click();
  assert.match((await csvDownload).suggestedFilename(),/500-mac\.csv$/);
  signedIn=true;let releaseRecords;recordsWait=new Promise(resolve=>releaseRecords=resolve);await page.goto(base+'/#coupons');await page.reload();
  await page.getByText('Henüz kişisel kupon geri bildirimi yok.',{exact:false}).waitFor();
  const receipt={id:'RPT-browser-fixture',provider:'iddaa',source:'manual',reportedAt:new Date().toISOString(),receiptTime:'UI test fixture',origin:'other',result:'won',displayedTotalOdds:'2.00',stake:'10.00',payout:'20.00',currency:'TRY',note:'Synthetic browser test only',legs:[{home:'Synthetic Home',away:'Synthetic Away',market:{kind:'btts',side:'yes'},odds:'2.00',reportedResult:'won',score:[1,1],halfScore:null,firstHalfCorners:null,firstHalfCards:null}]};
  const upload={name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'matchanaliz-coupon-reports',version:1,reports:[receipt]}))};
  await page.getByLabel('Kupon geri bildirim dosyası',{exact:true}).setInputFiles(upload);
  assert.equal(await page.getByRole('button',{name:'Kişisel hesabıma kaydet',exact:true}).isDisabled(),true);
  recordsWait=null;releaseRecords();await page.getByRole('button',{name:'Kişisel hesabıma kaydet',exact:true}).click();
  await page.getByText('Kupon geri bildirimi kişisel hesabına kaydedildi.',{exact:true}).waitFor();assert.equal(Object.keys(workspace.couponReports).length,1);
  await page.getByLabel('Kupon geri bildirim dosyası',{exact:true}).setInputFiles(upload);
  await page.getByText('Bu kuponlar zaten kayıtlı. Yeni kayıt eklenmedi.',{exact:true}).waitFor();assert.equal(Object.keys(workspace.couponReports).length,1);
  await page.getByRole('button',{name:'UI test fixture kupon kaydını kaldır',exact:true}).click();
  await page.getByText('Kişisel kupon kaydı kaldırıldı.',{exact:true}).waitFor();assert.equal(Object.keys(workspace.couponReports).length,0);
  report.workflowChecks.push({width,theme,dailyFilter:true,hypotheticalProfit:true,csvDownload:true,privateImportSaveDedupDelete:true,mockedAuthAndRecords:true,importDuringInitialLoadPreserved:true});
  if(width===360&&theme==='light'){
   await page.goto(base+'/#analysis');await page.locator('.match-coupon').waitFor();
   const png=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=400;const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,1000,400);ctx.fillStyle='black';ctx.font='42px sans-serif';ctx.fillText('Arsenal - Chelsea',40,80);ctx.fillText('MS 1',40,160);ctx.fillText('Toplam oran 1,85',40,240);return canvas.toDataURL('image/png');});
   await page.getByLabel('Kupon ekran görüntüsü',{exact:true}).setInputFiles({name:'synthetic-coupon.png',mimeType:'image/png',buffer:Buffer.from(png.split(',')[1],'base64')});
   await page.getByText('Görsel okundu. Maç adlarını ve seçimleri kontrol et, ardından metni eşleştir.',{exact:true}).waitFor({timeout:80000});
   const recognized=await page.getByLabel('Kupon metni',{exact:true}).inputValue();assert.match(recognized,/Arsenal/i);assert.match(recognized,/Chelsea/i);
   const parsed=await page.evaluate(text=>window.__qaParseCoupon(text),recognized);assert.equal(parsed.legs.length,1);assert.equal(parsed.legs[0].market,'home');assert.equal(parsed.total.replace(',','.'),'1.85');
   report.ocrChecks.push({synthetic:true,realTesseractBrowserWorker:true,localLanguageAssets:true,fixtureAndMarketParsed:true,totalPriceParsed:true});
  }
  await page.goto(base+'/component-fixture#component-fixture');
  const squadTables=['Team A','Team B'];
  for(const team of squadTables){const table=page.getByRole('table',{name:team+' kadro ve şut tahmini'});await table.waitFor();assert.equal(await table.locator('tbody tr').count(),11);}
  assert.equal(await page.locator('section[aria-label="Oyuncu isabetli şut tahmini"]').count(),1);
  await page.locator('.iddaa-odds details > summary').click();
  await page.getByText('Pazar MBC: 3.',{exact:true}).waitFor();
  const fixtureLayout=await page.evaluate(()=>({viewport:innerWidth,rootWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth}));
  const fixtureOverflow=Math.max(fixtureLayout.rootWidth,fixtureLayout.bodyWidth)-width;
  assert.ok(fixtureOverflow<=1,'Fixture horizontal overflow');
  report.cases.push({width,theme,page:'component-fixture',...fixtureLayout,overflow:fixtureOverflow});
  report.fixtureChecks.push({width,theme,confirmedSquadRows:[11,11],playerSections:1,eventConstraint:1,marketConstraint:3,mockData:true});
  await page.screenshot({path:dir+'/components-'+width+'-'+theme+'.png'});
  await page.getByRole('switch',{name:'Koyu mod'}).click();
  const toggled=theme==='dark'?'light':'dark';assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),toggled);
  await page.reload();await page.locator('h1').waitFor();assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),toggled);
  report.themeChecks.push({width,initial:theme,paintSamples:paints,toggled,persisted:true});
  await context.close();
 }
}finally{
 assert.equal(report.consoleErrors.length,0,JSON.stringify(report.consoleErrors));
 writeFileSync(dir+'/browser-measurement.json',JSON.stringify(report,null,2)+'\n');await browser.close();
}
console.log(JSON.stringify({browser:report.browser,cases:report.cases.length,maxOverflow:Math.max(...report.cases.map(row=>row.overflow)),themeChecks:report.themeChecks.length,fixtureChecks:report.fixtureChecks.length,workflowChecks:report.workflowChecks.length,nightChecks:report.nightChecks.length,ocrChecks:report.ocrChecks.length,consoleErrors:report.consoleErrors.length}));
