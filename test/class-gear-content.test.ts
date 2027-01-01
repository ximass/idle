import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { fangDenClassGearRunner, greenFieldsClassGearRunner } from "../apps/api/src/activities/pve-runner.js";
import {
  arenaReferenceMember, classArmorIds, classGearArenaTraining, classGearContent, classGearDungeonRules, classGearExpeditionRules,
  classGearInventoryContent, classGearProfessionsContent, classGearRules, classWeaponIds, currentInventoryContent, eligibleEquipmentClasses,
  type EquipmentDefinition, experimentalInventoryCatalogs, fangDenClassGear, fangDenGear, gearInventoryContent, greenFieldsGear,
  mvpGearContent, professionsContent, professionsInventoryContent, sharedEquipmentClasses, soloReferenceBuilds,
} from "../packages/game-content/src/index.js";
import {
  advancePveActivity, advancePveParty, createPvpTrioInput, equipmentModifiers, experienceForLevel, type PveActivityDefinition,
  simulatePvpMatch, skillAcceptsWeapon, startPveActivity, startPveParty, validateCombatBuild, validateCombatContent,
  validateProfessionContent, validatePveActivityDefinition, validatePvpMatchDefinition,
} from "../packages/game-engine/src/index.js";
import {
  type ActivityDrop, type ClassId, type CombatPosition, classIds, type PveActivityCharacter, type PvePartyCharacter, type StatModifier,
  type WeaponFamily,
} from "../packages/game-types/src/index.js";

const solo: PveActivityDefinition = {
  location: greenFieldsGear, rules: classGearExpeditionRules, combatRules: classGearRules, content: classGearContent,
};
const dungeon: PveActivityDefinition = {
  location: fangDenClassGear, rules: classGearDungeonRules, combatRules: classGearRules, content: classGearContent,
};
const catalog = classGearInventoryContent.equipment;

function item(id: string): EquipmentDefinition {
  const found = catalog.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`Item ausente: ${id}`);
  return found;
}

function weapon(id: string) {
  const found = classGearContent.weapons.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`Arma ausente: ${id}`);
  return found;
}

function equipmentDrops(drops: readonly ActivityDrop[]): string[] {
  return drops.flatMap((drop) => (drop.kind === "equipment" ? [drop.definitionId] : []));
}

/** Arma, cabeça e peito exclusivos de cada classe; o Clérigo compartilha com o Mago (D-311). */
const kits: Readonly<Record<ClassId, { head: string; chest: string; weapon: string; family: WeaponFamily }>> = {
  warrior: { head: "battle-helm", chest: "battle-cuirass", weapon: "tuskbreaker-axe", family: "axe" },
  paladin: { head: "consecrated-helm", chest: "consecrated-mail", weapon: "oathkeeper-mace", family: "mace" },
  archer: { head: "scout-hood", chest: "scout-jerkin", weapon: "oakheart-longbow", family: "bow" },
  rogue: { head: "shadow-mask", chest: "shadow-vest", weapon: "fang-stiletto", family: "dagger" },
  mage: { head: "arcane-hat", chest: "arcane-robe", weapon: "emberheart-staff", family: "staff" },
  cleric: { head: "devout-mitre", chest: "devout-vestments", weapon: "pilgrim-staff", family: "staff" },
};

function character(classId: ClassId, level: number, weaponId: string, modifiers: readonly StatModifier[] = []): PveActivityCharacter {
  const { actions } = soloReferenceBuilds[classId];
  return {
    id: classId, classId, level, weaponId, experience: experienceForLevel(level, solo.rules.experienceCurve),
    allocated: { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 }, modifiers, resources: null,
    skillLoadout: { actions: actions.map((action) => ({ ...action, rank: 1 })), passives: [] },
  };
}

describe("conteúdo de combate e atividades", () => {
  test("valida as armas novas, as atividades, a arena e as receitas com versões novas", () => {
    expect(() => validateCombatContent(classGearContent, classGearRules)).not.toThrow();
    expect(() => validatePveActivityDefinition(solo)).not.toThrow();
    expect(() => validatePveActivityDefinition(dungeon)).not.toThrow();
    expect(() => validatePvpMatchDefinition(classGearArenaTraining)).not.toThrow();
    expect(() => validateProfessionContent(classGearProfessionsContent, classGearInventoryContent)).not.toThrow();
    expect(classGearRules.versions.contentVersion).toBe("0.1.0-experimental.12");
    expect(classGearContent.contentVersion).toBe(classGearRules.versions.contentVersion);
    expect([classGearExpeditionRules.version, classGearDungeonRules.version, classGearArenaTraining.rules.version])
      .toEqual(["pve-activity-0.1.0-experimental.10", "pve-dungeon-0.1.0-experimental.7", "pvp-training-0.1.0-experimental.3"]);
    expect(greenFieldsClassGearRunner.id).toBe("pve-solo:green-fields:pve-activity-0.1.0-experimental.10");
    expect(fangDenClassGearRunner.id).toBe("pve-dungeon:fang-den:pve-dungeon-0.1.0-experimental.7");
  });

  test("o Machado de ferro fica mais rápido só no conteúdo novo", () => {
    expect(classGearContent.weapons.find(({ id }) => id === "iron-axe")?.baseAttackIntervalMs).toBe(2_000);
    expect(mvpGearContent.weapons.find(({ id }) => id === "iron-axe")?.baseAttackIntervalMs).toBe(2_500);
    const others = (weapons: typeof mvpGearContent.weapons) => weapons.filter(({ id }) => id !== "iron-axe" && !classWeaponIds.includes(id));
    expect(others(classGearContent.weapons)).toEqual(others(mvpGearContent.weapons));
    expect(classGearContent.skills).toEqual(mvpGearContent.skills);
  });

  test("cada arma de classe tem perfil, família e atende às habilidades da família", () => {
    for (const [classId, kit] of Object.entries(kits) as [ClassId, (typeof kits)[ClassId]][]) {
      expect(weapon(kit.weapon).family, kit.weapon).toBe(kit.family);
      expect(item(kit.weapon)).toMatchObject({ slot: "main-hand", minimumLevel: 10, weaponId: kit.weapon });
      expect(item(kit.weapon).classes, kit.weapon).toContain(classId);
      const build = { ...character(classId, 10, kit.weapon).skillLoadout, weaponId: kit.weapon };
      expect(() => validateCombatBuild(build as never, classGearContent, 10, classId), classId).not.toThrow();
    }
    const fireball = classGearContent.skills.find(({ id }) => id === "fireball");
    if (fireball === undefined) throw new Error("Bola de Fogo ausente.");
    expect(skillAcceptsWeapon(fireball, weapon("pilgrim-staff"))).toBe(true);
    expect(skillAcceptsWeapon(fireball, weapon("oathkeeper-mace"))).toBe(false);
  });

  test("as builds de referência vencem com as armas de classe e com as armaduras de classe", () => {
    for (const [classId, kit] of Object.entries(kits) as [ClassId, (typeof kits)[ClassId]][]) {
      const start = startPveActivity({ character: character(classId, 10, kit.weapon), seed: `class-gear-${classId}`, reserved: [] }, solo);
      const batch = advancePveActivity(start, solo, { untilMs: 600_000, closing: false, reserved: [] });
      expect(batch.totals.victories, classId).toBeGreaterThan(0);
    }
    const armored = (classId: ClassId, position: CombatPosition): PvePartyCharacter => {
      const { head, chest } = kits[classId];
      const modifiers = [...(item(head).modifiers ?? []), ...(item(chest).modifiers ?? [])];
      return { ...character(classId, 8, soloReferenceBuilds[classId].weaponId, modifiers), position };
    };
    const party = [armored("warrior", "front"), armored("mage", "middle"), armored("cleric", "rear")] as const;
    const batch = advancePveParty(startPveParty({ party, seed: "class-gear-dungeon", reserved: [] }, dungeon), dungeon, {
      untilMs: 3_600_000, closing: false, reserved: [],
    });
    expect(batch.totals.victories).toBeGreaterThan(0);
  });

  test("a arena de treinamento aceita as armas de classe", () => {
    const member = (classId: ClassId, position: CombatPosition) =>
      ({ ...arenaReferenceMember(classId, 10, position), id: `player-${classId}`, weaponId: kits[classId].weapon });
    const input = createPvpTrioInput({
      attackers: [member("paladin", "front"), member("archer", "middle"), member("cleric", "rear")],
      defenders: [arenaReferenceMember("warrior", 10, "front"), arenaReferenceMember("rogue", 10, "middle"), arenaReferenceMember("mage", 10, "rear")],
      seed: "class-gear-arena",
    }, classGearArenaTraining);
    expect(simulatePvpMatch(input, classGearArenaTraining).status).toBe("completed");
  });
});

