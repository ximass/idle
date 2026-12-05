ALTER TYPE "game"."economy_operation_kind" ADD VALUE 'quest-claim';--> statement-breakpoint
CREATE TABLE "game"."account_quest_claims" (
	"account_id" uuid NOT NULL,
	"quest_id" text NOT NULL,
	"catalog_version" text NOT NULL,
	"operation_id" uuid NOT NULL,
	"claimed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_quest_claims_account_id_quest_id_pk" PRIMARY KEY("account_id","quest_id"),
	CONSTRAINT "account_quest_claims_operation_id_unique" UNIQUE("operation_id")
);
--> statement-breakpoint
ALTER TABLE "game"."account_quest_claims" ADD CONSTRAINT "account_quest_claims_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."account_quest_claims" ADD CONSTRAINT "account_quest_claims_operation_id_economy_operations_id_fk" FOREIGN KEY ("operation_id") REFERENCES "game"."economy_operations"("id") ON DELETE no action ON UPDATE no action;