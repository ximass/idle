import {
  type ClassId, classIds, type EquipmentRarity, type EquipmentSlot, type RarityRounding, type StatModifier,
} from "@medieval-rpg/game-types";
import { freezeFixture } from "./experimental.js";

export interface EquipmentDefinition {
  readonly id: string;
  readonly slot: EquipmentSlot;
  readonly classes: readonly ClassId[];
  readonly minimumLevel: number;
  readonly weaponId?: string;
  /** Modificadores permanentes aplicados aos atributos do personagem. */
  readonly modifiers?: readonly StatModifier[];
}

export interface InventoryCatalog {
  readonly version: string;
  /** Bônus em BPS sobre os modificadores base, por raridade da instância; ausente, a raridade não altera atributos. */
  readonly rarityBonusBps?: Readonly<Record<EquipmentRarity, number>>;
  /** Arredondamento do bônus de raridade; ausente, trunca em direção a zero. */
  readonly rarityRounding?: RarityRounding;
  readonly stackIds: readonly string[];
  readonly equipment: readonly EquipmentDefinition[];
}

const weapons: readonly EquipmentDefinition[] = [
  { id: "training-sword", slot: "main-hand", classes: ["warrior"], minimumLevel: 1, weaponId: "training-sword" },
  { id: "apprentice-staff", slot: "main-hand", classes: ["mage"], minimumLevel: 1, weaponId: "apprentice-staff" },
  { id: "acolyte-mace", slot: "main-hand", classes: ["cleric"], minimumLevel: 1, weaponId: "acolyte-mace" },
];

// Catálogo histórico da M2.03. Instâncias concedidas nessa versão continuam válidas e sem atributos.
const inventoryV1 = freezeFixture<InventoryCatalog>({
  version: "inventory-0.1.0-experimental.1",
  stackIds: ["training-material"],
  equipment: [...weapons, { id: "training-boots", slot: "feet", classes: [...classIds], minimumLevel: 2 }],
});

// Campos Verdes (D-287): materiais, poção e botas com atributos experimentais.
export const experimentalInventoryContent = freezeFixture<InventoryCatalog>({
  version: "inventory-0.1.0-experimental.2",
  stackIds: ["boar-tusk", "minor-health-potion", "training-material", "wolf-pelt"],
  equipment: [
    ...weapons,
    {
      id: "training-boots",
      slot: "feet",
      classes: [...classIds],
      minimumLevel: 2,
      modifiers: [
        { kind: "flat", stat: "maxHp", amount: 20 },
        { kind: "flat", stat: "physicalDefense", amount: 4 },
      ],
    },
  ],
});

// Covil das Presas (D-291): fragmento do chefe e dois equipamentos exclusivos, com atributos experimentais.
export const dungeonInventoryContent = freezeFixture<InventoryCatalog>({
  version: "inventory-0.1.0-experimental.3",
  stackIds: ["ancient-tusk-fragment", ...experimentalInventoryContent.stackIds],
  equipment: [
    ...experimentalInventoryContent.equipment,
    {
      id: "fang-amulet",
      slot: "neck",
      classes: [...classIds],
      minimumLevel: 6,
      modifiers: [
        { kind: "flat", stat: "maxHp", amount: 30 },
        { kind: "flat", stat: "physicalDefense", amount: 3 },
        { kind: "flat", stat: "magicDefense", amount: 3 },
      ],
    },
    {
      id: "ancient-tusk-helm",
      slot: "head",
      classes: [...classIds],
      minimumLevel: 8,
      modifiers: [
        { kind: "flat", stat: "maxHp", amount: 45 },
        { kind: "flat", stat: "physicalDefense", amount: 6 },
      ],
    },
  ],
});

const heavy: readonly ClassId[] = ["warrior", "paladin"];
const light: readonly ClassId[] = ["archer", "rogue"];
const cloth: readonly ClassId[] = ["mage", "cleric"];

