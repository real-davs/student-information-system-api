CREATE TABLE `departments` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL UNIQUE,
	`name` text NOT NULL UNIQUE,
	`head_user_id` text UNIQUE,
	`office_location` text,
	`logo_path` text,
	`deactivated_at` integer,
	`deleted_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_departments_head_user_id_users_id_fk` FOREIGN KEY (`head_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT
);
