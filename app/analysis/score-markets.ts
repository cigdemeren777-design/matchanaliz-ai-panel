type Score = [number,number];
type Segment = "full"|"first"|"second"|"rest"|"combined";
type Rule = (score:Score)=>boolean;
type MarketOption = {
  id:string;label:string;group:string;segment:Segment;
  test:Rule;
  combined?:(first:Score,second:Score,full:Score)=>boolean;
};

const options:MarketOption[]=[];
function add(id:string,label:string,group:string,test:Rule,segment:Segment="full") {
  options.push({id,label,group,test,segment});
}

const three = [
  ["home","1",(h:number,a:number)=>h>a],
  ["draw","X",(h:number,a:number)=>h===a],
  ["away","2",(h:number,a:number)=>a>h],
] as const;
const double = [
  ["1x","1X",(h:number,a:number)=>h>=a],
  ["x2","X2",(h:number,a:number)=>a>=h],
  ["12","12",(h:number,a:number)=>h!==a],
] as const;
const both=(h:number,a:number)=>h>0&&a>0;

for (const [segment,prefix,title] of [
  ["full","","Maç"],["first","iy-","İlk yarı"],["second","2y-","İkinci yarı"],
] as const) {
  for (const [id,name,test] of three) add(prefix+id,segment==="full"?`MS ${name}`:`${title} sonucu ${name}`,
    title+" sonucu ve çifte şans",([h,a])=>test(h,a),segment);
  for (const [id,name,test] of double) add(prefix+id,`${title} çifte şans ${name}`,
    title+" sonucu ve çifte şans",([h,a])=>test(h,a),segment);
  add(prefix+"btts",`${title} KG Var`,title+" gol pazarları",([h,a])=>both(h,a),segment);
  add(prefix+"no-btts",`${title} KG Yok`,title+" gol pazarları",([h,a])=>!both(h,a),segment);
  add(prefix+"odd",`${title} toplam gol tek`,title+" gol pazarları",([h,a])=>(h+a)%2===1,segment);
  add(prefix+"even",`${title} toplam gol çift`,title+" gol pazarları",([h,a])=>(h+a)%2===0,segment);
  for (const line of segment==="full"?[0.5,1.5,2.5,3.5,4.5,5.5,6.5,7.5,8.5]:[0.5,1.5,2.5,3.5,4.5]) {
    const formatted=String(line).replace(".",",");
    add(prefix+"over-"+line,`${title} ${formatted} Üst`,title+" gol pazarları",([h,a])=>h+a>line,segment);
    add(prefix+"under-"+line,`${title} ${formatted} Alt`,title+" gol pazarları",([h,a])=>h+a<line,segment);
    if (line<=4.5) for (const [side,index,label] of [["home",0,"Ev sahibi"],["away",1,"Deplasman"]] as const) {
      add(`${prefix}${side}-over-${line}`,`${title} · ${label} ${Math.ceil(line)}+ gol`,title+" takım golleri",s=>s[index]>line,segment);
      add(`${prefix}${side}-under-${line}`,`${title} · ${label} ${formatted} Alt`,title+" takım golleri",s=>s[index]<line,segment);
    }
  }
  for (const [home,away] of [[0,1],[1,0],[0,2],[2,0],[0,3],[3,0]] as const) {
    for (const [id,name,test] of three) add(`${prefix}hcp-${home}-${away}-${id}`,`${title} handikap (${home}:${away}) · ${name}`,
      title+" üç seçenekli handikap",([h,a])=>test(h+home,a+away),segment);
  }
}

for (const [id,name,test] of three) add("rest-"+id,`Kalan süre sonucu ${name}`,
  "Maçın geri kalanı",([h,a])=>test(h,a),"rest");

for (const [side,index,label] of [["home",0,"Ev sahibi"],["away",1,"Deplasman"]] as const) {
  const other=index===0?1:0;
  add(side+"-clean",`${label} gol yemez`,"Gol yemeden bitirme",s=>s[other]===0);
  add(side+"-win-nil",`${label} gol yemeden kazanır`,"Gol yemeden bitirme",s=>s[index]>0&&s[other]===0);
  for (const margin of [1,2,3,4]) add(`${side}-margin-${margin}`,`${label} ${margin} farkla kazanır`,"Kazanma farkı",s=>s[index]-s[other]===margin);
}

for (const [min,max] of [[0,1],[2,3],[4,5],[6,Infinity]]) add(`range-${min}-${max}`,
  `Toplam gol ${max===Infinity?min+"+":min+"–"+max}`,"Toplam gol aralığı",([h,a])=>h+a>=min&&h+a<=max);
for (let home=0;home<=6;home++) for (let away=0;away<=6;away++) {
  add(`score-${home}-${away}`,`Maç skoru ${home}–${away}`,"Tam skor",([h,a])=>h===home&&a===away);
}

for (const [id,name,test] of [...three,...double]) {
  const outcome=three.some(([key])=>key===id)?"MS "+name:"ÇŞ "+name;
  for (const line of [1.5,2.5,3.5,4.5]) for (const over of [false,true]) {
    add(`${id}-total-${over?"over":"under"}-${line}`,`${outcome} ve ${String(line).replace(".",",")} ${over?"Üst":"Alt"}`,
      "Sonuç ve toplam gol",([h,a])=>test(h,a)&&(over?h+a>line:h+a<line));
  }
  for (const yes of [true,false]) add(`${id}-${yes?"btts":"no-btts"}`,`${outcome} ve KG ${yes?"Var":"Yok"}`,
    "Sonuç ve karşılıklı gol",([h,a])=>test(h,a)&&both(h,a)===yes);
}
for (const line of [1.5,2.5,3.5,4.5]) for (const yes of [true,false]) for (const over of [false,true]) {
  add(`${yes?"btts":"no-btts"}-total-${over?"over":"under"}-${line}`,
    `KG ${yes?"Var":"Yok"} ve ${String(line).replace(".",",")} ${over?"Üst":"Alt"}`,
    "Karşılıklı gol ve toplam gol",([h,a])=>both(h,a)===yes&&(over?h+a>line:h+a<line));
}

function combined(id:string,label:string,group:string,test:NonNullable<MarketOption["combined"]>) {
  options.push({id,label,group,segment:"combined",test:()=>false,combined:test});
}
for (const [id,name,test] of three) {
  for (const [other,finish,full] of three) combined(`htft-${id}-${other}`,`İY/MS ${name}/${finish}`,"Yarı ve maç sonucu",
    (first,_second,score)=>test(...first)&&full(...score));
  combined(`highest-half-${id}`,`En gollü yarı · ${id==="home"?"İlk":id==="away"?"İkinci":"Eşit"}`,"Yarı ve maç sonucu",
    (first,second)=>test(first[0]+first[1],second[0]+second[1]));
}
for (const [side,label,test] of [["home","Ev sahibi",three[0][2]],["away","Deplasman",three[2][2]]] as const) {
  combined(`${side}-wins-either-half`,`${label} en az bir yarıyı kazanır`,"Yarı ve maç sonucu",(first,second)=>test(...first)||test(...second));
  combined(`${side}-wins-both-halves`,`${label} iki yarıyı da kazanır`,"Yarı ve maç sonucu",(first,second)=>test(...first)&&test(...second));
}

export const markets = options;
export const marketById = new Map(options.map(option=>[option.id,option]));
export type Market = string;
export function isMarket(id:string) { return marketById.has(id); }
export function marketLabel(id:Market) { return marketById.get(id)?.label??id; }
export const marketGroups = [...new Set(options.map(option=>option.group))];
export const rulesUrl="https://www.iddaa.com/yardim/detay/sabit-ihtimalli-bahis-oyun-kurallari-427";
