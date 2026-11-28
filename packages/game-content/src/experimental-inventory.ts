import { type ClassId, classIds, type EquipmentSlot } from "@medieval-rpg/game-types";
import { freezeFixture } from "./experimental.js";

interface EquipmentDefinition {
  readonly id: string;
  readonly slot: EquipmentSlot;
  readonly classes: readonly ClassId[];
  readonly minimumLevel: number;
  readonly weaponId?: string;
}

export const experimentalInventoryContent = freezeFixture<{
  readonly version: string;
  readonly stackIds: readonly string[];
  readonly equipment: readonly EquipmentDefinition[];
}>({
  version: "inventory-0.1.0-experimental.1",
  stackIds: ["training-material"],
  equipment: [
    { id: "training-sword", slot: "main-hand", classes: ["warrior"], minimumLevel: 1, weaponId: "training-sword" },
    { id: "apprentice-staff", slot: "main-hand", classes: ["mage"], minimumLevel: 1, weaponId: "apprentice-staff" },
    { id: "acolyte-mace", slot: "main-hand", classes: ["cleric"], minimumLevel: 1, weaponId: "acolyte-mace" },
    { id: "training-boots", slot: "feet", classes: [...classIds], minimumLevel: 2 },
  ],
});
