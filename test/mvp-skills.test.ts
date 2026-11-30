import { describe, expect, test } from "vitest";
import { runExperiment } from "../apps/simulator/src/experiment.js";
import { createScenario } from "../apps/simulator/src/scenarios.js";
import {
  experimentalBalancedContent,
  experimentalMvpSkillContent,
  experimentalMvpSkillRules,
  mvpSkillCatalog,
} from "../packages/game-content/src/index.js";
import {
  availableSkillPoints,
  rankForSkillTarget,
  rankSkillLoadout,
  validateCombatContent,
} from "../packages/game-engine/src/index.js";
import { classIds } from "../packages/game-types/src/index.js";

describe("habilidades do MVP (D-289)", () => {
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
        expect(path.filter(({ kind }) => kind === "ultimate")).toHaveLength(1);
        return path.filter(({ kind }) => kind === "active").length;
      });
      expect(activeCounts.sort()).toEqual([1, 1, 2]);
    }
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

  test("cobra um ponto por rank e acumula os pontos vindos dos níveis", () => {
    expect(availableSkillPoints(1, [], 0)).toBe(0);
    expect(availableSkillPoints(8, learned, 0)).toBe(5);
    expect(availableSkillPoints(1, [], 1)).toBe(1);
    expect(rankForSkillTarget(6, learned, 0, skill, 5)).toBe(5);
    expect(rankForSkillTarget(3, learned, 0, skill, 1)).toBe(2);
    expect(() => rankForSkillTarget(5, learned, 0, skill, 5)).toThrow(
      /pontos de habilidade insuficientes/,
    );
    expect(() => rankForSkillTarget(6, learned, 0, skill, 6)).toThrow(/targetRank/);
    expect(() => rankForSkillTarget(1, [], 1, skill, 1)).toThrow(/nível insuficiente/);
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
