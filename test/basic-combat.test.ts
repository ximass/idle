import { describe, expect, expectTypeOf, test } from "vitest";
import {
  experimentalContent,
  experimentalPveSolo,
  experimentalRules,
} from "../packages/game-content/src/index.js";
import { advanceCombat, resumeCombat, simulate, simulateDiagnosticDuel } from "../packages/game-engine/src/index.js";
import type {
  CharacterSnapshot,
  CombatPosition,
  DiagnosticDuelInput,
  GameRules,
  MonsterSnapshot,
  PveSoloInput,
  PveTrioInput,
  PvpTrioInput,
  SecondaryStats,
  SimulationInput,
  SimulationResult,
} from "../packages/game-types/src/index.js";

const [mage] = experimentalPveSolo.players;
const [wolf] = experimentalPveSolo.enemies;
const content = {
  ...experimentalContent,
  contentVersion: "m1.06-test.1",
  weapons: experimentalContent.weapons.map((weapon) => ({
    ...weapon,
    baseDamage: 0,
    baseAttackIntervalMs: 100,
  })),
};
const rules: GameRules = {
  ...experimentalRules,
  versions: { ...experimentalRules.versions, contentVersion: content.contentVersion },
  minBasicAttackIntervalMs: 1,
  hit: { baseChanceBps: 10_000, minChanceBps: 10_000, maxChanceBps: 10_000 },
  critical: { baseChanceBps: 0, maxChanceBps: 0, damageMultiplierBps: 15_000 },
  block: { maxChanceBps: 0, reductionBps: 0 },
  mitigation: { capBps: 0, halfPoint: 1 },
};
const settings = { versions: rules.versions, seed: "basic-combat", maxDurationMs: 501 };
const referenceStats: SecondaryStats = {
  maxHp: 100,
  maxMp: 100,
  physicalAttack: 10,
  magicAttack: 10,
  physicalDefense: 0,
  magicDefense: 0,
  attackSpeedBonusBps: 0,
  evasionChanceBps: 0,
  healingPower: 0,
  manaRegenBpsPerSecond: 0,
  criticalChanceBps: 0,
  blockChanceBps: 0,
};
const weapons = { warrior: "training-sword", mage: "apprentice-staff", cleric: "acolyte-mace" };

function character(
  id: string,
  classId: keyof typeof weapons = "warrior",
  position: CombatPosition = "front",
  overrides: Partial<SecondaryStats> = {},
): CharacterSnapshot {
  const secondaryStats = { ...referenceStats, ...overrides };
  return {
    ...mage,
    id,
    classId,
    position,
    secondaryStats,
    resources: { hp: secondaryStats.maxHp, mp: secondaryStats.maxMp },
    build: { weaponId: weapons[classId], actions: [], passives: [] },
  };
}

function monster(id: string, position: CombatPosition, hp: number): MonsterSnapshot {
  return {
    ...wolf,
    id,
    position,
    secondaryStats: { ...referenceStats, maxHp: hp, maxMp: 0, physicalAttack: 0, magicAttack: 0 },
    resources: { hp, mp: 0 },
  };
}

function trio(prefix: string, overrides?: Partial<SecondaryStats>): PvpTrioInput["attackers"] {
  return [
    character(`${prefix}-front`, "warrior", "front", overrides),
    character(`${prefix}-middle`, "mage", "middle", overrides),
    character(`${prefix}-rear`, "cleric", "rear", overrides),
  ];
}

function completed(result: SimulationResult) {
  if (result.status === "technical-failure") throw new Error(result.message);
  return result;
}

