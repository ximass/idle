import type { ClassId, CombatBuild, MonsterId, VersionRef } from "./combat-content.js";
import type { Milliseconds, PrimaryStats, SecondaryStats } from "./stats.js";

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
}

export interface PveSoloInput extends PveInputBase {
  readonly mode: "pve-solo";
  readonly players: readonly [CharacterSnapshot];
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

export type CombatSide = "players" | "enemies" | "attackers" | "defenders";

export type CombatOutcome =
  | { readonly kind: "victory"; readonly winner: CombatSide }
  | { readonly kind: "draw" };

export type SimulationResult =
  | {
      readonly status: "completed";
      readonly versions: VersionRef;
      readonly outcome: CombatOutcome;
      readonly durationMs: Milliseconds;
      readonly finalResources: readonly (CombatResources & { readonly combatantId: CombatantId })[];
    }
  | {
      readonly status: "technical-failure";
      readonly reason: "invalid-input" | "incompatible-versions" | "event-limit";
      readonly message: string;
    };
