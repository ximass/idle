CREATE TYPE "game"."arena_match_outcome" AS ENUM('victory', 'defeat', 'draw');--> statement-breakpoint
CREATE TABLE "game"."arena_configurations" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"front_character_id" uuid NOT NULL,
	"middle_character_id" uuid NOT NULL,
	"rear_character_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "arena_configurations_distinct" CHECK ("game"."arena_configurations"."front_character_id" <> "game"."arena_configurations"."middle_character_id"
    and "game"."arena_configurations"."front_character_id" <> "game"."arena_configurations"."rear_character_id" and "game"."arena_configurations"."middle_character_id" <> "game"."arena_configurations"."rear_character_id"),
	CONSTRAINT "arena_configurations_revision_positive" CHECK ("game"."arena_configurations"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "game"."arena_training_matches" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"account_id" uuid NOT NULL,
	"operation_key" uuid NOT NULL,
	"rules_version" text NOT NULL,
	"engine_version" text NOT NULL,
	"content_version" text NOT NULL,
	"schema_version" integer NOT NULL,
	"opponent" jsonb NOT NULL,
	"input" jsonb NOT NULL,
	"equipment_appearance" jsonb NOT NULL,
	"outcome" "game"."arena_match_outcome" NOT NULL,
	"duration_ms" integer NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "arena_training_matches_account_key_uq" UNIQUE("account_id","operation_key"),
	CONSTRAINT "arena_training_matches_duration" CHECK ("game"."arena_training_matches"."duration_ms" >= 0)
);
--> statement-breakpoint
ALTER TABLE "game"."arena_configurations" ADD CONSTRAINT "arena_configurations_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."arena_configurations" ADD CONSTRAINT "arena_configurations_front_owner_fk" FOREIGN KEY ("account_id","front_character_id") REFERENCES "game"."characters"("account_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."arena_configurations" ADD CONSTRAINT "arena_configurations_middle_owner_fk" FOREIGN KEY ("account_id","middle_character_id") REFERENCES "game"."characters"("account_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."arena_configurations" ADD CONSTRAINT "arena_configurations_rear_owner_fk" FOREIGN KEY ("account_id","rear_character_id") REFERENCES "game"."characters"("account_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."arena_training_matches" ADD CONSTRAINT "arena_training_matches_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "arena_training_matches_account_created_idx" ON "game"."arena_training_matches" USING btree ("account_id","created_at");