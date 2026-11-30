import { z } from "zod";
import { encounterRecord } from "./activity-runner.js";

const decimal = z.string().regex(/^(0|[1-9][0-9]*)$/).transform(BigInt);
const stacks = z.array(z.object({ itemId: z.string(), quantity: decimal }));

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
});

export type SettlementSummary = z.infer<typeof settlementSummary>;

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
  private readonly consumed = new Map<string, bigint>();
  private readonly returned = new Map<string, bigint>();
  private readonly totals = { victories: 0, defeats: 0, draws: 0, interrupted: 0 };
  private level: number | null = null;
  private clears: number | null = null;

  add(summary: SettlementSummary): void {
    this.experience += summary.experience;
    this.gold += summary.gold;
    const merge = (target: Map<string, bigint>, entries: SettlementSummary["loot"]) => {
      for (const { itemId, quantity } of entries) target.set(itemId, (target.get(itemId) ?? 0n) + quantity);
    };
    merge(this.loot, summary.loot);
    merge(this.consumed, summary.consumed);
    merge(this.returned, summary.returned);
    this.equipmentGrants.push(...summary.equipmentGrants);
    if (summary.totals !== undefined) {
      this.totals.victories += summary.totals.victories;
      this.totals.defeats += summary.totals.defeats;
      this.totals.draws += summary.totals.draws;
      this.totals.interrupted += summary.totals.interrupted;
    }
    if (summary.level !== undefined) this.level = Math.max(this.level ?? 0, summary.level);
    if (summary.clears !== undefined) this.clears = (this.clears ?? 0) + summary.clears;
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
      consumed: serialize(this.consumed),
      returned: serialize(this.returned),
      ...this.totals,
      level: this.level,
      ...(this.clears === null ? {} : { clears: this.clears }),
    };
  }
}
