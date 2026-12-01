CREATE TYPE "term_kind" AS ENUM('first', 'second', 'midyear');--> statement-breakpoint
ALTER TYPE "audit_subject_type" ADD VALUE 'term';--> statement-breakpoint
CREATE TABLE "terms" (
	"id" text PRIMARY KEY,
	"school_year" integer NOT NULL,
	"term" "term_kind" NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"default_unit_limit" integer,
	"is_current" boolean DEFAULT false NOT NULL,
	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp(3) with time zone NOT NULL,
	CONSTRAINT "terms_school_year_term_key" UNIQUE("school_year","term"),
	CONSTRAINT "terms_school_year_check" CHECK ("school_year" between 2000 and 2100),
	CONSTRAINT "terms_dates_check" CHECK ("ends_on" > "starts_on"),
	CONSTRAINT "terms_default_unit_limit_check" CHECK ("default_unit_limit" between 1 and 24)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "terms_is_current_key" ON "terms" ("is_current") WHERE "is_current";