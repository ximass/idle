export const BPS_SCALE = 10_000;

/** Inteiro de tempo virtual, validado de acordo com o campo. */
export type Milliseconds = number;
/** 10.000 pontos-base equivalem a 100%. A faixa depende do campo. */
export type Bps = number;

export const primaryStatNames = Object.freeze([
  "strength",
  "intelligence",
  "vitality",
  "agility",
  "spirit",
] as const);

export const secondaryStatNames = Object.freeze([
  "maxHp",
  "maxMp",
  "physicalAttack",
  "magicAttack",
  "physicalDefense",
  "magicDefense",
  "attackSpeedBonusBps",
  "evasionChanceBps",
  "healingPower",
  "manaRegenBpsPerSecond",
  "criticalChanceBps",
  "blockChanceBps",
] as const);

export type PrimaryStats = Readonly<Record<(typeof primaryStatNames)[number], number>>;
export type SecondaryStats = Readonly<Record<(typeof secondaryStatNames)[number], number>>;
export type StatName = keyof PrimaryStats | keyof SecondaryStats;

export type StatModifier =
  // Em um atributo medido em BPS, o absoluto é uma diferença em pontos-base.
  | { readonly kind: "flat"; readonly stat: StatName; readonly amount: number }
  // 1.000 BPS equivalem a um bônus de 10% sobre o valor do atributo.
  | { readonly kind: "relative"; readonly stat: StatName; readonly bonusBps: Bps };

export interface LinearStatFormula {
  readonly base: number;
  readonly perPoint: number;
}

/** Curva cap × valor / (valor + halfPoint). */
export interface SaturatingBpsFormula {
  readonly capBps: Bps;
  readonly halfPoint: number;
}

export interface SecondaryStatFormulas {
  readonly maxHp: LinearStatFormula;
  readonly maxMp: LinearStatFormula;
  readonly physicalAttack: LinearStatFormula;
  readonly magicAttack: LinearStatFormula;
  readonly physicalDefense: LinearStatFormula;
  readonly magicDefense: LinearStatFormula;
  readonly healingPower: LinearStatFormula;
  readonly attackSpeed: SaturatingBpsFormula;
  readonly evasion: SaturatingBpsFormula;
  readonly manaRegen: {
    readonly baseBpsPerSecond: Bps;
    readonly spiritBonus: SaturatingBpsFormula;
  };
}
