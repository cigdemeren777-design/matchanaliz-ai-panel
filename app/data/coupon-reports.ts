import {z} from "zod";

const label=z.string().trim().min(1).max(180);
const money=z.string().regex(/^(0|[1-9]\d{0,9})\.\d{2}$/, "Tutarı nokta ile ve iki ondalık basamakla yaz.");
const price=z.string().regex(/^[1-9]\d{0,5}(?:\.\d{1,6})?$/).refine(x=>Number(x)>1&&Number(x)<=1_000_000,"Geçerli ondalık oran gerekli.");
const count=z.number().int().min(0).max(200).nullable();
const score=z.tuple([z.number().int().min(0).max(99),z.number().int().min(0).max(99)]).nullable();
const line=z.number().min(.5).max(100.5).refine(x=>x%1===.5,"Yalnız yarım çizgi destekleniyor.");
const result=z.enum(["won","lost","pending","void"]);
const market=z.discriminatedUnion("kind",[
  z.object({kind:z.literal("first-half-cards"),line,side:z.enum(["under","over"])}).strict(),
  z.object({kind:z.literal("first-half-corners"),line,side:z.enum(["under","over"])}).strict(),
  z.object({kind:z.literal("btts"),side:z.enum(["yes","no"])}).strict(),
  z.object({kind:z.literal("home-win-and-over"),line}).strict(),
  z.object({kind:z.literal("other"),label}).strict(),
]);
const normalized=(x:string)=>x.normalize("NFKC").toLocaleLowerCase("tr-TR").replace(/\s+/g," ").trim();
export const couponReportSchema=z.object({
  id:z.string().regex(/^RPT-[a-zA-Z0-9_-]{1,80}$/),
  provider:z.literal("iddaa"),
  source:z.enum(["screenshot","manual"]),
  reportedAt:z.string().datetime({offset:true}),
  // This is the printed receipt time, not a proven fixture/placement timestamp.
  receiptTime:label,
  origin:z.enum(["user-reported-panel","other"]),
  result,
  displayedTotalOdds:price.nullable(),
  stake:money.nullable(),payout:money.nullable(),
  basePayout:money.nullable().optional(),bonusPayout:money.nullable().optional(),
  currency:z.literal("TRY"),
  note:z.string().trim().max(1500),
  legs:z.array(z.object({
    home:label,away:label,market,odds:price,reportedResult:result,
    score,halfScore:score,firstHalfCorners:count,firstHalfCards:count,
  }).strict()).min(1).max(30),
}).strict().superRefine((report,ctx)=>{
  const fixtures=new Set<string>();
  report.legs.forEach((leg,i)=>{
    const key=JSON.stringify([normalized(leg.home),normalized(leg.away)]);
    if(normalized(leg.home)===normalized(leg.away)||fixtures.has(key))ctx.addIssue({code:"custom",path:["legs",i],message:"Aynı maç bu kayıt içinde iki kez yer alamaz."});
    fixtures.add(key);
  });
  if(report.result==="won"&&report.legs.some(leg=>!["won","void"].includes(leg.reportedResult)))ctx.addIssue({code:"custom",path:["result"],message:"Kazanan kuponun bütün seçimleri kazanmış veya iade edilmiş olmalı."});
  if(report.result==="lost"&&!report.legs.some(leg=>leg.reportedResult==="lost"))ctx.addIssue({code:"custom",path:["result"],message:"Kaybeden kuponda en az bir kaybeden seçim olmalı."});
});
export type CouponReport=z.infer<typeof couponReportSchema>;
export type ReportLeg=CouponReport["legs"][number];
export const reportImportSchema=z.object({format:z.literal("matchanaliz-coupon-reports"),version:z.literal(1),reports:z.array(couponReportSchema).min(1).max(100)}).strict();
export const couponReportRecordSchema=z.record(couponReportSchema).superRefine((reports,ctx)=>{
  if(Object.keys(reports).length>100)ctx.addIssue({code:"custom",message:"En fazla 100 kupon geri bildirimi saklanabilir."});
  const seen=new Set<string>();
  for(const [id,report] of Object.entries(reports)){
    if(id!==report.id)ctx.addIssue({code:"custom",path:[id],message:"Kupon kayıt kimliği eşleşmiyor."});
    const fingerprint=reportFingerprint(report);
    if(seen.has(fingerprint))ctx.addIssue({code:"custom",path:[id],message:"Bu kupon zaten kayıtlı."});
    seen.add(fingerprint);
  }
});

