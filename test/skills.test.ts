import { describe, expect, test, vi } from "vitest";
import {
  experimentalPveSolo,
  experimentalSkillContent,
  experimentalSkillPveTrio,
  experimentalSkillRules,
} from "../packages/game-content/src/index.js";
import {
  advanceCombat,
  resumeCombat,
  simulate,
  simulateDiagnosticDuel,
  validateCombatContent,
} from "../packages/game-engine/src/index.js";
import * as timeline from "../packages/game-engine/src/timeline.js";
import type {
  ActionSkillDefinition,
  CharacterSnapshot,
  CombatContent,
  EffectDefinition,
  EquippedAction,
  GameRules,
  MonsterSnapshot,
  PassiveSkillDefinition,
  PvpTrioInput,
  SecondaryStats,
  SimulationOptions,
  SimulationResult,
  SkillDefinition,
} from "../packages/game-types/src/index.js";

const [mage] = experimentalPveSolo.players;
const [wolf] = experimentalPveSolo.enemies;
const baseContent = {
  ...experimentalSkillContent,
  contentVersion: "m1.07-test.1",
  weapons: experimentalSkillContent.weapons.map((weapon) => ({
    ...weapon,
    baseDamage: 0,
    baseAttackIntervalMs: 100,
  })),
};
const rules: GameRules = {
  ...experimentalSkillRules,
  versions: { ...experimentalSkillRules.versions, contentVersion: baseContent.contentVersion },
  minBasicAttackIntervalMs: 1,
  hit: { baseChanceBps: 10_000, minChanceBps: 10_000, maxChanceBps: 10_000 },
  critical: { baseChanceBps: 0, maxChanceBps: 0, damageMultiplierBps: 10_000 },
  mitigation: { capBps: 0, halfPoint: 1 },
};

const weapons = { warrior: "training-sword", mage: "apprentice-staff", cleric: "acolyte-mace" };
const specializations = { warrior: "defense", mage: "fire", cleric: "healing" };
const seed = "skill-combat-test";
const trueDamage = (amount: number): EffectDefinition & { kind: "damage" } => ({
  kind: "damage",
  damageType: "true",
  flatDamage: amount,
  powerMultiplierBps: 0,
});
const heal = (amount: number): EffectDefinition & { kind: "heal" } => ({
  kind: "heal",
  flatHealing: amount,
  powerMultiplierBps: 0,
});

function action(
  id: string,
  effects: readonly EffectDefinition[],
  options: {
    kind?: ActionSkillDefinition["kind"];
    owner?: keyof typeof weapons;
    target?: ActionSkillDefinition["target"];
    cost?: number;
    costBps?: number;
    cast?: number;
    cooldown?: number;
  } = {},
): ActionSkillDefinition {
  const owner = options.owner ?? "mage";
  return {
    id,
    kind: options.kind ?? "active",
    owner: { kind: "class", classId: owner, specializationId: specializations[owner] },
    target: options.target ?? "enemy",
    requiredLevel: 1,
    ranks: Array.from({ length: 5 }, () => ({
      effects,
      manaCost: { flat: options.cost ?? 0, maxMpCostBps: options.costBps ?? 0 },
      castTimeMs: options.cast ?? 0,
      cooldownMs: options.cooldown ?? 0,
    })),
  };
}

function equip(skillId: string, rank = 1): EquippedAction {
  return { skillId, rank, condition: { kind: "always" } };
}

function actor(
  id: string,
  options: {
    classId?: keyof typeof weapons;
    actions?: CharacterSnapshot["build"]["actions"];
    passives?: CharacterSnapshot["build"]["passives"];
    hp?: number;
    mp?: number;
    position?: CharacterSnapshot["position"];
    stats?: Partial<SecondaryStats>;
  } = {},
): CharacterSnapshot {
  const classId = options.classId ?? "mage";
  const secondaryStats = {
    ...mage.secondaryStats,
    maxHp: 100,
    maxMp: 100,
    physicalAttack: 0,
    magicAttack: 0,
    attackSpeedBonusBps: 0,
    evasionChanceBps: 0,
    criticalChanceBps: 0,
    blockChanceBps: 0,
    manaRegenBpsPerSecond: 0,
    ...options.stats,
  };
  return {
    ...mage,
    id,
    classId,
    position: options.position ?? "front",
    secondaryStats,
    resources: { hp: options.hp ?? secondaryStats.maxHp, mp: options.mp ?? secondaryStats.maxMp },
    build: {
      weaponId: weapons[classId],
      actions: options.actions ?? [],
      passives: options.passives ?? [],
    },
  };
}

function enemy(id: string, position: MonsterSnapshot["position"], hp: number): MonsterSnapshot {
  return {
    ...wolf,
    id,
    position,
    resources: { hp, mp: 0 },
    secondaryStats: {
      ...wolf.secondaryStats,
      maxHp: hp,
      physicalAttack: 0,
      attackSpeedBonusBps: 0,
      evasionChanceBps: 0,
    },
  };
}

