ALTER TYPE "game"."economy_operation_kind" ADD VALUE 'character-reset';--> statement-breakpoint
ALTER TABLE "game"."characters" ADD COLUMN "reset_revision" integer DEFAULT 0 NOT NULL;