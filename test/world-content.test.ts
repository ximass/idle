import { describe, expect, test } from "vitest";
import {
  classGearContent, classGearExpeditionRules, classGearRules, currentInventoryContent, eldoriaLocations, eldoriaOutskirts,
  fangDenClassGear, greenFieldsGear, hollowOakClearing, mistHollow, soloReferenceBuilds, whisperingThicket, worldBossRarity,
  worldCatalog, worldCommonRarity, worldContent, worldEliteRarity, worldExpeditionRules, worldMonsters, worldRules,
} from "../packages/game-content/src/index.js";
import {
  advancePveActivity, experienceForLevel, type PveActivityDefinition, startPveActivity, validateCombatContent,
  validatePveActivityDefinition, validateWorldCatalog,
} from "../packages/game-engine/src/index.js";
import type {
  ActivityDrop, ClassId, LocationDefinition, MonsterCategory, PveActivityCharacter, WorldCatalog,
} from "../packages/game-types/src/index.js";

const noPoints = { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 };
const horizonMs = 15 * 60_000;
const potion = worldExpeditionRules.potion.itemId;

function definitionOf(location: LocationDefinition, rules = worldExpeditionRules): PveActivityDefinition {
  return { location, rules, combatRules: worldRules, content: worldContent };
}

const allLocations = [greenFieldsGear, fangDenClassGear, ...eldoriaLocations];

function character(classId: ClassId, level: number, allocated = noPoints): PveActivityCharacter {
  const { weaponId, actions } = soloReferenceBuilds[classId];
  return {
    id: "018f0000-0000-7000-8000-000000000001", classId, level, weaponId, allocated, modifiers: [], resources: null,
    experience: experienceForLevel(level, worldExpeditionRules.experienceCurve),
    skillLoadout: { actions: actions.map((action) => ({ ...action, rank: 1 })), passives: [] },
  };
}

function encounterDrops(location: LocationDefinition): ActivityDrop[] {
  return location.encounters.flatMap(({ drops }) => drops);
}

function mutate<T>(value: T, change: (draft: T) => void): T {
  const draft = structuredClone(value);
  change(draft);
  return draft;
}

describe("versões e definições de produção", () => {
  test("combate .13 e regras de atividade .11 derivam das versões anteriores sem alterá-las", () => {
    expect(worldContent.contentVersion).toBe("0.1.0-experimental.13");
    expect(worldRules.versions.contentVersion).toBe("0.1.0-experimental.13");
    expect(worldExpeditionRules.version).toBe("pve-activity-0.1.0-experimental.11");
    expect(worldCatalog.contentVersion).toBe(worldContent.contentVersion);

    expect(classGearContent.contentVersion).toBe("0.1.0-experimental.12");
    expect(classGearRules.versions.contentVersion).toBe("0.1.0-experimental.12");
    expect(classGearExpeditionRules.version).toBe("pve-activity-0.1.0-experimental.10");
    expect(classGearContent.monsters.map(({ id }) => id)).toEqual(
      ["wild-wolf", "wild-boar", "den-wolf", "bristleback-boar", "ancient-tusk"]);
    expect(classGearContent.skills.some(({ id }) => id.startsWith("guardian-"))).toBe(false);
    expect(worldContent.monsters.slice(0, classGearContent.monsters.length)).toEqual(classGearContent.monsters);
    expect(worldContent.skills.slice(0, classGearContent.skills.length)).toEqual(classGearContent.skills);
    expect(worldContent.weapons.slice(0, classGearContent.weapons.length)).toEqual(classGearContent.weapons);
    expect(worldContent.characters).toEqual(classGearContent.characters);
    expect({ ...worldRules, versions: classGearRules.versions }).toEqual(classGearRules);
    // As regras novas só mudam a versão: o pacing da expedição é o de `classGearExpeditionRules`.
    expect({ ...worldExpeditionRules, version: classGearExpeditionRules.version }).toEqual(classGearExpeditionRules);
  });

  test("o conteúdo, as atividades e o catálogo de mundo de produção passam na validação", () => {
    expect(() => validateCombatContent(worldContent, worldRules)).not.toThrow();
    for (const location of eldoriaLocations) {
      expect(() => validatePveActivityDefinition(definitionOf(location)), location.id).not.toThrow();
    }
    expect(() => validateWorldCatalog(worldCatalog, worldContent, allLocations)).not.toThrow();
  });

  test("Campos Verdes e o Covil continuam válidos com o conteúdo .13", () => {
    expect(() => validatePveActivityDefinition({
      location: greenFieldsGear, rules: worldExpeditionRules, combatRules: worldRules, content: worldContent,
    })).not.toThrow();
  });
});

