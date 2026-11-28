import { describe, expect, expectTypeOf, test } from "vitest";
import {
  experimentalBalancedContent,
  experimentalBalancedRules,
  experimentalContent,
  experimentalPveSolo,
  experimentalRules,
  experimentalSkillContent,
  experimentalSkillRules,
} from "../packages/game-content/src/index.js";
import {
  assertCompatibleVersions,
  validateCombatantSnapshot,
  validateCombatContent,
} from "../packages/game-engine/src/index.js";
import type {
  ActionSkillDefinition,
  CharacterSnapshot,
  CombatContent,
  PveSoloInput,
  PveTrioInput,
  PvpTrioInput,
  ReservedConsumable,
  SimulationInput,
} from "../packages/game-types/src/index.js";

const [mage] = experimentalPveSolo.players;
const [wolf] = experimentalPveSolo.enemies;

function getFireball(): ActionSkillDefinition {
  const skill = experimentalContent.skills.find(({ id }) => id === "fireball");
  if (skill?.kind !== "active") {
    throw new Error("A fixture deve incluir a habilidade ativa fireball.");
  }
  return skill;
}

describe("catálogo experimental de combate", () => {
  test("versiona o novo escalonamento de VIT e cura sem alterar o catálogo anterior", () => {
    validateCombatContent(experimentalBalancedContent, experimentalBalancedRules);
    validateCombatContent(experimentalSkillContent, experimentalSkillRules);
    expect(experimentalBalancedRules.attributes.maxHp).toEqual({ base: 172, perPoint: 3 });
    expect(experimentalSkillRules.attributes.maxHp).toEqual({ base: 100, perPoint: 12 });
    expect(experimentalBalancedRules.attributes.physicalDefense).toEqual(
      experimentalSkillRules.attributes.physicalDefense,
    );

    const heal = experimentalBalancedContent.skills.find(({ id }) => id === "heal");
    const renewal = experimentalBalancedContent.skills.find(({ id }) => id === "renewal");
    expect(heal?.ranks[0]).toMatchObject({
      manaCost: { flat: 7, maxMpCostBps: 3_900 },
      cooldownMs: 6_000,
      castTimeMs: 1_000,
      effects: [{ kind: "heal", flatHealing: 31, powerMultiplierBps: 2_000 }],
    });
    expect(renewal?.ranks[0]).toMatchObject({
      manaCost: { flat: 7, maxMpCostBps: 2_200 },
      cooldownMs: 5_000,
      effects: [{ kind: "periodic", effect: { kind: "heal", flatHealing: 9, powerMultiplierBps: 500 } }],
    });
    expect(experimentalSkillContent.skills.find(({ id }) => id === "heal")?.ranks[0]).toMatchObject({
      manaCost: { flat: 7, maxMpCostBps: 300 },
      effects: [{ kind: "heal", flatHealing: 4, powerMultiplierBps: 10_000 }],
    });
    expect(experimentalSkillContent.skills.find(({ id }) => id === "renewal")?.ranks[0]).toMatchObject({
      manaCost: { flat: 7, maxMpCostBps: 0 },
      effects: [{ kind: "periodic", effect: { kind: "heal", flatHealing: 2, powerMultiplierBps: 2_500 } }],
    });
  });

  test("valida regras e snapshots congelados sem alterar entradas", () => {
    const before = structuredClone({ experimentalContent, experimentalRules, experimentalPveSolo });

    validateCombatContent(experimentalContent, experimentalRules);
    assertCompatibleVersions(experimentalPveSolo.versions, experimentalRules.versions);
    validateCombatantSnapshot(mage, experimentalContent);
    validateCombatantSnapshot(wolf, experimentalContent);

    expect(experimentalContent.characters.map(({ id }) => id)).toEqual([
      "warrior",
      "mage",
      "cleric",
    ]);
    expect(Object.isFrozen(experimentalPveSolo.players)).toBe(true);
    expect(Object.isFrozen(mage.resources)).toBe(true);
    expect(Object.isFrozen(mage.build.actions)).toBe(true);
    expect(Object.isFrozen(wolf.secondaryStats)).toBe(true);
    expect({ experimentalContent, experimentalRules, experimentalPveSolo }).toEqual(before);
  });

  test("rejeita IDs de conteúdo duplicados e vazios", () => {
    const weapons = experimentalContent.weapons.map((weapon) => ({ ...weapon, id: "duplicate" }));
    const monsters = experimentalContent.monsters.map((monster) => ({ ...monster, id: "" }));

    expect(() =>
      validateCombatContent({ ...experimentalContent, weapons }, experimentalRules),
    ).toThrow(/weapons.*identificador repetido/);
    expect(() =>
      validateCombatContent({ ...experimentalContent, monsters }, experimentalRules),
    ).toThrow(/monsters.*não vazio/);
  });

  test.each([0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])(
    "rejeita intervalo de ataque inválido (%s)",
    (baseAttackIntervalMs) => {
      const weapons = experimentalContent.weapons.map((weapon) => ({
        ...weapon,
        baseAttackIntervalMs,
      }));
      expect(() =>
        validateCombatContent({ ...experimentalContent, weapons }, experimentalRules),
      ).toThrow(/baseAttackIntervalMs/);
    },
  );

  test("valida referências de classe, especialização e armas", () => {
    const fireball = getFireball();
    const invalidSkills: readonly [ActionSkillDefinition, RegExp][] = [
      [{ ...fireball, allowedWeaponIds: ["missing"] }, /arma desconhecida/],
      [
        { ...fireball, owner: { kind: "class", classId: "rogue", specializationId: "fire" } },
        /classe desconhecida/,
      ],
      [
        { ...fireball, owner: { kind: "class", classId: "mage", specializationId: "missing" } },
        /especialização desconhecida/,
      ],
    ];
    for (const [skill, error] of invalidSkills) {
      expect(() =>
        validateCombatContent({ ...experimentalContent, skills: [skill] }, experimentalRules),
      ).toThrow(error);
    }
  });

  test("exige cinco ranks e valida recarga e custo percentual", () => {
    const fireball = getFireball();
    const invalidSkills: readonly [ActionSkillDefinition, RegExp][] = [
      [{ ...fireball, ranks: fireball.ranks.slice(1) }, /5 ranks/],
      [
        { ...fireball, ranks: fireball.ranks.map((rank) => ({ ...rank, cooldownMs: -1 })) },
        /cooldownMs/,
      ],
      [
        {
          ...fireball,
          ranks: fireball.ranks.map((rank) => ({
            ...rank,
            manaCost: { flat: 0, maxMpCostBps: 10_001 },
          })),
        },
        /maxMpCostBps/,
      ],
    ];
    for (const [skill, error] of invalidSkills) {
      expect(() =>
        validateCombatContent({ ...experimentalContent, skills: [skill] }, experimentalRules),
      ).toThrow(error);
    }
  });

  test("limita chances absolutas e preserva multiplicadores acima de 100%", () => {
    const hit = { ...experimentalRules.hit, minChanceBps: 9_950 };
    const block = { ...experimentalRules.block, reductionBps: 10_000 };
    const critical = { ...experimentalRules.critical, maxChanceBps: 10_001 };

    expect(experimentalRules.critical.damageMultiplierBps).toBe(15_000);
    expect(() => validateCombatContent(experimentalContent, experimentalRules)).not.toThrow();
    expect(() => validateCombatContent(experimentalContent, { ...experimentalRules, hit })).toThrow(
      /limites invertidos/,
    );
    expect(() =>
      validateCombatContent(experimentalContent, { ...experimentalRules, block }),
    ).toThrow(/reductionBps/);
    expect(() =>
      validateCombatContent(experimentalContent, { ...experimentalRules, critical }),
    ).toThrow(/maxChanceBps/);
  });

  test("verifica versões do schema, motor e conteúdo independentemente", () => {
    const expected = experimentalRules.versions;
    expect(() =>
      assertCompatibleVersions({ ...expected, engineVersion: "other" }, expected),
    ).toThrow(/engineVersion.*incompatível/);
    expect(() =>
      assertCompatibleVersions({ ...expected, contentVersion: "other" }, expected),
    ).toThrow(/contentVersion.*incompatível/);
    expect(() =>
      assertCompatibleVersions(
        { ...expected, schemaVersion: expected.schemaVersion + 1 },
        expected,
      ),
    ).toThrow(/schemaVersion.*incompatível/);
    expect(() => assertCompatibleVersions({ ...expected, schemaVersion: 0 }, expected)).toThrow(
      /schemaVersion.*inteiro/,
    );
    expect(() =>
      validateCombatContent({ ...experimentalContent, contentVersion: "other" }, experimentalRules),
    ).toThrow(/contentVersion.*incompatível/);
  });
});

