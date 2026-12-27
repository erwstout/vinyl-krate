CREATE TABLE `copies` (
	`id` text PRIMARY KEY NOT NULL,
	`release_id` integer NOT NULL,
	`record_condition` text,
	`sleeve_condition` text,
	`paid_cents` integer,
	`bought_on` text,
	`bought_at` text,
	`crate` text,
	`notes` text,
	`added_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`release_id`) REFERENCES `releases`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `copies_release_idx` ON `copies` (`release_id`);--> statement-breakpoint
CREATE TABLE `releases` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source` text NOT NULL,
	`source_id` text,
	`album_id` text,
	`title` text NOT NULL,
	`artist` text NOT NULL,
	`label` text,
	`catalog_number` text,
	`year` integer,
	`country` text,
	`format` text,
	`genres` text NOT NULL,
	`barcodes` text NOT NULL,
	`tracks` text NOT NULL,
	`details` text NOT NULL,
	`cover` text,
	`thumb` text,
	`color` text,
	`cover_checked_at` text,
	`fetched_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `releases_source_idx` ON `releases` (`source`,`source_id`);