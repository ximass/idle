import { type EquipmentInstance, type EquipmentRarity, type EquipmentSlot, inventory as inventorySchema, type StatModifier } from "@medieval-rpg/contracts";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { capitalOf, emptyCapitalMock, modifiersAt } from "./capital-fixture";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow, goldBalance, isSheetLayout } from "./helpers";
import { ids, type MockState, mockApi, populatedState, runningActivity } from "./mock-api";
import { emptyProfessionsMock, gatheringActivity } from "./professions-fixture";

const allClasses: EquipmentInstance["classes"] = ["warrior", "archer", "mage", "rogue", "cleric", "paladin"];

const gearIds = {
  cap: "019ac9f3-0000-7000-8000-000000000001",
  ring: "019ac9f3-0000-7000-8000-000000000002",
  amulet: "019ac9f3-0000-7000-8000-000000000003",
  maxed: "019ac9f3-0000-7000-8000-000000000004",
} as const;

function gear(input: {
  id: string; definitionId: string; slot: EquipmentSlot; rarity: EquipmentRarity; minimumLevel: number; level?: number;
  base: StatModifier[]; wearer?: string;
}): EquipmentInstance {
  const level = input.level ?? 0;
  return {
    id: input.id, definitionId: input.definitionId, definitionVersion: "inventory-0.1.0-experimental.7", rarity: input.rarity,
    enhancementLevel: level, slot: input.slot, classes: allClasses, minimumLevel: input.minimumLevel,
    modifiers: modifiersAt(input.base, level), equipped: input.wearer === undefined ? null : { characterId: input.wearer, slot: input.slot },
  };
}

/**
 * Conta com ouro, pó e equipamentos livres e aprimorados. O capelo de ferro está em +2 (base 25 de Defesa física), o anel
 * em +0, o amuleto raro em +0 e o anel de prata épico em +10; a espada, o cajado e as botas estão equipados.
 */
function capitalState(): MockState {
  const state = populatedState();
  const capital = emptyCapitalMock();
  const cap = gear({
    id: gearIds.cap, definitionId: "iron-cap", slot: "head", rarity: "uncommon", minimumLevel: 4, level: 2,
    base: [{ kind: "flat", stat: "physicalDefense", amount: 25 }],
  });
  const ring = gear({
    id: gearIds.ring, definitionId: "copper-ring", slot: "ring", rarity: "common", minimumLevel: 1, base: [{ kind: "flat", stat: "maxHp", amount: 30 }],
  });
  const amulet = gear({
    id: gearIds.amulet, definitionId: "fang-amulet", slot: "neck", rarity: "rare", minimumLevel: 5, base: [{ kind: "flat", stat: "maxHp", amount: 50 }],
  });
  const maxed = gear({
    id: gearIds.maxed, definitionId: "silver-ring", slot: "ring", rarity: "epic", minimumLevel: 6, level: 10, base: [{ kind: "flat", stat: "criticalChanceBps", amount: 100 }],
  });
  capital.bases = {
    [cap.id]: [{ kind: "flat", stat: "physicalDefense", amount: 25 }], [maxed.id]: [{ kind: "flat", stat: "criticalChanceBps", amount: 100 }],
    [ids.sword]: [{ kind: "flat", stat: "physicalAttack", amount: 20 }],
  };
  capital.invested = { [cap.id]: 5n };
  state.capital = capital;
  state.professions = emptyProfessionsMock();
  state.inventory = inventorySchema.parse({
    gold: "500",
    stacks: [
      ...state.inventory.stacks, { itemId: "enhancement-dust", quantity: "20" }, { itemId: "copper-ore", quantity: "12" },
    ],
    unavailableEquipment: [],
    equipment: [
      ...state.inventory.equipment.map((item) => item.id === ids.sword
        ? { ...item, modifiers: [{ kind: "flat", stat: "physicalAttack", amount: 20 }] } : item),
      cap, ring, amulet, maxed,
    ],
  });
  return state;
}

async function openCapital(page: Page, query = ""): Promise<void> {
  await page.goto(`/capital${query}`);
  await expect(page.getByRole("heading", { name: "Capital", level: 1 })).toBeVisible();
}

async function edge(pager: Locator, direction: "anterior" | "próxima") {
  const button = pager.getByRole("button", { name: new RegExp(direction, "i") });
  while (await button.isVisible() && await button.isEnabled()) await button.click();
}

async function reveal(page: Page, target: Locator, label: string) {
  if (await target.isVisible()) return;
  const pager = page.getByRole("navigation", { name:label, exact:true });
  await expect(target.or(pager).first()).toBeVisible();
  if (await target.isVisible()) return;
  await edge(pager, "anterior");
  const next = pager.getByRole("button", { name:/próxima/i });
  while (!await target.isVisible() && await next.isEnabled()) await next.click();
  await expect(target).toBeVisible();
}

async function countAcross(pager: Locator, items: Locator) {
  await edge(pager, "anterior");
  const next = pager.getByRole("button", { name:/próxima/i });
  let count = await items.count();
  while (await next.isVisible() && await next.isEnabled()) { await next.click(); count += await items.count(); }
  return count;
}

function bodyOf(state: MockState, path: string, index = -1): Record<string, unknown> {
  const sent = (state.capital?.requests ?? []).filter((entry) => entry.path === path);
  const body = sent.at(index)?.body;
  if (typeof body !== "object" || body === null) throw new Error(`Sem corpo em ${path}.`);
  return Object.fromEntries(Object.entries(body));
}

