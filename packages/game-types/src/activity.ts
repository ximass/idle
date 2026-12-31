import type { ClassId, MonsterId, RankedSkillLoadout, WeaponId } from "./combat-content.js";
import type { RandomState } from "./random.js";
import type { SoloEncounterContinuity, CombatPosition, CombatResources, PveSoloInput, PveTrioInput } from "./simulation.js";
import type { EquipmentRarity } from "./equipment.js";
import type { Bps, Milliseconds, PrimaryStats, StatModifier } from "./stats.js";

export const PVE_ACTIVITY_SCHEMA_VERSION = 1;

/** XP para passar do nível L ao L+1 = coefficient × L². */
export interface ExperienceCurve {
  readonly kind: "quadratic";
  readonly coefficient: number;
}

/** Pesos em BPS, somando 10.000, na ordem de `equipmentRarities`. */
export type RarityWeights = readonly [common: Bps, uncommon: Bps, rare: Bps, epic: Bps, legendary: Bps];

export type ActivityDrop =
  | { readonly kind: "stack"; readonly itemId: string; readonly chanceBps: Bps; readonly quantity: number }
  | {
      readonly kind: "equipment";
      readonly definitionId: string;
      readonly chanceBps: Bps;
      /** Sem pesos, o item é Comum e nenhum sorteio adicional ocorre. */
      readonly rarityWeights?: RarityWeights;
    };

export interface EquipmentDrop {
  readonly definitionId: string;
  readonly rarity: EquipmentRarity;
}

export interface LocationEncounter {
  readonly monsterId: MonsterId;
  /** Inimigos adicionais, em ordem de posição, para encontros em trio. */
  readonly allies?: readonly [MonsterId, MonsterId];
  readonly weight: number;
  readonly experience: number;
  readonly gold: { readonly min: number; readonly max: number };
  readonly drops: readonly ActivityDrop[];
  /** Duração máxima do encontro (D-330); ausente usa `encounterMaxMs` das regras. */
  readonly maxDurationMs?: Milliseconds;
}

export interface LocationDefinition {
  readonly id: string;
  readonly mode: "solo" | "trio";
  readonly minimumLevel: number;
  readonly encounters: readonly [LocationEncounter, ...LocationEncounter[]];
}

/** Inimigo de uma sala em ondas: monstro e posição fixos no conteúdo (D-349). */
export interface DungeonRoomEnemy {
  readonly monsterId: MonsterId;
  /** Posição na formação inimiga; ausente vale `front`. */
  readonly position?: CombatPosition;
}

/** Sala em ondas de uma etapa de dungeon (D-349). A composição não é sorteada. */
export interface DungeonRoom {
  /** Ondas em ordem de surgimento; na mesma posição, os heróis atacam primeiro quem vem antes na lista. */
  readonly waves: readonly (readonly DungeonRoomEnemy[])[];
  readonly intervalMs: Milliseconds;
  readonly approachMs: Milliseconds;
  readonly maxAlive: number;
  readonly maxEngaged: number;
}

/** Etapa de dungeon: formação inimiga fixa, sem XP (D-290). */
export interface DungeonStage {
  readonly monsterId: MonsterId;
  /** Inimigos nas posições intermediária e de retaguarda. */
  readonly allies: readonly [MonsterId, MonsterId];
  readonly gold: { readonly min: number; readonly max: number };
  readonly drops: readonly ActivityDrop[];
  /** Duração máxima do encontro; ausente usa `encounterMaxMs` das regras. Na sala, conta desde o início dela. */
  readonly maxDurationMs?: Milliseconds;
  /**
   * Sala em ondas. Presente, define todos os inimigos do combate, e `allies` não entra nele; `monsterId` segue como
   * o monstro que identifica a etapa e precisa estar na sala (no chefe, na primeira onda). Ausente, a etapa é o
   * trio `monsterId` mais `allies`.
   */
  readonly room?: DungeonRoom;
}

/** Dungeon em trio com etapas em ordem fixa e chefe final (D-291). */
export interface DungeonDefinition {
  readonly id: string;
  readonly mode: "dungeon";
  readonly minimumLevel: number;
  readonly stages: readonly [DungeonStage, ...DungeonStage[]];
  readonly boss: DungeonStage;
}

/** Composição de um trecho (D-346): grupos sorteados pelos pesos da localidade e parâmetros das ondas. */
export interface WaveActivityRules {
  readonly waveCount: number;
  readonly minGroupSize: number;
  readonly maxGroupSize: number;
  readonly intervalMs: Milliseconds;
  readonly approachMs: Milliseconds;
  readonly maxAlive: number;
  readonly maxEngaged: number;
}

