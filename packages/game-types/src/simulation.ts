import type {
  ClassId,
  CombatBuild,
  DamageType,
  MonsterId,
  SkillId,
  TimedEffect,
  VersionRef,
} from "./combat-content.js";
import type { Milliseconds, PrimaryStats, SecondaryStats } from "./stats.js";
import type { TimelineLimits } from "./timeline.js";

export type CombatantId = string;
export type ConsumableId = string;
export type CombatPosition = "front" | "middle" | "rear";

export interface CombatResources {
  readonly hp: number;
  readonly mp: number;
}

interface CombatantSnapshotBase {
  readonly id: CombatantId;
  readonly level: number;
  readonly position: CombatPosition;
  readonly primaryStats: PrimaryStats;
  /** Atributos efetivos de entrada, incluindo equipamento já aplicado. */
  readonly secondaryStats: SecondaryStats;
  readonly resources: CombatResources;
  readonly build: CombatBuild;
}

export interface CharacterSnapshot extends CombatantSnapshotBase {
  readonly kind: "character";
  readonly classId: ClassId;
}

export interface MonsterSnapshot extends CombatantSnapshotBase {
  readonly kind: "monster";
  readonly monsterId: MonsterId;
}

export type CombatantSnapshot = CharacterSnapshot | MonsterSnapshot;

interface SimulationInputBase {
  readonly versions: VersionRef;
  /** Texto literal com 1 a 255 unidades UTF-16, validado pelo PRNG. */
  readonly seed: string;
  readonly maxDurationMs: Milliseconds;
}

export interface ReservedConsumable {
  readonly itemId: ConsumableId;
  readonly quantity: bigint;
}

type CharacterTrio = readonly [CharacterSnapshot, CharacterSnapshot, CharacterSnapshot];

interface PveInputBase extends SimulationInputBase {
  readonly enemies: readonly [MonsterSnapshot, ...MonsterSnapshot[]];
  readonly consumables: readonly ReservedConsumable[];
  readonly autoPotion?: AutoPotion;
  /** Surgimento em ondas (D-346). Só o motor de ondas aceita; ausente, todos começam em campo. */
  readonly waves?: WavePlan;
}

export interface WavePlan {
  /** IDs de `enemies`, em ordem de onda. Cada inimigo aparece exatamente uma vez. */
  readonly waves: readonly (readonly CombatantId[])[];
  readonly intervalMs: Milliseconds;
  readonly approachMs: Milliseconds;
  readonly maxAlive: number;
  readonly maxEngaged: number;
}

export interface AutoPotion {
  readonly itemId: ConsumableId;
  readonly thresholdBps: number;
  readonly healBps: number;
}

/** Estado que complementa os recursos no limite entre dois encontros solo. */
export interface SoloEncounterContinuity {
  readonly manaResidue: string;
  readonly nextActionMs: Milliseconds | null;
  readonly actionsMs: readonly Milliseconds[];
  readonly triggersMs: readonly Milliseconds[];
}

export interface PveSoloInput extends PveInputBase {
  readonly mode: "pve-solo";
  readonly players: readonly [CharacterSnapshot];
  /** `null` habilita a continuidade no primeiro encontro, sem estado herdado. */
  readonly continuity?: SoloEncounterContinuity | null;
}

export interface PveTrioInput extends PveInputBase {
  readonly mode: "pve-trio";
  readonly players: CharacterTrio;
}

export interface PvpTrioInput extends SimulationInputBase {
  readonly mode: "pvp-trio";
  readonly attackers: CharacterTrio;
  readonly defenders: CharacterTrio;
  readonly consumables?: never;
}

export type SimulationInput = PveSoloInput | PveTrioInput | PvpTrioInput;

/** Entrada exclusiva do executor de diagnóstico. */
export interface DiagnosticDuelInput extends SimulationInputBase {
  readonly attacker: CombatantSnapshot;
  readonly defender: CombatantSnapshot;
  readonly consumables?: never;
}

export interface SimulationOptions {
  readonly trace?: boolean;
  readonly eventLimits?: TimelineLimits;
  /** Inclui o tempo sob controle nas métricas do motor com habilidades. */
  readonly measureControl?: boolean;
}