describe("poções automáticas", () => {
  const itemId = "minor-health-potion";
  const autoPotion = { itemId, thresholdBps: 5_000, healBps: 4_000 };

  test("cura no golpe que atinge o limiar, antes do próximo golpe simultâneo", () => {
    const players = trio("hero");
    const enemy = (id: string, position: CombatPosition) => {
      const snapshot = monster(id, position, 1_000);
      return { ...snapshot, secondaryStats: { ...snapshot.secondaryStats, physicalAttack: 50 } };
    };
    const input: PveTrioInput = {
      ...settings, maxDurationMs: 200, mode: "pve-trio", players,
      enemies: [enemy("enemy-front", "front"), enemy("enemy-middle", "middle"), enemy("enemy-rear", "rear")],
      consumables: [{ itemId, quantity: 2n }], autoPotion,
    };
    const result = completed(simulate(input, rules, content, { trace: true }));
    const frontEvents = result.trace?.filter((event) => "targetId" in event && event.targetId === "hero-front");
    expect(frontEvents).toMatchObject([
      { kind: "basic-attack", atMs: 100, effectiveDamage: 50 },
      { kind: "potion", atMs: 100, effectiveHealing: 40, itemId },
      { kind: "basic-attack", atMs: 100, effectiveDamage: 50 },
      { kind: "potion", atMs: 100, effectiveHealing: 40, itemId },
      { kind: "basic-attack", atMs: 100, effectiveDamage: 50 },
    ]);
    expect(result.finalResources).toContainEqual({ combatantId: "hero-front", hp: 30, mp: 100 });
    const { trace, ...withoutTrace } = result;
    expect(simulate(input, rules, content)).toEqual(withoutTrace);

    const first = advanceCombat(input, rules, content, 100, { trace: true });
    expect(first).toMatchObject({ status: "in-progress", checkpoint: { potionsUsed: "0" }, trace: [] });
    if (first.status !== "in-progress") throw new Error("Combate encerrado cedo.");
    const second = resumeCombat(JSON.parse(JSON.stringify(first.checkpoint)), rules, content, 101, { trace: true });
    expect(second).toMatchObject({ status: "in-progress", checkpoint: { potionsUsed: "2" }, trace });
    if (second.status !== "in-progress") throw new Error("Combate encerrado cedo.");
    expect(resumeCombat(second.checkpoint, rules, content)).toEqual(withoutTrace);

    const lethal = completed(simulate({ ...input, consumables: [{ itemId, quantity: 0n }] }, rules, content, { trace: true }));
    expect(lethal.potionsUsed).toBe("0");
    expect(lethal.finalResources).toContainEqual({ combatantId: "hero-front", hp: 0, mp: 100 });
  });

  test("a reserva do trio atende um aliado ferido na retaguarda antes da primeira ação", () => {
    const [front, middle, rear] = trio("hero");
    const result = completed(simulate({
      ...settings, mode: "pve-trio",
      players: [front, { ...middle, resources: { hp: 0, mp: 0 } }, { ...rear, resources: { hp: 70, mp: 100 } }],
      enemies: [monster("enemy", "front", 100)],
      consumables: [{ itemId, quantity: 2n }], autoPotion: { ...autoPotion, thresholdBps: 10_000 },
    }, rules, content, { trace: true }));
    expect(result.trace?.[0]).toEqual({ kind: "potion", atMs: 0, targetId: rear.id, itemId, effectiveHealing: 30 });
    expect(result.potionsUsed).toBe("1");
  });

  test("dano letal mantém o nocaute mesmo com uma poção disponível", () => {
    const enemy = monster("enemy", "front", 1_000);
    const result = completed(simulate({
      ...settings, mode: "pve-solo", players: [character("hero")],
      enemies: [{ ...enemy, secondaryStats: { ...enemy.secondaryStats, physicalAttack: 100 } }],
      consumables: [{ itemId, quantity: 1n }], autoPotion,
    }, rules, content, { trace: true }));
    expect(result.outcome).toEqual({ kind: "victory", winner: "enemies" });
    expect(result.potionsUsed).toBe("0");
  });
});

