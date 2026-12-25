CREATE TABLE "krikbuzz"."commentary" (
	"outcome" text PRIMARY KEY NOT NULL,
	"line" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "krikbuzz"."deliveries" (
	"match_id" text NOT NULL,
	"cycle" integer NOT NULL,
	"innings" smallint NOT NULL,
	"seq" integer NOT NULL,
	"time" bigint NOT NULL,
	"over" smallint NOT NULL,
	"outcome" text NOT NULL,
	"striker" smallint NOT NULL,
	"partner" smallint NOT NULL,
	"runs" smallint NOT NULL,
	"wickets" smallint NOT NULL,
	"legal_balls" smallint NOT NULL,
	"target" smallint,
	CONSTRAINT "deliveries_match_id_seq_pk" PRIMARY KEY("match_id","seq")
);
--> statement-breakpoint
CREATE TABLE "krikbuzz"."messages" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"match_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"text" text NOT NULL,
	"time" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "krikbuzz"."predictions" (
	"match_id" text NOT NULL,
	"cycle" integer NOT NULL,
	"innings" smallint NOT NULL,
	"over" smallint NOT NULL,
	"user_id" uuid NOT NULL,
	"bucket" text NOT NULL,
	"points" smallint,
	CONSTRAINT "predictions_match_id_cycle_innings_over_user_id_pk" PRIMARY KEY("match_id","cycle","innings","over","user_id")
);
--> statement-breakpoint
CREATE TABLE "krikbuzz"."summaries" (
	"match_id" text NOT NULL,
	"cycle" integer NOT NULL,
	"innings" smallint NOT NULL,
	"highlights" text[] NOT NULL,
	CONSTRAINT "summaries_match_id_cycle_innings_pk" PRIMARY KEY("match_id","cycle","innings")
);
--> statement-breakpoint
ALTER TABLE "krikbuzz"."messages" ADD CONSTRAINT "messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "krikbuzz"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "krikbuzz"."predictions" ADD CONSTRAINT "predictions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "krikbuzz"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chat_recent" ON "krikbuzz"."messages" USING btree ("match_id","id");