CREATE TABLE `applicants` (
	`id` text PRIMARY KEY NOT NULL,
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
	CONSTRAINT "applicants_gender_check" CHECK("gender" in ('male', 'female', 'prefer-not-to-say')),
	CONSTRAINT "applicants_civil_status_check" CHECK("civil_status" in ('single', 'married', 'widowed', 'separated', 'annulled', 'divorced'))
);
--> statement-breakpoint
CREATE TABLE `application_documents` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`original_name` text NOT NULL,
	`path` text NOT NULL,
	`mime_type` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`status` text NOT NULL,
	`verified_at` integer,
	`remarks` text,
	`uploaded_at` integer NOT NULL,
	CONSTRAINT "application_documents_type_check" CHECK("type" in ('identification', 'transcript', 'photo', 'other')),
	CONSTRAINT "application_documents_status_check" CHECK("status" in ('pending', 'verified', 'rejected'))
);
--> statement-breakpoint
CREATE TABLE `applications` (
	`id` text PRIMARY KEY NOT NULL,
	`intake_school_year` integer NOT NULL UNIQUE,
	`status` text NOT NULL,
	`last_completed_step` integer DEFAULT 0 NOT NULL,
	`submitted_at` integer NOT NULL,
	`consent` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "applications_status_check" CHECK("status" in ('draft', 'submitted', 'under-review', 'admitted', 'waitlisted', 'rejected'))
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL UNIQUE,
	`name` text NOT NULL,
	`password` text NOT NULL,
	`email_verified_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL
);