describe("snapshots internos", () => {
  test("os contratos exigem solo ou trio no PvE e dois trios no PvP", () => {
    expectTypeOf<PveSoloInput["players"]>().toEqualTypeOf<readonly [CharacterSnapshot]>();
    expectTypeOf<PveTrioInput["players"]>().toEqualTypeOf<
      readonly [CharacterSnapshot, CharacterSnapshot, CharacterSnapshot]
    >();
    expectTypeOf<PvpTrioInput["attackers"]>().toEqualTypeOf<PveTrioInput["players"]>();
    expectTypeOf<PvpTrioInput["defenders"]>().toEqualTypeOf<PveTrioInput["players"]>();
    expectTypeOf<
      PvpTrioInput & { consumables: readonly ReservedConsumable[] }
    >().not.toExtend<SimulationInput>();
    expectTypeOf<CharacterSnapshot["resources"]>().toEqualTypeOf<{
      readonly hp: number;
      readonly mp: number;
    }>();
  });

  test.each([0, 1.5, 6])("rejeita rank equipado fora do domínio (%s)", (rank) => {
    const build = {
      ...mage.build,
      actions: mage.build.actions.map((action) => ({ ...action, rank })),
    };

    expect(() => validateCombatantSnapshot({ ...mage, build }, experimentalContent)).toThrow(
      /rank.*inteiro/,
    );
  });

  test("aceita rank 5 e limiar de HP em 100%", () => {
    const build = {
      ...mage.build,
      actions: [
        {
          skillId: "fireball",
          rank: 5,
          condition: { kind: "self-hp-below", thresholdBps: 10_000 },
        },
      ],
    } satisfies CharacterSnapshot["build"];

    expect(() => validateCombatantSnapshot({ ...mage, build }, experimentalContent)).not.toThrow();
  });

  test("rejeita arma incompatível, habilidade de outra classe e limiar fora da faixa", () => {
    const weaponOverride = { ...mage.build, weaponId: "training-sword" };
    const classOverride = { ...mage, classId: "warrior" } satisfies CharacterSnapshot;
    const invalidCondition = {
      ...mage.build,
      actions: [
        {
          skillId: "fireball",
          rank: 5,
          condition: { kind: "self-hp-below", thresholdBps: 10_001 },
        },
      ],
    } satisfies CharacterSnapshot["build"];

    expect(() =>
      validateCombatantSnapshot({ ...mage, build: weaponOverride }, experimentalContent),
    ).toThrow(/arma incompatível/);
    expect(() => validateCombatantSnapshot(classOverride, experimentalContent)).toThrow(
      /habilidade incompatível/,
    );
    expect(() =>
      validateCombatantSnapshot({ ...mage, build: invalidCondition }, experimentalContent),
    ).toThrow(/thresholdBps/);
  });

  test.each([
    { kind: "active", count: 4 },
    { kind: "ultimate", count: 2 },
  ] as const)(
    "valida limite do tipo de ação ($kind) independentemente do total",
    ({ kind, count }) => {
      const fireball = getFireball();
      const skills = Array.from(
        { length: count },
        (_, index): ActionSkillDefinition => ({
          ...fireball,
          kind,
          id: `${kind}-${index}`,
        }),
      );
      const content = { ...experimentalContent, skills } satisfies CombatContent;
      const actions = skills.map(
        ({ id }) => ({ skillId: id, rank: 1, condition: { kind: "always" } }) as const,
      );

      validateCombatContent(content, experimentalRules);
      expect(() =>
        validateCombatantSnapshot({ ...mage, build: { ...mage.build, actions } }, content),
      ).toThrow(/limite de ativas ou supremas/);
    },
  );

  test("respeita os limites de HP e MP e a referência de monstro", () => {
    expect(() =>
      validateCombatantSnapshot(
        { ...mage, resources: { hp: mage.secondaryStats.maxHp + 1, mp: 0 } },
        experimentalContent,
      ),
    ).toThrow(/resources.hp/);
    expect(() =>
      validateCombatantSnapshot({ ...wolf, resources: { hp: 0, mp: 1 } }, experimentalContent),
    ).toThrow(/resources.mp/);
    expect(() =>
      validateCombatantSnapshot({ ...wolf, monsterId: "missing" }, experimentalContent),
    ).toThrow(/monstro desconhecido/);
  });
});
