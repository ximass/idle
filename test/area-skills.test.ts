import { describe, expect, test } from "vitest";
import { simulatedBuild } from "../apps/simulator/src/builds.js";
import {
  areaSkillBuilds, areaSkillCatalog, areaSkillContent, areaSkillRules, currentContent, offensiveAreaSkillIds, rebalancedContent, unifiedContent,
  unifiedWaveCombatRules,
} from "../packages/game-content/src/index.js";
import {
  advanceCombat, calculateCharacterStats, resumeCombat, simulate, validateCombatBuild, validateCombatContent,
} from "../packages/game-engine/src/index.js";
import {
  type ActionSkillDefinition, type CharacterSnapshot, type ClassId, classIds, type EquippedAction, type MonsterSnapshot, type PveSoloInput,
  type SkillCondition,
} from "../packages/game-types/src/index.js";

const noPoints = { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 };
const always: SkillCondition = { kind: "always" };
const atLeast = (count: number): SkillCondition => ({ kind: "enemies-at-least", count });

function action(skillId: string, condition: SkillCondition): EquippedAction {
  return { skillId, rank: 1, condition };
}

function hero(classId: ClassId, actions: readonly EquippedAction[]): CharacterSnapshot {
  const definition = areaSkillContent.characters.find(({ id }) => id === classId);
  if (definition === undefined) throw new Error("Classe ausente.");
  const stats = calculateCharacterStats({ definition, level: 10, allocated: { ...noPoints, vitality: 18 } }, areaSkillRules);
  return {
    kind: "character", id: "hero", classId, level: 10, position: "front", ...stats,
    resources: { hp: stats.secondaryStats.maxHp, mp: stats.secondaryStats.maxMp },
    build: { weaponId: areaSkillBuilds[classId].weaponId, actions, passives: [] },
  };
}

/** Lobos resistentes, para que o combate dure o bastante para observar a recarga. */
function wolf(index: number, maxHp = 400): MonsterSnapshot {
  const monster = areaSkillContent.monsters.find(({ id }) => id === "wild-wolf");
  if (monster === undefined) throw new Error("Lobo ausente.");
  const secondaryStats = { ...monster.secondaryStats, maxHp, physicalAttack: 1 };
  return {
    kind: "monster", id: `wolf-${index}`, monsterId: monster.id, level: monster.level, position: "front",
    primaryStats: monster.primaryStats, secondaryStats, build: { ...monster.build, actions: [] },
    resources: { hp: maxHp, mp: secondaryStats.maxMp },
  };
}

function encounter(player: CharacterSnapshot, enemies: number, overrides: Partial<PveSoloInput> = {}): PveSoloInput {
  const [first, ...rest] = Array.from({ length: enemies }, (_, index) => wolf(index + 1));
  if (first === undefined) throw new Error("Encontro vazio.");
  return {
    mode: "pve-solo", versions: areaSkillRules.versions, seed: "area-skills", maxDurationMs: 120_000,
    players: [player], enemies: [first, ...rest], consumables: [], ...overrides,
  };
}

function trace(input: PveSoloInput) {
  const result = simulate(input, areaSkillRules, areaSkillContent, { trace: true });
  if (result.status !== "completed") throw new Error(`${result.reason}: ${result.message}`);
  return result.trace ?? [];
}

const starts = (events: ReturnType<typeof trace>, skillId: string) =>
  events.filter((event) => event.kind === "skill" && event.stage === "start" && event.skillId === skillId);

function dealsDamage(skill: ActionSkillDefinition): boolean {
  return skill.ranks.some(({ effects }) => effects.some((effect) =>
    effect.kind === "damage" || (effect.kind === "periodic" && effect.effect.kind === "damage")));
}

describe("catálogo da reformulação", () => {
  const skillsOf = (classId: ClassId) =>
    areaSkillContent.skills.filter(({ owner }) => owner.kind === "class" && owner.classId === classId);

  test.each(classIds)("%s tem uma ativa com dano em área", (classId) => {
    const skills = skillsOf(classId);
    const inArea = skills.filter((skill) => skill.kind !== "passive" && skill.target === "all-enemies");
    expect(inArea).toHaveLength(1);
    expect(inArea[0]).toMatchObject({ kind: "active", requiredLevel: 1 });
    expect(inArea.every((skill) => skill.kind !== "passive" && dealsDamage(skill))).toBe(true);
    expect(offensiveAreaSkillIds).toContain(inArea[0]?.id);
    expect(["active", "passive"].map((kind) => skills.filter((skill) => skill.kind === kind).length)).toEqual([7, 3]);
  });

  test("toda área causa dano imediato", () => {
    for (const skill of areaSkillContent.skills) {
      if (!offensiveAreaSkillIds.includes(skill.id) || skill.kind === "passive") continue;
      for (const { effects } of skill.ranks) expect(effects.some(({ kind }) => kind === "damage")).toBe(true);
    }
  });

  test("conteúdo e catálogo têm as mesmas habilidades, sem mudar o conteúdo vigente", () => {
    validateCombatContent(areaSkillContent, areaSkillRules);
    const classSkills = areaSkillContent.skills.filter(({ owner }) => owner.kind === "class");
    expect(new Map(classSkills.map(({ id, kind, owner }) => [id, { kind, owner }])))
      .toEqual(new Map(areaSkillCatalog.skills.map(({ id, kind, owner }) => [id, { kind, owner }])));
    expect(currentContent.combat).toBe(rebalancedContent);
    expect(unifiedContent.skills.some(({ id }) => id === "double-shot")).toBe(true);
    expect(areaSkillContent.monsters).toEqual(unifiedContent.monsters);
  });

  test.each(classIds)("as builds de referência e planejadas de %s são válidas", (classId) => {
    for (const variant of [1, 2, 3] as const) {
      for (const level of [1, 4, 10, 30]) {
        const { weaponId, skillLoadout } = simulatedBuild(
          classId, level, { profile: "equipped", variant, inventory: currentContent.inventory }, areaSkillContent,
        );
        expect(() => validateCombatBuild({ weaponId, ...skillLoadout }, areaSkillContent, level, classId)).not.toThrow();
      }
    }
    expect(areaSkillBuilds[classId].actions.filter(({ condition }) => condition.kind === "enemies-at-least")).toHaveLength(1);
  });
});

