CREATE TABLE "game"."character_skills" (
	"character_id" uuid NOT NULL,
	"skill_id" text NOT NULL,
	"rank" integer NOT NULL,
	CONSTRAINT "character_skills_character_id_skill_id_pk" PRIMARY KEY("character_id","skill_id"),
	CONSTRAINT "character_skills_rank_range" CHECK ("game"."character_skills"."rank" between 1 and 5)
);
--> statement-breakpoint
ALTER TABLE "game"."character_builds" ADD COLUMN "skill_loadout" jsonb DEFAULT '{"actions":[],"passives":[]}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "game"."character_skills" ADD CONSTRAINT "character_skills_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "game"."characters"("id") ON DELETE no action ON UPDATE no action;