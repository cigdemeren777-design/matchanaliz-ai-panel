import type {Feed,Fixture} from "./fixtures";
export type NationalArchive={asOf:string;coverage:unknown;records:Fixture[]};
export function attachNationalHistory(feed:Feed,archive:NationalArchive,now:number):Feed{
 const records=archive.records.filter(row=>row.regularTimeVerified===true&&Array.isArray(row.score)&&row.score.length===2&&
  row.score.every(n=>Number.isInteger(n)&&n>=0&&n<=30)&&Number.isFinite(Date.parse(row.kickoff))&&
  Date.parse(row.kickoff)+(row.dateOnly?48*3_600_000:2*3_600_000)<=now);
 return {...feed,nationalRecords:records,nationalHistory:{source:"https://github.com/martj42/international_results",asOf:archive.asOf,
  coverage:"90 dakika skorları: tam gol kaydıyla yeniden oluşturulan müsabaka grupları ve ayrıca doğrulanan normal süre maçları. Eksik kayıtlar ve kısmi gol kapsamıyla seçilim yanlılığı oluşturan gruplar modele alınmaz.",trainingMatches:records.filter(row=>row.nationalTrainingEligible===true).length}};
}
