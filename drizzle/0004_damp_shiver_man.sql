CREATE TABLE `matchanaliz_integrity_market_samples` (
	`match_id` text NOT NULL,
	`bucket` integer NOT NULL,
	`kickoff` integer NOT NULL,
	`finished_at` integer,
	`iddaa_status` text,
	`draftkings_status` text,
	`quotes` text,
	PRIMARY KEY(`match_id`, `bucket`)
);
--> statement-breakpoint
CREATE INDEX `integrity_market_samples_kickoff` ON `matchanaliz_integrity_market_samples` (`kickoff`);