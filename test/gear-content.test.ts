import { expect, test } from "vitest";
import {
  currentInventoryContent, dungeonInventoryContent, experimentalInventoryCatalogs, fangDen, fangDenGear, greenFields,
  greenFieldsGear, mvpDungeonContent, mvpGearActivityRules, mvpGearArenaTraining, mvpGearContent, mvpGearDungeonActivityRules,
  mvpGearRules, soloReferenceBuilds, starterWeapons,
} from "../packages/game-content/src/index.js";
import {
  advancePveActivity, advancePveParty, equipmentModifiers, experienceForLevel, type PveActivityDefinition, skillAcceptsWeapon,
  startPveActivity, validateRarityBonuses,
  startPveParty, validateCombatBuild, validateCombatContent, validatePveActivityDefinition, validatePvpMatchDefinition,
} from "../packages/game-engine/src/index.js";
import {
  type ActivityDrop, type ClassId, type CombatContent, type CombatPosition, classIds, type PveActivityCharacter,
  type PvePartyCharacter, type RarityWeights, type SkillDefinition,
} from "../packages/game-types/src/index.js";

const solo: PveActivityDefinition = {
  location: greenFieldsGear, rules: mvpGearActivityRules, combatRules: mvpGearRules, content: mvpGearContent,
};
const dungeon: PveActivityDefinition = {
  location: fangDenGear, rules: mvpGearDungeonActivityRules, combatRules: mvpGearRules, content: mvpGearContent,
};
const catalog = currentInventoryContent.equipment;
const armorSlots = ["head", "chest", "legs", "feet"] as const;

function equipmentDrops(drops: readonly ActivityDrop[]): string[] {
  return drops.flatMap((drop) => (drop.kind === "equipment" ? [drop.definitionId] : []));
}

function character(classId: ClassId, level: number, weaponId: string): PveActivityCharacter {
  const { actions } = soloReferenceBuilds[classId];
  return {
    id: classId, classId, level, weaponId, experience: experienceForLevel(level, solo.rules.experienceCurve),
    allocated: { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 }, modifiers: [], resources: null,
    skillLoadout: { actions: actions.map((action) => ({ ...action, rank: 1 })), passives: [] },
  };
}

test("o conteúdo do patamar inicial valida as armas, as localidades e a arena", () => {
  expect(() => validateCombatContent(mvpGearContent, mvpGearRules)).not.toThrow();
  expect(() => validatePveActivityDefinition(solo)).not.toThrow();
  expect(() => validatePveActivityDefinition(dungeon)).not.toThrow();
  expect(() => validatePvpMatchDefinition(mvpGearArenaTraining)).not.toThrow();
  expect(mvpGearRules.versions.contentVersion).toBe(mvpGearContent.contentVersion);
  expect(new Set([mvpGearActivityRules.version, mvpGearDungeonActivityRules.version, mvpGearArenaTraining.rules.version]).size).toBe(3);
});

test("cada classe começa com uma arma de nível 1 cujo perfil é o ataque básico de referência", () => {
  for (const classId of classIds) {
    const definition = catalog.find(({ id }) => id === starterWeapons[classId]);
    expect(definition).toMatchObject({ slot: "main-hand", minimumLevel: 1, weaponId: soloReferenceBuilds[classId].weaponId });
    expect(definition?.classes).toContain(classId);
  }
  expect(new Set(Object.values(starterWeapons)).size).toBe(classIds.length);
});

test("o catálogo atual preserva as definições anteriores e cada arma tem perfil de combate", () => {
  expect(experimentalInventoryCatalogs.at(-1)).toBe(currentInventoryContent);
  expect(new Set(experimentalInventoryCatalogs.map(({ version }) => version)).size).toBe(experimentalInventoryCatalogs.length);
  for (const previous of dungeonInventoryContent.equipment) {
    expect(catalog.find(({ id }) => id === previous.id)).toEqual(previous);
  }
  expect(currentInventoryContent.stackIds).toEqual(dungeonInventoryContent.stackIds);
  expect(new Set(catalog.map(({ id }) => id)).size).toBe(catalog.length);
  expect(catalog.length - dungeonInventoryContent.equipment.length).toBe(28);
  for (const item of catalog) {
    expect(item.weaponId !== undefined).toBe(item.slot === "main-hand");
    if (item.weaponId !== undefined) expect(mvpGearContent.weapons.map(({ id }) => id)).toContain(item.weaponId);
    expect(item.classes.length).toBeGreaterThan(0);
  }
});

