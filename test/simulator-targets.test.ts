import { describe, expect, test, vi } from "vitest";
import {
  rebalancedDungeonRules, rebalancedWaveRules, classGearContent, autoPotionDungeonRules, classGearRules, autoPotionExpeditionRules,
  currentContent, eldoriaLocations, fangDen, fangDenClassGear, rebalancedContent, greenFields, greenFieldsGear, mvpAlphaActivityRules, mvpAlphaContent, mvpAlphaRules, mvpDungeonActivityRules,
  mvpDungeonContent, mvpDungeonRules, worldContent, worldRules,
} from "../packages/game-content/src/index.js";
import {
  advancePveActivity, experienceForLevel, type PveActivityDefinition, startPveActivity, validatePveActivityDefinition,
} from "../packages/game-engine/src/index.js";
import { deriveActivitySeed, normalDungeon, soloExpedition } from "../apps/simulator/src/activity.js";
import { main } from "../apps/simulator/src/cli.js";
import { measureSoloLocation, simulateLocationReport } from "../apps/simulator/src/location-report.js";
import { bestEquipment, plannedEquipment, simulatedBuild } from "../apps/simulator/src/builds.js";
import { classIds } from "../packages/game-types/src/index.js";
import {
  defaultSimulationTargetId, findSimulationTarget, locationIds, resolveDungeonActivity, resolveSoloActivity,
  simulationTargetIds, simulationTargets,
} from "../apps/simulator/src/targets.js";

function run(args: readonly string[]) {
  const stdout = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  try {
    const code = main([...args]);
    return {
      code,
      out: stdout.mock.calls.map(([chunk]) => String(chunk)).join(""),
      err: stderr.mock.calls.map(([chunk]) => String(chunk)).join(""),
    };
  } finally {
    stdout.mockRestore();
    stderr.mockRestore();
  }
}

describe("registro de alvos de simulação", () => {
  test("o padrão é a Alpha e reproduz as definições históricas do simulador", () => {
    expect(defaultSimulationTargetId).toBe("alpha");
    const alpha = findSimulationTarget();
    expect(alpha).toBe(findSimulationTarget("alpha"));
    expect(resolveSoloActivity(alpha)).toBe(soloExpedition);
    expect(resolveDungeonActivity(alpha)).toBe(normalDungeon);
    expect(soloExpedition).toEqual({
      rules: mvpAlphaActivityRules, location: greenFields, combatRules: mvpAlphaRules, content: mvpAlphaContent,
    });
    expect(normalDungeon).toEqual({
      rules: mvpDungeonActivityRules, location: fangDen, combatRules: mvpDungeonRules, content: mvpDungeonContent,
    });
  });

  test("class-gear espelha os executores de produção da M4.06", () => {
    const target = findSimulationTarget("class-gear");
    expect(resolveSoloActivity(target)).toEqual({
      rules: autoPotionExpeditionRules, location: greenFieldsGear, combatRules: classGearRules, content: classGearContent,
    });
    expect(resolveDungeonActivity(target)).toEqual({
      rules: autoPotionDungeonRules, location: fangDenClassGear, combatRules: classGearRules, content: classGearContent,
    });
    expect(locationIds(target, "solo")).toEqual(["green-fields"]);
    expect(locationIds(target, "dungeon")).toEqual(["fang-den"]);
  });

  test("world espelha os executores de produção da M4.06, com o inventário vigente", () => {
    const target = findSimulationTarget("world");
    const locations = [greenFieldsGear, fangDenClassGear, ...eldoriaLocations];
    expect(target.activities.map(({ location }) => location)).toEqual(locations);
    expect(locationIds(target, "solo")).toEqual([
      "green-fields", "eldoria-outskirts", "whispering-thicket", "mist-hollow", "hollow-oak-clearing"]);
    expect(locationIds(target, "dungeon")).toEqual(["fang-den"]);
    expect(resolveSoloActivity(target)).toEqual(resolveSoloActivity(findSimulationTarget("class-gear")));
    for (const locationId of locationIds(target, "solo").slice(1)) {
      expect(resolveSoloActivity(target, locationId)).toEqual({
        rules: autoPotionExpeditionRules, location: locations.find(({ id }) => id === locationId),
        combatRules: worldRules, content: worldContent,
      });
    }
    expect(target.inventory).toEqual(currentContent.inventory);
    expect(target.inventory?.version).toBe("inventory-0.1.0-experimental.8");
    for (const definition of target.activities) expect(() => validatePveActivityDefinition(definition)).not.toThrow();
  });

  test("paced espelha os executores que iniciam as novas atividades e as versões de currentContent", () => {
    const target = findSimulationTarget("paced");
    expect(target.activities.map(({ location }) => location)).toEqual(currentContent.locations);
    expect(locationIds(target, "dungeon")).toEqual(["fang-den"]);
    expect(resolveDungeonActivity(target).rules).toEqual(rebalancedDungeonRules);
    expect(resolveSoloActivity(target).rules).toEqual(rebalancedWaveRules("normal"));
    expect(rebalancedContent).toEqual(currentContent.combat);
    for (const { content, combatRules } of target.activities) {
      expect(content).toEqual(currentContent.combat);
      expect(combatRules.versions.contentVersion).toBe(currentContent.combat.contentVersion);
    }
    expect(target.inventory).toEqual(currentContent.inventory);
  });

  test("os identificadores são únicos e toda definição é válida para o motor", () => {
    expect(new Set(simulationTargetIds).size).toBe(simulationTargets.length);
    expect(simulationTargetIds).toEqual(["alpha", "class-gear", "world", "paced"]);
    for (const target of simulationTargets) {
      const keys = target.activities.map(({ location }) => `${location.mode}:${location.id}`);
      expect(new Set(keys).size).toBe(keys.length);
      expect(locationIds(target, "solo").length).toBeGreaterThan(0);
      for (const definition of target.activities) expect(() => validatePveActivityDefinition(definition)).not.toThrow();
    }
  });

  test("alvo ou localidade desconhecidos listam as opções válidas", () => {
    expect(() => findSimulationTarget("region-2")).toThrow(/Alvo de simulação desconhecido: region-2.*alpha, class-gear/);
    const target = findSimulationTarget("class-gear");
    expect(() => resolveSoloActivity(target, "fang-den")).toThrow(/Localidade solo desconhecida.*class-gear: fang-den.*green-fields/);
    expect(() => resolveDungeonActivity(target, "green-fields")).toThrow(/Localidade de dungeon desconhecida.*fang-den/);
    expect(() => resolveSoloActivity({ id: "vazio", description: "", activities: [] })).toThrow(/não tem localidade solo/);
  });
});

