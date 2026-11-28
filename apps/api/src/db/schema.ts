import type { ClassId } from "@medieval-rpg/game-types";
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  pgSchema,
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
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
}, (table) => [
  uniqueIndex("characters_active_account_slot_uq").on(table.accountId, table.slot)
    .where(sql`${table.deletedAt} is null`),
  uniqueIndex("characters_active_account_class_uq").on(table.accountId, table.classId)
    .where(sql`${table.deletedAt} is null`),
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

export const characterBuilds = gameSchema.table("character_builds", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  characterId: uuid("character_id").notNull().references(() => characters.id),
  mode: buildMode().notNull(),
  revision: integer().notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  unique("character_builds_character_mode_uq").on(table.characterId, table.mode),
  check("character_builds_revision_nonnegative", sql`${table.revision} >= 0`),
]);
