CREATE TYPE "student_status" AS ENUM('active', 'inactive', 'graduated');--> statement-breakpoint
ALTER TYPE "audit_subject_type" ADD VALUE 'student';--> statement-breakpoint
CREATE TABLE "student_curricula" (
	"id" text PRIMARY KEY,
	"student_id" text NOT NULL,
	"curriculum_id" text NOT NULL,
	"is_current" boolean NOT NULL,
	"assigned_by" text,
	"reason" text,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "student_number_counters" (
	"school_year" integer PRIMARY KEY,
	"last_number" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "student_number_counters_school_year_check" CHECK ("school_year" between 2000 and 2100),
	CONSTRAINT "student_number_counters_last_number_check" CHECK ("last_number" >= 0)
);
--> statement-breakpoint
CREATE TABLE "students" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL UNIQUE,
	"applicant_id" text NOT NULL UNIQUE,
	"student_number" text NOT NULL UNIQUE,
	"course_id" text NOT NULL,
	"admission_school_year" integer NOT NULL,
	"year_level" "year_level" DEFAULT 'first'::"year_level" NOT NULL,
	"status" "student_status" DEFAULT 'active'::"student_status" NOT NULL,
	"consent_given_at" timestamp(3) with time zone,
	"consent_version" text,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "students_admission_school_year_check" CHECK ("admission_school_year" between 2000 and 2100)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "student_curricula_current_key" ON "student_curricula" ("student_id") WHERE "is_current";--> statement-breakpoint
CREATE INDEX "student_curricula_student_id_index" ON "student_curricula" ("student_id");--> statement-breakpoint
CREATE INDEX "student_curricula_curriculum_id_index" ON "student_curricula" ("curriculum_id");--> statement-breakpoint
CREATE INDEX "students_course_id_index" ON "students" ("course_id");--> statement-breakpoint
ALTER TABLE "student_curricula" ADD CONSTRAINT "student_curricula_student_id_students_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "student_curricula" ADD CONSTRAINT "student_curricula_curriculum_id_curricula_id_fkey" FOREIGN KEY ("curriculum_id") REFERENCES "curricula"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "student_curricula" ADD CONSTRAINT "student_curricula_assigned_by_users_id_fkey" FOREIGN KEY ("assigned_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_applicant_id_applicants_id_fkey" FOREIGN KEY ("applicant_id") REFERENCES "applicants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_course_id_courses_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT;