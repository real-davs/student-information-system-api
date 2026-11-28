CREATE TABLE "applicants" (
	"id" text PRIMARY KEY,
	"first_name" text NOT NULL,
	"middle_name" text,
	"last_name" text NOT NULL,
	"suffix" text,
	"gender" text NOT NULL,
	"birth_date" text NOT NULL,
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
	"intake_school_year" smallint NOT NULL UNIQUE,
	"status" text NOT NULL,
	"last_completed_step" smallint DEFAULT 0 NOT NULL,
	"submitted_at" timestamp(3) with time zone NOT NULL,
	"consent" boolean NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "applications_status_check" CHECK ("status" in ('draft', 'submitted', 'under-review', 'admitted', 'waitlisted', 'rejected'))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY,
	"email" text NOT NULL UNIQUE,
	"name" text NOT NULL,
	"password" text NOT NULL,
	"email_verified_at" timestamp(3) with time zone,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL
);