export interface PveActivityRules {
  readonly version: string;
  readonly experienceCurve: ExperienceCurve;
  readonly searchMs: Milliseconds;
  readonly encounterMaxMs: Milliseconds;
  readonly defeatRecoveryMs: Milliseconds;
  readonly maxConsecutiveFailures: number;
  readonly termination?: "death-or-supplies" | "party-consecutive-failures";
  /** Habilita o snapshot de habilidades do personagem nas expedições desta versão. */
  readonly characterSkills?: true;
  /** Expedição solo sem descanso, com recursos e recargas entre os encontros. */
  readonly continuousEncounters?: true;
  /** Expedição solo em trechos de ondas, com recompensa por abate; `encounterMaxMs` limita o trecho. */
  readonly waves?: WaveActivityRules;
  /** Dungeon: após vitória, só poções reservadas podem alterar os recursos antes do próximo encontro. */
  readonly carryDungeonResourcesAfterVictory?: true;
  /** Restaura HP e MP do trio ao concluir ou falhar uma run. */
  readonly restoreDungeonResourcesAfterRun?: true;
  /** Inicia a atividade da dungeon com HP e MP máximos em todo o trio. */
  readonly restoreDungeonResourcesOnEntry?: true;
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
    readonly duringCombat?: true;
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

export type PvePartyCharacter = PveActivityCharacter & { readonly position: CombatPosition };
export type PveParty = readonly [PvePartyCharacter, PvePartyCharacter, PvePartyCharacter];

export type PvePartyRecovery = {
  readonly characterId: string;
  readonly startedAtMs: Milliseconds;
  readonly untilMs: Milliseconds;
  readonly from: CombatResources;
};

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
      /** Somente com ondas: abates deste trecho já recompensados. */
      readonly rewardedKills?: number;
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
  readonly potionThresholdBps?: Bps;
  readonly continuity?: SoloEncounterContinuity;
  readonly random: RandomState;
}

export interface PvePartyCheckpoint extends Omit<PveActivityCheckpoint, "character" | "resources" | "phase" | "requiresReservedPotions" | "continuity"> {
  /** Somente em dungeons: etapa da run atual, de zero até a do chefe. */
  readonly stageIndex?: number;
  readonly members: readonly {
    readonly character: PveActivityCheckpoint["character"] & { readonly position: CombatPosition };
    readonly resources: CombatResources;
  }[];
  readonly phase: Exclude<PveActivityPhase, { kind: "recovering" }> |
    { readonly kind: "party-recovering"; readonly recoveries: readonly PvePartyRecovery[]; readonly untilMs: Milliseconds };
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
export interface PveEncounterRecord<Input = PveSoloInput> {
  readonly encounterIndex: number;
  readonly monsterId: MonsterId;
  readonly startedAtMs: Milliseconds;
  readonly durationMs: Milliseconds;
  readonly outcome: "victory" | "defeat" | "draw";
  /** Somente em dungeons: etapa da run em que o encontro ocorreu. */
  readonly stageIndex?: number;
  readonly input: Input;
}

export interface PvePartyBatch extends Omit<PveActivityBatch, "checkpoint" | "resources" | "level" | "experience" | "endReason" | "lastEncounter"> {
  readonly checkpoint: PvePartyCheckpoint;
  readonly members: readonly { readonly characterId: string; readonly resources: CombatResources; readonly level: number; readonly experience: bigint }[];
  readonly endReason?: "defeat-limit";
  readonly lastEncounter: PveEncounterRecord<PveTrioInput> | null;
  /** Somente em dungeons: runs concluídas com a vitória sobre o chefe. */
  readonly clears?: number;
  /** Projeção não autoritativa para o balanço; somente a última run concluída e a run aberta no lote. */
  readonly dungeonRuns?: readonly PveDungeonRunWitness[];
  readonly dungeonHighestStage?: number;
}

export interface PveDungeonRunWitness {
  readonly runStart: number;
  readonly reachedStage: number;
  readonly completedStages: readonly number[];
  readonly outcome?: "victory" | "defeat" | "draw";
  /** Primeiro encontro deste lote com uma baixa aliada; só a reprodução do trace ordena as quedas. */
  readonly firstFall?: PveEncounterRecord<PveTrioInput>;
}

export interface PveEncounterSummary extends Pick<PveEncounterRecord, "monsterId" | "startedAtMs" | "durationMs" | "outcome"> {
  /** Somente em trechos de ondas: entrada do combate, para o simulador reproduzir o trecho. */
  readonly input?: PveSoloInput;
}

export interface PveActivityBatch {
  readonly checkpoint: PveActivityCheckpoint;
  readonly resources: CombatResources;
  readonly level: number;
  readonly experience: bigint;
  readonly gold: bigint;
  readonly loot: readonly PveActivityStack[];
  readonly equipmentGrants: readonly string[];
  /** Mesmos itens e ordem de `equipmentGrants`, com a raridade sorteada. */
  readonly equipmentDrops: readonly EquipmentDrop[];
  readonly consumed: readonly PveActivityStack[];
  /** Instante em que uma regra encerrou a atividade, se ocorreu no lote. */
  readonly endedAtMs: Milliseconds | null;
  readonly endReason?: "death" | "supplies";
  readonly totals: PveActivityTotals;
  readonly lastEncounter: PveEncounterRecord | null;
  /** Resumos ordenados do lote, quando solicitados pelo simulador. */
  readonly encounters?: readonly PveEncounterSummary[];
}
