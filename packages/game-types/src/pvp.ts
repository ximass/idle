import type { ClassId, CombatContent, GameRules, RankedSkillLoadout, WeaponId } from "./combat-content.js";
import type { CombatPosition } from "./simulation.js";
import type { Milliseconds, PrimaryStats, StatModifier } from "./stats.js";

/** Regras versionadas de uma modalidade de arena. */
export interface PvpMatchRules {
  readonly version: string;
  /** Prazo exclusivo do combate; ao atingi-lo, a partida termina empatada. */
  readonly maxDurationMs: Milliseconds;
}

export interface PvpMatchDefinition {
  readonly rules: PvpMatchRules;
  readonly combatRules: GameRules;
  readonly content: CombatContent;
}

/** Personagem real como entra na arena: sem HP, MP ou consumíveis, que a partida não usa. */
export interface PvpTeamMember {
  readonly id: string;
  readonly classId: ClassId;
  readonly level: number;
  readonly position: CombatPosition;
  readonly allocated: PrimaryStats;
  /** Modificadores permanentes do equipamento efetivamente equipado. */
  readonly modifiers: readonly StatModifier[];
  readonly weaponId: WeaponId;
  /** Build PvP com os ranks aprendidos. */
  readonly skillLoadout: RankedSkillLoadout;
}

export type PvpTeam = readonly [PvpTeamMember, PvpTeamMember, PvpTeamMember];
