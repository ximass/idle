import {
  type ClassId, type CombatPosition, equipmentRarities, equipmentSlots, professionIds, type SkillLoadout,
} from "@medieval-rpg/game-types";
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const gameSchema = pgSchema("game");

export const accounts = gameSchema.table("accounts", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  email: varchar({ length: 254 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastPresenceEndAt: timestamp("last_presence_end_at", { withTimezone: true, precision: 3 }),
  // Público e imutável (D-327). A grafia original é preservada; a unicidade ignora maiúsculas e minúsculas.
  username: varchar({ length: 16 }).notNull(),
}, (table) => [
  uniqueIndex("accounts_username_lower_unique").on(sql`lower(${table.username})`),
  check("accounts_username_format_check", sql`${table.username} ~ '^[A-Za-z0-9_]{3,16}$'`),
]);

export const accountSessions = gameSchema.table("account_sessions", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
}, (table) => [
  index("account_sessions_account_id_idx").on(table.accountId),
  check("account_sessions_expires_after_creation", sql`${table.expiresAt} > ${table.createdAt}`),
]);

export const accountPresence = gameSchema.table("account_presence", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  sessionId: uuid("session_id").notNull().references(() => accountSessions.id),
  validUntil: timestamp("valid_until", { withTimezone: true, precision: 3 }).notNull(),
}, (table) => [
  index("account_presence_account_id_idx").on(table.accountId),
]);

export const characters = gameSchema.table("characters", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  classId: text("class_id").$type<ClassId>().notNull(),
  slot: integer().notNull(),
  // Nomes antigos são preservados durante a migração. Recrutas novos deixam a coluna vazia.
  name: varchar({ length: 32 }),
  level: integer().notNull().default(1),
  experience: bigint({ mode: "bigint" }).notNull().default(sql`0`),
  strength: bigint("allocated_strength", { mode: "number" }).notNull().default(0),
  intelligence: bigint("allocated_intelligence", { mode: "number" }).notNull().default(0),
  vitality: bigint("allocated_vitality", { mode: "number" }).notNull().default(0),
  agility: bigint("allocated_agility", { mode: "number" }).notNull().default(0),
  spirit: bigint("allocated_spirit", { mode: "number" }).notNull().default(0),
  resetRevision: integer("reset_revision").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
}, (table) => [
  uniqueIndex("characters_active_account_slot_uq").on(table.accountId, table.slot)
    .where(sql`${table.deletedAt} is null`),
  uniqueIndex("characters_active_account_class_uq").on(table.accountId, table.classId)
    .where(sql`${table.deletedAt} is null`),
  unique("characters_account_id_uq").on(table.accountId, table.id),
  check("characters_slot_range", sql`${table.slot} between 1 and 3`),
  check("characters_progression", sql`${table.level} >= 1 and ${table.experience} >= 0`),
  check("characters_allocated_nonnegative", sql`
    least(${table.strength}, ${table.intelligence}, ${table.vitality}, ${table.agility}, ${table.spirit}) >= 0
  `),
  check("characters_free_points_budget", sql`
    ${table.strength} + ${table.intelligence} + ${table.vitality} + ${table.agility} + ${table.spirit}
      <= 2 * (${table.level}::bigint - 1)
  `),
]);

export const buildMode = gameSchema.enum("build_mode", ["pve", "pvp"]);

export const characterSkills = gameSchema.table("character_skills", {
  characterId: uuid("character_id").notNull().references(() => characters.id),
  skillId: text("skill_id").notNull(),
  rank: integer().notNull(),
}, (table) => [
  primaryKey({ columns: [table.characterId, table.skillId] }),
  check("character_skills_rank_range", sql`${table.rank} between 1 and 5`),
]);

export const characterBuilds = gameSchema.table("character_builds", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  characterId: uuid("character_id").notNull().references(() => characters.id),
  mode: buildMode().notNull(),
  revision: integer().notNull().default(0),
  skillLoadout: jsonb("skill_loadout").$type<SkillLoadout>().notNull().default(sql`'{"actions":[],"passives":[]}'::jsonb`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique("character_builds_character_mode_uq").on(table.characterId, table.mode),
  check("character_builds_revision_nonnegative", sql`${table.revision} >= 0`),
]);

export const equipmentSlot = gameSchema.enum("equipment_slot", equipmentSlots);

export const accountWallets = gameSchema.table("account_wallets", {
  accountId: uuid("account_id").primaryKey().references(() => accounts.id),
  goldBalance: bigint("gold_balance", { mode: "bigint" }).notNull(),
}, (table) => [
  check("account_wallets_balance_nonnegative", sql`${table.goldBalance} >= 0`),
]);

export const inventoryStacks = gameSchema.table("inventory_stacks", {
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  itemId: text("item_id").notNull(),
  quantity: bigint({ mode: "bigint" }).notNull(),
}, (table) => [
  primaryKey({ columns: [table.accountId, table.itemId] }),
  check("inventory_stacks_quantity_nonnegative", sql`${table.quantity} >= 0`),
]);

export const equipmentRarity = gameSchema.enum("equipment_rarity", equipmentRarities);

