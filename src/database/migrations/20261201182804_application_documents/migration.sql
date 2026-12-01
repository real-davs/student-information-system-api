DROP INDEX "application_documents_application_id_index";--> statement-breakpoint
ALTER TABLE "application_documents" ADD COLUMN "verified_by" text;--> statement-breakpoint
ALTER TABLE "application_documents" ADD COLUMN "uploaded_by" text;--> statement-breakpoint
-- Documents before T14 were all uploaded by the application's owner.
UPDATE "application_documents" SET "uploaded_by" = "applicants"."user_id" FROM "applications", "applicants" WHERE "applications"."id" = "application_documents"."application_id" AND "applicants"."id" = "applications"."applicant_id";--> statement-breakpoint
ALTER TABLE "application_documents" ALTER COLUMN "uploaded_by" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "application_documents" ADD COLUMN "deleted_at" timestamp(3) with time zone;--> statement-breakpoint
ALTER TABLE "application_documents" ADD COLUMN "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
-- Each older row was created when its file was uploaded.
UPDATE "application_documents" SET "created_at" = "uploaded_at";--> statement-breakpoint
CREATE INDEX "application_documents_application_id_type_index" ON "application_documents" ("application_id","type");--> statement-breakpoint
ALTER TABLE "application_documents" ADD CONSTRAINT "application_documents_verified_by_users_id_fkey" FOREIGN KEY ("verified_by") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "application_documents" ADD CONSTRAINT "application_documents_uploaded_by_users_id_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT;