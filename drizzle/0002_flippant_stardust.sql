CREATE TABLE `matchanaliz_coupon_sync` (
	`id` integer PRIMARY KEY NOT NULL,
	`available_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `matchanaliz_tracked_coupons` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`fingerprint` text NOT NULL,
	`saved_at` integer NOT NULL,
	`model_version` text NOT NULL,
	`probability` real NOT NULL,
	`calibrated` real,
	`matches` text NOT NULL,
	`outcomes` text,
	`hit` integer,
	`next_check_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tracked_coupons_owner_fingerprint` ON `matchanaliz_tracked_coupons` (`owner`,`fingerprint`);--> statement-breakpoint
CREATE INDEX `tracked_coupons_owner_date` ON `matchanaliz_tracked_coupons` (`owner`,`saved_at`);--> statement-breakpoint
CREATE INDEX `tracked_coupons_due` ON `matchanaliz_tracked_coupons` (`hit`,`next_check_at`);