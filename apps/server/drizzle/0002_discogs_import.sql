ALTER TABLE `copies` ADD `discogs_instance_id` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `copies_discogs_instance_idx` ON `copies` (`discogs_instance_id`);--> statement-breakpoint
ALTER TABLE `releases` ADD `details_pending` integer DEFAULT false NOT NULL;