describe("condição por número de inimigos", () => {
  test("a habilidade só sai com a quantidade mínima de inimigos", () => {
    const warrior = hero("warrior", [action("whirlwind", atLeast(2))]);
    expect(starts(trace(encounter(warrior, 1)), "whirlwind")).toHaveLength(0);
    expect(starts(trace(encounter(warrior, 2)), "whirlwind").length).toBeGreaterThan(0);
    expect(starts(trace(encounter(hero("warrior", [action("whirlwind", atLeast(3))]), 2)), "whirlwind")).toHaveLength(0);
  });

  test("deixa de sair quando as quedas reduzem os inimigos abaixo do mínimo", () => {
    const events = trace(encounter(hero("warrior", [action("whirlwind", atLeast(2))]), 2));
    const firstDown = events.find((event) => event.kind === "knockout" && event.combatantId !== "hero");
    if (firstDown === undefined) throw new Error("Nenhuma queda.");
    expect(starts(events, "whirlwind").every(({ atMs }) => atMs <= firstDown.atMs)).toBe(true);
  });

  test("nas ondas, quem ainda se aproxima não conta", () => {
    const warrior = hero("warrior", [action("whirlwind", atLeast(2))]);
    const input = encounter(warrior, 2, {
      waves: { waves: [["wolf-1"], ["wolf-2"]], intervalMs: 5_000, approachMs: 3_000, maxAlive: 2, maxEngaged: 1 },
    });
    const events = trace(input);
    const arrival = events.find((event) => event.kind === "presence" && event.change === "arrive" && event.combatantId === "wolf-2");
    const [first] = starts(events, "whirlwind");
    expect(arrival?.atMs).toBe(8_000);
    expect(first?.atMs).toBeGreaterThanOrEqual(8_000);
  });

  test("motores anteriores e quantidades inválidas são recusados", () => {
    const input = encounter(hero("warrior", [action("whirlwind", atLeast(2))]), 2);
    const older = { ...unifiedWaveCombatRules, versions: { ...unifiedWaveCombatRules.versions, contentVersion: areaSkillContent.contentVersion } };
    expect(simulate({ ...input, versions: older.versions }, older, areaSkillContent)).toMatchObject({ reason: "incompatible-versions" });
    for (const count of [0, -1, 1.5]) {
      const invalid = encounter(hero("warrior", [action("whirlwind", atLeast(count))]), 2);
      expect(simulate(invalid, areaSkillRules, areaSkillContent)).toMatchObject({ reason: "invalid-input" });
    }
  });

  test.each(classIds)("%s dá o mesmo resultado com trace, cortado e retomado", (classId) => {
    const player = hero(classId, areaSkillBuilds[classId].actions.map((entry) => ({ ...entry, rank: 1 })));
    const input = encounter(player, 3, {
      waves: { waves: [["wolf-1", "wolf-2"], ["wolf-3"]], intervalMs: 4_000, approachMs: 2_000, maxAlive: 3, maxEngaged: 2 },
    });
    const before = structuredClone(input);
    const whole = simulate(input, areaSkillRules, areaSkillContent);
    expect(whole.status).toBe("completed");
    const { trace: _, ...traced } = simulate(input, areaSkillRules, areaSkillContent, { trace: true }) as typeof whole & { trace?: unknown };
    expect(traced).toEqual(whole);
    for (const cut of [1, 2_000, 2_750, 6_100, 9_999]) {
      const step = advanceCombat(input, areaSkillRules, areaSkillContent, cut);
      if (step.status !== "in-progress") throw new Error("Esperado checkpoint.");
      expect(resumeCombat(JSON.parse(JSON.stringify(step.checkpoint)), areaSkillRules, areaSkillContent)).toEqual(whole);
    }
    expect(input).toEqual(before);
  });
});

test("ativa ofensiva com custo percentual atinge um alvo mesmo com vários inimigos", () => {
  const spells = areaSkillContent.skills.filter((skill): skill is ActionSkillDefinition =>
    skill.kind === "active" && skill.ranks.some((rank) => rank.manaCost.maxMpCostBps > 0) && dealsDamage(skill));
  expect(spells.map(({ id }) => id).sort()).toEqual([
    "absolute-zero", "blade-dance", "celestial-wrath", "deadly-trap", "devastating-charge", "fatal-venom", "final-judgment", "fireball", "meteor",
    "ruin-arrow",
  ]);
  for (const { id, owner } of spells) {
    if (owner.kind !== "class") throw new Error("Ativa sem classe.");
    const events = trace(encounter(hero(owner.classId, [action(id, always)]), 3));
    const hit = new Set(events.flatMap((event) => "skillId" in event && event.skillId === id && event.kind !== "skill" && "targetId" in event
      ? [event.targetId] : []));
    const casts = starts(events, id);
    expect(casts.length).toBeGreaterThan(0);
    expect(hit.size).toBeGreaterThan(0);
    expect(hit.size).toBeLessThanOrEqual(casts.length);
  }
});
