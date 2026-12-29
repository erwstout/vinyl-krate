CREATE TABLE `wants` (
	`release_id` integer PRIMARY KEY NOT NULL,
	`any_pressing` integer DEFAULT true NOT NULL,
	`max_cents` integer,
	`notes` text,
	`added_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`release_id`) REFERENCES `releases`(`id`) ON UPDATE no action ON DELETE cascade
);
