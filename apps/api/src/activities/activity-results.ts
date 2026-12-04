import { equipmentRarity, type ActivityResult } from "@medieval-rpg/contracts";
import { type ProfessionId, professionIds } from "@medieval-rpg/game-types";
import { z } from "zod";
import { equipmentDefinition, instanceModifiers } from "../economy/equipment-definition.js";
import { encounterRecord } from "./activity-runner.js";

const decimal = z.string().regex(/^(0|[1-9][0-9]*)$/).transform(BigInt);
const stacks = z.array(z.object({ itemId: z.string(), quantity: decimal }));

const professionSummary = z.object({
  kind: z.enum(["gathering", "crafting"]),
  cycles: z.int().nonnegative().optional(),
  units: z.int().nonnegative().optional(),
  completed: z.array(z.object({ recipeId: z.string(), units: z.int().positive() })),
  progress: z.array(z.object({
    professionId: z.enum(professionIds), experience: decimal, levelBefore: z.int().positive(), level: z.int().positive(),
  })),
  goldConsumed: decimal,
  goldReturned: decimal,
  learnedRecipes: z.array(z.string()),
});

/** Resumo gravado por `settleBatch` em cada liquidação. */
export const settlementSummary = z.object({
  experience: decimal,
  gold: decimal,
  loot: stacks,
  equipmentGrants: z.array(z.string()),
  consumed: stacks,
  returned: stacks,
  level: z.int().positive().optional(),
  members: z.array(z.object({ characterId: z.uuidv7(), experience: decimal, level: z.int().positive() })).length(3).optional(),
  totals: z.object({
    victories: z.int().nonnegative(), defeats: z.int().nonnegative(),
    draws: z.int().nonnegative(), interrupted: z.int().nonnegative(),
  }).optional(),
  clears: z.int().nonnegative().optional(),
  replay: encounterRecord.optional(),
  /** Liquidações de coleta e fabricação (M4.01). */
  profession: professionSummary.optional(),
});

export const settledEquipmentSchema = z.array(z.object({
  definitionId: z.string(),
  definitionVersion: z.string(),
  rarity: equipmentRarity,
}));

export type SettlementSummary = z.infer<typeof settlementSummary> & {
  equipmentDrops?: z.infer<typeof settledEquipmentSchema>;
};
type EquipmentDrop = NonNullable<ActivityResult["equipmentDrops"]>[number];

/**
 * Soma das liquidações de profissão. Não tem tipo: um personagem pode coletar e fabricar na mesma janela, e
 * `cycles` (coleta) e `units` (fabricação) coexistem.
 */
interface ProfessionTotal {
  cycles: number | null;
  units: number | null;
  completed: Map<string, number>;
  progress: Map<ProfessionId, { experience: bigint; levelBefore: number; level: number }>;
  goldConsumed: bigint;
  goldReturned: bigint;
  learnedRecipes: Set<string>;
}

export function forCharacter(summary: SettlementSummary, characterId: string, includePartyAssets: boolean): SettlementSummary {
  if (summary.members === undefined) return summary;
  const member = summary.members.find((member) => member.characterId === characterId);
  if (member === undefined) throw new Error("Personagem ausente na liquidação do trio.");
  const { experience, level } = member;
  return includePartyAssets ? { ...summary, experience, level }
    : { experience, level, gold: 0n, loot: [], equipmentGrants: [], consumed: [], returned: [] };
}

/** Soma de liquidações, serializada com strings decimais. */
export class ResultAccumulator {
  private experience = 0n;
  private gold = 0n;
  private readonly loot = new Map<string, bigint>();
  private readonly equipmentGrants: string[] = [];
  private readonly equipmentDrops = new Map<string, EquipmentDrop>();
  private readonly consumed = new Map<string, bigint>();
  private readonly returned = new Map<string, bigint>();
  private readonly totals = { victories: 0, defeats: 0, draws: 0, interrupted: 0 };
  private level: number | null = null;
  private clears: number | null = null;
  private profession: ProfessionTotal | null = null;

