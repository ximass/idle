import type { EquipmentInstance } from "@medieval-rpg/contracts";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow, isSheetLayout } from "./helpers";
import { ids, mockApi, populatedState, runningActivity } from "./mock-api";

/** Abaixo de 48rem a linha abre o diálogo de detalhes; a partir daí, a troca acontece na própria prévia. */
async function openChoice(page: Page, slot: Locator, row: Locator, itemName: string): Promise<Locator> {
  await row.click();
  return isSheetLayout(page)
    ? page.getByRole("dialog", { name: itemName, exact: true })
    : slot.getByRole("region", { name: "Prévia do equipamento" });
}

/** Pés do Guerreiro: a peça atual dá +20 Vida máxima e +4 Defesa física. */
function gearState() {
  const state = populatedState();
  const base = state.inventory.equipment.find((item) => item.id === ids.bootsSpare);
  if (!base) throw new Error("Fixture sem botas livres.");
  const piece = (index: number, changes: Partial<EquipmentInstance>): EquipmentInstance => ({
    ...base, id: `019ac9ef-0000-7000-8000-${String(400 + index).padStart(12, "0")}`, ...changes,
  });
  const modifiers = (maxHp: number, physicalDefense: number, magicDefense = 0): EquipmentInstance["modifiers"] => [
    { kind: "flat", stat: "maxHp", amount: maxHp }, { kind: "flat", stat: "physicalDefense", amount: physicalDefense },
    ...(magicDefense ? [{ kind: "flat", stat: "magicDefense", amount: magicDefense } as const] : []),
  ];
  const better = piece(1, { rarity: "epic", minimumLevel: 3, modifiers: modifiers(47, 9, 10) });
  const worse = piece(2, { rarity: "epic", minimumLevel: 4, modifiers: modifiers(10, 4) });
  const equal = piece(3, { rarity: "epic", minimumLevel: 4, enhancementLevel: 2, modifiers: modifiers(20, 4) });
  state.inventory = { ...state.inventory, equipment: [...state.inventory.equipment, better, worse, equal] };
  return { state, base, piece, better, worse, equal };
}

async function openFeet(page: Page, characterId: string): Promise<Locator> {
  await page.goto(`/equipe/${characterId}?aba=equipamento`);
  await page.getByRole("button", { name: /^Pés/ }).click();
  return page.getByRole("dialog", { name: "Pés", exact: true });
}

const gains = "+27 Vida máxima, +5 Defesa física, +10 Defesa mágica";

test("ficha: cada linha mostra a diferença, com desempate por nível e aprimoramento", async ({ page }) => {
  const { state } = gearState();
  await mockApi(page, state);
  const dialog = await openFeet(page, ids.warrior);
  const rows = dialog.getByRole("list", { name: "Equipamentos livres" }).getByRole("button");
  await expect(rows.nth(0)).toContainText("Botas de treino +2");
  await expect(rows.nth(0)).toContainText("sem alteração");
  await expect(rows.nth(1).locator(".diff")).toHaveText("-10 Vida máxima");
  await expect(rows.nth(1).getByText("-10 Vida máxima")).toHaveClass(/text-ember/);
  await expect(rows.nth(2).locator(".diff")).toHaveText(gains);
  await expect(rows.nth(2).getByText("+27 Vida máxima")).toHaveClass(/text-moss/);
  await expectNoHorizontalOverflow(page);
  await capture(page, "slot-diferencas");

  const target = await openChoice(page, dialog, rows.nth(2), "Botas de treino");
  await expect(target.getByText(/Em relação ao atual:/)).toHaveText(`Em relação ao atual: ${gains}`);
  await capture(page, "slot-diferencas-escolha");

  // Sem peça atual, a linha mostra os bônus do próprio item.
  const mage = await openFeet(page, ids.mage);
  await expect(mage.getByRole("list", { name: "Equipamentos livres" }).getByRole("button").nth(1).locator(".diff"))
    .toHaveText("+20 Vida máxima, +4 Defesa física");
});