function flat(stat: StatModifier["stat"], amount: number): StatModifier {
  return { kind: "flat", stat, amount };
}

function armor(id: string, slot: EquipmentSlot, classes: readonly ClassId[], minimumLevel: number, modifiers: readonly StatModifier[]) {
  return { id, slot, classes, minimumLevel, modifiers } satisfies EquipmentDefinition;
}

function weapon(id: string, classes: readonly ClassId[], minimumLevel: number, modifiers: readonly StatModifier[] = []): EquipmentDefinition {
  return { id, slot: "main-hand", classes, minimumLevel, weaponId: id, ...(modifiers.length === 0 ? {} : { modifiers }) };
}

/**
 * Patamar inicial da Alpha: armas iniciais das seis classes, armas de patamar 2, escudo, aljava, livro
 * de encantamentos e bolsa de venenos, armaduras pesada, leve e de tecido e joias. Todos de raridade Comum; atributos e níveis são experimentais.
 * Os perfis de combate das armas ficam em `mvp-gear.ts`.
 */
export const gearInventoryContent = freezeFixture<InventoryCatalog>({
  version: "inventory-0.1.0-experimental.4",
  // Raridade experimental: +15% sobre os atributos base por nível acima de Comum.
  rarityBonusBps: { common: 0, uncommon: 1_500, rare: 3_000, epic: 4_500, legendary: 6_000 },
  stackIds: dungeonInventoryContent.stackIds,
  equipment: [
    ...dungeonInventoryContent.equipment,
    weapon("training-bow", ["archer"], 1),
    weapon("training-dagger", ["rogue"], 1),
    weapon("initiate-mace", ["paladin"], 1),
    // Armas de patamar 2 têm atributos base para a raridade da instância ter efeito.
    weapon("iron-axe", ["warrior"], 6, [flat("physicalAttack", 3), flat("criticalChanceBps", 100)]),
    weapon("iron-longsword", heavy, 6, [flat("physicalAttack", 3), flat("physicalDefense", 2)]),
    weapon("hunter-bow", ["archer"], 6, [flat("physicalAttack", 3), flat("criticalChanceBps", 100)]),
    weapon("runed-staff", ["mage"], 6, [flat("magicAttack", 3), flat("maxMp", 10)]),
    weapon("steel-dagger", ["rogue"], 6, [flat("physicalAttack", 2), flat("evasionChanceBps", 100)]),
    weapon("iron-mace", ["cleric", "paladin"], 6, [flat("physicalAttack", 2), flat("healingPower", 2)]),
    // Sem armas de duas mãos (D-295): cada família tem a sua mão secundária.
    armor("wooden-shield", "off-hand", heavy, 6, [flat("physicalDefense", 5), flat("blockChanceBps", 400)]),
    armor("leather-quiver", "off-hand", ["archer"], 6, [flat("criticalChanceBps", 200), flat("attackSpeedBonusBps", 200)]),
    armor("enchanted-grimoire", "off-hand", cloth, 6, [flat("magicAttack", 4), flat("maxMp", 15)]),
    armor("poison-pouch", "off-hand", ["rogue"], 6, [flat("criticalChanceBps", 150), flat("evasionChanceBps", 150)]),
    armor("iron-cap", "head", heavy, 3, [flat("maxHp", 15), flat("physicalDefense", 4)]),
    armor("chainmail-hauberk", "chest", heavy, 4, [flat("maxHp", 30), flat("physicalDefense", 7)]),
    armor("chainmail-leggings", "legs", heavy, 3, [flat("maxHp", 20), flat("physicalDefense", 5)]),
    armor("iron-greaves", "feet", heavy, 2, [flat("maxHp", 15), flat("physicalDefense", 6)]),
    armor("leather-hood", "head", light, 3, [flat("maxHp", 10), flat("physicalDefense", 2), flat("evasionChanceBps", 100)]),
    armor("leather-jerkin", "chest", light, 4, [flat("maxHp", 20), flat("physicalDefense", 4), flat("evasionChanceBps", 150)]),
    armor("leather-trousers", "legs", light, 3, [flat("maxHp", 14), flat("physicalDefense", 3), flat("attackSpeedBonusBps", 100)]),
    armor("leather-boots", "feet", light, 2, [flat("maxHp", 10), flat("physicalDefense", 2), flat("evasionChanceBps", 100)]),
    armor("linen-hood", "head", cloth, 3, [flat("maxHp", 8), flat("magicDefense", 3), flat("maxMp", 10)]),
    armor("linen-robe", "chest", cloth, 4, [flat("maxHp", 15), flat("magicDefense", 5), flat("maxMp", 20)]),
    armor("linen-trousers", "legs", cloth, 3, [flat("maxHp", 10), flat("magicDefense", 4), flat("maxMp", 10)]),
    armor("linen-sandals", "feet", cloth, 2, [flat("maxHp", 8), flat("magicDefense", 2), flat("maxMp", 10)]),
    armor("copper-ring", "ring", classIds, 3, [flat("criticalChanceBps", 150)]),
    armor("boar-tusk-pendant", "neck", classIds, 4, [flat("maxHp", 15), flat("physicalAttack", 2)]),
    armor("silver-ring", "ring", classIds, 6, [flat("magicDefense", 4), flat("maxMp", 10)]),
  ],
});