describe("execução de ataques básicos", () => {
  test("reproduz o encontro experimental congelado com e sem trace", () => {
    const before = structuredClone(experimentalPveSolo);
    const withoutTrace = completed(
      simulate(experimentalPveSolo, experimentalRules, experimentalContent),
    );
    const { trace, ...withTrace } = completed(
      simulate(experimentalPveSolo, experimentalRules, experimentalContent, { trace: true }),
    );

    expect(experimentalPveSolo).toEqual(before);
    expect(withTrace).toEqual(withoutTrace);
    expect(simulate(experimentalPveSolo, experimentalRules, experimentalContent)).toEqual(
      withoutTrace,
    );
    expect(withoutTrace).not.toHaveProperty("trace");
    expect(trace).toHaveLength(12);
    expect(withoutTrace).toMatchObject({
      outcome: { kind: "victory", winner: "players" },
      durationMs: 10_115,
      finalResources: [
        { combatantId: "fixture-mage", hp: 22, mp: 93 },
        { combatantId: "fixture-wolf", hp: 0, mp: 0 },
      ],
      metrics: { processedEvents: 11 },
    });
  });

  test("usa o atributo da arma e exclui ataques no prazo", () => {
    const attacker = character("a", "warrior", "front", { physicalAttack: 4, magicAttack: 70 });
    const defender = character("d", "mage", "front", { physicalAttack: 80, magicAttack: 7 });
    const result = completed(
      simulateDiagnosticDuel(
        { ...settings, attacker, defender, maxDurationMs: 200 },
        rules,
        content,
        { trace: true },
      ),
    );

    expect(result.durationMs).toBe(200);
    expect(result.outcome).toEqual({ kind: "draw" });
    expect(result.trace).toMatchObject([
      {
        atMs: 100,
        attackerId: "a",
        targetId: "d",
        damageType: "physical",
        effectiveDamage: 4,
        hit: true,
      },
      {
        atMs: 100,
        attackerId: "d",
        targetId: "a",
        damageType: "magic",
        effectiveDamage: 7,
        hit: true,
      },
    ]);
    expect(result.finalResources).toEqual([
      { combatantId: "a", hp: 93, mp: 100 },
      { combatantId: "d", hp: 96, mp: 100 },
    ]);
    expect(result.metrics).toMatchObject({
      processedEvents: 2,
      combatants: [
        {
          combatantId: "a",
          basicAttacks: 1,
          hits: 1,
          criticalHits: 0,
          blocks: 0,
          damageDealt: "4",
          damageReceived: "7",
        },
        {
          combatantId: "d",
          basicAttacks: 1,
          hits: 1,
          criticalHits: 0,
          blocks: 0,
          damageDealt: "7",
          damageReceived: "4",
        },
      ],
    });
  });

  test("carrega o resíduo fracionário para o próximo ataque", () => {
    const attacker = character("a", "warrior", "front", { physicalAttack: 1 });
    const baseDefender = monster("d", "front", 1);
    const defender = {
      ...baseDefender,
      secondaryStats: { ...baseDefender.secondaryStats, physicalDefense: 1 },
    };
    const result = completed(
      simulateDiagnosticDuel(
        { ...settings, attacker, defender },
        { ...rules, mitigation: { capBps: 10_000, halfPoint: 1 } },
        content,
        { trace: true },
      ),
    );
    const attacks = result.trace?.filter(
      (event) => event.kind === "basic-attack" && event.attackerId === "a",
    );

    expect(attacks).toMatchObject([
      { atMs: 100, resolvedDamage: 0, hit: true },
      { atMs: 200, resolvedDamage: 1, hit: true },
    ]);
    expect(result.outcome).toEqual({ kind: "victory", winner: "attackers" });
  });

  test("registra crítico de quem ataca e bloqueio físico de quem recebe o golpe", () => {
    const attacker = character("a", "warrior", "front", {
      criticalChanceBps: 10_000,
      blockChanceBps: 10_000,
    });
    const defender = character("d", "mage", "front", { blockChanceBps: 10_000 });
    const result = completed(
      simulateDiagnosticDuel(
        { ...settings, attacker, defender, maxDurationMs: 101 },
        {
          ...rules,
          critical: { ...rules.critical, maxChanceBps: 10_000 },
          block: { maxChanceBps: 10_000, reductionBps: 5_000 },
        },
        content,
        { trace: true },
      ),
    );

    expect(result.trace).toMatchObject([
      { attackerId: "a", critical: true, blocked: true, effectiveDamage: 7 },
      { attackerId: "d", critical: false, blocked: false, effectiveDamage: 10 },
    ]);
    expect(result.metrics.combatants).toMatchObject([
      { combatantId: "a", criticalHits: 1, blocks: 0 },
      { combatantId: "d", criticalHits: 0, blocks: 1 },
    ]);
  });

  test("preserva recursos de PvE e regenera mana em tempo virtual até o prazo", () => {
    const actor = character("p", "warrior", "front", {
      physicalAttack: 0,
      maxMp: 10,
      manaRegenBpsPerSecond: 3_333,
    });
    const input: PveSoloInput = {
      ...settings,
      mode: "pve-solo",
      maxDurationMs: 1_000,
      players: [{ ...actor, resources: { hp: 5, mp: 0 } }],
      enemies: [monster("m", "front", 100)],
      consumables: [{ itemId: "test-potion", quantity: 2n }],
    };
    const result = completed(simulate(input, rules, content));

    expect(result.finalResources.find(({ combatantId }) => combatantId === "p")).toEqual({
      combatantId: "p",
      hp: 5,
      mp: 3,
    });
    expect(input.consumables).toEqual([{ itemId: "test-potion", quantity: 2n }]);
    expect(result.metrics.processedEvents).toBe(18);
  });

  test("trio PvE escolhe primeiro a frente e conserva alvos ao longo do lote", () => {
    const input: PveTrioInput = {
      ...settings,
      mode: "pve-trio",
      players: trio("p"),
      consumables: [],
      enemies: [
        monster("rear", "rear", 10),
        monster("front-b", "front", 10),
        monster("middle", "middle", 10),
        monster("front-a", "front", 15),
      ],
    };
    const result = completed(simulate(input, rules, content, { trace: true }));
    const playerAttacks = result.trace?.filter(
      (event) => event.kind === "basic-attack" && event.attackerId.startsWith("p-"),
    );

    expect(playerAttacks).toMatchObject([
      { atMs: 100, targetId: "front-a", effectiveDamage: 10 },
      { atMs: 100, targetId: "front-a", effectiveDamage: 5 },
      { atMs: 100, targetId: "front-a", effectiveDamage: 0 },
      { atMs: 200, targetId: "front-b" },
      { atMs: 200, targetId: "front-b" },
      { atMs: 200, targetId: "front-b" },
      { atMs: 300, targetId: "middle" },
      { atMs: 300, targetId: "middle" },
      { atMs: 300, targetId: "middle" },
      { atMs: 400, targetId: "rear" },
      { atMs: 400, targetId: "rear" },
      { atMs: 400, targetId: "rear" },
    ]);
    expect(result.outcome).toEqual({ kind: "victory", winner: "players" });
    expect(result.durationMs).toBe(400);
  });

  test("golpes simultâneos de dois lados resolvem antes de declarar a eliminação", () => {
    const attacker = character("a", "warrior", "front", { maxHp: 5 });
    const defender = character("b", "warrior", "front", { maxHp: 5 });
    for (const [first, second] of [
      [attacker, defender],
      [defender, attacker],
    ] as const) {
      const result = completed(
        simulateDiagnosticDuel({ ...settings, attacker: first, defender: second }, rules, content, {
          trace: true,
        }),
      );
      expect(result.outcome).toEqual({ kind: "draw" });
      expect(result.durationMs).toBe(100);
      expect(result.finalResources.map(({ hp }) => hp)).toEqual([0, 0]);
      expect(result.trace?.map(({ kind }) => kind)).toEqual([
        "basic-attack",
        "basic-attack",
        "knockout",
        "knockout",
      ]);
    }
  });

  test("cancela o próximo ataque se a origem cair antes dele", () => {
    const player = character("p", "warrior", "front", { attackSpeedBonusBps: 10_000 });
    const fragile = monster("early-ko", "front", 5);
    const input: PveSoloInput = {
      ...settings,
      mode: "pve-solo",
      maxDurationMs: 101,
      players: [player],
      enemies: [
        {
          ...fragile,
          secondaryStats: { ...fragile.secondaryStats, maxMp: 20, manaRegenBpsPerSecond: 10_000 },
        },
        monster("remaining", "rear", 30),
      ],
      consumables: [],
    };
    const result = completed(simulate(input, rules, content, { trace: true }));
    expect(result.metrics.processedEvents).toBe(3);
    expect(result.finalResources.find(({ combatantId }) => combatantId === fragile.id)).toEqual({
      combatantId: fragile.id,
      hp: 0,
      mp: 1,
    });
    expect(result.trace).toMatchObject([
      { kind: "basic-attack", atMs: 50, attackerId: "p", targetId: "early-ko" },
      { kind: "knockout", atMs: 50, combatantId: "early-ko" },
      { kind: "basic-attack", atMs: 100, attackerId: "remaining", targetId: "p" },
      { kind: "basic-attack", atMs: 100, attackerId: "p", targetId: "remaining" },
    ]);
  });

  test("reconhece derrota inicial no PvE e mantém HP e MP do incapacitado", () => {
    const player = character("p", "warrior", "front", { manaRegenBpsPerSecond: 10_000 });
    const input: PveSoloInput = {
      ...settings,
      mode: "pve-solo",
      players: [{ ...player, resources: { hp: 0, mp: 11 } }],
      enemies: [monster("m", "front", 10)],
      consumables: [],
    };
    const result = completed(simulate(input, rules, content, { trace: true }));
    expect(result).toMatchObject({
      outcome: { kind: "victory", winner: "enemies" },
      durationMs: 0,
      trace: [],
    });
    expect(result.finalResources.find(({ combatantId }) => combatantId === "p")).toEqual({
      combatantId: "p",
      hp: 0,
      mp: 11,
    });
  });

  test("mantém totais exatos quando o dano combinado supera um inteiro seguro", () => {
    const max = Number.MAX_SAFE_INTEGER;
    const input: PveSoloInput = {
      ...settings,
      mode: "pve-solo",
      players: [character("p", "warrior", "front", { physicalAttack: max })],
      enemies: [monster("m1", "front", max), monster("m2", "rear", max)],
      consumables: [],
    };
    const result = completed(simulate(input, rules, content));
    expect(
      result.metrics.combatants.find(({ combatantId }) => combatantId === "p")?.damageDealt,
    ).toBe("18014398509481982");
  });
});

