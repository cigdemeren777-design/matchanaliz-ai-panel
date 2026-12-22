import december from "../data/daily-verification-20261221.json";
import results from "../data/daily-verified-results.json";
import extension from "../data/verified-extension-20261212.json";
import type {Fixture, Score} from "./fixtures";

type Evidence = {
  status: "verified" | "postponed" | "conflict";
  checkedAt: string;
  score?: string;
  halfScore?: string;
  firstHalfCorners?: number[];
  firstHalfCards?: number;
  source1: string;
  source2: string;
  detailSource?: string;
  detailCheckedAt?: string;
  periodSource?: string;
  periodCheckedAt?: string;
  note?: string;
  extraTimeScore?: string;
  playedOnUtc?: string;
  actualKickoff?: string;
  scheduleSource?: string;
  scheduleCheckedAt?: string;
};

const records: Record<string, Omit<Evidence, "status"> & {status: string}> = {...december,...extension.daily,...results};
type Additions=Pick<Evidence,"halfScore"|"detailSource"|"detailCheckedAt"|"firstHalfCards"|"periodSource"|"periodCheckedAt">;
const additions:Readonly<Record<string,Additions>> = extension.additions;
type Outcome = Pick<Fixture, "score" | "halfScore" | "counts" | "firstHalfCardTotal">;

function https(value: string | undefined) {
  try {
    const url = new URL(value ?? "");
    return url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

function scorePair(value?: string): Score | undefined {
  const parts = value?.match(/^(\d{1,2})-(\d{1,2})$/);
  return parts ? [Number(parts[1]), Number(parts[2])] : undefined;
}

export function dailyEvidence(id: string, asOf: number): {record: Evidence; outcome: Outcome | null} | null {
  if(!Number.isFinite(asOf)||!Object.hasOwn(records,id))return null;
  const entry = records[id];
  if (!entry || (entry.status !== "verified" && entry.status !== "postponed" && entry.status !== "conflict")) return null;
  const record: Evidence = {...entry, status: entry.status};
  const checked = Date.parse(record.checkedAt);
  const first = https(record.source1), second = https(record.source2);
  if (!Number.isFinite(checked) || checked > asOf || !first || !second ||
    first.hostname.replace(/^www\./, "") === second.hostname.replace(/^www\./, "")) return null;
  if (record.status !== "verified") return {record, outcome: null};
  // Read independently dated evidence only after it became available.
  // Never copy a second field (e.g. a score) from a supplemental event.
  const extra=Object.hasOwn(additions,id)?additions[id]:undefined;
  if(extra?.halfScore && !record.halfScore && Date.parse(extra.detailCheckedAt??"")<=asOf && https(extra.detailSource)){
    record.halfScore=extra.halfScore;
    record.detailSource=extra.detailSource;
    record.detailCheckedAt=extra.detailCheckedAt;
  }
  if(extra?.firstHalfCards!==undefined && record.firstHalfCards===undefined && !record.periodSource &&
      Date.parse(extra.periodCheckedAt??"")<=asOf && https(extra.periodSource)){
    record.firstHalfCards=extra.firstHalfCards;
    record.periodSource=extra.periodSource;
    record.periodCheckedAt=extra.periodCheckedAt;
  }
  const score = scorePair(record.score);
  if (!score) return null;
  const detail = Date.parse(record.detailCheckedAt ?? record.checkedAt) <= asOf && https(record.detailSource);
  const half = detail ? scorePair(record.halfScore) : undefined;
  const halfScore = half && half.every((n, i) => n <= score[i]) ? half :
    score[0] === 0 && score[1] === 0 ? score : undefined;
  const period=Date.parse(record.periodCheckedAt??"invalid")<=asOf&&https(record.periodSource);
  const corners = (record.periodSource?period:detail) ? record.firstHalfCorners : undefined;
  const validCorners = corners?.length === 2 && corners.every(n => Number.isInteger(n) && n >= 0 && n <= 99);
  const cards=record.firstHalfCards;
  return {record, outcome: {score, halfScore, ...(validCorners ? {
    counts: {home_corners_1h: String(corners[0]), away_corners_1h: String(corners[1])},
  } : {}),...(period&&typeof cards==="number"&&Number.isInteger(cards)&&cards>=0&&cards<=99?{firstHalfCardTotal:cards}:{})}};
}