describe("taxonomia dos monstros", () => {
  const count = (category: MonsterCategory) => worldCatalog.taxonomy.filter((entry) => entry.category === category).length;

  test("14 monstros: 8 comuns, 4 elites e 2 chefes", () => {
    expect(worldCatalog.taxonomy).toHaveLength(14);
    expect([count("common"), count("elite"), count("boss")]).toEqual([8, 4, 2]);
    expect(new Set(worldCatalog.taxonomy.map(({ monsterId }) => monsterId)).size).toBe(14);
    expect(worldContent.monsters.map(({ id }) => id).sort()).toEqual(worldCatalog.taxonomy.map(({ monsterId }) => monsterId).sort());
    const category = (id: string) => worldCatalog.taxonomy.find(({ monsterId }) => monsterId === id)?.category;
    expect([category("den-wolf"), category("bristleback-boar"), category("ancient-tusk")]).toEqual(["common", "elite", "boss"]);
    expect(category("hollow-oak-guardian")).toBe("boss");
  });

  test("famílias do catálogo", () => {
    const families = new Map<string, number>();
    for (const { family } of worldCatalog.taxonomy) families.set(family, (families.get(family) ?? 0) + 1);
    expect(Object.fromEntries(families)).toEqual({ beast: 6, insectoid: 2, humanoid: 2, undead: 3, elemental: 1 });
  });

  test("as regiões agrupam as 6 localidades sem repetição", () => {
    expect(worldCatalog.regions).toEqual([
      { id: "starting-region", locationIds: ["green-fields", "fang-den"] },
      { id: "eldoria-wood", locationIds: ["eldoria-outskirts", "whispering-thicket", "mist-hollow", "hollow-oak-clearing"] },
    ]);
  });
});

