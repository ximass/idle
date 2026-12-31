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

test("listas compactas: ao menos 6 equipamentos em 390×844 e 8 em 1280×800, sem rolagem", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1280", "As duas larguras são definidas dentro do teste.");
  const state = populatedState();
  state.capital = emptyCapitalMock();
  state.market = emptyMarketMock();
  const base = state.inventory.equipment[0];
  if (!base) throw Error("Fixture sem equipamento");
  const longName = "espada-cerimonial-da-guarda-do-rei-com-nome-comprido-demais-para-uma-linha";
  state.inventory = { ...state.inventory, equipment: [...state.inventory.equipment, ...Array.from({ length: 300 }, (_, index) => ({
    ...base, id: `019ad003-0000-7000-8000-${String(index).padStart(12, "0")}`, equipped: null,
    definitionId: index % 2 === 0 ? longName : base.definitionId, enhancementLevel: index % 5 === 0 ? 3 : 0,
  }))] };
  await mockApi(page, state);
  const box = page.locator("[data-panel-scroll]");
  for (const [width, height, minimum] of [[390, 844, 6], [1280, 800, 8], [320, 640, 1], [1280, 620, 1]] as const) {
    await page.setViewportSize({ width, height });
    for (const [path, list] of [
      ["/capital?npc=mercador&venda=equipamentos", "Equipamentos livres"],
      ["/capital?servico=reciclagem", "Equipamentos da conta"],
      ["/mercado?aba=vender", "Equipamentos do inventário"],
    ] as const) {
      const label = `${width}x${height} ${list}`;
      await page.goto(path);
      const rows = box.getByRole("list", { name: list }).getByRole("listitem");
      await expect(rows.first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect.configure({ soft: true }).poll(() => rows.count(), label).toBeGreaterThanOrEqual(minimum);
      await page.screenshot({ path: info.outputPath(`${label.replaceAll(" ", "-")}.png`), animations: "disabled" });
      const over = await box.evaluate(el => [el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth]);
      expect.soft(over[0], label).toBeLessThanOrEqual(1);
      expect.soft(over[1], label).toBeLessThanOrEqual(1);
      info.annotations.push({ type: "itens", description: `${label}: ${await rows.count()}` });
      console.log(`${label}: ${await rows.count()} itens`);
    }
  }
});
