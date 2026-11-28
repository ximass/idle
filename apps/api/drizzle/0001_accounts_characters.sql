CREATE TYPE "game"."build_mode" AS ENUM('pve', 'pvp');--> statement-breakpoint
CREATE TABLE "game"."account_sessions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"account_id" uuid NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "account_sessions_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "account_sessions_expires_after_creation" CHECK ("game"."account_sessions"."expires_at" > "game"."account_sessions"."created_at")
);
--> statement-breakpoint
CREATE TABLE "game"."accounts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"email" varchar(254) NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "game"."character_builds" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"character_id" uuid NOT NULL,
	"mode" "game"."build_mode" NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "character_builds_character_mode_uq" UNIQUE("character_id","mode"),
	CONSTRAINT "character_builds_revision_nonnegative" CHECK ("game"."character_builds"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "game"."characters" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"account_id" uuid NOT NULL,
	"class_id" text NOT NULL,
	"slot" integer NOT NULL,
	"name" varchar(32) NOT NULL,
	"level" integer DEFAULT 1 NOT NULL,
	"experience" bigint DEFAULT 0 NOT NULL,
	"allocated_strength" bigint DEFAULT 0 NOT NULL,
	"allocated_intelligence" bigint DEFAULT 0 NOT NULL,
	"allocated_vitality" bigint DEFAULT 0 NOT NULL,
	"allocated_agility" bigint DEFAULT 0 NOT NULL,
	"allocated_spirit" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "characters_slot_range" CHECK ("game"."characters"."slot" between 1 and 3),
	CONSTRAINT "characters_progression" CHECK ("game"."characters"."level" >= 1 and "game"."characters"."experience" >= 0),
	CONSTRAINT "characters_allocated_nonnegative" CHECK (
    least("game"."characters"."allocated_strength", "game"."characters"."allocated_intelligence", "game"."characters"."allocated_vitality", "game"."characters"."allocated_agility", "game"."characters"."allocated_spirit") >= 0
  ),
	CONSTRAINT "characters_free_points_budget" CHECK (
    "game"."characters"."allocated_strength" + "game"."characters"."allocated_intelligence" + "game"."characters"."allocated_vitality" + "game"."characters"."allocated_agility" + "game"."characters"."allocated_spirit"
      <= 2 * ("game"."characters"."level"::bigint - 1)
  )
);
--> statement-breakpoint
ALTER TABLE "game"."account_sessions" ADD CONSTRAINT "account_sessions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."character_builds" ADD CONSTRAINT "character_builds_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "game"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."characters" ADD CONSTRAINT "characters_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_sessions_account_id_idx" ON "game"."account_sessions" USING btree ("account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "characters_active_account_slot_uq" ON "game"."characters" USING btree ("account_id","slot") WHERE "game"."characters"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "characters_active_account_class_uq" ON "game"."characters" USING btree ("account_id","class_id") WHERE "game"."characters"."deleted_at" is null;