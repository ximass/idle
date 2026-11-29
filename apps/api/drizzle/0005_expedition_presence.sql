CREATE TYPE "game"."activity_end_reason" AS ENUM('death', 'supplies', 'offline-limit', 'stopped');--> statement-breakpoint
CREATE TABLE "game"."account_presence" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"account_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"valid_until" timestamp (3) with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "game"."activities" DROP CONSTRAINT "activities_fixed_duration";--> statement-breakpoint
ALTER TABLE "game"."activities" DROP CONSTRAINT "activities_cursor_range";--> statement-breakpoint
ALTER TABLE "game"."activities" DROP CONSTRAINT "activities_closed_at_cutoff";--> statement-breakpoint
ALTER TABLE "game"."activity_settlements" DROP CONSTRAINT "activity_settlements_interval";--> statement-breakpoint
ALTER TABLE "game"."activities" ALTER COLUMN "expires_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "game"."activities" ALTER COLUMN "stop_ms" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "game"."activities" ALTER COLUMN "processed_ms" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "game"."activity_settlements" ALTER COLUMN "from_ms" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "game"."activity_settlements" ALTER COLUMN "to_ms" SET DATA TYPE bigint;--> statement-breakpoint
ALTER TABLE "game"."accounts" ADD COLUMN "last_presence_end_at" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "game"."activities" ADD COLUMN "continuous" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "game"."activities" ADD COLUMN "end_reason" "game"."activity_end_reason";--> statement-breakpoint
ALTER TABLE "game"."account_presence" ADD CONSTRAINT "account_presence_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."account_presence" ADD CONSTRAINT "account_presence_session_id_account_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "game"."account_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_presence_account_id_idx" ON "game"."account_presence" USING btree ("account_id");--> statement-breakpoint
ALTER TABLE "game"."activities" ADD CONSTRAINT "activities_end_reason" CHECK ("game"."activities"."end_reason" is null or "game"."activities"."finished_at" is not null);--> statement-breakpoint
ALTER TABLE "game"."activities" ADD CONSTRAINT "activities_fixed_duration" CHECK (
    ("game"."activities"."continuous" and ("game"."activities"."expires_at" is null or "game"."activities"."expires_at" - "game"."activities"."started_at" >= interval '12 hours'))
    or (not "game"."activities"."continuous" and "game"."activities"."expires_at" is not null and "game"."activities"."expires_at" - "game"."activities"."started_at" = interval '12 hours'));--> statement-breakpoint
ALTER TABLE "game"."activities" ADD CONSTRAINT "activities_cursor_range" CHECK ("game"."activities"."processed_ms" between 0 and 9007199254740991
    and ("game"."activities"."stop_ms" is null or "game"."activities"."stop_ms" between "game"."activities"."processed_ms" and 9007199254740991)
    and ("game"."activities"."expires_at" is null or coalesce("game"."activities"."stop_ms", "game"."activities"."processed_ms") <= extract(epoch from ("game"."activities"."expires_at" - "game"."activities"."started_at")) * 1000));--> statement-breakpoint
ALTER TABLE "game"."activities" ADD CONSTRAINT "activities_closed_at_cutoff" CHECK ("game"."activities"."finished_at" is null or
    "game"."activities"."processed_ms" = coalesce("game"."activities"."stop_ms", extract(epoch from ("game"."activities"."expires_at" - "game"."activities"."started_at")) * 1000, -1));--> statement-breakpoint
ALTER TABLE "game"."activity_settlements" ADD CONSTRAINT "activity_settlements_interval" CHECK ("game"."activity_settlements"."from_ms" between 0 and "game"."activity_settlements"."to_ms"
    and "game"."activity_settlements"."to_ms" <= 9007199254740991 and ("game"."activity_settlements"."closing" or "game"."activity_settlements"."from_ms" < "game"."activity_settlements"."to_ms"));