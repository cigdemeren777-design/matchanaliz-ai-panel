import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";

const {outputFiles} = await build({
  entryPoints:[new URL("../app/analysis/fixtures.ts",import.meta.url).pathname],
  bundle:true,platform:"node",format:"esm",write:false,
});
const {fixtureStatus,formatObservedKickoff,leagues,mentionsTeam,sameTeam,searchFixtures,teamKey} =
  await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));

const kickoff = "2026-11-08T16:30:00Z";
const now = Date.parse(kickoff) - 60_000;
const league = leagues.find(({id}) => id === "de");
const fixture = {id:"de-2026-83232",home:"SC Freiburg",away:"1. FC Union Berlin",kickoff,score:null};
const feed = {league,fixtures:[fixture]};

test("matches English provider spellings while preserving stored team keys and distinct sides",()=>{
  const en=leagues.find(row=>row.id==="en");
  const row={...fixture,id:"hull-ipswich",home:"Hull",away:"Ipswich"};
  assert.equal(searchFixtures("Hull City – Ipswich Town",[{league:en,fixtures:[row]}],now).auto?.fixture.id,row.id);
  assert.ok(sameTeam("Sheffield Utd","Sheffield United"));
  assert.ok(!sameTeam("Sheffield Utd","Sheffield Wednesday"));
  assert.ok(!sameTeam("Hull City U21","Hull"));
  assert.ok(!sameTeam("Ipswich Town Women","Ipswich"));
  assert.deepEqual([teamKey("Hull"),teamKey("Hull City"),teamKey("Ipswich Town"),teamKey("Sheffield Utd")],
    ["hull","hull city","ipswich town","sheffield utd"]);
});

test("finds Freiburg and Union Berlin using the official or short names", () => {
  for (const query of ["Freiburg union berlin","Freiburg - Union Berlin",
                       "Sport-Club Freiburg – 1. FC Union Berlin","Union Berlin vs Freiburg"]) {
    assert.equal(searchFixtures(query,[feed],now).auto?.fixture.id,fixture.id,query);
  }
  const official = {...fixture,home:"Sport-Club Freiburg"};
  assert.equal(searchFixtures("Freiburg Union Berlin",[{...feed,fixtures:[official]}],now).auto?.fixture,official);
});

test("keeps the fixture searchable after kickoff without marking it as upcoming", () => {
  const result = searchFixtures("Freiburg union berlin",[feed],now + 120_000);
  assert.equal(result.matches[0]?.fixture,fixture);
  assert.equal(fixtureStatus(fixture,now + 120_000),"live-pending");
  assert.equal(result.auto?.fixture,fixture);
});

test("resolves common German names without equating reserve sides or city rivals", () => {
  const koln = {...fixture,id:"koln",home:"1. FC Köln",away:"Bayer 04 Leverkusen"};
  const mainz = {...fixture,id:"mainz",home:"1. FSV Mainz 05",away:"FC Bayern München"};
  const feeds = [{...feed,fixtures:[fixture,koln,mainz]}];
  assert.equal(searchFixtures("Koln Leverkusen",feeds,now).auto?.fixture,koln);
  assert.equal(searchFixtures("Mainz Bayern",feeds,now).auto?.fixture,mainz);
  assert.equal(sameTeam("Freiburg II","SC Freiburg"),false);
  assert.equal(sameTeam("Hertha Berlin","1. FC Union Berlin"),false);
  assert.equal(sameTeam("Man Utd","Manchester United"),true);
});


test("Inter Milan does not match Milan on its own", () => {
  const inter={...fixture,id:"inter",home:"Internazionale",away:"Como"};
  const milan={...fixture,id:"milan",home:"AC Milan",away:"Como"};
  const feeds=[{...feed,league:leagues.find(l=>l.id==="it"),fixtures:[milan,inter]}];
  assert.equal(mentionsTeam("Inter Milan – Como","AC Milan"),false);
  assert.equal(mentionsTeam("Inter Milan – AC Milan","AC Milan"),true);
  assert.deepEqual(searchFixtures("Inter Milan – Como",feeds,now).matches.map(m=>m.fixture.id),["inter"]);
  assert.equal(searchFixtures("Milan Como",feeds,now).auto?.fixture.id,"milan");
});

