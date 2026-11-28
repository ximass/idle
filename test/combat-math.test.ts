import { describe, expect, test } from "vitest";
import { experimentalRules } from "../packages/game-content/src/index.js";
import {
  calculateBasicAttackIntervalMs,
  calculateManaCost,
  calculateMitigationBps,
  DAMAGE_RESIDUE_SCALE,
  MANA_REGEN_RESIDUE_SCALE,
  regenerateMana,
  resolveDamage,
} from "../packages/game-engine/src/index.js";

const rules = experimentalRules;
const attacker = Object.freeze({ physicalAttack: 100, magicAttack: 80, criticalChanceBps: 500 });
const defender = Object.freeze({
  physicalDefense: 100,
  magicDefense: 200,
  evasionChanceBps: 200,
  blockChanceBps: 500,
});
const physical = { damageType: "physical", flatDamage: 0, powerMultiplierBps: 10_000 } as const;
const normalRolls = { hit: 0, critical: 500, block: 500 };

describe("dano determinístico", () => {
  test("aplica crítico, mitigação e bloqueio físico e carrega frações entre acertos", () => {
    const rolls = { hit: 9_299, critical: 499, block: 499 };
    const first = resolveDamage(physical, attacker, defender, rolls, rules);
    expect(first).toEqual({
      amount: 78,
      residue: (DAMAGE_RESIDUE_SCALE * 3n) / 4n,
      hit: true,
      critical: true,
      blocked: true,
      mitigationBps: 2_500,
    });
    let sum = first.amount;
    let residue = first.residue;
    for (let i = 0; i < 3; i++) {
      const next = resolveDamage(physical, attacker, defender, rolls, rules, residue);
      sum += next.amount;
      residue = next.residue;
    }
    expect(sum).toBe(315);
    expect(residue).toBe(0n);
    const miss = resolveDamage(
      physical,
      attacker,
      defender,
      { ...rolls, hit: 9_300 },
      rules,
      first.residue,
    );
    expect(miss).toMatchObject({
      amount: 0,
      residue: first.residue,
      hit: false,
      critical: false,
      blocked: false,
    });
  });

  test("usa ataque e defesa mágicos sem bloqueio físico", () => {
    const magic = { damageType: "magic", flatDamage: 4, powerMultiplierBps: 12_000 } as const;
    const result = resolveDamage(magic, attacker, defender, { ...normalRolls, block: 0 }, rules);
    expect(result).toEqual({
      amount: 62,
      residue: DAMAGE_RESIDUE_SCALE / 2n,
      hit: true,
      critical: false,
      blocked: false,
      mitigationBps: 3_750,
    });
  });

  test("dano verdadeiro usa valor fixo apesar de defesa, evasão e bloqueio", () => {
    const power = { damageType: "true", flatDamage: 27, powerMultiplierBps: 10_000 } as const;
    const result = resolveDamage(
      power,
      attacker,
      {
        physicalDefense: Number.MAX_SAFE_INTEGER,
        magicDefense: Number.MAX_SAFE_INTEGER,
        evasionChanceBps: 10_000,
        blockChanceBps: 10_000,
      },
      { hit: 9_999, critical: 0, block: 0 },
      rules,
    );
    expect(result).toEqual({
      amount: 27,
      residue: 0n,
      hit: true,
      critical: false,
      blocked: false,
      mitigationBps: 0,
    });
  });

  test("limita acerto e chances efetivas sem somar crítico base duas vezes", () => {
    const highEvasion = { ...defender, evasionChanceBps: 10_000 };
    expect(
      resolveDamage(physical, attacker, highEvasion, { ...normalRolls, hit: 6_499 }, rules).hit,
    ).toBe(true);
    expect(
      resolveDamage(physical, attacker, highEvasion, { ...normalRolls, hit: 6_500 }, rules).hit,
    ).toBe(false);
    const effectiveStats = { ...attacker, criticalChanceBps: 10_000 };
    const highBlock = { ...defender, blockChanceBps: 10_000 };
    const rolls = { hit: 0, critical: 4_500, block: 4_000 };
    expect(resolveDamage(physical, effectiveStats, highBlock, rolls, rules)).toMatchObject({
      critical: false,
      blocked: false,
    });
    expect(resolveDamage(physical, attacker, defender, normalRolls, rules)).toMatchObject({
      critical: false,
      blocked: false,
      amount: 75,
    });
  });

  test("mitigação cresce com retornos decrescentes e dano diminui com defesa", () => {
    const defenses = [0, 100, 200, 1_000, Number.MAX_SAFE_INTEGER];
    expect(defenses.map((defense) => calculateMitigationBps(defense, rules))).toEqual([
      0, 2_500, 3_750, 6_250, 7_499,
    ]);
    expect(
      defenses.map(
        (physicalDefense) =>
          resolveDamage(
            physical,
            attacker,
            {
              ...defender,
              physicalDefense,
            },
            normalRolls,
            rules,
          ).amount,
      ),
    ).toEqual([100, 75, 62, 37, 25]);
    const noMitigation = { ...rules, mitigation: { ...rules.mitigation, capBps: 0 } };
    expect(resolveDamage(physical, attacker, defender, normalRolls, noMitigation).amount).toBe(100);
    expect(
      [0, 100, 200].map(
        (physicalAttack) =>
          resolveDamage(
            physical,
            {
              ...attacker,
              physicalAttack,
            },
            defender,
            normalRolls,
            rules,
          ).amount,
      ),
    ).toEqual([0, 75, 150]);
  });

  test("rejeita rolls, resíduos e resultados fora da faixa segura", () => {
    expect(() =>
      resolveDamage(physical, attacker, defender, { ...normalRolls, hit: 10_000 }, rules),
    ).toThrow(/rolls.hit/);
    expect(() =>
      resolveDamage(physical, attacker, defender, normalRolls, rules, DAMAGE_RESIDUE_SCALE),
    ).toThrow(/damageResidue/);
    const highDamage = {
      ...physical,
      flatDamage: Number.MAX_SAFE_INTEGER,
      powerMultiplierBps: 10_000,
    };
    expect(() =>
      resolveDamage(
        highDamage,
        { ...attacker, physicalAttack: Number.MAX_SAFE_INTEGER },
        { ...defender, physicalDefense: 0 },
        normalRolls,
        rules,
      ),
    ).toThrow(/damage.*faixa/);
    expect(
      resolveDamage(
        { ...highDamage, powerMultiplierBps: 0 },
        attacker,
        { ...defender, physicalDefense: 0 },
        normalRolls,
        rules,
      ).amount,
    ).toBe(Number.MAX_SAFE_INTEGER);
  });
});

