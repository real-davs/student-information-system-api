CREATE TYPE "requirement_review_decision" AS ENUM('approved', 'rejected', 'waived');--> statement-breakpoint
ALTER TYPE "audit_subject_type" ADD VALUE 'student-requirement';--> statement-breakpoint
ALTER TYPE "audit_subject_type" ADD VALUE 'requirement-upload';--> statement-breakpoint
ALTER TYPE "audit_subject_type" ADD VALUE 'requirement-review';--> statement-breakpoint
CREATE SEQUENCE "public"."locks_fencing_token_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "locks" (
	"key" text PRIMARY KEY,
	"owner" text,
	"fencing_token" bigint NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "requirement_reviews" (
	"id" text PRIMARY KEY,
	"student_requirement_id" text NOT NULL,
	"decision" "requirement_review_decision" NOT NULL,
	"remarks" text,
	"reviewed_by" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT clock_timestamp() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "requirement_uploads" (
	"id" text PRIMARY KEY,
	"student_requirement_id" text NOT NULL,
	"original_name" text NOT NULL,
	"path" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"uploaded_by" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT clock_timestamp() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "requirement_reviews_student_requirement_id_created_at_index" ON "requirement_reviews" ("student_requirement_id","created_at");--> statement-breakpoint
CREATE INDEX "requirement_uploads_student_requirement_id_created_at_index" ON "requirement_uploads" ("student_requirement_id","created_at");--> statement-breakpoint
ALTER TABLE "requirement_reviews" ADD CONSTRAINT "requirement_reviews_Gyp8GPdJiTN0_fkey" FOREIGN KEY ("student_requirement_id") REFERENCES "student_requirements"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "requirement_reviews" ADD CONSTRAINT "requirement_reviews_reviewed_by_users_id_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "requirement_uploads" ADD CONSTRAINT "requirement_uploads_WEQ5BS4zwL0V_fkey" FOREIGN KEY ("student_requirement_id") REFERENCES "student_requirements"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "requirement_uploads" ADD CONSTRAINT "requirement_uploads_uploaded_by_users_id_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT;