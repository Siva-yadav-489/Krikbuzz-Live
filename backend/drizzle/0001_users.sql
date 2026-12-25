CREATE TYPE "krikbuzz"."user_role" AS ENUM('fan', 'admin');--> statement-breakpoint
CREATE TABLE "krikbuzz"."users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" "krikbuzz"."user_role" DEFAULT 'fan' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_unique" ON "krikbuzz"."users" USING btree (lower("email"));