export const equipmentInstances = gameSchema.table("equipment_instances", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  // Nulo enquanto a instância está em custódia de um anúncio do mercado (D-326): então `custodyListingId` a identifica.
  // Todo caminho de equipar, aprimorar, reciclar, vender ao NPC e listar o inventário filtra por conta, e a FK composta de
  // `character_equipment` nunca casa com `account_id` nulo, então o item anunciado fica fora de qualquer uso.
  accountId: uuid("account_id").references(() => accounts.id),
  custodyListingId: uuid("custody_listing_id").references((): AnyPgColumn => marketListings.id),
  definitionId: text("definition_id").notNull(),
  definitionVersion: text("definition_version").notNull(),
  // Sem regra de sorteio aprovada, toda concessão atual é Comum.
  rarity: equipmentRarity().notNull().default("common"),
  // Aprimoramento (D-313 a D-315): nível de +0 a +10 (`ENHANCEMENT_MAX_LEVEL`) e pó gasto só nas tentativas bem-sucedidas, base da devolução na reciclagem.
  enhancementLevel: integer("enhancement_level").notNull().default(0),
  enhancementInvestedDust: bigint("enhancement_invested_dust", { mode: "bigint" }).notNull().default(sql`0`),
  // Versão das regras de aprimoramento que definiu o bônus do nível atual: nula em +0 e gravada em cada sucesso. Os
  // atributos da instância são sempre resolvidos por ela, nunca pelas regras vigentes (`instanceModifiers`).
  enhancementRulesVersion: text("enhancement_rules_version"),
}, (table) => [
  unique("equipment_instances_account_id_uq").on(table.accountId, table.id),
  // Exatamente um dono: a conta ou a custódia de um anúncio.
  check("equipment_instances_single_holder", sql`(${table.accountId} is null) <> (${table.custodyListingId} is null)`),
  index("equipment_instances_custody_listing_idx").on(table.custodyListingId).where(sql`${table.custodyListingId} is not null`),
  check("equipment_instances_enhancement_level_range", sql`${table.enhancementLevel} between 0 and 10`),
  // Espelha `validateEnhancementState`: sem nível não há pó investido e cada sucesso gasta ao menos uma unidade de pó.
  check("equipment_instances_enhancement_state", sql`${table.enhancementInvestedDust} >= 0
    and (${table.enhancementLevel} = 0 and ${table.enhancementInvestedDust} = 0
      or ${table.enhancementLevel} > 0 and ${table.enhancementInvestedDust} >= ${table.enhancementLevel})`),
  // Nível 0 não tem versão; qualquer nível aprimorado sabe por quais regras foi aprimorado.
  check("equipment_instances_enhancement_rules_version", sql`${table.enhancementLevel} = 0 and ${table.enhancementRulesVersion} is null
    or ${table.enhancementLevel} > 0 and ${table.enhancementRulesVersion} is not null`),
]);

export const characterEquipment = gameSchema.table("character_equipment", {
  accountId: uuid("account_id").notNull(),
  characterId: uuid("character_id").notNull(),
  slot: equipmentSlot().notNull(),
  equipmentId: uuid("equipment_id").notNull().unique(),
}, (table) => [
  primaryKey({ columns: [table.characterId, table.slot] }),
  foreignKey({
    name: "character_equipment_character_owner_fk",
    columns: [table.accountId, table.characterId],
    foreignColumns: [characters.accountId, characters.id],
  }),
  foreignKey({
    name: "character_equipment_instance_owner_fk",
    columns: [table.accountId, table.equipmentId],
    foreignColumns: [equipmentInstances.accountId, equipmentInstances.id],
  }),
]);

// D-328: a conta recebe a arma inicial de cada classe uma única vez, mesmo que o personagem seja excluído e recriado.
// `equipment_id` não tem chave estrangeira: a instância pode ser vendida ou destruída sem apagar o registro da concessão.
export const accountStarterWeaponGrants = gameSchema.table("account_starter_weapon_grants", {
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  classId: text("class_id").$type<ClassId>().notNull(),
  equipmentId: uuid("equipment_id").notNull(),
  operationId: uuid("operation_id").notNull().unique().references(() => economyOperations.id),
  grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.accountId, table.classId] }),
]);

// D-332: cada missão introdutória paga uma única vez por conta. A linha só existe depois do pagamento, na mesma transação do
// ledger (`operation_id` é a operação `quest-claim` que o registrou). `catalog_version` é só auditoria: a identidade da
// missão é o ID de conteúdo, estável entre versões do catálogo.
export const accountQuestClaims = gameSchema.table("account_quest_claims", {
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  questId: text("quest_id").notNull(),
  catalogVersion: text("catalog_version").notNull(),
  operationId: uuid("operation_id").notNull().unique().references(() => economyOperations.id),
  claimedAt: timestamp("claimed_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.accountId, table.questId] }),
]);

export const economyOperationKind = gameSchema.enum("economy_operation_kind", [
  "assets", "equip", "character-delete", "activity-start", "character-reset",
  // M4.02: aprimoramento, reciclagem e NPCs da Capital.
  "enhance", "recycle", "npc-buy", "npc-sell", "recipe-purchase",
  // M4.03: anunciar, cancelar ou recolher, comprar (conta compradora) e vender (conta vendedora) no mercado.
  "market-list", "market-cancel", "market-buy", "market-sale",
  // M4.06: recompensa única de uma missão introdutória (D-332). A chave da operação é a `Idempotency-Key` do jogador.
  "quest-claim",
]);

export const economyOperations = gameSchema.table("economy_operations", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  kind: economyOperationKind().notNull(),
  operationKey: uuid("operation_key").notNull(),
  fingerprint: varchar({ length: 64 }).notNull(),
  reason: text().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique("economy_operations_account_kind_key_uq").on(table.accountId, table.kind, table.operationKey),
]);

