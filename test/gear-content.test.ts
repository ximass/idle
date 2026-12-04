import { expect, test } from "vitest";
import {
  fangDenEntryRunner, fangDenGearRunner, fangDenNormalRunner, fangDenRecoveryRunner, fangDenRunResetRunner, greenFieldsGearRunner, greenFieldsSoloRunner,
} from "../apps/api/src/activities/pve-runner.js";
import {
  currentInventoryContent, dungeonInventoryContent, experimentalInventoryCatalogs, fangDen, gearInventoryContent, fangDenGear, greenFields,
  greenFieldsGear, mvpDungeonContent, mvpDungeonRunResetRules, mvpGearActivityRules, mvpGearArenaTraining, mvpGearContent, mvpGearDungeonActivityRules,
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
// Catálogo da M3.08; as versões seguintes têm testes próprios.
const catalog = gearInventoryContent.equipment;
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

test("expedição e dungeon avançam após a busca reduzida e preservam os executores anteriores", () => {
  const seed = "pve-pacing";
  const reserved = [] as const;
  const hero = character("warrior", 30, "iron-axe");
  const party = [
    { ...hero, position: "front" },
    { ...character("archer", 30, "hunter-bow"), position: "middle" },
    { ...character("rogue", 30, "steel-dagger"), position: "rear" },
  ] as const;
  const start = { seed, reserved };
  const cases = [
    { runner: greenFieldsSoloRunner, checkpoint: greenFieldsSoloRunner.start({ ...start, character: hero }),
      legacy: greenFieldsGearRunner, legacyCheckpoint: greenFieldsGearRunner.start({ ...start, character: hero }), searchMs: 4_000 },
    { runner: fangDenRunResetRunner, checkpoint: fangDenRunResetRunner.start({ ...start, party }),
      legacy: fangDenGearRunner, legacyCheckpoint: fangDenGearRunner.start({ ...start, party }), searchMs: 1_000 },
  ];
  for (const { runner, checkpoint, legacy, legacyCheckpoint, searchMs } of cases) {
    const { observe } = runner;
    const observeLegacy = legacy.observe;
    if (observe === undefined || observeLegacy === undefined) throw new Error("Executor sem projeção da cena.");
    expect(runner.id).not.toBe(legacy.id);
    expect(observeLegacy(legacyCheckpoint, searchMs + 1, reserved)).toMatchObject({
      phase: "searching", remainingMs: 4_999 - searchMs,
    });
    expect(observe(checkpoint, searchMs, reserved)).toMatchObject({ phase: "searching", remainingMs: 0 });
    expect(observe(checkpoint, searchMs + 1, reserved)).toMatchObject({
      phase: "combat", encounter: { encounterIndex: 0, startedAtMs: searchMs },
    });

    let end: number | undefined;
    for (let at = searchMs + 200; at <= 30_000; at += 200) {
      const scene = observe(checkpoint, at, reserved);
      if (scene.phase !== "combat" || !scene.encounter.completed) continue;
      expect(scene.encounter.encounterIndex).toBe(0);
      end = scene.encounter.startedAtMs + scene.encounter.durationMs;
      break;
    }
    if (end === undefined) throw new Error("O primeiro encontro não terminou.");
    expect(observe(checkpoint, end + 799, reserved)).toMatchObject({
      phase: "combat", encounter: { encounterIndex: 0, completed: true },
    });
    expect(observe(checkpoint, end + 800, reserved)).toMatchObject({
      phase: "searching", remainingMs: searchMs - 800,
    });
    expect(observe(checkpoint, end + searchMs + 1, reserved)).toMatchObject({
      phase: "combat", encounter: { encounterIndex: 1, startedAtMs: end + searchMs },
      ...(runner.mode === "trio" ? { stage: { index: 1, total: 4 } } : {}),
    });
  }
});

const dungeonParty = [
  { ...character("warrior", 6, soloReferenceBuilds.warrior.weaponId), position: "front" },
  { ...character("mage", 6, soloReferenceBuilds.mage.weaponId), position: "middle" },
  { ...character("cleric", 6, soloReferenceBuilds.cleric.weaponId), position: "rear" },
] as const;

test("o trio entra na dungeon com HP e MP máximos sem descansar ou gastar poções", () => {
  const party: [PvePartyCharacter, PvePartyCharacter, PvePartyCharacter] = [
    { ...dungeonParty[0], resources: { hp: 1, mp: 0 } },
    { ...dungeonParty[1], resources: { hp: 0, mp: 0 } },
    { ...dungeonParty[2], resources: { hp: 5, mp: 1 } },
  ];
  const reserved = [{ itemId: "minor-health-potion", quantity: 3n }];
  const seed = "fang-den-entry";
  const checkpoint = fangDenEntryRunner.start({ party, seed, reserved });
  const legacy = fangDenRunResetRunner.start({ party, seed, reserved });
  const { observe } = fangDenEntryRunner;
  const observeLegacy = fangDenRunResetRunner.observe;
  if (!observe || !observeLegacy) throw new Error("Dungeon sem projeção da cena.");
  expect(observeLegacy(legacy, 1, reserved).phase).toBe("recovering");
  expect(observe(checkpoint, 1, reserved)).toMatchObject({ phase: "searching", remainingMs: 999 });
  const first = observe(checkpoint, 1_001, reserved);
  expect(first).toMatchObject({ phase: "combat", encounter: { encounterIndex: 0, startedAtMs: 1_000 } });
  if (first.phase !== "combat") throw new Error("Primeira onda ausente.");
  const players = first.encounter.combatants.filter(({ side }) => side === "player");
  expect(players.map(({ id }) => id)).toEqual(party.map(({ id }) => id));
  for (const { hp, maxHp, mp, maxMp } of players) expect({ hp, mp }).toEqual({ hp: maxHp, mp: maxMp });
  const batch = fangDenEntryRunner.advance({ checkpoint, seed, reserved, closing: false, fromMs: 0, toMs: 1_001 });
  expect(batch.consumed).toEqual([]);
  expect(party.map(({ resources }) => resources)).toEqual([{ hp: 1, mp: 0 }, { hp: 0, mp: 0 }, { hp: 5, mp: 1 }]);
});

test("a segunda onda mantém HP e MP do trio e só aplica a poção reservada", () => {
  const runner = fangDenRunResetRunner;
  const seed = "fang-den-rest";
  const reserved = [] as const;
  const input = { seed, reserved, party: dungeonParty };
  const checkpoint = runner.start(input);
  const legacy = fangDenNormalRunner.start(input);
  const { observe } = runner;
  const observeLegacy = fangDenNormalRunner.observe;
  if (observe === undefined || observeLegacy === undefined) throw new Error("Dungeon sem projeção da cena.");

  const batchOptions = { seed, reserved, closing: false };
  const first = runner.advance({ ...batchOptions, checkpoint, fromMs: 0, toMs: 9_000 });
  const encounter = first.lastEncounter;
  expect(encounter).toMatchObject({ encounterIndex: 0, outcome: "victory", stageIndex: 0 });
  if (!encounter) throw new Error("Primeiro encontro ausente.");
  const endedAt = encounter.startedAtMs + encounter.durationMs;
  const observedAt = endedAt + 800;
  const oldRest = observeLegacy(legacy, observedAt, reserved);
  expect(oldRest).toMatchObject({ phase: "recovering", remainingMs: 29_873, stage: { index: 1 } });
  expect(observe(checkpoint, observedAt, reserved)).toMatchObject({ phase: "searching", remainingMs: 200, stage: { index: 1, total: 4 } });

  const nextStartedAt = endedAt + 1_000;
  const toMs = nextStartedAt + 1;
  const resumed = runner.advance({ ...batchOptions, checkpoint: first.checkpoint, fromMs: 9_000, toMs });
  const whole = runner.advance({ ...batchOptions, checkpoint, fromMs: 0, toMs });
  expect(resumed.checkpoint).toEqual(whole.checkpoint);
  expect(first.gold + resumed.gold).toBe(whole.gold);
  const next = observe(checkpoint, toMs, reserved);
  expect(next).toMatchObject({
    phase: "combat", encounter: { encounterIndex: 1, startedAtMs: nextStartedAt }, stage: { index: 1 },
  });
  expect(observeLegacy(legacy, toMs, reserved).phase).toBe("recovering");
  if (next.phase !== "combat") throw new Error("Segunda onda ausente.");
  const players = next.encounter.combatants.filter(({ side }) => side === "player");
  expect(players.map(({ id, hp, mp }) => ({ characterId: id, resources: { hp, mp } })))
    .toEqual(first.members.map(({ characterId, resources }) => ({ characterId, resources })));

  const supply = [{ itemId: "minor-health-potion", quantity: 1n }];
  const supplied = runner.start({ ...input, reserved: supply });
  const provisioned = runner.advance({ ...batchOptions, checkpoint: supplied, fromMs: 0, toMs, reserved: supply });
  expect(provisioned.consumed).toEqual(supply);
  expect(provisioned.members.map(({ resources }) => resources)).toEqual(
    players.map(({ hp, maxHp, mp }) => ({ hp: hp * 2 < maxHp ? hp + Math.floor(maxHp * 0.4) : hp, mp })),
  );
});

test("um nocaute na vitória atravessa a próxima onda e a recuperação começa se a run falhar", () => {
  const seed = "fang-den-rest";
  const reserved = [] as const;
  const checkpoint = fangDenRecoveryRunner.start({ seed, reserved, party: dungeonParty });
  const options = { checkpoint, seed, reserved, closing: false, fromMs: 0 };
  const second = fangDenRecoveryRunner.advance({ ...options, toMs: 24_000 });
  expect(second.lastEncounter).toMatchObject({ stageIndex: 1, outcome: "victory" });
  expect(second.members[0]?.resources.hp).toBe(0);

  const { observe } = fangDenRecoveryRunner;
  if (observe === undefined || !second.lastEncounter) throw new Error("Segunda onda ausente.");
  const { startedAtMs, durationMs } = second.lastEncounter;
  const third = observe(checkpoint, startedAtMs + durationMs + 1_001, reserved);
  expect(third).toMatchObject({ phase: "combat", stage: { index: 2 }, encounter: { combatants: expect.arrayContaining([
    expect.objectContaining({ id: dungeonParty[0].id, side: "player", hp: 0 }),
  ]) } });
  const defeat = fangDenRecoveryRunner.advance({ ...options, toMs: 39_000 });
  expect(defeat.lastEncounter).toMatchObject({ stageIndex: 2, outcome: "defeat" });
  expect(defeat.checkpoint).toMatchObject({ stageIndex: 0, phase: { kind: "party-recovering" } });
});

test.each(["victory", "defeat"] as const)("o fim da run (%s) restaura todo o trio imediatamente", (outcome) => {
  const seed = "fang-den-rest";
  const reserved = [] as const;
  const party = outcome === "defeat" ? dungeonParty : [
    { ...character("warrior", 30, soloReferenceBuilds.warrior.weaponId), position: "front" },
    { ...character("mage", 30, soloReferenceBuilds.mage.weaponId), position: "middle" },
    { ...character("cleric", 30, soloReferenceBuilds.cleric.weaponId), position: "rear" },
  ] as const;
  const definition = { ...dungeon, rules: mvpDungeonRunResetRules };
  const start = startPveParty({ party, seed, reserved }, definition);
  const full = start.members.map(({ resources }) => resources);
  let checkpoint = start;
  let finishedRuns = 0;
  for (let untilMs = 1_000; untilMs <= 180_000; untilMs += 1_000) {
    const batch = advancePveParty(checkpoint, definition, { untilMs, closing: false, reserved });
    checkpoint = batch.checkpoint;
    const { lastEncounter } = batch;
    if (lastEncounter === null || checkpoint.stageIndex !== 0) continue;
    expect(lastEncounter.outcome).toBe(outcome);
    expect(batch.members.map(({ resources }) => resources)).toEqual(full);
    expect(checkpoint.members.map(({ resources }) => resources)).toEqual(full);
    expect(batch.consumed).toEqual([]);
    finishedRuns += 1;
    if (batch.endedAtMs !== null) {
      expect(batch.endReason).toBe("defeat-limit");
      expect(checkpoint.phase.kind).toBe("ended");
      break;
    }
    expect(checkpoint.phase.kind).toBe("searching");
    if (outcome === "victory") {
      expect(batch.clears).toBe(1);
      const previous = fangDenRecoveryRunner.start({ party, seed, reserved });
      const legacy = fangDenRecoveryRunner.advance({ checkpoint: previous, seed, reserved, closing: false, fromMs: 0, toMs: untilMs });
      expect(legacy.members.map(({ resources }) => resources)).not.toEqual(full);
      break;
    }
  }
  expect(finishedRuns).toBe(outcome === "victory" ? 1 : 3);
});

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
  // As versões seguintes só acrescentam empilháveis (as profissões da M4.01 somam 12 matérias-primas e refinos).
  expect(currentInventoryContent.stackIds.slice(0, dungeonInventoryContent.stackIds.length)).toEqual(dungeonInventoryContent.stackIds);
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
  for (const { id } of currentInventoryContent.equipment) expect(itemPresentation(id), id).toMatchObject({ kind: "equipment" });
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