const upcomingBundle = await build({
  entryPoints:[new URL("../app/analysis/upcoming-fixtures.ts",import.meta.url).pathname],
  bundle:true,platform:"node",format:"esm",write:false,
});
const {upcomingFixtures,lastMatchRedCards,filterUpcomingFixtures} =
  await import("data:text/javascript;base64,"+Buffer.from(upcomingBundle.outputFiles[0].text).toString("base64"));

test("daily fixtures follow Istanbul midnight and require evidence for live status", () => {
  const now = Date.parse("2026-11-13T21:40:00Z");
  const match = (id,kickoff,extra={})=>({...fixture,id,kickoff,...extra});
  const rows = upcomingFixtures([{...feed,fixtures:[
    match("previous-day","2026-11-13T20:50:00Z"),
    match("unconfirmed","2026-11-13T21:10:00Z"),
    match("confirmed","2026-11-13T21:15:00Z",{live:{score:[0,0],minute:25,source:"OpenLigaDB",observedAt:now}}),
    match("future","2026-11-13T23:00:00Z"),
    match("future-with-score","2026-11-13T23:30:00Z",{score:[0,0]}),
  ]}],"today",now).rows;
  assert.deepEqual(rows.map(row=>[row.candidate.fixture.id,row.state]),[
    ["unconfirmed","live-pending"],["confirmed","live"],["future","upcoming"],
  ]);
});

test("weekly fixtures use the next seven days and fall back to the next kickoff when empty", () => {
  const now = Date.parse(kickoff);
  const future = {...fixture,id:"future",kickoff:"2026-11-21T16:30:00Z"};
  const near = {...fixture,id:"near",kickoff:"2026-11-15T16:30:00Z"};
  const list = fixtures=>upcomingFixtures([{...feed,fixtures}],"week",now);
  assert.deepEqual(list([future,fixture,near]).rows.map(row=>row.candidate.fixture.id),["near"]);
  assert.equal(list([future,fixture]).showingNext,true);
  assert.equal(list([future,fixture]).rows[0]?.candidate.fixture.id,"future");
  assert.equal(list([fixture]).showingNext,false);
});

test("last-match red cards respect the time cutoff and missing counts", () => {
  const now = Date.parse(kickoff);
  const older = {...fixture,id:"older",kickoff:"2026-11-04T16:00:00Z",score:[1,0],counts:{away_red:"2"}};
  const latest = {...older,id:"latest",kickoff:"2026-11-06T16:00:00Z",counts:{away_red:""}};
  const later = {...older,id:"later",kickoff:"2026-11-08T16:00:00Z",counts:{away_red:"3"}};
  const read = fixtures=>lastMatchRedCards({fixture,feed:{...feed,fixtures}}, "Union Berlin",now);
  assert.equal(read([later,older,latest]),null);
  assert.equal(read([later,older])?.count,2);
});

