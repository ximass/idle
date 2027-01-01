import { describe, expect, test } from "vitest";
import { runExperiment } from "../apps/simulator/src/experiment.js";
import { createScenario, soloReferenceScenarioIds } from "../apps/simulator/src/scenarios.js";
import { soloReferenceContent, soloReferenceRules } from "../packages/game-content/src/index.js";
import {
  advanceCombat,
  availableSkillPoints,
  resolveDamage,
  resumeCombat,
  simulate,
  validateCombatBuild,
} from "../packages/game-engine/src/index.js";
import type { ClassId, PveSoloInput } from "../packages/game-types/src/index.js";

function referenceInput(classId: ClassId): PveSoloInput {
  const { input } = createScenario(`pve-solo-reference-${classId}`);
  if (!("mode" in input) || input.mode !== "pve-solo") throw new Error("Referência solo ausente.");
  return input;
}

function onlyActive(input: PveSoloInput, skillId: string): PveSoloInput {
  const [player] = input.players;
  return {
    ...input,
    players: [
      {
        ...player,
        build: {
          ...player.build,
          actions: [{ skillId, rank: 1, condition: { kind: "always" } }],
        },
      },
    ],
  };
}

const options = { trace: true } as const;

describe("builds solo de referência", () => {
  test.each(soloReferenceScenarioIds)("executa %s com a build histórica do nível 4 e o orçamento atual do nível 10", (id) => {
    const scenario = createScenario(id);
    const { input } = scenario;
    if (!("mode" in input) || input.mode !== "pve-solo")
      throw new Error("Referência solo ausente.");
    const [player] = input.players;
    expect(player.build.actions).toHaveLength(3);
    expect(availableSkillPoints(10, player.build.actions, 1)).toBe(0);
    validateCombatBuild(player.build, scenario.content, player.level, player.classId);
    const result = runExperiment(scenario, { baseSeed: "m3.02-solo", runs: 16, trace: false });
    expect(result.outcomes).toMatchObject({ completed: 16, failed: 0 });
  });

  test("Redemoinho atinge cada inimigo vivo e funciona com um único alvo", () => {
    const input = onlyActive(referenceInput("warrior"), "whirlwind");
    const [front] = input.enemies;
    const rear = { ...front, id: "rear-wolf", position: "rear" as const };
    for (const enemies of [[front], [front, rear]] as const) {
      const result = advanceCombat(
        { ...input, enemies },
        soloReferenceRules,
        soloReferenceContent,
        2_000,
        options,
      );
      if (result.status === "technical-failure") throw new Error(result.message);
      const ids = result.trace?.flatMap((event) =>
        event.kind === "skill-damage" && event.skillId === "whirlwind" ? [event.targetId] : [],
      );
      expect(ids).toEqual(enemies.map(({ id }) => id));
    }
  });

  test("Ataque Furtivo alcança a retaguarda e tem alvo quando só há inimigo frontal", () => {
    const input = onlyActive(referenceInput("rogue"), "sneak-attack");
    const [front] = input.enemies;
    const rear = { ...front, id: "rear-wolf", position: "rear" as const };
    for (const enemies of [[front], [front, rear]] as const) {
      const result = advanceCombat(
        { ...input, enemies },
        soloReferenceRules,
        soloReferenceContent,
        2_000,
        options,
      );
      expect(result).toMatchObject({
        trace: expect.arrayContaining([
          expect.objectContaining({
            kind: "skill-damage",
            skillId: "sneak-attack",
            targetId: enemies.at(-1)?.id,
          }),
        ]),
      });
    }
  });

  test("os disparos aplicam contorno de evasão, penetração e dois impactos", () => {
    const {
      players: [archer],
      enemies: [wolf],
    } = referenceInput("archer");
    const power = { damageType: "physical", flatDamage: 10, powerMultiplierBps: 10_000 } as const;
    const opponent = { ...wolf.secondaryStats, evasionChanceBps: 3_000, physicalDefense: 500 };
    const rolls = { hit: 7_500, critical: 9_999, block: 9_999 };
    const attack = (
      aim: typeof power & { bypassEvasionBps?: number; defensePenetrationBps?: number },
      hit = rolls.hit,
    ) => resolveDamage(aim, archer.secondaryStats, opponent, { ...rolls, hit }, soloReferenceRules);
    expect(attack(power).hit).toBe(false);
    expect(attack({ ...power, bypassEvasionBps: 5_000 }).hit).toBe(true);
    expect(attack({ ...power, defensePenetrationBps: 3_000 }, 0).amount).toBeGreaterThan(
      attack(power, 0).amount,
    );

    const input = onlyActive(referenceInput("archer"), "double-shot");
    const result = advanceCombat(input, soloReferenceRules, soloReferenceContent, 2_000, options);
    if (result.status === "technical-failure") throw new Error(result.message);
    expect(
      result.trace?.filter(
        (event) => event.kind === "skill-damage" && event.skillId === "double-shot",
      ),
    ).toHaveLength(2);
  });

  test("o veneno substitui a camada mais próxima de expirar e mantém os ticks após retomada", () => {
    const input = onlyActive(referenceInput("rogue"), "poisoned-blade");
    const [wolf] = input.enemies;
    const encounter: PveSoloInput = {
      ...input,
      maxDurationMs: 17_000,
      enemies: [
        {
          ...wolf,
          resources: { ...wolf.resources, hp: 10_000 },
          secondaryStats: { ...wolf.secondaryStats, maxHp: 10_000, physicalAttack: 0 },
        },
      ],
    };
    const content = {
      ...soloReferenceContent,
      weapons: soloReferenceContent.weapons.map((weapon) =>
        weapon.id === input.players[0].build.weaponId
          ? { ...weapon, baseAttackIntervalMs: 1_020 }
          : weapon,
      ),
    };
    const partial = advanceCombat(encounter, soloReferenceRules, content, 8_500, options);
    if (partial.status !== "in-progress") throw new Error("Checkpoint de veneno ausente.");
    const poison = partial.checkpoint.combatants
      .find(({ combatantId }) => combatantId === wolf.id)
      ?.statuses.filter(({ skillId }) => skillId === "poisoned-blade");
    expect(poison?.map(({ stackIndex }) => stackIndex ?? 0).sort()).toEqual([0, 1]);
    expect(partial.trace).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "status", change: "replaced", skillId: "poisoned-blade" }),
      ]),
    );
    const resumed = resumeCombat(
      JSON.parse(JSON.stringify(partial.checkpoint)),
      soloReferenceRules,
      content,
      undefined,
      options,
    );
    if (resumed.status !== "completed") throw new Error("Combate de referência não retomou.");
    expect({ ...resumed, trace: [...(partial.trace ?? []), ...(resumed.trace ?? [])] }).toEqual(
      simulate(encounter, soloReferenceRules, content, options),
    );
  });

  test("Escudo Sagrado protege o próprio Paladino em solo", () => {
    const input = onlyActive(referenceInput("paladin"), "holy-shield");
    const result = advanceCombat(input, soloReferenceRules, soloReferenceContent, 3_000, options);
    expect(result).toMatchObject({
      trace: expect.arrayContaining([
        expect.objectContaining({
          kind: "status",
          effect: "barrier",
          change: "applied",
          skillId: "holy-shield",
          targetId: input.players[0].id,
        }),
      ]),
    });
  });
});