  add(summary: SettlementSummary): void {
    this.experience += summary.experience;
    this.gold += summary.gold;
    const merge = (target: Map<string, bigint>, entries: SettlementSummary["loot"]) => {
      for (const { itemId, quantity } of entries) target.set(itemId, (target.get(itemId) ?? 0n) + quantity);
    };
    merge(this.loot, summary.loot);
    merge(this.consumed, summary.consumed);
    merge(this.returned, summary.returned);
    const remaining = new Map<string, number>();
    for (const id of summary.equipmentGrants) {
      this.equipmentGrants.push(id);
      remaining.set(id, (remaining.get(id) ?? 0) + 1);
    }
    for (const drop of summary.equipmentDrops ?? []) {
      const { definitionId, definitionVersion, rarity } = drop;
      const quantity = remaining.get(definitionId) ?? 0;
      if (quantity === 0) continue;
      remaining.set(definitionId, quantity - 1);
      const key = JSON.stringify([definitionId, definitionVersion, rarity]);
      const existing = this.equipmentDrops.get(key);
      if (existing !== undefined) {
        existing.quantity += 1;
        continue;
      }
      const definition = equipmentDefinition(drop);
      this.equipmentDrops.set(key, {
        definitionId, definitionVersion, rarity, quantity: 1,
        details: definition === undefined ? null : {
          slot: definition.slot, minimumLevel: definition.minimumLevel, classes: [...definition.classes],
          modifiers: instanceModifiers(drop) ?? [],
        },
      });
    }
    for (const [definitionId, quantity] of remaining) {
      if (quantity === 0) continue;
      const key = JSON.stringify([definitionId]);
      const existing = this.equipmentDrops.get(key);
      if (existing === undefined) {
        this.equipmentDrops.set(key, { definitionId, definitionVersion: null, rarity: null, quantity, details: null });
      }
      else existing.quantity += quantity;
    }
    if (summary.totals !== undefined) {
      this.totals.victories += summary.totals.victories;
      this.totals.defeats += summary.totals.defeats;
      this.totals.draws += summary.totals.draws;
      this.totals.interrupted += summary.totals.interrupted;
    }
    if (summary.level !== undefined) this.level = Math.max(this.level ?? 0, summary.level);
    if (summary.clears !== undefined) this.clears = (this.clears ?? 0) + summary.clears;
    if (summary.profession !== undefined) this.addProfession(summary.profession);
  }

  private addProfession(summary: NonNullable<SettlementSummary["profession"]>): void {
    const total: ProfessionTotal = this.profession ?? {
      cycles: null, units: null, completed: new Map(), progress: new Map(),
      goldConsumed: 0n, goldReturned: 0n, learnedRecipes: new Set(),
    };
    if (summary.cycles !== undefined) total.cycles = (total.cycles ?? 0) + summary.cycles;
    if (summary.units !== undefined) total.units = (total.units ?? 0) + summary.units;
    for (const { recipeId, units } of summary.completed) total.completed.set(recipeId, (total.completed.get(recipeId) ?? 0) + units);
    for (const { professionId, experience, levelBefore, level } of summary.progress) {
      const previous = total.progress.get(professionId);
      total.progress.set(professionId, previous === undefined ? { experience, levelBefore, level } : {
        experience: previous.experience + experience, levelBefore: Math.min(previous.levelBefore, levelBefore),
        level: Math.max(previous.level, level),
      });
    }
    total.goldConsumed += summary.goldConsumed;
    total.goldReturned += summary.goldReturned;
    for (const recipeId of summary.learnedRecipes) total.learnedRecipes.add(recipeId);
    this.profession = total;
  }

  toJSON() {
    const serialize = (entries: Map<string, bigint>) => [...entries]
      .toSorted(([a], [b]) => (a < b ? -1 : 1))
      .map(([itemId, quantity]) => ({ itemId, quantity: quantity.toString() }));
    return {
      experience: this.experience.toString(),
      gold: this.gold.toString(),
      loot: serialize(this.loot),
      equipmentGrants: this.equipmentGrants.toSorted(),
      equipmentDrops: [...this.equipmentDrops].toSorted(([a], [b]) => a.localeCompare(b, "en")).map(([, drop]) => ({ ...drop })),
      consumed: serialize(this.consumed),
      returned: serialize(this.returned),
      ...this.totals,
      level: this.level,
      ...(this.clears === null ? {} : { clears: this.clears }),
      ...(this.profession === null ? {} : { profession: this.professionJson(this.profession) }),
    };
  }

  private professionJson(total: ProfessionTotal) {
    return {
      ...(total.cycles === null ? {} : { cycles: total.cycles }),
      ...(total.units === null ? {} : { units: total.units }),
      completed: [...total.completed].toSorted(([a], [b]) => (a < b ? -1 : 1)).map(([recipeId, units]) => ({ recipeId, units })),
      progress: [...total.progress].toSorted(([a], [b]) => professionIds.indexOf(a) - professionIds.indexOf(b))
        .map(([professionId, { experience, levelBefore, level }]) => ({ professionId, experience: experience.toString(), levelBefore, level })),
      goldConsumed: total.goldConsumed.toString(),
      goldReturned: total.goldReturned.toString(),
      learnedRecipes: [...total.learnedRecipes].toSorted(),
    };
  }
}