test("ficha no desktop: o clique fixa a prévia e o botão troca sem segundo diálogo", async ({ page }) => {
  test.skip(isSheetLayout(page), "A prévia ao lado da lista começa em 48rem.");
  const { state, piece, better } = gearState();
  const foreign = piece(4, { rarity: "legendary", classes: ["mage"] });
  state.inventory = { ...state.inventory, equipment: [...state.inventory.equipment, foreign,
    ...Array.from({ length: 6 }, (_, index) => piece(10 + index, {}))] };
  state.activities = [runningActivity(ids.warrior, 6000)];
  await mockApi(page, state);
  const dialog = await openFeet(page, ids.warrior);
  const rows = dialog.getByRole("list", { name: "Equipamentos livres" }).getByRole("button");
  const preview = dialog.getByRole("region", { name: "Prévia do equipamento" });
  const comparison = preview.getByText(/Em relação ao atual:/);
  const swap = preview.getByRole("button", { name: "Trocar por este" });
  const chosen = rows.filter({ hasText: gains });

  await chosen.click();
  await rows.nth(0).hover();
  await expect(chosen).toHaveAttribute("aria-current", "true");
  await expect(comparison).toHaveText(`Em relação ao atual: ${gains}`);
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(preview.getByText("A troca encerra a atividade em andamento.")).toBeVisible();
  await expect(swap).toBeInViewport();
  await capture(page, "slot-previa-fixada");

  // A escolha continua na prévia em outra página.
  await dialog.getByRole("navigation", { name: "Paginação dos equipamentos livres" }).getByRole("button", { name: /próxima/i }).click();
  await expect(comparison).toHaveText(`Em relação ao atual: ${gains}`);

  // Fora dos filtros, a escolha sai da prévia; item de outra classe mostra o motivo e não oferece a troca.
  await dialog.getByRole("searchbox").fill("ausente");
  await expect(preview).toHaveCount(0);
  await dialog.getByRole("searchbox").fill("");
  await rows.filter({ hasText: "Outra classe" }).or(rows.nth(0)).first().waitFor();
  await dialog.getByRole("navigation", { name: "Paginação dos equipamentos livres" }).getByRole("button", { name: /próxima/i }).click();
  await rows.filter({ hasText: "Outra classe" }).click();
  await expect(preview.getByText("Não serve para Guerreiro.")).toBeVisible();
  await expect(preview.getByRole("button")).toHaveCount(0);

  await dialog.getByRole("navigation", { name: "Paginação dos equipamentos livres" }).getByRole("button", { name: /anterior/i }).click();
  await chosen.click();
  await swap.click();
  await expect(dialog).toBeHidden();
  expect(state.inventory.equipment.find((item) => item.equipped?.characterId === ids.warrior && item.slot === "feet")?.id).toBe(better.id);
});

test("ficha no desktop: teclado seleciona a linha e alcança o botão da prévia", async ({ page }) => {
  test.skip(isSheetLayout(page), "A prévia ao lado da lista começa em 48rem.");
  const { state, worse } = gearState();
  await mockApi(page, state);
  const dialog = await openFeet(page, ids.warrior);
  const rows = dialog.getByRole("list", { name: "Equipamentos livres" }).getByRole("button");
  const preview = dialog.getByRole("region", { name: "Prévia do equipamento" });
  await rows.nth(2).focus();
  await expect(preview.getByText(/Em relação ao atual:/)).toHaveText(`Em relação ao atual: ${gains}`);
  await rows.nth(1).focus();
  await page.keyboard.press("Enter");
  const swap = preview.getByRole("button", { name: "Trocar por este" });
  // Passar pelas outras linhas com Tab não muda a escolha já ativada.
  for (let step = 0; step < 10 && !await swap.evaluate((element) => element === document.activeElement); step++) {
    await page.keyboard.press("Tab");
  }
  await expect(swap).toBeFocused();
  await expect(preview.getByText(/Em relação ao atual:/)).toHaveText("Em relação ao atual: -10 Vida máxima");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  expect(state.inventory.equipment.find((item) => item.equipped?.characterId === ids.warrior && item.slot === "feet")?.id).toBe(worse.id);
});

test("ficha: linhas com vários bônus cabem no diálogo sem rolagem", async ({ page }) => {
  const { state, piece } = gearState();
  const many: EquipmentInstance["modifiers"] = [
    { kind: "flat", stat: "maxHp", amount: 147 }, { kind: "flat", stat: "maxMp", amount: 38 },
    { kind: "flat", stat: "physicalDefense", amount: 19 }, { kind: "flat", stat: "magicDefense", amount: 16 },
    { kind: "flat", stat: "attackSpeedBonusBps", amount: 1250 },
  ];
  state.inventory = { ...state.inventory, equipment: [...state.inventory.equipment,
    ...Array.from({ length: 9 }, (_, index) => piece(20 + index, { rarity: "legendary", enhancementLevel: 10, modifiers: many }))] };
  state.activities = [runningActivity(ids.warrior, 6000)];
  await mockApi(page, state);
  const dialog = await openFeet(page, ids.warrior);
  const sizes = isSheetLayout(page) ? [[320, 640], [390, 844]] : [[1280, 800], [1280, 620], [768, 1024]];
  for (const [width = 0, height = 0] of sizes) {
    await page.setViewportSize({ width, height });
    await expect(dialog.getByRole("list", { name: "Equipamentos livres" }).getByRole("button").first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: test.info().outputPath(`slot-${width}x${height}.png`), animations: "disabled" });
    const overflow = await dialog.locator("[data-dialog-body]").first().evaluate((element) =>
      [element.scrollHeight - element.clientHeight, element.scrollWidth - element.clientWidth]);
    expect(overflow, `${width}x${height}`).toEqual([0, 0]);
  }
});