export const walletTransactions = gameSchema.table("wallet_transactions", {
  operationId: uuid("operation_id").primaryKey().references(() => economyOperations.id),
  amount: bigint({ mode: "bigint" }).notNull(),
  balanceAfter: bigint("balance_after", { mode: "bigint" }).notNull(),
}, (table) => [
  check("wallet_transactions_valid_amount", sql`${table.amount} <> 0 and ${table.balanceAfter} >= 0`),
]);

export const inventoryMovementKind = gameSchema.enum("inventory_movement_kind", [
  "stack", "grant", "equip", "unequip", "destroy",
  // M4.03: custódia do mercado. `escrow` tira a instância da conta que anuncia; `release` a devolve à conta da operação
  // (cancelamento ou recolhimento); `transfer` a entrega à conta compradora. As pilhas usam `stack` com a variação da conta.
  "escrow", "release", "transfer",
]);

export const inventoryMovements = gameSchema.table("inventory_movements", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  operationId: uuid("operation_id").notNull().references(() => economyOperations.id),
  kind: inventoryMovementKind().notNull(),
  itemId: text("item_id"),
  quantity: bigint({ mode: "bigint" }),
  quantityAfter: bigint("quantity_after", { mode: "bigint" }),
  // Sem chave estrangeira: a reciclagem e a venda ao NPC destroem a instância (D-315), e o histórico precisa
  // sobreviver a ela. `equipment_destructions` guarda o estado da instância destruída.
  equipmentId: uuid("equipment_id"),
  characterId: uuid("character_id").references(() => characters.id),
  slot: equipmentSlot(),
}, (table) => [
  index("inventory_movements_operation_idx").on(table.operationId),
  // O tipo é comparado como texto: um valor de enum acrescentado na mesma transação da migração ainda não pode ser usado.
  check("inventory_movements_valid_fields", sql`case ${table.kind}::text
    when 'stack' then ${table.itemId} is not null and ${table.quantity} is not null and ${table.quantity} <> 0
      and ${table.quantityAfter} is not null and ${table.quantityAfter} >= 0
      and ${table.equipmentId} is null and ${table.characterId} is null and ${table.slot} is null
    when 'grant' then ${table.itemId} is null and ${table.quantity} is null and ${table.quantityAfter} is null
      and ${table.equipmentId} is not null and ${table.characterId} is null and ${table.slot} is null
    when 'destroy' then ${table.itemId} is null and ${table.quantity} is null and ${table.quantityAfter} is null
      and ${table.equipmentId} is not null and ${table.characterId} is null and ${table.slot} is null
    when 'escrow' then ${table.itemId} is null and ${table.quantity} is null and ${table.quantityAfter} is null
      and ${table.equipmentId} is not null and ${table.characterId} is null and ${table.slot} is null
    when 'release' then ${table.itemId} is null and ${table.quantity} is null and ${table.quantityAfter} is null
      and ${table.equipmentId} is not null and ${table.characterId} is null and ${table.slot} is null
    when 'transfer' then ${table.itemId} is null and ${table.quantity} is null and ${table.quantityAfter} is null
      and ${table.equipmentId} is not null and ${table.characterId} is null and ${table.slot} is null
    else ${table.itemId} is null and ${table.quantity} is null and ${table.quantityAfter} is null
      and ${table.equipmentId} is not null and ${table.characterId} is not null and ${table.slot} is not null
    end`),
]);

export const marketListingKind = gameSchema.enum("market_listing_kind", ["stack", "equipment"]);
export const marketListingStatus = gameSchema.enum("market_listing_status", ["active", "sold", "cancelled", "reclaimed"]);

/**
 * Anúncio a preço fixo do mercado (M4.03, D-320 a D-326). Enquanto `active`, o item vive em custódia: a pilha em
 * `quantity_remaining` e a instância com `equipment_instances.custody_listing_id`. A expiração é preguiçosa: um anúncio
 * vencido continua `active` até o vendedor recolhê-lo, e por isso ainda bloqueia um novo anúncio da mesma pilha (D-324).
 * Anúncio encerrado não guarda mais nada em custódia: `quantity_remaining` zera e o devolvido vai para `quantity_returned`,
 * de modo que `vendido = anunciado − restante − devolvido`.
 */