describe("monstros do Bosque de Eldoria", () => {
  const byId = (id: string) => {
    const monster = worldMonsters.find((entry) => entry.id === id);
    if (monster === undefined) throw new Error(`Monstro ausente: ${id}`);
    return monster;
  };

  test("9 monstros novos com nível, vida e armas naturais do catálogo", () => {
    expect(worldMonsters.map(({ id, level }) => [id, level])).toEqual([
      ["forest-bear", 10], ["giant-spider", 12], ["bandit-lurker", 14], ["wandering-wisp", 16], ["bone-warden", 18],
      ["veiled-weaver", 13], ["outlaw-captain", 16], ["grieving-banshee", 19], ["hollow-oak-guardian", 20],
    ]);
    expect(worldMonsters.map(({ secondaryStats }) => secondaryStats.maxHp)).toEqual([440, 320, 480, 420, 700, 630, 815, 685, 2_340]);
    expect(byId("hollow-oak-guardian").secondaryStats).toMatchObject({
      physicalAttack: 24, physicalDefense: 62, magicDefense: 50, blockChanceBps: 500, healingPower: 40,
    });
    expect(byId("wandering-wisp").secondaryStats).toMatchObject({ physicalAttack: 0, magicAttack: 22, magicDefense: 44 });
    expect(byId("giant-spider").secondaryStats).toMatchObject({ attackSpeedBonusBps: 1_500, evasionChanceBps: 400, criticalChanceBps: 800 });
    for (const monster of worldMonsters) {
      const weapon = worldContent.weapons.find(({ id }) => id === monster.build.weaponId);
      expect(weapon, monster.id).toBeDefined();
      expect(weapon?.family, monster.id).toBeUndefined();
    }
    expect(worldContent.weapons.find(({ id }) => id === "oak-slam")).toEqual(
      { id: "oak-slam", basicDamageType: "physical", baseDamage: 16, baseAttackIntervalMs: 2_800 });
  });

  test("comuns não têm habilidades; elites têm uma sempre ativa; o chefe tem três em ordem de prioridade", () => {
    for (const id of ["forest-bear", "giant-spider", "bandit-lurker", "wandering-wisp", "bone-warden"]) {
      expect(byId(id).build.actions, id).toEqual([]);
    }
    expect(byId("veiled-weaver").build.actions).toEqual([{ skillId: "weaver-web", rank: 1, condition: { kind: "always" } }]);
    expect(byId("outlaw-captain").build.actions).toEqual([{ skillId: "captain-rally", rank: 1, condition: { kind: "always" } }]);
    expect(byId("grieving-banshee").build.actions).toEqual([{ skillId: "banshee-wail", rank: 1, condition: { kind: "always" } }]);
    expect(byId("hollow-oak-guardian").build.actions).toEqual([
      { skillId: "guardian-ancient-sap", rank: 1, condition: { kind: "self-hp-below", thresholdBps: 5_000 } },
      { skillId: "guardian-root-lash", rank: 1, condition: { kind: "always" } },
      { skillId: "guardian-thorn-rain", rank: 1, condition: { kind: "always" } },
    ]);
    const skills = worldContent.skills.filter(({ owner, id }) => owner.kind === "monster" && !classGearContent.skills.some((s) => s.id === id));
    expect(skills.map(({ id }) => id)).toEqual([
      "weaver-web", "captain-rally", "banshee-wail", "guardian-root-lash", "guardian-thorn-rain", "guardian-ancient-sap",
    ]);
  });

  test("efeitos do rank 1 conforme o catálogo", () => {
    const rank1 = (id: string) => {
      const skill = worldContent.skills.find((entry) => entry.id === id);
      if (skill === undefined || skill.kind === "passive") throw new Error(`Habilidade ausente: ${id}`);
      return skill.ranks[0];
    };
    expect(rank1("weaver-web")).toMatchObject({ cooldownMs: 10_000, castTimeMs: 500, effects: [
      { kind: "modifier", durationMs: 6_000, polarity: "harmful", modifier: { kind: "flat", stat: "attackSpeedBonusBps", amount: -3_000 } },
      { kind: "periodic", tickEveryMs: 1_000, durationMs: 5_100,
        effect: { kind: "damage", damageType: "physical", flatDamage: 2, powerMultiplierBps: 1_375 } },
    ] });
    expect(rank1("captain-rally")?.effects).toEqual([
      { kind: "barrier", durationMs: 10_000, amount: 35 },
      { kind: "modifier", durationMs: 8_000, polarity: "beneficial", modifier: { kind: "relative", stat: "physicalAttack", bonusBps: 1_500 } },
    ]);
    expect(rank1("banshee-wail")?.effects).toEqual([
      { kind: "damage", damageType: "magic", flatDamage: 6, powerMultiplierBps: 4_950 },
      { kind: "dispel", polarity: "beneficial", maxEffects: 1 },
    ]);
    expect(rank1("guardian-root-lash")?.effects).toEqual([
      { kind: "damage", damageType: "physical", flatDamage: 7, powerMultiplierBps: 4_950 },
      { kind: "control", control: "stun", durationMs: 1_200 },
    ]);
    expect(rank1("guardian-thorn-rain")).toMatchObject({ cooldownMs: 13_000, castTimeMs: 1_500, effects: [
      { kind: "periodic", tickEveryMs: 1_000, durationMs: 4_100,
        effect: { kind: "damage", damageType: "physical", flatDamage: 4, powerMultiplierBps: 1_925 } },
    ] });
    expect(rank1("guardian-ancient-sap")?.effects).toEqual([
      { kind: "heal", flatHealing: 80, powerMultiplierBps: 5_000 },
      { kind: "barrier", durationMs: 8_000, amount: 65 },
    ]);
  });
});

