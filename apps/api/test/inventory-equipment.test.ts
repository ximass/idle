import { equipmentInstance, inventory, unavailableEquipment } from "@medieval-rpg/contracts";
import { enhancementRules } from "@medieval-rpg/game-content";
import { expect, test } from "vitest";
import { describeEquipment } from "../src/economy/inventory-equipment.js";

const accountId = "019ad000-0000-7000-8000-000000000001";
const bootsId = "019ad000-0000-7000-8000-000000000002";
const staleId = "019ad000-0000-7000-8000-000000000003";
const orphanId = "019ad000-0000-7000-8000-000000000004";
const known = { id: bootsId, definitionId: "training-boots", definitionVersion: "inventory-0.1.0-experimental.2", rarity: "common" as const, enhancementLevel: 0, equipped: null };

test("instância conhecida recebe requisitos e modificadores da definição versionada", () => {
  const { equipment, unavailableEquipment: unavailable } = describeEquipment([known]);
  expect(unavailable).toEqual([]);
  expect(equipment).toHaveLength(1);
  expect(equipmentInstance.parse(equipment[0])).toMatchObject({ slot: "feet", minimumLevel: 2, rarity: "common" });
});

test("versão ou definição desconhecida degrada só o item afetado", () => {
  const staleVersion = {
    id: staleId, definitionId: "training-boots", definitionVersion: "inventory-9.9.9", rarity: "rare" as const,
    enhancementLevel: 0, equipped: { characterId: accountId, slot: "feet" as const },
  };
  const unknownDefinition = { id: orphanId, definitionId: "removed-sword", definitionVersion: "inventory-0.1.0-experimental.2",
    rarity: "common" as const, enhancementLevel: 0, equipped: null };
  const result = describeEquipment([staleVersion, known, unknownDefinition]);

  expect(result.equipment.map(({ id }) => id)).toEqual([bootsId]);
  expect(result.unavailableEquipment).toEqual([staleVersion, unknownDefinition]);
  for (const item of result.unavailableEquipment) expect(unavailableEquipment.parse(item)).toEqual(item);
  expect(inventory.parse({ gold: "0", stacks: [], ...result }).unavailableEquipment).toHaveLength(2);
});

test("o inventário publica o nível de aprimoramento e os modificadores já o incluem", () => {
  const sword = { id: bootsId, definitionId: "training-sword", definitionVersion: "inventory-0.1.0-experimental.7", rarity: "common" as const, equipped: null };
  const stored = { ...sword, enhancementRulesVersion: enhancementRules.version };
  const [plain, enhanced] = describeEquipment([{ ...sword, enhancementLevel: 0, enhancementRulesVersion: null }, { ...stored, enhancementLevel: 10 }]).equipment;
  expect(plain).toMatchObject({ enhancementLevel: 0, modifiers: [{ kind: "flat", stat: "physicalAttack", amount: 3 }] });
  expect(enhanced).toMatchObject({ enhancementLevel: 10, modifiers: [{ kind: "flat", stat: "physicalAttack", amount: 4 }] });
  expect(equipmentInstance.parse(enhanced).enhancementLevel).toBe(10);
});

test("a versão das regras de aprimoramento resolve os atributos, não é publicada e uma versão desconhecida degrada só o item", () => {
  const sword = { id: bootsId, definitionId: "training-sword", definitionVersion: "inventory-0.1.0-experimental.7", rarity: "common" as const, equipped: null };
  const enhanced = { ...sword, enhancementLevel: 10, enhancementRulesVersion: enhancementRules.version };
  const orphan = { ...sword, id: orphanId, enhancementLevel: 3, enhancementRulesVersion: "enhancement-9.9.9" };
  const missing = { ...sword, id: staleId, enhancementLevel: 3, enhancementRulesVersion: null };
  const result = describeEquipment([enhanced, orphan, missing]);
  expect(result.equipment.map(({ id }) => id)).toEqual([bootsId]);
  expect(result.equipment[0]).not.toHaveProperty("enhancementRulesVersion");
  expect(result.unavailableEquipment.map(({ id }) => id)).toEqual([orphanId, staleId]);
  for (const item of result.unavailableEquipment) expect(item).not.toHaveProperty("enhancementRulesVersion");
  expect(inventory.parse({ gold: "0", stacks: [], ...result }).unavailableEquipment).toHaveLength(2);
});