export const marketListings = gameSchema.table("market_listings", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  sellerAccountId: uuid("seller_account_id").notNull().references(() => accounts.id),
  kind: marketListingKind().notNull(),
  // Pilha anunciada (`stack`) ou instância anunciada (`equipment`). `equipment_id` é só referência de auditoria, sem FK, como
  // em `inventory_movements`: a instância some ao ser reciclada ou vendida ao NPC, mas o anúncio encerrado permanece. A
  // custódia torna a instância imutável enquanto anunciada, então o retrato dela é congelado aqui na criação e é a única
  // fonte da projeção pública do anúncio, ativo ou encerrado, e dos filtros da busca (nunca a instância viva).
  itemId: text("item_id"),
  equipmentId: uuid("equipment_id"),
  equipmentDefinitionId: text("equipment_definition_id"),
  equipmentDefinitionVersion: text("equipment_definition_version"),
  equipmentRarity: equipmentRarity("equipment_rarity"),
  equipmentEnhancementLevel: integer("equipment_enhancement_level"),
  // Mesma regra da instância: nula em +0, obrigatória acima.
  equipmentEnhancementRulesVersion: text("equipment_enhancement_rules_version"),
  quantityListed: bigint("quantity_listed", { mode: "bigint" }).notNull(),
  quantityRemaining: bigint("quantity_remaining", { mode: "bigint" }).notNull(),
  quantityReturned: bigint("quantity_returned", { mode: "bigint" }).notNull().default(sql`0`),
  unitPriceGold: bigint("unit_price_gold", { mode: "bigint" }).notNull(),
  // Fixados na criação: uma mudança de taxa ou de regras vale só para anúncios novos (D-321).
  feeBps: integer("fee_bps").notNull(),
  rulesVersion: text("rules_version").notNull(),
  status: marketListingStatus().notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true, precision: 3 }).notNull(),
  closedAt: timestamp("closed_at", { withTimezone: true, precision: 3 }),
  // Operações econômicas que abriram e encerraram o anúncio, para reconstruir respostas idempotentes e auditar.
  openOperationId: uuid("open_operation_id").notNull().unique().references(() => economyOperations.id),
  closeOperationId: uuid("close_operation_id").unique().references(() => economyOperations.id),
}, (table) => [
  check("market_listings_kind_fields", sql`${table.kind}::text = 'stack' and ${table.itemId} is not null
      and ${table.equipmentId} is null and ${table.equipmentDefinitionId} is null
      and ${table.equipmentDefinitionVersion} is null and ${table.equipmentRarity} is null
      and ${table.equipmentEnhancementLevel} is null and ${table.equipmentEnhancementRulesVersion} is null
    or ${table.kind}::text = 'equipment' and ${table.itemId} is null and ${table.equipmentId} is not null
      and ${table.equipmentDefinitionId} is not null and ${table.equipmentDefinitionVersion} is not null
      and ${table.equipmentRarity} is not null and ${table.equipmentEnhancementLevel} is not null
      and ${table.equipmentEnhancementLevel} between 0 and 10
      and (${table.equipmentEnhancementLevel} = 0 and ${table.equipmentEnhancementRulesVersion} is null
        or ${table.equipmentEnhancementLevel} > 0 and ${table.equipmentEnhancementRulesVersion} is not null)
      and ${table.quantityListed} = 1`),
  check("market_listings_quantities", sql`${table.quantityListed} >= 1 and ${table.quantityRemaining} between 0 and ${table.quantityListed}
    and ${table.quantityReturned} between 0 and ${table.quantityListed}
    and ${table.quantityRemaining} + ${table.quantityReturned} <= ${table.quantityListed}`),
  // O acumulado do anúncio (`quantidade × preço`) cabe em bigint, como exige a cotação do motor.
  check("market_listings_price", sql`${table.unitPriceGold} >= 1
    and ${table.quantityListed}::numeric * ${table.unitPriceGold}::numeric <= 9223372036854775807`),
  check("market_listings_fee_bps", sql`${table.feeBps} between 0 and 10000`),
  check("market_listings_expiry", sql`${table.expiresAt} > ${table.createdAt}`),
  // Anúncio ativo guarda o restante em custódia; o encerrado nada guarda e sabe quando e por qual operação fechou.
  check("market_listings_status_fields", sql`case ${table.status}::text
    when 'active' then ${table.closedAt} is null and ${table.closeOperationId} is null
      and ${table.quantityRemaining} >= 1 and ${table.quantityReturned} = 0
    when 'sold' then ${table.closedAt} is not null and ${table.quantityRemaining} = 0 and ${table.quantityReturned} = 0
    else ${table.closedAt} is not null and ${table.closeOperationId} is not null
      and ${table.quantityRemaining} = 0 and ${table.quantityReturned} >= 1
    end`),
  // D-324: no máximo um anúncio ativo ou expirado não recolhido por pilha e conta; um anúncio ativo por instância.
  uniqueIndex("market_listings_active_stack_uq").on(table.sellerAccountId, table.itemId)
    .where(sql`${table.kind} = 'stack' and ${table.status} = 'active'`),
  uniqueIndex("market_listings_active_equipment_uq").on(table.equipmentId).where(sql`${table.status} = 'active'`),
  // Busca por item ou definição, do menor preço ao maior, com desempate estável pelo ID.
  index("market_listings_browse_stack_idx").on(table.itemId, table.unitPriceGold, table.id)
    .where(sql`${table.kind} = 'stack' and ${table.status} = 'active'`),
  index("market_listings_browse_equipment_idx").on(table.equipmentDefinitionId, table.unitPriceGold, table.id)
    .where(sql`${table.kind} = 'equipment' and ${table.status} = 'active'`),
  // Anúncios da conta: abertos primeiro (`status <> 'active'` falso), do mais novo ao mais antigo.
  index("market_listings_seller_idx").on(table.sellerAccountId, sql`(${table.status} <> 'active')`, table.createdAt.desc(), table.id.desc()),
]);