describe("PvP espelhado e validações", () => {
  const attackers = trio("red", { physicalAttack: 21, magicAttack: 21, criticalChanceBps: 1_400 });
  const defenders = trio("blue", { physicalAttack: 13, magicAttack: 13, maxHp: 60 });
  const arena: PvpTrioInput = { ...settings, mode: "pvp-trio", attackers, defenders };

  test("arena inicia com HP e mana máximos sem normalizar os atributos", () => {
    const lowResources = ([
      first,
      second,
      third,
    ]: PvpTrioInput["attackers"]): PvpTrioInput["attackers"] => [
      { ...first, resources: { hp: 0, mp: 0 } },
      { ...second, resources: { hp: 1, mp: 2 } },
      { ...third, resources: { hp: 2, mp: 3 } },
    ];
    const input = {
      ...arena,
      attackers: lowResources(attackers),
      defenders: lowResources(defenders),
      maxDurationMs: 100,
    };
    const result = completed(simulate(input, rules, content, { trace: true }));
    expect(result.finalResources).toEqual([
      ...defenders.map(({ id }) => ({ combatantId: id, hp: 60, mp: 100 })),
      ...attackers.map(({ id }) => ({ combatantId: id, hp: 100, mp: 100 })),
    ]);
    expect(result.trace).toEqual([]);
    expect(input.attackers[0].resources).toEqual({ hp: 0, mp: 0 });
  });

  test("espelha vencedores sem alterar ataques ou recursos ao trocar lados e ordem", () => {
    const randomRules: GameRules = {
      ...rules,
      hit: { baseChanceBps: 7_000, minChanceBps: 0, maxChanceBps: 10_000 },
      critical: { ...rules.critical, maxChanceBps: 2_000 },
    };
    const reverse = ([
      first,
      second,
      third,
    ]: PvpTrioInput["attackers"]): PvpTrioInput["attackers"] => [third, second, first];
    const traces = new Set<string>();
    let victories = 0;
    for (let index = 0; index < 16; index += 1) {
      const input = { ...arena, seed: `mirror-${index}`, maxDurationMs: 1_201 };
      const { outcome, ...original } = completed(
        simulate(input, randomRules, content, { trace: true }),
      );
      const { outcome: mirroredOutcome, ...mirrored } = completed(
        simulate(
          { ...input, attackers: reverse(defenders), defenders: reverse(attackers) },
          randomRules,
          content,
          { trace: true },
        ),
      );
      expect(mirrored).toEqual(original);
      if (outcome.kind === "victory") {
        expect(mirroredOutcome).toEqual({
          kind: "victory",
          winner: outcome.winner === "attackers" ? "defenders" : "attackers",
        });
        victories += 1;
      } else {
        expect(mirroredOutcome).toEqual(outcome);
      }
      traces.add(JSON.stringify(original.trace));
    }
    expect(victories).toBeGreaterThan(0);
    expect(traces.size).toBeGreaterThan(1);
  });

  test("rejeita tamanho, tipo, classe ou identidade inválida na formação", () => {
    const invalidCases = [
      { ...arena, attackers: [attackers[0], attackers[1]] },
      { ...arena, defenders: [wolf, defenders[1], defenders[2]] },
      { ...arena, defenders: [defenders[0], defenders[1], character("class-repeated")] },
      { ...arena, defenders: [defenders[0], defenders[1], character(attackers[0].id, "cleric")] },
      { ...experimentalPveSolo, versions: settings.versions, players: [mage, attackers[0]] },
      { ...experimentalPveSolo, versions: settings.versions, enemies: [] },
      { ...experimentalPveSolo, versions: settings.versions, enemies: [mage] },
    ];
    for (const input of invalidCases) {
      expect(Reflect.apply(simulate, undefined, [input, rules, content])).toMatchObject({
        status: "technical-failure",
        reason: "invalid-input",
      });
    }
  });

  test("rejeita recursos, posição, tempo, semente e consumíveis inválidos", () => {
    const invalidCases = [
      { ...arena, maxDurationMs: 0 },
      { ...arena, maxDurationMs: Number.MAX_SAFE_INTEGER + 1 },
      { ...arena, seed: "" },
      { ...arena, consumables: [] },
      { ...arena, consumables: undefined },
      {
        ...arena,
        attackers: [{ ...attackers[0], position: "invalid" }, attackers[1], attackers[2]],
      },
      {
        ...arena,
        attackers: [{ ...attackers[0], resources: { hp: 101, mp: 0 } }, attackers[1], attackers[2]],
      },
      {
        ...experimentalPveSolo,
        versions: settings.versions,
        consumables: [{ itemId: "potion", quantity: -1n }],
      },
      {
        ...experimentalPveSolo,
        versions: settings.versions,
        consumables: [{ itemId: "potion", quantity: 1 }],
      },
    ];
    for (const input of invalidCases) {
      expect(Reflect.apply(simulate, undefined, [input, rules, content])).toMatchObject({
        status: "technical-failure",
        reason: "invalid-input",
      });
    }
  });

  test("separa o duelo diagnóstico dos modos públicos", () => {
    expectTypeOf<DiagnosticDuelInput>().not.toExtend<SimulationInput>();
    const duel: DiagnosticDuelInput = {
      ...settings,
      attacker: attackers[0],
      defender: defenders[0],
    };
    expect(Reflect.apply(simulate, undefined, [duel, rules, content])).toMatchObject({
      status: "technical-failure",
      reason: "invalid-input",
      message: expect.stringMatching(/mode/),
    });
  });

  test("rejeita versões ausentes mesmo quando entrada e regras coincidem", () => {
    const wrongEngine = { ...settings.versions, engineVersion: "0.1.0-experimental.2" };
    const wrongSchema = { ...settings.versions, schemaVersion: 2 };
    const cases = [
      simulate({ ...arena, versions: wrongEngine }, rules, content),
      simulate({ ...arena, versions: wrongEngine }, { ...rules, versions: wrongEngine }, content),
      simulate({ ...arena, versions: wrongSchema }, { ...rules, versions: wrongSchema }, content),
      simulate(arena, rules, { ...content, contentVersion: "missing" }),
    ];
    for (const result of cases) {
      expect(result).toMatchObject({
        status: "technical-failure",
        reason: "incompatible-versions",
      });
      expect(result).not.toHaveProperty("outcome");
    }
  });

  test("classifica limites de eventos e danos fora da faixa como falhas técnicas", () => {
    const duel = { ...settings, attacker: attackers[0], defender: defenders[0] };
    const budget = simulateDiagnosticDuel(duel, rules, content, {
      eventLimits: { maxEvents: 1, maxEventsPerInstant: 2 },
    });
    const perInstant = simulateDiagnosticDuel(duel, rules, content, {
      eventLimits: { maxEvents: 99, maxEventsPerInstant: 1 },
    });
    const tooLarge = simulateDiagnosticDuel(
      {
        ...duel,
        attacker: character("large", "warrior", "front", {
          physicalAttack: Number.MAX_SAFE_INTEGER,
        }),
      },
      rules,
      {
        ...content,
        weapons: content.weapons.map((weapon) => ({ ...weapon, baseDamage: 1 })),
      },
    );
    expect(budget).toMatchObject({
      status: "technical-failure",
      reason: "event-limit",
      message: expect.stringMatching(/maxEvents/),
    });
    expect(perInstant).toMatchObject({
      status: "technical-failure",
      reason: "event-limit",
      message: expect.stringMatching(/maxEventsPerInstant/),
    });
    expect(tooLarge).toMatchObject({ status: "technical-failure", reason: "numeric-limit" });
    for (const result of [budget, perInstant, tooLarge])
      expect(result).not.toHaveProperty("outcome");
  });
});
