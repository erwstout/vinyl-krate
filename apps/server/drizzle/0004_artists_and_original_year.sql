CREATE TABLE `artists` (
	`key` text PRIMARY KEY NOT NULL,
	`photo` text,
	`thumb` text,
	`credit` text,
	`checked_at` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `releases` ADD `original_year` integer;--> statement-breakpoint
ALTER TABLE `releases` ADD `original_year_checked_at` text;