/** Compra, total ou parcial, de um anúncio (fase de compra da M4.03): o comprador paga `total_gold`, o vendedor recebe `net_gold`. */
export const marketTrades = gameSchema.table("market_trades", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  listingId: uuid("listing_id").notNull().references(() => marketListings.id),
  buyerAccountId: uuid("buyer_account_id").notNull().references(() => accounts.id),
  sellerAccountId: uuid("seller_account_id").notNull().references(() => accounts.id),
  quantity: bigint({ mode: "bigint" }).notNull(),
  unitPriceGold: bigint("unit_price_gold", { mode: "bigint" }).notNull(),
  totalGold: bigint("total_gold", { mode: "bigint" }).notNull(),
  feeGold: bigint("fee_gold", { mode: "bigint" }).notNull(),
  netGold: bigint("net_gold", { mode: "bigint" }).notNull(),
  buyerOperationId: uuid("buyer_operation_id").notNull().unique().references(() => economyOperations.id),
  sellerOperationId: uuid("seller_operation_id").notNull().unique().references(() => economyOperations.id),
  createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).notNull(),
}, (table) => [
  check("market_trades_amounts", sql`${table.quantity} >= 1 and ${table.unitPriceGold} >= 1 and ${table.feeGold} >= 0
    and ${table.netGold} >= 0 and ${table.totalGold} = ${table.feeGold} + ${table.netGold}
    and ${table.totalGold}::numeric = ${table.quantity}::numeric * ${table.unitPriceGold}::numeric`),
  check("market_trades_distinct_accounts", sql`${table.buyerAccountId} <> ${table.sellerAccountId}`),
  index("market_trades_listing_idx").on(table.listingId),
  index("market_trades_buyer_idx").on(table.buyerAccountId, table.createdAt.desc(), table.id.desc()),
  index("market_trades_seller_idx").on(table.sellerAccountId, table.createdAt.desc(), table.id.desc()),
]);

/** Fonte única em `@medieval-rpg/contracts`; reexportada para os módulos que já importam daqui. */
export { offlineActivityLimitMs as activityDurationMs } from "@medieval-rpg/contracts";

export const characterResources = gameSchema.table("character_resources", {
  characterId: uuid("character_id").primaryKey().references(() => characters.id),
  hp: bigint({ mode: "number" }).notNull(),
  mp: bigint({ mode: "number" }).notNull(),
}, (table) => [
  check("character_resources_safe_range", sql`least(${table.hp}, ${table.mp}) >= 0
    and greatest(${table.hp}, ${table.mp}) <= 9007199254740991`),
]);

export const activityEndReason = gameSchema.enum("activity_end_reason", [
  "death", "supplies", "offline-limit", "stopped", "time-limit", "defeat-limit", "completed",
]);

export const activities = gameSchema.table("activities", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  runnerId: text("runner_id").notNull(),
  engineVersion: text("engine_version").notNull(),
  contentVersion: text("content_version").notNull(),
  schemaVersion: integer("schema_version").notNull(),
  seed: text().notNull(),
  startedAt: timestamp("started_at", { withTimezone: true, precision: 3 }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true, precision: 3 }),
  continuous: boolean().notNull().default(false),
  stopMs: bigint("stop_ms", { mode: "number" }),
  processedMs: bigint("processed_ms", { mode: "number" }).notNull().default(0),
  revision: integer().notNull().default(0),
  checkpoint: jsonb().notNull(),
  finishedAt: timestamp("finished_at", { withTimezone: true, precision: 3 }),
  endReason: activityEndReason("end_reason"),
}, (table) => [
  unique("activities_account_id_uq").on(table.accountId, table.id),
  check("activities_fixed_duration", sql`
    (${table.continuous} and (${table.expiresAt} is null or ${table.expiresAt} - ${table.startedAt} >= interval '12 hours'))
    or (not ${table.continuous} and ${table.expiresAt} is not null and ${table.expiresAt} - ${table.startedAt} = interval '12 hours')`),
  check("activities_cursor_range", sql`${table.processedMs} between 0 and 9007199254740991
    and (${table.stopMs} is null or ${table.stopMs} between ${table.processedMs} and 9007199254740991)
    and (${table.expiresAt} is null or coalesce(${table.stopMs}, ${table.processedMs}) <= extract(epoch from (${table.expiresAt} - ${table.startedAt})) * 1000)`),
  check("activities_closed_at_cutoff", sql`${table.finishedAt} is null or
    ${table.processedMs} = coalesce(${table.stopMs}, extract(epoch from (${table.expiresAt} - ${table.startedAt})) * 1000, -1)`),
  check("activities_end_reason", sql`${table.endReason} is null or ${table.finishedAt} is not null`),
  check("activities_valid_versions", sql`${table.revision} >= 0 and ${table.schemaVersion} > 0`),
]);