test("capital: navegação e os três NPCs", async ({ page }) => {
  await mockApi(page, capitalState());
  await page.goto("/");

  if (isSheetLayout(page)) {
    await page.getByRole("button", { name: "Mais" }).click();
    await page.getByRole("dialog", { name: "Mais" }).getByRole("link", { name: "Capital" }).click();
  } else {
    await page.getByRole("navigation", { name: "Principal" }).filter({ visible: true }).getByRole("link", { name: "Capital" }).click();
    await expect(page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Capital" })).toHaveAttribute("aria-current", "page");
  }
  await expect(page).toHaveURL(/\/capital$/);
  const main = page.getByRole("main");
  await expect(page.getByRole("heading", { name: "Capital", level: 1 })).toBeVisible();

  const tabs = main.getByRole("tablist", { name: "NPCs da Capital" });
  await expect(main.getByText("Praça dos Ofícios")).toBeVisible();
  await expect(tabs.getByRole("tab")).toHaveCount(3);
  await expect.poll(() => tabs.locator("img.npc-sprite").evaluateAll((sprites) =>
    sprites.filter((sprite) => sprite instanceof HTMLImageElement && sprite.naturalWidth === 60 && sprite.naturalHeight === 64).length,
  )).toBe(3);
  const feet = await tabs.locator("img.npc-sprite").evaluateAll(sprites => sprites.map(sprite => sprite.getBoundingClientRect().bottom));
  expect(Math.max(...feet) - Math.min(...feet)).toBeLessThanOrEqual(1);
  await expect(tabs.locator("[data-station]")).toHaveCount(3);
  await expect(main.locator("[data-npc-focus]")).toHaveAttribute("data-npc-focus", "ferreiro");
  await expect(tabs.locator(".forge-sparks")).toHaveCSS("animation-play-state", "running");
  await expect(tabs.locator(".coin-glint")).toHaveCSS("animation-play-state", "paused");
  await expect(tabs.getByRole("tab", { name: "Ferreiro" })).toHaveAttribute("aria-selected", "true");
  await expect(main.getByRole("heading", { name: "Ferreiro", level: 2 })).toBeVisible();
  await expect(main.getByRole("radiogroup", { name: "Serviço do Ferreiro" })).toBeVisible();
  await expect(main.getByRole("list", { name: "Equipamentos que podem ser aprimorados" }).getByRole("listitem").first()).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "70-capital-ferreiro");

  // Clicar no próprio personagem funciona, além da placa com seu nome.
  await tabs.getByRole("tab", { name: "Mercador" }).locator(".npc-sprite").click();
  await expect(page).toHaveURL(/npc=mercador/);
  await expect(main.locator("[data-npc-focus]")).toHaveAttribute("data-npc-focus", "mercador");
  await expect(tabs.locator(".coin-glint")).toHaveCSS("animation-play-state", "running");
  await expect(main.getByRole("tabpanel", { name: "Mercador" })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Vender materiais" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "71-capital-mercador");

  await tabs.getByRole("tab", { name: "Vendedor de receitas" }).locator(".npc-sprite").click();
  await expect(page).toHaveURL(/npc=receitas/);
  await expect(main.locator("[data-npc-focus]")).toHaveAttribute("data-npc-focus", "receitas");
  await expect(tabs.locator(".page-edge")).toHaveCSS("animation-play-state", "running");
  await expect(main.getByRole("list", { name: "Receitas à venda" }).getByRole("listitem").first()).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "72-capital-receitas");

  // Setas trocam de NPC, como nas abas das profissões.
  await tabs.getByRole("tab", { name: "Vendedor de receitas" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.getByRole("tab", { name: "Ferreiro" })).toHaveAttribute("aria-selected", "true");
  await expect(tabs.getByRole("tab", { name: "Ferreiro" })).toBeFocused();
  await page.keyboard.press("End");
  await expect(tabs.getByRole("tab", { name: "Vendedor de receitas" })).toBeFocused();
  await expect(main.getByRole("tabpanel", { name: "Vendedor de receitas" })).toBeVisible();
  await page.keyboard.press("Home");
  await expect(tabs.getByRole("tab", { name: "Ferreiro" })).toBeFocused();
  await expect(main.getByRole("tabpanel", { name: "Ferreiro" })).toBeVisible();
});

test("capital: a praça continua interativa com movimento reduzido", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockApi(page, capitalState());
  await openCapital(page, "?npc=receitas");
  const tabs = page.getByRole("tablist", { name: "NPCs da Capital" });
  await expect(tabs.getByRole("tab", { name: "Vendedor de receitas" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".atmosphere i").first()).toBeHidden();
  await expect(tabs.locator(".npc-sprite").first()).toHaveCSS("animation-name", "none");
  await expect(tabs.locator(".page-edge")).toHaveCSS("animation-name", "none");
  await expect(page.locator("[data-npc-focus]")).toHaveAttribute("data-npc-focus", "receitas");
  await tabs.getByRole("tab", { name: "Ferreiro" }).locator(".npc-sprite").click();
  await expect(page.getByRole("tabpanel", { name: "Ferreiro" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("aprimoramento: chance, custo, atributos, falha sem perder nível e sucesso", async ({ page }) => {
  const state = capitalState();
  await mockApi(page, state);
  await openCapital(page);
  const main = page.getByRole("main");
  const row = main.getByRole("listitem").filter({ has: page.getByText("Capelo de ferro") });
  await reveal(page, row, "Equipamentos para aprimorar");
  await expect(row.getByText("+2", { exact: true })).toBeVisible();
  await expect(row.getByText("Equipado por")).toHaveCount(0);
  await row.getByRole("button", { name: "Aprimorar: Capelo de ferro +2" }).click();

  const dialog = page.getByRole("dialog", { name: "Aprimorar: Capelo de ferro" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByTestId("enhancement-level")).toContainText("+2 de +10");
  await expect(dialog.getByRole("heading", { name: "Tentativa para +3" })).toBeVisible();
  await expect(dialog.getByTestId("enhancement-chance")).toHaveText("70% (Alta)");
  await expect(dialog.getByRole("meter", { name: "Chance de sucesso" })).toHaveAttribute("aria-valuenow", "7000");
  await expect(dialog.getByText("Precisa de 12, tem 500.")).toBeVisible();
  await expect(dialog.getByText("Precisa de 3, tem 20.")).toBeVisible();
  await expect(dialog.getByText("Suficiente.")).toHaveCount(2);
  await dialog.getByRole("radiogroup", { name: "Seção do aprimoramento" }).getByText("Item", { exact:true }).click();
  const attributes = dialog.getByRole("table");
  await expect(attributes.getByRole("row", { name: /Defesa física\s*\+27\s*\+28/ })).toBeVisible();
  await dialog.getByRole("button", { name: "Ver tentativa" }).click();
  await expect(dialog.getByTestId("enhancement-risk")).toHaveText(
    "Falhar consome ouro e pó. O item e o nível atual são preservados.",
  );
  await capture(page, "71-aprimoramento-dialogo");

  // Falha: gasta ouro e pó, mantém o nível.
  state.capital?.rolls.push(9_999);
  await dialog.getByRole("button", { name: "Tentar aprimorar para +3" }).click();
  const result = dialog.getByRole("status").filter({ has: page.getByRole("heading", { name: "Falhou" }) });
  await expect(result).toContainText("Capelo de ferro continua em +2: nenhum nível foi perdido.");
  await expect(result).toContainText("Sorteio 9.999 de 10.000; dava certo abaixo de 7.000. Gasto: 12 de ouro e 3 de pó.");
  await dialog.getByRole("button", { name: "Ver tentativa" }).click();
  await expect(dialog.getByTestId("enhancement-level")).toContainText("+2 de +10");
  await expect(dialog.getByText("Precisa de 12, tem 488.")).toBeVisible();
  await expect(dialog.getByText("Precisa de 3, tem 17.")).toBeVisible();
  expect(state.inventory.equipment.find(({ id }) => id === gearIds.cap)?.enhancementLevel).toBe(2);
  await expect(goldBalance(page, "488")).toBeVisible();
  await capture(page, "72-aprimoramento-falha");

  // Nova tentativa, nova chave idempotente.
  state.capital?.rolls.push(0);
  await dialog.getByRole("button", { name: "Tentar aprimorar para +3" }).click();
  await expect(dialog.getByRole("status").filter({ has: page.getByRole("heading", { name: "Sucesso" }) }))
    .toContainText("Capelo de ferro subiu de +2 para +3.");
  await dialog.getByRole("button", { name: "Ver tentativa" }).click();
  await expect(dialog.getByTestId("enhancement-level")).toContainText("+3 de +10");
  await expect(dialog.getByRole("heading", { name: "Tentativa para +4" })).toBeVisible();
  await expect(dialog.getByTestId("enhancement-chance")).toHaveText("55% (Média)");
  const sent = (state.capital?.requests ?? []).filter(({ path }) => path === "/blacksmith/enhancement");
  expect(sent).toHaveLength(2);
  expect(new Set(sent.map(({ key }) => key)).size).toBe(2);
  expect(bodyOf(state, "/blacksmith/enhancement", 0)).toEqual({
    equipmentId: gearIds.cap, expectedTargetLevel: 3, expectedGoldCost: "12", expectedDustCost: "3",
  });

  await dialog.getByRole("button", { name: "Voltar" }).click();
  await expect(row.getByText("+3", { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("aprimoramento: nova tentativa após falha de rede reutiliza a chave; outra tentativa usa chave nova", async ({ page }) => {
  const state = capitalState();
  await mockApi(page, state);
  const keys: (string | undefined)[] = [];
  let dropFirst = true;
  await page.route(/\/api\/blacksmith\/enhancement$/, (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    keys.push(route.request().headers()["idempotency-key"]);
    if (dropFirst) {
      dropFirst = false;
      return route.abort();
    }
    return route.fallback();
  });
  await openCapital(page);
  await reveal(page, page.getByRole("button", { name: "Aprimorar: Capelo de ferro +2" }), "Equipamentos para aprimorar");
  await page.getByRole("button", { name: "Aprimorar: Capelo de ferro +2" }).click();
  const dialog = page.getByRole("dialog", { name: "Aprimorar: Capelo de ferro" });
  await dialog.getByRole("button", { name: "Tentar aprimorar para +3" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Sem conexão com o servidor");
  expect(state.capital?.requests.filter(({ path }) => path === "/blacksmith/enhancement")).toHaveLength(0);

  await dialog.getByRole("button", { name: "Tentar aprimorar para +3" }).click();
  await expect(dialog.getByRole("status").filter({ has: page.getByRole("heading", { name: "Sucesso" }) })).toBeVisible();
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeDefined();
  expect(keys[1]).toBe(keys[0]);

  await dialog.getByRole("button", { name: "Ver tentativa" }).click();
  await dialog.getByRole("button", { name: "Tentar aprimorar para +4" }).click();
  await expect(dialog.getByRole("status").filter({ has: page.getByRole("heading", { name: "Sucesso" }) })).toBeVisible();
  await dialog.getByRole("button", { name: "Ver tentativa" }).click();
  await expect(dialog.getByTestId("enhancement-level")).toContainText("+4 de +10");
  await expect.poll(() => keys.length).toBe(3);
  expect(keys[2]).not.toBe(keys[0]);
});

test("aprimoramento: cotação que mudou é recusada sem custo e recarregada", async ({ page }) => {
  const state = capitalState();
  await mockApi(page, state);
  await openCapital(page);
  await reveal(page, page.getByRole("button", { name: "Aprimorar: Capelo de ferro +2" }), "Equipamentos para aprimorar");
  await page.getByRole("button", { name: "Aprimorar: Capelo de ferro +2" }).click();
  const dialog = page.getByRole("dialog", { name: "Aprimorar: Capelo de ferro" });
  await expect(dialog.getByText("Precisa de 12, tem 500.")).toBeVisible();

  // O servidor passa a cobrar 3 de ouro a mais depois que a cotação foi exibida.
  if (state.capital) state.capital.bump = 3n;
  await dialog.getByRole("button", { name: "Tentar aprimorar para +3" }).click();
  await expect(dialog.getByRole("alert")).toContainText("A cotação mudou");
  await expect(dialog.getByRole("alert")).toContainText("Nada foi gasto. A cotação foi atualizada");
  await expect(dialog.getByText("Precisa de 15, tem 500.")).toBeVisible();
  expect(state.inventory.gold).toBe("500");

  await dialog.getByRole("button", { name: "Tentar aprimorar para +3" }).click();
  await expect(dialog.getByRole("status").filter({ has: page.getByRole("heading", { name: "Sucesso" }) })).toBeVisible();
  expect(bodyOf(state, "/blacksmith/enhancement")).toMatchObject({ expectedGoldCost: "15", expectedTargetLevel: 3 });
  expect(state.inventory.gold).toBe("485");
});

test("aprimoramento: saldo insuficiente e +10 bloqueiam a tentativa", async ({ page }) => {
  const state = capitalState();
  state.inventory = { ...state.inventory, gold: "5" };
  await mockApi(page, state);
  await openCapital(page);
  const main = page.getByRole("main");

  await reveal(page, main.getByRole("button", { name: /Aprimorar: Anel de prata \+10/ }), "Equipamentos para aprimorar");
  await expect(main.getByRole("button", { name: /Aprimorar: Anel de prata \+10/ })).toBeDisabled();
  await expect(main.getByRole("button", { name: /Aprimorar: Anel de prata \+10/ })).toHaveText("Aprimoramento máximo");

  await reveal(page, main.getByRole("button", { name: "Aprimorar: Capelo de ferro +2" }), "Equipamentos para aprimorar");
  await main.getByRole("button", { name: "Aprimorar: Capelo de ferro +2" }).click();
  const dialog = page.getByRole("dialog", { name: "Aprimorar: Capelo de ferro" });
  await expect(dialog.getByText("Faltam 7.")).toBeVisible();
  await expect(dialog.getByRole("alert")).toContainText("Ouro ou pó insuficiente");
  await expect(dialog.getByRole("button", { name: "Tentar aprimorar para +3" })).toBeDisabled();
  await expectNoHorizontalOverflow(page);
  await capture(page, "73-aprimoramento-insuficiente");
  await dialog.getByRole("button", { name: "Voltar" }).click();

  // Pelo inventário: o item em +10 também não abre nova tentativa.
  await page.goto("/inventario");
  await reveal(page, page.getByRole("button", { name: /Anel de prata \+10/ }), "Paginação da bolsa");
  await page.getByRole("button", { name: /Anel de prata \+10/ }).click();
  const item = page.getByRole("dialog", { name: "Anel de prata +10" });
  await expect(item.getByRole("button", { name: "Aprimorar no Ferreiro" })).toBeDisabled();
  await expect(item.getByText("Aprimoramento máximo.")).toBeVisible();
});

test("aprimoramento: item equipado em expedição avisa e encerra a atividade", async ({ page }) => {
  const state = capitalState();
  state.activities = [
    runningActivity(ids.warrior, 0),
    gatheringActivity(ids.mage, "green-fields:silverleaf-meadow", 10 * 60_000),
  ];
  await mockApi(page, state);
  await page.goto("/inventario");
  await reveal(page, page.getByRole("button", { name: /Espada de treino\s*Comum/ }), "Paginação da bolsa");
  await page.getByRole("button", { name: /Espada de treino\s*Comum/ }).click();
  const item = page.getByRole("dialog", { name: "Espada de treino" });
  await expectAdaptiveDialog(page, item);
  await item.getByRole("button", { name: "Aprimorar no Ferreiro" }).click();

  const dialog = page.getByRole("dialog", { name: "Aprimorar: Espada de treino" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByText("Equipado em Guerreiro, mão principal.")).toBeVisible();
  await expect(dialog.getByText(
    "A tentativa encerra a expedição de Guerreiro, mesmo se falhar. Recompensas já obtidas são mantidas.",
  )).toBeVisible();
  await capture(page, "74-aprimoramento-equipado");

  await dialog.getByRole("button", { name: "Tentar aprimorar para +1" }).click();
  await expect(dialog.getByRole("status").filter({ has: page.getByRole("heading", { name: "Sucesso" }) })).toBeVisible();
  expect(state.activities.find(({ characterId }) => characterId === ids.warrior)?.finishedAt).not.toBeNull();
  // O aviso some: a atividade já foi encerrada e o inventário mostra o nível novo.
  await expect(dialog.getByText(/encerra a expedição/)).toHaveCount(0);
  expect(state.inventory.equipment.find(({ id }) => id === ids.sword)?.enhancementLevel).toBe(1);
  await dialog.getByRole("button", { name: "Voltar" }).click();
  await expect(item.getByText("+1", { exact: true }).first()).toBeVisible();
  await item.getByRole("button", { name: "Fechar" }).click();
  await reveal(page, page.getByRole("button", { name: /Espada de treino\s*\+1\s*Comum/ }), "Paginação da bolsa");
  await expect(page.getByRole("button", { name: /Espada de treino\s*\+1\s*Comum/ })).toBeVisible();
});

test("aprimoramento: coleta e fabricação do dono do item não são encerradas nem avisadas", async ({ page }) => {
  const state = capitalState();
  state.activities = [gatheringActivity(ids.mage, "green-fields:silverleaf-meadow", 10 * 60_000)];
  await mockApi(page, state);
  await openCapital(page);
  await reveal(page, page.getByRole("button", { name: "Aprimorar: Cajado de aprendiz" }), "Equipamentos para aprimorar");
  await page.getByRole("button", { name: "Aprimorar: Cajado de aprendiz" }).click();
  const dialog = page.getByRole("dialog", { name: "Aprimorar: Cajado de aprendiz" });
  await expect(dialog.getByText("Equipado em Mago, mão principal.")).toBeVisible();
  await expect(dialog.getByText(/encerra a/)).toHaveCount(0);
  await expect(dialog.getByText("A coleta ou a fabricação de Mago continua.")).toBeVisible();
  await dialog.getByRole("button", { name: /Tentar aprimorar para \+1/ }).click();
  await expect(dialog.getByRole("status").filter({ has: page.getByRole("heading", { name: "Sucesso" }) })).toBeVisible();
  expect(state.activities[0]?.finishedAt).toBeNull();
});

test("itens aprimorados mostram +N no inventário, no espaço e na ficha", async ({ page }) => {
  const state = capitalState();
  state.inventory = {
    ...state.inventory,
    equipment: state.inventory.equipment.map((item) => item.id === ids.boots
      ? { ...item, enhancementLevel: 3, modifiers: modifiersAt(item.modifiers, 3) } : item),
  };
  await mockApi(page, state);
  await page.goto("/inventario");
  await reveal(page, page.getByRole("button", { name: /Capelo de ferro\s*\+2\s*Incomum\s*\+27 Defesa física/ }), "Paginação da bolsa");
  await expect(page.getByRole("button", { name: /Capelo de ferro\s*\+2\s*Incomum\s*\+27 Defesa física/ })).toBeVisible();
  await reveal(page, page.getByRole("button", { name: /Anel de prata\s*\+10/ }), "Paginação da bolsa");
  await expect(page.getByRole("button", { name: /Anel de prata\s*\+10/ })).toBeVisible();
  await reveal(page, page.getByRole("button", { name: /Anel de cobre\s*Comum/ }), "Paginação da bolsa");
  await expect(page.getByRole("button", { name: /Anel de cobre\s*Comum/ })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "75-inventario-aprimorado");

  await page.goto(`/equipe/${ids.warrior}?aba=equipamento`);
  const slot = page.getByRole("button", { name: /Pés\s*Botas de treino\s*\+3/ });
  await expect(slot).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "76-equipamento-aprimorado");
  await slot.click();
  const dialog = page.getByRole("dialog", { name: "Pés" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByText("+3", { exact: true }).first()).toBeVisible();
});

test("reciclagem: seleção manual, prévia do servidor e confirmação", async ({ page }) => {
  const state = capitalState();
  await mockApi(page, state);
  await openCapital(page, "?servico=reciclagem");
  const main = page.getByRole("main");
  const list = main.getByRole("list", { name: "Equipamentos da conta" });

  // Equipados não são selecionáveis.
  const pager = main.getByRole("navigation", { name: /Equipamentos para reciclar/i });
  expect(await countAcross(pager, list.getByRole("listitem").filter({ hasText: "não pode ser reciclado" }))).toBe(3);
  expect(await countAcross(pager, list.locator("input:disabled"))).toBe(3);
  await expect(main.getByTestId("selected-count")).toHaveText("0");
  await expect(main.getByRole("button", { name: "Ver prévia" })).toBeDisabled();
  await expectNoHorizontalOverflow(page);
  await capture(page, "77-reciclagem");

  await reveal(page, list.getByRole("checkbox", { name: "Reciclar: Capelo de ferro +2, Incomum" }), "Equipamentos para reciclar");
  await list.getByRole("checkbox", { name: "Reciclar: Capelo de ferro +2, Incomum" }).check();
  await reveal(page, list.getByRole("checkbox", { name: "Reciclar: Anel de cobre, Comum" }), "Equipamentos para reciclar");
  await list.getByRole("checkbox", { name: "Reciclar: Anel de cobre, Comum" }).check();
  await expect(main.getByTestId("selected-count")).toHaveText("2");
  await expect(main.getByText("1 aprimorado")).toBeVisible();
  await main.getByRole("button", { name: "Ver prévia" }).click();

  const dialog = page.getByRole("dialog", { name: "Reciclar itens escolhidos" });
  await expectAdaptiveDialog(page, dialog);
  const items = dialog.getByRole("list", { name: "Itens a reciclar" });
  await expect(items.getByRole("listitem")).toHaveCount(2);
  const cap = items.getByRole("listitem").filter({ hasText: "Capelo de ferro" });
  await expect(cap).toContainText("Aprimorado: o item e o aprimoramento serão destruídos.");
  await expect(cap).toContainText("8 pó");
  await expect(cap).toContainText("6 base + 2 devolvido");
  await expect(items.getByRole("listitem").filter({ hasText: "Anel de cobre" })).toContainText("3 pó");
  await expect(dialog.getByTestId("recycling-total")).toHaveText("11");
  await expect(dialog.getByText("nunca ouro")).toBeVisible();
  await capture(page, "78-reciclagem-previa");

  await dialog.getByRole("button", { name: "Reciclar 2 itens" }).click();
  await expect(dialog.getByRole("status")).toContainText("2 itens foram destruídos e você recebeu 11 de pó de aprimoramento.");
  expect(state.inventory.stacks.find(({ itemId }) => itemId === "enhancement-dust")?.quantity).toBe("31");
  expect(state.inventory.equipment.some(({ id }) => id === gearIds.cap || id === gearIds.ring)).toBe(false);
  expect(bodyOf(state, "/blacksmith/recycling/confirm")).toEqual({ equipmentIds: [gearIds.cap, gearIds.ring], expectedTotalDust: "11" });
  await dialog.getByRole("button", { name: "Concluir" }).click();
  await expect(main.getByText("Reciclagem concluída. O pó já está no seu inventário.")).toBeVisible();
  await expect(main.getByTestId("selected-count")).toHaveText("0");
  await expect(list.getByRole("listitem").filter({ hasText: "Capelo de ferro" })).toHaveCount(0);
});

test("reciclagem: confirmação recusada porque algo mudou pede nova prévia", async ({ page }) => {
  const state = capitalState();
  await mockApi(page, state);
  await openCapital(page, "?servico=reciclagem");
  const main = page.getByRole("main");
  await reveal(page, main.getByRole("checkbox", { name: "Reciclar: Anel de cobre, Comum" }), "Equipamentos para reciclar");
  await main.getByRole("checkbox", { name: "Reciclar: Anel de cobre, Comum" }).check();
  await reveal(page, main.getByRole("checkbox", { name: "Reciclar: Maça de acólito, Comum" }), "Equipamentos para reciclar");
  await main.getByRole("checkbox", { name: "Reciclar: Maça de acólito, Comum" }).check();
  await main.getByRole("button", { name: "Ver prévia" }).click();
  const dialog = page.getByRole("dialog", { name: "Reciclar itens escolhidos" });
  await expect(dialog.getByRole("list", { name: "Itens a reciclar" }).getByRole("listitem")).toHaveCount(2);

  // Enquanto a prévia está aberta, a maça é equipada por Mago.
  state.inventory = {
    ...state.inventory,
    equipment: state.inventory.equipment.map((item) => item.id === ids.mace ? { ...item, equipped: { characterId: ids.mage, slot: item.slot } } : item),
  };
  await dialog.getByRole("button", { name: "Reciclar 2 itens" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Um dos itens foi equipado. Refaça a prévia.");
  await expect(dialog.getByRole("alert")).toContainText("Nada foi reciclado: refaça a prévia para confirmar de novo.");
  expect(state.inventory.equipment.some(({ id }) => id === gearIds.ring)).toBe(true);
  await capture(page, "79-reciclagem-recusada");

  await dialog.getByRole("button", { name: "Refazer a prévia" }).click();
  await expect(dialog.getByRole("list", { name: "Itens a reciclar" }).getByRole("listitem")).toHaveCount(1);
  await dialog.getByRole("radiogroup", { name: "Itens da prévia de reciclagem" }).getByText(/Excluídos/).click();
  await expect(dialog.getByRole("list", { name: "Itens inelegíveis" })).toContainText("Maça de acólito: Está equipado.");
  await dialog.getByRole("button", { name: "Ver selecionados" }).click();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Reciclar 1 item" }).click();
  await expect(dialog.getByRole("status")).toContainText("1 item foi destruído e você recebeu 3 de pó de aprimoramento.");
});

test("reciclagem: regras salvas são criadas, editadas, executadas com prévia e excluídas", async ({ page }) => {
  const state = capitalState();
  await mockApi(page, state);
  await openCapital(page, "?servico=reciclagem");
  const main = page.getByRole("main");
  await main.getByRole("button", {name:"Regras salvas",exact:true}).click();
  await expect(main.getByText("Nenhuma regra salva ainda.")).toBeVisible();
  await expect(main.getByTestId("rule-count")).toHaveText("0 de 10");

  await main.getByRole("button", { name: "Nova regra" }).click();
  const editor = page.getByRole("dialog", { name: "Nova regra de reciclagem" });
  await expectAdaptiveDialog(page, editor);
  await editor.getByRole("button", { name: "Salvar regra" }).click();
  await expect(editor.getByText("Informe um nome.")).toBeVisible();
  await capture(page, "80-regra-nova");
  await editor.getByLabel("Nome da regra").fill("Comuns leves");
  await editor.getByLabel("Raridade máxima").selectOption("common");
  await editor.getByLabel("Nível mínimo do item, até").fill("5");
  await editor.getByRole("button", { name: "Salvar regra" }).click();
  await expect(editor).toBeHidden();
  const rules = main.getByRole("list", { name: "Regras de reciclagem" });
  await expect(rules.getByRole("listitem")).toHaveCount(1);
  await expect(rules).toContainText("Comuns leves");
  await expect(rules).toContainText("Até Comum, nível mínimo até 5, qualquer espaço, sem aprimorados.");
  await expect(main.getByTestId("rule-count")).toHaveText("1 de 10");
  expect(bodyOf(state, "/blacksmith/recycling/rules")).toEqual({
    name: "Comuns leves", rule: { maxRarity: "common", maxMinimumLevel: 5, includeEnhanced: false },
  });

  // Executar: prévia do servidor, nunca automático. Casam a maça, as botas livres e o anel; o aprimorado fica de fora.
  await rules.getByRole("button", { name: "Executar regra: Comuns leves" }).click();
  const preview = page.getByRole("dialog", { name: "Reciclar: Comuns leves" });
  await expectAdaptiveDialog(page, preview);
  const previewPager = preview.getByRole("navigation", {name:"Itens a reciclar"});
  expect(await countAcross(previewPager, preview.getByRole("list", { name: "Itens a reciclar" }).getByRole("listitem"))).toBe(3);
  await expect(preview.getByRole("list", { name: "Itens a reciclar" })).not.toContainText("Capelo de ferro");
  await expect(preview.getByTestId("recycling-total")).toHaveText("9");
  expect(state.inventory.equipment).toHaveLength(9);
  await capture(page, "81-regra-previa");
  await preview.getByRole("button", { name: "Cancelar" }).click();
  expect(state.inventory.equipment).toHaveLength(9);

  // Editar para incluir Incomum e aprimorados.
  await rules.getByRole("button", { name: "Editar regra: Comuns leves" }).click();
  const edit = page.getByRole("dialog", { name: "Editar regra de reciclagem" });
  await expect(edit.getByLabel("Nome da regra")).toHaveValue("Comuns leves");
  await edit.getByLabel("Raridade máxima").selectOption("uncommon");
  await edit.getByLabel("Espaço do equipamento").selectOption("head");
  await edit.getByRole("checkbox", { name: /Incluir itens aprimorados/ }).check();
  await edit.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(edit).toBeHidden();
  await expect(rules).toContainText("Até Incomum, nível mínimo até 5, cabeça, inclui aprimorados.");
  await rules.getByRole("button", { name: "Executar regra: Comuns leves" }).click();
  await expect(preview.getByRole("list", { name: "Itens a reciclar" }).getByRole("listitem")).toHaveCount(1);
  await expect(preview.getByRole("list", { name: "Itens a reciclar" })).toContainText("Capelo de ferro");
  await expect(preview.getByText("1 item aprimorado nesta prévia.")).toBeVisible();
  await preview.getByRole("button", { name: "Reciclar 1 item" }).click();
  await expect(preview.getByRole("status")).toContainText("1 item foi destruído e você recebeu 8 de pó");
  expect(bodyOf(state, "/blacksmith/recycling/confirm")).toMatchObject({ equipmentIds: [gearIds.cap], rule: { kind: "saved-rule" } });
  await preview.getByRole("button", { name: "Concluir" }).click();

  await rules.getByRole("button", { name: "Excluir regra: Comuns leves" }).click();
  const confirmDelete = page.getByRole("dialog", { name: "Excluir a regra?" });
  await expectAdaptiveDialog(page, confirmDelete);
  await confirmDelete.getByRole("button", { name: "Excluir regra" }).click();
  await expect(confirmDelete).toBeHidden();
  await main.getByRole("button", {name:"Regras salvas",exact:true}).click();
  await expect(main.getByText("Nenhuma regra salva ainda.")).toBeVisible();
  await expect(main.getByTestId("rule-count")).toHaveText("0 de 10");
});

test("reciclagem: limite de 10 regras e lote truncado", async ({ page }) => {
  const state = capitalState();
  const capital = state.capital ?? emptyCapitalMock();
  state.capital = capital;
  const now = new Date().toISOString();
  capital.rules = Array.from({ length: 10 }, (_, index) => ({
    id: `019ac9f1-0000-7000-8000-${String(index + 1).padStart(12, "0")}`, name: `Regra ${index + 1}`,
    rule: { maxRarity: "common" as const, maxMinimumLevel: index + 1, includeEnhanced: false }, createdAt: now, updatedAt: now,
  }));
  // 105 equipamentos comuns livres: a regra casa com mais do que cabe em um lote de 100.
  const extra = Array.from({ length: 105 }, (_, index) => gear({
    id: `019ac9f4-0000-7000-8000-${String(index + 1).padStart(12, "0")}`, definitionId: "training-boots", slot: "feet",
    rarity: "common", minimumLevel: 2, base: [],
  }));
  state.inventory = { ...state.inventory, equipment: [...state.inventory.equipment, ...extra] };
  await mockApi(page, state);
  await openCapital(page, "?servico=reciclagem");
  const main = page.getByRole("main");
  await main.getByRole("button", {name:"Regras salvas",exact:true}).click();
  await expect(main.getByTestId("rule-count")).toHaveText("10 de 10");
  await expect(main.getByRole("button", { name: "Nova regra" })).toBeDisabled();
  await expect(main.getByText("Exclua uma regra para criar outra.")).toBeVisible();
  await expectNoHorizontalOverflow(page);

  await reveal(page, main.getByRole("button", { name: "Executar regra: Regra 10" }), "Regras salvas");
  await main.getByRole("button", { name: "Executar regra: Regra 10" }).click();
  const preview = page.getByRole("dialog", { name: "Reciclar: Regra 10" });
  await expect(preview.getByTestId("recycling-truncated")).toContainText("Esta prévia lista só os primeiros 100");
  const count = await preview.getByRole("list", { name: "Itens a reciclar" }).getByRole("listitem").count();
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThanOrEqual(6);
  const pageCount = Math.ceil(100 / count);
  const batchPager = preview.getByRole("navigation", { name: "Itens a reciclar" });
  await expect(batchPager).toContainText(`Página 1 de ${pageCount}`);
  await batchPager.getByRole("button", { name: /próxima/i }).click();
  await expect(batchPager).toContainText(`Página 2 de ${pageCount}`);
  await expect(preview.getByRole("button", { name: "Reciclar 100 itens" })).toBeEnabled();
  await capture(page, "82-reciclagem-truncada");
});

test("mercador: somente venda, com nova confirmação quando o preço muda", async ({ page }) => {
  const state = capitalState();
  await mockApi(page, state);
  await openCapital(page, "?npc=mercador");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Comprar", exact: true })).toHaveCount(0);
  await expect(main.getByRole("list", { name: "Itens à venda" })).toHaveCount(0);
  await main.getByRole("button", {name:"O que o Mercador compra?"}).click();
  const policies = page.getByRole("dialog",{name:"O que o Mercador compra?"});
  await expect(policies).toContainText("O Mercador não vende itens");
  await policies.getByRole("button", {name:"Fechar"}).click();
  const ore = main.getByRole("listitem").filter({ hasText: "Minério de cobre" });
  await reveal(page, ore, "Materiais para vender");
  await ore.getByRole("button", { name: "Vender: Minério de cobre" }).click();
  const dialog = page.getByRole("dialog", { name: "Confirmar venda" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByTestId("merchant-total")).toHaveText("1 de ouro");
  if (state.capital) state.capital.bump = 1n;
  await dialog.getByRole("button", { name: "Confirmar venda" }).click();
  await expect(dialog.getByText(/Nenhum item foi vendido/)).toBeVisible();
  await expect(dialog.getByTestId("merchant-total")).toHaveText("2 de ouro");
  expect(state.inventory.gold).toBe("500");
  await dialog.getByRole("button", { name: "Confirmar venda" }).click();
  await expect(dialog).toBeHidden();
  await expect(goldBalance(page, "502")).toBeVisible();
  await expect(ore.getByText("Você tem 11.")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("mercador: vende materiais por quantidade e equipamentos livres, com aviso de aprimorados", async ({ page }) => {
  const state = capitalState();
  await mockApi(page, state);
  await openCapital(page, "?npc=mercador");
  const main = page.getByRole("main");

  // Materiais: só os que o Mercador compra (a poção e o pó ficam de fora).
  const stacks = main.getByRole("list", { name: "Materiais que o Mercador compra" });
  await expect(stacks.getByText("Poção de vida menor")).toHaveCount(0);
  await expect(stacks.getByText("Pó de aprimoramento")).toHaveCount(0);
  const ore = stacks.getByRole("listitem").filter({ hasText: "Minério de cobre" });
  await reveal(page, ore, "Materiais para vender");
  await expect(ore.getByText("Você tem 12.")).toBeVisible();
  await ore.getByLabel("Quantidade a vender: Minério de cobre").fill("13");
  await expect(ore.getByText("Informe uma quantidade de 1 a 12.")).toBeVisible();
  await expect(ore.getByRole("button", { name: "Vender: Minério de cobre" })).toBeDisabled();
  await ore.getByRole("button", { name: "Vender tudo: Minério de cobre" }).click();
  await expect(ore.getByLabel("Quantidade a vender: Minério de cobre")).toHaveValue("12");
  await ore.getByLabel("Quantidade a vender: Minério de cobre").fill("5");
  await ore.getByRole("button", { name: "Vender: Minério de cobre" }).click();
  const sale = page.getByRole("dialog", { name: "Confirmar venda" });
  await expectAdaptiveDialog(page, sale);
  await expect(sale.getByTestId("merchant-total")).toHaveText("5 de ouro");
  await sale.getByRole("button", { name: "Confirmar venda" }).click();
  await expect(sale).toBeHidden();
  await expect(main.getByRole("status").filter({ hasText: "Venda concluída: você recebeu 5 de ouro." })).toBeVisible();
  expect(bodyOf(state, "/capital/merchant/sales")).toEqual({ stacks: [{ itemId: "copper-ore", quantity: "5" }], expectedTotalGold: "5" });
  await expect(ore.getByText("Você tem 7.")).toBeVisible();

  // Equipamentos livres: os equipados não aparecem; o aprimorado traz o aviso.
  await page.getByRole("group",{name:"Tipo de venda"}).getByRole("button",{name:"Equipamentos"}).click();
  const gearList = main.getByRole("list", { name: "Equipamentos livres" });
  expect(await countAcross(page.getByRole("navigation",{name:"Equipamentos para vender"}),gearList.getByRole("listitem"))).toBe(6);
  await expect(gearList.getByText("Cajado de aprendiz")).toHaveCount(0);
  await main.getByRole("button",{name:"O que o Mercador compra?"}).click();
  const help = page.getByRole("dialog",{name:"O que o Mercador compra?"});
  await expect(help).toContainText("Os 3 equipados por personagens não aparecem aqui.");
  await help.getByRole("button",{name:/fechar/i}).click();
  const cap = gearList.getByRole("listitem").filter({ hasText: "Capelo de ferro" });
  await reveal(page, cap, "Equipamentos para vender");
  await expect(cap.getByText("Aprimorado: o preço não muda e o aprimoramento se perde.")).toBeVisible();
  await cap.getByRole("checkbox", { name: "Vender: Capelo de ferro +2, Incomum" }).check();
  await reveal(page, gearList.getByRole("checkbox", { name: "Vender: Anel de cobre, Comum" }), "Equipamentos para vender");
  await gearList.getByRole("checkbox", { name: "Vender: Anel de cobre, Comum" }).check();
  await expect(main.getByTestId("sale-count")).toHaveText("2");
  await expect(main.getByText("Total: 21 de ouro.")).toBeVisible();
  await capture(page, "85-mercador-equipamentos");
  await main.getByRole("button", { name: "Vender escolhidos" }).click();
  const equipmentSale = page.getByRole("dialog", { name: "Confirmar venda" });
  await expectAdaptiveDialog(page, equipmentSale);
  await expect(equipmentSale.getByTestId("merchant-enhanced-warning")).toContainText(
    "1 item está aprimorado. O aprimoramento não altera o preço e se perde com a venda",
  );
  await expect(equipmentSale.getByTestId("merchant-total")).toHaveText("21 de ouro");
  await capture(page, "86-mercador-confirmar-venda");
  await equipmentSale.getByRole("button", { name: "Confirmar venda" }).click();
  await expect(equipmentSale).toBeHidden();
  expect(state.inventory.equipment.some(({ id }) => id === gearIds.cap)).toBe(false);
  expect(state.inventory.gold).toBe("526");
  expect(await countAcross(page.getByRole("navigation",{name:"Equipamentos para vender"}),gearList.getByRole("listitem"))).toBe(4);
});

test("vendedor de receitas: estados, compra confirmada e atalho nas profissões", async ({ page }) => {
  const state = capitalState();
  await mockApi(page, state);
  await openCapital(page, "?npc=receitas");
  const main = page.getByRole("main");
  const offers = main.getByRole("list", { name: "Receitas à venda" });
  const hood = offers.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Costurar capuz de linho" }) });
  await reveal(page, hood, "Receitas do vendedor");
  await expect(hood.getByText("À venda", { exact: true })).toBeVisible();
  await expect(hood.getByText("Costura 3", { exact: true })).toBeVisible();
  await expect(hood).toContainText("Capuz de linho (Comum)");
  const unavailable = offers.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Forjar perneiras de malha" }) });
  await reveal(page, unavailable, "Receitas do vendedor");
  await expect(unavailable.getByText("Indisponível", { exact: true })).toBeVisible();
  await expect(unavailable.getByRole("button", { name: "Comprar receita: Forjar perneiras de malha" })).toBeDisabled();
  await expectNoHorizontalOverflow(page);
  await capture(page, "87-receitas-lista");

  await reveal(page, hood, "Receitas do vendedor");
  await hood.getByRole("button", { name: "Comprar receita: Costurar capuz de linho" }).click();
  const dialog = page.getByRole("dialog", { name: "Comprar receita" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByTestId("recipe-price")).toHaveText("60 de ouro");
  await expect(dialog.getByText("comprar não dispensa o nível")).toBeVisible();
  await capture(page, "88-receitas-confirmar");

  // O preço sobe: nada é cobrado e o diálogo mostra o novo valor.
  if (state.capital) state.capital.bump = 5n;
  await dialog.getByRole("button", { name: "Confirmar compra" }).click();
  await expect(dialog.getByRole("alert")).toContainText("O preço mudou");
  await expect(dialog.getByTestId("recipe-price")).toHaveText("65 de ouro");
  expect(state.inventory.gold).toBe("500");
  await dialog.getByRole("button", { name: "Confirmar compra" }).click();
  await expect(dialog).toBeHidden();
  await expect(main.getByRole("status").filter({ hasText: "Receita aprendida: Costurar capuz de linho, por 65 de ouro." })).toBeVisible();
  expect(bodyOf(state, "/capital/recipe-vendor/purchases")).toEqual({ recipeId: "sew-linen-hood", expectedPriceGold: "65" });
  await reveal(page, hood, "Receitas do vendedor");
  await expect(hood.getByText("Conhecida", { exact: true }).first()).toBeVisible();
  await expect(hood.getByRole("button", { name: "Comprar receita: Costurar capuz de linho" })).toBeDisabled();
  await expect(goldBalance(page, "435")).toBeVisible();

  // Em Profissões, a receita comprada passa a ser conhecida e a outra aponta para o Vendedor.
  await page.goto(`/profissoes?personagem=${ids.warrior}&aba=fabricacao`);
  const recipes = page.getByRole("main");
  const catalogMode = recipes.getByLabel("Painel de fabricação");
  await catalogMode.selectOption("filters");
  const byProfession = recipes.getByRole("radiogroup", { name: "Filtrar receitas por profissão" });
  await byProfession.getByText("Costura", { exact: true }).click();
  await catalogMode.selectOption("list");
  await recipes.getByLabel("Receita de fabricação").selectOption({label:"Costurar capuz de linho"});
  const bought = recipes.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Costurar capuz de linho" }) });
  await expect(bought.getByText("Receita conhecida pela conta, mas exige Costura 3 neste personagem (nível atual: 1).")).toBeVisible();
  await catalogMode.selectOption("filters");
  await byProfession.getByText("Ferraria", { exact: true }).click();
  await catalogMode.selectOption("list");
  await recipes.getByLabel("Receita de fabricação").selectOption({label:"Forjar capelo de ferro"});
  const other = recipes.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Forjar capelo de ferro" }) });
  await expect(other.getByText("Ela é vendida pelo Vendedor de receitas da Capital; fabricar exige Ferraria 4.")).toBeVisible();
  await expect(other.getByText("aprendida quando um personagem chega")).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await capture(page, "89-profissoes-receita-npc");
  await other.getByRole("link", { name: "Ir ao Vendedor de receitas" }).click();
  await expect(page).toHaveURL(/\/capital\?npc=receitas$/);
  await expect(page.getByRole("heading", { name: "Vendedor de receitas", level: 2 })).toBeVisible();
});

test("vendedor de receitas: ouro insuficiente bloqueia a compra", async ({ page }) => {
  const state = capitalState();
  state.inventory = { ...state.inventory, gold: "50" };
  await mockApi(page, state);
  await openCapital(page, "?npc=receitas");
  const hood = page.getByRole("main").getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Costurar capuz de linho" }) });
  await reveal(page, hood, "Receitas do vendedor");
  await expect(hood.getByText("Ouro insuficiente: faltam 10.")).toBeVisible();
  await expect(hood.getByRole("button", { name: "Comprar receita: Costurar capuz de linho" })).toBeDisabled();
});

test("capital paginada: mantém a seleção entre páginas e recua quando a venda esvazia a última", async ({ page }) => {
  const state = capitalState();
  const more = Array.from({ length: 3 }, (_, i) => gear({
    id: `019ac9f7-0000-7000-8000-${String(i + 1).padStart(12, "0")}`,
    definitionId: "training-boots", slot: "feet", rarity: "common", minimumLevel: 2, base: [],
  }));
  state.inventory = { ...state.inventory, equipment: [...state.inventory.equipment, ...more] };
  await mockApi(page, state);
  await openCapital(page, "?npc=mercador");
  await page.getByRole("group",{name:"Tipo de venda"}).getByRole("button",{name:"Equipamentos"}).click();
  const pager = page.getByRole("navigation", { name: /Equipamentos para vender/i });
  const list = page.getByRole("list", { name: "Equipamentos livres" });
  await expect(list.getByRole("listitem").first()).toBeVisible();
  await list.getByRole("checkbox").first().check();
  await edge(pager, "próxima");
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await list.getByRole("checkbox").check();
  await expect(page.getByTestId("sale-count")).toHaveText("2");
  await expectNoHorizontalOverflow(page);
  await page.getByRole("button", { name: "Vender escolhidos" }).click();
  const sale = page.getByRole("dialog", { name: "Confirmar venda" });
  await expect(sale.getByRole("listitem")).toHaveCount(2);
  await sale.getByRole("button", { name: "Confirmar venda" }).click();
  await expect(sale).toBeHidden();
  await expect(pager.getByRole("button",{name:/próxima/i})).toBeDisabled();
  expect(await countAcross(pager,list.getByRole("listitem"))).toBe(7);
});

test("capital paginada: filtro do Ferreiro volta para o início", async ({ page }) => {
  await mockApi(page, capitalState());
  await openCapital(page);
  const pager = page.getByRole("navigation", { name: /Equipamentos para aprimorar/i });
  const list = page.getByRole("list", { name: "Equipamentos que podem ser aprimorados" });
  await expect(list.getByRole("listitem").first()).toBeVisible();
  await edge(pager, "próxima");
  const search = page.getByRole("searchbox", { name: "Buscar equipamento por nome" });
  await search.fill("  CAPÊLO ");
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await list.getByRole("button", {name: "Aprimorar: Capelo de ferro +2"}).click();
  await expect(page.getByRole("dialog", {name:"Aprimorar: Capelo de ferro"})).toBeVisible();
  await page.keyboard.press("Escape");
  await search.fill("inexistente");
  await expect(page.getByText("Nenhum equipamento com esse nome.")).toBeVisible();
  await search.fill("");
  const filters = page.getByRole("radiogroup", { name: "Filtrar equipamentos" });
  await filters.getByText("Livres", { exact: true }).click();
  await expect(list.getByText(/Equipado por/)).toHaveCount(0);
  await filters.getByText("Todos", { exact: true }).click();
  await expect(list.getByRole("listitem").first()).toBeVisible();
  if (await pager.isVisible()) await expect(pager.getByRole("button", { name: /anterior/i })).toBeDisabled();
});

test("oficina lotada: busca local encontra uma peça específica entre 3.570", async ({ page }, info) => {
  const state = capitalState();
  const base = state.inventory.equipment.find(item => item.id === ids.sword)!;
  state.inventory.equipment = [...state.inventory.equipment, ...Array.from({ length: 3570 - state.inventory.equipment.length }, (_, index) => ({
    ...base, id: `019ad086-0000-7000-8000-${String(index).padStart(12, "0")}`, equipped: null,
  }))];
  await mockApi(page, state);
  await openCapital(page);
  const list = page.getByRole("list", { name: "Equipamentos que podem ser aprimorados" });
  await expect(list.getByRole("listitem").first()).toBeVisible();
  if ((page.viewportSize()?.width ?? 0) >= 1280) {
    await expect.poll(() => list.getByRole("listitem").count()).toBeGreaterThan(2);
  }
  const panel = page.locator("[data-panel-scroll]");
  const geometry = await panel.evaluate(el => ({ x: el.scrollWidth - el.clientWidth, y: el.scrollHeight - el.clientHeight,
    panel: el.getBoundingClientRect().toJSON(), content: Array.from(el.querySelectorAll(".plaza, .service-panel, .forge-list, .item-pagination")).map(node => [node.className, node.getBoundingClientRect().toJSON()]) }));
  expect(Math.max(geometry.x, geometry.y), JSON.stringify(geometry)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: info.outputPath("oficina-lotada.png"), animations: "disabled" });
  await page.getByRole("searchbox", { name: "Buscar equipamento por nome" }).fill("capelo");
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await list.getByRole("button", { name: "Aprimorar: Capelo de ferro +2" }).click();
  await expect(page.getByRole("dialog", { name: "Aprimorar: Capelo de ferro" })).toBeVisible();
});

test("capital paginada: materiais e receitas continuam acessíveis além das primeiras oito linhas", async ({ page }) => {
  const state = capitalState();
  const catalog = capitalOf(state);
  const stacks = Array.from({ length: 9 }, (_, i) => ({ itemId: `material-teste-${i + 1}`, quantity: "10" }));
  state.inventory = { ...state.inventory, stacks: [...state.inventory.stacks, ...stacks] };
  await mockApi(page, state);
  await page.route("**/api/capital", (route) => route.fulfill({ json: {
    ...catalog, merchant: { ...catalog.merchant, stackPurchases: stacks.map(({ itemId }) => ({ itemId, priceGold: "1" })) },
    recipeVendor: { offers: stacks.map((_, i) => ({
      recipeId: `receita-teste-${i + 1}`, professionId: "tailoring", priceGold: "10", minimumLevel: i + 1, available: true, known: false,
    })) },
  } }));
  await openCapital(page, "?npc=mercador");
  const materials = page.getByRole("list", { name: "Materiais que o Mercador compra" });
  const materialPager = page.getByRole("navigation", { name: "Materiais para vender" });
  await expect(materials.getByRole("listitem").first()).toBeVisible();
  await materials.getByRole("textbox").first().fill("4");
  await edge(materialPager, "próxima");
  await expect(materials.getByRole("listitem")).toHaveCount(1);
  await edge(materialPager, "anterior");
  await expect(materials.getByRole("textbox").first()).toHaveValue("4");
  await page.getByRole("tab", { name: "Vendedor de receitas" }).click();
  const recipes = page.getByRole("list", { name: "Receitas à venda" });
  await expect(recipes.getByRole("listitem").first()).toBeVisible();
  await edge(page.getByRole("navigation", {name:"Receitas do vendedor"}),"próxima");
  await expect(recipes.getByRole("listitem")).toHaveCount(1);
  await expect(recipes.getByText("Costura 9", { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