function catalog(skills: readonly SkillDefinition[]): CombatContent {
  return { ...baseContent, skills: [...baseContent.skills, ...skills] };
}

function completed(result: SimulationResult) {
  if (result.status === "technical-failure") throw new Error(result.message);
  return result;
}

function duel(
  attacker: CharacterSnapshot,
  defender: CharacterSnapshot,
  maxDurationMs: number,
  skills: readonly SkillDefinition[],
  skillRules: GameRules = rules,
  content = catalog(skills),
) {
  return completed(
    simulateDiagnosticDuel(
      { attacker, defender, versions: skillRules.versions, seed, maxDurationMs },
      skillRules,
      content,
      { trace: true },
    ),
  );
}

describe("habilidades, alvo e conjuração", () => {
  test("escolhe rank elegível e aplica custo percentual, condição e recarga absoluta", () => {
    const ultimate = action("test-ultimate", [trueDamage(50)], {
      kind: "ultimate",
      cooldown: 500,
      cost: 16,
    });
    const active = action("test-rank", [trueDamage(1)], { cost: 2, costBps: 101, cooldown: 250 });
    const ranked = {
      ...active,
      ranks: active.ranks.map((rank, index) => ({ ...rank, effects: [trueDamage(index + 1)] })),
    };
    const conditional = {
      ...equip(ranked.id, 2),
      condition: { kind: "self-hp-below", thresholdBps: 10_000 },
    } as const;
    const player = actor("a", { hp: 90, mp: 15, actions: [equip(ultimate.id), conditional] });
    const result = duel(player, actor("b"), 401, [ultimate, ranked]);

    expect(
      result.trace?.filter((event) => event.kind === "skill" && event.stage === "start"),
    ).toMatchObject([
      { atMs: 100, skillId: ranked.id, manaCost: 4 },
      { atMs: 400, skillId: ranked.id, manaCost: 4 },
    ]);
    expect(
      result.trace
        ?.filter((event) => event.kind === "basic-attack" && event.attackerId === "a")
        .map(({ atMs }) => atMs),
    ).toEqual([200, 300]);
    expect(result.finalResources).toEqual([
      { combatantId: "a", hp: 90, mp: 7 },
      { combatantId: "b", hp: 96, mp: 100 },
    ]);
    const fullHp = duel({ ...player, resources: { hp: 100, mp: 15 } }, actor("b"), 101, [
      ultimate,
      ranked,
    ]);
    expect(fullHp.trace?.filter((event) => event.kind === "skill")).toEqual([]);
  });

  test("a ordem de equipagem decide entre ativa e suprema disponíveis", () => {
    const active = action("test-active", [trueDamage(1)]);
    const ultimate = action("test-available-ultimate", [trueDamage(4)], {
      kind: "ultimate",
      cooldown: 250,
    });
    for (const [first, second] of [
      [active, ultimate],
      [ultimate, active],
    ] as const) {
      const result = duel(
        actor("a", { actions: [equip(first.id), equip(second.id)] }),
        actor("b"),
        101,
        [active, ultimate],
      );
      expect(
        result.trace?.find((event) => event.kind === "skill" && event.stage === "start"),
      ).toMatchObject({ skillId: first.id });
    }
  });

  test("interrompe uma conjuração pendente e mantém custo e recarga", () => {
    const spell = action("test-long-cast", [trueDamage(80)], { cast: 200, cooldown: 500, cost: 7 });
    const interrupt = action("test-interrupt", [{ kind: "interrupt" }], {
      target: "casting-enemy",
      owner: "warrior",
      cooldown: 200,
    });
    const caster = actor("a", { actions: [equip(spell.id)] });
    const fighter = actor("b", {
      actions: [equip(interrupt.id)],
      classId: "warrior",
      stats: { attackSpeedBonusBps: 10_000 },
    });
    const result = duel(caster, fighter, 401, [spell, interrupt]);

    expect(
      result.trace?.filter((event) => event.kind === "skill" && event.skillId === spell.id),
    ).toMatchObject([
      { stage: "start", atMs: 100 },
      { stage: "interrupted", atMs: 150 },
    ]);
    expect(
      result.trace?.find(
        (event) => event.kind === "basic-attack" && event.attackerId === caster.id,
      ),
    ).toMatchObject({ atMs: 250 });
    expect(result.finalResources).toEqual([
      { combatantId: "a", hp: 100, mp: 93 },
      { combatantId: "b", hp: 100, mp: 100 },
    ]);
  });

  test("conclusão de conjuração e interrupção no mesmo instante preservam a conclusão", () => {
    const spell = action("test-same-time-cast", [trueDamage(20)], { cast: 100, cost: 5 });
    const interrupt = action("test-same-time-interrupt", [{ kind: "interrupt" }], {
      owner: "warrior",
    });
    const skills = [spell, interrupt];
    const slowContent = {
      ...catalog(skills),
      weapons: baseContent.weapons.map((weapon) =>
        weapon.id === "training-sword" ? { ...weapon, baseAttackIntervalMs: 200 } : weapon,
      ),
    };
    const result = duel(
      actor("a", { actions: [equip(spell.id)] }),
      actor("b", { classId: "warrior", actions: [equip(interrupt.id)] }),
      201,
      skills,
      rules,
      slowContent,
    );
    expect(
      result.trace?.filter((event) => event.kind === "skill" && event.skillId === spell.id),
    ).toMatchObject([
      { stage: "start", atMs: 100 },
      { stage: "complete", atMs: 200 },
    ]);
    expect(result.finalResources[1]?.hp).toBe(80);
  });

  test("mantém o prazo exclusivo com conjuração no limite dos inteiros seguros", () => {
    const spell = action("test-longer-than-fight", [trueDamage(100)], {
      cast: Number.MAX_SAFE_INTEGER,
      cooldown: Number.MAX_SAFE_INTEGER,
      cost: 9,
    });
    const result = duel(actor("a", { actions: [equip(spell.id)] }), actor("b"), 251, [spell]);
    expect(result.trace?.filter((event) => event.kind === "skill")).toMatchObject([
      { stage: "start", atMs: 100 },
    ]);
    expect(result).toMatchObject({
      durationMs: 251,
      outcome: { kind: "draw" },
      finalResources: [
        { combatantId: "a", hp: 100, mp: 91 },
        { combatantId: "b", hp: 100, mp: 100 },
      ],
    });
  });

  test("conjuração perde o alvo que morreu e não redireciona o efeito", () => {
    const spell = action("test-fizzle", [trueDamage(50)], { cast: 200, cost: 5 });
    const result = completed(
      simulate(
        {
          mode: "pve-trio",
          versions: rules.versions,
          seed,
          maxDurationMs: 251,
          consumables: [],
          players: [
            actor("tank", { classId: "warrior", stats: { physicalAttack: 10 } }),
            actor("caster", { actions: [equip(spell.id)], stats: { attackSpeedBonusBps: 10_000 } }),
            actor("healer", { classId: "cleric" }),
          ],
          enemies: [enemy("first", "front", 5), enemy("second", "rear", 100)],
        },
        rules,
        catalog([spell]),
        { trace: true },
      ),
    );
    expect(result.trace?.filter((event) => event.kind === "skill")).toMatchObject([
      { stage: "start", atMs: 50, targetId: "first" },
      { stage: "fizzle", atMs: 250, targetId: "first" },
    ]);
    expect(result.finalResources.find(({ combatantId }) => combatantId === "second")?.hp).toBe(90);
  });
});