export const activityParticipants = gameSchema.table("activity_participants", {
  activityId: uuid("activity_id").notNull(),
  accountId: uuid("account_id").notNull(),
  characterId: uuid("character_id").notNull(),
  position: text().$type<CombatPosition>().notNull().default("front"),
  equipmentAppearance: jsonb("equipment_appearance"),
  releasedAt: timestamp("released_at", { withTimezone: true, precision: 3 }),
}, (table) => [
  primaryKey({ columns: [table.activityId, table.characterId] }),
  unique("activity_participants_position_uq").on(table.activityId, table.position),
  check("activity_participants_position", sql`${table.position} in ('front', 'middle', 'rear')`),
  uniqueIndex("activity_participants_active_character_uq").on(table.characterId).where(sql`${table.releasedAt} is null`),
  foreignKey({
    name: "activity_participants_activity_owner_fk",
    columns: [table.accountId, table.activityId], foreignColumns: [activities.accountId, activities.id],
  }),
  foreignKey({
    name: "activity_participants_character_owner_fk",
    columns: [table.accountId, table.characterId], foreignColumns: [characters.accountId, characters.id],
  }),
]);

export const inventoryReservations = gameSchema.table("inventory_reservations", {
  activityId: uuid("activity_id").notNull().references(() => activities.id),
  itemId: text("item_id").notNull(),
  remaining: bigint({ mode: "bigint" }).notNull(),
}, (table) => [
  primaryKey({ columns: [table.activityId, table.itemId] }),
  check("inventory_reservations_nonnegative", sql`${table.remaining} >= 0`),
]);

/**
 * Ouro comprometido por uma atividade de fabricação (D-305). O saldo da conta é debitado ao reservar (com
 * `wallet_transactions`); `remaining` cai quando uma unidade conclui e o restante volta à conta no encerramento,
 * quando passa a zero. Só existe linha quando a reserva é maior que zero.
 */
export const activityGoldReservations = gameSchema.table("activity_gold_reservations", {
  activityId: uuid("activity_id").primaryKey().references(() => activities.id),
  reserved: bigint({ mode: "bigint" }).notNull(),
  remaining: bigint({ mode: "bigint" }).notNull(),
}, (table) => [
  check("activity_gold_reservations_range", sql`${table.reserved} > 0 and ${table.remaining} between 0 and ${table.reserved}`),
]);

export const activitySettlements = gameSchema.table("activity_settlements", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  activityId: uuid("activity_id").notNull().references(() => activities.id),
  fromMs: bigint("from_ms", { mode: "number" }).notNull(),
  toMs: bigint("to_ms", { mode: "number" }).notNull(),
  closing: boolean().notNull(),
  summary: jsonb().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique("activity_settlements_period_start_uq").on(table.activityId, table.fromMs),
  check("activity_settlements_interval", sql`${table.fromMs} between 0 and ${table.toMs}
    and ${table.toMs} <= 9007199254740991 and (${table.closing} or ${table.fromMs} < ${table.toMs})`),
]);

/** Formação única de arena da conta (D-134 a D-156); as builds PvP ficam em `character_builds`. */
export const arenaConfigurations = gameSchema.table("arena_configurations", {
  accountId: uuid("account_id").primaryKey().references(() => accounts.id),
  frontCharacterId: uuid("front_character_id").notNull(),
  middleCharacterId: uuid("middle_character_id").notNull(),
  rearCharacterId: uuid("rear_character_id").notNull(),
  revision: integer().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true, precision: 3 }).notNull(),
}, (table) => [
  ...(["front", "middle", "rear"] as const).map((position) => foreignKey({
    name: `arena_configurations_${position}_owner_fk`,
    columns: [table.accountId, table[`${position}CharacterId`]], foreignColumns: [characters.accountId, characters.id],
  })),
  check("arena_configurations_distinct", sql`${table.frontCharacterId} <> ${table.middleCharacterId}
    and ${table.frontCharacterId} <> ${table.rearCharacterId} and ${table.middleCharacterId} <> ${table.rearCharacterId}`),
  check("arena_configurations_revision_positive", sql`${table.revision} > 0`),
]);

export const arenaMatchOutcome = gameSchema.enum("arena_match_outcome", ["victory", "defeat", "draw"]);

/**
 * Partida de treinamento: snapshots imutáveis dos dois trios na entrada gravada (com a semente),
 * desfecho e duração. Não gera Elo, XP nem recompensas. Retenção limitada por conta.
 */
export const arenaTrainingMatches = gameSchema.table("arena_training_matches", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  operationKey: uuid("operation_key").notNull(),
  rulesVersion: text("rules_version").notNull(),
  engineVersion: text("engine_version").notNull(),
  contentVersion: text("content_version").notNull(),
  schemaVersion: integer("schema_version").notNull(),
  opponent: jsonb().notNull(),
  input: jsonb().notNull(),
  equipmentAppearance: jsonb("equipment_appearance").notNull(),
  outcome: arenaMatchOutcome().notNull(),
  durationMs: integer("duration_ms").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).notNull(),
}, (table) => [
  unique("arena_training_matches_account_key_uq").on(table.accountId, table.operationKey),
  index("arena_training_matches_account_created_idx").on(table.accountId, table.createdAt),
  check("arena_training_matches_duration", sql`${table.durationMs} >= 0`),
]);

