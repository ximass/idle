import { alphaProgression, arenaReferenceMember, mvpAlphaContent } from "../packages/game-content/src/index.js";
import { availableSkillPoints, earnedFreeAttributePoints } from "../packages/game-engine/src/index.js";
import { classIds } from "../packages/game-types/src/index.js";
import { describe, expect, test, vi } from "vitest";
import { compareDungeonWithSolo } from "../apps/simulator/src/activity.js";
import {
  buildVariants, plannedAllocation, plannedEquipment, plannedSkills, simulatedBuild,
} from "../apps/simulator/src/builds.js";
import { main } from "../apps/simulator/src/cli.js";
import {
  compareSoloCareers, sampleSoloEncounters, simulatePvpMatrix, simulateSoloCareer,
} from "../apps/simulator/src/six-classes.js";

const sum = (values: Record<string, number>) => Object.values(values).reduce((total, value) => total + value, 0);

describe("builds planejadas da M3.07", () => {
  test("gastam exatamente os pontos do nível sem reduzir ranks quando o nível sobe", () => {
    for (const classId of classIds) {
      for (const variant of buildVariants) {
        let previous = new Map<string, number>();
        for (let level = 1; level <= 40; level += 1) {
          const { learned, skillLoadout } = plannedSkills(classId, level, variant, mvpAlphaContent);
          const capacity = 6 * 5;
          const points = alphaProgression.initialSkillPoints + level - 1;
          expect(availableSkillPoints(level, learned, alphaProgression.initialSkillPoints)).toBe(Math.max(0, points - capacity));
          const ranks = new Map(learned.map(({ skillId, rank }) => [skillId, rank]));
          for (const [skillId, rank] of previous) expect(ranks.get(skillId)).toBeGreaterThanOrEqual(rank);
          const ultimate = skillLoadout.actions.filter(({ skillId }) =>
            mvpAlphaContent.skills.find(({ id }) => id === skillId)?.kind === "ultimate");
          expect(ultimate).toHaveLength(level >= 7 ? 1 : 0);
          expect(skillLoadout.actions.length - ultimate.length).toBeLessThanOrEqual(3);
          expect(skillLoadout.passives.length).toBeLessThanOrEqual(2);
          previous = ranks;
        }
      }
    }
  });

  test("distribui os pontos livres pelo crescimento da classe", () => {
    for (const classId of classIds) {
      let previous = plannedAllocation(classId, 1);
      expect(sum({ ...previous })).toBe(0);
      for (let level = 2; level <= 40; level += 1) {
        const allocation = plannedAllocation(classId, level);
        expect(sum({ ...allocation })).toBe(Number(earnedFreeAttributePoints(level)));
        for (const stat of Object.keys(allocation) as (keyof typeof allocation)[]) {
          expect(allocation[stat]).toBeGreaterThanOrEqual(previous[stat]);
        }
        previous = allocation;
      }
    }
    expect(plannedAllocation("mage", 11)).toEqual({ strength: 0, intelligence: 12, vitality: 4, agility: 0, spirit: 4 });
  });

  test("equipa somente itens sem arma permitidos no nível", () => {
    expect(plannedEquipment("warrior", 1)).toEqual([]);
    expect(plannedEquipment("warrior", 2).map(({ stat }) => stat)).toEqual(["maxHp", "physicalDefense"]);
    expect(plannedEquipment("cleric", 8)).toHaveLength(7);
  });

  test("o perfil de referência coincide com o adversário da arena de treinamento", () => {
    for (const classId of classIds) {
      const reference = arenaReferenceMember(classId, 10, "front");
      const build = simulatedBuild(classId, 10, { profile: "reference", variant: 1 }, mvpAlphaContent);
      expect(build).toMatchObject({
        weaponId: reference.weaponId, allocated: reference.allocated, modifiers: reference.modifiers,
        skillLoadout: reference.skillLoadout,
      });
    }
  });
});

