CREATE TYPE "teacher_position" AS ENUM('department-head', 'program-coordinator', 'research-coordinator', 'extension-coordinator', 'practicum-coordinator', 'laboratory-custodian');--> statement-breakpoint
ALTER TYPE "audit_subject_type" ADD VALUE 'teacher';--> statement-breakpoint
CREATE TABLE "teachers" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL UNIQUE,
	"first_name" text NOT NULL,
	"middle_name" text,
	"last_name" text NOT NULL,
	"suffix" text,
	"department_id" text NOT NULL,
	"employee_number" text NOT NULL UNIQUE,
	"position" "teacher_position",
	"deleted_at" timestamp(3) with time zone,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "teachers_department_id_index" ON "teachers" ("department_id");--> statement-breakpoint
ALTER TABLE "teachers" ADD CONSTRAINT "teachers_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "teachers" ADD CONSTRAINT "teachers_department_id_departments_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT;