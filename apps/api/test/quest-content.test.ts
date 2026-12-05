import { currentInventoryContent, enhancementDustItemId, questCatalog, questTexts } from "@medieval-rpg/game-content";
import { validateQuestCatalog } from "@medieval-rpg/game-engine";
import type { QuestCatalog, QuestDefinition } from "@medieval-rpg/game-types";
import { expect, test } from "vitest";
import { capitalContent } from "../src/economy/capital-content.js";
import { loadQuestContent, questContent } from "../src/quests/quest-content.js";

const { inventory, enhancement } = capitalContent;
const content = { catalog: questCatalog, texts: questTexts };

function withQuest(index: number, change: Partial<QuestDefinition>): QuestCatalog {
  return { ...questCatalog, quests: questCatalog.quests.map((quest, position) => (position === index ? { ...quest, ...change } : quest)) };
}

test("o catálogo de missões de produção passa na validação contra o inventário e as regras de aprimoramento vigentes", () => {
  expect(questCatalog.version).toBe("quests-0.1.0-experimental.1");
  expect(questCatalog.inventoryVersion).toBe(currentInventoryContent.version);
  expect(inventory).toBe(currentInventoryContent);
  expect(enhancement.inventoryVersion).toBe(currentInventoryContent.version);
  expect(() => validateQuestCatalog(questCatalog, currentInventoryContent, enhancement)).not.toThrow();
  expect(loadQuestContent(content, inventory, enhancement)).toBe(content);
  expect(questContent.catalog).toBe(questCatalog);
});

test("a cadeia tem as dez missões aprovadas em ordem estrita, com os objetivos ajustados de Q2 e Q5", () => {
  expect(questCatalog.quests.map(({ id }) => id)).toEqual([
    "recruit-first-hero", "first-expedition", "spend-attribute-points", "learn-first-skill", "first-craft", "merchant-visit",
    "first-market-listing", "clear-fang-den", "arena-training", "enter-eldoria",
  ]);
  expect(questCatalog.quests.map(({ order }) => order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  expect(questCatalog.quests.every((quest) => quest.requires === undefined)).toBe(true);
  expect(questCatalog.quests[1]?.objective).toEqual({ kind: "location-victories", locationId: "green-fields", target: 1 });
  expect(questCatalog.quests[4]?.objective).toEqual({ kind: "recipe-crafted", target: 1 });
  expect(questCatalog.quests[9]?.objective).toEqual({ kind: "location-victories", locationId: "eldoria-outskirts", target: 10 });
});

test("as recompensas somam 950 de ouro e 60 materiais, sem equipamento nem pó, e só usam itens empilháveis do inventário", () => {
  const rewards = questCatalog.quests.map(({ reward }) => reward);
  expect(rewards.reduce((sum, { gold }) => sum + (gold ?? 0n), 0n)).toBe(950n);
  const totals = new Map<string, bigint>();
  for (const { stacks } of rewards) for (const { itemId, quantity } of stacks ?? []) totals.set(itemId, (totals.get(itemId) ?? 0n) + quantity);
  expect(Object.fromEntries(totals)).toEqual({
    "minor-health-potion": 35n, "copper-ore": 10n, "pine-log": 20n, "flax-fiber": 20n, silverleaf: 10n,
  });
  const equipmentIds = new Set(inventory.equipment.map(({ id }) => id));
  for (const { itemId } of rewards.flatMap(({ stacks }) => stacks ?? [])) {
    expect(inventory.stackIds).toContain(itemId);
    expect(equipmentIds.has(itemId)).toBe(false);
    expect(itemId).not.toBe(enhancementDustItemId);
  }
});

test("cada missão tem título e descrição em pt-BR e nenhum texto sobra", () => {
  expect(Object.keys(questTexts).toSorted()).toEqual(questCatalog.quests.map(({ id }) => id).toSorted());
  for (const { title, description } of Object.values(questTexts)) {
    expect(title.trim()).not.toBe("");
    expect(description.trim()).not.toBe("");
  }
});

test("o boot recusa pó, equipamento, item inexistente, inventário incompatível e texto faltando ou sobrando", () => {
  const load = (catalog: QuestCatalog, texts = questTexts) => () => loadQuestContent({ catalog, texts }, inventory, enhancement);
  expect(load(withQuest(0, { reward: { gold: 1n, stacks: [{ itemId: enhancement.dustItemId, quantity: 1n }] } }))).toThrow(/pó/);
  const equipmentId = inventory.equipment[0]?.id ?? "";
  expect(load(withQuest(0, { reward: { stacks: [{ itemId: equipmentId, quantity: 1n }] } }))).toThrow(RangeError);
  expect(load(withQuest(0, { reward: { stacks: [{ itemId: "ghost-item", quantity: 1n }] } }))).toThrow(RangeError);
  expect(load({ ...questCatalog, inventoryVersion: "inventory-0.0.0" })).toThrow(RangeError);
  const { "first-craft": _removed, ...missing } = questTexts;
  expect(load(questCatalog, missing)).toThrow(/first-craft/);
  expect(load(questCatalog, { ...questTexts, ghost: { title: "x", description: "y" } })).toThrow(/ghost/);
  expect(load(questCatalog, { ...questTexts, "first-craft": { title: " ", description: "y" } })).toThrow(/first-craft/);
});
