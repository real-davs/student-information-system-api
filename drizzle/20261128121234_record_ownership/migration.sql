ALTER TABLE `application_documents` ADD `application_id` text NOT NULL REFERENCES applications(id) ON DELETE RESTRICT;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_applications` (
	`id` text PRIMARY KEY NOT NULL,
	`applicant_id` text NOT NULL,
	`intake_school_year` integer NOT NULL,
	`status` text NOT NULL,
	`last_completed_step` integer DEFAULT 0 NOT NULL,
	`submitted_at` integer,
	`consent` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_applications_applicant_id_applicants_id_fk` FOREIGN KEY (`applicant_id`) REFERENCES `applicants`(`id`) ON DELETE RESTRICT,
	CONSTRAINT `applications_applicant_id_intake_school_year_unique` UNIQUE(`applicant_id`,`intake_school_year`),
	CONSTRAINT "applications_status_check" CHECK("status" in ('draft', 'submitted', 'under-review', 'admitted', 'waitlisted', 'rejected'))
);
--> statement-breakpoint
INSERT INTO `__new_applications`(`id`, `intake_school_year`, `status`, `last_completed_step`, `submitted_at`, `consent`, `created_at`, `updated_at`) SELECT `id`, `intake_school_year`, `status`, `last_completed_step`, `submitted_at`, `consent`, `created_at`, `updated_at` FROM `applications`;--> statement-breakpoint
DROP TABLE `applications`;--> statement-breakpoint
ALTER TABLE `__new_applications` RENAME TO `applications`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_applicants` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL UNIQUE,
	`first_name` text NOT NULL,
	`middle_name` text,
	`last_name` text NOT NULL,
	`suffix` text,
	`gender` text NOT NULL,
	`birth_date` text NOT NULL,
	`civil_status` text NOT NULL,
	`email` text NOT NULL UNIQUE,
	`contact_number` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_applicants_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT,
	CONSTRAINT "applicants_gender_check" CHECK("gender" in ('male', 'female', 'prefer-not-to-say')),
	CONSTRAINT "applicants_civil_status_check" CHECK("civil_status" in ('single', 'married', 'widowed', 'separated', 'annulled', 'divorced'))
);
--> statement-breakpoint
INSERT INTO `__new_applicants`(`id`, `first_name`, `middle_name`, `last_name`, `suffix`, `gender`, `birth_date`, `civil_status`, `email`, `contact_number`, `created_at`, `updated_at`) SELECT `id`, `first_name`, `middle_name`, `last_name`, `suffix`, `gender`, `birth_date`, `civil_status`, `email`, `contact_number`, `created_at`, `updated_at` FROM `applicants`;--> statement-breakpoint
DROP TABLE `applicants`;--> statement-breakpoint
ALTER TABLE `__new_applicants` RENAME TO `applicants`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `application_documents_application_id_index` ON `application_documents` (`application_id`);