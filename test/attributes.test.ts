import { describe, expect, test } from "vitest";
import {
  classGrowthPerLevel,
  experimentalPveSolo,
  experimentalRules,
} from "../packages/game-content/src/index.js";
import {
  calculateCharacterStats,
  calculatePrimaryStats,
  calculateSecondaryStats,
  earnedFreeAttributePoints,
  reconcileCombatResources,
} from "../packages/game-engine/src/index.js";
import {
  type PrimaryStats,
  primaryStatNames,
  type StatModifier,
} from "../packages/game-types/src/index.js";

const noAllocation: PrimaryStats = Object.freeze({
  strength: 0,
  intelligence: 0,
  vitality: 0,
  agility: 0,
  spirit: 0,
});
const [mage] = experimentalPveSolo.players;
const progression = {
  definition: { baseStats: mage.primaryStats, growthPerLevel: classGrowthPerLevel.mage },
  level: 1,
  allocated: noAllocation,
} as const;

describe("atributos primários", () => {
  test.each([
    ["warrior", [2, 0, 2, 1, 0]],
    ["archer", [2, 0, 1, 2, 0]],
    ["mage", [0, 3, 1, 0, 1]],
    ["rogue", [2, 0, 0, 3, 0]],
    ["cleric", [0, 1, 1, 0, 3]],
    ["paladin", [1, 1, 2, 0, 1]],
  ] as const)("aplica a distribuição aprovada de %s", (classId, growth) => {
    const definition = { ...progression.definition, growthPerLevel: classGrowthPerLevel[classId] };
    expect(calculatePrimaryStats({ ...progression, definition })).toEqual(definition.baseStats);

    const allocated = { ...noAllocation, spirit: 2 };
    const result = calculatePrimaryStats({ definition, level: 2, allocated });
    const gained = primaryStatNames.map(
      (key) => result[key] - definition.baseStats[key] - allocated[key],
    );

    expect(gained).toEqual(growth);
    expect(earnedFreeAttributePoints(2)).toBe(2n);
  });

  test("valida níveis e o orçamento de pontos sem impor um teto de design", () => {
    expect(earnedFreeAttributePoints(1)).toBe(0n);
    expect(earnedFreeAttributePoints(Number.MAX_SAFE_INTEGER)).toBe(18_014_398_509_481_980n);
    expect(() => calculatePrimaryStats({ ...progression, level: 0 })).toThrow(/level/);
    expect(() => calculatePrimaryStats({ ...progression, level: 1.5 })).toThrow(/level/);
    expect(() =>
      calculatePrimaryStats({ ...progression, allocated: { ...noAllocation, vitality: 1 } }),
    ).toThrow(/pontos livres/);
    expect(() =>
      calculatePrimaryStats({
        ...progression,
        level: 2,
        allocated: { ...noAllocation, vitality: -1 },
      }),
    ).toThrow(/allocated.vitality/);
    expect(() => calculatePrimaryStats({ ...progression, level: Number.MAX_SAFE_INTEGER })).toThrow(
      /faixa de inteiros seguros/,
    );
  });
});

