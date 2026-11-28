CREATE TYPE "game"."economy_operation_kind" AS ENUM('assets', 'equip', 'character-delete');--> statement-breakpoint
CREATE TYPE "game"."equipment_slot" AS ENUM('main-hand', 'off-hand', 'head', 'chest', 'legs', 'feet', 'neck', 'ring');--> statement-breakpoint
CREATE TYPE "game"."inventory_movement_kind" AS ENUM('stack', 'grant', 'equip', 'unequip');--> statement-breakpoint
CREATE TABLE "game"."account_wallets" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"gold_balance" bigint NOT NULL,
	CONSTRAINT "account_wallets_balance_nonnegative" CHECK ("game"."account_wallets"."gold_balance" >= 0)
);
--> statement-breakpoint
CREATE TABLE "game"."character_equipment" (
	"account_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"slot" "game"."equipment_slot" NOT NULL,
	"equipment_id" uuid NOT NULL,
	CONSTRAINT "character_equipment_character_id_slot_pk" PRIMARY KEY("character_id","slot"),
	CONSTRAINT "character_equipment_equipment_id_unique" UNIQUE("equipment_id")
);
--> statement-breakpoint
CREATE TABLE "game"."economy_operations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"account_id" uuid NOT NULL,
	"kind" "game"."economy_operation_kind" NOT NULL,
	"operation_key" uuid NOT NULL,
	"fingerprint" varchar(64) NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "economy_operations_account_kind_key_uq" UNIQUE("account_id","kind","operation_key")
);
--> statement-breakpoint
CREATE TABLE "game"."equipment_instances" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"account_id" uuid NOT NULL,
	"definition_id" text NOT NULL,
	"definition_version" text NOT NULL,
	CONSTRAINT "equipment_instances_account_id_uq" UNIQUE("account_id","id")
);
--> statement-breakpoint
CREATE TABLE "game"."inventory_movements" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"operation_id" uuid NOT NULL,
	"kind" "game"."inventory_movement_kind" NOT NULL,
	"item_id" text,
	"quantity" bigint,
	"quantity_after" bigint,
	"equipment_id" uuid,
	"character_id" uuid,
	"slot" "game"."equipment_slot",
	CONSTRAINT "inventory_movements_valid_fields" CHECK (case "game"."inventory_movements"."kind"
    when 'stack' then "game"."inventory_movements"."item_id" is not null and "game"."inventory_movements"."quantity" is not null and "game"."inventory_movements"."quantity" <> 0
      and "game"."inventory_movements"."quantity_after" is not null and "game"."inventory_movements"."quantity_after" >= 0
      and "game"."inventory_movements"."equipment_id" is null and "game"."inventory_movements"."character_id" is null and "game"."inventory_movements"."slot" is null
    when 'grant' then "game"."inventory_movements"."item_id" is null and "game"."inventory_movements"."quantity" is null and "game"."inventory_movements"."quantity_after" is null
      and "game"."inventory_movements"."equipment_id" is not null and "game"."inventory_movements"."character_id" is null and "game"."inventory_movements"."slot" is null
    else "game"."inventory_movements"."item_id" is null and "game"."inventory_movements"."quantity" is null and "game"."inventory_movements"."quantity_after" is null
      and "game"."inventory_movements"."equipment_id" is not null and "game"."inventory_movements"."character_id" is not null and "game"."inventory_movements"."slot" is not null
    end)
);
--> statement-breakpoint
CREATE TABLE "game"."inventory_stacks" (
	"account_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"quantity" bigint NOT NULL,
	CONSTRAINT "inventory_stacks_account_id_item_id_pk" PRIMARY KEY("account_id","item_id"),
	CONSTRAINT "inventory_stacks_quantity_nonnegative" CHECK ("game"."inventory_stacks"."quantity" >= 0)
);
--> statement-breakpoint
CREATE TABLE "game"."wallet_transactions" (
	"operation_id" uuid PRIMARY KEY NOT NULL,
	"amount" bigint NOT NULL,
	"balance_after" bigint NOT NULL,
	CONSTRAINT "wallet_transactions_valid_amount" CHECK ("game"."wallet_transactions"."amount" <> 0 and "game"."wallet_transactions"."balance_after" >= 0)
);
--> statement-breakpoint
ALTER TABLE "game"."account_wallets" ADD CONSTRAINT "account_wallets_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."characters" ADD CONSTRAINT "characters_account_id_uq" UNIQUE("account_id","id");--> statement-breakpoint
ALTER TABLE "game"."character_equipment" ADD CONSTRAINT "character_equipment_character_owner_fk" FOREIGN KEY ("account_id","character_id") REFERENCES "game"."characters"("account_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."character_equipment" ADD CONSTRAINT "character_equipment_instance_owner_fk" FOREIGN KEY ("account_id","equipment_id") REFERENCES "game"."equipment_instances"("account_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."economy_operations" ADD CONSTRAINT "economy_operations_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."equipment_instances" ADD CONSTRAINT "equipment_instances_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."inventory_movements" ADD CONSTRAINT "inventory_movements_operation_id_economy_operations_id_fk" FOREIGN KEY ("operation_id") REFERENCES "game"."economy_operations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."inventory_movements" ADD CONSTRAINT "inventory_movements_equipment_id_equipment_instances_id_fk" FOREIGN KEY ("equipment_id") REFERENCES "game"."equipment_instances"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."inventory_movements" ADD CONSTRAINT "inventory_movements_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "game"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."inventory_stacks" ADD CONSTRAINT "inventory_stacks_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."wallet_transactions" ADD CONSTRAINT "wallet_transactions_operation_id_economy_operations_id_fk" FOREIGN KEY ("operation_id") REFERENCES "game"."economy_operations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inventory_movements_operation_idx" ON "game"."inventory_movements" USING btree ("operation_id");
