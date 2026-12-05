import {
  currentInventoryContent, npcProfessionsContent, regionTwoEnhancementRules, regionTwoNpcCatalog, regionTwoProfessionsContent,
  regionTwoRecyclingRules,
} from "@medieval-rpg/game-content";
import { afterEach, expect, test, vi } from "vitest";
import type { ActivityRunner, ProfessionActivityRunner } from "../src/activities/activity-runner.js";
import * as professionRunners from "../src/activities/profession-runner.js";
import { npcCraftingRunner, npcGatheringRunner } from "../src/activities/profession-runner.js";
import * as pveRunners from "../src/activities/pve-runner.js";
import { createApp } from "../src/app.js";
import { type CapitalContent, capitalContent, loadCapitalContent, validateDustSources } from "../src/economy/capital-content.js";

const valid: CapitalContent = {
  inventory: currentInventoryContent, enhancement: regionTwoEnhancementRules, recycling: regionTwoRecyclingRules, npc: regionTwoNpcCatalog, professions: regionTwoProfessionsContent,
};

test("o conteúdo atual do Ferreiro e dos NPCs passa nas três validações e usa o catálogo das novas concessões", () => {
  expect(capitalContent).toEqual(valid);
  expect(loadCapitalContent(valid)).toBe(valid);
  expect(regionTwoNpcCatalog.inventoryVersion).toBe(currentInventoryContent.version);
  expect(regionTwoNpcCatalog.professionsVersion).toBe(regionTwoProfessionsContent.version);
});

test("o boot recusa regras de aprimoramento, de reciclagem e de NPCs inválidas ou de outro catálogo", () => {
  const load = (content: Partial<CapitalContent>) => () => loadCapitalContent({ ...valid, ...content });

  // A chance não pode crescer com o nível-alvo.
  expect(load({ enhancement: { ...regionTwoEnhancementRules, steps: regionTwoEnhancementRules.steps.map((step) => (step.targetLevel === 3 ? { ...step, successBps: 9_999 } : step)) } }))
    .toThrow(RangeError);
  // O pó base precisa crescer com a raridade e a devolução do investido fica abaixo de 100%.
  expect(load({ recycling: { ...regionTwoRecyclingRules, baseDust: { ...regionTwoRecyclingRules.baseDust, uncommon: regionTwoRecyclingRules.baseDust.common } } })).toThrow(RangeError);
  expect(load({ recycling: { ...regionTwoRecyclingRules, investedDustReturnBps: 10_000 } })).toThrow(RangeError);
  // Patamares diferentes dos do aprimoramento não fecham o ciclo pó/ouro.
  expect(load({ recycling: { ...regionTwoRecyclingRules, tiers: [{ minimumLevel: 1, dustMultiplier: 1 }] } })).toThrow(RangeError);
  // O Mercador não vende pó e não compra acima do que vende.
  expect(load({ npc: { ...regionTwoNpcCatalog, merchant: { ...regionTwoNpcCatalog.merchant, sells: [...regionTwoNpcCatalog.merchant.sells, { itemId: regionTwoEnhancementRules.dustItemId, priceGold: 1n }] } } })).toThrow(RangeError);
  expect(load({ npc: { ...regionTwoNpcCatalog, merchant: { ...regionTwoNpcCatalog.merchant, stackPurchases: [{ itemId: "copper-ore", priceGold: 4n }] } } })).toThrow(RangeError);
  // Receita de NPC sem oferta.
  expect(load({ npc: { ...regionTwoNpcCatalog, recipeVendor: { offers: regionTwoNpcCatalog.recipeVendor.offers.slice(1) } } })).toThrow(RangeError);
  // Um catálogo de inventário que não é o das novas concessões.
  expect(load({ inventory: { ...currentInventoryContent, version: "inventory-9.9.9" } })).toThrow(RangeError);
});

test("os executores de profissão de NPC têm ID próprio e as receitas de NPC só existem neles", () => {
  expect(npcCraftingRunner.id).toBe("crafting:professions-0.1.0-experimental.3:professions-engine-0.1.0-experimental.1");
  expect(npcGatheringRunner.id).toBe("gathering:professions-0.1.0-experimental.3:professions-engine-0.1.0-experimental.1");
  expect(npcCraftingRunner.content).toBe(npcProfessionsContent);
  expect(npcProfessionsContent.recipes.filter(({ origin }) => origin === "npc")).toHaveLength(4);
});

const dust = regionTwoEnhancementRules.dustItemId;

/** Todos os executores que `main.ts` registra: as constantes exportadas pelos módulos de executores. */
const productionRunners = [...Object.values(pveRunners), ...Object.values(professionRunners)]
  .filter((value): value is ActivityRunner => typeof value === "object" && value !== null && "advance" in value && "id" in value);

function withContent(runner: ProfessionActivityRunner, change: (content: Mutable<ProfessionActivityRunner["content"]>) => void): ProfessionActivityRunner {
  const content = structuredClone(runner.content) as Mutable<ProfessionActivityRunner["content"]>;
  change(content);
  return { ...runner, content };
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] extends readonly (infer U)[] ? Mutable<U>[] : T[K] extends object ? Mutable<T[K]> : T[K] };

test("nenhum executor de produção produz o pó de aprimoramento: só a reciclagem o cria (D-315)", () => {
  expect(productionRunners.length).toBeGreaterThanOrEqual(20);
  expect(productionRunners.some(({ mode }) => mode === "profession")).toBe(true);
  expect(productionRunners.some(({ encounters }) => (encounters?.length ?? 0) > 0)).toBe(true);
  expect(() => validateDustSources(dust, productionRunners)).not.toThrow();
});

test("a validação recusa o pó em drops de expedição e dungeon, rendimentos de coleta e produtos de receita", () => {
  const combat = productionRunners.find(({ encounters, mode }) => mode !== "profession" && (encounters?.length ?? 0) > 0);
  const dungeon = productionRunners.find(({ dungeonStages }) => dungeonStages !== undefined);
  if (combat === undefined || dungeon === undefined || combat.encounters === undefined || dungeon.encounters === undefined) throw new Error("Executores de combate ausentes.");
  const dropping = (runner: ActivityRunner, kind: "stack" | "equipment"): ActivityRunner => ({
    ...runner,
    encounters: runner.encounters?.map((encounter, index) => (index === 0
      ? { ...encounter, drops: [...encounter.drops, { kind, itemId: dust, chanceBps: 100, quantity: 1 }] } : encounter)),
  } as ActivityRunner);
  expect(() => validateDustSources(dust, [dropping(combat, "stack")])).toThrow(/produz o pó de aprimoramento \(drop do encontro 1\)/);
  expect(() => validateDustSources(dust, [dropping(dungeon, "stack")])).toThrow(/produz o pó de aprimoramento \(drop do encontro 1\)/);
  expect(() => validateDustSources(dust, [dropping(combat, "equipment")])).toThrow(/pó de aprimoramento/);

  const gatheringNode = npcGatheringRunner.content.gatheringNodes[0];
  const recipe = npcCraftingRunner.content.recipes[0];
  if (gatheringNode === undefined || recipe === undefined) throw new Error("Conteúdo de profissões ausente.");
  expect(() => validateDustSources(dust, [withContent(npcGatheringRunner, (content) => {
    const node = content.gatheringNodes[0];
    if (node) node.yield = { itemId: dust, quantity: 1 };
  })])).toThrow(new RegExp(`rendimento do nó ${gatheringNode.id}`));
  expect(() => validateDustSources(dust, [withContent(npcGatheringRunner, (content) => {
    const node = content.gatheringNodes[0];
    if (node) node.bonusDrop = { itemId: dust, quantity: 1, chanceBps: 500 };
  })])).toThrow(new RegExp(`drop adicional do nó ${gatheringNode.id}`));
  expect(() => validateDustSources(dust, [withContent(npcCraftingRunner, (content) => {
    const target = content.recipes[0];
    if (target) target.product = { kind: "stack", itemId: dust, quantity: 1 };
  })])).toThrow(new RegExp(`produto da receita ${recipe.id}`));
  // Basta um executor ruim entre os bons.
  expect(() => validateDustSources(dust, [...productionRunners, dropping(combat, "stack")])).toThrow(/pó de aprimoramento/);
});

test("o boot da API recusa executores que produzem o pó e a injeção do sorteio em produção, antes de abrir o banco", async () => {
  const combat = productionRunners.find(({ encounters, mode }) => mode !== "profession" && (encounters?.length ?? 0) > 0);
  if (combat?.encounters === undefined) throw new Error("Executor de combate ausente.");
  const bad = { ...combat, encounters: combat.encounters.map((encounter) => ({
    ...encounter, drops: [...encounter.drops, { kind: "stack" as const, itemId: dust, chanceBps: 100, quantity: 1 }],
  })) } as ActivityRunner;
  const unreachable = "postgres://invalid.invalid:1/none";
  await expect(createApp(unreachable, { runners: [bad] })).rejects.toThrow(/produz o pó de aprimoramento/);

  vi.stubEnv("NODE_ENV", "production");
  await expect(createApp(unreachable, { runners: [], enhancementRoll: () => 0 }))
    .rejects.toThrow("O sorteio do aprimoramento não pode ser injetado em produção.");
});

afterEach(() => {
  vi.unstubAllEnvs();
});