describe("derivação e modificadores", () => {
  test("reproduz o snapshot do Mago e aceita coeficientes injetados", () => {
    expect(calculateCharacterStats(progression, experimentalRules)).toEqual({
      primaryStats: mage.primaryStats,
      secondaryStats: mage.secondaryStats,
    });
    const attributes = { ...experimentalRules.attributes, maxHp: { base: 20, perPoint: 3 } };
    const customRules = { ...experimentalRules, attributes };
    expect(calculateSecondaryStats(mage.primaryStats, customRules).maxHp).toBe(44);
  });

  test("cresce monotonicamente nos atributos da fórmula antes do limite técnico", () => {
    const stats = [0, 1, 10, 100, 1_000_000].map((value) =>
      calculateSecondaryStats(
        {
          strength: value,
          intelligence: value,
          vitality: value,
          agility: value,
          spirit: value,
        },
        experimentalRules,
      ),
    );
    for (const [i, previous] of stats.slice(0, -1).entries()) {
      const next = stats[i + 1];
      expect(next).toBeDefined();
      expect(next?.maxHp).toBeGreaterThan(previous.maxHp);
      expect(next?.maxMp).toBeGreaterThan(previous.maxMp);
      expect(next?.physicalAttack).toBeGreaterThan(previous.physicalAttack);
      expect(next?.magicAttack).toBeGreaterThan(previous.magicAttack);
      expect(next?.physicalDefense).toBeGreaterThan(previous.physicalDefense);
      expect(next?.magicDefense).toBeGreaterThan(previous.magicDefense);
      expect(next?.healingPower).toBeGreaterThan(previous.healingPower);
      expect(next?.evasionChanceBps).toBeGreaterThanOrEqual(previous.evasionChanceBps);
      expect(next?.attackSpeedBonusBps).toBeGreaterThanOrEqual(previous.attackSpeedBonusBps);
      expect(next?.manaRegenBpsPerSecond).toBeGreaterThanOrEqual(previous.manaRegenBpsPerSecond);
    }
  });

  test("aplica absolutos, agrupa relativos por etapa e recalcula sem duplicar equipamento", () => {
    const permanent = Object.freeze([
      { kind: "relative", stat: "maxHp", bonusBps: 2_500 },
      { kind: "flat", stat: "vitality", amount: 2 },
      { kind: "relative", stat: "vitality", bonusBps: 1_000 },
      { kind: "flat", stat: "maxHp", amount: 20 },
      { kind: "relative", stat: "vitality", bonusBps: 1_000 },
      { kind: "flat", stat: "evasionChanceBps", amount: 500 },
      { kind: "relative", stat: "evasionChanceBps", bonusBps: 1_000 },
    ] as const satisfies readonly StatModifier[]);
    const temporary = Object.freeze([
      { kind: "flat", stat: "vitality", amount: 3 },
      { kind: "relative", stat: "maxHp", bonusBps: -2_000 },
    ] as const satisfies readonly StatModifier[]);
    const withBuff = calculateCharacterStats(progression, experimentalRules, {
      permanent,
      temporary,
    });
    const afterExpiry = calculateCharacterStats(progression, experimentalRules, { permanent });

    expect(withBuff.primaryStats.vitality).toBe(15);
    expect(withBuff.secondaryStats.maxHp).toBe(300);
    expect(withBuff.secondaryStats.evasionChanceBps).toBe(655);
    expect(afterExpiry.primaryStats.vitality).toBe(12);
    expect(afterExpiry.secondaryStats.maxHp).toBe(330);
    expect(
      calculateCharacterStats(progression, experimentalRules, {
        permanent: [...permanent].reverse(),
        temporary,
      }),
    ).toEqual(withBuff);
    expect(mage.secondaryStats.maxHp).toBe(196);
  });

  test("aplica limites de chance e recursos depois dos modificadores", () => {
    const temporary: readonly StatModifier[] = [
      { kind: "flat", stat: "criticalChanceBps", amount: Number.MAX_SAFE_INTEGER },
      { kind: "flat", stat: "blockChanceBps", amount: 9_000 },
      { kind: "relative", stat: "maxHp", bonusBps: -10_000 },
      { kind: "relative", stat: "maxMp", bonusBps: -10_000 },
    ];
    const { secondaryStats } = calculateCharacterStats(progression, experimentalRules, {
      temporary,
    });
    expect(secondaryStats).toMatchObject({
      maxHp: 1,
      maxMp: 1,
      criticalChanceBps: 4_500,
      blockChanceBps: 4_000,
    });
  });

  test("rejeita configuração e resultados inválidos e usa intermediários exatos", () => {
    const attributes = {
      ...experimentalRules.attributes,
      attackSpeed: { ...experimentalRules.attributes.attackSpeed, halfPoint: 0 },
    };
    expect(() =>
      calculateSecondaryStats(mage.primaryStats, { ...experimentalRules, attributes }),
    ).toThrow(/halfPoint/);
    expect(() =>
      calculateSecondaryStats(
        { ...mage.primaryStats, intelligence: Number.NaN },
        experimentalRules,
      ),
    ).toThrow(/intelligence/);
    expect(() =>
      calculateSecondaryStats(
        { ...mage.primaryStats, vitality: Number.MAX_SAFE_INTEGER },
        experimentalRules,
      ),
    ).toThrow(/maxHp.*faixa/);
    const max = Number.MAX_SAFE_INTEGER;
    const permanent = [max, max, -max, -max].map(
      (amount): StatModifier => ({
        kind: "flat",
        stat: "maxHp",
        amount,
      }),
    );
    expect(
      calculateCharacterStats(progression, experimentalRules, { permanent }).secondaryStats.maxHp,
    ).toBe(mage.secondaryStats.maxHp);
  });

  test("mantém HP e MP atuais quando o máximo sobe e limita quando cai", () => {
    const resources = Object.freeze({ hp: 180, mp: 90 });
    const maxima = calculateCharacterStats(progression, experimentalRules, {
      temporary: [
        { kind: "flat", stat: "maxHp", amount: -80 },
        { kind: "flat", stat: "maxMp", amount: 50 },
      ],
    }).secondaryStats;

    const changed = reconcileCombatResources(resources, maxima);
    expect(changed).toEqual({ hp: 116, mp: 90 });
    expect(reconcileCombatResources(changed, mage.secondaryStats)).toEqual(changed);
    expect(reconcileCombatResources({ hp: 0, mp: 90 }, { maxHp: 200, maxMp: 0 })).toEqual({
      hp: 0,
      mp: 0,
    });
    expect(resources).toEqual({ hp: 180, mp: 90 });
  });
});
