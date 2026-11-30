ALTER TYPE "game"."activity_end_reason" ADD VALUE 'time-limit';--> statement-breakpoint
ALTER TYPE "game"."activity_end_reason" ADD VALUE 'defeat-limit';--> statement-breakpoint
ALTER TABLE "game"."activity_participants" DROP CONSTRAINT "activity_participants_pkey";--> statement-breakpoint
ALTER TABLE "game"."activity_participants" ADD CONSTRAINT "activity_participants_activity_id_character_id_pk" PRIMARY KEY("activity_id","character_id");--> statement-breakpoint
ALTER TABLE "game"."activity_participants" ADD COLUMN "position" text DEFAULT 'front' NOT NULL;--> statement-breakpoint
ALTER TABLE "game"."activity_participants" ADD CONSTRAINT "activity_participants_position_uq" UNIQUE("activity_id","position");--> statement-breakpoint
ALTER TABLE "game"."activity_participants" ADD CONSTRAINT "activity_participants_position" CHECK ("game"."activity_participants"."position" in ('front', 'middle', 'rear'));