test("cada classe tem armadura em todos os slots, segunda arma e joias até o nível 6", () => {
  for (const classId of classIds) {
    const usable = catalog.filter((item) => item.classes.includes(classId) && item.minimumLevel <= 6);
    for (const slot of [...armorSlots, "neck", "ring"] as const) {
      expect(usable.some((item) => item.slot === slot), `${classId} ${slot}`).toBe(true);
    }
    expect(usable.filter((item) => item.slot === "main-hand").length, classId).toBeGreaterThanOrEqual(2);
  }
});

test("habilidades das armas iniciais passam a restringir pela família, e cada arma de personagem tem família", () => {
  for (const skill of mvpGearContent.skills) {
    const original = mvpDungeonContent.skills.find(({ id }) => id === skill.id);
    expect(skill.allowedWeaponIds, skill.id).toBeUndefined();
    expect(skill.allowedWeaponFamilies !== undefined, skill.id).toBe(original?.allowedWeaponIds !== undefined);
  }
  const families = (skillId: string) => mvpGearContent.skills.find(({ id }) => id === skillId)?.allowedWeaponFamilies;
  expect(families("precise-shot")).toEqual(["bow"]);
  expect(families("sneak-attack")).toEqual(["dagger"]);
  expect(families("fireball")).toEqual(["staff"]);
  for (const item of catalog.filter(({ weaponId }) => weaponId !== undefined)) {
    expect(mvpGearContent.weapons.find(({ id }) => id === item.weaponId)?.family, item.id).toBeDefined();
  }
  const weapon = (id: string) => {
    const found = mvpGearContent.weapons.find((entry) => entry.id === id);
    if (found === undefined) throw new Error(`Arma ausente: ${id}`);
    return found;
  };
  const preciseShot = { allowedWeaponFamilies: ["bow"] } as const;
  expect(skillAcceptsWeapon(preciseShot, weapon("hunter-bow"))).toBe(true);
  expect(skillAcceptsWeapon(preciseShot, weapon("steel-dagger"))).toBe(false);
  expect(skillAcceptsWeapon(preciseShot, weapon("wolf-bite"))).toBe(false);
  expect(skillAcceptsWeapon({}, weapon("wolf-bite"))).toBe(true);
});

test("a validação rejeita famílias inválidas e builds com arma de outra família", () => {
  const fireball = mvpGearContent.skills.find(({ id }) => id === "fireball");
  if (fireball === undefined || fireball.kind === "passive") throw new Error("Bola de Fogo ausente.");
  const withSkill = (skill: SkillDefinition): CombatContent =>
    ({ ...mvpGearContent, skills: mvpGearContent.skills.map((entry) => (entry.id === skill.id ? skill : entry)) });
  expect(() => validateCombatContent(withSkill({ ...fireball, allowedWeaponIds: ["runed-staff"] }), mvpGearRules))
    .toThrow(/arma e por família/);
  expect(() => validateCombatContent(withSkill({ ...fireball, allowedWeaponFamilies: [] }), mvpGearRules)).toThrow(/famílias vazia/);
  const noStaff: CombatContent = { ...mvpGearContent, weapons: mvpGearContent.weapons.filter(({ family }) => family !== "staff") };
  expect(() => validateCombatContent(noStaff, mvpGearRules)).toThrow(/família sem arma/);
  const build = (weaponId: string) => ({
    weaponId, actions: [{ skillId: "fireball", rank: 1, condition: { kind: "always" } } as const], passives: [],
  });
  expect(() => validateCombatBuild(build("runed-staff"), mvpGearContent, 6, "mage")).not.toThrow();
  expect(() => validateCombatBuild(build("iron-mace"), mvpGearContent, 6, "mage")).toThrow(/arma incompatível/);
});

