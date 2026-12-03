CREATE TYPE "enrollment_status" AS ENUM('enrolled', 'dropped');--> statement-breakpoint
CREATE TYPE "grade_remarks" AS ENUM('passed', 'failed', 'incomplete');--> statement-breakpoint
ALTER TYPE "audit_subject_type" ADD VALUE 'enrollment' BEFORE 'student';--> statement-breakpoint
ALTER TYPE "audit_subject_type" ADD VALUE 'load-override' BEFORE 'student';--> statement-breakpoint
CREATE TABLE "enrollments" (
	"id" text PRIMARY KEY,
	"student_id" text NOT NULL,
	"section_id" text NOT NULL,
	"term_id" text NOT NULL,
	"status" "enrollment_status" DEFAULT 'enrolled'::"enrollment_status" NOT NULL,
	"enrolled_by" text NOT NULL,
	"dropped_at" timestamp(3) with time zone,
	"reason" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "enrollments_student_id_section_id_key" UNIQUE("student_id","section_id"),
	CONSTRAINT "enrollments_dropped_at_check" CHECK (("status" = 'dropped') = ("dropped_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "grades" (
	"id" text PRIMARY KEY,
	"enrollment_id" text NOT NULL UNIQUE,
	"grade" numeric(4,2),
	"remarks" "grade_remarks" NOT NULL,
	"encoded_by" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "grades_incomplete_check" CHECK (("remarks" = 'incomplete') = ("grade" is null))
);
--> statement-breakpoint
CREATE TABLE "load_overrides" (
	"id" text PRIMARY KEY,
	"student_id" text NOT NULL,
	"term_id" text NOT NULL,
	"unit_limit" integer NOT NULL,
	"reason" text NOT NULL,
	"approved_by" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "load_overrides_student_id_term_id_key" UNIQUE("student_id","term_id"),
	CONSTRAINT "load_overrides_unit_limit_check" CHECK ("unit_limit" between 1 and 24)
);
--> statement-breakpoint
CREATE INDEX "enrollments_student_id_term_id_index" ON "enrollments" ("student_id","term_id");--> statement-breakpoint
CREATE INDEX "enrollments_section_id_status_index" ON "enrollments" ("section_id","status");--> statement-breakpoint
CREATE INDEX "enrollments_term_id_index" ON "enrollments" ("term_id");--> statement-breakpoint
CREATE INDEX "load_overrides_term_id_index" ON "load_overrides" ("term_id");--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_student_id_students_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_section_id_sections_id_fkey" FOREIGN KEY ("section_id") REFERENCES "sections"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_term_id_terms_id_fkey" FOREIGN KEY ("term_id") REFERENCES "terms"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_enrolled_by_users_id_fkey" FOREIGN KEY ("enrolled_by") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "grades" ADD CONSTRAINT "grades_enrollment_id_enrollments_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "grades" ADD CONSTRAINT "grades_encoded_by_users_id_fkey" FOREIGN KEY ("encoded_by") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "load_overrides" ADD CONSTRAINT "load_overrides_student_id_students_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "load_overrides" ADD CONSTRAINT "load_overrides_term_id_terms_id_fkey" FOREIGN KEY ("term_id") REFERENCES "terms"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "load_overrides" ADD CONSTRAINT "load_overrides_approved_by_users_id_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE RESTRICT;