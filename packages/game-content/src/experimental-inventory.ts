import { type ClassId, classIds, type EquipmentSlot, type StatModifier } from "@medieval-rpg/game-types";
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

/** Catálogos por versão; novas concessões usam `experimentalInventoryContent`. */
export const experimentalInventoryCatalogs: readonly InventoryCatalog[] = Object.freeze([
  inventoryV1,
  experimentalInventoryContent,
]);