describe("catálogo inventory-0.1.0-experimental.6", () => {
  test("continua entre os catálogos (a M4.02 o substituiu como atual), preserva os IDs anteriores e acrescenta 18 itens", () => {
    expect(currentInventoryContent.version).toBe("inventory-0.1.0-experimental.8");
    expect(experimentalInventoryCatalogs).toContain(classGearInventoryContent);
    expect(experimentalInventoryCatalogs.at(-3)).toBe(classGearInventoryContent);
    expect(classGearInventoryContent.version).toBe("inventory-0.1.0-experimental.6");
    expect(classGearInventoryContent.stackIds).toEqual(professionsInventoryContent.stackIds);
    expect(classGearInventoryContent.rarityBonusBps).toEqual(professionsInventoryContent.rarityBonusBps);
    const previous = professionsInventoryContent.equipment.map(({ id }) => id);
    expect(catalog.slice(0, previous.length).map(({ id }) => id)).toEqual(previous);
    expect(catalog.slice(previous.length).map(({ id }) => id)).toEqual([...classArmorIds, ...classWeaponIds]);
    expect(catalog).toHaveLength(52);
    expect(new Set(catalog.map(({ id }) => id)).size).toBe(catalog.length);
  });

  test("cada classe recebe cabeça no nível 7, peito no nível 8 e arma no nível 10", () => {
    for (const [classId, kit] of Object.entries(kits) as [ClassId, (typeof kits)[ClassId]][]) {
      expect(item(kit.head), classId).toMatchObject({ slot: "head", minimumLevel: 7 });
      expect(item(kit.chest), classId).toMatchObject({ slot: "chest", minimumLevel: 8 });
      for (const id of [kit.head, kit.chest, kit.weapon]) {
        expect(item(id).classes, id).toEqual([classId]);
        expect(eligibleEquipmentClasses(item(id).classes), id).toContain(classId);
        // Atributos pequenos crescem com a raridade: o primeiro modificador sobe até Lendário.
        const [first] = item(id).modifiers ?? [];
        if (first === undefined) throw new Error(`${id} sem atributos.`);
        const legendary = equipmentModifiers([first], "legendary", classGearInventoryContent.rarityBonusBps, "nearest")[0];
        expect(legendary, id).not.toEqual(first);
      }
    }
  });

  test("as correções valem só para as instâncias novas", () => {
    const old = (id: string) => gearInventoryContent.equipment.find((entry) => entry.id === id);
    expect(item("silver-ring").modifiers).toEqual([
      { kind: "flat", stat: "maxHp", amount: 15 }, { kind: "flat", stat: "magicDefense", amount: 7 },
    ]);
    expect(old("silver-ring")?.modifiers?.map(({ stat }) => stat)).toEqual(["magicDefense", "maxMp"]);
    for (const id of ["iron-axe", "iron-longsword", "hunter-bow", "runed-staff", "steel-dagger", "iron-mace"]) {
      const [attack] = item(id).modifiers ?? [];
      expect(attack, id).toMatchObject({ kind: "flat", amount: 4 });
      expect(old(id)?.modifiers?.[0], id).not.toEqual(attack);
    }
    // As demais definições anteriores não mudam: D-311 vale na elegibilidade, não nas definições.
    const revised = new Set(["iron-axe", "iron-longsword", "hunter-bow", "runed-staff", "steel-dagger", "iron-mace", "silver-ring"]);
    for (const previous of professionsInventoryContent.equipment.filter(({ id }) => !revised.has(id))) {
      expect(item(previous.id), previous.id).toEqual(previous);
    }
  });
});

