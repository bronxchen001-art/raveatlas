CREATE TABLE `bookmarks` (
	`event` text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TABLE `samples` (
	`id` text PRIMARY KEY NOT NULL,
	`watchId` text NOT NULL,
	`at` text NOT NULL,
	`nightly` real NOT NULL,
	`total` real NOT NULL,
	`hotel` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `by_watch` ON `samples` (`watchId`,`at`);--> statement-breakpoint
CREATE TABLE `scans` (
	`key` text PRIMARY KEY NOT NULL,
	`params` text NOT NULL,
	`checked` integer NOT NULL,
	`json` text,
	`error` text,
	`lockUntil` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `watches` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`params` text NOT NULL,
	`hotelId` text NOT NULL,
	`name` text NOT NULL,
	`target` real NOT NULL,
	`created` integer NOT NULL
);
