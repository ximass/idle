import { equipmentInstance, inventory, unavailableEquipment } from "@medieval-rpg/contracts";
import { expect, test } from "vitest";
import { describeEquipment } from "../src/economy/inventory-equipment.js";

const accountId = "019ad000-0000-7000-8000-000000000001";
const bootsId = "019ad000-0000-7000-8000-000000000002";
const staleId = "019ad000-0000-7000-8000-000000000003";
const orphanId = "019ad000-0000-7000-8000-000000000004";
const known = { id: bootsId, definitionId: "training-boots", definitionVersion: "inventory-0.1.0-experimental.2", rarity: "common" as const, equipped: null };

test("instância conhecida recebe requisitos e modificadores da definição versionada", () => {
  const { equipment, unavailableEquipment: unavailable } = describeEquipment([known]);
  expect(unavailable).toEqual([]);
  expect(equipment).toHaveLength(1);
  expect(equipmentInstance.parse(equipment[0])).toMatchObject({ slot: "feet", minimumLevel: 2, rarity: "common" });
});

test("versão ou definição desconhecida degrada só o item afetado", () => {
  const staleVersion = {
    id: staleId, definitionId: "training-boots", definitionVersion: "inventory-9.9.9", rarity: "rare" as const,
    equipped: { characterId: accountId, slot: "feet" as const },
  };
  const unknownDefinition = { id: orphanId, definitionId: "removed-sword", definitionVersion: "inventory-0.1.0-experimental.2",
    rarity: "common" as const, equipped: null };
  const result = describeEquipment([staleVersion, known, unknownDefinition]);

  expect(result.equipment.map(({ id }) => id)).toEqual([bootsId]);
  expect(result.unavailableEquipment).toEqual([staleVersion, unknownDefinition]);
  for (const item of result.unavailableEquipment) expect(unavailableEquipment.parse(item)).toEqual(item);
  expect(inventory.parse({ gold: "0", stacks: [], ...result }).unavailableEquipment).toHaveLength(2);
});
