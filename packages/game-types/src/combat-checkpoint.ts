import type { SkillId } from "./combat-content.js";
import type { RandomState } from "./random.js";
import type {
  CombatantId,
  CombatantMetrics,
  CombatResources,
  CombatTraceEvent,
  DiagnosticDuelInput,
  PveSoloInput,
  PveTrioInput,
  PvpTrioInput,
  ReservedConsumable,
  SimulationInput,
  SimulationResult,
} from "./simulation.js";
import type { Milliseconds } from "./stats.js";
import type { TimelineSnapshot } from "./timeline.js";

export const COMBAT_CHECKPOINT_SCHEMA_VERSION = 1;

type DiagnosticAdvanceInput = DiagnosticDuelInput & { readonly mode: "diagnostic-duel" };

export type CombatAdvanceInput = SimulationInput | DiagnosticAdvanceInput;

type JsonPveInput<Input extends PveSoloInput | PveTrioInput> = Omit<Input, "consumables"> & {
  readonly consumables: readonly (Omit<ReservedConsumable, "quantity"> & {
    readonly quantity: string;
  })[];
};

export type CombatCheckpointInput =
  | JsonPveInput<PveSoloInput>
  | JsonPveInput<PveTrioInput>
  | PvpTrioInput
  | DiagnosticAdvanceInput;

export type CombatEvent =
  /** Em `wave`, `actorId` é o primeiro inimigo da onda aguardada; em `arrive`, quem chega. */
  | { readonly kind: "action" | "cast" | "arrive" | "wave"; readonly actorId: CombatantId }
  | { readonly kind: "expire" | "tick"; readonly actorId: CombatantId; readonly statusKey: string }
  | {
      readonly kind: "trigger";
      readonly actorId: CombatantId;
      readonly targetId: CombatantId;
      readonly index: number;
    };

export interface CombatStatusCheckpoint {
  readonly sourceId: CombatantId;
  readonly skillId: SkillId;
  readonly effectIndex: number;
  readonly stackIndex?: number;
  readonly expiresAtMs: Milliseconds;
  readonly expiresSequence: number | null;
  readonly tickSequence: number | null;
  readonly barrierRemaining: number;
}

export interface CombatantCheckpoint extends CombatResources {
  readonly combatantId: CombatantId;
  readonly manaResidue: string;
  readonly damageResidues: readonly (readonly [CombatantId, string])[];
  readonly healResidues: readonly (readonly [CombatantId, string])[];
  readonly actionReadyAtMs: readonly Milliseconds[];
  readonly triggerReadyAtMs: readonly Milliseconds[];
  /** A ordem preserva quais efeitos são consumidos primeiro. */
  readonly statuses: readonly CombatStatusCheckpoint[];
  readonly nextActionSequence: number | null;
  readonly nextActionAtMs?: Milliseconds;
  readonly waitingForStun: boolean;
  readonly cast: {
    readonly skillId: SkillId;
    readonly targetId: CombatantId;
    readonly completesAtMs: Milliseconds;
    readonly sequence: number | null;
  } | null;
  readonly lastControlAtMs: Milliseconds | null;
  readonly resistanceBps: number;
  /** Somente com ondas: evento de chegada de um inimigo que ainda se aproxima. */
  readonly arriveSequence?: number;
  /** Somente com ondas: janela pronta aguardando o próximo alvo. */
  readonly waitingForTarget?: true;
  readonly metrics: Required<Omit<CombatantMetrics, "combatantId">>;
}

export interface WaveCheckpoint {
  /** Instante de surgimento de cada onda já surgida. */
  readonly spawnTimesMs: readonly Milliseconds[];
  /** Temporizador da próxima onda; `null` depois de disparar, sem onda restante ou além do prazo. */
  readonly timerSequence: number | null;
  /** Inimigos derrotados, na ordem das quedas. */
  readonly defeated: readonly CombatantId[];
}

/** Estado interno JSON de um combate em andamento, no início de um instante. */
export interface CombatCheckpoint {
  readonly schemaVersion: typeof COMBAT_CHECKPOINT_SCHEMA_VERSION;
  readonly initialInput: CombatCheckpointInput;
  readonly timeline: TimelineSnapshot<CombatEvent>;
  readonly random: RandomState;
  readonly combatants: readonly CombatantCheckpoint[];
  readonly measureControl: boolean;
  readonly potionsUsed?: string;
  readonly waves?: WaveCheckpoint;
}

export type CombatAdvanceResult =
  | SimulationResult
  | {
      readonly status: "in-progress";
      readonly checkpoint: CombatCheckpoint;
      readonly trace?: readonly CombatTraceEvent[];
    };
