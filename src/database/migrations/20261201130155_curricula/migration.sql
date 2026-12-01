CREATE TYPE "requisite_type" AS ENUM('prerequisite', 'corequisite');--> statement-breakpoint
CREATE TYPE "subject_category" AS ENUM('general-education', 'major');--> statement-breakpoint
CREATE TYPE "year_level" AS ENUM('first', 'second', 'third', 'fourth', 'fifth');--> statement-breakpoint
CREATE TYPE "curriculum_status" AS ENUM('draft', 'proposed', 'published');--> statement-breakpoint
ALTER TYPE "audit_subject_type" ADD VALUE 'curriculum';--> statement-breakpoint
ALTER TYPE "audit_subject_type" ADD VALUE 'curriculum-subject';--> statement-breakpoint
ALTER TYPE "audit_subject_type" ADD VALUE 'curriculum-requisite';--> statement-breakpoint
CREATE TABLE "curriculum_requisites" (
	"id" text PRIMARY KEY,
	"curriculum_subject_id" text NOT NULL,
	"requisite_id" text NOT NULL,
	"type" "requisite_type" NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "curriculum_requisites_curriculum_subject_id_requisite_id_key" UNIQUE("curriculum_subject_id","requisite_id"),
	CONSTRAINT "curriculum_requisites_not_self_check" CHECK ("curriculum_subject_id" <> "requisite_id")
);
--> statement-breakpoint
CREATE TABLE "curriculum_subjects" (
	"id" text PRIMARY KEY,
	"curriculum_id" text NOT NULL,
	"subject_id" text NOT NULL,
	"year_level" "year_level" NOT NULL,
	"term" "term_kind" NOT NULL,
	"category" "subject_category" NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "curriculum_subjects_curriculum_id_subject_id_key" UNIQUE("curriculum_id","subject_id")
);
--> statement-breakpoint
CREATE TABLE "curricula" (
	"id" text PRIMARY KEY,
	"course_id" text NOT NULL,
	"intake_school_year" integer NOT NULL,
	"status" "curriculum_status" DEFAULT 'draft'::"curriculum_status" NOT NULL,
	"proposed_by" text,
	"published_by" text,
	"published_at" timestamp(3) with time zone,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "curricula_course_id_intake_school_year_key" UNIQUE("course_id","intake_school_year"),
	CONSTRAINT "curricula_intake_school_year_check" CHECK ("intake_school_year" between 2000 and 2100)
);
--> statement-breakpoint
CREATE INDEX "curriculum_requisites_requisite_id_index" ON "curriculum_requisites" ("requisite_id");--> statement-breakpoint
CREATE INDEX "curriculum_subjects_subject_id_index" ON "curriculum_subjects" ("subject_id");--> statement-breakpoint
ALTER TABLE "curriculum_requisites" ADD CONSTRAINT "curriculum_requisites_TFQRKir4UALN_fkey" FOREIGN KEY ("curriculum_subject_id") REFERENCES "curriculum_subjects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "curriculum_requisites" ADD CONSTRAINT "curriculum_requisites_requisite_id_curriculum_subjects_id_fkey" FOREIGN KEY ("requisite_id") REFERENCES "curriculum_subjects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "curriculum_subjects" ADD CONSTRAINT "curriculum_subjects_curriculum_id_curricula_id_fkey" FOREIGN KEY ("curriculum_id") REFERENCES "curricula"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "curriculum_subjects" ADD CONSTRAINT "curriculum_subjects_subject_id_subjects_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subjects"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "curricula" ADD CONSTRAINT "curricula_course_id_courses_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "curricula" ADD CONSTRAINT "curricula_proposed_by_users_id_fkey" FOREIGN KEY ("proposed_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "curricula" ADD CONSTRAINT "curricula_published_by_users_id_fkey" FOREIGN KEY ("published_by") REFERENCES "users"("id") ON DELETE SET NULL;