/**
 * Profissões (M4.01): matérias-primas de coleta e refinos de fabricação. As definições de equipamento são as da
 * versão anterior; as receitas apenas as produzem com raridade fixa. Nomes e quantidades são experimentais.
 */
export const professionsInventoryContent = freezeFixture<InventoryCatalog>({
  version: "inventory-0.1.0-experimental.5",
  ...(gearInventoryContent.rarityBonusBps === undefined ? {} : { rarityBonusBps: gearInventoryContent.rarityBonusBps }),
  stackIds: [
    ...gearInventoryContent.stackIds,
    "copper-ingot",
    "copper-ore",
    "flax-fiber",
    "iron-ingot",
    "iron-ore",
    "linen-cloth",
    "oak-log",
    "oak-plank",
    "pine-log",
    "pine-plank",
    "silverleaf",
    "tanned-leather",
  ],
  equipment: gearInventoryContent.equipment,
});

/**
 * D-311: Mago e Clérigo compartilham os equipamentos. Um item de uma classe do grupo serve às demais, em
 * qualquer versão do catálogo; a regra vale na elegibilidade, sem reescrever as definições históricas.
 */
export const sharedEquipmentClasses: readonly (readonly ClassId[])[] = Object.freeze([Object.freeze(["mage", "cleric"] as const)]);

/** Classes que podem equipar um item, já com o compartilhamento de D-311, na ordem de `classIds`. */
export function eligibleEquipmentClasses(classes: readonly ClassId[]): ClassId[] {
  const eligible = new Set(classes);
  for (const group of sharedEquipmentClasses) {
    if (group.some((classId) => eligible.has(classId))) for (const classId of group) eligible.add(classId);
  }
  return classIds.filter((classId) => eligible.has(classId));
}

/** Correções de itens existentes (M4.06): atributos de patamar 2 que crescem com a raridade e Anel de prata universal. */
const revisedModifiers: Readonly<Record<string, readonly StatModifier[]>> = {
  "iron-axe": [flat("physicalAttack", 4), flat("criticalChanceBps", 300)],
  "iron-longsword": [flat("physicalAttack", 4), flat("physicalDefense", 4)],
  "hunter-bow": [flat("physicalAttack", 4), flat("criticalChanceBps", 200)],
  "runed-staff": [flat("magicAttack", 4), flat("maxMp", 15)],
  "steel-dagger": [flat("physicalAttack", 4), flat("evasionChanceBps", 150)],
  "iron-mace": [flat("physicalAttack", 4), flat("healingPower", 4)],
  "silver-ring": [flat("maxHp", 15), flat("magicDefense", 7)],
};