describe("equipamento do perfil equipped no alvo world", () => {
  const inventory = currentContent.inventory;
  const world = findSimulationTarget("world");

  test("escolhe uma peça por slot, a de maior nível mínimo, e a arma da própria classe", () => {
    expect(bestEquipment(inventory, "warrior", 1)).toEqual({
      weaponId: "training-sword", modifiers: [{ kind: "flat", stat: "physicalAttack", amount: 3 }], itemIds: ["training-sword"],
    });
    expect(bestEquipment(inventory, "warrior", 10).itemIds).toEqual([
      "tuskbreaker-axe", "wooden-shield", "ancient-tusk-helm", "battle-cuirass", "chainmail-leggings", "iron-greaves",
      "fang-amulet", "silver-ring",
    ]);
    expect(bestEquipment(inventory, "mage", 10).weaponId).toBe("emberheart-staff");
    expect(bestEquipment(inventory, "cleric", 10).weaponId).toBe("pilgrim-staff");
    expect(bestEquipment(inventory, "paladin", 6).weaponId).toBe("iron-longsword");
    // Os acessórios de patamar 3 entram só no nível mínimo; Mago e Clérigo compartilham armaduras (D-311).
    expect(bestEquipment(inventory, "archer", 19).itemIds).toContain("heartwood-ring");
    expect(bestEquipment(inventory, "archer", 11).itemIds).not.toContain("thornwood-ring");
    expect(bestEquipment(inventory, "cleric", 8).itemIds).toContain("devout-vestments");
    expect(bestEquipment(inventory, "cleric", 8).itemIds).not.toContain("arcane-robe");
    for (const classId of classIds) {
      for (const level of [1, 6, 10, 15, 20, 30]) {
        const { itemIds } = bestEquipment(inventory, classId, level);
        const slots = itemIds.map((id) => inventory.equipment.find((item) => item.id === id)?.slot);
        expect(new Set(slots).size).toBe(slots.length);
        for (const id of itemIds) {
          expect(inventory.equipment.find((item) => item.id === id)?.minimumLevel).toBeLessThanOrEqual(level);
        }
        expect(bestEquipment(inventory, classId, level)).toEqual(bestEquipment(inventory, classId, level));
      }
    }
  });

  test("com o catálogo vigente toda classe e nível gera uma build que o motor aceita", () => {
    const definition = resolveSoloActivity(world, "eldoria-outskirts");
    for (const classId of classIds) {
      for (const level of [10, 15, 20, 30]) {
        const build = simulatedBuild(classId, level, { profile: "equipped", variant: 1, inventory }, definition.content);
        expect(build.weaponId).toBe(bestEquipment(inventory, classId, level).weaponId);
        expect(() => startPveActivity({
          character: {
            id: classId, classId, level, weaponId: build.weaponId, allocated: build.allocated, modifiers: build.modifiers,
            skillLoadout: build.skillLoadout, resources: null, experience: experienceForLevel(level, definition.rules.experienceCurve),
          },
          seed: "equipado", reserved: [],
        }, definition)).not.toThrow();
      }
    }
  });

  test("sem catálogo no alvo, equipped mantém a regra histórica do inventário .3", () => {
    expect(findSimulationTarget("alpha").inventory).toBeUndefined();
    expect(findSimulationTarget("class-gear").inventory).toBeUndefined();
    const legacy = simulatedBuild("warrior", 10, { profile: "equipped", variant: 1 }, classGearContent);
    expect(legacy.modifiers).toEqual(plannedEquipment("warrior", 10));
    expect(legacy.weaponId).toBe("training-sword");
    // Só o perfil equipped usa o catálogo; os outros ignoram `inventory`.
    expect(simulatedBuild("warrior", 10, { profile: "planned", variant: 1, inventory }, classGearContent).modifiers).toEqual([]);
  });
});

