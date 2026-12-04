-- M4.02 (D-313 a D-319): aprimoramento, reciclagem e NPCs da Capital.
-- A reciclagem e a venda ao Mercador destroem a instância; por isso `inventory_movements.equipment_id` perde a chave
-- estrangeira (o movimento `destroy` precisa sobreviver à linha) e `equipment_destructions` guarda o último estado.
-- `enhancement_attempts.equipment_id` também não tem chave estrangeira: o histórico de tentativas sobrevive à instância.
-- A restrição de `inventory_movements` compara o tipo como texto porque o valor `destroy` nasce nesta mesma transação.
ALTER TYPE "game"."economy_operation_kind" ADD VALUE 'enhance';--> statement-breakpoint
ALTER TYPE "game"."economy_operation_kind" ADD VALUE 'recycle';--> statement-breakpoint
ALTER TYPE "game"."economy_operation_kind" ADD VALUE 'npc-buy';--> statement-breakpoint
ALTER TYPE "game"."economy_operation_kind" ADD VALUE 'npc-sell';--> statement-breakpoint
ALTER TYPE "game"."economy_operation_kind" ADD VALUE 'recipe-purchase';--> statement-breakpoint
ALTER TYPE "game"."inventory_movement_kind" ADD VALUE 'destroy';--> statement-breakpoint
CREATE TABLE "game"."enhancement_attempts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"operation_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"equipment_id" uuid NOT NULL,
	"definition_id" text NOT NULL,
	"rules_version" text NOT NULL,
	"level_before" integer NOT NULL,
	"level_after" integer NOT NULL,
	"success_bps" integer NOT NULL,
	"roll" integer NOT NULL,
	"roll_source" text NOT NULL,
	"success" boolean NOT NULL,
	"gold_spent" bigint NOT NULL,
	"dust_spent" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "enhancement_attempts_operation_id_unique" UNIQUE("operation_id"),
	CONSTRAINT "enhancement_attempts_levels" CHECK ("game"."enhancement_attempts"."level_before" between 0 and 9
    and "game"."enhancement_attempts"."level_after" = "game"."enhancement_attempts"."level_before" + case when "game"."enhancement_attempts"."success" then 1 else 0 end),
	CONSTRAINT "enhancement_attempts_roll" CHECK ("game"."enhancement_attempts"."roll" between 0 and 9999 and "game"."enhancement_attempts"."success_bps" between 1 and 10000
    and "game"."enhancement_attempts"."success" = ("game"."enhancement_attempts"."roll" < "game"."enhancement_attempts"."success_bps")),
	CONSTRAINT "enhancement_attempts_costs" CHECK ("game"."enhancement_attempts"."gold_spent" >= 0 and "game"."enhancement_attempts"."dust_spent" > 0)
);
--> statement-breakpoint
CREATE TABLE "game"."equipment_destructions" (
	"equipment_id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"operation_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"definition_id" text NOT NULL,
	"definition_version" text NOT NULL,
	"rarity" "game"."equipment_rarity" NOT NULL,
	"enhancement_level" integer NOT NULL,
	"enhancement_invested_dust" bigint NOT NULL,
	"dust_returned" bigint DEFAULT 0 NOT NULL,
	"gold_received" bigint DEFAULT 0 NOT NULL,
	"destroyed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "equipment_destructions_reason" CHECK ("game"."equipment_destructions"."reason" in ('recycle', 'npc-sale')),
	CONSTRAINT "equipment_destructions_amounts" CHECK ("game"."equipment_destructions"."dust_returned" >= 0 and "game"."equipment_destructions"."gold_received" >= 0)
);
--> statement-breakpoint
CREATE TABLE "game"."recycling_rules" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"account_id" uuid NOT NULL,
	"operation_key" uuid NOT NULL,
	"name" varchar(40) NOT NULL,
	"max_rarity" "game"."equipment_rarity" NOT NULL,
	"max_minimum_level" integer NOT NULL,
	"slot" "game"."equipment_slot",
	"include_enhanced" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recycling_rules_account_key_uq" UNIQUE("account_id","operation_key"),
	CONSTRAINT "recycling_rules_minimum_level" CHECK ("game"."recycling_rules"."max_minimum_level" >= 1)
);
--> statement-breakpoint
ALTER TABLE "game"."account_recipes" DROP CONSTRAINT "account_recipes_source";--> statement-breakpoint
ALTER TABLE "game"."inventory_movements" DROP CONSTRAINT "inventory_movements_valid_fields";--> statement-breakpoint
ALTER TABLE "game"."inventory_movements" DROP CONSTRAINT "inventory_movements_equipment_id_equipment_instances_id_fk";
--> statement-breakpoint
ALTER TABLE "game"."equipment_instances" ADD COLUMN "enhancement_level" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "game"."equipment_instances" ADD COLUMN "enhancement_invested_dust" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "game"."enhancement_attempts" ADD CONSTRAINT "enhancement_attempts_operation_id_economy_operations_id_fk" FOREIGN KEY ("operation_id") REFERENCES "game"."economy_operations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."enhancement_attempts" ADD CONSTRAINT "enhancement_attempts_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."equipment_destructions" ADD CONSTRAINT "equipment_destructions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."equipment_destructions" ADD CONSTRAINT "equipment_destructions_operation_id_economy_operations_id_fk" FOREIGN KEY ("operation_id") REFERENCES "game"."economy_operations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."recycling_rules" ADD CONSTRAINT "recycling_rules_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "enhancement_attempts_account_equipment_idx" ON "game"."enhancement_attempts" USING btree ("account_id","equipment_id","created_at");--> statement-breakpoint
CREATE INDEX "equipment_destructions_operation_idx" ON "game"."equipment_destructions" USING btree ("operation_id");--> statement-breakpoint
CREATE INDEX "recycling_rules_account_idx" ON "game"."recycling_rules" USING btree ("account_id","id");--> statement-breakpoint
ALTER TABLE "game"."account_recipes" ADD CONSTRAINT "account_recipes_source" CHECK ("game"."account_recipes"."source" in ('level', 'npc'));--> statement-breakpoint
ALTER TABLE "game"."equipment_instances" ADD CONSTRAINT "equipment_instances_enhancement_level_range" CHECK ("game"."equipment_instances"."enhancement_level" between 0 and 10);--> statement-breakpoint
ALTER TABLE "game"."equipment_instances" ADD CONSTRAINT "equipment_instances_enhancement_state" CHECK ("game"."equipment_instances"."enhancement_invested_dust" >= 0
    and ("game"."equipment_instances"."enhancement_level" = 0 and "game"."equipment_instances"."enhancement_invested_dust" = 0
      or "game"."equipment_instances"."enhancement_level" > 0 and "game"."equipment_instances"."enhancement_invested_dust" >= "game"."equipment_instances"."enhancement_level"));--> statement-breakpoint
