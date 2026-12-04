CREATE TYPE "game"."profession_id" AS ENUM('mining', 'woodcutting', 'herbalism', 'blacksmithing', 'carpentry', 'tailoring', 'jewelcrafting', 'alchemy');--> statement-breakpoint
ALTER TYPE "game"."activity_end_reason" ADD VALUE 'completed';--> statement-breakpoint
CREATE TABLE "game"."account_recipes" (
	"account_id" uuid NOT NULL,
	"recipe_id" text NOT NULL,
	"source" text NOT NULL,
	"character_id" uuid,
	"content_version" text NOT NULL,
	"learned_at" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "account_recipes_account_id_recipe_id_pk" PRIMARY KEY("account_id","recipe_id"),
	CONSTRAINT "account_recipes_source" CHECK ("game"."account_recipes"."source" in ('level'))
);
--> statement-breakpoint
CREATE TABLE "game"."activity_gold_reservations" (
	"activity_id" uuid PRIMARY KEY NOT NULL,
	"reserved" bigint NOT NULL,
	"remaining" bigint NOT NULL,
	CONSTRAINT "activity_gold_reservations_range" CHECK ("game"."activity_gold_reservations"."reserved" > 0 and "game"."activity_gold_reservations"."remaining" between 0 and "game"."activity_gold_reservations"."reserved")
);
--> statement-breakpoint
CREATE TABLE "game"."character_professions" (
	"character_id" uuid NOT NULL,
	"profession_id" "game"."profession_id" NOT NULL,
	"experience" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "character_professions_character_id_profession_id_pk" PRIMARY KEY("character_id","profession_id"),
	CONSTRAINT "character_professions_experience" CHECK ("game"."character_professions"."experience" >= 0)
);
--> statement-breakpoint
ALTER TABLE "game"."account_recipes" ADD CONSTRAINT "account_recipes_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."account_recipes" ADD CONSTRAINT "account_recipes_character_owner_fk" FOREIGN KEY ("account_id","character_id") REFERENCES "game"."characters"("account_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."activity_gold_reservations" ADD CONSTRAINT "activity_gold_reservations_activity_id_activities_id_fk" FOREIGN KEY ("activity_id") REFERENCES "game"."activities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."character_professions" ADD CONSTRAINT "character_professions_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "game"."characters"("id") ON DELETE no action ON UPDATE no action;