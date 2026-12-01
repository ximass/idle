import { type ClassId, type CombatPosition, equipmentRarities, equipmentSlots, type SkillLoadout } from "@medieval-rpg/game-types";
import { sql } from "drizzle-orm";
import {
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
});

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
  name: varchar({ length: 32 }).notNull(),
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
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  definitionId: text("definition_id").notNull(),
  definitionVersion: text("definition_version").notNull(),
  // Sem regra de sorteio aprovada, toda concessão atual é Comum.
  rarity: equipmentRarity().notNull().default("common"),
}, (table) => [
  unique("equipment_instances_account_id_uq").on(table.accountId, table.id),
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

export const economyOperationKind = gameSchema.enum("economy_operation_kind", ["assets", "equip", "character-delete", "activity-start", "character-reset"]);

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

export const inventoryMovementKind = gameSchema.enum("inventory_movement_kind", ["stack", "grant", "equip", "unequip"]);

export const inventoryMovements = gameSchema.table("inventory_movements", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  operationId: uuid("operation_id").notNull().references(() => economyOperations.id),
  kind: inventoryMovementKind().notNull(),
  itemId: text("item_id"),
  quantity: bigint({ mode: "bigint" }),
  quantityAfter: bigint("quantity_after", { mode: "bigint" }),
  equipmentId: uuid("equipment_id").references(() => equipmentInstances.id),
  characterId: uuid("character_id").references(() => characters.id),
  slot: equipmentSlot(),
}, (table) => [
  index("inventory_movements_operation_idx").on(table.operationId),
  check("inventory_movements_valid_fields", sql`case ${table.kind}
    when 'stack' then ${table.itemId} is not null and ${table.quantity} is not null and ${table.quantity} <> 0
      and ${table.quantityAfter} is not null and ${table.quantityAfter} >= 0
      and ${table.equipmentId} is null and ${table.characterId} is null and ${table.slot} is null
    when 'grant' then ${table.itemId} is null and ${table.quantity} is null and ${table.quantityAfter} is null
      and ${table.equipmentId} is not null and ${table.characterId} is null and ${table.slot} is null
    else ${table.itemId} is null and ${table.quantity} is null and ${table.quantityAfter} is null
      and ${table.equipmentId} is not null and ${table.characterId} is not null and ${table.slot} is not null
    end`),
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

export const activityEndReason = gameSchema.enum("activity_end_reason", ["death", "supplies", "offline-limit", "stopped", "time-limit", "defeat-limit"]);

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
