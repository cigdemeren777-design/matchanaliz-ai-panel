import { z } from "zod";
import {formatPercent} from "../../lib/probability";
import {couponReportRecordSchema} from "./coupon-reports";
import seed from "./seed.json";
import referencePredictions from "./reference-predictions.json";
import {verifiedForward as forwardResults} from "./verified-forward";
import historicalTest from "./historical-test.json";
import historicalAudit from "./historical-score-audit.json";

export const cohorts = { history: "Geçmiş test", forward: "İleriye dönük test", rounds: "Tahmin turları", archive: "Sanal kupon arşivi" } as const;
export const resultLabels = {
  pending: "Bekliyor", verified: "Doğrulandı", reported: "Kaynakta bildirildi", partial: "Eksik doğrulama",
  conflict: "Çelişkili", excluded: "Test dışı",
} as const;
export const couponLabels = { pending: "Bekliyor", won: "Sanal isabet", lost: "Sanal isabetsiz", provisional: "Geçici sonuç", unresolved: "Belirsiz" } as const;
export const taskLabels = { ready: "Sırada", doing: "Devam ediyor", blocked: "Kanıt bekliyor", done: "Tamamlandı" } as const;
export const picks = ["1", "X", "2"] as const;
export const models = ["Poisson", "Lig baz oranları", "Elo", "Dixon–Coles"];
const short = z.string().trim().max(160);
const optionalUrl = z.string().trim().max(750).refine(x => !x || /^https?:\/\//i.test(x) && URL.canParse(x), "Geçerli bir http/https bağlantısı gir.");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(x => !Number.isNaN(Date.parse(x)) && new Date(x).toISOString().startsWith(x));
export const probabilities = z.tuple([z.number().min(0).max(1), z.number().min(0).max(1), z.number().min(0).max(1)])
  .refine(x => Math.abs(x.reduce((a, b) => a + b, 0) - 1) <= .001, "1, X ve 2 olasılıkları %100 etmeli.");
export const resultSchema = z.object({
  status: z.enum(["pending", "verified", "reported", "partial", "conflict", "excluded"]),
  score: short, checkedAt: z.string().datetime({offset:true}).optional(), hit: z.boolean().nullable().optional(), reason: z.string().max(1200), source1: optionalUrl, source2: optionalUrl,
}).superRefine((r, ctx) => {
  if (r.status === "verified" && (!scorePair(r.score) || !r.source1 || !r.source2 || hostname(r.source1) === hostname(r.source2))) {
    ctx.addIssue({code: "custom", message: "Doğrulama için skor ve iki farklı alan adından sonuç bağlantısı gerekli."});
  }
  if (["conflict", "excluded"].includes(r.status) && !r.reason.trim()) ctx.addIssue({code: "custom", message: "Çelişkiyi veya test dışı bırakma nedenini yaz."});
});
const matchSchema = z.object({
  id: short.min(1), cohort: z.enum(["history", "forward", "rounds", "archive"]), date, time: short.optional(),
  round: z.number().int().min(1).max(15).optional(), league: short.min(1), home: short.min(1), away: short.min(1),
  market: short.min(1), model: short.min(1), pick: short.min(1), prob: probabilities.optional(), confidence: z.number().min(0).max(1).optional(),
  locked: z.boolean().optional(), fixtureId: short.optional(), source: short, sourceUrl: optionalUrl, predictedAt: z.string().datetime({offset:true}).optional(),
  extra: z.object({over:z.number(), btts:z.number(), five:z.number(), lh:z.number(), la:z.number(), score:short}).optional(), result:resultSchema.optional(),
});
const personalMatchSchema = matchSchema.omit({extra:true, result:true}).superRefine((m, ctx) => {
  if (m.cohort === "rounds" && m.round === undefined) ctx.addIssue({code:"custom",message:"Tahmin turu numarasını seç."});
  if (m.market === "1X2" && !picks.some(p => p === m.pick)) ctx.addIssue({code:"custom",message:"1X2 tahmini 1, X veya 2 olmalı."});
  if (m.prob && m.market !== "1X2") ctx.addIssue({code:"custom",message:"1X2 dağılımı yalnızca 1X2 pazarı için kullanılır."});
});
export const couponSchema = z.object({
  id: short.min(1), date, name: short.min(1), odds: z.number().gt(1).max(1000000).nullable(),
  status:z.enum(["pending","won","lost","provisional","unresolved"]), note:z.string().max(1200),
});
export const roundSchema = z.object({date: date.or(z.literal("")), note:z.string().max(1200), url:optionalUrl});
export const taskSchema = z.object({status:z.enum(["ready","doing","blocked","done"]), evidence:z.string().max(800)})
  .refine(x=>x.status!=="done"||x.evidence.trim().length>0,"Tamamlanan görev için kanıt veya dosya referansı ekle.");
export const workspaceSchema = z.object({
  matches: z.record(personalMatchSchema), results: z.record(resultSchema), coupons: z.record(couponSchema),
  rounds: z.record(roundSchema), tasks: z.record(taskSchema), couponReports:couponReportRecordSchema.optional(),
});
export const emptyWorkspace: Workspace = {matches:{},results:{},coupons:{},rounds:{},tasks:{}};
export type Workspace = z.infer<typeof workspaceSchema>;
export type Match = z.infer<typeof matchSchema>;
export type Result = z.infer<typeof resultSchema>;
export type Coupon = z.infer<typeof couponSchema>;
export type Cohort = Match["cohort"];
export type TaskStatus = keyof typeof taskLabels;
export const forwardTarget = seed.pros.length;
export const baseCoupons = seed.coupons as Coupon[];
export const auditLink = "https://matchanaliz-ai-panel.finitefirefly.chatgpt.site/";
export const exploreLink = "https://matchanaliz-ai-panel.finitefirefly.chatgpt.site/";
export const historyLink = "https://matchanaliz-ai-panel.finitefirefly.chatgpt.site/";
export const forwardLink = "https://matchanaliz-ai-panel.finitefirefly.chatgpt.site/";
export const referenceLink = "https://matchanaliz-ai-panel.finitefirefly.chatgpt.site/";
export const categoryLink = "https://matchanaliz-ai-panel.finitefirefly.chatgpt.site/";
export const forwardResultsLink = "https://matchanaliz-ai-panel.finitefirefly.chatgpt.site/";
export const historicalMetrics = historicalTest.metrics;
export const historicalTarget = historicalTest.fixtures.length;
export const historicalScoreChecks = historicalTest.fixtures.filter(row => row.needsScoreCheck).length;
export const historicalScorelessCount = historicalTest.fixtures.filter(row => row.score === "0-0").length;
export const historicalModels = ["Poisson + L2", "Lig baz oranları", "Elo", "Dixon–Coles"];
const auditedRows = new Map(Object.entries(historicalAudit.rows));
const sourceBySeason = new Map(Object.entries(historicalAudit.sourceBySeason));
export const historicalVerified = auditedRows.size;
export const historicalScoreSources = [...sourceBySeason.entries()].map(([season,source])=>({season,url:source.url}));
const historicalMatches: Match[] = historicalTest.fixtures.flatMap(row => {
  const fixtureId = "HIST-" + row.id;
  const season = auditedRows.get(row.id);
  const secondSource = season ? sourceBySeason.get(season)?.url : undefined;
  const result: Result = {
    status: secondSource ? "verified" : row.needsScoreCheck ? "partial" : "reported",
    score: row.score,
    source1: `https://github.com/openfootball/football.json/tree/master/${row.season}`,
    source2: secondSource ?? "",
    checkedAt: secondSource ? historicalAudit.checkedAt : undefined,
    reason: row.needsScoreCheck && !secondSource
      ? "0–0 skoru arşivde liste biçiminde. 90 dakika skoru için ikinci kaynak bekleniyor."
      : row.missingTeamHistory ? "Takımlardan biri eğitim örnekleminde yoktu." : "",
  };
  const [poisson, baseline] = [row.poisson, row.baseline].map(values => probabilities.parse(values));
  return [poisson, baseline].map((prob, index) => ({
    id: index === 0 ? fixtureId : "HIST-BASE-" + row.id,
    fixtureId: index === 0 ? undefined : fixtureId,
    cohort: "history",
    date: row.date,
    time: row.time,
    league: "Premier League",
    home: row.home,
    away: row.away,
    market: "1X2",
    model: historicalModels[index],
    pick: picks[prob.indexOf(Math.max(...prob))],
    prob,
    locked: true,
    source: "MarketLens v0.1.3 · Run 2",
    sourceUrl: historyLink,
    result,
  }));
});
const initialResults = forwardResults as Record<string, Result>;
export const baseMatches = [
  ...historicalMatches,
  ...seed.pros.map(match => ({...match, result: initialResults[match.id]})),
  ...referencePredictions.map(match => ({...match, result: initialResults[match.fixtureId]})),
  ...seed.entries,
] as Match[];

export function hostname(url:string) {try { return new URL(url).hostname.toLowerCase().replace(/\.+$/,"").replace(/^www\./,""); } catch { return ""; }}
export function scoreClass(score:string):0|1|2|-1 {
  const pair = scorePair(score);
  return !pair ? -1 : pair[0] === pair[1] ? 1 : pair[0] > pair[1] ? 0 : 2;
}
export function matchHit(m:Match) {
  const index = scoreClass(m.result?.score ?? "");
  return m.market === "1X2" && index !== -1 ? m.pick === picks[index] : m.result?.hit ?? null;
}
export function probability(m:Match) { return m.prob?.find((_,i)=>picks[i]===m.pick) ?? m.confidence; }
export const trNumber = (value:number, digits=0) => value.toLocaleString("tr-TR",{minimumFractionDigits:digits,maximumFractionDigits:digits});
export const pct = formatPercent;
export const niceDate = (value:string) => value ? new Date(value+"T12:00:00Z").toLocaleDateString("tr-TR",{day:"numeric",month:"short",year:"numeric",timeZone:"Europe/Istanbul"}) : "—";

export function scorePair(score:string): [number, number] | null {
  const parts = score.match(/^\s*(\d{1,2})\s*[-–:]\s*(\d{1,2})\s*$/);
  return parts ? [Number(parts[1]), Number(parts[2])] : null;
}
export function settled(result:Result|undefined, includeReported=false) {
  return Boolean(result && scorePair(result.score) &&
    (result.status === "verified" || includeReported && result.status === "reported"));
}
export function scored(m:Match, includeReported=false) {
  if (!m.prob || m.market !== "1X2" || !settled(m.result, includeReported)) return false;
  if (m.cohort === "forward") return Boolean(m.locked);
  return m.cohort !== "archive";
}
export function statistics(rows:Match[], classIndex=0, includeReported=false) {
  const data = rows.filter(match => scored(match, includeReported));
  if (!data.length) return null;
  const buckets = Array.from({length:5},()=>({n:0,p:0,observed:0}));
  let brier=0, logLoss=0, hits=0, n=0;
  for (const match of data) {
    const p = match.prob!;
    const actual = scoreClass(match.result!.score);
    if (actual === -1) continue;
    n++;
    brier += p.reduce((sum,v,i)=>sum+(v-Number(i===actual))**2,0);
    logLoss -= Math.log(Math.max(1e-15,p[actual]));
    hits += Number(matchHit(match));
    const bucket = buckets[Math.min(4,Math.floor(p[classIndex]*5))];
    bucket.n++; bucket.p+=p[classIndex]; bucket.observed+=Number(actual===classIndex);
  }
  if (!n) return null;
  return {n,brier:brier/n,logLoss:logLoss/n,hit:hits/n,calibration:buckets.map((b,i)=>({bin:i,n:b.n,p:b.n ? b.p/b.n : null,observed:b.n ? b.observed/b.n : null}))};
}
export const taskList: Array<{id:string; title:string; group:string; detail:string; status:TaskStatus}> = [
  {id:"historical",title:"500 maçlık geçmiş testin kaynak denetimini tamamla",group:"Geçmiş test",detail:"500/500 skor, maç tarihi ve ev/deplasman takımıyla Football-Data Premier League E0 arşivindeki 2024/25 ve 2025/26 kayıtlarına eşleşti.",status:"done"},
  {id:"zeros",title:"27 adet 0–0 kaydını denetle",group:"Veri kalitesi",detail:"Liste biçimindeki 27/27 skor, ikinci kaynakta 90 dakika sonucu olarak 0–0 eşleşti.",status:"done"},
  {id:"forward",title:"İlk ileriye dönük skorları eşleştir",group:"İleriye dönük test",detail:"TEST kimliğini, takımları ve 90 dakika skorunu iki bağımsız kaynakla eşleştir.",status:"doing"},
  {id:"rounds",title:"15 tahmin kategorisinin sonuçlarını doğrula",group:"Tahmin turları",detail:"Kilitli kategori tahminlerini doğrulanmış 90 dakika skorlarıyla eşleştir. Aynı 500 maçın tekrarlarını bağımsız örnek sayma.",status:"doing"},
  {id:"conflicts",title:"Çelişkili kupon seçimlerini incele",group:"Sanal kuponlar",detail:"Standard skor farkını ve Everton korner pazarının kesin kuralını çöz.",status:"ready"},
  {id:"baselines",title:"Aynı maçlarda alternatif modelleri kıyasla",group:"Model doğrulama",detail:"Aynı veri kesimiyle Poisson, lig baz oranları, Elo ve Dixon–Coles için ayrı tahmin kayıtları oluştur.",status:"ready"},
];