export function reportFingerprint(report:CouponReport) {
  return JSON.stringify([report.provider,normalized(report.receiptTime),report.stake,report.legs.map(leg=>[
    normalized(leg.home),normalized(leg.away),marketLabel(leg.market),Number(leg.odds),
  ]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]);
}
export function mergeCouponReports(prior:Record<string,CouponReport>,incoming:CouponReport[]) {
  const next={...prior},seen=new Set(Object.values(prior).map(reportFingerprint));let added=0;
  for(const value of incoming){
    const report=couponReportSchema.parse(value),fingerprint=reportFingerprint(report);
    if(next[report.id]&&JSON.stringify(next[report.id])!==JSON.stringify(report))throw new Error("Aynı kimlikle farklı bir kupon var. Mevcut kaydı incele.");
    if(seen.has(fingerprint))continue;
    next[report.id]=report;seen.add(fingerprint);added++;
  }
  couponReportRecordSchema.parse(next);return {reports:next,added};
}
export function parseReportImport(text:string) {
  if(new TextEncoder().encode(text).length>500_000)throw new Error("Kupon dosyası 500 KB sınırını aşıyor.");
  let value:unknown;
  try{value=JSON.parse(text);}catch{throw new Error("Dosya geçerli JSON içermiyor.");}
  const input=reportImportSchema.safeParse(value);
  if(!input.success)throw new Error(input.error.issues[0]?.message??"Kupon dosyasının biçimi geçersiz.");
  return Object.values(mergeCouponReports({},input.data.reports).reports);
}
export function marketLabel(m:ReportLeg["market"]) {
  const number=(x:number)=>String(x).replace(".",",");
  if(m.kind==="btts")return "Karşılıklı gol · "+(m.side==="yes"?"Var":"Yok");
  if(m.kind==="home-win-and-over")return "Maç sonucu ve "+number(m.line)+" gol · 1 ve Üst";
  if(m.kind==="other")return m.label;
  return (m.kind==="first-half-cards"?"İlk yarı toplam kart":"İlk yarı toplam korner")+" · "+number(m.line)+" "+(m.side==="under"?"Alt":"Üst");
}
export function legEvidence(leg:ReportLeg):{hit:boolean|null;detail:string} {
  const m=leg.market;
  if(m.kind==="first-half-cards"||m.kind==="first-half-corners"){
    const n=m.kind==="first-half-cards"?leg.firstHalfCards:leg.firstHalfCorners;
    const term=m.kind==="first-half-cards"?"kart":"korner";
    return n===null?{hit:null,detail:"İlk yarı "+term+" adedi bildirilmedi; eksik veri sıfır sayılmaz."}:{hit:m.side==="under"?n<m.line:n>m.line,detail:"Bildirilen ilk yarı "+term+" adedi: "+n};
  }
  if(m.kind==="other")return {hit:null,detail:"Bu pazarın sonuç kuralı otomatik denetlenmiyor."};
  if(!leg.score)return {hit:null,detail:"Maç skoru bildirilmedi."};
  const [h,a]=leg.score;
  return {hit:m.kind==="btts"?(m.side==="yes"?h>0&&a>0:h===0||a===0):h>a&&h+a>m.line,detail:"Bildirilen maç skoru: "+h+"–"+a};
}
const zero=BigInt(0),one=BigInt(1),two=BigInt(2),ten=BigInt(10);
function decimal(value:string) {const [whole,part=""]=value.split(".");return {n:BigInt(whole+part),d:ten**BigInt(part.length)};}
function rounded(n:bigint,d:bigint,places:number) {const scale=ten**BigInt(places),value=(n*scale*two+d)/(two*d),text=value.toString().padStart(places+1,"0");return places?text.slice(0,-places)+"."+text.slice(-places):text;}
export function moneyCents(value:string) {return BigInt(value.replace(".",""));}
export function formatCents(cents:bigint) {const negative=cents<zero;const text=(negative?-cents:cents).toString().padStart(3,"0");return (negative?"-":"")+text.slice(0,-2)+"."+text.slice(-2);}
export function reportAudit(report:CouponReport) {
  const product=report.legs.reduce((p,leg)=>{const q=decimal(leg.reportedResult==="void"?"1":leg.odds);return {n:p.n*q.n,d:p.d*q.d};},{n:one,d:one});
  const settled=["won","lost","void"].includes(report.result);
  const expectedPayout=report.stake!==null&&settled?report.result==="lost"?"0.00":report.result==="void"?report.stake:rounded(product.n*moneyCents(report.stake),product.d*BigInt(100),2):null;
  const net=report.stake!==null&&report.payout!==null?formatCents(moneyCents(report.payout)-moneyCents(report.stake)):null;
  const evidence=report.legs.map(legEvidence);
  const conflicts=evidence.flatMap((check,i)=>check.hit!==null&&["won","lost"].includes(report.legs[i].reportedResult)&&check.hit!==(report.legs[i].reportedResult==="won")?[i]:[]);
  const exactProduct=rounded(product.n,product.d,product.d.toString().length-1);
  return {product:exactProduct.includes(".")?exactProduct.replace(/0+$/,"").replace(/\.$/,""):exactProduct,roundedOdds:rounded(product.n,product.d,2),expectedPayout,net,evidence,conflicts,
    displayedOddsMatch:report.displayedTotalOdds===null?null:Number(report.displayedTotalOdds)===Number(rounded(product.n,product.d,2)),
    payoutMatches:expectedPayout===null||report.payout===null?null:expectedPayout===report.payout,
    bonusMatches:report.basePayout==null||report.bonusPayout==null||report.payout===null?null:moneyCents(report.basePayout)+moneyCents(report.bonusPayout)===moneyCents(report.payout),
  };
}