test("upcoming filters combine Turkish team search and Istanbul match day before pagination",()=>{
  const start=Date.parse("2026-11-13T18:00:00Z");
  const fixtures=[
    {...fixture,id:"gs",home:"Galatasaray",away:"Fenerbahçe",kickoff:"2026-11-13T20:00:00Z"},
    {...fixture,id:"bjk",home:"Beşiktaş",away:"Fenerbahçe",kickoff:"2026-11-13T21:30:00Z"},
    ...Array.from({length:45},(_,i)=>({...fixture,id:String(i),kickoff:new Date(Date.parse("2026-11-14T16:00:00Z")+i*60_000).toISOString()})),
  ];
  const rows=upcomingFixtures([{...feed,fixtures}],"week",start).rows;
  const ids=(query,day="")=>filterUpcomingFixtures(rows,query,day).map(row=>row.candidate.fixture.id);
  assert.deepEqual(ids(" FENERBAHÇE "),["gs","bjk"]);
  assert.deepEqual(ids("Fenerbahce Besiktas"),["bjk"]);
  assert.deepEqual(ids("fenerbahçe","2026-11-14"),["bjk"]);
  assert.deepEqual(ids("fenerbahçe","2026-11-13"),["gs"]);
  assert.deepEqual(ids("bilinmeyen"),[]);
  assert.equal(ids("Freiburg Union").length,45);
  assert.equal(ids("  ").length,47);
  assert.equal(rows.length,47);
});

test('finds November 20 source names from Mackolik short names and v separator',()=>{
 const pairs=[['Athletic Club','RCD Espanyol de Barcelona','Ath. Bilbao v Espanyol'],['Estac Troyes','Havre Athletic Club','Troyes v Le Havre'],['Bayern München','1. FC Köln','Bayern Münih v Köln'],['Cercle Brugge KSV','KVC Westerlo','Cercle Brugge v Westerlo'],['FC Annecy','Clermont Foot 63','Annecy v Clermont'],['EN Avant Guingamp','Rodez Aveyron Football','Guingamp v Rodez'],['FC Metz','US Boulogne CO','Metz v Boulogne'],['AS Nancy Lorraine','Dijon FCO','Nancy v Dijon'],['Red Star FC','Pau FC','Red Star v Pau'],['Hellas Verona','Cesena','Hellas Verona v Cesena'],['FC Andorra','CD Leganes','Andorra v Leganes'],['DSC Arminia Bielefeld','1. FC Magdeburg','A. Bielefeld v Magdeburg'],['SV Darmstadt 98','1. FC Heidenheim 1846','Darmstadt v Heidenheim'],['Almere City','NAC Breda','Almere City v NAC Breda'],['De Graafschap','MVV Maastricht','De Graafschap v Maastricht'],['FC Den Bosch','VVV-Venlo','Den Bosch v Venlo'],['Helmond Sport','FC Dordrecht','Helmond v Dordrecht'],['Heracles Almelo','Jong PSV','Heracles v Jong PSV'],['Jong FC Utrecht','FC Emmen','Jong Utrecht v Emmen'],['TOP Oss','Roda JC Kerkrade','TOP Oss v Roda'],['Vitesse','Jong AZ','Vitesse v Jong AZ'],['FC Volendam','Jong Ajax','Volendam v Jong Ajax'],['FC Porto','Paredes','Porto v Paredes'],['AGF Aarhus','Lyngby','Aarhus v Lyngby'],['Molde','Bodø/Glimt','Molde v Bodo/Glimt'],['Al-Ahli','Al-Nassr','Al Ahli v Al Nassr']];
 const fixtures=pairs.map(([home,away],i)=>({id:String(i),home,away,kickoff:'2026-11-20T20:00:00Z',score:null}));
 for(let i=0;i<pairs.length;i++)assert.ok(searchFixtures(pairs[i][2],[{league,fixtures}],Date.parse('2026-11-20T10:00:00Z')).matches.some(m=>m.fixture.id===String(i)),pairs[i][2]);
 assert.equal(sameTeam('Jong Ajax','Ajax'),false);assert.equal(sameTeam('Jong PSV','PSV'),false);
});