describe("localidades do Bosque de Eldoria", () => {
  test("nível mínimo, modo e monstros de cada localidade", () => {
    expect(eldoriaLocations.map(({ id, mode, minimumLevel }) => [id, mode, minimumLevel])).toEqual([
      ["eldoria-outskirts", "solo", 10], ["whispering-thicket", "solo", 14], ["mist-hollow", "solo", 17],
      ["hollow-oak-clearing", "solo", 20],
    ]);
    expect(eldoriaLocations.map((location) => location.encounters.map(({ monsterId }) => monsterId))).toEqual([
      ["forest-bear", "giant-spider", "veiled-weaver"],
      ["bandit-lurker", "wandering-wisp", "outlaw-captain"],
      ["wandering-wisp", "bone-warden", "grieving-banshee"],
      ["hollow-oak-guardian"],
    ]);
    expect(eldoriaOutskirts.id).toBe("eldoria-outskirts");
    expect(whisperingThicket.id).toBe("whispering-thicket");
    expect(mistHollow.id).toBe("mist-hollow");
  });

  test("pesos, XP e ouro do catálogo", () => {
    const table = (location: LocationDefinition) =>
      location.encounters.map(({ weight, experience, gold }) => [weight, experience, gold.min, gold.max]);
    expect(table(eldoriaOutskirts)).toEqual([[5_500, 24, 5, 9], [3_500, 29, 6, 10], [1_000, 62, 12, 20]]);
    expect(table(whisperingThicket)).toEqual([[6_000, 34, 7, 13], [3_000, 38, 8, 14], [1_000, 77, 17, 27]]);
    expect(table(mistHollow)).toEqual([[3_000, 38, 8, 14], [6_000, 43, 10, 16], [1_000, 91, 21, 33]]);
    expect(table(hollowOakClearing)).toEqual([[10_000, 90, 20, 34]]);
    for (const location of eldoriaLocations) {
      expect(location.encounters.reduce((sum, { weight }) => sum + weight, 0), location.id).toBe(10_000);
    }
  });

  test("nenhum nível mínimo é menor que o do monstro mais alto do encontro mais forte", () => {
    for (const location of eldoriaLocations) {
      const levels = location.encounters.map(({ monsterId }) => worldMonsters.find(({ id }) => id === monsterId)?.level ?? 0);
      expect(location.minimumLevel, location.id).toBeGreaterThanOrEqual(Math.min(...levels));
    }
    expect(hollowOakClearing.minimumLevel).toBe(worldMonsters.find(({ id }) => id === "hollow-oak-guardian")?.level);
  });

  test("tabelas de raridade somam 10.000 e não têm Lendário", () => {
    for (const weights of [worldCommonRarity, worldEliteRarity, worldBossRarity]) {
      expect(weights.reduce((sum, weight) => sum + weight, 0)).toBe(10_000);
      expect(weights[4]).toBe(0);
    }
    for (const location of eldoriaLocations) {
      for (const drop of encounterDrops(location)) {
        if (drop.kind === "equipment") {
          expect(drop.rarityWeights, `${location.id} ${drop.definitionId}`).toBeDefined();
          expect(drop.rarityWeights?.[4], `${location.id} ${drop.definitionId}`).toBe(0);
        }
      }
    }
    const rarityOf = (location: LocationDefinition, index: number) => {
      const drop = location.encounters[index]?.drops.find((entry) => entry.kind === "equipment");
      return drop?.kind === "equipment" ? drop.rarityWeights : undefined;
    };
    expect(rarityOf(eldoriaOutskirts, 0)).toEqual(worldCommonRarity);
    expect(rarityOf(eldoriaOutskirts, 2)).toEqual(worldEliteRarity);
    expect(rarityOf(hollowOakClearing, 0)).toEqual(worldBossRarity);
  });

  test("drops de materiais, poções e acessórios do catálogo", () => {
    const stackChance = (location: LocationDefinition, index: number, itemId: string) => {
      const drop = location.encounters[index]?.drops.find((entry) => entry.kind === "stack" && entry.itemId === itemId);
      return drop?.kind === "stack" ? [drop.chanceBps, drop.quantity] : undefined;
    };
    const equipmentChance = (location: LocationDefinition, index: number, id: string) =>
      location.encounters[index]?.drops.find((entry) => entry.kind === "equipment" && entry.definitionId === id)?.chanceBps;

    expect(stackChance(eldoriaOutskirts, 0, "bear-hide")).toEqual([3_000, 1]);
    expect(stackChance(eldoriaOutskirts, 1, "spider-silk")).toEqual([3_000, 1]);
    expect(stackChance(eldoriaOutskirts, 2, "spider-silk")).toEqual([8_000, 2]);
    expect(stackChance(eldoriaOutskirts, 2, potion)).toEqual([2_500, 1]);
    expect(stackChance(whisperingThicket, 0, "iron-ore")).toEqual([1_500, 2]);
    expect(stackChance(whisperingThicket, 1, "moonbloom")).toEqual([1_500, 1]);
    expect(stackChance(whisperingThicket, 2, "iron-ore")).toEqual([5_000, 3]);
    expect(stackChance(mistHollow, 1, "iron-ore")).toEqual([2_500, 2]);
    expect(stackChance(mistHollow, 2, "moonbloom")).toEqual([5_000, 3]);
    expect(equipmentChance(eldoriaOutskirts, 0, "thornwood-ring")).toBe(8);
    expect(equipmentChance(eldoriaOutskirts, 2, "bramble-necklace")).toBe(150);
    expect(equipmentChance(eldoriaOutskirts, 2, "thornwood-ring")).toBe(150);
    expect(equipmentChance(whisperingThicket, 0, "outlaw-signet")).toBe(6);
    expect(equipmentChance(whisperingThicket, 2, "outlaw-signet")).toBe(150);
    expect(equipmentChance(mistHollow, 0, "moonlit-pendant")).toBe(6);
    expect(equipmentChance(mistHollow, 2, "moonlit-pendant")).toBe(150);
    expect(equipmentChance(hollowOakClearing, 0, "heartwood-amulet")).toBe(60);
    expect(equipmentChance(hollowOakClearing, 0, "heartwood-ring")).toBe(60);
    expect(equipmentChance(eldoriaOutskirts, 0, "battle-helm")).toBe(2);
    expect(equipmentChance(eldoriaOutskirts, 2, "tuskbreaker-axe")).toBe(16);
    expect(equipmentChance(eldoriaOutskirts, 0, "iron-axe")).toBe(1);
    expect(equipmentChance(eldoriaOutskirts, 2, "iron-axe")).toBeUndefined();
    expect(equipmentChance(hollowOakClearing, 0, "wooden-shield")).toBe(9);
    expect(equipmentChance(hollowOakClearing, 0, "iron-axe")).toBeUndefined();
  });

  test("todo drop existe no catálogo de inventário atual", () => {
    const stacks = new Set(currentInventoryContent.stackIds);
    const equipment = new Set(currentInventoryContent.equipment.map(({ id }) => id));
    expect(currentInventoryContent.version).not.toBe("inventory-0.1.0-experimental.7");
    for (const location of eldoriaLocations) {
      for (const drop of encounterDrops(location)) {
        if (drop.kind === "stack") expect(stacks.has(drop.itemId), `${location.id}: ${drop.itemId}`).toBe(true);
        else expect(equipment.has(drop.definitionId), `${location.id}: ${drop.definitionId}`).toBe(true);
      }
    }
  });

  test("o chefe tem um único encontro de 180 s e o fragmento a 100%", () => {
    expect(hollowOakClearing.encounters).toHaveLength(1);
    const [boss] = hollowOakClearing.encounters;
    expect(boss?.maxDurationMs).toBe(180_000);
    expect(boss?.drops.find((drop) => drop.kind === "stack" && drop.itemId === "hollow-oak-fragment"))
      .toEqual({ kind: "stack", itemId: "hollow-oak-fragment", chanceBps: 10_000, quantity: 1 });
    expect(boss?.drops.find((drop) => drop.kind === "stack" && drop.itemId === potion)).toMatchObject({ chanceBps: 3_000 });
    for (const location of [eldoriaOutskirts, whisperingThicket, mistHollow]) {
      expect(location.encounters.some(({ maxDurationMs }) => maxDurationMs !== undefined), location.id).toBe(false);
    }
  });
});

