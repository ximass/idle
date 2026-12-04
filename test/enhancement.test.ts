import { describe, expect, test } from "vitest";
import {
  enhancementInventoryContent, enhancementRules, equipmentTierMinimumLevels, experimentalInventoryCatalogs, classGearInventoryContent,
  starterWeapons,
} from "../packages/game-content/src/index.js";
import {
  EnhancementMaxLevelError, enhancementBonusBps, equipmentModifiers, equipmentTierIndex, quoteEnhancement, resolveEnhancementAttempt,
  validateEnhancementRules, validateEnhancementState,
} from "../packages/game-engine/src/index.js";
import {
  BPS_SCALE, ENHANCEMENT_MAX_LEVEL, type EnhancementRules, type EnhancementState, type StatModifier, classIds,
} from "../packages/game-types/src/index.js";

type Mutable<T> = {
  -readonly [K in keyof T]: T[K] extends readonly (infer U)[] ? Mutable<U>[] : T[K] extends object ? Mutable<T[K]> : T[K];
};

/** Cópia mutável das regras para fabricar casos inválidos sem alterar o conteúdo congelado. */
function mutate(change: (draft: Mutable<EnhancementRules>) => void): EnhancementRules {
  const draft = structuredClone(enhancementRules) as Mutable<EnhancementRules>;
  change(draft);
  return draft;
}

function stepOf(draft: Mutable<EnhancementRules>, index: number) {
  const step = draft.steps[index];
  if (step === undefined) throw new Error(`Etapa ${index} ausente.`);
  return step;
}

function tierOf(draft: Mutable<EnhancementRules>, index: number) {
  const tier = draft.tiers[index];
  if (tier === undefined) throw new Error(`Patamar ${index} ausente.`);
  return tier;
}

const validate = (rules: EnhancementRules) => validateEnhancementRules(rules, enhancementInventoryContent);
const approvedChances = [10_000, 8_500, 7_000, 5_500, 4_500, 3_500, 2_500, 1_800, 1_200, 800];
const flat = (stat: StatModifier["stat"], amount: number): StatModifier => ({ kind: "flat", stat, amount });

