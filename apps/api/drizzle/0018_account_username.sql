ALTER TABLE "game"."accounts" ADD COLUMN "username" varchar(16) NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_username_lower_unique" ON "game"."accounts" USING btree (lower("username"));--> statement-breakpoint
ALTER TABLE "game"."accounts" ADD CONSTRAINT "accounts_username_format_check" CHECK ("game"."accounts"."username" ~ '^[A-Za-z0-9_]{3,16}$');