describe("seleção de alvo e localidade pelo CLI", () => {
  test("sem flags, o alvo padrão produz o mesmo relatório que --target alpha", () => {
    const args = ["--activity", "solo-career", "--hours", "2", "--runs", "0", "--seed", "t"];
    const implicit = run(args);
    const explicit = run([...args, "--target", "alpha", "--location", "green-fields"]);
    expect(implicit.code).toBe(0);
    expect(explicit.out).toBe(implicit.out);
    expect(JSON.parse(implicit.out).configuration.activityVersion).toBe(mvpAlphaActivityRules.version);
  }, 60_000);

  test("--target class-gear troca regras e conteúdo da progressão solo e da dungeon", () => {
    const career = run(["--activity", "solo-career", "--hours", "2", "--runs", "0", "--target", "class-gear"]);
    expect(career.code).toBe(0);
    const { configuration } = JSON.parse(career.out);
    expect(configuration.activityVersion).toBe(autoPotionExpeditionRules.version);
    expect(configuration.versions.contentVersion).toBe(classGearRules.versions.contentVersion);
    const dungeon = run(["--activity", "dungeon-vs-solo", "--hours", "1", "--target", "class-gear", "--dungeon", "fang-den"]);
    expect(dungeon.code).toBe(0);
    const report = JSON.parse(dungeon.out);
    expect(report.configuration.dungeon.activityVersion).toBe(autoPotionDungeonRules.version);
    expect(report.configuration.solo.activityVersion).toBe(autoPotionExpeditionRules.version);
  }, 60_000);

  test("solo-location aceita listas de níveis e perfis e valida o formato", () => {
    const report = run(["--activity", "solo-location", "--target", "class-gear", "--location", "green-fields",
      "--levels", "10,12", "--profiles", "reference,planned", "--hours", "1", "--seed", "t"]);
    expect(report.code).toBe(0);
    const { rows, configuration } = JSON.parse(report.out);
    expect(configuration).toMatchObject({ kind: "solo-location", target: "class-gear", location: "green-fields", levels: [10, 12], baseSeed: "t" });
    expect(rows).toHaveLength(2 * 2 * 6);
    expect(rows.slice(0, 6).map(({ classId }: { classId: string }) => classId)).toEqual(configuration.classes);
    const csv = run(["--activity", "solo-location", "--hours", "1", "--format", "csv"]);
    expect(csv.out.split("\r\n")[0]).toMatch(/^classId,profile,level,hours,/);
    expect(csv.out.trim().split("\r\n")).toHaveLength(1 + 6);
  }, 60_000);

  test("--target world mede o Bosque, registra o catálogo e a regra de equipamento e não afeta os alvos antigos", () => {
    const report = run(["--activity", "solo-location", "--target", "world", "--location", "eldoria-outskirts", "--levels", "10",
      "--profiles", "reference,equipped", "--hours", "1", "--seed", "t"]);
    expect(report.code).toBe(0);
    const { configuration, rows } = JSON.parse(report.out);
    expect(configuration).toMatchObject({
      target: "world", location: "eldoria-outskirts", activityVersion: autoPotionExpeditionRules.version, versions: worldRules.versions,
      equipment: { inventoryVersion: "inventory-0.1.0-experimental.8" },
    });
    expect(configuration.equipment.items["10"].warrior[0]).toBe("tuskbreaker-axe");
    expect(rows).toHaveLength(2 * 6);
    expect(rows[0].monsters.map(({ monsterId }: { monsterId: string }) => monsterId)).toEqual(["forest-bear", "giant-spider", "veiled-weaver"]);
    const legacy = JSON.parse(run(["--activity", "solo-location", "--target", "class-gear", "--levels", "10", "--profiles", "equipped",
      "--hours", "1", "--seed", "t"]).out);
    expect(legacy.configuration.equipment).toMatch(/inventory-0.1.0-experimental.3/);
  }, 60_000);

  test("rejeita alvo, localidade e combinações inválidas sem imprimir relatório", () => {
    const cases: [string[], RegExp][] = [
      [["--activity", "solo-location", "--target", "region-2"], /Alvo de simulação desconhecido: region-2/],
      [["--activity", "solo-location", "--location", "fang-den"], /Localidade solo desconhecida no alvo alpha: fang-den/],
      [["--activity", "dungeon-vs-solo", "--dungeon", "green-fields"], /Localidade de dungeon desconhecida/],
      [["--activity", "pvp-matrix", "--target", "class-gear"], /--target exige --activity/],
      [["--activity", "ranked-population", "--location", "green-fields"], /--location exige --activity/],
      [["--target", "class-gear"], /--target exige --activity/],
      [["--activity", "solo-career", "--dungeon", "fang-den"], /--dungeon exige --activity dungeon-vs-solo/],
      [["--activity", "solo-career", "--levels", "10"], /--levels exige --activity solo-location/],
      [["--activity", "solo-location", "--level", "10", "--levels", "10,15"], /--level ou --levels/],
      [["--activity", "solo-location", "--profile", "planned", "--profiles", "planned"], /--profile ou --profiles/],
      [["--activity", "solo-location", "--levels", "10,,15"], /--levels exige itens/],
      [["--activity", "solo-location", "--levels", "10,10"], /--levels exige itens/],
      [["--activity", "solo-location", "--levels", "10,abc"], /--levels exige um inteiro/],
      [["--activity", "solo-location", "--profiles", "reference,best"], /--profile aceita/],
      [["--activity", "solo-location", "--hours", "169"], /--hours aceita até 168/],
    ];
    for (const [args, message] of cases) {
      const result = run(args);
      expect(result.code, args.join(" ")).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toMatch(message);
    }
  });
});

