CREATE TABLE `inbox` (
	`id` text PRIMARY KEY NOT NULL,
	`watchId` text NOT NULL,
	`kind` text NOT NULL,
	`message` text NOT NULL,
	`created` integer NOT NULL,
	`seen` integer DEFAULT 0 NOT NULL,
	`sent` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `by_created` ON `inbox` (`created`);--> statement-breakpoint
CREATE TABLE `plans` (
	`id` text PRIMARY KEY NOT NULL,
	`settings` text NOT NULL,
	`last` text,
	`checked` integer DEFAULT 0 NOT NULL,
	`problem` text,
	`lockUntil` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `runs` (
	`id` text PRIMARY KEY NOT NULL,
	`finished` integer NOT NULL,
	`failed` integer NOT NULL,
	`attempts` integer NOT NULL
);
