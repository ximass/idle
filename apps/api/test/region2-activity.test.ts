import {
  calibratedSoloLocations, classGearContent, currentContent, currentInventoryContent, questCatalog, eldoriaLocations, eldoriaOutskirts,
  fangDenRooms, rebalancedContent, rebalancedWorldCatalog, worldContent, worldExpeditionRules, worldRules,
} from "@medieval-rpg/game-content";
import type { ActivityDrop, LocationDefinition, WorldCatalog } from "@medieval-rpg/game-types";
import { describe, expect, test } from "vitest";
import { type ActivityRunner, indexRunners } from "../src/activities/activity-runner.js";
import { capitalContent } from "../src/economy/capital-content.js";
import { productionRunners } from "../src/activities/production-runners.js";
import {
  autoPotionDungeonRunner, autoPotionExpeditionRunners, continuousExpeditionRunners, describeEncounters, eldoriaOutskirtsRunner,
  fangDenClassGearRunner, fangDenRoomsRunner, greenFieldsClassGearRunner, greenFieldsWaveRunner, hollowOakClearingRunner, mistHollowRunner,
  pacedExpeditionRunners, pacedHollowOakClearingRunner, whisperingThicketRunner,
} from "../src/activities/pve-runner.js";
import { currentLocations, loadWorldContent, monsterCategory, validateLocationDrops } from "../src/activities/world-content.js";

const eldoriaRunners = [eldoriaOutskirtsRunner, whisperingThicketRunner, mistHollowRunner, hollowOakClearingRunner];
const expectedByLocation = new Map([
  // Etapa 3e: o Covil corre em salas, as quatro localidades de caça em ondas e a Clareira em combate único.
  ["fang-den", fangDenRoomsRunner.id],
  ...pacedExpeditionRunners.filter(({ pace }) => pace === "normal").map((runner) => [runner.locationId ?? "", runner.id] as const),
  ["hollow-oak-clearing", pacedHollowOakClearingRunner.id],
]);

describe("registro dos executores de produção", () => {
  const { runners, locations } = indexRunners(productionRunners);

  test("o último executor de cada localidade vigente inicia as atividades novas, e as seis localidades estão registradas", () => {
    expect([...locations.keys()].toSorted()).toEqual([...expectedByLocation.keys()].toSorted());
    for (const [locationId, runnerId] of expectedByLocation) expect(locations.get(locationId)?.id, locationId).toBe(runnerId);
    expect([...locations.keys()].toSorted()).toEqual(currentLocations.map(({ id }) => id).toSorted());
    for (const previous of [
      greenFieldsClassGearRunner, fangDenClassGearRunner, ...eldoriaRunners, ...continuousExpeditionRunners, ...autoPotionExpeditionRunners,
      autoPotionDungeonRunner, greenFieldsWaveRunner,
    ]) {
      expect(runners.get(previous.id)).toBe(previous);
    }
    expect([...locations.values()].map((runner) => runner.potionThresholdPercent)).toEqual(Array(6).fill(50));
  });

  test("executor aposentado nunca ocupa a localidade, qualquer que seja a posição dele no registro", () => {
    const retired = productionRunners.filter((runner) => runner.retired === true);
    const current = productionRunners.filter((runner) => runner.retired !== true);
    // O registro histórico existe: o Covil das Presas e Campos Verdes em trio estão aposentados.
    expect(retired.length).toBeGreaterThanOrEqual(3);
    for (const order of [[...current, ...retired], [...retired, ...current], [...current.slice(0, 3), ...retired, ...current.slice(3)]]) {
      const reindexed = indexRunners(order).locations;
      for (const [locationId, runnerId] of expectedByLocation) expect(reindexed.get(locationId)?.id, locationId).toBe(runnerId);
      for (const runner of reindexed.values()) expect(runner.retired).toBeUndefined();
    }
    // Aposentados continuam registrados para liquidar e reproduzir.
    for (const runner of retired) expect(runners.get(runner.id)).toBe(runner);
  });

  test("os identificadores são únicos e um registro duplicado é recusado", () => {
    expect(runners.size).toBe(productionRunners.length);
    expect(() => indexRunners([...productionRunners, eldoriaOutskirtsRunner])).toThrow("já registrado");
  });

  test("os executores do Bosque usam as regras .11 e o conteúdo .13 e carregam o nível mínimo da localidade", () => {
    for (const runner of eldoriaRunners) {
      expect(runner.id).toBe(`pve-solo:${runner.locationId}:${worldExpeditionRules.version}`);
      expect(runner.versions).toMatchObject(worldRules.versions);
      expect(runner.versions.contentVersion).toBe(worldContent.contentVersion);
      expect(runner.characterSkills).toBe(true);
      expect(runner.retired).toBeUndefined();
      expect(runner.continuous).toBe(true);
    }
    expect(eldoriaRunners.map(({ minimumLevel }) => minimumLevel)).toEqual([10, 14, 17, 20]);
    expect(eldoriaRunners.map(({ locationId }) => locationId)).toEqual(eldoriaLocations.map(({ id }) => id));
  });

  test("Campos Verdes e o Covil seguem nos executores classGear, com o conteúdo que o Bosque estende", () => {
    expect(greenFieldsClassGearRunner.versions.contentVersion).toBe(classGearContent.contentVersion);
    expect(fangDenClassGearRunner.versions.contentVersion).toBe(classGearContent.contentVersion);
    expect(worldContent.monsters.slice(0, classGearContent.monsters.length)).toEqual(classGearContent.monsters);
    expect(worldContent.skills.slice(0, classGearContent.skills.length)).toEqual(classGearContent.skills);
    expect(worldContent.weapons.slice(0, classGearContent.weapons.length)).toEqual(classGearContent.weapons);
    expect(worldContent.characters).toEqual(classGearContent.characters);
  });

  test("toda arma do inventário .8 e todo drop das localidades vigentes resolvem no conteúdo de combate do mundo", () => {
    const weaponIds = new Set(rebalancedContent.weapons.map(({ id }) => id));
    for (const definition of currentInventoryContent.equipment) {
      if (definition.slot === "main-hand") expect(weaponIds.has(definition.weaponId ?? ""), definition.id).toBe(true);
    }
    expect(currentInventoryContent.version).toBe("inventory-0.1.0-experimental.8");
    expect(() => validateLocationDrops(currentLocations, currentInventoryContent, worldExpeditionRules.potion.itemId)).not.toThrow();
  });
});