describe("relatório por localidade solo", () => {
  const options = {
    baseSeed: "m4-06-h", hours: 1, levels: [10], profiles: ["reference", "planned"], variant: 1,
    target: findSimulationTarget("class-gear"), classes: ["warrior", "mage"],
  } as const;

  test("é determinístico por semente e registra versões, alvo e semente", () => {
    const first = simulateLocationReport(options);
    expect(JSON.stringify(simulateLocationReport(options))).toBe(JSON.stringify(first));
    expect(first.configuration).toMatchObject({
      seedDerivation: "simulator-activity-seed-v1", baseSeed: "m4-06-h", target: "class-gear", location: "green-fields",
      activityVersion: autoPotionExpeditionRules.version, versions: classGearRules.versions,
    });
    const other = simulateLocationReport({ ...options, baseSeed: "outra" });
    expect(other.configuration.baseSeed).toBe("outra");
    expect(JSON.stringify(other.rows)).not.toBe(JSON.stringify(first.rows));
  }, 60_000);

  test("a ordem das linhas é nível, perfil e classe, e as métricas são coerentes", { timeout: 30_000 }, () => {
    const { rows } = simulateLocationReport(options);
    expect(rows.map(({ profile, classId }) => `${profile}/${classId}`)).toEqual([
      "reference/warrior", "reference/mage", "planned/warrior", "planned/mage",
    ]);
    for (const row of rows) {
      expect(row.encounters).toBe(row.victories + row.defeats + row.draws);
      expect(row.monsters.reduce((sum, monster) => sum + monster.encounters, 0)).toBe(row.encounters);
      expect(row.monsters.reduce((sum, monster) => sum + monster.victories, 0)).toBe(row.victories);
      expect(row.monsters.map(({ monsterId }) => monsterId)).toEqual(
        greenFieldsGear.encounters.map(({ monsterId }) => monsterId));
      expect(row.monsters.reduce((sum, { weightBps }) => sum + weightBps, 0)).toBe(10_000);
      expect(row.defeatRate).toBe(Math.round(((row.defeats + row.draws) / row.encounters) * 10_000) / 10_000);
      expect(row.medianEncounterMs).toBeGreaterThan(0);
      expect(row.hoursPerLevel).not.toBeNull();
      for (const monster of row.monsters) {
        if (monster.encounters > 0) expect(monster.p50Ms).toBeLessThanOrEqual(monster.p95Ms ?? 0);
      }
    }
  });

  test("o avanço em passos equivale ao avanço contínuo da mesma expedição", () => {
    const definition: PveActivityDefinition = resolveSoloActivity(findSimulationTarget("class-gear"));
    const hours = 0.05;
    // A build completa de 30 pontos evita reinícios por morte durante a comparação.
    const level = 145;
    const measure = measureSoloLocation("mage", level, { profile: "planned", variant: 1 }, {
      definition, baseSeed: "m4-06-h", hours, seedKey: "equivalencia",
    });
    const build = simulatedBuild("mage", level, { profile: "planned", variant: 1 }, definition.content);
    const seed = deriveActivitySeed("m4-06-h", `${definition.location.id}:report`, "equivalencia:0");
    const start = startPveActivity({
      character: {
        id: "mage", classId: "mage", level, weaponId: build.weaponId, allocated: build.allocated, modifiers: build.modifiers,
        skillLoadout: build.skillLoadout, resources: null, experience: experienceForLevel(level, definition.rules.experienceCurve),
      },
      seed, reserved: [],
    }, definition);
    const batch = advancePveActivity(start, definition, { untilMs: hours * 3_600_000, closing: true, reserved: [] });
    expect(measure.sessions).toBe(1);
    expect(measure.victories).toBe(batch.totals.victories);
    expect(measure.defeats).toBe(batch.totals.defeats);
    expect(measure.interrupted).toBe(batch.totals.interrupted);
    expect(measure.gold).toBe(batch.gold);
    expect(measure.experience).toBe(batch.experience);
    expect(measure.equipment).toBe(batch.equipmentGrants.length);
  }, 30_000);

  test("mantém o nível fixo: subir de nível reinicia a expedição no nível pedido", { timeout: 30_000 }, () => {
    const current = resolveSoloActivity(findSimulationTarget("class-gear"));
    const definition = { ...current, rules: { ...current.rules, experienceCurve: { kind: "quadratic", coefficient: 1 } } } as const;
    const measure = measureSoloLocation("warrior", 1, { profile: "reference", variant: 1 }, {
      definition, baseSeed: "m4-06-h", hours: 0.025, seedKey: "nivel-fixo",
    });
    expect(measure.levelUps).toBeGreaterThan(0);
    expect(measure.sessions).toBe(1 + measure.levelUps + measure.deaths);
    expect(measure.elapsedMs).toBe(90_000);
  });

  test("localidade fora do alvo é recusada pela API do relatório", () => {
    expect(() => simulateLocationReport({ ...options, locationId: "fang-den" })).toThrow(/Localidade solo desconhecida/);
  });
  test("sem reserva, as poções não mudam o relatório; com reserva, o consumo respeita a reserva de cada expedição", { timeout: 60_000 }, () => {
    const definition: PveActivityDefinition = resolveSoloActivity(findSimulationTarget("class-gear"));
    const base = { definition, baseSeed: "m4.07-pocoes", hours: 1, seedKey: "pocoes" } as const;
    const build = { profile: "reference", variant: 1 } as const;
    const without = measureSoloLocation("cleric", 1, build, base);
    expect(measureSoloLocation("cleric", 1, build, { ...base, potions: { reserve: 0n } })).toEqual(without);
    expect(without.potionsUsed).toBe(0n);
    expect(without.deaths).toBeGreaterThan(0);
    const reserve = 5n;
    const withPotions = measureSoloLocation("cleric", 1, build, { ...base, potions: { reserve } });
    expect(withPotions.potionsUsed).toBeGreaterThan(0n);
    expect(withPotions.potionsUsed).toBeLessThanOrEqual(reserve * BigInt(withPotions.sessions));
    expect(withPotions.sessions).toBe(1 + withPotions.levelUps + withPotions.deaths + withPotions.suppliesEnds);
    expect(measureSoloLocation("cleric", 1, build, { ...base, potions: { reserve } })).toEqual(withPotions);
    const threshold = measureSoloLocation("cleric", 1, build, { ...base, potions: { reserve, thresholdBps: 9_000 } });
    expect(JSON.stringify(threshold, (_, value) => (typeof value === "bigint" ? value.toString() : value)))
      .not.toBe(JSON.stringify(withPotions, (_, value) => (typeof value === "bigint" ? value.toString() : value)));
  });

  test("a regra sem cura em combate recusa limiar, mas aceita reserva", () => {
    const alpha = resolveSoloActivity(findSimulationTarget("alpha"));
    expect(() => measureSoloLocation("warrior", 1, { profile: "reference", variant: 1 }, {
      definition: alpha, baseSeed: "t", hours: 0.01, seedKey: "x", potions: { reserve: 1n, thresholdBps: 5_000 },
    })).toThrow(/limiar de poção exige/);
    expect(measureSoloLocation("warrior", 1, { profile: "reference", variant: 1 }, {
      definition: alpha, baseSeed: "t", hours: 0.01, seedKey: "x", potions: { reserve: 1n },
    }).sessions).toBeGreaterThan(0);
  });

  test("o CLI registra a política de poções e valida as opções", { timeout: 60_000 }, () => {
    const report = run(["--activity", "solo-location", "--target", "class-gear", "--levels", "1", "--hours", "1",
      "--potions", "5", "--potion-threshold", "60", "--seed", "t"]);
    expect(report.code).toBe(0);
    const { configuration, rows } = JSON.parse(report.out);
    expect(configuration.potions).toEqual({
      itemId: autoPotionExpeditionRules.potion.itemId, reservePerCharacter: "5", thresholdBps: 6_000, duringCombat: true,
    });
    expect(rows.some(({ potionsUsedPerHour }: { potionsUsedPerHour: number }) => potionsUsedPerHour > 0)).toBe(true);
    const dungeon = run(["--activity", "dungeon-vs-solo", "--target", "class-gear", "--level", "8", "--hours", "1",
      "--potions", "4", "--profile", "equipped", "--seed", "t"]);
    expect(dungeon.code).toBe(0);
    const parsed = JSON.parse(dungeon.out);
    expect(parsed.configuration.potions.dungeon).toMatchObject({ reservePerCharacter: "4", duringCombat: true });
    expect(parsed.compositions[0]).toHaveProperty("potionsUsedPerHour");
    const cases: [string[], RegExp][] = [
      [["--activity", "pvp-matrix", "--potions", "1"], /--potions exige --activity/],
      [["--activity", "solo-location", "--potions=-1"], /--potions exige um inteiro/],
      [["--activity", "solo-location", "--potions", "01"], /--potions exige um inteiro/],
      [["--activity", "solo-location", "--target", "class-gear", "--potion-threshold", "101"], /--potion-threshold aceita/],
      [["--activity", "solo-location", "--potion-threshold", "50", "--hours", "1"], /limiar de poção exige/],
    ];
    for (const [args, message] of cases) {
      const result = run(args);
      expect(result.code, args.join(" ")).toBe(1);
      expect(result.out).toBe("");
      expect(result.err).toMatch(message);
    }
  });
});
