CREATE TYPE "application_decision" AS ENUM('admitted', 'waitlisted', 'rejected');--> statement-breakpoint
CREATE TYPE "student_requirement_status" AS ENUM('pending', 'submitted', 'approved', 'rejected', 'waived');--> statement-breakpoint
CREATE TABLE "application_decisions" (
	"id" text PRIMARY KEY,
	"application_id" text NOT NULL,
	"decision" "application_decision" NOT NULL,
	"reason" text,
	"decided_by" text NOT NULL,
	"decided_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "student_requirements" (
	"id" text PRIMARY KEY,
	"student_id" text NOT NULL,
	"requirement_id" text NOT NULL,
	"status" "student_requirement_status" DEFAULT 'pending'::"student_requirement_status" NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "student_requirements_student_id_requirement_id_key" UNIQUE("student_id","requirement_id")
);
--> statement-breakpoint
CREATE INDEX "application_decisions_application_id_decided_at_index" ON "application_decisions" ("application_id","decided_at");--> statement-breakpoint
CREATE INDEX "student_requirements_requirement_id_index" ON "student_requirements" ("requirement_id");--> statement-breakpoint
ALTER TABLE "application_decisions" ADD CONSTRAINT "application_decisions_application_id_applications_id_fkey" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "application_decisions" ADD CONSTRAINT "application_decisions_decided_by_users_id_fkey" FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "student_requirements" ADD CONSTRAINT "student_requirements_student_id_students_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "student_requirements" ADD CONSTRAINT "student_requirements_requirement_id_requirements_id_fkey" FOREIGN KEY ("requirement_id") REFERENCES "requirements"("id") ON DELETE RESTRICT;