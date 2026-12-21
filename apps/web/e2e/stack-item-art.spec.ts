import { expect, test, type Locator } from "@playwright/test";
import { itemPresentation, stackableItemIds } from "../src/content/labels";
import { expectNoHorizontalOverflow } from "./helpers";
import { emptyMarketMock, stackListing } from "./market-fixture";
import { ids, mockApi, populatedState, runningActivity } from "./mock-api";

async function artwork(icon: Locator): Promise<{ id: string; src: string; size: number }[]> {
  await expect(icon.first()).toBeVisible();
  await expect.poll(() => icon.evaluateAll(images => images.every(el =>
    el instanceof HTMLImageElement && el.complete && el.naturalWidth === 24 && el.naturalHeight === 24),
  )).toBe(true);
  return icon.evaluateAll(images => images.flatMap(el => el instanceof HTMLImageElement && el.dataset.itemArt
    ? [{ id: el.dataset.itemArt, src: el.currentSrc, size: el.getBoundingClientRect().width }] : []));
}

test("cada empilhável usa a própria ilustração na Bolsa", async ({ page }, info) => {
  const itemIds = stackableItemIds();
  expect(itemIds).toHaveLength(28);
  if (info.project.name === "desktop-1280") await page.setViewportSize({ width: 1280, height: 620 });
  const state = populatedState();
  state.inventory = { ...state.inventory, stacks: itemIds.map(itemId => ({ itemId, quantity: "7" })), equipment: [] };
  await mockApi(page, state);
  await page.goto("/inventario");
  const list = page.getByRole("list", { name: "Itens na bolsa" });
  const next = page.getByRole("navigation", { name: "Paginação da bolsa" }).getByRole("button", { name: /próxima/i });
  const seen = new Map<string, string>();
  await page.evaluate(() => document.fonts.ready);
  for (let index = 1; index <= itemIds.length; index++) {
    for (const icon of await artwork(list.locator("img[data-item-art]"))) {
      expect(icon.size, icon.id).toBe(24);
      expect(seen.has(icon.id), icon.id).toBe(false);
      seen.set(icon.id, icon.src);
      await expect(list.getByRole("button", { name: new RegExp(itemPresentation(icon.id).name) })).toBeVisible();
    }
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: info.outputPath(`bolsa-empilhaveis-${index}.png`), animations: "disabled" });
    if (await next.count() === 0 || !await next.isEnabled()) break;
    await next.click();
  }
  expect([...seen.keys()].sort()).toEqual(itemIds.sort());
  expect(new Set(seen.values()).size).toBe(itemIds.length);
});

test("a mesma arte chega aos drops, ao anúncio e ao detalhe do item", async ({ page }, info) => {
  const itemId = "ancient-tusk-fragment";
  const state = populatedState();
  state.inventory = { ...state.inventory, stacks: [{ itemId, quantity: "2" }], equipment: [] };
  const run = runningActivity(ids.warrior, 6000);
  state.drops = [{
    id: "019ad100-0000-7000-8000-000000000031", kind: "stack", itemId, quantity: "2", activityId: run.id,
    locationId: "green-fields", recordedAt: "2026-01-01T12:00:00.000Z",
  }];
  state.market = emptyMarketMock();
  stackListing(state.market, { itemId, seller: "Mercadora_Bia", quantity: 2, unit: 5 });
  await mockApi(page, state);
  const target = `img[data-item-art="${itemId}"]`;
  await page.goto("/inventario");
  const name = itemPresentation(itemId).name;
  await page.getByRole("list", { name: "Itens na bolsa" }).getByRole("button", { name: new RegExp(name) }).click();
  const item = page.getByRole("dialog", { name, exact: true });
  const [detail] = await artwork(item.locator(target));
  await page.screenshot({ path: info.outputPath("detalhe.png"), animations: "disabled" });
  await page.goto("/mercado");
  const [market] = await artwork(page.getByRole("list", { name: "Anúncios à venda" }).locator(target));
  expect(market?.size).toBe(36);
  expect(market?.src).toBe(detail?.src);
  await page.screenshot({ path: info.outputPath("mercado.png"), animations: "disabled" });
  await page.goto("/");
  await page.getByRole("button", { name: "Ver drops", exact: true }).click();
  const [drop] = await artwork(page.getByRole("dialog", { name: "Drops recentes" }).locator(target));
  expect(drop?.src).toBe(detail?.src);
  await page.screenshot({ path: info.outputPath("drops.png"), animations: "disabled" });
});