test("finds Alavés–Espanyol by short and official names without matching Barcelona or reserves", () => {
  const alaves={...fixture,id:"alaves",home:"Deportivo Alavés",away:"RCD Espanyol de Barcelona"};
  const barcelona={...alaves,id:"barcelona",away:"FC Barcelona"};
  const reserve={...alaves,id:"reserve",home:"Deportivo Alavés B",away:"RCD Espanyol B"};
  const feeds=[{...feed,league:leagues.find(l=>l.name==="La Liga"),fixtures:[barcelona,reserve,alaves]}];
  for(const input of ["Alaves Espanyol","Alavés Espanyol","Deportivo Alavés – RCD Espanyol de Barcelona","Espanyol v Alaves"]) {
    assert.equal(searchFixtures(input,feeds,now).auto?.fixture.id,"alaves",input);
  }
  assert.equal(searchFixtures("Alaves Barcelona",feeds,now).auto?.fixture.id,"barcelona");
  assert.equal(sameTeam("Alavés B","Deportivo Alavés"),false);
  assert.equal(sameTeam("Deportivo La Coruña","Deportivo Alavés"),false);
});

test("Lille Auxerre without a separator returns the current fixture, retaining a separate reverse fixture", () => {
  const current={...fixture,id:"lille-auxerre",home:"LOSC Lille",away:"AJ Auxerre",kickoff:"2026-12-05T16:15:00Z"};
  const reverse={...current,id:"auxerre-lille",home:"AJ Auxerre",away:"LOSC Lille",kickoff:"2027-02-26T23:00:00Z"};
  const french={league:leagues.find(({id})=>id==="fr"),fixtures:[reverse,current]};
  const before=Date.parse("2026-12-04T21:39:00Z");
  const matches=searchFixtures("Lille Auxerre",[french],before);
  assert.deepEqual(matches.matches.map(row=>row.fixture.id),[current.id,reverse.id]);
  assert.equal(matches.auto,null);
  assert.equal(searchFixtures("Lille Auxerre 05.12.2026",[french],before).auto?.fixture.id,current.id);
  assert.equal(sameTeam("Auxerre","AJ Auxerre"),true);
  assert.equal(sameTeam("Auxerre II","AJ Auxerre"),false);
});

test("J.League's JEF United Chiba name finds the same fixture as Ichihara-Chiba", () => {
  const current={...fixture,id:"chiba-kashima",home:"JEF United Ichihara-Chiba",away:"Kashima Antlers",kickoff:"2026-12-05T04:00:00Z"};
  const japanese={league:leagues.find(({name})=>name==="J1 League"),fixtures:[current]};
  const before=Date.parse("2026-12-05T00:21:54Z");
  for (const query of ["JEF United Chiba Kashima Antlers 05.12.2026",
    "JEF United Ichihara-Chiba Kashima Antlers 05.12.2026"]) {
    assert.equal(searchFixtures(query,[japanese],before).auto?.fixture.id,current.id,query);
  }
  assert.equal(sameTeam("JEF United Chiba","JEF United Ichihara-Chiba"),true);
  assert.equal(sameTeam("JEF United Chiba Women","JEF United Ichihara-Chiba"),false);
});

test("finds accented Polish fixture names without confusing Płock and Kraków", () => {
  const pl = leagues.find(row => row.name === "Ekstraklasa");
  const target = {...fixture, id:"plock-rakow",home:"Wisla Plock",away:"Rakow",kickoff:"2026-12-11T17:00:00Z"};
  const wrong = {...target,id:"krakow-rakow",home:"Wisla"};
  const youth = {...target,id:"youth",home:"Wisla Plock U19",away:"Rakow U19"};
  const feeds = [{league:pl,fixtures:[wrong,youth,target]}];
  const time = Date.parse("2026-12-10T23:13:00Z");
  for (const q of ["Wisła Płock - Raków Częstochowa","Wisla Plock - Rakow","Wisła Płock – Raków 11.12.2026"]) {
    assert.equal(searchFixtures(q,feeds,time).auto?.fixture.id,target.id,q);
  }
  assert.deepEqual(searchFixtures("Wisła Płock - Raków 12.12.2026",feeds,time).matches,[]);
  assert.equal(searchFixtures("Wisła Kraków - Raków",feeds,time).auto?.fixture.id,wrong.id);
  assert.equal(sameTeam("Wisła Płock","Wisla Plock"),false);
  assert.equal(teamKey("Wisla Plock"),"wisla plock");
});