function revise(item: EquipmentDefinition): EquipmentDefinition {
  const modifiers = revisedModifiers[item.id];
  return modifiers === undefined ? item : { ...item, modifiers };
}

function only(classId: ClassId): readonly ClassId[] {
  return [classId];
}

/**
 * Equipamentos de classe (M4.06). Patamar 2: cabeça no nível 7 e peito no nível 8, com parte do orçamento em
 * atributos da classe. Patamar 3: uma arma por classe no nível 10, fabricada com fragmentos ou rara no chefe.
 * Os perfis de combate das armas ficam em `class-gear.ts`. Atributos e níveis são experimentais.
 */
const classArmor: readonly EquipmentDefinition[] = [
  armor("battle-helm", "head", only("warrior"), 7, [flat("maxHp", 22), flat("physicalDefense", 6), flat("physicalAttack", 4)]),
  armor("battle-cuirass", "chest", only("warrior"), 8, [flat("maxHp", 34), flat("physicalDefense", 8), flat("physicalAttack", 5)]),
  armor("consecrated-helm", "head", only("paladin"), 7, [flat("maxHp", 30), flat("physicalDefense", 7), flat("magicDefense", 7)]),
  armor("consecrated-mail", "chest", only("paladin"), 8, [
    flat("maxHp", 38), flat("physicalDefense", 8), flat("magicDefense", 7), flat("healingPower", 5),
  ]),
  armor("scout-hood", "head", only("archer"), 7, [
    flat("maxHp", 22), flat("physicalDefense", 5), flat("criticalChanceBps", 300), flat("attackSpeedBonusBps", 200),
  ]),
  armor("scout-jerkin", "chest", only("archer"), 8, [
    flat("maxHp", 32), flat("physicalDefense", 7), flat("criticalChanceBps", 300), flat("attackSpeedBonusBps", 400),
  ]),
  armor("shadow-mask", "head", only("rogue"), 7, [
    flat("maxHp", 18), flat("physicalDefense", 4), flat("evasionChanceBps", 200), flat("criticalChanceBps", 200),
  ]),
  armor("shadow-vest", "chest", only("rogue"), 8, [
    flat("maxHp", 28), flat("physicalDefense", 7), flat("evasionChanceBps", 250), flat("criticalChanceBps", 300),
  ]),
  armor("arcane-hat", "head", only("mage"), 7, [flat("maxHp", 16), flat("magicDefense", 6), flat("magicAttack", 4), flat("maxMp", 15)]),
  armor("arcane-robe", "chest", only("mage"), 8, [flat("maxHp", 26), flat("magicDefense", 7), flat("magicAttack", 6), flat("maxMp", 25)]),
  armor("devout-mitre", "head", only("cleric"), 7, [flat("maxHp", 18), flat("magicDefense", 7), flat("healingPower", 4), flat("maxMp", 10)]),
  armor("devout-vestments", "chest", only("cleric"), 8, [flat("maxHp", 28), flat("magicDefense", 8), flat("healingPower", 6), flat("maxMp", 20)]),
];

const classWeapons: readonly EquipmentDefinition[] = [
  weapon("tuskbreaker-axe", only("warrior"), 10, [flat("physicalAttack", 8), flat("criticalChanceBps", 500)]),
  weapon("oathkeeper-mace", only("paladin"), 10, [flat("physicalAttack", 5), flat("healingPower", 7), flat("magicDefense", 5)]),
  weapon("oakheart-longbow", only("archer"), 10, [flat("physicalAttack", 8), flat("criticalChanceBps", 300)]),
  weapon("fang-stiletto", only("rogue"), 10, [flat("physicalAttack", 7), flat("criticalChanceBps", 400)]),
  weapon("emberheart-staff", only("mage"), 10, [flat("magicAttack", 8), flat("maxMp", 20)]),
  weapon("pilgrim-staff", only("cleric"), 10, [flat("healingPower", 12), flat("magicDefense", 7), flat("maxMp", 20)]),
];