describe("recusas da validação de mundo", () => {
  const validate = (world: WorldCatalog, locations: readonly LocationDefinition[] | typeof allLocations = allLocations) =>
    () => validateWorldCatalog(world, worldContent, locations);

  test("versão e identificadores", () => {
    expect(validate(mutate(worldCatalog, (d) => { (d as { version: string }).version = "Mundo 1"; }))).toThrow(/world.version/);
    expect(validate({ ...worldCatalog, contentVersion: "0.1.0-experimental.12" })).toThrow(/world.contentVersion/);
    expect(validate(mutate(worldCatalog, (d) => { (d.taxonomy[0] as { monsterId: string }).monsterId = "Wild Wolf"; })))
      .toThrow(/taxonomy\[0\].monsterId/);
    expect(validate(mutate(worldCatalog, (d) => { (d.taxonomy[0] as { family: string }).family = ""; }))).toThrow(/taxonomy\[0\].family/);
    expect(validate(mutate(worldCatalog, (d) => { (d.regions[0] as { id: string }).id = "Região 1"; }))).toThrow(/regions\[0\].id/);
  });

  test("monstro inexistente, categoria desconhecida e entrada repetida", () => {
    expect(validate(mutate(worldCatalog, (d) => { (d.taxonomy[0] as { monsterId: string }).monsterId = "ghost-knight"; })))
      .toThrow(/monstro ausente/);
    expect(validate(mutate(worldCatalog, (d) => { (d.taxonomy[0] as { category: string }).category = "miniboss"; })))
      .toThrow(/category/);
    expect(validate(mutate(worldCatalog, (d) => { (d.taxonomy[1] as { monsterId: string }).monsterId = "wild-wolf"; })))
      .toThrow(/monstro repetido/);
  });

  test("monstro usado sem entrada de taxonomia", () => {
    expect(validate({ ...worldCatalog, taxonomy: worldCatalog.taxonomy.filter(({ monsterId }) => monsterId !== "bone-warden") }))
      .toThrow(/sem entrada de taxonomia: bone-warden/);
    // Aliado da dungeon também conta como monstro usado.
    expect(validate({ ...worldCatalog, taxonomy: worldCatalog.taxonomy.filter(({ monsterId }) => monsterId !== "den-wolf") }))
      .toThrow(/den-wolf/);
    // Monstro de catálogo fora de qualquer localidade não exige entrada.
    expect(validate({
      ...worldCatalog,
      taxonomy: worldCatalog.taxonomy.filter(({ monsterId }) => monsterId !== "bone-warden"),
      regions: worldCatalog.regions.map((region) => ({ ...region, locationIds: region.locationIds.filter((id) => id !== "mist-hollow") })),
    }, allLocations.filter(({ id }) => id !== "mist-hollow"))).not.toThrow();
  });

  test("regiões repetidas, vazias, sobrepostas ou com localidade inexistente", () => {
    const [first, second] = worldCatalog.regions;
    if (first === undefined || second === undefined) throw new Error("Regiões ausentes.");
    expect(validate({ ...worldCatalog, regions: [first, { ...second, id: first.id }] })).toThrow(/região repetida/);
    expect(validate({ ...worldCatalog, regions: [first, { id: "empty", locationIds: [] }] })).toThrow(/lista vazia/);
    expect(validate({ ...worldCatalog, regions: [first, { ...second, locationIds: [...second.locationIds, "green-fields"] }] }))
      .toThrow(/mais de uma região/);
    expect(validate({ ...worldCatalog, regions: [first, { ...second, locationIds: [...second.locationIds, "ghost-keep"] }] }))
      .toThrow(/localidade ausente/);
    expect(validate({ ...worldCatalog, regions: [{ ...first, locationIds: ["green-fields", "green-fields"] }, second] }))
      .toThrow(/mais de uma região/);
    expect(validate(worldCatalog, [...allLocations, eldoriaOutskirts])).toThrow(/localidade repetida/);
  });

  test("categoria do chefe incoerente com o encontro único da localidade", () => {
    const asCategory = (monsterId: string, category: MonsterCategory): WorldCatalog => ({
      ...worldCatalog,
      taxonomy: worldCatalog.taxonomy.map((entry) => entry.monsterId === monsterId ? { ...entry, category } : entry),
    });
    // Chefe de dungeon e chefe de expedição que deixam de ser chefe.
    expect(validate(asCategory("ancient-tusk", "elite"))).toThrow(/chefe da dungeon/);
    // Monstro de categoria chefe em localidade com vários encontros.
    expect(validate(asCategory("bone-warden", "boss"))).toThrow(/único encontro/);
    expect(validate(asCategory("den-wolf", "boss"))).toThrow(/boss/);
    // A localidade do chefe com um segundo encontro.
    const twoEncounters: LocationDefinition = {
      ...hollowOakClearing,
      encounters: [hollowOakClearing.encounters[0], { ...eldoriaOutskirts.encounters[0], monsterId: "forest-bear" }],
    };
    expect(validate(worldCatalog, [greenFieldsGear, fangDenClassGear, eldoriaOutskirts, twoEncounters])).toThrow(/único encontro/);
    // O chefe de expedição não pode vir em trio.
    const trio: LocationDefinition = {
      ...hollowOakClearing, mode: "trio",
      encounters: [{ ...hollowOakClearing.encounters[0], allies: ["forest-bear", "forest-bear"] }],
    };
    expect(validate(worldCatalog, [greenFieldsGear, fangDenClassGear, eldoriaOutskirts, trio])).toThrow(/sozinho/);
  });

  test("a validação não altera as entradas", () => {
    const before = JSON.stringify([worldCatalog, allLocations]);
    validateWorldCatalog(worldCatalog, worldContent, allLocations);
    expect(JSON.stringify([worldCatalog, allLocations])).toBe(before);
    expect(Object.isFrozen(worldCatalog)).toBe(true);
  });
});