describe("regras de aprimoramento da M4.02", () => {
  test("são válidas, congeladas e referenciam o catálogo de inventário .7 com o pó", () => {
    expect(() => validate(enhancementRules)).not.toThrow();
    expect(enhancementRules.version).toBe("enhancement-0.1.0-experimental.1");
    expect(enhancementRules.inventoryVersion).toBe("inventory-0.1.0-experimental.7");
    expect(enhancementRules.dustItemId).toBe("enhancement-dust");
    expect(enhancementInventoryContent.stackIds).toContain(enhancementRules.dustItemId);
    expect(Object.isFrozen(enhancementRules)).toBe(true);
    expect(Object.isFrozen(enhancementRules.steps[0])).toBe(true);
    expect(enhancementRules.bonusBpsPerLevel).toBe(400);
    expect(enhancementRules.tiers.map(({ minimumLevel }) => minimumLevel)).toEqual([...equipmentTierMinimumLevels]);
  });

  test("a tabela de chances é a aprovada em D-313, por nível-alvo de +1 a +10", () => {
    expect(enhancementRules.steps.map(({ targetLevel }) => targetLevel)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(enhancementRules.steps.map(({ successBps }) => successBps)).toEqual(approvedChances);
    expect(enhancementRules.steps).toHaveLength(ENHANCEMENT_MAX_LEVEL);
  });

  test("o custo é barato nas primeiras etapas e cresce com o nível-alvo e com o patamar", () => {
    const [first] = enhancementRules.steps;
    expect(first).toMatchObject({ goldCost: 5n, dustCost: 2 });
    for (let level = 1; level < enhancementRules.steps.length; level += 1) {
      const previous = enhancementRules.steps[level - 1];
      const step = enhancementRules.steps[level];
      if (previous === undefined || step === undefined) throw new Error("Etapa ausente.");
      expect(step.goldCost, `ouro +${level + 1}`).toBeGreaterThan(previous.goldCost);
      expect(step.dustCost, `pó +${level + 1}`).toBeGreaterThanOrEqual(previous.dustCost);
    }
    for (let level = 0; level < ENHANCEMENT_MAX_LEVEL; level += 1) {
      const [tier1, tier2, tier3] = [1, 6, 10].map((minimumLevel) => quoteEnhancement(enhancementRules, minimumLevel, level));
      if (tier1 === undefined || tier2 === undefined || tier3 === undefined) throw new Error("Cotação ausente.");
      expect(tier2.goldCost).toBe(tier1.goldCost * 3n);
      expect(tier3.goldCost).toBe(tier1.goldCost * 6n);
      expect(tier2.dustCost).toBe(tier1.dustCost * 3n);
      expect(tier3.dustCost).toBe(tier1.dustCost * 6n);
      expect([tier1.tierIndex, tier2.tierIndex, tier3.tierIndex]).toEqual([0, 1, 2]);
    }
  });

  test("o gasto esperado de +0 a +10 no patamar 1 fica perto do documentado (cerca de 4.000 de ouro e 415 de pó)", () => {
    let gold = 0;
    let dust = 0;
    for (let level = 0; level < ENHANCEMENT_MAX_LEVEL; level += 1) {
      const quote = quoteEnhancement(enhancementRules, 1, level);
      const attempts = BPS_SCALE / quote.successBps;
      gold += Number(quote.goldCost) * attempts;
      dust += Number(quote.dustCost) * attempts;
    }
    expect(Math.round(gold)).toBeGreaterThan(3_800);
    expect(Math.round(gold)).toBeLessThan(4_300);
    expect(Math.round(dust)).toBeGreaterThan(400);
    expect(Math.round(dust)).toBeLessThan(430);
  });

  test("os patamares seguem o nível mínimo da definição", () => {
    const tiers = enhancementRules.tiers;
    expect([1, 2, 5, 6, 9, 10, 40].map((level) => equipmentTierIndex(tiers, level))).toEqual([0, 0, 0, 1, 1, 2, 2]);
    expect(() => equipmentTierIndex(tiers, 0)).toThrow(/itemMinimumLevel/);
    for (const item of enhancementInventoryContent.equipment) {
      expect(equipmentTierIndex(tiers, item.minimumLevel), item.id).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("cotação e resolução das tentativas", () => {
  test("a cotação mira o nível atual mais um e informa chance, ouro e pó", () => {
    expect(quoteEnhancement(enhancementRules, 1, 0)).toEqual({
      currentLevel: 0, targetLevel: 1, tierIndex: 0, successBps: 10_000, goldCost: 5n, dustCost: 2n,
    });
    expect(quoteEnhancement(enhancementRules, 10, 9)).toEqual({
      currentLevel: 9, targetLevel: 10, tierIndex: 2, successBps: 800, goldCost: 960n, dustCost: 96n,
    });
  });

  test("recusa o item em +10 e níveis fora de 0 a 10", () => {
    expect(() => quoteEnhancement(enhancementRules, 1, ENHANCEMENT_MAX_LEVEL)).toThrow(EnhancementMaxLevelError);
    expect(() => quoteEnhancement(enhancementRules, 1, ENHANCEMENT_MAX_LEVEL)).toThrow(/nível máximo/);
    expect(() => resolveEnhancementAttempt(enhancementRules, 1, { level: 10, investedDust: 300n }, 0)).toThrow(EnhancementMaxLevelError);
    for (const level of [-1, 11, 1.5, Number.NaN]) {
      expect(() => quoteEnhancement(enhancementRules, 1, level), `nível ${level}`).toThrow(/currentLevel/);
    }
    expect(new EnhancementMaxLevelError("x")).toBeInstanceOf(RangeError);
  });

  test("em cada nível-alvo, roll igual a chance menos um tem sucesso e roll igual a chance falha", () => {
    for (let level = 0; level < ENHANCEMENT_MAX_LEVEL; level += 1) {
      const chance = approvedChances[level] ?? 0;
      const state: EnhancementState = { level, investedDust: level === 0 ? 0n : BigInt(level * 10) };
      const hit = resolveEnhancementAttempt(enhancementRules, 1, state, chance - 1);
      expect(hit.success, `+${level + 1} roll ${chance - 1}`).toBe(true);
      expect(hit.state.level).toBe(level + 1);
      if (chance < BPS_SCALE) {
        const miss = resolveEnhancementAttempt(enhancementRules, 1, state, chance);
        expect(miss.success, `+${level + 1} roll ${chance}`).toBe(false);
        expect(miss.state.level).toBe(level);
      }
    }
    // +1 é garantido: nenhum roll válido falha, nem o maior.
    expect(resolveEnhancementAttempt(enhancementRules, 1, { level: 0, investedDust: 0n }, BPS_SCALE - 1).success).toBe(true);
    // Em +10, a chance de 800 BPS aceita os rolls de 0 a 799.
    expect(resolveEnhancementAttempt(enhancementRules, 1, { level: 9, investedDust: 90n }, 799).success).toBe(true);
    expect(resolveEnhancementAttempt(enhancementRules, 1, { level: 9, investedDust: 90n }, 800).success).toBe(false);
  });

  test("a falha mantém nível e pó investido; o sucesso soma o pó da tentativa", () => {
    const state: EnhancementState = { level: 4, investedDust: 40n };
    const miss = resolveEnhancementAttempt(enhancementRules, 6, state, 9_999);
    expect(miss.success).toBe(false);
    expect(miss.state).toEqual({ level: 4, investedDust: 40n });
    expect(miss.quote).toMatchObject({ targetLevel: 5, goldCost: 90n, dustCost: 12n });
    const hit = resolveEnhancementAttempt(enhancementRules, 6, state, 0);
    expect(hit.success).toBe(true);
    expect(hit.state).toEqual({ level: 5, investedDust: 52n });
    expect(hit.roll).toBe(0);
  });

  test("uma sequência de rolls nunca reduz o nível e o pó investido só cresce nos sucessos", () => {
    let state: EnhancementState = { level: 0, investedDust: 0n };
    let successDust = 0n;
    let previousLevel = 0;
    const rolls = [0, 9_999, 9_999, 5_000, 100, 9_999, 3_000, 9_999, 0, 7_000, 0, 0, 0, 0, 0, 0];
    for (const roll of rolls) {
      if (state.level === ENHANCEMENT_MAX_LEVEL) break;
      const attempt = resolveEnhancementAttempt(enhancementRules, 6, state, roll);
      if (attempt.success) successDust += attempt.quote.dustCost;
      expect(attempt.state.level).toBeGreaterThanOrEqual(previousLevel);
      expect(attempt.state.investedDust).toBe(successDust);
      previousLevel = attempt.state.level;
      state = attempt.state;
    }
    expect(state.level).toBeGreaterThan(0);
  });

  test("não altera a entrada, devolve estado novo e é determinística", () => {
    const state = Object.freeze({ level: 2, investedDust: 30n });
    const first = resolveEnhancementAttempt(enhancementRules, 1, state, 123);
    const second = resolveEnhancementAttempt(enhancementRules, 1, state, 123);
    expect(first).toEqual(second);
    expect(state).toEqual({ level: 2, investedDust: 30n });
    expect(first.state).not.toBe(state);
    const miss = resolveEnhancementAttempt(enhancementRules, 1, state, 9_999);
    expect(miss.state).not.toBe(state);
    expect(miss.state).toEqual(state);
    expect(Object.isFrozen(enhancementRules)).toBe(true);
    expect(JSON.stringify(enhancementRules, (_key, value) => (typeof value === "bigint" ? value.toString() : value)))
      .toContain('"goldCost":"5"');
  });

  test("recusa rolls e estados inválidos", () => {
    const state: EnhancementState = { level: 0, investedDust: 0n };
    for (const roll of [-1, BPS_SCALE, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => resolveEnhancementAttempt(enhancementRules, 1, state, roll), `roll ${roll}`).toThrow(/roll/);
    }
    expect(() => resolveEnhancementAttempt(enhancementRules, 0, state, 0)).toThrow(/itemMinimumLevel/);
    expect(() => resolveEnhancementAttempt(enhancementRules, 1, { level: 0, investedDust: 5n }, 0)).toThrow(/sem aprimoramento/);
    expect(() => resolveEnhancementAttempt(enhancementRules, 1, { level: 3, investedDust: 2n }, 0)).toThrow(/menor que o nível/);
    expect(() => resolveEnhancementAttempt(enhancementRules, 1, { level: 1, investedDust: -1n }, 0)).toThrow(/investedDust/);
    expect(() => resolveEnhancementAttempt(enhancementRules, 1, { level: 1, investedDust: 5 as unknown as bigint }, 0)).toThrow(/investedDust/);
    expect(() => validateEnhancementState({ level: 11, investedDust: 99n })).toThrow(/level/);
    expect(() => validateEnhancementState({ level: 10, investedDust: 1_000n })).not.toThrow();
  });
});

describe("bônus de aprimoramento somado à raridade (D-314)", () => {
  const bonuses = enhancementInventoryContent.rarityBonusBps;

  test("cada nível soma 400 BPS e +10 vale 40%", () => {
    expect([0, 1, 5, 10].map((level) => enhancementBonusBps(enhancementRules, level))).toEqual([0, 400, 2_000, 4_000]);
    expect(() => enhancementBonusBps(enhancementRules, 11)).toThrow(/level/);
    expect(() => enhancementBonusBps(enhancementRules, -1)).toThrow(/level/);
  });

  test("sem o quinto argumento, as chamadas atuais não mudam", () => {
    const base = [flat("physicalAttack", 4), flat("criticalChanceBps", 300)];
    for (const rarity of ["common", "uncommon", "rare", "epic", "legendary"] as const) {
      for (const rounding of ["truncate", "nearest"] as const) {
        expect(equipmentModifiers(base, rarity, bonuses, rounding)).toEqual(equipmentModifiers(base, rarity, bonuses, rounding, 0));
      }
    }
    expect(equipmentModifiers(base, "common", bonuses, "nearest")).toEqual(base);
    expect(equipmentModifiers(base, "common", undefined)).toEqual(base);
  });

  test("o aprimoramento sozinho soma 4% por nível sobre o valor base, com o arredondamento do catálogo", () => {
    const attack = [flat("physicalAttack", 10)];
    const at = (level: number, rounding: "truncate" | "nearest" = "nearest") =>
      equipmentModifiers(attack, "common", bonuses, rounding, enhancementBonusBps(enhancementRules, level))[0];
    expect(at(0)).toEqual(flat("physicalAttack", 10));
    expect(at(1)).toEqual(flat("physicalAttack", 10)); // 0,4 arredonda para 0
    expect(at(5)).toEqual(flat("physicalAttack", 12));
    expect(at(10)).toEqual(flat("physicalAttack", 14));
    expect(at(1, "truncate")).toEqual(flat("physicalAttack", 10));
    expect(at(3, "truncate")).toEqual(flat("physicalAttack", 11));
    expect(at(10, "truncate")).toEqual(flat("physicalAttack", 14));
  });

  test("a raridade e o aprimoramento entram juntos, num único arredondamento", () => {
    // Raro (+30%) com +5 (+20%) sobre 10: 50% de 10 = 15.
    expect(equipmentModifiers([flat("physicalAttack", 10)], "rare", bonuses, "nearest", 2_000)).toEqual([flat("physicalAttack", 15)]);
    // Valor 1, Raro + 5: 50% de 1 = 0,5 sobe para 2 num passo só; dois arredondamentos em sequência dariam 1.
    expect(equipmentModifiers([flat("physicalAttack", 1)], "rare", bonuses, "nearest", 2_000)).toEqual([flat("physicalAttack", 2)]);
    expect(equipmentModifiers([flat("physicalAttack", 1)], "rare", bonuses, "nearest")).toEqual([flat("physicalAttack", 1)]);
    expect(equipmentModifiers([flat("physicalAttack", 1)], "common", bonuses, "nearest", 2_000)).toEqual([flat("physicalAttack", 1)]);
    // Épico (+45%) com +10 (+40%) sobre 20: 85% de 20 = 17.
    expect(equipmentModifiers([flat("maxHp", 20)], "epic", bonuses, "nearest", 4_000)).toEqual([flat("maxHp", 37)]);
  });

  test("vale para modificadores relativos e negativos, sem inverter o sinal", () => {
    expect(equipmentModifiers([{ kind: "relative", stat: "maxHp", bonusBps: 1_000 }], "uncommon", bonuses, "nearest", 2_000))
      .toEqual([{ kind: "relative", stat: "maxHp", bonusBps: 1_350 }]);
    expect(equipmentModifiers([flat("maxHp", -10)], "common", bonuses, "nearest", 4_000)).toEqual([flat("maxHp", -14)]);
    expect(equipmentModifiers([flat("maxHp", 0)], "legendary", bonuses, "nearest", 4_000)).toEqual([flat("maxHp", 0)]);
  });

  test("não altera os modificadores recebidos e recusa bônus inválidos", () => {
    const base = Object.freeze([Object.freeze(flat("physicalAttack", 10))]);
    const result = equipmentModifiers(base, "common", bonuses, "nearest", 4_000);
    expect(base).toEqual([flat("physicalAttack", 10)]);
    expect(result[0]).not.toBe(base[0]);
    for (const invalid of [-1, 100_001, 1.5, Number.NaN]) {
      expect(() => equipmentModifiers(base, "common", bonuses, "nearest", invalid), `bônus ${invalid}`).toThrow(/enhancementBonusBps/);
    }
  });

  test("as armas iniciais do catálogo .7 têm ataque base e o aprimoramento tem efeito a partir de +5", () => {
    for (const classId of classIds) {
      const weapon = enhancementInventoryContent.equipment.find(({ id }) => id === starterWeapons[classId]);
      expect(weapon?.modifiers, classId).toHaveLength(1);
      const previous = classGearInventoryContent.equipment.find(({ id }) => id === starterWeapons[classId]);
      expect(previous?.modifiers, `${classId} no catálogo .6`).toBeUndefined();
    }
    const sword = enhancementInventoryContent.equipment.find(({ id }) => id === "training-sword")?.modifiers ?? [];
    const attackAt = (level: number) => {
      const [modifier] = equipmentModifiers(sword, "common", bonuses, enhancementInventoryContent.rarityRounding, enhancementBonusBps(enhancementRules, level));
      return modifier?.kind === "flat" ? modifier.amount : Number.NaN;
    };
    expect(Array.from({ length: 11 }, (_unused, level) => attackAt(level))).toEqual([3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4]);
  });
});

describe("validação das regras de aprimoramento", () => {
  test("recusa versão de inventário incompatível, pó ausente e identificadores inválidos", () => {
    expect(() => validateEnhancementRules(enhancementRules, classGearInventoryContent)).toThrow(/inventoryVersion/);
    expect(() => validate(mutate((draft) => { draft.dustItemId = "unknown-dust"; }))).toThrow(/dustItemId: item fora do catálogo/);
    expect(() => validate(mutate((draft) => { draft.dustItemId = "copper-ore-extra"; }))).toThrow(/dustItemId/);
    expect(() => validate(mutate((draft) => { draft.version = "Versão Inválida"; }))).toThrow(/version/);
    expect(experimentalInventoryCatalogs.map(({ version }) => version)).toContain(enhancementRules.inventoryVersion);
  });

  test("exige dez etapas em ordem, com chances de 1 a 10.000 que não crescem", () => {
    expect(() => validate(mutate((draft) => { draft.steps.pop(); }))).toThrow(/esperadas 10 etapas/);
    expect(() => validate(mutate((draft) => { draft.steps.push({ ...stepOf(draft, 9), targetLevel: 11 }); }))).toThrow(/esperadas 10 etapas/);
    expect(() => validate(mutate((draft) => { draft.steps.reverse(); }))).toThrow(/targetLevel/);
    expect(() => validate(mutate((draft) => { stepOf(draft, 3).targetLevel = 5; }))).toThrow(/steps\[3\]\.targetLevel/);
    for (const successBps of [0, -1, 10_001, 0.5, Number.NaN]) {
      expect(() => validate(mutate((draft) => { stepOf(draft, 5).successBps = successBps; })), `chance ${successBps}`).toThrow(/successBps/);
    }
    expect(() => validate(mutate((draft) => { stepOf(draft, 2).successBps = 9_000; }))).toThrow(/a chance não pode crescer/);
  });

  test("recusa custos que diminuem, pó nulo e valores fora do tipo", () => {
    expect(() => validate(mutate((draft) => { stepOf(draft, 4).goldCost = 1n; }))).toThrow(/steps\[4\]\.goldCost/);
    expect(() => validate(mutate((draft) => { stepOf(draft, 4).goldCost = 30 as unknown as bigint; }))).toThrow(/goldCost/);
    expect(() => validate(mutate((draft) => { stepOf(draft, 9).goldCost = 9_223_372_036_854_775_807n; }))).toThrow(/goldCost/);
    // Ouro zero ou negativo deixaria a tentativa sem movimento de carteira: toda etapa custa ao menos 1.
    for (const goldCost of [0n, -1n]) {
      expect(() => validate(mutate((draft) => { stepOf(draft, 0).goldCost = goldCost; })), `ouro ${goldCost} em +1`)
        .toThrow(/steps\[0\]\.goldCost: esperado BigInt de pelo menos 1/);
    }
    expect(() => validate(mutate((draft) => { for (const step of draft.steps) step.goldCost = 0n; }))).toThrow(/steps\[0\]\.goldCost/);
    expect(() => validate(mutate((draft) => { stepOf(draft, 0).goldCost = 1n; stepOf(draft, 1).goldCost = 1n; }))).not.toThrow();
    for (const dustCost of [0, -1, 1.5, Number.NaN]) {
      expect(() => validate(mutate((draft) => { stepOf(draft, 0).dustCost = dustCost; })), `pó ${dustCost}`).toThrow(/dustCost/);
    }
    expect(() => validate(mutate((draft) => { stepOf(draft, 6).dustCost = 1; }))).toThrow(/steps\[6\]\.dustCost/);
  });

  test("recusa bônus por nível e patamares inválidos", () => {
    for (const bonus of [0, -400, 10_001, 0.5]) {
      expect(() => validate(mutate((draft) => { draft.bonusBpsPerLevel = bonus; })), `bônus ${bonus}`).toThrow(/bonusBpsPerLevel/);
    }
    expect(() => validate(mutate((draft) => { draft.tiers = []; }))).toThrow(/tiers/);
    expect(() => validate(mutate((draft) => { tierOf(draft, 0).minimumLevel = 2; }))).toThrow(/primeiro patamar começa no nível 1/);
    expect(() => validate(mutate((draft) => { tierOf(draft, 2).minimumLevel = 6; }))).toThrow(/crescer estritamente/);
    expect(() => validate(mutate((draft) => { tierOf(draft, 1).costMultiplier = 0; }))).toThrow(/costMultiplier/);
    expect(() => validate(mutate((draft) => { tierOf(draft, 1).costMultiplier = 1.5; }))).toThrow(/costMultiplier/);
    expect(() => validate(mutate((draft) => { tierOf(draft, 2).costMultiplier = 2; }))).toThrow(/o custo não pode diminuir com o patamar/);
  });
});