export type CombatSide = "players" | "enemies" | "attackers" | "defenders";

export type CombatOutcome =
  | { readonly kind: "victory"; readonly winner: CombatSide }
  | { readonly kind: "draw" };

export interface CombatantMetrics {
  readonly combatantId: CombatantId;
  readonly basicAttacks: number;
  readonly hits: number;
  readonly criticalHits: number;
  readonly blocks: number;
  /** Total efetivo sem overkill, em string decimal canônica. */
  readonly damageDealt: string;
  readonly damageReceived: string;
  readonly skillsCast?: number;
  readonly manaSpent?: string;
  readonly healingDone?: string;
  readonly overheal?: string;
  readonly damageAbsorbed?: string;
  /** Tempo sob atordoamento ou provocação efetiva, sem somar sobreposições. */
  readonly controlledMs?: Milliseconds;
}

export type CombatTraceEvent =
  | {
      readonly kind: "basic-attack";
      readonly atMs: Milliseconds;
      readonly attackerId: CombatantId;
      readonly targetId: CombatantId;
      readonly damageType: Exclude<DamageType, "true">;
      readonly hit: boolean;
      readonly critical: boolean;
      readonly blocked: boolean;
      readonly resolvedDamage: number;
      readonly effectiveDamage: number;
      readonly absorbedDamage?: number;
    }
  | {
      readonly kind: "skill";
      readonly stage: "start" | "complete" | "fizzle" | "interrupted" | "trigger";
      readonly atMs: Milliseconds;
      readonly actorId: CombatantId;
      readonly targetId: CombatantId;
      readonly skillId: SkillId;
      readonly manaCost?: number;
    }
  | {
      readonly kind: "skill-damage";
      readonly atMs: Milliseconds;
      readonly attackerId: CombatantId;
      readonly targetId: CombatantId;
      readonly skillId: SkillId;
      readonly damageType: DamageType;
      readonly hit: boolean;
      readonly critical: boolean;
      readonly blocked: boolean;
      readonly resolvedDamage: number;
      readonly effectiveDamage: number;
      readonly absorbedDamage: number;
    }
  | {
      readonly kind: "heal";
      readonly atMs: Milliseconds;
      readonly sourceId: CombatantId;
      readonly targetId: CombatantId;
      readonly skillId: SkillId;
      readonly effectiveHealing: number;
      readonly overheal: number;
    }
  | {
      readonly kind: "status";
      readonly change: "applied" | "expired" | "dispelled" | "replaced" | "depleted" | "resisted";
      readonly atMs: Milliseconds;
      readonly sourceId: CombatantId;
      readonly targetId: CombatantId;
      readonly skillId: SkillId;
      readonly effect: TimedEffect["kind"];
      readonly durationMs?: Milliseconds;
    }
  | {
      readonly kind: "potion";
      readonly atMs: Milliseconds;
      readonly targetId: CombatantId;
      readonly itemId: ConsumableId;
      readonly effectiveHealing: number;
    }
  | {
      readonly kind: "knockout";
      readonly atMs: Milliseconds;
      readonly combatantId: CombatantId;
    }
  | {
      readonly kind: "presence";
      readonly change: "spawn" | "arrive" | "engage";
      readonly atMs: Milliseconds;
      readonly combatantId: CombatantId;
      /** Índice da onda em `WavePlan.waves`, a partir de zero. */
      readonly wave: number;
    };

export type SimulationResult =
  | {
      readonly status: "completed";
      readonly versions: VersionRef;
      readonly outcome: CombatOutcome;
      readonly durationMs: Milliseconds;
      readonly finalResources: readonly (CombatResources & { readonly combatantId: CombatantId })[];
      readonly continuity?: SoloEncounterContinuity;
      readonly potionsUsed?: string;
      /** Somente com ondas: inimigos derrotados, na ordem das quedas. */
      readonly defeated?: readonly CombatantId[];
      readonly metrics: {
        readonly processedEvents: number;
        readonly combatants: readonly CombatantMetrics[];
      };
      readonly trace?: readonly CombatTraceEvent[];
    }
  | {
      readonly status: "technical-failure";
      readonly reason: "invalid-input" | "incompatible-versions" | "event-limit" | "numeric-limit";
      readonly message: string;
    };
