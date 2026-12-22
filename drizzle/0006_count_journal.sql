CREATE TABLE `matchanaliz_count_journal_matches` (
	`key` text PRIMARY KEY NOT NULL,
	`fixture` text NOT NULL,
	`next_check_at` integer NOT NULL,
	`checked_at` integer,
	`attempts` integer DEFAULT 0 NOT NULL,
	`resolved` text,
	`done` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX `count_journal_matches_due` ON `matchanaliz_count_journal_matches` (`done`,`next_check_at`);--> statement-breakpoint
CREATE TABLE `matchanaliz_count_journal_picks` (
	`owner` text NOT NULL,
	`match_key` text NOT NULL,
	`kind` text NOT NULL,
	`line` real NOT NULL,
	`direction` text NOT NULL,
	`probability` real NOT NULL,
	`model` text NOT NULL,
	`locked_at` integer NOT NULL,
	PRIMARY KEY(`owner`, `match_key`, `kind`, `line`),
	FOREIGN KEY (`match_key`) REFERENCES `matchanaliz_count_journal_matches`(`key`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `count_journal_picks_owner_time` ON `matchanaliz_count_journal_picks` (`owner`,`locked_at`);