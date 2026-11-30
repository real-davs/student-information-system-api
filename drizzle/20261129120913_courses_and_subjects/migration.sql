CREATE TABLE `courses` (
	`id` text PRIMARY KEY NOT NULL,
	`department_id` text NOT NULL,
	`code` text NOT NULL UNIQUE,
	`name` text NOT NULL,
	`deactivated_at` integer,
	`deleted_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_courses_department_id_departments_id_fk` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE TABLE `subjects` (
	`id` text PRIMARY KEY NOT NULL,
	`department_id` text,
	`code` text NOT NULL UNIQUE,
	`title` text NOT NULL,
	`lecture_units` real NOT NULL,
	`laboratory_units` real NOT NULL,
	`units` real NOT NULL,
	`counts_toward_load` integer DEFAULT true NOT NULL,
	`deactivated_at` integer,
	`deleted_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_subjects_department_id_departments_id_fk` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT,
	CONSTRAINT "subjects_units_check" CHECK("lecture_units" between 0 and 99 and "laboratory_units" between 0 and 99 and "units" > 0)
);
--> statement-breakpoint
CREATE INDEX `courses_department_id_index` ON `courses` (`department_id`);--> statement-breakpoint
CREATE INDEX `subjects_department_id_index` ON `subjects` (`department_id`);