describe("execução das localidades novas", () => {
  const seed = "a".repeat(64);
  const cuts = [1, 90_000, 600_001, 800_000, horizonMs];
  const reserved = [{ itemId: potion, quantity: 8n }];
  const outskirts = definitionOf(eldoriaOutskirts);
  const hero = character("warrior", 10, { ...noPoints, vitality: 9 });

  function segmented(definition: PveActivityDefinition, seedValue: string) {
    let checkpoint: unknown = startPveActivity({ character: hero, seed: seedValue, reserved }, definition);
    let remaining = reserved[0]?.quantity ?? 0n;
    const batches = [];
    for (const cut of cuts) {
      const batch = advancePveActivity(JSON.parse(JSON.stringify(checkpoint)), definition,
        { untilMs: cut, closing: cut === horizonMs, reserved: [{ itemId: potion, quantity: remaining }] });
      remaining -= batch.consumed[0]?.quantity ?? 0n;
      batches.push(batch);
      checkpoint = batch.checkpoint;
    }
    return batches;
  }

  test("mesma semente, mesmo resultado; sementes diferentes divergem", () => {
    const first = segmented(outskirts, seed);
    const again = segmented(outskirts, seed);
    expect(again).toEqual(first);
    expect(segmented(outskirts, "b".repeat(64))).not.toEqual(first);
    const victories = first.reduce((sum, { totals }) => sum + totals.victories, 0);
    expect(victories).toBeGreaterThan(10);
  });

  test("execução contínua e segmentada produzem o mesmo resultado", () => {
    const start = startPveActivity({ character: hero, seed, reserved }, outskirts);
    const whole = advancePveActivity(start, outskirts, { untilMs: horizonMs, closing: true, reserved });
    const parts = segmented(outskirts, seed);
    expect(parts.at(-1)?.checkpoint).toEqual(whole.checkpoint);
    expect(parts.reduce((sum, { gold }) => sum + gold, 0n)).toBe(whole.gold);
    expect(parts.reduce((sum, { experience }) => sum + experience, 0n)).toBe(whole.experience);
    const total = (key: "victories" | "defeats" | "draws" | "interrupted") => parts.reduce((sum, { totals }) => sum + totals[key], 0);
    expect({ victories: total("victories"), defeats: total("defeats"), draws: total("draws"), interrupted: total("interrupted") })
      .toEqual(whole.totals);
    const loot = new Map<string, bigint>();
    for (const batch of parts) for (const { itemId, quantity } of batch.loot) loot.set(itemId, (loot.get(itemId) ?? 0n) + quantity);
    expect([...loot].sort()).toEqual(whole.loot.map(({ itemId, quantity }) => [itemId, quantity]).sort());
    expect(parts.flatMap(({ equipmentDrops }) => equipmentDrops)).toEqual(whole.equipmentDrops);
  });

  test("a atividade não altera a definição nem o checkpoint de entrada", () => {
    const frozen = definitionOf(structuredClone(eldoriaOutskirts));
    const deepFreeze = (value: object): void => {
      for (const child of Object.values(value)) if (typeof child === "object" && child !== null) deepFreeze(child);
      Object.freeze(value);
    };
    deepFreeze(frozen.location);
    const snapshot = JSON.stringify(frozen.location);
    const start = startPveActivity({ character: hero, seed, reserved }, frozen);
    const startSnapshot = JSON.stringify(start);
    advancePveActivity(start, frozen, { untilMs: 10 * 60_000, closing: false, reserved });
    expect(JSON.stringify(frozen.location)).toBe(snapshot);
    expect(JSON.stringify(start)).toBe(startSnapshot);
    expect(JSON.stringify(worldCatalog)).toBe(JSON.stringify(structuredClone(worldCatalog)));
  });
});