describe("D-311: Mago e Clérigo compartilham equipamentos", () => {
  test("o compartilhamento é simétrico e não altera as demais classes", () => {
    expect(sharedEquipmentClasses).toEqual([["mage", "cleric"]]);
    expect(eligibleEquipmentClasses(["mage"])).toEqual(["mage", "cleric"]);
    expect(eligibleEquipmentClasses(["cleric", "paladin"])).toEqual(["mage", "cleric", "paladin"]);
    expect(eligibleEquipmentClasses(["warrior", "paladin"])).toEqual(["warrior", "paladin"]);
    expect(eligibleEquipmentClasses([...classIds])).toEqual([...classIds]);
  });

  test("em todas as versões do catálogo, o Mago e o Clérigo podem usar os mesmos itens", () => {
    for (const { version, equipment } of experimentalInventoryCatalogs) {
      for (const entry of equipment) {
        const eligible = eligibleEquipmentClasses(entry.classes);
        expect(eligible.includes("mage"), `${version} ${entry.id}`).toBe(eligible.includes("cleric"));
      }
    }
    // As definições guardam as classes de autoria; a regra vale na elegibilidade.
    expect(item("emberheart-staff").classes).toEqual(["mage"]);
    expect(eligibleEquipmentClasses(item("runed-staff").classes)).toEqual(["mage", "cleric"]);
    expect(eligibleEquipmentClasses(item("iron-mace").classes)).toEqual(["mage", "cleric", "paladin"]);
  });
});

describe("raridade arredondada", () => {
  const bonuses = classGearInventoryContent.rarityBonusBps;
  const flat = (amount: number): StatModifier => ({ kind: "flat", stat: "physicalAttack", amount });

  test("a versão nova arredonda ao inteiro mais próximo, e as anteriores continuam truncando", () => {
    expect(classGearInventoryContent.rarityRounding).toBe("nearest");
    // Os catálogos anteriores ao .6 truncam; o .7 (M4.02) e o .8 (M4.06.d) mantêm o arredondamento do .6.
    for (const previous of experimentalInventoryCatalogs.slice(0, -3)) expect(previous.rarityRounding, previous.version).toBeUndefined();
    expect(experimentalInventoryCatalogs.at(-1)?.rarityRounding).toBe("nearest");
    const amounts = (amount: number, rounding?: "nearest") => (["common", "uncommon", "rare", "epic", "legendary"] as const)
      .map((rarity) => {
        const [scaled] = equipmentModifiers([flat(amount)], rarity, bonuses, rounding);
        return scaled?.kind === "flat" ? scaled.amount : Number.NaN;
      });
    expect(amounts(2)).toEqual([2, 2, 2, 2, 3]);
    expect(amounts(2, "nearest")).toEqual([2, 2, 3, 3, 3]);
    expect(amounts(4, "nearest")).toEqual([4, 5, 5, 6, 6]);
    expect(amounts(-3, "nearest")).toEqual([-3, -3, -4, -4, -5]);
    // Metade exata vai para longe de zero: 10 × 15% = 1,5.
    expect(amounts(10, "nearest")[1]).toBe(12);
    expect(amounts(-10, "nearest")[1]).toBe(-12);
    expect(equipmentModifiers([{ kind: "relative", stat: "maxHp", bonusBps: 250 }], "uncommon", bonuses, "nearest"))
      .toEqual([{ kind: "relative", stat: "maxHp", bonusBps: 288 }]);
  });
});