describe("intervalos e mana", () => {
  test("velocidade reduz o intervalo com teto inferior e arredondamento para cima", () => {
    expect(
      [0, 385, 10_000, Number.MAX_SAFE_INTEGER].map((speed) =>
        calculateBasicAttackIntervalMs(2_100, speed, rules.minBasicAttackIntervalMs),
      ),
    ).toEqual([2_100, 2_023, 1_050, 250]);
    expect(() => calculateBasicAttackIntervalMs(0, 0, 250)).toThrow(/baseIntervalMs/);
  });

  test("soma custo fixo e percentual de mana máxima com arredondamento para cima", () => {
    expect(calculateManaCost({ flat: 5, maxMpCostBps: 250 }, 108)).toBe(8);
    expect(calculateManaCost({ flat: 5, maxMpCostBps: 250 }, 0)).toBe(5);
    expect(() => calculateManaCost({ flat: 0, maxMpCostBps: 10_001 }, 108)).toThrow(/maxMpCostBps/);
    expect(() =>
      calculateManaCost({ flat: 1, maxMpCostBps: 10_000 }, Number.MAX_SAFE_INTEGER),
    ).toThrow(/manaCost.*faixa/);
  });

  test("regenera a mesma mana e resíduo em intervalos contínuos e segmentados", () => {
    const stats = { maxMp: 108, manaRegenBpsPerSecond: 34 };
    const continuous = regenerateMana(90, stats, 3_000);
    const segmented = [1, 999, 545, 1_455].reduce(
      ({ mp, residue }, elapsed) => regenerateMana(mp, stats, elapsed, residue),
      { mp: 90, residue: 0n },
    );
    expect(continuous).toEqual({ mp: 91, residue: 1_016_000n });
    expect(segmented).toEqual(continuous);
    expect(() => regenerateMana(90, stats, -1)).toThrow(/elapsedMs/);
    expect(() => regenerateMana(90, stats, 0, MANA_REGEN_RESIDUE_SCALE)).toThrow(
      /manaRegenResidue/,
    );
  });

  test("limita mana ao máximo sem guardar excedente, inclusive em extremos", () => {
    const maxMp = Number.MAX_SAFE_INTEGER;
    const stats = { maxMp, manaRegenBpsPerSecond: Number.MAX_SAFE_INTEGER };
    expect(regenerateMana(maxMp - 1, stats, Number.MAX_SAFE_INTEGER)).toEqual({
      mp: maxMp,
      residue: 0n,
    });
    expect(regenerateMana(0, { ...stats, maxMp: 0 }, 1, 1n)).toEqual({ mp: 0, residue: 0n });
    expect(() => regenerateMana(109, { ...stats, maxMp: 108 }, 1)).toThrow(/mp/);
  });
});
