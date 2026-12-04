import { currentInventoryContent, professionsContent } from "@medieval-rpg/game-content";
import { startCraftingActivity, startGatheringActivity } from "@medieval-rpg/game-engine";
import { PROFESSION_ACTIVITY_SCHEMA_VERSION, type ProfessionContent } from "@medieval-rpg/game-types";
import { expect, test } from "vitest";
import { craftingRunner, createProfessionRunners, gatheringRunner } from "../src/activities/profession-runner.js";

const character = "01990000-0000-7000-8000-000000000001";
const copperVein = "green-fields:copper-vein";

test("os executores têm IDs versionados pelo conteúdo e pelo motor e a versão do esquema de checkpoint", () => {
  expect(gatheringRunner.id).toBe("gathering:professions-0.1.0-experimental.1:professions-engine-0.1.0-experimental.1");
  expect(craftingRunner.id).toBe("crafting:professions-0.1.0-experimental.1:professions-engine-0.1.0-experimental.1");
  for (const runner of [gatheringRunner, craftingRunner]) {
    expect(runner).toMatchObject({
      mode: "profession",
      versions: { contentVersion: professionsContent.version, schemaVersion: PROFESSION_ACTIVITY_SCHEMA_VERSION },
    });
    // Sem localidade de combate e sem continuidade: o prazo é fixo (D-288 vale só para expedições).
    expect(runner.locationId).toBeUndefined();
    expect(runner.continuous).toBeUndefined();
    expect(runner.versions.engineVersion).toMatch(/^professions-engine-/);
    // Mudar a versão do motor sem mudar o conteúdo também exige um novo ID, ou a liquidação conferiria versões trocadas.
    expect(runner.id.endsWith(`:${runner.versions.engineVersion}`)).toBe(true);
    expect(runner.id).toContain(`:${professionsContent.version}:`);
  }
});

test("o conteúdo é validado ao criar os executores e conteúdo inconsistente impede o boot", () => {
  const [recipe, ...others] = professionsContent.recipes;
  if (recipe === undefined) throw new Error("Receita de referência ausente.");
  const invalid = (content: ProfessionContent) => () => createProfessionRunners(content);

  expect(createProfessionRunners(professionsContent).crafting.id).toBe(craftingRunner.id);
  expect(invalid({ ...professionsContent, recipes: [{ ...recipe, ingredients: [{ itemId: "unobtainium", quantity: 1 }] }, ...others] }))
    .toThrow(RangeError);
  expect(invalid({ ...professionsContent, recipes: [recipe, recipe, ...others] })).toThrow(RangeError);
  expect(invalid({ ...professionsContent, inventoryVersion: "inventory-0.0.0" })).toThrow("Catálogo de inventário ausente");
  // `activities_fixed_duration` exige 12 h: outro prazo seria recusado pelo banco.
  expect(invalid({ ...professionsContent, rules: { ...professionsContent.rules, activityLimitMs: 3_600_000 } })).toThrow("prazo");
});

test("o boot recusa receita cujo equipamento produzido o catálogo atual de concessões não conhece", () => {
  const withoutRing = { stackIds: currentInventoryContent.stackIds, equipment: currentInventoryContent.equipment.filter(({ id }) => id !== "copper-ring") };
  expect(professionsContent.recipes.some(({ product }) => product.kind === "equipment" && product.definitionId === "copper-ring")).toBe(true);
  // O conteúdo é válido contra o próprio catálogo; só `applyAssetChanges`, que usa o catálogo atual, recusaria a concessão.
  expect(() => createProfessionRunners(professionsContent, withoutRing)).toThrow("equipamento produzido: copper-ring");
  expect(createProfessionRunners(professionsContent, currentInventoryContent).crafting.id).toBe(craftingRunner.id);
  const withoutOre = { stackIds: currentInventoryContent.stackIds.filter((itemId) => itemId !== "copper-ore"), equipment: currentInventoryContent.equipment };
  expect(() => createProfessionRunners(professionsContent, withoutOre)).toThrow("itens das profissões");
});

test("a coleta recusa um checkpoint fora da posição liquidada ou de outra semente", () => {
  const checkpoint = startGatheringActivity(professionsContent, { character: { id: character, experience: 0n }, nodeId: copperVein, seed: "semente" });
  const advance = (fromMs: number, seed = "semente") => gatheringRunner.advance({ checkpoint, seed, fromMs, toMs: 60_000, closing: false, reserved: [] });
  expect(advance(0)).toMatchObject({
    gold: 0n, loot: [{ itemId: "copper-ore", quantity: 1n }], consumed: [], equipmentGrants: [],
    profession: { kind: "gathering", cycles: 1, reserved: { stacks: [], gold: 0n }, progress: [{ professionId: "mining", experience: 4n }] },
  });
  expect(() => advance(1)).toThrow();
  expect(() => advance(0, "outra")).toThrow();
});

