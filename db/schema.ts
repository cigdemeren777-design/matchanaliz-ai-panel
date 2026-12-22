import { index, primaryKey, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { LockedMatch, MatchOutcome } from "../app/analysis/tracking";
import type {CountFixture,CountKind,CountResults} from "../app/analysis/count-journal";
import type {CountObservation} from "../app/analysis/count-journal";
import type {ProspectiveCountMarket,ProspectiveCountState} from "../app/analysis/prospective-counts";

export const workspaces = sqliteTable("matchanaliz_workspaces", {
  owner: text("owner").primaryKey(),
  revision: integer("revision").notNull(),
  data: text("data").notNull(),
});

export const changeRequests = sqliteTable("matchanaliz_change_requests", {
  id: text("id").primaryKey(),
  authorId: text("author_id").notNull(),
  authorName: text("author_name").notNull(),
  title: text("title").notNull(),
  message: text("message").notNull(),
  status: text("status", { enum: ["pending", "approved", "declined", "applied"] }).notNull(),
  createdAt: integer("created_at").notNull(),
}, table => [
  index("change_requests_author_date").on(table.authorId, table.createdAt),
  index("change_requests_created_at").on(table.createdAt),
]);

export const trackedCoupons = sqliteTable("matchanaliz_tracked_coupons", {
  id: text("id").primaryKey(),
  owner: text("owner").notNull(),
  fingerprint: text("fingerprint").notNull(),
  savedAt: integer("saved_at").notNull(),
  modelVersion: text("model_version").notNull(),
  probability: real("probability").notNull(),
  calibrated: real("calibrated"),
  matches: text("matches", {mode:"json"}).$type<LockedMatch[]>().notNull(),
  outcomes: text("outcomes", {mode:"json"}).$type<MatchOutcome[]>(),
  hit: integer("hit", {mode:"boolean"}),
  nextCheckAt: integer("next_check_at").notNull(),
}, table=>[
  uniqueIndex("tracked_coupons_owner_fingerprint").on(table.owner,table.fingerprint),
  index("tracked_coupons_owner_date").on(table.owner,table.savedAt),
  index("tracked_coupons_due").on(table.hit,table.nextCheckAt),
]);

export const couponSync = sqliteTable("matchanaliz_coupon_sync", {
  id: integer("id").primaryKey(),
  availableAt: integer("available_at").notNull(),
});

export const countJournalMatches=sqliteTable("matchanaliz_count_journal_matches",{
  key:text("key").primaryKey(),
  fixture:text("fixture",{mode:"json"}).$type<CountFixture>().notNull(),
  nextCheckAt:integer("next_check_at").notNull(),
  checkedAt:integer("checked_at"),
  attempts:integer("attempts").notNull().default(0),
  resolved:text("resolved",{mode:"json"}).$type<CountResults>(),
  done:integer("done",{mode:"boolean"}).notNull().default(false),
},table=>[index("count_journal_matches_due").on(table.done,table.nextCheckAt)]);

export const countJournalPicks=sqliteTable("matchanaliz_count_journal_picks",{
  owner:text("owner").notNull(),
  matchKey:text("match_key").notNull().references(()=>countJournalMatches.key),
  kind:text("kind").$type<CountKind>().notNull(),
  line:real("line").notNull(),
  direction:text("direction",{enum:["over","under"]}).notNull(),
  probability:real("probability").notNull(),
  model:text("model").notNull(),
  lockedAt:integer("locked_at").notNull(),
},table=>[
  primaryKey({columns:[table.owner,table.matchKey,table.kind,table.line]}),
  index("count_journal_picks_owner_time").on(table.owner,table.lockedAt),
]);

export const prospectiveCountSamples=sqliteTable("matchanaliz_prospective_count_samples",{
  id:text("id").primaryKey(),
  fixture:text("fixture",{mode:"json"}).$type<CountFixture>().notNull(),
  market:text("market").$type<ProspectiveCountMarket>().notNull(),
  model:text("model").notNull(),
  probability:real("probability").notNull(),
  baseline:real("baseline").notNull(),
  lockedAt:integer("locked_at").notNull(),
  nextCheckAt:integer("next_check_at").notNull(),
  checkedAt:integer("checked_at"),
  state:text("state").$type<ProspectiveCountState>().notNull().default("pending"),
  result:text("result",{mode:"json"}).$type<CountObservation>(),
},table=>[index("prospective_count_due").on(table.state,table.nextCheckAt),index("prospective_count_locked").on(table.lockedAt)]);

export const couponSettlementEvents = sqliteTable("matchanaliz_coupon_settlement_events", {
  id: integer("id").primaryKey({autoIncrement:true}),
  couponId: text("coupon_id").notNull(),
  recordedAt: integer("recorded_at").notNull(),
  previousOutcomes: text("previous_outcomes", {mode:"json"}).$type<MatchOutcome[]>(),
  outcomes: text("outcomes", {mode:"json"}).$type<MatchOutcome[]>(),
  previousHit: integer("previous_hit", {mode:"boolean"}),
  hit: integer("hit", {mode:"boolean"}),
},table=>[index("coupon_settlement_events_coupon").on(table.couponId,table.id)]);

// Public provider data is separate from immutable user forecasts/workspaces.
export const sourceSnapshots = sqliteTable("matchanaliz_source_snapshots", {
  key:text("key").primaryKey(), competition:text("competition").notNull(), kind:text("kind").notNull(),
  payload:text("payload").notNull(), bytes:integer("bytes").notNull(), observedAt:integer("observed_at").notNull(),
  expiresAt:integer("expires_at").notNull(), retainedUntil:integer("retained_until").notNull(), completed:integer("completed",{mode:"boolean"}).notNull(),
},table=>[index("source_snapshots_retention").on(table.retainedUntil)]);
export const sourceFailures = sqliteTable("matchanaliz_source_failures", {
  key:text("key").primaryKey(),competition:text("competition").notNull(),kind:text("kind").notNull(),
  failures:integer("failures").notNull(),reason:text("reason").notNull(),status:integer("status"),
  attemptedAt:integer("attempted_at").notNull(),retryAt:integer("retry_at").notNull(),
},table=>[index("source_failures_retry").on(table.retryAt)]);
export const sourceMatches = sqliteTable("matchanaliz_source_matches", {
  key:text("key").primaryKey(),competition:text("competition").notNull(),eventId:text("event_id").notNull(),
  kickoff:text("kickoff").notNull(),homeId:text("home_id").notNull(),awayId:text("away_id").notNull(),
  counts:text("counts"),players:text("players").notNull(),playerCount:integer("player_count").notNull(),
  cards:integer("cards"),corners:integer("corners"),firstHalfCards:integer("first_half_cards"),firstHalfCorners:integer("first_half_corners"),
  parserVersion:text("parser_version").notNull(),observedAt:integer("observed_at").notNull(),
},table=>[index("source_matches_competition_time").on(table.competition,table.kickoff)]);

// Bounded prospective market pilot. Each slot is claimed before reading providers.
export const integrityMarketSamples = sqliteTable("matchanaliz_integrity_market_samples", {
  matchId: text("match_id").notNull(),
  bucket: integer("bucket").notNull(),
  kickoff: integer("kickoff").notNull(),
  finishedAt: integer("finished_at"),
  iddaaStatus: text("iddaa_status"),
  draftkingsStatus: text("draftkings_status"),
  quotes: text("quotes"),
}, table => [
  primaryKey({columns: [table.matchId, table.bucket]}),
  index("integrity_market_samples_kickoff").on(table.kickoff),
]);