test("finds the Cluj derby by both LPF club names without reassigning teams", () => {
  const league = leagues.find(row => row.name === "Liga I");
  const kickoff = "2026-12-11T18:00:00Z";
  const row = {...fixture,id:"cluj-derby",home:"U. Cluj",away:"CFR Cluj",kickoff};
  const different = {...row,id:"craiova-cfr",home:"Universitatea Craiova"};
  const youth = {...row,id:"cluj-u19",home:"U. Cluj U19",away:"CFR Cluj U19"};
  const feeds = [{league,fixtures:[different,youth,row]}];
  const time = Date.parse("2026-12-11T05:12:00Z");
  for (const q of ["Universitatea Cluj - CFR Cluj","U. Cluj – CFR Cluj",
                  "FC Universitatea Cluj - FC CFR 1907 Cluj 11.12.2026"]) {
    const result=searchFixtures(q,feeds,time);
    assert.equal(result.auto?.fixture.id,row.id,q);
    assert.equal(result.auto?.fixture.home,"U. Cluj");
  }
  assert.deepEqual(searchFixtures("Universitatea Cluj - CFR Cluj 12.12.2026",feeds,time).matches,[]);
  assert.equal(searchFixtures("Universitatea Craiova - CFR Cluj",feeds,time).auto?.fixture.id,different.id);
  assert.equal(teamKey("U. Cluj"),"u cluj");
  assert.equal(sameTeam("U. Cluj","Universitatea Cluj"),false);
});

test("Polish official spelling resolves the same dated Slask fixture without changing stored keys",()=>{
  const pl=leagues.find(row=>row.slug.includes("ekstraklasa"));
  const row={...fixture,id:"slask-gornik",home:"Slask Wroclaw",away:"Gornik Zabrze"};
  const fixtures=[{league:pl,fixtures:[row]}];
  for(const name of ["Śląsk Wrocław – Górnik Zabrze","Slask Wroclaw – Gornik Zabrze"]){
    assert.equal(searchFixtures(name+" 08.11.2026",fixtures,now).auto?.fixture.id,row.id);
    assert.equal(searchFixtures(name+" 09.11.2026",fixtures,now).auto,null);
  }
  assert.notEqual(teamKey("Śląsk Wrocław"),teamKey("Slask Wroclaw"));
});

test("missing or invalid detail provenance time does not crash date formatting",()=>{
  for(const input of [undefined,null,NaN,Infinity,9e15,"not-a-date"])assert.equal(formatObservedKickoff(input),null);
  assert.match(formatObservedKickoff(Date.parse(kickoff)),/19:30/);
});

test("an exact pair on the Istanbul match day beats a distant reverse fixture even after full time",()=>{
 const clock=Date.parse("2026-12-13T19:10:00Z");
 const a={...fixture,id:"today",home:"Osijek",away:"Varaždin",kickoff:"2026-12-13T17:00:00Z"};
 const reverse={...a,id:"reverse",home:a.away,away:a.home,kickoff:"2027-03-13T16:00:00Z"};
 const get=(query,rows)=>searchFixtures(query,[{...feed,fixtures:rows}],clock);
 assert.equal(get("Osijek - Varaždin",[reverse,a]).auto?.fixture.id,"today");
 assert.equal(get("Osijek Varaždin",[reverse,{...a,score:[1,0]}]).auto?.fixture.id,"today");
 assert.deepEqual(get("Osijek - Varaždin",[reverse,a]).matches.map(x=>x.fixture.id),["today","reverse"]);
 assert.equal(get("Osijek - Varaždin",[reverse]).auto,null);
 assert.equal(get("Varaždin - Osijek 13.03.2027",[reverse,a]).auto?.fixture.id,"reverse");
 const sameDay={...reverse,kickoff:"2026-12-13T18:00:00Z"};
 assert.equal(get("Osijek - Varaždin",[sameDay,a]).auto?.fixture.id,"today");
 const conflict={...a,id:"other",kickoff:"2026-12-13T18:00:00Z"};
 assert.equal(get("Osijek - Varaždin",[conflict,a]).auto,null);
});

