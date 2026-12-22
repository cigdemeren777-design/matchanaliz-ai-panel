CREATE TABLE `matchanaliz_coupon_settlement_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`coupon_id` text NOT NULL,
	`recorded_at` integer NOT NULL,
	`previous_outcomes` text,
	`outcomes` text,
	`previous_hit` integer,
	`hit` integer
);
--> statement-breakpoint
CREATE INDEX `coupon_settlement_events_coupon` ON `matchanaliz_coupon_settlement_events` (`coupon_id`,`id`);
--> statement-breakpoint
CREATE TRIGGER matchanaliz_log_coupon_settlement
AFTER UPDATE OF outcomes, hit ON matchanaliz_tracked_coupons
WHEN OLD.outcomes IS NOT NEW.outcomes OR OLD.hit IS NOT NEW.hit
BEGIN
  INSERT INTO matchanaliz_coupon_settlement_events (
    coupon_id, recorded_at, previous_outcomes, outcomes, previous_hit, hit
  ) VALUES (
    NEW.id, CAST(ROUND(unixepoch('subsec') * 1000) AS INTEGER),
    OLD.outcomes, NEW.outcomes, OLD.hit, NEW.hit
  );
END;