test("não há armas de duas mãos: cada classe tem uma mão secundária", () => {
  const offHand = (classId: ClassId) => catalog.filter((item) => item.slot === "off-hand" && item.classes.includes(classId)).map(({ id }) => id);
  expect(offHand("warrior")).toEqual(["wooden-shield"]);
  expect(offHand("paladin")).toEqual(["wooden-shield"]);
  expect(offHand("archer")).toEqual(["leather-quiver"]);
  expect(offHand("mage")).toEqual(["enchanted-grimoire"]);
  expect(offHand("cleric")).toEqual(["enchanted-grimoire"]);
  expect(offHand("rogue")).toEqual(["poison-pouch"]);
});

test("os drops novos existem no catálogo e as versões históricas não mudam", () => {
  const gearDrops = [
    ...greenFieldsGear.encounters.flatMap(({ drops }) => equipmentDrops(drops)),
    ...[...fangDenGear.stages, fangDenGear.boss].flatMap(({ drops }) => equipmentDrops(drops)),
  ];
  for (const id of gearDrops) expect(catalog.map((item) => item.id)).toContain(id);
  const tierTwo = catalog.filter(({ weaponId, minimumLevel }) => weaponId !== undefined && minimumLevel === 6).map(({ id }) => id);
  expect(equipmentDrops(fangDenGear.boss.drops))
    .toEqual(expect.arrayContaining([...tierTwo, "wooden-shield", "leather-quiver", "enchanted-grimoire", "poison-pouch", "silver-ring"]));
  expect(equipmentDrops(greenFieldsGear.encounters[1]?.drops ?? [])).toEqual(expect.arrayContaining(["training-boots", "copper-ring"]));

  expect(greenFields.encounters.flatMap(({ drops }) => equipmentDrops(drops))).toEqual(["training-boots"]);
  expect(equipmentDrops(fangDen.boss.drops)).toEqual(["fang-amulet", "ancient-tusk-helm"]);
  expect(mvpDungeonContent.contentVersion).toBe("0.1.0-experimental.10");
  expect(mvpDungeonContent.weapons.map(({ id }) => id)).not.toContain("hunter-bow");
});

test("as armas de patamar 2 funcionam com as builds de referência em expedição e dungeon", () => {
  const solos: readonly [ClassId, string][] = [
    ["warrior", "iron-axe"], ["archer", "hunter-bow"], ["mage", "runed-staff"],
    ["rogue", "steel-dagger"], ["cleric", "iron-mace"], ["paladin", "iron-longsword"],
  ];
  for (const [classId, weaponId] of solos) {
    const start = startPveActivity({ character: character(classId, 6, weaponId), seed: `gear-${classId}`, reserved: [] }, solo);
    const batch = advancePveActivity(start, solo, { untilMs: 600_000, closing: false, reserved: [] });
    expect(batch.totals.victories, classId).toBeGreaterThan(0);
  }

  const member = (classId: ClassId, position: CombatPosition, weaponId: string): PvePartyCharacter =>
    ({ ...character(classId, 8, weaponId), position });
  const party = [member("paladin", "front", "iron-mace"), member("archer", "middle", "hunter-bow"), member("rogue", "rear", "steel-dagger")] as const;
  const start = startPveParty({ party, seed: "gear-dungeon", reserved: [] }, dungeon);
  const batch = advancePveParty(start, dungeon, { untilMs: 3_600_000, closing: false, reserved: [] });
  expect(batch.totals.victories).toBeGreaterThan(0);
});

test("a interface tem nome e ícone próprios para cada equipamento do catálogo", async () => {
  // Caminho dinâmico: o typecheck da raiz não segue os imports sem extensão do app web.
  const labelsModule = "../apps/web/src/content/labels.ts";
  const labels: unknown = await import(labelsModule);
  if (typeof labels !== "object" || labels === null || !("itemPresentation" in labels) || typeof labels.itemPresentation !== "function") {
    throw new Error("Rótulos da interface indisponíveis.");
  }
  const { itemPresentation } = labels;
  for (const { id } of catalog) expect(itemPresentation(id), id).toMatchObject({ kind: "equipment" });
});