export const arenaRankedAccounts = gameSchema.table("arena_ranked_accounts", {
  accountId: uuid("account_id").primaryKey().references(() => accounts.id),
  rating: integer().notNull(),
  peakRating: integer("peak_rating").notNull(),
  wins: integer().notNull().default(0),
  losses: integer().notNull().default(0),
  draws: integer().notNull().default(0),
  completedChallenges: integer("completed_challenges").notNull().default(0),
  highestDivision: integer("highest_division"),
  remainingAttempts: integer("remaining_attempts").notNull(),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true, precision: 3 }),
}, (table) => [
  index("arena_ranked_accounts_rating_idx").on(table.rating),
  index("arena_ranked_accounts_leaderboard_idx").on(table.rating.desc(), table.accountId)
    .where(sql`${table.highestDivision} is not null`),
  check("arena_ranked_accounts_rating", sql`${table.rating} >= 0 and ${table.peakRating} >= ${table.rating}`),
  check("arena_ranked_accounts_record", sql`${table.wins} >= 0 and ${table.losses} >= 0 and ${table.draws} >= 0`),
  check("arena_ranked_accounts_ranking", sql`${table.completedChallenges} >= 0
    and ((${table.completedChallenges} < 5) = (${table.highestDivision} is null))
    and (${table.highestDivision} is null or ${table.highestDivision} between 1 and 7)`),
  check("arena_ranked_accounts_attempts", sql`${table.remainingAttempts} between 0 and 12
    and ((${table.nextAttemptAt} is null) = (${table.remainingAttempts} = 12))`),
]);

export const arenaRankedMatchStatus = gameSchema.enum("arena_ranked_match_status", ["pending", "completed", "failed"]);

export const arenaRankedMatches = gameSchema.table("arena_ranked_matches", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  challengerId: uuid("challenger_id").notNull().references(() => accounts.id),
  defenderId: uuid("defender_id").notNull().references(() => accounts.id),
  operationKey: uuid("operation_key").notNull(),
  status: arenaRankedMatchStatus().notNull().default("pending"),
  rulesVersion: text("rules_version").notNull(),
  engineVersion: text("engine_version").notNull(),
  contentVersion: text("content_version").notNull(),
  schemaVersion: integer("schema_version").notNull(),
  input: jsonb().notNull(),
  equipmentAppearance: jsonb("equipment_appearance").notNull(),
  challengerRating: integer("challenger_rating").notNull(),
  defenderRating: integer("defender_rating").notNull(),
  ratingDelta: integer("rating_delta"),
  outcome: arenaMatchOutcome(),
  durationMs: integer("duration_ms"),
  createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).notNull(),
  settledAt: timestamp("settled_at", { withTimezone: true, precision: 3 }),
}, (table) => [
  unique("arena_ranked_matches_challenger_key_uq").on(table.challengerId, table.operationKey),
  index("arena_ranked_matches_challenger_time_idx").on(table.challengerId, table.createdAt),
  index("arena_ranked_matches_defender_time_idx").on(table.defenderId, table.createdAt),
  index("arena_ranked_matches_pair_time_idx").on(table.challengerId, table.defenderId, table.createdAt),
  index("arena_ranked_matches_pending_idx").on(table.createdAt).where(sql`${table.status} = 'pending'`),
  check("arena_ranked_matches_distinct", sql`${table.challengerId} <> ${table.defenderId}`),
  check("arena_ranked_matches_state", sql`
    ((${table.status} = 'pending') = (${table.settledAt} is null))
    and (${table.settledAt} is null or ${table.settledAt} >= ${table.createdAt})
    and ((${table.status} = 'completed') = (${table.outcome} is not null))
    and ((${table.status} = 'completed') = (${table.ratingDelta} is not null))
    and ((${table.status} = 'completed') = (${table.durationMs} is not null))
    and (${table.durationMs} is null or ${table.durationMs} >= 0)
    and ${table.challengerRating} >= 0 and ${table.defenderRating} >= 0`),
]);

/** Uma reserva por conta, independentemente do lado em que ela participa. */
export const arenaRankedReservations = gameSchema.table("arena_ranked_reservations", {
  accountId: uuid("account_id").primaryKey().references(() => accounts.id),
  matchId: uuid("match_id").notNull().references(() => arenaRankedMatches.id),
}, (table) => [index("arena_ranked_reservations_match_idx").on(table.matchId)]);

export const professionIdEnum = gameSchema.enum("profession_id", professionIds);

/** XP profissional individual (D-307); o nível deriva da curva do conteúdo e não é armazenado. */
export const characterProfessions = gameSchema.table("character_professions", {
  characterId: uuid("character_id").notNull().references(() => characters.id),
  professionId: professionIdEnum("profession_id").notNull(),
  experience: bigint({ mode: "bigint" }).notNull().default(sql`0`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.characterId, table.professionId] }),
  check("character_professions_experience", sql`${table.experience} >= 0`),
]);