describe("conteúdo vigente que o teste de escopo do MVP confere", () => {
  test("`currentContent` é o mesmo conjunto de objetos que a API usa e registra", () => {
    expect(currentLocations).toBe(currentContent.locations);
    expect(capitalContent.inventory).toBe(currentContent.inventory);
    expect(capitalContent.inventory).toBe(currentInventoryContent);
    expect(capitalContent.professions).toBe(currentContent.professions);
    expect(capitalContent.npc).toBe(currentContent.npc);
    expect(capitalContent.enhancement).toBe(currentContent.enhancement);
    expect(capitalContent.recycling).toBe(currentContent.recycling);
    expect(currentContent.quests).toBe(questCatalog);
    expect(currentContent.world).toBe(rebalancedWorldCatalog);
    expect(currentContent.combat).toBe(rebalancedContent);
    // Cada localidade vigente tem um executor ativo que a publica; nenhuma publicada fica de fora.
    expect([...indexRunners(productionRunners).locations.keys()].toSorted()).toEqual(currentContent.locations.map(({ id }) => id).toSorted());
  });
});

describe("validação do conteúdo do mundo no boot", () => {
  const valid = {
    world: rebalancedWorldCatalog, combat: rebalancedContent, locations: currentLocations, inventory: currentInventoryContent,
    potionItemId: worldExpeditionRules.potion.itemId,
  };

  test("as localidades vigentes são Campos Verdes, o Covil e as quatro do Bosque", () => {
    expect(currentLocations).toEqual([...calibratedSoloLocations, fangDenRooms]);
    expect(currentLocations.map(({ id }) => id)).toEqual(
      ["green-fields", "eldoria-outskirts", "whispering-thicket", "mist-hollow", "hollow-oak-clearing", "fang-den"]);
    expect(loadWorldContent(valid)).toBe(rebalancedWorldCatalog);
  });

  test("taxonomia sem um monstro usado, versão incompatível e região vazia impedem o carregamento", () => {
    const withoutWeaver: WorldCatalog = { ...rebalancedWorldCatalog, taxonomy: rebalancedWorldCatalog.taxonomy.filter(({ monsterId }) => monsterId !== "veiled-weaver") };
    expect(() => loadWorldContent({ ...valid, world: withoutWeaver })).toThrow();
    expect(() => loadWorldContent({ ...valid, world: { ...rebalancedWorldCatalog, contentVersion: "0.1.0-experimental.12" } })).toThrow();
    expect(() => loadWorldContent({ ...valid, world: { ...rebalancedWorldCatalog, regions: [{ id: "empty", locationIds: [] }] } })).toThrow();
    // Uma localidade fora das regiões do catálogo também não passa.
    expect(() => loadWorldContent({ ...valid, locations: currentLocations.slice(0, 3) })).toThrow();
  });

  test("drop de equipamento ou pilha fora do inventário atual e poção inexistente impedem o carregamento", () => {
    const outskirts = eldoriaOutskirts;
    const [first, ...others] = outskirts.encounters;
    const withDrop = (drop: ActivityDrop): LocationDefinition[] => [
      { ...outskirts, encounters: [{ ...first, drops: [...first.drops, drop] }, ...others] },
      ...eldoriaLocations.slice(1),
    ];
    expect(() => validateLocationDrops(withDrop({ kind: "stack", itemId: "ghost-material", chanceBps: 1, quantity: 1 }),
      currentInventoryContent, "minor-health-potion")).toThrow("ghost-material");
    expect(() => validateLocationDrops(withDrop({ kind: "equipment", definitionId: "ghost-blade", chanceBps: 1, rarityWeights: [1, 0, 0, 0, 0] }),
      currentInventoryContent, "minor-health-potion")).toThrow("ghost-blade");
    expect(() => validateLocationDrops(currentLocations, currentInventoryContent, "ghost-potion")).toThrow("ghost-potion");
  });
});

