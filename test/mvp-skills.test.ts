import { describe, expect, test } from "vitest";
import { runExperiment } from "../apps/simulator/src/experiment.js";
import { createScenario } from "../apps/simulator/src/scenarios.js";
import {
  experimentalBalancedContent,
  experimentalMvpSkillContent,
  experimentalMvpSkillRules,
  mvpSkillCatalog,
  pacedContent,
  unifiedContent,
  unifiedRules,
} from "../packages/game-content/src/index.js";
import {
  availableSkillPoints,
  rankForSkillTarget,
  rankSkillLoadout,
  validateCombatContent,
} from "../packages/game-engine/src/index.js";
import { classIds } from "../packages/game-types/src/index.js";

describe("habilidades do MVP (D-351)", () => {
  test("mantém a distribuição aprovada em todos os caminhos", () => {
    const { skills } = mvpSkillCatalog;
    expect(skills).toHaveLength(60);
    expect(new Set(skills.map(({ id }) => id)).size).toBe(60);
    for (const classId of classIds) {
      const classSkills = skills.filter(({ owner }) => owner.classId === classId);
      const pathIds = new Set(classSkills.map(({ owner }) => owner.specializationId));
      expect(pathIds.size).toBe(3);
      const activeCounts = [...pathIds].map((pathId) => {
        const path = classSkills.filter(({ owner }) => owner.specializationId === pathId);
        expect(path.filter(({ kind }) => kind === "passive")).toHaveLength(1);
        return path.filter(({ kind }) => kind === "active").length;
      });
      expect(activeCounts.sort()).toEqual([2, 2, 3]);
    }
  });

  test("libera as 60 habilidades no nível 1 e preserva os custos e efeitos de cada rank", () => {
    validateCombatContent(unifiedContent, unifiedRules);
    for (const { id, kind, owner } of mvpSkillCatalog.skills) {
      const skill = unifiedContent.skills.find((entry) => entry.id === id);
      expect(skill).toMatchObject({ kind, owner, requiredLevel: 1 });
      expect(skill?.ranks).toEqual(pacedContent.skills.find((entry) => entry.id === id)?.ranks);
    }
    expect(pacedContent.skills.find(({ id }) => id === "meteor")).toMatchObject({ kind: "ultimate", requiredLevel: 7 });
  });

  test("valida o recorte experimental e preserva o catálogo histórico", () => {
    validateCombatContent(experimentalMvpSkillContent, experimentalMvpSkillRules);
    const classSkills = experimentalMvpSkillContent.skills.filter(
      ({ owner }) => owner.kind === "class",
    );
    const identities = new Map(mvpSkillCatalog.skills.map((skill) => [skill.id, skill]));
    expect(classSkills).toHaveLength(12);
    for (const { id, kind, owner } of classSkills) {
      expect(identities.get(id)).toMatchObject({ id, kind, owner });
    }
    expect(experimentalBalancedContent.skills.map(({ id }) => id)).toEqual(
      expect.arrayContaining(["shield-bash", "renewal", "blessing"]),
    );
    expect(() =>
      validateCombatContent(experimentalBalancedContent, experimentalMvpSkillRules),
    ).toThrow(/versão incompatível/);
  });

  test("executa as habilidades de referência pelo mesmo simulador em uma versão explícita", () => {
    const scenario = createScenario("pve-mvp-trio", { contentVersion: "0.1.0-experimental.5" });
    const options = { baseSeed: "m3.02-reference", runs: 8, trace: true };
    const result = runExperiment(scenario, options);
    expect(result.outcomes).toMatchObject({ completed: options.runs, failed: 0 });
    const casts = result.traces?.flatMap(({ events }) =>
      events.flatMap((event) =>
        event.kind === "skill" && event.stage === "complete" ? [event.skillId] : [],
      ),
    );
    expect(casts).toEqual(
      expect.arrayContaining([
        "guard-break",
        "brutal-strike",
        "ice-lance",
        "divine-flame",
        "holy-judgment",
      ]),
    );
    expect(runExperiment(scenario, options)).toEqual(result);
    expect(() =>
      createScenario("pve-mvp-trio", { contentVersion: "0.1.0-experimental.3" }),
    ).toThrow(/Combinação de versões indisponível/);
  });
});

describe("progressão de habilidades", () => {
  const skill = { id: "fireball", requiredLevel: 2 };
  const learned = [{ skillId: skill.id, rank: 2 }];

  test.each([[1, 1], [4, 1], [5, 2], [9, 2], [10, 3], [15, 4], [25, 6], [145, 30], [245, 50], [250, 51]])(
    "no nível %i acumulou %i pontos", (level, expected) => {
      expect(availableSkillPoints(level, [], 1)).toBe(expected);
    },
  );

  test("cobra um ponto por rank e preserva gastos repetidos", () => {
    expect(availableSkillPoints(1, [], 0)).toBe(0);
    expect(availableSkillPoints(10, learned, 1)).toBe(1);
    expect(rankForSkillTarget(20, learned, 1, skill, 5)).toBe(5);
    expect(rankForSkillTarget(5, learned, 1, skill, 1)).toBe(2);
    expect(() => rankForSkillTarget(19, learned, 1, skill, 5)).toThrow(/pontos de habilidade insuficientes/);
    expect(() => rankForSkillTarget(20, learned, 1, skill, 6)).toThrow(/targetRank/);
    expect(() => rankForSkillTarget(1, [], 1, skill, 1)).toThrow(/nível insuficiente/);
    for (const invalid of [0, 4.9, Number.POSITIVE_INFINITY]) {
      expect(() => availableSkillPoints(invalid, [], 1)).toThrow(/level/);
    }
  });

  test("monta a prioridade com ranks aprendidos e copia as condições", () => {
    const condition = { kind: "always" } as const;
    const action = { skillId: "fireball", condition };
    const loadout = { actions: [action], passives: ["iron-skin"] };
    const ranked = rankSkillLoadout(loadout, [...learned, { skillId: "iron-skin", rank: 3 }]);
    expect(ranked).toEqual({
      actions: [{ ...action, rank: 2 }],
      passives: [{ skillId: "iron-skin", rank: 3 }],
    });
    expect(ranked.actions[0]?.condition).not.toBe(condition);
    expect(() => rankSkillLoadout(loadout, learned)).toThrow(/habilidade ainda não aprendida/);
  });
});