test("finds the I Liga fixture from Polish full names or feed shorthand without changing team identities",()=>{
  const kickoff="2026-12-14T17:00:00Z";
  const clock=Date.parse("2026-12-13T23:10:00Z");
  const match={...fixture,id:"chrobry-stal",home:"Chrobry Glogow",away:"S. Rzeszow",kickoff};
  const wrong={...match,id:"chrobry-resovia",away:"Resovia Rzeszow"};
  const row={league:{...league,id:"POL_2_division-1",name:"I Liga"},fixtures:[wrong,match]};
  for(const query of ["Chrobry Głogów – Stal Rzeszów","Chrobry Glogow Stal Rzeszow",
                     "2026-12-14 Chrobry Głogów – Stal Rzeszów","Chrobry Glogow – S. Rzeszow"]) {
    assert.equal(searchFixtures(query,[row],clock).auto?.fixture.id,match.id,query);
  }
  assert.equal(searchFixtures("Chrobry Głogów – Resovia Rzeszów",[row],clock).auto?.fixture.id,wrong.id);
  assert.equal(searchFixtures("Chrobry Głogów – Stal Mielec",[row],clock).auto,null);
  assert.equal(searchFixtures("Chrobry Głogów – Stal Rzeszów 2026-12-15",[row],clock).auto,null);
  assert.notEqual(teamKey("S. Rzeszow"),teamKey("Stal Rzeszów"));
});

test("finds Colón (Santa Fe) from common short names across the Istanbul midnight boundary",()=>{
 const clock=Date.parse("2026-12-14T02:10:00Z");
 const match={...fixture,id:"colon-madryn",home:"Colón (Santa Fe)",away:"Deportivo Madryn",kickoff:"2026-12-13T23:00:00Z"};
 const different={...match,id:"colon-san-justo",home:"Colón de San Justo"};
 const row={league:{...league,id:"ARG_2_primera-nacional",name:"Primera Nacional"},fixtures:[different,match]};
 for(const query of ["Colon Deportivo Madryn","Colón de Santa Fe – Deportivo Madryn","Colón (Santa Fe) Deportivo Madryn","14.12.2026 Colon - Deportivo Madryn"]) {
  assert.equal(searchFixtures(query,[row],clock).auto?.fixture.id,match.id,query);
 }
 assert.notEqual(searchFixtures("Colón de San Justo – Deportivo Madryn",[row],clock).auto?.fixture.id,match.id);
 assert.equal(searchFixtures("15.12.2026 Colon - Deportivo Madryn",[row],clock).auto,null);
 assert.notEqual(teamKey("Colón (Santa Fe)"),teamKey("Colón"));
});

test("finds the Ligue 2 Sochaux–Montpellier fixture with common names without changing identity or date",()=>{
 const clock=Date.parse("2026-12-14T08:11:00Z");
 const match={...fixture,id:"sochaux-montpellier",home:"FC Sochaux-Montbéliard",away:"Montpellier Hérault SC",kickoff:"2026-12-14T19:45:00Z"};
 const different={...match,id:"sochaux-clermont",away:"Clermont Foot"};
 const row={league:{...league,id:"FRA_2_ligue-2",name:"Ligue 2"},fixtures:[different,match]};
 for(const query of ["Sochaux - Montpellier 14.12.2026","FCSM – Montpellier HSC 14.12.2026","FC Sochaux-Montbéliard – Montpellier Hérault SC 14.12.2026"]){
  assert.equal(searchFixtures(query,[row],clock).auto?.fixture.id,match.id,query);
 }
 assert.equal(searchFixtures("Sochaux - Montpellier 15.12.2026",[row],clock).auto,null);
 assert.equal(searchFixtures("Sochaux - Clermont 14.12.2026",[row],clock).auto?.fixture.id,different.id);
 assert.notEqual(teamKey("FC Sochaux-Montbéliard"),teamKey("Sochaux"));
 assert.notEqual(teamKey("Montpellier Hérault SC"),teamKey("Montpellier"));
});

