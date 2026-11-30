import { type ClassId, classIds, type EquipmentRarity, type EquipmentSlot, type StatModifier } from "@medieval-rpg/game-types";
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

/** Arma concedida e equipada na criação do personagem; também é o ataque básico com a mão vazia. */
export const starterWeapons = freezeFixture({
  warrior: "training-sword",
  archer: "training-bow",
  mage: "apprentice-staff",
  rogue: "training-dagger",
  cleric: "acolyte-mace",
  paladin: "initiate-mace",
} as const satisfies Record<ClassId, string>);

/** Catálogo usado nas novas concessões; versões anteriores continuam válidas. */
export const currentInventoryContent = gearInventoryContent;

/** Catálogos por versão; novas concessões usam `currentInventoryContent`. */
export const experimentalInventoryCatalogs: readonly InventoryCatalog[] = Object.freeze([
  inventoryV1,
  experimentalInventoryContent,
  dungeonInventoryContent,
  gearInventoryContent,
]);
