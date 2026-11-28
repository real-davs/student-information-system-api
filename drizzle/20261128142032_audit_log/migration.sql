CREATE TABLE `audit_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`event` text NOT NULL,
	`description` text NOT NULL,
	`subject_type` text NOT NULL,
	`subject_id` text NOT NULL,
	`causer_id` text,
	`changes` text NOT NULL,
	`properties` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_log_subject_index` ON `audit_log` (`subject_type`,`subject_id`);--> statement-breakpoint
CREATE INDEX `audit_log_causer_id_index` ON `audit_log` (`causer_id`);--> statement-breakpoint
CREATE INDEX `audit_log_created_at_index` ON `audit_log` (`created_at`);--> statement-breakpoint
CREATE INDEX `audit_log_application_id_index` ON `audit_log` (json_extract("properties", '$.applicationId'));