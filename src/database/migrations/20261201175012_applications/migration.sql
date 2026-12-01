ALTER TABLE "applications" DROP CONSTRAINT "applications_applicant_id_intake_school_year_unique";--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "course_id" text NOT NULL;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "consent_given_at" timestamp(3) with time zone;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "created_by" text NOT NULL;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "deleted_at" timestamp(3) with time zone;--> statement-breakpoint
ALTER TABLE "applications" DROP COLUMN "consent";--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_applicant_id_course_id_intake_school_year_unique" UNIQUE("applicant_id","course_id","intake_school_year");--> statement-breakpoint
CREATE INDEX "applications_course_id_index" ON "applications" ("course_id");--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_course_id_courses_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_created_by_users_id_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT;