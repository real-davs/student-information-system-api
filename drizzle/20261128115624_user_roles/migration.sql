CREATE TABLE `user_roles` (
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	CONSTRAINT `user_roles_pk` PRIMARY KEY(`user_id`, `role`),
	CONSTRAINT `fk_user_roles_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
	CONSTRAINT "user_roles_role_check" CHECK("role" in ('applicant', 'registrar', 'student', 'teacher', 'admin'))
);
--> statement-breakpoint
-- Accounts made before roles existed get the role sign-up now gives.
INSERT INTO `user_roles` (`user_id`, `role`) SELECT `id`, 'applicant' FROM `users`;