test("a fabricação informa insumos consumidos, produtos e a reserva restante do motor", () => {
  const { checkpoint } = startCraftingActivity(professionsContent, {
    character: { id: character }, queue: [{ recipeId: "cast-copper-ring", quantity: 3 }], knownRecipeIds: ["cast-copper-ring"], experience: {},
  });
  const batch = craftingRunner.advance({ checkpoint, seed: "ignorada", fromMs: 0, toMs: 50_000, closing: false, reserved: [] });
  expect(batch).toMatchObject({
    gold: 0n, consumed: [{ itemId: "copper-ingot", quantity: 2n }], equipmentGrants: ["copper-ring"],
    equipmentDrops: [{ definitionId: "copper-ring", rarity: "common" }],
    profession: {
      kind: "crafting", units: 1, goldConsumed: 10n, completed: [{ recipeId: "cast-copper-ring", units: 1 }],
      reserved: { stacks: [{ itemId: "copper-ingot", quantity: 4n }], gold: 20n },
      progress: [{ professionId: "jewelcrafting", experience: 12n }],
    },
  });
  expect(batch.endedAtMs).toBeUndefined();
  const closed = craftingRunner.advance({ checkpoint: batch.checkpoint, seed: "ignorada", fromMs: 50_000, toMs: 60_000, closing: true, reserved: [] });
  expect(closed).toMatchObject({ endedAtMs: 60_000, profession: { units: 0, reserved: { stacks: [{ itemId: "copper-ingot", quantity: 4n }], gold: 20n } } });
  expect(closed.endReason).toBeUndefined();
});

test("describe projeta só o alvo e o andamento, sem semente nem estado do sorteio", () => {
  const gathering = startGatheringActivity(professionsContent, { character: { id: character, experience: 0n }, nodeId: copperVein, seed: "semente-secreta" });
  const info = gatheringRunner.describe(gathering);
  expect(info).toEqual({ kind: "gathering", nodeId: copperVein, professionId: "mining", completedCycles: 0, cycleMs: 30_000 });
  expect(JSON.stringify(info)).not.toContain("semente");
  const { checkpoint } = startCraftingActivity(professionsContent, {
    character: { id: character }, queue: [{ recipeId: "cast-copper-ring", quantity: 2 }, { recipeId: "cast-copper-ring", quantity: 1 }],
    knownRecipeIds: ["cast-copper-ring"], experience: {},
  });
  expect(craftingRunner.describe(checkpoint)).toEqual({
    kind: "crafting", queue: [{ recipeId: "cast-copper-ring", quantity: 2 }, { recipeId: "cast-copper-ring", quantity: 1 }],
    units: 3, completedUnits: 0, durationMs: 135_000,
  });
  expect(() => craftingRunner.describe({ kind: "crafting" })).toThrow();
});

test("só a coleta agenda a parada: o ciclo iniciado nunca é cortado; a fabricação encerra na hora", () => {
  const checkpoint = startGatheringActivity(professionsContent, { character: { id: character, experience: 0n }, nodeId: copperVein, seed: "semente" });
  expect(gatheringRunner.stopAtMs?.(checkpoint, 100_000)).toBe(120_000);
  expect(gatheringRunner.stopAtMs?.(checkpoint, 90_000)).toBe(90_000);
  expect(() => gatheringRunner.stopAtMs?.({ kind: "gathering" }, 10)).toThrow();
  expect(craftingRunner.stopAtMs).toBeUndefined();

  // Fechar na fronteira entrega o ciclo que termina nela; fechar no meio do ciclo é recusado pelo motor.
  const closing = gatheringRunner.advance({ checkpoint, seed: "semente", fromMs: 0, toMs: 120_000, closing: true, reserved: [] });
  expect(closing).toMatchObject({ endedAtMs: 120_000, loot: [{ itemId: "copper-ore", quantity: 4n }], profession: { cycles: 4 } });
  expect(closing.endReason).toBeUndefined();
  expect(() => gatheringRunner.advance({ checkpoint, seed: "semente", fromMs: 0, toMs: 100_000, closing: true, reserved: [] })).toThrow();
});