/** IDs das armaduras de classe de patamar 2, na ordem do catálogo. */
export const classArmorIds: readonly string[] = Object.freeze(classArmor.map(({ id }) => id));
/** IDs das armas de classe de patamar 3, na ordem do catálogo. */
export const classWeaponIds: readonly string[] = Object.freeze(classWeapons.map(({ id }) => id));

/**
 * Equipamentos de classe (M4.06): 18 itens novos, correções de itens existentes e bônus de raridade arredondado ao
 * inteiro mais próximo, para que atributos pequenos também cresçam. As definições guardam as classes de autoria;
 * D-311 vale na elegibilidade, por `eligibleEquipmentClasses`.
 */
export const classGearInventoryContent = freezeFixture<InventoryCatalog>({
  version: "inventory-0.1.0-experimental.6",
  ...(professionsInventoryContent.rarityBonusBps === undefined ? {} : { rarityBonusBps: professionsInventoryContent.rarityBonusBps }),
  rarityRounding: "nearest",
  stackIds: professionsInventoryContent.stackIds,
  equipment: [...professionsInventoryContent.equipment.map(revise), ...classArmor, ...classWeapons],
});

/**
 * Ataque base das armas iniciais (M4.02, D-314): até o catálogo `.6` elas não tinham modificadores, e o bônus de
 * aprimoramento e de raridade não teria efeito. O valor 3 fica abaixo do ataque 4 das armas de patamar 2 e vale cerca
 * de 12% do ataque de um personagem de nível 1 (10 + 2 por ponto). Com +400 BPS por nível e arredondamento ao inteiro
 * mais próximo, o ataque 3 passa a 4 em +5 e não muda mais até +10 (o bônus de +40% rende 1,2). Experimental; os
 * valores são calibrados na M4.07.
 */
const starterWeaponAttack: Readonly<Record<string, StatModifier>> = {
  "training-sword": flat("physicalAttack", 3),
  "training-bow": flat("physicalAttack", 3),
  "training-dagger": flat("physicalAttack", 3),
  "initiate-mace": flat("physicalAttack", 3),
  "acolyte-mace": flat("physicalAttack", 3),
  "apprentice-staff": flat("magicAttack", 3),
};

function withStarterAttack(item: EquipmentDefinition): EquipmentDefinition {
  const attack = starterWeaponAttack[item.id];
  return attack === undefined ? item : { ...item, modifiers: [...(item.modifiers ?? []), attack] };
}

/**
 * Aprimoramento (M4.02): acrescenta o Pó de aprimoramento (`enhancement-dust`), obtido só pela reciclagem (D-315), e dá
 * ataque base às seis armas iniciais (D-314). As demais definições, o bônus de raridade e o arredondamento não mudam;
 * as instâncias das armas iniciais de versões anteriores migram para esta versão (D-318).
 */
export const enhancementInventoryContent = freezeFixture<InventoryCatalog>({
  version: "inventory-0.1.0-experimental.7",
  ...(classGearInventoryContent.rarityBonusBps === undefined ? {} : { rarityBonusBps: classGearInventoryContent.rarityBonusBps }),
  ...(classGearInventoryContent.rarityRounding === undefined ? {} : { rarityRounding: classGearInventoryContent.rarityRounding }),
  stackIds: [...classGearInventoryContent.stackIds, "enhancement-dust"],
  equipment: classGearInventoryContent.equipment.map(withStarterAttack),
});

/**
 * Acessórios da região 2 (M4.06.d, D-335): três colares e três anéis para todas as classes, no patamar 3 de
 * aprimoramento, reciclagem e preço de NPC (nível mínimo de 12 a 19, sempre a partir do nível 10). Atributos e níveis
 * são experimentais; o catálogo aprovado está em `docs/conteudo/m406-catalogo.md`.
 */