describe("cura, barreiras, modificadores e periódicos", () => {
  test("cura o menor percentual de HP vivo e separa cura efetiva de overheal", () => {
    const healing = action("test-heal", [{ ...heal(80), powerMultiplierBps: 5_000 }], {
      owner: "cleric",
      target: "lowest-hp-ally",
      cooldown: 500,
    });
    const result = completed(
      simulate(
        {
          mode: "pve-trio",
          versions: rules.versions,
          seed,
          maxDurationMs: 101,
          consumables: [],
          players: [
            actor("tank", { classId: "warrior", hp: 50 }),
            actor("rear", { hp: 20, position: "rear", stats: { maxHp: 25 } }),
            actor("healer", {
              classId: "cleric",
              actions: [equip(healing.id)],
              stats: { healingPower: 10 },
            }),
          ],
          enemies: [enemy("wolf", "front", 100)],
        },
        rules,
        catalog([healing]),
        { trace: true },
      ),
    );
    expect(result.trace?.find((event) => event.kind === "heal")).toMatchObject({
      targetId: "tank",
      effectiveHealing: 50,
      overheal: 35,
    });
    expect(
      result.metrics.combatants.find(({ combatantId }) => combatantId === "healer"),
    ).toMatchObject({ healingDone: "50", overheal: "35" });
  });

  test("cura simultânea ainda atinge quem estava vivo no começo do lote", () => {
    const spell = action("test-stabilize", [heal(3)], { target: "self" });
    const result = duel(
      actor("a", { hp: 5, actions: [equip(spell.id)] }),
      actor("b", { stats: { magicAttack: 10 } }),
      101,
      [spell],
    );
    expect(result.finalResources[0]?.hp).toBe(3);
    expect(result.outcome).toEqual({ kind: "draw" });
    expect(result.trace?.some(({ kind }) => kind === "knockout")).toBe(false);
  });

  test.each([
    [15, "expired", 300, 80],
    [5, "depleted", 200, 75],
  ] as const)("barreira de %i registra remoção %s", (amount, change, time, hp) => {
    const shield = action("test-shield", [{ kind: "barrier", amount, durationMs: 200 }], {
      target: "self",
      cooldown: 500,
    });
    const result = duel(
      actor("a", { actions: [equip(shield.id)] }),
      actor("b", { stats: { magicAttack: 10 } }),
      301,
      [shield],
    );
    expect(result.finalResources[0]?.hp).toBe(hp);
    expect(
      result.trace?.find((event) => event.kind === "status" && event.change === change),
    ).toMatchObject({ atMs: time, skillId: shield.id });
    expect(
      result.trace?.filter((event) => event.kind === "basic-attack" && event.attackerId === "b"),
    ).toMatchObject([
      { atMs: 100, effectiveDamage: 10 },
      { atMs: 200, absorbedDamage: Math.min(amount, 10) },
      { atMs: 300, effectiveDamage: 10 },
    ]);
  });

  test("aplica passivas e delta de primários sobre o snapshot e reconcilia máximos no fim do buff", () => {
    const passive: PassiveSkillDefinition = {
      ...action("test-passive-max", []),
      kind: "passive",
      ranks: Array.from({ length: 5 }, () => ({
        rules: [{ kind: "stat-modifier", modifier: { kind: "flat", stat: "maxHp", amount: 10 } }],
      })),
    };
    const buff = action(
      "test-max-buff",
      [
        {
          kind: "modifier",
          modifier: { kind: "flat", stat: "vitality", amount: 2 },
          polarity: "beneficial",
          durationMs: 200,
        },
        {
          kind: "modifier",
          modifier: { kind: "flat", stat: "maxMp", amount: -60 },
          polarity: "harmful",
          durationMs: 200,
        },
      ],
      { target: "self", cooldown: 500 },
    );
    const healing = action("test-max-heal", [heal(100)], { target: "self", cooldown: 500 });
    const result = duel(
      actor("a", {
        passives: [{ skillId: passive.id, rank: 1 }],
        actions: [equip(buff.id), equip(healing.id)],
      }),
      actor("b"),
      301,
      [passive, buff, healing],
    );
    expect(result.trace?.find((event) => event.kind === "heal")).toMatchObject({
      atMs: 200,
      effectiveHealing: 34,
      overheal: 66,
    });
    expect(result.finalResources[0]).toEqual({ combatantId: "a", hp: 110, mp: 40 });
  });

  test("dissipa dano periódico após o tick simultâneo e cancela os próximos ticks", () => {
    const periodic = action(
      "test-periodic",
      [{ kind: "periodic", durationMs: 250, tickEveryMs: 50, effect: trueDamage(3) }],
      { cooldown: 500 },
    );
    const cleanse = action(
      "test-cleanse",
      [{ kind: "dispel", polarity: "harmful", maxEffects: 1 }],
      { target: "afflicted-ally" },
    );
    const result = duel(
      actor("a", { actions: [equip(periodic.id)] }),
      actor("b", { actions: [equip(cleanse.id)] }),
      351,
      [periodic, cleanse],
    );
    expect(result.trace?.filter((event) => event.kind === "skill-damage")).toMatchObject([
      { atMs: 150, effectiveDamage: 3 },
      { atMs: 200, effectiveDamage: 3 },
    ]);
    expect(
      result.trace?.find((event) => event.kind === "status" && event.change === "dispelled"),
    ).toMatchObject({ atMs: 200, skillId: periodic.id });
    expect(result.finalResources[1]?.hp).toBe(94);
  });

  test("dissipação hostil remove somente a quantidade declarada de efeitos benéficos", () => {
    const shield = action(
      "test-two-barriers",
      [
        { kind: "barrier", amount: 5, durationMs: 500 },
        { kind: "barrier", amount: 8, durationMs: 500 },
      ],
      { target: "self", cooldown: 500 },
    );
    const purge = action("test-purge", [{ kind: "dispel", polarity: "beneficial", maxEffects: 1 }]);
    const result = duel(
      actor("a", { actions: [equip(purge.id)] }),
      actor("b", { actions: [equip(shield.id)] }),
      301,
      [shield, purge],
    );
    expect(
      result.trace?.filter((event) => event.kind === "status" && event.change === "dispelled"),
    ).toMatchObject([
      { atMs: 200, targetId: "b", skillId: shield.id },
      { atMs: 300, targetId: "b", skillId: shield.id },
    ]);
  });

  test("reaplicação reinicia a duração e mantém somente a nova agenda de ticks", () => {
    const periodic = action(
      "test-refresh-periodic",
      [{ kind: "periodic", durationMs: 275, tickEveryMs: 75, effect: heal(2) }],
      { target: "self" },
    );
    const result = duel(actor("a", { hp: 80, actions: [equip(periodic.id)] }), actor("b"), 351, [
      periodic,
    ]);
    expect(result.trace?.filter((event) => event.kind === "heal")).toMatchObject([
      { atMs: 175, effectiveHealing: 2 },
      { atMs: 275, effectiveHealing: 2 },
    ]);
    expect(
      result.trace
        ?.filter((event) => event.kind === "status" && event.change === "replaced")
        .map(({ atMs }) => atMs),
    ).toEqual([200, 300]);
    expect(result.finalResources[0]?.hp).toBe(84);
  });
});

