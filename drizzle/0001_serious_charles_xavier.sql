CREATE TABLE `market` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`event` text NOT NULL,
	`at` text NOT NULL,
	`min` real NOT NULL,
	`median` real NOT NULL,
	`count` integer NOT NULL,
	`partial` integer NOT NULL,
	`channels` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `market_by_date` ON `market` (`key`,`at`);