const regionTwoAccessories: readonly EquipmentDefinition[] = [
  armor("thornwood-ring", "ring", classIds, 12, [flat("criticalChanceBps", 200), flat("physicalAttack", 3)]),
  armor("bramble-necklace", "neck", classIds, 12, [flat("maxHp", 36), flat("physicalDefense", 5), flat("physicalAttack", 3)]),
  armor("outlaw-signet", "ring", classIds, 15, [flat("criticalChanceBps", 250), flat("evasionChanceBps", 150), flat("attackSpeedBonusBps", 150)]),
  armor("moonlit-pendant", "neck", classIds, 16, [
    flat("maxMp", 25), flat("magicAttack", 5), flat("magicDefense", 6), flat("healingPower", 4),
  ]),
  armor("heartwood-amulet", "neck", classIds, 19, [flat("maxHp", 50), flat("physicalDefense", 5), flat("magicDefense", 5)]),
  armor("heartwood-ring", "ring", classIds, 19, [flat("physicalAttack", 4), flat("magicAttack", 4), flat("maxHp", 25)]),
];

/** IDs dos acessórios da região 2, na ordem do catálogo. */
export const regionTwoAccessoryIds: readonly string[] = Object.freeze(regionTwoAccessories.map(({ id }) => id));

/**
 * Materiais da região 2 (M4.06.d): matérias-primas de coleta, refinos, drops de combate e o fragmento do chefe do Carvalho
 * Oco. Nenhum é Pó de aprimoramento (D-315).
 */
export const regionTwoStackIds: readonly string[] = Object.freeze([
  "silver-ore", "silver-ingot", "ironwood-log", "ironwood-plank", "moonbloom", "moonbloom-essence", "spider-silk", "silk-cloth",
  "bear-hide", "hollow-oak-fragment",
]);

/**
 * Região 2 (M4.06.d): acrescenta os 6 acessórios (58 equipamentos-base) e os 10 materiais ao catálogo `.7`. As definições
 * existentes, o bônus de raridade e o arredondamento não mudam; instâncias de catálogos anteriores continuam resolvendo
 * os atributos pela versão que as concedeu. Este é o catálogo das novas concessões.
 */
export const regionTwoInventoryContent = freezeFixture<InventoryCatalog>({
  version: "inventory-0.1.0-experimental.8",
  ...(enhancementInventoryContent.rarityBonusBps === undefined ? {} : { rarityBonusBps: enhancementInventoryContent.rarityBonusBps }),
  ...(enhancementInventoryContent.rarityRounding === undefined ? {} : { rarityRounding: enhancementInventoryContent.rarityRounding }),
  stackIds: [...enhancementInventoryContent.stackIds, ...regionTwoStackIds],
  equipment: [...enhancementInventoryContent.equipment, ...regionTwoAccessories],
});

/** Arma concedida e equipada na criação do personagem; também é o ataque básico com a mão vazia. */
export const starterWeapons = freezeFixture({
  warrior: "training-sword",
  archer: "training-bow",
  mage: "apprentice-staff",
  rogue: "training-dagger",
  cleric: "acolyte-mace",
  paladin: "initiate-mace",
} as const satisfies Record<ClassId, string>);

/**
 * D-348: poções concedidas junto com a arma inicial, na primeira vez que a conta recruta cada classe. Recriar a classe
 * não concede de novo. A quantidade é experimental.
 */
export const starterPotions = freezeFixture({ itemId: "minor-health-potion", quantity: 5n } as const);

/** Catálogo usado nas novas concessões; versões anteriores continuam válidas. */
export const currentInventoryContent = regionTwoInventoryContent;

/** Catálogos por versão; novas concessões usam `currentInventoryContent`. */
export const experimentalInventoryCatalogs: readonly InventoryCatalog[] = Object.freeze([
  inventoryV1,
  experimentalInventoryContent,
  dungeonInventoryContent,
  gearInventoryContent,
  professionsInventoryContent,
  classGearInventoryContent,
  enhancementInventoryContent,
  regionTwoInventoryContent,
]);