/**
 * Receitas aprendidas pela conta (D-307). As receitas iniciais do conteúdo não têm linha: são conhecidas por
 * definição. `source` é `level` (um personagem atingiu o nível; `character_id` registra quem e permanece quando o
 * personagem é excluído) ou `npc` (comprada do vendedor de receitas da Capital, D-317, sem personagem).
 */
export const accountRecipes = gameSchema.table("account_recipes", {
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  recipeId: text("recipe_id").notNull(),
  source: text().notNull(),
  characterId: uuid("character_id"),
  contentVersion: text("content_version").notNull(),
  learnedAt: timestamp("learned_at", { withTimezone: true, precision: 3 }).notNull(),
}, (table) => [
  primaryKey({ columns: [table.accountId, table.recipeId] }),
  foreignKey({
    name: "account_recipes_character_owner_fk",
    columns: [table.accountId, table.characterId], foreignColumns: [characters.accountId, characters.id],
  }),
  check("account_recipes_source", sql`${table.source} in ('level', 'npc')`),
]);

/**
 * Tentativa de aprimoramento (D-313), auditável e imutável: uma por operação `enhance`, gravada na mesma transação que
 * debita ouro e pó e atualiza a instância. Falhas também ficam registradas. `equipment_id` não tem chave estrangeira
 * porque a instância pode ser reciclada depois (D-315) e o histórico precisa sobreviver a ela; `equipment_destructions`
 * mostra o desfecho. O sorteio é gerado no servidor: `roll` (0 a 9.999) e `roll_source` identificam a fonte.
 */
export const enhancementAttempts = gameSchema.table("enhancement_attempts", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  operationId: uuid("operation_id").notNull().unique().references(() => economyOperations.id),
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  equipmentId: uuid("equipment_id").notNull(),
  definitionId: text("definition_id").notNull(),
  rulesVersion: text("rules_version").notNull(),
  levelBefore: integer("level_before").notNull(),
  levelAfter: integer("level_after").notNull(),
  successBps: integer("success_bps").notNull(),
  roll: integer().notNull(),
  rollSource: text("roll_source").notNull(),
  success: boolean().notNull(),
  goldSpent: bigint("gold_spent", { mode: "bigint" }).notNull(),
  dustSpent: bigint("dust_spent", { mode: "bigint" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("enhancement_attempts_account_equipment_idx").on(table.accountId, table.equipmentId, table.createdAt),
  check("enhancement_attempts_levels", sql`${table.levelBefore} between 0 and 9
    and ${table.levelAfter} = ${table.levelBefore} + case when ${table.success} then 1 else 0 end`),
  check("enhancement_attempts_roll", sql`${table.roll} between 0 and 9999 and ${table.successBps} between 1 and 10000
    and ${table.success} = (${table.roll} < ${table.successBps})`),
  check("enhancement_attempts_costs", sql`${table.goldSpent} >= 0 and ${table.dustSpent} > 0`),
]);

/**
 * Regra de reciclagem salva pela conta (D-316), aplicada só sob demanda. `operation_key` torna a criação idempotente.
 * O limite por conta (experimental) é conferido pelo serviço sob o lock da conta.
 */
export const recyclingRules = gameSchema.table("recycling_rules", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  operationKey: uuid("operation_key").notNull(),
  name: varchar({ length: 40 }).notNull(),
  maxRarity: equipmentRarity("max_rarity").notNull(),
  maxMinimumLevel: integer("max_minimum_level").notNull(),
  slot: equipmentSlot(),
  includeEnhanced: boolean("include_enhanced").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique("recycling_rules_account_key_uq").on(table.accountId, table.operationKey),
  index("recycling_rules_account_idx").on(table.accountId, table.id),
  check("recycling_rules_minimum_level", sql`${table.maxMinimumLevel} >= 1`),
]);

/**
 * Instância de equipamento destruída pela reciclagem ou pela venda ao Mercador (D-315, D-317): o último estado da
 * instância e o que a conta recebeu. A linha de `equipment_instances` é removida; `inventory_movements` registra o
 * movimento `destroy` com o mesmo `equipment_id`, que por isso não tem chave estrangeira.
 */
export const equipmentDestructions = gameSchema.table("equipment_destructions", {
  equipmentId: uuid("equipment_id").primaryKey(),
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  operationId: uuid("operation_id").notNull().references(() => economyOperations.id),
  reason: text().notNull(),
  definitionId: text("definition_id").notNull(),
  definitionVersion: text("definition_version").notNull(),
  rarity: equipmentRarity().notNull(),
  enhancementLevel: integer("enhancement_level").notNull(),
  enhancementInvestedDust: bigint("enhancement_invested_dust", { mode: "bigint" }).notNull(),
  dustReturned: bigint("dust_returned", { mode: "bigint" }).notNull().default(sql`0`),
  goldReceived: bigint("gold_received", { mode: "bigint" }).notNull().default(sql`0`),
  destroyedAt: timestamp("destroyed_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("equipment_destructions_operation_idx").on(table.operationId),
  check("equipment_destructions_reason", sql`${table.reason} in ('recycle', 'npc-sale')`),
  check("equipment_destructions_amounts", sql`${table.dustReturned} >= 0 and ${table.goldReceived} >= 0`),
]);
