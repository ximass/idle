import { classIds, type PveSoloInput, type PveTrioInput } from "@medieval-rpg/game-types";
import { z } from "zod";

const count = z.int().nonnegative();
const id = z.string().min(1);

const primaryStats = z.strictObject({
  strength: count, intelligence: count, vitality: count, agility: count, spirit: count,
});

const secondaryStats = z.strictObject({
  maxHp: count, maxMp: count, physicalAttack: count, magicAttack: count, physicalDefense: count, magicDefense: count,
  attackSpeedBonusBps: count, evasionChanceBps: count, healingPower: count, manaRegenBpsPerSecond: count,
  criticalChanceBps: count, blockChanceBps: count,
});

const ranked = { skillId: id, rank: z.int().positive() };

const build = z.strictObject({
  weaponId: id,
  actions: z.array(z.strictObject({
    ...ranked,
    condition: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("always") }),
      z.strictObject({ kind: z.enum(["self-hp-below", "ally-hp-below"]), thresholdBps: count }),
    ]),
  })),
  passives: z.array(z.strictObject(ranked)),
});

const combatant = {
  id, level: z.int().positive(), position: z.enum(["front", "middle", "rear"]), primaryStats, secondaryStats,
  resources: z.strictObject({ hp: count, mp: count }), build,
};

export const versionsInput = z.strictObject({ engineVersion: id, contentVersion: id, schemaVersion: z.int().nonnegative() });

const quantity = z.string().regex(/^(0|[1-9][0-9]*)$/).transform(BigInt);

/**
 * Forma da entrada de PvE gravada na liquidação (JSON puro). A estrutura é validada aqui, na
 * fronteira do banco; o motor revalida o conteúdo (catálogo, limites, versões) ao simular.
 */
export const characterSnapshotInput = z.strictObject({ ...combatant, kind: z.literal("character"), classId: z.enum(classIds) });
const enemy = z.strictObject({ ...combatant, kind: z.literal("monster"), monsterId: id });
const encounterInput: z.ZodType<PveSoloInput | PveTrioInput, unknown> = z.discriminatedUnion("mode", [
  z.strictObject({
    mode: z.literal("pve-solo"), players: z.tuple([characterSnapshotInput]), enemies: z.tuple([enemy], enemy),
    versions: versionsInput,
    seed: id, maxDurationMs: z.int().positive(),
    consumables: z.array(z.strictObject({ itemId: id, quantity })),
  }),
  z.strictObject({
    mode: z.literal("pve-trio"), players: z.tuple([characterSnapshotInput, characterSnapshotInput, characterSnapshotInput]), enemies: z.tuple([enemy], enemy),
    versions: versionsInput,
    seed: id, maxDurationMs: z.int().positive(),
    consumables: z.array(z.strictObject({ itemId: id, quantity })),
  }),
]);

/** Registro de encontro persistido que não tem a forma esperada. */
export class InvalidEncounterInputError extends Error {
  constructor(readonly issues: string) {
    super(`Entrada de encontro gravada inválida: ${issues}`);
    this.name = "InvalidEncounterInputError";
  }
}

export function readEncounterInput(value: unknown): PveSoloInput | PveTrioInput {
  const parsed = encounterInput.safeParse(value);
  if (!parsed.success) throw new InvalidEncounterInputError(z.prettifyError(parsed.error));
  return parsed.data;
}
