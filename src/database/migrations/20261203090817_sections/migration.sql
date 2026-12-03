CREATE TYPE "day_of_week" AS ENUM('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday');--> statement-breakpoint
ALTER TYPE "audit_subject_type" ADD VALUE 'section' BEFORE 'student';--> statement-breakpoint
CREATE TABLE "section_schedules" (
	"id" text PRIMARY KEY,
	"section_id" text NOT NULL,
	"day_of_week" "day_of_week" NOT NULL,
	"starts_at" time NOT NULL,
	"ends_at" time NOT NULL,
	"room" text NOT NULL,
	CONSTRAINT "section_schedules_times_check" CHECK ("ends_at" > "starts_at")
);
--> statement-breakpoint
CREATE TABLE "sections" (
	"id" text PRIMARY KEY,
	"term_id" text NOT NULL,
	"subject_id" text NOT NULL,
	"teacher_id" text,
	"code" text NOT NULL,
	"capacity" smallint NOT NULL,
	"grades_submitted_at" timestamp(3) with time zone,
	"deleted_at" timestamp(3) with time zone,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "sections_term_id_subject_id_code_key" UNIQUE("term_id","subject_id","code"),
	CONSTRAINT "sections_capacity_check" CHECK ("capacity" > 0)
);
--> statement-breakpoint
CREATE INDEX "section_schedules_section_id_index" ON "section_schedules" ("section_id");--> statement-breakpoint
CREATE INDEX "sections_subject_id_index" ON "sections" ("subject_id");--> statement-breakpoint
CREATE INDEX "sections_teacher_id_index" ON "sections" ("teacher_id");--> statement-breakpoint
ALTER TABLE "section_schedules" ADD CONSTRAINT "section_schedules_section_id_sections_id_fkey" FOREIGN KEY ("section_id") REFERENCES "sections"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sections" ADD CONSTRAINT "sections_term_id_terms_id_fkey" FOREIGN KEY ("term_id") REFERENCES "terms"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "sections" ADD CONSTRAINT "sections_subject_id_subjects_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subjects"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "sections" ADD CONSTRAINT "sections_teacher_id_teachers_id_fkey" FOREIGN KEY ("teacher_id") REFERENCES "teachers"("id") ON DELETE RESTRICT;