ALTER TABLE "game"."inventory_movements" ADD CONSTRAINT "inventory_movements_valid_fields" CHECK (case "game"."inventory_movements"."kind"::text
    when 'stack' then "game"."inventory_movements"."item_id" is not null and "game"."inventory_movements"."quantity" is not null and "game"."inventory_movements"."quantity" <> 0
      and "game"."inventory_movements"."quantity_after" is not null and "game"."inventory_movements"."quantity_after" >= 0
      and "game"."inventory_movements"."equipment_id" is null and "game"."inventory_movements"."character_id" is null and "game"."inventory_movements"."slot" is null
    when 'grant' then "game"."inventory_movements"."item_id" is null and "game"."inventory_movements"."quantity" is null and "game"."inventory_movements"."quantity_after" is null
      and "game"."inventory_movements"."equipment_id" is not null and "game"."inventory_movements"."character_id" is null and "game"."inventory_movements"."slot" is null
    when 'destroy' then "game"."inventory_movements"."item_id" is null and "game"."inventory_movements"."quantity" is null and "game"."inventory_movements"."quantity_after" is null
      and "game"."inventory_movements"."equipment_id" is not null and "game"."inventory_movements"."character_id" is null and "game"."inventory_movements"."slot" is null
    else "game"."inventory_movements"."item_id" is null and "game"."inventory_movements"."quantity" is null and "game"."inventory_movements"."quantity_after" is null
      and "game"."inventory_movements"."equipment_id" is not null and "game"."inventory_movements"."character_id" is not null and "game"."inventory_movements"."slot" is not null
    end);