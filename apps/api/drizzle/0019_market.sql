-- M4.03 (D-320 a D-327): mercado a preço fixo. Cria os anúncios, as compras e a custódia de equipamentos.
-- `equipment_instances.account_id` passa a aceitar nulo: a instância anunciada fica em custódia (`custody_listing_id`) e
-- exatamente um dos dois campos é preenchido. A FK composta de `character_equipment` nunca casa com `account_id` nulo.
-- Os novos valores de enum nascem nesta transação e ainda não podem ser usados; por isso as restrições comparam o tipo
-- como texto (`::text`) e os índices parciais só usam os enums novos desta migração.
-- `market_listings.equipment_id` é só referência de auditoria, sem FK: a instância some ao ser reciclada ou vendida ao NPC. O retrato
-- dela (`equipment_*`) é congelado no anúncio ao criá-lo e é a única fonte da projeção pública e dos filtros da busca.
CREATE TYPE "game"."market_listing_kind" AS ENUM('stack', 'equipment');--> statement-breakpoint
CREATE TYPE "game"."market_listing_status" AS ENUM('active', 'sold', 'cancelled', 'reclaimed');--> statement-breakpoint
ALTER TYPE "game"."economy_operation_kind" ADD VALUE 'market-list';--> statement-breakpoint
ALTER TYPE "game"."economy_operation_kind" ADD VALUE 'market-cancel';--> statement-breakpoint
ALTER TYPE "game"."economy_operation_kind" ADD VALUE 'market-buy';--> statement-breakpoint
ALTER TYPE "game"."economy_operation_kind" ADD VALUE 'market-sale';--> statement-breakpoint
ALTER TYPE "game"."inventory_movement_kind" ADD VALUE 'escrow';--> statement-breakpoint
ALTER TYPE "game"."inventory_movement_kind" ADD VALUE 'release';--> statement-breakpoint
ALTER TYPE "game"."inventory_movement_kind" ADD VALUE 'transfer';--> statement-breakpoint
CREATE TABLE "game"."market_listings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"seller_account_id" uuid NOT NULL,
	"kind" "game"."market_listing_kind" NOT NULL,
	"item_id" text,
	"equipment_id" uuid,
	"equipment_definition_id" text,
	"equipment_definition_version" text,
	"equipment_rarity" "game"."equipment_rarity",
	"equipment_enhancement_level" integer,
	"equipment_enhancement_rules_version" text,
	"quantity_listed" bigint NOT NULL,
	"quantity_remaining" bigint NOT NULL,
	"quantity_returned" bigint DEFAULT 0 NOT NULL,
	"unit_price_gold" bigint NOT NULL,
	"fee_bps" integer NOT NULL,
	"rules_version" text NOT NULL,
	"status" "game"."market_listing_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"expires_at" timestamp (3) with time zone NOT NULL,
	"closed_at" timestamp (3) with time zone,
	"open_operation_id" uuid NOT NULL,
	"close_operation_id" uuid,
	CONSTRAINT "market_listings_open_operation_id_unique" UNIQUE("open_operation_id"),
	CONSTRAINT "market_listings_close_operation_id_unique" UNIQUE("close_operation_id"),
	CONSTRAINT "market_listings_kind_fields" CHECK ("game"."market_listings"."kind"::text = 'stack' and "game"."market_listings"."item_id" is not null
      and "game"."market_listings"."equipment_id" is null and "game"."market_listings"."equipment_definition_id" is null
      and "game"."market_listings"."equipment_definition_version" is null and "game"."market_listings"."equipment_rarity" is null
      and "game"."market_listings"."equipment_enhancement_level" is null and "game"."market_listings"."equipment_enhancement_rules_version" is null
    or "game"."market_listings"."kind"::text = 'equipment' and "game"."market_listings"."item_id" is null and "game"."market_listings"."equipment_id" is not null
      and "game"."market_listings"."equipment_definition_id" is not null and "game"."market_listings"."equipment_definition_version" is not null
      and "game"."market_listings"."equipment_rarity" is not null and "game"."market_listings"."equipment_enhancement_level" is not null
      and "game"."market_listings"."equipment_enhancement_level" between 0 and 10
      and ("game"."market_listings"."equipment_enhancement_level" = 0 and "game"."market_listings"."equipment_enhancement_rules_version" is null
        or "game"."market_listings"."equipment_enhancement_level" > 0 and "game"."market_listings"."equipment_enhancement_rules_version" is not null)
      and "game"."market_listings"."quantity_listed" = 1),
	CONSTRAINT "market_listings_quantities" CHECK ("game"."market_listings"."quantity_listed" >= 1 and "game"."market_listings"."quantity_remaining" between 0 and "game"."market_listings"."quantity_listed"
    and "game"."market_listings"."quantity_returned" between 0 and "game"."market_listings"."quantity_listed"
    and "game"."market_listings"."quantity_remaining" + "game"."market_listings"."quantity_returned" <= "game"."market_listings"."quantity_listed"),
	CONSTRAINT "market_listings_price" CHECK ("game"."market_listings"."unit_price_gold" >= 1
    and "game"."market_listings"."quantity_listed"::numeric * "game"."market_listings"."unit_price_gold"::numeric <= 9223372036854775807),
	CONSTRAINT "market_listings_fee_bps" CHECK ("game"."market_listings"."fee_bps" between 0 and 10000),
	CONSTRAINT "market_listings_expiry" CHECK ("game"."market_listings"."expires_at" > "game"."market_listings"."created_at"),
	CONSTRAINT "market_listings_status_fields" CHECK (case "game"."market_listings"."status"::text
    when 'active' then "game"."market_listings"."closed_at" is null and "game"."market_listings"."close_operation_id" is null
      and "game"."market_listings"."quantity_remaining" >= 1 and "game"."market_listings"."quantity_returned" = 0
    when 'sold' then "game"."market_listings"."closed_at" is not null and "game"."market_listings"."quantity_remaining" = 0 and "game"."market_listings"."quantity_returned" = 0
    else "game"."market_listings"."closed_at" is not null and "game"."market_listings"."close_operation_id" is not null
      and "game"."market_listings"."quantity_remaining" = 0 and "game"."market_listings"."quantity_returned" >= 1
    end)
);
--> statement-breakpoint
CREATE TABLE "game"."market_trades" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"listing_id" uuid NOT NULL,
	"buyer_account_id" uuid NOT NULL,
	"seller_account_id" uuid NOT NULL,
	"quantity" bigint NOT NULL,
	"unit_price_gold" bigint NOT NULL,
	"total_gold" bigint NOT NULL,
	"fee_gold" bigint NOT NULL,
	"net_gold" bigint NOT NULL,
	"buyer_operation_id" uuid NOT NULL,
	"seller_operation_id" uuid NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	CONSTRAINT "market_trades_buyer_operation_id_unique" UNIQUE("buyer_operation_id"),
	CONSTRAINT "market_trades_seller_operation_id_unique" UNIQUE("seller_operation_id"),
	CONSTRAINT "market_trades_amounts" CHECK ("game"."market_trades"."quantity" >= 1 and "game"."market_trades"."unit_price_gold" >= 1 and "game"."market_trades"."fee_gold" >= 0
    and "game"."market_trades"."net_gold" >= 0 and "game"."market_trades"."total_gold" = "game"."market_trades"."fee_gold" + "game"."market_trades"."net_gold"
    and "game"."market_trades"."total_gold"::numeric = "game"."market_trades"."quantity"::numeric * "game"."market_trades"."unit_price_gold"::numeric),
	CONSTRAINT "market_trades_distinct_accounts" CHECK ("game"."market_trades"."buyer_account_id" <> "game"."market_trades"."seller_account_id")
);
--> statement-breakpoint
ALTER TABLE "game"."inventory_movements" DROP CONSTRAINT "inventory_movements_valid_fields";--> statement-breakpoint
ALTER TABLE "game"."equipment_instances" ALTER COLUMN "account_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "game"."equipment_instances" ADD COLUMN "custody_listing_id" uuid;--> statement-breakpoint
ALTER TABLE "game"."market_listings" ADD CONSTRAINT "market_listings_seller_account_id_accounts_id_fk" FOREIGN KEY ("seller_account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."market_listings" ADD CONSTRAINT "market_listings_open_operation_id_economy_operations_id_fk" FOREIGN KEY ("open_operation_id") REFERENCES "game"."economy_operations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."market_listings" ADD CONSTRAINT "market_listings_close_operation_id_economy_operations_id_fk" FOREIGN KEY ("close_operation_id") REFERENCES "game"."economy_operations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."market_trades" ADD CONSTRAINT "market_trades_listing_id_market_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "game"."market_listings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."market_trades" ADD CONSTRAINT "market_trades_buyer_account_id_accounts_id_fk" FOREIGN KEY ("buyer_account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."market_trades" ADD CONSTRAINT "market_trades_seller_account_id_accounts_id_fk" FOREIGN KEY ("seller_account_id") REFERENCES "game"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."market_trades" ADD CONSTRAINT "market_trades_buyer_operation_id_economy_operations_id_fk" FOREIGN KEY ("buyer_operation_id") REFERENCES "game"."economy_operations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game"."market_trades" ADD CONSTRAINT "market_trades_seller_operation_id_economy_operations_id_fk" FOREIGN KEY ("seller_operation_id") REFERENCES "game"."economy_operations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "market_listings_active_stack_uq" ON "game"."market_listings" USING btree ("seller_account_id","item_id") WHERE "game"."market_listings"."kind" = 'stack' and "game"."market_listings"."status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "market_listings_active_equipment_uq" ON "game"."market_listings" USING btree ("equipment_id") WHERE "game"."market_listings"."status" = 'active';--> statement-breakpoint
CREATE INDEX "market_listings_browse_stack_idx" ON "game"."market_listings" USING btree ("item_id","unit_price_gold","id") WHERE "game"."market_listings"."kind" = 'stack' and "game"."market_listings"."status" = 'active';--> statement-breakpoint
CREATE INDEX "market_listings_browse_equipment_idx" ON "game"."market_listings" USING btree ("equipment_definition_id","unit_price_gold","id") WHERE "game"."market_listings"."kind" = 'equipment' and "game"."market_listings"."status" = 'active';--> statement-breakpoint
CREATE INDEX "market_listings_seller_idx" ON "game"."market_listings" USING btree ("seller_account_id",("status" <> 'active'),"created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "market_trades_listing_idx" ON "game"."market_trades" USING btree ("listing_id");--> statement-breakpoint
CREATE INDEX "market_trades_buyer_idx" ON "game"."market_trades" USING btree ("buyer_account_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "market_trades_seller_idx" ON "game"."market_trades" USING btree ("seller_account_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "game"."equipment_instances" ADD CONSTRAINT "equipment_instances_custody_listing_id_market_listings_id_fk" FOREIGN KEY ("custody_listing_id") REFERENCES "game"."market_listings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "equipment_instances_custody_listing_idx" ON "game"."equipment_instances" USING btree ("custody_listing_id") WHERE "game"."equipment_instances"."custody_listing_id" is not null;--> statement-breakpoint
ALTER TABLE "game"."equipment_instances" ADD CONSTRAINT "equipment_instances_single_holder" CHECK (("game"."equipment_instances"."account_id" is null) <> ("game"."equipment_instances"."custody_listing_id" is null));--> statement-breakpoint
ALTER TABLE "game"."inventory_movements" ADD CONSTRAINT "inventory_movements_valid_fields" CHECK (case "game"."inventory_movements"."kind"::text
    when 'stack' then "game"."inventory_movements"."item_id" is not null and "game"."inventory_movements"."quantity" is not null and "game"."inventory_movements"."quantity" <> 0
      and "game"."inventory_movements"."quantity_after" is not null and "game"."inventory_movements"."quantity_after" >= 0
      and "game"."inventory_movements"."equipment_id" is null and "game"."inventory_movements"."character_id" is null and "game"."inventory_movements"."slot" is null
    when 'grant' then "game"."inventory_movements"."item_id" is null and "game"."inventory_movements"."quantity" is null and "game"."inventory_movements"."quantity_after" is null
      and "game"."inventory_movements"."equipment_id" is not null and "game"."inventory_movements"."character_id" is null and "game"."inventory_movements"."slot" is null
    when 'destroy' then "game"."inventory_movements"."item_id" is null and "game"."inventory_movements"."quantity" is null and "game"."inventory_movements"."quantity_after" is null
      and "game"."inventory_movements"."equipment_id" is not null and "game"."inventory_movements"."character_id" is null and "game"."inventory_movements"."slot" is null
    when 'escrow' then "game"."inventory_movements"."item_id" is null and "game"."inventory_movements"."quantity" is null and "game"."inventory_movements"."quantity_after" is null
      and "game"."inventory_movements"."equipment_id" is not null and "game"."inventory_movements"."character_id" is null and "game"."inventory_movements"."slot" is null
    when 'release' then "game"."inventory_movements"."item_id" is null and "game"."inventory_movements"."quantity" is null and "game"."inventory_movements"."quantity_after" is null
      and "game"."inventory_movements"."equipment_id" is not null and "game"."inventory_movements"."character_id" is null and "game"."inventory_movements"."slot" is null
    when 'transfer' then "game"."inventory_movements"."item_id" is null and "game"."inventory_movements"."quantity" is null and "game"."inventory_movements"."quantity_after" is null
      and "game"."inventory_movements"."equipment_id" is not null and "game"."inventory_movements"."character_id" is null and "game"."inventory_movements"."slot" is null
    else "game"."inventory_movements"."item_id" is null and "game"."inventory_movements"."quantity" is null and "game"."inventory_movements"."quantity_after" is null
      and "game"."inventory_movements"."equipment_id" is not null and "game"."inventory_movements"."character_id" is not null and "game"."inventory_movements"."slot" is not null
    end);