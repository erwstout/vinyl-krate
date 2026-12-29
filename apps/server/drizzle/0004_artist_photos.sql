CREATE TABLE `artists` (
	`key` text PRIMARY KEY NOT NULL,
	`photo` text,
	`thumb` text,
	`credit` text,
	`newest_release_id` integer NOT NULL,
	`checked_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
