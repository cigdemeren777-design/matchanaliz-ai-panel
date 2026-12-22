CREATE TABLE `matchanaliz_prospective_count_samples` (
	`id` text PRIMARY KEY NOT NULL,
	`fixture` text NOT NULL,
	`market` text NOT NULL,
	`model` text NOT NULL,
	`probability` real NOT NULL,
	`baseline` real NOT NULL,
	`locked_at` integer NOT NULL,
	`next_check_at` integer NOT NULL,
	`checked_at` integer,
	`state` text DEFAULT 'pending' NOT NULL,
	`result` text
);
--> statement-breakpoint
CREATE INDEX `prospective_count_due` ON `matchanaliz_prospective_count_samples` (`state`,`next_check_at`);--> statement-breakpoint
CREATE INDEX `prospective_count_locked` ON `matchanaliz_prospective_count_samples` (`locked_at`);