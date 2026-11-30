CREATE TABLE "applicants" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL UNIQUE,
	"first_name" text NOT NULL,
	"middle_name" text,
	"last_name" text NOT NULL,
	"suffix" text,
	"gender" text NOT NULL,
	"birth_date" date NOT NULL,
	"civil_status" text NOT NULL,
	"email" text NOT NULL UNIQUE,
	"contact_number" text NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "applicants_gender_check" CHECK ("gender" in ('male', 'female', 'prefer-not-to-say')),
	CONSTRAINT "applicants_civil_status_check" CHECK ("civil_status" in ('single', 'married', 'widowed', 'separated', 'annulled', 'divorced'))
);
--> statement-breakpoint
CREATE TABLE "application_documents" (
	"id" text PRIMARY KEY,
	"application_id" text NOT NULL,
	"type" text NOT NULL,
	"original_name" text NOT NULL,
	"path" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"status" text NOT NULL,
	"verified_at" timestamp(3) with time zone,
	"remarks" text,
	"uploaded_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "application_documents_type_check" CHECK ("type" in ('identification', 'transcript', 'photo', 'other')),
	CONSTRAINT "application_documents_status_check" CHECK ("status" in ('pending', 'verified', 'rejected'))
);
--> statement-breakpoint
CREATE TABLE "applications" (
	"id" text PRIMARY KEY,
	"applicant_id" text NOT NULL,
	"intake_school_year" integer NOT NULL,
	"status" text NOT NULL,
	"last_completed_step" integer DEFAULT 0 NOT NULL,
	"submitted_at" timestamp(3) with time zone,
	"consent" boolean NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "applications_applicant_id_intake_school_year_unique" UNIQUE("applicant_id","intake_school_year"),
	CONSTRAINT "applications_status_check" CHECK ("status" in ('draft', 'submitted', 'under-review', 'admitted', 'waitlisted', 'rejected'))
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"event" text NOT NULL,
	"description" text NOT NULL,
	"subject_type" text NOT NULL,
	"subject_id" text NOT NULL,
	"causer_id" text,
	"changes" jsonb NOT NULL,
	"properties" jsonb,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_tokens" (
	"id" text PRIMARY KEY,
	"purpose" text NOT NULL,
	"user_id" text NOT NULL,
	"email" text NOT NULL,
	"fingerprint" text,
	"created_at" timestamp(3) with time zone NOT NULL,
	"expires_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "email_tokens_purpose_check" CHECK ("purpose" in ('password-reset', 'email-verification'))
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"created_at" timestamp(3) with time zone NOT NULL,
	"expires_at" timestamp(3) with time zone NOT NULL,
	"last_active_at" timestamp(3) with time zone NOT NULL,
	"mfa" text,
	"metadata" jsonb,
	CONSTRAINT "sessions_mfa_check" CHECK ("mfa" in ('pending', 'verified'))
);
--> statement-breakpoint
CREATE TABLE "courses" (
	"id" text PRIMARY KEY,
	"department_id" text NOT NULL,
	"code" text NOT NULL UNIQUE,
	"name" text NOT NULL,
	"deactivated_at" timestamp(3) with time zone,
	"deleted_at" timestamp(3) with time zone,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "departments" (
	"id" text PRIMARY KEY,
	"code" text NOT NULL UNIQUE,
	"name" text NOT NULL UNIQUE,
	"head_user_id" text UNIQUE,
	"office_location" text,
	"logo_path" text,
	"deactivated_at" timestamp(3) with time zone,
	"deleted_at" timestamp(3) with time zone,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subjects" (
	"id" text PRIMARY KEY,
	"department_id" text,
	"code" text NOT NULL UNIQUE,
	"title" text NOT NULL,
	"lecture_units" numeric(3,1) NOT NULL,
	"laboratory_units" numeric(3,1) NOT NULL,
	"units" numeric(4,1) NOT NULL,
	"counts_toward_load" boolean DEFAULT true NOT NULL,
	"deactivated_at" timestamp(3) with time zone,
	"deleted_at" timestamp(3) with time zone,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "subjects_units_check" CHECK ("lecture_units" between 0 and 99 and "laboratory_units" between 0 and 99 and "units" > 0)
);
--> statement-breakpoint
CREATE TABLE "user_roles" (
	"user_id" text,
	"role" text,
	CONSTRAINT "user_roles_pkey" PRIMARY KEY("user_id","role"),
	CONSTRAINT "user_roles_role_check" CHECK ("role" in ('applicant', 'registrar', 'student', 'teacher', 'admin'))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY,
	"email" text NOT NULL UNIQUE,
	"name" text NOT NULL,
	"password" text,
	"email_verified_at" timestamp(3) with time zone,
	"deactivated_at" timestamp(3) with time zone,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "application_documents_application_id_index" ON "application_documents" ("application_id");--> statement-breakpoint
CREATE INDEX "audit_log_subject_index" ON "audit_log" ("subject_type","subject_id");--> statement-breakpoint
CREATE INDEX "audit_log_causer_id_index" ON "audit_log" ("causer_id");--> statement-breakpoint
CREATE INDEX "audit_log_created_at_index" ON "audit_log" ("created_at");--> statement-breakpoint
CREATE INDEX "audit_log_application_id_index" ON "audit_log" (("properties" ->> 'applicationId'));--> statement-breakpoint
CREATE INDEX "email_tokens_user_id_purpose_index" ON "email_tokens" ("user_id","purpose");--> statement-breakpoint
CREATE INDEX "email_tokens_expires_at_index" ON "email_tokens" ("expires_at");--> statement-breakpoint
CREATE INDEX "sessions_user_id_index" ON "sessions" ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_at_index" ON "sessions" ("expires_at");--> statement-breakpoint
CREATE INDEX "courses_department_id_index" ON "courses" ("department_id");--> statement-breakpoint
CREATE INDEX "subjects_department_id_index" ON "subjects" ("department_id");--> statement-breakpoint
ALTER TABLE "applicants" ADD CONSTRAINT "applicants_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "application_documents" ADD CONSTRAINT "application_documents_application_id_applications_id_fkey" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_applicant_id_applicants_id_fkey" FOREIGN KEY ("applicant_id") REFERENCES "applicants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_department_id_departments_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "departments" ADD CONSTRAINT "departments_head_user_id_users_id_fkey" FOREIGN KEY ("head_user_id") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_department_id_departments_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;