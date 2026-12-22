CREATE TABLE `matchanaliz_change_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`author_id` text NOT NULL,
	`author_name` text NOT NULL,
	`title` text NOT NULL,
	`message` text NOT NULL,
	`status` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `change_requests_author_date` ON `matchanaliz_change_requests` (`author_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `change_requests_created_at` ON `matchanaliz_change_requests` (`created_at`);