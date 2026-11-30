import type { ClassId, MonsterId, RankedSkillLoadout, WeaponId } from "./combat-content.js";
import type { RandomState } from "./random.js";
import type { CombatResources, PveSoloInput } from "./simulation.js";
import type { Bps, Milliseconds, PrimaryStats, StatModifier } from "./stats.js";

export const PVE_ACTIVITY_SCHEMA_VERSION = 1;

/** XP para passar do nível L ao L+1 = coefficient × L². */
export interface ExperienceCurve {
  readonly kind: "quadratic";
  readonly coefficient: number;
}

export type ActivityDrop =
  | { readonly kind: "stack"; readonly itemId: string; readonly chanceBps: Bps; readonly quantity: number }
  | { readonly kind: "equipment"; readonly definitionId: string; readonly chanceBps: Bps };

export interface LocationEncounter {
  readonly monsterId: MonsterId;
  readonly weight: number;
  readonly experience: number;
  readonly gold: { readonly min: number; readonly max: number };
  readonly drops: readonly ActivityDrop[];
}

export interface LocationDefinition {
  readonly id: string;
  readonly mode: "solo";
  readonly minimumLevel: number;
  readonly encounters: readonly [LocationEncounter, ...LocationEncounter[]];
}

export interface PveActivityRules {
  readonly version: string;
  readonly experienceCurve: ExperienceCurve;
  readonly searchMs: Milliseconds;
  readonly encounterMaxMs: Milliseconds;
  readonly defeatRecoveryMs: Milliseconds;
  readonly maxConsecutiveFailures: number;
  readonly termination?: "death-or-supplies";
  /** Habilita o snapshot de habilidades do personagem nas expedições desta versão. */
  readonly characterSkills?: true;
  readonly rest: {
    readonly hpBelowBps: Bps;
    readonly mpBelowBps: Bps;
    /** Fração do máximo restaurada por segundo, em BPS. */
    readonly regenBpsPerSecond: Bps;
  };
  readonly potion: {
    readonly itemId: string;
    readonly hpBelowBps: Bps;
    readonly healBps: Bps;
  };
}

export interface PveActivityCharacter {
  readonly id: string;
  readonly classId: ClassId;
  readonly level: number;
  readonly experience: bigint;
  readonly allocated: PrimaryStats;
  /** Modificadores permanentes de equipamento, fixos durante a atividade. */
  readonly modifiers: readonly StatModifier[];
  readonly weaponId: WeaponId;
  readonly skillLoadout?: RankedSkillLoadout;
  /** `null` começa com HP e MP máximos. */
  readonly resources: CombatResources | null;
}

export type PveActivityPhase =
  /** Avalia poção, descanso ou recuperação antes do próximo encontro. */
  | { readonly kind: "ready"; readonly atMs: Milliseconds }
  | { readonly kind: "searching"; readonly untilMs: Milliseconds }
  | {
      /** Interpolação linear até HP e MP máximos; `defeat` marca a recuperação após derrota. */
      readonly kind: "recovering";
      readonly cause: "rest" | "defeat";
      readonly startedAtMs: Milliseconds;
      readonly untilMs: Milliseconds;
      readonly from: CombatResources;
    }
  | {
      readonly kind: "fighting";
      readonly startedAtMs: Milliseconds;
      readonly monsterId: MonsterId;
      readonly encounterIndex: number;
      /** Checkpoint JSON do combate em andamento, conforme a M1.09. */
      readonly combat: unknown;
    }
  | { readonly kind: "ended"; readonly atMs: Milliseconds };

/** Estado JSON da atividade no início de `processedMs`. BigInt usa string decimal. */
export interface PveActivityCheckpoint {
  readonly schemaVersion: typeof PVE_ACTIVITY_SCHEMA_VERSION;
  readonly activityVersion: string;
  readonly locationId: string;
  readonly seed: string;
  readonly processedMs: Milliseconds;
  readonly character: Omit<PveActivityCharacter, "experience" | "resources"> & {
    readonly experience: string;
  };
  readonly resources: CombatResources;
  readonly phase: PveActivityPhase;
  readonly nextEncounterIndex: number;
  readonly consecutiveFailures: number;
  readonly requiresReservedPotions?: boolean;
  readonly random: RandomState;
}

export interface PveActivityStack {
  readonly itemId: string;
  readonly quantity: bigint;
}

export interface PveActivityTotals {
  readonly victories: number;
  readonly defeats: number;
  readonly draws: number;
  readonly interrupted: number;
}

/**
 * Último encontro iniciado e concluído no lote. A entrada permite ao servidor reproduzir o combate
 * com trace; contém a semente derivada e não deve ser enviada ao cliente.
 */
export interface PveEncounterRecord {
  readonly encounterIndex: number;
  readonly monsterId: MonsterId;
  readonly startedAtMs: Milliseconds;
  readonly durationMs: Milliseconds;
  readonly outcome: "victory" | "defeat" | "draw";
  readonly input: PveSoloInput;
}

export interface PveActivityBatch {
  readonly checkpoint: PveActivityCheckpoint;
  readonly resources: CombatResources;
  readonly level: number;
  readonly experience: bigint;
  readonly gold: bigint;
  readonly loot: readonly PveActivityStack[];
  readonly equipmentGrants: readonly string[];
  readonly consumed: readonly PveActivityStack[];
  /** Instante em que uma regra encerrou a atividade, se ocorreu no lote. */
  readonly endedAtMs: Milliseconds | null;
  readonly endReason?: "death" | "supplies";
  readonly totals: PveActivityTotals;
  readonly lastEncounter: PveEncounterRecord | null;
}