describe("fontes dos equipamentos de classe", () => {
  test("a terceira etapa troca as armaduras de patamar 1 pelas de classe e o chefe acrescenta armaduras e armas", () => {
    const [, , third] = fangDenClassGear.stages;
    const [, , previousThird] = fangDenGear.stages;
    const drops = equipmentDrops(third?.drops ?? []);
    expect(drops).toEqual([...classArmorIds]);
    expect(equipmentDrops(previousThird?.drops ?? [])).toHaveLength(12);
    expect(third?.drops.filter(({ kind }) => kind !== "equipment")).toEqual(previousThird?.drops.filter(({ kind }) => kind !== "equipment"));
    expect(fangDenClassGear.stages.slice(0, 2)).toEqual(fangDenGear.stages.slice(0, 2));

    const boss = fangDenClassGear.boss.drops;
    expect(boss.slice(0, fangDenGear.boss.drops.length)).toEqual(fangDenGear.boss.drops);
    const added = boss.slice(fangDenGear.boss.drops.length);
    expect(equipmentDrops(added)).toEqual([...classArmorIds, ...classWeaponIds]);
    const chance = (id: string) => added.find((drop) => drop.kind === "equipment" && drop.definitionId === id)?.chanceBps;
    for (const id of classArmorIds) expect(chance(id), id).toBe(40);
    for (const id of classWeaponIds) expect(chance(id), id).toBe(50);
    for (const id of [...drops, ...equipmentDrops(boss)]) expect(catalog.map((entry) => entry.id)).toContain(id);
  });

  test("as armas de classe também saem de receitas com 60 fragmentos e raridade Incomum", () => {
    expect(classGearProfessionsContent.version).toBe("professions-0.1.0-experimental.2");
    expect(classGearProfessionsContent.inventoryVersion).toBe(classGearInventoryContent.version);
    expect(classGearProfessionsContent.recipes.slice(0, professionsContent.recipes.length)).toEqual(professionsContent.recipes);
    const added = classGearProfessionsContent.recipes.slice(professionsContent.recipes.length);
    expect(added.map(({ product }) => (product.kind === "equipment" ? product.definitionId : product.itemId))).toEqual([
      "tuskbreaker-axe", "oathkeeper-mace", "fang-stiletto", "oakheart-longbow", "emberheart-staff", "pilgrim-staff",
    ]);
    expect(new Set(added.map(({ product }) => (product.kind === "equipment" ? product.definitionId : "")))).toEqual(new Set(classWeaponIds));
    for (const recipe of added) {
      expect(recipe.ingredients[0], recipe.id).toEqual({ itemId: "ancient-tusk-fragment", quantity: 60 });
      expect(recipe, recipe.id).toMatchObject({ minimumLevel: 8, unlockLevel: 8, product: { kind: "equipment", rarity: "uncommon" } });
      expect(["blacksmithing", "carpentry"]).toContain(recipe.professionId);
    }
    expect(professionsContent.version).toBe("professions-0.1.0-experimental.1");
  });
});

describe("arte das armas de classe", () => {
  const assets = new URL("../apps/web/src/assets/characters/equipment-v2/", import.meta.url);
  // Largura e altura do cabeçalho IHDR do PNG.
  const size = (id: string) => {
    const png = readFileSync(new URL(`${id}.png`, assets));
    return [png.readUInt32BE(16), png.readUInt32BE(20)];
  };
  const bases: Readonly<Record<string, string>> = {
    "tuskbreaker-axe": "iron-axe", "oathkeeper-mace": "iron-mace", "oakheart-longbow": "hunter-bow",
    "fang-stiletto": "steel-dagger", "emberheart-staff": "runed-staff", "pilgrim-staff": "apprentice-staff",
  };

  test("cada arma tem sprite próprio no quadro e na empunhadura da arma-base da família", () => {
    const layers = readFileSync(new URL("../apps/web/src/content/character-sprite.ts", import.meta.url), "utf8");
    const grip = (id: string) => new RegExp(`\\["${id}", \\{ texture: "([^"]+)", grip: \\[(\\d+), (\\d+)\\](?:, [^}]*)? \\}\\]`).exec(layers)?.slice(1);
    expect(Object.keys(bases)).toEqual([...classWeaponIds]);
    for (const [id, base] of Object.entries(bases)) {
      expect(size(id), id).toEqual(size(base));
      const [texture, ...anchor] = grip(id) ?? [];
      expect(texture, id).toBe(id);
      expect(anchor, id).toEqual(grip(base)?.slice(1));
      expect(layers, id).toContain(`"${id}": `);
    }
  });
});