describe("chefe do Carvalho Oco", () => {
  const bossSeed = "e".repeat(64);
  // Nível 20 com os 38 pontos livres em vitalidade: o Paladino vence o chefe sem equipamento, mas devagar.
  const paladin = character("paladin", 20, { ...noPoints, vitality: 38 });
  const clearing = definitionOf(hollowOakClearing);

  function firstFight(definition: PveActivityDefinition, untilMs = 30 * 60_000) {
    const start = startPveActivity({ character: paladin, seed: bossSeed, reserved: [] }, definition);
    return advancePveActivity(start, definition, { untilMs, closing: false, reserved: [] });
  }

  test("o combate passa de 60 s, termina em vitória dentro de 180 s e derruba o fragmento", () => {
    const batch = firstFight(clearing);
    const record = batch.lastEncounter;
    expect(record?.input.maxDurationMs).toBe(180_000);
    expect(record?.durationMs).toBeGreaterThan(worldExpeditionRules.encounterMaxMs);
    expect(record?.durationMs).toBeLessThanOrEqual(180_000);
    expect(record?.outcome).toBe("victory");
    expect(batch.totals.victories).toBeGreaterThan(0);
    expect(batch.totals.draws).toBe(0);
    // Fragmento a 100%, uma unidade por vitória.
    const fragments = batch.loot.find(({ itemId }) => itemId === "hollow-oak-fragment")?.quantity;
    expect(fragments).toBe(BigInt(batch.totals.victories));
    expect(batch.experience).toBe(BigInt(batch.totals.victories) * 90n);
  });

  test("com o limite padrão de 60 s o mesmo combate esgotaria o tempo", () => {
    const [boss] = hollowOakClearing.encounters;
    if (boss === undefined) throw new Error("Chefe ausente.");
    const { maxDurationMs: _removed, ...withoutLimit } = boss;
    const defaultLimit = definitionOf({ ...hollowOakClearing, encounters: [withoutLimit] });
    const record = firstFight(defaultLimit).lastEncounter;
    expect(record?.input.maxDurationMs).toBe(worldExpeditionRules.encounterMaxMs);
    expect(record?.durationMs).toBe(worldExpeditionRules.encounterMaxMs);
    expect(record?.outcome).toBe("draw");
  });

  test("execução contínua e segmentada com cortes dentro do combate longo", () => {
    const start = startPveActivity({ character: paladin, seed: bossSeed, reserved: [] }, clearing);
    const whole = advancePveActivity(start, clearing, { untilMs: horizonMs, closing: true, reserved: [] });
    const searchMs = worldExpeditionRules.searchMs;
    let checkpoint: unknown = start;
    let gold = 0n;
    let experience = 0n;
    let victories = 0;
    let sawFightingAfterDefault = false;
    for (const cut of [1, searchMs + 59_000, searchMs + 61_000, searchMs + 100_000, 5 * 60_000, horizonMs]) {
      const batch = advancePveActivity(JSON.parse(JSON.stringify(checkpoint)), clearing,
        { untilMs: cut, closing: cut === horizonMs, reserved: [] });
      if (cut === searchMs + 61_000) sawFightingAfterDefault = batch.checkpoint.phase.kind === "fighting";
      checkpoint = batch.checkpoint;
      gold += batch.gold;
      experience += batch.experience;
      victories += batch.totals.victories;
    }
    expect(sawFightingAfterDefault).toBe(true);
    expect(checkpoint).toEqual(whole.checkpoint);
    expect(gold).toBe(whole.gold);
    expect(experience).toBe(whole.experience);
    expect(victories).toBe(whole.totals.victories);
    expect(victories).toBeGreaterThan(0);
  });
});