test("ficha: equipa a instância escolhida na segunda página e reabre na primeira", async ({ page }) => {
  const state = populatedState();
  const base = state.inventory.equipment.find((item) => item.id === ids.bootsSpare);
  if (!base) throw new Error("Fixture sem botas livres.");
  const extras = Array.from({ length: 8 }, (_, index) => ({
    ...base, id: `019ac9ef-0000-7000-8000-${String(100 + index).padStart(12, "0")}`,
  }));
  state.inventory = { ...state.inventory, equipment: [...state.inventory.equipment, ...extras] };
  await mockApi(page, state);
  await page.goto(`/equipe/${ids.mage}?aba=equipamento`);
  await page.getByRole("button", { name: /Pés.*Vazio/ }).click();
  const dialog = page.getByRole("dialog", { name: "Pés" });
  const pager = dialog.getByRole("navigation", { name: "Paginação dos equipamentos livres" });
  const choices = dialog.getByRole("list", { name: "Equipamentos livres" }).getByRole("button");
  const perPage = await choices.count();
  expect(perPage).toBeGreaterThan(0);
  expect(perPage).toBeLessThan(8);
  const next = pager.getByRole("button", { name: /próxima/i });
  for (let position = 1; position < Math.ceil(9 / perPage); position++) await next.click();
  await expect(choices).toHaveCount((9 - 1) % perPage + 1);
  await expectNoHorizontalOverflow(page);
  const target = await openChoice(page, dialog, choices.last(), "Botas de treino");
  await target.getByRole("button", { name: "Equipar", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(state.inventory.equipment.find((item) => item.equipped?.characterId === ids.mage && item.slot === "feet")?.id).toBe(extras[7]?.id);
  await page.getByRole("button", { name: /Pés.*Botas de treino/ }).click();
  await expect(pager.getByRole("button", { name: /anterior/i })).toBeDisabled();
  await expect(choices).toHaveCount(perPage);
});

test("ficha: o detalhe mantém a instância ao reduzir a quantidade de itens por página", async ({ page }, info) => {
  test.skip(!info.project.name.startsWith("desktop"), "A transição começa com a página alta.");
  // Abaixo de 48rem (diálogo de detalhes), mas alta e larga o bastante para a lista maior.
  await page.setViewportSize({ width: 700, height: 900 });
  const state = populatedState();
  const base = state.inventory.equipment.find(({ id }) => id === ids.bootsSpare);
  if (!base) throw new Error("Fixture sem botas livres.");
  const extras = Array.from({ length: 9 }, (_, index) => ({
    ...base, id: `019ac9ef-0000-7000-8000-${String(300 + index).padStart(12, "0")}`,
    enhancementLevel: index + 1,
  }));
  state.inventory = { ...state.inventory, equipment: [...state.inventory.equipment, ...extras] };
  await mockApi(page, state);
  await page.goto(`/equipe/${ids.mage}?aba=equipamento`);
  await page.getByRole("button", { name: /Pés.*Vazio/ }).click();
  const dialog = page.getByRole("dialog", { name: "Pés", exact: true });
  const list = dialog.getByRole("list", { name: "Equipamentos livres" });
  await list.getByRole("button", { name: /Botas de treino \+6\b/ }).click();
  const detail = page.getByRole("dialog", { name: /^Botas de treino/ });
  await expect(detail).toBeVisible();
  await page.setViewportSize({ width: 320, height: 640 });
  // A lista fica inerte atrás do diálogo; examine as linhas montadas após o redimensionamento.
  await expect(page.locator('ul[aria-label="Equipamentos livres"] li').filter({ hasText: /Botas de treino\s*\+6\b/ })).toHaveCount(0);
  await detail.getByRole("button", { name: "Equipar", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(state.inventory.equipment.find(item => item.equipped?.characterId === ids.mage && item.slot === "feet")?.id)
    .toBe(extras[5]?.id);
});

test("ficha: prioriza compatibilidade antes da raridade e permite inspecionar sem trocar", async ({ page }) => {
  if ((page.viewportSize()?.width ?? 0) === 1280) await page.setViewportSize({ width:1280,height:620 });
  const state = populatedState();
  const base = state.inventory.equipment.find(i => i.id === ids.bootsSpare)!;
  const extra = [
    { ...base, id:"019ac9ef-0000-7000-8000-000000000200", rarity:"legendary" as const, classes:["mage" as const] },
    { ...base, id:"019ac9ef-0000-7000-8000-000000000201", rarity:"epic" as const, minimumLevel:99 },
    { ...base, id:"019ac9ef-0000-7000-8000-000000000202", rarity:"rare" as const },
  ];
  state.inventory = {...state.inventory,equipment:[...extra,...state.inventory.equipment]};
  await mockApi(page,state);
  await page.goto(`/equipe/${ids.warrior}?aba=equipamento`);
  await page.getByRole("button",{name:/Pés.*Botas de treino/}).click();
  const dialog=page.getByRole("dialog",{name:"Pés"});
  const list=dialog.getByRole("list",{name:"Equipamentos livres"});
  const rows=list.getByRole("button");
  await expect(rows.nth(0)).toContainText(/Rar.*Equipável/);
  await expect(rows.nth(1)).toContainText(/Comum.*Equipável/);
  await expect(rows.nth(2)).toContainText("Nível insuficiente");
  await expectNoHorizontalOverflow(page);
  await capture(page,"slot-lista-priorizada");
  const detail=await openChoice(page,dialog,rows.first(),"Botas de treino");
  await expect(detail.getByRole("button",{name:"Trocar por este"})).toBeVisible();
  await capture(page,"slot-lista-detalhe");
  if (isSheetLayout(page)) await detail.getByRole("button",{name:"Voltar à lista"}).click();
  await dialog.getByRole("checkbox").check();
  await expect(dialog.getByText("Livres no inventário · 3")).toBeVisible();
  await dialog.getByRole("searchbox").fill("ausente");
  await expect(dialog.getByText("Nenhum item corresponde aos filtros.")).toBeVisible();
  expect(state.inventory.equipment.find(x=>x.id===ids.boots)?.equipped?.characterId).toBe(ids.warrior);
});

test("bolsa: percorre páginas, abre um item da última e reinicia ao filtrar ou reordenar", async ({ page }) => {
  const state = populatedState();
  const extra = Array.from({ length: 43 }, (_, index) => ({
    id: `019ac9ee-0000-7000-8000-${String(index).padStart(12, "0")}`,
    definitionId: "removed-sword", definitionVersion: "inventory-9.9.9",
    rarity: "rare" as const, enhancementLevel: 0, equipped: null,
  }));
  state.inventory = { ...state.inventory, unavailableEquipment: extra };
  await mockApi(page, state);
  await page.goto("/inventario");
  const grid = page.getByRole("list", { name: "Itens na bolsa" });
  const cards = grid.getByRole("button");
  const pager = page.getByRole("navigation", { name: "Paginação da bolsa" });
  const previous = pager.getByRole("button", { name: /anterior/i });
  const next = pager.getByRole("button", { name: /próxima/i });
  await expect(page.getByText("51 itens encontrados")).toBeVisible();
  await expect(cards.first()).toBeVisible();
  const capacity = await cards.count();
  expect(capacity).toBeGreaterThan(0);
  expect(capacity).toBeLessThanOrEqual(24);
  await expect(previous).toBeDisabled();
  let count = capacity;
  while (await next.isEnabled()) {
    await next.click();
    count += await cards.count();
  }
  expect(count).toBe(51);
  await expect(next).toBeDisabled();
  await expectNoHorizontalOverflow(page);
  await capture(page, "bolsa-paginada");
  const tusks = grid.getByRole("button", { name: /Presa de javali/ });
  await tusks.click();
  await expect(page.getByRole("dialog", { name: "Presa de javali" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tusks).toBeVisible();
  await previous.click();
  await expect(cards).toHaveCount(capacity);
  await page.getByRole("combobox", { name: "Ordenar equipamentos" }).selectOption("rarity");
  await expect(previous).toBeDisabled();
  await expect(cards.first()).toHaveAccessibleName(/Item indisponível/);
  await next.click();
  await page.getByRole("combobox", { name: "Raridade" }).selectOption("rare");
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(cards).toHaveCount(Math.min(capacity, 43 - capacity));
  await page.getByText("Materiais", { exact: true }).click();
  await expect(page.getByText("Nenhum item corresponde aos filtros selecionados.")).toBeVisible();
  await expect(pager).toHaveCount(0);
  await page.getByRole("combobox", { name: "Raridade" }).selectOption("all");
  await expect(cards).toHaveCount(2);
  await expect(pager).toHaveCount(0);
});

test("bolsa: grade de espaços compactos, quantidade e detalhes acessíveis", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/inventario");

  const bag = page.getByRole("list", { name: "Itens na bolsa" });
  const sword = bag.getByRole("button", { name: /Espada de treino Comum.*Com Guerreiro/ });
  const tusks = bag.getByRole("button", { name: /Presa de javali 14 unidades/ });
  await expect(page.getByText("8 itens encontrados")).toBeVisible();
  await expect(sword.getByText("Comum")).toBeVisible();
  await expect(sword.getByText("Equipado", { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);

  const boxes = await Promise.all(
    (await bag.getByRole("button").all()).slice(0, 3).map((button) => button.boundingBox()),
  );
  const [first, second, third] = boxes;
  if (!first || !second || !third) throw new Error("Espaços da bolsa não foram desenhados.");
  expect(second.y).toBe(first.y);
  expect(third.y).toBe(first.y);
  expect(first.height).toBeLessThan(144);
  await capture(page, "bolsa-espacos");

  await sword.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Espada de treino" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog).toContainText("Guerreiro");
  await page.keyboard.press("Escape");
  if (!await tusks.isVisible()) {
    await page.getByRole("navigation", { name: "Paginação da bolsa" }).getByRole("button", { name: /próxima/i }).click();
  }
  await expect(tusks.getByText("×14", { exact: true })).toBeVisible();
});

test("bolsa: encontra a pilha pelo nome sem percorrer páginas e recupera a busca vazia", async ({ page }, info) => {
  if (info.project.name === "desktop-1280") await page.setViewportSize({ width: 1280, height: 620 });
  const state = populatedState();
  const base = state.inventory.equipment[0]!;
  state.inventory = { ...state.inventory, equipment: [...state.inventory.equipment, ...Array.from({ length: 28 }, (_, i) => ({
    ...base, id: `019ad002-0000-7000-8000-${String(i).padStart(12, "0")}`, equipped: null,
  }))] };
  await mockApi(page, state);
  await page.goto("/inventario");
  const search = page.getByRole("searchbox", { name: "Buscar item na bolsa" });
  await expect(page.getByText("36 itens encontrados")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const panel = page.locator("[data-panel-scroll]");
  expect(await panel.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: info.outputPath("bolsa.png") });
  await search.fill(" PRÊSA ");
  await expect(page.getByText("1 item encontrado")).toBeVisible();
  await page.getByRole("button", { name: /Presa de javali/ }).click();
  const dialog = page.getByRole("dialog", { name: "Presa de javali" });
  await expect(dialog.getByText("14 unidades")).toBeVisible();
  await page.screenshot({ path: info.outputPath("detalhe.png"), animations: "disabled" });
  await page.keyboard.press("Escape");
  await search.fill("inexistente");
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  await expect(search).toHaveValue("");
  await expect(page.getByText("36 itens encontrados")).toBeVisible();
});

test("bolsa: comparar não troca; cancelar mantém a expedição e confirmar equipa só a instância clicada", async ({ page }) => {
  const state = populatedState();
  const run = runningActivity(ids.mage, 6000);
  state.activities = [run];
  const writes: string[] = [];
  page.on("request", req => { if (["DELETE", "PUT"].includes(req.method()) && req.url().includes("/equipment/")) writes.push(req.method()); });
  await mockApi(page, state);
  await page.goto("/inventario");
  await page.getByRole("list", { name: "Itens na bolsa" }).getByRole("button", { name: /Botas de treino.*livre/i }).click();
  const dialog = page.getByRole("dialog", { name: "Botas de treino" });
  const mage = dialog.locator(`[data-compare-hero="${ids.mage}"]`);
  await expect(mage).toContainText("Espaço vazio");
  await expect(dialog.locator(`[data-compare-hero="${ids.warrior}"]`)).toContainText("Botas de treino");
  await mage.getByRole("button", { name: "Equipar", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Encerrar a atividade?" });
  await confirm.getByRole("button", { name: "Cancelar" }).click();
  expect(writes).toEqual([]);
  expect(state.activities[0]?.finishedAt).toBeNull();
  await mage.getByRole("button", { name: "Equipar", exact: true }).click();
  await confirm.getByRole("button", { name: "Encerrar e equipar" }).click();
  await expect(mage.getByRole("button", { name: "Remover de Mago" })).toBeVisible();
  expect(writes).toEqual(["PUT"]);
  expect(state.inventory.equipment.find(i => i.id === ids.bootsSpare)?.equipped?.characterId).toBe(ids.mage);
  expect(state.inventory.equipment.find(i => i.id === ids.boots)?.equipped?.characterId).toBe(ids.warrior);
  await mage.getByRole("button", { name: "Remover de Mago" }).click();
  await expect(mage.getByRole("button", { name: "Equipar", exact: true })).toBeVisible();
  expect(writes).toEqual(["PUT", "DELETE"]);
});
