ALTER TYPE "audit_subject_type" ADD VALUE 'class-announcement' BEFORE 'enrollment';--> statement-breakpoint
CREATE TABLE "class_announcements" (
	"id" text PRIMARY KEY,
	"section_id" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"posted_by" text NOT NULL,
	"published_at" timestamp(3) with time zone,
	"deleted_at" timestamp(3) with time zone,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "class_announcements_section_id_published_at_index" ON "class_announcements" ("section_id","published_at");--> statement-breakpoint
ALTER TABLE "class_announcements" ADD CONSTRAINT "class_announcements_section_id_sections_id_fkey" FOREIGN KEY ("section_id") REFERENCES "sections"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "class_announcements" ADD CONSTRAINT "class_announcements_posted_by_users_id_fkey" FOREIGN KEY ("posted_by") REFERENCES "users"("id") ON DELETE RESTRICT;