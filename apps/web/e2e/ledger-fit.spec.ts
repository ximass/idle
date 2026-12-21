import { expect, test } from "@playwright/test";
import { emptyCapitalMock } from "./capital-fixture";
import { emptyMarketMock, stackListing } from "./market-fixture";
import { mockApi, populatedState } from "./mock-api";

test("serviços e itens têm páginas inteiras, sem rolagem na janela", async ({ page }, info) => {
  // Exercise the shorter desktop even when the project's usual desktop is 1280 × 800.
  if (info.project.name === "desktop-1280") await page.setViewportSize({ width: 1280, height: 620 });
  const state = populatedState();
  const now = new Date().toISOString();
  state.capital = emptyCapitalMock();
  state.capital.rules = Array.from({ length: 10 }, (_, index) => ({
    id: `019ac9f1-0000-7000-8000-${String(index + 1).padStart(12, "0")}`,
    name: `Regra ${index + 1}`, rule: { maxRarity: "common", maxMinimumLevel: index + 1, includeEnhanced: false },
    createdAt: now, updatedAt: now,
  }));
  state.market = emptyMarketMock();
  for (let index = 0; index < 15; index++) {
    stackListing(state.market, { seller: "Artesao", itemId: "boar-tusk", unit: index + 1, quantity: 5 });
  }
  stackListing(state.market, { seller: state.account.username, itemId: "boar-tusk", unit: 1, quantity: 2, hoursLeft: -1 });
  state.market.trades = Array.from({ length: 4 }, (_, index) => ({
    id: `019ad430-0000-7000-8000-${String(index + 1).padStart(12, "0")}`, listingId: "019ad4aa-0000-7000-8000-000000000001",
    createdAt: now, kind: "stack", role: "seller", equipment: null, counterparty: { username: "Mercador_Bia" },
    itemId: "boar-tusk", quantity: "10", unitPriceGold: "7", totalGold: "70", feeGold: "4", netGold: "66",
  }));
  const base = state.inventory.equipment[0];
  if (!base) throw Error("Fixture sem equipamento");
  state.inventory = { ...state.inventory, equipment: [...state.inventory.equipment, ...Array.from({ length: 28 }, (_, index) => ({
    ...base, id: `019ad002-0000-7000-8000-${String(index).padStart(12, "0")}`, equipped: null,
  }))] };
  await mockApi(page, state);

  const box = page.locator("[data-panel-scroll]");
  async function verify(name: string) {
    const over = await box.evaluate(el => ({ y: el.scrollHeight - el.clientHeight, x: el.scrollWidth - el.clientWidth }));
    await page.screenshot({ path: info.outputPath(name + ".png"), animations: "disabled" });
    expect.soft(over.y, name).toBeLessThanOrEqual(1);
    expect.soft(over.x, name).toBeLessThanOrEqual(1);
  }
  for (const [path, label] of [
    ["/inventario", "bolsa"], ["/capital", "ferreiro"], ["/capital?npc=mercador", "mercador"],
    ["/capital?npc=receitas", "receitas"], ["/capital?servico=reciclagem", "reciclar"], ["/mercado", "comprar"],
    ["/mercado?aba=vender", "vender"], ["/mercado?aba=anuncios", "meus-anuncios"], ["/mercado?aba=historico", "historico"],
  ] as const) {
    await test.step(label, async () => {
      await page.goto(path);
      await expect(box).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect(box.getByRole("list").first()).toBeVisible();
      await verify(label);
      if (label === "mercador") {
        await page.getByRole("group", { name: "Tipo de venda" }).getByRole("button", { name: "Equipamentos" }).click();
        await verify("mercador-equipamentos");
      } else if (label === "comprar") {
        await page.getByRole("button", { name: "Filtrar anúncios" }).click();
        await page.getByRole("radiogroup", { name: "Tipo de anúncio" }).getByText("Equipamentos", { exact: true }).click();
        await verify("comprar-filtros");
      } else if (label === "reciclar") {
        await page.getByRole("button", { name: "Regras salvas", exact: true }).click();
        await verify("regras-salvas");
      }
    });
  }
});