describe("controle, gatilhos e determinismo", () => {
  test.each([false, true])(
    "casting-enemy respeita a origem provocadora conjurando=%s",
    (taunterCasting) => {
      const interrupt = action("test-taunt-interrupt", [{ kind: "interrupt" }], {
        owner: "warrior",
        target: "casting-enemy",
      });
      const taunt = action(
        "test-taunt-constraint",
        [{ kind: "control", control: "taunt", durationMs: 300 }],
        { owner: "warrior", cooldown: 500 },
      );
      const frontCast = action("test-front-cast", [trueDamage(10)], { cast: 350, cooldown: 500 });
      const rearCast = action("test-rear-cast", [trueDamage(10)], {
        owner: "warrior",
        cast: 350,
        cooldown: 500,
      });
      const input: PvpTrioInput = {
        mode: "pvp-trio",
        versions: rules.versions,
        seed,
        maxDurationMs: 401,
        attackers: [
          actor("a-warrior", { classId: "warrior", actions: [equip(interrupt.id)] }),
          actor("a-mage", { position: "middle" }),
          actor("a-cleric", { classId: "cleric", position: "rear" }),
        ],
        defenders: [
          actor("b-mage", { actions: [equip(frontCast.id)] }),
          actor("b-cleric", { classId: "cleric", position: "middle" }),
          actor("b-taunter", {
            classId: "warrior",
            position: "rear",
            stats: { attackSpeedBonusBps: 10_000 },
            actions: taunterCasting ? [equip(taunt.id), equip(rearCast.id)] : [equip(taunt.id)],
          }),
        ],
      };
      const result = completed(
        simulate(input, rules, catalog([interrupt, taunt, frontCast, rearCast]), { trace: true }),
      );

      const interruptions = result.trace?.filter(
        (event) => event.kind === "skill" && event.stage === "interrupted",
      );
      expect(interruptions).toMatchObject([
        ...(taunterCasting ? [{ atMs: 200, actorId: "b-taunter" }] : []),
        { atMs: 400, actorId: "b-mage" },
      ]);
      if (!taunterCasting) {
        expect(
          result.trace?.find(
            (event) =>
              event.kind === "basic-attack" &&
              event.attackerId === "a-warrior" &&
              event.atMs === 200,
          ),
        ).toMatchObject({ targetId: "b-taunter" });
      }
    },
  );

  test("ticks de origem nocauteada preservam a base e descartam seus bônus temporários", () => {
    const burn = action("test-post-knockout-burn", [
      {
        kind: "periodic",
        durationMs: 250,
        tickEveryMs: 100,
        effect: { kind: "damage", damageType: "magic", flatDamage: 0, powerMultiplierBps: 10_000 },
      },
    ]);
    const buff = action(
      "test-knockout-buff",
      [
        {
          kind: "modifier",
          durationMs: 80,
          polarity: "beneficial",
          modifier: { kind: "flat", stat: "magicAttack", amount: 7 },
        },
      ],
      { owner: "cleric", target: "lowest-hp-ally", cooldown: 1_000 },
    );
    const monster = enemy("wolf", "front", 100);
    const result = completed(
      simulate(
        {
          mode: "pve-trio",
          versions: rules.versions,
          seed,
          maxDurationMs: 351,
          consumables: [],
          players: [
            actor("caster", { hp: 5, stats: { magicAttack: 1 }, actions: [equip(burn.id)] }),
            actor("tank", { classId: "warrior", position: "middle" }),
            actor("support", { classId: "cleric", position: "rear", actions: [equip(buff.id)] }),
          ],
          enemies: [
            {
              ...monster,
              secondaryStats: {
                ...monster.secondaryStats,
                physicalAttack: 3,
                attackSpeedBonusBps: 3_334,
              },
            },
          ],
        },
        rules,
        catalog([burn, buff]),
        { trace: true },
      ),
    );

    expect(
      result.trace?.find((event) => event.kind === "status" && event.skillId === buff.id),
    ).toMatchObject({ atMs: 100, targetId: "caster", change: "applied" });
    expect(result.trace?.find((event) => event.kind === "knockout")).toMatchObject({
      atMs: 150,
      combatantId: "caster",
    });
    expect(
      result.trace?.filter((event) => event.kind === "skill-damage" && event.skillId === burn.id),
    ).toMatchObject([
      { atMs: 200, attackerId: "caster", effectiveDamage: 1 },
      { atMs: 300, attackerId: "caster", effectiveDamage: 1 },
    ]);
  });

  test("diminui duração do controle repetido e registra imunidade temporária", () => {
    const taunt = action("test-resistance", [
      { kind: "control", control: "taunt", durationMs: 100 },
    ]);
    const result = duel(actor("a", { actions: [equip(taunt.id)] }), actor("b"), 501, [taunt]);
    expect(
      result.trace?.filter(
        (event) =>
          event.kind === "status" && (event.change === "applied" || event.change === "resisted"),
      ),
    ).toMatchObject([
      { atMs: 100, durationMs: 100, change: "applied" },
      { atMs: 200, durationMs: 75, change: "applied" },
      { atMs: 300, durationMs: 50, change: "applied" },
      { atMs: 400, durationMs: 25, change: "applied" },
      { atMs: 500, durationMs: 0, change: "resisted" },
    ]);
    const slowTaunt = {
      ...taunt,
      ranks: taunt.ranks.map((rank) => ({ ...rank, cooldownMs: 300 })),
    };
    const resetRules: GameRules = {
      ...rules,
      skillCombat: { controlResistance: { stepBps: 2_500, maxBps: 10_000, resetAfterMs: 250 } },
    };
    const reset = duel(
      actor("a", { actions: [equip(taunt.id)] }),
      actor("b"),
      401,
      [slowTaunt],
      resetRules,
    );
    expect(
      reset.trace?.filter((event) => event.kind === "status" && event.change === "applied"),
    ).toMatchObject([
      { atMs: 100, durationMs: 100 },
      { atMs: 400, durationMs: 100 },
    ]);
  });

  test("provocação redireciona ataques da frente para a origem viva do controle", () => {
    const taunt = action("test-taunt", [{ kind: "control", control: "taunt", durationMs: 150 }], {
      owner: "warrior",
      cooldown: 500,
    });
    const result = completed(
      simulate(
        {
          mode: "pve-trio",
          versions: rules.versions,
          seed,
          maxDurationMs: 301,
          consumables: [],
          players: [
            actor("front"),
            actor("middle", { position: "middle", classId: "cleric" }),
            actor("rear", { classId: "warrior", position: "rear", actions: [equip(taunt.id)] }),
          ],
          enemies: [enemy("wolf", "front", 100)],
        },
        rules,
        catalog([taunt]),
        { trace: true },
      ),
    );
    expect(
      result.trace?.filter((event) => event.kind === "basic-attack" && event.attackerId === "wolf"),
    ).toMatchObject([
      { atMs: 100, targetId: "front" },
      { atMs: 200, targetId: "rear" },
      { atMs: 300, targetId: "front" },
    ]);
  });

  test("atordoamento interrompe a conjuração e dissipação libera uma ação já pronta", () => {
    const stun = action("test-stun", [{ kind: "control", control: "stun", durationMs: 500 }], {
      cooldown: 500,
    });
    const cast = action("test-stunned-cast", [trueDamage(80)], {
      owner: "warrior",
      cast: 250,
      cooldown: 500,
      cost: 7,
    });
    const cleanse = action(
      "test-wake-cleanse",
      [{ kind: "dispel", polarity: "harmful", maxEffects: 1 }],
      { owner: "cleric", target: "afflicted-ally" },
    );
    const input: PvpTrioInput = {
      mode: "pvp-trio",
      versions: rules.versions,
      seed,
      maxDurationMs: 251,
      attackers: [
        actor("a-mage", { actions: [equip(stun.id)] }),
        actor("a-warrior", { classId: "warrior", position: "middle" }),
        actor("a-cleric", { classId: "cleric", position: "rear" }),
      ],
      defenders: [
        actor("b-warrior", { classId: "warrior", actions: [equip(cast.id)] }),
        actor("b-mage", { position: "middle" }),
        actor("b-cleric", { classId: "cleric", position: "rear", actions: [equip(cleanse.id)] }),
      ],
    };
    const content = catalog([stun, cast, cleanse]);
    const result = completed(simulate(input, rules, content, { trace: true, measureControl: true }));
    expect(
      result.trace?.filter((event) => event.kind === "skill" && event.skillId === cast.id),
    ).toMatchObject([
      { stage: "start", atMs: 100 },
      { stage: "interrupted", atMs: 100 },
    ]);
    expect(
      result.trace?.find((event) => event.kind === "status" && event.change === "dispelled"),
    ).toMatchObject({ atMs: 200, skillId: stun.id });
    expect(
      result.trace?.find(
        (event) => event.kind === "basic-attack" && event.attackerId === "b-warrior",
      ),
    ).toMatchObject({ atMs: 200 });
    expect(result.finalResources.find(({ combatantId }) => combatantId === "b-warrior")?.mp).toBe(
      93,
    );
    expect(
      result.metrics.combatants.find(({ combatantId }) => combatantId === "b-warrior")?.controlledMs,
    ).toBe(100);
    const mirrored = completed(
      simulate(
        { ...input, attackers: input.defenders, defenders: input.attackers },
        rules,
        content,
        { trace: true, measureControl: true },
      ),
    );
    expect(mirrored).toEqual(result);
  });

  test("mede a união dos intervalos de controle até o prazo sem depender do trace", () => {
    const hold = action("test-hold", [
      { kind: "control", control: "stun", durationMs: 500 },
      { kind: "control", control: "taunt", durationMs: 500 },
    ]);
    const input = {
      attacker: actor("caster", { actions: [equip(hold.id)] }),
      defender: actor("target"),
      maxDurationMs: 180,
      versions: rules.versions,
      seed,
    };
    const content = catalog([hold]);
    const result = completed(simulateDiagnosticDuel(input, rules, content, { measureControl: true }));
    const { trace, ...traced } = completed(
      simulateDiagnosticDuel(input, rules, content, { measureControl: true, trace: true }),
    );
    expect(trace).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "status", change: "applied", durationMs: 500 }),
        expect.objectContaining({ kind: "status", change: "applied", durationMs: 375 }),
      ]),
    );
    expect(traced).toEqual(result);
    expect(result.metrics.combatants).toMatchObject([
      { combatantId: "caster", controlledMs: 0 },
      { combatantId: "target", controlledMs: 80 },
    ]);
    const regular = completed(simulateDiagnosticDuel(input, rules, content));
    expect(regular.metrics.combatants[1]).not.toHaveProperty("controlledMs");
  });

  test("gatilhos de acerto respeitam recarga, rodam em nova onda e compartilham o limite", () => {
    const passive: PassiveSkillDefinition = {
      ...action("test-trigger", []),
      kind: "passive",
      ranks: Array.from({ length: 5 }, () => ({
        rules: [
          {
            kind: "trigger",
            on: "basic-hit",
            target: "hit-target",
            cooldownMs: 200,
            effect: trueDamage(3),
          },
        ],
      })),
    };
    const source = actor("a", {
      passives: [{ skillId: passive.id, rank: 1 }],
      stats: { magicAttack: 1 },
    });
    const target = actor("b");
    const result = duel(source, target, 401, [passive]);
    expect(
      result.trace
        ?.filter((event) => event.kind === "skill" && event.stage === "trigger")
        .map(({ atMs }) => atMs),
    ).toEqual([100, 300]);
    expect(result.finalResources[1]?.hp).toBe(90);
    expect(result.metrics.processedEvents).toBe(10);

    const content = catalog([passive]);
    const input = {
      mode: "diagnostic-duel" as const,
      attacker: source,
      defender: target,
      maxDurationMs: 401,
      seed,
      versions: rules.versions,
    };
    const segment = advanceCombat(input, rules, content, 201, { trace: true });
    if (segment.status !== "in-progress") throw new Error("Esperado checkpoint após o gatilho.");
    expect(segment.checkpoint.combatants[0]?.triggerReadyAtMs).toEqual([300]);
    const resumed = resumeCombat(segment.checkpoint, rules, content, undefined, { trace: true });
    if (resumed.status === "in-progress") throw new Error("Esperado encerramento do combate.");
    const final = completed(resumed);
    expect({ ...final, trace: [...(segment.trace ?? []), ...(final.trace ?? [])] }).toEqual(result);

    const limits: SimulationOptions = { eventLimits: { maxEvents: 99, maxEventsPerInstant: 2 } };
    const failure = simulateDiagnosticDuel(input, rules, content, limits);
    expect(failure).toMatchObject({ status: "technical-failure", reason: "event-limit" });
    const exact = advanceCombat(input, rules, content, 100, limits);
    if (exact.status !== "in-progress") throw new Error("Esperado checkpoint antes do lote.");
    expect(resumeCombat(exact.checkpoint, rules, content)).toEqual(failure);
  });

  test("retoma barreiras na ordem original, ticks e resíduo fracionário de cura", () => {
    const ward = action("test-layered-ward", [
      { kind: "barrier", amount: 9, durationMs: 700 },
      { kind: "barrier", amount: 12, durationMs: 700 },
      {
        kind: "modifier",
        modifier: { kind: "flat", stat: "maxHp", amount: 20 },
        polarity: "beneficial",
        durationMs: 700,
      },
    ], { target: "self", cooldown: 1_000 });
    const pulse = action("test-ward-pulse", [
      { kind: "periodic", durationMs: 301, tickEveryMs: 100, effect: trueDamage(7) },
    ], { cooldown: 1_000 });
    const fractionalHeal = action("test-fractional-heal", [
      { kind: "heal", flatHealing: 0, powerMultiplierBps: 10_001 },
    ], { target: "self" });
    const input = {
      mode: "diagnostic-duel" as const,
      attacker: actor("a", { actions: [equip(ward.id), equip(fractionalHeal.id)] }),
      defender: actor("b", { actions: [equip(pulse.id)] }),
      maxDurationMs: 480,
      seed,
      versions: rules.versions,
    };
    const content = catalog([ward, pulse, fractionalHeal]);
    const options = { trace: true };
    const baseline = simulateDiagnosticDuel(input, rules, content, options);
    const segment = advanceCombat(input, rules, content, 201, options);
    if (segment.status !== "in-progress") throw new Error("Esperado checkpoint com barreiras.");
    const saved = segment.checkpoint.combatants[0];
    expect(saved?.hp).toBe(120);
    expect(saved?.statuses.filter(({ barrierRemaining }) => barrierRemaining > 0)).toMatchObject([
      { effectIndex: 0, barrierRemaining: 2, expiresSequence: null },
      { effectIndex: 1, barrierRemaining: 12, expiresSequence: null },
    ]);
    expect(saved?.healResidues).toEqual([["a", "30"]]);
    const roundTrip: unknown = JSON.parse(JSON.stringify(segment.checkpoint));
    const resumed = resumeCombat(roundTrip, rules, content, undefined, options);
    if (resumed.status === "in-progress") throw new Error("Esperado encerramento do combate.");
    const final = completed(resumed);
    expect({ ...final, trace: [...(segment.trace ?? []), ...(final.trace ?? [])] }).toEqual(baseline);
  });

  test("limita efeitos e regras por rank antes de executar o combate", () => {
    const rule = {
      kind: "trigger",
      on: "basic-hit",
      target: "hit-target",
      cooldownMs: 1,
      effect: trueDamage(1),
    } as const;
    const active = (count: number) =>
      action(
        "test-large-action",
        Array.from({ length: count }, () => trueDamage(1)),
      );
    const passive = (count: number): PassiveSkillDefinition => {
      const entries = Array.from({ length: count }, () => rule);
      return {
        ...action("test-large-passive", []),
        kind: "passive",
        ranks: Array.from({ length: 5 }, () => ({ rules: entries })),
      };
    };
    expect(() => validateCombatContent(catalog([active(16), passive(16)]), rules)).not.toThrow();
    for (const [skill, message] of [
      [active(1_024), /16 efeitos/],
      [passive(12_000), /16 regras passivas/],
    ] as const) {
      const result = simulateDiagnosticDuel(
        {
          attacker: actor("a"),
          defender: actor("b"),
          maxDurationMs: 101,
          seed,
          versions: rules.versions,
        },
        rules,
        catalog([skill]),
        { eventLimits: { maxEvents: 2, maxEventsPerInstant: 2 } },
      );
      expect(result).toMatchObject({
        status: "technical-failure",
        reason: "invalid-input",
        message: expect.stringMatching(message),
      });
    }
  });

  test.each([
    [{ maxEvents: 3, maxEventsPerInstant: 10 }, "maxEvents"],
    [{ maxEvents: 99, maxEventsPerInstant: 3 }, "maxEventsPerInstant"],
  ] as const)(
    "rejeita o excesso de gatilhos antes de inseri-lo na fila com orçamento %o",
    (eventLimits, field) => {
      const rule = {
        kind: "trigger",
        on: "basic-hit",
        target: "hit-target",
        cooldownMs: 1,
        effect: trueDamage(1),
      } as const;
      const passive: PassiveSkillDefinition = {
        ...action("test-capped-trigger-wave", []),
        kind: "passive",
        ranks: Array.from({ length: 5 }, () => ({ rules: [rule, rule, rule] })),
      };
      const attacker = actor("a", { passives: [{ skillId: passive.id, rank: 1 }] });
      const schedule = vi.spyOn(timeline, "scheduleTimelineEvent");
      try {
        const result = simulateDiagnosticDuel(
          { attacker, defender: actor("b"), maxDurationMs: 101, seed, versions: rules.versions },
          rules,
          catalog([passive]),
          { eventLimits },
        );
        expect(result).toEqual({
          status: "technical-failure",
          reason: "event-limit",
          message: `${field}: limite excedido em 100 ms`,
        });
        expect(schedule).toHaveBeenCalledTimes(3);
        expect(schedule).toHaveBeenLastCalledWith(
          expect.anything(),
          100,
          expect.objectContaining({ kind: "trigger", index: 0 }),
        );
      } finally {
        schedule.mockRestore();
      }
    },
  );

  test("rejeita efeitos sem duração, polaridade válida ou tick anterior à expiração", () => {
    const effects = [
      { kind: "control", control: "stun", durationMs: 0 },
      { kind: "periodic", durationMs: 100, tickEveryMs: 100, effect: trueDamage(1) },
      { kind: "dispel", polarity: "all", maxEffects: 1 },
    ];
    for (const effect of effects) {
      const skill = action("test-invalid", [heal(1)]);
      const candidate = {
        ...skill,
        ranks: skill.ranks.map((rank) => ({ ...rank, effects: [effect] })),
      };
      expect(() =>
        Reflect.apply(validateCombatContent, undefined, [
          { ...baseContent, skills: [...baseContent.skills, candidate] },
          rules,
        ]),
      ).toThrow(/test-invalid/);
    }
  });

  test("fixtures congeladas exercitam conjuração de monstro, sinergia e trace observacional", () => {
    const inputBefore = structuredClone(experimentalSkillPveTrio);
    const plain = completed(
      simulate(experimentalSkillPveTrio, experimentalSkillRules, experimentalSkillContent),
    );
    const { trace, ...result } = completed(
      simulate(experimentalSkillPveTrio, experimentalSkillRules, experimentalSkillContent, {
        trace: true,
      }),
    );
    expect(result).toEqual(plain);
    expect(experimentalSkillPveTrio).toEqual(inputBefore);
    expect(result).toMatchObject({
      outcome: { kind: "victory", winner: "players" },
      durationMs: 5_202,
      metrics: { processedEvents: 14 },
    });
    expect(trace).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "skill",
          stage: "start",
          actorId: "fixture-wolf",
          skillId: "wolf-rend",
        }),
        expect.objectContaining({ kind: "skill", stage: "interrupted", actorId: "fixture-wolf" }),
        expect.objectContaining({
          kind: "heal",
          sourceId: "fixture-cleric",
          targetId: "fixture-warrior",
        }),
      ]),
    );
  });
});
