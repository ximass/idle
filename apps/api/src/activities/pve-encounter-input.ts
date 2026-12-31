import { BPS_SCALE, classIds, type PveSoloInput, type PveTrioInput } from "@medieval-rpg/game-types";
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

const decimal = z.string().regex(/^(0|[1-9][0-9]*)$/);
const quantity = decimal.transform(BigInt);

/**
 * Forma da entrada de PvE gravada na liquidação (JSON puro). A estrutura é validada aqui, na
 * fronteira do banco; o motor revalida o conteúdo (catálogo, limites, versões) ao simular.
 */
export const characterSnapshotInput = z.strictObject({ ...combatant, kind: z.literal("character"), classId: z.enum(classIds) });
const enemy = z.strictObject({ ...combatant, kind: z.literal("monster"), monsterId: id });
const positiveBps = z.int().min(1).max(BPS_SCALE);
const autoPotion = z.strictObject({ itemId: id, thresholdBps: positiveBps, healBps: positiveBps }).optional();
/** Plano de ondas (D-346); o motor confere a cobertura dos inimigos, o limite em campo e a versão. */
const positiveCount = z.int().positive();
const waves = z.strictObject({
  waves: z.array(z.array(id).min(1)).min(1),
  intervalMs: positiveCount, approachMs: positiveCount, maxAlive: positiveCount, maxEngaged: positiveCount,
}).optional();
const encounterInput = z.discriminatedUnion("mode", [
  z.strictObject({
    mode: z.literal("pve-solo"), players: z.tuple([characterSnapshotInput]), enemies: z.tuple([enemy], enemy),
    versions: versionsInput,
    seed: id, maxDurationMs: z.int().positive(),
    consumables: z.array(z.strictObject({ itemId: id, quantity })),
    autoPotion,
    continuity: z.strictObject({
      manaResidue: decimal, nextActionMs: count.nullable(), actionsMs: z.array(count), triggersMs: z.array(count),
    }).nullable().optional(),
    waves,
  }),
  z.strictObject({
    mode: z.literal("pve-trio"), players: z.tuple([characterSnapshotInput, characterSnapshotInput, characterSnapshotInput]), enemies: z.tuple([enemy], enemy),
    versions: versionsInput,
    seed: id, maxDurationMs: z.int().positive(),
    consumables: z.array(z.strictObject({ itemId: id, quantity })),
    autoPotion,
    // Salas de dungeon (D-349).
    waves,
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
  const { autoPotion, ...input } = parsed.data;
  const policy = autoPotion === undefined ? {} : { autoPotion };
  if (input.mode === "pve-trio") {
    const { waves, ...trio } = input;
    return { ...trio, ...policy, ...(waves === undefined ? {} : { waves }) };
  }
  const { continuity, waves, ...solo } = input;
  return { ...solo, ...policy, ...(continuity === undefined ? {} : { continuity }), ...(waves === undefined ? {} : { waves }) };
}