describe("simulações com seis classes", () => {
  test("progressão solo reproduzível com reinícios e build do nível", () => {
    const options = { baseSeed: "m3.07-test", hours: 1, sessionMinutes: 20, profile: "planned", variant: 1 } as const;
    const career = simulateSoloCareer("cleric", options);
    expect(career.sessions).toBeGreaterThanOrEqual(3);
    expect(career.finalLevel).toBeGreaterThan(1);
    expect(career.victories).toBeGreaterThan(0);
    expect(career.finalBuild.skills.reduce((total, { rank }) => total + rank, 0)).toBe(career.finalLevel);
    expect(simulateSoloCareer("cleric", options)).toEqual(career);
    expect(simulateSoloCareer("cleric", { ...options, baseSeed: "other" })).not.toEqual(career);

    const report = compareSoloCareers({ ...options, encounterRuns: 2, encounterLevels: [1] });
    expect(report.careers.map(({ classId }) => classId)).toEqual([...classIds]);
    expect(report.careers.find(({ classId }) => classId === "cleric")).toMatchObject(career);
    expect(report.encounters).toHaveLength(6);
    expect(report.configuration).toMatchObject({ kind: "solo-career", activityVersion: "pve-activity-0.1.0-experimental.6" });
  }, 20_000);

  test("encontros isolados medem duração e vitória por monstro", () => {
    const options = { baseSeed: "m3.07-test", runs: 10, profile: "planned", variant: 2 } as const;
    const sample = sampleSoloEncounters("mage", 4, options);
    expect(sample.map(({ monsterId }) => monsterId)).toEqual(["wild-wolf", "wild-boar"]);
    for (const monster of sample) {
      expect(monster.runs).toBe(10);
      expect(monster.p50Ms).toBeGreaterThan(0);
      expect(monster.victoryRate).toBeGreaterThanOrEqual(0);
    }
    expect(sampleSoloEncounters("mage", 4, options)).toEqual(sample);
  });

  test("a matriz PvP cobre 20 × 20 pares ordenados e conserva a pontuação", () => {
    const options = { baseSeed: "m3.07-test", level: 5, runs: 1, profile: "planned", variant: 1 } as const;
    const report = simulatePvpMatrix(options);
    expect(report.cells).toHaveLength(400);
    expect(report.summary.matches).toBe(400);
    expect(report.compositions).toHaveLength(20);
    for (const row of report.compositions) {
      expect(row.matches).toBe(40);
      expect(row.wins + row.draws + row.losses).toBe(40);
    }
    const wins = report.compositions.reduce((total, { wins: value }) => total + value, 0);
    const losses = report.compositions.reduce((total, { losses: value }) => total + value, 0);
    expect(wins).toBe(losses);
    const meanScore = report.compositions.reduce((total, { expectedScore }) => total + expectedScore, 0) / 20;
    expect(meanScore).toBeCloseTo(0.5, 3);
    expect(report.summary.withoutClass.warrior.compositions).toBe(10);
    expect(report.summary.withoutWarriorClericPaladin.compositions).toBe(1);
    expect(report.classes.map(({ classId }) => classId)).toEqual([...classIds]);
    expect(report.summary.controlShare).toBeGreaterThanOrEqual(0);
    expect(simulatePvpMatrix(options)).toEqual(report);
  }, 20_000);

  test("a comparação da dungeon aceita builds planejadas e mantém a referência por padrão", () => {
    const options = { baseSeed: "m3-dungeon", level: 8, hours: 1 };
    const reference = compareDungeonWithSolo(options);
    expect(compareDungeonWithSolo({ ...options, build: { profile: "reference", variant: 1 } })).toEqual(reference);
    const planned = compareDungeonWithSolo({ ...options, build: { profile: "equipped", variant: 1 } });
    expect(planned.configuration.builds).toBe("perfil equipped, variante 1");
    expect(planned.configuration.potions.solo.reservePerCharacter).toBe("0");
    expect(planned.compositions).not.toEqual(reference.compositions);
  }, 30_000);

  test("o CLI valida perfis, variantes e limites das atividades", () => {
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      expect(main(["--activity", "pvp-matrix", "--profile", "best"])).toBe(1);
      expect(main(["--activity", "pvp-matrix", "--variant", "4"])).toBe(1);
      expect(main(["--activity", "pvp-matrix", "--level", "101"])).toBe(1);
      expect(main(["--activity", "solo-career", "--hours", "169"])).toBe(1);
      expect(main(["--activity", "solo-career", "--session-minutes", "721"])).toBe(1);
      const messages = stderr.mock.calls.map(([message]) => String(message)).join("");
      expect(messages).toMatch(/--profile aceita[\s\S]*--variant aceita[\s\S]*--level aceita até 100[\s\S]*--hours aceita até 168[\s\S]*--session-minutes aceita até 720/);
    } finally {
      stderr.mockRestore();
    }
  });
});