describe("categoria e duração máxima publicadas (P-14)", () => {
  const byLocation = (runner: ActivityRunner) => (runner.encounters ?? []).map(
    ({ category, maxDurationMs }) => ({ ...(category === undefined ? {} : { category }), ...(maxDurationMs === undefined ? {} : { maxDurationMs }) }));

  test("os encontros do Bosque trazem a categoria da taxonomia e só o chefe publica a duração de 180 s", () => {
    expect(byLocation(eldoriaOutskirtsRunner)).toEqual([{ category: "common" }, { category: "common" }, { category: "elite" }]);
    expect(byLocation(whisperingThicketRunner)).toEqual([{ category: "common" }, { category: "common" }, { category: "elite" }]);
    expect(byLocation(mistHollowRunner)).toEqual([{ category: "common" }, { category: "common" }, { category: "elite" }]);
    expect(byLocation(hollowOakClearingRunner)).toEqual([{ category: "boss", maxDurationMs: 180_000 }]);
  });

  test("Campos Verdes e o Covil também recebem a categoria; a duração publicada é a do chefe da dungeon, de 120 s", () => {
    expect(byLocation(greenFieldsClassGearRunner)).toEqual([{ category: "common" }, { category: "common" }]);
    expect(byLocation(fangDenClassGearRunner)).toEqual(
      [{ category: "common" }, { category: "elite" }, { category: "elite" }, { category: "boss", maxDurationMs: 120_000 }]);
    // As salas mantêm a categoria do monstro principal de cada etapa.
    expect(byLocation(fangDenRoomsRunner).map(({ category }) => category)).toEqual(["common", "elite", "elite", "boss"]);
  });

  test("a categoria é a do monstro principal e vem do catálogo de mundo, nunca do executor", () => {
    expect(monsterCategory("veiled-weaver")).toBe("elite");
    expect(monsterCategory("hollow-oak-guardian")).toBe("boss");
    expect(monsterCategory("training-dummy")).toBeUndefined();
    for (const { monsterId, category } of rebalancedWorldCatalog.taxonomy) expect(monsterCategory(monsterId)).toBe(category);
    // Um monstro fora da taxonomia (conteúdo histórico ou de teste) omite o campo, sem quebrar a projeção.
    const stray = { ...worldContent, monsters: worldContent.monsters.map((monster) =>
      monster.id === "forest-bear" ? { ...monster, id: "stray-monster" } : monster) };
    const [first, ...rest] = eldoriaOutskirts.encounters;
    const projected = describeEncounters({
      location: { ...eldoriaOutskirts, id: "stray", encounters: [{ ...first, monsterId: "stray-monster" }, ...rest] },
      rules: worldExpeditionRules, combatRules: worldRules, content: stray,
    });
    expect(projected[0]).not.toHaveProperty("category");
    expect(projected[2]).toHaveProperty("category", "elite");
  });
});
