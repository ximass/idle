ALTER TYPE "game"."economy_operation_kind" ADD VALUE 'activity-start';--> statement-breakpoint
CREATE TABLE "game"."activities" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"account_id" uuid NOT NULL,
	"runner_id" text NOT NULL,
	"engine_version" text NOT NULL,
	"content_version" text NOT NULL,
	"schema_version" integer NOT NULL,
	"seed" text NOT NULL,
	"started_at" timestamp (3) with time zone NOT NULL,
	"expires_at" timestamp (3) with time zone NOT NULL,
	"stop_ms" integer,
	"processed_ms" integer DEFAULT 0 NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"checkpoint" jsonb NOT NULL,
	"finished_at" timestamp (3) with time zone,
	CONSTRAINT "activities_account_id_uq" UNIQUE("account_id","id"),
	CONSTRAINT "activities_fixed_duration" CHECK ("game"."activities"."expires_at" - "game"."activities"."started_at" = interval '12 hours'),
	CONSTRAINT "activities_cursor_range" CHECK ("game"."activities"."processed_ms" between 0 and 43200000
    and ("game"."activities"."stop_ms" is null or "game"."activities"."stop_ms" between "game"."activities"."processed_ms" and 43200000)),
	CONSTRAINT "activities_closed_at_cutoff" CHECK ("game"."activities"."finished_at" is null or "game"."activities"."processed_ms" = coalesce("game"."activities"."stop_ms", 43200000)),
	CONSTRAINT "activities_valid_versions" CHECK ("game"."activities"."revision" >= 0 and "game"."activities"."schema_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "game"."activity_participants" (
	"activity_id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"released_at" timestamp (3) with time zone
);
--> statement-breakpoint
CREATE TABLE "game"."activity_settlements" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"activity_id" uuid NOT NULL,
	"from_ms" integer NOT NULL,
	"to_ms" integer NOT NULL,
	"closing" boolean NOT NULL,
	"summary" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_settlements_period_start_uq" UNIQUE("activity_id","from_ms"),
	CONSTRAINT "activity_settlements_interval" CHECK ("game"."activity_settlements"."from_ms" between 0 and "game"."activity_settlements"."to_ms"
    and "game"."activity_settlements"."to_ms" <= 43200000 and ("game"."activity_settlements"."closing" or "game"."activity_settlements"."from_ms" < "game"."activity_settlements"."to_ms"))
);
--> statement-breakpoint
CREATE TABLE "game"."character_resources" (
	"character_id" uuid PRIMARY KEY NOT NULL,
	"hp" bigint NOT NULL,
	"mp" bigint NOT NULL,
	CONSTRAINT "character_resources_safe_range" CHECK (least("game"."character_resources"."hp", "game"."character_resources"."mp") >= 0
    and greatest("game"."character_resources"."hp", "game"."character_resources"."mp") <= 9007199254740991)
);
--> statement-breakpoint
CREATE TABLE "game"."inventory_reservations" (
	"activity_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"remaining" bigint NOT NULL,
	CONSTRAINT "inventory_reservations_activity_id_item_id_pk" PRIMARY KEY("activity_id","item_id"),
	CONSTRAINT "inventory_reservations_nonnegative" CHECK ("game"."inventory_reservations"."remaining" >= 0)
);
--> statement-breakpoint
ALTER TABLE "game"."activities" ADD CONSTRAINT "activities_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."activity_participants" ADD CONSTRAINT "activity_participants_activity_owner_fk" FOREIGN KEY ("account_id","activity_id") REFERENCES "game"."activities"("account_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."activity_participants" ADD CONSTRAINT "activity_participants_character_owner_fk" FOREIGN KEY ("account_id","character_id") REFERENCES "game"."characters"("account_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."activity_settlements" ADD CONSTRAINT "activity_settlements_activity_id_activities_id_fk" FOREIGN KEY ("activity_id") REFERENCES "game"."activities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."character_resources" ADD CONSTRAINT "character_resources_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "game"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."inventory_reservations" ADD CONSTRAINT "inventory_reservations_activity_id_activities_id_fk" FOREIGN KEY ("activity_id") REFERENCES "game"."activities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "activity_participants_active_character_uq" ON "game"."activity_participants" USING btree ("character_id") WHERE "game"."activity_participants"."released_at" is null;