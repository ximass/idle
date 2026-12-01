CREATE TYPE "game"."arena_ranked_match_status" AS ENUM('pending', 'completed', 'failed');--> statement-breakpoint
CREATE TABLE "game"."arena_ranked_accounts" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"rating" integer NOT NULL,
	"peak_rating" integer NOT NULL,
	"wins" integer DEFAULT 0 NOT NULL,
	"losses" integer DEFAULT 0 NOT NULL,
	"draws" integer DEFAULT 0 NOT NULL,
	"remaining_attempts" integer NOT NULL,
	"next_attempt_at" timestamp (3) with time zone,
	CONSTRAINT "arena_ranked_accounts_rating" CHECK ("game"."arena_ranked_accounts"."rating" >= 0 and "game"."arena_ranked_accounts"."peak_rating" >= "game"."arena_ranked_accounts"."rating"),
	CONSTRAINT "arena_ranked_accounts_record" CHECK ("game"."arena_ranked_accounts"."wins" >= 0 and "game"."arena_ranked_accounts"."losses" >= 0 and "game"."arena_ranked_accounts"."draws" >= 0),
	CONSTRAINT "arena_ranked_accounts_attempts" CHECK ("game"."arena_ranked_accounts"."remaining_attempts" between 0 and 12
    and (("game"."arena_ranked_accounts"."next_attempt_at" is null) = ("game"."arena_ranked_accounts"."remaining_attempts" = 12)))
);
--> statement-breakpoint
CREATE TABLE "game"."arena_ranked_matches" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"challenger_id" uuid NOT NULL,
	"defender_id" uuid NOT NULL,
	"operation_key" uuid NOT NULL,
	"status" "game"."arena_ranked_match_status" DEFAULT 'pending' NOT NULL,
	"rules_version" text NOT NULL,
	"engine_version" text NOT NULL,
	"content_version" text NOT NULL,
	"schema_version" integer NOT NULL,
	"input" jsonb NOT NULL,
	"equipment_appearance" jsonb NOT NULL,
	"challenger_rating" integer NOT NULL,
	"defender_rating" integer NOT NULL,
	"rating_delta" integer,
	"outcome" "game"."arena_match_outcome",
	"duration_ms" integer,
	"created_at" timestamp (3) with time zone NOT NULL,
	"settled_at" timestamp (3) with time zone,
	CONSTRAINT "arena_ranked_matches_challenger_key_uq" UNIQUE("challenger_id","operation_key"),
	CONSTRAINT "arena_ranked_matches_distinct" CHECK ("game"."arena_ranked_matches"."challenger_id" <> "game"."arena_ranked_matches"."defender_id"),
	CONSTRAINT "arena_ranked_matches_state" CHECK (
    (("game"."arena_ranked_matches"."status" = 'pending') = ("game"."arena_ranked_matches"."settled_at" is null))
    and ("game"."arena_ranked_matches"."settled_at" is null or "game"."arena_ranked_matches"."settled_at" >= "game"."arena_ranked_matches"."created_at")
    and (("game"."arena_ranked_matches"."status" = 'completed') = ("game"."arena_ranked_matches"."outcome" is not null))
    and (("game"."arena_ranked_matches"."status" = 'completed') = ("game"."arena_ranked_matches"."rating_delta" is not null))
    and (("game"."arena_ranked_matches"."status" = 'completed') = ("game"."arena_ranked_matches"."duration_ms" is not null))
    and ("game"."arena_ranked_matches"."duration_ms" is null or "game"."arena_ranked_matches"."duration_ms" >= 0)
    and "game"."arena_ranked_matches"."challenger_rating" >= 0 and "game"."arena_ranked_matches"."defender_rating" >= 0)
);
--> statement-breakpoint
CREATE TABLE "game"."arena_ranked_reservations" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"match_id" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "game"."arena_ranked_accounts" ADD CONSTRAINT "arena_ranked_accounts_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."arena_ranked_matches" ADD CONSTRAINT "arena_ranked_matches_challenger_id_accounts_id_fk" FOREIGN KEY ("challenger_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."arena_ranked_matches" ADD CONSTRAINT "arena_ranked_matches_defender_id_accounts_id_fk" FOREIGN KEY ("defender_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."arena_ranked_reservations" ADD CONSTRAINT "arena_ranked_reservations_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."arena_ranked_reservations" ADD CONSTRAINT "arena_ranked_reservations_match_id_arena_ranked_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "game"."arena_ranked_matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "arena_ranked_accounts_rating_idx" ON "game"."arena_ranked_accounts" USING btree ("rating");--> statement-breakpoint
CREATE INDEX "arena_ranked_matches_challenger_time_idx" ON "game"."arena_ranked_matches" USING btree ("challenger_id","created_at");--> statement-breakpoint
CREATE INDEX "arena_ranked_matches_defender_time_idx" ON "game"."arena_ranked_matches" USING btree ("defender_id","created_at");--> statement-breakpoint
CREATE INDEX "arena_ranked_matches_pair_time_idx" ON "game"."arena_ranked_matches" USING btree ("challenger_id","defender_id","created_at");--> statement-breakpoint
CREATE INDEX "arena_ranked_matches_pending_idx" ON "game"."arena_ranked_matches" USING btree ("created_at") WHERE "game"."arena_ranked_matches"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "arena_ranked_reservations_match_idx" ON "game"."arena_ranked_reservations" USING btree ("match_id");