test("drops do patamar inicial sorteiam raridade por fonte e os atributos crescem 15% por nível", () => {
  const weights = (drops: readonly ActivityDrop[]) =>
    drops.flatMap((drop) => (drop.kind === "equipment" ? [drop.rarityWeights] : []));
  const expedition = greenFieldsGear.encounters.flatMap(({ drops }) => weights(drops));
  const boss = weights(fangDenGear.boss.drops);
  expect(expedition.filter((entry) => entry !== undefined)).toHaveLength(expedition.length - 1); // botas de treino mantêm o drop histórico
  expect(new Set(expedition.filter((entry) => entry !== undefined).map((entry) => entry.join()))).toEqual(new Set(["8500,1300,200,0,0"]));
  expect(boss.filter((entry) => entry !== undefined).every((entry) => entry.join() === "6000,2800,1000,200,0")).toBe(true);
  expect(greenFields.encounters.flatMap(({ drops }) => weights(drops))).toEqual([undefined]);

  const bonuses = currentInventoryContent.rarityBonusBps;
  expect(() => validateRarityBonuses(bonuses ?? { common: -1, uncommon: 0, rare: 0, epic: 0, legendary: 0 })).not.toThrow();
  const axe = catalog.find(({ id }) => id === "iron-axe");
  expect(equipmentModifiers(axe?.modifiers ?? [], "common", bonuses)).toEqual(axe?.modifiers);
  expect(equipmentModifiers(axe?.modifiers ?? [], "rare", bonuses)).toEqual([
    { kind: "flat", stat: "physicalAttack", amount: 3 }, { kind: "flat", stat: "criticalChanceBps", amount: 130 },
  ]);
  expect(equipmentModifiers([{ kind: "flat", stat: "maxHp", amount: 30 }], "epic", bonuses)).toEqual([{ kind: "flat", stat: "maxHp", amount: 43 }]);
  expect(equipmentModifiers([{ kind: "relative", stat: "maxHp", bonusBps: 1_000 }], "legendary", bonuses))
    .toEqual([{ kind: "relative", stat: "maxHp", bonusBps: 1_600 }]);
  expect(equipmentModifiers([{ kind: "flat", stat: "maxHp", amount: -10 }], "rare", bonuses)).toEqual([{ kind: "flat", stat: "maxHp", amount: -13 }]);
  expect(equipmentModifiers([{ kind: "flat", stat: "maxHp", amount: 30 }], "legendary", undefined)).toEqual([{ kind: "flat", stat: "maxHp", amount: 30 }]);
  expect(() => validateRarityBonuses({ common: 0, uncommon: 1_500, rare: 1_000, epic: 4_500, legendary: 6_000 })).toThrow();
  for (const item of catalog.filter(({ weaponId, minimumLevel }) => weaponId !== undefined && minimumLevel === 6)) {
    expect(item.modifiers?.length, item.id).toBeGreaterThan(0);
  }
});

test("a raridade é sorteada de forma determinística e a versão sem pesos não consome sorteios extras", () => {
  const always = (rarityWeights?: RarityWeights): ActivityDrop => ({
    kind: "equipment", definitionId: "copper-ring", chanceBps: 10_000, ...(rarityWeights === undefined ? {} : { rarityWeights }),
  });
  const withDrop = (drop: ActivityDrop): PveActivityDefinition => ({
    ...solo,
    location: { ...greenFieldsGear, encounters: [{ ...greenFieldsGear.encounters[0], drops: [drop] }] },
  });
  const run = (definition: PveActivityDefinition, seed: string) => {
    const start = startPveActivity({ character: character("warrior", 6, "iron-axe"), seed, reserved: [] }, definition);
    return advancePveActivity(start, definition, { untilMs: 3_600_000, closing: false, reserved: [] });
  };
  const plain = run(withDrop(always()), "rarity-a");
  expect(plain.equipmentDrops.every(({ rarity }) => rarity === "common")).toBe(true);
  expect(plain.equipmentDrops.map(({ definitionId }) => definitionId)).toEqual(plain.equipmentGrants);

  const mixed = withDrop(always([2_500, 2_500, 2_500, 2_500, 0]));
  const first = run(mixed, "rarity-a");
  expect(run(mixed, "rarity-a")).toEqual(first);
  const counts = new Map<string, number>();
  for (const { rarity } of first.equipmentDrops) counts.set(rarity, (counts.get(rarity) ?? 0) + 1);
  expect([...counts.keys()].toSorted()).toEqual(["common", "epic", "rare", "uncommon"]);
  expect(counts.get("legendary")).toBeUndefined();
  expect(() => validatePveActivityDefinition(withDrop(always([5_000, 5_000, 1, 0, 0])))).toThrow(/soma diferente/);
});
