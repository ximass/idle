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
export type DamageTag = "burn" | "poison" | "holy";

export interface CombatReduction {
  readonly appliesTo: "damage-taken" | "periodic-damage-taken" | "healing-received" | "control-duration";
  readonly reductionBps: Bps;
}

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

/** Famílias de armas dos personagens; armas naturais de monstros não têm família. */
export const weaponFamilies = ["sword", "axe", "mace", "dagger", "bow", "staff"] as const;
export type WeaponFamily = (typeof weaponFamilies)[number];

export interface WeaponProfile {
  readonly id: WeaponId;
  readonly family?: WeaponFamily;
  readonly basicDamageType: "physical" | "magic";
  readonly baseDamage: number;
  readonly baseAttackIntervalMs: Milliseconds;
}

export type DirectEffect =
  | {
      readonly kind: "damage";
      readonly damageType: DamageType;
      readonly flatDamage: number;
      readonly powerMultiplierBps: Bps;
      readonly tag?: DamageTag;
      /** Frações da evasão ou defesa do alvo ignoradas por este impacto. */
      readonly bypassEvasionBps?: Bps;
      readonly defensePenetrationBps?: Bps;
    }
  | {
      readonly kind: "heal";
      readonly flatHealing: number;
      readonly powerMultiplierBps: Bps;
    };

export type EffectPolarity = "beneficial" | "harmful";

export type TimedEffect = { readonly durationMs: Milliseconds } & (
  | { readonly kind: "barrier"; readonly amount: number }
  | {
      readonly kind: "modifier";
      readonly modifier: StatModifier;
      readonly polarity: EffectPolarity;
    }
  | { readonly kind: "control"; readonly control: "stun" | "taunt" }
  | { readonly kind: "reduction"; readonly reduction: CombatReduction }
  | {
      readonly kind: "periodic";
      readonly tickEveryMs: Milliseconds;
      readonly effect: DirectEffect;
      /** Instâncias simultâneas deste efeito por origem e alvo. O padrão é uma. */
      readonly maxStacks?: number;
    }
);

export type EffectDefinition =
  | DirectEffect
  | TimedEffect
  | { readonly kind: "dispel"; readonly polarity: EffectPolarity; readonly maxEffects: number }
  | { readonly kind: "interrupt" };

export type PassiveRule =
  | { readonly kind: "stat-modifier"; readonly modifier: StatModifier }
  | { readonly kind: "ally-stat-modifier"; readonly modifier: StatModifier }
  | { readonly kind: "damage-bonus"; readonly tag: DamageTag; readonly bonusBps: Bps }
  | {
      readonly kind: "reduction";
      readonly reduction: CombatReduction;
      readonly target?: "all-allies";
      readonly belowHpBps?: Bps;
    }
  | {
      readonly kind: "trigger";
      readonly on: "basic-hit";
      readonly target: "self" | "hit-target";
      readonly cooldownMs: Milliseconds;
      readonly effect: DirectEffect;
    };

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
  /** Restrição por família; exclusiva com `allowedWeaponIds`. */
  readonly allowedWeaponFamilies?: readonly WeaponFamily[];
}

export interface ActionSkillDefinition extends SkillBase {
  readonly kind: "active" | "ultimate";
  readonly target: "self" | "enemy" | "rear-enemy" | "all-enemies" | "all-allies" | "lowest-hp-ally" | "afflicted-ally" | "casting-enemy";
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
    }
  /** Pelo menos `count` inimigos que podem ser alvo. Só no motor `0.1.0-experimental.9`. */
  | { readonly kind: "enemies-at-least"; readonly count: number };

export interface RankedSkill {
  readonly skillId: SkillId;
  readonly rank: number;
}

export interface EquippedAction extends RankedSkill {
  readonly condition: SkillCondition;
}

/** Escolhas persistidas por modo. Ranks e arma são resolvidos pelo servidor. */
export interface SkillLoadout {
  readonly actions: readonly Omit<EquippedAction, "rank">[];
  readonly passives: readonly SkillId[];
}

export interface RankedSkillLoadout {
  /** Ativas em ordem de prioridade. */
  readonly actions: readonly EquippedAction[];
  readonly passives: readonly (RankedSkill & { readonly condition?: never })[];
}

export interface CombatBuild extends RankedSkillLoadout {
  readonly weaponId: WeaponId;
}

export interface MonsterDefinition {
  readonly id: MonsterId;
  readonly level: number;
  readonly primaryStats: PrimaryStats;
  readonly secondaryStats: SecondaryStats;
  readonly build: CombatBuild;
}

export interface CombatContent {
  /** D-351. Ausente nos catálogos históricos com um espaço reservado. */
  readonly actionSlots?: "shared";
  readonly contentVersion: string;
  readonly characters: readonly CharacterDefinition[];
  readonly weapons: readonly WeaponProfile[];
  readonly skills: readonly SkillDefinition[];
  readonly monsters: readonly MonsterDefinition[];
}

export interface SkillCombatRules {
  readonly controlResistance: {
    readonly stepBps: Bps;
    readonly maxBps: Bps;
    readonly resetAfterMs: Milliseconds;
  };
}

export interface GameRules {
  readonly versions: VersionRef;
  /** Fator aplicado ao dano final nas regras experimentais da arena ranqueada. */
  readonly damageDealtBps?: Bps;
  readonly attributes: SecondaryStatFormulas;
  readonly mitigation: SaturatingBpsFormula;
  readonly minBasicAttackIntervalMs: Milliseconds;
  readonly skillCombat?: SkillCombatRules;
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
