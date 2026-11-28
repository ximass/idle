import type {
  Bps,
  Milliseconds,
  PrimaryStats,
  SaturatingBpsFormula,
  SecondaryStatFormulas,
  SecondaryStats,
  StatModifier,
} from "./stats.js";

export const classIds = Object.freeze([
  "warrior",
  "archer",
  "mage",
  "rogue",
  "cleric",
  "paladin",
] as const);

export const MAX_SKILL_RANK = 5;

export type ClassId = (typeof classIds)[number];
export type SpecializationId = string;
export type WeaponId = string;
export type SkillId = string;
export type MonsterId = string;
export type DamageType = "physical" | "magic" | "true";

export interface VersionRef {
  readonly engineVersion: string;
  readonly contentVersion: string;
  readonly schemaVersion: number;
}

export interface CharacterDefinition {
  readonly id: ClassId;
  readonly baseStats: PrimaryStats;
  readonly growthPerLevel: PrimaryStats;
  readonly specializations: readonly [SpecializationId, SpecializationId, SpecializationId];
}

export interface WeaponProfile {
  readonly id: WeaponId;
  readonly basicDamageType: "physical" | "magic";
  readonly baseDamage: number;
  readonly baseAttackIntervalMs: Milliseconds;
}

export type EffectDefinition =
  | {
      readonly kind: "damage";
      readonly damageType: DamageType;
      readonly flatDamage: number;
      readonly powerMultiplierBps: Bps;
    }
  | {
      readonly kind: "heal";
      readonly flatHealing: number;
      readonly powerMultiplierBps: Bps;
    };

export interface PassiveRule {
  readonly kind: "stat-modifier";
  readonly modifier: StatModifier;
}

export interface ActionSkillRankDefinition {
  readonly manaCost: {
    readonly flat: number;
    readonly maxMpCostBps: Bps;
  };
  readonly cooldownMs: Milliseconds;
  readonly castTimeMs: Milliseconds;
  readonly effects: readonly EffectDefinition[];
}

export interface PassiveSkillRankDefinition {
  readonly rules: readonly PassiveRule[];
}

interface SkillBase {
  readonly id: SkillId;
  readonly owner:
    | {
        readonly kind: "class";
        readonly classId: ClassId;
        readonly specializationId: SpecializationId;
      }
    | { readonly kind: "monster" };
  readonly requiredLevel: number;
  readonly allowedWeaponIds?: readonly WeaponId[];
}

export interface ActionSkillDefinition extends SkillBase {
  readonly kind: "active" | "ultimate";
  readonly target: "self" | "enemy" | "lowest-hp-ally";
  /** Ranks 1 a 5, em ordem. */
  readonly ranks: readonly ActionSkillRankDefinition[];
}

export interface PassiveSkillDefinition extends SkillBase {
  readonly kind: "passive";
  /** Ranks 1 a 5, em ordem. */
  readonly ranks: readonly PassiveSkillRankDefinition[];
}

export type SkillDefinition = ActionSkillDefinition | PassiveSkillDefinition;

export type SkillCondition =
  | { readonly kind: "always" }
  | {
      readonly kind: "self-hp-below" | "ally-hp-below";
      readonly thresholdBps: Bps;
    };

export interface RankedSkill {
  readonly skillId: SkillId;
  readonly rank: number;
}

export interface EquippedAction extends RankedSkill {
  readonly condition: SkillCondition;
}

export interface CombatBuild {
  readonly weaponId: WeaponId;
  /** Ativas e suprema em ordem de prioridade. */
  readonly actions: readonly EquippedAction[];
  readonly passives: readonly (RankedSkill & { readonly condition?: never })[];
}

export interface MonsterDefinition {
  readonly id: MonsterId;
  readonly level: number;
  readonly primaryStats: PrimaryStats;
  readonly secondaryStats: SecondaryStats;
  readonly build: CombatBuild;
}

export interface CombatContent {
  readonly contentVersion: string;
  readonly characters: readonly CharacterDefinition[];
  readonly weapons: readonly WeaponProfile[];
  readonly skills: readonly SkillDefinition[];
  readonly monsters: readonly MonsterDefinition[];
}

export interface GameRules {
  readonly versions: VersionRef;
  readonly attributes: SecondaryStatFormulas;
  readonly mitigation: SaturatingBpsFormula;
  readonly minBasicAttackIntervalMs: Milliseconds;
  readonly hit: {
    readonly baseChanceBps: Bps;
    readonly minChanceBps: Bps;
    readonly maxChanceBps: Bps;
  };
  readonly critical: {
    readonly baseChanceBps: Bps;
    readonly maxChanceBps: Bps;
    readonly damageMultiplierBps: Bps;
  };
  readonly block: {
    readonly maxChanceBps: Bps;
    readonly reductionBps: Bps;
  };
}