test("matches SAFF Saudi fixture names without changing model keys, dates or opponents",()=>{
 const clock=Date.parse("2026-12-15T00:11:00Z");
 const hazem={...fixture,id:"hazem-qadsiah",home:"Al Hazem",away:"Al Qadsiah",kickoff:"2026-12-15T14:50:00Z"};
 const ahli={...fixture,id:"ahli-ettifaq",home:"Al Ahli",away:"Al Ettifaq",kickoff:"2026-12-15T17:30:00Z"};
 const row={league:{...league,id:"SAU_1_saudi-pro-league",name:"Saudi Pro League"},fixtures:[hazem,ahli]};
 for(const [query,match] of [
  ["Al Hazm Al Qadsiah 15.12.2026",hazem],
  ["Al-Hazem FC – Al-Qadsiah FC 15.12.2026",hazem],
  ["Al Ahli Ettifaq 15.12.2026",ahli],
  ["Al-Ahli Saudi FC – Ettifaq FC 15.12.2026",ahli],
 ]){
  assert.equal(searchFixtures(query,[row],clock).auto?.fixture.id,match.id,query);
 }
 assert.equal(searchFixtures("Al Hazm Al Qadsiah 16.12.2026",[row],clock).auto,null);
 assert.equal(searchFixtures("Al Hazm Ettifaq 15.12.2026",[row],clock).auto,null);
 assert.notEqual(teamKey("Al Hazm"),teamKey("Al Hazem"));
 assert.notEqual(teamKey("Ettifaq"),teamKey("Al Ettifaq"));
});

test("city cup fixture can be found by the published short name Bradford",()=>{
 const clock=Date.parse("2026-12-15T17:45:00Z");
 const match={...fixture,id:"city-v-bradford",home:"Manchester City",away:"Bradford City",kickoff:"2026-12-15T20:00:00Z"};
 const other={...match,id:"different",away:"Bradford Park Avenue"};
 const sources=[{league:{...league,id:"eng_cup_efl-cup",name:"Carabao Cup"},fixtures:[match,other]}];
 assert.equal(searchFixtures("Manchester City Bradford 15.12.2026",sources,clock).auto?.fixture.id,match.id);
 assert.equal(searchFixtures("Man City – Bradford City 15.12.2026",sources,clock).auto?.fixture.id,match.id);
 assert.equal(searchFixtures("Man City Bradford Park Avenue 15.12.2026",sources,clock).auto?.fixture.id,other.id);
 assert.notEqual(teamKey("Bradford"),teamKey("Bradford City"));
});
test("Bologna opens today's only exact match even when a later league fixture also matches",()=>{
 const clock=Date.parse("2026-12-15T18:00:00Z");
 const cup={...fixture,id:"bologna-palermo",home:"Bologna FC 1909",away:"Palermo FC",kickoff:"2026-12-15T20:00:00Z"};
 const later={...cup,id:"fiorentina-bologna",home:"Fiorentina",away:"Bologna",kickoff:"2026-12-20T11:30:00Z"};
 const source={...feed,fixtures:[cup,later]};
 assert.equal(searchFixtures("Bologna", [source],clock).auto?.fixture.id,cup.id);
 assert.equal(searchFixtures("Bologna Palermo 15.12.2026",[source],clock).auto?.fixture.id,cup.id);
 assert.equal(searchFixtures("Bologna",[{...source,fixtures:[cup,later,{...later,kickoff:"2026-12-15T19:00:00Z"}]}],clock).auto,null);
});
