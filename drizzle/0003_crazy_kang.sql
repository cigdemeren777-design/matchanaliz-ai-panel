CREATE TABLE `matchanaliz_source_failures` (
	`key` text PRIMARY KEY NOT NULL,
	`competition` text NOT NULL,
	`kind` text NOT NULL,
	`failures` integer NOT NULL,
	`reason` text NOT NULL,
	`status` integer,
	`attempted_at` integer NOT NULL,
	`retry_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `source_failures_retry` ON `matchanaliz_source_failures` (`retry_at`);--> statement-breakpoint
CREATE TABLE `matchanaliz_source_matches` (
	`key` text PRIMARY KEY NOT NULL,
	`competition` text NOT NULL,
	`event_id` text NOT NULL,
	`kickoff` text NOT NULL,
	`home_id` text NOT NULL,
	`away_id` text NOT NULL,
	`counts` text,
	`players` text NOT NULL,
	`player_count` integer NOT NULL,
	`cards` integer,
	`corners` integer,
	`first_half_cards` integer,
	`first_half_corners` integer,
	`parser_version` text NOT NULL,
	`observed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `source_matches_competition_time` ON `matchanaliz_source_matches` (`competition`,`kickoff`);--> statement-breakpoint
CREATE TABLE `matchanaliz_source_snapshots` (
	`key` text PRIMARY KEY NOT NULL,
	`competition` text NOT NULL,
	`kind` text NOT NULL,
	`payload` text NOT NULL,
	`bytes` integer NOT NULL,
	`observed_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`retained_until` integer NOT NULL,
	`completed` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `source_snapshots_retention` ON `matchanaliz_source_snapshots` (`retained_until`);